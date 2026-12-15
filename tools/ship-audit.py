#!/usr/bin/env python3
"""Count tracked ship files and flag upload-risk / non-runtime clutter."""
import os
import re
import subprocess
import sys
import zipfile
import json
import io

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TARGET = 800
HARD_CAP = 1000
with open(os.path.join(ROOT, "package.json"), encoding="utf-8") as package_file:
    DEPLOY_ZIP = os.path.join(ROOT, ".claude", "GLXEE-V%s.zip" % json.load(package_file)["version"])

# Paths that must never appear in the GitHub/itch download.
FORBIDDEN_PREFIXES = (
    ".claude/",
    "archive/",
    "tools/",
    "desktop/",
    "import/",
    "js/ui/dev/",
    "node_modules/",
    "packages/",
    ".import/",
    "assets/levels/sprites/",
    "assets/soundtracks/mod-templates/",
    "assets/_originals/",
    "assets/_generated/",
)

FORBIDDEN_FILES = {
    "assets/settings/dev-settings.json",  # dev server autosave, never read by the game
    "assets/factions/README.md",
    "tools/ship-audit.py",
    "tools/icon-json-export.mjs",
    "tools/gen-bezel-art.py",
    "tools/export-saves.html",
    "tools/collect-saves.py",
    "tools/build-deferred-bundle.py",
    "tools/build-css-bundle.py",
    "verify-top.js",
    "verify-top.png",
    "cursed-modules.html",
    "package-lock.json",
}
FORBIDDEN_SUFFIXES = (".md", ".mdc", ".log", ".pyc", ".pyo", ".tmp.js")


def tracked_files():
    out = subprocess.check_output(
        ["git", "ls-files", "-z"], cwd=ROOT
    )
    return [p.decode("utf-8", "replace") for p in out.split(b"\0") if p]


def untracked_files():
    """New files git does not know yet (not ignored): they belong in the ZIP like the tracked ones (e.g. a freshly saved bezel atlas)."""
    out = subprocess.check_output(["git", "ls-files", "-z", "--others", "--exclude-standard"], cwd=ROOT)
    return [p.decode("utf-8", "replace") for p in out.split(b"\0") if p]


def index_files():
    """Local scripts / styles index.html loads: they ship even before git knows them."""
    with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
        refs = re.findall(r'<(?:script|link)\b[^>]*?\b(?:src|href)="([^"?#:]+\.(?:js|css))', f.read())
    return [r for r in refs if os.path.isfile(os.path.join(ROOT, r))]


# Git-ignored art the sprite loader requests at runtime (includes generated kit sprites).
RUNTIME_ART_DIRS = ("assets/ships/sprites", "assets/weapons/sprites")


def runtime_art():
    found = []
    for folder in RUNTIME_ART_DIRS:
        for d, _, names in os.walk(os.path.join(ROOT, folder)):
            found += [os.path.relpath(os.path.join(d, n), ROOT).replace(os.sep, "/") for n in names]
    return found


def bundled_sources():
    """Sources already concatenated into js/bundles/ and not loaded on their own: dead weight in the ZIP."""
    with open(os.path.join(ROOT, "js", "bundles", "script-order.json"), encoding="utf-8") as f:
        order = {p.split("?")[0] for p in json.load(f)}
    keep = set(index_files())
    return order - keep


def deploy_files():
    files = tracked_files()
    files += sorted(set(untracked_files()) - set(files))
    files += sorted(set(index_files()) - set(files))
    files += sorted(set(runtime_art()) - set(files))
    skip = bundled_sources() | {"js/ui/dev-library-editor.js"}
    return [p for p in files if not p.startswith(FORBIDDEN_PREFIXES)
            and p not in skip
            and p not in FORBIDDEN_FILES
            and not p.endswith(FORBIDDEN_SUFFIXES)
            and not p.startswith(("saves/", "."))
            # State portraits are optional overlays. The renderer falls back to
            # the base portrait plus its state filter when a variant is absent.
            and not (p.startswith("assets/factions/") and "/portraits/" in p
                     and p.endswith(("_wounded.png", "_dead.png", "_joy.png", "_anger.png")))]


def main():
    files = tracked_files()
    files = deploy_files()
    n = len(files)
    print("tracked files: %d (target ~%d, hard cap %d)" % (n, TARGET, HARD_CAP))
    if n > HARD_CAP:
        print("FAIL: over GitHub download hard cap (%d)" % HARD_CAP)
        return 1
    if n > TARGET:
        print("WARN: above soft target (%d) — trim non-runtime before next upload" % TARGET)
    else:
        print("OK: within soft target")

    # Heaviest tracked blobs (approximate via working tree size).
    sizes = []
    for p in files:
        fp = os.path.join(ROOT, p)
        try:
            sizes.append((os.path.getsize(fp), p))
        except OSError:
            pass
    sizes.sort(reverse=True)
    print("\nheaviest tracked (top 15):")
    for s, p in sizes[:15]:
        print("  %6.1f KB  %s" % (s / 1024.0, p))

    bundles = [
        ("js/bundles/deferred.js", "core+combat+station"),
        ("js/bundles/deferred-editors.js", "dev editors (lazy)"),
    ]
    print("\nbundles:")
    for rel, label in bundles:
        fp = os.path.join(ROOT, rel)
        if os.path.isfile(fp):
            print("  %6.1f KB  %s (%s)" % (os.path.getsize(fp) / 1024.0, rel, label))
        else:
            print("  (missing) %s" % rel)
    return 0


