#!/usr/bin/env python3
"""切る段の版を置く葉（merge.placing・2026-12-05 PM11・K-1509）。土台は test_stage_entry.py（本物の git・作り物の gh）。

p1 葉が設計図を切る段の今の版に置いたら、段の枝にもその版が入る（机の写しがもう切る段の版でも：3 方向の元が写しだと
   「葉は変えていない」に見えた）。ほかの葉が段の枝で同じ設計図の別の行に足した物は残る（元は分かれ目・1 つの規則 common.adds・
   2026-12-06 類 A：元を段の枝の版にして切る段の版で上書きし、ほかの葉の行を消していた）。
   切る段の版が分かれ目の版と同じ物は置かない（葉が分かれ目に戻しても段の枝の新しい版は戻さない・K-642・test_e57 の決め）。
   設計図でない物（コード）もこの形で置かない
p2 頭の欄 place_cut: に書いた道だけは、切る段の版＝分かれ目の版でも置く（K-642 の例外はここだけ・PM11 案 B）
p3 place_cut: の道が持ち物（changes:）に無い・葉の版が切る段の版と違うなら、作り手の確かめ（verify --self）が赤
p4 place_cut: の道を切る段の版に置いた後に段の枝を取り込み、ほかの葉の行が来ても赤にしない（葉が足した物ではない・merge.off_cut）。
   段の枝には切る段の版とほかの葉の行の両方が入る

  python3 tests/test_place_cut.py
"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_e2e import ticket  # noqa: E402
from test_stage_entry import Entry  # noqa: E402


B0, B_CUT, B_71 = "b0\nb1\nb2\n", "b0-cut\nb1\nb2\n", "b0\nb1\nb2-71\n"
B_BOTH = "b0-cut\nb1\nb2-71\n"


class PlaceCut(Entry):
    def stage_with_old_direct_edit(self) -> None:
        """切る段は b だけ直し（a は分かれ目の版のまま）、K-71 が段の枝に古い版を直に足した形"""
        self.base_file({"docs/a.md": "A0\n", "docs/b.md": B0, "src/c.py": "C = 0\n"})
        self.local(self.STAGED + "cut: {shared: [docs/*.md]}\n")
        self.cut_branch("S", ["K-71", "K-72", "K-73"])                                  # K-73 は始めない（段を締めずに段の枝を見る）
        cut = self.tmp / "cut-S"
        self.write(cut, {"docs/b.md": B_CUT})                                           # 切る段は b だけ直した（a は分かれ目の版のまま）
        self.git(cut, "add", "-A")
        subprocess.run(["git", "-C", str(cut), "commit", "-qm", "S cut: 設計図を直す"], env={**self.env, "TICKET_FLOW_MERGE": "1"}, check=True)
        self.leaf_carrying("K-71", "S", {"docs/a.md": "A-direct\n", "docs/b.md": B_71, "src/c.py": "C = 1\n"}, {})   # 段の枝に直に足した（b は別の行）
        self.mergeq()
        self.assertEqual(self.git(self.repo, "show", "i/S:docs/a.md"), "A-direct")

    def placer(self, place: list[str] | None = None, last: dict | None = None, changes=None) -> pathlib.Path:
        """K-72：机の写し（b は切る段の版）・段の枝の版に合わせ・切る段の版に置く。place_cut: を書けば頭に足す"""
        tid = "K-72"
        self.flow("queue", "add", tid)
        wt = pathlib.Path(self.flow("start", tid, "--by", "M72").stdout.strip().splitlines()[-1].split("：", 1)[-1].strip())
        self.set_cut(tid, "S")
        self.write(wt, {"docs/b.md": B_CUT})                                             # 机の写し：もう切る段の版
        self.git(wt, "add", "-A")
        self.git(wt, "commit", "-qm", f"{tid} docs: 読むだけの写し")
        sp = self.repo / ".ticket-flow" / "state.json"
        st = json.loads(sp.read_text())
        st["tickets"][tid]["placed"] = {"commits": [self.git(wt, "rev-parse", "HEAD")]}
        sp.write_text(json.dumps(st, ensure_ascii=False))
        tpath, row = "tests/test_k_72.py", "K72-API-001"
        md = ticket(tid, [row], [tpath], [], changes=changes or ["docs/*.md", "src/c.py"])
        md = md.replace(f"id: {tid}\n", f"id: {tid}\nplace_cut: [{', '.join(place)}]\n", 1) if place else md
        self.write(wt, {f"tickets/{tid}.md": md,
                        tpath: f"def test_{row.replace('-', '_')}():\n    assert True  # {row}\n"})
        self.git(wt, "add", "-A")
        self.git(wt, "commit", "-qm", f"{tid} test: チケットと試験")
        self.to_build(tid, wt)
        for files, msg in (({"docs/a.md": "A-direct\n", "docs/b.md": B_71, "src/c.py": "C = 1\n"}, "段の枝の版に合わせる"),
                           (last or {"docs/a.md": "A0\n", "docs/b.md": B_CUT, "src/c.py": "C = 0\n"}, "切る段の版に置く")):
            self.write(wt, files)
            self.git(wt, "commit", "-qam", f"{tid} docs: {msg}")
        return wt

    def enter_placer(self, wt: pathlib.Path) -> str:
        tid = "K-72"
        self.done_build(tid, wt)
        self.flow("advance", tid, "merge", "--report", self.report(wt / ".ticket-flow-out" / "Q.md"), cwd=wt)
        self.mergeq()
        return self.state()["tickets"][tid]["staged"]["sha"]

    def test_p1_leaf_placing_cut_versions_reaches_the_stage_branch(self):
        self.stage_with_old_direct_edit()
        sha = self.enter_placer(self.placer())
        show = lambda f: self.git(self.repo, "show", f"{sha}:{f}")                       # noqa: E731
        self.assertEqual(show("docs/b.md"), B_BOTH.rstrip("\n"))                         # 机の写しが切る段の版でも入る・K-71 の行は残る
        self.assertEqual(show("docs/a.md"), "A-direct")                                  # 切る段の版＝分かれ目の版は置かない（K-642）
        self.assertEqual(show("src/c.py"), "C = 1")                                      # コードは置かない（分かれ目に戻した物は変更でない・K-642）

    def test_p2_place_cut_field_places_even_the_fork_version(self):
        self.stage_with_old_direct_edit()
        sha = self.enter_placer(self.placer(["docs/a.md"]))
        self.assertEqual(self.git(self.repo, "show", f"{sha}:docs/a.md"), "A0")          # 書いた道だけは分かれ目の版でも置く
        self.assertEqual(self.git(self.repo, "show", f"{sha}:src/c.py"), "C = 1")        # 書いていない物は K-642 のまま

    def test_p3_place_cut_outside_holdings_or_not_the_cut_version_is_red(self):
        self.stage_with_old_direct_edit()
        wt = self.placer(["docs/a.md"], changes=["docs/b.md", "src/c.py"])
        self.assertIn("place_cut の docs/a.md が葉の持ち物", self.done_build("K-72", wt, ok=False).stderr)
        self.write(wt, {"tickets/K-72.md": (wt / "tickets/K-72.md").read_text().replace("changes: [docs/b.md, src/c.py]", "changes: [docs/*.md, src/c.py]"),
                        "docs/a.md": "A-mine\n"})
        self.git(wt, "commit", "-qam", "K-72 docs: 持ち物に足す・違う版を置く")
        self.assertIn("切る段 c/S の今の版と違う", self.done_build("K-72", wt, ok=False).stderr)

    def test_p4_place_cut_then_taking_stage_is_not_red_and_both_reach_stage(self):
        self.stage_with_old_direct_edit()
        wt = self.placer(["docs/b.md"])
        self.git(wt, "merge", "-q", "--no-ff", "-m", "K-72 merge: 段の枝の今の先頭と合わせる", "i/S")   # K-71 の b の行が来る
        self.assertEqual((wt / "docs/b.md").read_text(), B_BOTH)
        sha = self.enter_placer(wt)                                                       # 「切る段の今の版と違う」で止めない
        self.assertEqual(self.git(self.repo, "show", f"{sha}:docs/b.md"), B_BOTH.rstrip("\n"))


def load_tests(loader, _tests, _pattern):   # 土台の試験は流し直さない（この形の試験だけ）
    return unittest.TestSuite(PlaceCut(n) for n in loader.getTestCaseNames(PlaceCut) if n.startswith("test_p"))


if __name__ == "__main__":
    unittest.main()
