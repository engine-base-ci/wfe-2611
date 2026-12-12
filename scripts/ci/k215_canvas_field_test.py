#!/usr/bin/env python3
"""K-215 の試験：画面を作る・変えるチケットに「正のモック（突き合わせの組）」の欄を必須にし、組の持ち主と結ぶ（scripts/ci/canvas_field_gate.py）。

  python3 scripts/ci/k215_canvas_field_test.py      行 ID は K215-CF-NNN（11_tickets/K-215.md の行の表と 1 対 1）

当てるチケット（11_tickets/K-*.md の直下）：stage が「確認中」「完了」（取り込み済み）でなく、子を持たず、
  頭の changes に apps/web/(app|features|components|styles)/ の道があるもの（D-143.5。screens・area では当てない・K-1355）
当てたチケット：
  ・頭の canvas: [<組の id>, …] が 1 つ以上。組は 04_design/fidelity.json に在り、組の owner がこのチケット（状態は組が持つ）
    全部の画面に効くチケット（トークン・土台の部品・速さ）は canvas: [全部の組]（入れた組を全部緑のまま保つ。ほかの id と混ぜない）
  ・逆向き：fidelity.json の組の owner が canvas を持つチケットなら、その canvas に組の id が在る
  ・canvas: [] は正と数えない。canvas_none は読まない（K-1355。読まないことの行は scripts/ci/k1355_canvas_derive_test.py）
  ・今ある当てはまるチケットで canvas の無いものは台帳 scripts/ci/canvas_field_ledger.json に載せて通す。台帳は減らすだけ
作りもののチケットは tempfile の中に作る。git には GIT_ で始まる環境の値を除いて渡す。
"""
from __future__ import annotations

import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

import yaml

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
GATE = HERE / "canvas_field_gate.py"
LEDGER = HERE / "canvas_field_ledger.json"
WORKFLOW = ROOT / ".github" / "workflows" / "v3-gate.yml"
TICKETS = ROOT / "11_tickets"


def clean_env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update({"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.invalid",
                "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.invalid"})
    return env


class Fake:
    def __init__(self) -> None:
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="k215-"))
        self.groups({"g1": "K-9", "g2": "K-9", "g3": "K-8"})
        self.ledger([])

    def write(self, rel: str, text: str) -> None:
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")

    def groups(self, owners: dict[str, str]) -> None:
        self.write("04_design/fidelity.json", json.dumps(
            {"_doc": "試し", "groups": [{"id": g, "owner": o, "enrolled": False} for g, o in owners.items()]}))

    def ticket(self, tid: str, stage: str = "未着手", canvas: str | None = "[g1, g2]", **head: str) -> None:
        fields = {"id": tid, "stage": stage, "screens": "[tickets]", "area": "画面", **head}
        text = "---\n" + "".join(f"{k}: {v}\n" for k, v in fields.items() if v is not None)
        text += (f"canvas: {canvas}\n" if canvas is not None else "") + "---\n\n## 目的\n\n試し\n"
        self.write(f"11_tickets/{tid}.md", text)

    def ledger(self, tickets: list[str]) -> None:
        self.write("scripts/ci/canvas_field_ledger.json",
                   json.dumps({"_doc": "試し", "entries": [{"ticket": t, "reason": "前からあるチケット"} for t in tickets]}, ensure_ascii=False))

    def run(self, *extra: str) -> subprocess.CompletedProcess:
        return subprocess.run([sys.executable, str(GATE), "--root", str(self.root), *extra],
                              capture_output=True, text=True, env=clean_env(), cwd=self.root)

    def git(self, *a: str) -> None:
        subprocess.run(["git", *a], cwd=self.root, env=clean_env(), capture_output=True, text=True, check=True)

    def no_ledger(self) -> None:
        (self.root / "scripts/ci/canvas_field_ledger.json").unlink()

    def close(self) -> None:
        shutil.rmtree(self.root, ignore_errors=True)


