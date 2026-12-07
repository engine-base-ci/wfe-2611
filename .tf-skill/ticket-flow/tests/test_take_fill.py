#!/usr/bin/env python3
"""持ち込みの後に、切る段で置いた changes:・carry: の物が葉の机に必ず在る（flow_take.fill_held・2026-12-07 K-1542・K-1543・K-1544）。

t1 台本（cut.take）が md だけ写しても、changes: の新しいファイル・carry: のほかの葉の md・切る段で直した物が机に来る。生成物（changes_ignore）は置かない
t2 台本なし（ファイルごとの写し）でも changes: の物が来る
t3 本線の側でも別に変わっていて合わせられない物は start が止まる（何を・どうするか）

  python3 tests/test_take_fill.py
"""
from __future__ import annotations

import pathlib
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
from common import Ctx, FlowError  # noqa: E402
import flow_take  # noqa: E402

MD = ("---\nid: K-1\nchanges: [scripts/ci/scope.d/K-1.json, src/x.py, gen/out.txt]\ntests: [tests/test_k1.py]\n"
      "carry: [tickets/K-9.md]\n---\n# K-1\n")


class TakeFill(unittest.TestCase):
    def setUp(self):
        self.repo = pathlib.Path(tempfile.mkdtemp(prefix="tf-take-"))
        self.g("init", "-q", "-b", "main")
        self.g("config", "user.email", "t@example.com")
        self.g("config", "user.name", "t")
        self.put(self.repo, {"src/x.py": "X = 0\n", "gen/out.txt": "g0\n", "README.md": "r\n"})
        self.g("add", "-A")
        self.g("commit", "-qm", "base")
        self.g("checkout", "-qb", "c/v")
        self.put(self.repo, {"tickets/K-1.md": MD, "tests/test_k1.py": "def test_a():\n    pass\n", "tickets/K-9.md": "# K-9\n",
                             "scripts/ci/scope.d/K-1.json": "{}\n", "src/x.py": "X = 1\n", "gen/out.txt": "g-cut\n"})
        self.g("add", "-A")
        self.g("commit", "-qm", "cut")
        self.g("checkout", "-q", "main")
        self.wt = self.repo.parent / (self.repo.name + "-wt")
        self.g("worktree", "add", "-q", "--detach", str(self.wt), "main")

    def g(self, *a, cwd=None):
        return subprocess.run(["git", "-C", str(cwd or self.repo), *a], check=True, capture_output=True, text=True).stdout.strip()

    def put(self, root: pathlib.Path, files: dict) -> None:
        for f, body in files.items():
            (root / f).parent.mkdir(parents=True, exist_ok=True)
            (root / f).write_text(body)

    def ctx(self, extra: str = "") -> Ctx:
        (self.repo / "ticket-flow.yaml").write_text("mainline: main\nchanges_ignore: [gen/*]\n" + extra)
        return Ctx(str(self.repo))

    def test_t1_project_take_dropping_files_is_filled(self):
        c = self.ctx("cut: {take: \"git show {ref}:tickets/{ticket}.md > tickets/{ticket}.md\"}\n")
        (self.wt / "tickets").mkdir()
        flow_take.take(c, "K-1", self.wt, "c/v")
        rd = lambda f: (self.wt / f).read_text()  # noqa: E731
        self.assertEqual(rd("scripts/ci/scope.d/K-1.json"), "{}\n")                    # changes: の新しい物
        self.assertEqual(rd("tickets/K-9.md"), "# K-9\n")                               # carry: のほかの葉の md
        self.assertEqual(rd("src/x.py"), "X = 1\n")                                     # 切る段で直した物（机は分かれ目のまま）
        self.assertEqual(rd("tests/test_k1.py"), "def test_a():\n    pass\n")
        self.assertEqual(rd("gen/out.txt"), "g0\n")                                     # 生成物は置かない

    def test_t2_plain_copy_also_brings_changes(self):
        c = self.ctx()
        flow_take.take(c, "K-1", self.wt, "c/v")
        self.assertEqual((self.wt / "scripts/ci/scope.d/K-1.json").read_text(), "{}\n")
        self.assertEqual((self.wt / "src/x.py").read_text(), "X = 1\n")

    def test_t3_both_sides_changed_stops_start(self):
        self.put(self.wt, {"src/x.py": "X = 2\n"})
        self.g("commit", "-qam", "main moved", cwd=self.wt)
        c = self.ctx()
        with self.assertRaises(FlowError) as e:
            flow_take.take(c, "K-1", self.wt, "c/v")
        self.assertIn("src/x.py", str(e.exception))
        self.assertIn("切る段の枝に本線を取り込んでから", str(e.exception))


if __name__ == "__main__":
    unittest.main()
