#!/usr/bin/env python3
"""K-1326 の試験：書き込みを「直す」欄を開いたときの焦点と打つ所（字の終わり）を、描いた直後に同じ回で決める。

今は requestAnimationFrame の中で focus と setSelectionRange をしていたので、開いた直後に字を入れると
（人が速く打つ・試験の fill）、入れた後に打つ所が字の終わりへ動き、前の字の後ろに足される
（段 PM-sync の全部の CI 46234906327 で K394-UI-004 が「今日中に送ります了解です。…明日送ります」）。

  python3 scripts/ci/k1326_edit_caret_test.py      行 ID は K1326-CARET-NNN（11_tickets/K-1326.md の行の表と 1 対 1）

テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import pathlib
import re
import subprocess
import unittest

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
MENU = ROOT / "apps" / "web" / "features" / "F6" / "thread" / "message-menu.tsx"


def editing_effect(src: str) -> str:
    """`if (!editing) return;` を持つ効果の本体（useEffect か useLayoutEffect の呼び出しの中）。"""
    m = re.search(r"(use(?:Layout)?Effect)\(\(\) => \{\n\s*if \(!editing\) return;\n(.*?)\n  \}, \[editing\]\);", src, re.S)
    assert m, "直す欄を開いたときの効果が見つからない"
    return m.group(1) + "\n" + m.group(2)


class K1326(unittest.TestCase):
    def test_K1326_CARET_001_caret_is_set_in_the_same_commit(self) -> None:
        body = editing_effect(MENU.read_text(encoding="utf-8"))
        # 描いた直後（画面に出る前）に同じ回で決める：useLayoutEffect・requestAnimationFrame を使わない
        self.assertTrue(body.startswith("useLayoutEffect"), body[:40])
        self.assertNotIn("requestAnimationFrame", body)
        self.assertNotIn("setTimeout", body)
        # 焦点と打つ所（字の終わり）は今のまま
        self.assertIn(".focus()", body)
        self.assertRegex(body, r"setSelectionRange\((\w+)\.value\.length, \1\.value\.length\)")

    def test_K1326_CARET_002_no_deferred_caret_move_anywhere_in_web(self) -> None:
        # 同じ形（後の回で打つ所を動かす）が画面のコードのほかに無い：requestAnimationFrame か setTimeout の中の setSelectionRange
        p = subprocess.run(
            ["git", "grep", "-n", "-A6", "-E", r"requestAnimationFrame\(|setTimeout\(", "--",
             "apps/web/features", "apps/web/components", "apps/web/lib", "apps/web/app", ":!*.test.*", ":!*.spec.*"],
            cwd=ROOT, capture_output=True, text=True,
        )
        self.assertEqual(p.returncode, 0, p.stderr)  # 探した所が在る（何も見ずに緑にしない）
        hits = [l for l in p.stdout.splitlines() if "setSelectionRange" in l]
        self.assertEqual(hits, [])

    def test_K1326_CARET_003_g65_place_holds_this_test_exactly_once(self) -> None:
        hits = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt")
                if "k1326_edit_caret_test.py" in p.read_text(encoding="utf-8")]
        self.assertEqual(hits, ["K-1326.txt"])


if __name__ == "__main__":
    unittest.main()
