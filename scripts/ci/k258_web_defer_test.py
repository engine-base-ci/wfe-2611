#!/usr/bin/env python3
"""K-258 の試験：チケットの CI で画面の試験の組（web）を後回しにできる入口を作り、web の組の「同時に 1 つだけ」を外す。

  python3 scripts/ci/k258_web_defer_test.py      全部の行（行 ID は K258-CI-NNN。11_tickets/K-258.md の行の表と 1 対 1）

見る物：作り手（05_flow/build_testplan.py）が作った CI の定義（.github/workflows/v3-gate.yml）と、作り手の字。
web の組の if は、GitHub の式の小さな読み手（このファイルの eval_if）で、入力と static の出力の組み合わせごとに本当に評価する
（字があるかだけでは、条件の向きを取り違えても緑になるため）。
流す試験は 1 本も減らさない：defer は「この回は流さない」だけで、web の組の段（G48・G59・G70）はそのまま残る。
"""
from __future__ import annotations

import pathlib
import re
import unittest

import yaml

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
BUILDER = ROOT / "05_flow" / "build_testplan.py"
FLOW_CFG = ROOT / "ticket-flow.yaml"
ME = "python3 scripts/ci/k258_web_defer_test.py"

BUILDER_TEXT = BUILDER.read_text(encoding="utf-8")


def eval_if(expr: str, *, inputs_web: str, static_web: str, cancelled: bool = False, web_build: str = "success") -> bool:
    """組の if（${{ … }}）を、この試験で使う語だけの小さな読み手で評価する。知らない語があれば止める（黙って真にしない）"""
    m = re.fullmatch(r"\s*\$\{\{(.*)\}\}\s*", expr, re.S)
    body = m.group(1) if m else expr
    known = {
        "inputs.web": repr(inputs_web),
        "needs.static.outputs.web": repr(static_web),
        # K-1304：組み立ては最初に 1 回（web-build）。web の組はそれが緑のときだけ走る（無い式なら置き換えは何もしない）
        "needs.web-build.result": repr(web_build),
    }
    py = body
    for k, v in known.items():
        py = py.replace(k, v)
    py = py.replace("!cancelled()", repr(not cancelled)).replace("cancelled()", repr(cancelled))
    py = py.replace("&&", " and ").replace("||", " or ")
    py = re.sub(r"!(?!=)", " not ", py)
    left = re.sub(r"'[^']*'|\b(and|or|not|True|False)\b|==|!=|[()\s]", "", py)
    if left:
        raise AssertionError(f"if の式に、この試験の読み手が知らない語がある：{left!r}（式：{expr}）")
    return bool(eval(py, {"__builtins__": {}}, {}))  # noqa: S307 — 上で語を確かめた式だけ


class WebIf(unittest.TestCase):
    def test_K258_CI_009_reader_refuses_unknown_words(self):
        # 読み手が知らない語を黙って真にしないこと（この試験の土台の確かめ）
        with self.assertRaises(AssertionError):
            eval_if("${{ github.event_name == 'push' }}", inputs_web="", static_web="true")


class Builder(unittest.TestCase):
    def test_K258_CI_007_builder_makes_same_shape(self):
        self.assertIn("web:", BUILDER_TEXT)
        self.assertIn("options: [run, defer]", BUILDER_TEXT, "作り手が入力 web を作る（v3-gate.yml は作り直す生成物）")
        self.assertIn("inputs.web != 'defer'", BUILDER_TEXT, "作り手が web の組の if を作る")
        self.assertNotIn("group: kaname-web", BUILDER_TEXT, "作り手が web の組の concurrency を作らない")

    def test_K258_CI_008_g65_runs_this_test_every_time(self):
        import sys  # noqa: E402
        sys.path.insert(0, str(ROOT / "scripts" / "ci"))
        import gate_cmds  # noqa: E402  G65 の並びは scripts/ci/g65.d から作り手が作る（K-376）
        self.assertIn(ME, gate_cmds.commands(ROOT / "scripts" / "ci" / "g65.d", last="python3 scripts/ci/k248_scope_reach_test.py"))


class FlowConfig(unittest.TestCase):
    def test_K258_CI_010_ticket_flow_defers_web_rows(self):
        ci = (yaml.safe_load(FLOW_CFG.read_text(encoding="utf-8")) or {}).get("ci") or {}
        # K-1308 から：チケットごとの CI は流さないので、画面の行を後回しにする設定（ci.web_defer）は無い（2026-11-24 決める人）
        self.assertNotIn("web_defer", ci, "無くなった設定 ci.web_defer が残っている")
        self.assertEqual(ci.get("web_rows"), "-UI-", "画面を持つチケットを見分ける行 ID の印（start が読む）は残る")
        inputs = ci.get("inputs") or {}
        self.assertEqual(inputs.get("web"), "web", "入力の名前 web を CI の定義の入力 web に渡す")
        for k in ("scope", "ticket", "base"):
            self.assertEqual(inputs.get(k), k, "前からの入力は残る")
        self.assertEqual(ci.get("workflow"), "v3-gate.yml")


if __name__ == "__main__":
    unittest.main(verbosity=2)
