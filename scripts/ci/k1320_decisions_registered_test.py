#!/usr/bin/env python3
"""K-1320 の試験：決定ログの D-149〜D-156・D-190 の確定済みの決定 9 件を、alignment_decisions に確かめられる線つきで登録する
（spec-sync の D0・D8 と P の「未登録の決定」が緑になる・K-623 と同じ形）。

  python3 scripts/ci/k1320_decisions_registered_test.py      行 ID は K1320-REG-NNN（11_tickets/K-1320.md の行の表と 1 対 1）

決まり：
  ・9 件とも 11_tickets/tickets.json の線（marker は決定の ID・count: all）を持つ
  ・「どこでも効く」と読まれる 3 件：AD-152 は flow.json の画面への trace、AD-153 は理由つきの not_applicable、
    AD-156 は flow.json の trace と、外枠（ticket-shell.tsx）の 1 か所に帯が差し込まれているかを見る gate
  ・本物の木全体で D0 が緑かは K-629 の完了の条件と CI の G27 が見る（G65 に『今の全体』を入れない・PM の決め 2026-11-21）
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

import yaml

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
LOG = ROOT / "01_hearing" / "決定ログ_進行中.md"
MAP = ROOT / "spec-dependencies.yaml"
FLOW = ROOT / "05_flow" / "flow.json"
TICKETS = ROOT / "11_tickets" / "tickets.json"
sys.path.insert(0, str(ROOT / "scripts" / "tickets"))
import ticket_rows  # noqa: E402

ticket_rows.ensure()   # 一覧は版に入れない（K-1650）
SHELL = "apps/web/features/F4/create-ticket/ticket-shell.tsx"
WANT = ["D-149", "D-150", "D-151", "D-152", "D-153", "D-154", "D-155", "D-156", "D-190"]


def meta() -> dict[str, str]:
    text = LOG.read_text(encoding="utf-8")
    return {m.group(1): m.group(2) for m in re.finditer(r"<!--\s*decision:\s*(D-\d+)\b(.*?)-->", text, re.S)}


def summary(did: str) -> str:
    m = re.search(r"summary:\s*(.+?)(?:\n|$)", meta()[did])
    return " ".join(m.group(1).split()) if m else ""


def entries(did: str) -> list[dict]:
    ads = yaml.safe_load(MAP.read_text(encoding="utf-8"))["alignment_decisions"]
    return [e for e in ads if re.search(rf"（{re.escape(did)}）", str(e.get("source", "")))]


def lines(did: str) -> list[dict]:
    return [r for e in entries(did) for r in (e.get("must_be_reflected_in") or [])]


def screens_with(did: str) -> list[str]:
    f = json.loads(FLOW.read_text(encoding="utf-8"))
    return sorted(s["id"] for s in f["screens"]
                  if any(str(x) == did or str(x).startswith(did + ".") for x in (s.get("source") or [])))


def trace_of(did: str) -> list[str]:
    out = []
    for r in lines(did):
        m = re.match(rf"\s*{re.escape(did)}\s*->\s*screens:\s*\[(.*?)\]", str(r.get("trace") or ""))
        if m:
            out.extend(x.strip() for x in m.group(1).split(",") if x.strip())
    return sorted(out)


class RegisteredTest(unittest.TestCase):
    def test_K1320_REG_001_the_nine_confirmed_decisions_are_registered(self) -> None:
        m = meta()
        for did in WANT:
            self.assertIn(did, m, f"{did} が決定ログに無い")
            self.assertRegex(m[did], r"status:\s*confirmed", did)
            self.assertRegex(m[did], r"reflect_in:\s*\[[^\]]+\]", did)
        missing = [d for d in WANT if not entries(d)]
        self.assertEqual(missing, [], f"alignment_decisions に無い決定: {missing}")

    def test_K1320_REG_002_every_line_really_checks_something(self) -> None:
        tickets = TICKETS.read_text(encoding="utf-8")
        for did in WANT:
            tj = [r for r in lines(did) if r.get("file") == "11_tickets/tickets.json"]
            self.assertTrue(tj, f"{did} に tickets.json の線が無い")
            for r in tj:
                self.assertIn(did, [str(x) for x in (r.get("marker") or [])], did)
                self.assertEqual(r.get("count"), "all", did)
            self.assertRegex(tickets, rf"\b{re.escape(did)}\b(?![\d])", f"tickets.json に {did} の印が無い")
            for r in lines(did):
                self.assertTrue(any(r.get(k) for k in ("marker", "gate", "trace", "not_applicable")), (did, r))
                if r.get("file"):
                    self.assertTrue((ROOT / str(r["file"])).exists(), (did, r["file"]))

    def test_K1320_REG_003_ad152_traces_every_screen_that_carries_it(self) -> None:
        want = screens_with("D-152")
        self.assertEqual(want, ["knowledge", "masters", "rules", "work-types"])
        self.assertEqual(trace_of("D-152"), want)

    def test_K1320_REG_004_ad153_is_a_reasoned_exception_without_a_trace(self) -> None:
        na = [str(r.get("not_applicable")) for r in lines("D-153") if r.get("not_applicable")]
        self.assertEqual(len(na), 1)
        self.assertGreaterEqual(len(na[0].strip()), 15)
        self.assertIn("全画面", na[0])
        self.assertEqual(trace_of("D-153"), [])

    def test_K1320_REG_005_ad156_gate_really_looks_at_the_shell(self) -> None:
        gates = [str(r["gate"]) for r in lines("D-156") if r.get("gate")]
        self.assertEqual(len(gates), 1)
        gate = gates[0]
        self.assertIn(SHELL, gate)
        self.assertEqual(trace_of("D-156"), ["ops-skills"])
        self.assertEqual(subprocess.run(gate, shell=True, cwd=ROOT, capture_output=True).returncode, 0)
        body = ('<ServiceGate status={s}>\n  <ServiceBands screen={x} />\n</ServiceGate>\n')
        for text, ok in ((body, True), (body.replace("<ServiceBands", "<Other"), False)):
            with tempfile.TemporaryDirectory() as t:
                p = pathlib.Path(t) / SHELL
                p.parent.mkdir(parents=True)
                p.write_text(text, encoding="utf-8")
                rc = subprocess.run(gate, shell=True, cwd=t, capture_output=True).returncode
            self.assertEqual(rc == 0, ok, text)

    def test_K1320_REG_006_entry_fields_follow_the_register_form(self) -> None:
        for did in WANT:
            for e in entries(did):
                dec = str(e.get("decision", ""))
                self.assertTrue(10 <= len(dec) <= 70, (did, dec))
                self.assertTrue(summary(did).startswith(dec), (did, dec))
                self.assertEqual(str(e.get("decided_at")), "正本を見る", did)
                self.assertEqual(str(e.get("source")), f"01_hearing/決定ログ_進行中.md（{did}）")

    def test_K1320_REG_007_g65_place_holds_this_test_exactly_once(self) -> None:
        hits = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt")
                if "k1320_decisions_registered_test.py" in p.read_text(encoding="utf-8")]
        self.assertEqual(hits, ["K-1320.txt"])


if __name__ == "__main__":
    unittest.main()
