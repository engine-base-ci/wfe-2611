#!/usr/bin/env python3
"""K-640 の試験：CI の定義の全部の組の台（runs-on）が、今の CI の台（GitHub の使い捨ての台 ubuntu-latest）の 1 つの書き方にそろっている。

  python3 scripts/ci/k640_runs_on_test.py      全部の行（行 ID は K640-CI-NNN。11_tickets/K-640.md の行の表と 1 対 1）

見る物：作り手（05_flow/build_testplan.py）と、作った 3 つの定義（.github/workflows/v3-gate.yml・staging-e2e.yml・release-gate.yml）。
2026-12-04 から CI は GitHub の台（engine-base-ci/wfe-2611）だけで流す。作り手の束の形（bundle_form）が台の式を ubuntu-latest に置き換え、
変数を読まない（決める人 answer=0e6a38cd9b85：前の前提＝自分の Mac の VM・変数 CI_RUNNER を確かめる所は捨て、今の定義を確かめる）。
守りたい形は前と同じ：全部の組が同じ 1 つの書き方・外から来る値（入力・秘密・変数）で台を選べない・引き金は外から起こせない。
ほかの試験（k172・k173・k174・k204・k258・k323）は、ここの runner_of で組の台を読む。
"""
from __future__ import annotations

import pathlib
import re
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
WORKFLOWS = ("v3-gate.yml", "staging-e2e.yml", "release-gate.yml")
HOSTED = "ubuntu-latest"   # 今の CI の台（GitHub の使い捨ての台）。作り手の束の形が書く 1 つの名前
OLD_EXPR = "${{ fromJSON(vars.CI_RUNNER || '[\"self-hosted\",\"linux-vm\"]') }}"   # 作り手の RUNS_ON（束の形が HOSTED に置き換える元）
HOSTED_NAME = re.compile(r"ubuntu-(?:latest|\d+\.\d+)")


def runner_of(runs_on) -> str:
    """組の台。GitHub の台の名前 1 つ（文字）だけを読む。式・配列・自分の台の印（self-hosted）・知らない名前は ValueError（黙って通さない）"""
    if not isinstance(runs_on, str) or "${{" in runs_on or not HOSTED_NAME.fullmatch(runs_on.strip()):
        raise ValueError(f"台が GitHub の台の名前 1 つでない：{runs_on!r}")
    return runs_on.strip()


def load(name: str) -> dict:
    return yaml.safe_load((ROOT / ".github" / "workflows" / name).read_text(encoding="utf-8"))


def text(name: str) -> str:
    return (ROOT / ".github" / "workflows" / name).read_text(encoding="utf-8")


def all_jobs() -> list[tuple[str, str, dict]]:
    return [(wf, job, j) for wf in WORKFLOWS for job, j in load(wf)["jobs"].items()]


class EveryJobOnHostedRunner(unittest.TestCase):
    def test_K640_CI_001_every_job_in_every_workflow_has_the_same_runner(self):
        jobs = all_jobs()
        self.assertGreaterEqual(len(jobs), 18, "v3-gate 20 組・staging-e2e 1 組・release-gate 1 組。組が消えたら気づく")
        for wf, job, j in jobs:
            with self.subTest(f"{wf} {job}"):
                self.assertEqual(j.get("runs-on"), HOSTED, "台は 1 字も違わない（組ごとに別の書き方を作らない）")
        for wf in WORKFLOWS:
            self.assertEqual(len(re.findall(r"^\s+runs-on:", text(wf), re.M)), len(load(wf)["jobs"]), f"{wf}：runs-on の行の数＝組の数")

    def test_K640_CI_006_staging_and_release_follow_the_same_runner(self):
        for wf in ("staging-e2e.yml", "release-gate.yml"):
            with self.subTest(wf):
                for job, j in load(wf)["jobs"].items():
                    self.assertEqual(j.get("runs-on"), HOSTED, f"{wf} {job}")
        stg = load("staging-e2e.yml")["jobs"]["e2e"]
        self.assertEqual(stg.get("environment"), "staging", "staging の住所と鍵は Environment だけから（台を替えても変えない）")
        self.assertEqual(stg.get("if"), "github.ref == 'refs/heads/main'", "main からだけ起こせる条件は変えない")


class RunnerValue(unittest.TestCase):
    def test_K640_CI_002_no_variable_and_no_own_machine(self):
        for wf in WORKFLOWS:
            with self.subTest(wf):
                t = text(wf)
                self.assertNotIn("vars.", t, f"{wf}：変数を読まない（台も分ける数も定義とコードに置く・束の形）")
                self.assertNotIn("self-hosted", t, f"{wf}：自分の台の印を残さない（CI は GitHub の台だけ）")
                self.assertNotIn("linux-vm", t, f"{wf}：自分の Mac の VM の印を残さない")
        cfg = yaml.safe_load((ROOT / "ticket-flow.yaml").read_text(encoding="utf-8"))
        self.assertNotIn("vm", cfg, "ticket-flow.yaml に自分の台の設定（vm）が残っていない")
        for wf, job, j in all_jobs():
            self.assertEqual(runner_of(j["runs-on"]), HOSTED, f"{wf} {job}")

    def test_K640_CI_003_reader_takes_only_one_hosted_name(self):
        self.assertEqual(runner_of("ubuntu-latest"), "ubuntu-latest")
        self.assertEqual(runner_of("ubuntu-24.04"), "ubuntu-24.04", "版を書いた GitHub の台の名前も読める")
        for bad in (OLD_EXPR, "${{ vars.CI_RUNNER }}", ["self-hosted", "linux-vm"], ["ubuntu-latest"], "self-hosted", "macos-latest", "", " ", None, 7):
            with self.subTest(bad):
                with self.assertRaises(ValueError, msg=f"GitHub の台の名前 1 つでない {bad!r} は黙って通さない"):
                    runner_of(bad)


