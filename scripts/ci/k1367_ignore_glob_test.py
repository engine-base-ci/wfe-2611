#!/usr/bin/env python3
"""K-1367：canvas_field_gate.py が生成物（ticket-flow.yaml の changes_ignore）を外すときの型の当て方を、git の glob（:(glob)）と同じにする。
前は fnmatch で当てていて、* が / をまたいだ（apps/api/src/routes/* が apps/api/src/routes/sub/x.ts にも当たる）。
ticket-flow は葉の差分を git の :(glob) で読む（drift.py）ので、外す物がずれると、画面のコードを生成物と見て数えない穴になる。
本物の git に同じ型を渡して、外す物がちょうど同じかを見る。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
import canvas_field_gate as cfg  # noqa: E402

FILES = [
    "apps/api/src/routes/x.ts",
    "apps/api/src/routes/sub/y.ts",
    "apps/web/app/a/gen.ts",
    "apps/web/gen.ts",
    "apps/web/features/F1/a1.tsx",
    "apps/web/features/F1/ab.tsx",
    "apps/web/features/F1/b1.tsx",
    "08_api/phase1/合わせた/x.md",
    "08_api/phase1/合わせた/sub/y.md",
    "README.md",
]


def git_kept(files: list[str], patterns: list[str]) -> list[str]:
    """本物の git で、型のどれにも当たらない物（:(glob) の当て方）"""
    with tempfile.TemporaryDirectory() as t:
        d = pathlib.Path(t)
        subprocess.run(["git", "init", "-q"], cwd=d, check=True)
        for f in files:
            (d / f).parent.mkdir(parents=True, exist_ok=True)
            (d / f).write_text("x", encoding="utf-8")
        subprocess.run(["git", "add", "-A"], cwd=d, check=True)
        hit = set(subprocess.run(["git", "-c", "core.quotepath=false", "ls-files", "--", *[f":(glob){p}" for p in patterns]],
                                 cwd=d, capture_output=True, text=True, check=True).stdout.splitlines()) if patterns else set()
    return sorted(set(files) - hit)


class IgnoreGlobTest(unittest.TestCase):
    def same_as_git(self, patterns: list[str]) -> None:
        self.assertEqual(cfg.without_ignored(set(FILES), patterns), git_kept(FILES, patterns), patterns)

    def test_K1367_GL_001_star_does_not_cross_slash(self) -> None:
        """K1367-GL-001 apps/api/src/routes/* はその直下（x.ts）だけを外し、下のフォルダ（sub/y.ts）は残す（前は fnmatch で両方を外した）"""
        kept = cfg.without_ignored(set(FILES), ["apps/api/src/routes/*"])
        self.assertIn("apps/api/src/routes/sub/y.ts", kept)
        self.assertNotIn("apps/api/src/routes/x.ts", kept)
        self.same_as_git(["apps/api/src/routes/*"])

    def test_K1367_GL_002_double_star_crosses(self) -> None:
        """K1367-GL-002 ** はフォルダをまたぐ（apps/**/gen.ts は apps/web/gen.ts と apps/web/app/a/gen.ts の両方・08_api/phase1/合わせた/** は下の全部）"""
        self.same_as_git(["apps/**/gen.ts"])
        self.same_as_git(["08_api/phase1/合わせた/**"])
        self.assertNotIn("apps/web/gen.ts", cfg.without_ignored(set(FILES), ["apps/**/gen.ts"]))

    def test_K1367_GL_003_question_and_class(self) -> None:
        """K1367-GL-003 ? は 1 字（/ を除く）・[ab] は字の組（git と同じ）"""
        self.same_as_git(["apps/web/features/F1/a?.tsx"])
        self.same_as_git(["apps/web/features/F1/[ab]1.tsx"])

    def test_K1367_GL_004_plain_names_and_none(self) -> None:
        """K1367-GL-004 * の無い型はその道だけ。型が無ければ何も外さない。日本語の道も git と同じ"""
        self.same_as_git(["README.md"])
        self.same_as_git(["08_api/phase1/合わせた/*.md"])
        self.assertEqual(cfg.without_ignored(set(FILES), []), sorted(FILES))

    def test_K1367_GL_005_real_changes_ignore_matches_git(self) -> None:
        """K1367-GL-005 本物の ticket-flow.yaml の changes_ignore（50 以上）と本物の木の全部のファイルで、外す物が git の :(glob) とちょうど同じ"""
        ignore = cfg.load_ignore(ROOT)
        self.assertGreaterEqual(len(ignore), 50)
        files = subprocess.run(["git", "-c", "core.quotepath=false", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.splitlines()
        hit = set(subprocess.run(["git", "-c", "core.quotepath=false", "ls-files", "--", *[f":(glob){p}" for p in ignore]],
                                 cwd=ROOT, capture_output=True, text=True, check=True).stdout.splitlines())
        self.assertEqual(cfg.without_ignored(set(files), ignore), sorted(set(files) - hit))


if __name__ == "__main__":
    unittest.main()
