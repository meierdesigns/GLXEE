#!/usr/bin/env python3
"""Collect the savegames of every address / port the game was ever opened on.

Browser storage is separate per host and port, so each one has to be visited. This script serves a small
read-only page on all ports found in tools/.dev-server-pages.log; open the printed URL once per browser and
it walks through them. Everything found is written to saves/collected/. Nothing in the browser is changed.
Stop with Ctrl+C.
"""
import json
import os
import re
import socket
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG = os.path.join(ROOT, "tools", ".dev-server-pages.log")
OUT = os.path.join(ROOT, "saves", "collected")
PAGE = "tools/export-saves.html"
HOSTS = ("127.0.0.1", "localhost")
PARTS = {"vf_galaxies_v1": "galaxies", "vf_planet_configs_v1": "planets", "vf_custom_clusters_v1": "clusters",
         "vf_custom_patterns_v1": "patterns", "vf_faction_state_v1": "factionState", "vf_profiles_v1": "players"}


def logged_ports():
    ports = {3000, 3008}
    if os.path.isfile(LOG):
        with open(LOG, encoding="utf-8", errors="replace") as f:
            ports.update(int(p) for p in re.findall(r"host=(?:127\.0\.0\.1|localhost):(\d+)", f.read()))
    return sorted(ports)


def free(port):
    with socket.socket() as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False


def write_save(origin, agent, store):
    """One file per origin and browser, in the format of UPLOAD UNIVERSE plus the raw keys."""
    data = {}
    for key, part in PARTS.items():
        try:
            data[part] = json.loads(store[key])
        except (KeyError, ValueError, TypeError):
            pass
    if "players" not in data and "galaxies" not in data:
        return None
    profiles = (data.get("players") or {}).get("profiles") or []
    if isinstance(profiles, dict):
        profiles = list(profiles.values())
    names = [str(p.get("name")) for p in profiles if isinstance(p, dict)]
    browser = "firefox" if "Firefox" in agent else "chromium"
    stamp = time.strftime("%Y%m%d-%H%M%S")
    name = "%s_%s_%s.json" % (re.sub(r"[^A-Za-z0-9.]+", "-", urlsplit(origin).netloc).strip("-"), browser, stamp)
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        json.dump({"format": "glxee-universe", "version": 1, "savedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
                   "origin": origin, "userAgent": agent,
                   "summary": {"galaxies": len(data.get("galaxies") or {}), "players": names},
                   "data": data, "raw": store}, f, indent=1, ensure_ascii=False)
    return name, names


def main():
    ports = logged_ports()
    ours = [p for p in ports if free(p)]
    # Busy ports can only be read if the game's own dev server answers there (it serves the page itself).
    busy = [p for p in ports if p not in ours]
    if not ours:
        sys.exit("No free port to listen on.")
    targets = ["http://%s:%d" % (h, p) for p in ports for h in HOSTS]
    home = "http://127.0.0.1:%d" % ours[0]
    found = []

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def send(self, code, body, ctype="text/html; charset=utf-8"):
            raw = body.encode()
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_GET(self):
            url = urlsplit(self.path)
            if url.path == "/" + PAGE:
                with open(os.path.join(ROOT, PAGE), encoding="utf-8") as f:
                    self.send(200, f.read())
                return
            if url.path == "/start":
                self.step(0)
                return
            self.send(404, "not found")

        def step(self, i):
            if i >= len(targets):
                rows = "".join("<li>%s &rarr; %s (%s)</li>" % (o, n, ", ".join(p) or "no pilots") for o, n, p in found)
                self.send(200, "<meta charset=utf-8><h2>Done: %d savegames</h2><ul>%s</ul>" % (len(found), rows))
                return
            self.send_response(303)
            self.send_header("Location", "%s/%s#%d,%d" % (targets[i], PAGE, i, ours[0]))
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_POST(self):
            origin = self.headers.get("Origin") or ""
            if origin not in targets:   # only our own pages may write
                self.send(403, "forbidden")
                return
            form = parse_qs(self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode())
            try:
                index = int(form["index"][0])
                store = json.loads(form["store"][0])
            except (KeyError, ValueError):
                self.send(400, "bad request")
                return
            result = write_save(origin, self.headers.get("User-Agent") or "", store)
            if result:
                found.append((origin, result[0], result[1]))
                print("saved", origin, "->", result[0], "pilots:", ", ".join(result[1]) or "-", flush=True)
            self.step(index + 1)

    for port in ours:
        server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
    if busy:
        print("Already in use (read through the server running there):", ", ".join(map(str, busy)))
    print("Open in every browser you played with:\n  %s/start\nFiles go to %s" % (home, OUT), flush=True)
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
