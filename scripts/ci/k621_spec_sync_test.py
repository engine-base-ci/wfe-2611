#!/usr/bin/env python3
"""K-621 の試験：spec-sync の記録を書く・古さを中身の印で見る道具を、組織のスキルの spec_sync_record.py の写しにそろえる。

  python3 scripts/ci/k621_spec_sync_test.py      行 ID は K621-SYNC-NNN（11_tickets/K-621.md の行の表と 1 対 1）

決まり：
  ・道具は scripts/spec-sync/spec_sync_record.py（スキルの assets/scripts の写し）だけ。自前の check-spec-sync・write_record.py・
    decision_log_sha256・stamp-spec-sync は持たない（2 本立てにしない）
  ・G27 の段は記録の確かめ（spec_sync_record.py check）→ 層の棚卸し（layer_audit.py --run）の順。S07b の done_when も同じ命令
  ・記録の確かめを layer_checks（L）に入れない（write は L の緑を要るので、入れると正本が変わった後に抜けられなくなる）
  ・写しは手で直さない（README の「写した版の印」の sha256 と同じ）。Kaname 固有の tier_h の X-NN の表の読み方は残す
    （tier_d の mock_only は前からの試験 k624_d6_mock_only_test.py が見る）
  ・スキルの置き場（~/.claude/skills）は読まない（CI の台に無い）
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

import yaml

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SYNC = ROOT / "scripts" / "spec-sync"
TOOL = SYNC / "spec_sync_record.py"
PIPE = ROOT / "scripts" / "ci" / "pipeline-next.py"
LOG = "01_hearing/決定ログ_進行中.md"
CHECK_CMD = "python3 scripts/spec-sync/spec_sync_record.py check --project-root ."
COPIED = ["spec_sync_record.py", "spec-validator.py", "tier_g.py", "project_audit.py", "audit-manifest.yaml"]
GONE = ["check-spec-sync", "decision_log_sha256", "stamp-spec-sync", "write_record"]


def load(name: str, path: pathlib.Path):
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def manifest_tiers() -> list[dict]:
    return yaml.safe_load((SYNC / "audit-manifest.yaml").read_text(encoding="utf-8"))["tiers"]


def payload(**over: str) -> dict:
    """監査の出力の形（spec-validator.py --json-output）：script の段は external_tiers、builtin の段は本体の欄。"""
    body: dict = {"executed_at": "2026-11-29T00:00:00Z", "external_tiers": {}}
    for t in manifest_tiers():
        tid = str(t["id"])
        st = over.get(tid, "pass")
        if t.get("kind") == "builtin":
            if st != "absent":
                body[str(t["symbol"])] = {"status": st}
        elif st != "absent":
            body["external_tiers"][tid] = {"status": st}
    return body


def sha(data: bytes) -> str:
    return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()


class Root:
    """作りものの根：日本語の名前の決定ログと、それを正本と名指しする地図。"""

    def __init__(self, tc: unittest.TestCase) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        tc.addCleanup(self.tmp.cleanup)
        self.dir = pathlib.Path(self.tmp.name)
        (self.dir / LOG).parent.mkdir(parents=True)
        (self.dir / LOG).write_bytes("# 決定ログ\n## 1. 決めたこと\n".encode("utf-8"))
        (self.dir / "spec-dependencies.yaml").write_text(
            f"decision_traceability:\n  sources:\n  - file: {LOG}\n", encoding="utf-8")

    def cli(self, *args: str) -> subprocess.CompletedProcess:
        return subprocess.run([sys.executable, str(TOOL), *args], capture_output=True, text=True, cwd=self.dir)

    def write(self, p: dict, day: str = "2026-11-29") -> subprocess.CompletedProcess:
        pf = self.dir / f"payload-{day}.json"
        pf.write_text(json.dumps(p), encoding="utf-8")
        return self.cli("write", "--project-root", str(self.dir), "--payload", str(pf), "--day", day)

    def check(self) -> subprocess.CompletedProcess:
        return self.cli("check", "--project-root", str(self.dir))

    def records(self) -> list[pathlib.Path]:
        return sorted((self.dir / ".qa" / "spec-sync").glob("*/result.json"))


def repo_texts() -> list[tuple[str, str]]:
    files = list((ROOT / "scripts").rglob("*.py")) + list(ROOT.glob("*.yaml")) + list((ROOT / ".github" / "workflows").glob("*.yml"))
    me = pathlib.Path(__file__).resolve()
    return [(str(f.relative_to(ROOT)), f.read_text(encoding="utf-8", errors="ignore"))
            for f in files if f.is_file() and f.resolve() != me]


class SpecSyncRecordTest(unittest.TestCase):
    def test_K621_SYNC_001_the_copied_tool_has_write_check_and_fingerprint(self) -> None:
        for sub in ("write", "check", "fingerprint"):
            r = subprocess.run([sys.executable, str(TOOL), sub, "--help"], capture_output=True, text=True, cwd=ROOT)
            self.assertEqual(r.returncode, 0, sub + r.stderr)
            if sub == "write":
                for opt in ("--payload", "--day", "--dry-run"):
                    self.assertIn(opt, r.stdout)
                self.assertNotIn("--status", r.stdout)

    def test_K621_SYNC_002_the_real_map_names_only_the_decision_log(self) -> None:
        mod = load("k621_record", TOOL)
        stamps = mod.source_stamps(ROOT)
        self.assertEqual(sorted(stamps), [LOG])
        self.assertRegex(stamps[LOG], r"^[0-9a-f]{64}$")
        self.assertEqual(stamps[LOG], sha((ROOT / LOG).read_bytes()))

    def test_K621_SYNC_003_write_then_check_then_one_character_makes_it_red(self) -> None:
        r = Root(self)
        out = r.write(payload())
        self.assertEqual(out.returncode, 0, out.stdout + out.stderr)
        self.assertEqual(len(r.records()), 1)
        d = json.loads(r.records()[0].read_text(encoding="utf-8"))
        self.assertEqual(d["written_by"], "spec_sync_record.py write")
        self.assertEqual([c["tier"] for c in d["checks"]], [str(t["id"]) for t in manifest_tiers()])
        self.assertEqual([c["tier"] for c in d["checks"]], ["A", "B", "C", "D", "F", "G", "H", "T", "P", "L"])
        self.assertTrue(all(c["status"] == "pass" for c in d["checks"]))
        self.assertEqual(sorted(d["sources_sha256"]), [LOG])
        chk = r.check()
        self.assertEqual(chk.returncode, 0, chk.stdout)
        self.assertTrue(chk.stdout.startswith("OK"), chk.stdout)
        (r.dir / LOG).write_bytes((r.dir / LOG).read_bytes() + "足".encode("utf-8"))
        chk = r.check()
        self.assertEqual(chk.returncode, 1, chk.stdout)
        self.assertIn(LOG, chk.stdout)

    def test_K621_SYNC_004_swapping_mtimes_does_not_change_the_result(self) -> None:
        r = Root(self)
        self.assertEqual(r.write(payload()).returncode, 0)
        rec, log = r.records()[0], r.dir / LOG
        for log_t, rec_t in ((4102444800, 0), (0, 4102444800)):   # 2100 年と 1970 年を入れ替える
            os.utime(log, (log_t, log_t))
            os.utime(rec, (rec_t, rec_t))
            chk = r.check()
            self.assertEqual(chk.returncode, 0, chk.stdout)

    def test_K621_SYNC_005_red_audit_writes_nothing_and_unstamped_record_is_red(self) -> None:
        for tid, st in (("D", "fail"), ("L", "absent")):
            r = Root(self)
            out = r.write(payload(**{tid: st}))
            self.assertEqual(out.returncode, 1, out.stdout)
            self.assertEqual(r.records(), [])
            self.assertIn({"D": "D（fail）", "L": "L（欠け）"}[tid], out.stdout)
        r = Root(self)
        p = r.dir / ".qa" / "spec-sync" / "2026-11-07" / "result.json"
        p.parent.mkdir(parents=True)
        p.write_text(json.dumps({"status": "PASS（A・B・C すべて緑）"}, ensure_ascii=False), encoding="utf-8")
        chk = r.check()
        self.assertEqual(chk.returncode, 1)
        self.assertIn("sources_sha256", chk.stdout)

    def test_K621_SYNC_006_s07b_uses_the_skill_command_and_l_does_not_check_the_record(self) -> None:
        pipe = yaml.safe_load((ROOT / "skill-pipeline.yaml").read_text(encoding="utf-8"))
        s07b = [s for s in pipe["stages"] if s.get("id") == "S07b"]
        self.assertEqual(len(s07b), 1)
        self.assertIn(CHECK_CMD, s07b[0]["done_when"])
        self.assertNotIn("check-spec-sync", s07b[0]["done_when"])
        rows = yaml.safe_load((ROOT / "spec-dependencies.yaml").read_text(encoding="utf-8"))["layer_checks"]
        bad = [r["file"] for r in rows if "spec_sync_record.py" in str(r.get("check", "")) or "check-spec-sync" in str(r.get("check", ""))]
        self.assertEqual(bad, [], "記録の確かめを L の層に入れない")
        sp = [r for r in rows if r.get("file") == "skill-pipeline.yaml"]
        self.assertEqual(len(sp), 1)
        self.assertIn("pipeline-next.py check-staging", str(sp[0].get("check", "")))

    def test_K621_SYNC_007_g27_checks_the_record_before_the_layer_audit(self) -> None:
        text = (ROOT / "05_flow" / "build_testplan.py").read_text(encoding="utf-8")
        line = [ln for ln in text.splitlines() if '"id": 27,' in ln]
        self.assertEqual(len(line), 1)
        g27 = line[0]
        a, b = g27.find(CHECK_CMD), g27.find("scripts/ci/layer_audit.py --run")
        self.assertGreaterEqual(a, 0, "G27 の段に記録の確かめが無い")
        self.assertGreater(b, a, "記録の確かめが層の棚卸しより前に無い")
        self.assertIn("&&", g27[a:b])
        self.assertIn("pipefail", g27)
        self.assertIn("gate-logs/g27.log", g27)

    def test_K621_SYNC_008_pipeline_next_no_longer_has_check_spec_sync(self) -> None:
        text = PIPE.read_text(encoding="utf-8")
        for word in ("check-spec-sync", "getmtime", "decision_log_sha256"):
            self.assertNotIn(word, text)
        gone = subprocess.run([sys.executable, str(PIPE), "check-spec-sync"], capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(gone.returncode, 2, gone.stdout + gone.stderr)
        staging = subprocess.run([sys.executable, str(PIPE), "check-staging"], capture_output=True, text=True, cwd=ROOT)
        self.assertIn(staging.returncode, (0, 1), staging.stdout + staging.stderr)

    def test_K621_SYNC_009_no_second_record_tool_is_left(self) -> None:
        hits = [f"{rel}: {w}" for rel, text in repo_texts() for w in GONE if w in text]
        self.assertEqual(hits, [], "自前の記録の道具の名残がある（2 本立てにしない）")
        self.assertFalse((SYNC / "write_record.py").exists())

    def test_K621_SYNC_010_no_mtime_and_copies_match_the_readme_stamps(self) -> None:
        for f in sorted(SYNC.glob("*.py")):
            text = f.read_text(encoding="utf-8")
            self.assertNotIn("getmtime", text, f.name)
            self.assertNotIn("st_mtime", text, f.name)
        readme = (SYNC / "README.md").read_text(encoding="utf-8")
        for name in COPIED:
            m = re.search(rf"\|\s*`{re.escape(name)}`\s*\|\s*`([0-9a-f]{{64}})`\s*\|", readme)
            self.assertIsNotNone(m, f"README の「写した版の印」に {name} の行が無い")
            self.assertEqual(m.group(1), hashlib.sha256((SYNC / name).read_bytes()).hexdigest(),
                             f"{name} が写した版から変わっている（写しを手で直さない・写し直したら印を書き直す）")

    def test_K621_SYNC_011_tier_h_still_reads_the_x_table_columns(self) -> None:
        sys.path.insert(0, str(SYNC))
        try:
            th = load("k621_tier_h", SYNC / "tier_h.py")
        finally:
            sys.path.remove(str(SYNC))
        cases = [("2099-12-31", "有効", 0), ("2000-01-01", "有効", 1), ("2000-01-01", "廃止", 0)]
        for due, state, n_expired in cases:
            with tempfile.TemporaryDirectory() as t:
                (pathlib.Path(t) / "ledger.md").write_text(
                    "| ID | 関門 | 迂回箇所 | 理由 | 代替統制 | 期限 | 状態 |\n|---|---|---|---|---|---|---|\n"
                    f"| X-901 | C2 | `packages/auth/` | 2025-01-01 に apps/old/ から移した | 試験 | {due} | {state} |\n",
                    encoding="utf-8")
                paths, expired = th.read_ledger(t, "ledger.md")
            self.assertEqual(paths, {"packages/auth"}, (due, state))
            self.assertEqual(len(expired), n_expired, (due, state, expired))
            if n_expired:
                self.assertIn("packages/auth", expired[0])

    def test_K621_SYNC_012_g65_place_holds_this_test_and_readme_explains_the_copy(self) -> None:
        hits = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt") if "k621_spec_sync_test.py" in p.read_text(encoding="utf-8")]
        self.assertEqual(hits, ["K-621.txt"])
        readme = (SYNC / "README.md").read_text(encoding="utf-8")
        for word in ("spec_sync_record.py", "mock_only", "X-", "layer_audit.py", "trace_gate.py", "写し直す"):
            self.assertIn(word, readme)

    def test_K621_SYNC_013_write_refuses_a_map_that_checks_the_record_inside_l(self) -> None:
        r = Root(self)
        dep = r.dir / "spec-dependencies.yaml"
        dep.write_text(dep.read_text(encoding="utf-8") + "layer_checks:\n- file: x.md\n"
                       "  check: python3 scripts/spec-sync/spec_sync_record.py check --project-root .\n", encoding="utf-8")
        out = r.write(payload())
        self.assertEqual(out.returncode, 1, out.stdout)
        self.assertEqual(r.records(), [])
        self.assertIn("layer_checks", out.stdout)
        self.assertIn("x.md", out.stdout)


if __name__ == "__main__":
    unittest.main()