def assert_red(tc: unittest.TestCase, r: subprocess.CompletedProcess, *needles: str) -> None:
    """赤は 1 で終わり、出す字が stdout に在り、読み方で落ちた（Traceback）のではないこと"""
    tc.assertEqual(r.returncode, 1, r.stdout + r.stderr)
    tc.assertNotIn("Traceback", r.stderr, r.stderr)
    for n in needles:
        tc.assertIn(n, r.stdout, (n, r.stdout))


def assert_green(tc: unittest.TestCase, r: subprocess.CompletedProcess) -> None:
    tc.assertEqual(r.returncode, 0, r.stdout + r.stderr)


class FieldTest(unittest.TestCase):
    def setUp(self) -> None:
        self.f = Fake()
        self.f.ticket("K-8", canvas="[g3]")

    def tearDown(self) -> None:
        self.f.close()

    def test_K215_CF_001_missing_canvas_is_red_by_any_trigger(self) -> None:
        """K215-CF-001 canvas が無いと 1 で番号を出す。当たるのは changes の apps/web/app・features・components（k・ui・shell）・styles のどれか 1 つ
        （screens・area は当て方にしない・K-1355 で替えた。その緑は K1355-CG-005）。K-9 は組を持たない（逆向きの赤と混ぜない）"""
        self.f.groups({"g3": "K-8"})
        cases = [{"screens": None, "area": "試験", "changes": f"[{d}x.tsx]"}
                 for d in ("apps/web/app/", "apps/web/features/F4/", "apps/web/components/k/", "apps/web/components/ui/",
                           "apps/web/components/shell/", "apps/web/styles/")]
        for head in cases:
            self.f.ticket("K-9", canvas=None, **head)
            with self.subTest(head=head):
                assert_red(self, self.f.run("--no-base"), "K-9")

    def test_K215_CF_002_good_ticket_is_green(self) -> None:
        """K215-CF-002 canvas: [g1, g2]（どちらも在り、持ち主がこのチケット）なら 0"""
        self.f.ticket("K-9")
        assert_green(self, self.f.run("--no-base"))

    def test_K215_CF_003_unknown_group_is_red(self) -> None:
        """K215-CF-003 canvas の組が fidelity.json に無い（絵の名前や無い状態を書いた）と 1 で、その名前を出す"""
        self.f.ticket("K-9", canvas="[g1, g2, Main/存在しない状態]")
        assert_red(self, self.f.run("--no-base"), "Main/存在しない状態", "K-9")

    def test_K215_CF_004_group_of_other_owner_is_red(self) -> None:
        """K215-CF-004 canvas の組の持ち主が別のチケット（g3 の持ち主は K-8）だと 1 で、組の id と持ち主を出す"""
        self.f.ticket("K-9", canvas="[g1, g2, g3]")
        assert_red(self, self.f.run("--no-base"), "g3", "K-8", "K-9")

    def test_K215_CF_005_owned_group_missing_from_canvas_is_red(self) -> None:
        """K215-CF-005 逆向き：持ち主の組（g2）を自分の canvas に書いていないと 1 で、組の id を出す。
        組の持ち主が 11_tickets に無い・取り込み済みでない持ち主に canvas が無い（台帳に載っていても）と 1。取り込み済みの持ち主は見ない"""
        self.f.ticket("K-9", canvas="[g1]")
        assert_red(self, self.f.run("--no-base"), "g2", "K-9")
        self.f.ticket("K-9")
        self.f.groups({"g1": "K-9", "g2": "K-9", "g3": "K-8", "g4": "K-404"})
        assert_red(self, self.f.run("--no-base"), "g4", "K-404")
        self.f.groups({"g1": "K-9", "g2": "K-9", "g3": "K-8", "g5": "K-12"})
        self.f.ticket("K-12", canvas=None)
        self.f.ledger(["K-12"])
        assert_red(self, self.f.run("--no-base"), "g5", "K-12")
        self.f.ticket("K-12", stage="確認中", canvas=None)
        self.f.ledger([])
        assert_green(self, self.f.run("--no-base"))

    def test_K215_CF_006_not_applied(self) -> None:
        """K215-CF-006 確認中・完了のチケット、子を持つ親、当たり方の 3 つのどれにも当たらないチケット
        （changes が scripts・apps/web/tests・apps/web/lib だけ。lib は入れない）は canvas が無くても 0"""
        self.f.ticket("K-9")
        self.f.ticket("K-7", stage="確認中", canvas=None)
        self.f.ticket("K-6", stage="完了", canvas=None)
        self.f.ticket("K-5", canvas=None, changes="[apps/web/features/F4/x.tsx]")   # 子を持つ親：画面のコードがあっても当てない（K-1355）
        self.f.ticket("K-4", canvas="[全部の組]", parent="K-5")
        for tid, path in (("K-3", "scripts/ci/x.py"), ("K-2", "scripts/tickets/x.py"), ("K-1", "apps/web/lib/theme.ts"), ("K-10", "apps/web/tests/features/x.spec.ts")):
            self.f.ticket(tid, canvas=None, screens=None, area="試験", changes=f"[{path}]")
        assert_green(self, self.f.run("--no-base"))

    def test_K215_CF_007_started_ticket_still_checked(self) -> None:
        """K215-CF-007 着手した後（作業中・保留）に canvas を消すと 1 で番号を出す（K-9 は組を持たない・changes に画面のコード）"""
        self.f.groups({"g3": "K-8"})
        for stage in ("作業中", "保留"):
            self.f.ticket("K-9", stage=stage, canvas=None, changes="[apps/web/features/F4/x.tsx]")
            with self.subTest(stage=stage):
                assert_red(self, self.f.run("--no-base"), "K-9")

    def test_K215_CF_008_all_groups(self) -> None:
        """K215-CF-008 canvas: [全部の組] は 0（持ち主の組が無いチケット）。自分が持ち主の組と混ぜると 1 で「全部の組」と番号を出す"""
        self.f.groups({"g3": "K-8"})
        self.f.ticket("K-9", canvas="[全部の組]")
        assert_green(self, self.f.run("--no-base"))
        self.f.groups({"g1": "K-9", "g3": "K-8"})
        self.f.ticket("K-9", canvas="[全部の組, g1]")
        assert_red(self, self.f.run("--no-base"), "全部の組", "K-9")

    def test_K215_CF_013_empty_canvas_is_not_positive(self) -> None:
        """K215-CF-013 canvas: [] は正と数えない（K-1355 で替えた・canvas_none は読まない）：changes が画面の試験だけなら 0。
        changes に画面のコード（apps/web/app|features|components|styles。components は ui・shell も）があれば 1 で番号を出す"""
        tests_only = "[apps/web/tests/features/F5/x.spec.ts]"
        self.f.groups({"g3": "K-8"})
        self.f.ticket("K-9", canvas="[]", screens=None, area="試験", changes=tests_only)
        assert_green(self, self.f.run("--no-base"))
        for code in ("apps/web/features/F5/x.tsx", "apps/web/components/ui/x.tsx", "apps/web/components/shell/x.tsx"):
            self.f.ticket("K-9", canvas="[]", changes=f"[{code}]")
            with self.subTest(code=code):
                assert_red(self, self.f.run("--no-base"), "K-9", code)


