#!/usr/bin/env python3
"""K-1373：切る段の範囲の検査（cut.scope_cmd＝scripts/ci/cut_check.py scope）で、段の全部の CI まで気づかなかった頭の欄の 3 つの誤りを切った時点で止める。
  CS-001〜003 正のモック（canvas_field_gate.py と同じ判定）：画面のコードを changes: に持つのに canvas も mock も無い（G68 で 4 段・5 回戻った類）
  CS-004   無い画面・口・関門（coverage_gate.py の KC5 と同じ判定）を screens・apis・choke_points に書いた
  CS-005〜006 repo のファイルを読む試験（tests:・carry:）を CI の範囲の地図（reads_ok・data_links）に載せる用意が無い（K107-CS-032・K248-G57-002 で 2 段・7 本戻った類）
  CS-007〜008 cut_check.py scope の終わりの値と出力（赤の文は標準エラー・JSON の problems）
関数 cut_check.head_problems(root, ticket, files, rules) -> list[str] を作りものの木で、CLI を本物の木で見る。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
import cut_check  # noqa: E402

TOOL = ROOT / "scripts" / "ci" / "cut_check.py"
MOCKS = "apps/web/app/(dev)/dev/mock/f1/mocks.tsx"
RULES = {"reads_ok": {"apps/web/test/known.test.ts": "前から載っている"}, "data_links": [{"paths": ["x"], "tests": ["apps/api/test/linked.test.ts"]}]}
READS = 'import { readFileSync } from "node:fs";\nconst t = readFileSync("11_tickets/K-1.md", "utf8");\n'


class Tree:
    def __init__(self) -> None:
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="k1373-"))
        self.write("04_design/fidelity.json", json.dumps({"_doc": "試し", "groups": [{"id": "g1", "owner": "K-50", "enrolled": False}]}))
        self.write("scripts/ci/canvas_field_ledger.json", json.dumps({"_doc": "試し", "entries": []}))
        self.write(MOCKS, 'export const MOCKS: readonly MockEntry[] = [\n  { id: "m1", screen: "login", label: "試し", ticket: "K-50" },\n];\n')
        self.write("05_flow/flow.json", json.dumps({"screens": [{"id": "login", "release": "v1"}], "backbone": []}))
        self.write("08_api/endpoints.json", json.dumps({"endpoints": [{"operation_id": "signIn"}]}))

    def write(self, rel: str, text: str) -> None:
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")

    def ticket(self, tid: str, body: str = "## 目的\n\n試し\n", **head: str) -> None:
        fields = {"id": tid, "stage": "未着手", "screens": "[]", "apis": "[]", "choke_points": "[]", **head}
        self.write(f"11_tickets/{tid}.md", "---\n" + "".join(f"{k}: {v}\n" for k, v in fields.items()) + "---\n" + body)

    def problems(self, tid: str, files: list[str]) -> list[str]:
        return cut_check.head_problems(self.root, tid, files, RULES)


class HeadProblems(unittest.TestCase):
    def setUp(self) -> None:
        self.t = Tree()

    def test_K1373_CS_001_screen_code_without_positive(self) -> None:
        """K1373-CS-001 changes: に画面のコード（apps/web/features/…）があり canvas も mock も無いと、番号・道・「正のモック」を含む 1 件"""
        self.t.ticket("K-60", changes="[apps/web/features/F1/a.tsx]")
        got = self.t.problems("K-60", ["apps/web/features/F1/a.tsx"])
        self.assertEqual(len(got), 1, got)
        self.assertIn("K-60", got[0])
        self.assertIn("apps/web/features/F1/a.tsx", got[0])
        self.assertIn("正のモック", got[0])

    def test_K1373_CS_002_positive_or_not_applied_is_clean(self) -> None:
        """K1373-CS-002 mock: [自分の状態]・canvas: [自分の組] を持つ・取り込み済み（確認中）・子を持つ親・画面のコードを持たない（lib・試験だけ）は 0 件"""
        self.t.ticket("K-50", mock="[m1]", changes=f"[apps/web/features/F1/a.tsx, {MOCKS}]")
        self.assertEqual(self.t.problems("K-50", ["apps/web/features/F1/a.tsx"]), [])
        self.t.ticket("K-50", canvas="[g1]", changes="[apps/web/features/F1/a.tsx]")
        self.assertEqual(self.t.problems("K-50", ["apps/web/features/F1/a.tsx"]), [])
        self.t.ticket("K-61", stage="確認中", changes="[apps/web/features/F1/a.tsx]")
        self.assertEqual(self.t.problems("K-61", []), [])
        self.t.ticket("K-62", changes="[apps/web/features/F1/a.tsx]")
        self.t.ticket("K-63", parent="K-62", changes="[apps/web/lib/x.ts]")
        self.assertEqual(self.t.problems("K-62", []), [])
        self.assertEqual(self.t.problems("K-63", ["apps/web/lib/x.ts"]), [])

    def test_K1373_CS_003_wrong_positive_is_red(self) -> None:
        """K1373-CS-003 正の中身の誤り（無い状態の id・ほかの持ち主の組）も canvas_field_gate と同じ順（mock → 空でない canvas → 当てて正が無い）で 1 件以上・その id を出す。
        画面のコードを持たないチケットの mock の誤りも赤・台帳のチケットは未着手のあいだ正が無くても 0・台帳のチケットが mock を書いたら「台帳」の件"""
        self.t.ticket("K-64", mock="[m9]", changes="[apps/web/features/F1/a.tsx]")
        got = self.t.problems("K-64", [])
        self.assertTrue(got and any("m9" in g for g in got), got)
        self.t.ticket("K-65", canvas="[g1]", changes="[apps/web/features/F1/a.tsx]")
        got = self.t.problems("K-65", [])
        self.assertTrue(got and any("g1" in g for g in got), got)
        self.t.ticket("K-69", mock="[m9]", changes="[scripts/x.py]")   # 画面のコードを持たなくても、mock を書けば中身を見る（G68 と同じ順）
        got = self.t.problems("K-69", [])
        self.assertTrue(got and any("m9" in g for g in got), got)
        self.t.write("scripts/ci/canvas_field_ledger.json", json.dumps({"_doc": "試し", "entries": [{"ticket": "K-70", "reason": "前からあるチケット"}]}, ensure_ascii=False))
        self.t.ticket("K-70", changes="[apps/web/features/F1/a.tsx]")   # 台帳のチケットは未着手のあいだ正が無くても通す
        self.assertEqual(self.t.problems("K-70", []), [])
        self.t.ticket("K-70", mock="[m1]", changes=f"[apps/web/features/F1/a.tsx, {MOCKS}]")   # 台帳のチケットが正を書いたら G68 と同じく「台帳から消す」
        got = self.t.problems("K-70", [])
        self.assertTrue(got and any("台帳" in g for g in got), got)

    def test_K1373_CS_004_unknown_screen_api_choke(self) -> None:
        """K1373-CS-004 screens の無い画面（v1 に無い）・apis の無い口・choke_points の C9 を 1 件ずつ出し（KC5 と同じ）、在る物（login・signIn・C1）は出さない"""
        self.t.ticket("K-66", screens="[login, ghost]", apis="[signIn, noSuchOp]", choke_points="[C1, C9]")
        got = self.t.problems("K-66", [])
        self.assertEqual(len(got), 3, got)
        self.assertTrue(any("ghost" in g for g in got))
        self.assertTrue(any("noSuchOp" in g for g in got))
        self.assertTrue(any("C9" in g for g in got))
        self.assertFalse(any("login" in g or "signIn" in g for g in got), got)

    def test_K1373_CS_005_reading_test_needs_scope_registration(self) -> None:
        """K1373-CS-005 運ぶ試験（tests:・carry: の物）がファイルを読むのに地図（reads_ok・data_links）に無く、changes: に
        scripts/ci/ci_scope.d/<ID>.json が無いと、その試験の道と ci_scope.d を出す 1 件。地図に在る試験・読まない試験・CI の検査の範囲の外（scripts/ci の py の試験）は 0"""
        self.t.write("apps/web/test/k67.test.ts", READS)
        self.t.write("apps/web/test/known.test.ts", READS)
        self.t.write("apps/api/test/linked.test.ts", READS)
        self.t.write("apps/web/test/plain.test.ts", "export const a = 1;\n")
        self.t.write("scripts/ci/k67_x_test.py", 'import subprocess\nsubprocess.run(["readFileSync"])\n')
        self.t.ticket("K-67", tests="[apps/web/test/k67.test.ts]", changes="[scripts/x.py]")
        got = self.t.problems("K-67", ["scripts/x.py", "apps/web/test/k67.test.ts", "apps/web/test/known.test.ts",
                                       "apps/api/test/linked.test.ts", "apps/web/test/plain.test.ts", "scripts/ci/k67_x_test.py"])
        self.assertEqual(len(got), 1, got)
        self.assertIn("apps/web/test/k67.test.ts", got[0])
        self.assertIn("scripts/ci/ci_scope.d/K-67.json", got[0])

    def test_K1373_CS_006_registration_must_name_the_test(self) -> None:
        """K1373-CS-006 changes: に scripts/ci/ci_scope.d/K-68.json があり、チケットの文の ci_scope.d/K-68.json を書いた行にその試験の道があれば 0。
        その行に道が無ければ（別の節にだけ道がある）1 件（作り手が載せ忘れる）"""
        self.t.write("apps/web/test/k68.test.ts", READS)
        files = ["scripts/ci/ci_scope.d/K-68.json", "apps/web/test/k68.test.ts"]
        body = '## 実施事項\n\n| CI の範囲の地図 | `{"reads_ok": {"apps/web/test/k68.test.ts": "11_tickets を読む"}}` |\n'
        self.t.ticket("K-68", body=body, tests="[apps/web/test/k68.test.ts]", changes="[scripts/ci/ci_scope.d/K-68.json]")
        self.assertEqual(self.t.problems("K-68", files), [])
        body2 = "## 目的\n\napps/web/test/k68.test.ts で確かめる\n\n## 実施事項\n\n| CI の範囲の地図 | scripts/ci/ci_scope.d/K-68.json を足す |\n"
        self.t.ticket("K-68", body=body2, tests="[apps/web/test/k68.test.ts]", changes="[scripts/ci/ci_scope.d/K-68.json]")
        got = self.t.problems("K-68", files)
        self.assertEqual(len(got), 1, got)
        self.assertIn("apps/web/test/k68.test.ts", got[0])

    def test_K1373_CS_007_missing_ticket_is_red(self) -> None:
        """K1373-CS-007 11_tickets にチケットの md が無ければ「無い」の 1 件。読む物（fidelity.json など）が無い・壊れていれば「読めない」と道を書いた件（落ちて Traceback にしない・黙って 0 件にしない）"""
        got = self.t.problems("K-404", [])
        self.assertEqual(len(got), 1, got)
        self.assertIn("K-404", got[0])
        self.t.ticket("K-60", changes="[apps/web/features/F1/a.tsx]")
        (self.t.root / "04_design/fidelity.json").unlink()
        got = self.t.problems("K-60", [])
        self.assertTrue(got and any("読めない" in g and "fidelity.json" in g for g in got), got)


class Cli(unittest.TestCase):
    def run_scope(self, ticket: str, *files: str) -> subprocess.CompletedProcess:
        return subprocess.run([sys.executable, str(TOOL), "scope", "--ticket", ticket, "--files", *files], cwd=ROOT, capture_output=True, text=True, timeout=300)

    def test_K1373_CS_008_cli_exit_and_output(self) -> None:
        """K1373-CS-008 本物の木：赤の無いチケット（K-330・この葉 K-1373）は 0 で JSON の problems が []。無い番号 K-999999 は 1 で、
        赤の文を標準エラーに出し、標準出力の JSON の problems にも同じ文（affects・ci_wide・unmapped は今のまま出す）"""
        r = self.run_scope("K-330", "apps/web/features/F2/invite/views.tsx")
        self.assertEqual(r.returncode, 0, r.stderr)
        got = json.loads(r.stdout)
        self.assertEqual(got["problems"], [])
        self.assertEqual(got["affects"], ["@kaname/web"])
        r = self.run_scope("K-1373", "scripts/ci/cut_check.py")
        self.assertEqual(r.returncode, 0, r.stderr)
        r = self.run_scope("K-999999", "scripts/ci/cut_check.py")
        self.assertEqual(r.returncode, 1)
        got = json.loads(r.stdout)
        self.assertEqual(len(got["problems"]), 1)
        self.assertIn("K-999999", r.stderr)
        self.assertIn("ci_wide", got)


if __name__ == "__main__":
    unittest.main()
