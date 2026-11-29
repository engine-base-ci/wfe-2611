#!/usr/bin/env python3
"""K-1340「左のメニューの行き先をアプリの中の移り（next/link）に替える」の自己試験（外枠のコードを字で読む）。

行 ID（K1340-SITE-…）は 11_tickets/K-1340.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
K = ROOT / "apps" / "web" / "components" / "k"
FILES = {"shell.tsx": 2, "ops-shell.tsx": 1}   # 残してよい素の <a>（k-skip と押せない「準備中」）の数


def strip_comments(s: str) -> str:
    s = re.sub(r"/\*[\s\S]*?\*/", "", s)
    s = re.sub(r"\{/\*[\s\S]*?\*/\}", "", s)
    return re.sub(r"^\s*//.*$", "", s, flags=re.M)


def raw_anchors(s: str) -> list[str]:
    """素の <a …> の開きタグ（複数行にまたがってもよい）"""
    return re.findall(r"<a(?=[\s>])[^>]*>", s)


class ShellLinksTest(unittest.TestCase):
    def test_K1340_SITE_001_links_are_next_link_except_skip_and_disabled(self) -> None:
        """どちらも next/link を読み、素の <a> は k-skip と aria-disabled の物だけ"""
        for name, allowed in FILES.items():
            s = strip_comments((K / name).read_text(encoding="utf-8"))
            self.assertRegex(s, r"""import\s+Link\s+from\s+["']next/link["']""", name)
            anchors = raw_anchors(s)
            rest = [a for a in anchors if 'className="k-skip"' not in a and 'aria-disabled="true"' not in a]
            self.assertEqual(rest, [], f"{name} に素の <a> が残る: {rest}")
            self.assertEqual(len(anchors), allowed, f"{name} の残す <a> の数: {anchors}")

    def test_K1340_SITE_002_select_items_render_link(self) -> None:
        """狭い幅の選ぶ箱の項目は Link を描く"""
        s = strip_comments((K / "shell.tsx").read_text(encoding="utf-8"))
        self.assertNotRegex(s, r"render=\{<a\b")
        self.assertRegex(s, r"render=\{<Link\b")

    def test_K1340_SITE_003_ci_wiring(self) -> None:
        """G65 の置き場に 1 行"""
        g = ROOT / "scripts" / "ci" / "g65.d" / "K-1340.txt"
        self.assertEqual(g.read_text(encoding="utf-8").strip().splitlines(), ["python3 scripts/ci/k1340_shell_links_test.py"])


if __name__ == "__main__":
    unittest.main()
