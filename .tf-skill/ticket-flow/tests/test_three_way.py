#!/usr/bin/env python3
"""類 A・類 B（2026-12-06 PM14 の洗い出し）：葉の版をほかの葉と合わさった版と blob の一致で比べない（1 つの規則 common.adds：
元＝分かれ目か前に入れた版・相手＝X・こちら＝葉の 3 方向の合わせの結果が X と同じなら、葉は X に足した物が無い）・設定の道を 1 ファイルと
決め打ちしない（common.tree_files：ファイル・フォルダ・glob）。土台は test_stage_entry.py・test_returns.py（本物の git・作り物の gh）。

t1 試験を段の枝の版にそろえた葉は、その後ほかの葉が段の枝で同じ試験の別の行を変えても、試験の凍結で止まらない（merge.own_test_changes・K-571 の形）
t2 ほかの葉が changes: で自分の md の別の行を変え、それを段の枝から取り込んだ葉は「切る段の持ち物を葉で変えた」で止まらない（flow_checks.cut_held_changed）
t3 段の枝でほかの葉が md に行を足した後に切る段がその md の別の行を直したら、両方を合わせて入れ直す（止めない・ほかの葉の行も消さない・merge.cut_drift）
t4 切る段の枝が替えた本線の md を運んだ葉が先に本線に入り、本線でほかの行も変わっていても、運ぶ葉がいないとは言わない（cutcheck.check_landed_md）
t5 生成物を触って戻した後に段の枝と本線の両方を取り込み、生成物がどちらの親の版とも違っても、合わせただけなら葉の物でない（flow_checks.merged_in・K-1422 の形）
t6 消す決め（removes:）はフォルダでも中のファイルを全部消す（merge.pending_removes）
t7 錠と連れ（cut.lock_files）はフォルダ・glob でも依存の葉の版を置く（cutcheck.place_deps）

  python3 tests/test_three_way.py
"""
from __future__ import annotations

import pathlib
import subprocess
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import test_returns  # noqa: E402
from test_e2e import S, ticket  # noqa: E402
from test_returns import SMOKE, test_file, tk  # noqa: E402
from test_stage_entry import Entry  # noqa: E402

sys.path.insert(0, str(S))

HOLD = "wip: 8\nci: {parallel: 3}\nstage: {staging: none, pm_stage: PM, hold: [A]}\n"
LINES = "".join(f"# line {i}\n" for i in range(12))


