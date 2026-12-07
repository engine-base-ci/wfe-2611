"""PM の進め方を止めるフック（hooks/pm_guard.py・R-194・R-171・R-087・R-214・R-222・R-223・R-224）"""
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import time
import unittest

HOOK = pathlib.Path(__file__).resolve().parents[1] / "hooks" / "pm_guard.py"


class PmGuard(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp(prefix="tf-pm-"))
        subprocess.run(["git", "init", "-q", str(self.tmp)], check=True)
        (self.tmp / "ticket-flow.yaml").write_text("mainline: main\npm: {agents_max: 2}\n")
        self.env = {**os.environ, "TF_PM_STATE": str(self.tmp / "st")}
        self.tr = self.tmp / "t.jsonl"
        self.usage(10)
        self.beats()

    def beats(self, **kw):
        """後ろの物（queue・wait）と lane の印（scripts/pmcall.py#def beat）。kw で名前ごとに上書き（None は消す）"""
        d = self.tmp / ".ticket-flow" / "alive"
        d.mkdir(parents=True, exist_ok=True)
        for name in ("queue", "wait", "lane"):
            x = kw.get(name, {"pid": os.getpid(), "at": time.time(), "ended": name == "lane"})
            (d / f"{name}.json").unlink(missing_ok=True) if x is None else (d / f"{name}.json").write_text(json.dumps(x))

    def usage(self, pct: int):
        self.tr.write_text(json.dumps({"type": "assistant", "message": {"usage": {"input_tokens": 0, "cache_read_input_tokens": pct * 10000,
                                                                                    "cache_creation_input_tokens": 0}}}) + "\n")

    def hook(self, ev: dict):
        ev = {"session_id": "s1", "cwd": str(self.tmp), "transcript_path": str(self.tr), "hook_event_name": "PreToolUse", **ev}
        return subprocess.run([sys.executable, str(HOOK)], input=json.dumps(ev), capture_output=True, text=True, env=self.env)

    def agent(self, prompt="カードの本文", **kw):
        return self.hook({"tool_name": "Agent", "tool_input": {"prompt": prompt, **kw}})

    def test_agents_cap_and_stop_frees_a_slot(self):
        self.assertEqual(self.agent().returncode, 0)
        self.assertEqual(self.agent().returncode, 0)
        r = self.agent()
        self.assertEqual(r.returncode, 2)
        self.assertIn("同時の担当が 2", r.stderr)
        self.assertEqual(self.hook({"hook_event_name": "SubagentStop", "last_assistant_message": "終わった：out/a.md"}).stdout, "")
        self.assertEqual(self.agent().returncode, 0)

    def test_rule_docs_context_model_worker_and_fixer(self):
        self.assertIn("決まりの文書（HANDOFF.md）", self.agent("先に .ticket-flow/HANDOFF.md を読む").stderr)
        self.assertIn("Opus", self.agent(model="sonnet").stderr)
        self.assertIn("担当は自分では", self.hook({"tool_name": "Agent", "agent_id": "x1", "tool_input": {"prompt": "p"}}).stderr)
        r = self.agent("ticket-flow の直し手。名前 rf1・枝 c/S・受け持ち K-1 K-2。読むのは")
        self.assertIn("直し手 1 人に葉を 2 本", r.stderr)
        self.assertEqual(self.agent("ticket-flow の直し手。名前 rf1・枝 c/S・受け持ち K-1。読むのは").returncode, 0)
        self.usage(61)   # 上限は 60%（2026-12-04 代表：40% から 60% に）
        self.assertIn("HANDOFF.md の一番上を書き直して交代", self.agent().stderr)

    def test_hand_written_card_and_fixer_after_confirm(self):
        """R-260：roles.md に無い札は赤。R-261：確認の報告がある葉に直し手を起こし直すと赤（切る段は 1 往復）"""
        r = self.agent("ticket-flow の確認の担当（精査の担当の続き）。受け持ち K-1。読むのは")
        self.assertEqual(r.returncode, 2)
        self.assertIn("roles.md に無いカード", r.stderr)
        self.assertEqual(self.agent("ticket-flow の精査の担当。名前 r1・受け持ち K-1。読むだけ").returncode, 0)
        fixer = "ticket-flow の直し手。名前 rf1・自分の係の枝 c/v-rf1・受け持ち K-1。読むのは"
        self.assertEqual(self.agent(fixer).returncode, 0)          # 精査の後の 1 回目の直しは通る
        rev = self.tmp / ".ticket-flow" / "out" / "v1" / "review"
        rev.mkdir(parents=True)
        (rev / "K-1-R.md").write_text("判定: 差し戻し\n")
        self.hook({"hook_event_name": "SubagentStop", "last_assistant_message": "終わった：out/a.md"})
        self.assertEqual(self.agent(fixer).returncode, 0)          # 精査の報告だけなら通る
        (rev / "K-0-K-1-R2.md").write_text("判定: 差し戻し\n")
        self.hook({"hook_event_name": "SubagentStop", "last_assistant_message": "終わった：out/a.md"})
        r = self.agent(fixer)
        self.assertEqual(r.returncode, 2)
        self.assertIn("確認の残りは直し手に戻さず PM が直す", r.stderr)
        self.assertEqual(self.agent(fixer.replace("K-1。", "K-11。")).returncode, 0)   # 番号の頭が同じ別の葉は通る

    def test_report_one_line_send_and_squeeze(self):
        out = json.loads(self.hook({"hook_event_name": "SubagentStop", "last_assistant_message": "a\nb"}).stdout)
        self.assertEqual(out["decision"], "block")
        self.assertEqual(self.hook({"hook_event_name": "SubagentStop", "last_assistant_message": "a\nb", "stop_hook_active": True}).stdout, "")
        self.assertEqual(self.hook({"tool_name": "SendMessage", "tool_input": {"to": "a1b2c3d4-ee", "message": "次"}}).returncode, 2)
        self.assertEqual(self.hook({"tool_name": "SendMessage", "tool_input": {"to": "local_3cb0", "message": "x"}}).returncode, 0)
        w = lambda fp, t: self.hook({"tool_name": "Write", "tool_input": {"file_path": str(self.tmp / fp), "content": t}})  # noqa: E731
        self.assertEqual(w(".github/workflows/x.yml", "strategy:\n  max-parallel: 4\n").returncode, 2)
        self.assertIn("決まりに無い絞り", w(".ticket-flow/HANDOFF.md", "赤は全部 1 人にまとめて出す").stderr)
        self.assertEqual(w(".ticket-flow/HANDOFF.md", "1 人にまとめない・葉ごとに同時").returncode, 0)
        self.assertIn("流れを止めない", w(".ticket-flow/HANDOFF.md", "段 v1.0.4 はスキルの直し待ちで置く").stderr)   # R-006
        self.assertIn("流れを止めない", w(".ticket-flow/local.yaml", "stage: {hold: [v1.0.4]}   # スキルが入るまで止める").stderr)
        self.assertEqual(w(".ticket-flow/HANDOFF.md", "スキルができるまで流れを止めない（PM が手で補う）").returncode, 0)

    def test_waiting_for_decider_needs_a_question(self):
        # R-233：返事に答え待ちを書いたのに同じ回に問い合わせが無ければ止める（寝る・席を外すと言った後は止めない・R-190）
        def turn(user: str, tools: list[str]):
            lines = [{"type": "user", "message": {"content": user}}]
            lines += [{"type": "assistant", "message": {"content": [{"type": "tool_use", "name": n, "input": {}}]}} for n in tools]
            self.tr.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in lines))
        stop = lambda msg: self.hook({"hook_event_name": "Stop", "last_assistant_message": msg})  # noqa: E731
        turn("進めて", ["Bash"])
        self.assertEqual(stop("K-1451 は決める人の答え待ち").stdout.strip(), "")          # 担当を起こしたことの無いセッション（説明の字では止めない）
        self.agent()
        turn("進めて", ["Bash"])
        self.assertIn("問い合わせ", json.loads(stop("K-1451 は決める人の答え待ち").stdout)["reason"])
        self.assertEqual(stop("K-1451 を直した").stdout.strip(), "")
        turn("進めて", ["AskUserQuestion"])
        self.assertEqual(stop("K-1451 は決める人の答え待ち").stdout.strip(), "")
        turn("今から寝るので進めておいて", ["Bash"])
        self.assertEqual(stop("K-1451 は決める人の答え待ち（文で聞いた）").stdout.strip(), "")

    def test_idle_work_keeps_pm_going(self):
        # R-242：始められるのに誰も動いていない仕事があり、担当の上限に空きがあれば PM を止まらせない（担当を起こしたことの無いセッションは止めない）
        st = self.tmp / ".ticket-flow" / "state.json"
        st.parent.mkdir(parents=True, exist_ok=True)
        st.write_text(json.dumps({"queue": ["K-57", "K-263"], "start_fail": {"K-263": {"why": "止めた"}}, "tickets": {"K-1": {"stage": "build", "history": []}, "K-2": {"stage": "verify", "history": []},
                                                            "K-3": {"stage": "build", "making": "m1", "history": []}}}))
        self.tr.write_text(json.dumps({"type": "user", "message": {"content": "進めて"}}) + "\n")
        stop = lambda: self.hook({"hook_event_name": "Stop", "last_assistant_message": "区切り"})  # noqa: E731
        self.assertEqual(stop().stdout.strip(), "")                                       # 担当を起こしたことの無いセッション
        self.agent()                                                                      # PM が担当を 1 人起こした（上限 2）
        why = json.loads(stop().stdout)["reason"]
        self.assertIn("作る人がいない葉 1 本", why)
        self.assertIn("K-1", why)
        self.assertNotIn("K-3", why)
        self.assertIn("レビューの人がいない実装済みの葉 1 本", why)
        self.assertNotIn("列にあって", why)                                                # 今の版の切る段に無い葉・止めた葉（start_fail）は数えない
        self.assertNotIn("記録待ち", why)
        self.usage(70)                                                                    # 文脈が上限を超えて担当を起こせない PM（R-222）
        why = json.loads(stop().stdout)["reason"]
        self.assertIn("次の PM に替わって", why)
        self.assertEqual(stop().stdout.strip(), "")                                       # 交代の知らせは 1 回だけ（毎ターン止めない）
        self.usage(10)
        self.agent()                                                                      # 上限まで起こしたら止まってよい
        self.assertEqual(stop().stdout.strip(), "")

    def test_hand_dispatch_to_ci_is_stopped(self):
        # R-245：手の台本で CI の台へ直に出さない（gh workflow run・CI の置き場の remote への push・それを含む台本）
        (self.tmp / "ticket-flow.yaml").write_text("mainline: main\nremote: origin\nci: {targets: [{name: big, remote: ci, repo: o/b, capacity: 4}]}\n")
        (self.tmp / "tools").mkdir()
        (self.tmp / "tools" / "range_ci.sh").write_text("#!/bin/sh\ngit push ci HEAD:refs/heads/cc/x\n")
        bash = lambda cmd: self.hook({"tool_name": "Bash", "tool_input": {"command": cmd}})  # noqa: E731
        self.assertEqual(bash("gh workflow run cutcheck.yml -f ids=K-1").returncode, 2)
        self.assertIn("R-245", bash("bash tools/range_ci.sh").stderr)
        self.assertEqual(bash("git push origin t/K-1").returncode, 0)
        self.assertEqual(bash("python3 ~/.claude/skills/ticket-flow/scripts/flow.py cut-review K-1 --cut c/v --check --wait").returncode, 0)

    def test_heavy_check_on_this_machine_is_stopped(self):
        # R-250：PM・担当はこの台で重い確かめを流さない。見るのは流す命令の頭だけ（heredoc・echo・クォートの字・書くだけの命令は見ない）。
        # 台本を流すなら、その中で重い命令を流していれば止める。道具の名前は作り物（試験に本物の道具の名前を書かない・R-253）
        (self.tmp / "ticket-flow.yaml").write_text("mainline: main\nlocal_heavy: ['\\bheavytool\\b', 'big\\s+fetch', 'gen_all']\n")
        (self.tmp / "tools").mkdir()
        (self.tmp / "tools" / "round.sh").write_text("#!/bin/sh\nset -e\nFOO=1 big fetch --frozen\n")
        (self.tmp / "tools" / "light.sh").write_text("#!/bin/sh\necho 'big fetch は流さない'\n")
        (self.tmp / "tools" / "run.py").write_text("import subprocess\nsubprocess.run('heavytool -p .', shell=True)\n")
        bash = lambda cmd: self.hook({"tool_name": "Bash", "tool_input": {"command": cmd}})  # noqa: E731
        for cmd in ("npx heavytool --noEmit", "ls && big fetch", "bash -c 'big fetch'", "python3 scripts/gen_all.py",
                    "bash tools/round.sh", "./tools/round.sh", "python3 tools/run.py"):
            r = bash(cmd)
            self.assertEqual(r.returncode, 2, cmd)
            self.assertIn("R-250", r.stderr)
        self.assertIn("tools/round.sh の中", bash("bash tools/round.sh").stderr)
        for cmd in ("git status", 'echo "heavytool"', 'git commit -m "big fetch を外す"', "grep heavytool notes.md",
                    "cat <<'EOF' > notes.md\nbig fetch\nheavytool\nEOF", "bash tools/light.sh"):
            self.assertEqual(bash(cmd).returncode, 0, cmd)

    def test_pm_does_not_write_the_skill_body(self):
        # R-006：PM のセッション（担当を起こしたことのあるセッション）はスキルの本体に書かない。写しと PM でないセッションは通す
        skill = HOOK.parents[1]
        edit = lambda fp, **kw: self.hook({"tool_name": "Edit", "tool_input": {"file_path": fp, "old_string": "a", "new_string": "b"}, **kw})  # noqa: E731
        bash = lambda cmd: self.hook({"tool_name": "Bash", "tool_input": {"command": cmd}})  # noqa: E731
        self.assertEqual(edit(str(skill / "scripts" / "flow.py")).returncode, 0)         # 担当を起こしたことの無いセッション
        self.agent()
        r = edit(str(skill / "scripts" / "flow.py"))
        self.assertEqual(r.returncode, 2)
        self.assertIn("スキルの本体", r.stderr)
        self.assertIn("R-006", r.stderr)
        self.assertEqual(edit(str(skill / "scripts" / "flow.py"), agent_id="x1").returncode, 0)   # 担当（PM でない）
        self.assertEqual(edit(str(self.tmp / "copy" / "scripts" / "flow.py")).returncode, 0)    # 写し
        for cmd in (f"cd {skill} && sed -i '' 's/a/b/' scripts/flow.py", f"cp /tmp/x.py {skill}/scripts/x.py",
                    f"echo x >> {skill}/SKILL.md", f"python3 - <<'EOF' > {skill}/hooks/y.py\nEOF"):
            self.assertEqual(bash(cmd).returncode, 2, cmd)
        for cmd in (f"rsync -a {skill}/ {self.tmp}/copy/", f"python3 {skill}/scripts/flow.py lane > {self.tmp}/o.txt 2>&1",
                    f"cd {skill} && python3 scripts/flow.py lane", f"cp {skill}/SKILL.md {self.tmp}/s.md"):
            self.assertEqual(bash(cmd).returncode, 0, cmd)

    def test_stop_needs_queue_wait_and_lane(self):
        # R-067：merge.py --queue のくり返しと --stage の無い flow.py wait を後ろで動かす。R-066：この回の報告の前に flow.py lane
        stop = lambda **kw: self.hook({"hook_event_name": "Stop", "last_assistant_message": "区切り", **kw})  # noqa: E731
        self.beats(queue=None, wait=None, lane=None)
        self.assertEqual(stop().stdout.strip(), "")                                       # 担当を起こしたことの無いセッション
        self.hook({"hook_event_name": "SubagentStop", "last_assistant_message": "終わった"})
        self.assertEqual(stop().stdout.strip(), "")                                       # 担当の終わりの知らせだけでは PM に数えない
        self.agent()
        why = json.loads(stop().stdout)["reason"]
        for s in ("merge.py --queue", "flow.py wait", "flow.py lane"):
            self.assertIn(s, why)
        self.assertIn("flow.py lane", json.loads(stop(stop_hook_active=True).stdout)["reason"])   # 2 回目でも止める
        old = time.time() - 3600
        self.beats(queue={"pid": 999999, "at": old, "ended": False}, wait={"pid": os.getpid(), "at": old, "ended": True})
        why = json.loads(stop().stdout)["reason"]
        self.assertIn("merge.py --queue", why)                                            # 落ちた・古い印は数えない
        self.assertIn("flow.py wait", why)                                                # 終わった wait は数えない
        self.beats(queue={"pid": 999999, "at": time.time() - 300, "ended": True})          # くり返しの間（ci.watch_min の 2 回分）の内
        self.assertEqual(stop().stdout.strip(), "")
        now = time.time()
        self.tr.write_text(json.dumps({"type": "user", "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(now + 5)),
                                       "message": {"content": "進めて"}}) + "\n")
        self.assertIn("この回の flow.py lane", json.loads(stop().stdout)["reason"])         # lane が今の回より前
        self.beats(lane={"pid": 1, "at": now + 10, "ended": True})
        self.assertEqual(stop().stdout.strip(), "")

    def test_marks_from_wait_queue_and_lane(self):
        # 印を書くのは --stage の無い wait・--stage・--show の無い merge.py --queue・flow.py lane
        sys.path.insert(0, str(HOOK.parents[1] / "scripts"))
        import pmcall  # noqa: PLC0415
        from common import Ctx  # noqa: PLC0415
        self.beats(queue=None, wait=None, lane=None)
        c = Ctx(str(self.tmp))
        d = self.tmp / ".ticket-flow" / "alive"
        pmcall.wait(c, 0.05, "v1")
        self.assertFalse((d / "wait.json").exists())
        pmcall.wait(c, 0.05)
        self.assertTrue(json.loads((d / "wait.json").read_text())["ended"])
        self.assertFalse(pmcall.alive(c, "wait", 0))
        scripts = HOOK.parents[1] / "scripts"
        subprocess.run([sys.executable, str(scripts / "merge.py"), "--queue", "--show"], cwd=self.tmp, capture_output=True)
        self.assertFalse((d / "queue.json").exists())
        subprocess.run([sys.executable, str(scripts / "merge.py"), "--queue"], cwd=self.tmp, capture_output=True)
        self.assertTrue(pmcall.alive(c, "queue", 60))
        subprocess.run([sys.executable, str(scripts / "flow.py"), "lane"], cwd=self.tmp, capture_output=True)
        self.assertTrue(pmcall.alive(c, "lane", 60))

    def test_outside_ticket_flow_does_nothing(self):
        r = subprocess.run([sys.executable, str(HOOK)], input=json.dumps({"cwd": "/", "tool_name": "Agent", "tool_input": {"prompt": "CLAUDE.md"}}),
                           capture_output=True, text=True, env=self.env)
        self.assertEqual(r.returncode, 0)


class SearchEre(unittest.TestCase):
    """```search の grep -E に GNU だけの \\w・\\b を書かせない（R-107・Mac の git grep -E は黙って 0 件）"""
    def test_gnu_only_escapes_in_ere_are_red(self):
        sys.path.insert(0, str(HOOK.parents[1] / "scripts"))
        import ticket_rules  # noqa: PLC0415
        md = "```search\ngit grep -nE '\\bfoo\\w+' -- src → 3 件\ngit grep -nE '[[:alnum:]_]+' → 1 件\n```\n"
        out = ticket_rules.search_static(md)
        self.assertEqual(len(out), 1)
        self.assertIn("[[:alnum:]_]", out[0])


if __name__ == "__main__":
    unittest.main()
