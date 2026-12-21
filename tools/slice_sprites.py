#!/usr/bin/env python3
"""Slice hand-drawn sprite sheets on white backgrounds into clean transparent PNGs.

Uses exterior flood-fill (preserving cream/white interior highlights enclosed by
ink outlines), gentle white-fringe decontamination, and auto-crop + LANCZOS resize.
Also outputs a verification contact sheet on wood/cream backgrounds so cutouts
can be inspected visually.
"""
import json
import os
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "assets" / "raw"
OUT_DIR = ROOT / "assets" / "sprites"
BG_OUT_DIR = ROOT / "assets" / "bg"
OUT_DIR.mkdir(parents=True, exist_ok=True)
BG_OUT_DIR.mkdir(parents=True, exist_ok=True)

SHEET_SPECS = {
    "sheet_boxes.jpg": {
        "rows": 2,
        "cols": 2,
        "max_dim": 300,
        "white_thresh": 236,
        "names": [
            "box_closed",
            "box_open",
            "box_open_wide",
            "box_parcel",
        ],
    },
    "sheet_items_study.jpg": {
        "rows": 3,
        "cols": 3,
        "max_dim": 220,
        "white_thresh": 238,
        "names": [
            "books_stack",
            "books_upright",
            "diary_open",
            "desk_lamp",
            "pencil_cup",
            "coffee_mug",
            "alarm_clock",
            "laptop",
            "film_camera",
        ],
    },
    "sheet_items_cozy.jpg": {
        "rows": 3,
        "cols": 3,
        "max_dim": 220,
        "white_thresh": 238,
        "names": [
            "teddy_bear",
            "bunny_plush",
            "throw_pillow",
            "monstera_plant",
            "succulent_pot",
            "scented_candle",
            "mini_speaker",
            "woven_basket",
            "sleeping_cat",
        ],
    },
    "sheet_items_wall_life.jpg": {
        "rows": 3,
        "cols": 3,
        "max_dim": 220,
        "white_thresh": 238,
        "names": [
            "sunflower_frame",
            "wall_clock",
            "cork_board",
            "straw_hat",
            "folded_sweater",
            "tote_bag",
            "bear_slippers",
            "lemon_carafe",
            "mint_fan",
        ],
    },
    "sheet_items_living.jpg": {
        "rows": 3,
        "cols": 3,
        "max_dim": 220,
        "white_thresh": 238,
        "names": [
            "teapot",
            "teacup_saucer",
            "fruit_bowl",
            "tulip_vase",
            "vinyl_player",
            "retro_radio",
            "knit_blanket",
            "donut_plate",
            "mushroom_lamp",
        ],
    },
}

# Sprites that have intentional enclosed pure-white gaps (like mug/teapot/tote handles).
# Only pure flat white regions with tiny saturation inside specified names are punched out.
INTERIOR_HOLE_SPRITES = {
    "coffee_mug",
    "teapot",
    "teacup_saucer",
    "tote_bag",
    "pencil_cup",
    "lemon_carafe",
    "woven_basket",
    "alarm_clock",
    "monstera_plant",
    "tulip_vase",
}

# Sprites that had a faint painted glow on white background (use slightly looser bg threshold)
PER_SPRITE_BG_THRESH = {
    "mushroom_lamp": {"lum": 225, "spread": 32},
    "monstera_plant": {"lum": 236, "spread": 22},
    "tulip_vase": {"lum": 236, "spread": 22},
}


def compute_bg_mask(rgb: np.ndarray, white_thresh: int = 238, spread_thresh: int = 20) -> np.ndarray:
    """Return boolean mask of pixels close to flat white background."""
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    lum_min = np.minimum(np.minimum(r, g), b)
    spread = np.maximum(np.maximum(r, g), b) - lum_min
    return (lum_min >= white_thresh) & (spread <= spread_thresh)


