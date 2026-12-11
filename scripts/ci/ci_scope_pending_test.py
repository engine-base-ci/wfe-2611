#!/usr/bin/env python3
"""束の CI（scope=stage）と全部の回（scope=full）で、同じ版のまだ入っていない束のチケットの試験を外す（scripts/ci/ci_scope_pending.py）の試験。

  python3 scripts/ci/ci_scope_pending_test.py     全部の行（行 ID は PEND-NNN）

  起き：v1.0.5 の束 1 の PR #32 で、束 2・3・4 のチケット（K-1520〜K-1540）の試験まで流れて必ず赤になった
  （切る段で版の全部の試験が r/<版> に入るので、まだ実装の無い束の試験が束 1 の木にある）。代表の答え：直す（2026-12-09）。
  外す試験＝チケットの目録 11_tickets/tickets.json の tests: のうち、持ち主のチケットが
    ① 入力 leaves に無く ② milestone が leaves のチケットと同じ版で
    ③ 先頭の履歴に、そのチケットの番号を件名に含む束の合わせのコミット（件名が「<版>-<数> feat: 束」で始まる）が無い物。
  外した試験はどの組（unit・web・spec の .py）にも出さない。中間・統合の試験やほかの選び方より先に外す。版の PR（leaves が版の全部）は外さない。
  作りものの git の写し・決まり・部品は scripts/ci/ci_scope_test.py のものを使う。vitest の辿り（list_tests）は差し替える。
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest
import unittest.mock

import yaml

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
import ci_scope  # noqa: E402
import ci_scope_pending  # noqa: E402
import gate_cmds  # noqa: E402
import gate_pending  # noqa: E402
import spec_run  # noqa: E402
import web_pull  # noqa: E402
import web_run  # noqa: E402
from ci_scope_test import RULES, Base, git, ticket, write  # noqa: E402

VER = "v1.0.5"
LEAF_TEST = "apps/x/test/main.test.ts"                 # 葉 K-1 の試験
PEND_UNIT = "apps/w/test/page.test.ts"                 # まだ入っていない K-2 の単体の試験
PEND_WEB = "apps/web/tests/k/k2.spec.ts"               # K-2 の画面の試験
PEND_PY = "scripts/ci/k2_x_test.py"                    # K-2 の .py の試験
MERGED_TEST = "packages/b/test/b.test.ts"              # 束が入った K-3 の試験
OTHER_VER_TEST = "apps/x/test/plan.test.ts"            # 別の版 K-4 の試験
NOT_BUNDLE_TEST = "apps/w/test/flow.test.ts"           # 件名に番号があるが束の合わせでない K-5 の試験
PREFIX_TEST = "apps/x/test/k6.test.ts"                 # 束の件名に K-60 だけがある K-6 の試験


def entry(tid: str, milestone: str, tests: list[str]) -> dict:
    return {"id": tid, "title": "試し", "kind": "タスク", "milestone": milestone, "tests": tests}


CATALOG = [
    entry("K-1", VER, [LEAF_TEST]),
    entry("K-2", VER, [PEND_UNIT, PEND_WEB, PEND_PY, LEAF_TEST]),   # 葉の試験を一緒に持つ：葉が持つ試験は外さない
    entry("K-3", VER, [MERGED_TEST]),
    entry("K-4", "v1.0.4", [OTHER_VER_TEST]),
    entry("K-5", VER, [NOT_BUNDLE_TEST]),
    entry("K-6", VER, [PREFIX_TEST]),
    entry("K-60", VER, []),
]


class PendingTest(Base):
    def setUp(self) -> None:
        super().setUp()
        d = self.r.dir
        for f in (PEND_WEB, PREFIX_TEST):
            write(d, f, "// 試し\n")
        write(d, PEND_PY, "print(1)\n")
        write(d, "11_tickets/tickets.json", json.dumps({"tickets": CATALOG}, ensure_ascii=False))
        for t in CATALOG:
            write(d, f"11_tickets/{t['id']}.md", ticket(t["id"], ["x"], [], milestone=t["milestone"], tests="[" + ", ".join(t["tests"]) + "]"))
        self.r.base = self.r.commit("K-0 chore: 版のチケットと試験（切る段）")
        self.r.commit(f"{VER}-2 feat: 束 2 本（K-3, K-60） (#30)")
        self.r.commit("K-5 feat: 番号だけ（束の合わせでない）")
        self.main_base = self.r.base

    def stage(self, leaves: str = "K-1", scope: str = "stage", lt=None) -> dict:
        def default_lt(files: list[str]) -> dict[str, list[str]]:
            m = {"apps/x/src/main.ts": [LEAF_TEST], "apps/w/src/page.ts": [PEND_UNIT],
                 "packages/b/src/index.ts": [MERGED_TEST]}
            return {f: list(m.get(f, [])) for f in files}
        return ci_scope.plan(str(self.r.dir), self.main_base, "HEAD", scope, rules=RULES, tickets_dir=str(self.r.dir / "11_tickets"),
                             list_tests=lt or default_lt, db_tests=lambda: [], leaves=leaves)

    def leaf_commit(self) -> None:
        """葉 K-1：x の main.ts を変える。K-2 の試験も木で変わっている（切る段で版の全部の試験が入った形）"""
        self.r.commit("v1.0.5-1 feat: 束 1 の実装", apps__x__src__main_ts="export const x = 5;\n",
                      **{"apps__w__test__page.test.ts": "// K-2 の新しい行（実装はまだ）\n"})

    # ---------------------------------------------------------------- 分かれ道 ①〜③
    def test_PEND_001_branches(self) -> None:
        got = ci_scope_pending.pending_tests(ci_scope, str(self.r.dir), str(self.r.dir / "11_tickets"), "HEAD", ["K-1"])
        self.assertEqual(got.error, "")
        ex = got.tests
        self.assertEqual(ex[PEND_UNIT], ["K-2"])
        self.assertEqual(ex[PEND_WEB], ["K-2"])
        self.assertEqual(ex[PEND_PY], ["K-2"])
        self.assertNotIn(LEAF_TEST, ex)          # ① leaves にある葉が持つ試験は外さない（ほかの持ち主がまだでも）
        self.assertNotIn(OTHER_VER_TEST, ex)     # ② 別の版のチケットは外さない
        self.assertNotIn(MERGED_TEST, ex)        # ③ 束の合わせのコミットに番号がある：外さない
        self.assertEqual(ex[NOT_BUNDLE_TEST], ["K-5"])   # ③ 件名に番号があっても束の合わせの形でなければ入っていない
        self.assertEqual(ex[PREFIX_TEST], ["K-6"])       # ③ K-60 は K-6 でない（番号は語として比べる）

    def test_PEND_002_version_pr_keeps_all(self) -> None:
        ids = " ".join(t["id"] for t in CATALOG if t["milestone"] == VER)
        got = ci_scope_pending.pending_tests(ci_scope, str(self.r.dir), str(self.r.dir / "11_tickets"), "HEAD", ids.split())
        self.assertEqual(got.tests, {})
        self.leaf_commit()
        p = self.stage(leaves=ids, scope="full")
        self.assertEqual(p["mode"], "full")
        self.assertEqual(p["excluded_tests"], {})
        self.assertEqual(p["coverage_args"], [])                       # 版の PR は今と同じく全部
        self.assertIn(PEND_PY, p["py_tests"])
        self.assertFalse(any(r.startswith("外す試験") for r in p["reasons"]), p["reasons"])

    def test_PEND_003_no_catalog_no_change(self) -> None:
        (self.r.dir / "11_tickets" / "tickets.json").unlink()
        got = ci_scope_pending.pending_tests(ci_scope, str(self.r.dir), str(self.r.dir / "11_tickets"), "HEAD", ["K-1"])
        self.assertEqual((got.tests, got.error), ({}, ""))

    def test_PEND_004_bad_catalog_stops(self) -> None:
        write(self.r.dir, "11_tickets/tickets.json", "{ 壊れた")
        got = ci_scope_pending.pending_tests(ci_scope, str(self.r.dir), str(self.r.dir / "11_tickets"), "HEAD", ["K-1"])
        self.assertIn("tickets.json", got.error)

    # ---------------------------------------------------------------- 束の CI（scope=stage）
    def test_PEND_010_stage_scoped_drops_everywhere(self) -> None:
        self.leaf_commit()
        p = self.stage()
        self.assertEqual(p["mode"], "scoped", p["reasons"])
        self.assertEqual(p["errors"], [])
        self.assertEqual(p["unit_files"], [LEAF_TEST])                 # 木で変わった K-2 の試験は選ばない
        for f in (PEND_UNIT, PEND_WEB, PEND_PY):
            self.assertIn(f, p["excluded_tests"])
            self.assertNotIn(f, p["unit_files"] + p["py_tests"] + p.get("ticket_web_tests", []) + p.get("web_g48", []) + p.get("web_g59", []))
        self.assertEqual(p["full_reasons"], [])                         # 外した .py（scripts/ci）は全部に倒す理由にしない
        self.assertIn(f"外す試験：{PEND_UNIT}（持ち主 K-2・同じ版のまだ入っていない束のチケット）", p["reasons"])
        self.assertEqual(p["unit_shards"], 1)

    def test_PEND_011_integration_and_selection_lose(self) -> None:
        """中間・統合の試験・依存の地図・使い手の辿りで選ばれても外す（外す方が先）"""
        self.leaf_commit()
        p = self.stage(lt=lambda files: {f: [LEAF_TEST, PEND_UNIT, NOT_BUNDLE_TEST] for f in files})
        self.assertEqual(p["unit_files"], [LEAF_TEST])
        write(self.r.dir, "11_tickets/K-9.md", ticket("K-9", ["x"], [], kind="QA", milestone=VER, depends_on="[K-1]", tests=f"[{PEND_UNIT}]"))
        self.r.commit("K-9 test: 中間")
        p = self.stage()
        self.assertNotIn(PEND_UNIT, p["unit_files"])

    def test_PEND_012_scoped_unit_emptied_stops_unit(self) -> None:
        """選んだ試験が外した物だけなら unit の組を流さない（空の一覧の vitest は全部を流してしまう）"""
        self.r.commit("v1.0.5-1 feat: 束 1", apps__w__src__page_ts="export const w = 4;\n")
        p = self.stage(leaves="K-60", lt=lambda files: {f: [PEND_UNIT] for f in files})   # 葉 K-60 は試験を持たない
        self.assertEqual(p["unit_files"], [])
        self.assertFalse(p["jobs"]["unit"])
        self.assertEqual(p["unit_shards"], 0)

    def test_PEND_013_stage_wide_change_stays_scoped_and_excludes(self) -> None:
        """広い変更（lockfile）でも束の範囲の回は全部に倒さない（2026-12-09 PM14 の決め）。まだ入っていない束の試験は選ばない"""
        self.leaf_commit()
        self.r.commit("v1.0.5-1 feat: 広い", pnpm_lock_yaml="lockfileVersion: '9.0'\n# 版\n")
        p = self.stage()
        self.assertEqual(p["mode"], "scoped", p["reasons"])
        self.assertIn(("lockfile", "pnpm-lock.yaml"), p["wide_reasons"])
        self.assertIn(LEAF_TEST, p["unit_files"])
        self.assertNotIn(PEND_UNIT, p["unit_files"])
        self.assertNotIn(NOT_BUNDLE_TEST, p["unit_files"])
        self.assertNotIn(PEND_PY, p["py_tests"])
        self.assertEqual(p["coverage_args"], ["--coverage.enabled=false"])

    # ---------------------------------------------------------------- 全部の回（scope=full・束の一部の leaves）
    def test_PEND_020_full_scope_partial_leaves(self) -> None:
        self.leaf_commit()
        p = self.stage(leaves="K-1", scope="full")
        self.assertEqual(p["mode"], "full")
        self.assertIn(f"--exclude={PEND_UNIT}", p["coverage_args"])
        self.assertEqual(p["py_tests"], [])
        self.assertIn(PEND_PY, p["excluded_tests"])

    def test_PEND_021_unit_argv_carries_exclude(self) -> None:
        argv = ci_scope.unit_argv([], 1, 6, [f"--exclude={PEND_UNIT}"])
        self.assertIn(f"--exclude={PEND_UNIT}", argv)

    # ---------------------------------------------------------------- 画面の組・ほかの一覧（形だけの答えで）
    def test_PEND_030_apply_web_lists(self) -> None:
        p = {"mode": "scoped", "jobs": {"unit": False, "database": False, "web": True}, "unit_files": [], "unit_shards": 0,
             "coverage_args": ["--coverage.enabled=false"], "py_tests": [], "ticket_web_tests": [PEND_WEB, "apps/web/tests/k/k1.spec.ts"],
             "web_g48": [PEND_WEB, "apps/web/tests/k/k1.spec.ts"], "web_g59": [], "web_gates": {"70": [PEND_WEB]}, "reasons": [], "errors": []}
        q = ci_scope_pending.apply(ci_scope, p, {PEND_WEB: ["K-2"]}, RULES)
        self.assertEqual(q["web_g48"], ["apps/web/tests/k/k1.spec.ts"])
        self.assertEqual(q["ticket_web_tests"], ["apps/web/tests/k/k1.spec.ts"])
        self.assertEqual(q["web_gates"], {"70": []})
        self.assertTrue(q["jobs"]["web"])
        p2 = {**p, "web_g48": [PEND_WEB], "ticket_web_tests": [PEND_WEB]}
        q2 = ci_scope_pending.apply(ci_scope, p2, {PEND_WEB: ["K-2"]}, RULES)
        self.assertFalse(q2["jobs"]["web"])                              # 外した物しか無ければ web の組を流さない
        self.assertEqual(p["web_g48"], [PEND_WEB, "apps/web/tests/k/k1.spec.ts"])   # 元の答えは変えない（新しい物を返す）

    # ---------------------------------------------------------------- ログ（1 行ずつ）
    def test_PEND_040_log_lines(self) -> None:
        self.leaf_commit()
        rules = pathlib.Path(tempfile.mkdtemp()) / "rules.json"
        rules.write_text(json.dumps(RULES), encoding="utf-8")
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            ci_scope.main(["--repo", str(self.r.dir), "--base", self.main_base, "--head", "HEAD", "--scope", "stage", "--leaves", "K-1",
                           "--rules", str(rules), "--no-vitest"])
        text = out.getvalue()
        for f, owner in ((PEND_UNIT, "K-2"), (PEND_WEB, "K-2"), (PEND_PY, "K-2"), (NOT_BUNDLE_TEST, "K-5"), (PREFIX_TEST, "K-6")):
            self.assertEqual(sum(1 for ln in text.splitlines() if f"外す試験：{f}（持ち主 {owner}" in ln), 1, text)


    # ---------------------------------------------------------------- まだ入っていないチケットの並び（名指しの試験と画面の照らしを外す元）
    def test_PEND_050_pending_tickets(self) -> None:
        """外す元のチケット＝①②③に当たるチケット全部（試験のファイルを持たない物も）。版の PR は空"""
        got = ci_scope_pending.pending_tests(ci_scope, str(self.r.dir), str(self.r.dir / "11_tickets"), "HEAD", ["K-1"])
        self.assertEqual(list(got.tickets), ["K-2", "K-5", "K-6"])
        ids = [t["id"] for t in CATALOG if t["milestone"] == VER]
        self.assertEqual(list(ci_scope_pending.pending_tests(ci_scope, str(self.r.dir), str(self.r.dir / "11_tickets"), "HEAD", ids).tickets), [])

    def test_PEND_051_plan_and_outputs_carry_pending(self) -> None:
        self.leaf_commit()
        for scope in ("stage", "full"):
            with self.subTest(scope):
                p = self.stage(scope=scope)
                self.assertEqual(p["pending"]["tickets"], ["K-2", "K-5", "K-6"])
                self.assertEqual(p["pending"]["tests"], p["excluded_tests"])
                out = json.loads(ci_scope.outputs(p)["pending"])
                self.assertEqual(out, {"tickets": ["K-2", "K-5", "K-6"], "tests": p["excluded_tests"]})
        ids = " ".join(t["id"] for t in CATALOG if t["milestone"] == VER)
        self.assertEqual(self.stage(leaves=ids, scope="full")["pending"], {"tickets": [], "tests": {}})

    def test_PEND_052_github_output_writes_runner_file(self) -> None:
        """spec の組（G65・G47 の && の並び・分けた組）は同じ組の本線との分かれ目の段が書いたファイルを読む（env を足さない）"""
        self.leaf_commit()
        tmp = pathlib.Path(tempfile.mkdtemp())
        rules = tmp / "rules.json"
        rules.write_text(json.dumps(RULES), encoding="utf-8")
        gh = tmp / "gh_output"
        with unittest.mock.patch.dict(os.environ, {"RUNNER_TEMP": str(tmp)}), contextlib.redirect_stdout(io.StringIO()):
            ci_scope.main(["--repo", str(self.r.dir), "--base", self.main_base, "--head", "HEAD", "--scope", "stage", "--leaves", "K-1",
                           "--rules", str(rules), "--no-vitest", "--github-output", str(gh)])
        got = json.loads((tmp / ci_scope_pending.PENDING_FILE).read_text(encoding="utf-8"))
        self.assertEqual(got["tickets"], ["K-2", "K-5", "K-6"])
        self.assertIn(PEND_PY, got["tests"])
        self.assertIn("pending<<", gh.read_text(encoding="utf-8"))

    # ---------------------------------------------------------------- ③ の「入った」の 2 つ目（PM14 の決め 2026-12-09）
    def test_PEND_080_impl_commit_counts_as_merged(self) -> None:
        """「入った」＝①束の合わせの件名に番号 か ②ci_scope.impl_ids と同じ見方の実装のコミット（件名がその番号で始まり、文書と設定だけでない）。
        起き：K-1541〜K-1546 は本線に「K-1541 merge: 葉の持ち物を段の枝に入れる」の実装が在るのに、束の件名が無く外れた"""
        extra = {"K-7": "apps/x/test/k7.test.ts", "K-8": "apps/x/test/k8.test.ts", "K-9": "apps/x/test/k9.test.ts"}
        cat = CATALOG + [entry(t, VER, [f]) for t, f in extra.items()]
        write(self.r.dir, "11_tickets/tickets.json", json.dumps({"tickets": cat}, ensure_ascii=False))
        for t, f in extra.items():
            write(self.r.dir, f, "// 試し\n")
        self.r.commit("K-0 chore: 版のチケットを足す")
        self.r.commit("K-7 merge: 葉の持ち物を段の枝に入れる", apps__x__src__k7_ts="export const k7 = 1;\n")   # ② 実装：入った
        self.r.commit("K-8 docs: チケットの欄だけ", **{"11_tickets__K-8.md": "---\nid: K-8\n---\n"})          # 文書だけ：入っていない
        self.r.commit("K-1 fix: K-9 の行も直す", apps__x__src__k9_ts="export const k9 = 1;\n")               # 件名の 2 つ目の番号：数えない
        got = ci_scope_pending.pending_tests(ci_scope, str(self.r.dir), str(self.r.dir / "11_tickets"), "HEAD", ["K-1"])
        self.assertEqual(got.error, "")
        self.assertNotIn("K-7", got.tickets)
        self.assertNotIn(extra["K-7"], got.tests)
        self.assertIn("K-8", got.tickets)
        self.assertEqual(got.tests[extra["K-8"]], ["K-8"])
        self.assertIn("K-9", got.tickets)
        self.assertIn("K-5", got.tickets)          # 中身の無い件名だけのコミット（K-5 feat）は今までどおり入っていない
        self.assertNotIn("K-3", got.tickets)       # ① 束の合わせの件名は今までどおり入った

    def test_PEND_082_test_only_fix_is_not_impl(self) -> None:
        """切る段の直し（件名が番号で始まり、試験とチケットだけを変える）は実装に数えない。起き：v1.0.5 束 1 の回 48330669250 で
        「K-1532 fix: k429 の試験の enum…」が実装と数えられ、束 2 の K-1532 の試験 51 本が束 1 で流れて赤"""
        extra = {"K-7": "apps/x/test/k7.test.ts", "K-8": "apps/x/test/k8.test.ts"}
        cat = CATALOG + [entry(t, VER, [f]) for t, f in extra.items()]
        write(self.r.dir, "11_tickets/tickets.json", json.dumps({"tickets": cat}, ensure_ascii=False))
        for t, f in extra.items():
            write(self.r.dir, f, "// 試し\n")
        self.r.commit("K-0 chore: 版のチケットを足す")
        self.r.commit("K-7 fix: 前の試験の数を直す", apps__x__test__old_test_ts="// 直した\n", **{"11_tickets__K-7.md": "---\nid: K-7\n---\n"})
        self.r.commit("K-8 merge: 葉の持ち物", apps__x__src__k8_ts="export const k8 = 1;\n", apps__x__test__k8b_test_ts="// 試し\n")
        got = ci_scope_pending.pending_tests(ci_scope, str(self.r.dir), str(self.r.dir / "11_tickets"), "HEAD", ["K-1"])
        self.assertEqual(got.error, "")
        self.assertIn("K-7", got.tickets)                 # 試験とチケットだけ：入っていない（外す）
        self.assertEqual(got.tests[extra["K-7"]], ["K-7"])
        self.assertNotIn("K-8", got.tickets)              # 実装のファイルがある：入った

    def test_PEND_081_impl_history_unreadable_stops(self) -> None:
        def broken(repo, head, wanted):  # noqa: ANN001
            raise RuntimeError("git log が落ちた")
        with unittest.mock.patch.object(ci_scope, "impl_ids", broken):
            got = ci_scope_pending.pending_tests(ci_scope, str(self.r.dir), str(self.r.dir / "11_tickets"), "HEAD", ["K-1"])
        self.assertIn("履歴が読めない", got.error)
        self.assertEqual(got.tests, {})

    def test_PEND_083_read_file_falls_back_to_env(self) -> None:
        """範囲の段の無い台（web の組）は tf-pending.json が無い：env CI_PENDING を読む（canvas_field_gate などが束の外を外せずに赤にしない）"""
        with tempfile.TemporaryDirectory() as t:
            env = {"RUNNER_TEMP": t, "CI_PENDING": json.dumps({"tickets": ["K-9"], "tests": {}})}
            self.assertEqual(ci_scope_pending.read_file(env), ({"tickets": ["K-9"], "tests": {}}, ""))
            self.assertEqual(ci_scope_pending.read_file({"RUNNER_TEMP": t}), ({"tickets": [], "tests": {}}, ""))
            self.assertIn("JSON でない", ci_scope_pending.read_file({"RUNNER_TEMP": t, "CI_PENDING": "{"})[1])


class PendingRunTest(unittest.TestCase):
    """外す元を、名指しの並び（G65・G47）・分けた組・画面の組（全部の回）・照らし（op_gate）が使う"""

    def setUp(self) -> None:
        self.tmp = pathlib.Path(tempfile.mkdtemp())

    def pending_file(self, tickets: list[str], tests: dict | None = None) -> dict[str, str]:
        (self.tmp / ci_scope_pending.PENDING_FILE).write_text(json.dumps({"tickets": tickets, "tests": tests or {}}), encoding="utf-8")
        return {"RUNNER_TEMP": str(self.tmp)}

    # ---------------------------------------------------------------- G65・G47 の並び（チケットごとの断片）
    def test_PEND_060_script_wraps_ticket_lines(self) -> None:
        d = self.tmp / "g.d"
        d.mkdir()
        (d / "_base.txt").write_text("cmd a\nlast one\n", encoding="utf-8")
        (d / "K-4.txt").write_text("cmd b --x\n", encoding="utf-8")
        self.assertEqual(gate_cmds.commands(d, last="last one"), ["cmd a", "cmd b --x", "last one"])   # 並びの中身は今のまま
        self.assertEqual(gate_cmds.owned(d, last="last one"), [(None, "cmd a"), ("K-4", "cmd b --x"), (None, "last one")])
        self.assertEqual(gate_cmds.script(d, last="last one"),   # 全部流して赤をまとめる形（answer=0e6a38cd9b85）
                         'r=; cmd a || r="$r cmd_a"; python3 scripts/ci/gate_pending.py K-4 cmd b --x || r="$r cmd_b_--x"; last one || r="$r last_one"; '
                         'test -z "$r" || { echo "★ FAIL 赤の命令:$r"; exit 1; }')

    def run_gate(self, argv: list[str], env: dict[str, str], code: int = 0) -> tuple[int, list, str]:
        calls: list = []

        def fake(cmd, **kw):  # noqa: ANN001
            calls.append(list(cmd))
            return subprocess.CompletedProcess(cmd, code)
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            rc = gate_pending.main(argv, env=env, run=fake)
        return rc, calls, out.getvalue()

    def test_PEND_061_gate_pending_runs_or_skips(self) -> None:
        env = self.pending_file(["K-1525"])
        rc, calls, text = self.run_gate(["K-1525", "python3", "scripts/ci/k1525_time_wait_test.py"], env)
        self.assertEqual((rc, calls), (0, []))
        self.assertIn("外す：K-1525", text)
        rc, calls, _ = self.run_gate(["K-1546", "python3", "scripts/ci/k1546_x_test.py"], env, code=3)
        self.assertEqual((rc, calls), (3, [["python3", "scripts/ci/k1546_x_test.py"]]))      # 外さない物はそのまま流し、終わりの番号を返す
        rc, calls, _ = self.run_gate(["K-1525", "true"], {})                                   # ファイルが無い（手元・範囲の段が無い）：流す
        self.assertEqual((rc, calls), (0, [["true"]]))
        (self.tmp / ci_scope_pending.PENDING_FILE).write_text("{ 壊れた", encoding="utf-8")
        rc, calls, text = self.run_gate(["K-1525", "true"], {"RUNNER_TEMP": str(self.tmp)})
        self.assertEqual((rc, calls), (1, []))                                                  # 読めない：黙って流さず・黙って外さず赤
        self.assertIn("★", text)
        for bad in (["K-01", "true"], ["x", "true"], ["K-2"]):
            with self.subTest(bad):
                self.assertEqual(self.run_gate(bad, {})[0], 2)

    def test_PEND_062_split_part_skips_pending(self) -> None:
        d = self.tmp / "g65.d"
        d.mkdir()
        (d / "_base.txt").write_text("python3 a.py\npython3 last.py\n", encoding="utf-8")
        (d / "K-7.txt").write_text("python3 k7.py\n", encoding="utf-8")
        (d / "K-8.txt").write_text("python3 k8.py\n", encoding="utf-8")
        env = self.pending_file(["K-7"])
        calls: list = []

        def fake(cmd, **kw):  # noqa: ANN001
            calls.append(list(cmd))
            return subprocess.CompletedProcess(cmd, 0)
        old = os.getcwd()
        os.chdir(self.tmp)
        try:
            with unittest.mock.patch.object(spec_run.subprocess, "run", fake), unittest.mock.patch.dict(os.environ, env), \
                    contextlib.redirect_stdout(io.StringIO()) as out:
                rc = [spec_run.run_part(f"g65-{i}", 2, d, "python3 last.py") for i in (1, 2)]   # 分けた組は 2 組から
        finally:
            os.chdir(old)
        self.assertEqual(rc, [0, 0])
        self.assertEqual(sorted(calls), [["python3", "a.py"], ["python3", "k8.py"], ["python3", "last.py"]])
        self.assertIn("外す：K-7", out.getvalue())

    def test_PEND_063_workflow_lists_are_wrapped(self) -> None:
        """CI の定義の G65・G47 の並びは、チケットの断片の命令を全部 gate_pending.py に包んで持つ（名指しのまま流さない）"""
        wf = yaml.safe_load((ROOT / ".github/workflows/v3-gate.yml").read_text(encoding="utf-8"))
        for gid, d in (("G65 ", "g65.d"), ("G47 ", "g47.d")):
            run = next(str(s["run"]) for s in wf["jobs"]["spec"]["steps"] if str(s.get("name", "")).startswith(gid))
            for owner, cmd in gate_cmds.owned(ROOT / "scripts/ci" / d):
                if owner:
                    self.assertIn(f"python3 scripts/ci/gate_pending.py {owner} {cmd}", run, f"{d}: {owner}")
            self.assertNotRegex(run, r"(^|&& )python3 scripts/ci/k1525_time_wait_test\.py")

    # ---------------------------------------------------------------- 画面の組（全部の回は e2e:k を丸ごと流していた）
    def web_box(self) -> pathlib.Path:
        web = self.tmp / "apps/web"
        for f in ("tests/k/k1.spec.ts", "tests/k/k2.spec.ts", "tests/k/sub/k3.spec.ts", "tests/k/_lib/util.ts", "tests/features/f.spec.ts",
                  "tests/components.spec.ts", "tests/skeleton/s1.spec.ts", "tests/skeleton/s2.spec.ts"):
            (web / f).parent.mkdir(parents=True, exist_ok=True)
            (web / f).write_text("// 試し\n", encoding="utf-8")
        (web / "package.json").write_text(json.dumps({"scripts": {"e2e:k": "PW_REPORT=pw-reports/k.json playwright test tests/components.spec.ts tests/k tests/features"}}),
                                          encoding="utf-8")
        return self.tmp

    def in_box(self, fn):  # noqa: ANN001
        old = os.getcwd()
        os.chdir(self.web_box())
        try:
            return fn()
        finally:
            os.chdir(old)

    def test_PEND_070_step_args_expand_only_hit_dirs(self) -> None:
        ex = {"apps/web/tests/k/k2.spec.ts": ["K-2"], "apps/web/tests/skeleton/s2.spec.ts": ["K-2"]}
        got = self.in_box(lambda: (web_pull.step_args("g48", True, [], ex), web_pull.step_args("g59", True, [], ex),
                                   web_pull.step_args("g48", True, [], {}), web_pull.step_args("g59", True, [], None)))
        self.assertEqual(got[0], ["tests/components.spec.ts", "tests/k/k1.spec.ts", "tests/k/sub/k3.spec.ts", "tests/features"])
        self.assertEqual(got[1], ["tests/skeleton/s1.spec.ts"])
        self.assertEqual(got[2], ["tests/components.spec.ts", "tests/k", "tests/features"])   # 外す物が無ければ今と同じ
        self.assertEqual(got[3], ["tests/skeleton"])
        self.assertEqual(self.in_box(lambda: web_pull.step_args("g48", False, ["apps/web/tests/k/k1.spec.ts", "apps/web/tests/k/k2.spec.ts"], ex)),
                         ["tests/k/k1.spec.ts"])                                          # 範囲の回の一覧からも外す

    def test_PEND_071_full_commands_and_op_gate_skip(self) -> None:
        pend = {"tickets": ["K-2", "K-5"], "tests": {"apps/web/tests/k/k2.spec.ts": ["K-2"]}}
        g48 = self.in_box(lambda: web_run.commands("g48", True, [], [], pend))
        self.assertEqual(g48[0], ["pnpm", "--filter", "@kaname/web", "exec", "playwright", "test",
                                  "tests/components.spec.ts", "tests/k/k1.spec.ts", "tests/k/sub/k3.spec.ts", "tests/features"])
        self.assertIn("--all", g48[2])
        self.assertEqual([g48[2][i + 1] for i, x in enumerate(g48[2]) if x == "--skip-task"], ["K-2", "K-5"])
        now = self.in_box(lambda: web_run.commands("g48", True, [], [], None))
        self.assertEqual(now[0], ["pnpm", "--filter", "@kaname/web", "e2e:k"])           # 外す物が無ければ今と同じ
        self.assertNotIn("--skip-task", now[2])
        g59 = self.in_box(lambda: web_run.commands("g59", True, [], [], {"tickets": ["K-2"], "tests": {"apps/web/tests/skeleton/s2.spec.ts": ["K-2"]}}))
        self.assertEqual(g59, [["pnpm", "--filter", "@kaname/web", "exec", "playwright", "test", "tests/skeleton/s1.spec.ts"]])
        gate = web_run.gate_commands("70", True, {}, ["apps/web/tests/k/k1.spec.ts", "apps/web/tests/k/k2.spec.ts"], pend)
        self.assertEqual(gate, [["pnpm", "--filter", "@kaname/web", "exec", "playwright", "test", "tests/k/k1.spec.ts"]])
        self.assertEqual(web_run.gate_commands("70", True, {}, ["apps/web/tests/k/k2.spec.ts"], pend), [])

    def test_PEND_072_pending_env(self) -> None:
        self.assertEqual(web_run.pending_env({}), ({"tickets": [], "tests": {}}, ""))
        self.assertEqual(web_run.pending_env({"CI_PENDING": ""}), ({"tickets": [], "tests": {}}, ""))
        got, err = web_run.pending_env({"CI_PENDING": json.dumps({"tickets": ["K-2"], "tests": {"a.spec.ts": ["K-2"]}})})
        self.assertEqual((got, err), ({"tickets": ["K-2"], "tests": {"a.spec.ts": ["K-2"]}}, ""))
        for bad in ("{ 壊れた", "[]", json.dumps({"tickets": "K-2", "tests": {}})):
            with self.subTest(bad):
                self.assertNotEqual(web_run.pending_env({"CI_PENDING": bad})[1], "")

    def test_PEND_073_op_gate_skip_task(self) -> None:
        spec = self.tmp / "spec"
        spec.mkdir()
        head = "| ID | 画面 | テスト観点 | テスト項目 | 前提条件 | 操作手順 | 期待結果 | 結果 | 備考 | タスク | 実行条件 |\n|---|---|---|---|---|---|---|---|---|---|---|\n"
        rows = "".join(f"| {rid} | 画面 | 操作 | 押す | - | 押す | 出る |  |  | {t} | L1 |\n" for rid, t in (("K1-OP-001", "K-1"), ("K2-OP-001", "K-2")))
        (spec / "k.md").write_text(head + rows, encoding="utf-8")
        (self.tmp / "tickets.json").write_text(json.dumps({"tickets": [{"id": "K-1"}, {"id": "K-2"}]}), encoding="utf-8")
        rep = {"suites": [{"title": "k1.spec.ts", "file": "k1.spec.ts", "specs": [{"title": "K1-OP-001 押す", "tests": [{"results": [{"status": "passed"}]}]}], "suites": []}]}
        (self.tmp / "rep.json").write_text(json.dumps(rep), encoding="utf-8")
        args = [sys.executable, str(HERE / "op_gate.py"), "--spec", str(spec), "--tickets", str(self.tmp / "tickets.json"),
                "--report", str(self.tmp / "rep.json"), "--all", "--pending-from-report"]
        red = subprocess.run(args, capture_output=True, text=True, cwd=self.tmp)
        self.assertNotEqual(red.returncode, 0)
        self.assertIn("K2-OP-001", red.stdout + red.stderr)
        green = subprocess.run(args + ["--skip-task", "K-2"], capture_output=True, text=True, cwd=self.tmp)
        self.assertEqual(green.returncode, 0, green.stdout + green.stderr)

    def test_PEND_074_workflow_passes_pending_to_web(self) -> None:
        wf = yaml.safe_load((ROOT / ".github/workflows/v3-gate.yml").read_text(encoding="utf-8"))
        self.assertEqual(wf["jobs"]["static"]["outputs"]["pending"].replace(" ", ""), "${{steps.scope.outputs.pending}}")
        steps = [s for s in wf["jobs"]["web"]["steps"] + wf["jobs"].get("web-report", {}).get("steps", [])
                 if "web_run.py" in str(s.get("run", "")) and "shards" not in str(s.get("run", "")) and "release" not in str(s.get("run", ""))]
        self.assertGreaterEqual(len(steps), 5)   # g48・g59・gate 70・gate 73・g48-report
        for s in steps:
            self.assertEqual(str(s["env"]["CI_PENDING"]).replace(" ", ""), "${{needs.static.outputs.pending}}", s.get("name"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
