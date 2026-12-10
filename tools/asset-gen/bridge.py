#!/usr/bin/env python3
"""GLXEE Asset-Gen Bridge — ComfyUI Flux generate + accept to disk."""
from __future__ import annotations

import base64
import io
import re
import math
import json
import os
import random
import socket
import struct
import subprocess
import sys
import time
import threading
import traceback
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

REPO_ROOT = Path(__file__).resolve().parents[2]
API_WORKFLOW = REPO_ROOT / "tools" / "comfyui" / "workflows" / "vf-flux-sprite-api.json"
PORTRAIT_WORKFLOW = REPO_ROOT / "tools" / "comfyui" / "workflows" / "vf-flux-portrait-api.json"
BEZEL_WORKFLOW = REPO_ROOT / "tools" / "comfyui" / "workflows" / "vf-flux-bezel-api.json"
BEZEL_SLICE = 32
BEZEL_GRID = 192
BEZEL_STYLE = (
    "pixel art UI screen bezel frame, hollow rectangular rim only, solid magenta #FF00FF "
    "background and glass hole, chunky retro pixels, no antialiasing, no soft rounded corners, "
    "symmetric 9-slice compatible border art, crisp hard edges"
)
BEZEL_PART_HINTS = {
    "full": "complete hollow frame filling the square, thick rim band, empty magenta center",
    "corner": "single square corner tile of a pixel frame, L-shaped plate motif, magenta outside the corner",
    "edge": "straight mid-edge strip of a pixel frame, repeatable horizontal band, magenta above and below",
    "topstrip": "solid header plate strip for a UI bezel top band, no hollow center, magenta only outside",
}
BEZEL_FACTION_HINTS = {
    "terran": "regimented military parade metal, gold rivets and honor stripes",
    "kronax": "jagged sawtooth clawed hull plates, brutal red-brown metal",
    "pirate": "welded scrap plates, bone-white accents, lopsided notches",
    "machine": "rectilinear circuit traces, teal chip nodes, right-angle steps",
    "voidborn": "organic vine tendrils, purple buds, living frame",
}
STAGING_DIR = REPO_ROOT / "assets" / "_generated" / "_staging"
COMFY_START_SH = REPO_ROOT / "tools" / "comfyui" / "start.sh"
COMFY_STOP_SH = REPO_ROOT / "tools" / "comfyui" / "stop.sh"
COMFY_PID_FILE = REPO_ROOT / "tools" / "comfyui" / "comfyui.pid"
COMFY_LOG = REPO_ROOT / "tools" / "comfyui" / "comfyui.log"
COMFY_LOCAL_ENV = REPO_ROOT / "tools" / "comfyui" / "local.env"
COMFY_ROOT_DEFAULT = "/mnt/quicky2/stability-matrix/Data/Packages/ComfyUI"
QUICKY_ROOTS = (
    "/mnt/quicky2/stability-matrix/Data/Packages/ComfyUI",
    "/mnt/quicky2/ComfyUI",
)


def _load_local_env() -> dict[str, str]:
    out: dict[str, str] = {}
    if not COMFY_LOCAL_ENV.is_file():
        return out
    try:
        for line in COMFY_LOCAL_ENV.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            v = v.strip().strip('"').strip("'")
            out[k.strip()] = v
    except OSError:
        pass
    return out


def _resolve_comfy_defaults() -> tuple[str, int, str]:
    local = _load_local_env()
    root = (
        os.environ.get("COMFY_ROOT")
        or local.get("COMFY_ROOT")
        or next((p for p in QUICKY_ROOTS if Path(p).is_dir()), COMFY_ROOT_DEFAULT)
    )
    host = os.environ.get("COMFY_HOST") or local.get("COMFY_HOST") or "127.0.0.1"
    port_raw = os.environ.get("COMFY_PORT") or local.get("COMFY_PORT") or (
        "6767" if str(root).startswith("/mnt/quicky2") else "8188"
    )
    try:
        port = int(port_raw)
    except ValueError:
        port = 6767
    return host, port, root


_COMFY_HOST_DEF, _COMFY_PORT_DEF, _COMFY_ROOT_DEF = _resolve_comfy_defaults()
_runtime: dict = {
    "comfyHost": _COMFY_HOST_DEF,
    "comfyPort": _COMFY_PORT_DEF,
    "comfyRoot": _COMFY_ROOT_DEF,
    "autoStartComfy": True,
}

BRIDGE_HOST = os.environ.get("ASSET_GEN_HOST", "127.0.0.1")
BRIDGE_PORT = int(os.environ.get("ASSET_GEN_PORT", "8787"))
CLIENT_ID = str(uuid.uuid4())

MAGENTA = (255, 0, 255)
MAGENTA_TOL = 48
BG_TOL = 42

STYLE_PREFIX = (
    "pixel art, 16-bit game sprite, pure grayscale only, monochrome gray shades, "
    "NO color, NO hue, NO chroma, Game Boy gray palette, flat shading, crisp pixels, "
    "solid magenta background #FF00FF, centered, single object, subject fills most of "
    "frame, large clear silhouette, high contrast, no text, no UI, luminance mask for "
    "later in-engine tint"
)

def portrait_pose(direction) -> str:
    """Pose clause for a slight turn to the viewer's left; direction = degrees 0..45 (0 = frontal, no clause)."""
    try:
        d = max(0, min(45, int(direction)))
    except (TypeError, ValueError):
        d = 12
    if d <= 0:
        return ""
    if d <= 15:
        word = "turned only very slightly"
    elif d <= 30:
        word = "turned slightly"
    else:
        word = "turned clearly"
    return (
        f"head and shoulders {word} to the viewer's left, about {d} degrees, "
        "gaze just left of the camera, subtle three-quarter view"
    )

PORTRAIT_STYLE_PREFIX = (
    "pixel art bust portrait, head and shoulders, crisp hard pixels, limited color palette, "
    "solid magenta background #FF00FF, centered bust, game character pilot "
    "portrait, no text, no UI, no frame"
)

try:
    from PIL import Image
except ImportError:
    Image = None  # type: ignore


def comfy_base() -> str:
    return "http://" + str(_runtime["comfyHost"]) + ":" + str(_runtime["comfyPort"])


def parse_hex_color(value: str | None, fallback: tuple[int, int, int] = MAGENTA) -> tuple[int, int, int]:
    if not isinstance(value, str):
        return fallback
    h = value.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        return fallback
    try:
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
    except ValueError:
        return fallback


_GRAY_PHRASES = re.compile(
    r"(pure\s+gray(?:scale)?(?:\s+only)?|high\s+contrast\s+grayscale\s+only|grayscale\s+only|monochrome\s+gray\s+shades|"
    r"NO\s+color,?\s+NO\s+hue(?:,\s*NO\s+chroma)?|Game\s*Boy\s+gray\s+palette|luminance(?:\s+mask)?(?:\s+only)?[^,]*|gray(?:scale)?\s+silhouette)",
    re.I,
)


def strip_gray_words(text: str) -> str:
    """Colour mode: drop the 'grayscale only / NO color' instructions the registry prompts carry."""
    out = _GRAY_PHRASES.sub("", text or "")
    return re.sub(r"(,\s*){2,}", ", ", out).strip(" ,")


def style_prefix(colors: int = 15, bg_hex: str = "#FF00FF", color_mode: bool = False) -> str:
    n = max(2, min(15, int(colors or 15)))
    bg = (bg_hex or "#FF00FF").strip().upper()
    if not bg.startswith("#"):
        bg = "#" + bg
    if color_mode:
        return (
            "pixel art, 16-bit game item icon, a single inanimate object only, NOT a character, no person, no creature, no hands, "
            "full color, rich saturated colors, exactly " + str(n)
            + " distinct colors max (not counting background), strong color contrast, hard dark outline, "
            "flat shading with highlights, crisp pixels, solid background " + bg
            + ", chroma key background, centered, single object, subject fills most of frame, "
            "large clear silhouette, no text, no UI"
        )
    return (
        "pixel art, 16-bit game item icon, a single inanimate object only, no person, no character, pure grayscale only, monochrome gray shades, exactly "
        + str(n)
        + " base gray colors max (not counting background), NO color, NO hue, NO chroma, "
        "Game Boy gray palette, flat shading, crisp pixels, solid background "
        + bg
        + ", chroma key background, centered, single object, subject fills most of frame, "
        "large clear silhouette, high contrast, no text, no UI, luminance mask for later "
        "in-engine tint"
    )


def refresh_comfy_globals() -> None:
    _runtime["comfyHost"] = os.environ.get("COMFY_HOST", _runtime.get("comfyHost", _COMFY_HOST_DEF))
    try:
        _runtime["comfyPort"] = int(os.environ.get("COMFY_PORT", _runtime.get("comfyPort", _COMFY_PORT_DEF)))
    except (TypeError, ValueError):
        _runtime["comfyPort"] = _COMFY_PORT_DEF
    _runtime["comfyRoot"] = os.environ.get("COMFY_ROOT", _runtime.get("comfyRoot", _COMFY_ROOT_DEF))


def http_json(method: str, url: str, body: dict | None = None, timeout: float = 30.0):
    data = None
    headers = {"Content-Type": "application/json"}
    if body is not None:
        data = json.dumps(body).encode("utf-8")
    req = Request(url, data=data, headers=headers, method=method)
    try:
        with urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            if not raw:
                return {}
            return json.loads(raw.decode("utf-8"))
    except HTTPError as e:
        # Surface ComfyUI's own validation message (missing model etc.) instead of a bare "Bad Request".
        detail = ""
        try:
            body_txt = e.read().decode("utf-8", "replace")
            j = json.loads(body_txt)
            parts = []
            for nid, ne in (j.get("node_errors") or {}).items():
                for er in ne.get("errors", []):
                    parts.append("node %s (%s): %s" % (nid, ne.get("class_type"), er.get("details") or er.get("message")))
            detail = "; ".join(parts) or (j.get("error") or {}).get("message", "") or body_txt[:300]
        except Exception:
            pass
        raise RuntimeError("ComfyUI HTTP %s: %s" % (e.code, detail or e.reason)) from e


def comfy_probe(host: str, port: int, timeout: float = 1.5) -> bool:
    try:
        http_json("GET", "http://" + host + ":" + str(port) + "/system_stats", timeout=timeout)
        return True
    except Exception:
        return False


def discover_comfy(adopt: bool = True) -> bool:
    """Find a live ComfyUI; prefer configured port, then Quicky/SM defaults."""
    refresh_comfy_globals()
    host = str(_runtime.get("comfyHost") or "127.0.0.1")
    configured = int(_runtime.get("comfyPort") or _COMFY_PORT_DEF)
    candidates = []
    for p in (configured, 6767, 8188):
        try:
            pi = int(p)
        except (TypeError, ValueError):
            continue
        if pi not in candidates:
            candidates.append(pi)
    for port in candidates:
        if comfy_probe(host, port):
            if adopt:
                _runtime["comfyPort"] = port
            return True
    return False


def comfy_reachable() -> bool:
    return discover_comfy(adopt=True)


def comfy_pid() -> int | None:
    if not COMFY_PID_FILE.is_file():
        return None
    try:
        raw = COMFY_PID_FILE.read_text(encoding="utf-8").strip() or "0"
        pid = int(raw)
        return pid if pid > 0 else None
    except Exception:
        return None


def available_comfy_roots() -> list[str]:
    roots: list[str] = []
    for p in QUICKY_ROOTS:
        path = Path(p)
        if path.is_dir() and (path / "main.py").is_file():
            roots.append(str(path))
    cur = str(_runtime.get("comfyRoot") or "")
    if cur and cur not in roots and Path(cur).is_dir() and (Path(cur) / "main.py").is_file():
        roots.insert(0, cur)
    return roots