def exterior_flood_fill(bg_candidate: np.ndarray) -> np.ndarray:
    """Mark pixels connected to image borders inside bg_candidate."""
    labeled, _ = ndimage.label(bg_candidate)
    border_labels = set()
    border_labels.update(labeled[0, :].tolist())
    border_labels.update(labeled[-1, :].tolist())
    border_labels.update(labeled[:, 0].tolist())
    border_labels.update(labeled[:, -1].tolist())
    border_labels.discard(0)
    if not border_labels:
        return np.zeros_like(bg_candidate, dtype=bool)
    return np.isin(labeled, list(border_labels))


def punch_interior_pure_white_holes(rgb: np.ndarray, exterior_bg: np.ndarray, min_area: int = 120) -> np.ndarray:
    """Optional pass for items with handle cutouts (mug/teapot/tote)."""
    r = rgb[:, :, 0].astype(np.int16)
    g = rgb[:, :, 1].astype(np.int16)
    b = rgb[:, :, 2].astype(np.int16)
    lum_min = np.minimum(np.minimum(r, g), b)
    spread = np.maximum(np.maximum(r, g), b) - lum_min
    pure_white = (lum_min >= 247) & (spread <= 10) & (~exterior_bg)
    labeled, count = ndimage.label(pure_white)
    if count == 0:
        return exterior_bg
    sizes = ndimage.sum(pure_white, labeled, range(1, count + 1))
    result = exterior_bg.copy()
    h, w = exterior_bg.shape
    max_area = int(h * w * 0.12)
    for idx, size in enumerate(sizes, start=1):
        if min_area <= size <= max_area:
            # Verify it's not a big flat face (like clock face or framed art)
            # Only small/medium handle-shaped holes qualify
            result |= labeled == idx
    return result


def clean_alpha_and_defringe(rgba: np.ndarray, bg_mask: np.ndarray) -> np.ndarray:
    """Build smooth antialiased alpha and remove white halos from edges."""
    out = rgba.copy().astype(np.float32)
    alpha = np.where(bg_mask, 0.0, 255.0)

    # Identify 1-2px inner edge band bordering background
    dilated_bg = ndimage.binary_dilation(bg_mask, iterations=1)
    edge_band = dilated_bg & (~bg_mask)

    dilated_bg2 = ndimage.binary_dilation(bg_mask, iterations=2)
    inner_band = dilated_bg2 & (~dilated_bg)

    # Estimate local foreground color from slightly deeper interior pixels
    interior = (~dilated_bg2)
    rgb = out[:, :, :3]
    lum = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    # Soften bright white pixels right on the outer edge (anti-aliased fringe)
    bright_edge = edge_band & (lum > 205)
    alpha[bright_edge] = np.clip((250.0 - lum[bright_edge]) / 45.0 * 255.0, 0.0, 255.0)

    # Slightly darken/de-white semi-transparent edge pixels toward warm sepia ink
    fringe = edge_band & (lum > 180)
    if np.any(fringe):
        # Blend lightly away from pure white using alpha un-premultiplication against white
        a_norm = np.clip(alpha[fringe] / 255.0, 0.25, 1.0)[:, None]
        fg_est = (rgb[fringe] - (1.0 - a_norm) * 255.0) / a_norm
        fg_est = np.clip(fg_est, 40.0, 245.0)
        # Keep natural ink warmth
        out[fringe, :3] = 0.65 * fg_est + 0.35 * np.array([92.0, 74.0, 62.0])

    # Soften tiny speckles
    alpha[inner_band & (alpha < 255)] = alpha[inner_band & (alpha < 255)]
    out[:, :, 3] = alpha
    out[alpha == 0, :3] = 0.0

    # Remove tiny isolated alpha islands (< 40 pixels)
    fg = out[:, :, 3] > 20
    lbl, cnt = ndimage.label(fg)
    if cnt > 1:
        sizes = ndimage.sum(fg, lbl, range(1, cnt + 1))
        for i, sz in enumerate(sizes, start=1):
            if sz < 45:
                out[lbl == i, :] = 0.0

    return np.clip(out, 0, 255).astype(np.uint8)


