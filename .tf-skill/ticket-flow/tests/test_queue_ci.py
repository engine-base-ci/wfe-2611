#!/usr/bin/env python3
"""段の列を CI の台で回す（設定 stage.queue_on: ci・scripts/queueci.py・R-251）。土台は test_e2e.py（本物の git・作り物の gh）。
台の回は、置き場（作り物の remote）から台の枝を取った別の場所で、workflow の型（assets/queue.example.yml）と同じ順に流してまねる。

q1 手元は出すだけ：段の枝も本線も手元では動かない → 台で回す → 次の手元の回が結果を当てる（本線・状態・葉は done）
q2 結果が来るまで次は出さない（待つ）・stage.queue_wait_min を過ぎたら出し直す
q3 台に出した後に手元で同じ所が変わったら当てずに出し直す（状態・枝）
q4 3 方向の合わせ（台だけ・手元だけ・両方・並びの足し）
q5 列を台で回すなら、列の命令（作り直し・写し・型）は手元の重い確かめに数えない（R-250 と R-251）
q10 台で作り直した生成物が workflow を変えると、台の資格では上げられない（GitHub が断る）：束にして手元へ渡し、手元が人の資格で上げ、
   次の台の回は同じ木をその枝で流す（秘密を足さない・2026-12-07 PM14 の 13）
q11 直しの済み（advance verify --self）で、その葉だけの台の回（ql/<ID>）をすぐ出す。台は葉の CI を出して待たない。
    葉の CI の終わりの知らせ（workflow_run）の回が同じ写しで結果を取り、手元が当てる（列の回を 1 往復に挟まない・R-264）
q9 切る段の係の枝の取り込み（軽い git の合わせ）は、列を台で回す形でも手元で回る。台の workflow が無ければ setup.py check の表で赤・
   setup.py queue-workflow が雛形を置く（2026-12-06 PM13）

  python3 tests/test_queue_ci.py
"""
from __future__ import annotations

import json
import os
import pathlib
import subprocess
import sys
import unittest
import zipfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import test_e2e  # noqa: E402
from test_e2e import S  # noqa: E402

sys.path.insert(0, str(S))
import queueci  # noqa: E402


