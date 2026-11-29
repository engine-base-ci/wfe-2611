#!/usr/bin/env python3
"""K-1361 の試験：切る段の記録の前に、そのチケットについて「段の全部の CI でしか見ていなかった頭の欄と字の検査」を流す。

  python3 scripts/ci/k1361_cut_head_test.py      行 ID は K1361-CH-NNN（11_tickets/K-1361.md の行の表と 1 対 1）

  python3 scripts/ci/cut_check.py head --ticket <ID> --files <運ぶ物…>     4 つを流し、赤があれば全部を 1 回で出して 1 で終わる
  python3 scripts/ci/cut_check.py scope --ticket <ID> --files <運ぶ物…>    head を先に流し、緑のときだけ今までの範囲の JSON を出す
                                                                           （--no-head で head を流さない）

  ① G68（canvas_field_gate.py --no-base）の赤のうち、そのチケットの番号を名乗る物
  ② K107-CS-032・K248-G57-002 と同じ確かめ（apps・packages の .ts・.tsx・.mjs が読む印を持つのに範囲の地図に無い）をそのチケットの物だけに
  ③ KC5（coverage_gate）と同じ確かめ（screens・apis・choke_points が実在する）をそのチケットだけに
  ④ tests: のうち字の検査（scripts/ci/k*_test.py と、DB を使わない apps|packages/*/test/**/k*.test.ts）を切る段の木で流し、
     作る人が直す道の無い赤（読めない・無いモジュール・changes: のどれも読まないのに赤）を止める。changes: を読む試験の赤は実装待ちと数える

作りものの木は tempfile の中に作る。git には GIT_ で始まる環境の値を除いて渡す。vitest の回は部品が要るので、モジュールを読んで
subprocess.run と install_deps を差し替えて確かめる。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import json
import os
import pathlib
import subprocess
import sys
import tempfile
import textwrap
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[2]
TOOL = ROOT / "scripts" / "ci" / "cut_check.py"
sys.path.insert(0, str(ROOT / "scripts" / "ci"))

GATE_OK = 'print("canvas_field_gate：OK（チケット 1 枚）")\n'


def clean_env(extra: dict | None = None) -> dict:
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_") and k != "KANAME_CUT_HEAD"}
    env.update(extra or {})
    return env


def gate_stub(lines: list[str], code: int, argv_to: str | None = None) -> str:
    """作りものの canvas_field_gate.py：決めた行を出して決めた数で終わる（argv_to があれば引数をそこに書く）"""
    src = "import sys, json\n"
    if argv_to:
        src += f"open({argv_to!r}, 'w').write(json.dumps(sys.argv[1:]))\n"
    for ln in lines:
        src += f"print({ln!r})\n"
    src += f"sys.exit({code})\n"
    return src


class Tree:
    def __init__(self, d: str) -> None:
        self.root = pathlib.Path(d)
        subprocess.run(["git", "init", "-q"], cwd=self.root, check=True, env=clean_env())
        self.write("scripts/ci/canvas_field_gate.py", GATE_OK)
        self.write("scripts/ci/ci_scope.json", json.dumps({
            "db": {"markers": ["from\\s+['\"]pg['\"]", "\\bDATABASE_URL\\b"]}, "data_links": [], "reads_ok": {}}))
        self.write("scripts/ci/ci_scope.d/_base.json", json.dumps({"data_links": [], "reads_ok": {}}))
        self.write("05_flow/flow.json", json.dumps({"screens": [{"id": "S-1", "release": "v1"}, {"id": "S-2", "release": "v2"}]}))
        self.write("08_api/endpoints.json", json.dumps({"endpoints": [{"operation_id": "getThing", "method": "GET", "path": "/x"}]}))

    def write(self, rel: str, text: str) -> pathlib.Path:
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
        return p

    def ticket(self, tid: str = "K-9", **head: object) -> None:
        h = {"id": tid, "title": "作りもの", "stage": "未着手", "screens": [], "apis": [], "choke_points": [],
             "tests": [], "carry": [], "changes": []}
        h.update(head)
        lines = [f"{k}: [{', '.join(v)}]" if isinstance(v, list) else f"{k}: {v}" for k, v in h.items()]
        self.write(f"11_tickets/{tid}.md", "---\n" + "\n".join(lines) + "\n---\n## 何が起きたか\n\n作りもの\n")

    def head(self, *files: str, tid: str = "K-9", env: dict | None = None) -> subprocess.CompletedProcess:
        return subprocess.run([sys.executable, str(TOOL), "head", "--ticket", tid, "--files", *files], cwd=self.root,
                              capture_output=True, text=True, timeout=300, env=clean_env(env))


def out(r: subprocess.CompletedProcess) -> str:
    return r.stdout + r.stderr


PY_PASS = "import unittest\nclass T(unittest.TestCase):\n    def test_a(self):\n        self.assertTrue(True)\nunittest.main()\n"


def py_fail(note: str = "") -> str:
    return f"# {note}\nimport unittest\nclass T(unittest.TestCase):\n    def test_a(self):\n        self.assertTrue(False)\nunittest.main()\n"


class Canvas(unittest.TestCase):
    def test_K1361_CH_001_own_canvas_red(self) -> None:
        """① G68 の赤のうち、このチケットの番号を名乗る行があれば 1 で終わり、その行を出す"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.ticket()
            t.write("scripts/ci/canvas_field_gate.py", gate_stub(
                ["canvas_field_gate：赤 1 件（D-143.5・画面のチケットは正の組を書く）",
                 "  - K-9：canvas_none なのに changes に画面のコード（apps/web/features/F1/x.tsx）"], 1))
            r = t.head()
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn("K-9：canvas_none なのに changes に画面のコード", r.stdout)
            self.assertIn("G68", r.stdout)
            self.assertNotIn("Traceback", out(r))

    def test_K1361_CH_002_other_ticket_canvas_red(self) -> None:
        """① ほかのチケット（K-90・K-19・台帳の K-91）の赤だけなら、この葉の物ではないので 0（番号の境で K-9 と取り違えない）"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.ticket()
            t.write("scripts/ci/canvas_field_gate.py", gate_stub(
                ["canvas_field_gate：赤 3 件（D-143.5・画面のチケットは正の組を書く）",
                 "  - K-90：canvas_none なのに changes に画面のコード（apps/web/app/a.tsx）",
                 "  - K-19：正のモックが無い",
                 "  - 台帳の K-91 は canvas を書いた：台帳から消す"], 1))
            r = t.head()
            self.assertEqual(r.returncode, 0, out(r))
            self.assertNotIn("G68", r.stdout)

    def test_K1361_CH_003_canvas_unreadable(self) -> None:
        """① G68 が頭の行（「  - 」の行）を出さずに赤で終わった（読めない・形が違う）なら、判じられないので 1"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.ticket()
            t.write("scripts/ci/canvas_field_gate.py", gate_stub(["canvas_field_gate：赤 — 04_design/fidelity.json が読めない"], 1))
            r = t.head()
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn("04_design/fidelity.json が読めない", r.stdout)
            self.assertNotIn("Traceback", out(r))

    def test_K1361_CH_004_canvas_args_and_missing(self) -> None:
        """① G68 は木の根で --root <木> --no-base を付けて流す。台本が無ければ 1（黙って見ずに緑にしない）"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.ticket()
            argv = str(t.root / "argv.json")
            t.write("scripts/ci/canvas_field_gate.py", gate_stub(["canvas_field_gate：OK"], 0, argv_to=argv))
            r = t.head()
            self.assertEqual(r.returncode, 0, out(r))
            got = json.loads(pathlib.Path(argv).read_text(encoding="utf-8"))
            self.assertIn("--no-base", got)
            self.assertEqual(pathlib.Path(got[got.index("--root") + 1]).resolve(), t.root.resolve())
            (t.root / "scripts/ci/canvas_field_gate.py").unlink()
            r = t.head()
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn("canvas_field_gate.py が無い", r.stdout)


class ScopeMap(unittest.TestCase):
    READER = 'import { readFileSync } from "node:fs";\nreadFileSync("x");\n'

    def test_K1361_CH_005_unregistered_reader(self) -> None:
        """② tests: の apps の試験が読む印を持つのに範囲の地図に無いと 1。番号・ファイル・置き場 ci_scope.d/K-9.json・K107-CS-032 を出す"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write("apps/api/test/k9-read.test.ts", self.READER)
            t.ticket(tests=["apps/api/test/k9-read.test.ts"])
            r = t.head("apps/api/test/k9-read.test.ts", env={"KANAME_CUT_HEAD": "1"})
            self.assertEqual(r.returncode, 1, out(r))
            for w in ("apps/api/test/k9-read.test.ts", "scripts/ci/ci_scope.d/K-9.json", "K107-CS-032"):
                self.assertIn(w, r.stdout)

    def test_K1361_CH_006_registered_reader(self) -> None:
        """② 範囲の地図に載っていれば 0：ci_scope.d/K-9.json の data_links の tests・readers・reads_ok、または ci_scope.json の reads_ok"""
        f = "apps/api/test/k9-read.test.ts"
        ways = [
            ("scripts/ci/ci_scope.d/K-9.json", {"data_links": [{"paths": ["x"], "tests": [f]}], "reads_ok": {}}),
            ("scripts/ci/ci_scope.d/K-9.json", {"data_links": [{"paths": ["x"], "readers": [f]}], "reads_ok": {}}),
            ("scripts/ci/ci_scope.d/K-9.json", {"data_links": [], "reads_ok": {f: "x を読む"}}),
            ("scripts/ci/ci_scope.json", {"db": {"markers": []}, "data_links": [], "reads_ok": {f: "x を読む"}}),
        ]
        for rel, body in ways:
            with self.subTest(rel=rel, body=body), tempfile.TemporaryDirectory() as d:
                t = Tree(d)
                t.write(f, self.READER)
                t.write(rel, json.dumps(body))
                t.ticket(tests=[f])
                r = t.head(f, env={"KANAME_CUT_HEAD": "1"})
                self.assertEqual(r.returncode, 0, out(r))

    def test_K1361_CH_007_what_is_counted(self) -> None:
        """② 数えない物：読む印の無いファイル・apps と packages の外（scripts/ci の .mjs）・.py・まだ無い物は 0。
        --files（changes:）の apps の物も数える（apps/web/lib の未登録の読み手は 1）"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write("apps/api/test/k9-plain.test.ts", "export const a = 1;\n")
            t.write("scripts/ci/k9-tool.mjs", self.READER)
            t.write("apps/api/src/k9.py", "open('x').read()\n")
            files = ["apps/api/test/k9-plain.test.ts", "scripts/ci/k9-tool.mjs", "apps/api/src/k9.py", "apps/web/lib/not-yet.ts"]
            t.ticket(tests=["apps/api/test/k9-plain.test.ts"], changes=files[1:])
            r = t.head(*files, env={"KANAME_CUT_HEAD": "1"})
            self.assertEqual(r.returncode, 0, out(r))
            t.write("apps/web/lib/reader.ts", self.READER)
            t.ticket(changes=["apps/web/lib/reader.ts"])
            r = t.head("apps/web/lib/reader.ts", env={"KANAME_CUT_HEAD": "1"})
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn("apps/web/lib/reader.ts", r.stdout)

    def test_K1361_CH_008_scope_map_unreadable(self) -> None:
        """② 範囲の地図が無い・壊れているなら、そのファイルの名前を出して 1（Traceback で落ちない）"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.ticket()
            (t.root / "scripts/ci/ci_scope.json").unlink()
            r = t.head()
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn("scripts/ci/ci_scope.json", r.stdout)
            self.assertNotIn("Traceback", out(r))
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.ticket()
            t.write("scripts/ci/ci_scope.d/K-3.json", "{ 壊れた")
            r = t.head()
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn("scripts/ci/ci_scope.d/K-3.json", r.stdout)
            self.assertNotIn("Traceback", out(r))