def crop_to_content(rgba: np.ndarray, pad: int = 8) -> np.ndarray:
    alpha = rgba[:, :, 3] > 16
    ys, xs = np.where(alpha)
    if len(ys) == 0:
        return rgba
    h, w = alpha.shape
    y0 = max(0, int(ys.min()) - pad)
    y1 = min(h, int(ys.max()) + pad + 1)
    x0 = max(0, int(xs.min()) - pad)
    x1 = min(w, int(xs.max()) + pad + 1)
    return rgba[y0:y1, x0:x1]


def slice_sheet(filename: str, spec: dict, metadata: dict) -> list:
    path = RAW_DIR / filename
    if not path.exists():
        print(f"[SKIP] Missing {path}")
        return []

    img = Image.open(path).convert("RGBA")
    arr = np.array(img)
    H, W = arr.shape[:2]
    rows, cols = spec["rows"], spec["cols"]
    cell_h, cell_w = H / rows, W / cols
    white_thresh = spec.get("white_thresh", 238)
    max_dim = spec.get("max_dim", 240)

    # First run global exterior flood-fill so margins between cells are guaranteed background
    global_bg_cand = compute_bg_mask(arr[:, :, :3], white_thresh)
    global_bg = exterior_flood_fill(global_bg_cand)

    saved = []
    idx = 0
    for r in range(rows):
        for c in range(cols):
            name = spec["names"][idx]
            idx += 1
            # Slight overlap allowance around cell edge to avoid chopping tall items
            y0 = max(0, int(round(r * cell_h)) - 6)
            y1 = min(H, int(round((r + 1) * cell_h)) + 6)
            x0 = max(0, int(round(c * cell_w)) - 6)
            x1 = min(W, int(round((c + 1) * cell_w)) + 6)

            cell_rgba = arr[y0:y1, x0:x1].copy()
            cell_bg = global_bg[y0:y1, x0:x1].copy()

            # Ensure cell borders are treated as background if near-white
            override = PER_SPRITE_BG_THRESH.get(name)
            if override:
                cell_cand = compute_bg_mask(cell_rgba[:, :, :3], override["lum"], override["spread"])
                cell_bg = exterior_flood_fill(cell_cand)
            else:
                cell_cand = compute_bg_mask(cell_rgba[:, :, :3], white_thresh)
                cell_bg |= exterior_flood_fill(cell_cand)

            # Keep only the main foreground component closest to cell center (removes neighbor bleed)
            fg = ~cell_bg
            lbl, cnt = ndimage.label(fg)
            if cnt > 1:
                ch, cw = cell_rgba.shape[:2]
                cy, cx = ch / 2.0, cw / 2.0
                # Keep all significant components whose centroid is well inside the cell
                keep = np.zeros_like(fg)
                sizes = ndimage.sum(fg, lbl, range(1, cnt + 1))
                max_sz = max(sizes)
                for k, sz in enumerate(sizes, start=1):
                    if sz < 100:
                        continue
                    ys, xs = np.where(lbl == k)
                    my, mx = ys.mean(), xs.mean()
                    touches_border = (
                        ys.min() <= 1 or ys.max() >= ch - 2 or xs.min() <= 1 or xs.max() >= cw - 2
                    )
                    if sz >= max_sz * 0.12 and (not touches_border or sz >= max_sz * 0.45):
                        keep |= lbl == k
                    elif abs(my - cy) < ch * 0.38 and abs(mx - cx) < cw * 0.38 and sz >= 160:
                        keep |= lbl == k
                if keep.any():
                    cell_bg = ~keep

            if name in INTERIOR_HOLE_SPRITES:
                cell_bg = punch_interior_pure_white_holes(cell_rgba[:, :, :3], cell_bg, min_area=90)

            cleaned = clean_alpha_and_defringe(cell_rgba, cell_bg)
            cropped = crop_to_content(cleaned, pad=6)

            pil_out = Image.fromarray(cropped, mode="RGBA")
            pw, ph = pil_out.size
            scale = min(1.0, max_dim / max(pw, ph))
            if scale < 1.0:
                nw, nh = max(1, int(round(pw * scale))), max(1, int(round(ph * scale)))
                pil_out = pil_out.resize((nw, nh), Image.Resampling.LANCZOS)

            out_path = OUT_DIR / f"{name}.png"
            # Optimize PNG size gently (keep RGBA quality crisp)
            pil_out.save(out_path, optimize=True, compress_level=9)
            size_kb = out_path.stat().st_size / 1024
            metadata[name] = {
                "file": f"assets/sprites/{name}.png",
                "w": pil_out.size[0],
                "h": pil_out.size[1],
                "kb": round(size_kb, 1),
            }
            print(f"  [OK] {name}.png ({pil_out.size[0]}x{pil_out.size[1]}, {size_kb:.1f} KB)")
            saved.append((name, pil_out))
    return saved


