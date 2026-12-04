#!/usr/bin/env python3
"""K-1502：段 v1.0.4 の締めの前に、段の枝に残る古い物を切る段の版（c/v1.0.4）にそろえる。
切る段で消した物・字だけ直した md は、どの葉の持ち物でもないと段の枝 i/v1.0.4 に入らず、古いまま段の全部の CI に出た。
  CI-001 木に apps/web/tests/k/k444-due.spec.ts が無い（切る段で消した・K-1443 の作る面の前の形を押す試験）
  CI-002 切る段の枝が分かれ目から消したファイルのうち、木に在る物が 0（消した物の中に k444 が在ること＝何も見ずに緑にしない）
  CI-003 11_tickets の K-1458・K-1471・K-1442・K-1450 の md が、切る段の枝の版と中身の印（git の blob）で同じ
  CI-004 CI-002・CI-003 の見分け（使い捨ての木）：残った消し物と違う md を拾い、同じ物は拾わない・切る段の枝が無ければ止まる
  CI-005 木に apps/web/features/F4/create-ticket/detail-skeleton.css が無い（葉 K-1482 が消す決めなのに段の枝のぶつかりの直しで残った。
         K-1482 の行 K1482-MK-001 の「detail-skeleton.css のファイルは無い」と同じ物を見る。切る段の枝には初めから無いので CI-002 では拾えない）
切る段の版の中身は写さない：比べる相手は git の枝 c/v1.0.4（手元の枝か、CI の取り込み〔fetch-depth 0〕の origin/c/v1.0.4）。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）"""
from __future__ import annotations

import pathlib
import subprocess
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
CUT = "c/v1.0.4"
STALE_TEST = "apps/web/tests/k/k444-due.spec.ts"
LEAF_DROPPED = "apps/web/features/F4/create-ticket/detail-skeleton.css"
MDS = ["11_tickets/K-1458.md", "11_tickets/K-1471.md", "11_tickets/K-1442.md", "11_tickets/K-1450.md"]


def git(root: pathlib.Path, *args: str) -> str:
    return subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, check=True).stdout


def cut_ref(root: pathlib.Path, name: str = CUT) -> str:
    """切る段の枝の在りか（手元の枝 → origin の枝の順）。どちらも無ければ LookupError（比べずに緑にしない）"""
    for ref in (f"refs/heads/{name}", f"refs/remotes/origin/{name}"):
        if subprocess.run(["git", "rev-parse", "-q", "--verify", f"{ref}^{{commit}}"], cwd=root, capture_output=True).returncode == 0:
            return ref
    raise LookupError(f"切る段の枝 {name} が無い（手元の refs/heads と refs/remotes/origin の両方）")


def cut_deleted(root: pathlib.Path, ref: str) -> list[str]:
    """切る段の枝が、木との分かれ目から消したファイル"""
    base = git(root, "merge-base", ref, "HEAD").strip()
    return sorted(f for f in git(root, "diff", "--name-only", "--diff-filter=D", "-z", base, ref).split("\0") if f)


def left_behind(root: pathlib.Path, ref: str) -> list[str]:
    """切る段の枝で消したのに木に在るファイル"""
    return [f for f in cut_deleted(root, ref) if (root / f).exists()]


def md_drift(root: pathlib.Path, ref: str, files: list[str]) -> list[str]:
    """木の版が切る段の枝の版と違う（片方に無いも違う）ファイル。比べるのは git の blob の印だけ"""
    out = []
    for f in files:
        theirs = subprocess.run(["git", "rev-parse", "-q", "--verify", f"{ref}:{f}"], cwd=root, capture_output=True, text=True)
        ours = git(root, "hash-object", "--", f).strip() if (root / f).is_file() else None
        if theirs.returncode != 0 or ours != theirs.stdout.strip():
            out.append(f)
    return out


class StageCutSyncTest(unittest.TestCase):
    def test_K1502_CI_001_stale_test_is_gone(self) -> None:
        """K1502-CI-001 木に apps/web/tests/k/k444-due.spec.ts が無い"""
        self.assertFalse((ROOT / STALE_TEST).exists(), f"{STALE_TEST} は切る段で消した（K-444.json はもう指さない）")

    def test_K1502_CI_002_nothing_cut_deleted_is_left(self) -> None:
        """K1502-CI-002 切る段の枝が分かれ目から消したファイルのうち木に在る物が 0・消した物に k444 が在る"""
        ref = cut_ref(ROOT)
        self.assertIn(STALE_TEST, cut_deleted(ROOT, ref), "切る段で消した物を見ずに緑にしない")
        self.assertEqual(left_behind(ROOT, ref), [], "切る段の枝で消した物が段の枝に残っている")

    def test_K1502_CI_003_four_md_match_cut(self) -> None:
        """K1502-CI-003 K-1458・K-1471・K-1442・K-1450 の md が切る段の枝の版と同じ（blob の印）"""
        self.assertEqual(md_drift(ROOT, cut_ref(ROOT), MDS), [], "切る段で直した md が古い版のまま")

    def test_K1502_CI_005_leaf_dropped_css_is_gone(self) -> None:
        """K1502-CI-005 木に apps/web/features/F4/create-ticket/detail-skeleton.css が無い（K1482-MK-001 と同じ物）"""
        self.assertFalse((ROOT / LEAF_DROPPED).exists(), f"{LEAF_DROPPED} は葉 K-1482 が消す決め（K1482-MK-001 が赤になる）")

    def test_K1502_CI_004_checks_on_throwaway_repo(self) -> None:
        """K1502-CI-004 使い捨ての木：残った消し物・違う md・片方に無い md を拾い、同じ物は拾わない・切る段の枝が無ければ LookupError"""
        with tempfile.TemporaryDirectory() as d:
            r = pathlib.Path(d)
            git(r, "init", "-q", "-b", "main")
            git(r, "config", "user.email", "t@example.invalid")
            git(r, "config", "user.name", "t")
            for name, body in {"gone.ts": "a\n", "kept.ts": "b\n", "same.md": "s\n", "old.md": "o\n"}.items():
                (r / name).write_text(body, encoding="utf-8")
            git(r, "add", "-A")
            git(r, "commit", "-qm", "base")
            with self.assertRaises(LookupError):
                cut_ref(r)
            git(r, "checkout", "-q", "-b", CUT)
            (r / "gone.ts").unlink()
            (r / "old.md").write_text("new\n", encoding="utf-8")
            (r / "only-cut.md").write_text("c\n", encoding="utf-8")
            git(r, "add", "-A")
            git(r, "commit", "-qm", "cut")
            git(r, "checkout", "-q", "main")
            ref = cut_ref(r)
            self.assertEqual(ref, f"refs/heads/{CUT}")
            self.assertEqual(left_behind(r, ref), ["gone.ts"])
            self.assertEqual(md_drift(r, ref, ["same.md", "old.md", "only-cut.md"]), ["old.md", "only-cut.md"])
            (r / "gone.ts").unlink()
            (r / "old.md").write_text("new\n", encoding="utf-8")
            (r / "only-cut.md").write_text("c\n", encoding="utf-8")
            self.assertEqual(left_behind(r, ref), [])
            self.assertEqual(md_drift(r, ref, ["same.md", "old.md", "only-cut.md"]), [])


if __name__ == "__main__":
    unittest.main()
