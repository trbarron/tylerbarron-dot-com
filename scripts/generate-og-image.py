#!/usr/bin/env python3
"""Generate Open Graph share cards.

- public/images/og-default.png — the site-wide default card
- public/images/og/<slug>.png  — one card per posts/*.mdx (title + date)
- public/images/og/projects/<slug>.png — one card per app/utils/projectCards.json
  entry, drawn with the entry's theme (chess projects get a board)

All 1200x630 neo-brutalist black-on-white cards echoing the site's <Panel dark>
component: a solid black top bar over a white body inside a thick black frame.
Run and commit the PNGs; re-run when branding changes or posts are added:

    python3 scripts/generate-og-image.py
"""

import json
import math
import re
from datetime import date as date_cls
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent.parent

WIDTH, HEIGHT = 1200, 630
OUTER_MAT = 8         # thin white outer margin so the black frame reads on dark social feeds
BORDER = 10           # heavy brutalist black border
HEADER_H = 74         # <Panel dark>-style top bar
CONTENT_PAD_X = 48    # horizontal inset inside the card border

BLACK = (0, 0, 0)
WHITE = (255, 255, 255)
GRAPHITE = (64, 64, 64)       # DESIGN.md Graphite (#404040)
HEADER_MUTED = (212, 212, 212)

TITLE = "BARRON WASTELAND"
TAGLINE = "A SERIES OF FLAT CIRCLES"

# Self-hosted variable Inter checked into public/fonts/, matching the live site.
# Falls back to system sans fonts if Pillow lacks woff2 support on a host.
INTER_WOFF2 = ROOT / "public" / "fonts" / "inter-latin-wght-normal.woff2"
FALLBACK_FONTS = [
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
    "/Library/Fonts/Arial Bold.ttf",
]


def load_font(size: int, weight: str = "Black") -> ImageFont.FreeTypeFont:
    if INTER_WOFF2.exists():
        try:
            font = ImageFont.truetype(str(INTER_WOFF2), size)
            font.set_variation_by_name(weight)
            return font
        except OSError:
            pass
    for path in FALLBACK_FONTS:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    raise SystemExit("No usable font found; check public/fonts/ or FALLBACK_FONTS.")


def fit_font(draw, text: str, max_width: int, start: int, weight: str = "Black") -> ImageFont.FreeTypeFont:
    """Largest font size (<= start) at which text fits within max_width."""
    size = start
    while size > 24:
        font = load_font(size, weight)
        if draw.textlength(text, font=font) <= max_width:
            return font
        size -= 2
    return load_font(24, weight)


def new_card(left_label: str, right_label: str = ""):
    """White card with a thick black frame and dark header bar; returns (img, draw, content_box)."""
    img = Image.new("RGB", (WIDTH, HEIGHT), WHITE)
    draw = ImageDraw.Draw(img)

    ix0 = OUTER_MAT + BORDER
    iy0 = OUTER_MAT + BORDER
    ix1 = WIDTH - OUTER_MAT - BORDER
    iy1 = HEIGHT - OUTER_MAT - BORDER

    # Dark header band echoing <Panel dark>.
    draw.rectangle([ix0, iy0, ix1, iy0 + HEADER_H], fill=BLACK)
    brand_font = load_font(26, "Black")
    draw.text((ix0 + CONTENT_PAD_X, iy0 + 21), left_label, font=brand_font, fill=WHITE)
    if right_label:
        meta_font = load_font(23, "Bold")
        meta_w = draw.textlength(right_label, font=meta_font)
        draw.text((ix1 - CONTENT_PAD_X - meta_w, iy0 + 23), right_label, font=meta_font, fill=HEADER_MUTED)

    # Outer black frame drawn over the inner edges.
    draw.rectangle(
        [OUTER_MAT, OUTER_MAT, WIDTH - OUTER_MAT - 1, HEIGHT - OUTER_MAT - 1],
        outline=BLACK,
        width=BORDER,
    )

    content_box = (ix0 + CONTENT_PAD_X, iy0 + HEADER_H, ix1 - CONTENT_PAD_X, iy1)
    return img, draw, content_box