class QueueCI(test_e2e.E2E):
    def on_ci(self) -> None:
        (self.repo / "ci").mkdir(exist_ok=True)
        (self.repo / "ci" / "queue.yml").write_text((S.parent / "assets" / "queue.example.yml").read_text(encoding="utf-8"), encoding="utf-8")
        self.main_commit("ci/queue.yml", "chore: 台の列の workflow")
        (self.repo / ".ticket-flow").mkdir(exist_ok=True)
        (self.repo / ".ticket-flow" / "local.yaml").write_text("stage: {staging: none, pm_stage: PM, queue_on: ci, queue_workflow: ci/queue.yml}\n")

    def sent(self) -> dict:
        return json.loads((self.repo / ".ticket-flow" / queueci.SENT).read_text(encoding="utf-8"))

    def run_ci(self, name: str, ref: str = "", sfx: str = "", extra: dict | None = None) -> subprocess.CompletedProcess:
        """台の回：置き場から台の枝を取り、写しを戻し、列を回し、結果をまとめて artifact に置く（workflow の型と同じ順）。
        ref・sfx：葉だけの回（ql/<ID>）・CI の終わりの回（-ci）"""
        d = self.tmp / f"ci-{name[3:]}{sfx}"
        self.run_ok(["git", "clone", "-q", str(self.remote), str(d)])
        self.git(d, "checkout", "-q", ref or name)
        leaf = (d / ".tf-ci" / "leaf").read_text() if (d / ".tf-ci" / "leaf").is_file() else ""
        env = {**self.env, "GITHUB_ACTIONS": "true", **({"TF_LEAF": leaf} if leaf else {}), **(extra or {})}
        run = lambda *a: subprocess.run([sys.executable, *a], cwd=d, env=env, capture_output=True, text=True)  # noqa: E731
        r = run(str(d / ".tf-skill" / "ticket-flow" / "scripts" / "queueci.py"), "prep")
        self.assertEqual(r.returncode, 0, r.stderr)
        q = run(str(S / "merge.py"), "--queue")
        (d / "queue.txt").write_text(q.stdout + q.stderr, encoding="utf-8")
        r = run(str(S / "queueci.py"), "pack", "out", str(q.returncode), "queue.txt")
        self.assertEqual(r.returncode, 0, r.stderr)
        art = self.fake_state / "art"
        art.mkdir(exist_ok=True)
        with zipfile.ZipFile(art / f"queue-{name[3:]}{sfx}.zip", "w") as z:
            z.write(d / "out" / "result.json", "result.json")
        return q

    def test_q1_local_only_sends_then_applies_the_ci_result(self):
        self.on_ci()
        wt = self.new_ticket("K-1")
        self.through_to_merge("K-1", wt)
        main0 = self.git(self.repo, "rev-parse", "work")
        out = self.merge()
        self.assertIn("台の列の回を出した", out.stdout)
        self.assertEqual(self.git(self.repo, "rev-parse", "work"), main0)                  # 手元では列を回さない
        self.assertEqual(self.dispatches(), [])                                          # 段の CI も手元からは出ない
        self.assertFalse(self.git(self.repo, "for-each-ref", "refs/heads/i/"))           # 段の枝も手元では作らない
        name = self.sent()["name"]
        q = self.run_ci(name)
        self.assertEqual(q.returncode, 0, q.stdout + q.stderr)
        out = self.merge()
        self.assertIn("結果を当てた", out.stdout)
        self.assertIn("取り込んだ：K-1", out.stdout)                                      # 台の列の出力を手元に出す
        self.assertEqual(self.state()["tickets"]["K-1"]["stage"], "done")
        self.assertNotEqual(self.git(self.repo, "rev-parse", "work"), main0)              # 本線を早送りした
        self.assertEqual(self.git(self.repo, "rev-parse", "work^{tree}"), self.git(self.repo, "rev-parse", "t/K-1^{tree}"))
        self.assertIn("台の列の回を出した", out.stdout)                                    # 当てたら次の回を出す
        self.assertNotEqual(self.sent()["name"], name)

    def test_q1b_board_does_not_push_mainline_to_the_place(self):
        """台の中の origin は CI の置き場で、その main は本線の上げ先ではない（置き場の main は別の版・PM14 の 27a）。
        台は本線を上げずに済ませ、手元が結果を当てるときに本当の上げ先へ上げる"""
        self.on_ci()
        hook = self.remote / "hooks" / "pre-receive"                                    # 置き場の main は台からは進められない（別の版）
        hook.write_text('#!/bin/sh\n[ -z "$GITHUB_ACTIONS" ] && exit 0\n'
                        'while read o n r; do [ "$r" = refs/heads/main ] && { echo "non-fast-forward" >&2; exit 1; }; done\nexit 0\n')
        hook.chmod(0o755)
        wt = self.new_ticket("K-12")
        self.through_to_merge("K-12", wt)
        self.merge()
        q = self.run_ci(self.sent()["name"])
        self.assertEqual(q.returncode, 0, q.stdout + q.stderr)
        self.merge()
        self.assertEqual(self.state()["tickets"]["K-12"]["stage"], "done")
        self.assertEqual(self.git(self.remote, "rev-parse", "main"), self.git(self.repo, "rev-parse", "work"))   # 手元が上げた

    def test_q10_workflow_changing_tree_is_pushed_from_local(self):
        self.on_ci()
        (self.repo / ".ticket-flow" / "local.yaml").write_text(
            "stage: {staging: none, pm_stage: PM, queue_on: ci, queue_workflow: ci/queue.yml}\n"
            "catch_up: {regen: 'mkdir -p .github/workflows && ls tickets > .github/workflows/gen.yml'}\n")
        hook = self.remote / "hooks" / "pre-receive"                                    # GitHub のまね：台の資格（GITHUB_ACTIONS）で workflow を変える新しい版は断る
        hook.write_text('#!/bin/sh\n[ -z "$GITHUB_ACTIONS" ] && exit 0\nwhile read o n r; do\n'
                        '  for x in $(git rev-list "$n" --not --all 2>/dev/null); do\n'
                        '    git diff-tree --no-commit-id --name-only -r -m "$x" | grep -q "^.github/workflows/" && '
                        '{ echo "refusing to allow a GitHub App to create or update workflow without workflows permission" >&2; exit 1; }\n'
                        '  done\ndone\nexit 0\n')
        hook.chmod(0o755)
        wt = self.new_ticket("K-10")
        self.through_to_merge("K-10", wt)
        self.merge()
        q = self.run_ci(self.sent()["name"])
        self.assertIn("workflow を変える", q.stdout + q.stderr)                         # 台からは上げずに止まる
        self.assertEqual(self.dispatches(), [])
        out = self.merge(ok=None)                                                       # 台の回は止まった（rc 1）が、結果は当てる
        self.assertIn("手元から", out.stdout)                                            # 手元が人の資格で上げた
        h = next(iter(self.state()["hand"].values()))
        self.assertEqual(self.git(self.remote, "rev-parse", h["ref"]), h["sha"])
        q = self.run_ci(self.sent()["name"])
        self.assertEqual(q.returncode, 0, q.stdout + q.stderr)
        self.assertIn(h["ref"], [d["ref"] for d in self.dispatches()])                  # 同じ木をその枝で流した
        self.merge()
        self.assertEqual(self.state()["tickets"]["K-10"]["stage"], "done")

    def test_q10b_handed_tree_is_per_leaf(self):
        # 台で作った workflow を変える木（手元へ渡す）を、同じ木から作るほかの葉に使わない（その葉の範囲の回を当てて行を全部「流れていない」にした・PM14 の 22）
        self.on_ci()
        (self.repo / ".ticket-flow" / "local.yaml").write_text(
            "stage: {staging: none, pm_stage: PM, queue_on: ci, queue_workflow: ci/queue.yml}\n"
            "catch_up: {regen: 'mkdir -p .github/workflows && date +%s%N > .github/workflows/gen.yml'}\n")
        import stageq  # noqa: PLC0415
        rev, c = self.git(self.repo, "rev-parse", "work"), self.ctx()
        os.environ["GITHUB_ACTIONS"] = "true"                                           # 台の中（ctx() は消すので後で置く）
        self.addCleanup(os.environ.pop, "GITHUB_ACTIONS", None)
        a = stageq.desk(c, [], rev, ["K-41"], leaf=True)
        self.assertEqual(len(self.state()["hand"]), 1)
        b = stageq.desk(c, [], rev, ["K-42"], leaf=True)
        self.assertNotEqual(a, b)                                                       # 直す前：K-42 に K-41 の木を返した
        self.assertEqual(stageq.desk(c, [], rev, ["K-41"], leaf=True), a)              # 同じ葉は渡した木を使う（作り直すとまた断られる）

    def test_q10c_leaf_takes_only_its_own_run(self):
        # 葉の木が同じ版になった（葉の持ち物がもう段の枝にある）とき、ほかの葉が出した回を当てない（行を全部「流れていない」にした・PM14 の 22）
        from unittest import mock  # noqa: PLC0415
        self.on_ci()
        import ci  # noqa: PLC0415
        sha = self.git(self.repo, "rev-parse", "work")
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(self.repo)                                                             # 作り物の gh は今の場所の remote を見る
        with mock.patch.dict(os.environ, self.env):
            c = self.ctx()
            for tid in ("K-51", "K-52"):
                with self.assertRaises(ci.Running) as e:
                    ci.collect(c, f"l/{tid}", sha, {"scope": "stage", "leaves": tid}, pushes=[(sha, f"l/{tid}")])
                self.assertIn(f"出した（l/{tid}-", str(e.exception))                     # 直す前：K-52 は K-51 の回を取った

    def test_q11_leaf_round_on_fix_and_on_ci_end(self):
        self.on_ci()
        (self.repo / ".ticket-flow" / "local.yaml").write_text(
            "stage: {staging: none, pm_stage: PM, queue_on: ci, queue_workflow: ci/queue.yml}\nci: {leaf_ci: ci, parallel: 4}\n")
        wt = self.new_ticket("K-11")
        self.to_build("K-11", wt)
        self.implement(wt, "K-11", "2")
        self.done_build("K-11", wt)                                                        # 直しの済み：葉だけの回をすぐ出す
        leaves = json.loads((self.repo / ".ticket-flow" / queueci.LEAVES).read_text(encoding="utf-8"))
        name = next(iter(leaves))
        self.assertEqual(leaves[name]["leaf"], "K-11")
        q = self.run_ci(name, ref="ql/K-11")
        self.assertIn("葉の CI を出した", q.stdout)                                          # 出して待たない
        d = [x for x in self.dispatches() if x["ref"].startswith("l/K-11")]
        self.assertEqual(len(d), 1)
        out = self.merge(ok=None)                                                           # 手元が当てる：CI の終わりの回を待つ
        self.assertIn("当てた", out.stdout)
        self.assertNotIn("leaf_ci", self.state()["tickets"]["K-11"])
        self.assertTrue(json.loads((self.repo / ".ticket-flow" / queueci.LEAVES).read_text(encoding="utf-8"))[name]["ci"])
        q = self.run_ci(name, ref="ql/K-11", sfx="-ci", extra={"TF_LEAF_SHA": d[0]["sha"]})   # CI の終わりの知らせ（workflow_run）
        self.assertEqual(len([x for x in self.dispatches() if x["ref"].startswith("l/K-11")]), 1)   # 出し直さない
        out = self.merge(ok=None)
        self.assertTrue(self.state()["tickets"]["K-11"]["leaf_ci"]["ok"])                    # 結果が手元に当たった
        self.assertEqual(json.loads((self.repo / ".ticket-flow" / queueci.LEAVES).read_text(encoding="utf-8")), {})

    def test_q2_waits_for_the_result_and_resends_after_the_limit(self):
        self.on_ci()
        wt = self.new_ticket("K-2")
        self.through_to_merge("K-2", wt)
        self.merge()
        name = self.sent()["name"]
        out = self.merge()
        self.assertIn("結果を待っている", out.stdout)
        self.assertNotIn("台の列の回を出した", out.stdout)                                  # 1 本ずつ
        s = self.sent()
        s["at"] -= 46 * 60
        (self.repo / ".ticket-flow" / queueci.SENT).write_text(json.dumps(s), encoding="utf-8")
        self.commit_in(wt, "K-2")
        rp = self.fake_state / "runs.json"                                               # 台の回がまだ動いている（段の CI を待っている）
        runs = json.loads(rp.read_text()) if rp.is_file() else []
        rp.write_text(json.dumps([*runs, {"databaseId": 999, "headBranch": name, "headSha": "", "event": "workflow_dispatch", "status": "in_progress"}]))
        out = self.merge()
        self.assertIn("結果を待っている", out.stdout)                                      # 直す前：45 分で出し直し、前の回の結果を捨てた（PM14 の 26）
        rp.write_text(json.dumps([*runs, {"databaseId": 999, "headBranch": name, "headSha": "", "event": "workflow_dispatch", "status": "completed"}]))
        out = self.merge()
        self.assertIn("45 分で来なかった。出し直す", out.stdout)
        self.assertNotEqual(self.sent()["name"], name)

    def commit_in(self, wt: pathlib.Path, tid: str) -> None:
        """台の枝の版を変える（同じ版だと同じ名前になる）"""
        (self.repo / "note.txt").write_text(tid, encoding="utf-8")
        self.main_commit("note.txt", f"{tid} docs: 覚え")

    def main_commit(self, f: str, msg: str) -> None:
        env = {**self.env, "TICKET_FLOW_MERGE": "1"}                                    # 試験の土台を本線に置く（列の外の手の commit は hook が止める）
        for a in (["add", f], ["commit", "-qm", msg]):
            r = subprocess.run(["git", "-C", str(self.repo), *a], env=env, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)

    def test_q3_local_change_after_send_is_not_overwritten(self):
        self.on_ci()
        wt = self.new_ticket("K-3")
        self.through_to_merge("K-3", wt)
        self.merge()
        self.run_ci(self.sent()["name"])
        with self.ctx().locked() as st:                                                  # 台に出した後に、台が変えた所を手元でも変えた
            st["tickets"]["K-3"]["stage"] = "build"
        out = self.merge()
        self.assertIn("結果は当てない", out.stdout)
        self.assertIn("/tickets/K-3/stage", out.stdout)
        self.assertEqual(self.state()["tickets"]["K-3"]["stage"], "build")               # 手元の値のまま
        self.assertIn("台の列の回を出した", out.stdout)                                    # 今の版で出し直す

    def test_q3c_local_change_while_pushing_is_kept(self):
        # 台へ上げている間（枝が多いと数十秒）に手元で変えた所：当てるときの元が上げた写しと違うと、台の古い値で消した（PM14 の 21）
        self.on_ci()
        wt = self.new_ticket("K-32")
        self.through_to_merge("K-32", wt)
        sp = self.repo / ".ticket-flow" / "state.json"
        hook = self.remote / "hooks" / "pre-receive"
        hook.write_text(f'#!/bin/sh\ncat >/dev/null\nrm "$0"\n{sys.executable} -c "import json,pathlib;p=pathlib.Path(\'{sp}\');'
                        f's=json.loads(p.read_text());s[\'pm_note\']=\'during push\';p.write_text(json.dumps(s))"\n')
        hook.chmod(0o755)
        self.merge()
        self.assertEqual(self.state().get("pm_note"), "during push")
        self.run_ci(self.sent()["name"])
        out = self.merge()
        self.assertIn("結果を当てた", out.stdout)
        self.assertEqual(self.state().get("pm_note"), "during push")                    # 直す前：台の写し（変える前）の値で消した

    def test_q3b_branch_moved_locally_after_send_is_not_overwritten(self):
        self.on_ci()
        self.auto_human = False                                                          # 段を本線に入れずに置く（段の枝が残る）
        wt = self.new_ticket("K-31")
        self.through_to_merge("K-31", wt)
        self.merge()
        self.run_ci(self.sent()["name"])
        r = subprocess.run(["git", "-C", str(self.repo), "update-ref", "refs/heads/i/PM", "work"], env={**self.env, "TICKET_FLOW_MERGE": "1"})
        self.assertEqual(r.returncode, 0)                                                # 台に出した後に手元で段の枝が動いた
        out = self.merge()
        self.assertIn("結果は当てない（台に出した後に手元でも変わった：枝 i/PM", out.stdout)
        self.assertEqual(self.git(self.repo, "rev-parse", "i/PM"), self.git(self.repo, "rev-parse", "work"))

    def test_q3d_stage_branch_dropped_locally_is_dropped_on_the_place(self):
        # 手元で段の枝を組み直した（stage-reset）：台の置き場に古い段の枝が残ると、台は古い先頭の上に葉を入れ直した（PM14 の 24）
        self.on_ci()
        self.auto_human = False                                                          # 段を本線に入れずに置く（段の枝が残る）
        wt = self.new_ticket("K-33")
        self.through_to_merge("K-33", wt)
        self.merge()
        self.run_ci(self.sent()["name"])
        self.merge()
        self.assertTrue(self.git(self.remote, "for-each-ref", "refs/heads/i/PM"))             # 台の置き場に段の枝がある
        self.flow("stage-reset", "PM", "--why", "試し")
        (self.repo / ".ticket-flow" / queueci.SENT).unlink()                             # 待たずに次の回を出す
        self.merge()
        self.assertFalse(self.git(self.remote, "for-each-ref", "refs/heads/i/PM"))            # 直す前：台の置き場に古い段の枝が残った

    def test_q6_clash_found_on_ci_gets_a_local_desk(self):
        # 台でぶつかった葉の段の側の作業場所は台にしか無い：結果を当てるとき、手元の同じ道に作り直す（直す人は手元で直す）
        self.on_ci()
        self.auto_human = False
        w1, w2 = self.new_ticket("K-61"), self.new_ticket("K-62")
        self.through_to_merge("K-61", w1, "2")
        self.through_to_merge("K-62", w2, "3")
        self.merge()
        self.run_ci(self.sent()["name"])
        out = self.merge()
        self.assertIn("結果を当てた", out.stdout)
        fx = self.state()["tickets"]["K-62"]["fixing"]
        desk = pathlib.Path(fx["desk"])
        self.assertTrue(str(desk.resolve()).startswith(str(self.repo.resolve())))                          # 手元の根の下の道
        self.assertIn("<<<<<<<", (desk / "src/app.py").read_text())                     # ぶつかった形で置いた
        self.assertTrue(fx["prepared"])                                                 # 手元の作業場所で置いた木（直した所の数えの元）

    def test_q8_carry_untracked_tools_and_only_this_place_on_ci(self):
        # 設定の命令が使う版の外の道具（stage.queue_carry）は台へ運ぶ。台の鍵はその置き場にしか届かない：段の CI の置き場もそこだけ
        self.on_ci()
        lp = self.repo / ".ticket-flow" / "local.yaml"
        lp.write_text(lp.read_text().replace("queue_workflow: ci/queue.yml", "queue_workflow: ci/queue.yml, queue_carry: ['.ticket-flow/tools/*.sh']"))
        (self.repo / ".ticket-flow" / "tools").mkdir()
        (self.repo / ".ticket-flow" / "tools" / "x.sh").write_text(f"echo {self.repo.resolve()}/run\n")
        wt = self.new_ticket("K-8")
        self.through_to_merge("K-8", wt)
        self.merge()
        name = self.sent()["name"]
        body = self.git(self.remote, "show", f"{name}:.tf-files/.ticket-flow/tools/x.sh")
        self.assertEqual(body, "echo {root}/run")                                       # 手元の根の道は {root}（台で台の根に戻る）
        os.environ["TF_CI_ONLY_REPO"] = "o/only"
        try:
            t = self.ctx().ci_targets
        finally:
            os.environ.pop("TF_CI_ONLY_REPO")
        self.assertEqual([x["repo"] for x in t], ["o/only"])

    def test_q9_lanes_enter_locally_and_queue_workflow_scaffold(self):
        import project_rules  # noqa: PLC0415
        self.on_ci()
        lp = self.repo / ".ticket-flow" / "local.yaml"
        lp.write_text(lp.read_text() + "cut: {lanes: true}\n")
        env = {**self.env, "TICKET_FLOW_MERGE": "1"}
        self.git(self.repo, "branch", "c/S", "work")
        self.git(self.repo, "branch", "c/S-a", "c/S")
        lw = self.tmp / "lane-a"
        self.git(self.repo, "worktree", "add", "-q", str(lw), "c/S-a")
        self.write(lw, {"tickets/K-91.md": "書いた\n"})
        self.git(lw, "add", "-A")
        subprocess.run(["git", "-C", str(lw), "commit", "-qm", "K-91 docs: 書く"], env=env, check=True)
        out = self.merge()
        self.assertIn("係の枝 c/S-a を c/S に入れた", out.stdout)                         # 台を待たずに手元で
        self.assertEqual(self.git(self.repo, "show", "c/S:tickets/K-91.md"), "書いた")
        self.assertIn("台の列の回を出した", out.stdout)
        cfg = {"stage": {"queue_on": "ci", "queue_workflow": "ci/none.yml"}}
        self.assertTrue(project_rules.queue_problems(self.repo, cfg))                       # workflow が無ければ赤
        r = subprocess.run([sys.executable, str(S / "setup.py"), "queue-workflow", "--root", str(self.repo)], cwd=self.repo, env=self.env,
                           capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)                                         # 設定の道（ci/queue.yml）はもう在る：触らない
        self.assertIn("もう在る", r.stdout)
        lp.write_text("stage: {staging: none, pm_stage: PM, queue_on: ci}\n")
        r = subprocess.run([sys.executable, str(S / "setup.py"), "queue-workflow", "--root", str(self.repo)], cwd=self.repo, env=self.env,
                           capture_output=True, text=True)
        self.assertIn("雛形を置いた", r.stdout)
        self.assertTrue((self.repo / ".ticket-flow" / "ci" / "queue.yml").is_file())
        self.assertEqual(project_rules.queue_problems(self.repo, {"stage": {"queue_on": "ci", "queue_workflow": ".ticket-flow/ci/queue.yml"}}), [])

    def ctx(self):
        from common import Ctx  # noqa: PLC0415
        os.environ.pop("GITHUB_ACTIONS", None)
        return Ctx(str(self.repo))

    def state(self) -> dict:
        return json.loads((self.repo / ".ticket-flow" / "state.json").read_text(encoding="utf-8"))

    def test_q4_three_way_merge(self):
        base = {"a": 1, "b": 1, "c": 1, "log": [1], "gone": 1}
        mine = {"a": 2, "b": 1, "c": 1, "log": [1, 2], "gone": 1}
        theirs = {"a": 1, "b": 3, "c": 4, "log": [1, 3], "new": 5}
        got, bad = queueci.merge3(base, mine, theirs)
        self.assertEqual((got, bad), ({"a": 2, "b": 3, "c": 4, "log": [1, 2, 3], "new": 5}, []))   # 台が消した物は消す
        _got, bad = queueci.merge3({"x": 1}, {"x": 2}, {"x": 3})
        self.assertEqual(bad, ["/x"])

    def test_q5_queue_commands_are_not_local_heavy_when_the_queue_runs_on_ci(self):
        import project_rules  # noqa: PLC0415
        cfg = {"local_heavy": [r"\bbig fetch\b", r"\bheavytool build\b"], "catch_up": {"regen": "big fetch && make gen"},
               "stage": {"entry_check": "heavytool build", "copy_cmd": "true"}}
        self.assertEqual(len(project_rules.heavy_problems(cfg)), 2)                     # 手元で列を回すなら赤（2 つの言語の形）
        self.assertEqual(project_rules.heavy_problems({**cfg, "stage": {**cfg["stage"], "queue_on": "ci"}}), [])


