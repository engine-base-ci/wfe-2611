#!/usr/bin/env python3
"""K-204 の試験：staging を指す統合テストの回（.github/workflows/staging-e2e.yml）の形。行 ID は K204-CI-NNN。
見るのは CI の定義だけ。staging にはつながない（つなぐのは、手で起こした staging-e2e.yml の回だけ）"""
from __future__ import annotations

import json
import pathlib
import re
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
WF = ROOT / ".github" / "workflows"
NAMES = ["STAGING_BASE_URL", "STAGING_API_BASE", "STAGING_DATABASE_ADMIN_URL", "STAGING_RESEND_READ_KEY"]
SPECS = "apps/e2e/journeys/**/*.spec.ts"


def load(name: str) -> dict:
    return yaml.safe_load((WF / name).read_text(encoding="utf-8"))


def trigger(wf: dict) -> dict:
    on = wf.get("on", wf.get(True))        # YAML は on: を真偽の True に読む
    return on if isinstance(on, dict) else {str(on): None}


def job() -> dict:
    return load("staging-e2e.yml")["jobs"]["e2e"]


def steps() -> list[dict]:
    return job()["steps"]


def find(pattern: str) -> list[int]:
    return [i for i, s in enumerate(steps()) if re.search(pattern, str(s.get("run", "")))]


