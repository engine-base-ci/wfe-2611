#!/usr/bin/env python3
"""K-1366：読まれなくなった頭の欄（canvas_none: と空の canvas: []・K-1355 で読むのをやめた）を全部のチケットから消し、戻らないようにする。
  CN-001・002 本物の 11_tickets/K-*.md（800 枚以上）の頭に canvas_none: と canvas: [] の行が 0
  CN-003〜005 消す台本 scripts/tickets/drop_canvas_none.py（--check・--write）の形
  CN-006 切り方の文（07_functional/段9-F8/切り方.md）が canvas_none の書き方を勧めない
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
TOOL = ROOT / "scripts" / "tickets" / "drop_canvas_none.py"
HEAD = re.compile(r"^---\n(.*?)\n---\n", re.S)
GONE = re.compile(r"^(canvas_none:.*|canvas:\s*\[\]\s*)$", re.M)
MIN_TICKETS = 800
FIX = "読まれない頭の欄（K-1355）が残っている。python3 scripts/tickets/drop_canvas_none.py --write で消す（K-1366）"

A = "---\nid: K-1\ntitle: 試し\ncanvas: []\ncanvas_none: 見た目を変えない\nchanges: [scripts/x.py]\n---\n## 目的\n\n前は canvas_none: と canvas: [] を書いた（本文の字は消さない）\n"
B = "---\nid: K-2\ncanvas: [shell-nav]\nmock: [login-n]\n---\n本文\n"
A_DONE = "---\nid: K-1\ntitle: 試し\nchanges: [scripts/x.py]\n---\n## 目的\n\n前は canvas_none: と canvas: [] を書いた（本文の字は消さない）\n"


def heads() -> dict[str, str]:
    out = {}
    for p in sorted((ROOT / "11_tickets").glob("K-*.md")):
        m = HEAD.match(p.read_text(encoding="utf-8"))
        if m:
            out[p.name] = m.group(1)
    return out


def tool(*args: str, cwd: pathlib.Path) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, str(TOOL), "--root", str(cwd), *args], capture_output=True, text=True, timeout=120)


def tree(files: dict[str, str]) -> pathlib.Path:
    d = pathlib.Path(tempfile.mkdtemp())
    for name, text in files.items():
        (d / "11_tickets").mkdir(exist_ok=True)
        (d / "11_tickets" / name).write_text(text, encoding="utf-8")
    return d


class CanvasNoneGoneTest(unittest.TestCase):
    def test_K1366_CN_001_no_canvas_none_in_heads(self) -> None:
        """K1366-CN-001 本物の 11_tickets/K-*.md（800 枚以上）の頭に canvas_none: の行が 0"""
        h = heads()
        self.assertGreaterEqual(len(h), MIN_TICKETS, "何も読まずに緑にしない")
        self.assertEqual([n for n, t in h.items() if re.search(r"^canvas_none:", t, re.M)], [], FIX)

    def test_K1366_CN_002_no_empty_canvas_in_heads(self) -> None:
        """K1366-CN-002 本物の 11_tickets/K-*.md の頭に空の canvas: [] の行が 0（空でない canvas: [<組>] は残る）"""
        h = heads()
        self.assertEqual([n for n, t in h.items() if re.search(r"^canvas:\s*\[\]\s*$", t, re.M)], [], FIX)
        self.assertTrue(any(re.search(r"^canvas:\s*\[\S", t, re.M) for t in h.values()), "空でない canvas は消さない")

    def test_K1366_CN_003_check_finds_and_names(self) -> None:
        """K1366-CN-003 --check：頭に 2 つの行のどちらかがあるチケットの名前を出して 1・書き換えない。無ければ 0。読むチケットが 0 なら 1"""
        d = tree({"K-1.md": A, "K-2.md": B})
        r = tool("--check", cwd=d)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("K-1.md", r.stdout)
        self.assertNotIn("K-2.md", r.stdout)
        self.assertEqual((d / "11_tickets/K-1.md").read_text(encoding="utf-8"), A)
        d2 = tree({"K-2.md": B})
        self.assertEqual(tool("--check", cwd=d2).returncode, 0)
        empty = pathlib.Path(tempfile.mkdtemp())
        (empty / "11_tickets").mkdir()
        self.assertEqual(tool("--check", cwd=empty).returncode, 1, "何も読まずに緑にしない")

    def test_K1366_CN_004_write_removes_only_head_lines(self) -> None:
        """K1366-CN-004 --write：頭の 2 つの行だけを消す（本文の字・空でない canvas・mock・ほかの欄・行の順は残す）。消した数を出し、あとの --check は 0"""
        d = tree({"K-1.md": A, "K-2.md": B})
        r = tool("--write", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("2 行", r.stdout)
        self.assertEqual((d / "11_tickets/K-1.md").read_text(encoding="utf-8"), A_DONE)
        self.assertEqual((d / "11_tickets/K-2.md").read_text(encoding="utf-8"), B)
        self.assertEqual(tool("--check", cwd=d).returncode, 0)

    def test_K1366_CN_005_write_is_idempotent(self) -> None:
        """K1366-CN-005 --write を 2 回流しても 2 回目は 0 行で、中身は変わらない"""
        d = tree({"K-1.md": A})
        tool("--write", cwd=d)
        once = (d / "11_tickets/K-1.md").read_text(encoding="utf-8")
        r = tool("--write", cwd=d)
        self.assertIn("0 行", r.stdout)
        self.assertEqual((d / "11_tickets/K-1.md").read_text(encoding="utf-8"), once)

    def test_K1366_CN_006_cut_doc_does_not_advise_canvas_none(self) -> None:
        """K1366-CN-006 切り方の文（07_functional/段9-F8/切り方.md）に canvas_none の字が無い（消した欄を勧めない）"""
        self.assertNotIn("canvas_none", (ROOT / "07_functional/段9-F8/切り方.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
