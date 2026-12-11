"""K-1308：ticket-flow.yaml から、ticket-flow で無くなった設定（preflight・preflight_jobs・ci.web_defer）を消す

  python3 scripts/ci/k1308_flow_config_test.py      全部の行（行 ID は K1308-CF-NNN。11_tickets/K-1308.md の行の表と 1 対 1）

無くなった設定の一覧は ~/.claude/skills/ticket-flow/scripts/setup.py の GONE・GONE_FLOW（2026-11-29 の版）を写した。
CI の台に ~/.claude は無いので、setup.py check そのものは人が確かめる行（K1308-CF-002・judge-skip）で見る。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import pathlib
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
CFG_TEXT = (ROOT / "ticket-flow.yaml").read_text(encoding="utf-8")
CFG = yaml.safe_load(CFG_TEXT) or {}
# setup.py の GONE（根の鍵）と GONE_FLOW（入れ子の鍵）のうち、この設定に関わる物
# vm（自分の台・2026-12-04 から CI は GitHub の使い捨ての台だけ・決める人 answer=0e6a38cd9b85）と tests_pattern（試験の道は tests_paths の 1 つ）も
#   今の setup.py の GONE にある（2026-12-11 の版）
GONE_TOP = ("preflight", "preflight_jobs", "preflight_skip", "recheck_jobs", "vm", "tests_pattern")
GONE_CI = ("web_defer", "queue_depth", "stage_branches", "stage_ci_each", "early_reserve")


class GoneKeys(unittest.TestCase):
    def test_K1308_CF_001_gone_keys_removed_and_live_keys_kept(self) -> None:
        for k in GONE_TOP:
            self.assertNotIn(k, CFG, f"無くなった設定 {k} が残っている")
        ci = CFG.get("ci") or {}
        for k in GONE_CI:
            self.assertNotIn(k, ci, f"無くなった設定 ci.{k} が残っている")
        # 消した鍵を説明していた注も残さない（字の web_defer・preflight_jobs が注にも無い）
        self.assertNotIn("web_defer", CFG_TEXT)
        self.assertNotIn("preflight", CFG_TEXT)
        # 生きている鍵は変えない
        self.assertEqual(CFG.get("mainline"), "claude/modest-lamport-77ue02")
        self.assertEqual(ci.get("workflow"), "v3-gate.yml")
        self.assertEqual(ci.get("web_rows"), "-UI-", "画面を持つチケットを見分ける印（start が読む）は残る")
        self.assertEqual((ci.get("inputs") or {}).get("web"), "web")
        for k in ("weight", "changes_ignore", "cut", "answers", "tests_paths"):
            self.assertIn(k, CFG, f"生きている設定 {k} が消えた")


if __name__ == "__main__":
    unittest.main(verbosity=2)
