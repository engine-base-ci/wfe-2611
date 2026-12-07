#!/usr/bin/env python3
"""手元で流さない重い確かめの形（R-250・既定の表 assets/local_heavy/・2026-12-05 決める人 answer=fd3f33726956「完璧な方」）。
道具の名前は既定の表だけが持つ。この試験も表を読んで作る（名前を書かない）。

h1 形が空なら赤・名前の無い表を選んだら赤
h2 版に在る言語の印（表の detect）から、選んでいない表を赤（2 つの違う表で）
h3 前の控えより減らしたら赤。答えの番号つきの local_heavy_dropped なら緑
h4 選んだ表の形は全部効く（足しの local_heavy と合わせて・消せない）

  python3 tests/test_local_heavy.py
"""
from __future__ import annotations

import json
import pathlib
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
import project_rules  # noqa: E402


class C:
    def __init__(self, root: pathlib.Path, cfg: dict):
        self.root, self.cfg = root, cfg
        self.state_path = root / ".ticket-flow" / "state.json"


class LocalHeavy(unittest.TestCase):
    def setUp(self):
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="tf-heavy-"))
        self.addCleanup(shutil.rmtree, self.root, True)
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
        self.presets = project_rules.presets()
        self.assertGreaterEqual(len(self.presets), 2)
        self.a, self.b = sorted(self.presets)[:2]

    def probs(self, cfg: dict) -> list[str]:
        return project_rules.preset_problems(C(self.root, cfg))

    def put(self, files: list[str]) -> None:
        for f in files:
            p = self.root / "sub" / f
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text("x\n")
        subprocess.run(["git", "-C", str(self.root), "add", "-A"], check=True)

    def test_h1_empty_or_unknown_is_red(self):
        self.assertTrue(any("重い命令の形が空" in p for p in self.probs({})))
        self.assertTrue(any("既定の表に無い" in p for p in self.probs({"local_heavy_presets": ["no-such"], "local_heavy": ["x"]})))
        self.assertEqual(self.probs({"local_heavy_presets": [self.a]}), [])

    def test_h2_language_marks_need_their_tables(self):
        self.put([self.presets[self.a]["detect"][0], self.presets[self.b]["detect"][0]])   # 違う 2 つの言語の印（下の dir でも見る）
        bad = self.probs({"local_heavy": ["x"]})
        self.assertEqual(sum("を local_heavy_presets で選んでいない" in p for p in bad), 2, bad)
        self.assertEqual(self.probs({"local_heavy_presets": [self.a, self.b]}), [])

    def test_h3_shrinking_needs_an_answer(self):
        self.assertEqual(self.probs({"local_heavy_presets": [self.a], "local_heavy": ["mine"]}), [])   # 控えを書く
        bad = self.probs({"local_heavy_presets": [self.a]})
        self.assertTrue(any("減らした：mine" in p for p in bad), bad)
        self.assertTrue(any(f"減らした：{self.a}" in p for p in self.probs({"local_heavy": ["mine"]})))
        (self.root / ".ticket-flow" / "answers.jsonl").write_text(json.dumps({"id": "0123456789ab"}) + "\n")
        self.assertEqual(self.probs({"local_heavy_presets": [self.a], "local_heavy_dropped": {"mine": "answer=0123456789ab 台へ移した"}}), [])
        self.assertTrue(any("減らした：mine" in p for p in self.probs({"local_heavy_presets": [self.a], "local_heavy_dropped": {"mine": "answer=ffffffffffff x"}})))

    def test_h4_chosen_tables_always_apply(self):
        cfg = {"local_heavy_presets": [self.a, self.b], "local_heavy": ["only-here"]}
        got = project_rules.patterns(cfg)
        for n in (self.a, self.b):
            for rx in self.presets[n]["heavy"]:
                self.assertIn(rx, got)
        self.assertIn("only-here", got)
        self.assertEqual(project_rules.heavy(cfg, "run only-here now"), "only-here")


if __name__ == "__main__":
    unittest.main()