class DiffTest(unittest.TestCase):
    def setUp(self) -> None:
        self.f = Fake()
        self.f.groups({})
        self.f.git("init", "-q")
        self.f.ticket("K-9", canvas="[]", screens=None, area="試験", changes="[apps/web/tests/features/F5/x.spec.ts]")
        self.f.write("apps/web/tests/features/F5/x.spec.ts", "// 前\n")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "base")
        self.f.git("tag", "base")

    def tearDown(self) -> None:
        self.f.close()

    def commit(self, rel: str) -> None:
        self.f.write(rel, "// 後\n")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "change")

    def test_K215_CF_015_no_positive_checks_actual_diff(self) -> None:
        """K215-CF-015 --ticket のチケットに正（空でない canvas か mock）が無いとき、分かれ目との実際の差分（git diff <分かれ目>...HEAD の名前）に
        画面のコード（components/ui も）があれば 1 で番号とファイルを出す（K-1355 で canvas_none の時だけから替えた）。画面の試験だけの差分は 0。
        --no-base・--ticket が無い・空（全部の回）は差分を見ない。canvas に組を書いたチケットは差分に画面のコードがあっても 0"""
        self.commit("apps/web/tests/features/F5/x.spec.ts")
        assert_green(self, self.f.run("--ledger-base-ref", "base", "--ticket", "K-9"))
        self.commit("apps/web/components/ui/x.tsx")
        assert_red(self, self.f.run("--ledger-base-ref", "base", "--ticket", "K-9"), "K-9", "apps/web/components/ui/x.tsx")
        assert_green(self, self.f.run("--ledger-base-ref", "base"))
        assert_green(self, self.f.run("--ledger-base-ref", "base", "--ticket", ""))
        assert_green(self, self.f.run("--no-base", "--ticket", "K-9"))
        self.f.groups({"g1": "K-8"})
        self.f.ticket("K-8", canvas="[g1]", changes="[apps/web/components/ui/x.tsx]")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "owner")
        assert_green(self, self.f.run("--ledger-base-ref", "base", "--ticket", "K-8"))