class Exists(unittest.TestCase):
    def test_K1361_CH_009_screens(self) -> None:
        """③ screens は flow.json の release v1 の画面だけ。無い画面（S-9）・v2 の画面（S-2）は「K-9:<画面>」と KC5 を出して 1"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.ticket(screens=["S-1"])
            self.assertEqual(t.head().returncode, 0)
            for s in ("S-9", "S-2"):
                t.ticket(screens=["S-1", s])
                r = t.head()
                self.assertEqual(r.returncode, 1, out(r))
                self.assertIn(f"K-9:{s}", r.stdout)
                self.assertIn("KC5", r.stdout)

    def test_K1361_CH_010_choke_points(self) -> None:
        """③ choke_points は C1〜C8 だけ。C9 は「K-9:C9」で 1"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.ticket(choke_points=["C1", "C8"])
            self.assertEqual(t.head().returncode, 0)
            t.ticket(choke_points=["C1", "C9"])
            r = t.head()
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn("K-9:C9", r.stdout)

    def test_K1361_CH_011_apis(self) -> None:
        """③ apis は endpoints.json の operation_id か、このチケットが運ぶ物（changes:・carry:・tests:）の在るファイルに字で在る口。
        どちらにも無ければ「K-9:<口>」で 1。運ばないファイルに字が在っても数えない"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.ticket(apis=["getThing"])
            self.assertEqual(t.head().returncode, 0)
            t.ticket(apis=["getThing", "postNew"])
            r = t.head()
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn("K-9:postNew", r.stdout)
            t.write("05_flow/screen_api.d/K-9.py", 'OPS = [{"operation_id": "postNew"}]\n')
            r = t.head()
            self.assertEqual(r.returncode, 1, out(r))
            t.ticket(apis=["getThing", "postNew"], changes=["05_flow/screen_api.d/K-9.py"])
            r = t.head("05_flow/screen_api.d/K-9.py")
            self.assertEqual(r.returncode, 0, out(r))

    def test_K1361_CH_012_flow_or_endpoints_missing(self) -> None:
        """③ flow.json・endpoints.json が無ければ、その名前を出して 1（Traceback で落ちない）"""
        for rel in ("05_flow/flow.json", "08_api/endpoints.json"):
            with self.subTest(rel=rel), tempfile.TemporaryDirectory() as d:
                t = Tree(d)
                t.ticket()
                (t.root / rel).unlink()
                r = t.head()
                self.assertEqual(r.returncode, 1, out(r))
                self.assertIn(rel, r.stdout)
                self.assertNotIn("Traceback", out(r))


class PyText(unittest.TestCase):
    T = "scripts/ci/k9_x_test.py"

    def test_K1361_CH_013_green(self) -> None:
        """④ tests: の scripts/ci/k*_test.py が緑なら 0"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write(self.T, PY_PASS)
            t.ticket(tests=[self.T])
            r = t.head(self.T)
            self.assertEqual(r.returncode, 0, out(r))

    def test_K1361_CH_014_red_waiting_for_impl(self) -> None:
        """④ 赤でも、試験が changes: の物（まだ無い scripts/ci/new_gate.py）を字で読むなら実装待ちと数えて 0。
        標準エラーに「実装待ち」とその試験の名前を出す（黙って外さない）"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write(self.T, py_fail("scripts/ci/new_gate.py を子プロセスで流す"))
            t.ticket(tests=[self.T], changes=["scripts/ci/new_gate.py"])
            r = t.head(self.T, "scripts/ci/new_gate.py")
            self.assertEqual(r.returncode, 0, out(r))
            self.assertIn("実装待ち", r.stderr)
            self.assertIn(self.T, r.stderr)

    def test_K1361_CH_015_red_no_way_to_fix(self) -> None:
        """④ 赤で、changes: のどの物も読まない（changes: が範囲の地図だけ）なら、作る人は試験を変えられず直す道が無いので 1。
        「直す道が無い」と試験の名前を出す"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write(self.T, py_fail("apps/web/tests の字を数える"))
            t.ticket(tests=[self.T], changes=["scripts/ci/ci_scope.d/K-9.json"])
            r = t.head(self.T, "scripts/ci/ci_scope.d/K-9.json")
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn("直す道が無い", r.stdout)
            self.assertIn(self.T, r.stdout)

    def test_K1361_CH_016_import_error(self) -> None:
        """④ 無いモジュールの import：名前が changes: の .py の名前（new_gate）なら実装待ちで 0、
        changes: に無い名前（other_mod）なら 1 でその名前を出す"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write(self.T, "import sys\nsys.path.insert(0, 'scripts/ci')\nimport new_gate\n")
            t.ticket(tests=[self.T], changes=["scripts/ci/new_gate.py"])
            r = t.head(self.T, "scripts/ci/new_gate.py")
            self.assertEqual(r.returncode, 0, out(r))
            t.write(self.T, "# scripts/ci/new_gate.py\nimport other_mod\n")
            r = t.head(self.T, "scripts/ci/new_gate.py")
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn("other_mod", r.stdout)

    def test_K1361_CH_017_syntax_error(self) -> None:
        """④ 試験のファイルそのものが読めない（SyntaxError）なら、changes: の物を字で読んでいても 1（試験は作る段で変えられない）"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write(self.T, "# scripts/ci/new_gate.py\ndef broken(:\n    pass\n")
            t.ticket(tests=[self.T], changes=["scripts/ci/new_gate.py"])
            r = t.head(self.T, "scripts/ci/new_gate.py")
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn(self.T, r.stdout)
            self.assertIn("読めない", r.stdout)

    def test_K1361_CH_018_which_python_files(self) -> None:
        """④ 流すのは tests: のうち scripts/ci/k*_test.py だけ。scripts/tickets の物・k で始まらない物・carry: の物は赤でも流さず 0"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            for f in ("scripts/tickets/k9_test.py", "scripts/ci/helper_test.py", "scripts/ci/k8_carry_test.py"):
                t.write(f, py_fail())
            t.ticket(tests=["scripts/tickets/k9_test.py", "scripts/ci/helper_test.py"], carry=["scripts/ci/k8_carry_test.py"])
            r = t.head("scripts/tickets/k9_test.py", "scripts/ci/helper_test.py", "scripts/ci/k8_carry_test.py")
            self.assertEqual(r.returncode, 0, out(r))

    def test_K1361_CH_019_child_env(self) -> None:
        """④ 試験は木の根で、環境の CI=1 と KANAME_CUT_HEAD=1 を付けて流す（入れ子の回で ④ をもう一度流さないため）"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            seen = t.root / "seen.json"
            t.write(self.T, textwrap.dedent(f"""\
                import json, os
                json.dump({{"ci": os.environ.get("CI"), "head": os.environ.get("KANAME_CUT_HEAD"), "cwd": os.getcwd()}},
                          open({str(seen)!r}, "w"))
                """))
            t.ticket(tests=[self.T])
            r = t.head(self.T)
            self.assertEqual(r.returncode, 0, out(r))
            got = json.loads(seen.read_text(encoding="utf-8"))
            self.assertEqual(got["ci"], "1")
            self.assertEqual(got["head"], "1")
            self.assertEqual(pathlib.Path(got["cwd"]).resolve(), t.root.resolve())

    def test_K1361_CH_020_nested_run(self) -> None:
        """④ KANAME_CUT_HEAD=1 の回（入れ子）は ④ を流さず、そう標準エラーに出す。①〜③ は流す（G68 の赤は 1）"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write(self.T, py_fail())
            t.ticket(tests=[self.T])
            r = t.head(self.T, env={"KANAME_CUT_HEAD": "1"})
            self.assertEqual(r.returncode, 0, out(r))
            self.assertIn("入れ子", r.stderr)
            t.write("scripts/ci/canvas_field_gate.py", gate_stub(["  - K-9：正のモックが無い"], 1))
            r = t.head(self.T, env={"KANAME_CUT_HEAD": "1"})
            self.assertEqual(r.returncode, 1, out(r))


class Vitest(unittest.TestCase):
    def setUp(self) -> None:
        import cut_check  # noqa: PLC0415
        self.cc = cut_check

    def test_K1361_CH_021_which_vitest_files(self) -> None:
        """④ text_tests(根, tests) は（python の並び, vitest の並び）。vitest は apps|packages の test/ の k*.test.ts で DB の印
        （ci_scope.json の db.markers）を持たない物だけ。画面の試験（.spec.ts）・k で始まらない物・無い物は入れない"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write("apps/api/test/k9-a.test.ts", "export {};\n")
            t.write("apps/api/test/k9-db.test.ts", 'import pg from "pg";\n')
            t.write("apps/web/tests/k/k9.spec.ts", "export {};\n")
            t.write("apps/api/test/x9.test.ts", "export {};\n")
            t.write("packages/auth/test/k9-b.test.ts", "export {};\n")
            t.write("scripts/ci/k9_x_test.py", PY_PASS)
            tests = ["apps/api/test/k9-a.test.ts", "apps/api/test/k9-db.test.ts", "apps/web/tests/k/k9.spec.ts",
                     "apps/api/test/x9.test.ts", "packages/auth/test/k9-b.test.ts", "scripts/ci/k9_x_test.py",
                     "apps/api/test/k9-none.test.ts"]
            py, vt = self.cc.text_tests(t.root, tests)
            self.assertEqual(py, ["scripts/ci/k9_x_test.py"])
            self.assertEqual(vt, ["apps/api/test/k9-a.test.ts", "packages/auth/test/k9-b.test.ts"])

    def _fake_run(self, calls: list, junit: str | None):
        def run(argv, **kw):
            calls.append((list(argv), kw))
            if junit is not None:
                o = next(a for a in argv if str(a).startswith("--outputFile="))
                pathlib.Path(o.split("=", 1)[1]).write_text(junit, encoding="utf-8")
            return subprocess.CompletedProcess(argv, 1 if junit and "<failure" in junit else 0, "", "")
        return run

    def test_K1361_CH_022_vitest_command(self) -> None:
        """④ run_vitest(根, 並び, changes) は部品を入れてから、根で pnpm exec vitest run --reporter=junit --outputFile=… <並び> を
        CI=1・KANAME_CUT_HEAD=1 で 1 回流す（--testTimeout で上限を変えない）。全部緑なら []"""
        files = ["apps/api/test/k9-a.test.ts"]
        junit = '<testsuites><testsuite name="apps/api/test/k9-a.test.ts" tests="1" failures="0">' \
                '<testcase classname="apps/api/test/k9-a.test.ts" name="K9-A-001 a"/></testsuite></testsuites>'
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write(files[0], "export {};\n")
            calls: list = []
            with mock.patch.object(self.cc, "install_deps", lambda root: None), \
                    mock.patch.object(self.cc.subprocess, "run", self._fake_run(calls, junit)):
                got = self.cc.run_vitest(t.root, files, [])
            self.assertEqual(got, [])
            vit = [c for c in calls if "vitest" in c[0]]
            self.assertEqual(len(vit), 1)
            argv, kw = vit[0]
            self.assertEqual(argv[:4], ["pnpm", "exec", "vitest", "run"])
            self.assertIn("--reporter=junit", argv)
            self.assertTrue(any(str(a).startswith("--outputFile=") for a in argv))
            self.assertEqual(argv[-1], files[0])
            self.assertFalse(any("testTimeout" in str(a) for a in argv))
            self.assertEqual(pathlib.Path(kw["cwd"]).resolve(), t.root.resolve())
            self.assertEqual(kw["env"]["CI"], "1")
            self.assertEqual(kw["env"]["KANAME_CUT_HEAD"], "1")

    def test_K1361_CH_023_vitest_judge(self) -> None:
        """④ vitest の記録の判じ方：changes: を字で読む試験の赤（A）・changes: の物を指す読み込みの失敗（C）は実装待ちで数えない。
        changes: を読まない赤（B）・Transform failed / SyntaxError（D）・記録に出ない試験（E）は、ファイルの名前つきで止める"""
        f = {k: f"apps/api/test/k9-{k.lower()}.test.ts" for k in "ABCDE"}
        junit = "<testsuites>" + "".join(
            f'<testsuite name="{f[k]}" tests="1" failures="1"><testcase classname="{f[k]}" name="r">'
            f'<failure message="{msg}">{msg}</failure></testcase></testsuite>'
            for k, msg in (("A", "expected 1 to be 0"), ("B", "expected 1 to be 0"),
                           ("C", "Failed to load url ../src/new-thing.ts (resolved id: ../src/new-thing.ts)"),
                           ("D", "Transform failed with 1 error: SyntaxError: Unexpected token"))) + "</testsuites>"
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write(f["A"], 'import { x } from "../src/new-thing";\n')
            t.write(f["B"], 'import { readFileSync } from "node:fs";\n')
            t.write(f["C"], 'import { y } from "../src/new-thing";\n')
            t.write(f["D"], "export {};\n")
            t.write(f["E"], "export {};\n")
            calls: list = []
            with mock.patch.object(self.cc, "install_deps", lambda root: None), \
                    mock.patch.object(self.cc.subprocess, "run", self._fake_run(calls, junit)):
                got = self.cc.run_vitest(t.root, list(f.values()), ["apps/api/src/new-thing.ts"])
            text = "\n".join(got)
            for k in "BDE":
                self.assertIn(f[k], text)
            for k in "AC":
                self.assertNotIn(f[k], text)

    def test_K1361_CH_024_vitest_no_record_or_install(self) -> None:
        """④ vitest が記録を出さない・部品を入れられない（install_deps が SystemExit）なら、落ちずに問題の 1 行を返す"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write("apps/api/test/k9-a.test.ts", "export {};\n")
            with mock.patch.object(self.cc, "install_deps", lambda root: None), \
                    mock.patch.object(self.cc.subprocess, "run", self._fake_run([], None)):
                got = self.cc.run_vitest(t.root, ["apps/api/test/k9-a.test.ts"], [])
            self.assertEqual(len(got), 1)
            self.assertIn("記録", got[0])

            def boom(root):
                raise SystemExit("★ 部品を入れられない（pnpm install が 1）")
            with mock.patch.object(self.cc, "install_deps", boom):
                got = self.cc.run_vitest(t.root, ["apps/api/test/k9-a.test.ts"], [])
            self.assertEqual(len(got), 1)
            self.assertIn("部品を入れられない", got[0])


class Whole(unittest.TestCase):
    def test_K1361_CH_025_ticket_missing_or_merged(self) -> None:
        """チケットの md が無ければ「11_tickets に無い」で 1。取り込み済み（確認中・完了）なら見ずに 0 で、そう標準エラーに出す"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            r = t.head()
            self.assertEqual(r.returncode, 1, out(r))
            self.assertIn("11_tickets に無い", r.stdout)
            t.write("scripts/ci/canvas_field_gate.py", gate_stub(["  - K-9：正のモックが無い"], 1))
            for st in ("確認中", "完了"):
                t.ticket(stage=st, screens=["S-9"])
                r = t.head()
                self.assertEqual(r.returncode, 0, out(r))
                self.assertIn("取り込み済み", r.stderr)

    def test_K1361_CH_026_all_at_once(self) -> None:
        """①〜④ が全部赤なら、1 回で全部を出す（G68・K107-CS-032・KC5・字の検査の 4 つの見出しが出る）"""
        with tempfile.TemporaryDirectory() as d:
            t = Tree(d)
            t.write("scripts/ci/canvas_field_gate.py", gate_stub(["  - K-9：正のモックが無い"], 1))
            t.write("apps/api/test/k9-read.test.ts", ScopeMap.READER)
            t.write("scripts/ci/k9_x_test.py", py_fail())
            t.ticket(screens=["S-9"], tests=["apps/api/test/k9-read.test.ts", "scripts/ci/k9_x_test.py"])
            r = t.head("apps/api/test/k9-read.test.ts", "scripts/ci/k9_x_test.py")
            self.assertEqual(r.returncode, 1, out(r))
            for w in ("G68", "K107-CS-032", "KC5", "字の検査"):
                self.assertIn(w, r.stdout)

    def test_K1361_CH_027_scope_runs_head(self) -> None:
        """scope は head を先に流す：md の無い番号なら範囲の JSON を出さずに 1。--no-head なら今までどおり JSON を出して 0"""
        def scope(*extra: str) -> subprocess.CompletedProcess:
            return subprocess.run([sys.executable, str(TOOL), "scope", *extra, "--ticket", "K-9999999", "--files", "scripts/ci/cut_check.py"],
                                  cwd=ROOT, capture_output=True, text=True, timeout=300, env=clean_env())
        r = scope()
        self.assertEqual(r.returncode, 1, out(r))
        self.assertIn("11_tickets に無い", r.stdout)
        self.assertNotIn("{", r.stdout)
        r = scope("--no-head")
        self.assertEqual(r.returncode, 0, out(r))
        self.assertIn("ci", json.loads(r.stdout)["ci_wide"])

    def test_K1361_CH_028_wiring(self) -> None:
        """結線：ticket-flow.yaml の cut.scope_cmd が cut_check.py scope を流し --no-head を付けない（切る段の検査を外す道を作らない）。
        G65 の置き場 scripts/ci/g65.d/K-1361.txt がこの試験の 1 行"""
        cfg = (ROOT / "ticket-flow.yaml").read_text(encoding="utf-8")
        scope_lines = [ln for ln in cfg.splitlines() if ln.strip().startswith("scope_cmd:")]
        self.assertEqual(len(scope_lines), 1, scope_lines)
        self.assertIn("scripts/ci/cut_check.py scope", scope_lines[0])
        self.assertNotIn("--no-head", cfg)
        self.assertEqual((ROOT / "scripts/ci/g65.d/K-1361.txt").read_text(encoding="utf-8"),
                         "python3 scripts/ci/k1361_cut_head_test.py\n")


if __name__ == "__main__":
    unittest.main(verbosity=2)
