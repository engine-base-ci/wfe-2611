#!/usr/bin/env python3
"""範囲の回の赤の直し（scripts/rangefix.py・R-255・2026-12-05 代表 answer=7b7fb89404c2）。土台は test_queue.py（本物の git・作り物の gh）。

f1 範囲の回の赤：元ごとに直す → 範囲の回を回し直す、だけ。試験を直してもよいが、直しの記録（何をなぜ 1 行）が無ければ作り手の確かめが赤。
   記録すれば、切る段に戻さず・レビューをやり直さずに段の枝へ入れ直し、範囲の回 → 全部の回で本線へ
f2 記録は範囲の回の赤を持つ葉だけ・何をなぜが要る
f3 範囲の回は前の回で赤だった組だけを流し直す（workflow が入力 groups を受けるとき）。全部の回は全部の組
f5 赤の印が消えた葉（2026-12-05 PM12 stclose）：range-fix --run で記録・直しの報告の形を受ける → レビューをやり直さずに merge へ
   （手で段の枝に入れて本線に入った段は landed.py が締める・test_landed）
f6 そろえの残り（2026-12-05 PM12 stalign）：G 段の枝と合わせて解いたコミットも、今の先頭の range-fix の記録があればレビューをやり直さない／
   D range-fix --allow の道は作り手の確かめ（changes: の外）でも通す
g1 無理やり緑の止め（言語ごとの表 assets/test_guard/ の examples で作る・2 つの言語）：① 試験・期待の数が減った ② 飛ばす・絞るを足した
   ③ 本番が出した値を期待に写しただけ ⑤ 下絵も合わせたのに理由の印が無い ⑥ 期待を緩めた・許しの幅を広げたのに理由の印が無い。
   理由の印（決め・チケットの行）があれば ⑤⑥ は通る。①②③ は印があっても赤
g2 止めに当たる直しは記録しない（range-fix が赤・凍結が赤のまま＝④）

  python3 tests/test_range_fix.py
"""
from __future__ import annotations

import json
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from test_queue import Queue  # noqa: E402

WF = ("name: ci\non:\n  workflow_dispatch:\n    inputs:\n      scope: {type: string}\n      base: {type: string}\n"
      "      groups: {type: string}\njobs: {api: {runs-on: x}, web: {runs-on: x}}\n")