def wrap_to_width(draw, text: str, font, max_width: int) -> list[str]:
    """Greedy word-wrap; returns a list of lines that each fit max_width."""
    lines, line = [], ""
    for word in text.split():
        trial = f"{line} {word}".strip()
        if line and draw.textlength(trial, font=font) > max_width:
            lines.append(line)
            line = word
        else:
            line = trial
    if line:
        lines.append(line)
    return lines


def read_frontmatter(mdx_path: Path) -> dict:
    """Minimal frontmatter reader: bare `key: value` pairs between --- fences."""
    text = mdx_path.read_text(encoding="utf-8")
    match = re.match(r"\A---\n(.*?)\n---\n", text, re.DOTALL)
    if not match:
        return {}
    fields = {}
    for line in match.group(1).splitlines():
        kv = re.match(r"^(\w+):\s*(.+?)\s*$", line)
        if kv:
            key, value = kv.groups()
            fields[key] = value.strip("\"'")
    return fields


def format_date(raw: str) -> str:
    try:
        return date_cls.fromisoformat(raw[:10]).strftime("%B %-d, %Y").upper()
    except ValueError:
        return raw.upper()


def render_post_card(title: str, date_label: str, out: Path) -> None:
    img, draw, (cx0, cy0, cx1, cy1) = new_card(TITLE, date_label)
    usable_w = cx1 - cx0
    usable_h = cy1 - cy0 - 72

    text = title.upper()
    size = 94
    while size > 40:
        font = load_font(size, "Black")
        lines = wrap_to_width(draw, text, font, usable_w)
        widest = max(draw.textlength(line, font=font) for line in lines)
        line_h = int(sum(font.getmetrics()) * 0.94)
        if len(lines) <= 3 and widest <= usable_w and len(lines) * line_h <= usable_h:
            break
        size -= 4

    block_h = len(lines) * line_h
    y = cy0 + (cy1 - cy0 - block_h) // 2 - 4
    for line in lines:
        draw.text((cx0, y), line, font=font, fill=BLACK)
        y += line_h

    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, "PNG", optimize=True)
    print(f"Wrote {out} ({out.stat().st_size // 1024} KB)")


# --- Project cards -----------------------------------------------------------
# One card per entry in app/utils/projectCards.json, which buildMeta (seo.ts)
# also reads to point each project page at its card. `theme` picks the
# template: "chess", "rascals", "image", or "typography".

# cburnett pieces (Colin M.L. Burnett, GPLv2+), the same set the site's boards use,
# rasterized from chessground.cburnett.css.
PIECES_DIR = ROOT / "scripts" / "og-assets" / "pieces"

# The site's brown board (chessground.brown.css): dark squares are the light
# colour under 20% black.
LIGHT_SQ = (240, 217, 181)
DARK_SQ = (192, 174, 145)
# chessground's arrow brushes, so the cards match the boards on the site.
BRUSHES = {"green": (21, 120, 27), "red": (136, 32, 32), "blue": (0, 48, 136), "yellow": (230, 143, 0)}
ARROW_ALPHA = 205

BOARD = 432  # 8 x 54px squares
PANEL_W, PANEL_H = 490, 432
PANEL_FRAME = 6


def parse_fen_board(fen: str) -> dict:
    """Map squares like 'e4' to piece codes like 'wP'."""
    board = {}
    for rank_idx, row in enumerate(fen.split()[0].split("/")):
        file_idx = 0
        for ch in row:
            if ch.isdigit():
                file_idx += int(ch)
                continue
            color = "w" if ch.isupper() else "b"
            board[f"{'abcdefgh'[file_idx]}{8 - rank_idx}"] = color + ch.upper()
            file_idx += 1
    return board


