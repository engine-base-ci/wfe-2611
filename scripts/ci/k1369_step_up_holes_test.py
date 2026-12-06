#!/usr/bin/env python3
"""K-1369：本人確認の確かめ方を写す形のうち、step_up_shape_gate.py（K-1316）をすり抜けていた形を赤にする（K-1316 のレビューの補足・.ticket-flow/out/K-1316/Q.md）。
  SH-001 StepUp の別名の取り込み（import { StepUp as Ask }）で <Ask withPasskey=…>（SU3 を別名にも）
  SH-002 createElement(StepUp, { withCode: … })・React.createElement（SU6）
  SH-003 <StepUp {...props}>（広げは withCode・withPasskey を運べる・SU7）
  SH-004 StepUpDialog を直に使い withCode=・withPasskey= を手で書く（下絵の置き場 app/(dev)/ と台帳の StepUpDialog の行の外・SU8）
  SH-005 camelCase の hasPassword（SU2 を has_password と hasPassword の両方に）
  SH-006 known= を許す台帳の行は数（count・既定 1）まで。それより多いと赤（SU9）
  SH-007 本物の木と本物の台帳で 0（台帳の新しい行は理由 15 字以上）
  SH-008 値の無い属性（<StepUp withPasskey />）・SH-009 名前空間の取り込み（<S.StepUp>・<V.StepUpDialog>）
作りものの木は tempfile の中に作る。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
GATE = ROOT / "scripts" / "ci" / "step_up_shape_gate.py"
REAL_ALLOW = ROOT / "scripts" / "ci" / "step_up_shape_allow.json"
PAGE = "apps/web/features/F9/x/page-a.tsx"


def run_tree(files: dict[str, str], allow: list[dict] | None = None) -> subprocess.CompletedProcess:
    d = pathlib.Path(tempfile.mkdtemp(prefix="k1369-"))
    for rel, text in files.items():
        p = d / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    ledger = d / "allow.json"
    ledger.write_text(json.dumps({"_doc": "試し", "allow": allow or []}, ensure_ascii=False), encoding="utf-8")
    return subprocess.run([sys.executable, str(GATE), "--root", str(d), "--paths", "apps/web/**/*.tsx", "--paths", "apps/web/**/*.ts",
                           "--allow", str(ledger), "--min-files", "1"], capture_output=True, text=True, timeout=120)


class StepUpHolesTest(unittest.TestCase):
    def red(self, r: subprocess.CompletedProcess, kind: str, n: int = 1) -> None:
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertEqual(r.stdout.count(f" {kind} "), n, r.stdout)
        self.assertIn("step-up-shape.tsx", r.stdout)

    def green(self, r: subprocess.CompletedProcess) -> None:
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_K1369_SH_001_alias_import(self) -> None:
        """K1369-SH-001 import { StepUp as Ask } の後の <Ask withPasskey={true}> は SU3 で 1。別名の無い <Ask> は数えない"""
        src = 'import { StepUp as Ask } from "@/features/F1/security/step-up";\nexport const A = () => <Ask withPasskey={true} reason="x" />;\n'
        self.red(run_tree({PAGE: src}), "SU3")
        self.green(run_tree({PAGE: 'import { Ask } from "./ask";\nexport const A = () => <Ask withPasskey={true} />;\n'}))

    def test_K1369_SH_002_create_element(self) -> None:
        """K1369-SH-002 createElement(StepUp, { withCode: false })・React.createElement（折った行・短い書き方 withPasskey,）・StepUp の別名・createElement の別名 h・
        jsx・jsxs（react/jsx-runtime）・広げ（{ ...p }）・名前の変数（props）を渡す形は SU6 で 1 呼び出しに 1 つずつ（8 つ）。createElement(StepUp, { reason }) は 0"""
        src = ('import { createElement, createElement as h } from "react";\nimport React from "react";\nimport { jsx, jsxs } from "react/jsx-runtime";\n'
               'import { StepUp, StepUp as S } from "@/features/F1/security/step-up";\n'
               'export const a = createElement(StepUp, { withCode: false });\n'
               'export const b = React.createElement(StepUp, {\n  withPasskey,\n});\n'
               'export const c = createElement(S, { withCode: true });\n'
               'export const d = createElement(StepUp, { reason: "x" });\n'
               'export const e = h(StepUp, { withPasskey: true });\n'
               'export const f = jsx(StepUp, { withCode: false });\n'
               'export const g = jsxs(StepUp, { known: k, children: [] });\n'
               'export const i = createElement(StepUp, { ...p });\n'
               'export const j = createElement(StepUp, props);\n')
        self.red(run_tree({PAGE: src}), "SU6", 8)

    def test_K1369_SH_003_spread(self) -> None:
        """K1369-SH-003 <StepUp {...props}>・<StepUp reason="x" {...rest} />・空白入りの { ...p }・別名の <Ask {...p}> は SU7 で 1 つの札に 1 つずつ。中の式の広げ（reason={…{...o}}）は数えない"""
        src = ('import { StepUp } from "@/features/F1/security/step-up";\n'
               'export const A = (p: object) => <StepUp {...p} />;\n'
               'export const B = (rest: object) => <StepUp reason="x" {...rest} />;\n'
               'export const C = (o: object) => <StepUp reason={String({ ...o })} />;\n'
               'export const D = (p: object) => <StepUp { ...p } />;\n')
        self.red(run_tree({PAGE: src}), "SU7", 3)
        alias = 'import { StepUp as Ask } from "@/features/F1/security/step-up";\nexport const E = (p: object) => <Ask {...p} />;\n'
        self.red(run_tree({PAGE: alias}), "SU7", 1)

    def test_K1369_SH_004_step_up_dialog_by_hand(self) -> None:
        """K1369-SH-004 StepUpDialog に withCode=・withPasskey= を手で書くと SU8 で 1（別名・広げ・createElement でも 1 つの札・呼び出しに 1 つ）。下絵の置き場 apps/web/app/(dev)/ の下と、
        台帳の tokens に StepUpDialog を持つファイル・決める所の step-up.tsx は数えない"""
        src = 'import { StepUpDialog } from "@/features/F1/security/views";\nexport const A = () => <StepUpDialog open withCode={false} reason="x" />;\n'
        self.red(run_tree({PAGE: src}), "SU8")
        self.green(run_tree({"apps/web/app/(dev)/dev/mock/f9/mocks.tsx": src}))
        self.green(run_tree({"apps/web/features/F1/security/step-up.tsx": src}))
        self.green(run_tree({PAGE: src}, [{"file": PAGE, "tokens": ["StepUpDialog"], "reason": "試しの台帳の行（15 字以上の理由を書く）"}]))
        more = ('import { createElement } from "react";\nimport { StepUpDialog as D } from "@/features/F1/security/views";\n'
                'export const A = () => <D open withPasskey={true} />;\n'
                'export const B = (p: object) => <D {...p} />;\n'
                'export const C = createElement(D, { withCode: false });\n')
        self.red(run_tree({PAGE: more}), "SU8", 3)

    def test_K1369_SH_005_camel_has_password(self) -> None:
        """K1369-SH-005 hasPassword（camelCase）も SU2 で 1。台帳の tokens に hasPassword を持つファイルは 0。hasPasswordless のような長い名前は数えない"""
        src = "export const f = (s: { hasPassword: boolean }) => (s.hasPassword ? 1 : 2);\n"
        self.red(run_tree({PAGE: src}), "SU2", 1)
        self.green(run_tree({PAGE: src}, [{"file": PAGE, "tokens": ["hasPassword"], "reason": "試しの台帳の行（15 字以上の理由を書く）"}]))
        self.green(run_tree({PAGE: "export const hasPasswordless = 1;\n"}))

    def test_K1369_SH_006_known_count(self) -> None:
        """K1369-SH-006 台帳の known= の行は count（既定 1）か所まで。2 か所書くと SU9 で 1。count: 2 なら 0"""
        one = '<StepUp known={k} reason="a" />'
        src = f'import {{ StepUp }} from "@/features/F1/security/step-up";\nexport const A = (k: never) => (<>{one}{one}</>);\n'.replace("{one}", one)
        row = {"file": PAGE, "tokens": ["known="], "reason": "試しの台帳の行（15 字以上の理由を書く）"}
        self.red(run_tree({PAGE: src}, [row]), "SU9")
        self.green(run_tree({PAGE: src}, [{**row, "count": 2}]))

    def test_K1369_SH_008_valueless_attrs(self) -> None:
        """K1369-SH-008 値の無い属性（<StepUp withPasskey />・<StepUpDialog withCode reason="x">）も SU3・SU8 で 1 つずつ（前は = のある形だけを数えた）"""
        src = ('import { StepUp } from "@/features/F1/security/step-up";\nimport { StepUpDialog } from "@/features/F1/security/views";\n'
               'export const A = () => <StepUp withPasskey />;\nexport const B = () => <StepUpDialog withCode reason="x" />;\n')
        r = run_tree({PAGE: src})
        self.red(r, "SU3")
        self.assertEqual(r.stdout.count(" SU8 "), 1, r.stdout)

    def test_K1369_SH_009_namespace_import(self) -> None:
        """K1369-SH-009 名前空間の取り込み（import * as S from ".../step-up"・import * as V from ".../views"）の <S.StepUp withCode>・<V.StepUpDialog withPasskey> は SU3・SU8 で 1 つずつ"""
        src = ('import * as S from "@/features/F1/security/step-up";\nimport * as V from "@/features/F1/security/views";\n'
               'export const A = () => <S.StepUp withCode={false} />;\nexport const B = () => <V.StepUpDialog withPasskey={true} />;\n')
        r = run_tree({PAGE: src})
        self.red(r, "SU3")
        self.assertEqual(r.stdout.count(" SU8 "), 1, r.stdout)

    def test_K1369_SH_007_real_tree_green(self) -> None:
        """K1369-SH-007 本物の木（既定の読む範囲・200 本以上）と本物の台帳で 0。台帳の行は全部理由 15 字以上・count は 1 以上の整数"""
        r = subprocess.run([sys.executable, str(GATE)], capture_output=True, text=True, timeout=300, cwd=ROOT)
        self.assertEqual(r.returncode, 0, r.stdout[-3000:])
        rows = json.loads(REAL_ALLOW.read_text(encoding="utf-8"))["allow"]
        for row in rows:
            self.assertGreaterEqual(len(row["reason"]), 15, row)
            self.assertTrue(isinstance(row.get("count", 1), int) and row.get("count", 1) >= 1, row)


if __name__ == "__main__":
    unittest.main()