class ThreeWay(Entry):
    def mm(self) -> dict:
        return {**self.env, "TICKET_FLOW_MERGE": "1"}

    def begin(self, tid: str, tests: dict, changes: list[str]) -> pathlib.Path:
        """切る段 c/A の葉を始め、チケットと試験（tests: に全部書く）を書いて作る段まで"""
        self.flow("queue", "add", tid)
        wt = pathlib.Path(self.flow("start", tid, "--by", f"M{tid[2:]}").stdout.strip().splitlines()[-1].split("：", 1)[-1].strip())
        self.set_cut(tid, "A")
        row = f"{tid.replace('-', '')}-API-001"
        own = f"tests/test_{tid.replace('-', '_').lower()}.py"
        self.write(wt, {f"tickets/{tid}.md": ticket(tid, [row], [own, *tests], [], changes=changes),
                        own: f"def test_{row.replace('-', '_')}():\n    assert True  # {row}\n", **tests})
        self.git(wt, "add", "-A")
        self.git(wt, "commit", "-qm", f"{tid} test: チケットと試験")
        self.to_build(tid, wt)
        return wt

    def finish(self, tid: str, wt: pathlib.Path, files: dict) -> None:
        self.write(wt, files)
        self.git(wt, "add", "-A")
        self.git(wt, "commit", "-qm", f"{tid} feat: 作る")
        self.done_build(tid, wt)
        self.flow("advance", tid, "merge", "--report", self.report(wt / ".ticket-flow-out" / "Q.md"), cwd=wt)

    def take_stage(self, tid: str, wt: pathlib.Path) -> None:
        """段の枝を取り込む。両方が足した md（元に無い）は段の枝の版で解く（作る人が手でそろえる形）"""
        if self.sh(["git", "-C", str(wt), "merge", "-q", "--no-ff", "-m", f"{tid} merge: 段の枝の今の先頭と合わせる", "i/A"], ok=False).returncode:
            self.git(wt, "checkout", "--theirs", "--", ".")
            self.git(wt, "add", "-A")
            self.git(wt, "commit", "-qm", f"{tid} merge: 段の枝の今の先頭と合わせる（段の枝の版で解いた）")

    def cut_leaf(self) -> tuple[pathlib.Path, pathlib.Path, str]:
        """切る段 c/A で切って精査した K-301 を段の枝に入れ、K-302 が changes: で K-301 の md の終わりに行を足して段の枝に入る"""
        self.local(HOLD)
        self.git(self.repo, "branch", "c/A", "work")
        cw = self.tmp / "cut-A"
        self.git(self.repo, "worktree", "add", "-q", str(cw), "c/A")
        row, tp, mdp = "K301-API-001", "tests/test_k_301.py", "tickets/K-301.md"
        md0 = ticket("K-301", [row], [tp], [], changes=["src/k301.py"])
        self.write(cw, {mdp: md0, tp: f"def test_{row.replace('-', '_')}():\n    assert True  # {row}\n",
                        "tickets/K-302.md": ticket("K-302", ["K302-API-001"], ["tests/test_k_302.py"], [], changes=["src/k302.py", mdp])})
        self.git(cw, "add", "-A")
        subprocess.run(["git", "-C", str(cw), "commit", "-qm", "A cut: 切る"], env=self.mm(), check=True)
        self.flow("cut-review", "K-301", "--cut", "c/A", "--report", self.cut_report(self.tmp / "R-301.md", "c/A", "K-301"))
        self.flow("queue", "add", "K-301")
        wt = pathlib.Path(self.flow("start", "K-301", "--cut", "c/A", "--by", "M301").stdout.strip().splitlines()[-1].split("：", 1)[-1].strip())
        self.flow("advance", "K-301", "review", cwd=wt)
        self.flow("advance", "K-301", "build", cwd=wt)
        self.finish("K-301", wt, {"src/k301.py": "A = 1\n"})
        self.mergeq()
        base = self.git(self.repo, "show", f"i/A:{mdp}") + "\n"
        self.leaf_carrying("K-302", "A", {"src/k302.py": "B = 1\n", mdp: base + "| K301-API-020 | 取り消す |\n"}, {mdp: base},
                           changes=["src/k302.py", mdp])
        self.mergeq()
        self.assertIn("K301-API-020", self.git(self.repo, "show", f"i/A:{mdp}"))
        return cw, wt, md0

    # ── t1 ──
    def test_t1_test_aligned_to_stage_is_not_frozen_after_other_leaf_changes_another_line(self):
        self.base_file({"tests/test_shared.py": LINES})
        self.local(HOLD)
        self.cut_branch("A", ["K-311", "K-312", "K-313"])
        wt2 = self.begin("K-312", {"tests/test_shared.py": LINES.replace("# line 1\n", "# line 1 K-312\n")}, ["src/k312.py"])
        self.finish("K-312", wt2, {"src/k312.py": "B = 1\n"})
        self.mergeq()
        wt1 = self.begin("K-311", {}, ["src/k311.py"])
        self.git(wt1, "checkout", "i/A", "--", "tests/test_shared.py")                       # 段の枝の版にそろえた（K-571）
        self.git(wt1, "commit", "-qm", "K-311 test: 段の枝の試験にそろえる")
        wt3 = self.begin("K-313", {"tests/test_shared.py": LINES.replace("# line 10\n", "# line 10 K-313\n")}, ["src/k313.py"])
        self.finish("K-313", wt3, {"src/k313.py": "C = 1\n"})
        self.mergeq()
        self.assertIn("K-313", self.git(self.repo, "show", "i/A:tests/test_shared.py"))      # 段の枝の版はもう K-311 の版と違う
        self.finish("K-311", wt1, {"src/k311.py": "A = 1\n"})                                # 凍結で止まらない
        self.mergeq()
        self.assertTrue(self.state()["tickets"]["K-311"].get("staged"))

    # ── t2 ──
    def test_t2_md_changed_by_other_leaf_and_taken_from_stage_is_not_changed_by_this_leaf(self):
        _cw, wt, _md0 = self.cut_leaf()
        self.take_stage("K-301", wt)                                                         # 段の枝を取り込んだ（K-302 の行が来る）
        self.flow("advance", "K-301", "verify", "--note", "段の枝を取り込んだ", cwd=wt)
        self.flow("advance", "K-301", "merge", "--report", self.report(wt / ".ticket-flow-out" / "Q2.md"), cwd=wt)   # 解いた所を Q が読んだ
        out = self.mergeq(ok=False)
        self.assertNotIn("切る段の持ち物を葉の枝で変えた", out.stdout + out.stderr, out.stdout + out.stderr)
        y = self.state()["tickets"]["K-301"]
        self.assertEqual(y["staged"]["leaf"], self.git(wt, "rev-parse", "HEAD"), out.stdout + out.stderr)   # 今の先頭で入れ直した
        self.write(wt, {"tickets/K-301.md": (wt / "tickets/K-301.md").read_text() + "葉が足した行\n"})
        self.git(wt, "commit", "-qam", "K-301 docs: 葉が md を変えた")
        self.flow("advance", "K-301", "verify", "--note", "md を変えた", cwd=wt)
        out = self.flow("advance", "K-301", "merge", "--report", self.report(wt / ".ticket-flow-out" / "Q3.md"), cwd=wt, ok=False)
        self.assertIn("切る段の持ち物を葉の枝で変えた：tickets/K-301.md", out.stdout + out.stderr + self.mergeq(ok=False).stdout)   # 葉が自分で変えたら止める

    # ── t3 ──
    def test_t3_cut_revision_merges_with_other_leaf_lines_in_stage(self):
        cw, _wt, md0 = self.cut_leaf()
        fixed = md0.replace("## テスト仕様\n", "## テスト仕様（切る段で直した）\n")
        self.write(cw, {"tickets/K-301.md": fixed})
        subprocess.run(["git", "-C", str(cw), "commit", "-qam", "A cut: 直す"], env=self.mm(), check=True)
        self.flow("cut-review", "K-301", "--cut", "c/A", "--report", self.cut_report(self.tmp / "R-301b.md", "c/A", "K-301"))
        out = self.mergeq(ok=False)
        self.assertNotIn("段の枝にだけ在る行がある", out.stdout + out.stderr)                   # 別の行なので止めない
        md = self.git(self.repo, "show", "i/A:tickets/K-301.md")
        self.assertIn("（切る段で直した）", md)                                               # 切る段の直しが入った
        self.assertIn("K301-API-020", md)                                                    # ほかの葉の行は消さない
        n = self.git(self.repo, "rev-parse", "i/A")
        self.mergeq(ok=False)
        self.assertEqual(self.git(self.repo, "rev-parse", "i/A"), n)                         # 入れ直しを繰り返さない

    # ── t4 ──
    def test_t4_landed_md_carried_by_a_leaf_already_in_main_is_not_lost(self):
        import cutcheck  # noqa: PLC0415
        from common import Ctx, FlowError  # noqa: PLC0415
        old = ticket("K-401", ["K401-API-001"], ["tests/test_k_401.py"], []) + "| K401-API-002 | 動く |\n"
        self.base_file({"tickets/K-401.md": old})
        self.git(self.repo, "branch", "c/L", "work")
        cw = self.tmp / "cut-L"
        self.git(self.repo, "worktree", "add", "-q", str(cw), "c/L")
        mine = old + "| K401-API-020 | 取り消す |\n"
        self.write(cw, {"tickets/K-401.md": mine, "tickets/K-402.md": ticket("K-402", ["K402-API-001"], [], [], changes=["tickets/K-401.md"])})
        self.git(cw, "add", "-A")
        subprocess.run(["git", "-C", str(cw), "commit", "-qm", "L cut: 本線の md を替える"], env=self.mm(), check=True)
        c = Ctx(self.repo)
        cutcheck.check_landed_md(c, "c/L")                                                   # K-402 が運ぶ
        self.write(self.repo, {"tickets/K-401.md": mine.replace("## テスト仕様\n", "## テスト仕様（ほかの葉）\n"),
                               "tickets/K-402.md": ticket("K-402", ["K402-API-001"], [], [], changes=["tickets/K-401.md"])})
        self.git(self.repo, "add", "-A")
        subprocess.run(["git", "-C", str(self.repo), "commit", "-qm", "K-402 merge: 段が本線に入った（ほかの葉の行も）"], env=self.mm(), check=True)
        cutcheck.check_landed_md(c, "c/L")                                                   # 運んだ葉は本線に入った：足す物は無い
        self.write(cw, {"tickets/K-401.md": mine + "| K401-API-021 | 切る段の新しい行 |\n"})
        subprocess.run(["git", "-C", str(cw), "commit", "-qam", "L cut: もう 1 行"], env=self.mm(), check=True)
        with self.assertRaises(FlowError):                                                   # まだ本線に無い替えは、運ぶ葉がいなければ赤のまま
            cutcheck.check_landed_md(c, "c/L")

    # ── t5 ──
    def test_t5_generated_file_merged_from_stage_and_main_is_not_the_leafs(self):
        gen = "".join(f"g{i}\n" for i in range(8))
        self.base_file({"gen/out.ts": gen})
        self.local(HOLD + "changes_ignore: [gen/**]\n")
        self.cut_branch("A", ["K-501"])
        wt = self.begin("K-501", {}, ["src/k501.py"])
        side = self.tmp / "side"
        self.git(self.repo, "worktree", "add", "-q", "-b", "side-501", str(side), self.git(wt, "merge-base", "work", "HEAD"))
        self.write(side, {"gen/out.ts": gen.replace("g0\n", "g0 段\n")})
        subprocess.run(["git", "-C", str(side), "commit", "-qam", "K-599 docs: 段の枝で生成物を作り直す"], env=self.mm(), check=True)
        self.write(self.repo, {"gen/out.ts": gen.replace("g7\n", "g7 本線\n")})
        subprocess.run(["git", "-C", str(self.repo), "commit", "-qam", "K-598 merge: 本線で生成物が変わる"], env=self.mm(), check=True)
        self.write(wt, {"src/k501.py": "A = 1\n", "gen/out.ts": gen + "葉が作り直した\n"})
        self.git(wt, "add", "-A")
        self.git(wt, "commit", "-qm", "K-501 feat: 作る")                                  # 生成物を触った（g17 の形）
        self.write(wt, {"gen/out.ts": gen})
        self.git(wt, "commit", "-qam", "K-501 fix: 生成物を外す")
        self.git(wt, "merge", "-q", "--no-ff", "-m", "K-501 merge: 段の枝と合わせる", "side-501")
        self.git(wt, "merge", "-q", "--no-ff", "-m", "K-501 merge: 本線と合わせる", "work")
        self.assertEqual((wt / "gen/out.ts").read_text(), gen.replace("g0\n", "g0 段\n").replace("g7\n", "g7 本線\n"))
        self.done_build("K-501", wt)                                                         # 合わせただけ：葉の物でない
        import flow_checks  # noqa: PLC0415
        from common import Ctx, FlowError  # noqa: PLC0415
        self.write(wt, {"gen/out.ts": gen + "葉が足した\n"})
        self.git(wt, "commit", "-qam", "K-501 fix: 生成物を直に変えた")
        c = Ctx(self.repo)
        with self.assertRaises(FlowError) as e:                                              # 葉が変えたら赤のまま
            flow_checks.check_changes(c, "K-501", wt, c.ticket("K-501", wt), self.state()["tickets"]["K-501"])
        self.assertIn("生成物をコミットしている：gen/out.ts", str(e.exception))

    # ── t6 ──
    def test_t6_removes_folder_removes_every_file_in_it(self):
        self.local(HOLD)
        self.cut_branch("A", ["K-601", "K-602"])
        skel = "src/skel"
        self.leaf_carrying("K-602", "A", {"src/k602.py": "A = 2\n"}, {}, changes=["src/k602.py", skel], removes=[skel])
        self.mergeq()
        self.leaf_carrying("K-601", "A", {f"{skel}/a.css": ".a {}\n", f"{skel}/b/c.css": ".c {}\n"}, {})   # 後から入る葉が段でフォルダを作る
        self.mergeq()
        files = self.files_at("i/A")
        self.assertFalse([f for f in files if f.startswith(skel + "/")], files)            # 入れ直して中を全部消した
        self.assertIn("src/k602.py", files)


