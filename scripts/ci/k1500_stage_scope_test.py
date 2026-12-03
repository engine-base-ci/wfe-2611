#!/usr/bin/env python3
"""K-1500 の試験：段の範囲の回（scripts/ci/ci_scope.py の scope=stage・scripts/ci/ci_scope_stage.py と、v3-gate.yml の入力 scope の stage）。

  python3 scripts/ci/k1500_stage_scope_test.py        全部の行（行 ID は K1500-SS-NNN。チケット 11_tickets/K-1500.md の表と 1 対 1）

  作りものの git の写し・決まり・部品（Base・Repo など）は前からの試験 scripts/ci/ci_scope_test.py のものを読み込んで使う。
  vitest で試験を出す所（list_tests）は差し替える（渡したファイルごとの答え）。CI の定義と設定の行は本物のファイルを読む。
"""
from __future__ import annotations

import json
import pathlib
import re
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import ci_scope  # noqa: E402
from ci_scope_test import ROOT, RULES, Base, git, parse_gh_output, ticket, write  # noqa: E402

# 作り手の目録（本物の scripts/ci/generated.json と同じ形）：作り手の台本 05_flow/gen.py・生成物 .github/workflows/gen.yml と 07_qa/out.json
GENERATED = {"generators": [{"name": "試し", "run": "python3 05_flow/gen.py", "outputs": [".github/workflows/gen.yml", "07_qa/out.json"]}]}
STOPPED = {"unit": False, "database": False, "web": False}