GEN_YAML = ("changes_ignore:\n  - \"apps/web/app/icon.svg\"\n"
            "generators:\n  list:\n    - {name: kit, cmd: \"python3 gen.py\", outputs: [apps/web/components/k/shapes.generated.ts, \"apps/web/styles/kit-*.css\"]}\n")


class GeneratedTest(unittest.TestCase):
    """生成物（ticket-flow.yaml の changes_ignore と generators の outputs）は画面のコードに数えない。頭の changes も --ticket の差分も同じ 1 つの判じ方"""
    def setUp(self) -> None:
        self.f = Fake()
        self.f.groups({})
        self.f.write("ticket-flow.yaml", GEN_YAML)
        self.f.git("init", "-q")
        self.f.ticket("K-9", canvas=None, screens=None, area="試験",
                      changes="[apps/web/app/icon.svg, apps/web/components/k/shapes.generated.ts, apps/web/styles/kit-a.css, gen.py]")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "base")
        self.f.git("tag", "base")

    def tearDown(self) -> None:
        self.f.close()

    def change(self, rel: str) -> None:
        self.f.write(rel, "// 後\n")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "change")

    def test_K215_CF_016_generated_only_under_web_is_not_screen(self) -> None:
        """K215-CF-016 画面の置き場の下に生成物（changes_ignore・generators の outputs・glob の型も）だけを持つ葉は、頭の changes でも
        --ticket の差分でも当たらず 0"""
        assert_green(self, self.f.run("--no-base"))
        for rel in ("apps/web/app/icon.svg", "apps/web/components/k/shapes.generated.ts", "apps/web/styles/kit-a.css"):
            self.change(rel)
        assert_green(self, self.f.run("--ledger-base-ref", "base", "--ticket", "K-9"))

    def test_K215_CF_017_screen_code_beside_generated_is_still_red(self) -> None:
        """K215-CF-017 生成物と並べて画面のコードを持つ葉は今までどおり 1 で番号とファイル（頭の changes・--ticket の差分）。
        ticket-flow.yaml が読めないときは生成物を除かずに画面に当たる側に倒す（黙って緑にしない）"""
        self.f.ticket("K-9", canvas=None, screens=None, area="試験", changes="[apps/web/components/k/shapes.generated.ts, apps/web/components/k/x.tsx]")
        assert_red(self, self.f.run("--no-base"), "K-9", "apps/web/components/k/x.tsx")
        self.change("apps/web/components/k/x.tsx")
        assert_red(self, self.f.run("--ledger-base-ref", "base", "--ticket", "K-9"), "apps/web/components/k/x.tsx")
        self.f.ticket("K-9", canvas=None, screens=None, area="試験", changes="[apps/web/components/k/shapes.generated.ts]")
        self.f.write("ticket-flow.yaml", "changes_ignore: x\n")
        assert_red(self, self.f.run("--no-base"), "K-9", "apps/web/components/k/shapes.generated.ts")


