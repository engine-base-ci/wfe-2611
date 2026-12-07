#!/usr/bin/env python3
"""K-1367：canvas_field_gate.py が生成物（ticket-flow.yaml の changes_ignore）を外すときの型の当て方を、git の glob（:(glob)）と同じにする。
前は fnmatch で当てていて、* が / をまたいだ（apps/api/src/routes/* が apps/api/src/routes/sub/x.ts にも当たる）。
ticket-flow は葉の作り手の差分を git の :(glob) で読む（drift.py）ので、外す物がずれると、型より下の画面のコードを生成物と見て数えない穴になる。
本物の git に同じ型を渡して、外す物がちょうど同じかを見る。git には GIT_ で始まる環境の値を外し、全体の除外の設定を切って渡す。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import os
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
    "apps/gen.ts",
    "gen.ts",
    "apps/web/features/F1/a1.tsx",
    "apps/web/features/F1/ab.tsx",
    "apps/web/features/F1/b1.tsx",
    "apps/web/features/F1/a/1.tsx",
    "apps/web/app/(dev)/dev/mock/f1/mocks.tsx",
    "apps/web/app/[id]/page.tsx",
    "apps/web/app/i/page.tsx",
    "apps/web/.hidden/x.ts",
    "08_api/phase1/合わせた/x.md",
    "08_api/phase1/合わせた/sub/y.md",
    "README.md",
    "READMExmd",
]


def git_env() -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update({"GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.invalid",
                "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.invalid"})
    return env


def ls(cwd: pathlib.Path, patterns: list[str], env: dict[str, str] | None = None) -> set[str]:
    out = subprocess.run(["git", "-c", "core.quotepath=false", "-c", "core.excludesFile=", "ls-files", "-z", "--", *[f":(glob){p}" for p in patterns]],
                         cwd=cwd, capture_output=True, check=True, env=env).stdout.decode("utf-8")
    return {f for f in out.split("\0") if f}


def git_kept(files: list[str], patterns: list[str]) -> list[str]:
    """本物の git で、型のどれにも当たらない物（:(glob) の当て方）"""
    with tempfile.TemporaryDirectory() as t:
        d = pathlib.Path(t)
        env = git_env()
        subprocess.run(["git", "init", "-q"], cwd=d, check=True, env=env)
        for f in files:
            (d / f).parent.mkdir(parents=True, exist_ok=True)
            (d / f).write_text("x", encoding="utf-8")
        subprocess.run(["git", "-c", "core.excludesFile=", "add", "-A"], cwd=d, check=True, env=env)
        hit = ls(d, patterns, env) if patterns else set()
    return sorted(set(files) - hit)


class IgnoreGlobTest(unittest.TestCase):
    def kept(self, patterns: list[str]) -> list[str]:
        got = cfg.without_ignored(set(FILES), patterns)
        self.assertEqual(got, git_kept(FILES, patterns), patterns)
        return got

    def gone(self, patterns: list[str]) -> list[str]:
        return sorted(set(FILES) - set(self.kept(patterns)))

    def test_K1367_GL_001_star_does_not_cross_slash(self) -> None:
        """K1367-GL-001 apps/api/src/routes/* はその直下（x.ts）だけを外し、下のフォルダ（sub/y.ts）は残す（前は fnmatch で両方を外した）。git と同じ"""
        self.assertEqual(self.gone(["apps/api/src/routes/*"]), ["apps/api/src/routes/x.ts"])

    def test_K1367_GL_002_double_star(self) -> None:
        """K1367-GL-002 ** の 3 つの形：apps/**/gen.ts は 0 段（apps/gen.ts）と 1 段以上（apps/web/gen.ts・apps/web/app/a/gen.ts）・
        先頭の **/gen.ts は根の gen.ts も・08_api/phase1/合わせた/** は下の全部。規則の外の ** の前後に字がある形（apps/web/**.ts）は * 2 つで / をまたがない。どれも git と同じ"""
        self.assertEqual(self.gone(["apps/**/gen.ts"]), ["apps/gen.ts", "apps/web/app/a/gen.ts", "apps/web/gen.ts"])
        self.assertEqual(self.gone(["**/gen.ts"]), ["apps/gen.ts", "apps/web/app/a/gen.ts", "apps/web/gen.ts", "gen.ts"])
        self.assertEqual(self.gone(["08_api/phase1/合わせた/**"]), ["08_api/phase1/合わせた/sub/y.md", "08_api/phase1/合わせた/x.md"])
        self.assertEqual(self.gone(["apps/web/**.ts"]), ["apps/web/gen.ts"])

    def test_K1367_GL_003_question_and_class(self) -> None:
        """K1367-GL-003 ? は 1 字で / をまたがない（a?.tsx は a1・ab だけで a/1.tsx は残す）・[ab]1.tsx は a1・b1・否定の [!a]1.tsx は b1 だけ。[!x] も [/b] も / をまたがない（a/1.tsx に当たらない）。git と同じ"""
        self.assertEqual(self.gone(["apps/web/features/F1/a?.tsx"]), ["apps/web/features/F1/a1.tsx", "apps/web/features/F1/ab.tsx"])
        self.assertEqual(self.gone(["apps/web/features/F1/a?1.tsx"]), [])
        self.assertEqual(self.gone(["apps/web/features/F1/[ab]1.tsx"]), ["apps/web/features/F1/a1.tsx", "apps/web/features/F1/b1.tsx"])
        self.assertEqual(self.gone(["apps/web/features/F1/[!a]1.tsx"]), ["apps/web/features/F1/b1.tsx"])
        self.assertEqual(self.gone(["apps/web/features/F1/a[!x]1.tsx"]), [], "否定の字の組も / をまたがない（a/1.tsx に当たらない）")
        self.assertEqual(self.gone(["apps/web/features/F1/a[/b]1.tsx"]), [], "字の組の / は当たらない")

    def test_K1367_GL_004_literal_names(self) -> None:
        """K1367-GL-004 * の無い型はその道だけ（README.md・. は字のままで READMExmd は残す）。正規の式の特別な字（(dev)）はそのままの字・\\[id\\] の逃がしは [id] のフォルダの字だけ（i/page.tsx は残す）・
        . で始まる名前にも * は当たる（apps/web/*/x.ts は .hidden/x.ts を外す）・日本語の道の *.md・型が空なら何も外さない。どれも git と同じ"""
        self.assertEqual(self.gone(["README.md"]), ["README.md"], ". は字のまま（READMExmd は残す）")
        self.assertEqual(self.gone(["apps/web/app/(dev)/dev/mock/*/mocks.tsx"]), ["apps/web/app/(dev)/dev/mock/f1/mocks.tsx"])
        self.assertEqual(self.gone(["apps/web/app/\\[id\\]/page.tsx"]), ["apps/web/app/[id]/page.tsx"])
        self.assertEqual(self.gone(["apps/web/*/x.ts"]), ["apps/web/.hidden/x.ts"])
        self.assertEqual(self.gone(["08_api/phase1/合わせた/*.md"]), ["08_api/phase1/合わせた/x.md"])
        self.assertEqual(cfg.without_ignored(set(FILES), []), sorted(FILES))

    def test_K1367_GL_005_real_changes_ignore_matches_git(self) -> None:
        """K1367-GL-005 本物の ticket-flow.yaml の changes_ignore（50 以上）と本物の木の全部のファイルで、外す物が git の :(glob) とちょうど同じ"""
        ignore = cfg.load_ignore(ROOT)
        self.assertGreaterEqual(len(ignore), 50)
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        out = subprocess.run(["git", "-c", "core.quotepath=false", "ls-files", "-z"], cwd=ROOT, capture_output=True, check=True, env=env).stdout
        files = {f for f in out.decode("utf-8").split("\0") if f}
        hit = ls(ROOT, ignore, env)
        self.assertEqual(cfg.without_ignored(files, ignore), sorted(files - hit))


    def test_K1367_GL_006_literal_prefix_before_wildmatch(self) -> None:
        """K1367-GL-006 git の :(glob) は wildmatch の前に型の字そのままを道の頭と照らす（型の末の / は除いて、道がそこで終わるか次が /）。
        フォルダの道 gen・gen/ は下の全部（gen/a.ts・gen/sub/b.ts）を外し、gen.ts・gens.ts は残す。
        逃がしていない [id] を含む道 apps/web/app/[id]/page.tsx は、字の組の当たり（i/page.tsx・d/page.tsx）に加えて [id]/page.tsx の字そのものも外す。どれも git と同じ"""
        files = FILES + ["gen/a.ts", "gen/sub/b.ts", "gens.ts", "apps/web/app/d/page.tsx"]

        def gone(patterns: list[str]) -> list[str]:
            got = cfg.without_ignored(set(files), patterns)
            self.assertEqual(got, git_kept(files, patterns), patterns)
            return sorted(set(files) - set(got))

        self.assertEqual(gone(["gen"]), ["gen/a.ts", "gen/sub/b.ts"])
        self.assertEqual(gone(["gen/"]), ["gen/a.ts", "gen/sub/b.ts"])
        self.assertEqual(gone(["apps/web/app/[id]/page.tsx"]),
                         ["apps/web/app/[id]/page.tsx", "apps/web/app/d/page.tsx", "apps/web/app/i/page.tsx"])


if __name__ == "__main__":
    unittest.main()
