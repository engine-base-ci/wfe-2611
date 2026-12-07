#!/usr/bin/env python3
"""K-1503：段 v1.0.4 の枝で合わせたときにできた整形の赤を直す。
段の CI 47318625513 の G1 lint で、段の枝 i/v1.0.4 の木が prettier・eslint の決まりを外れていた（どの葉の木でも緑）。
  CI-001 試験でない 3 本（段の枝で合わせた行が長い 1 行になった）に prettier --check が緑
  CI-002 試験のファイル 21 本（prettier の整形だけが外れていた）に prettier --check が緑
  CI-003 試験のファイル 5 本（eslint の 6 件：使わない名前・import() の型注釈）に eslint が緑
  （k478-filter.spec.ts:16 の使っていない expectDisabled は後に入る K-1505 が使うので外す・PM の決め）
  CI-004 見分け：使い捨ての置き場で、整っていない 1 本を prettier --check が赤にし、整った 1 本を緑にする（道具が無い・何も見ずに緑にしない）
道具は木の node_modules/.bin の prettier・eslint（CI の spec の組は pnpm install の後）。無ければ FileNotFoundError で赤（流さずに緑にしない）。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import pathlib
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
BIN = ROOT / "node_modules" / ".bin"

MERGED = [
    "apps/api/src/features/F4/create-ticket/hooks.ts",
    "apps/web/features/F10/ws/log.tsx",
    "apps/web/features/F4/ticket-peek/peek-host.tsx",
]
PRETTIER_TESTS = [
    "apps/api/test/features/F4/ticket-milestone.test.ts",
    "apps/api/test/features/F5/change-log-stage.test.ts",
    "apps/api/test/features/F9/settings.harness.ts",
    "apps/api/test/features/F9/ticket-milestones-write.test.ts",
    "apps/api/test/features/F9/ticket-priorities-read.test.ts",
    "apps/api/test/features/F9/ticket-priorities-write.test.ts",
    "apps/web/tests/k/k1400-list-live-query.spec.ts",
    "apps/web/tests/k/k1403-detail-loading.spec.ts",
    "apps/web/tests/k/k1404-page-frame-loading.spec.ts",
    "apps/web/tests/k/k1428-members-role.spec.ts",
    "apps/web/tests/k/k1439-stage-kind-tone.spec.ts",
    "apps/web/tests/k/k1441-select.spec.ts",
    "apps/web/tests/k/k1455-prop-edit.spec.ts",
    "apps/web/tests/k/k1458-title-kind-group.spec.ts",
    "apps/web/tests/k/k1483-old-anchors.spec.ts",
    "apps/web/tests/k/k1486-person-tone-ticket.spec.ts",
    "apps/web/tests/k/k1487-person-tone-people.spec.ts",
    "apps/web/tests/k/k1495-band-milestone.spec.ts",
    "apps/web/tests/k/k1496-gantt-flags.spec.ts",
    "apps/web/tests/k/k1497-overview-milestones.spec.ts",
    "apps/web/tests/k/k571-detail-body.spec.ts",
]
ESLINT_TESTS = [
    "apps/api/test/features/F9/ticket-priorities-write.test.ts",
    "apps/web/tests/k/k1426-settings-priorities.spec.ts",
    "apps/web/tests/k/k1428-members-role.spec.ts",
    "apps/web/tests/k/k1454-notion-detail.spec.ts",
    "apps/web/tests/k/k1458-title-kind-group.spec.ts",
]


def tool(name: str) -> pathlib.Path:
    p = BIN / name
    if not p.exists():
        raise FileNotFoundError(f"{p} が無い（pnpm install の後に流す・流さずに緑にしない）")
    return p


def run(cwd: pathlib.Path, name: str, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run([str(tool(name)), *args], cwd=cwd, capture_output=True, text=True)


def prettier_bad(cwd: pathlib.Path, files: list[str]) -> str:
    """prettier --check が赤の時の出力（緑なら空）。ファイルが無ければ prettier が赤にする"""
    r = run(cwd, "prettier", "--check", *files)
    return "" if r.returncode == 0 else (r.stdout + r.stderr)


class StageMergeFormatTest(unittest.TestCase):
    def test_K1503_CI_001_merged_files_pass_prettier(self) -> None:
        """K1503-CI-001 段の枝で合わせた 3 本に prettier --check が緑"""
        self.assertEqual(prettier_bad(ROOT, MERGED), "", "合わせた行が prettier の決まりを外れている")

    def test_K1503_CI_002_test_files_pass_prettier(self) -> None:
        """K1503-CI-002 試験のファイル 21 本に prettier --check が緑"""
        self.assertEqual(prettier_bad(ROOT, PRETTIER_TESTS), "", "試験のファイルが prettier の決まりを外れている")

    def test_K1503_CI_003_test_files_pass_eslint(self) -> None:
        """K1503-CI-003 試験のファイル 5 本に eslint が緑（6 件が 0 件）"""
        r = run(ROOT, "eslint", "--max-warnings", "0", *ESLINT_TESTS)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_K1503_CI_004_prettier_check_tells_apart(self) -> None:
        """K1503-CI-004 使い捨ての置き場：整っていない 1 本は赤・整った 1 本は緑・無いファイルは赤"""
        with tempfile.TemporaryDirectory() as d:
            r = pathlib.Path(d)
            (r / ".prettierrc").write_text((ROOT / ".prettierrc").read_text(encoding="utf-8"), encoding="utf-8")
            (r / "bad.ts").write_text("const a = [ 1,2 ]\n", encoding="utf-8")
            (r / "good.ts").write_text("const a = [1, 2];\n", encoding="utf-8")
            self.assertIn("bad.ts", prettier_bad(r, ["bad.ts"]))
            self.assertEqual(prettier_bad(r, ["good.ts"]), "")
            self.assertNotEqual(prettier_bad(r, ["missing.ts"]), "", "無いファイルを緑にしない")


if __name__ == "__main__":
    unittest.main()
