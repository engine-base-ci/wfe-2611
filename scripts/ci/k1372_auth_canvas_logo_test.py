#!/usr/bin/env python3
"""K-1372：入口のキャンバス 20 枚（Auth*・Err*・LegalPage）の頭のロゴを、前の「K」の四角から積み石の名前入り（04_design/logo/kit/lockup-horizontal.svg・高さ 28px）に描き直し、
v1.0.2（K-1336）が fidelity.json の入口の 12 組・21 対に足した仮の手当て y_from（入口の箱の上端から比べる）を外す。
  LG-001 作り手 auth.py・err.py が前の「K」の四角を持たず、ロゴを lockup-horizontal.svg から読む（写さない）
  LG-002 20 枚のキャンバスに前の「K」の四角が 0・頭のロゴが lockup-horizontal.svg と同じ形で高さ 28px
  LG-003 fidelity.json の入口の 12 組に y_from が 0・ファイル全体の y_from は bridge-connected の 1 つだけ
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
GEN = ROOT / "04_design" / "canvas_gen"
CANVAS = ROOT / "04_design" / "canvas"
LOCKUP = ROOT / "04_design" / "logo" / "kit" / "lockup-horizontal.svg"
FIDELITY = ROOT / "04_design" / "fidelity.json"
OLD_K = re.compile(r'font-size: 18px">K</span>')
BOARDS = ["Auth2FA", "AuthAddPasskey", "AuthChecking", "AuthConsent", "AuthInvite", "AuthLogin", "AuthQR", "AuthRecover", "AuthReset",
          "AuthSignup", "AuthVerify", "AuthVerifyExpired", "AuthVerifyLoading", "AuthVerifyUsed", "AuthVerifying",
          "ErrDown", "ErrLinkExpired", "ErrMaintenance", "ErrSession", "LegalPage"]
GROUPS = ["signup", "signup-waiting", "login", "login-2fa", "login-invite", "verify-confirming", "verify-expired", "verify-used",
          "consent-terms", "signup-checking", "signup-waiting-loading", "password-reset"]
SHAPE = re.compile(r"<(ellipse|path|text)\b[^>]*>", re.S)


def shapes(svg: str) -> list[str]:
    """形の札（ellipse・path・text）の字を、空白をそろえて並べる"""
    return [re.sub(r"\s+", " ", m.group(0)) for m in SHAPE.finditer(svg)]


def logo_svg(page: str) -> str | None:
    """頁の中で lockup の形を持つ最初の <svg>…</svg>"""
    for m in re.finditer(r"<svg\b.*?</svg>", page, re.S):
        if shapes(LOCKUP.read_text(encoding="utf-8"))[0] in shapes(m.group(0)):
            return m.group(0)
    return None


class AuthCanvasLogo(unittest.TestCase):
    def test_K1372_LG_001_generators_read_lockup(self) -> None:
        """K1372-LG-001 作り手 auth.py・err.py に前の「K」の四角（36px・#22345C の地に K）が無く、lockup-horizontal.svg の道を読む（形を写して持たない）"""
        for name in ("auth.py", "err.py"):
            src = (GEN / name).read_text(encoding="utf-8")
            self.assertIsNone(OLD_K.search(src), name)
            self.assertIn("lockup-horizontal.svg", src, name)
            self.assertNotIn("<ellipse", src, f"{name} は形を写さず読む")

    def test_K1372_LG_002_boards_show_stone_logo(self) -> None:
        """K1372-LG-002 20 枚のキャンバスに前の「K」の四角が 0。lockup-horizontal.svg と同じ形の札（石 3 つ・名前）を持つ <svg> がちょうど 1 つ、外枠（data-shell）のいちばん頭（開く札から 600 字以内）に在り、高さ 28px"""
        lock = shapes(LOCKUP.read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(lock), 4, "石 3 つと名前")
        for b in BOARDS:
            page = (CANVAS / f"{b}.dc.html").read_text(encoding="utf-8")
            with self.subTest(board=b):
                self.assertIsNone(OLD_K.search(page))
                svg = logo_svg(page)
                self.assertIsNotNone(svg, "積み石のロゴが無い")
                self.assertEqual(sum(1 for m in re.finditer(r"<svg\b.*?</svg>", page, re.S) if lock[0] in shapes(m.group(0))), 1, "ロゴはちょうど 1 つ")
                shell = page.index("<div data-shell")
                self.assertLess(page.index(svg) - page.index(">", shell), 600, "ロゴは外枠（data-shell）のいちばん頭の入れ物の中（見比べのセレクタ nth-of-type(2) の箱の前）")
                self.assertEqual(shapes(svg), lock)
                self.assertRegex(svg, r'height(="28"|:\s*28px)')

    def test_K1372_LG_003_y_from_removed(self) -> None:
        """K1372-LG-003 fidelity.json の入口の 12 組のどの対にも y_from が無い。ファイル全体の y_from は bridge-connected の「Bridge を起こす」の 1 つだけ"""
        groups = {g["id"]: g for g in json.loads(FIDELITY.read_text(encoding="utf-8"))["groups"]}
        for gid in GROUPS:
            with self.subTest(group=gid):
                self.assertIn(gid, groups)
                self.assertEqual([p.get("name") for p in groups[gid].get("pairs", []) if "y_from" in p], [])
        left = [(g["id"], p.get("name")) for g in groups.values() for p in g.get("pairs", []) if "y_from" in p]
        self.assertEqual(left, [("bridge-connected", "Bridge を起こす")])


if __name__ == "__main__":
    unittest.main()
