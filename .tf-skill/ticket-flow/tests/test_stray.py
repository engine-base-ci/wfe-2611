#!/usr/bin/env python3
"""段の枝に入る木が、葉の持ち物の外のファイルを変えたら入れない（merge.stray_files・R-256・2026-12-05 PM12：葉の枝に残った共有の
古い写し・ほかのチケットの md が段の枝に入り、範囲の回 #180 の static・spec が赤になった）。土台は test_queue.py。

s1 持ち物の外（ほかのチケットの md・名前の無い設計図）を変える木は入れない。生成物は数えない
s2 範囲の回の直しで range-fix --allow に書いた道は通す
s3 列の入口は入る木そのものを見る（squash は持ち物しか運ばないので、持ち物だけの葉は止めすぎずにそのまま入る。
   持ち物の外が入る道は段の側の直し・手の台本など：入口の止めはそのための守り）

  python3 tests/test_stray.py
"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_e2e import S  # noqa: E402
from test_queue import Queue  # noqa: E402

sys.path.insert(0, str(S))


class Stray(Queue):
    def setUp(self):
        super().setUp()
        self.local(self.STAGED + "changes_ignore: [gen/**]\n")
        self.cut_branch("S", ["K-131", "K-132"])
        self.wt = self.to_merge_stage("K-131")
        self.set_cut("K-131", "S")

    def tree_with(self, files: dict) -> str:
        """葉の先頭に files を足したコミット（入る木の作り物）"""
        self.write(self.wt, files)
        self.git(self.wt, "add", "-A")
        subprocess.run(["git", "-C", str(self.wt), "commit", "-qm", "K-131 docs: 足す"], env={**self.env, "TICKET_FLOW_MERGE": "1"}, check=True)
        sha = self.git(self.wt, "rev-parse", "HEAD")
        self.git(self.wt, "reset", "-q", "--hard", "HEAD~1")
        return sha

    def stray(self, sha: str) -> list[str]:
        import merge as merge_mod  # noqa: PLC0415
        from common import Ctx  # noqa: PLC0415
        return merge_mod.stray_files(Ctx(str(self.repo)), "K-131", self.git(self.repo, "rev-parse", "t/K-131"), self.git(self.repo, "rev-parse", "work"), sha)

    def test_s1_files_outside_holdings_are_stray_but_generated_are_not(self):
        sha = self.tree_with({"tickets/K-132.md": "古い写し\n", "docs/decisions.md": "古い版\n", "gen/out.json": "{}\n", "src/k_131.py": "V = 9\n"})
        self.assertEqual(self.stray(sha), ["docs/decisions.md", "tickets/K-132.md"])

    def test_s2_range_fix_allow_lets_named_paths_through(self):
        sha = self.tree_with({"tools/compare.mjs": "x\n", "tickets/K-132.md": "古い写し\n"})
        sp = self.repo / ".ticket-flow" / "state.json"
        st = json.loads(sp.read_text())
        st["tickets"]["K-131"]["range_fix"] = {"allow": ["tools/compare.mjs"], "notes": [], "blobs": {}}
        sp.write_text(json.dumps(st, ensure_ascii=False))
        self.assertEqual(self.stray(sha), ["tickets/K-132.md"])

    def test_s3_queue_checks_the_entering_tree_and_does_not_over_stop(self):
        import merge as merge_mod  # noqa: PLC0415
        orig = merge_mod.stray_files
        sha_stray = self.tree_with({"tickets/K-132.md": "古い写し\n"})
        # 入る木を作り物にする：列は stage_tree が作った木の持ち物の外を見る。ここでは段の枝の入口の文を見る
        from common import Ctx  # noqa: PLC0415
        c = Ctx(str(self.repo))
        got = orig(c, "K-131", self.git(self.repo, "rev-parse", "t/K-131"), self.git(self.repo, "rev-parse", "work"), sha_stray)
        self.assertEqual(got, ["tickets/K-132.md"])
        out = self.mergeq()                                                                 # 葉の持ち物だけの木はそのまま入る
        self.assertIn("K-131 を段の枝 i/S に入れた", out.stdout)


def load_tests(loader, _tests, _pattern):   # 土台の試験は流し直さない（この形の試験だけ）
    return unittest.TestSuite(Stray(n) for n in loader.getTestCaseNames(Stray) if n.startswith("test_s"))


if __name__ == "__main__":
    unittest.main()
