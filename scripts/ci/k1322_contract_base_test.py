#!/usr/bin/env python3
"""K-1322 の試験：契約の破壊的変更の検査（G11・scripts/ci/contract.mjs check）が、本線を比べる元にして本当に比べる。

  python3 scripts/ci/k1322_contract_base_test.py      行 ID は K1322-G11-NNN（11_tickets/K-1322.md の行の表と 1 対 1）

赤の原因（切る段の実測・2026-11-29）：
  ・比べる元の openapi.yaml を git show で読むとき、子プロセスの出力の上限（node の既定 1 MB）を超えると例外になり、
    握りつぶして「(比較元なし)」＝比べずに緑にしていた。openapi.yaml は 2026-11-07（K-60）に 1 MB を超え（今は 1.7 MB）、
    CI の G11 はそれから毎回「比較元 (比較元なし)」で何も比べていなかった
  ・比べる元の既定が字の `main`。手元の main の枝は 2026-11-01 の古い版で（小さいので読める）、本線と比べずに古い版と比べて赤
決まり：
  ・比べる元の既定は本線（origin/main）。`check <比べる元>` で替えられる
  ・比べる元の版が無い（git が読めない名前）は赤（黙って比べずに緑にしない）。比べる元の版に openapi.yaml が無いだけなら「比較元なし」で比べない
  ・「無いだけ」は版の木に道が在るか（git ls-tree）で決める。道が在るのに読めない（git show が落ちる）は赤
  ・大きな openapi.yaml（1 MB を超える）でも比べる
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import json
import pathlib
import shutil
import subprocess
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
CONTRACT = ROOT / "scripts" / "ci" / "contract.mjs"
PAD = "  description: '" + ("あ" * 400_000) + "'\n"   # 1.2 MB を超える（UTF-8 で 3 バイト × 40 万）
YAML = ("openapi: 3.1.0\ninfo:\n" + PAD + "paths:\n"
        "  /api/v1/things:\n    get:\n      operationId: listThings\n"
        "  /api/v1/things/{id}:\n    delete:\n      operationId: deleteThing\n")


def check(root: pathlib.Path, base: str | None) -> dict:
    """contract.mjs の check(root, base) を呼んだ答え（base が None なら引数を渡さない＝既定）"""
    code = ("const m = await import(process.argv[1]);"
            "const r = process.argv[3] === '-' ? m.check(process.argv[2]) : m.check(process.argv[2], process.argv[3]);"
            "console.log(JSON.stringify({base: r.base, bad: r.bad}));")
    out = subprocess.run(["node", "--input-type=module", "-e", code, CONTRACT.as_uri(), str(root), base if base is not None else "-"],
                         capture_output=True, text=True)
    if out.returncode != 0:
        raise AssertionError(out.stderr[-800:])
    return json.loads(out.stdout.strip().splitlines()[-1])


def repo(tc: unittest.TestCase, first: str) -> pathlib.Path:
    tmp = tempfile.TemporaryDirectory()
    tc.addCleanup(tmp.cleanup)
    root = pathlib.Path(tmp.name)
    (root / "08_api").mkdir()
    (root / "scripts" / "ci").mkdir(parents=True)   # 行の決まり（契約の印の元）は本物を写す（contract.test.mjs と同じ）
    shutil.copy(ROOT / "scripts" / "ci" / "row_rules.mjs", root / "scripts" / "ci" / "row_rules.mjs")
    (root / "08_api" / "openapi.yaml").write_text(first, encoding="utf-8")
    git = ["git", "-c", "user.name=t", "-c", "user.email=t@example.com"]
    subprocess.run(["git", "init", "-q"], cwd=root, check=True)
    subprocess.run(git + ["add", "-A"], cwd=root, check=True)
    subprocess.run(git + ["commit", "-qm", "base"], cwd=root, check=True)
    subprocess.run(["git", "branch", "-M", "trunk"], cwd=root, check=True)
    subprocess.run(["git", "update-ref", "refs/remotes/origin/main", "HEAD"], cwd=root, check=True)
    return root


def breaks(r: dict) -> list[str]:
    return [b for b in r["bad"] if b.startswith("破壊的変更")]


class ContractBaseTest(unittest.TestCase):
    def test_K1322_G11_001_a_big_base_file_is_really_compared(self) -> None:
        root = repo(self, YAML)
        self.assertGreater((root / "08_api" / "openapi.yaml").stat().st_size, 1024 * 1024)
        (root / "08_api" / "openapi.yaml").write_text(YAML.split("  /api/v1/things/{id}:")[0], encoding="utf-8")
        r = check(root, "trunk")
        self.assertEqual(r["base"], "trunk")
        self.assertTrue(any("/api/v1/things/{id}" in b for b in breaks(r)), r["bad"])

    def test_K1322_G11_002_the_same_big_file_has_no_breaking_change(self) -> None:
        root = repo(self, YAML)
        r = check(root, "trunk")
        self.assertEqual(r["base"], "trunk")
        self.assertEqual(breaks(r), [])

    def test_K1322_G11_003_the_default_base_is_the_mainline(self) -> None:
        root = repo(self, YAML)
        (root / "08_api" / "openapi.yaml").write_text(YAML.split("  /api/v1/things/{id}:")[0], encoding="utf-8")
        r = check(root, None)
        self.assertEqual(r["base"], "origin/main")
        self.assertTrue(breaks(r), r["bad"])

    def test_K1322_G11_004_a_base_that_does_not_exist_is_red(self) -> None:
        root = repo(self, YAML)
        r = check(root, "no-such-branch")
        self.assertTrue(any("比較元" in b and "no-such-branch" in b for b in r["bad"]), r["bad"])

    def test_K1322_G11_005_a_base_without_the_file_is_not_compared_and_not_red(self) -> None:
        root = repo(self, "x\n")
        subprocess.run(["git", "rm", "-q", "--cached", "08_api/openapi.yaml"], cwd=root, check=True)
        subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-qm", "no file"], cwd=root, check=True)
        (root / "08_api" / "openapi.yaml").write_text(YAML, encoding="utf-8")
        r = check(root, "HEAD")
        self.assertEqual(r["base"], "(比較元なし)")
        self.assertFalse(any("比較元" in b for b in r["bad"]), r["bad"])

    def test_K1322_G11_006_the_command_line_compares_with_the_mainline(self) -> None:
        out = subprocess.run(["node", str(CONTRACT), "check"], capture_output=True, text=True, cwd=ROOT)
        text = out.stdout + out.stderr
        self.assertIn("比較元 origin/main", text)
        self.assertNotIn("(比較元なし)", text)
        src = CONTRACT.read_text(encoding="utf-8")
        self.assertIn("maxBuffer", src)
        self.assertNotIn('?? "main"', src)

    def test_K1322_G11_007_g65_place_holds_this_test_exactly_once(self) -> None:
        hits = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt")
                if "k1322_contract_base_test.py" in p.read_text(encoding="utf-8")]
        self.assertEqual(hits, ["K-1322.txt"])


    def test_K1322_G11_008_a_base_file_that_exists_but_cannot_be_read_is_red(self) -> None:
        root = repo(self, YAML)
        blob = subprocess.run(["git", "rev-parse", "trunk:08_api/openapi.yaml"], cwd=root, capture_output=True, text=True,
                              check=True).stdout.strip()
        loose = root / ".git" / "objects" / blob[:2] / blob[2:]
        self.assertTrue(loose.exists(), "作りものの根の blob が緩い物でない")
        loose.unlink()
        r = check(root, "trunk")
        self.assertNotEqual(r["base"], "(比較元なし)")
        self.assertTrue(any("比較元" in b and "trunk" in b for b in r["bad"]), r["bad"])


if __name__ == "__main__":
    unittest.main()
