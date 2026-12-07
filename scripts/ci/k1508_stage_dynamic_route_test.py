#!/usr/bin/env python3
"""K-1508：段 v1.0.4 の枝に、葉 K-1408・K-1409 の持ち物なのに一度も入らなかった下絵の行き先 [id]/page.tsx を置く。
入れるときの持ち物の当て（ticket-flow の path_hits）が道の [id] を glob の字の組と読み、carry: の道が自分自身に当たらず落ちた。
行き先の無い索引の Link href（`/dev/mock/v104-fold/${m.id}` ほか）は next build の typedRoutes の型の赤になる（範囲の回 47331448498・47339539644 の web-build）。
  CI-001 木に v104-fold/[id]/page.tsx・v104-pages/[id]/page.tsx が在り、中身の印（git の blob）が切る段の枝 c/v1.0.4 の版と同じ（＝葉 t/K-1408・t/K-1409 の版）
  CI-002 下絵の索引（apps/web/app/(dev)/dev/mock/*/page.tsx）の `/dev/mock/<名>/${…}` の行き先ごとに <名>/[…]/page.tsx が在る（行き先の無い索引が 0・索引を 27 以上見る）
  CI-003 2 本が `../mocks` の MockView を取り込み、隣の mocks.tsx が MockView を出している（置いた行き先が型で通る）
  CI-004 CI-002 の見分け（使い捨ての置き場）：行き先の無い索引を拾い、在る物と href の無い物は拾わない・切る段の枝が無ければ止まる
切る段の版の中身は写さない：比べる相手は git の枝 c/v1.0.4（手元の枝か、CI の取り込み〔fetch-depth 0〕の origin/c/v1.0.4）。
寿命：CI-001 は段 v1.0.4 の締めのための物（K-1502 と同じ・台に c/v1.0.4 が無いと LookupError で赤）。次の版の段（c/v1.0.5）の初めに PM が切る直しのチケット
「K-1508 の試験を外す」でこの試験と結線（g65.d・ci_scope.d の K-1508）を外す。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import pathlib
import re
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
CUT = "c/v1.0.4"
MOCK_DIR = "apps/web/app/(dev)/dev/mock"
PLACED = [f"{MOCK_DIR}/v104-fold/[id]/page.tsx", f"{MOCK_DIR}/v104-pages/[id]/page.tsx"]
MIN_INDEXES = 27  # 段 v1.0.4 の切る段の枝で `/dev/mock/<名>/${…}` を持つ索引の数（何も見ずに緑にしない）
HREF = re.compile(r"href=\{`/dev/mock/([^/`$]+)/\$\{")
MOCK_IMPORT = re.compile(r"""import\s*\{[^}]*\bMockView\b[^}]*\}\s*from\s*["']\.\./mocks["']""")
MOCK_EXPORT = re.compile(r"export\s+function\s+MockView\s*\(")


def git(root: pathlib.Path, *args: str) -> str:
    return subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, check=True).stdout


def cut_ref(root: pathlib.Path, name: str = CUT) -> str:
    """切る段の枝の在りか（手元の枝 → origin の枝の順）。どちらも無ければ LookupError（比べずに緑にしない）"""
    for ref in (f"refs/heads/{name}", f"refs/remotes/origin/{name}"):
        if subprocess.run(["git", "rev-parse", "-q", "--verify", f"{ref}^{{commit}}"], cwd=root, capture_output=True).returncode == 0:
            return ref
    raise LookupError(f"切る段の枝 {name} が無い（手元の refs/heads と refs/remotes/origin の両方）")


def blob_drift(root: pathlib.Path, ref: str, files: list[str]) -> list[str]:
    """木の版が ref の版と違う（片方に無いも違う）ファイル。比べるのは git の blob の印だけ"""
    out = []
    for f in files:
        theirs = subprocess.run(["git", "rev-parse", "-q", "--verify", f"{ref}:{f}"], cwd=root, capture_output=True, text=True)
        ours = git(root, "hash-object", "--", f).strip() if (root / f).is_file() else None
        if theirs.returncode != 0 or ours != theirs.stdout.strip():
            out.append(f)
    return out


