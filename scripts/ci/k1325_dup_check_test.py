#!/usr/bin/env python3
"""K-1325「写しの検出（ci/dup_check.py）を Kaname の CI に入れる」の自己試験。

行 ID（K1325-DUP-…）は 11_tickets/K-1325.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。

試験が決める形：
  ci/dup_check.py（スキル ticket-flow の assets/ci/dup_check.py の写し・CI の台にスキルは無い）を、設定 ci/dup-check.json と
  台帳 ci/dup-ledger.md で、CI の spec の段（G75）が流す。台帳の「猶予」の行は K-1325 が作った 131 行より増やさない（減らすだけ）
"""
from __future__ import annotations

import importlib.util
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
TOOL = ROOT / "ci" / "dup_check.py"
CFG = ROOT / "ci" / "dup-check.json"
LEDGER = ROOT / "ci" / "dup-ledger.md"
CMD = "python3 ci/dup_check.py --config ci/dup-check.json --junit junit/dup-check.xml"
GRACE_MAX = 131   # K-1325 が台帳を作ったときの猶予の行の数（減らすだけ）
PLANS = ("A1", "A2", "B", "C1", "C2", "C3", "D")


def tool():
    spec = importlib.util.spec_from_file_location("dup_check_k1325", TOOL)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def ledger_rows() -> list[str]:
    return [ln for ln in LEDGER.read_text(encoding="utf-8").splitlines() if re.match(r"^\s*[-*]\s+", ln)]


class DupCheckTest(unittest.TestCase):
    def test_K1325_DUP_001_tool_is_the_skill_copy(self) -> None:
        """道具は ci/dup_check.py に在り、設定の既定の置き場・判定の関数を持つ（スキルの写しを直さずに置く）"""
        m = tool()
        self.assertEqual(m.DEFAULT_CONFIG, "ci/dup-check.json")
        for name in ("find_copies", "judge", "read_ledger", "config_problems", "main"):
            self.assertTrue(callable(getattr(m, name, None)), name)

    def test_K1325_DUP_002_config_reads_app_code_only(self) -> None:
        """設定：6 行から・画面と口と PC と packages の中身を読み、試験・生成物・下絵の頁・契約の生成物は読まない。形の誤り 0"""
        cfg = json.loads(CFG.read_text(encoding="utf-8"))
        self.assertEqual(tool().config_problems(cfg), [])
        self.assertEqual(cfg["min_lines"], 6)
        self.assertEqual(cfg["ledger"], "ci/dup-ledger.md")
        for g in ("apps/web/features/**/*.tsx", "apps/api/src/**/*.ts", "apps/bridge/src/**/*.ts", "packages/*/src/**/*.ts"):
            self.assertIn(g, cfg["include"])
        for g in ("**/*.test.ts", "**/*.spec.ts", "**/*.generated.ts", "apps/web/app/(dev)/**", "packages/contracts/src/**"):
            self.assertIn(g, cfg["exclude"])

    def test_K1325_DUP_003_real_tree_is_green(self) -> None:
        """本物の木で流すと終わりの値 0・JUnit は 1 件で失敗 0・読んだファイルは 1000 以上（何も読まずに緑にしない）"""
        with tempfile.TemporaryDirectory() as d:
            out = pathlib.Path(d) / "dup-check.xml"
            r = subprocess.run([sys.executable, str(TOOL), "--config", "ci/dup-check.json", "--root", str(ROOT), "--junit",
                                str(out)], cwd=ROOT, capture_output=True, text=True, timeout=300)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            xml = out.read_text(encoding="utf-8")
        self.assertIn('failures="0"', xml)
        n = int(re.search(r"写しの検出（(\d+) ファイル）", xml).group(1))
        self.assertGreaterEqual(n, 1000)

    def test_K1325_DUP_004_new_copy_with_this_config_is_red(self) -> None:
        """同じ設定の形で、台帳に無い 6 行の写しを 2 つの画面のファイルに置くと終わりの値 1・赤の文に 2 つのファイル"""
        body = "".join(f"const line{i} = compute({i}, 'x');\n" for i in range(6))
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d)
            for rel in ("apps/web/features/F1/a.ts", "apps/web/features/F2/b.ts"):
                (root / rel).parent.mkdir(parents=True, exist_ok=True)
                (root / rel).write_text(f"// {rel}\n{body}", encoding="utf-8")
            (root / "ci").mkdir()
            cfg = json.loads(CFG.read_text(encoding="utf-8"))
            (root / "ci" / "dup-check.json").write_text(json.dumps(cfg), encoding="utf-8")
            (root / "ci" / "dup-ledger.md").write_text("# 台帳\n", encoding="utf-8")
            r = subprocess.run([sys.executable, str(TOOL), "--root", str(root)], capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("apps/web/features/F1/a.ts", r.stdout)
        self.assertIn("apps/web/features/F2/b.ts", r.stdout)

    def test_K1325_DUP_005_every_ledger_row_has_a_kind_and_a_reason(self) -> None:
        """台帳の行はどれも「わざと分ける：<訳>」か「猶予：案 <名前>（…）でまとめて消す」。訳は 15 字以上・案の名前は決めた 7 つのどれか"""
        rows = ledger_rows()
        self.assertTrue(rows)
        for ln in rows:
            m = re.search(r"\s(?:—|--)\s+(.*)$", ln)
            self.assertIsNotNone(m, ln)
            why = m.group(1)
            if why.startswith("わざと分ける："):
                self.assertGreaterEqual(len(why) - len("わざと分ける："), 15, ln)
            else:
                pm = re.match(r"猶予：案 (\w+)（", why)
                self.assertIsNotNone(pm, ln)
                self.assertIn(pm.group(1), PLANS, ln)

    def test_K1325_DUP_006_grace_rows_only_shrink(self) -> None:
        """猶予の行は 131 行より増えない（新しい写しは部品にまとめるか、わざと分ける訳を書く）"""
        grace = [ln for ln in ledger_rows() if "— 猶予：" in ln]
        self.assertLessEqual(len(grace), GRACE_MAX)

    def test_K1325_DUP_007_wired_into_ci_once(self) -> None:
        """CI の spec の段に命令がちょうど 1 回・作り手の G75・自己試験の置き場・設定 copy_check・地図の行"""
        wf = (ROOT / ".github/workflows/v3-gate.yml").read_text(encoding="utf-8")
        self.assertEqual(wf.count(CMD), 1)
        jobs = list(re.finditer(r"^  ([a-z0-9-]+):\s*$", wf, re.M))
        at = wf.index(CMD)
        job = [m.group(1) for m in jobs if m.start() < at][-1]
        self.assertEqual(job, "spec")   # 組み立てを待たない段（spec の組は static を待たずに流れ、JUnit は junit-spec に入る）
        self.assertIn('"id": 75', (ROOT / "05_flow/build_testplan.py").read_text(encoding="utf-8"))
        g65 = (ROOT / "scripts/ci/g65.d/K-1325.txt").read_text(encoding="utf-8").split()
        self.assertEqual(" ".join(g65), "python3 scripts/ci/k1325_dup_check_test.py")
        self.assertRegex((ROOT / "ticket-flow.yaml").read_text(encoding="utf-8"), r"(?m)^copy_check:\s*ci/dup-check\.json\b")
        deps = (ROOT / "spec-dependencies.yaml").read_text(encoding="utf-8")
        self.assertIn("- file: ci/dup-check.json", deps)
        self.assertIn("- file: ci/dup-ledger.md", deps)


if __name__ == "__main__":
    unittest.main()