class LedgerTest(unittest.TestCase):
    def setUp(self) -> None:
        self.f = Fake()
        self.f.groups({})

    def tearDown(self) -> None:
        self.f.close()

    def test_K215_CF_009_ledger_passes_and_stale_is_red(self) -> None:
        """K215-CF-009 台帳に載ったチケット（changes に画面のコード・当たる）は未着手のあいだ canvas が無くても 0。作業中・保留になれば 1（「着手した」と番号）。canvas を書いた・ファイルが無いのに台帳に残れば 1（「台帳から消す」と番号）。
        取り込み済み（確認中）になって当たらなくなった行は 0 のまま「台帳から消してよい」と出す（取り込みの台本が stage を書いた回を赤にしない）"""
        self.f.ticket("K-9", canvas=None, changes="[apps/web/features/F4/x.tsx]")
        self.f.ledger(["K-9"])
        assert_green(self, self.f.run("--no-base"))
        self.f.ticket("K-9", canvas="[全部の組]")
        assert_red(self, self.f.run("--no-base"), "台帳から消す", "K-9")
        self.f.ticket("K-9", stage="確認中", canvas=None, changes="[apps/web/features/F4/x.tsx]")
        r = self.f.run("--no-base")
        assert_green(self, r)
        self.assertIn("台帳から消してよい", r.stdout)
        self.f.ledger(["K-404"])
        assert_red(self, self.f.run("--no-base"), "台帳から消す", "K-404")
        self.f.ledger(["K-9"])
        for stage in ("作業中", "保留"):
            self.f.ticket("K-9", stage=stage, canvas=None, changes="[apps/web/features/F4/x.tsx]")
            with self.subTest(stage=stage):
                assert_red(self, self.f.run("--no-base"), "着手した", "K-9")

    def test_K215_CF_010_ledger_cannot_grow(self) -> None:
        """K215-CF-010 台帳のチケットは changes に画面のコードを持つ（当たる・K-1355）。分かれ目の台帳と同じ・減らしたなら 0。分かれ目に無いチケットを足すと 1 で番号を出す。
        分かれ目に台帳が無い（台帳を入れる回）なら知らせて 0、ただし 27 行を超えれば 1。比べる版が読めない・比べ方の指定が無いと 1"""
        self.f.git("init", "-q")
        self.f.ticket("K-9", canvas=None, changes="[apps/web/features/F4/x.tsx]")
        self.f.ticket("K-11", canvas=None, changes="[apps/web/features/F4/x.tsx]")
        self.f.ledger(["K-9", "K-11"])
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "base")
        assert_green(self, self.f.run("--ledger-base-ref", "HEAD"))
        self.f.ticket("K-11", canvas="[全部の組]")
        self.f.ledger(["K-9"])
        assert_green(self, self.f.run("--ledger-base-ref", "HEAD"))
        self.f.ticket("K-12", canvas=None, changes="[apps/web/features/F4/x.tsx]")
        self.f.ledger(["K-9", "K-12"])
        assert_red(self, self.f.run("--ledger-base-ref", "HEAD"), "K-12")
        assert_red(self, self.f.run("--ledger-base-ref", "nai-ref-x"), "nai-ref-x")
        assert_red(self, self.f.run(), "--ledger-base-ref")

    def test_K215_CF_010_first_ledger_has_cap(self) -> None:
        """K215-CF-010 台帳のチケットは changes に画面のコードを持つ（当たる・K-1355）。分かれ目に台帳のファイルが無い回：27 行までは 0（知らせる）、28 行は 1"""
        self.f.git("init", "-q")
        self.f.no_ledger()
        self.f.ticket("K-9", canvas=None, changes="[apps/web/features/F4/x.tsx]")
        self.f.git("add", "-A")
        self.f.git("commit", "-qm", "base")
        self.f.ledger(["K-9"])
        assert_green(self, self.f.run("--ledger-base-ref", "HEAD"))
        many = [f"K-{100 + i}" for i in range(28)]
        for t in many[:27]:
            self.f.ticket(t, canvas=None, changes="[apps/web/features/F4/x.tsx]")
        self.f.ledger(many[:27])
        self.f.ticket("K-9", canvas="[全部の組]")
        assert_green(self, self.f.run("--ledger-base-ref", "HEAD"))
        self.f.ticket(many[27], canvas=None, changes="[apps/web/features/F4/x.tsx]")
        self.f.ledger(many)
        assert_red(self, self.f.run("--ledger-base-ref", "HEAD"), "27 行")

    def test_K215_CF_014_unreadable_inputs_are_red(self) -> None:
        """K215-CF-014 fidelity.json・台帳が無い・読めない・形が違う（groups／entries が並びでない）、11_tickets に K-*.md が 0 枚なら 1 で、ファイルの名前を出す"""
        self.f.ticket("K-9", canvas="[全部の組]")
        fid = self.f.root / "04_design/fidelity.json"
        led = self.f.root / "scripts/ci/canvas_field_ledger.json"
        for path, text, name in ((fid, None, "fidelity.json"), (fid, "{", "fidelity.json"), (fid, '{"groups": {}}', "fidelity.json"),
                                 (led, None, "canvas_field_ledger.json"), (led, "[", "canvas_field_ledger.json"),
                                 (led, '{"entries": {}}', "canvas_field_ledger.json")):
            self.f.groups({})
            self.f.ledger([])
            if text is None:
                path.unlink()
            else:
                path.write_text(text, encoding="utf-8")
            with self.subTest(path=path.name, text=text):
                assert_red(self, self.f.run("--no-base"), name)
        self.f.groups({})
        self.f.ledger([])
        (self.f.root / "11_tickets/K-9.md").unlink()
        assert_red(self, self.f.run("--no-base"), "11_tickets")


