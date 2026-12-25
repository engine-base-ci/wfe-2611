#!/usr/bin/env python3
"""K-1342「社内の外枠を根の 1 か所に載せ替える残りの 11 画面」の自己試験（画面のコードを字で読む）。

行 ID（K1342-SITE-…）は 11_tickets/K-1342.md の表のマスに 1 対 1 で結ぶ。道の読み方は K-1341 の自己試験の関数を使う。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
"""
from __future__ import annotations

import pathlib
import re
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import k1341_shell_host_test as host  # noqa: E402

ROOT = host.ROOT
FEATURES = host.WEB / "features"
REST = {"/account": "account", "/notifications": "account", "/members": "members", "/members/:id": "member-detail",
        "/audit": "audit", "/settings/company": "company-settings", "/requests": "requests", "/requests/:id": "requests",
        "/billing": "billing", "/notices": "notices", "/notices/:id": "notices", "/inquiry": "notices",
        "/inquiry/:id": "notices", "/settings/template-updates": "masters"}


class ShellHostRestTest(unittest.TestCase):
    def test_K1342_SITE_001_only_host_draws_ticket_shell(self) -> None:
        """features の中で <TicketShell を描くのは shell-host.tsx だけ"""
        hits = sorted(p.relative_to(host.WEB).as_posix() for p in FEATURES.rglob("*.tsx")
                      if re.search(r"<TicketShell\b", host.strip_comments(p.read_text(encoding="utf-8"))))
        self.assertEqual(hits, ["features/F4/create-ticket/shell-host.tsx"])

    def test_K1342_SITE_002_rest_routes_in_table_help_and_ops_out(self) -> None:
        """残りの 14 組が道と screen の組で道の表に在り、/help と /ops の道が無い"""
        table = dict(host.frames())
        routes = list(table)
        for r, sc in REST.items():
            self.assertEqual(table.get(r), sc, r)
        self.assertFalse([r for r in routes if r == "/help" or r.startswith("/ops")], routes)

    def test_K1342_SITE_003_every_route_has_page_and_count(self) -> None:
        """道の表のどの道にも頁が在り、組の数は 28（K-1341 の 13＋この葉の 14＋K-1690 の /workspace/ai）"""
        rows = host.frames()
        pages = {host.route_of(p) for p in host.APP.rglob("page.tsx") if "(dev)" not in p.parts}
        for r, _ in rows:
            self.assertIn(r, pages, r)
        self.assertEqual(dict(rows).get("/workspace/ai"), "members")
        self.assertEqual(len(rows), 28, rows)

    def test_K1342_SITE_004_ci_wiring(self) -> None:
        """G65 の置き場に 1 行"""
        g = ROOT / "scripts" / "ci" / "g65.d" / "K-1342.txt"
        self.assertEqual(g.read_text(encoding="utf-8").strip().splitlines(), ["python3 scripts/ci/k1342_shell_host_rest_test.py"])

    def test_K1342_SITE_005_guest_members_page_says_no_shell(self) -> None:
        """members-page のゲストの分かれ道は NoShell で外枠なしを伝える"""
        s = host.strip_comments((FEATURES / "F10" / "invite" / "members-page.tsx").read_text(encoding="utf-8"))
        self.assertRegex(s, r"if \(isGuest\)\s*return\s*<NoShell\b")


if __name__ == "__main__":
    unittest.main()
