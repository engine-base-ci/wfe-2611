#!/usr/bin/env python3
"""K-1341「社内の外枠を根の 1 か所（ShellHost）に置く・前半 11 画面を載せ替える」の自己試験（画面のコードを字で読む）。

行 ID（K1341-SITE-…）は 11_tickets/K-1341.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
WEB = ROOT / "apps" / "web"
APP = WEB / "app"
HOST = WEB / "features" / "F4" / "create-ticket" / "shell-host.tsx"
FRAMES = WEB / "features" / "F4" / "create-ticket" / "shell-frames.ts"
MOVED = [
    "features/F4/create-ticket/tickets-page.tsx", "features/F4/create-ticket/ticket-detail.tsx",
    "features/F4/ticket-list/list-page.tsx", "features/F4/versions/versions-page.tsx",
    "features/F5/approve-complete/queue.tsx", "features/F5/room/room-frame.tsx",
    "features/F3/connect-pc/pc-frame.tsx", "features/F3/credentials/credentials-screen.tsx",
    "features/F1/security/security-screen.tsx", "features/F9/knowledge/knowledge-page.tsx",
    "features/F9/settings/settings-page.tsx",
]


def strip_comments(s: str) -> str:
    s = re.sub(r"/\*[\s\S]*?\*/", "", s)
    s = re.sub(r"\{/\*[\s\S]*?\*/\}", "", s)
    return re.sub(r"^\s*//.*$", "", s, flags=re.M)


def route_of(page: pathlib.Path) -> str:
    """apps/web/app の下の page.tsx → 道の形（組の括弧を除き、[id] を :id に）"""
    parts = [p for p in page.relative_to(APP).parent.parts if not (p.startswith("(") and p.endswith(")"))]
    parts = [":" + p[1:-1] if p.startswith("[") and p.endswith("]") else p for p in parts]
    return "/" + "/".join(parts) if parts else "/"


def frames() -> list[tuple[str, str]]:
    """道の表の（道の形, screen）の組を字で読む"""
    s = strip_comments(FRAMES.read_text(encoding="utf-8"))
    return re.findall(r"""["'](/[^"']*)["']\s*[:,]\s*["']([a-z][a-z-]*)["']""", s)


class ShellHostTest(unittest.TestCase):
    def test_K1341_SITE_001_moved_files_use_shell_frame(self) -> None:
        """前半 11 ファイルは <TicketShell を描かず <ShellFrame を描く"""
        for rel in MOVED:
            s = strip_comments((WEB / rel).read_text(encoding="utf-8"))
            self.assertNotRegex(s, r"<TicketShell\b", rel)
            self.assertRegex(s, r"<ShellFrame\b", rel)

    def test_K1341_SITE_002_host_lives_in_root_layout_only(self) -> None:
        """根の layout が ShellHost で包み、ほかの layout と頁は ShellHost を描かない"""
        self.assertRegex(strip_comments((APP / "layout.tsx").read_text(encoding="utf-8")), r"<ShellHost\b")
        others = [p.relative_to(APP).as_posix() for p in APP.rglob("*.tsx")
                  if p != APP / "layout.tsx" and re.search(r"<ShellHost\b", p.read_text(encoding="utf-8"))]
        self.assertEqual(others, [])

    def test_K1341_SITE_003_frames_match_pages(self) -> None:
        """道の表の道はどれも頁が在り、頁が描く部品の ShellFrame の screen（字の物）が表と同じ"""
        rows = frames()
        self.assertGreaterEqual(len(rows), 12, rows)
        pages = {route_of(p): p for p in APP.rglob("page.tsx") if "(dev)" not in p.parts}
        for route, screen in rows:
            self.assertIn(route, pages, f"道の表の {route} に頁が無い")
        for rel in MOVED:
            s = strip_comments((WEB / rel).read_text(encoding="utf-8"))
            for lit in re.findall(r'<ShellFrame[^>]*?\sscreen="([a-z-]+)"', s, flags=re.S):
                self.assertIn(lit, {sc for _, sc in rows}, f"{rel} の screen={lit} が道の表に無い")

    def test_K1341_SITE_004_host_uses_pathname_and_skips_unknown_routes(self) -> None:
        """ShellHost は usePathname と frameOf を使い、表に無い道では children だけを返す"""
        s = strip_comments(HOST.read_text(encoding="utf-8"))
        self.assertIn("usePathname", s)
        self.assertIn("frameOf", s)
        self.assertRegex(s, r"export function ShellHost\b")
        self.assertRegex(s, r"export function ShellFrame\b")
        self.assertRegex(s, r"(=== null|!frame)")
        self.assertRegex(s, r"<TicketShell\b")

    def test_K1341_SITE_005_ci_wiring(self) -> None:
        """G65 の置き場に 1 行"""
        g = ROOT / "scripts" / "ci" / "g65.d" / "K-1341.txt"
        self.assertEqual(g.read_text(encoding="utf-8").strip().splitlines(), ["python3 scripts/ci/k1341_shell_host_test.py"])


if __name__ == "__main__":
    unittest.main()
