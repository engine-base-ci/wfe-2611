#!/usr/bin/env python3
"""K-1546：作る面の試験仕様（07_qa/test-specs/k/create-ticket.md）の結果の欄に、op_gate が読めない形
「未（K-… で替えた）」が残らない（17 行は空＝今の回の報告で確かめる K-143）。

  python3 scripts/ci/k1546_create_ticket_result_form_test.py

行 ID（11_tickets/K-1546.md の表）：
  K1546-CI-001 create-ticket.md のどの行にも「未（K-<数> で替えた）」の形が 0 件
  K1546-CI-002 17 行が在り、結果の欄が空か op_gate の読める形（PASS／BLOCKED／N/A で始まる）・タスクの欄と期待結果が元のまま
  K1546-CI-003 op_gate.py（本物と同じ --rows-in・--pending-from-report）で create-ticket.md の全部の行を照らし、「結果の形が読めない」が 0 件
  K1546-CI-004 使い捨ての写しで 2 行を「未（K-… で替えた）」に戻すと、CI-001 の数えと op_gate の「結果の形が読めない」がその 2 行をちょうど出す
  K1546-CI-005 使い捨ての写しで読める形（空・PASS（CI …）・BLOCKED（…）・N/A（…））だけなら、どちらも 0 件
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "ci"))

import op_gate  # noqa: E402

PY = sys.executable
GATE = str(ROOT / "scripts/ci/op_gate.py")
SPEC_DIR = ROOT / "07_qa/test-specs/k"
SPEC = SPEC_DIR / "create-ticket.md"
CFG = SPEC_DIR / "op-gate.json"

# 読めない形：K-1443・K-1470 の書き手が手で入れた「未（K-1443 で替えた）」「未（K-1470 で替えた）」と同じ形（番号は問わない）
BAD_RE = re.compile(r"未（K-\d+ で替えた）")
UNREADABLE = "結果の形が読めない"
READABLE_HEADS = ("PASS", "BLOCKED", "N/A")   # op_gate.main が読む頭（PASS（該当なし…）も PASS で始まる）

# 17 行と、そのタスクの欄（183bdf9c7b の版のまま）
ROWS17 = {
    "K60-UI-009": "K-60,K-1443",
    "K60-UI-010": "K-60,K-1443",
    **{f"K60-UI-{n}": "K-60,K-1470" for n in (
        "017", "019", "020", "023", "025", "026", "032", "033", "034", "035", "038", "039", "040", "041")},
    "K144-UI-003": "K-144,K-1470",
}


def bad_lines(text: str) -> list[str]:
    """読めない形を持つ表の行の行 ID（行 ID の無い行は行の頭の 40 字）"""
    out = []
    for ln in text.splitlines():
        if BAD_RE.search(ln):
            c = [x.strip() for x in ln.strip().strip("|").split("|")]
            out.append(c[0] if c and c[0] else ln[:40])
    return out


def spec_rows(spec_dir: Path, name: str) -> dict[str, dict]:
    """op_gate と同じ読み方（load_rows）で、そのファイルの行だけ"""
    return {rid: r for rid, r in op_gate.load_rows(str(spec_dir)).items()
            if Path(r["file"]).name == name}


class Box:
    """使い捨ての置き場：仕様の写し 1 枚・op-gate.json（報告は持たない）・行 ID を題に持つ試験のファイル・空のチケットの一覧"""

    def __init__(self, text: str):
        self.tmp = Path(tempfile.mkdtemp())
        self.spec = self.tmp / "spec"
        self.spec.mkdir()
        (self.spec / "create-ticket.md").write_text(text, encoding="utf-8")
        rows = spec_rows(self.spec, "create-ticket.md")
        self.ids = sorted(rows)
        # 観点：本物の k/op-gate.json の観点に、この写しに出る観点を全部足す（観点の外で読み飛ばされる行を無くす）
        views = json.loads(CFG.read_text(encoding="utf-8"))["evidence_views"]
        views = list(dict.fromkeys(views + sorted({r["view"] for r in rows.values()})))
        (self.spec / "op-gate.json").write_text(json.dumps({"evidence_views": views, "reports": []}), encoding="utf-8")
        (self.tmp / "tickets.json").write_text(json.dumps({"tickets": []}), encoding="utf-8")
        self.rows_in = self.tmp / "rows.spec.ts"
        self.rows_in.write_text("".join(f'test("{rid}", async () => {{}});\n' for rid in self.ids), encoding="utf-8")

    def gate(self) -> dict:
        r = subprocess.run([PY, GATE, "--spec", str(self.spec), "--tickets", str(self.tmp / "tickets.json"),
                            "--rows-in", str(self.rows_in), "--pending-from-report", "--json"],
                           capture_output=True, text=True, cwd=self.tmp)
        try:
            return json.loads(r.stdout)
        except json.JSONDecodeError:
            raise AssertionError(f"op_gate の出力が JSON でない（終わり {r.returncode}）：{r.stdout[-400:]} {r.stderr[-400:]}")

    def unreadable(self) -> list[str]:
        out = self.gate()
        return [f for f in out["fails"] if UNREADABLE in f]

    def close(self) -> None:
        shutil.rmtree(self.tmp, ignore_errors=True)


def with_result(text: str, rid: str, result: str) -> str:
    """行 rid の結果の欄（8 番目）だけを result に替えた写し"""
    out = []
    for ln in text.splitlines(keepends=True):
        if ln.startswith(f"| {rid} |"):
            c = ln.rstrip("\n").strip().strip("|").split("|")
            c[7] = f" {result} " if result else "  "
            ln = "|" + "|".join(c) + "|\n"
        out.append(ln)
    return "".join(out)


class CreateTicketResultForm(unittest.TestCase):
    def setUp(self):
        self.text = SPEC.read_text(encoding="utf-8")

    def test_K1546_CI_001_no_replaced_marks(self):
        self.assertEqual(bad_lines(self.text), [], "create-ticket.md に「未（K-… で替えた）」の形が残る行")

    def test_K1546_CI_002_rows_readable(self):
        rows = spec_rows(SPEC_DIR, "create-ticket.md")
        missing = sorted(set(ROWS17) - set(rows))
        self.assertEqual(missing, [], "17 行のうち、op_gate の読み方で読めない（無い・欄の数が足りない）行")
        bad = {rid: rows[rid]["result"] for rid in ROWS17
               if rows[rid]["result"] and not rows[rid]["result"].startswith(READABLE_HEADS)}
        self.assertEqual(bad, {}, "結果の欄が空でも読める形でもない行")
        task = {rid: rows[rid]["task"] for rid in ROWS17 if rows[rid]["task"] != ROWS17[rid]}
        self.assertEqual(task, {}, "タスクの欄が元と違う行（手で書き写して欄がずれた）")
        empty = [rid for rid in ROWS17 if not rows[rid]["item"]]
        self.assertEqual(empty, [], "テスト項目が空の行")

    def test_K1546_CI_003_op_gate_reads_all(self):
        box = Box(self.text)
        try:
            self.assertGreaterEqual(len(box.ids), len(ROWS17))
            out = box.gate()
            self.assertEqual([f for f in out["fails"] if UNREADABLE in f], [])
            self.assertEqual(out["stats"]["checked"], len(box.ids), "照らした行の数が create-ticket.md の行の数と違う（読み飛ばした行がある）")
        finally:
            box.close()

    def test_K1546_CI_004_bad_form_is_caught(self):
        text = with_result(with_result(self.text, "K60-UI-009", "未（K-1443 で替えた）"), "K60-UI-025", "未（K-1470 で替えた）")
        self.assertEqual(sorted(bad_lines(text)), ["K60-UI-009", "K60-UI-025"])
        box = Box(text)
        try:
            got = box.unreadable()
            self.assertEqual(len(got), 2, got)
            self.assertTrue(any("K60-UI-009" in f for f in got), got)
            self.assertTrue(any("K60-UI-025" in f for f in got), got)
        finally:
            box.close()

    def test_K1546_CI_005_readable_forms_pass(self):
        text = self.text
        for rid, res in (("K60-UI-009", ""), ("K60-UI-010", "PASS（CI 305e80b）"),
                         ("K60-UI-017", "BLOCKED（実装待ち：K-1470）"), ("K60-UI-019", "N/A（この画面に無い）")):
            text = with_result(text, rid, res)
        self.assertEqual(bad_lines(text), [])
        box = Box(text)
        try:
            self.assertEqual(box.unreadable(), [])
        finally:
            box.close()


if __name__ == "__main__":
    unittest.main(verbosity=2)
