#!/usr/bin/env python3
"""K-621 の試験：spec-sync の記録が古いかを、ファイルの更新時刻ではなく決定ログの中身の印で見る（G27 の揺れを止める）。

  python3 scripts/ci/k621_spec_sync_test.py      行 ID は K621-SYNC-NNN（11_tickets/K-621.md の行の表と 1 対 1）

決まり（scripts/ci/pipeline-next.py の check-spec-sync・stamp-spec-sync）:
  ・記録（.qa/spec-sync/<日付>/result.json）は decision_log_sha256 を持つ。値は決定ログ（01_hearing/決定ログ_進行中.md）の
    sha256（改行コードは \\n にそろえた中身）。check-spec-sync は記録の印と今の決定ログの印を比べ、違えば赤（決定ログが
    変わったのに spec-sync の記録が古いまま）。更新時刻は見ない（取り出す順で入れ替わっても結果は同じ）
  ・印の無い記録は赤（古い形の記録。spec-sync を回し直して stamp-spec-sync で印を押す）。PASS でない記録も赤
  ・stamp-spec-sync は、直近の記録が PASS のときだけ、今の決定ログの印を記録に押す（ほかの欄は変えない）
  ・stamp-spec-sync は、まだ印の無い記録か、今の決定ログと同じ印の記録にだけ押す（別の印＝前の決定ログの印は上書きしない。spec-sync を回し直して新しい記録を作る）
  ・読めない記録（JSON の誤り・辞書でない）は、検査も印押しも例外で落ちず FAIL の文で終わる。決定ログはバイトで読む
  ・どちらも --root <根> を取れる（試験は一時の根で流す・相対の --root は呼んだ場所から読む）。根を渡さなければ今までどおりリポジトリの根
作りものの根は tempfile の中に作る。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import hashlib
import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SCRIPT = HERE / "pipeline-next.py"
LOG_REL = "01_hearing/決定ログ_進行中.md"
KEY = "decision_log_sha256"
PASS = "PASS（A・B・C すべて緑）"

_spec = importlib.util.spec_from_file_location("pipeline_next", SCRIPT)
pn = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(pn)  # type: ignore[union-attr]


def sha(text: str) -> str:
    return hashlib.sha256(text.replace("\r\n", "\n").encode("utf-8")).hexdigest()


class Root:
    """作りものの根：決定ログと spec-sync の記録（日付の名前のフォルダ）"""

    def __init__(self, log: str = "# 決定ログ\n§1 決めたこと\n") -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = pathlib.Path(self.tmp.name)
        self.log = self.dir / LOG_REL
        self.log.parent.mkdir(parents=True)
        self.set_log(log)

    def set_log(self, text: str) -> None:
        self.log.write_bytes(text.encode("utf-8"))

    def record(self, day: str = "2026-11-01", status: str = PASS, stamp: "str | None" = "", extra: "dict | None" = None) -> pathlib.Path:
        """stamp が空文字なら今の決定ログの印を入れる。None なら印の欄を持たない（古い形）"""
        body = {"status": status, "run_id": f"run-{day}", "executed_at": f"{day}T10:00:00", "next": ["x"]}
        if stamp is not None:
            body[KEY] = stamp or sha(self.log.read_text(encoding="utf-8"))
        body.update(extra or {})
        p = self.dir / ".qa" / "spec-sync" / day / "result.json"
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(body, ensure_ascii=False, indent=1), encoding="utf-8")
        return p

    def check(self) -> "tuple[int, str]":
        return pn.check_spec_sync(str(self.dir))

    def stamp(self) -> "tuple[int, str]":
        return pn.stamp_spec_sync(str(self.dir))

    def close(self) -> None:
        self.tmp.cleanup()


class SpecSyncTest(unittest.TestCase):
    def root(self, log: str = "# 決定ログ\n§1 決めたこと\n") -> Root:
        r = Root(log)
        self.addCleanup(r.close)
        return r

    def test_K621_SYNC_001_same_content_is_green_even_when_times_swap(self) -> None:
        r = self.root()
        rec = r.record()
        far = 4102444800  # 2100 年
        os.utime(r.log, (far, far))      # 決定ログのほうが新しい
        os.utime(rec, (1000, 1000))
        code, msg = r.check()
        self.assertEqual(code, 0, msg)
        self.assertTrue(msg.startswith("OK"), msg)
        os.utime(r.log, (1000, 1000))    # 逆：記録のほうが新しい
        os.utime(rec, (far, far))
        self.assertEqual(r.check()[0], 0)

    def test_K621_SYNC_002_changed_log_is_red_even_when_record_is_newer(self) -> None:
        r = self.root()
        rec = r.record()
        r.set_log("# 決定ログ\n§1 決めたこと\n§2 足した決定\n")
        far = 4102444800
        os.utime(rec, (far, far))        # 記録のほうが新しい時刻でも、中身が違えば赤
        code, msg = r.check()
        self.assertEqual(code, 1, msg)
        self.assertTrue(msg.startswith("FAIL"), msg)
        self.assertIn("決定ログ", msg)
        self.assertIn("2026-11-01", msg)  # どの記録が古いかが分かる

    def test_K621_SYNC_003_line_ending_only_difference_is_green(self) -> None:
        r = self.root("# 決定ログ\n§1 決めたこと\n")
        r.record()
        r.set_log("# 決定ログ\r\n§1 決めたこと\r\n")
        self.assertEqual(r.check()[0], 0)
        r.set_log("# 決定ログ\n§1 決めたこと \n")  # 空白 1 つは中身の違い
        self.assertEqual(r.check()[0], 1)

    def test_K621_SYNC_004_record_without_stamp_is_red_and_says_how_to_fix(self) -> None:
        r = self.root()
        r.record(stamp=None)
        code, msg = r.check()
        self.assertEqual(code, 1, msg)
        self.assertIn("stamp-spec-sync", msg)
        self.assertIn(KEY, msg)
        r.record()  # 今の決定ログの印を持つ記録は緑（印の有る無しで結果が変わること）
        self.assertEqual(r.check()[0], 0)
        r.record(stamp="not-a-hash")  # 印が決定ログの印でなければ赤
        self.assertEqual(r.check()[0], 1)
        rec = r.record()
        for broken in ("{壊れた記録", "", "[]", "null", '"文字だけ"'):  # 読めない・辞書でない記録は例外で落ちず赤の文で終わる
            rec.write_text(broken, encoding="utf-8")
            code, msg = r.check()
            self.assertEqual(code, 1, f"{broken!r}: {msg}")
            self.assertTrue(msg.startswith("FAIL"), msg)
        for bad_stamp in (None, 123, ["a"], {"a": 1}):  # 印が文字列でない
            r.record(stamp=None, extra={KEY: bad_stamp})
            code, msg = r.check()
            self.assertEqual(code, 1, f"{bad_stamp!r}: {msg}")
            self.assertTrue(msg.startswith("FAIL"), msg)

    def test_K621_SYNC_005_not_pass_is_red_even_when_stamp_matches(self) -> None:
        r = self.root()
        r.record(status="FAIL（B が赤）")
        code, msg = r.check()
        self.assertEqual(code, 1, msg)
        self.assertIn("PASS", msg)
        self.assertIn("FAIL（B が赤）", msg)

    def test_K621_SYNC_006_no_record_is_red(self) -> None:
        r = self.root()
        code, msg = r.check()
        self.assertEqual(code, 1, msg)
        self.assertIn("spec-sync", msg)

    def test_K621_SYNC_007_only_the_latest_record_counts(self) -> None:
        r = self.root()
        r.record(day="2026-10-01", stamp="0" * 64)   # 古い記録は合っていなくてよい
        r.record(day="2026-11-01")
        self.assertEqual(r.check()[0], 0)
        r.record(day="2026-12-01", stamp="f" * 64)   # 最後の記録が合っていなければ赤（前の記録が合っていても）
        code, msg = r.check()
        self.assertEqual(code, 1, msg)
        self.assertIn("2026-12-01", msg)

    def test_K621_SYNC_008_stamp_makes_check_green_and_a_new_decision_makes_it_red(self) -> None:
        r = self.root()
        rec = r.record(stamp=None)
        self.assertEqual(r.check()[0], 1)
        code, msg = r.stamp()
        self.assertEqual(code, 0, msg)
        stamped = json.loads(rec.read_text(encoding="utf-8"))
        self.assertEqual(stamped[KEY], sha(r.log.read_text(encoding="utf-8")))
        self.assertRegex(stamped[KEY], r"^[0-9a-f]{64}$")
        self.assertEqual(r.check()[0], 0)
        r.set_log(r.log.read_text(encoding="utf-8") + "§2 新しい決定\n")
        self.assertEqual(r.check()[0], 1)

    def test_K621_SYNC_009_stamp_refuses_a_record_that_is_not_pass(self) -> None:
        r = self.root()
        rec = r.record(status="FAIL（B が赤）", stamp=None)
        before = rec.read_bytes()
        code, msg = r.stamp()
        self.assertEqual(code, 1, msg)
        self.assertEqual(rec.read_bytes(), before)
        self.assertNotIn(KEY, json.loads(rec.read_text(encoding="utf-8")))

    def test_K621_SYNC_010_stamp_changes_nothing_but_the_stamp(self) -> None:
        r = self.root()
        rec = r.record(stamp=None, extra={"impact": ["a", "b"], "checks": [{"tier": "A", "status": "pass"}]})
        old = json.loads(rec.read_text(encoding="utf-8"))
        self.assertEqual(r.stamp()[0], 0)
        new = json.loads(rec.read_text(encoding="utf-8"))
        self.assertEqual({k: v for k, v in new.items() if k != KEY}, old)
        self.assertEqual(r.stamp()[0], 0)  # もう一度押しても同じ（押し直せる）
        self.assertEqual(json.loads(rec.read_text(encoding="utf-8")), new)

    def test_K621_SYNC_011_no_log_or_no_record_for_stamp(self) -> None:
        r = self.root()
        r.record(stamp=None)
        r.log.unlink()
        code, msg = r.check()           # 決定ログが無ければ古くなりようが無い（今までと同じ）
        self.assertEqual(code, 0, msg)
        self.assertEqual(r.stamp()[0], 1)  # 印を押す元が無い
        r2 = self.root()
        self.assertEqual(r2.stamp()[0], 1)  # 記録が無い

    def test_K621_SYNC_012_real_tree_has_no_mtime_and_one_g65_line(self) -> None:
        src = SCRIPT.read_text(encoding="utf-8")
        self.assertNotIn("getmtime", src)
        self.assertNotIn("st_mtime", src)
        cmd = "python3 scripts/ci/k621_spec_sync_test.py"
        owners = [p.name for p in (ROOT / "scripts/ci/g65.d").glob("*.txt")
                  if cmd in [ln.strip() for ln in p.read_text(encoding="utf-8").splitlines()]]
        self.assertEqual(owners, ["K-621.txt"])

    def test_K621_SYNC_013_cli_uses_root_and_exit_code(self) -> None:
        r = self.root()
        r.record(stamp=None)

        def run(*args: str) -> "subprocess.CompletedProcess[str]":
            return subprocess.run([sys.executable, str(SCRIPT), *args, "--root", str(r.dir)],
                                  capture_output=True, text=True, timeout=60)

        a = run("check-spec-sync")
        self.assertEqual(a.returncode, 1, a.stdout + a.stderr)
        self.assertTrue(a.stdout.startswith("FAIL"), a.stdout)
        b = run("stamp-spec-sync")
        self.assertEqual(b.returncode, 0, b.stdout + b.stderr)
        c = run("check-spec-sync")
        self.assertEqual(c.returncode, 0, c.stdout + c.stderr)
        self.assertTrue(c.stdout.startswith("OK"), c.stdout)
        r.set_log("# 変えた\n")
        d = run("check-spec-sync")
        self.assertEqual(d.returncode, 1, d.stdout)
        r.set_log("# 決定ログ\n§1 決めたこと\n")  # 相対の --root は呼んだ場所から読む（リポジトリの根からではない）
        e = subprocess.run([sys.executable, str(SCRIPT), "check-spec-sync", "--root", r.dir.name],
                           capture_output=True, text=True, timeout=60, cwd=str(r.dir.parent))
        self.assertEqual(e.returncode, 0, e.stdout + e.stderr)
        self.assertTrue(e.stdout.startswith("OK"), e.stdout)

    def test_K621_SYNC_014_stamp_does_not_overwrite_a_stamp_of_an_older_log(self) -> None:
        r = self.root()
        rec = r.record()                                   # 今の決定ログの印を持つ記録
        r.set_log(r.log.read_text(encoding="utf-8") + "§2 新しい決定\n")
        before = rec.read_bytes()
        code, msg = r.stamp()                              # spec-sync を回さずに印だけ押し直す道は無い
        self.assertEqual(code, 1, msg)
        self.assertIn("spec-sync", msg)
        self.assertEqual(rec.read_bytes(), before)
        self.assertEqual(r.check()[0], 1)                  # 赤のまま
        r.record(day="2026-11-02", stamp=None)             # spec-sync を回して新しい記録ができたら、それに押せる
        self.assertEqual(r.stamp()[0], 0)
        self.assertEqual(r.check()[0], 0)

    def test_K621_SYNC_015_stamp_on_unreadable_record_fails_without_writing(self) -> None:
        r = self.root()
        rec = r.record()
        for broken in ("{壊れた記録", "", "[]", "null"):
            rec.write_text(broken, encoding="utf-8")
            code, msg = r.stamp()
            self.assertEqual(code, 1, f"{broken!r}: {msg}")
            self.assertTrue(msg.startswith("FAIL"), msg)
            self.assertEqual(rec.read_text(encoding="utf-8"), broken)


if __name__ == "__main__":
    unittest.main()
