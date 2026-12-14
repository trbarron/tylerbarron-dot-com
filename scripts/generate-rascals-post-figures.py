#!/usr/bin/env python3
"""Figures for the Runescape Rascals blog post (posts/runescape-rascals.mdx).

Writes into public/images/posts/runescape-rascals/:

- tiers.svg              the three tiers and the hourly council
- org-chart.svg          the same tiers drawn as an organization chart
- route-ledger.png       the two mine-to-bank routes the party compared on Oct 20
- busy-vs-progress.svg   party XP beside game-checked mission milestones

The chart reads the party's event logs, which stay in the runscape-local project
(agents/runs/*/events.jsonl, ~200 MB, not in this repo). Only runs where all four
characters reported ready count, which drops tests and half-started runs. The
other figures use the map, routes and portraits already in this repo, plus facts
from those logs written in below with their source.

    python3 scripts/generate-rascals-post-figures.py --runs ~/gh/runscape-local/agents/runs
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import glob
import json
import os
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "images" / "posts" / "runescape-rascals"
RASCALS = ROOT / "public" / "images" / "runescape-rascals"
ROUTES = ROOT / "app" / "utils" / "runescapeRascals" / "walked-routes.json"
MAP_META = ROOT / "app" / "utils" / "runescapeRascals" / "world-map.json"
INTER = ROOT / "public" / "fonts" / "inter-latin-wght-normal.woff2"

PARTY = ("bram", "wren", "mike", "trish")
SANS = "Inter, 'Helvetica Neue', Helvetica, Arial, sans-serif"
MONO = "'IBM Plex Mono', Menlo, Consolas, monospace"
INK = "#000000"
MUTED = "#404040"
GRID = "#E5E5E5"
RECESS = "#F5F5F5"


# ── SVG helpers ──────────────────────────────────────────────────────────────


def esc(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def text(x, y, lines, size=15, weight=400, family=SANS, anchor="start", fill=INK, leading=1.3, caps=False):
    """One <text>, one <tspan> per line."""
    if isinstance(lines, str):
        lines = [lines]
    spacing = ' letter-spacing="0.06em"' if caps else ""
    out = [
        f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" font-weight="{weight}" '
        f'text-anchor="{anchor}" fill="{fill}"{spacing}>'
    ]
    for i, line in enumerate(lines):
        dy = 0 if i == 0 else round(size * leading, 1)
        out.append(f'<tspan x="{x}" dy="{dy}">{esc(line.upper() if caps else line)}</tspan>')
    out.append("</text>")
    return "".join(out)


def box(x, y, w, h, stroke=4, fill="#FFFFFF"):
    inset = stroke / 2
    return (
        f'<rect x="{x + inset}" y="{y + inset}" width="{w - stroke}" height="{h - stroke}" '
        f'fill="{fill}" stroke="{INK}" stroke-width="{stroke}"/>'
    )


def svg_doc(width, height, body, title, desc):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" '
        f'height="{height}" role="img" aria-labelledby="t d">'
        f"<title id=\"t\">{esc(title)}</title><desc id=\"d\">{esc(desc)}</desc>"
        f'<rect width="{width}" height="{height}" fill="#FFFFFF"/>' + "".join(body) + "</svg>\n"
    )


def write(name: str, content: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(content)
    print(f"wrote {(OUT / name).relative_to(ROOT)}")


# ── Tiers ────────────────────────────────────────────────────────────────────


def portrait_data_uri(name: str) -> str:
    raw = (RASCALS / "portraits" / f"{name.lower()}-head.png").read_bytes()
    return "data:image/png;base64," + base64.b64encode(raw).decode()


def hierarchy_svg(*, company: bool) -> str:
    """Keep the hierarchy aligned across both diagrams."""
    top, middle, team = (
        ("C-Suite", "Management", "Staff") if company else
        ("Me", "Maintenance assistant", "Party")
    )
    body = [
        f'<path d="M260 56 V82 M260 132 V158 H68 V182 M260 158 H452 V182 '
        f'M196 158 V182 M324 158 V182" stroke="{INK}" stroke-width="3" fill="none"/>',
        box(164, 6, 192, 50, stroke=3),
        text(260, 39, top, size=24, weight=750, anchor="middle"),
        box(90, 82, 340, 50, stroke=3),
        text(260, 115, middle, size=24, weight=750, anchor="middle"),
        box(4, 182, 512, 158, stroke=3),
        text(260, 210, team, size=24, weight=750, anchor="middle"),
    ]
    for i, name in enumerate(PARTY):
        mid = 68 + 128 * i
        body += [
            f'<image href="{portrait_data_uri(name)}" x="{mid - 40}" y="218" width="80" height="80" '
            'style="image-rendering:pixelated"/>',
            text(mid, 325, name.title(), size=22, weight=700, anchor="middle"),
        ]
    if company:
        return svg_doc(520, 347, body, "The organization chart",
                       "C-Suite, then Management, then Staff. Bram, Wren, Mike and Trish are the staff.")
    body += [
        box(4, 337, 512, 48, stroke=3, fill=RECESS),
        text(260, 369, "Hourly council", size=22, weight=600, anchor="middle"),
    ]
    return svg_doc(
        520, 392, body, "How the party works",
        f"{top}, then {middle}, then {team}. Bram, Wren, Mike and Trish meet for an hourly council.",
    )


# ── Route ledger map ─────────────────────────────────────────────────────────
# The tallies are the route ledger as the party read it on Oct 20: Bram's
# reflection at 22:08 UTC ("Mine→west bank has been safe twice, hurt once
# (10 HP), and killed once (Wren)") and Wren's at 23:11 ("Mine→Varrock east bank
# has been safe 13/13"). The end-of-run total is the archived Nov 10 snapshot.

VIEW = {"x0": 3168, "x1": 3302, "z0": 3352, "z1": 3448}
SCALE = 8  # output pixels per game tile


def load_font(size: int, weight: int = 700) -> ImageFont.FreeTypeFont:
    try:
        font = ImageFont.truetype(str(INTER), size)
        try:
            font.set_variation_by_axes([weight])
        except Exception:
            pass
        return font
    except Exception:
        for fallback in ("/System/Library/Fonts/Helvetica.ttc", "/Library/Fonts/Arial Bold.ttf"):
            if os.path.exists(fallback):
                return ImageFont.truetype(fallback, size)
        return ImageFont.load_default()


def route_ledger_png() -> None:
    meta = json.loads(MAP_META.read_text())
    per = meta["pxPerTile"]
    with Image.open(RASCALS / "world-map.webp") as source:
        crop = source.convert("RGB").crop((
            (VIEW["x0"] - meta["x0"]) * per, (meta["z1"] - VIEW["z1"]) * per,
            (VIEW["x1"] - meta["x0"]) * per, (meta["z1"] - VIEW["z0"]) * per,
        ))
    width, height = (VIEW["x1"] - VIEW["x0"]) * SCALE, (VIEW["z1"] - VIEW["z0"]) * SCALE
    base = crop.resize((width, height), Image.Resampling.NEAREST)
    base = Image.blend(base, Image.new("RGB", base.size, "white"), 0.35)
    draw = ImageDraw.Draw(base)

    def px(x, z):
        return ((x - VIEW["x0"]) * SCALE + SCALE / 2, (VIEW["z1"] - z) * SCALE + SCALE / 2)

    routes = {(r["from"], r["to"]): r for r in json.loads(ROUTES.read_text())}
    west = [px(x, z) for x, z in routes[("Varrock mine", "Varrock west bank")]["path"]]
    east = [px(x, z) for x, z in routes[("Varrock mine", "Varrock east bank")]["path"]]

    def line(points, dashed):
        draw.line(points, fill="white", width=16, joint="curve")
        if not dashed:
            draw.line(points, fill="black", width=8, joint="curve")
            return
        # Dash along the path: 28 px on, 18 px off.
        on, off, carry, drawing = 28, 18, 0.0, True
        for (ax, ay), (bx, by) in zip(points, points[1:]):
            seg = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
            pos = 0.0
            while pos < seg:
                left = (on if drawing else off) - carry
                step = min(left, seg - pos)
                if drawing:
                    t0, t1 = pos / seg, (pos + step) / seg
                    draw.line([(ax + (bx - ax) * t0, ay + (by - ay) * t0), (ax + (bx - ax) * t1, ay + (by - ay) * t1)],
                              fill="black", width=8)
                pos += step
                carry += step
                if carry >= (on if drawing else off):
                    carry, drawing = 0.0, not drawing

    line(west, dashed=True)
    line(east, dashed=False)

    label_font, small_font = load_font(26, 800), load_font(22, 500)

    def tag(x, y, title, detail=None, anchor="mm"):
        lines = [(title, label_font)] + ([(detail, small_font)] if detail else [])
        sizes = [draw.textbbox((0, 0), s, font=f) for s, f in lines]
        w = max(b[2] - b[0] for b in sizes) + 32
        h = sum(b[3] - b[1] for b in sizes) + 24 + 10 * (len(lines) - 1)
        if anchor == "mm":
            x0, y0 = x - w / 2, y - h / 2
        elif anchor == "lm":
            x0, y0 = x, y - h / 2
        else:  # "rm"
            x0, y0 = x - w, y - h / 2
        draw.rectangle([x0, y0, x0 + w, y0 + h], fill="white", outline="black", width=4)
        ty = y0 + 12
        for (s, f), b in zip(lines, sizes):
            draw.text((x0 + 16, ty - b[1]), s, font=f, fill="black")
            ty += b[3] - b[1] + 10

    def place(x, z, size=22):
        cx, cy = px(x, z)
        draw.rectangle([cx - size / 2, cy - size / 2, cx + size / 2, cy + size / 2], fill="black", outline="white", width=4)
        return cx, cy

    mx, my = place(3285, 3365)
    wx, wy = place(3185, 3436)
    ex, ey = place(3253, 3420)
    dx, dy = px(3225, 3370)
    draw.ellipse([dx - 14, dy - 14, dx + 14, dy + 14], fill="white", outline="black", width=5)
    draw.line([dx - 7, dy - 7, dx + 7, dy + 7], fill="black", width=5)
    draw.line([dx - 7, dy + 7, dx + 7, dy - 7], fill="black", width=5)

    tag(mx - 20, my + 56, "VARROCK MINE")
    tag(wx + 22, wy + 50, "WEST BANK", anchor="lm")
    tag(ex + 26, ey - 40, "EAST BANK", anchor="lm")
    tag(dx, dy + 44, "DARK WIZARDS")
    tag(px(3200, 3392)[0], px(3200, 3392)[1], "WEST ROUTE", "2 safe · 1 hurt · 1 died")
    tag(px(3283, 3404)[0], px(3283, 3404)[1], "EAST ROUTE", "13 of 13 safe")

    # Footer strip with the end-of-run total.
    footer = 64
    framed = Image.new("RGB", (width, height + footer), "white")
    framed.paste(base, (0, 0))
    fd = ImageDraw.Draw(framed)
    fd.rectangle([0, 0, width - 1, height + footer - 1], outline="black", width=6)
    fd.line([0, height, width, height], fill="black", width=4)
    fd.text((24, height + footer / 2), "ROUTE LEDGER, OCT 20  ·  BY NOV 10: MINE TO EAST BANK 1,252 TRIPS, 0 DEATHS",
            font=load_font(22, 600), fill="black", anchor="lm")
    OUT.mkdir(parents=True, exist_ok=True)
    framed.save(OUT / "route-ledger.png", optimize=True)
    print(f"wrote {(OUT / 'route-ledger.png').relative_to(ROOT)}")


# ── Busy vs. progress chart ──────────────────────────────────────────────────

# From Oct 27 the game, not the characters, writes the missions and checks their
# milestones. The window ends before the party went offline on Oct 31; after that
# it was mostly offline or out of model budget, so XP stalls for other reasons.
START = dt.datetime(2026, 10, 27, tzinfo=dt.UTC)
END = dt.datetime(2026, 10, 31, 12, tzinfo=dt.UTC)
GAP_MS = 60 * 60 * 1000  # no live events for an hour counts as offline


def live_events(runs: Path):
    """Events from runs where all four characters reported ready, sorted by time."""
    rows = []
    for path in sorted(glob.glob(str(runs / "*" / "events.jsonl"))):
        events, ready = [], set()
        with open(path) as f:
            for line in f:
                try:
                    e = json.loads(line)
                except ValueError:
                    continue
                events.append(e)
                if e.get("type") == "info" and e.get("bot") in PARTY and str(e.get("summary", "")).startswith("ready"):
                    ready.add(e["bot"])
        if ready == set(PARTY):
            rows += [e for e in events if e.get("type") in ("order_end", "council", "decision", "chat")]
    rows.sort(key=lambda e: e["t"])
    return rows


def missions_and_milestones(events):
    """Mission spans and each game-checked milestone, counted once per mission.

    A restart re-announces the current mission, so a repeat of the same title
    within ten minutes is the same mission. The carried-over armour milestone
    is re-checked at every mission and counts once.
    """
    missions, mission, last_set, seen, armour, times = [], None, None, set(), False, []
    for e in events:
        if e.get("type") != "council":
            continue
        summary = str(e.get("summary", ""))
        chosen = re.match(r'mission set: "([^"]+)"[^:]*: (.*)', summary)
        if chosen:
            title = chosen.group(1)
            if not last_set or last_set[1] != title or e["t"] - last_set[0] > 10 * 60 * 1000:
                mission = (title, e["t"])
                missions.append({"title": title, "goal": chosen.group(2), "t": e["t"]})
            last_set = (e["t"], title)
            continue
        done = re.match(r"milestone (M\d+) done \(([^)]*)\): (.*)", summary)
        if not done:
            continue
        if done.group(2) == "everyone is armoured":
            if armour:
                continue
            armour = True
        key = (mission, done.group(3))
        if key not in seen:
            seen.add(key)
            times.append(e["t"])
    return missions, times


def busy_vs_progress_svg(runs: Path) -> str:
    events = live_events(runs)
    t0, t1 = START.timestamp() * 1000, END.timestamp() * 1000
    window = [e for e in events if t0 <= e["t"] <= t1]

    xp_points, total = [], 0
    for e in window:
        if e["type"] == "order_end":
            total += sum((e.get("xp") or {}).values())
            xp_points.append((e["t"], total))
    missions, milestone_ts = missions_and_milestones(events)
    milestones = [t for t in milestone_ts if t0 <= t <= t1]
    gaps = [(a["t"], b["t"]) for a, b in zip(window, window[1:]) if b["t"] - a["t"] > GAP_MS]

    # Combine the consecutive field expeditions into a single interval.
    spans = []
    for m, nxt in zip(missions, missions[1:] + [{"t": float("inf")}]):
        a, b = max(m["t"], t0), min(nxt["t"], t1)
        if b <= t0 or a >= t1:
            continue
        if m["title"].endswith("Field Expedition"):
            spans.append((a, b))
    first, last = spans[0][0], spans[-1][1]
    if any(a[1] != b[0] for a, b in zip(spans, spans[1:])) or milestones[-1] > last:
        raise ValueError("Expected a single block of expeditions through the final milestone")
    expo_ms = [t for t in milestones if first <= t <= last]
    print(f"chart: {total:,} XP, {len(milestones)} milestones ({len(expo_ms)} in {len(spans)} expeditions), "
          f"{len(gaps)} offline gaps")

    W, H = 560, 460
    L, R = 54, 536
    top = (48, 190)
    bot = (256, 408)

    def X(t):
        return L + (t - t0) / (t1 - t0) * (R - L)

    def Y(v, vmax, panel):
        return panel[1] - v / vmax * (panel[1] - panel[0])

    body = []
    for a, b in gaps:
        body.append(f'<rect x="{X(a):.1f}" y="{top[0]}" width="{X(b) - X(a):.1f}" height="{bot[1] - top[0]}" fill="{RECESS}"/>')

    xp_max = -(-total // 1_000_000) * 1_000_000
    ms_max = -(-len(milestones) // 100) * 100
    for panel, vmax, ticks, fmt in (
        (top, xp_max, range(0, xp_max + 1, 1_000_000), lambda v: f"{v // 1_000_000}M" if v else "0"),
        (bot, ms_max, range(0, ms_max + 1, 100), str),
    ):
        for v in ticks:
            y = Y(v, vmax, panel)
            body.append(f'<line x1="{L}" y1="{y:.1f}" x2="{R}" y2="{y:.1f}" stroke="{GRID if v else INK}" stroke-width="{1 if v else 2}"/>')
            body.append(text(L - 10, y + 6, fmt(v), size=18, family=MONO, anchor="end", fill=MUTED))

    body.append(text(L, top[0] - 19, "Party XP earned", size=20, weight=600, family=MONO, caps=True))
    body.append(text(L, bot[0] - 19, "Mission milestones completed", size=20, weight=600, family=MONO, caps=True))

    # XP line, thinned to one point per ten minutes.
    thinned, last_bucket = [], None
    for t, v in xp_points:
        bucket = t // 600_000
        if bucket != last_bucket:
            thinned.append((t, v))
            last_bucket = bucket
        else:
            thinned[-1] = (t, v)
    xp_path = f"M{X(t0):.1f},{Y(0, xp_max, top):.1f} " + " ".join(
        f"L{X(t):.1f},{Y(v, xp_max, top):.1f}" for t, v in thinned) + f" L{X(t1):.1f},{Y(total, xp_max, top):.1f}"
    body.append(f'<path d="{xp_path}" fill="none" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>')

    # Milestones as a step line.
    steps, count = [f"M{X(t0):.1f},{Y(0, ms_max, bot):.1f}"], 0
    for t in milestones:
        steps.append(f"H{X(t):.1f}")
        count += 1
        steps.append(f"V{Y(count, ms_max, bot):.1f}")
    steps.append(f"H{X(t1):.1f}")
    body.append(f'<path d="{" ".join(steps)}" fill="none" stroke="{INK}" stroke-width="2.5" stroke-linejoin="round"/>')
    before = count - len(expo_ms)
    hours = (last - first) / 3_600_000

    # Date axis.
    day = START
    while day <= END:
        x = X(day.timestamp() * 1000)
        body.append(f'<line x1="{x:.1f}" y1="{bot[1] + 8}" x2="{x:.1f}" y2="{bot[1] + 14}" stroke="{MUTED}" stroke-width="1.5"/>')
        body.append(text(x, bot[1] + 32, day.strftime("%b %-d"), size=17, family=MONO, anchor="middle", caps=True, fill=MUTED))
        day += dt.timedelta(days=1)

    return svg_doc(
        W, H, body,
        "Party XP beside game-checked mission milestones, Oct 27 to 31",
        f"From Oct 27 to Oct 31 the party earned {total / 1_000_000:.1f} million XP at a steady rate. In the same "
        f"window the game checked {count} mission milestones: {before} across missions such as raising Mike's "
        f"Smithing level, then {len(expo_ms)} in {hours:.0f} hours of "
        f"{len(spans)} field expeditions that cycled through the same five regions.",
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--runs", type=Path, required=True, help="runscape-local/agents/runs")
    args = parser.parse_args()
    write("tiers.svg", hierarchy_svg(company=False))
    write("org-chart.svg", hierarchy_svg(company=True))
    route_ledger_png()
    write("busy-vs-progress.svg", busy_vs_progress_svg(args.runs.expanduser()))


if __name__ == "__main__":
    main()
