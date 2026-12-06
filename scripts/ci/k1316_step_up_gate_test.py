#!/usr/bin/env python3
"""K-1316「本人確認の確かめ方を決める所を 1 つにする」の検査（scripts/ci/step_up_shape_gate.py）の自己試験。

行 ID（K1316-GATE-…）は 11_tickets/K-1316.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。

試験が決める検査の形:
  python3 scripts/ci/step_up_shape_gate.py [--root <根>] [--paths <glob>…] [--allow <台帳>] [--min-files <数>]
    見るのは画面のコード（既定 apps/web の app・features・components・lib の .ts・.tsx。tests・test の下と .spec・.test は見ない）。
    コメント（// と /* */）の中の字は数えない。赤は 1 行に「<道>:<行>: <型> …」・終わりの値 1。緑は 0
    SU1 getMySecurity を呼ぶ・名指す（台帳の外）     → 確かめ方は features/F1/security/step-up-shape.tsx だけが決める
    SU2 has_password を読む（台帳の外）
    SU3 <StepUp …> に withCode= か withPasskey= を渡す・台帳の外で known= を渡す（StepUpDialog の手書きは K-1369 の SU8 が見る。known= を渡してよいのは
        自分で安全の設定を読む 3 か所＝台帳の tokens に "known=" を持つ行だけ。手で書いた形を known= に渡す写しを止める）
    SU4 台帳（既定 scripts/ci/step_up_shape_allow.json・{"allow":[{"file","tokens","reason"}]}）の行が壊れている：
        理由が 15 字未満・ファイルが無い・tokens の字がもうそのファイルに無い（古い例外）
    SU5 読んだファイルの数が下限（既定 200・--paths を渡したときは 1）より少ない（何も見ていないのに緑にしない）
"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
GATE = ROOT / "scripts" / "ci" / "step_up_shape_gate.py"
ALLOW = ROOT / "scripts" / "ci" / "step_up_shape_allow.json"
OK_REASON = "決める所そのもの（K-1316・ここだけが getMySecurity を読む）"


def run(*args: str, cwd: pathlib.Path = ROOT) -> subprocess.CompletedProcess[str]:
    return subprocess.run([sys.executable, str(GATE), *args], cwd=cwd, capture_output=True, text=True, timeout=120)


class Tree:
    """作り物の根：apps/web の下に画面のファイルを置き、台帳を書く"""

    def __init__(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.tmp.name)
        self.allow: list[dict] = []

    def put(self, rel: str, text: str) -> None:
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")

    def gate(self, *extra: str) -> subprocess.CompletedProcess[str]:
        ledger = self.root / "allow.json"
        ledger.write_text(json.dumps({"allow": self.allow}, ensure_ascii=False), encoding="utf-8")
        return run("--root", str(self.root), "--allow", str(ledger), "--min-files", "1", *extra)

    def close(self) -> None:
        self.tmp.cleanup()


class StepUpShapeGateTest(unittest.TestCase):
    def setUp(self) -> None:
        self.t = Tree()
        self.t.put("apps/web/features/F1/security/step-up-shape.tsx",
                   'const s = await call("getMySecurity", o);\nconst p = s.data.has_password;\n')
        self.t.allow.append({"file": "apps/web/features/F1/security/step-up-shape.tsx",
                             "tokens": ["getMySecurity", "has_password"], "reason": OK_REASON})

    def tearDown(self) -> None:
        self.t.close()

    def test_K1316_GATE_001_clean_tree_is_green(self) -> None:
        self.t.put("apps/web/features/F3/x.tsx", '<StepUp open={a} reason="r" onDone={d} onCancel={c} />\n')
        r = self.t.gate()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_K1316_GATE_002_get_my_security_outside_the_ledger_is_red(self) -> None:
        self.t.put("apps/web/features/F12/ops/use-x.ts",
                   'export const f = 1;\nconst s = await call("getMySecurity", { screenId: S });\n')
        r = self.t.gate()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("apps/web/features/F12/ops/use-x.ts:2:", r.stdout)
        self.assertIn("SU1", r.stdout)
        self.assertIn("step-up-shape.tsx", r.stdout)  # 直す先を名指す

    def test_K1316_GATE_003_has_password_outside_the_ledger_is_red(self) -> None:
        self.t.put("apps/web/features/F10/y.ts", "const w = sec.has_password === false;\n")
        r = self.t.gate()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("apps/web/features/F10/y.ts:1:", r.stdout)
        self.assertIn("SU2", r.stdout)

    def test_K1316_GATE_004_step_up_with_shape_props_or_unlisted_known_is_red(self) -> None:
        self.t.put("apps/web/features/F3/a.tsx",
                   "<StepUp\n  open={o}\n  reason={r}\n  withCode={s.c}\n  withPasskey={s.p}\n  onDone={d}\n/>\n")
        # 前の写しの逃げ道（{ withCode: false, withPasskey: false } を手で書く）を known= に渡すのも赤
        self.t.put("apps/web/features/F10/e.tsx",
                   "<StepUp open={o} reason={r} known={{ withCode: false, withPasskey: false }} onDone={d} onCancel={c} />\n")
        # 台帳に known= と StepUpDialog の行がある所（自分で安全の設定を読む画面）は赤にしない（StepUpDialog の手書きは K-1369 から台帳の行が要る）
        self.t.put("apps/web/features/F1/security/b.tsx",
                   '<StepUpDialog open withCode withPasskey={x} reason="r" />\n'
                   "<StepUp open={o} reason={r} known={{ withCode: a, withPasskey: b }} onDone={d} onCancel={c} />\n")
        self.t.allow.append({"file": "apps/web/features/F1/security/b.tsx", "tokens": ["known=", "StepUpDialog"],   # StepUpDialog の手書きを許す行（K-1369 の SU8）
                             "reason": "自分で安全の設定を読む画面（読んだ形を渡す・試験の作り物）"})
        r = self.t.gate()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("apps/web/features/F3/a.tsx:", r.stdout)
        self.assertIn("apps/web/features/F10/e.tsx:1:", r.stdout)
        self.assertEqual(r.stdout.count("SU3"), 2, r.stdout)
        self.assertNotIn("F1/security/b.tsx", r.stdout)

    def test_K1316_GATE_005_comments_and_tests_are_not_counted(self) -> None:
        self.t.put("apps/web/features/F10/c.ts",
                   "// 403 → getMySecurity を 1 回読む（古い説明）\n/* has_password\n を見る */\nexport const c = 1;\n")
        self.t.put("apps/web/tests/k/k1-x.spec.ts", 'route("/me/security", { has_password: false }); call("getMySecurity")\n')
        self.t.put("apps/web/test/k1.test.ts", 'call("getMySecurity"); x.has_password;\n')
        self.t.put("apps/web/features/F10/d.spec.ts", 'call("getMySecurity");\n')
        r = self.t.gate()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_K1316_GATE_006_broken_ledger_rows_are_red(self) -> None:
        self.t.put("apps/web/features/F10/member/member-shape.ts", "const k = l.passkeys;\n")
        self.t.allow.extend([
            {"file": "apps/web/features/F10/member/member-shape.ts", "tokens": ["has_password"],
             "reason": "他のメンバーの入り方の表示（getMember の答え）"},           # 古い：字がもう無い
            {"file": "apps/web/features/F9/gone.ts", "tokens": ["has_password"],
             "reason": "消したファイル（もう無い）を指す行は残さない"},              # ファイルが無い
        ])
        self.t.put("apps/web/features/F1/security/to-state.ts", "x.has_password === true\n")
        self.t.allow.append({"file": "apps/web/features/F1/security/to-state.ts", "tokens": ["has_password"],
                             "reason": "短い"})                                      # 理由が短い
        r = self.t.gate()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertEqual(r.stdout.count("SU4"), 3, r.stdout)
        for f in ("member-shape.ts", "gone.ts", "to-state.ts"):
            self.assertIn(f, r.stdout)

    def test_K1316_GATE_007_reading_too_few_files_is_red(self) -> None:
        r = run("--root", self.t.root.as_posix(), "--allow", str(ALLOW), "--min-files", "50")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("SU5", r.stdout)

    def test_K1316_GATE_008_real_tree_f1_and_ops_layout_are_green_and_the_ledger_is_sound(self) -> None:
        """この葉が持つ所（features/F1/security と運営の入れ物）が緑。台帳の全部の行が SU4 で赤にならない。known= を許す行はちょうど 3 か所"""
        r = run("--paths", "apps/web/features/F1/security/**", "--paths", "apps/web/app/(ops)/**")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        rows = json.loads(ALLOW.read_text(encoding="utf-8"))["allow"]
        self.assertIn("apps/web/features/F1/security/step-up-shape.tsx", [x["file"] for x in rows])
        known = sorted(x["file"] for x in rows if "known=" in x["tokens"])
        self.assertEqual(known, ["apps/web/features/F1/security/change-password.tsx",
                                 "apps/web/features/F1/security/security-screen.tsx",
                                 "apps/web/features/F10/account/sessions-area.tsx"])
        for x in rows:
            self.assertGreaterEqual(len(x["reason"]), 15, x)

    def test_K1316_GATE_009_wired_into_ci_once(self) -> None:
        g47 = (ROOT / "scripts/ci/g47.d/K-1316.txt").read_text(encoding="utf-8").splitlines()
        self.assertEqual([x for x in g47 if x.strip()], ["python3 scripts/ci/step_up_shape_gate.py"])
        g65 = (ROOT / "scripts/ci/g65.d/K-1316.txt").read_text(encoding="utf-8").splitlines()
        self.assertEqual([x for x in g65 if x.strip()], ["python3 scripts/ci/k1316_step_up_gate_test.py"])
        wf = (ROOT / ".github/workflows/v3-gate.yml").read_text(encoding="utf-8")
        self.assertEqual(wf.count("python3 scripts/ci/step_up_shape_gate.py"), 1)
        deps = (ROOT / "spec-dependencies.yaml").read_text(encoding="utf-8")
        self.assertIn("- file: scripts/ci/step_up_shape_allow.json", deps)


if __name__ == "__main__":
    unittest.main()
