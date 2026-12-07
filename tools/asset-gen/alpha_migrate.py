#!/usr/bin/env python3
"""One-off: turn faction portrait PNGs that still carry the magenta key background (opaque, no alpha) into real RGBA
files, using the same pipeline as the bridge (key out -> clean alpha -> despill -> fill bottom).
Originals are backed up first (assets/_generated/_originals, same place as Asset-Gen RESTORE ORIGINAL).

  python3 tools/asset-gen/alpha_migrate.py            # dry run: list what would change
  python3 tools/asset-gen/alpha_migrate.py --apply    # convert
"""
import importlib.util
import io
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("bridge", HERE / "bridge.py")
bridge = importlib.util.module_from_spec(spec)
try:
    spec.loader.exec_module(bridge)
except SystemExit:
    pass
from PIL import Image

ROOT = bridge.REPO_ROOT
KEY = (255, 0, 255)


def is_legacy(img) -> bool:
    """Fully opaque corners that look like the pink/magenta key."""
    px = img.load()
    w, h = img.size
    cs = [px[0, 0], px[w - 1, 0], px[0, h - 1], px[w - 1, h - 1]]
    key_like = [c for c in cs if c[3] > 200 and c[0] > 140 and c[2] > 70 and c[1] < 110 and c[0] - c[1] > 70]
    return len(key_like) >= 2


def convert(img):
    out = bridge.make_transparent(img, KEY)
    out = bridge.flood_key(out, KEY)
    out = bridge.punch_magenta_fringe(out, KEY)
    out = bridge.clean_portrait_alpha(out, KEY)
    return bridge.fill_bottom(out)


def main():
    apply = "--apply" in sys.argv
    files = sorted(ROOT.glob("assets/factions/*/portraits/*.png"))
    todo = []
    for f in files:
        im = Image.open(f).convert("RGBA")
        if is_legacy(im):
            todo.append((f, im))
    print(("APPLY" if apply else "DRY RUN") + ": %d of %d portrait files carry the key background" % (len(todo), len(files)))
    for f, im in todo:
        rel = f.relative_to(ROOT).as_posix()
        if not apply:
            print("  would convert", rel)
            continue
        bridge.backup_original(f)
        out = convert(im)
        buf = io.BytesIO()
        out.save(buf, format="PNG")
        f.write_bytes(buf.getvalue())
        a = out.getchannel("A")
        clear = sum(1 for x in range(out.size[0]) for y in range(out.size[1]) if a.getpixel((x, y)) == 0)
        print("  converted %s  (transparent px: %d of %d)" % (rel, clear, out.size[0] * out.size[1]))
    if apply and todo:
        for d in sorted({f.parent.parent for f, _ in todo}):
            try:
                bridge.update_faction_manifest(d / "portraits" / "x.png")
            except Exception:
                pass


if __name__ == "__main__":
    main()