def route_targets(mock_root: pathlib.Path) -> dict[str, list[str]]:
    """索引（<名>/page.tsx）ごとの `/dev/mock/<行き先>/${…}` の行き先の名"""
    out: dict[str, list[str]] = {}
    for page in sorted(mock_root.glob("*/page.tsx")):
        names = HREF.findall(page.read_text(encoding="utf-8"))
        if names:
            out[page.parent.name] = sorted(set(names))
    return out


def has_dynamic_page(mock_root: pathlib.Path, name: str) -> bool:
    """<名>/[…]/page.tsx（動く道の 1 段）が在るか"""
    d = mock_root / name
    return d.is_dir() and any(c.is_dir() and c.name.startswith("[") and c.name.endswith("]") and (c / "page.tsx").is_file() for c in d.iterdir())


def missing_targets(mock_root: pathlib.Path) -> list[str]:
    """行き先の [id]/page.tsx が無い索引の行き先の名"""
    return sorted({n for names in route_targets(mock_root).values() for n in names if not has_dynamic_page(mock_root, n)})


class StageDynamicRouteTest(unittest.TestCase):
    def test_K1508_CI_001_placed_pages_match_cut(self) -> None:
        """K1508-CI-001 2 本の [id]/page.tsx が木に在り、blob の印が c/v1.0.4 の版と同じ"""
        for f in PLACED:
            self.assertTrue((ROOT / f).is_file(), f"{f} が段の枝に無い（葉の持ち物が入っていない）")
        self.assertEqual(blob_drift(ROOT, cut_ref(ROOT), PLACED), [], "葉の版（＝切る段の版）と違う。中身を書き換えずに置く")

    def test_K1508_CI_002_every_mock_index_has_target(self) -> None:
        """K1508-CI-002 下絵の索引の行き先ごとに [..]/page.tsx が在る・索引を 27 以上見る"""
        mock_root = ROOT / MOCK_DIR
        targets = route_targets(mock_root)
        self.assertGreaterEqual(len(targets), MIN_INDEXES, "索引を見ずに緑にしない")
        self.assertIn("v104-fold", targets)
        self.assertIn("v104-pages", targets)
        self.assertEqual(missing_targets(mock_root), [], "行き先の無い Link href は next build の typedRoutes の赤になる")

    def test_K1508_CI_003_placed_pages_use_sibling_mockview(self) -> None:
        """K1508-CI-003 2 本が ../mocks の MockView を取り込み、隣の mocks.tsx が MockView を出す"""
        for f in PLACED:
            page = ROOT / f
            self.assertRegex(page.read_text(encoding="utf-8"), MOCK_IMPORT, f"{f} が ../mocks の MockView を取り込まない")
            mocks = page.parent.parent / "mocks.tsx"
            self.assertTrue(mocks.is_file(), f"{mocks.relative_to(ROOT)} が無い")
            self.assertRegex(mocks.read_text(encoding="utf-8"), MOCK_EXPORT, f"{mocks.relative_to(ROOT)} が MockView を出さない")

    def test_K1508_CI_004_checks_on_throwaway_dir(self) -> None:
        """K1508-CI-004 使い捨ての置き場：行き先の無い索引を拾い、在る物・href の無い物は拾わない・切る段の枝が無ければ LookupError"""
        with tempfile.TemporaryDirectory() as d:
            r = pathlib.Path(d)
            link = "<Link href={`/dev/mock/%s/${m.id}`}>x</Link>\n"
            for name, body in {"a": link % "a", "b": link % "b", "plain": "<Link href=\"/dev/mock\">x</Link>\n"}.items():
                (r / name).mkdir()
                (r / name / "page.tsx").write_text(body, encoding="utf-8")
            (r / "a" / "[id]").mkdir()
            (r / "a" / "[id]" / "page.tsx").write_text("x\n", encoding="utf-8")
            (r / "b" / "[id]").mkdir()  # フォルダだけで page.tsx が無い
            self.assertEqual(sorted(route_targets(r)), ["a", "b"])
            self.assertEqual(missing_targets(r), ["b"])
            (r / "b" / "[slug]").mkdir()
            (r / "b" / "[slug]" / "page.tsx").write_text("x\n", encoding="utf-8")
            self.assertEqual(missing_targets(r), [])
            git(r, "init", "-q", "-b", "main")
            with self.assertRaises(LookupError):
                cut_ref(r)


if __name__ == "__main__":
    unittest.main()