class OnlyTheVariable(unittest.TestCase):
    def test_K640_CI_004_no_outside_value_picks_the_machine(self):
        for wf, job, j in all_jobs():
            expr = str(j.get("runs-on"))
            for banned in ("${{", "inputs.", "secrets.", "github.", "env.", "needs.", "matrix.", "vars."):
                self.assertNotIn(banned, expr, f"{wf} {job}：台が {banned} を読む（外から来る値で台を選べてしまう）")
        for wf in WORKFLOWS:
            self.assertNotRegex(text(wf), r"(?<![\w-])(macos-|windows-)\w", f"{wf} に Linux でない台の名前を書かない")

    def test_K640_CI_005_maker_has_one_definition_and_bundle_form_replaces_it(self):
        maker = (ROOT / "05_flow" / "build_testplan.py").read_text(encoding="utf-8")
        self.assertEqual(len(re.findall(r"^RUNS_ON\s*=", maker, re.M)), 1, "台の定義は作り手に 1 つ")
        lines = [ln.strip() for ln in maker.splitlines() if re.match(r"^\s*runs-on: ", ln)]
        self.assertGreaterEqual(len(lines), 12, "作り手の runs-on の行（組の頭の行）")
        for ln in lines:
            self.assertEqual(ln, "runs-on: {RUNS_ON}", "作り手の組の頭の runs-on の行はどれも定義の名前を差す（組ごとに台を直に書かない）")
        form = maker[maker.index("def bundle_form"):]
        self.assertIn(f'"{HOSTED}", yml)', form, "束の形が台の定義を GitHub の台の名前 1 つに置き換える")
        for wf in WORKFLOWS:
            self.assertNotIn("fromJSON(vars.CI_RUNNER", text(wf), f"{wf}：置き換えの漏れ（作り手の式が定義に残る）")


class OnlyHandStartedTriggers(unittest.TestCase):
    """公開のリポジトリで流す前提：外（fork・コメント・PR）から勝手に起こせる引き金が無い（PR の回を起こすのは tf-gate.yml の 1 本だけ・秘密を渡さない）"""

    BANNED = ("pull_request", "pull_request_target", "issue_comment", "workflow_run", "pull_request_review", "pull_request_review_comment", "schedule", "repository_dispatch", "issues", "fork")

    @staticmethod
    def on_of(name: str) -> dict:
        doc = load(name)
        on = doc.get("on", doc.get(True))   # YAML 1.1 は on を True に読む
        return on if isinstance(on, dict) else {k: None for k in (on if isinstance(on, list) else [on])}

    def test_K640_CI_007_triggers_are_hand_call_tag_only_and_secrets_are_narrow(self):
        # 今の CI：v3-gate は手で起こすか tf-gate から workflow_call で呼ぶだけ（PR の引き金は tf-gate.yml の 1 本だけ・秘密は渡さない）。
        #   release-gate の release の引き金は束の形が外した（在るタグへの release は担当も出せる・起点にしない）
        want = {"v3-gate.yml": {"workflow_dispatch", "workflow_call"}, "staging-e2e.yml": {"workflow_dispatch"}, "release-gate.yml": {"workflow_dispatch", "push"}}
        for wf, keys in want.items():
            with self.subTest(wf):
                on = self.on_of(wf)
                self.assertEqual(set(on), keys, f"{wf} の on: は今の集合と 1 字も違わない")
                self.assertFalse(set(on) & set(self.BANNED), f"{wf}：外から起こせる引き金がある")
        rel = self.on_of("release-gate.yml")
        self.assertEqual(rel["push"], {"tags": ["v*"]}, "push はタグ v* だけ（枝の引き金 branches を持たない）")
        for wf in WORKFLOWS:
            self.assertEqual(load(wf).get("permissions"), {"contents": "read"}, f"{wf}：定義の頭の権限は読むだけ")
        self.assertEqual(sorted(set(re.findall(r"secrets\.([A-Za-z0-9_]+)", text("v3-gate.yml")))), [], "v3-gate は秘密を使わない（合わせは GitHub・auto-merge の組は無い）")
        self.assertEqual(sorted(set(re.findall(r"secrets\.([A-Za-z0-9_]+)", text("staging-e2e.yml")))), ["STAGING_API_BASE", "STAGING_BASE_URL", "STAGING_DATABASE_READ_URL", "STAGING_OPS_PASSKEY_ID", "STAGING_OPS_PASSKEY_KEY", "STAGING_OPS_PASSKEY_USER", "STAGING_RESEND_READ_KEY"],
                         "staging の秘密は STAGING_ の 7 つだけ（K-1102：運営の人の試験だけのパスキー 3 つ・K-1101 の準備）")
        self.assertNotIn("secrets.", text("release-gate.yml"), "release-gate は秘密を使わない")
        for wf in WORKFLOWS:
            self.assertNotRegex(text(wf), r"secrets\s*:\s*inherit|toJSON\(\s*secrets", f"{wf}：秘密をまとめて渡さない")
        jobs = load("v3-gate.yml")["jobs"]
        gated = [j for j, v in jobs.items() if "pull_request" in str(v.get("if", ""))]
        self.assertEqual(sorted(gated), ["task-gate"], "pull_request の条件を読む組は task-gate だけ（auto-merge の組は無い）")
        self.assertNotIn("auto-merge", jobs, "合わせは GitHub（置き場のルールと tf-gate）・CI の定義は合わせない")


if __name__ == "__main__":
    unittest.main(verbosity=2)