class StageScopeTest(Base):
    """K-1500（2026-12-03・代表の決め）：段の CI は範囲の回（段の葉が変えた所に関わる試験だけ）→ 緑なら全部 1 回。
    範囲の回は入力 leaves の葉ごとの tests:・ci_scope.d・changes に関わる試験の和。選べない種類の変更は全部に倒す。葉の一覧が無い・葉の md が無いは止める"""

    LT = {"apps/x/src/main.ts": ["apps/x/test/main.test.ts"], "apps/w/src/page.ts": ["apps/w/test/page.test.ts"],
          "packages/b/src/index.ts": ["packages/b/test/b.test.ts", "apps/w/test/page.test.ts"]}

    def setUp(self) -> None:
        super().setUp()
        write(self.r.dir, "scripts/ci/generated.json", json.dumps(GENERATED))
        write(self.r.dir, "05_flow/gen.py", "print('gen')\n")
        write(self.r.dir, ".github/workflows/gen.yml", "name: gen\n")
        write(self.r.dir, "07_qa/out.json", "{}\n")
        write(self.r.dir, "scripts/ci/tool.py", "print('tool')\n")
        self.r.base = self.r.commit("K-0 chore: 作り手の目録")
        self.calls: list[list[str]] = []

    def go(self, leaves: str | None = "K-1 K-2", lt=None, base: str | None = None) -> dict:
        def default_lt(files: list[str]) -> dict[str, list[str]]:
            self.calls.append(sorted(files))
            return {f: list(self.LT.get(f, [])) for f in files}
        return ci_scope.plan(str(self.r.dir), base or self.r.base, "HEAD", "stage", rules=RULES, tickets_dir=str(self.r.dir / "11_tickets"),
                             list_tests=lt or default_lt, db_tests=lambda: ["packages/a/test/rows.test.ts"], leaves=leaves)

    def leaves_two(self, k1: dict | None = None, k2: dict | None = None) -> None:
        """葉 K-1（x の main.ts を変える・tests: main.test.ts）と葉 K-2（b の index.ts を変える・tests: なし）を別のコミットで"""
        self.r.commit("K-1 feat: x", apps__x__src__main_ts="export const x = 5;\n",
                      **{"11_tickets__K-1.md": ticket("K-1", ["x"], [], **{"tests": "[apps/x/test/main.test.ts]", **(k1 or {})})})
        self.r.commit("K-2 feat: b", packages__b__src__index_ts="export const b = 9;\n",
                      **{"11_tickets__K-2.md": ticket("K-2", ["b"], [], **{"tests": "[]", **(k2 or {})})})

    def assert_stop(self, p: dict, needle: str) -> None:
        self.assertEqual(p["mode"], "scoped", p["reasons"])          # 全部に倒さない
        self.assertTrue(any(needle in e and "全部には倒さず止める" in e for e in p["errors"]), p["errors"])
        self.assertEqual(p["jobs"], STOPPED)
        self.assertEqual(p["unit_shards"], 0)
        self.assertEqual(p["unit_files"], [])

    def assert_full(self, p: dict, kind: str) -> None:
        self.assertEqual(p["mode"], "full", p["reasons"])
        self.assertIn(kind, {c for c, _ in p["full_reasons"]}, p["full_reasons"])
        self.assertEqual(p["jobs"], {"unit": True, "database": True, "web": True})
        self.assertEqual(p["unit_shards"], 6)
        self.assertEqual(p["unit_files"], [])
        self.assertEqual(p["errors"], [])
        self.assertTrue(any(r.startswith("段の範囲の回：全部に倒す") for r in p["reasons"]), p["reasons"])

    def test_K1500_SS_001_union_of_leaves(self) -> None:
        self.leaves_two()
        p = self.go()
        self.assertEqual(p["mode"], "scoped", p["reasons"])
        self.assertEqual(p["errors"], [])
        self.assertEqual(p["mismatches"], [])
        self.assertEqual(p["unit_files"], ["apps/w/test/page.test.ts", "apps/x/test/main.test.ts", "packages/b/test/b.test.ts"])
        self.assertNotIn("apps/x/test/plan.test.ts", p["unit_files"])   # 関わらない所は流さない
        self.assertEqual(p["tickets"], ["K-1", "K-2"])                   # 件名の番号が 2 本でも止めない
        self.assertEqual(p["full_reasons"], [])
        self.assertEqual(p["unit_shards"], 1)
        self.assertEqual(p["coverage_args"], ["--coverage.enabled=false"])
        self.assertFalse(p["db_range"])
        self.assertEqual(p["migration_files"], [])

    def test_K1500_SS_002_leaf_scope_map(self) -> None:
        link = {"data_links": [{"paths": ["07_qa/nothing.json"], "tests": ["apps/x/test/plan.test.ts"]}]}
        self.leaves_two()
        self.r.commit("K-2 chore: 地図", **{"scripts__ci__ci_scope.d__K-2.json": json.dumps(link)})
        p = self.go()
        self.assertEqual(p["mode"], "scoped", p["reasons"])
        self.assertIn("apps/x/test/plan.test.ts", p["unit_files"])       # 葉の ci_scope.d の試験（道が変わっていなくても）
        self.assertEqual(p["full_reasons"], [])                         # 葉の地図は CI の設定に数えない
        self.assertEqual(p["errors"], [])

    def test_K1500_SS_003_leaf_changes(self) -> None:
        self.leaves_two(k1={"changes": "[apps/x/src/main.ts, apps/w/src/page.ts]"})
        p = self.go()
        self.assertEqual(p["mode"], "scoped", p["reasons"])
        self.assertIn("apps/w/src/page.ts", self.calls[0])               # 葉の changes: も使い手の選び方に渡す
        self.assertIn("apps/w/test/page.test.ts", p["unit_files"])

    def test_K1500_SS_004_bad_leaves_stop(self) -> None:
        self.leaves_two()
        for label, leaves, needle in (("空", "", "入力 leaves"), ("無い", None, "入力 leaves"), ("形でない", "K-1 $(x)", "$(x)"),
                                      ("md が無い", "K-1 K-99", "K-99")):
            with self.subTest(label):
                self.assert_stop(self.go(leaves=leaves), needle)

    def test_K1500_SS_005_full_kinds(self) -> None:
        cases = {
            "lockfile": {"pnpm_lock_yaml": "lockfileVersion: '9.0'\n# 版\n"},
            "ci": {".github__workflows__gate.yml": "name: gate\n"},
            "ci-script": {"scripts__ci__tool.py": "print('tool2')\n"},
            "shared": {"packages__a__src__more_ts": "export const m = 1;\n"},
            "design": {"04_design__tokens.json": "{}\n"},
            "design-css": {"apps__x__src__styles__main.css": "a{}\n"},
            "db": {"packages__a__migrations__0002_sql": "select 2;\n"},
            "generator": {"05_flow__gen.py": "print('gen2')\n"},
            "generator-tickets": {"scripts__tickets__build.py": "print(1)\n"},
            "unmapped": {"foo.cfg": "x\n"},
        }
        kinds = {"ci-script": "ci", "design-css": "design", "generator-tickets": "generator"}
        start = git(self.r.dir, "rev-parse", "HEAD")
        for label, files in cases.items():
            with self.subTest(label):
                git(self.r.dir, "reset", "-q", "--hard", start)
                self.leaves_two(k1={"tests": "[apps/x/test/main.test.ts, scripts/ci/x_test.py]"})
                write(self.r.dir, "scripts/ci/x_test.py", "print(1)\n")
                self.r.commit("K-2 feat: 広い", **files)
                p = self.go()
                self.assert_full(p, kinds.get(label, label))
                self.assertEqual(p["py_tests"], ["scripts/ci/x_test.py"])   # 全部の回でも段の葉の .py は照らしに載る（K-1305）
                if label == "db":
                    self.assertEqual(p["migration_files"], ["packages/a/migrations/0002.sql"])

    def test_K1500_SS_006_generated_and_leaf_wiring_not_full(self) -> None:
        self.leaves_two(k1={"tests": "[apps/x/test/main.test.ts, scripts/ci/k1_test.py]"})
        self.r.commit("K-1 chore: 結線", **{".github__workflows__gen.yml": "name: gen2\n", "07_qa__out.json": '{"a": 1}\n',
                                          "scripts__ci__g65.d__K-1.txt": "python3 scripts/ci/k1_test.py\n",
                                          "scripts__ci__k1_test.py": "print(1)\n"})
        p = self.go()
        self.assertEqual(p["mode"], "scoped", p["reasons"])
        self.assertEqual(p["full_reasons"], [])
        self.assertEqual(p["py_tests"], ["scripts/ci/k1_test.py"])
        self.assertEqual(p["errors"], [])
        # 段の葉でない番号の結線は CI の設定：全部に倒す
        self.r.commit("K-2 chore: 他の結線", **{"scripts__ci__g65.d__K-7.txt": "python3 scripts/ci/tool.py\n"})
        self.assert_full(self.go(), "ci")

    def test_K1500_SS_007_unit_selection_by_importers(self) -> None:
        self.leaves_two()
        p = self.go()
        self.assertEqual(self.calls, [["apps/x/src/main.ts", "packages/b/src/index.ts"]])   # 変えたパッケージのファイルだけを vitest に渡す
        self.assertEqual(set(p["changed_packages"]), {"b", "x"})
        self.assertEqual(set(p["affected"]), {"b", "w", "x"})            # 使い手まで（pnpm --filter "...b" と同じ）
        self.assertTrue(p["jobs"]["web"])                                # 使い手 w の組
        # 消したファイル：持ち主と使い手の試験を全部
        self.r.commit("K-2 refactor: 消す", packages__b__src__index_ts=None)
        p2 = self.go()
        for f in ("packages/b/test/b.test.ts", "apps/w/test/page.test.ts", "apps/w/test/flow.test.ts"):
            self.assertIn(f, p2["unit_files"])

    def test_K1500_SS_008_main_output(self) -> None:
        self.leaves_two()
        rules = self.r.dir / "rules.json"
        rules.write_text(json.dumps(RULES), encoding="utf-8")
        for leaves, rc, full in (("K-1 K-2", 0, "false"), ("", 1, "false")):
            with self.subTest(leaves=leaves):
                out = self.r.dir / f"gh_output_{rc}.txt"
                got = ci_scope.main(["--repo", str(self.r.dir), "--base", self.r.base, "--scope", "stage", "--leaves", leaves, "--rules", str(rules),
                                     "--tickets", str(self.r.dir / "11_tickets"), "--no-vitest", "--github-output", str(out)])
                self.assertEqual(got, rc)
                kv = parse_gh_output(out.read_text(encoding="utf-8"))
                self.assertEqual(kv["full"], full)
                self.assertEqual(kv["base"], self.r.base)
                if rc == 0:
                    self.assertIn("apps/x/test/main.test.ts", json.loads(kv["unit_files"]))
                else:
                    self.assertEqual((kv["unit"], kv["database"], kv["web"], kv["unit_shards"]), ("false", "false", "false", "0"))

    def test_K1500_SS_009_workflow_and_config(self) -> None:
        wf = (ROOT / ".github" / "workflows" / "v3-gate.yml").read_text(encoding="utf-8")
        gen = (ROOT / "05_flow" / "build_testplan.py").read_text(encoding="utf-8")
        for text in (wf, gen):
            m = re.search(r"\n      scope:\n        description: \"([^\"]*)\"\n        type: choice\n        options: \[([^\]]*)\]", text)
            self.assertIsNotNone(m)
            self.assertEqual({o.strip() for o in m.group(2).split(",")}, {"ticket", "stage", "full"})
            self.assertIn("stage＝", m.group(1))
        cfg = (ROOT / "ticket-flow.yaml").read_text(encoding="utf-8")
        self.assertRegex(cfg, r"\n  stage_range_scope: stage\n")
        self.assertRegex(cfg, r"\n    leaves: leaves\n")                    # stageq が leaves を渡す名前
        lines = (HERE / "ci_scope_stage.py").read_text(encoding="utf-8").count("\n")
        self.assertLessEqual(lines, 800)

    def test_K1500_SS_010_web_tests_of_leaf(self) -> None:
        write(self.r.dir, "apps/web/tests/k1.spec.ts", "// 画面の試験\n")
        self.leaves_two(k1={"tests": "[apps/x/test/main.test.ts, apps/web/tests/k1.spec.ts]"})
        p = self.go()
        self.assertEqual(p["mode"], "scoped", p["reasons"])
        self.assertTrue(p["jobs"]["web"])
        self.assertIn("apps/web/tests/k1.spec.ts", p["ticket_web_tests"])
        self.assertNotIn("apps/web/tests/k1.spec.ts", p["unit_files"])

    def test_K1500_SS_011_tool_failure_stops(self) -> None:
        self.leaves_two()

        def boom(_files: list[str]) -> dict:
            raise ci_scope.ToolError("vitest_related.mjs が 1 で終わった")
        self.assert_stop(self.go(lt=boom), "tool")

    def test_K1500_SS_012_bad_base_stops(self) -> None:
        self.leaves_two()
        self.assert_stop(self.go(base="0" * 40), "base")

    def test_K1500_SS_013_leaf_tests_glob_without_match(self) -> None:
        self.leaves_two(k2={"tests": "[apps/x/test/nai*.test.ts]"})
        p = self.go()
        self.assertEqual(p["mode"], "scoped", p["reasons"])
        self.assertEqual(p["errors"], [])                                # 止めない：その葉の行だけが照らしで赤（全部の回と同じ）
        self.assertTrue(any("K-2" in r and "nai*.test.ts" in r for r in p["reasons"]), p["reasons"])

    def test_K1500_SS_014_integration_of_leaf(self) -> None:
        self.leaves_two()
        self.r.commit("K-9 test: 中間", **{"11_tickets__K-9.md": ticket("K-9", [], kind="QA", depends_on="[K-1]", tests="[apps/w/test/flow.test.ts]")})
        p = self.go()
        self.assertIn("apps/w/test/flow.test.ts", p["unit_files"])       # 葉で依存がそろう中間・統合の試験
        self.assertIn("K-9", p["integration"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
