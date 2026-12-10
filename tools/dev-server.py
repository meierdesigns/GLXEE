#!/usr/bin/env python3
"""Static dev server: stamped JS/CSS cache forever, everything else revalidates,
gzip for text, and a one-shot cache wipe per server start so stale immutable
entries never outlive a restart."""
import gzip
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


BOOT_ID = str(time.time_ns() // 1000000)
VFBOOT = "vfboot"  # cookie name; set per port in __main__
_activity_lock = threading.Lock()
_activity_last = 0.0


def _is_local_client(handler):
    host = handler.client_address[0] if handler.client_address else ""
    return host in ("127.0.0.1", "::1", "localhost")


def _package_version():
    with open(os.path.join(os.getcwd(), "package.json"), encoding="utf-8") as f:
        return json.load(f)["version"]


def _ver_tuple(v):
    try:
        return tuple(int(x) for x in v.split("."))
    except ValueError:
        return (0, 0, 0)


def _deploy_versions():
    """Current package version, the version a bump would use (above every ZIP already in .claude/), and whether the current ZIP exists."""
    cur = _package_version()
    best = _ver_tuple(cur)
    folder = os.path.join(os.getcwd(), ".claude")
    if os.path.isdir(folder):
        for name in os.listdir(folder):
            if name.startswith("GLXEE-V") and name.endswith(".zip"):
                best = max(best, _ver_tuple(name[7:-4]))
    nxt = "%d.%d.%d" % (best[0], best[1], best[2] + 1)
    return {"current": cur, "next": nxt, "exists": os.path.isfile(os.path.join(folder, "GLXEE-V%s.zip" % cur)), "folder": ".claude"}


def _set_package_version(version):
    for name, count in (("package.json", 1), ("package-lock.json", 2)):
        path = os.path.join(os.getcwd(), name)
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8") as f:
            text = f.read()
        text = re.sub(r'("version":\s*")[^"]+(")', lambda m: m.group(1) + version + m.group(2), text, count=count)
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)


# Savegame shared by all ports: saves/universe.json, previous versions in saves/backups/.
SAVE_LOCK = threading.Lock()
SAVE_BACKUPS = 100


def _save_path():
    return os.path.join(os.getcwd(), "saves", "universe.json")


