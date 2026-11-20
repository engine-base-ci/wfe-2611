#!/usr/bin/env python3
"""K-628 の試験：spec-sync の記録（.qa/spec-sync/<日付>/result.json）を、監査の出力から機械で書く道具 write_record.py。
手で「PASS」と書いた記録を作らない（2026-10-20 に「前からの穴・対象外」と手で書いて緑にして指摘された）。

  python3 scripts/ci/k628_write_record_test.py      行 ID は K628-REC-NNN（11_tickets/K-628.md の行の表と 1 対 1）

決まり（scripts/spec-sync/write_record.py）：
  ・使い方：python3 scripts/spec-sync/write_record.py --project-root <根> [--payload <監査の JSON>] [--day <名前>] [--change <文>] [--dry-run]
  ・--payload が無ければ、同じフォルダの spec-validator.py --project-root <根> --json-output を流して出力を使う（試験は --payload で渡す）
  ・監査の 10 段（A・B・C・D・F・G・H・L・P・T）が全部あり、全部 pass のときだけ書く。1 つでも fail・欠け・skipped のままなら 1 で終わり、何も書かない
    （builtin の A・B・C が skipped でも、external_tiers の同じ段が pass なら pass。F は tier_f_downstream_coverage）
  ・書く記録：written_by は `scripts/spec-sync/write_record.py`、status は `PASS（A・B・C・D・F・G・H・L・P・T すべて緑）`、checks は段ごとに {tier, status: pass, detail}、run_id・executed_at・change
  ・印（decision_log_sha256）は scripts/ci/pipeline-next.py の log_fingerprint と同じ計算で、書く前に作って最初から入れる（書いてから押さない）。作れなければ何も書かず 1 で終わる
  ・同じ名前の記録が在れば上書きしない（1 で終わる）。--day の既定は今日の日付（YYYY-MM-DD）
  ・--status のような「PASS と書かせる」引数は持たない
作りものの根は tempfile の中に作る。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
WRITER = ROOT / "scripts" / "spec-sync" / "write_record.py"
PIPE = ROOT / "scripts" / "ci" / "pipeline-next.py"
LOG_REL = "01_hearing/決定ログ_進行中.md"
EXTERNAL = ("A", "B", "C", "D", "G", "H", "L", "P", "T")


def payload(**over: str) -> dict:
    ext = {t: {"status": "pass", "failures": [], "name": t, "blocking": True} for t in EXTERNAL}
    for k, v in over.items():
        if k == "F":
            continue
        if v == "absent":
            ext.pop(k, None)
        else:
            ext[k] = {"status": v, "failures": ["x"] if v == "fail" else [], "name": k, "blocking": True}
    return {
        "executed_at": "2026-11-21T00:00:00Z",
        "tier_a_numeric_consistency": {"status": "skipped", "checks": []},
        "tier_b_cross_reference": {"status": "skipped", "checks": []},
        "tier_c_deprecated_terms": {"status": "skipped", "checks": []},
        "tier_f_downstream_coverage": {"status": over.get("F", "pass"), "checks": [], "failures": []},
        "external_tiers": ext,
        "overall": "pass" if all(v == "pass" for v in over.values()) else "fail",
        "summary": "",
    }


class Root:
    def __init__(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = pathlib.Path(self.tmp.name)
        (self.dir / LOG_REL).parent.mkdir(parents=True)
        (self.dir / LOG_REL).write_bytes("# 決定ログ\n§1 決めたこと\n".encode("utf-8"))

    def run(self, p: dict, *extra: str) -> subprocess.CompletedProcess:
        pf = self.dir / "payload.json"
        pf.write_text(json.dumps(p, ensure_ascii=False), encoding="utf-8")
        return subprocess.run([sys.executable, str(WRITER), "--project-root", str(self.dir), "--payload", str(pf), "--day", "2026-11-21", *extra],
                              capture_output=True, text=True, cwd=ROOT)

    def records(self) -> list[pathlib.Path]:
        return sorted((self.dir / ".qa" / "spec-sync").glob("*/result.json"))


class WriteRecordTest(unittest.TestCase):
    def root(self) -> Root:
        r = Root()
        self.addCleanup(r.tmp.cleanup)
        return r

    def test_K628_REC_001_all_ten_tiers_pass_writes_a_stamped_pass_record(self) -> None:
        r = self.root()
        out = r.run(payload())
        self.assertEqual(out.returncode, 0, out.stderr[-400:] + out.stdout[-400:])
        recs = r.records()
        self.assertEqual([p.parent.name for p in recs], ["2026-11-21"])
        d = json.loads(recs[0].read_text(encoding="utf-8"))
        self.assertEqual(d["status"], "PASS（A・B・C・D・F・G・H・L・P・T すべて緑）")
        self.assertEqual(d["written_by"], "scripts/spec-sync/write_record.py")
        self.assertEqual([c["tier"] for c in d["checks"]], ["A", "B", "C", "D", "F", "G", "H", "L", "P", "T"])
        self.assertTrue(all(c["status"] == "pass" and c.get("detail") for c in d["checks"]))
        want = hashlib.sha256((r.dir / LOG_REL).read_bytes().replace(b"\r\n", b"\n")).hexdigest()
        self.assertEqual(d["decision_log_sha256"], want)

    def test_K628_REC_002_one_failing_tier_writes_nothing_and_says_which(self) -> None:
        for tier in ("D", "G", "L", "P"):
            r = self.root()
            out = r.run(payload(**{tier: "fail"}))
            self.assertEqual(out.returncode, 1, tier)
            self.assertEqual(r.records(), [], f"{tier} が赤なのに記録を書いた")
            self.assertIn(tier, out.stdout + out.stderr)

    def test_K628_REC_003_a_missing_tier_writes_nothing(self) -> None:
        r = self.root()
        out = r.run(payload(L="absent"))
        self.assertEqual(out.returncode, 1)
        self.assertEqual(r.records(), [])
        self.assertIn("L", out.stdout + out.stderr)

    def test_K628_REC_004_f_failing_or_a_skipped_external_tier_is_not_green(self) -> None:
        r = self.root()
        out = r.run(payload(F="fail"))
        self.assertEqual(out.returncode, 1)
        self.assertEqual(r.records(), [])
        r2 = self.root()
        p = payload()
        p["external_tiers"]["T"]["status"] = "skipped"
        self.assertEqual(r2.run(p).returncode, 1)
        self.assertEqual(r2.records(), [])

    def test_K628_REC_005_the_written_record_passes_check_spec_sync(self) -> None:
        r = self.root()
        self.assertEqual(r.run(payload()).returncode, 0)
        chk = subprocess.run([sys.executable, str(PIPE), "check-spec-sync", "--root", str(r.dir)], capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(chk.returncode, 0, chk.stdout + chk.stderr)
        self.assertTrue(chk.stdout.startswith("OK"), chk.stdout)

    def test_K628_REC_006_an_existing_record_of_the_same_name_is_not_overwritten(self) -> None:
        r = self.root()
        self.assertEqual(r.run(payload()).returncode, 0)
        first = r.records()[0].read_bytes()
        out = r.run(payload(), "--change", "別の文")
        self.assertEqual(out.returncode, 1)
        self.assertEqual(r.records()[0].read_bytes(), first)

    def test_K628_REC_007_dry_run_writes_nothing_even_when_all_green(self) -> None:
        r = self.root()
        out = r.run(payload(), "--dry-run")
        self.assertEqual(out.returncode, 0, out.stderr[-300:])
        self.assertEqual(r.records(), [])
        self.assertIn("PASS", out.stdout)

    def test_K628_REC_008_no_argument_can_make_it_write_pass(self) -> None:
        h = subprocess.run([sys.executable, str(WRITER), "--help"], capture_output=True, text=True, cwd=ROOT).stdout
        self.assertNotIn("--status", h)
        self.assertIn("--payload", h)
        self.assertIn("spec-validator.py", h)
        r = self.root()
        out = r.run(payload(D="fail"), "--status", "PASS")
        self.assertNotEqual(out.returncode, 0)
        self.assertEqual(r.records(), [])

    def test_K628_REC_009_g65_place_holds_this_test_exactly_once(self) -> None:
        hits = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt") if "k628_write_record_test.py" in p.read_text(encoding="utf-8")]
        self.assertEqual(hits, ["K-628.txt"])


if __name__ == "__main__":
    unittest.main()