def comfy_status() -> dict:
    running = discover_comfy(adopt=True)
    root = str(_runtime.get("comfyRoot") or "")
    return {
        "ok": True,
        "running": running,
        "pid": comfy_pid(),
        "host": _runtime.get("comfyHost"),
        "port": _runtime.get("comfyPort"),
        "url": comfy_base(),
        "root": root,
        "rootExists": Path(root).is_dir() if root else False,
        "availableRoots": available_comfy_roots(),
        "autoStartComfy": bool(_runtime.get("autoStartComfy", True)),
        "log": str(COMFY_LOG.relative_to(REPO_ROOT)) if COMFY_LOG.exists() else str(COMFY_LOG),
        "startScript": str(COMFY_START_SH),
        "stopScript": str(COMFY_STOP_SH),
    }


def start_comfy() -> dict:
    if discover_comfy(adopt=True):
        st = comfy_status()
        return {
            "ok": True,
            "already": True,
            "status": st,
            "message": "ComfyUI already running on :" + str(_runtime.get("comfyPort")),
        }
    if not COMFY_START_SH.is_file():
        return {"ok": False, "error": "Missing start script: " + str(COMFY_START_SH)}
    env = os.environ.copy()
    env["COMFY_HOST"] = str(_runtime.get("comfyHost"))
    env["COMFY_PORT"] = str(_runtime.get("comfyPort"))
    env["COMFY_ROOT"] = str(_runtime.get("comfyRoot"))
    try:
        proc = subprocess.run(
            ["bash", str(COMFY_START_SH)],
            cwd=str(REPO_ROOT),
            env=env,
            capture_output=True,
            text=True,
            timeout=90,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "ComfyUI start timed out"}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    for _ in range(40):
        if discover_comfy(adopt=True):
            return {
                "ok": True,
                "already": False,
                "status": comfy_status(),
                "message": "ComfyUI started on :" + str(_runtime.get("comfyPort")),
                "stdout": (proc.stdout or "").strip(),
            }
        time.sleep(0.25)
    return {
        "ok": False,
        "error": "ComfyUI started but not reachable yet",
        "stdout": (proc.stdout or "").strip(),
        "stderr": (proc.stderr or "").strip(),
        "status": comfy_status(),
    }


def stop_comfy() -> dict:
    if not COMFY_STOP_SH.is_file():
        return {"ok": False, "error": "Missing stop script: " + str(COMFY_STOP_SH)}
    env = os.environ.copy()
    env["COMFY_PORT"] = str(_runtime.get("comfyPort"))
    try:
        proc = subprocess.run(
            ["bash", str(COMFY_STOP_SH)],
            cwd=str(REPO_ROOT),
            env=env,
            capture_output=True,
            text=True,
            timeout=30,
        )
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    return {
        "ok": True,
        "message": "ComfyUI stop requested",
        "stdout": (proc.stdout or "").strip(),
        "status": comfy_status(),
    }


def ensure_comfy_running() -> bool:
    if comfy_reachable():
        return True
    if not _runtime.get("autoStartComfy", True):
        return False
    return bool(start_comfy().get("ok"))


def load_api_workflow(path: Path | None = None) -> dict:
    p = path or API_WORKFLOW
    with p.open("r", encoding="utf-8") as f:
        return json.load(f)


def build_prompt(
    positive: str,
    filename_prefix: str,
    width: int,
    height: int,
    seed: int | None = None,
    steps: int = 4,
    colors: int = 15,
    bg_hex: str = "#FF00FF",
    color_mode: bool = False,
) -> dict:
    wf = load_api_workflow()
    prefix = style_prefix(colors, bg_hex, color_mode)
    full = strip_gray_words(positive.strip()) if color_mode else positive.strip()
    if (not color_mode) and (full.lower().startswith(STYLE_PREFIX[:40].lower()) or full.lower().startswith("pixel art, 16-bit")):
        pass
    else:
        full = (prefix + ", " + full) if full else prefix
    gen_w = max(256, int(width or 512))
    gen_h = max(256, int(height or 512))
    noise_seed = int(seed) if seed is not None else random.randint(0, 2147483647)
    wf["74"]["inputs"]["text"] = full
    wf["66"]["inputs"]["width"] = gen_w
    wf["66"]["inputs"]["height"] = gen_h
    wf["62"]["inputs"]["steps"] = max(1, int(steps or 4))
    wf["62"]["inputs"]["width"] = gen_w
    wf["62"]["inputs"]["height"] = gen_h
    wf["73"]["inputs"]["noise_seed"] = noise_seed
    wf["9"]["inputs"]["filename_prefix"] = filename_prefix or "ships/vf_flux"
    return wf


def build_portrait_prompt(
    positive: str,
    filename_prefix: str,
    width: int,
    height: int,
    seed: int | None,
    steps: int,
    reference_name: str,
    direction=12,
    denoise: float = 1.0,
) -> dict:
    wf = load_api_workflow(PORTRAIT_WORKFLOW)
    full = positive.strip()
    if not full.lower().startswith("pixel art"):
        full = (PORTRAIT_STYLE_PREFIX + ", " + full) if full else PORTRAIT_STYLE_PREFIX
    gen_w = max(256, int(width or 512))
    gen_h = max(256, int(height or 576))
    # Keep 96:108 aspect when square was requested
    if gen_w == gen_h:
        gen_h = int(round(gen_w * 108 / 96))
    noise_seed = int(seed) if seed is not None else random.randint(0, 2147483647)
    pose = portrait_pose(direction)
    if pose:
        full = pose + ", " + full + ", " + pose
    wf["74"]["inputs"]["text"] = full
    wf["80"]["inputs"]["image"] = reference_name
    wf["81"]["inputs"]["width"] = gen_w
    wf["81"]["inputs"]["height"] = gen_h
    n_steps = max(1, int(steps or 4))
    d = max(0.05, min(1.0, float(denoise)))
    if d < 0.999:
        # Partial denoise: only the last part of the schedule runs, so the reference latent stays recognisable.
        n_steps = min(40, int(math.ceil(n_steps / d)))
        wf["90"] = {"class_type": "SplitSigmasDenoise", "inputs": {"sigmas": ["62", 0], "denoise": d}}
        wf["64"]["inputs"]["sigmas"] = ["90", 1]
    wf["62"]["inputs"]["steps"] = n_steps
    wf["62"]["inputs"]["width"] = gen_w
    wf["62"]["inputs"]["height"] = gen_h
    wf["73"]["inputs"]["noise_seed"] = noise_seed
    wf["9"]["inputs"]["filename_prefix"] = filename_prefix or "portraits/vf_flux"
    return wf


def build_portrait_text_prompt(
    positive: str,
    filename_prefix: str,
    width: int,
    height: int,
    seed: int | None,
    steps: int,
    direction=12,
) -> dict:
    """Portrait without a reference image: text-to-image through the sprite workflow."""
    wf = load_api_workflow()
    full = positive.strip()
    if not full.lower().startswith("pixel art"):
        full = (PORTRAIT_STYLE_PREFIX + ", " + full) if full else PORTRAIT_STYLE_PREFIX
    gen_w = max(256, int(width or 512))
    gen_h = max(256, int(height or 576))
    noise_seed = int(seed) if seed is not None else random.randint(0, 2147483647)
    pose = portrait_pose(direction)
    if pose:
        full = pose + ", " + full + ", " + pose
    wf["74"]["inputs"]["text"] = full
    wf["66"]["inputs"]["width"] = gen_w
    wf["66"]["inputs"]["height"] = gen_h
    wf["62"]["inputs"]["steps"] = max(1, int(steps or 4))
    wf["62"]["inputs"]["width"] = gen_w
    wf["62"]["inputs"]["height"] = gen_h
    wf["73"]["inputs"]["noise_seed"] = noise_seed
    wf["9"]["inputs"]["filename_prefix"] = filename_prefix or "portraits/vf_flux"
    return wf


_model_override: dict = {}


def apply_model_override(prompt: dict) -> None:
    """Swap UNET / text encoder / VAE in a workflow for the names picked in the UI.

    Without a pick, a workflow model that ComfyUI does not have falls back to an installed one
    (Flux3 Klein preferred), so rendering works on machines with a different model set.
    """
    keymap = {"UNETLoader": ("unet_name", "unet"), "CLIPLoader": ("clip_name", "clip"), "VAELoader": ("vae_name", "vae")}
    avail = None
    chosen = dict(_model_override)
    for node in prompt.values():
        spec = keymap.get(node.get("class_type")) if isinstance(node, dict) else None
        if not spec or chosen.get(spec[1]):
            continue
        if avail is None:
            try:
                avail = list_comfy_models()
            except Exception:
                avail = {}
        have = avail.get(spec[1]) or []
        cur = node.get("inputs", {}).get(spec[0])
        if have and cur not in have:
            pick = None
            if spec[1] == "unet":
                pick = next((n for n in have if "flux3" in n.lower() and "int8" in n.lower()), None) or next((n for n in have if "flux3" in n.lower()), None)
            elif spec[1] == "vae":
                pick = next((n for n in have if n.lower().startswith("flux2")), None)
            chosen[spec[1]] = pick or have[0]
    # The stand-in text encoder (Qwen3-VL) only pairs with the Flux3 Klein UNETs.
    if chosen.get("clip") and not _model_override.get("unet") and avail and "flux3" not in str(chosen.get("unet", "")).lower():
        f3 = [n for n in (avail.get("unet") or []) if "flux3" in n.lower()]
        if f3:
            chosen["unet"] = next((n for n in f3 if "int8" in n.lower()), f3[0])
    for node in prompt.values():
        spec = keymap.get(node.get("class_type")) if isinstance(node, dict) else None
        if spec and chosen.get(spec[1]):
            node.setdefault("inputs", {})[spec[0]] = chosen[spec[1]]
    # Flux3 UNETs need the flux3 text-encoder wiring.
    if "flux3" in str(chosen.get("unet", "")).lower() or any(
        isinstance(n, dict) and n.get("class_type") == "UNETLoader" and "flux3" in str(n.get("inputs", {}).get("unet_name", "")).lower()
        for n in prompt.values()
    ):
        for node in prompt.values():
            if isinstance(node, dict) and node.get("class_type") == "CLIPLoader":
                node.setdefault("inputs", {})["type"] = "flux3"


def list_comfy_models() -> dict:
    """Model files ComfyUI offers for the three loaders the Flux2 workflows use."""
    base = comfy_base()
    out = {}
    for key, cls, inp in (("unet", "UNETLoader", "unet_name"), ("clip", "CLIPLoader", "clip_name"), ("vae", "VAELoader", "vae_name")):
        try:
            info = http_json("GET", base + "/object_info/" + cls, timeout=10.0)
            req = ((info.get(cls) or {}).get("input") or {}).get("required") or {}
            out[key] = list((req.get(inp) or [[]])[0])
        except Exception:
            out[key] = []
    return out


# ---- Live denoise preview: ComfyUI websocket -> progress + latest preview frame --------------------------------------
PROGRESS = {"active": False, "value": 0, "max": 0, "seq": 0, "preview": None, "fmt": "jpeg", "node": None}
_progress_thread = None


def _ws_read_exact(sock, n: int) -> bytes:
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("ws closed")
        buf += chunk
    return buf


