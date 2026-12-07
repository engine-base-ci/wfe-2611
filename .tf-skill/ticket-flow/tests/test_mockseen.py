#!/usr/bin/env python3
"""下絵の決まり（scripts/mockseen.py・starting.cmd_seen・R-259・2026-12-06 代表「下絵は画面ごとに 1 つ。前の段の下絵に書き加える」）。
土台は test_e2e.py（本物の git・作り物の gh）。

m1 ① 対応の正本に無い 2 つ目の置き場は赤 ② 本番の外枠の部品を使わない・印を正本の部品以外で描いたら赤
m3 ① の対応の正本の道が / で終わればフォルダ：その下のファイルは全部その画面の物（2 つ目の置き場にしない）。② の外枠はフォルダの
   どれかが持てばよい・フォルダの外の置き場は赤のまま（2026-12-06 PM14：Kaname の下絵は 1 画面＝1 フォルダ）
m2 ④ 見せる頁は台で撮った写しだけ：--run が無い・頁がその回の写しでない・回が緑でない・回の下絵が今と違う は赤。
   通れば撮った回・下絵の版・③ 違いの一覧を記録する。見せた後に下絵が変わったら始めない

  python3 tests/test_mockseen.py
"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import test_e2e  # noqa: E402
from test_e2e import S, ticket  # noqa: E402

sys.path.insert(0, str(S))

MOCK = ("mock: {globs: ['mock/**'], index: docs/mock-index.yaml, shared: [mock/frame.tsx], frame: 'import \\{ Frame \\}',"
        " mark: 'logo|<Brand|<svg', brand: '<Brand\\s*/>'}\n")
GOOD = "import { Frame } from './frame'\nexport default () => <Frame><Brand /><p>一覧</p></Frame>\n"


class MockSeen(test_e2e.E2E):
    def setUp(self):
        super().setUp()
        (self.repo / ".ticket-flow").mkdir(exist_ok=True)
        (self.repo / ".ticket-flow" / "local.yaml").write_text(MOCK)
        self.env = {**self.env, "TICKET_FLOW_MERGE": "1"}
        self.git(self.repo, "branch", "c/M", "work")
        self.cw = self.tmp / "cut-M"
        self.git(self.repo, "worktree", "add", "-q", str(self.cw), "c/M")

    def put(self, files: dict, drop: list[str] = ()) -> str:
        self.write(self.cw, files)
        for f in drop:
            self.git(self.cw, "rm", "-q", f)
        self.git(self.cw, "add", "-A")
        subprocess.run(["git", "-C", str(self.cw), "commit", "-qm", "M cut: 下絵"], env=self.env, check=True)
        return self.git(self.cw, "rev-parse", "HEAD")

    def seen(self, *a, ok=True):
        return self.flow("seen", "c/M", "--answer", "answer=0123456789ab 下絵 OK", *a, ok=ok)

    def run_api(self, rid: str, sha: str, ok: bool = True) -> str:
        (self.fake_state / f"apirun-{rid}.json").write_text(json.dumps({"conclusion": "success" if ok else "failure", "head_sha": sha}))
        return f"https://github.com/o/r/actions/runs/{rid}"

    def test_m1_one_place_per_screen_and_production_frame_and_brand(self):
        base = {"docs/mock-index.yaml": "S1: mock/s1.tsx\n", "mock/frame.tsx": "export const Frame = 1\n"}
        self.put({**base, "mock/s1.tsx": GOOD, "mock/s1-v2.tsx": GOOD})
        err = self.seen("--run", "x", ok=False).stderr
        self.assertIn("対応の正本 docs/mock-index.yaml に無い下絵の置き場：mock/s1-v2.tsx", err)          # 同じ画面の 2 つ目
        self.put({"mock/s1.tsx": "export default () => <div><svg class=\"logo\">K</svg></div>\n"}, drop=["mock/s1-v2.tsx"])
        err = self.seen("--run", "x", ok=False).stderr
        self.assertIn("本番の外枠の部品（mock.frame）を使っていない", err)
        self.assertIn("印を印の正本の部品（mock.brand）以外で描いた", err)

    def test_m2_page_must_be_a_shot_of_the_current_mocks(self):
        sha = self.put({"docs/mock-index.yaml": "S1: mock/s1.tsx\n", "mock/frame.tsx": "export const Frame = 1\n", "mock/s1.tsx": GOOD})
        self.assertIn("--run", self.seen(ok=False).stderr)                                   # 手で描いた頁は見せない
        run = self.run_api("71", sha)
        self.assertIn("その回（71）の写し", self.seen("--run", run, "--page", "docs/hand.html", ok=False).stderr)
        red = self.run_api("72", sha, ok=False)
        self.assertIn("緑でない", self.seen("--run", red, "--page", "out/72/s1.png", ok=False).stderr)
        old = self.run_api("73", self.git(self.repo, "rev-parse", "work"))
        self.assertIn("撮り直す", self.seen("--run", old, "--page", "out/73/s1.png", ok=False).stderr)   # 回の下絵が今と違う
        out = self.seen("--run", run, "--page", "out/71/s1.png")
        self.assertIn("前の版との違い（下絵）：", out.stdout)                                 # ③ 違いの一覧
        rec = json.loads((self.repo / ".ticket-flow" / "state.json").read_text())["seen"]["c/M"]
        self.assertEqual((rec["run"], rec["sha"]), (run, sha))
        self.assertIn("mock/s1.tsx", [x["file"] for x in rec["changes"]])
        self.put({"mock/s1.tsx": GOOD + "// 足した\n"})                                       # 見せた後に下絵が変わった
        import starting  # noqa: PLC0415
        from common import Ctx, FlowError  # noqa: PLC0415
        c = Ctx(str(self.repo))
        with self.assertRaises(FlowError) as e:
            starting.check_seen(c, c.load(), "K-1", "c/M", ticket("K-1", ["K1-UI-001"], ["tests/t.py"]))
        self.assertIn("見た後に変わった", str(e.exception))


    def test_m3_index_folder_holds_all_files_of_the_screen(self):
        base = {"docs/mock-index.yaml": "S1: mock/s1/\n", "mock/frame.tsx": "export const Frame = 1\n"}
        self.put({**base, "mock/s1/mocks.tsx": GOOD, "mock/s1/data.ts": "export const rows = [1]\n", "mock/s1/s1.css": ".a{}\n"})
        err = self.seen("--run", "x", ok=False).stderr
        self.assertNotIn("無い下絵の置き場", err)                                           # フォルダの下は全部その画面の物
        self.assertNotIn("外枠の部品", err)                                                 # 外枠はフォルダのどれかが持てばよい
        self.put({"mock/s1-v2/mocks.tsx": GOOD})
        self.assertIn("無い下絵の置き場：mock/s1-v2/mocks.tsx", self.seen("--run", "x", ok=False).stderr)   # フォルダの外の 2 つ目は赤
        self.put({"mock/s1/mocks.tsx": "export default () => <div>自前</div>\n"}, drop=["mock/s1-v2/mocks.tsx"])
        self.assertIn("mock/s1/ が本番の外枠の部品（mock.frame）を使っていない", self.seen("--run", "x", ok=False).stderr)


def load_tests(loader, _tests, _pattern):   # 土台の試験は流し直さない（この形の試験だけ）
    return unittest.TestSuite(MockSeen(n) for n in loader.getTestCaseNames(MockSeen) if n.startswith("test_m"))


if __name__ == "__main__":
    unittest.main()