class RealTest(unittest.TestCase):
    def test_K215_CF_011_real_tree_green(self) -> None:
        """K215-CF-011 本物の 11_tickets・fidelity.json・台帳で 0 で終わる。台帳の行はどれも理由があり、K-213 の子は載っていない（台帳が減って 0 行になっても成り立つ）"""
        r = subprocess.run([sys.executable, str(GATE), "--no-base"], cwd=ROOT, capture_output=True, text=True, env=clean_env())
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        for e in json.loads(LEDGER.read_text(encoding="utf-8"))["entries"]:
            self.assertTrue(e["reason"].strip(), e)
            head = (TICKETS / f"{e['ticket']}.md").read_text(encoding="utf-8").split("\n---", 1)[0]
            self.assertNotRegex(head, r"(?m)^parent:\s*K-213\s*$", e)


class WiringTest(unittest.TestCase):
    def test_K215_CF_012_runs_in_ci(self) -> None:
        """K215-CF-012 CI の spec の組に G68 の段が 1 つ在り、canvas_field_gate.py を本線との分かれ目と比べ、チケットの番号（--ticket）を渡して流し、この試験も流す。continue-on-error が無い"""
        wf = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
        steps = [s for s in wf["jobs"]["spec"]["steps"] if str(s.get("name", "")).startswith("G68 ")]
        self.assertEqual(len(steps), 1)
        run = steps[0]["run"]
        self.assertIn("python3 scripts/ci/canvas_field_gate.py --ledger-base-ref", run)
        self.assertIn('--ticket "$CI_TICKET"', run)
        self.assertEqual(str(steps[0].get("env", {}).get("CI_TICKET", "")).replace(" ", ""), "${{inputs.ticket}}")
        self.assertIn("python3 scripts/ci/k215_canvas_field_test.py", run)
        self.assertNotIn("continue-on-error", steps[0])


if __name__ == "__main__":
    unittest.main(verbosity=2)
