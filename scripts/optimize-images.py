#!/usr/bin/env python3
"""Convert referenced PNG, JPEG and ICO files in public/assets/reference to WebP.

Run from the repository root after adding raster images that are referenced from
src/data/navigation.json or src/data/theme.json:

    python3 scripts/optimize-images.py

Each image is resized to the largest size the page shows on a 2x screen, saved as
WebP with the same base name, and every reference in the data files is updated.
The original file is deleted afterwards. SVG files are left unchanged.
"""

from __future__ import annotations

import io
import json
import re
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
DATA_FILES = [
    ROOT / "src/data/navigation.json",
    ROOT / "src/data/theme.json",
    ROOT / "docs/asset-sources.json",
]
RASTER = re.compile(r"^/assets/reference/[0-9a-f]{16}\.(?:png|jpe?g|ico)$")

# (fit, width, height) in device pixels. "cover" fills the box, "contain" fits inside it.
ICON = ("cover", 144, 144)  # 1x1 tiles, dock, folder children, trash list
WIDE_ICON = ("contain", 330, 160)  # 1x2 tiles
GROUP_ICON = ("contain", 72, 72)  # sidebar categories
THEME = {
    "wallpaper": ("contain", 2560, 2560),
    "hotBackground": ("cover", 750, 354),
    "todoBackground": ("cover", 330, 354),
    "aiIcon": ("contain", 66, 66),
    "trash": ("contain", 112, 150),
    "wood": ("contain", 540, 380),
    "searchIcon": ("contain", 60, 60),
}
PHOTOS = {"wallpaper": 78, "hotBackground": 82}


def collect_boxes() -> tuple[dict[str, list[tuple[str, int, int]]], dict[str, int]]:
    navigation = json.loads((ROOT / "src/data/navigation.json").read_text())
    theme = json.loads((ROOT / "src/data/theme.json").read_text())
    boxes: dict[str, list[tuple[str, int, int]]] = {}
    quality: dict[str, int] = {}
    for item in navigation["links"] + navigation["dock"]:
        src = item.get("src") or ""
        if not RASTER.match(src):
            continue
        if item["type"] == "pageGroup":
            box = GROUP_ICON
        elif item.get("size") == "1x2":
            box = WIDE_ICON
        else:
            box = ICON
        boxes.setdefault(src, []).append(box)
    for key, src in theme.items():
        if isinstance(src, str) and RASTER.match(src):
            boxes.setdefault(src, []).append(THEME.get(key, ICON))
            if key in PHOTOS:
                quality[src] = PHOTOS[key]
    return boxes, quality


def scale_for(size: tuple[int, int], boxes: list[tuple[str, int, int]]) -> float:
    width, height = size
    needed = 0.0
    for fit, box_width, box_height in boxes:
        ratios = (box_width / width, box_height / height)
        needed = max(needed, max(ratios) if fit == "cover" else min(ratios))
    return min(1.0, needed)


def encode(image: Image.Image, **options) -> bytes:
    buffer = io.BytesIO()
    image.save(buffer, "WEBP", method=6, **options)
    return buffer.getvalue()


def convert(path: Path, boxes: list[tuple[str, int, int]], photo_quality: int | None) -> bytes:
    with Image.open(path) as source:
        source.load()
        icc = source.info.get("icc_profile")
        image = source.convert("RGBA") if source.mode not in ("RGB", "RGBA") else source.copy()
    if image.mode == "RGBA" and image.getchannel("A").getextrema() == (255, 255):
        image = image.convert("RGB")
    scale = scale_for(image.size, boxes)
    if scale < 1:
        target = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
        image = image.resize(target, Image.LANCZOS)
    extra = {"icc_profile": icc} if icc else {}
    if photo_quality or path.suffix.lower() in (".jpg", ".jpeg"):
        return encode(image, quality=photo_quality or 82, **extra)
    lossy = encode(image, quality=90, **extra)
    lossless = encode(image, lossless=True, **extra)
    return lossless if len(lossless) <= len(lossy) * 1.15 else lossy


def main() -> None:
    boxes, quality = collect_boxes()
    renamed: dict[str, str] = {}
    before = after = 0
    for src, src_boxes in sorted(boxes.items()):
        path = PUBLIC / src.lstrip("/")
        if not path.exists():
            print(f"missing {src}")
            continue
        data = convert(path, src_boxes, quality.get(src))
        target = path.with_suffix(".webp")
        target.write_bytes(data)
        before += path.stat().st_size
        after += len(data)
        path.unlink()
        renamed[src] = src.rsplit(".", 1)[0] + ".webp"
    for file in DATA_FILES:
        text = file.read_text()
        updated = re.sub(
            r"/assets/reference/[0-9a-f]{16}\.(?:png|jpe?g|ico)",
            lambda match: renamed.get(match.group(0), match.group(0)),
            text,
        )
        if updated != text:
            file.write_text(updated)
    print(f"converted {len(renamed)} images: {before:,} B -> {after:,} B")


if __name__ == "__main__":
    main()
