#!/usr/bin/env python3
"""K-215 の試験：画面を作る・変えるチケットに「正の絵（キャンバス）と状態」の欄を必須にする（scripts/ci/canvas_field_gate.py）。

  python3 scripts/ci/k215_canvas_field_test.py      行 ID は K215-CF-NNN（11_tickets/K-215.md の行の表と 1 対 1）

当てるのは 11_tickets/K-*.md のうち、頭の stage が「未着手」で screens が空でないチケット（D-143.5）。
  ・頭の canvas: [<絵>, <絵>/<状態>, …] が 1 つ以上。<絵> は 04_design/canvas/<絵>.dc.html が在り、
    04_design/canvas-screens.json でそのチケットの screens のどれかに載っている絵（違う画面の絵を正にしない）
  ・「完了の条件」に「見た目の突き合わせ」が在る（キャンバスとの突き合わせが緑になってから完了・K-216）
  ・今ある着手前の画面のチケットは台帳 scripts/ci/canvas_field_ledger.json に載せて通す。台帳は減らすだけ
作りもののチケットは tempfile の中に作る。git には GIT_ で始まる環境の値を除いて渡す。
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
GATE = HERE / "canvas_field_gate.py"
LEDGER = HERE / "canvas_field_ledger.json"
WORKFLOW = ROOT / ".github" / "workflows" / "v3-gate.yml"
TICKETS = ROOT / "11_tickets"

DONE_OK = "## 完了の条件\n\n- [ ] キャンバスとの見た目の突き合わせ（K-216）が緑\n"


def clean_env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update({"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.invalid",
                "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.invalid"})
    return env


class Fake:
    def __init__(self) -> None:
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="k215-"))
        self.write("04_design/canvas/Main.dc.html", "<h1/>")
        self.write("04_design/canvas/Create.dc.html", "<h1/>")
        self.write("04_design/canvas/Approvals.dc.html", "<h1/>")
        self.write("04_design/canvas-screens.json", json.dumps({"screens": {"tickets": ["Main", "Create"], "approvals": ["Approvals"]}}))
        self.ledger([])

    def write(self, rel: str, text: str) -> None:
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")

    def ticket(self, tid: str, stage: str = "未着手", screens: str = "[tickets]", canvas: str | None = "[Main, Create/作る前]",
               done: str = DONE_OK) -> None:
        head = f"---\nid: {tid}\nstage: {stage}\nscreens: {screens}\n" + (f"canvas: {canvas}\n" if canvas is not None else "") + "---\n"
        self.write(f"11_tickets/{tid}.md", head + "\n## 目的\n\n試し\n\n" + done)

    def ledger(self, tickets: list[str]) -> None:
        self.write("scripts/ci/canvas_field_ledger.json",
                   json.dumps({"_doc": "試し", "entries": [{"ticket": t, "reason": "前からある着手前のチケット"} for t in tickets]}, ensure_ascii=False))

    def run(self, *extra: str) -> subprocess.CompletedProcess:
        return subprocess.run([sys.executable, str(GATE), "--root", str(self.root), *extra],
                              capture_output=True, text=True, env=clean_env(), cwd=self.root)

    def git(self, *a: str) -> None:
        subprocess.run(["git", *a], cwd=self.root, env=clean_env(), capture_output=True, text=True, check=True)

    def close(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)


class FieldTest(unittest.TestCase):
    def setUp(self) -> None:
        self.f = Fake()

    def tearDown(self) -> None:
        self.f.close()

    def test_K215_CF_001_missing_canvas_is_red(self) -> None:
        """K215-CF-001 着手前で screens が空でないのに canvas が無い・空なら 1 で、チケットの番号を出す"""
        self.f.ticket("K-9", canvas=None)
        r = self.f.run("--no-base")
        self.assertEqual(r.returncode, 1)
        self.assertIn("K-9", r.stdout)
        self.f.ticket("K-9", canvas="[]")
        self.assertEqual(self.f.run("--no-base").returncode, 1)

    def test_K215_CF_002_good_ticket_is_green(self) -> None:
        """K215-CF-002 canvas: [Main, Create/作る前]（絵が在り・screens の絵で・状態つきも可）で完了の条件に突き合わせが在れば 0"""
        self.f.ticket("K-9")
        r = self.f.run("--no-base")
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_K215_CF_003_unknown_picture_is_red(self) -> None:
        """K215-CF-003 canvas の絵が 04_design/canvas に無ければ 1 で、その名前を出す"""
        self.f.ticket("K-9", canvas="[Main, Nai/空]")
        r = self.f.run("--no-base")
        self.assertEqual(r.returncode, 1)
        self.assertIn("Nai", r.stdout)

    def test_K215_CF_004_picture_of_other_screen_is_red(self) -> None:
        """K215-CF-004 canvas の絵が、そのチケットの screens のどれにも載っていない（承認待ちの絵をチケットの画面の正にする）と 1"""
        self.f.ticket("K-9", canvas="[Approvals]")
        self.assertEqual(self.f.run("--no-base").returncode, 1)

    def test_K215_CF_005_done_condition_needs_fidelity(self) -> None:
        """K215-CF-005 完了の条件に「見た目の突き合わせ」が無ければ 1"""
        self.f.ticket("K-9", done="## 完了の条件\n\n- [ ] 試験が緑\n")
        self.assertEqual(self.f.run("--no-base").returncode, 1)

    def test_K215_CF_006_not_applied(self) -> None:
        """K215-CF-006 着手前でない（作業中・確認中・完了）か、screens が空・無いチケットは canvas が無くても 0"""
        self.f.ticket("K-7", stage="確認中", canvas=None)
        self.f.ticket("K-8", screens="[]", canvas=None)
        self.f.write("11_tickets/K-10.md", "---\nid: K-10\nstage: 未着手\n---\n\n## 目的\n\n試し\n")
        self.assertEqual(self.f.run("--no-base").returncode, 0)


class LedgerTest(unittest.TestCase):
    def setUp(self) -> None:
        self.f = Fake()

    def tearDown(self) -> None:
        self.f.close()

    def test_K215_CF_007_ledger_passes_and_stale_is_red(self) -> None:
        """K215-CF-007 台帳に載った着手前のチケットは canvas が無くても 0。canvas を書いた・着手した・台帳のチケットが無いのに台帳に残れば 1（「台帳から消す」）"""
        self.f.ticket("K-9", canvas=None)
        self.f.ledger(["K-9"])
        self.assertEqual(self.f.run("--no-base").returncode, 0)
        self.f.ticket("K-9")
        r = self.f.run("--no-base")
        self.assertEqual(r.returncode, 1)
        self.assertIn("台帳から消す", r.stdout)
        self.f.ticket("K-9", stage="作業中", canvas=None)
        self.assertEqual(self.f.run("--no-base").returncode, 1)
        self.f.ledger(["K-404"])
        self.assertEqual(self.f.run("--no-base").returncode, 1)

    def test_K215_CF_008_ledger_cannot_grow(self) -> None:
        """K215-CF-008 分かれ目の台帳に無いチケットを足すと 1。比べる版が読めない・比べ方の指定が無いと 1"""
        self.f.git("init", "-q")
        self.f.ticket("K-9", canvas=None)
        self.f.ticket("K-11", canvas=None)
        self.f.ledger(["K-9"])
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "base")
        self.f.ledger(["K-9", "K-11"])
        self.assertEqual(self.f.run("--ledger-base-ref", "HEAD").returncode, 1)
        self.assertEqual(self.f.run("--ledger-base-ref", "nai-ref-x").returncode, 1)
        self.assertEqual(self.f.run().returncode, 1)


class RealTest(unittest.TestCase):
    def test_K215_CF_009_real_tree_green(self) -> None:
        """K215-CF-009 本物の 11_tickets と本物の台帳で 0 で終わる"""
        r = subprocess.run([sys.executable, str(GATE), "--no-base"], cwd=ROOT, capture_output=True, text=True, env=clean_env())
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_K215_CF_010_ledger_is_exactly_the_old_ones(self) -> None:
        """K215-CF-010 本物の台帳のチケットはどれも、着手前・screens が空でない・canvas が無いチケットで、K-213 の子（この直しで切ったチケット）は 1 枚も載っていない"""
        rows = json.loads(LEDGER.read_text(encoding="utf-8"))["entries"]
        self.assertTrue(rows)
        for e in rows:
            head = (TICKETS / f"{e['ticket']}.md").read_text(encoding="utf-8").split("\n---", 1)[0]
            self.assertRegex(head, r"(?m)^stage:\s*未着手\s*$", e)
            self.assertRegex(head, r"(?m)^screens:\s*\[\s*\S", e)
            self.assertNotRegex(head, r"(?m)^canvas:", e)
            self.assertNotRegex(head, r"(?m)^parent:\s*K-213\s*$", e)
            self.assertTrue(e["reason"].strip(), e)


class WiringTest(unittest.TestCase):
    def test_K215_CF_011_runs_in_ci(self) -> None:
        """K215-CF-011 CI の spec の組に G68 の段が 1 つ在り、canvas_field_gate.py を本線との分かれ目と比べて流し、この試験も流す。continue-on-error が無い"""
        wf = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
        steps = [s for s in wf["jobs"]["spec"]["steps"] if str(s.get("name", "")).startswith("G68 ")]
        self.assertEqual(len(steps), 1)
        run = steps[0]["run"]
        self.assertIn("python3 scripts/ci/canvas_field_gate.py --ledger-base-ref", run)
        self.assertIn("python3 scripts/ci/k215_canvas_field_test.py", run)
        self.assertNotIn("continue-on-error", steps[0])


if __name__ == "__main__":
    unittest.main(verbosity=2)
