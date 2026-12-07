#!/usr/bin/env python3
"""K-1368：統合の枝の回でも、正のモックの無い葉が画面のコードを変えていないかを葉ごとに見る（K-1355 の CG-025 で「葉ごとの差分は見ない」と知らせるだけだった所）。
統合の枝では段の持ち物が段ごとに 1 つのコミットにまとまり、葉の取り込みのコミットが無い。葉ごとの持ち物（段の枝に入れた葉の変えたファイル・changes-add で
足した物も含む）は ticket-flow が知っているので、CI の入口 leaf_files（{"K-9": ["apps/web/…", …], …} の JSON の字）で受け取り、
canvas_field_gate.py --leaf-files '<JSON>' で照らす。
  IL-001〜005 canvas_field_gate.py の --leaf-files（作りものの git の木・K-1355 の試験の作りを使う）
  IL-006 CI の結線（ticket-flow.yaml の ci.inputs・G68 の命令と env・workflow の入口）
  IL-007 --leaf-files があるのに --leaves が空
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import json
import pathlib
import re
import sys
import unittest

import yaml

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
import k1355_canvas_derive_test as k1355  # noqa: E402  K-1355 の作りものの木（Fake）と赤・緑の見方（Base）。試験の類は取り込まない（同じ試験を 2 回流さない）

INTEG = "K-9 merge: 段 段5 の持ち物を統合の枝に入れる"


class IntegLeafFiles(k1355.Base):
    def commit(self, rel: str, subject: str) -> None:
        self.f.write(rel, f"// {subject}\n")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", subject)

    def integ(self, leaf_files: object, ids: str = "K-9 K-10"):
        text = leaf_files if isinstance(leaf_files, str) else json.dumps(leaf_files, ensure_ascii=False)
        return self.f.run("--ledger-base-ref", "base", "--leaves", ids, "--leaf-files", text)

    def setUp(self) -> None:
        super().setUp()
        self.f.git("init", "-q")
        self.f.write("apps/web/tests/k/x.spec.ts", "// 前\n")
        self.f.ticket("K-9", changes="[apps/web/tests/k/x.spec.ts]")
        self.f.ticket("K-10", changes="[apps/web/tests/k/x.spec.ts]")
        self.f.write("ticket-flow.yaml", 'changes_ignore:\n  - "apps/web/styles/k-tokens.css"\n')
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "K-1 base")
        self.f.git("tag", "base")
        self.commit("apps/web/features/F1/a.tsx", INTEG)   # 統合の枝の回（段の持ち物が 1 つのコミット）

    def test_K1368_IL_001_positive_less_leaf_with_screen_code_is_red(self) -> None:
        """K1368-IL-001 統合の枝の回に --leaf-files で葉 K-9（正の無い葉）の持ち物に画面のコードがあれば 1。番号・道・「正のモックが無い」を出し、
        「葉ごとの差分は見ない」の知らせは出さない。K-10 の持ち物が試験だけなら K-10 は出ない"""
        r = self.integ({"K-9": ["apps/web/features/F1/a.tsx"], "K-10": ["apps/web/tests/k/x.spec.ts"]})
        self.red(r, "K-9", "apps/web/features/F1/a.tsx", "正のモックが無い", "--leaf-files の持ち物")
        self.assertNotIn("葉の取り込みのコミット（", r.stdout)
        self.assertNotIn("K-10：", r.stdout)
        self.assertNotIn("葉ごとの差分は見ない", r.stdout)

    def test_K1368_IL_002_positive_leaf_and_generated_are_green(self) -> None:
        """K1368-IL-002 正のある葉（mock: [自分の状態]）の画面のコードと、生成物（changes_ignore の apps/web/styles/k-tokens.css）は数えず 0"""
        self.f.mocks([("m1", "K-9")])
        self.f.ticket("K-9", mock="[m1]", changes="[apps/web/features/F1/a.tsx]")
        r = self.integ({"K-9": ["apps/web/features/F1/a.tsx"], "K-10": ["apps/web/styles/k-tokens.css", "apps/web/tests/k/x.spec.ts"]})
        self.green(r)

    def test_K1368_IL_003_leaf_missing_from_leaf_files_is_red(self) -> None:
        """K1368-IL-003 --leaves の葉が --leaf-files に無いと 1 で「葉 K-10 の持ち物が --leaf-files に無い」（黙って 0 件と数えない）。
        --leaves に無い番号が --leaf-files にあっても 1"""
        self.red(self.integ({"K-9": ["apps/web/tests/k/x.spec.ts"]}), "葉 K-10 の持ち物が --leaf-files に無い")
        self.red(self.integ({"K-9": [], "K-10": [], "K-77": []}), "--leaf-files の K-77 が --leaves に無い")

    def test_K1368_IL_004_bad_json_is_red(self) -> None:
        """K1368-IL-004 --leaf-files が JSON でない・{番号: [道…]} の形でない（並びでない・道が字でない）なら 1 で「--leaf-files の形が違う」"""
        for bad in ("{", "[]", '{"K-9": "apps/web/x.tsx", "K-10": []}', '{"K-9": [1], "K-10": []}'):
            with self.subTest(bad=bad):
                self.red(self.integ(bad), "--leaf-files の形が違う")

    def test_K1368_IL_005_without_leaf_files_keeps_notice(self) -> None:
        """K1368-IL-005 --leaf-files が空の統合の枝の回は今のまま（0・「統合の枝の回」「葉ごとの差分は見ない」を知らせる・K1355-CG-025）。
        段の枝の回（統合のコミットが無い）では --leaf-files を渡しても葉の取り込みのコミットで見る（JSON は読まない）"""
        r = self.integ("")
        self.green(r)
        self.assertIn("葉ごとの差分は見ない", r.stdout)
        self.f.git("reset", "-q", "--hard", "base")
        self.commit("apps/web/components/k/shell.tsx", "K-9 merge: 葉の持ち物を段の枝に入れる")
        self.commit("apps/web/tests/k/x.spec.ts", "K-10 merge: 葉の持ち物を段の枝に入れる")
        r = self.integ({"K-9": [], "K-10": []})
        self.red(r, "K-9", "apps/web/components/k/shell.tsx")


    def test_K1368_IL_007_leaf_files_without_leaves_is_red(self) -> None:
        """K1368-IL-007 --leaf-files があるのに --leaves が空なら 1 で「--leaf-files を渡したのに --leaves が空」（--ledger-base-ref の回も --no-base の回も・黙って 0 にしない）"""
        text = json.dumps({"K-9": ["apps/web/features/F1/a.tsx"]})
        self.red(self.f.run("--ledger-base-ref", "base", "--leaves", "", "--leaf-files", text), "--leaf-files を渡したのに --leaves が空")
        self.red(self.f.run("--no-base", "--leaf-files", text), "--leaf-files を渡したのに --leaves が空")


class Wiring(unittest.TestCase):
    def test_K1368_IL_006_ci_wiring(self) -> None:
        """K1368-IL-006 ticket-flow.yaml の ci.inputs に leaf_files・workflow の入口 leaf_files（必須でない・既定は空）・
        G68 の命令が --leaf-files "$CI_LEAF_FILES" を渡し、env の CI_LEAF_FILES が inputs.leaf_files"""
        cfg = yaml.safe_load((ROOT / "ticket-flow.yaml").read_text(encoding="utf-8"))
        self.assertEqual(cfg["ci"]["inputs"].get("leaf_files"), "leaf_files")
        wf = yaml.safe_load((ROOT / ".github/workflows/v3-gate.yml").read_text(encoding="utf-8"))
        on = wf.get("on", wf.get(True))
        inp = on["workflow_dispatch"]["inputs"]["leaf_files"]
        self.assertFalse(inp.get("required", False))
        self.assertEqual(inp.get("default", ""), "")
        steps = [s for j in wf["jobs"].values() for s in j.get("steps", []) if "canvas_field_gate.py" in str(s.get("run", ""))]
        self.assertEqual(len(steps), 1)
        self.assertIn('--leaves "$CI_LEAVES" --leaf-files "$CI_LEAF_FILES"', steps[0]["run"], "--leaves のすぐ後ろ（K1355-CG-020 の並びを崩さない）")
        self.assertEqual(str(steps[0]["env"]["CI_LEAF_FILES"]), "${{ inputs.leaf_files }}")
        plan = (ROOT / "05_flow/build_testplan.py").read_text(encoding="utf-8")
        self.assertTrue(re.search(r'--leaf-files \\"\$CI_LEAF_FILES\\"', plan), "G68 は build_testplan.py から作る")


if __name__ == "__main__":
    unittest.main()