def _ws_messages(host: str, port: int, path: str):
    """Minimal stdlib websocket client: yields ('text'|'binary', payload) messages."""
    import base64 as _b64
    sock = socket.create_connection((host, port), timeout=10)
    try:
        key = _b64.b64encode(os.urandom(16)).decode()
        sock.sendall((
            "GET %s HTTP/1.1\r\nHost: %s:%d\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
            "Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n" % (path, host, port, key)
        ).encode())
        head = b""
        while b"\r\n\r\n" not in head:
            head += sock.recv(1024)
            if not head:
                raise ConnectionError("no handshake")
        if b" 101 " not in head.split(b"\r\n", 1)[0]:
            raise ConnectionError("ws handshake refused")
        sock.settimeout(None)
        data, kind = b"", None
        while True:
            b0, b1 = _ws_read_exact(sock, 2)
            op, fin, ln = b0 & 0x0F, b0 & 0x80, b1 & 0x7F
            if ln == 126:
                ln = struct.unpack(">H", _ws_read_exact(sock, 2))[0]
            elif ln == 127:
                ln = struct.unpack(">Q", _ws_read_exact(sock, 8))[0]
            payload = _ws_read_exact(sock, ln) if ln else b""
            if op == 8:
                return
            if op == 9:   # ping -> masked pong
                mask = os.urandom(4)
                sock.sendall(bytes([0x8A, 0x80 | len(payload)]) + mask + bytes(c ^ mask[i % 4] for i, c in enumerate(payload)))
                continue
            if op in (1, 2):
                kind, data = ("text" if op == 1 else "binary"), payload
            elif op == 0:
                data += payload
            if fin and kind and op in (0, 1, 2):
                yield kind, data
                data, kind = b"", None
    finally:
        try:
            sock.close()
        except Exception:
            pass


def _progress_loop():
    from urllib.parse import urlparse
    while True:
        try:
            u = urlparse(comfy_base())
            for kind, payload in _ws_messages(u.hostname or "127.0.0.1", u.port or 8188, "/ws?clientId=" + CLIENT_ID):
                if kind == "binary":
                    if len(payload) > 8 and struct.unpack(">I", payload[:4])[0] == 1:
                        fmt = struct.unpack(">I", payload[4:8])[0]
                        PROGRESS["preview"] = payload[8:]
                        PROGRESS["fmt"] = "png" if fmt == 2 else "jpeg"
                        PROGRESS["seq"] += 1
                    continue
                try:
                    msg = json.loads(payload.decode("utf-8"))
                except Exception:
                    continue
                t, d = msg.get("type"), msg.get("data") or {}
                if t == "execution_start":
                    PROGRESS.update(active=True, value=0, max=0, preview=None)
                    PROGRESS["seq"] += 1
                elif t == "progress":
                    PROGRESS.update(active=True, value=int(d.get("value") or 0), max=int(d.get("max") or 0), node=d.get("node"))
                elif t in ("execution_success", "execution_error", "execution_interrupted"):
                    PROGRESS["active"] = False
        except Exception:
            time.sleep(2.0)


def ensure_progress_thread() -> None:
    global _progress_thread
    if _progress_thread is None or not _progress_thread.is_alive():
        _progress_thread = threading.Thread(target=_progress_loop, daemon=True)
        _progress_thread.start()


CANCEL_EPOCH = 0   # bumped by /api/interrupt: running queue_and_wait calls stop waiting


def queue_and_wait(prompt: dict, timeout_s: float = 300.0) -> dict:
    epoch = CANCEL_EPOCH
    base = comfy_base()
    ensure_progress_thread()
    PROGRESS.update(active=True, value=0, max=0, preview=None)
    PROGRESS["seq"] += 1
    apply_model_override(prompt)
    result = http_json(
        "POST",
        base + "/prompt",
        # Ask for the live denoise frames: ComfyUI sends none unless it was started with --preview-method.
        {"prompt": prompt, "client_id": CLIENT_ID, "extra_data": {"preview_method": "latent2rgb"}},
        timeout=30.0,
    )
    prompt_id = result.get("prompt_id")
    if not prompt_id:
        raise RuntimeError("ComfyUI queue failed: " + json.dumps(result)[:400])
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        if CANCEL_EPOCH != epoch:
            raise RuntimeError("cancelled")
        hist = http_json("GET", base + "/history/" + str(prompt_id), timeout=10.0)
        entry = hist.get(str(prompt_id)) if isinstance(hist, dict) else None
        if entry:
            status = entry.get("status") or {}
            status_str = str(status.get("status_str") or "")
            if status.get("status_str") == "error" or status_str == "error":
                msgs = status.get("messages") or entry.get("messages") or []
                raw = json.dumps(msgs)
                if "mat1 and mat2 shapes cannot be multiplied" in raw and "CLIPTextEncode" in raw:
                    raise RuntimeError(
                        "Model and text encoder do not match (the FLUX3 klein models need a bigger text encoder than the "
                        "installed 4B one). Set MODEL back to default / flux-2-klein-4b-fp8 and CLIP to default in RENDER."
                    )
                raise RuntimeError("ComfyUI job error: " + raw[:500])
            outputs = entry.get("outputs")
            if outputs and (status.get("completed") is True or status_str == "success" or True):
                # Prefer when images exist
                for node_out in outputs.values():
                    if node_out.get("images"):
                        return entry
        time.sleep(0.4)
    raise TimeoutError("ComfyUI generation timed out")


def fetch_image_bytes(entry: dict) -> bytes:
    base = comfy_base()
    outputs = entry.get("outputs") or {}
    for node_out in outputs.values():
        images = node_out.get("images") or []
        if not images:
            continue
        img = images[0]
        filename = img.get("filename")
        if not filename:
            continue
        subfolder = img.get("subfolder") or ""
        img_type = img.get("type") or "output"
        url = (
            base
            + "/view?filename="
            + filename
            + "&subfolder="
            + subfolder
            + "&type="
            + img_type
        )
        req = Request(url, method="GET")
        with urlopen(req, timeout=60.0) as resp:
            return resp.read()
    raise RuntimeError("No image in ComfyUI outputs")


def ensure_pil() -> None:
    if Image is None:
        raise RuntimeError(
            "Pillow required. Install: pip install Pillow  (or use ComfyUI venv)"
        )


def color_dist(a, b) -> int:
    return abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2])


def make_transparent(img, key_rgb: tuple[int, int, int] | None = None):
    """Remove key color + corner-connected near-background → RGBA."""
    ensure_pil()
    key = key_rgb or MAGENTA
    rgba = img.convert("RGBA")
    pixels = rgba.load()
    w, h = rgba.size
    corners = [
        pixels[0, 0][:3],
        pixels[w - 1, 0][:3],
        pixels[0, h - 1][:3],
        pixels[w - 1, h - 1][:3],
    ]
    bg_r = sum(c[0] for c in corners) // 4
    bg_g = sum(c[1] for c in corners) // 4
    bg_b = sum(c[2] for c in corners) // 4

    def is_bg_like(rgb) -> bool:
        if color_dist(rgb, key) <= MAGENTA_TOL:
            return True
        return color_dist(rgb, (bg_r, bg_g, bg_b)) <= BG_TOL

    visited = set()
    transparent = set()
    stack = [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]
    while stack:
        x, y = stack.pop()
        if (x, y) in visited or x < 0 or y < 0 or x >= w or y >= h:
            continue
        visited.add((x, y))
        r, g, b, a = pixels[x, y]
        if not is_bg_like((r, g, b)):
            continue
        transparent.add((x, y))
        stack.extend([(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)])
    for x, y in transparent:
        pixels[x, y] = (0, 0, 0, 0)
    return rgba


def flood_key(img, key_rgb=None):
    """Border-connected key removal by colour DIRECTION (Cb/Cr), not by distance: handles gradients and darker / lighter
    variants of the key background (old Asset-Gen files carry 195,17,101 … 245,9,123 instead of 255,0,255). Hard alpha out."""
    ensure_pil()
    key = key_rgb or MAGENTA
    rgba = img.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size

    def cbcr(r, g, b):
        return (-0.169 * r - 0.331 * g + 0.5 * b), (0.5 * r - 0.419 * g - 0.081 * b)

    kcb, kcr = cbcr(*key[:3])
    kmag = (kcb * kcb + kcr * kcr) ** 0.5 or 1.0

    def is_key(x, y):
        r, g, b, a = px[x, y]
        if a < 128:
            return True
        if color_dist((r, g, b), key) <= 140:
            return True
        cb, cr = cbcr(r, g, b)
        m = (cb * cb + cr * cr) ** 0.5
        return m >= 30 and (cb * kcb + cr * kcr) / (m * kmag) >= 0.82 and max(r, b) >= 120

    seen = bytearray(w * h)
    stack = []
    for x in range(w):
        stack += [(x, 0), (x, h - 1)]
    for y in range(h):
        stack += [(0, y), (w - 1, y)]
    gone = []
    while stack:
        x, y = stack.pop()
        if x < 0 or y < 0 or x >= w or y >= h or seen[y * w + x]:
            continue
        seen[y * w + x] = 1
        if not is_key(x, y):
            continue
        gone.append((x, y))
        stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    for x, y in gone:
        px[x, y] = (0, 0, 0, 0)
    return rgba


