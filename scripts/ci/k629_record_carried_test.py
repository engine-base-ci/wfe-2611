#!/usr/bin/env python3
"""K-629 の試験：本線の木で spec-sync の監査（台帳の全段）が全部緑になり、写しの spec_sync_record.py write が書いた
印つきの記録をこの葉が運ぶ。K-621（スキルの道具の写し・G27 が記録の印を見る）と同じ段で入れる。

  python3 scripts/ci/k629_record_carried_test.py      行 ID は K629-CAR-NNN（11_tickets/K-629.md の行の表と 1 対 1）

決まり：
  ・運ぶ記録は .qa/spec-sync/<名前>/result.json の並びの最後で、spec_sync_record.py write が書いた物（written_by が一致）。手で書かない
  ・status は `PASS（<台帳の段を・でつないだ物> すべて緑）`、checks は台帳（scripts/spec-sync/audit-manifest.yaml）の段が順に全部 pass
  ・sources_sha256 は地図の正本（01_hearing/決定ログ_進行中.md）1 つの 16 進 64 字。今の決定ログと同じかは、G65 に『今の全体』を
    入れない決め（PM 2026-11-21）により、CI の G27 の段の頭（spec_sync_record.py check）が見る。ここでは見ない
  ・記録に「前からの穴・対象外」の言い訳は無い
  ・手順 1（使い捨ての DB）の失敗と後片付けの失敗は L を赤にし、write は記録を書かず 1（作りものの根の監査の JSON で L を fail にして流す）
  ・手順 2（記録を書く）の失敗：同じ名前の記録が在る・正本が無いときは、何も書かず 1（作りものの根で write を流す）
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import glob
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

import yaml

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
LOG = "01_hearing/決定ログ_進行中.md"
TOOL = ROOT / "scripts" / "spec-sync" / "spec_sync_record.py"   # K-621 が写す道具（この葉は K-621 に積んで作る）
LAST_HAND = "2026-11-07"   # 写しの check が最後と読む（道の文字列の並び）手書きの記録


def tiers() -> list[str]:
    man = yaml.safe_load((ROOT / "scripts" / "spec-sync" / "audit-manifest.yaml").read_text(encoding="utf-8"))
    return [str(t["id"]) for t in man["tiers"]]


def records() -> list[pathlib.Path]:
    """写しの spec_sync_record.py check と同じ並び（道の文字列のまま並べる。Path で並べると段ごとに比べて最後が変わる）"""
    return [pathlib.Path(p) for p in sorted(glob.glob(str(ROOT / ".qa" / "spec-sync" / "*" / "result.json")))]


def last_record() -> dict:
    return json.loads(records()[-1].read_text(encoding="utf-8"))


def mini_root(tc: unittest.TestCase, with_log: bool, fail: dict | None = None) -> tuple[pathlib.Path, pathlib.Path]:
    """作りものの根：依存マップ（正本は決定ログ 1 つ）・決定ログ（with_log のときだけ）と、台帳の全段が pass の監査の JSON"""
    tmp = tempfile.TemporaryDirectory()
    tc.addCleanup(tmp.cleanup)
    root = pathlib.Path(tmp.name)
    (root / "spec-dependencies.yaml").write_text(
        "decision_traceability:\n  sources:\n    - file: " + LOG + "\n", encoding="utf-8")
    if with_log:
        (root / LOG).parent.mkdir(parents=True)
        (root / LOG).write_text("# 決定ログ\n", encoding="utf-8")
    payload = root / "payload.json"
    ext = {t: {"status": "pass"} for t in tiers()}
    ext.update(fail or {})
    payload.write_text(json.dumps({"external_tiers": ext}, ensure_ascii=False), encoding="utf-8")
    return root, payload


def write(root: pathlib.Path, payload: pathlib.Path, day: str) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, str(TOOL), "write", "--project-root", str(root), "--payload", str(payload),
                           "--day", day, "--change", "試験"], capture_output=True, text=True, cwd=root)


class CarriedTest(unittest.TestCase):
    def test_K629_CAR_001_the_last_record_was_written_by_the_tool_and_says_pass(self) -> None:
        d = last_record()
        self.assertEqual(d.get("written_by"), "spec_sync_record.py write")
        self.assertEqual(d["status"], "PASS（" + "・".join(tiers()) + " すべて緑）")

    def test_K629_CAR_002_every_tier_of_the_manifest_is_in_the_record_and_green(self) -> None:
        d = last_record()
        self.assertEqual([c["tier"] for c in d["checks"]], tiers())
        self.assertEqual(tiers(), ["A", "B", "C", "D", "F", "G", "H", "T", "P", "L"])
        self.assertTrue(all(c["status"] == "pass" for c in d["checks"]))

    def test_K629_CAR_003_the_record_makes_no_excuse_about_out_of_scope_holes(self) -> None:
        text = json.dumps(last_record(), ensure_ascii=False)
        for bad in ("対象外", "前からの穴", "前からの"):
            self.assertNotIn(bad, text)

    def test_K629_CAR_004_the_record_is_newer_than_the_hand_written_ones_and_stamped(self) -> None:
        names = [p.parent.name for p in records()]
        self.assertGreater(names[-1], LAST_HAND)
        stamps = last_record().get("sources_sha256")
        self.assertIsInstance(stamps, dict)
        self.assertEqual(sorted(stamps), [LOG])
        self.assertRegex(str(stamps[LOG]), r"^[0-9a-f]{64}$")

    def test_K629_CAR_005_g65_place_holds_this_test_exactly_once(self) -> None:
        hits = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt") if "k629_record_carried_test.py" in p.read_text(encoding="utf-8")]
        self.assertEqual(hits, ["K-629.txt"])


    def test_K629_CAR_006_step1_fails_when_the_throwaway_db_cannot_be_made_and_nothing_is_written(self) -> None:
        # 手順 1 の失敗：管理 DB につなげない → 使い捨ての DB の道具は命令を流さず 1（L が赤）→ write は記録を書かず 1
        env = {k: v for k, v in os.environ.items() if k not in ("DATABASE_URL", "AUTH_DATABASE_URL")}
        env["DATABASE_URL_ADMIN"] = "postgres://postgres:postgres@127.0.0.1:1/postgres"
        r = subprocess.run(["node", str(ROOT / "scripts" / "ci" / "db_fresh_run.mjs"), "--", sys.executable, "-c", "print('RAN')"],
                           capture_output=True, text=True, cwd=ROOT, env=env, timeout=120)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr[-300:])
        self.assertNotIn("RAN", r.stdout)
        root, payload = mini_root(self, with_log=True, fail={"L": {"status": "fail", "detail": "使い捨ての DB を作れない"}})
        w = write(root, payload, "2026-11-30-pm-sync")
        self.assertEqual(w.returncode, 1, w.stdout + w.stderr)
        self.assertIn("L（fail）", w.stdout)
        self.assertFalse((root / ".qa" / "spec-sync").exists())

    def test_K629_CAR_007_step1_cleanup_fails_and_the_last_record_stays_the_old_one(self) -> None:
        # 手順 1 の後片付けの失敗：捨てられない → L が赤 → write は記録を書かず 1。前の記録が並びの最後のまま（書き直しから）
        root, payload = mini_root(self, with_log=True, fail={"L": {"status": "fail", "detail": "使い捨ての DB を捨てられない"}})
        old = root / ".qa" / "spec-sync" / LAST_HAND / "result.json"
        old.parent.mkdir(parents=True)
        old.write_text('{"status": "前の記録"}\n', encoding="utf-8")
        w = write(root, payload, "2026-11-30-pm-sync")
        self.assertEqual(w.returncode, 1, w.stdout + w.stderr)
        self.assertIn("L（fail）", w.stdout)
        self.assertEqual(sorted(p.name for p in (root / ".qa" / "spec-sync").iterdir()), [LAST_HAND])
        self.assertEqual(old.read_text(encoding="utf-8"), '{"status": "前の記録"}\n')

    def test_K629_CAR_008_step2_fails_when_a_record_of_the_same_name_exists(self) -> None:
        root, payload = mini_root(self, with_log=True)
        old = root / ".qa" / "spec-sync" / "2026-11-30-pm-sync" / "result.json"
        old.parent.mkdir(parents=True)
        old.write_text('{"status": "前の記録"}\n', encoding="utf-8")
        r = write(root, payload, "2026-11-30-pm-sync")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("同じ名前の記録が在る", r.stdout)
        self.assertEqual(old.read_text(encoding="utf-8"), '{"status": "前の記録"}\n')   # 上書きしない
        self.assertEqual(sorted(p.name for p in (root / ".qa" / "spec-sync").iterdir()), ["2026-11-30-pm-sync"])

    def test_K629_CAR_009_step2_fails_without_the_source_and_writes_nothing(self) -> None:
        root, payload = mini_root(self, with_log=False)
        r = write(root, payload, "2026-11-30-pm-sync")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("正本が無い", r.stdout)
        self.assertFalse((root / ".qa" / "spec-sync").exists())


if __name__ == "__main__":
    unittest.main()
