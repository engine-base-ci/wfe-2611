#!/usr/bin/env python3
"""本線に入り済みの段を締める（scripts/landed.py・R-258・2026-12-06 PM13）。土台は test_queue.py（本物の git・作り物の gh）。

d1 段の枝が本線の歴史に入っていれば、列は段を締める：持ち物が本線に在る葉は（止めで merge にそろっていなくても）done、段の枝を消し、
   回は出さない（stage.hold があっても）。持ち物が本線に無い葉は done にせず PM を呼ぶ
d2 同じファイルを 2 本の葉が変えて段の枝で合わさった（本線の版は葉の版と一致しない）でも、今の版のまま入った葉は done（2026-12-06 PM14：v1.0.4 の 40 本）

  python3 tests/test_landed.py
"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_queue import Queue  # noqa: E402


class Landed(Queue):
    def test_d1_landed_stage_is_closed_without_ci(self):
        self.local(self.STAGED.replace("stage: {staging: none, pm_stage: PM}", "stage: {staging: none, pm_stage: PM, hold: [S]}"))
        self.cut_branch("S", ["K-141", "K-142", "K-143"])
        wts = {}
        for t in ("K-141", "K-142", "K-143"):
            wts[t] = self.to_merge_stage(t)
            self.set_cut(t, "S")
        self.mergeq(ok=False)                                                               # 3 本とも段の枝に（hold で締めない）
        sp = self.repo / ".ticket-flow" / "state.json"
        st = json.loads(sp.read_text())
        st["tickets"]["K-142"]["stage"] = "verify"                                          # 止めで merge にそろっていない形（中身は段の枝に在る）
        st["tickets"]["K-142"].pop("staged")
        sp.write_text(json.dumps(st, ensure_ascii=False))
        self.write(wts["K-143"], {"src/k_143.py": "V = 9\n"})                              # K-143 は段の枝に入れていない新しい版を持つ
        self.git(wts["K-143"], "commit", "-qam", "K-143 fix: 段の外の直し")
        env = {**self.env, "TICKET_FLOW_MERGE": "1"}
        subprocess.run(["git", "-C", str(self.repo), "merge", "-q", "--ff-only", "i/S"], env=env, check=True)   # 段を手で本線に入れた
        n0 = len(self.dispatches())
        out = self.mergeq(ok=False)
        st = self.state()["tickets"]
        self.assertEqual((st["K-141"]["stage"], st["K-142"]["stage"]), ("done", "done"))  # 止めで merge にそろっていなくても done
        self.assertNotEqual(st["K-143"]["stage"], "done")                                  # 仕事が本線に無い葉は done にしない
        self.assertIn("持ち物が本線に無い葉", out.stdout)
        self.assertEqual(len(self.dispatches()), n0)                                       # 回は出さない（hold があっても）


    def test_d2_leaf_entered_at_its_tip_is_landed_even_if_merged_with_others(self):
        self.local(self.STAGED.replace("stage: {staging: none, pm_stage: PM}", "stage: {staging: none, pm_stage: PM, hold: [S]}"))
        base = "".join(f"L{i} = 0\n" for i in range(12))
        env = {**self.env, "TICKET_FLOW_MERGE": "1"}
        self.write(self.repo, {"src/shared.py": base})
        self.git(self.repo, "add", "-A")
        subprocess.run(["git", "-C", str(self.repo), "commit", "-qm", "base: 共有のファイル"], env=env, check=True)
        self.cut_branch("S", ["K-151", "K-152"])
        self.to_merge_stage("K-151", src="src/shared.py", text=base.replace("L1 = 0", "L1 = 1"))
        self.set_cut("K-151", "S")
        self.to_merge_stage("K-152", src="src/shared.py", text=base.replace("L10 = 0", "L10 = 2"))
        self.set_cut("K-152", "S")
        self.mergeq(ok=False)                                                               # 2 本とも段の枝に（同じファイルが合わさる）
        st = self.state()["tickets"]
        self.assertTrue(st["K-151"].get("staged") and st["K-152"].get("staged"))
        subprocess.run(["git", "-C", str(self.repo), "merge", "-q", "--ff-only", "i/S"], env=env, check=True)
        out = self.mergeq(ok=False)
        st = self.state()["tickets"]
        self.assertEqual((st["K-151"]["stage"], st["K-152"]["stage"]), ("done", "done"))
        self.assertNotIn("持ち物が本線に無い葉", out.stdout)


def load_tests(loader, _tests, _pattern):   # 土台の試験は流し直さない（この形の試験だけ）
    return unittest.TestSuite(Landed(n) for n in loader.getTestCaseNames(Landed) if n.startswith("test_d"))


if __name__ == "__main__":
    unittest.main()