def flood_border_background(img, tol: int = 90):
    """Icons must be cut free even when the model ignored the key colour: if most of the picture border is still opaque
    and about one colour, flood that colour (with a generous tolerance) in from the border and make it transparent."""
    ensure_pil()
    rgba = img.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size
    border = [(x, 0) for x in range(w)] + [(x, h - 1) for x in range(w)] + [(0, y) for y in range(h)] + [(w - 1, y) for y in range(h)]
    opaque = [px[x, y][:3] for x, y in border if px[x, y][3] >= 128]
    if len(opaque) < len(border) * 0.6:
        return rgba          # background is already gone
    rs, gs, bs = sorted(c[0] for c in opaque), sorted(c[1] for c in opaque), sorted(c[2] for c in opaque)
    med = (rs[len(rs) // 2], gs[len(gs) // 2], bs[len(bs) // 2])
    near = sum(1 for c in opaque if color_dist(c, med) <= tol)
    if near < len(opaque) * 0.7:
        return rgba          # border is not one background colour: leave the picture alone
    seen = bytearray(w * h)
    stack = list(border)
    while stack:
        x, y = stack.pop()
        if x < 0 or y < 0 or x >= w or y >= h or seen[y * w + x]:
            continue
        seen[y * w + x] = 1
        r, g, b, a = px[x, y]
        if a >= 128 and color_dist((r, g, b), med) > tol:
            continue
        px[x, y] = (0, 0, 0, 0)
        stack += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    return rgba


def punch_magenta_fringe(img, key_rgb: tuple[int, int, int] | None = None):
    """Clean up leftover near-key fringe from resize/quantize, without eating
    the character: flood-fills OUT from the already-transparent region only,
    so a magenta/pink detail that isn't touching the background survives."""
    ensure_pil()
    key = key_rgb or MAGENTA
    rgba = img.convert("RGBA")
    pixels = rgba.load()
    w, h = rgba.size
    visited = set()
    stack = []
    for y in range(h):
        for x in range(w):
            if pixels[x, y][3] == 0:
                visited.add((x, y))
                stack.append((x, y))
    while stack:
        x, y = stack.pop()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if (nx, ny) in visited or nx < 0 or ny < 0 or nx >= w or ny >= h:
                continue
            visited.add((nx, ny))
            r, g, b, a = pixels[nx, ny]
            if a == 0:
                stack.append((nx, ny))
                continue
            if color_dist((r, g, b), key) <= MAGENTA_TOL:
                pixels[nx, ny] = (0, 0, 0, 0)
                stack.append((nx, ny))
    return rgba


def is_key_hue(r: int, g: int, b: int) -> bool:
    """Magenta / pink / purple-red of any brightness: the key colour or a blend of it with the subject."""
    return r - g > 28 and b - g > 14 and min(r, b) - g > 14


def drop_key_hue(img):
    """Gray sprites have no legitimate magenta: remove key-hued pixels everywhere, also pockets the border fill never reaches."""
    ensure_pil()
    rgba = img.convert("RGBA")
    pixels = rgba.load()
    w, h = rgba.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = pixels[x, y]
            if a and is_key_hue(r, g, b):
                pixels[x, y] = (0, 0, 0, 0)
    return rgba


def mirror_symmetric(png: bytes) -> bytes:
    """Hull body parts are left/right symmetric: mirror the fuller half over the other one."""
    ensure_pil()
    img = Image.open(io.BytesIO(png)).convert("RGBA")
    w, h = img.size
    half = (w + 1) // 2
    alpha = img.getchannel("A")
    count = lambda box: sum(1 for a in alpha.crop(box).tobytes() if a >= 128)
    if count((w - half, 0, w, h)) > count((0, 0, half, h)):
        img = img.transpose(Image.FLIP_LEFT_RIGHT)
    left = img.crop((0, 0, half, h))
    img.paste(left.transpose(Image.FLIP_LEFT_RIGHT), (w - half, 0))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def force_grayscale(img, key_rgb: tuple[int, int, int] | None = None):
    """Collapse RGB to luminance; drop residual chroma; keep alpha."""
    ensure_pil()
    key = key_rgb or MAGENTA
    rgba = img.convert("RGBA")
    pixels = rgba.load()
    w, h = rgba.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = pixels[x, y]
            if a == 0:
                continue
            if color_dist((r, g, b), key) <= MAGENTA_TOL:
                pixels[x, y] = (0, 0, 0, 0)
                continue
            yv = int(round(0.299 * r + 0.587 * g + 0.114 * b))
            pixels[x, y] = (yv, yv, yv, a)
    return rgba


def quantize_grays(img, colors: int = 15):
    """Snap opaque luma to N evenly spaced gray levels (BG/alpha untouched)."""
    ensure_pil()
    n = max(2, min(15, int(colors or 15)))
    levels = []
    for i in range(n):
        shade = int(round(i * 255.0 / (n - 1))) if n > 1 else 128
        levels.append(shade)
    rgba = img.convert("RGBA")
    pixels = rgba.load()
    w, h = rgba.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = pixels[x, y]
            if a == 0:
                continue
            best, best_d = levels[0], abs(r - levels[0])
            for lv in levels[1:]:
                d = abs(r - lv)
                if d < best_d:
                    best, best_d = lv, d
            pixels[x, y] = (best, best, best, a)
    return rgba


def nearest_resize(img, size: int):
    ensure_pil()
    s = max(1, int(size))
    return img.resize((s, s), Image.NEAREST)


def opaque_bbox(img, alpha_min: int = 12) -> tuple[int, int, int, int] | None:
    """Return (left, top, right, bottom) inclusive-exclusive bbox of opaque pixels."""
    ensure_pil()
    rgba = img.convert("RGBA")
    alpha = rgba.getchannel("A").point(lambda a: 255 if a >= alpha_min else 0)
    box = alpha.getbbox()
    return box


def crop_content_square(img, pad_frac: float = 0.08):
    """Crop to opaque content, pad to square so nearest downscale keeps shape."""
    ensure_pil()
    rgba = img.convert("RGBA")
    box = opaque_bbox(rgba)
    if not box:
        return rgba
    left, top, right, bottom = box
    w = right - left
    h = bottom - top
    pad = int(round(max(w, h) * float(pad_frac)))
    left = max(0, left - pad)
    top = max(0, top - pad)
    right = min(rgba.size[0], right + pad)
    bottom = min(rgba.size[1], bottom + pad)
    cropped = rgba.crop((left, top, right, bottom))
    cw, ch = cropped.size
    side = max(cw, ch)
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    ox = (side - cw) // 2
    oy = (side - ch) // 2
    square.paste(cropped, (ox, oy))
    return square


def quantize_colors(img, colors: int = 15):
    """Colour mode: reduce the opaque pixels to N adaptive palette colours (alpha untouched)."""
    ensure_pil()
    n = max(2, min(64, int(colors or 15)))
    rgba = img.convert("RGBA")
    alpha = rgba.getchannel("A")
    q = rgba.convert("RGB").quantize(colors=n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    out = q.convert("RGBA")
    out.putalpha(alpha)
    return out


def process_glyph(raw: bytes, bg_hex: str = "#FF00FF", out_size: int = 16) -> bytes:
    """Ability icons in the game's own look: out_size x out_size hard-edged glyph with three gray levels, tinted in-engine."""
    ensure_pil()
    key = parse_hex_color(bg_hex, MAGENTA)
    img = Image.open(io.BytesIO(raw))
    img = make_transparent(img, key)
    img = flood_key(img, key)
    img = flood_border_background(img)
    img = force_grayscale(img, key)
    img = crop_content_square(img, pad_frac=0.04)
    inner = max(4, out_size - 2)                         # 1px free margin like the built-in icons
    small = img.resize((inner, inner), Image.Resampling.BOX)
    px = small.load()
    lum = [px[x, y][0] for y in range(inner) for x in range(inner) if px[x, y][3] >= 110]
    lo, hi = (min(lum), max(lum)) if lum else (0, 255)
    out = Image.new("RGBA", (out_size, out_size), (0, 0, 0, 0))
    for y in range(inner):
        for x in range(inner):
            v, _g, _b, a = px[x, y]
            if a < 110:
                continue
            t = 1.0 if hi == lo else (v - lo) / float(hi - lo)
            g = 255 if t > 0.62 else (187 if t > 0.28 else 136)   # sprite levels 15 / 11 / 8
            out.putpixel((x + 1, y + 1), (g, g, g, 255))
    buf = io.BytesIO()
    out.save(buf, format="PNG")
    return buf.getvalue()


def process_station_sheet(raw: bytes, out_size: int = 192, colors: int = 15, bg_hex: str = "#FF00FF", count: int = 3):
    """One picture with all build-out stages side by side -> (sheet png, one png per stage).
    Scale and gray levels are shared by all stages, so they stay consistent with each other."""
    ensure_pil()
    key = parse_hex_color(bg_hex, MAGENTA)
    img = Image.open(io.BytesIO(raw))
    img = make_transparent(img, key)
    img = flood_key(img, key)
    img = flood_border_background(img)
    img = force_grayscale(img, key).convert("RGBA")
    width, height = img.size
    solid = img.getchannel("A").point(lambda a: 255 if a >= 12 else 0)
    filled = [solid.crop((x, 0, x + 1, height)).histogram()[255] for x in range(width)]
    # Cut at the emptiest column around every 1/count mark (nearest to the mark on ties).
    cuts = [0]
    for i in range(1, count):
        mark = width * i // count
        span = width // (count * 3)
        cuts.append(min(range(mark - span, mark + span), key=lambda x: (filled[x], abs(x - mark))))
    cuts.append(width)
    parts = []
    for i in range(count):
        part = img.crop((cuts[i], 0, cuts[i + 1], height))
        box = opaque_bbox(part)
        if not box:
            raise ValueError("Station stage %d is empty - generate again" % (i + 1))
        parts.append(part.crop(box))
    side = int(round(max(max(p.size) for p in parts) * 1.14))
    out = max(32, int(out_size or 192))
    sheet = Image.new("RGBA", (out * count, out), (0, 0, 0, 0))
    for i, part in enumerate(parts):
        cell = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        # Common baseline: the hangar mouth sits at the same height in every stage.
        cell.paste(part, ((side - part.size[0]) // 2, int(side * 0.93) - part.size[1]))
        # Average the area (picking single pixels turns fine detail into noise), then make the outline hard again.
        small = cell.resize((out, out), Image.Resampling.BOX)
        small.putalpha(small.getchannel("A").point(lambda a: 255 if a >= 128 else 0))
        sheet.paste(small, (out * i, 0))
    sheet = punch_magenta_fringe(quantize_grays(sheet, min(colors, 8)), key)

    def png(picture):
        buf = io.BytesIO()
        picture.save(buf, format="PNG")
        return buf.getvalue()

    return png(sheet), [png(sheet.crop((out * i, 0, out * (i + 1), out))) for i in range(count)]


def process_image(raw: bytes, out_size: int = 64, colors: int = 15, bg_hex: str = "#FF00FF", color_mode: bool = False) -> bytes:
    ensure_pil()
    key = parse_hex_color(bg_hex, MAGENTA)
    img = Image.open(io.BytesIO(raw))
    img = make_transparent(img, key)
    img = flood_key(img, key)            # darker / lighter / gradient variants of the key colour (by hue direction)
    img = flood_border_background(img)   # backgrounds the model painted in another colour (grey, dark, ...)
    if not color_mode:
        if (key[0] > 200 and key[2] > 200 and key[1] < 60):
            img = drop_key_hue(img)
        img = force_grayscale(img, key)
    img = crop_content_square(img)
    side = max(1, int(out_size or 64))
    # Soft box downscale then nearest snap when source is much larger
    cw, ch = img.size
    if max(cw, ch) > side * 2:
        mid = max(side * 2, int(max(cw, ch) * 0.5))
        img = img.resize((mid, mid), Image.Resampling.BOX)
    img = nearest_resize(img, side)
    img = quantize_colors(img, colors) if color_mode else quantize_grays(img, colors)
    # Punch leftover fully-magenta fringe (border-connected only — keeps magenta/pink character detail intact)
    img = punch_magenta_fringe(img, key)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def process_scene(raw: bytes, out_w: int = 640, out_h: int = 360, colors: int = 24) -> bytes:
    """Full-frame colour scene (screen backgrounds): no keying, no cropping, no grayscale; just resize + palette."""
    ensure_pil()
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    out_w = max(16, int(out_w or 640))
    out_h = max(16, int(out_h or 360))
    if img.size[0] > out_w * 2:
        img = img.resize((out_w * 2, out_h * 2), Image.Resampling.BOX)
    img = img.resize((out_w, out_h), Image.Resampling.BOX)
    n = max(4, min(256, int(colors or 24)))
    img = img.quantize(colors=n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGBA")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def clean_portrait_alpha(img, key):
    """Make a keyed portrait usable as an overlay on the animated backdrop: hard alpha (no semi-transparent
    fragments), key-colour fringe/spill stripped from the silhouette edge, loose specks removed."""
    ensure_pil()
    rgba = img.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size
    # 1. hard alpha
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            px[x, y] = (r, g, b, 255 if a >= 128 else 0)

    def keyish(r, g, b):
        # near the key colour, magenta-leaning, or pointing the same way in Cb/Cr (dark/light/blended key, any brightness)
        if color_dist((r, g, b), key) <= MAGENTA_TOL + 90 or (r - g > 45 and b - g > 30 and min(r, b) - g > 40):
            return True
        cb, cr = _cbcr(r, g, b)
        m = (cb * cb + cr * cr) ** 0.5
        return m >= 22 and (cb * kcb + cr * kcr) / (m * kmag) >= 0.80

    def touches_clear(x, y):
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if not dx and not dy:
                    continue
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3] == 0:
                    return True
        return False

    def _cbcr(r, g, b):
        return (-0.169 * r - 0.331 * g + 0.5 * b), (0.5 * r - 0.419 * g - 0.081 * b)

    kcb, kcr = _cbcr(*key[:3])
    kmag = (kcb * kcb + kcr * kcr) ** 0.5 or 1.0

    # 1b. enclosed key leftovers anywhere in the picture (pockets between spikes / arm and body that the border flood fill
    #     never reached): bright pixels whose Cb/Cr direction is the key's. Dark purple shading is not touched (max(r, b) >= 170).
    def strict_key(r, g, b):
        if max(r, b) < 170:
            return False
        cb, cr = _cbcr(r, g, b)
        m = (cb * cb + cr * cr) ** 0.5
        return m >= 35 and (cb * kcb + cr * kcr) / (m * kmag) >= 0.92

    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a and strict_key(r, g, b):
                px[x, y] = (0, 0, 0, 0)

    # 2. strip fringe: repeated passes over edge pixels (8 neighbours, touching transparency) that lean towards the key colour
    for _ in range(10):
        kill = []
        for y in range(h):
            for x in range(w):
                if px[x, y][3] == 0:
                    continue
                # image border is not an edge: the bust runs off the frame there
                if x in (0, w - 1) or y == h - 1:
                    continue
                if touches_clear(x, y):
                    r, g, b, _a = px[x, y]
                    if keyish(r, g, b):
                        kill.append((x, y))
        if not kill:
            break
        for x, y in kill:
            px[x, y] = (0, 0, 0, 0)
    # 3. keep only the main body and parts of it (drop specks < 4% of the largest component)
    seen = [[False] * w for _ in range(h)]
    comps = []
    for y in range(h):
        for x in range(w):
            if seen[y][x] or px[x, y][3] == 0:
                continue
            stack, cells = [(x, y)], []
            seen[y][x] = True
            while stack:
                cx, cy = stack.pop()
                cells.append((cx, cy))
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h and not seen[ny][nx] and px[nx, ny][3] != 0:
                        seen[ny][nx] = True
                        stack.append((nx, ny))
            comps.append(cells)
    if comps:
        biggest = max(len(c) for c in comps)
        for cells in comps:
            if len(cells) < biggest * 0.04:
                for x, y in cells:
                    px[x, y] = (0, 0, 0, 0)
    # despill: leftover magenta tint within 2 px of the silhouette is neutralised (not removed)
    near = set()
    for y in range(h):
        for x in range(w):
            if px[x, y][3] and touches_clear(x, y):
                near.add((x, y))
    ring = set(near)
    for (x, y) in near:
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and px[nx, ny][3]:
                    ring.add((nx, ny))
    for (x, y) in ring:
        r, g, b, a = px[x, y]
        ex = min(r, b) - g
        if ex > 8:
            px[x, y] = (r - ex, min(255, int(g + ex * 0.35)), b - ex, a)
    # global despill: the magenta background tints the WHOLE figure (rim light, reflections, glow). Remove the key-coloured
    # share of every pixel where red and blue are balanced (key-like); violet / indigo (blue >> red) is left alone.
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if not a:
                continue
            ex = min(r, b) - g
            hi = max(r, b)
            if ex > 10 and hi and min(r, b) / float(hi) >= 0.72:
                px[x, y] = (r - ex, min(255, int(g + ex * 0.35)), b - ex, a)
    return rgba


def process_portrait_image(
    raw: bytes,
    out_w: int = 96,
    out_h: int = 108,
    colors: int = 24,
    bg_hex: str = "#FF00FF",
) -> bytes:
    """Color pixel portrait: chroma-key, crop, nearest resize to bust size. The bust is anchored on the bottom edge
    (like the voxel portraits) with a hard, clean alpha so it can sit on the animated faction backdrop."""
    ensure_pil()
    key = parse_hex_color(bg_hex, MAGENTA)
    img = Image.open(io.BytesIO(raw))
    img = make_transparent(img, key)
    img = flood_key(img, key)
    img = punch_magenta_fringe(img, key)
    box = opaque_bbox(img)
    if box:
        left, top, right, bottom = box
        pad = int(round(max(right - left, bottom - top) * 0.03))
        left = max(0, left - pad)
        top = max(0, top - pad)
        right = min(img.size[0], right + pad)
        # bottom stays the lowest opaque row: the bust is then anchored on the output's bottom edge
        img = img.crop((left, top, right, bottom))
    tw = max(16, int(out_w or 96))
    th = max(16, int(out_h or 108))
    cw, ch = img.size
    # Fill the frame: the bust spans the full width (shoulders touch the sides); if that is taller than the frame the
    # lower part runs off the bottom edge (top-aligned crop below keeps the head).
    scale = tw / max(1, cw)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    if max(cw, ch) > max(tw, th) * 2:
        try:
            img = mode_downscale(img, nw, nh, colors)   # crisp pixel art (needs numpy, which the ComfyUI venv has)
        except Exception:
            img = img.resize((nw, nh), Image.Resampling.BOX)
    else:
        img = img.resize((nw, nh), Image.NEAREST)
    canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    if nh > th:
        img = img.crop((0, 0, nw, th))
        nh = th
    canvas.paste(img, ((tw - nw) // 2, th - nh), img)        # bottom-anchored
    canvas = clean_portrait_alpha(canvas, key)
    # Light colour quantize (keep chroma), alpha stays hard
    n = max(8, min(48, int(colors or 24)))
    ca = canvas.split()[3]
    q = canvas.convert("RGB").quantize(colors=n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGBA")
    q.putalpha(ca)
    q = clean_portrait_alpha(q, key)
    q = fill_bottom(q)
    buf = io.BytesIO()
    q.save(buf, format="PNG")
    return buf.getvalue()


def _shift_hex(hex_color: str, amount: float) -> tuple[int, int, int]:
    h = str(hex_color or "#000000").lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    n = int(h, 16)
    r, g, b = (n >> 16) & 255, (n >> 8) & 255, n & 255

    def ch(v: int) -> int:
        if amount < 0:
            return max(0, min(255, int(round(v * (1 + amount)))))
        return max(0, min(255, int(round(v + (255 - v) * amount))))

    return ch(r), ch(g), ch(b)


def bezel_palette_rgb(palette: dict | None) -> list[tuple[int, int, int]]:
    p = palette or {}
    hull = str(p.get("hull") or "#131a26")
    lit = str(p.get("lit") or p.get("hull_lit") or "#2a3a52")
    dark = str(p.get("dark") or p.get("hull_dark") or "#05080e")
    accent = str(p.get("accent") or "#c9a24a")
    return [
        _shift_hex(dark, 0),
        _shift_hex(hull, 0),
        _shift_hex(lit, 0),
        _shift_hex(hull, -0.38),
        _shift_hex(hull, 0.34),
        _shift_hex(accent, -0.4),
        _shift_hex(accent, 0),
        _shift_hex(accent, 0.35),
    ]


def build_bezel_prompt(
    positive: str,
    filename_prefix: str,
    width: int,
    height: int,
    seed: int | None,
    steps: int,
    faction: str,
    part: str,
) -> dict:
    wf = load_api_workflow(BEZEL_WORKFLOW if BEZEL_WORKFLOW.is_file() else API_WORKFLOW)
    fac = BEZEL_FACTION_HINTS.get(faction, faction or "sci-fi")
    part_h = BEZEL_PART_HINTS.get(part, BEZEL_PART_HINTS["full"])
    user = (positive or "").strip()
    full = ", ".join(
        x for x in (BEZEL_STYLE, fac, part_h, user) if x
    )
    gen_w = max(256, int(width or 512))
    gen_h = max(256, int(height or gen_w))
    noise_seed = int(seed) if seed is not None else random.randint(0, 2147483647)
    wf["74"]["inputs"]["text"] = full
    wf["66"]["inputs"]["width"] = gen_w
    wf["66"]["inputs"]["height"] = gen_h
    wf["62"]["inputs"]["steps"] = max(1, int(steps or 4))
    wf["62"]["inputs"]["width"] = gen_w
    wf["62"]["inputs"]["height"] = gen_h
    wf["73"]["inputs"]["noise_seed"] = noise_seed
    wf["9"]["inputs"]["filename_prefix"] = filename_prefix or "ui/vf_bezel"
    return wf


def process_bezel_image(
    raw: bytes,
    out_size: int = BEZEL_GRID,
    part: str = "full",
    palette: dict | None = None,
    bg_hex: str = "#FF00FF",
) -> tuple[bytes, list[int]]:
    """Snap Flux output to GRID×GRID hollow band + 8-tone faction palette."""
    ensure_pil()
    key = parse_hex_color(bg_hex, MAGENTA)
    img = Image.open(io.BytesIO(raw)).convert("RGBA")
    img = make_transparent(img, key)
    side = max(BEZEL_SLICE * 2, int(out_size or BEZEL_GRID))
    if part == "corner":
        side = BEZEL_SLICE
    elif part in ("edge", "topstrip"):
        # Keep square staging preview; editor/stamps crop regions.
        side = BEZEL_GRID if part == "topstrip" else BEZEL_GRID
    cw, ch = img.size
    if max(cw, ch) > side * 2:
        mid = max(side * 2, int(max(cw, ch) * 0.5))
        img = img.resize((mid, mid), Image.Resampling.BOX)
    img = img.resize((side, side), Image.NEAREST)
    tones = bezel_palette_rgb(palette)
    px = img.load()
    cells: list[int] = [0] * (side * side)
    for y in range(side):
        for x in range(side):
            r, g, b, a = px[x, y]
            if a < 40 or (r > 200 and g < 60 and b > 200):
                px[x, y] = (0, 0, 0, 0)
                cells[y * side + x] = 0
                continue
            best_i = 1
            best_d = 1 << 30
            for i, (tr, tg, tb) in enumerate(tones, start=1):
                d = (r - tr) ** 2 + (g - tg) ** 2 + (b - tb) ** 2
                if d < best_d:
                    best_d = d
                    best_i = i
            # Enforce hollow band for full frames at GRID size.
            if part == "full" and side >= BEZEL_GRID:
                in_band = x < BEZEL_SLICE or y < BEZEL_SLICE or x >= side - BEZEL_SLICE or y >= side - BEZEL_SLICE
                if not in_band:
                    px[x, y] = (0, 0, 0, 0)
                    cells[y * side + x] = 0
                    continue
            tr, tg, tb = tones[best_i - 1]
            px[x, y] = (tr, tg, tb, 255)
            cells[y * side + x] = best_i
    # Upscale corner/edge previews to GRID hollow for editor merge convenience.
    if part == "corner" and side == BEZEL_SLICE:
        canvas = Image.new("RGBA", (BEZEL_GRID, BEZEL_GRID), (0, 0, 0, 0))
        for oy, ox in ((0, 0), (0, BEZEL_GRID - BEZEL_SLICE), (BEZEL_GRID - BEZEL_SLICE, 0), (BEZEL_GRID - BEZEL_SLICE, BEZEL_GRID - BEZEL_SLICE)):
            # Mirror corner into four corners
            tile = img
            if ox > 0:
                tile = tile.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            if oy > 0:
                tile = tile.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            canvas.paste(tile, (ox, oy), tile)
        img = canvas
        cells = [0] * (BEZEL_GRID * BEZEL_GRID)
        px = img.load()
        for y in range(BEZEL_GRID):
            for x in range(BEZEL_GRID):
                r, g, b, a = px[x, y]
                if a < 40:
                    continue
                best_i = 1
                best_d = 1 << 30
                for i, (tr, tg, tb) in enumerate(tones, start=1):
                    d = (r - tr) ** 2 + (g - tg) ** 2 + (b - tb) ** 2
                    if d < best_d:
                        best_d = d
                        best_i = i
                cells[y * BEZEL_GRID + x] = best_i
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue(), cells


def bezel_cells_to_svg(cells: list, palette: dict, n: int = BEZEL_GRID) -> str:
    """RLE SVG matching tools/gen-bezel-art.py grid_to_svg output."""
    tones = bezel_palette_rgb(palette)
    tone_hex = {
        i + 1: "#%02x%02x%02x" % tones[i]
        for i in range(len(tones))
    }
    by_tone: dict[int, list[str]] = {}
    n = max(1, int(n or BEZEL_GRID))
    flat = list(cells or [])
    if len(flat) < n * n:
        flat = flat + [0] * (n * n - len(flat))
    for y in range(n):
        x = 0
        while x < n:
            t = int(flat[y * n + x] or 0)
            if not t:
                x += 1
                continue
            w = 1
            while x + w < n and int(flat[y * n + x + w] or 0) == t:
                w += 1
            by_tone.setdefault(t, []).append(f"M{x} {y}h{w}v1h-{w}z")
            x += w
    body = []
    for t in sorted(by_tone.keys()):
        hex_c = tone_hex.get(t)
        if not hex_c:
            continue
        body.append(f"<path fill='{hex_c}' d='{''.join(by_tone[t])}'/>")
    return (
        f"<svg xmlns='http://www.w3.org/2000/svg' width='{n}' height='{n}' "
        f"viewBox='0 0 {n} {n}' shape-rendering='crispEdges'>"
        + "".join(body)
        + "</svg>"
    )


def png_to_data_url(png: bytes) -> str:
    return "data:image/png;base64," + base64.b64encode(png).decode("ascii")


def safe_repo_path(rel: str) -> Path:
    rel = str(rel).replace("\\", "/").lstrip("/")
    if ".." in rel.split("/"):
        raise ValueError("Invalid path")
    dest = (REPO_ROOT / rel).resolve()
    if not str(dest).startswith(str(REPO_ROOT.resolve())):
        raise ValueError("Path outside repo")
    return dest


ORIGINALS_DIR = REPO_ROOT / "assets" / "_originals"


def backup_original(dest: Path) -> None:
    """Before an accepted generation overwrites a file for the first time, keep the original: a copy of the file, or a
    '.none' marker when there was no file (the procedural voxel portrait was the original)."""
    try:
        rel = dest.relative_to(REPO_ROOT).as_posix()
    except ValueError:
        return
    bak = ORIGINALS_DIR / rel
    marker = ORIGINALS_DIR / (rel + ".none")
    if bak.exists() or marker.exists():
        return
    bak.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_file():
        bak.write_bytes(dest.read_bytes())
    else:
        marker.write_text("original: no file (procedural)\n", encoding="utf-8")


def restore_original(dest: Path) -> dict:
    try:
        rel = dest.relative_to(REPO_ROOT).as_posix()
    except ValueError:
        return {"ok": False, "error": "outside repo"}
    bak = ORIGINALS_DIR / rel
    marker = ORIGINALS_DIR / (rel + ".none")
    if bak.is_file():
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(bak.read_bytes())
        bak.unlink()
        update_faction_manifest(dest)
        return {"ok": True, "path": rel, "restored": "file"}
    if marker.is_file():
        if dest.is_file():
            dest.unlink()
        marker.unlink()
        update_faction_manifest(dest)
        return {"ok": True, "path": rel, "restored": "procedural"}
    # No backup (generated before backups existed): the standard portrait is the procedural voxel one, so removing the
    # painted file brings it back (animated faction backdrop included).
    if (rel.endswith(".png") and ("/portraits/" in rel or rel.endswith("/portraits.png"))):
        if dest.is_file():
            dest.unlink()
        update_faction_manifest(dest)
        return {"ok": True, "path": rel, "restored": "procedural"}
    return {"ok": False, "error": "no original stored for this file (it was never replaced)"}


def restore_all_originals(prefix: str) -> dict:
    """Undo every Asset-Gen accept below a folder (e.g. assets/factions/kronax/portraits/): files that had an original get it
    back, files that were newly created (extra portraits, state portraits) are removed. Only paths with a stored original or
    marker are touched, so painted files that were never replaced by Asset-Gen stay as they are."""
    prefix = prefix.replace("\\", "/").strip("/")
    if not prefix.startswith("assets/factions/"):
        return {"ok": False, "error": "only assets/factions/... can be restored in bulk"}
    base = ORIGINALS_DIR / prefix
    done = []
    if base.exists():
        for p in sorted(base.rglob("*")):
            if not p.is_file():
                continue
            rel = p.relative_to(ORIGINALS_DIR).as_posix()
            target = rel[:-5] if rel.endswith(".none") else rel
            try:
                dest = safe_repo_path(target)
            except ValueError:
                continue
            res = restore_original(dest)
            if res.get("ok"):
                done.append(res.get("path"))
    return {"ok": True, "restored": len(done), "files": done}


def update_faction_manifest(dest: Path) -> None:
    """If dest is under assets/factions/<id>/..., refresh that folder's manifest.json."""
    try:
        rel = dest.relative_to(REPO_ROOT).as_posix()
    except ValueError:
        return
    parts = rel.split("/")
    if len(parts) < 3 or parts[0] != "assets" or parts[1] != "factions":
        return
    faction_dir = REPO_ROOT / "assets" / "factions" / parts[2]
    if not faction_dir.is_dir():
        return
    names = []
    for p in sorted(faction_dir.rglob("*")):
        if p.is_file() and p.name != "manifest.json":
            names.append(p.relative_to(faction_dir).as_posix())
    manifest_path = faction_dir / "manifest.json"
    try:
        manifest_path.write_text(json.dumps(names, indent=1) + "\n", encoding="utf-8")
    except Exception as exc:
        sys.stderr.write("[asset-gen] manifest update failed: %s\n" % exc)


def mode_downscale(img, nw, nh, colors):
    """Pixel-art downscale: quantize first, then every destination pixel takes the MOST COMMON palette colour of its source
    block. Averaging (BOX) invents in-between colours and makes the result mushy; this keeps hard, clean pixels."""
    import numpy as np
    rgba = img.convert("RGBA")
    a = np.array(rgba.getchannel("A"), dtype=np.uint8)
    n = max(2, min(64, int(colors or 24)))
    q = rgba.convert("RGB").quantize(colors=n, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    idx = np.array(q, dtype=np.uint8)
    pal = np.array(q.getpalette()[: n * 3], dtype=np.uint8).reshape(-1, 3)
    H, W = idx.shape
    ys = np.linspace(0, H, nh + 1).astype(int)
    xs = np.linspace(0, W, nw + 1).astype(int)
    out = np.zeros((nh, nw, 4), dtype=np.uint8)
    for j in range(nh):
        for i in range(nw):
            ab = a[ys[j]:ys[j + 1], xs[i]:xs[i + 1]] >= 128
            if ab.size == 0 or ab.mean() < 0.5:
                continue
            blk = idx[ys[j]:ys[j + 1], xs[i]:xs[i + 1]][ab]
            out[j, i, :3] = pal[np.bincount(blk.ravel(), minlength=len(pal)).argmax()]
            out[j, i, 3] = 255
    return Image.fromarray(out, "RGBA")


def snap_to_palette(img, palette_img):
    """Map every opaque pixel of img to the nearest colour used by palette_img (keeps a state portrait on the base palette)."""
    import numpy as np
    base = np.array(palette_img.convert("RGBA"))
    cols = np.unique(base[base[..., 3] > 0][:, :3], axis=0)
    if len(cols) < 2:
        return img
    # The expression needs a few colours the base does not have (blood red, ashen grey, teeth white): add the state's own
    # 8 most important colours to the palette, otherwise those details are snapped away and the face looks unchanged.
    try:
        st = np.array(img.convert("RGBA"))
        sq = Image.fromarray(st[..., :3]).quantize(colors=8, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        extra = np.array(sq.getpalette()[:24], dtype=np.uint8).reshape(-1, 3)
        cols = np.unique(np.vstack([cols, extra]), axis=0)
    except Exception:
        pass
    arr = np.array(img.convert("RGBA"))
    flat = arr.reshape(-1, 4)
    op = flat[:, 3] > 0
    rgb = flat[op][:, :3].astype(np.int32)
    d = ((rgb[:, None, :] - cols[None, :, :].astype(np.int32)) ** 2).sum(axis=2)
    flat[op, :3] = cols[d.argmin(axis=1)]
    return Image.fromarray(flat.reshape(arr.shape), "RGBA")


def fill_bottom(img):
    """A bust must run off the bottom edge like the voxel portraits. If the lowest body row stops above the frame (the
    model drew a base line, the keying ate the last rows), repeat that row downwards until the frame is full."""
    ensure_pil()
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    counts = [sum(1 for x in range(w) if px[x, y][3] > 0) for y in range(h)]
    widest = max(counts) if counts else 0
    if widest == 0:
        return rgba
    # last row that still belongs to the body (not a thin stray line)
    body = [y for y, c in enumerate(counts) if c >= widest * 0.4]
    last = body[-1] if body else -1
    if last < 0 or last >= h - 1:
        return rgba
    for y in range(last + 1, h):
        for x in range(w):
            px[x, y] = px[x, last]
    return rgba


def composite_face_zone(state_png: bytes, base_png: bytes, rx: float, fx: float = 0.5, fy: float = 0.36) -> bytes:
    """State portraits: keep every pixel of the base portrait (helmet, body, outline, backdrop) and take the new picture only
    inside an ellipse over the face. The silhouette is always the base one, so all states show exactly the same figure."""
    ensure_pil()
    from PIL import ImageChops, ImageDraw
    st = Image.open(io.BytesIO(state_png)).convert("RGBA")
    base = Image.open(io.BytesIO(base_png)).convert("RGBA")
    if base.size != st.size:
        base = base.resize(st.size, Image.NEAREST)
    w, h = st.size
    ry = rx * 1.1
    cx, cy = max(0.0, min(1.0, fx)) * w, max(0.0, min(1.0, fy)) * h
    m = Image.new("L", (w, h), 0)
    ImageDraw.Draw(m).ellipse([cx - rx * w, cy - ry * h, cx + rx * w, cy + ry * h], fill=255)
    solid = lambda im: im.getchannel("A").point(lambda v: 255 if v > 0 else 0)
    m = ImageChops.multiply(ImageChops.multiply(m, solid(st)), solid(base))
    try:
        st = snap_to_palette(st, base)   # the new face uses exactly the base colours: no mushy in-between tones
    except Exception:
        pass
    out = base.copy()
    out.paste(st, (0, 0), m)
    out = fill_bottom(out)
    b = io.BytesIO()
    out.save(b, format="PNG")
    return b.getvalue()


def render_portrait_normal_map(src_path: Path, strength: float = 2.2) -> Path:
    """Normal map (tangent space, +Y = screen down, rgb = n*0.5+0.5) for a painted portrait: the height is a mix of the
    luminance and a rounded bulge from the silhouette, so the bust reads as a soft 3D form. Saved next to the other faction
    files as assets/factions/<faction>/normals/NN.png. Transparent pixels stay flat (0.5, 0.5, 1)."""
    ensure_pil()
    from PIL import ImageFilter
    rel = src_path.relative_to(REPO_ROOT).as_posix()
    parts = rel.split("/")
    if len(parts) < 5 or parts[0] != "assets" or parts[1] != "factions" or parts[3] != "portraits":
        raise ValueError("Only faction portraits (assets/factions/<id>/portraits/NN.png) have normal maps")
    img = Image.open(src_path).convert("RGBA")
    w, h = img.size
    lum = img.convert("L").filter(ImageFilter.GaussianBlur(0.8))
    alpha = img.split()[3].point(lambda v: 255 if v >= 128 else 0).filter(ImageFilter.GaussianBlur(max(3, w // 16)))
    lp, ap, a0 = lum.load(), alpha.load(), img.split()[3].load()
    hm = [[0.55 * (lp[x, y] / 255.0) + 1.3 * (ap[x, y] / 255.0) for x in range(w)] for y in range(h)]
    out = Image.new("RGB", (w, h), (128, 128, 255))
    op = out.load()
    for y in range(h):
        for x in range(w):
            if a0[x, y] < 128:
                continue
            xm, xp, ym, yp = max(0, x - 1), min(w - 1, x + 1), max(0, y - 1), min(h - 1, y + 1)
            dx = (hm[y][xp] - hm[y][xm]) * 0.5
            dy = (hm[yp][x] - hm[ym][x]) * 0.5
            nx, ny, nz = -dx * strength * 4.0, -dy * strength * 4.0, 1.0
            ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
            op[x, y] = (int((nx / ln * 0.5 + 0.5) * 255 + 0.5), int((ny / ln * 0.5 + 0.5) * 255 + 0.5), int((nz / ln * 0.5 + 0.5) * 255 + 0.5))
    dest = REPO_ROOT / "assets" / "factions" / parts[2] / "normals" / parts[4]
    dest.parent.mkdir(parents=True, exist_ok=True)
    out.save(dest, format="PNG")
    update_faction_manifest(dest)
    return dest


def upload_comfy_image(png: bytes, filename: str = "vf_portrait_ref.png") -> str:
    """Upload PNG bytes to ComfyUI input folder; return the stored filename."""
    import urllib.request

    boundary = "----vfassetgen" + uuid.uuid4().hex
    body = (
        (
            "--"
            + boundary
            + "\r\n"
            + 'Content-Disposition: form-data; name="image"; filename="'
            + filename
            + '"\r\n'
            + "Content-Type: image/png\r\n\r\n"
        ).encode("utf-8")
        + png
        + ("\r\n--" + boundary + "--\r\n").encode("utf-8")
    )
    req = Request(
        comfy_base() + "/upload/image",
        data=body,
        headers={"Content-Type": "multipart/form-data; boundary=" + boundary},
        method="POST",
    )
    with urlopen(req, timeout=60.0) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    name = data.get("name") or filename
    return str(name)


def decode_data_url_png(data_url: str) -> bytes:
    if "base64," in data_url:
        b64 = data_url.split("base64,", 1)[1]
    else:
        raise ValueError("dataUrl (base64 PNG) required")
    return base64.b64decode(b64)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        sys.stderr.write("[asset-gen] " + (fmt % args) + "\n")

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _json(self, code: int, obj: dict):
        raw = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/health":
            pillow_ok = Image is not None
            wf_ok = API_WORKFLOW.is_file()
            running = comfy_reachable()
            self._json(
                200,
                {
                    "ok": True,
                    "bridge": True,
                    "comfy": running,
                    "comfyUrl": comfy_base(),
                    "pillow": pillow_ok,
                    "workflow": wf_ok,
                    "portraitWorkflow": PORTRAIT_WORKFLOW.is_file(),
                    "faceZone": True,
                    "faceZonePos": True,
                    "bezelWorkflow": BEZEL_WORKFLOW.is_file(),
                    "comfyStatus": comfy_status(),
                },
            )
            return
        if path == "/api/progress":
            self._json(200, {"ok": True, "active": PROGRESS["active"], "value": PROGRESS["value"], "max": PROGRESS["max"], "seq": PROGRESS["seq"], "hasPreview": PROGRESS["preview"] is not None})
            return
        if path == "/api/progress/preview":
            raw = PROGRESS["preview"]
            if not raw:
                self._json(404, {"ok": False, "error": "no preview"})
                return
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "image/png" if PROGRESS["fmt"] == "png" else "image/jpeg")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return
        if path == "/api/comfy/status":
            self._json(200, comfy_status())
            return
        if path == "/api/models":
            refresh_comfy_globals()
            if not comfy_reachable():
                self._json(503, {"ok": False, "error": "ComfyUI not reachable"})
                return
            self._json(200, dict(ok=True, **list_comfy_models()))
            return
        self._json(404, {"ok": False, "error": "not found"})

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            data = json.loads(raw.decode("utf-8") or "{}")
        except Exception:
            self._json(400, {"ok": False, "error": "invalid json"})
            return
        path = self.path.split("?", 1)[0]
        if path == "/api/generate":
            self._handle_generate(data)
            return
        if path == "/api/accept":
            self._handle_accept(data)
            return
        if path == "/api/interrupt":
            global CANCEL_EPOCH
            CANCEL_EPOCH += 1
            try:
                base = comfy_base()
                try:
                    http_json("POST", base + "/queue", {"clear": True}, timeout=5.0)
                except Exception:
                    pass
                http_json("POST", base + "/interrupt", {}, timeout=5.0)
            except Exception as e:
                self._json(200, {"ok": True, "note": "comfy interrupt failed: " + str(e)[:120]})
                return
            self._json(200, {"ok": True})
            return
        if path == "/api/restore-original":
            try:
                dest = safe_repo_path(str(data.get("targetPath") or "").replace("\\", "/").lstrip("/"))
            except ValueError as e:
                self._json(400, {"ok": False, "error": str(e)})
                return
            res = restore_original(dest)
            if res.get("ok"):
                res["url"] = res["path"] + "?v=" + str(int(time.time() * 1000))
            self._json(200 if res.get("ok") else 404, res)
            return
        if path == "/api/restore-all":
            prefixes = data.get("prefixes") or ([data.get("prefix")] if data.get("prefix") else [])
            total, files = 0, []
            for pf in prefixes:
                r = restore_all_originals(str(pf or ""))
                if not r.get("ok"):
                    self._json(400, r)
                    return
                total += r.get("restored", 0)
                files += r.get("files", [])
            self._json(200, {"ok": True, "restored": total, "files": files})
            return
        if path == "/api/comfy/start":
            self._json(200, start_comfy())
            return
        if path == "/api/comfy/stop":
            self._json(200, stop_comfy())
            return
        if path == "/api/comfy/config":
            self._handle_comfy_config(data)
            return
        if path == "/api/normal-map":
            try:
                src = safe_repo_path(str(data.get("targetPath") or ""))
                if not src.is_file():
                    self._json(404, {"ok": False, "error": "No portrait file yet (accept a generated portrait first): " + src.name})
                    return
                dest = render_portrait_normal_map(src, float(data.get("strength") or 2.2))
                rel = dest.relative_to(REPO_ROOT).as_posix()
                self._json(200, {"ok": True, "path": rel, "url": "/" + rel + "?v=" + str(int(time.time() * 1000))})
            except Exception as exc:
                self._json(500, {"ok": False, "error": str(exc)})
            return
        if path == "/api/write-json":
            self._handle_write_json(data)
            return
        if path == "/api/write-png":
            self._handle_write_png(data)
            return
        self._json(404, {"ok": False, "error": "not found"})

    def _handle_comfy_config(self, data: dict):
        if "host" in data:
            _runtime["comfyHost"] = str(data.get("host") or "127.0.0.1")
        if "port" in data:
            try:
                _runtime["comfyPort"] = int(data.get("port") or _runtime["comfyPort"])
            except (TypeError, ValueError):
                pass
        if "root" in data and data.get("root"):
            _runtime["comfyRoot"] = str(data.get("root"))
        if "autoStartComfy" in data:
            _runtime["autoStartComfy"] = bool(data.get("autoStartComfy"))
        self._json(200, {"ok": True, "status": comfy_status()})

    def _handle_write_json(self, data: dict):
        target_path = str(data.get("targetPath") or "")
        payload = data.get("data")
        if not target_path:
            self._json(400, {"ok": False, "error": "targetPath required"})
            return
        if not isinstance(payload, (dict, list)):
            self._json(400, {"ok": False, "error": "data must be object or array"})
            return
        rel = target_path.replace("\\", "/").lstrip("/")
        if not rel.startswith("assets/") or not rel.endswith(".json"):
            self._json(400, {"ok": False, "error": "Only assets/**/*.json allowed"})
            return
        try:
            dest = safe_repo_path(rel)
        except ValueError as e:
            self._json(400, {"ok": False, "error": str(e)})
            return
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        self._json(200, {"ok": True, "path": rel})

    def _handle_write_png(self, data: dict):
        target_path = str(data.get("targetPath") or "")
        data_url = str(data.get("dataUrl") or "")
        if not target_path:
            self._json(400, {"ok": False, "error": "targetPath required"})
            return
        if "base64," not in data_url:
            self._json(400, {"ok": False, "error": "dataUrl (base64 PNG) required"})
            return
        rel = target_path.replace("\\", "/").lstrip("/")
        if not rel.startswith("assets/") or not rel.endswith(".png"):
            self._json(400, {"ok": False, "error": "Only assets/**/*.png allowed"})
            return
        try:
            dest = safe_repo_path(rel)
            raw = decode_data_url_png(data_url)
        except Exception as e:
            self._json(400, {"ok": False, "error": "invalid dataUrl: " + str(e)})
            return
        dest.parent.mkdir(parents=True, exist_ok=True)
        ensure_pil()
        img = Image.open(io.BytesIO(raw))
        is_portrait = "/portraits/" in rel or rel.endswith("/portraits.png") or "/ui/bg-" in rel or "/backdrops/" in rel   # these keep their colours
        if not is_portrait:
            img = force_grayscale(img)
        img = img.convert("RGBA")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        dest.write_bytes(buf.getvalue())
        update_faction_manifest(dest)
        bust = int(time.time() * 1000)
        self._json(
            200,
            {
                "ok": True,
                "path": rel,
                "url": rel + "?v=" + str(bust),
                "spriteName": dest.stem,
            },
        )

    def _handle_generate(self, data: dict):
        refresh_comfy_globals()
        if not comfy_reachable():
            if _runtime.get("autoStartComfy", True):
                start_comfy()
            if not comfy_reachable():
                self._json(
                    503,
                    {
                        "ok": False,
                        "error": "ComfyUI not reachable. Use Settings → START COMFYUI (or npm run comfy)",
                    },
                )
                return
        if Image is None:
            self._json(
                500,
                {
                    "ok": False,
                    "error": "Pillow missing. Prefer: /mnt/quicky2/stability-matrix/Data/Packages/ComfyUI/venv/bin/python tools/asset-gen/bridge.py",
                },
            )
            return

        mode = str(data.get("mode") or "sprite").strip().lower()
        prompt_text = str(data.get("prompt") or "")
        filename_prefix = str(data.get("filenamePrefix") or (
            "portraits/vf_flux" if mode == "portrait"
            else ("ui/vf_bezel" if mode == "bezel" else "ships/vf_flux")
        ))
        out_size = int(data.get("size") or (
            BEZEL_GRID if mode == "bezel" else (96 if mode == "portrait" else 64)
        ))
        gen_size = int(data.get("genSize") or 512)
        _model_override.clear()
        for k in ("unet", "clip", "vae"):
            v = str(data.get(k + "Name") or "").strip()
            if v:
                _model_override[k] = v
        seed = data.get("seed")
        steps = int(data.get("steps") or 4)
        colors = int(data.get("colors") or (24 if mode == "portrait" else 15))
        bg_hex = str(data.get("bgColor") or "#FF00FF")
        # Colour is the default for icons/items; only an explicit colorMode:false (checkbox off) keeps the old grayscale masks.
        color_mode = (data.get("colorMode") is not False) and mode not in ("portrait", "bezel")
        print("[asset-gen] generate mode=%s size=%s gen=%s colors=%s color=%s" % (mode, out_size, gen_size, colors, color_mode), flush=True)
        prepend_style = data.get("prependStyle")
        skip_style = str(prepend_style).lower() == "false" or prepend_style is False
        bezel_cells = None
        stage_pngs = None

        try:
            if mode == "bezel":
                faction = str(data.get("faction") or "terran").strip().lower()
                part = str(data.get("part") or "full").strip().lower()
                if part not in BEZEL_PART_HINTS:
                    part = "full"
                palette = data.get("palette") if isinstance(data.get("palette"), dict) else {}
                gen_w = max(256, gen_size)
                gen_h = gen_w
                prompt = build_bezel_prompt(
                    prompt_text,
                    filename_prefix,
                    gen_w,
                    gen_h,
                    int(seed) if seed not in (None, "") else None,
                    steps,
                    faction,
                    part,
                )
                used_seed = prompt["73"]["inputs"]["noise_seed"]
                entry = queue_and_wait(prompt)
                raw = fetch_image_bytes(entry)
                png, bezel_cells = process_bezel_image(
                    raw,
                    out_size=out_size or BEZEL_GRID,
                    part=part,
                    palette=palette,
                    bg_hex=bg_hex,
                )
                gw, gh = gen_w, gen_h
            elif mode == "portrait":
                if not PORTRAIT_WORKFLOW.is_file():
                    self._json(500, {"ok": False, "error": "Portrait workflow missing"})
                    return
                ref_url = str(data.get("referenceDataUrl") or "")
                ref_path = str(data.get("referencePath") or "")
                sys.stderr.write("[asset-gen] portrait: outWidth=%s size=%s refPath=%r refData=%s direction=%s\n" % (
                    data.get("outWidth"), data.get("size"), ref_path, bool(ref_url), data.get("direction")))
                ref_name = None
                ref_png = None
                denoise = 1.0
                if ref_path:
                    # "Refine current": start from the portrait that is in the game now (flattened onto the key colour).
                    ref_file = safe_repo_path(ref_path)
                    if ref_file.is_file():
                        ensure_pil()
                        cur = Image.open(ref_file).convert("RGBA")
                        flat = Image.new("RGBA", cur.size, parse_hex_color(bg_hex, MAGENTA) + (255,))
                        flat.alpha_composite(cur)
                        up = flat.convert("RGB").resize((cur.size[0] * 4, cur.size[1] * 4), Image.NEAREST)
                        b = io.BytesIO()
                        up.save(b, format="PNG")
                        ref_png = b.getvalue()
                        try:
                            keep = max(0, min(100, int(data.get("keep") or 0)))
                        except (TypeError, ValueError):
                            keep = 0
                        denoise = 1.0 - 0.85 * keep / 100.0
                if ref_png is None:
                    fb = ref_url or str(data.get("referenceFallbackDataUrl") or "")
                    if fb:
                        ref_png = decode_data_url_png(fb)
                        # State portraits: the fallback picture IS the base face, so KEEP applies to it as well.
                        if data.get("keepFallback"):
                            try:
                                keep = max(0, min(100, int(data.get("keep") or 0)))
                            except (TypeError, ValueError):
                                keep = 0
                            denoise = 1.0 - 0.85 * keep / 100.0
                if ref_png is not None:
                    ref_name = upload_comfy_image(ref_png, "vf_portrait_ref.png")
                out_w = int(data.get("outWidth") or out_size or 96)
                out_h = int(data.get("outHeight") or int(round(out_w * 108 / 96)))
                gen_w = max(256, gen_size)
                gen_h = int(round(gen_w * 108 / 96))
                full_prompt = prompt_text
                if skip_style:
                    full_prompt = prompt_text
                if ref_name:
                    prompt = build_portrait_prompt(
                        full_prompt,
                        filename_prefix,
                        gen_w,
                        gen_h,
                        int(seed) if seed not in (None, "") else None,
                        steps,
                        ref_name,
                        data.get("direction"),
                        denoise,
                    )
                else:
                    # No reference image: plain text-to-image with the sprite workflow at portrait size.
                    prompt = build_portrait_text_prompt(
                        full_prompt,
                        filename_prefix,
                        gen_w,
                        gen_h,
                        int(seed) if seed not in (None, "") else None,
                        steps,
                        data.get("direction"),
                    )
                used_seed = prompt["73"]["inputs"]["noise_seed"]
                entry = queue_and_wait(prompt)
                raw = fetch_image_bytes(entry)
                png = process_portrait_image(raw, out_w, out_h, colors, bg_hex)
                try:
                    fz = float(data.get("faceZone") or 0)
                except (TypeError, ValueError):
                    fz = 0.0
                if fz > 0:
                    base_png = None
                    if data.get("baseDataUrl"):
                        base_png = decode_data_url_png(str(data.get("baseDataUrl")))
                    elif ref_path:
                        bf = safe_repo_path(ref_path)
                        if bf.is_file():
                            base_png = bf.read_bytes()
                    if base_png:
                        try:
                            fx, fy = float(data.get("faceX", 0.5)), float(data.get("faceY", 0.36))
                        except (TypeError, ValueError):
                            fx, fy = 0.5, 0.36
                        png = composite_face_zone(png, base_png, max(0.05, min(0.6, fz)), fx, fy)
                gw, gh = gen_w, gen_h
            elif mode == "scene":
                gen_w = max(512, gen_size)
                gen_h = max(256, (gen_w * 9 // 16) // 16 * 16)
                text = (prompt_text or "").strip()
                prompt = build_prompt(text, filename_prefix, gen_w, gen_h,
                                      int(seed) if seed not in (None, "") else None, steps, colors, bg_hex, True)
                prompt["74"]["inputs"]["text"] = text or "pixel art environment background, 16:9"
                used_seed = prompt["73"]["inputs"]["noise_seed"]
                entry = queue_and_wait(prompt)
                png = process_scene(fetch_image_bytes(entry), int(data.get("outWidth") or 640), int(data.get("outHeight") or 360), int(colors or 24))
                gw, gh = gen_w, gen_h
            elif mode == "station-sheet":
                gen_w = min(2304, max(256, gen_size) * 3) // 48 * 48
                gen_h = max(256, gen_w // 3)
                prompt = build_prompt(prompt_text, filename_prefix, gen_w, gen_h,
                                      int(seed) if seed not in (None, "") else None, steps, colors, bg_hex, False)
                prompt["74"]["inputs"]["text"] = prompt_text or STYLE_PREFIX
                used_seed = prompt["73"]["inputs"]["noise_seed"]
                entry = queue_and_wait(prompt)
                png, stage_pngs = process_station_sheet(fetch_image_bytes(entry), out_size, colors, bg_hex)
                gw, gh = gen_w, gen_h
            else:
                gen_w = max(256, gen_size)
                gen_h = gen_w
                positive = prompt_text
                if skip_style:
                    # build_prompt still may add prefix unless text already looks styled;
                    # force raw by prepending a marker that build_prompt detects — pass via STYLE-like start
                    positive = prompt_text if prompt_text else STYLE_PREFIX
                prompt = build_prompt(
                    positive,
                    filename_prefix,
                    gen_w,
                    gen_h,
                    int(seed) if seed not in (None, "") else None,
                    steps,
                    colors,
                    bg_hex,
                    color_mode,
                )
                sprite_ref = str(data.get("referenceDataUrl") or "")
                if sprite_ref and PORTRAIT_WORKFLOW.is_file():
                    # Shape reference (e.g. the picked hull style): same text, but start from that picture.
                    text = prompt["74"]["inputs"]["text"]
                    try:
                        keep = max(0, min(100, int(data.get("keep") or 0)))
                    except (TypeError, ValueError):
                        keep = 0
                    ref_name = upload_comfy_image(decode_data_url_png(sprite_ref), "vf_sprite_ref.png")
                    prompt = build_portrait_prompt(
                        text, filename_prefix, gen_w, gen_h + 1,   # +1: a square request must stay square
                        int(seed) if seed not in (None, "") else None, steps, ref_name, 0, 1.0 - 0.85 * keep / 100.0,
                    )
                    prompt["81"]["inputs"]["height"] = gen_h
                    prompt["62"]["inputs"]["height"] = gen_h
                    prompt["74"]["inputs"]["text"] = prompt_text if skip_style else text
                    skip_style = False
                if skip_style:
                    prompt["74"]["inputs"]["text"] = (strip_gray_words(prompt_text) if color_mode else prompt_text) or STYLE_PREFIX
                used_seed = prompt["73"]["inputs"]["noise_seed"]
                entry = queue_and_wait(prompt)
                raw = fetch_image_bytes(entry)
                png = (process_glyph(raw, bg_hex, 16) if data.get("glyph")
                       else process_image(raw, out_size, colors, bg_hex, color_mode))
                if data.get("symmetric"):
                    png = mirror_symmetric(png)
                gw, gh = gen_w, gen_h
        except Exception as e:
            traceback.print_exc()
            self._json(500, {"ok": False, "error": str(e)})
            return

        STAGING_DIR.mkdir(parents=True, exist_ok=True)
        staging_id = uuid.uuid4().hex
        staging_path = STAGING_DIR / (staging_id + ".png")
        staging_path.write_bytes(png)
        payload = {
            "ok": True,
            "stagingId": staging_id,
            "seed": used_seed,
            "genWidth": gw,
            "genHeight": gh,
            "previewDataUrl": png_to_data_url(png),
            "mode": mode,
        }
        if stage_pngs:
            ids = []
            for stage_png in stage_pngs:
                ids.append(uuid.uuid4().hex)
                (STAGING_DIR / (ids[-1] + ".png")).write_bytes(stage_png)
            payload["stageIds"] = ids
        if mode == "portrait":
            try:
                _a = Image.open(io.BytesIO(png)).convert("RGBA").getchannel("A")
                _w, _h = _a.size
                _row = lambda y: sum(1 for x in range(_w) if _a.getpixel((x, y)) > 0) / float(_w)
                # share of the frame width the bust covers at 85 % height: a real bust spans (almost) the whole width
                payload["torsoWidth"] = round(_row(min(_h - 1, int(_h * 0.85))), 2)
                payload["bottomFilled"] = _row(_h - 1) > 0
            except Exception:
                pass
        if bezel_cells is not None:
            payload["cells"] = bezel_cells
            payload["slice"] = BEZEL_SLICE
            payload["grid"] = BEZEL_GRID
            meta = {
                "cells": bezel_cells,
                "slice": BEZEL_SLICE,
                "grid": len(bezel_cells) and int(len(bezel_cells) ** 0.5) or BEZEL_GRID,
                "palette": data.get("palette") if isinstance(data.get("palette"), dict) else {},
            }
            (STAGING_DIR / (staging_id + ".json")).write_text(json.dumps(meta), encoding="utf-8")
        self._json(200, payload)

    def _handle_accept(self, data: dict):
        staging_id = str(data.get("stagingId") or "")
        target_path = str(data.get("targetPath") or "")
        if not staging_id or not target_path:
            self._json(400, {"ok": False, "error": "stagingId and targetPath required"})
            return
        src = STAGING_DIR / (staging_id + ".png")
        if not src.is_file():
            self._json(404, {"ok": False, "error": "staging image not found"})
            return
        try:
            dest = safe_repo_path(target_path.replace("\\", "/").lstrip("/"))
        except ValueError as e:
            self._json(400, {"ok": False, "error": str(e)})
            return
        dest.parent.mkdir(parents=True, exist_ok=True)
        # Bezel SVG accept: bake indexed cells → RLE SVG (runtime border-image).
        if dest.suffix.lower() == ".svg":
            meta_path = STAGING_DIR / (staging_id + ".json")
            if meta_path.is_file():
                meta = json.loads(meta_path.read_text(encoding="utf-8"))
                svg = bezel_cells_to_svg(
                    meta.get("cells") or [],
                    meta.get("palette") or {},
                    int(meta.get("grid") or BEZEL_GRID),
                )
                dest.write_text(svg, encoding="utf-8")
                self._json(200, {"ok": True, "path": dest.relative_to(REPO_ROOT).as_posix(), "url": "/" + dest.relative_to(REPO_ROOT).as_posix()})
                return
            self._json(400, {"ok": False, "error": "bezel SVG accept needs staging cells (.json)"})
            return
        ensure_pil()
        img = Image.open(io.BytesIO(src.read_bytes()))
        rel = dest.relative_to(REPO_ROOT).as_posix()
        backup_original(dest)
        is_portrait = "/portraits/" in rel or rel.endswith("/portraits.png") or "/ui/bg-" in rel or "/backdrops/" in rel   # these keep their colours
        if not is_portrait:
            img = force_grayscale(img)
        img = img.convert("RGBA")
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        dest.write_bytes(buf.getvalue())
        update_faction_manifest(dest)
        bust = int(time.time() * 1000)
        self._json(
            200,
            {
                "ok": True,
                "path": rel,
                "url": rel + "?v=" + str(bust),
                "spriteName": dest.stem,
            },
        )


def main():
    # Prefer ComfyUI venv python (has Pillow + matches torch env expectations for ops)
    venv_site = Path("/mnt/quicky2/stability-matrix/Data/Packages/ComfyUI/venv/lib")
    comfy_py = Path("/mnt/quicky2/stability-matrix/Data/Packages/ComfyUI/venv/bin/python")
    if Image is None and comfy_py.is_file() and Path(sys.executable).resolve() != comfy_py.resolve():
        os.execv(str(comfy_py), [str(comfy_py), str(Path(__file__).resolve()), *sys.argv[1:]])
    STAGING_DIR.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer((BRIDGE_HOST, BRIDGE_PORT), Handler)
    print("Asset-Gen Bridge http://" + BRIDGE_HOST + ":" + str(BRIDGE_PORT))
    print("  ComfyUI: " + comfy_base())
    print("  Workflow: " + str(API_WORKFLOW))
    print("  Pillow: " + ("yes" if Image is not None else "NO"))
    print("  Comfy control: POST /api/comfy/start|stop  GET /api/comfy/status")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped")


if __name__ == "__main__":
    main()