class RangeFix(Queue):
    def base_file(self, files: dict) -> None:
        """本線に置く（試験の土台・列の外の手の commit は hook が止めるので印を付ける）"""
        import subprocess  # noqa: PLC0415
        self.write(self.repo, files)
        self.git(self.repo, "add", "-A")
        subprocess.run(["git", "-C", str(self.repo), "commit", "-qm", "K-0 chore: 土台"], env={**self.env, "TICKET_FLOW_MERGE": "1"}, check=True)
        self.git(self.repo, "push", "-q", "origin", "work:main")

    def range_red(self, tid: str) -> pathlib.Path:
        self.local(self.STAGED.replace("ci: {parallel: 3}", "ci: {parallel: 3, stage_range_scope: stage, inputs: {groups: groups}}"))
        self.cut_branch("S", [tid])
        wt = self.to_merge_stage(tid)
        self.set_cut(tid, "S")
        (self.fake_state / "fail_rows").write_text(f"{tid.replace('-', '')}-API-001\n")
        self.mergeq(ok=False)
        self.assertEqual(self.state()["tickets"][tid]["stage"], "build")
        (self.fake_state / "fail_rows").unlink()
        return wt

    def test_f1_fix_tests_with_one_line_record_and_rerun_without_cut_or_review(self):
        tid = "K-121"
        wt = self.range_red(tid)
        tpath = "tests/test_k_121.py"
        self.write(wt, {"src/k_121.py": "V = 2\n", tpath: (wt / tpath).read_text() + "# 期待を直した\n"})
        self.git(wt, "add", "-A")
        self.git(wt, "commit", "-qm", f"{tid} fix: 実装と試験の期待を直す")
        out = self.done_build(tid, wt, ok=False)
        self.assertIn("range-fix", out.stderr)                                            # 記録が無ければ赤（直し方を言う）
        self.flow("range-fix", tid, "--note", "試験の期待が古い仕様のままだった・実装も直した", "--by", "F1")
        self.done_build(tid, wt)
        self.flow("advance", tid, "merge", cwd=wt)                                         # レビューはやり直さない（前の合格のまま）
        n0 = len(self.dispatches())
        self.mergeq()
        self.assertEqual([d["scope"] for d in self.dispatches()[n0:]][-2:], ["stage", "full"])   # 範囲の回を回し直す → 全部 1 回
        y = self.state()["tickets"][tid]
        self.assertEqual(y["stage"], "done")
        self.assertIn("期待を直した", self.git(self.repo, "show", f"work:{tpath}"))         # 直した試験が本線に入る（切る段の版に戻さない）
        self.assertEqual(y["range_fix"]["notes"][0]["by"], "F1")

    def test_f5_hand_squashed_leaf_after_range_fix_is_aligned_without_review(self):
        import json  # noqa: PLC0415
        import subprocess  # noqa: PLC0415
        tid = "K-125"
        wt = self.range_red(tid)
        sp = self.repo / ".ticket-flow" / "state.json"
        st = json.loads(sp.read_text())
        st["tickets"][tid].pop("ci_red")                                                   # 入れ直しで赤の印が消えた形
        sp.write_text(json.dumps(st, ensure_ascii=False))
        self.write(wt, {"src/k_125.py": "V = 2\n"})
        self.git(wt, "commit", "-qam", f"{tid} fix: 範囲の回の赤を直す")
        self.assertIn("--run", self.flow("range-fix", tid, "--note", "直した", ok=False).stderr)
        run = "https://github.com/o/r/actions/runs/999"
        self.flow("range-fix", tid, "--note", "範囲の回の赤を直した", "--run", run)
        self.assertIn("tests/test_k_125.py", self.state()["tickets"][tid]["range_fix"]["blobs"])   # 直しの前に変えた自分の物も記録の版に（F 類の輪）
        rep_ = wt / ".ticket-flow-out" / "fix.md"
        rep_.parent.mkdir(parents=True, exist_ok=True)
        rep_.write_text("| 赤 | 直し |\n|---|---|\n| K125-API-001 | 値を直した |\n", encoding="utf-8")   # 直しの報告の形（行・決定・検査の行が無い）
        self.flow("advance", tid, "verify", "--self", str(rep_), cwd=wt)
        self.flow("advance", tid, "merge", cwd=wt)                                         # レビューはやり直さない
        self.assertEqual(self.state()["tickets"][tid]["stage"], "merge")

    def test_f6_merged_stage_resolution_and_allow(self):
        import subprocess  # noqa: PLC0415
        tid = "K-126"
        wt = self.range_red(tid)
        env = {**self.env, "TICKET_FLOW_MERGE": "1"}
        sw = self.tmp / "stage-S"
        self.git(self.repo, "worktree", "add", "-q", str(sw), "i/S")
        self.write(sw, {"src/k_126.py": "V = 5\n"})                                        # 段の枝で同じ行が先に直った
        subprocess.run(["git", "-C", str(sw), "commit", "-qam", "K-199 fix: 段で直す"], env=env, check=True)
        self.write(wt, {"src/k_126.py": "V = 2\n", "tools/cmp.mjs": "x\n"})
        self.git(wt, "add", "-A")
        self.git(wt, "commit", "-qm", f"{tid} fix: 直す（持ち物の外の道具も）")
        r = subprocess.run(["git", "-C", str(wt), "merge", "-q", "--no-edit", "i/S"], env=env, capture_output=True, text=True)
        self.assertNotEqual(r.returncode, 0)                                               # ぶつかる
        self.write(wt, {"src/k_126.py": "V = 2\n"})
        self.git(wt, "add", "-A")
        subprocess.run(["git", "-C", str(wt), "commit", "-qm", f"{tid} merge: 段の枝と合わせる"], env=env, check=True)
        self.flow("range-fix", tid, "--note", "範囲の回の赤を直した", "--allow", "tools/cmp.mjs")
        rp = wt / ".ticket-flow-out" / "fix.md"
        rp.parent.mkdir(parents=True, exist_ok=True)
        rp.write_text("| 赤 | 直し |\n|---|---|\n| K126-API-001 | 直した |\n", encoding="utf-8")
        self.flow("advance", tid, "verify", "--self", str(rp), cwd=wt)                    # D：--allow の道は changes: の外でも通す
        self.flow("advance", tid, "merge", cwd=wt)                                          # G：解いた合わせもレビューをやり直さない

    def test_f2_record_needs_a_range_red_and_a_note(self):
        tid = "K-122"
        self.local(self.STAGED)
        self.cut_branch("S", [tid])
        self.to_merge_stage(tid)
        self.set_cut(tid, "S")
        self.assertIn("範囲の回の赤を持たない", self.flow("range-fix", tid, "--note", "x", ok=False).stderr)
        self.assertIn("何をなぜ", self.flow("range-fix", tid, ok=False).stderr)

    def test_f3_range_round_reruns_only_the_failed_groups(self):
        self.base_file({".github/workflows/ci.yml": WF})
        (self.fake_state / "jobs.json").write_text(json.dumps([{"name": "api", "conclusion": "failure", "databaseId": 1, "steps": []},
                                                               {"name": "web", "conclusion": "success", "databaseId": 2, "steps": []}]))
        tid = "K-123"
        wt = self.range_red(tid)
        self.assertEqual(self.state()["range_red"]["c/S"], ["api"])                       # 赤だった組を残す
        self.write(wt, {"src/k_123.py": "V = 2\n"})
        self.git(wt, "commit", "-qam", f"{tid} fix: 直す")
        self.done_build(tid, wt)
        self.flow("advance", tid, "merge", cwd=wt)
        (self.fake_state / "jobs.json").unlink()
        n0 = len(self.dispatches())
        self.mergeq()
        ds = self.dispatches()[n0:]
        rng = [d for d in ds if d["scope"] == "stage"]
        self.assertEqual(rng[-1].get("groups"), "api")                                    # 範囲の回は赤だった組だけ
        self.assertNotIn("groups", [d for d in ds if d["scope"] == "full"][-1])           # 全部の回は全部の組
        self.assertNotIn("c/S", self.state().get("range_red") or {})                      # 緑なら消す


