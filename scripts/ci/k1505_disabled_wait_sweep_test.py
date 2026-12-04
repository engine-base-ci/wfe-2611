#!/usr/bin/env python3
"""K-1505：段 v1.0.4 の枝で k1363 の字の検査（scripts/ci/disabled_wait.py）が赤 35 件だった試験のファイルを、
押せないことを手当て（hydration）の後に読む形に直す。直すのは確かめ方だけで、的（どの物か）・説明の字・期待（押せない）は替えない。
  CI-001 DW1 の 32 か所：前の `expect(<的>[, <説明>]).toBeDisabled()` が、同じ的・同じ説明の
         `expectDisabled(<的>[, <説明>])`（k252 は別名 expectHydratedDisabled）として、ファイルごとに決まった数だけ在る。
         17 本のどれにも直の `.toBeDisabled(` が 0
  CI-002 DW2 の 2 か所：k1404 の membersShape・k587 の slashOff は、読む前に `await hydrated(page)` を待ち、
         読む式（isDisabled・aria-disabled）は前と同じ字のまま
  CI-003 取り込み：直した 18 本は道具（../_lib/hydrated）から使う名前を取り込む（k252 は別名で 1 行）
  CI-004 見分け：前の形（直の toBeDisabled・hydrated の無い slashOff）を使い捨ての置き場に書くと CI-001・CI-002 の見方が赤にする
段の木で disabled_wait.py が 0 件になることは前からの K1363-DW-001（scripts/ci/k1363_disabled_wait_test.py）が見る。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import pathlib
import re
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
RAW = re.compile(r"\.toBeDisabled\(")
HELPER_IMPORT = re.compile(r'import\s*\{([^}]*)\}\s*from\s*"\.\./_lib/hydrated";')

# ファイル → {直した後の呼び: 数}（前の expect(<的>[, <説明>]).toBeDisabled() の数と同じ）
CALLS: dict[str, dict[str, int]] = {
    "apps/web/tests/k/k1404-page-frame-loading.spec.ts": {
        "expectDisabled(invite)": 1,
        'expectDisabled(page.getByRole("button", { name: "＋ グループ", exact: true }))': 1,
        'expectDisabled(page.getByRole("button", { name: "並びを替える", exact: true }))': 1,
    },
    "apps/web/tests/k/k1426-settings-priorities.spec.ts": {"expectDisabled(box)": 1},
    "apps/web/tests/k/k1427-priority-pick.spec.ts": {
        "expectDisabled(pick(page))": 2,
        'expectDisabled(page.getByRole("combobox", { name: "優先度" }))': 1,
    },
    "apps/web/tests/k/k1435-kselect.spec.ts": {"expectDisabled(b)": 1},
    "apps/web/tests/k/k1441-select.spec.ts": {"expectDisabled(b)": 1},
    "apps/web/tests/k/k1442-create-selects.spec.ts": {
        'expectDisabled(pick(page, "状態"))': 1,
        'expectDisabled(pick(page, "節目"))': 1,
    },
    "apps/web/tests/k/k1446-filter-bar.spec.ts": {
        'expectDisabled(field(page, "優先度"))': 1,
        "expectDisabled(field(page, name), name)": 1,
        'expectDisabled(field(page, "担当者"))': 1,
    },
    "apps/web/tests/k/k1455-prop-edit.spec.ts": {
        "expectDisabled(stageBox(page))": 1,
        "expectDisabled(go)": 1,
        "expectDisabled(box)": 2,
    },
    "apps/web/tests/k/k1458-title-kind-group.spec.ts": {'expectDisabled(combo(page, "グループ"))': 1},
    "apps/web/tests/k/k1493-settings-milestones.spec.ts": {
        'expectDisabled(d.getByRole("combobox", { name: "移す先の節目" }))': 1,
        'expectDisabled(d2.getByRole("radio", { name: "別の節目に移す", exact: true }))': 1,
    },
    "apps/web/tests/k/k1495-band-milestone.spec.ts": {"expectDisabled(ms(page))": 3},
    "apps/web/tests/k/k1501-move-children.spec.ts": {
        "expectDisabled(move(page))": 2,
        "expectDisabled(cancel(page))": 1,
    },
    "apps/web/tests/k/k252-ticket-list-all.spec.ts": {
        'expectHydratedDisabled(box.getByRole("combobox", { name: t, exact: true }), t)': 1,
    },
    "apps/web/tests/k/k395-progress.spec.ts": {"expectDisabled(stageBtn(page))": 1},
    "apps/web/tests/k/k478-filter.spec.ts": {"expectDisabled(it, t)": 1},
    "apps/web/tests/k/k569-items.spec.ts": {"expectDisabled(c)": 1},
    "apps/web/tests/k/k818-members-list.spec.ts": {'expectDisabled(roleBtn(page, "営業", "鈴木 一郎"))': 1},
}

# DW2：(ファイル, 手伝いの関数の頭, 読む式)
WAITS = [
    (
        "apps/web/tests/k/k1404-page-frame-loading.spec.ts",
        "const membersShape = async (page: Page) =>",
        'inviteDisabled: await page.getByRole("button", { name: "＋ 招く", exact: true }).isDisabled(),',
    ),
    (
        "apps/web/tests/k/k587-doc-editor-format.spec.ts",
        "async function slashOff(page: Page, name: string) {",
        'const off = (await item.isDisabled()) || (await item.getAttribute("aria-disabled")) === "true";',
    ),
]

# 取り込む名前（ファイル → 道具から取り込む名前の集まり）
IMPORTS: dict[str, set[str]] = {f: {"expectDisabled"} for f in CALLS}
IMPORTS["apps/web/tests/k/k1404-page-frame-loading.spec.ts"] = {"expectDisabled", "hydrated"}
IMPORTS["apps/web/tests/k/k252-ticket-list-all.spec.ts"] = {"expectDisabled as expectHydratedDisabled"}
IMPORTS["apps/web/tests/k/k587-doc-editor-format.spec.ts"] = {"hydrated"}


def calls_red(text: str, want: dict[str, int]) -> list[str]:
    reds = [f"{c} が {text.count(c)} か所（{n} のはず）" for c, n in want.items() if text.count(c) != n]
    if RAW.search(text):
        reds.append("直の .toBeDisabled( が残る")
    return reds


def wait_red(text: str, head: str, read: str) -> list[str]:
    if head not in text:
        return [f"手伝いの関数の頭 {head!r} が無い"]
    start = text.index(head)
    if read not in text[start:]:
        return [f"読む式 {read!r} が {head!r} の後に無い（字を替えた）"]
    between = text[start:text.index(read, start)]
    return [] if "await hydrated(page);" in between else [f"{head!r} の中で読む前に await hydrated(page); が無い"]


def imported(text: str) -> set[str]:
    out: set[str] = set()
    for m in HELPER_IMPORT.finditer(text):
        out |= {re.sub(r"\s+", " ", x.strip()) for x in m.group(1).split(",") if x.strip()}
    return out


def read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


class K1505DisabledWaitSweep(unittest.TestCase):
    def test_K1505_CI_001_dw1_same_target_and_message(self) -> None:
        """K1505-CI-001 DW1 の 32 か所が同じ的・同じ説明の expectDisabled になり、17 本に直の .toBeDisabled( が 0"""
        self.assertEqual(sum(sum(v.values()) for v in CALLS.values()), 32)
        reds = {f: r for f in CALLS if (r := calls_red(read(f), CALLS[f]))}
        self.assertEqual(reds, {})

    def test_K1505_CI_002_dw2_waits_before_one_shot_read(self) -> None:
        """K1505-CI-002 k1404 の membersShape・k587 の slashOff は読む前に hydrated を待ち、読む式は前と同じ字"""
        reds = {f: r for f, head, rd in WAITS if (r := wait_red(read(f), head, rd))}
        self.assertEqual(reds, {})

    def test_K1505_CI_003_helper_imported(self) -> None:
        """K1505-CI-003 直した 18 本は道具 ../_lib/hydrated から使う名前を取り込む"""
        missing = {f: sorted(names - imported(read(f))) for f, names in IMPORTS.items() if names - imported(read(f))}
        self.assertEqual(missing, {})

    def test_K1505_CI_004_old_forms_are_red(self) -> None:
        """K1505-CI-004 見分け：前の形（直の toBeDisabled・hydrated の無い slashOff・字を替えた読む式）は赤、直した形は緑"""
        with tempfile.TemporaryDirectory() as d:
            p = pathlib.Path(d) / "x.spec.ts"
            p.write_text("  await expect(b).toBeDisabled();\n", encoding="utf-8")
            self.assertTrue(calls_red(p.read_text(encoding="utf-8"), {"expectDisabled(b)": 1}))
            self.assertEqual(calls_red("  await expectDisabled(b);\n", {"expectDisabled(b)": 1}), [])
            head, rd = WAITS[1][1], WAITS[1][2]
            self.assertTrue(wait_red(f"{head}\n  {rd}\n}}\n", head, rd))
            self.assertTrue(wait_red(f"{head}\n  await hydrated(page);\n  const off = await item.isDisabled();\n}}\n", head, rd))
            self.assertEqual(wait_red(f"{head}\n  await hydrated(page);\n  {rd}\n}}\n", head, rd), [])
            self.assertEqual(imported('import { expectDisabled, hydrated } from "../_lib/hydrated";\n'), {"expectDisabled", "hydrated"})


if __name__ == "__main__":
    unittest.main()
