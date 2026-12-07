"""統合の列：実装済みのチケットごとに、次にすることと誰がするか（作る人・レビューの人・機械）を 1 つ出す。CI を待つ・依存を待つ形は無い"""
import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "scripts"))
import lane  # noqa: E402
from common import Cat, Ctx  # noqa: E402


class Step(unittest.TestCase):
    def test_order_of_what_comes_next_and_who(self):
        s = lane.step
        self.assertIn("作る人：直す", s("build", "段 c/S の全部の CI で、このチケットの行が赤：K1-API-001", None, False))
        self.assertIn("K1-API-001", s("build", "段 c/S の全部の CI で、このチケットの行が赤：K1-API-001", None, False))
        self.assertEqual(s("verify", "", None, False), "レビューの人：レビュー → advance merge --report")
        self.assertIn("同じレビューの人", s("verify", "", "合格", False))      # 前の版の合格の後に直した（赤・差し戻しの直し）
        self.assertIn("段の枝に入れる", s("merge", "", "合格", False))
        self.assertIn("段の締めを待つ", s("merge", "", "合格", True))
        for st in ("build", "verify", "merge"):
            self.assertNotIn("待ち：", s(st, "x", None, False))           # 依存で待ちにしない
            self.assertNotIn("CI を流す", s(st, "x", None, False))         # 葉の CI は無い


class Live(unittest.TestCase):
    """lane が見る切る段の枝は今の物だけ（終わった版・係の枝は見ない）・中身は 1 本の git cat-file --batch で読む
    （kaname で c/* が 269 本・lane が 80 分を超えた・2026-12-07 PM14）"""
    def test_only_live_cut_branches_and_one_batch_reader(self):
        r = pathlib.Path(tempfile.mkdtemp(prefix="tf-lane-"))
        g = lambda *a: subprocess.run(["git", "-C", str(r), *a], check=True, capture_output=True, text=True).stdout.strip()  # noqa: E731
        g("init", "-q", "-b", "main")
        g("config", "user.email", "t@example.com")
        g("config", "user.name", "t")
        (r / "README.md").write_text("r\n")
        g("add", "-A")
        g("commit", "-qm", "base")
        for br, tid in (("c/old", "K-1"), ("c/old-w1", "K-1"), ("c/new", "K-2"), ("c/v2", "K-3")):
            g("checkout", "-qb", br, "main")
            (r / "tickets").mkdir(exist_ok=True)
            (r / "tickets" / f"{tid}.md").write_text(f"---\nid: {tid}\n---\n")
            g("add", "-A")
            g("commit", "-qm", br)
        g("checkout", "-q", "main")
        g("checkout", "c/old", "--", "tickets/K-1.md")                                      # 終わった葉の md は本線に在る
        g("commit", "-qm", "K-1 本線に入った")
        (r / "ticket-flow.yaml").write_text("mainline: main\n")
        (r / ".ticket-flow").mkdir()
        (r / ".ticket-flow" / "state.json").write_text(json.dumps({
            "tickets": {"K-1": {"stage": "done", "cut": "c/old", "history": []}, "K-2": {"stage": "build", "cut": "c/new", "history": []}},
            "queue": ["K-3"], "frozen": {"v2": {"at": "x", "ids": None}}}))
        c = Ctx(str(r))
        self.assertEqual(lane.live(c, c.load()), ["c/new", "c/v2"])                      # 終わった版とその係の枝は見ない
        self.assertTrue(all("old" not in x for x in lane.stages(c)))
        self.assertEqual([x["id"] for x in lane.roots(c)], ["K-3"])                       # 列の葉の md は今の切る段の枝から読む
        cat = Cat(r)
        self.assertIn("id: K-2", cat("c/new:tickets/K-2.md"))
        self.assertIsNone(cat("c/new:tickets/K-9.md"))
        self.assertIsNone(cat("c/new:tickets"))                                           # 木は None（次の読みがずれない）
        self.assertIn("id: K-3", cat("c/v2:tickets/K-3.md"))
        cat.close()
        st = c.load()
        st["queue"] = ["K-1", "K-3"]                                                      # K-1 は前に入った葉の残り
        c.save(st)
        flow = lambda *a: subprocess.run([sys.executable, str(pathlib.Path(lane.__file__).with_name("flow.py")), "queue", *a],  # noqa: E731
                                         cwd=r, capture_output=True, text=True)
        self.assertNotEqual(flow("drop", "K-9").returncode, 0)                           # 列に無い葉は外せない
        out = flow("drop", "--landed")
        self.assertIn("外した 1 本", out.stdout, out.stderr)
        self.assertEqual(c.load()["queue"], ["K-3"])                                      # 本線に md が在る葉だけ外す


if __name__ == "__main__":
    unittest.main()