class LockFolder(test_returns.Returns):
    # ── t7 ──
    def test_t7_lock_files_folder_and_glob_are_placed_from_the_dependency(self):
        locks = {"locks/a.lock": "0\n", "locks/sub/b.lock": "0\n", "x.lockfile": "0\n"}
        check = " or ".join(f"'k77' not in pathlib.Path('{f}').read_text()" for f in locks)
        lock = SMOKE.replace("    if 'SETUP_BAD' in s:", f"    if 'LOCKMATCH' in s and ({check}):")
        self.set_config("cut:\n  smoke: 'python3 tools/smoke.py {junit} {tests}'\n  setup_red: 'does not exist|duplicate key'\n  lock_files: [locks, '*.lockfile']\n",
                        {"tools/smoke.py": lock, "package.json": "0\n", **locks})
        r77, r78 = ["K77-API-001"], ["K78-API-001"]
        self.cut("T7", {"tickets/K-77.md": tk("K-77", r77, ["tests/test_k_77.py"], ["package.json"]), "tests/test_k_77.py": test_file(r77),
                        "tickets/K-78.md": ticket("K-78", r78, ["tests/test_k_78.py"], ["K-77"], changes=["src/k78.py"]),
                        "tests/test_k_78.py": test_file(r78, "  # LOCKMATCH PASSES")})
        self.flow("queue", "add", "K-77", "K-78")
        self.cut_review("K-77", "T7")
        wt = self.start_cut("K-77", "T7")
        self.commit(wt, "K-77 feat: 部品を足す", {"package.json": "k77\n", **{f: "k77\n" for f in locks}})
        self.cut_review("K-78", "T7")
        self.assertTrue(self.state()["cut_smoke"]["K-78"]["ok"])


def load_tests(loader, _tests, _pattern):   # 土台の試験は流し直さない（この形の試験だけ）
    return unittest.TestSuite([*(ThreeWay(n) for n in loader.getTestCaseNames(ThreeWay) if n.startswith("test_t")),
                               *(LockFolder(n) for n in loader.getTestCaseNames(LockFolder) if n.startswith("test_t"))])


if __name__ == "__main__":
    unittest.main()