def square_origin(sq: str, x0: int, y0: int, size: int, flipped: bool):
    f, r = "abcdefgh".index(sq[0]), int(sq[1]) - 1
    col, row = (7 - f, r) if flipped else (f, 7 - r)
    return x0 + col * size, y0 + row * size


def draw_arrow(overlay, start, end, color, sq):
    """A chessground-style arrow from square centre to square centre."""
    draw = ImageDraw.Draw(overlay)
    (x1, y1), (x2, y2) = start, end
    angle = math.atan2(y2 - y1, x2 - x1)
    head_len, head_w, shaft = sq * 0.42, sq * 0.27, sq * 0.17
    # Stop the shaft where the head begins so the alpha doesn't double up.
    bx, by = x2 - head_len * math.cos(angle), y2 - head_len * math.sin(angle)
    nx, ny = -math.sin(angle), math.cos(angle)
    draw.polygon([
        (x1 + nx * shaft / 2, y1 + ny * shaft / 2), (bx + nx * shaft / 2, by + ny * shaft / 2),
        (bx - nx * shaft / 2, by - ny * shaft / 2), (x1 - nx * shaft / 2, y1 - ny * shaft / 2),
    ], fill=color + (ARROW_ALPHA,))
    draw.polygon([
        (x2, y2), (bx + nx * head_w, by + ny * head_w), (bx - nx * head_w, by - ny * head_w),
    ], fill=color + (ARROW_ALPHA,))


def draw_board(img, card, x0, y0):
    flipped = card.get("orientation", "white") == "black"
    sq = BOARD // 8
    draw = ImageDraw.Draw(img)
    draw.rectangle(
        [x0 - PANEL_FRAME, y0 - PANEL_FRAME, x0 + BOARD + PANEL_FRAME - 1, y0 + BOARD + PANEL_FRAME - 1],
        fill=BLACK,
    )
    for f in "abcdefgh":
        for r in range(1, 9):
            x, y = square_origin(f"{f}{r}", x0, y0, sq, flipped)
            dark = ("abcdefgh".index(f) + r) % 2 == 1
            draw.rectangle([x, y, x + sq - 1, y + sq - 1], fill=DARK_SQ if dark else LIGHT_SQ)
    for square, code in parse_fen_board(card["fen"]).items():
        piece = Image.open(PIECES_DIR / f"{code}.png").resize((sq, sq), Image.LANCZOS)
        img.paste(piece, square_origin(square, x0, y0, sq, flipped), piece)
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    centre = lambda s: tuple(v + sq / 2 for v in square_origin(s, x0, y0, sq, flipped))
    for frm, to, brush in card.get("arrows", []):
        draw_arrow(overlay, centre(frm), centre(to), BRUSHES[brush], sq)
    img.alpha_composite(overlay)


def draw_title_block(draw, title: str, tagline: str, x0: int, cy0: int, cy1: int, max_width: int) -> None:
    text = title.upper()
    size = 82
    while size > 36:
        title_font = load_font(size, "Black")
        title_lines = wrap_to_width(draw, text, title_font, max_width)
        widest = max(draw.textlength(line, font=title_font) for line in title_lines)
        if len(title_lines) <= 3 and widest <= max_width:
            break
        size -= 4
    tag_font = load_font(30, "SemiBold")
    tag_lines = wrap_to_width(draw, tagline, tag_font, max_width)
    t_line = int(sum(title_font.getmetrics()) * 0.94)
    g_line = sum(tag_font.getmetrics()) + 6
    block_h = len(title_lines) * t_line + (24 if tag_lines else 0) + len(tag_lines) * g_line
    y = cy0 + (cy1 - cy0 - block_h) // 2 - 4
    for line in title_lines:
        draw.text((x0, y), line, font=title_font, fill=BLACK)
        y += t_line
    y += 24
    for line in tag_lines:
        draw.text((x0, y), line, font=tag_font, fill=GRAPHITE)
        y += g_line


