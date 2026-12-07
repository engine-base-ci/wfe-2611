#!/usr/bin/env python3
"""K-1366：読まれなくなった頭の欄（canvas_none: と空の canvas: []）をチケットの頭から消す。

K-1355 で canvas_field_gate は 2 つの欄を読まなくなった。残すと切る段が写して書き続けるので消す。

  python3 scripts/tickets/drop_canvas_none.py [--root <根>] (--check | --write)

  --check  頭（最初の --- と --- の間）に 2 つの行のどちらかがあるチケットの名前を 1 行ずつ出す。
           当たれば 1・無ければ 0。読むチケットが 0 枚なら 1（何も読まずに緑にしない）
  --write  2 つの行だけを消す（ほかの行・順・本文は 1 字も替えない）。「<N> 行を消した（<M> ファイル）」を出して 0。
           読むチケットが 0 枚なら 1
"""
from __future__ import annotations

import argparse
import pathlib
import re
import sys

HEAD = re.compile(r"^---\n(.*?)\n---\n", re.S)   # canvas_field_gate.py の HEAD と同じ形
GONE = re.compile(r"^(canvas_none:.*|canvas:\s*\[\]\s*)$")
TICKETS = "11_tickets"
GLOB = "K-*.md"


def drop_lines(head: str) -> tuple[str, int]:
    """頭の中から 2 つの行を除いた新しい頭と、除いた行の数を返す。"""
    lines = head.split("\n")
    kept = [ln for ln in lines if not GONE.match(ln)]
    return "\n".join(kept), len(lines) - len(kept)


def rewrite(text: str) -> tuple[str, int]:
    """チケットの文から頭の 2 つの行を除いた新しい文と、除いた行の数を返す（頭が無ければそのまま）。"""
    m = HEAD.match(text)
    if not m:
        return text, 0
    new_head, n = drop_lines(m.group(1))
    if n == 0:
        return text, 0
    return text[: m.start(1)] + new_head + text[m.end(1):], n


def tickets(root: pathlib.Path) -> list[pathlib.Path]:
    return sorted((root / TICKETS).glob(GLOB))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="読まれない頭の欄（canvas_none: と空の canvas: []）を消す（K-1366）")
    ap.add_argument("--root", default=str(pathlib.Path(__file__).resolve().parents[2]), help="リポジトリの根（既定はこの台本の 2 つ上）")
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="当たるチケットの名前を出す（当たれば 1）")
    mode.add_argument("--write", action="store_true", help="2 つの行を消す")
    args = ap.parse_args(argv)

    files = tickets(pathlib.Path(args.root))
    if not files:
        print(f"読むチケットが 0 枚（{args.root}/{TICKETS}/{GLOB}）。何も読まずに緑にしない", file=sys.stderr)
        return 1

    hits: list[tuple[pathlib.Path, str, int]] = []
    for p in files:
        text = p.read_text(encoding="utf-8")
        new, n = rewrite(text)
        if n:
            hits.append((p, new, n))

    if args.check:
        for p, _, _ in hits:
            print(p.name)
        return 1 if hits else 0

    for p, new, _ in hits:
        p.write_text(new, encoding="utf-8")
    print(f"{sum(n for _, _, n in hits)} 行を消した（{len(hits)} ファイル）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
