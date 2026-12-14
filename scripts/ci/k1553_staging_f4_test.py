#!/usr/bin/env python3
"""K-1553 の形の試験：staging の統合テスト K-456（F4 の通し・会社の分け）の 1 歩（_lib/f4-steps.ts）と試験（k456-f4.spec.ts）が、本線の画面と口のコードに合っているか。
行 ID は K1553-FM-NNN。staging にはつながない（本体の K456-STG-01・02 が流れるのは main から手で起こす staging-e2e.yml の回だけ）。チケットの CI（G65）で流れる。

前は詳細の頁の作り替え（v1.0.4 K-1454・K-1455・K-1460）で画面の名前が替わっても、staging の道具は誰も直さず、どこも赤にならなかった。
ここでは、道具が頼る画面の字・印が本線のコードに在るか（両方の側で照らす）と、前の形が道具に戻っていないかを見る"""
from __future__ import annotations

import pathlib
import re
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
STAGING = ROOT / "apps" / "e2e" / "staging"
STEPS = STAGING / "_lib" / "f4-steps.ts"
SPEC = STAGING / "k456-f4.spec.ts"
G65 = ROOT / "scripts" / "ci" / "g65.d" / "K-1553.txt"

# 道具の側の字・本線のコードの道（ROOT から）・本線の側の字。本線の側が替われば、道具を直す（K-1553 の 6 つの所を拾う）
SCREEN = [
    # 版と差分の入口は題名の上の行の操作（DetailTop の .k-ntop-acts・K-1454）
    (STEPS, 'page.locator(".k-ntop-acts")', "apps/web/features/F4/create-ticket/detail-head.tsx", '<span className="k-ntop-acts">'),
    (STEPS, '{ name: "版と差分", exact: true }', "apps/web/features/F4/versions/versions-entry.tsx", "      版と差分\n"),
    (STEPS, '{ name: "版と差分", exact: true }', "apps/web/features/F4/create-ticket/detail-head.tsx", "<VersionsEntry ticket={slot} />"),
    # 親の行は属性の並び（.k-prop-row／.k-prop-name）
    (STEPS, ".k-prop-row", "apps/web/features/F4/doc/notion/notion-props.tsx", '<div className="k-prop-row"'),
    (STEPS, ".k-prop-name", "apps/web/features/F4/doc/notion/notion-props.tsx", '<span className="k-prop-name">'),
    # 子チケット・つながりのカードは閉じた形が既定で「開く」で開く。まとまりは h3 を持つ .k-f4-links-group
    (STEPS, '{ name: "子チケット・つながり" }', "apps/web/features/F4/links/views.tsx", 'aria-label="子チケット・つながり"'),
    (STEPS, '{ name: "開く", exact: true }', "apps/web/features/F4/links/views.tsx", "aria-expanded={false} onClick={onOpen}>\n            開く\n"),
    (STEPS, '".k-f4-links-group"', "apps/web/features/F4/links/views.tsx", '<div className="k-f4-links-group">'),
    (STEPS, "/^子チケット \\d+$/", "apps/web/features/F4/links/views.tsx", "<h3>{`子チケット ${childTickets.length}`}</h3>"),
    (STEPS, "/^つながり \\d+$/", "apps/web/features/F4/links/views.tsx", "<h3>{`つながり ${links.length}`}</h3>"),
    (SPEC, 'toContainText("派生先")', "apps/web/features/F4/links/views.tsx", 'source: "派生先",'),
    # 完了は答えの頭の completed（{ at, by }）
    (STEPS, "completed?.at", "apps/api/src/features/F4/create-ticket/hooks.ts",
     "completed: band?.completed_at ? { at: band.completed_at, by: band.completed_by_name ?? null } : null,"),
    # 見つからないの画面は正本の 1 文を最初の「。」で見出しと本文に分ける
    (SPEC, 'notFoundTitle: "見つかりませんでした。"', "apps/web/components/k/error-of.ts", 'const i = entry.message.indexOf("。");'),
    (SPEC, 'notFoundBody: "消されたか、見る権限が無いかもしれません"', "07_qa/test-specs/errors.json",
     '"message": "見つかりませんでした。消されたか、見る権限が無いかもしれません"'),
]