class QueueOnCiIsDecided(unittest.TestCase):
    def test_q7_queue_on_local_or_missing_stops_unless_switched_off_with_an_answer(self):
        # R-251：列が手元で回る形は機械が止める（設定が無い・ci でない値）。外すなら答えの番号つき（setup.py check も同じ表で赤）
        import decided  # noqa: PLC0415
        from common import FlowError  # noqa: PLC0415

        class C:
            def __init__(self, cfg):
                self.cfg = cfg
        for cfg in ({}, {"stage": {"queue_on": "local"}}, {"stage": {"queue_on": "yes"}}):
            with self.assertRaises(FlowError) as e:
                decided.need(C(cfg), "R-251")
            self.assertIn("stage.queue_on", str(e.exception))
        self.assertTrue(decided.need(C({"stage": {"queue_on": "ci"}}), "R-251"))
        self.assertFalse(decided.need(C({"rules_off": {"R-251": "answer=0123456789ab 台が無い"}}), "R-251"))


def load_tests(loader, _tests, _pattern):   # 土台の試験は流し直さない（この形の試験だけ）
    return unittest.TestSuite([*(QueueCI(n) for n in loader.getTestCaseNames(QueueCI) if n.startswith("test_q")),
                               *(QueueOnCiIsDecided(n) for n in loader.getTestCaseNames(QueueOnCiIsDecided))])


if __name__ == "__main__":
    unittest.main()
