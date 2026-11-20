#!/usr/bin/env python3
"""K-430 の試験：段 5 の決定ログ §150（D-150.1〜32）と答えの記録。行 ID は K430-DC-NNN（11_tickets/K-430.md の表と 1 対 1）。
段 9 の K-425 と同じ形（切る段の持ち込みの作り手 build_index.py の K4 が、始める時点の本線に §150 が無いと止まるため、決定ログを先に本線へ入れる葉を分けた）。
見ること：§150 の表が D-150.1〜32 を順に 1 行ずつ持ち、D-150.1〜16・29〜32 は決める人の答えに結ぶ・D-150.17〜28 は PM の決めと書く・答えの記録（G60）・
決定の検査（trace_gate の T3・T8）・この葉の decisions の被覆。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
DECISIONS = ROOT / "01_hearing" / "決定ログ_進行中.md"
ANSWERS = ROOT / "01_hearing" / "decider-answers.jsonl"
SELF = ROOT / "11_tickets" / "K-430.md"
COUNT = 32
DECIDER_ROWS = frozenset(list(range(1, 17)) + list(range(29, 33)))  # D-150.1〜16・29〜32 が代表の答え。D-150.17〜28 は PM の決め
# 代表の答えの記録（問い合わせの答え）。答えが来たら、まとめ役がここに 12 桁の番号を入れる
ANSWER_IDS: tuple[str, ...] = ("ANSWER_ID_PLACEHOLDER",)


def section_rows() -> tuple[dict[str, list[str]], list[str]]:
    """§150 の「### 決めたこと」の表の行（ID の欄が D-150.n）を表の順に"""
    text = DECISIONS.read_text(encoding="utf-8")
    m = re.search(r"^## 150\.", text, re.M)
    if not m:
        raise AssertionError("決定ログに §150 が無い")
    rest = text[m.start() + 1 :]
    nxt = re.search(r"^## \d+\.", rest, re.M)
    body = text[m.start() :] if not nxt else text[m.start() : m.start() + 1 + nxt.start()]
    rows: dict[str, list[str]] = {}
    order: list[str] = []
    for ln in body.splitlines():
        r = re.match(r"^\|\s*(D-150\.\d+)\s*\|", ln)
        if r:
            rows.setdefault(r.group(1), []).append(ln)
            order.append(r.group(1))
    return rows, order


def run_py(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run([sys.executable, *args], cwd=ROOT, capture_output=True, text=True, timeout=300)


class DecisionLogTest(unittest.TestCase):
    def test_K430_DC_001_section_rows(self) -> None:
        """§150 の表に D-150.1〜32 が順にちょうど 1 回ずつ（n 行目が D-150.n）在り、1〜16・29〜32 は「高本さん」・2026-11-20・答えの番号を持ち、17〜28 は「PM の決め」を持って「高本さん」を持たない"""
        rows, order = section_rows()
        want = [f"D-150.{n}" for n in range(1, COUNT + 1)]
        self.assertEqual(order, want, "§150 の表の並び（trace_gate は表の何行目かで番号を数える）")
        bad = []
        for n in range(1, COUNT + 1):
            ln = rows[f"D-150.{n}"][0]
            if n in DECIDER_ROWS:
                if "高本さん" not in ln or "2026-11-20" not in ln:
                    bad.append(f"D-150.{n}：高本さん・日付が無い")
                if not any(f"answer={i}" in ln for i in ANSWER_IDS):
                    bad.append(f"D-150.{n}：answer=<答えの番号> が無い")
            else:
                if "PM の決め" not in ln or "高本さん" in ln:
                    bad.append(f"D-150.{n}：PM の決めと書き、高本さんと書かない")
        self.assertEqual(bad, [])

    def test_K430_DC_002_answers_g60(self) -> None:
        """答えの記録（G60）：decider-answers.jsonl に答えの番号の行（日付 2026-11-20 以降）が在り、decision_source_gate が 0 で終わる"""
        at: dict[str, str] = {}
        for ln in ANSWERS.read_text(encoding="utf-8").splitlines():
            if ln.strip():
                r = json.loads(ln)
                if r.get("id"):
                    at[r["id"]] = str(r.get("at", ""))
        for i in ANSWER_IDS:
            self.assertGreaterEqual(at.get(i, "")[:10], "2026-11-20", f"answer={i}")
        p = run_py(
            "scripts/ci/decision_source_gate.py",
            "--log",
            "01_hearing/決定ログ_進行中.md",
            "--answers",
            "01_hearing/decider-answers.jsonl",
            "--label",
            "高本さん",
            "--since",
            "D-130",
        )
        self.assertEqual(p.returncode, 0, p.stdout + p.stderr)

    def test_K430_DC_003_trace_gate(self) -> None:
        """決定の検査（trace_gate：T3 文が在る・T6 reflect_in・T8 文の被覆）が 0 で終わり、D-150 の赤が無い"""
        p = run_py("scripts/ci/trace_gate.py")
        out = p.stdout + p.stderr
        self.assertIsNone(re.search(r"\bT3\b[^\n]*D-150\.\d+|\bT8\b[^\n]*D-150\.\d+", out), out)
        self.assertEqual(p.returncode, 0, out)

    def test_K430_DC_004_self_decisions(self) -> None:
        """この葉の頭の decisions: に D-150.1〜32 が全部在る（文の被覆 T8 の導出物）"""
        head = SELF.read_text(encoding="utf-8").split("---")[1]
        m = re.search(r"^decisions:\s*\[(.*)\]$", head, re.M)
        dec = [x.strip() for x in (m.group(1) if m else "").split(",")]
        missing = [f"D-150.{n}" for n in range(1, COUNT + 1) if f"D-150.{n}" not in dec]
        self.assertEqual(missing, [])


if __name__ == "__main__":
    unittest.main()
