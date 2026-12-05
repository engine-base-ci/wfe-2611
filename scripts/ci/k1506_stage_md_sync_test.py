#!/usr/bin/env python3
"""K-1506：段 v1.0.4 の締めの前に、段の枝 i/v1.0.4 に残る古いチケットの md を切る段 c/v1.0.4 の版にそろえる。
切る段で直し手が tests: → carry: に直した md は、既に段の枝に入った葉が入り直さないので段の枝の側が古いまま残り、
範囲の回 47339539644 の G53 で TO2（同じ試験が 2 つのチケットに属する）と TO3（tests: がどのファイルにも当たらない）が赤になった。
  CI-001 MDS の 32 枚が、切る段の枝の版と中身の印（git の blob）で同じ
  CI-002 G53（scripts/ci/test_owner_gate.py）を木で流し、MDS のチケットに当たる TO2・TO3 が 0（G53 が終わりまで流れたことを先に見る）
  CI-003 CI-001・CI-002 の見分け（使い捨ての木と作った G53 の行）：違う md と MDS に当たる TO2・TO3 だけを拾い、ほかは拾わない
切る段の版の中身は写さない：比べる相手は git の枝 c/v1.0.4（手元の枝か origin/c/v1.0.4）。枝の在りかと blob の比べは K-1502 の試験の関数を使う。
寿命：段 v1.0.4 の締めのための物。台に c/v1.0.4 が無いと CI-001 は LookupError で赤。次の版の段（c/v1.0.5）の初めに、
K-1502 の試験と一緒に PM が切る直しのチケットでこの試験と結線（g65.d・ci_scope.d の K-1506）を外す。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
from k1502_stage_cut_sync_test import CUT, cut_ref, git, md_drift  # noqa: E402

IDS = ["K-444", "K-252", "K-437", "K-480", "K-1400", "K-1401", "K-1405", "K-1406", "K-1408", "K-1409",
       "K-1410", "K-1423", "K-1435", "K-1442", "K-1443", "K-1446", "K-1451", "K-1453", "K-1458", "K-1461",
       "K-1462", "K-1463", "K-1467", "K-1480", "K-1481", "K-1483", "K-1484", "K-1485", "K-1493", "K-1494",
       "K-1495", "K-1498"]
MDS = [f"11_tickets/{k}.md" for k in IDS]
GATE = "scripts/ci/test_owner_gate.py"
DONE = re.compile(r"^試験のファイル \d+ 本")


def owned_bad(lines: list[str], ids: list[str]) -> list[str]:
    """G53 の ★ の行のうち、ids のチケットに当たる TO2・TO3。
    TO3 は「TO3 K-n の tests: …」の K-n、TO2 は「TO2 <道> が 2 つ以上のチケットに属する：K-a, K-b」の ： の後の K-…"""
    want, out = set(ids), []
    for line in lines:
        s = line.strip()
        if not s.startswith("★ "):
            continue
        body = s[2:]
        if body.startswith("TO3 "):
            who = {body.split()[1]}
        elif body.startswith("TO2 ") and "：" in body:
            who = set(re.findall(r"K-\d+", body.rsplit("：", 1)[1]))
        else:
            continue
        if who & want:
            out.append(body)
    return out


def run_gate(root: pathlib.Path) -> list[str]:
    """G53 を木で流した出力の行。ほかの赤で終わりの番号が 1 でも読む。終わりの数えの行が無ければ止める（流れずに緑にしない）"""
    p = subprocess.run([sys.executable, GATE], cwd=root, capture_output=True, text=True)
    lines = p.stdout.splitlines()
    if not any(DONE.match(x) for x in lines):
        raise RuntimeError(f"G53 が終わりまで流れなかった（終わりの番号 {p.returncode}）：{p.stderr[-500:]}")
    return lines


class StageMdSyncTest(unittest.TestCase):
    def test_K1506_CI_001_md_match_cut(self) -> None:
        """K1506-CI-001 MDS の 32 枚が切る段の枝の版と同じ（blob の印）"""
        self.assertEqual(len(MDS), 32)
        self.assertEqual(md_drift(ROOT, cut_ref(ROOT), MDS), [], "切る段で直した md が段の枝で古い版のまま")

    def test_K1506_CI_002_no_to2_to3_for_ids(self) -> None:
        """K1506-CI-002 G53 を木で流し、MDS のチケットに当たる TO2・TO3 が 0"""
        self.assertEqual(owned_bad(run_gate(ROOT), IDS), [], "G53 の TO2・TO3 が古い md のまま残る")

    def test_K1506_CI_003_checks_on_throwaway(self) -> None:
        """K1506-CI-003 使い捨ての木と作った G53 の行：違う md と ids に当たる TO2・TO3 だけを拾う"""
        lines = [
            "  ★ TO3 K-1410 の tests: apps/web/tests/k/peek-kit.ts がどのファイルにも当たらない",
            "  ★ TO3 K-1491 の tests: apps/api/test/features/contract/k144.d/K-1491.ts がどのファイルにも当たらない",
            "  ★ TO2 apps/web/tests/k/k228-bands.spec.ts が 2 つ以上のチケットに属する：K-228, K-1480, K-1485",
            "  ★ TO2 apps/web/tests/k/k381-popup-layer.spec.ts が 2 つ以上のチケットに属する：K-381, K-1452",
            "  ★ TO1 apps/api/test/features/F5/x.test.ts がどのチケットにも属さない（作ったチケットの tests: に書く）",
            "  緑 TO3：出たもの ['TO3']（あるべきもの ['TO3']）",
        ]
        got = owned_bad(lines, ["K-1410", "K-1480"])
        self.assertEqual([g.split()[0] for g in got], ["TO3", "TO2"])
        self.assertIn("K-1410", got[0])
        self.assertIn("k228-bands", got[1])
        self.assertEqual(owned_bad(lines, ["K-9999"]), [])
        with tempfile.TemporaryDirectory() as d:
            r = pathlib.Path(d)
            git(r, "init", "-q", "-b", "main")
            git(r, "config", "user.email", "t@example.invalid")
            git(r, "config", "user.name", "t")
            (r / "a.md").write_text("tests: [x]\n", encoding="utf-8")
            (r / "b.md").write_text("tests: [y]\n", encoding="utf-8")
            git(r, "add", "-A")
            git(r, "commit", "-qm", "base")
            with self.assertRaises(LookupError):
                cut_ref(r)
            git(r, "checkout", "-q", "-b", CUT)
            (r / "a.md").write_text("tests: []\ncarry: [x]\n", encoding="utf-8")
            git(r, "commit", "-qam", "cut")
            git(r, "checkout", "-q", "main")
            ref = cut_ref(r)
            self.assertEqual(md_drift(r, ref, ["a.md", "b.md"]), ["a.md"])
            git(r, "checkout", ref, "--", "a.md")
            self.assertEqual(md_drift(r, ref, ["a.md", "b.md"]), [])
        with tempfile.TemporaryDirectory() as d, self.assertRaises(RuntimeError):
            run_gate(pathlib.Path(d))


if __name__ == "__main__":
    unittest.main()