def build_deploy_zip():
    files = deploy_files()
    if len(files) > HARD_CAP - 1:
        print("FAIL: deploy ZIP would contain %d files (must be under %d)" % (len(files), HARD_CAP))
        return 1
    os.makedirs(os.path.dirname(DEPLOY_ZIP), exist_ok=True)
    with zipfile.ZipFile(DEPLOY_ZIP, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for rel in files:
            full = os.path.join(ROOT, rel)
            if not os.path.isfile(full):
                continue
            if rewritten(rel) is not None:
                zf.writestr(rel, rewritten(rel))
                continue
            if rel.startswith("assets/factions/") and rel.endswith("/manifest.json"):
                with open(full, encoding="utf-8") as f:
                    manifest = json.load(f)
                manifest = [p for p in manifest if not p.endswith(("_wounded.png", "_dead.png", "_joy.png", "_anger.png"))]
                zf.writestr(rel, json.dumps(manifest, separators=(",", ":")))
                continue
            zf.write(full, rel)
    with zipfile.ZipFile(DEPLOY_ZIP) as zf:
        names = zf.namelist()
        count = len(names)
    if count > HARD_CAP - 1:
        os.remove(DEPLOY_ZIP)
        print("FAIL: deploy ZIP contains %d files (must be under %d)" % (count, HARD_CAP))
        return 1
    print("deploy ZIP: %s (%d files, %.1f MB)" % (os.path.relpath(DEPLOY_ZIP, ROOT), count, os.path.getsize(DEPLOY_ZIP) / 1048576))
    return 0


# First script in the deployed index.html: DevMode is off there and cannot be switched on.
DEPLOY_FLAG = ("<script>window.VF_DEPLOY=true;try{localStorage.removeItem('vf_dev_mode_v1')}catch(e){}</script>")


def deploy_index():
    with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as f:
        html, n = re.subn(r"<head[^>]*>", lambda m: m.group(0) + DEPLOY_FLAG, f.read(), count=1)
    if n != 1:
        raise ValueError("index.html: no <head> to mark as deploy build")
    return html


# DevMode editors: cut out of the deployed editors bundle. The bundle's player-facing parts
# (WIKI viewers, hangar test arena, theme editor, HUD layout, faction command) stay.
EDITORS_BUNDLE = "js/bundles/deferred-editors.js"
DEV_EDITOR_SOURCES = (
    "js/ui/asset-gen-ui",
    "js/ui/planet-editor",
    "js/ui/component-editor",
    "js/ui/ship-editor",
    "js/ui/enemy-editor",
    "js/ui/ability-editor.js",
    "js/ui/shot-behavior-editor.js",
    "js/ui/difficulty-editor.js",
    "js/ui/soundtrack-editor.js",
    "js/ui/transmission-editor.js",
    "js/ui/backdrop-editor.js",
    "js/ui/story-purpose-editor.js",
    "js/ui/dev-library-editor.js",
)


def deploy_editors_bundle():
    with open(os.path.join(ROOT, EDITORS_BUNDLE), encoding="utf-8") as f:
        parts = re.split(r"(?m)^(?=/\* --- )", f.read())
    return "".join(p for p in parts if not p.startswith(tuple("/* --- " + s for s in DEV_EDITOR_SOURCES)))


def rewritten(rel):
    """Content the ZIP gets instead of the file on disk (None = ship the file as it is)."""
    if rel == "index.html":
        return deploy_index()
    if rel == EDITORS_BUNDLE:
        return deploy_editors_bundle()
    return None


def build_deploy_zip_bytes():
    files = deploy_files()
    if len(files) > HARD_CAP - 1:
        raise ValueError("Deploy ZIP would contain %d files; the limit is 999" % len(files))
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for rel in files:
            full = os.path.join(ROOT, rel)
            if not os.path.isfile(full):
                continue
            if rewritten(rel) is not None:
                zf.writestr(rel, rewritten(rel))
            elif rel.startswith("assets/factions/") and rel.endswith("/manifest.json"):
                with open(full, encoding="utf-8") as f:
                    manifest = json.load(f)
                manifest = [p for p in manifest if not p.endswith(("_wounded.png", "_dead.png", "_joy.png", "_anger.png"))]
                zf.writestr(rel, json.dumps(manifest, separators=(",", ":")))
            else:
                zf.write(full, rel)
    with zipfile.ZipFile(buf) as zf:
        count = len(zf.namelist())
    if count > HARD_CAP - 1:
        raise ValueError("Deploy ZIP contains %d files; the limit is 999" % count)
    return buf.getvalue(), count


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--zip":
        sys.exit(build_deploy_zip())
    sys.exit(main())
