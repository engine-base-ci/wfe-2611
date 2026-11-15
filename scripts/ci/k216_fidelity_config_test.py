#!/usr/bin/env python3
"""K-216 の試験（設定と配線）：段 1 の画面とキャンバスの組を 1 か所に持ち、突き合わせに入れた組は外せない（scripts/ci/fidelity_config.py）。

  python3 scripts/ci/k216_fidelity_config_test.py      行 ID は K216-VF-NNN（11_tickets/K-216.md の行の表と 1 対 1）

設定 04_design/fidelity.json：
  {"_doc": …, "groups": [{"id", "canvas"（04_design/canvas の名前）, "app"（画面の道）, "state"（画面を整える道具の鍵）,
    "widths"（1440 と 375 を含む）, "pairs"（[{name, canvas, app, props}]・1 つ以上）, "owner"（直すチケット）, "enrolled"（突き合わせに入れたか）}]}
  ・段 1 の画面の正の絵（下の STAGE1）はどれも、どれかの組に載る（入れていなくても載せる。持ち主が直して enrolled にする）
  ・enrolled の組は、画面を整える道具（apps/web/tests/_lib/fidelity-states.ts の FIDELITY_STATES）に鍵が在る
  ・本線との分かれ目で enrolled だった組は、外せない・enrolled を false に戻せない（入れた組は赤にできない）
作りものの設定は tempfile の中に作る。git には GIT_ で始まる環境の値を除いて渡す。
"""
from __future__ import annotations

import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

import yaml

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
GATE = HERE / "fidelity_config.py"
CONFIG = ROOT / "04_design" / "fidelity.json"
CANVAS = ROOT / "04_design" / "canvas"
STATES = ROOT / "apps" / "web" / "tests" / "_lib" / "fidelity-states.ts"
SPEC = ROOT / "apps" / "web" / "tests" / "fidelity" / "fidelity.spec.ts"
WORKFLOW = ROOT / ".github" / "workflows" / "v3-gate.yml"
TICKETS = ROOT / "11_tickets"

# 段 1 の画面の正の絵（調べの対応表・04_design/canvas-screens.json の signup・verify-email・login・legal・tickets・approvals・bridge-setup のうち段 1 で作った状態）
STAGE1 = {"AuthSignup", "AuthVerify", "AuthLogin", "Auth2FA", "LegalPage", "OnHome", "Main", "List", "Create",
          "TicketDetail", "StRunning", "StFailed", "StModal", "Approvals", "EdPC", "MePC"}


def clean_env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update({"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.invalid",
                "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.invalid"})
    return env


def group(gid: str, enrolled: bool = False, state: str = "s1", **kw) -> dict:
    g = {"id": gid, "canvas": "Main", "app": "/tickets", "state": state, "widths": [1440, 375], "owner": "K-1",
         "enrolled": enrolled, "pairs": [{"name": "見出し", "canvas": "h1", "app": "h1", "props": ["font-size"]}]}
    g.update(kw)
    return g


class Fake:
    """作りものの根：04_design/canvas/Main.dc.html・11_tickets/K-1.md・画面を整える道具（鍵 s1 だけ）"""

    def __init__(self) -> None:
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="k216-"))
        self.write("04_design/canvas/Main.dc.html", "<h1>チケット</h1>")
        self.write("11_tickets/K-1.md", "---\nid: K-1\n---\n")
        self.write("apps/web/tests/_lib/fidelity-states.ts", 'export const FIDELITY_STATES = {\n  "s1": async () => {},\n};\n')

    def write(self, rel: str, text: str) -> None:
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")

    def config(self, groups: list[dict]) -> None:
        self.write("04_design/fidelity.json", json.dumps({"_doc": "試し", "groups": groups}, ensure_ascii=False))

    def run(self, *extra: str, stage1: str = "Main") -> subprocess.CompletedProcess:
        args = [sys.executable, str(GATE), "--root", str(self.root), "--stage1", stage1, *extra]
        return subprocess.run(args, capture_output=True, text=True, env=clean_env(), cwd=self.root)

    def git(self, *a: str) -> None:
        subprocess.run(["git", *a], cwd=self.root, env=clean_env(), capture_output=True, text=True, check=True)

    def close(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)