# 道具と試験に戻ってはいけない前の形（注釈を除いたコードで 0 件）
OLD = [
    (STEPS, "header.k-page-head", "版と差分を題の行 header.k-page-head で探す（詳細の頁には無い）"),
    (STEPS, "completed_at", "完了を答えの頭の completed_at で見る（頭には無く、いつも false）"),
    (SPEC, "見つかりませんでした。消されたか", "見つからないを 1 つの字で探す（画面は見出しと本文に分ける）"),
]


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code(path: pathlib.Path) -> str:
    """注釈（// の行と行末の // …・/* … */）を除いた中身。注釈に書いた説明の字で緑にしない"""
    text = re.sub(r"/\*.*?\*/", "", read(path), flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines()) + "\n"


def fn_body(text: str, name: str) -> str | None:
    """export async function <name>( … ) { … } の中身（次の行頭の } まで）。無ければ None"""
    m = re.search(rf"^export (?:async )?function {name}\(.*?\n\}}\n", text, flags=re.S | re.M)
    return m.group(0) if m else None


def missing(pairs: list[tuple[pathlib.Path, str, str, str]], root: pathlib.Path) -> list[str]:
    """道具の側・本線の側のどちらかに字が無い組（無ければ []）。本線の側は root からの道。読めない物も赤"""
    out = []
    for lib, needle, rel, mark in pairs:
        if not lib.is_file() or needle not in code(lib):
            out.append(f"{lib.name} に {needle}")
        target = root / rel
        if not target.is_file() or mark not in read(target):
            out.append(f"{rel} に {mark.strip()}")
    return out


def old_shapes(olds: list[tuple[pathlib.Path, str, str]]) -> list[str]:
    """道具と試験のコードに残っている前の形（無ければ []）"""
    return [why for path, needle, why in olds if needle in code(path)]


class StagingF4Steps(unittest.TestCase):
    def test_K1553_FM_001_no_old_shapes_and_cards_are_opened(self) -> None:
        self.assertEqual(old_shapes(OLD), [], "前の形（題の行・completed_at・1 つの字の見つからない）が道具と試験に無い")
        steps = code(STEPS)
        body = fn_body(steps, "showLinks")
        self.assertIsNotNone(body, "f4-steps.ts に showLinks が在る")
        self.assertRegex(body, r'getByRole\("button", \{ name: "開く", exact: true \}\)\.click\(\)', "カードは「開く」を押してから見る（閉じた形が既定）")
        self.assertRegex(steps, r"export const childRow = \(page: Page, text: string\): Locator =>\s*linkGroup\(page, /\^子チケット \\d\+\$/\)",
                         "子チケットの行は「子チケット」のまとまりの中で探す")
        self.assertRegex(steps, r"export const linkRow = \(page: Page, text: string\): Locator =>\s*linkGroup\(page, /\^つながり \\d\+\$/\)",
                         "つながりの行は「つながり」のまとまりの中で探す（複製は 2 か所に出る）")
        self.assertRegex(steps, r"completed: Boolean\(d\.completed\?\.at\)", "完了は答えの頭の completed.at で見る")
        spec = code(SPEC)
        self.assertRegex(spec, r'getByRole\("heading", \{ level: 1, name: MSG\.notFoundTitle, exact: true \}\)', "見つからないの見出しは h1 で見る")
        self.assertRegex(spec, r"getByText\(MSG\.notFoundBody, \{ exact: true \}\)", "見つからないの本文は別に見る")

    def test_K1553_FM_002_screen_names_are_on_the_screens(self) -> None:
        self.assertEqual(missing(SCREEN, ROOT), [], "道具が頼る画面と口の字が、道具と本線のコードの両方に在る")
        self.assertTrue(G65.is_file() and "python3 scripts/ci/k1553_staging_f4_test.py" in read(G65), "チケットの CI（G65）で流れる")

    def test_K1553_FM_003_detector_does_not_miss_old_shapes(self) -> None:
        with tempfile.TemporaryDirectory() as d:
            planted = pathlib.Path(d)
            old = planted / "f4-steps.ts"
            old.write_text('const head = page.locator("header.k-page-head");\nconst done = Boolean(d.completed_at);\n', encoding="utf-8")
            noted = planted / "noted.ts"
            noted.write_text('// header.k-page-head は前の形\nconst x = 1;\n', encoding="utf-8")
            self.assertEqual(len(old_shapes([(old, n, w) for _p, n, w in OLD[:2]])), 2, "前の形が戻れば赤")
            self.assertEqual(old_shapes([(noted, OLD[0][1], OLD[0][2])]), [], "注釈に書いた字では赤にしない（コードだけを見る）")
            self.assertEqual(len(missing(SCREEN[:2], planted)), 2, "本線のファイルが無ければ赤（読めないのに緑にしない）")


if __name__ == "__main__":
    unittest.main(verbosity=2)