def render_chess_card(card: dict, out: Path) -> None:
    img, _, (cx0, cy0, cx1, cy1) = new_card(TITLE, "CHESS")
    img = img.convert("RGBA")
    board_x = cx1 - BOARD
    board_y = cy0 + (cy1 - cy0 - BOARD) // 2
    draw_board(img, card, board_x, board_y)

    draw = ImageDraw.Draw(img)
    text_w = board_x - cx0 - 44
    draw_title_block(draw, card["title"], card["tagline"], cx0, cy0, cy1, text_w)

    out.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out, "PNG", optimize=True)
    print(f"Wrote {out} ({out.stat().st_size // 1024} KB)")


# The Runescape Rascals card: the grey world map from the page with every route the
# party has walked, from its travel log (app/utils/runescapeRascals/walked-routes.json, the
# same paths the page draws; exported by runscape-local's agents/map/export-routes.ts),
# thicker the more it has been walked.
RASCALS_MAP = ROOT / "public" / "images" / "runescape-rascals" / "f2p-map.webp"
RASCALS_ROUTES = ROOT / "app" / "utils" / "runescapeRascals" / "walked-routes.json"
# The map image covers world x 2880-3360, z 3120-3520 at 4 px per tile, north up.
MAP_X0, MAP_Z1, MAP_PX = 2880, 3520, 4
CROP_X0, CROP_X1, CROP_Z1 = 2985, 3305, 3445


def paste_framed_panel(img, panel, x, y):
    framed = ImageOps.expand(panel, border=PANEL_FRAME, fill=BLACK)
    img.paste(framed, (x - PANEL_FRAME, y - PANEL_FRAME))


DRAWING_PAD = 28
NEAR_WHITE = 235  # grey level above which a pixel counts as paper, not ink


def parse_focus(raw: str | None) -> tuple[float, float]:
    """`cardArtFocus: "50% 10%"` (CSS object-position order: x then y) -> (0.5, 0.1)."""
    if not raw:
        return (0.5, 0.5)
    match = re.fullmatch(r"\s*(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%\s*", raw)
    if not match:
        raise SystemExit(f'cardArtFocus "{raw}" must be two percentages, x then y, like "50% 20%".')
    x, y = (float(v) / 100 for v in match.groups())
    return (min(x, 1.0), min(y, 1.0))