def _read_save():
    try:
        with open(_save_path(), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {"rev": 0, "keys": {}}


def _write_save(base_rev, keys):
    """Returns (status, payload). A stale base_rev is refused so one window never overwrites another."""
    with SAVE_LOCK:
        current = _read_save()
        if base_rev != current["rev"]:
            return 409, {"ok": False, "rev": current["rev"]}
        path = _save_path()
        backups = os.path.join(os.path.dirname(path), "backups")
        os.makedirs(backups, exist_ok=True)
        if current["rev"]:
            old = os.path.join(backups, "universe-%s-rev%d.json" % (time.strftime("%Y%m%d-%H%M%S"), current["rev"]))
            os.replace(path, old)
            for name in sorted(os.listdir(backups))[:-SAVE_BACKUPS]:
                os.remove(os.path.join(backups, name))
        data = {"rev": current["rev"] + 1, "savedAt": time.strftime("%Y-%m-%dT%H:%M:%S"), "keys": keys}
        with open(path + ".tmp", "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        os.replace(path + ".tmp", path)
        return 200, {"ok": True, "rev": data["rev"]}


def _universe_file(save):
    """The server save in the format of the in-game UPLOAD UNIVERSE."""
    parts = {"vf_galaxies_v1": "galaxies", "vf_planet_configs_v1": "planets", "vf_custom_clusters_v1": "clusters",
             "vf_custom_patterns_v1": "patterns", "vf_faction_state_v1": "factionState", "vf_profiles_v1": "players"}
    data = {part: json.loads(save["keys"][key]) for key, part in parts.items() if key in save["keys"]}
    names = [p.get("name") for p in (data.get("players") or {}).get("profiles") or []]
    return {"format": "glxee-universe", "version": 1, "savedAt": save.get("savedAt"),
            "summary": {"galaxies": len(data.get("galaxies") or {}), "players": names}, "data": data}


def _asset_bridge_scripts():
    root = os.getcwd()
    return (
        os.path.join(root, "tools", "asset-gen", "start.sh"),
        os.path.join(root, "tools", "asset-gen", "stop.sh"),
        os.path.join(root, "tools", "asset-gen", "bridge.pid"),
    )


def _asset_bridge_running():
    _start, _stop, pid_file = _asset_bridge_scripts()
    try:
        with open(pid_file, "r", encoding="utf-8") as handle:
            pid = int((handle.read() or "").strip() or "0")
        if pid > 0:
            os.kill(pid, 0)
            return True, pid
    except (OSError, ValueError):
        pass
    return False, None


_bridge_manual_stop = False


def _bridge_port_open():
    import socket
    try:
        with socket.create_connection(("127.0.0.1", int(os.environ.get("ASSET_GEN_PORT", "8787"))), timeout=0.5):
            return True
    except OSError:
        return False


def _bridge_watchdog():
    """Keep the Asset-Gen bridge alive while the dev server runs (it used to die silently -> 'Bridge offline')."""
    time.sleep(2)
    while True:
        try:
            if not _bridge_manual_stop:
                running, _pid = _asset_bridge_running()
                if not running and not _bridge_port_open():
                    print("[asset-gen] bridge offline -> restarting", flush=True)
                    _run_asset_bridge_script("start")
        except Exception as err:  # never let the watchdog die
            print("[asset-gen] watchdog error:", err, flush=True)
        time.sleep(8)


def _run_asset_bridge_script(which):
    global _bridge_manual_stop
    if which in ("start", "stop"):
        _bridge_manual_stop = (which == "stop")
    start_sh, stop_sh, _pid = _asset_bridge_scripts()
    script = start_sh if which == "start" else stop_sh
    if not os.path.isfile(script):
        return {"ok": False, "error": "missing " + script}
    try:
        result = subprocess.run(
            ["bash", script],
            cwd=os.getcwd(),
            timeout=20,
            capture_output=True,
            text=True,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as err:
        return {"ok": False, "error": str(err)}
    running, pid = _asset_bridge_running()
    out = ((result.stdout or "") + (result.stderr or "")).strip()
    return {
        "ok": result.returncode == 0 or (which == "start" and running),
        "running": running,
        "pid": pid,
        "code": result.returncode,
        "log": out[-800:],
    }


def poke_linux_user_activity():
    """Reset the DE idle timer the same way a real mouse/key event would.

    Browser Screen Wake Lock often fails to inhibit Linux power-saving when only
    a gamepad is used (joysticks are ignored by many idle monitors). The local
    dev server can call the session screensaver D-Bus API directly.
    """
    global _activity_last
    now = time.monotonic()
    with _activity_lock:
        if now - _activity_last < 4.0:
            return True
        _activity_last = now
    commands = (
        [
            "dbus-send", "--session", "--type=method_call",
            "--dest=org.freedesktop.ScreenSaver",
            "/org/freedesktop/ScreenSaver",
            "org.freedesktop.ScreenSaver.SimulateUserActivity",
        ],
        [
            "gdbus", "call", "--session",
            "--dest", "org.freedesktop.ScreenSaver",
            "--object-path", "/org/freedesktop/ScreenSaver",
            "--method", "org.freedesktop.ScreenSaver.SimulateUserActivity",
        ],
        [
            "busctl", "--user", "call",
            "org.freedesktop.ScreenSaver", "/org/freedesktop/ScreenSaver",
            "org.freedesktop.ScreenSaver", "SimulateUserActivity",
        ],
        ["xdg-screensaver", "reset"],
    )
    for cmd in commands:
        try:
            result = subprocess.run(cmd, timeout=1.5, capture_output=True, check=False)
            if result.returncode == 0:
                return True
        except (FileNotFoundError, subprocess.TimeoutExpired, OSError):
            continue
    return False

# Compressible MIME types (binary formats stay untouched).
COMPRESSIBLE = {
    "text/html",
    "text/css",
    "text/javascript",
    "application/javascript",
    "application/json",
    "image/svg+xml",
    "text/plain",
    "application/xml",
    "text/xml",
}
_gzip_cache = {}
# Bundles of consecutive classic `defer` scripts (see bundle_defer_runs): name -> ordered file list, and built text per mtime.
_bundles = {}
_bundle_cache = {}


def file_stamp(path):
    """Cache-busting stamp of a file: mtime in milliseconds (whole seconds let two quick edits share one URL)."""
    return os.stat(path).st_mtime_ns // 1000000
def rebuild_stale_bundle(root):
    """Rebuild feature JS + CSS bundles when any source file is newer than the boot output."""
    outs = [
        os.path.join(root, "js", "bundles", "deferred-boot.js"),
        os.path.join(root, "js", "bundles", "deferred.js"),
    ]
    out = next((p for p in outs if os.path.isfile(p)), None)
    if not out:
        return
    try:
        bundle_mt = os.stat(out).st_mtime_ns
        with open(out, "r", encoding="utf-8") as f:
            files = re.findall(r"/\* --- ([^*]+?) --- \*/", f.read())
        # Also watch other feature bundle markers + CSS parts listed in index/app.css build.
        for extra in (
            "js/bundles/deferred-station.js",
            "js/bundles/deferred-galaxy.js",
            "js/bundles/deferred-profiles.js",
            "js/bundles/deferred-combat.js",
            "js/bundles/deferred-editors.js",
        ):
            ep = os.path.join(root, extra)
            if os.path.isfile(ep):
                with open(ep, "r", encoding="utf-8") as f:
                    files.extend(re.findall(r"/\* --- ([^*]+?) --- \*/", f.read()))
        stale = any(
            os.stat(os.path.join(root, p.split("?", 1)[0])).st_mtime_ns > bundle_mt
            for p in files
        )
    except OSError:
        return
    if stale:
        import subprocess
        subprocess.run([sys.executable, os.path.join(root, "tools", "build-deferred-bundle.py")], cwd=root, check=False)
        subprocess.run([sys.executable, os.path.join(root, "tools", "build-css-bundle.py")], cwd=root, check=False)
        print("feature bundles were stale: rebuilt", flush=True)


DEFER_TAG = re.compile(r'<script\s+defer\s+src="([^"]+)"></script>')
_gzip_cache_lock = threading.Lock()


class NoCacheHandler(SimpleHTTPRequestHandler):
    # HTTP/1.1 keep-alive: the page pulls ~450 files; HTTP/1.0 would open a new
    # TCP connection for every one of them.
    protocol_version = "HTTP/1.1"
    # Idle keep-alive sockets are dropped after 20 s. Without this a browser (VS Code's) can pin its 6 connections per host on
    # dead/stalled sockets, after which nothing new loads: editor chunks never arrive and F5 / Ctrl+Shift+R hang on the navigation.
    timeout = 20
    # Headers and body leave in separate writes; with Nagle on, every keep-alive response waits for the
    # client's delayed ACK (~40 ms). Over 500 files on 6 connections that alone is ~3.5 s of idle loading.
    disable_nagle_algorithm = True

    def log_message(self, format, *args):
        # Per-request stderr logging costs noticeable time over 450 requests; only page loads are noted
        # (tools/.dev-server-pages.log) so it is visible which browser/host actually loads the game.
        if self.path.partition("?")[0] in ("/", "/index.html"):
            try:
                with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".dev-server-pages.log"), "a") as f:
                    f.write("%s %s host=%s ua=%s\n" % (time.strftime("%H:%M:%S"), self.path, self.headers.get("Host"), (self.headers.get("User-Agent") or "")[:90]))
            except OSError:
                pass

    def do_HEAD(self):
        # Mirror GET for stamped index / APIs so probes and some browsers see real headers.
        self._respond(write_body=False)

    def do_GET(self):
        self._respond(write_body=True)

    def do_POST(self):
        path = self.path.split("?")[0]
        if path == "/__deploy-info":
            if not _is_local_client(self):
                self.send_json(403, {"ok": False, "error": "local only"})
                return
            self.send_json(200, dict(ok=True, **_deploy_versions()))
            return
        if path == "/__deploy-zip" and "save=1" in self.path:
            # Always into the same folder (.claude/): mode=same rebuilds the current version, mode=bump raises the patch number first.
            if not _is_local_client(self):
                self.send_json(403, {"ok": False, "error": "local only"})
                return
            try:
                info = _deploy_versions()
                if "mode=bump" in self.path:
                    _set_package_version(info["next"])
                result = subprocess.run(
                    [sys.executable, os.path.join(os.getcwd(), "tools", "ship-audit.py"), "--zip"],
                    cwd=os.getcwd(), capture_output=True, text=True, timeout=180,
                )
                if result.returncode:
                    raise RuntimeError((result.stdout + result.stderr).strip() or "Deploy ZIP build failed")
                ver = _package_version()
                self.send_json(200, {"ok": True, "version": ver, "file": ".claude/GLXEE-V%s.zip" % ver, "bumped": "mode=bump" in self.path,
                                     "files": result.stdout.rsplit("(", 1)[-1].split(" files", 1)[0]})
            except Exception as e:  # noqa: BLE001
                self.send_json(500, {"ok": False, "error": str(e)})
            return
        if path == "/__deploy-zip":
            if not _is_local_client(self):
                self.send_json(403, {"ok": False, "error": "local only"})
                return
            try:
                result = subprocess.run(
                    [sys.executable, os.path.join(os.getcwd(), "tools", "ship-audit.py"), "--zip"],
                    cwd=os.getcwd(), capture_output=True, text=True, timeout=180,
                )
                if result.returncode:
                    raise RuntimeError((result.stdout + result.stderr).strip() or "Deploy ZIP build failed")
                with open(os.path.join(os.getcwd(), ".claude", "GLXEE-V%s.zip" % _package_version()), "rb") as f:
                    body = f.read()
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Disposition", 'attachment; filename="GLXEE-V%s.zip"' % _package_version())
                self.send_header("X-Deploy-Version", _package_version())
                self.send_header("X-Deploy-File-Count", result.stdout.rsplit("(", 1)[-1].split(" files", 1)[0])
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            except Exception as e:  # noqa: BLE001
                self.send_json(500, {"ok": False, "error": str(e)})
            return
        if path == "/__save":
            # JSON content type only: other websites cannot send it without a preflight we never answer.
            if not _is_local_client(self) or not (self.headers.get("Content-Type") or "").startswith("application/json"):
                self.send_json(403, {"ok": False, "error": "local only"})
                return
            try:
                length = int(self.headers.get("Content-Length") or "0")
                if not 0 < length <= 16 * 1024 * 1024:
                    raise ValueError("bad size")
                data = json.loads(self.rfile.read(length))
                keys = data["keys"]
                if not all(k.startswith("vf_") and isinstance(v, str) for k, v in keys.items()):
                    raise ValueError("expected vf_ string keys")
                self.send_json(*_write_save(int(data["baseRev"]), keys))
            except Exception as e:  # noqa: BLE001
                self.send_json(500, {"ok": False, "error": str(e)})
            return
        if path in ("/__asset-bridge/start", "/__asset-bridge/stop"):
            if not _is_local_client(self):
                body = b'{"ok":false,"error":"local only"}'
                self.send_response(403)
                self.send_header("Content-Type", "application/json")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            # Drain body if any (browsers may send Content-Length: 0 or "{}").
            try:
                length = int(self.headers.get("Content-Length") or "0")
            except ValueError:
                length = 0
            if length > 0:
                try:
                    self.rfile.read(min(length, 65536))
                except OSError:
                    pass
            which = "start" if path.endswith("/start") else "stop"
            payload = _run_asset_bridge_script(which)
            body = json.dumps(payload).encode()
            self.send_response(200 if payload.get("ok") else 500)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if path == "/__settings-sync":
            # Autosave mirror: every saved editor setting is also written to JSON files in the repo
            # (assets/settings/dev-settings.json + the JS data file the build loads), not just localStorage.
            def reply2(code, payload):
                body = json.dumps(payload).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            if not _is_local_client(self):
                reply2(403, {"ok": False, "error": "local only"})
                return
            try:
                length = int(self.headers.get("Content-Length") or "0")
            except ValueError:
                length = 0
            try:
                data = json.loads(self.rfile.read(min(length, 8 * 1024 * 1024)) or b"{}")
                if not isinstance(data, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in data.items()):
                    raise ValueError("expected a flat string map")
                sdir = os.path.join(os.getcwd(), "assets", "settings")
                os.makedirs(sdir, exist_ok=True)
                with open(os.path.join(sdir, "dev-settings.json"), "w", encoding="utf-8") as f:
                    json.dump(data, f, indent=1, sort_keys=True, ensure_ascii=False)
                    f.write("\n")
                with open(os.path.join(os.getcwd(), "js", "core", "dev-defaults-data.js"), "w", encoding="utf-8") as f:
                    f.write('"use strict";\n// Generated by the settings autosave (tools/dev-server.py) from assets/settings/dev-settings.json. Do not edit by hand.\n'
                            "window.VF_DEV_DEFAULTS = " + json.dumps(data, indent=1, sort_keys=True) + ";\n")
                reply2(200, {"ok": True, "count": len(data)})
            except Exception as e:  # noqa: BLE001
                reply2(500, {"ok": False, "error": str(e)})
            return
        if path == "/__dev-defaults":
            # DevMode "SAVE DEV DEFAULTS": writes the editor settings into the repo so the deploy ZIP ships them.
            def reply(code, payload):
                body = json.dumps(payload).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            if not _is_local_client(self):
                reply(403, {"ok": False, "error": "local only"})
                return
            try:
                length = int(self.headers.get("Content-Length") or "0")
            except ValueError:
                length = 0
            try:
                data = json.loads(self.rfile.read(min(length, 8 * 1024 * 1024)) or b"{}")
                if not isinstance(data, dict) or not all(isinstance(k, str) and isinstance(v, str) for k, v in data.items()):
                    raise ValueError("expected a flat string map")
                target = os.path.join(os.getcwd(), "js", "core", "dev-defaults-data.js")
                text = ('"use strict";\n// Generated by DevMode \u2192 TOOLS \u2192 SAVE DEV DEFAULTS (tools/dev-server.py writes this file). Do not edit by hand.\n'
                        "window.VF_DEV_DEFAULTS = " + json.dumps(data, indent=1, sort_keys=True) + ";\n")
                with open(target, "w", encoding="utf-8") as f:
                    f.write(text)
                subprocess.run([sys.executable, os.path.join(os.getcwd(), "tools", "build-deferred-bundle.py")],
                               cwd=os.getcwd(), timeout=120, capture_output=True)
                reply(200, {"ok": True, "count": len(data)})
            except Exception as e:  # noqa: BLE001
                reply(500, {"ok": False, "error": str(e)})
            return
        self.send_error(404)

    def send_json(self, code, payload, write_body=True, download=None):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        if download:
            self.send_header("Content-Disposition", 'attachment; filename="%s"' % download)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if write_body:
            self.wfile.write(body)

    def _respond(self, write_body=True):
        path = self.path.split("?")[0]
        # Savegames are never served to other machines, neither by the API nor as static files.
        clean = os.path.relpath(self.translate_path(self.path), os.getcwd()).split(os.sep)[0].lower()
        if (path.startswith("/__save") or clean == "saves") and not _is_local_client(self):
            self.send_json(403, {"ok": False, "error": "local only"}, write_body)
            return
        if path in ("/__save", "/__save/download"):
            try:
                save = _read_save()
                if path == "/__save":
                    self.send_json(200, {"ok": True, "rev": save["rev"], "keys": save["keys"]}, write_body)
                elif not save["rev"]:
                    self.send_json(404, {"ok": False, "error": "no savegame on the server yet"}, write_body)
                else:
                    self.send_json(200, _universe_file(save), write_body, "glxee-universe-%s.json" % time.strftime("%Y-%m-%d"))
            except Exception as e:  # noqa: BLE001 - a damaged file must not look like an empty save
                self.send_json(500, {"ok": False, "error": str(e)}, write_body)
            return
        if path == "/__asset-bridge/status":
            running, pid = _asset_bridge_running()
            body = json.dumps({"ok": True, "running": running, "pid": pid}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if write_body:
                self.wfile.write(body)
            return
        # Explicit cache wipe for browsers that ignore Clear-Site-Data (Safari / some embedded).
        if path == "/__cache-clear":
            body = b'{"ok":true,"boot":"' + BOOT_ID.encode() + b'"}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Clear-Site-Data", '"cache"')
            self.send_header("Set-Cookie", VFBOOT + "=" + BOOT_ID + "; Path=/; SameSite=Lax")
            self.end_headers()
            if write_body:
                self.wfile.write(body)
            return
        if path == "/__boot":
            body = ('{"boot":"%s"}' % BOOT_ID).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if write_body:
                self.wfile.write(body)
            return
        # Gamepad play: browser APIs cannot reset Linux DE idle; poke screensaver.
        if path == "/__user-activity":
            host = self.client_address[0] if self.client_address else ""
            local = host in ("127.0.0.1", "::1", "localhost")
            ok = poke_linux_user_activity() if local else False
            body = ('{"ok":%s}' % ("true" if ok else "false")).encode()
            self.send_response(200 if local else 403)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if write_body:
                self.wfile.write(body)
            return
        # Drop-in faction packs: lists the files under assets/factions/<faction>/ so no manifest has to be kept by hand.
        # A faction's manifest.json is answered live too, so files dropped into the folder show up without regenerating it.
        parts = path.strip("/").split("/")
        if len(parts) == 4 and parts[:2] == ["assets", "factions"] and parts[3] == "manifest.json" and ".." not in parts[2]:
            base = os.path.join(os.getcwd(), "assets", "factions", parts[2])
            if os.path.isdir(base):
                body = json.dumps(sorted(os.path.relpath(os.path.join(d, f), base).replace(os.sep, "/") for d, _, fs in os.walk(base) for f in fs if f != "manifest.json")).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                if write_body:
                    self.wfile.write(body)
                return
        if path == "/__factions":
            root, out = os.path.join(os.getcwd(), "assets", "factions"), {}
            if os.path.isdir(root):
                for fac in sorted(os.listdir(root)):
                    base = os.path.join(root, fac)
                    if not os.path.isdir(base):
                        continue
                    out[fac] = sorted(os.path.relpath(os.path.join(d, f), base).replace(os.sep, "/") for d, _, fs in os.walk(base) for f in fs)
            body = json.dumps(out).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if write_body:
                self.wfile.write(body)
            return
        if path.startswith("/__bundle/") and path.endswith(".js"):
            if self.send_bundle(path[len("/__bundle/"):-3], write_body):
                return
        if path == "/__deferred-bundle.js":
            body = self.build_deferred_bundle()
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if write_body:
                self.wfile.write(body)
            return
        if path in ("/", "/index.html"):
            if self.send_stamped_index(write_body=write_body):
                return
        # gzip-capable static files: compress text types when the client accepts it.
        if self.serve_maybe_gzip(write_body=write_body):
            return
        if write_body:
            super().do_GET()
        else:
            super().do_HEAD()

    def wants_gzip(self):
        ae = (self.headers.get("Accept-Encoding") or "").lower()
        return "gzip" in ae

    def serve_maybe_gzip(self, write_body=True):
        """Serve a local file with gzip when compressible and accepted; return True if handled."""
        if not self.wants_gzip():
            return False
        path = self.path.split("?")[0]
        # Only real files under cwd; skip directories / APIs.
        local = self.translate_path(path)
        if not os.path.isfile(local):
            return False
        ctype = self.guess_type(local)
        base = ctype.split(";", 1)[0].strip().lower()
        if base not in COMPRESSIBLE:
            return False
        try:
            stat = os.stat(local)
            cache_key = (local, stat.st_mtime_ns, stat.st_size)
        except OSError:
            return False
        with _gzip_cache_lock:
            cached = _gzip_cache.get(cache_key)
        if cached is not None:
            body, mtime, etag = cached
            if self.headers.get("If-None-Match") == etag:
                self.send_response(304)
                self.send_header("ETag", etag)
                self.end_headers()
                return True
        else:
            try:
                with open(local, "rb") as f:
                    raw = f.read()
            except OSError:
                return False
            mtime = int(stat.st_mtime)
            etag = '"%x-%x"' % (mtime, stat.st_size)
            buf = io.BytesIO()
            with gzip.GzipFile(fileobj=buf, mode="wb", compresslevel=5, mtime=0) as gz:
                gz.write(raw)
            body = buf.getvalue()
            with _gzip_cache_lock:
                _gzip_cache[cache_key] = (body, mtime, etag)
                if len(_gzip_cache) > 1024:
                    _gzip_cache.pop(next(iter(_gzip_cache)))
        # Skip tiny payloads (header overhead not worth it).
        if stat.st_size < 512:
            return False
        # Conditional GET: If-Modified-Since / ETag via mtime size.
        if self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.end_headers()
            return True
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Encoding", "gzip")
        self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("ETag", etag)
        self.send_header("Last-Modified", self.date_time_string(mtime))
        self.end_headers()
        if write_body:
            self.wfile.write(body)
        return True

    def send_stamped_index(self, write_body=True):
        # Every local script/stylesheet/font URL in index.html gets ?v=<file mtime>, so an edited file has a
        # new URL and no cache (VS Code's embedded browser included) can serve the old copy.
        root = os.getcwd()
        try:
            with open(os.path.join(root, "index.html"), "rb") as f:
                html = f.read().decode("utf-8")
        except OSError:
            return False

        rebuild_stale_bundle(root)
        if "nobundle" not in self.path:
            html = self.bundle_defer_runs(root, html)

        def stamp(m):
            path = m.group(2)
            try:
                mt = file_stamp(os.path.join(root, path))
            except OSError:
                return m.group(0)
            return '%s="%s?v=%d"' % (m.group(1), path, mt)

        html = re.sub(
            r'\b(src|href)="((?!https?:|//|data:)[^"?#]+\.(?:js|css|ttf|woff2?|otf))(?:\?[^"]*)?"',
            stamp,
            html,
        )
        # The application keeps the legacy script order, but the deferred
        # scripts do not need to be separate network requests. Serve them as
        # one ordered bundle to avoid hundreds of browser/server round trips.
        # Stable boot id for cold/refresh detection and client-side cache wipe fallbacks.
        if 'name="vf-boot"' not in html:
            html = html.replace(
                "<head>",
                '<head>\n    <meta name="vf-boot" content="%s">' % BOOT_ID,
                1,
            )
        else:
            html = re.sub(
                r'<meta name="vf-boot" content="[^"]*">',
                '<meta name="vf-boot" content="%s">' % BOOT_ID,
                html,
                count=1,
            )
        raw = html.encode("utf-8")
        use_gzip = self.wants_gzip() and len(raw) >= 512
        if use_gzip:
            buf = io.BytesIO()
            with gzip.GzipFile(fileobj=buf, mode="wb", compresslevel=5, mtime=0) as gz:
                gz.write(raw)
            body = buf.getvalue()
        else:
            body = raw
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        if use_gzip:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if write_body:
            self.wfile.write(body)
        return True

    @staticmethod
    def _is_strict(root, path):
        try:
            with open(os.path.join(root, path.split("?", 1)[0]), "r", encoding="utf-8") as f:
                head = f.read(200).lstrip()
        except OSError:
            return False
        return head.startswith('"use strict"') or head.startswith("'use strict'")

    def bundle_defer_runs(self, root, html):
        """One request per run of consecutive classic defer scripts instead of one per file (hundreds of round
        trips are what makes embedded browsers slow). Runs are split where order against modules / inline scripts
        matters, and at the rare non-strict file so no file changes strictness. Add ?nobundle to the URL to debug."""
        out, pos, run = [], 0, []

        def flush():
            files = [p for _, _, p in run]
            if len(files) > 1:
                mt = 0
                for f in files:
                    try:
                        mt = max(mt, file_stamp(os.path.join(root, f.split("?", 1)[0])))
                    except OSError:
                        pass
                name = "b%d-%s" % (len(files), hashlib.sha1("|".join(files).encode()).hexdigest()[:10])
                _bundles[name] = [f.split("?", 1)[0] for f in files]
                out.append('<script defer src="/__bundle/%s.js?v=%d"></script>' % (name, mt))
            else:
                out.extend('<script defer src="%s"></script>' % f for f in files)
            run.clear()

        for m in DEFER_TAG.finditer(html):
            gap = html[pos:m.start()]
            strict = self._is_strict(root, m.group(1))
            if run and (gap.strip() or not strict):
                flush()
            if not run and not strict:
                out.append(gap + m.group(0))
                pos = m.end()
                continue
            out.append(gap) if not run else None
            run.append((m.start(), m.end(), m.group(1)))
            pos = m.end()
        flush()
        out.append(html[pos:])
        return "".join(out)

    def send_bundle(self, name, write_body):
        files = _bundles.get(name)
        if not files:
            return False
        root = os.getcwd()
        try:
            key = tuple(file_stamp(os.path.join(root, f)) for f in files)
        except OSError:
            return False
        cached = _bundle_cache.get(name)
        if not cached or cached[0] != key:
            # Each file still runs as its own classic <script> (own top-level lexical timing and strictness): a file
            # is only text inside the bundle, injected in order. Plain concatenation would put every later const
            # into the temporal dead zone, so `typeof someManager` guards in earlier files would throw.
            srcs = []
            for f in files:
                with open(os.path.join(root, f), "r", encoding="utf-8") as fh:
                    srcs.append(fh.read() + "\n//# sourceURL=" + f)
            raw = ("/* Generated by tools/dev-server.py: %d scripts. */\n(function(S){var h=document.head;"
                   "for(var i=0;i<S.length;i++){var e=document.createElement('script');e.text=S[i];h.appendChild(e);h.removeChild(e);}"
                   "})(%s);\n" % (len(files), json.dumps(srcs, ensure_ascii=False).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))).encode("utf-8")
            buf = io.BytesIO()
            with gzip.GzipFile(fileobj=buf, mode="wb", compresslevel=6, mtime=0) as gz:
                gz.write(raw)
            cached = (key, raw, buf.getvalue())
            _bundle_cache[name] = cached
        gz_ok = self.wants_gzip()
        body = cached[2] if gz_ok else cached[1]
        self.send_response(200)
        self.send_header("Content-Type", "application/javascript; charset=utf-8")
        self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        self.send_header("Vary", "Accept-Encoding")
        if gz_ok:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if write_body:
            self.wfile.write(body)
        return True

    def build_deferred_bundle(self):
        root = os.getcwd()
        try:
            with open(os.path.join(root, "index.html"), "r", encoding="utf-8") as f:
                html = f.read()
        except OSError:
            return b""
        paths = re.findall(r'<script\s+defer\s+src="([^"]+)"></script>', html)
        chunks = []
        for path in paths:
            local = os.path.join(root, path.split("?", 1)[0])
            try:
                with open(local, "r", encoding="utf-8") as f:
                    chunks.append("\n/* --- %s --- */\n%s\n" % (path, f.read()))
            except OSError:
                continue
        return "".join(chunks).encode("utf-8")

    def stamp_matches(self, path, query):
        m = re.fullmatch(r"v=(\d+)", query)
        if not m:
            return False
        try:
            return file_stamp(os.path.join(os.getcwd(), path.lstrip("/"))) == int(m.group(1))
        except OSError:
            return False

    def end_headers(self):
        # A URL stamped ?v=<mtime> (set by send_stamped_index) can only ever name one file version, so it is
        # cached for good and an edit simply produces a new URL. Everything else (index.html, runtime-loaded
        # files, graphics, fonts, audio) is stored but revalidated on every load (Last-Modified -> 304),
        # so unchanged files cost no transfer and edited ones show up. index.html itself is never stored.
        path, _, query = self.path.partition("?")
        if path.startswith("/__bundle/"):
            pass  # send_bundle set its own (immutable) headers
        elif path in (
            "/", "/index.html", "/__boot", "/__cache-clear", "/__user-activity",
            "/__asset-bridge/status", "/__asset-bridge/start", "/__asset-bridge/stop",
        ):
            self.send_header("Cache-Control", "no-store")
        elif self.stamp_matches(path, query):
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
        elif path.endswith((".ttf", ".woff", ".woff2", ".otf")):
            # Fonts change rarely; short revalidation keeps F5 cheap across browsers.
            self.send_header("Cache-Control", "public, max-age=86400, must-revalidate")
        elif path.endswith((".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".ico")):
            self.send_header("Cache-Control", "public, max-age=0, must-revalidate")
        else:
            # no-cache = store + always revalidate (304 when unchanged). Cross-browser safe.
            self.send_header("Cache-Control", "no-cache, must-revalidate")
        # Once per server start, the page load wipes everything the browser still holds from older
        # (immutable) responses, so a stale cache can never outlive a restart.
        # Clear-Site-Data is honored by Chromium; other browsers fall back to stamped URLs + /__cache-clear.
        if path in ("/", "/index.html") and (VFBOOT + "=" + BOOT_ID) not in self.headers.get("Cookie", ""):
            self.send_header("Clear-Site-Data", '"cache"')
            self.send_header("Set-Cookie", VFBOOT + "=" + BOOT_ID + "; Path=/; SameSite=Lax")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
    VFBOOT = "vfboot" + str(port)
    server = ThreadingHTTPServer(("", port), NoCacheHandler)
    server.daemon_threads = True
    threading.Thread(target=_bridge_watchdog, daemon=True).start()
    print("GLXEE dev server on http://127.0.0.1:%d  boot=%s  (gzip + stamped cache)" % (port, BOOT_ID), flush=True)
    server.serve_forever()