def optimize_backgrounds(metadata: dict):
    for bg_name in ("bg_bedroom", "bg_living"):
        src = RAW_DIR / f"{bg_name}.jpg"
        if not src.exists():
            src = RAW_DIR / f"{bg_name}.png"
        if not src.exists():
            print(f"[SKIP] Missing {src}")
            continue
        im = Image.open(src).convert("RGB")
        # Target crisp vertical mobile resolution 720x1280 JPEG q=84 (~150-220KB each)
        target_w, target_h = 720, 1280
        sw, sh = im.size
        src_ratio = sw / sh
        dst_ratio = target_w / target_h
        if src_ratio > dst_ratio:
            new_w = int(round(sh * dst_ratio))
            left = (sw - new_w) // 2
            im = im.crop((left, 0, left + new_w, sh))
        else:
            new_h = int(round(sw / dst_ratio))
            top = (sh - new_h) // 2
            im = im.crop((0, top, sw, top + new_h))
        im = im.resize((target_w, target_h), Image.Resampling.LANCZOS)
        out_path = BG_OUT_DIR / f"{bg_name}.jpg"
        im.save(out_path, format="JPEG", quality=85, optimize=True, progressive=True)
        kb = out_path.stat().st_size / 1024
        metadata[bg_name] = {
            "file": f"assets/bg/{bg_name}.jpg",
            "w": target_w,
            "h": target_h,
            "kb": round(kb, 1),
        }
        print(f"  [BG] {bg_name}.jpg ({target_w}x{target_h}, {kb:.1f} KB)")


def build_verify_sheet(sprites: list):
    if not sprites:
        return
    cols = 6
    rows = (len(sprites) + cols - 1) // cols
    cell = 150
    sheet = Image.new("RGB", (cols * cell, rows * cell), (186, 152, 118))
    draw = ImageDraw.Draw(sheet)
    # Checkerboard of warm wood & muted slate so both white halos and dark holes show clearly
    for r in range(rows):
        for c in range(cols):
            color = (165, 130, 98) if (r + c) % 2 == 0 else (112, 122, 118)
            draw.rectangle([c * cell, r * cell, (c + 1) * cell, (r + 1) * cell], fill=color)
    for idx, (name, sp) in enumerate(sprites):
        r = idx // cols
        c = idx % cols
        thumb = sp.copy()
        thumb.thumbnail((cell - 22, cell - 30), Image.Resampling.LANCZOS)
        tx = c * cell + (cell - thumb.size[0]) // 2
        ty = r * cell + (cell - 20 - thumb.size[1]) // 2
        sheet.paste(thumb, (tx, ty), thumb)
        draw.text((c * cell + 6, r * cell + cell - 18), name[:16], fill=(255, 248, 232))
    out_path = ROOT / "tools" / "verify_sprites.png"
    sheet.save(out_path)
    print(f"[VERIFY] Wrote {out_path}")


def main():
    metadata = {}
    all_sprites = []
    optimize_backgrounds(metadata)
    for filename, spec in SHEET_SPECS.items():
        print(f"Slicing {filename} ...")
        all_sprites.extend(slice_sheet(filename, spec, metadata))
    build_verify_sheet(all_sprites)
    meta_path = ROOT / "assets" / "manifest.json"
    meta_path.write_text(json.dumps(metadata, indent=2, ensure_ascii=False))
    total_kb = sum(v["kb"] for v in metadata.values())
    print(f"Done! {len(metadata)} assets, total size: {total_kb:.1f} KB ({total_kb/1024:.2f} MB)")


if __name__ == "__main__":
    main()
