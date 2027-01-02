#!/usr/bin/env python3
"""Build the Opening Blitz rating bands. Run in a Python virtual environment:

    pip install duckdb huggingface_hub chess
    python3 scripts/generate-opening-frequencies.py

Statistics by MyChessLab (https://mychesslab.uk/open-data), CC BY 4.0
https://creativecommons.org/licenses/by/4.0/ . Derived from open-chess-evals
1.0.19 (Nov 2024–Oct 2026). Select rated Lichess blitz, keep only FEN,
UCI and raw counts by band, then gzip each JSON table for the browser.
The two pinned source files (~2.8 GB) stay in the user's cache.
"""

import gzip
import hashlib
import json
from pathlib import Path

import chess.pgn
import duckdb
from huggingface_hub import hf_hub_download

LIB = Path(__file__).resolve().parents[1] / "app/features/opening-blitz/lib"
CACHE = Path.home() / ".cache/tylerbarron-opening-blitz"
REVISION = "f5e7175b4b9d910f0d08240ae095a98617e0e9d4"
BANDS = ["<1000", "1000-1199", "1200-1399", "1400-1599", "1600-1799",
         "1800-1999", "2000-2199", "2200-2499", "2500+"]


def source(name, sha256):
    path = Path(hf_hub_download("mychesslab/open-chess-evals", f"parquet/{name}.parquet",
                               repo_type="dataset", revision=REVISION, local_dir=CACHE))
    with path.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != sha256:
            raise ValueError(f"Checksum mismatch for {name}")
    return str(path)


def book_positions():
    """Keep even uncommon positions from the bundled PGNs, including transpositions."""
    positions = set()
    for path in (LIB / "repertoires").glob("*.pgn"):
        with path.open() as file:
            while game := chess.pgn.read_game(file):
                if game.errors:
                    raise game.errors[0]
                stack = [game]
                while stack:
                    node = stack.pop()
                    if node.variations:
                        positions.add(node.board().epd())
                        stack.extend(node.variations)
    return positions


def main():
    positions = source("positions", "fb81cb3259db46a19b025657206f1fe2ff609bc1ddfed180d2c3a419a854f406")
    moves = source("move_stats", "a67fd652602f44ee4c7aefdd5395d2b003ddb2ab5678b0e042f5da447686ff72")
    out = LIB / "frequencies"
    out.mkdir(exist_ok=True)
    db = duckdb.connect(config={"threads": 4, "memory_limit": "3GB", "temp_directory": str(CACHE / "tmp")})
    # The combined Lichess rows already include both club and elite. Each
    # game belongs to one band only when both players are in that band.
    db.execute("""
        CREATE TEMP TABLE counts AS
        SELECT key, band, uci, n FROM read_parquet(?)
        WHERE fill = 'lichess' AND tc = 'blitz' AND band <> 'all'
    """, [moves])
    db.execute("CREATE TEMP TABLE books AS SELECT unnest(?) AS fen4", [sorted(book_positions())])
    db.execute("CREATE TEMP TABLE positions AS SELECT key, fen4 FROM read_parquet(?)", [positions])
    for band in BANDS:
        # Bound the per-drill download. A single published move can't
        # supply relative weights for a decision between two book moves.
        rows = db.execute("""
            WITH popular AS (
                SELECT key FROM counts WHERE band = ?
                GROUP BY key HAVING count(*) >= 2
                ORDER BY sum(n) DESC, key LIMIT 20000
            )
            SELECT fen4, uci, n FROM counts JOIN positions USING (key)
            WHERE band = ? AND (key IN (FROM popular) OR fen4 IN (FROM books))
            ORDER BY fen4, uci
        """, [band, band])
        table = {}
        for fen, uci, count in rows.fetchall():
            table.setdefault(fen, {})[uci] = count
        lower = 0 if band == "<1000" else int(band[:4])
        payload = json.dumps(table, separators=(",", ":")).encode()
        compressed = gzip.compress(payload, compresslevel=9, mtime=0)
        (out / f"{lower}.bin").write_bytes(compressed)
        print(f"{band}: {len(table):,} positions, {len(compressed):,} bytes")


if __name__ == "__main__":
    main()