class RangeFixRefused(RangeFix):
    def test_g2_forced_green_is_not_recorded_and_stays_red(self):
        tid = "K-124"
        wt = self.range_red(tid)
        lp = self.repo / ".ticket-flow" / "local.yaml"
        lp.write_text(lp.read_text() + "local_heavy_presets: [python]\n")                 # 言語の表（作り物の試験の形）
        tpath = "tests/test_k_124.py"
        self.write(wt, {tpath: (wt / tpath).read_text().replace("    assert True", "    pass")})   # 期待を消して緑にした
        self.git(wt, "commit", "-qam", f"{tid} fix: 期待を外す")
        out = self.flow("range-fix", tid, "--note", "赤が消えないので外した", ok=False)
        self.assertIn("①", out.stderr)
        self.assertNotIn("range_fix", self.state()["tickets"][tid])                         # 記録しない
        self.assertIn("range-fix", self.done_build(tid, wt, ok=False).stderr)               # 凍結は赤のまま（④）


class Guard(unittest.TestCase):
    """rangefix.guard を言語ごとの表の examples で当てる（試験に道具の名前を書かない・R-253）"""

    def setUp(self):
        import shutil  # noqa: PLC0415
        import subprocess  # noqa: PLC0415
        import tempfile  # noqa: PLC0415
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="tf-guard-"))
        self.addCleanup(shutil.rmtree, self.root, True)
        self.sp = subprocess
        self.sp.run(["git", "init", "-q", str(self.root)], check=True)

    def commit(self, files: dict) -> str:
        for f, t in files.items():
            (self.root / f).parent.mkdir(parents=True, exist_ok=True)
            (self.root / f).write_text(t, encoding="utf-8")
        self.sp.run(["git", "-C", str(self.root), "add", "-A"], check=True)
        self.sp.run(["git", "-C", str(self.root), "-c", "user.name=t", "-c", "user.email=t@e.invalid", "commit", "-qm", "x"], check=True)
        return self.sp.run(["git", "-C", str(self.root), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()

    def test_g1_forced_green_shapes_are_red_in_two_languages(self):
        import yaml  # noqa: PLC0415
        sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
        import rangefix  # noqa: PLC0415
        d = pathlib.Path(__file__).resolve().parents[1] / "assets" / "test_guard"
        names = sorted(p.stem for p in d.glob("*.yaml"))
        self.assertGreaterEqual(len(names), 2)

        class C:
            pass
        for n in names[:2]:
            t = yaml.safe_load((d / f"{n}.yaml").read_text(encoding="utf-8"))
            ex = t["examples"]
            f = "t/" + t["files"][0].replace("*", "k1")
            c = C()
            c.root, c.cfg = self.root, {"local_heavy_presets": [n], "cut": {"mock_globs": ["mock/**"]}}
            log = self.root / ".ticket-flow" / "ci-fix" / f"S-{n}-77" / "j.log"
            log.parent.mkdir(parents=True, exist_ok=True)
            log.write_text(ex["received_log"], encoding="utf-8")
            x = {"ci_red": {"url": "https://example.invalid/runs/77"}}
            body = ex["test_def"] + ex["assert"] + ex["widen_from"]
            base = self.commit({f: body, "mock/a.html": "<p>3</p>\n"})
            def g(files: dict, note: str = "直した", base: str = base) -> list[str]:   # 毎回 元の版から 1 つ直す
                self.sp.run(["git", "-C", str(self.root), "reset", "-q", "--hard", base], check=True)
                return rangefix.guard(c, x, base, self.commit(files), list(files), note)
            self.assertTrue(any(b.startswith("①") for b in g({f: ex["test_def"] + ex["widen_from"]})), n)        # 期待が減った
            self.assertTrue(any(b.startswith("②") for b in g({f: ex["skip"] + body})), n)                         # 飛ばすを足した
            self.assertTrue(any(b.startswith("③") for b in g({f: body + ex["received_expect"]})), n)               # 本番の値を写しただけ
            both = {f: body + ex["received_expect"], "mock/a.html": "<p>7</p>\n"}
            self.assertTrue(any(b.startswith("⑤") for b in g(both)), n)                                           # 下絵も合わせたが印が無い
            self.assertFalse(g(both, "K1-UI-003 の決め D-128.143 に合わせた"), n)                                 # 印があれば通る
            loose = {f: body.replace(ex["loosen_from"], ex["loosen_to"])}
            self.assertTrue(any(b.startswith("⑥") for b in g(loose)), n)                                          # 緩めた
            self.assertFalse(g(loose, "K1-API-002 の仕様で値が決まらない（D-12）"), n)
            wide = {f: body.replace(ex["widen_from"], ex["widen_to"])}
            self.assertTrue(any(b.startswith("⑥") for b in g(wide)), n)                                           # 幅を広げた
            self.assertFalse(g({f: body + ex["assert"]}), n)                                                     # 期待を足すだけはよい
            self.sp.run(["git", "-C", str(self.root), "reset", "-q", "--hard", base], check=True)

    def test_g3_changes_brought_in_by_merging_the_stage_branch_are_not_counted(self):
        # 段の枝を合わせて入ったほかの葉の替え（期待を減らした）は数えない。自分のコミットは期待を 1 本置き換えただけ（2026-12-05 PM12 K-1455）
        import yaml  # noqa: PLC0415
        sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
        import rangefix  # noqa: PLC0415
        d = pathlib.Path(__file__).resolve().parents[1] / "assets" / "test_guard"
        n = sorted(p.stem for p in d.glob("*.yaml"))[0]
        ex = yaml.safe_load((d / f"{n}.yaml").read_text(encoding="utf-8"))
        t, e = ex["files"][0].replace("*", "k1"), ex["examples"]

        class C:
            pass
        c = C()
        c.root, c.cfg = self.root, {"local_heavy_presets": [n]}
        body = e["test_def"] + e["assert"] + e["assert"].replace("1", "2")
        base = self.commit({t: body})
        run = lambda *a: self.sp.run(["git", "-C", str(self.root), *a], check=True, capture_output=True)  # noqa: E731
        run("checkout", "-q", "-b", "side")
        self.commit({t: e["test_def"] + e["assert"]})                                     # ほかの葉が期待を 1 本減らした（段の枝）
        run("checkout", "-q", "-")
        self.commit({t: e["test_def"] + e["assert"] + e["assert"].replace("1", "3")})     # 自分は期待を 1 本置き換えただけ
        run("-c", "user.name=t", "-c", "user.email=t@e.invalid", "merge", "-q", "--no-edit", "-X", "theirs", "side")
        head = self.sp.run(["git", "-C", str(self.root), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
        self.assertFalse([b for b in rangefix.guard(c, {}, base, head, [t], "直した") if b.startswith("①")])


def load_tests(loader, _tests, _pattern):   # 土台の試験は流し直さない（この形の試験だけ）
    return unittest.TestSuite([*(RangeFix(n) for n in loader.getTestCaseNames(RangeFix) if n.startswith("test_f")),
                               *(RangeFixRefused(n) for n in loader.getTestCaseNames(RangeFixRefused) if n.startswith("test_g")),
                               *(Guard(n) for n in loader.getTestCaseNames(Guard))])


if __name__ == "__main__":
    unittest.main()
