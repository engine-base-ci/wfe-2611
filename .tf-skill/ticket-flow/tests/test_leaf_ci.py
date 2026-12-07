#!/usr/bin/env python3
"""葉ごとの CI を台で流し、今の先頭で緑でなければ先へ進めない（設定 ci.leaf_ci: ci・rangeq.leaf_rounds・R-254・
2026-12-05 代表 answer=d0ce74deb8ad）。一本の枝の葉だけでなく、古い形の葉（start・start --cut）にも当てる。土台は test_e2e.py。

l1 緑：実装済みの葉に列が葉の CI を 1 回出し（葉ごとの枝 l/<ID>）、緑ならレビューに取れ、merge・段の枝へ進む。列の回は葉ごと・段ごとの秒の内訳を出す（PM14 の 14）
l2 赤：赤の行を全部記録し、作る人を残す。レビューは赤を全部指摘に書いて差し戻す。レビューの後の赤は同じ作る人に作る段で返す
l3 同時 2 本：2 本の葉の回は別の枝で、同時に走る（作り物の台の時刻で重なる）
l4 止まる入口：葉の CI が今の先頭に無ければ next --review は取らない・advance merge と段の枝の入口が止める
l5 抜け道：既定で当たる（書いていない・空でも消えない）。ci でない値・workflow の concurrency の group が固定の名前は赤。外すのは答えの番号つきだけ
l7 葉の CI の木でも生成物を作り直してから出す（catch_up.regen・段の CI と同じ道）。落ちたら葉の赤にせず止まる
l8 葉の CI の取り込む先は、比べる元（段の枝の先頭）を置いた葉ごとの枝 lb/<ID>（比べる元が取り込む先の先祖・G61・2026-12-07）
l10 比べる元の workflow が入力を受けない（422）と分かった段は、比べる元が動くまで葉の木を作らず出さない。止めた葉（pause）も出さない（PM14 の 15）
l11 葉の CI の赤の記録はスキルの版と比べる元を持ち、どちらかが変わったら同じ先頭でも出し直す。PM は flow.py leaf-rerun で名指しで出し直せる（PM14 の 16・R-265）
l12 葉が触っていない試験の赤は、同じ段の触っていないほかの回でも赤なら元の揺れとして外し PM に出す（外した赤だけの段 ci.case_steps も数えない）。
    段の全部の CI では外さない（赤のまま・R-267・PM14 の 18 の (2)）
l13 同じ試験の赤が、その試験のファイルに触ったほかの葉の回にしか無ければ外さない：同じ木で 1 回流し直し、まだ赤なら葉の赤（PM14 の 18 の (1)）
l14 同じ木のもう 1 回で緑なら揺れとして外し PM に出す。葉が触った試験の赤は流し直さず葉の赤
l6 置き場は容量の一番大きい物・比べる元（base）は段の枝の先頭・範囲の回は葉が全部そろってから 1 回（2026-12-05 代表「次から変えろ」・PM12）

  python3 tests/test_leaf_ci.py
"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import test_e2e  # noqa: E402
from test_e2e import S  # noqa: E402

sys.path.insert(0, str(S))


class LeafCI(test_e2e.E2E):
    def leaf_ci_on(self) -> None:
        (self.repo / ".ticket-flow").mkdir(exist_ok=True)
        (self.repo / ".ticket-flow" / "local.yaml").write_text("ci: {leaf_ci: ci, parallel: 4}\n")   # 台の枠は 4（同時に回せる）

    def forget(self, tid: str) -> None:
        """今の先頭の葉の CI の記録を消す（作り物の台で同じ木をもう 1 回流す）"""
        sp = self.repo / ".ticket-flow" / "state.json"
        st = json.loads(sp.read_text())
        st["tickets"][tid].pop("leaf_ci", None)
        sp.write_text(json.dumps(st, ensure_ascii=False))
        for f in (self.repo / ".ticket-flow" / "ci").glob("*.json"):
            f.unlink()

    def state(self) -> dict:
        return json.loads((self.repo / ".ticket-flow" / "state.json").read_text(encoding="utf-8"))

    def built(self, tid: str, value: str = "2") -> pathlib.Path:
        wt = self.new_ticket(tid)
        self.to_build(tid, wt)
        self.implement(wt, tid, value)
        self.done_build(tid, wt)
        return wt

    def test_l1_green_leaf_ci_opens_review_and_merge(self):
        self.leaf_ci_on()
        wt = self.built("K-1")
        self.assertNotEqual(self.flow("next", "--review", "--by", "Q", ok=False).returncode, 0)   # 葉の CI の前はレビューに取れない
        out = self.merge().stdout
        self.assertIn("K-1：秒の内訳 木", out)                                             # 列の回の秒の内訳（葉ごと・段ごと・PM14 の 14）
        self.assertIn("秒の内訳：全部", out)
        lc = self.state()["tickets"]["K-1"]["leaf_ci"]
        self.assertTrue(lc["ok"])
        self.assertEqual(lc["leaf"], self.git(self.repo, "rev-parse", "t/K-1"))
        self.assertTrue(any(d["ref"].startswith("l/K-1") for d in self.dispatches()))   # 葉ごとの枝で出した
        self.flow("advance", "K-1", "merge", "--report", self.report(wt / ".ticket-flow-out" / "Q.md"), cwd=wt)
        self.merge()
        self.assertEqual(self.state()["tickets"]["K-1"]["stage"], "done")

    def test_l2_red_rows_are_all_kept_and_go_back_to_the_same_maker(self):
        self.leaf_ci_on()
        wt = self.new_ticket("K-2", rows=["K2-API-001", "K2-API-002"])
        self.to_build("K-2", wt)
        self.flow("start", "K-2", "--by", "M2")                                           # 作る人の名前
        self.implement(wt, "K-2")
        self.done_build("K-2", wt)
        (self.fake_state / "fail_rows").write_text("K2-API-001\nK2-API-002\n")
        self.merge()
        lc = self.state()["tickets"]["K-2"]["leaf_ci"]
        self.assertEqual((lc["ok"], lc["rows"], lc["maker"]), (False, ["K2-API-001", "K2-API-002"], "M2"))
        out = self.flow("advance", "K-2", "merge", "--report", self.report(wt / ".ticket-flow-out" / "Q.md"), cwd=wt, ok=False)
        self.assertIn("CI の赤を全部指摘に書く", out.stderr)                               # レビューは赤を全部指摘に書いて差し戻す
        # レビューの後に赤になった葉（merge の段）は同じ作る人に作る段で返す
        (self.fake_state / "fail_rows").unlink()
        self.forget("K-2")
        self.merge()                                                                     # 緑の葉の CI
        self.flow("advance", "K-2", "merge", "--report", self.report(wt / ".ticket-flow-out" / "Q2.md"), cwd=wt)
        self.forget("K-2")                                                               # 段の先頭が進んだなどで今の先頭の記録が無い形
        (self.fake_state / "fail_rows").write_text("K2-API-002\n")
        self.merge(ok=False)
        y = self.state()["tickets"]["K-2"]
        self.assertEqual((y["stage"], y.get("making")), ("build", "M2"))
        self.assertIn("K2-API-002", y["history"][-1]["note"])
        self.assertFalse(y.get("staged"))                                                # 段の枝には入れない

    def test_l3_two_leaves_run_at_the_same_time(self):
        self.leaf_ci_on()
        self.built("K-31", "3")
        self.built("K-32", "4")
        (self.fake_state / "watch_sleep").write_text("1.5")
        self.merge()
        refs = sorted(d["ref"] for d in self.dispatches())
        self.assertTrue(refs[0].startswith("l/K-31") and refs[1].startswith("l/K-32"), refs)   # 葉ごとの枝（concurrency の席が別）
        w = [json.loads(x) for x in (self.fake_state / "watch.jsonl").read_text().splitlines()]
        self.assertEqual(len(w), 2)
        self.assertLess(max(x["start"] for x in w), min(x["end"] for x in w))           # 同時に走った

    def test_l4_entries_stop_without_green_leaf_ci_at_the_tip(self):
        self.leaf_ci_on()
        wt = self.built("K-4")
        q = wt / ".ticket-flow-out" / "Q.md"
        out = self.flow("advance", "K-4", "merge", "--report", self.report(q), cwd=wt, ok=False)
        self.assertIn("葉の CI", out.stderr)                                              # merge の入口
        self.merge()
        self.flow("advance", "K-4", "merge", "--report", self.report(q), cwd=wt)
        self.commit_after("K-4", wt)                                                     # 緑の後に先頭が進んだ
        st = self.state()
        self.assertNotEqual(st["tickets"]["K-4"]["leaf_ci"]["leaf"], self.git(self.repo, "rev-parse", "t/K-4"))
        sp = self.repo / ".ticket-flow" / "state.json"
        import merge as merge_mod  # noqa: PLC0415
        from common import Ctx  # noqa: PLC0415
        with self.assertRaises(Exception) as e:
            merge_mod.check_enter(Ctx(str(self.repo)), json.loads(sp.read_text()), "K-4")   # 段の枝の入口
        self.assertIn("葉の CI", str(e.exception))
        out = self.merge().stdout                                                        # 列は今の先頭で葉の CI を出し直してから入れる
        self.assertLess(out.index("K-4：葉の CI 緑"), out.index("K-4 を段の枝 i/PM に入れた"))

    def test_l6_largest_place_stage_tip_base_and_one_range_round_after_all(self):
        (self.repo / ".ticket-flow").mkdir(exist_ok=True)
        (self.repo / ".ticket-flow" / "local.yaml").write_text(
            "ci: {leaf_ci: ci, parallel: 4, stage_range_scope: stage, targets: [{name: small, remote: origin, repo: o/s, capacity: 2},"
            " {name: big, remote: origin, repo: o/b, capacity: 9}]}\n")
        sp = self.repo / ".ticket-flow" / "state.json"
        self.auto_human = False                                                          # 段を人の確認の手前で置く（段の枝が残る）
        w1 = self.built("K-61", "3")
        self.merge()
        self.assertEqual(self.state()["tickets"]["K-61"]["leaf_ci"]["target"], "big")    # 容量の一番大きい置き場
        self.flow("advance", "K-61", "merge", "--report", self.report(w1 / ".ticket-flow-out" / "Q.md"), cwd=w1)
        self.merge(ok=False)                                                              # K-61 を段の枝に入れる（人の確認で止まる）
        tip = self.git(self.repo, "rev-parse", "i/PM")
        self.built("K-62", "3")                                                           # K-61 が段の枝に入った後の葉（同じ行を同じ値に：ぶつからない）
        st = json.loads(sp.read_text())
        st["tickets"]["K-62"]["stage_cut"] = st["tickets"]["K-61"].get("stage_cut") or st["tickets"]["K-61"]["staged"]["cut"]
        sp.write_text(json.dumps(st, ensure_ascii=False))
        n0 = len(self.dispatches())
        out = self.merge(ok=False)
        ds = self.dispatches()[n0:]
        leaf = [d for d in ds if d["ref"].startswith("l/K-62")]
        self.assertTrue(leaf, (ds, out.stdout, out.stderr))
        self.assertEqual(leaf[0]["base"], tip)                                            # 比べる元は段の枝の先頭（本線でない）
        self.assertNotEqual(tip, self.git(self.repo, "rev-parse", "work"))
        self.assertFalse([d for d in ds if d.get("scope") == "stage" and not d["ref"].startswith("l/")])   # 葉がそろう前の段の範囲の回は出さない

    def commit_after(self, tid: str, wt: pathlib.Path) -> None:
        sp = self.repo / ".ticket-flow" / "state.json"
        st = json.loads(sp.read_text())
        st["tickets"][tid]["leaf_ci"]["leaf"] = "0" * 40
        sp.write_text(json.dumps(st, ensure_ascii=False))

    def test_l7_leaf_tree_gets_regenerated_files_and_a_failing_regen_stops(self):
        (self.repo / ".ticket-flow").mkdir(exist_ok=True)
        (self.repo / ".ticket-flow" / "local.yaml").write_text("ci: {leaf_ci: ci, parallel: 4}\ncatch_up: {regen: 'ls tickets > gen.txt'}\n")
        self.built("K-7")
        self.merge()
        lc = self.state()["tickets"]["K-7"]["leaf_ci"]
        self.assertTrue(lc["ok"])
        sha = next(d["sha"] for d in self.dispatches() if d["ref"].startswith("l/K-7"))
        self.assertIn("K-7.md", self.git(self.repo, "show", f"{sha}:gen.txt"))          # 葉の木に作り直した生成物が入って出た
        (self.repo / ".ticket-flow" / "local.yaml").write_text("ci: {leaf_ci: ci, parallel: 4}\ncatch_up: {regen: 'exit 3'}\n")
        self.built("K-8")
        n = len(self.dispatches())
        self.merge(ok=None)
        self.assertEqual(len(self.dispatches()), n)                                         # 出していない
        self.assertNotIn("leaf_ci", self.state()["tickets"]["K-8"])                         # 葉の赤にしない
        calls = (self.repo / ".ticket-flow" / "pm-call.jsonl").read_text(encoding="utf-8")
        self.assertIn("葉 K-8 の CIは出さない", calls)

    def test_l10_rejected_input_and_paused_leaves_are_not_built(self):
        self.leaf_ci_on()
        (self.fake_state / "reject_input").write_text("full")
        self.built("K-11")
        self.built("K-12")
        out = self.merge(ok=None).stdout
        self.assertIn("not in the list of allowed values", out)
        out = self.merge(ok=None).stdout
        self.assertIn("葉の CI は出さない（2 本", out)                                      # 覚えた：木も作らない
        self.assertNotIn("秒の内訳 木", out)
        (self.fake_state / "reject_input").unlink()
        st = self.state()
        st["ci_blocked"] = {}
        (self.repo / ".ticket-flow" / "state.json").write_text(json.dumps(st, ensure_ascii=False))
        self.flow("pause", "K-12", "--note", "後で")
        self.merge(ok=None)
        self.assertTrue(self.state()["tickets"]["K-11"]["leaf_ci"]["ok"])
        self.assertNotIn("leaf_ci", self.state()["tickets"]["K-12"])                         # 止めた葉は出さない

    def test_l11_old_red_is_rerun_when_the_skill_or_base_changed(self):
        self.leaf_ci_on()
        self.built("K-13")
        self.merge(ok=None)
        lc = self.state()["tickets"]["K-13"]["leaf_ci"]
        self.assertTrue(lc["skill"] is not None and lc["onto"])
        n = len(self.dispatches())
        self.merge(ok=None)
        self.assertEqual(len(self.dispatches()), n)                                         # 緑・同じ先頭：出さない
        st = self.state()
        st["tickets"]["K-13"]["leaf_ci"].update({"ok": False, "skill": "前のスキル"})       # 前のスキルの赤
        (self.repo / ".ticket-flow" / "state.json").write_text(json.dumps(st, ensure_ascii=False))
        for p in (self.repo / ".ticket-flow" / "ci").glob("leaf-*.json"):                 # 同じ木の記録も前のスキルの物
            p.write_text(json.dumps({**json.loads(p.read_text()), "skill": "前のスキル"}))
        self.merge(ok=None)
        self.assertEqual(len(self.dispatches()), n + 1)                                     # 同じ先頭でも出し直した
        self.assertNotEqual(self.flow("leaf-rerun", "K-99", "--why", "x", ok=False).returncode, 0)
        self.flow("leaf-rerun", "K-13", "--why", "前のスキルの赤")
        self.assertNotIn("leaf_ci", self.state()["tickets"]["K-13"])
        self.merge(ok=None)
        self.assertEqual(len(self.dispatches()), n + 2)                                     # 名指しで出し直した

    def leaf_runs(self, tid: str) -> int:
        return len([d for d in self.dispatches() if d["ref"].startswith(f"l/{tid}-")])

    def calls(self) -> str:
        p = self.repo / ".ticket-flow" / "pm-call.jsonl"
        return p.read_text(encoding="utf-8") if p.is_file() else ""

    def test_l12_untouched_red_seen_red_elsewhere_is_excused_but_stage_ci_stays_red(self):
        (self.repo / ".ticket-flow").mkdir(exist_ok=True)
        (self.repo / ".ticket-flow" / "local.yaml").write_text("ci: {leaf_ci: ci, parallel: 4, case_steps: 'G48'}\n")
        (self.fake_state / "outside_fail").write_text("shared-view.spec.ts 画面が揺れる\n")
        (self.fake_state / "jobs.json").write_text(json.dumps([{"name": "web", "conclusion": "failure",
                                                                  "steps": [{"name": "G48 画面の試験", "conclusion": "failure"}]}]))
        self.built("K-21")
        self.merge(ok=None)
        self.assertFalse(self.state()["tickets"]["K-21"]["leaf_ci"]["ok"])                 # ほかに記録が無い：流し直してもまだ赤なら葉の赤
        self.assertEqual(self.leaf_runs("K-21"), 2)
        self.built("K-22")
        self.merge(ok=None)
        lc = self.state()["tickets"]["K-22"]["leaf_ci"]
        self.assertTrue(lc["ok"], lc)                                                       # 直す前：触っていない試験の赤で葉が戻る
        self.assertEqual(self.leaf_runs("K-22"), 1)                                         # 元の記録で説明がつけば流し直さない
        self.assertIn("元の揺れ", lc["excused"][0]["why"])
        self.assertIn("shared-view.spec.ts 画面が揺れる：failure（元の揺れ", self.calls())                         # 黙って緑にしない
        sha = next(d["sha"] for d in self.dispatches() if d["ref"].startswith("l/K-22-"))
        code = ("import json, pathlib, sys; sys.path.insert(0, sys.argv[1]); import common, stageq; c = common.Ctx(pathlib.Path('.').resolve());"
                "cut = stageq.stage_of('K-22', c.load()['tickets']['K-22']);"
                "print(json.dumps(stageq.full_ci(c, cut, stageq.branch_of(cut), sys.argv[2], {'K-22': ['K22-API-001']}, {'K-22'}), ensure_ascii=False))")
        rec = json.loads(self.sh([sys.executable, "-c", code, str(S), sha], cwd=self.repo).stdout.strip().splitlines()[-1])
        self.assertFalse(rec["ok"])                                                          # 段の全部の CI では外さない
        self.assertTrue(any("shared-view.spec.ts" in o for o in rec["outside"]))
        self.assertIn("web › G48 画面の試験", rec["failed_steps"])

    def test_l13_red_seen_only_where_another_leaf_touched_the_test_is_not_excused(self):
        self.leaf_ci_on()
        (self.fake_state / "outside_fail").write_text("shared-view.spec.ts 画面が揺れる\n")
        wt = self.new_ticket("K-23", extra={"web/shared-view.spec.ts": "// K-23 が書く段で変えた\n"})
        self.to_build("K-23", wt)
        self.implement(wt, "K-23", "2")
        self.done_build("K-23", wt)
        self.merge(ok=None)
        self.assertFalse(self.state()["tickets"]["K-23"]["leaf_ci"]["ok"])
        self.assertEqual(self.leaf_runs("K-23"), 1)                                         # 触った試験の赤は流し直さない（葉の赤）
        self.built("K-24")
        self.merge(ok=None)
        lc = self.state()["tickets"]["K-24"]["leaf_ci"]
        self.assertFalse(lc["ok"])                                                           # 直す前：触った葉の赤を揺れとして外す
        self.assertEqual(lc["excused"], [])
        self.assertEqual(self.leaf_runs("K-24"), 2)
        self.assertNotIn("元の揺れ", self.calls())

    def test_l14_red_once_on_the_same_tree_is_a_flake(self):
        self.leaf_ci_on()
        (self.fake_state / "outside_once").write_text("flaky-list.spec.ts 一覧が揺れる\n")
        self.built("K-25")
        self.merge(ok=None)
        lc = self.state()["tickets"]["K-25"]["leaf_ci"]
        self.assertTrue(lc["ok"], lc)
        self.assertEqual(self.leaf_runs("K-25"), 2)
        self.assertIn("揺れ", lc["excused"][0]["why"])
        self.assertIn("flaky-list.spec.ts 一覧が揺れる：failure（同じ木のもう 1 回は緑", self.calls())
        self.assertNotIn("leaf_retry", self.state()["tickets"]["K-25"])

    def test_l8_leaf_target_is_a_branch_holding_the_base(self):
        (self.repo / ".ticket-flow").mkdir(exist_ok=True)
        (self.repo / ".ticket-flow" / "local.yaml").write_text("ci: {leaf_ci: ci, parallel: 4, inputs: {scope: scope, ticket: ticket, base: base, target: target}}\n")
        wf = self.repo / ".github" / "workflows" / "ci.yml"
        wf.parent.mkdir(parents=True, exist_ok=True)
        wf.write_text("on:\n  workflow_dispatch:\n    inputs:\n      scope: {}\n      ticket: {}\n      base: {}\n      target: {}\n")
        self.git(self.repo, "add", "-A")
        subprocess.run(["git", "-C", str(self.repo), "commit", "-qm", "ci: workflow が target を受ける"], env={**self.env, "TICKET_FLOW_MERGE": "1"},
                       check=True, capture_output=True)
        self.built("K-81")
        self.merge(ok=None)
        d = next(x for x in self.dispatches() if x["ref"].startswith("l/K-81"))
        self.assertEqual(d["target"], "lb/K-81")
        origin = self.git(self.repo, "remote", "get-url", "origin")
        self.assertEqual(self.git(self.repo, "--git-dir", origin, "rev-parse", "refs/heads/lb/K-81"), d["base"])   # 比べる元が取り込む先そのもの（先祖）

    def test_l5_switching_off_or_local_or_one_lane_group_is_red(self):
        import decided  # noqa: PLC0415
        import project_rules  # noqa: PLC0415
        from common import FlowError  # noqa: PLC0415

        class C:
            def __init__(self, cfg):
                self.cfg = cfg
        for cfg in ({}, {"ci": {"leaf_ci": ""}}, {"ci": {"leaf_ci": "ci"}}):
            self.assertTrue(decided.need(C(cfg), "R-254"), cfg)                          # 既定で当たる（書かない・空でも消えない）
        with self.assertRaises(FlowError):
            decided.need(C({"ci": {"leaf_ci": "local"}}), "R-254")                       # 手元で流す形は止める
        self.assertFalse(decided.need(C({"rules_off": {"R-254": "answer=0123456789ab 台が無い"}}), "R-254"))   # 外すのは答えの番号つきだけ
        wf = self.repo / ".github" / "workflows"
        wf.mkdir(parents=True)
        (wf / "ci.yml").write_text("on: workflow_dispatch\nconcurrency: {group: one-lane}\njobs: {a: {runs-on: x}}\n")
        bad = project_rules.leaf_group_problems(self.repo, {"ci": {"workflow": "ci.yml"}})
        self.assertTrue(any("固定の名前" in b for b in bad), bad)
        (wf / "ci.yml").write_text("on: workflow_dispatch\nconcurrency: {group: 'ci-${{ github.ref }}'}\njobs: {a: {runs-on: x}}\n")
        self.assertEqual(project_rules.leaf_group_problems(self.repo, {"ci": {"workflow": "ci.yml"}}), [])


def load_tests(loader, _tests, _pattern):   # 土台の試験は流し直さない（この形の試験だけ）
    return unittest.TestSuite(LeafCI(n) for n in loader.getTestCaseNames(LeafCI) if n.startswith("test_l"))


if __name__ == "__main__":
    unittest.main()