class StagingWorkflow(unittest.TestCase):
    def test_K204_CI_001_only_by_hand(self) -> None:
        self.assertEqual(list(trigger(load("staging-e2e.yml"))), ["workflow_dispatch"],
                         "staging を指す回は手で起こしたときだけ（push・PR・時刻では起きない）")

    def test_K204_CI_002_ticket_ci_never_touches_staging(self) -> None:
        for name in ("v3-gate.yml", "release-gate.yml"):
            text = (WF / name).read_text(encoding="utf-8")
            self.assertNotIn("STAGING_", text, f"{name} が staging の住所や鍵の名前を読む")
        self.assertNotIn("e2e", load("v3-gate.yml")["jobs"], "ふだんの CI に、staging を指す組が残っている")

    def test_K204_CI_003_own_vm_only(self) -> None:
        text = (WF / "staging-e2e.yml").read_text(encoding="utf-8")
        self.assertEqual(job()["runs-on"], ["self-hosted", "linux-vm"])
        self.assertNotRegex(text, r"ubuntu-|macos-|windows-", "GitHub の台を使わない")

    def test_K204_CI_004_env_is_names_only(self) -> None:
        wf = load("staging-e2e.yml")
        env = {**(wf.get("env") or {}), **(job().get("env") or {})}
        for name in NAMES:
            self.assertEqual(str(env.get(name, "")).replace(" ", ""), "${{secrets.%s}}" % name, f"{name} は同じ名前の secrets から")
        text = (WF / "staging-e2e.yml").read_text(encoding="utf-8")
        self.assertEqual(sorted(set(re.findall(r"secrets\.([A-Z0-9_]+)", text))), sorted(NAMES), "読む secrets はこの 4 つだけ")
        self.assertNotRegex(text, r"https?://[a-z0-9-]+\.(vercel\.app|supabase\.co)", "staging の住所を定義に書かない")

    def test_K204_CI_005_health_first_and_stops(self) -> None:
        health = find(r"scripts/ci/staging_health\.py")
        run = find(r"pnpm (-s )?e2e:journeys")
        self.assertEqual(len(health), 1, "健康診断の段は 1 つ")
        self.assertEqual(len(run), 1, "統合テストの段は 1 つ")
        self.assertLess(health[0], run[0], "健康診断が先")
        cmd = str(steps()[health[0]]["run"])
        for name in ("STAGING_DATABASE_ADMIN_URL", "STAGING_RESEND_READ_KEY"):
            self.assertRegex(cmd, rf"--need\s+{name}\b", f"{name} が空なら、当てる前に止まる")
        for i in (health[0], run[0]):
            s = steps()[i]
            self.assertNotIn("continue-on-error", s, "落ちても先へ進む印を付けない")
            self.assertNotRegex(str(s["run"]), r"\|\|\s*(true|:)|;\s*true\b|set \+e", "終わりの値を握りつぶさない")
            self.assertNotRegex(str(s.get("if", "")), r"always\(\)|failure\(\)", "前の段が落ちたら流さない")

    def test_K204_CI_006_no_specs_is_said_not_green(self) -> None:
        run = steps()[find(r"pnpm (-s )?e2e:journeys")[0]]
        self.assertIn(f"hashFiles('{SPECS}') != ''", str(run.get("if", "")), "試験が 1 本も無い回は、流したことにしない")
        note = [s for s in steps() if f"hashFiles('{SPECS}') == ''" in str(s.get("if", ""))]
        self.assertEqual(len(note), 1, "試験が無い回は、そう言う段が 1 つ")
        self.assertIn("統合テストがまだ無い", str(note[0].get("run", "")))
        self.assertIn("::warning", str(note[0].get("run", "")), "回のまとめに出る形で言う")

    def test_K204_CI_007_junit_only(self) -> None:
        ups = [s for s in steps() if str(s.get("uses", "")).startswith("actions/upload-artifact")]
        self.assertEqual([(s.get("with") or {}).get("name") for s in ups], ["junit"], "上げるのは JUnit の記録 1 つ（名前は ticket-flow の ci.artifact と同じ）")
        self.assertIn("!cancelled()", str(ups[0].get("if", "")), "落ちた回も記録を上げる")
        paths = str((ups[0].get("with") or {}).get("path", ""))
        self.assertNotRegex(paths, r"playwright-report|test-results|pw-reports", "画面の写しと報告は上げない（K-186 と同じ）")
        run = steps()[find(r"pnpm (-s )?e2e:journeys")[0]]
        env = {**(job().get("env") or {}), **(run.get("env") or {})}
        self.assertRegex(str(env.get("PLAYWRIGHT_JUNIT_OUTPUT_NAME", "")) + str(run.get("run", "")), r"junit/[\w.-]+\.xml", "JUnit の出し先")

    def test_K204_CI_008_generated(self) -> None:
        gens = json.loads((ROOT / "scripts/ci/generated.json").read_text(encoding="utf-8"))["generators"]
        mine = [g for g in gens if "build_testplan.py" in g["run"]]
        self.assertEqual(len(mine), 1)
        self.assertIn(".github/workflows/staging-e2e.yml", mine[0]["outputs"], "手で直した差は生成物の検査が赤にする")
        cfg = yaml.safe_load((ROOT / "ticket-flow.yaml").read_text(encoding="utf-8"))
        self.assertIn(".github/workflows/staging-e2e.yml", cfg["changes_ignore"], "作り手が作り直す物")
        self.assertRegex((WF / "staging-e2e.yml").read_text(encoding="utf-8").splitlines()[0], r"build_testplan\.py が生成")

    def test_K204_CI_009_one_at_a_time(self) -> None:
        conc = load("staging-e2e.yml").get("concurrency") or job().get("concurrency") or {}
        self.assertEqual(conc.get("group"), "staging-e2e", "staging を指す回は同時に 1 つ（試験のデータと回数の制限が混ざる）")
        self.assertIs(conc.get("cancel-in-progress"), False, "後から来た回が、流れている回を止めない")

    def test_K204_CI_010_bounded(self) -> None:
        limit = job().get("timeout-minutes")
        self.assertIsInstance(limit, int, "答えない staging に台を取られ続けない")
        self.assertLessEqual(limit, 30)

    def test_K204_CI_011_read_only_token(self) -> None:
        wf = load("staging-e2e.yml")
        self.assertEqual(wf.get("permissions") or job().get("permissions"), {"contents": "read"})

    def test_K204_CI_012_gate_table(self) -> None:
        gates = json.loads((ROOT / "03_architecture/foundation_gates.json").read_text(encoding="utf-8"))["merge_gates"]
        g15 = [g for g in gates if g["id"] == 15][0]
        self.assertEqual(g15["script"], "pnpm e2e:journeys", "G15 は staging の統合テスト（前の画面の試験 e2e:web ではない）")
        self.assertIn("staging-e2e.yml", g15["condition"])
        plan = json.loads((ROOT / "07_qa/test-plan/test-plan.json").read_text(encoding="utf-8"))
        self.assertNotIn("has-ui", json.dumps(plan, ensure_ascii=False), "has-ui の札で起きる、の書き方が残っている")


if __name__ == "__main__":
    unittest.main(verbosity=2)