def art_panel(art: Image.Image, focus: tuple[float, float]) -> Image.Image:
    """Every image card gets the same PANEL_W x PANEL_H frame, so cards share one
    layout. Drawings on white (diagrams, cut-out art) are trimmed to their ink
    and fitted inside it; photos are cropped to fill it around `focus`."""
    flat = Image.new("RGB", art.size, WHITE)
    flat.paste(art, mask=art.getchannel("A"))
    grey = flat.convert("L")
    w, h = grey.size
    edge = [grey.getpixel((x, y)) for x in range(0, w, max(1, w // 40)) for y in (0, h - 1)]
    edge += [grey.getpixel((x, y)) for y in range(0, h, max(1, h // 40)) for x in (0, w - 1)]
    if sum(v > NEAR_WHITE for v in edge) / len(edge) <= 0.8:
        return ImageOps.fit(flat, (PANEL_W, PANEL_H), Image.Resampling.LANCZOS, centering=focus)

    ink = grey.point(lambda v: 255 if v <= NEAR_WHITE else 0).getbbox()
    if ink:
        flat = flat.crop(ink)
    inner = ImageOps.contain(flat, (PANEL_W - 2 * DRAWING_PAD, PANEL_H - 2 * DRAWING_PAD), Image.Resampling.LANCZOS)
    panel = Image.new("RGB", (PANEL_W, PANEL_H), WHITE)
    panel.paste(inner, ((PANEL_W - inner.width) // 2, (PANEL_H - inner.height) // 2))
    return panel


def render_image_card(card: dict, out: Path) -> None:
    img, draw, (cx0, cy0, cx1, cy1) = new_card(TITLE, card["label"])
    with Image.open(ROOT / "public" / card["cardArt"].lstrip("/")) as source:
        art = ImageOps.exif_transpose(source).convert("RGBA")
    panel = art_panel(art, parse_focus(card.get("cardArtFocus")))
    x = cx1 - PANEL_W
    y = cy0 + (cy1 - cy0 - PANEL_H) // 2
    paste_framed_panel(img, panel, x, y)
    draw_title_block(draw, card["title"], card.get("tagline", ""), cx0, cy0, cy1, x - cx0 - 44)

    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, "PNG", optimize=True)
    print(f"Wrote {out} ({out.stat().st_size // 1024} KB)")


def render_rascals_card(card: dict, out: Path) -> None:
    img, _, (cx0, cy0, cx1, cy1) = new_card(TITLE, "AGENTS")
    img = img.convert("RGBA")
    draw = ImageDraw.Draw(img)

    # Crop the map to the party's ground and scale it into the panel.
    scale = PANEL_W / ((CROP_X1 - CROP_X0) * MAP_PX)
    crop_h = round(PANEL_H / scale)
    left, top = (CROP_X0 - MAP_X0) * MAP_PX, (MAP_Z1 - CROP_Z1) * MAP_PX
    world = Image.open(RASCALS_MAP).convert("RGB").crop((left, top, left + (CROP_X1 - CROP_X0) * MAP_PX, top + crop_h))
    world = world.resize((PANEL_W, PANEL_H), Image.LANCZOS)
    map_x = cx1 - PANEL_W
    map_y = cy0 + (cy1 - cy0 - PANEL_H) // 2
    paste_framed_panel(img, world, map_x, map_y)

    def at(x: float, z: float) -> tuple[float, float]:
        return (map_x + (x - CROP_X0) * MAP_PX * scale, map_y + (CROP_Z1 - z) * MAP_PX * scale)

    # Both directions of a route are one road; busier roads draw thicker and on top.
    roads: dict[tuple[str, str], dict] = {}
    for r in json.loads(RASCALS_ROUTES.read_text()):
        key = tuple(sorted((r["from"], r["to"])))
        road = roads.setdefault(key, {"trips": 0, "path": r["path"]})
        road["trips"] += r["trips"]
    lines = img.copy()
    line_draw = ImageDraw.Draw(lines)
    # Roads walked only once or twice are noise at this size.
    ordered = sorted((r for r in roads.values() if r["trips"] >= 3), key=lambda r: r["trips"])
    width = lambda trips: round(1 + 1.9 * math.log10(trips + 1))

    def smooth(path: list) -> list:
        """Resample the tile path every few tiles, then average neighbours, so the
        pathfinder's stair-steps read as a road."""
        pts = [path[0]]
        for p in path[1:]:
            (ax, az), (bx, bz) = pts[-1], p
            steps = int(math.hypot(bx - ax, bz - az) // 4)
            pts += [(ax + (bx - ax) * i / steps, az + (bz - az) * i / steps) for i in range(1, steps)] + [p]
        k = 3
        out_pts = [pts[0]]
        for i in range(1, len(pts) - 1):
            win = pts[max(0, i - k) : i + k + 1]
            out_pts.append((sum(p[0] for p in win) / len(win), sum(p[1] for p in win) / len(win)))
        return [at(x, z) for x, z in out_pts + [pts[-1]]]

    for road in ordered:
        road["pts"] = smooth(road["path"])
    for road in ordered:
        pts = road["pts"]
        line_draw.line(pts, fill=WHITE, width=width(road["trips"]) + 3, joint="curve")
    for road in ordered:
        pts = road["pts"]
        line_draw.line(pts, fill=BLACK, width=width(road["trips"]), joint="curve")
    # Keep the lines inside the map panel.
    img.paste(lines.crop((map_x, map_y, map_x + PANEL_W, map_y + PANEL_H)), (map_x, map_y))

    draw = ImageDraw.Draw(img)
    text_w = map_x - cx0 - 44
    draw_title_block(draw, card["title"], card["tagline"], cx0, cy0, cy1, text_w)

    out.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out, "PNG", optimize=True)
    print(f"Wrote {out} ({out.stat().st_size // 1024} KB)")


def render_typography_card(card: dict, out: Path) -> None:
    img, draw, (cx0, cy0, cx1, cy1) = new_card(TITLE, card["label"])
    usable_w = cx1 - cx0
    draw_title_block(draw, card["title"], card["tagline"], cx0, cy0, cy1, usable_w)
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, "PNG", optimize=True)
    print(f"Wrote {out} ({out.stat().st_size // 1024} KB)")


THEMES = {"chess": render_chess_card, "rascals": render_rascals_card, "typography": render_typography_card, "image": render_image_card}


def render_project_cards() -> None:
    cards = json.loads((ROOT / "app" / "utils" / "projectCards.json").read_text())
    out_dir = ROOT / "public" / "images" / "og" / "projects"
    for slug, card in cards.items():
        THEMES[card["theme"]](card, out_dir / f"{slug}.png")
    # Same idea as the post manifest: CI compares it to projectCards.json.
    (out_dir / "manifest.json").write_text(json.dumps(cards, indent=2, sort_keys=True) + "\n")
    print(f"Wrote {out_dir / 'manifest.json'}")


def main() -> None:
    img, draw, (cx0, cy0, cx1, cy1) = new_card("TYLER BARRON", "WRITING · PROJECTS")

    usable_w = cx1 - cx0
    title_font = fit_font(draw, TITLE, usable_w, start=128, weight="Black")
    tagline_font = load_font(34, "Bold")

    t_w = draw.textlength(TITLE, font=title_font)
    t_h = sum(title_font.getmetrics())
    tag_w = draw.textlength(TAGLINE, font=tagline_font)
    tag_h = sum(tagline_font.getmetrics())
    block_h = t_h + 22 + tag_h
    title_y = cy0 + (cy1 - cy0 - block_h) // 2 - 4

    draw.text((cx0 + (usable_w - t_w) / 2, title_y), TITLE, font=title_font, fill=BLACK)
    draw.text((cx0 + (usable_w - tag_w) / 2, title_y + t_h + 22), TAGLINE, font=tagline_font, fill=GRAPHITE)

    out = ROOT / "public" / "images" / "og-default.png"
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, "PNG", optimize=True)
    print(f"Wrote {out} ({out.stat().st_size // 1024} KB)")

    # Per-post cards: /images/og/<slug>.png, picked up by the MDX compile step.
    # The manifest records the frontmatter each card was rendered from so CI
    # (scripts/check-og-images.mjs) can detect missing or stale cards without
    # re-rendering (font availability differs across machines).
    og_dir = ROOT / "public" / "images" / "og"
    manifest = {}
    for mdx in sorted((ROOT / "posts").glob("*.mdx")):
        fm = read_frontmatter(mdx)
        title = fm.get("title")
        if not title:
            print(f"Skipping {mdx.name}: no title frontmatter")
            continue
        entry = {"title": title, "date": fm.get("date", "")}
        label = format_date(entry["date"])
        out = og_dir / f"{mdx.stem}.png"
        if fm.get("cardArt"):
            entry.update(cardArt=fm["cardArt"], tagline=fm.get("subtitle", ""))
            if fm.get("cardArtFocus"):
                entry["cardArtFocus"] = fm["cardArtFocus"]
            render_image_card({**entry, "label": label}, out)
        else:
            render_post_card(title, label, out)
        manifest[mdx.stem] = entry

    manifest_path = og_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
    print(f"Wrote {manifest_path}")

    render_project_cards()


if __name__ == "__main__":
    main()