class ConfigShapeTest(unittest.TestCase):
    def setUp(self) -> None:
        self.f = Fake()

    def tearDown(self) -> None:
        self.f.close()

    def test_K216_VF_001_group_shape(self) -> None:
        """K216-VF-001 組の欄（絵が在る・幅に 1440 と 375・組の値が 1 つ以上・持ち主が在る）が欠けると 1。そろえば 0"""
        self.f.config([group("g1")])
        self.assertEqual(self.f.run("--no-base").returncode, 0)
        for bad in (group("g1", canvas="Nai"), group("g1", widths=[1440]), group("g1", pairs=[]), group("g1", owner="K-99999")):
            self.f.config([bad])
            r = self.f.run("--no-base")
            self.assertEqual(r.returncode, 1, (bad, r.stdout))

    def test_K216_VF_002_stage1_pictures_covered(self) -> None:
        """K216-VF-002 段 1 の正の絵がどの組にも載っていなければ 1 で、その絵の名前を出す"""
        self.f.write("04_design/canvas/Create.dc.html", "<h1>作る</h1>")
        self.f.config([group("g1")])
        r = self.f.run("--no-base", stage1="Main,Create")
        self.assertEqual(r.returncode, 1)
        self.assertIn("Create", r.stdout)

    def test_K216_VF_003_enrolled_needs_state(self) -> None:
        """K216-VF-003 enrolled の組の鍵が画面を整える道具に無ければ 1。enrolled でない組は鍵が無くても 0"""
        self.f.config([group("g1", enrolled=False, state="nai")])
        self.assertEqual(self.f.run("--no-base").returncode, 0)
        self.f.config([group("g1", enrolled=True, state="nai")])
        self.assertEqual(self.f.run("--no-base").returncode, 1)
        self.f.config([group("g1", enrolled=True, state="s1")])
        self.assertEqual(self.f.run("--no-base").returncode, 0)

    def test_K216_VF_004_enrolled_cannot_go_back(self) -> None:
        """K216-VF-004 分かれ目で enrolled だった組を false に戻す・消すと 1。比べる版が読めない・比べ方の指定が無いと 1"""
        self.f.git("init", "-q")
        self.f.config([group("g1", enrolled=True), group("g2")])
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "base")
        self.f.config([group("g1", enrolled=True), group("g2", enrolled=True)])
        self.assertEqual(self.f.run("--base-ref", "HEAD").returncode, 0, "増やすのは通る")
        self.f.config([group("g1", enrolled=False), group("g2")])
        self.assertEqual(self.f.run("--base-ref", "HEAD").returncode, 1)
        self.f.config([group("g2")])
        self.assertEqual(self.f.run("--base-ref", "HEAD").returncode, 1)
        self.assertEqual(self.f.run("--base-ref", "nai-ref-x").returncode, 1)
        self.assertEqual(self.f.run().returncode, 1)


class RealTest(unittest.TestCase):
    def test_K216_VF_009_real_config_green(self) -> None:
        """K216-VF-009 本物の設定（04_design/fidelity.json）は 0 で終わり、段 1 の正の絵 16 枚がどれも載り、どの組も幅 1440 と 375 を持つ"""
        r = subprocess.run([sys.executable, str(GATE), "--no-base"], cwd=ROOT, capture_output=True, text=True, env=clean_env())
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
        self.assertEqual(STAGE1 - {g["canvas"] for g in cfg["groups"]}, set())
        for g in cfg["groups"]:
            self.assertTrue({1440, 375} <= set(g["widths"]), g["id"])
            self.assertTrue((CANVAS / f"{g['canvas']}.dc.html").exists(), g["id"])
            self.assertTrue((TICKETS / f"{g['owner']}.md").exists(), g["id"])

    def test_K216_VF_010_default_stage1_list_is_the_same(self) -> None:
        """K216-VF-010 検査の既定の段 1 の絵の一覧（--stage1 を渡さないとき）が、この試験の 16 枚と同じ（一覧を 2 か所でずらさない）"""
        r = subprocess.run([sys.executable, str(GATE), "--print-stage1"], cwd=ROOT, capture_output=True, text=True, env=clean_env())
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(set(r.stdout.split()), STAGE1)


class WiringTest(unittest.TestCase):
    def test_K216_VF_011_spec_reads_config_and_compare(self) -> None:
        """K216-VF-011 実ブラウザの突き合わせ（apps/web/tests/fidelity/fidelity.spec.ts）が設定と比べ方の本体と画面を整える道具を読む"""
        s = SPEC.read_text(encoding="utf-8")
        self.assertIn("04_design/fidelity.json", s)
        self.assertIn("fidelity_compare.mjs", s)
        self.assertIn("fidelity-states", s)

    def test_K216_VF_012_runs_in_ci(self) -> None:
        """K216-VF-012 spec の組に G69（設定の検査・この試験・比べ方の試験）、web の組に G70（実ブラウザの突き合わせ）の段がそれぞれ 1 つ在り、continue-on-error が無い"""
        wf = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
        g69 = [s for s in wf["jobs"]["spec"]["steps"] if str(s.get("name", "")).startswith("G69 ")]
        g70 = [s for s in wf["jobs"]["web"]["steps"] if str(s.get("name", "")).startswith("G70 ")]
        self.assertEqual((len(g69), len(g70)), (1, 1))
        self.assertIn("python3 scripts/ci/fidelity_config.py --base-ref", g69[0]["run"])
        self.assertIn("python3 scripts/ci/k216_fidelity_config_test.py", g69[0]["run"])
        self.assertIn("node --test scripts/ci/k216_fidelity_compare.test.mjs", g69[0]["run"])
        self.assertIn("tests/fidelity/fidelity.spec.ts", g70[0]["run"])
        for s in (g69[0], g70[0]):
            self.assertNotIn("continue-on-error", s)


if __name__ == "__main__":
    unittest.main(verbosity=2)
