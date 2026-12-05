#!/usr/bin/env python3
"""K-1370：web-report の組（web_run.py g48-report）が、並びの番号に落ち・二重・印の違いがある回でも、流れた試験の JUnit（junit/web.xml・web-skeleton.xml）を作る。

前は、check_items が問題を 1 つでも出すと、まとめ（merge-reports）も記録も作らずに 1 で終わった。段の全部の CI（run 46269222960）で
成果物の取り寄せが 1 つ落ちて 6 本の結果が無かっただけで web.xml が無くなり、流れて通った行（K1336-UI-001 ほか）まで「流れていない」に数えられ、
段の 8 本の葉が全部作る段に戻った。
直した後：番号ごとに「数える結果」をちょうど 1 つ選び（並びと段・ファイル・並びの印が同じ物・二重なら組の番号の小さい方）、それ以外の blob は
web-part/aside-<段>/ へ外してから段ごとにまとめる。落ちた番号の試験は JUnit に出ない（流れていない＝本当のこと）。問題があれば今までどおり ★ で 1・
記録と照らし（ci_results.py record・op_gate.py）は流さない（K-1304 の「並びのどの番号にも結果がちょうど 1 つ」「試験の集合が並びと同じ」は赤の判定のまま）。
本物の Playwright（K1304_PW か apps/web/node_modules）で小さな置き場を流して確かめる。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
import k1304_web_shards_test as k1304  # noqa: E402  小さな置き場（project）・Playwright の道（PW・pw_cmd）・偽の結果（put_items）は K-1304 の物を使う
import web_pull  # noqa: E402
import web_run  # noqa: E402

# 並び（K1304-CI-004 と同じ置き場）：0 a3（3 本・2 本目が赤）・1 b1（2）・2 a2（2）・3 s1（g59・2）・4 a1（1）・5 a1x（1）・6 a4（1）。G48 の試験は 10 本
G48_ALL = 10


def named(names: dict[str, bool], row: str) -> bool:
    """行 ID で testcase を 1 つ当て、落ちたかを返す（describe の中の試験は「まとまり … › <名前>」になるので › の後ろも当てる）"""
    hit = [v for n, v in names.items() if re.search(rf"(^| › ){re.escape(row)} ", n)]
    if len(hit) != 1:
        raise AssertionError(f"{row} の testcase が {len(hit)} 本（{sorted(names)[:12]}）")
    return hit[0]


def cases(xml: pathlib.Path) -> list[tuple[str, bool]]:
    """JUnit の testcase の（名前, 落ちたか）"""
    text = xml.read_text(encoding="utf-8")
    out = []
    for m in re.finditer(r'<testcase name="([^"]*)"[^>]*?(/>|>(.*?)</testcase>)', text, re.S):
        out.append((m.group(1), "<failure" in (m.group(3) or "")))
    return out


class Report(unittest.TestCase):
    """並びの番号に問題がある回でも、流れた試験の JUnit を作る"""

    base: pathlib.Path
    items: list[dict]
    h: str
    env: dict[str, str]

    @classmethod
    def setUpClass(cls) -> None:
        if not k1304.PW.exists():
            raise AssertionError(f"Playwright が入っていない（{k1304.PW}。CI の組は pnpm install で入る・飛ばして緑にしない）")
        cls._tmp = tempfile.TemporaryDirectory()
        cls.base = pathlib.Path(cls._tmp.name) / "base"
        cls.base.mkdir()
        k1304.project(cls.base)
        cls.env = {k: v for k, v in os.environ.items() if not k.startswith(("PLAYWRIGHT_", "PW_", "CI"))}
        old = os.getcwd()
        os.chdir(cls.base)
        try:
            with mock.patch.object(web_pull, "PW", k1304.pw_cmd()), contextlib.redirect_stdout(io.StringIO()):
                cls.items, cls.h, _ = web_pull.make_queue(True, [], [], cls.env)
                web_pull.pull("pull-1", cls.items, cls.h, {**cls.env, "GITHUB_RUN_ID": "9", "GITHUB_RUN_ATTEMPT": "1"})
        finally:
            os.chdir(old)

    @classmethod
    def tearDownClass(cls) -> None:
        cls._tmp.cleanup()

    def tree(self) -> pathlib.Path:
        """流し終えた置き場を写す（試験ごとに壊し方を変える）"""
        t = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, t, True)
        d = pathlib.Path(t) / "w"
        shutil.copytree(self.base, d, symlinks=True)
        (d / "junit").mkdir(exist_ok=True)
        return d

    def drop(self, d: pathlib.Path, i: int) -> None:
        for f in [*(d / "web-part/items").glob(f"{i}-*.json"), *(d / "web-part").glob(f"blob-*/{i}-*.zip")]:
            f.unlink()

    def report(self, d: pathlib.Path) -> tuple[int, str, mock.MagicMock]:
        out = io.StringIO()
        old = os.getcwd()
        os.chdir(d)
        try:
            with mock.patch.object(web_pull, "PW", k1304.pw_cmd()), \
                    mock.patch.dict(os.environ, {**self.env, "GITHUB_RUN_ID": "9", "GITHUB_RUN_ATTEMPT": "1", "CI_FULL": "true",
                                                 "PLAYWRIGHT_JUNIT_OUTPUT_NAME": str(d / "junit/web.xml")}, clear=True), \
                    mock.patch.object(web_run, "run_all", return_value=0) as ra, contextlib.redirect_stdout(out):
                rc = web_run.report(True, [], {})
        finally:
            os.chdir(old)
        return rc, out.getvalue(), ra

    def test_K1370_WR_001_missing_number_still_writes_junit_of_what_ran(self) -> None:
        """K1370-WR-001 並びの番号 2（k/a2.spec.ts・2 本）の結果が無い（成果物の取り寄せが落ちた形）→ ★「結果が無い（落ちた）」で 1。
        それでも junit/web.xml が在り、testcase は流れた 8 本（10 − 2）・a2 の試験は 0。赤の K9-UI-a3spec2 は failure、通った K9-UI-b1spec1 と K9-UI-a1spec1 は failure 無し。
        junit/web-skeleton.xml も在る（2 本）。記録と照らし（run_all）は流さない。「流れていない試験 2」を出す"""
        d = self.tree()
        self.drop(d, 2)
        rc, out, ra = self.report(d)
        self.assertEqual(rc, 1, out)
        self.assertIn("k/a2.spec.ts の結果が無い（落ちた）", out)
        self.assertIn("流れていない試験 2", out)
        got = cases(d / "junit/web.xml")
        self.assertEqual(len(got), G48_ALL - 2, out)
        names = dict(got)
        self.assertFalse([n for n in names if "a2.spec" in n])
        self.assertTrue(named(names, "K9-UI-a3spec2"), "赤の行は failure")
        for ok in ("K9-UI-b1spec1", "K9-UI-a1spec1"):
            self.assertFalse(named(names, ok), f"通った行 {ok} に failure が無い")
        self.assertEqual(len(cases(d / "junit/web-skeleton.xml")), 2)
        ra.assert_not_called()

    def test_K1370_WR_002_twice_counts_one_result(self) -> None:
        """K1370-WR-002 番号 4（k/a1.spec.ts）の結果が pull-1 と pull-2 の 2 つ → ★「2 回流した」で 1。web.xml の testcase は 10 本で、
        K9-UI-a1spec1 はちょうど 1 本（二重に数えない）。数えるのは組の番号の小さい pull-1 の結果で、pull-2 の blob は web-part/aside-g48/ に外す。run_all は流さない"""
        d = self.tree()
        blob = next((d / "web-part/blob-g48").glob("4-*.zip"))
        shutil.copy(blob, blob.with_name("4-pull-2.zip"))
        it = json.loads(next((d / "web-part/items").glob("4-*.json")).read_text(encoding="utf-8"))
        (d / "web-part/items/4-pull-2.json").write_text(json.dumps({**it, "part": "pull-2"}), encoding="utf-8")
        rc, out, ra = self.report(d)
        self.assertEqual(rc, 1, out)
        self.assertIn("k/a1.spec.ts を 2 回流した", out)
        got = [n for n, _ in cases(d / "junit/web.xml")]
        self.assertEqual(len(got), G48_ALL, out)
        self.assertEqual(sum(1 for n in got if re.search(r"(^| › )K9-UI-a1spec1 ", n)), 1)
        self.assertTrue((d / "web-part/aside-g48/4-pull-2.zip").exists(), "数えない blob は外す")
        self.assertTrue((d / "web-part/blob-g48/4-pull-1.zip").exists(), "数える blob は残す")
        ra.assert_not_called()

    def test_K1370_WR_003_other_queue_and_extra_number_are_not_counted(self) -> None:
        """K1370-WR-003 番号 5（k/a1x.spec.ts）の結果の並びの印が違う・並びに無い番号 9 の結果（blob つき）がある → ★ で 1。
        web.xml の testcase は 9 本（a1x の 1 本を数えない）で、番号 9 の blob の試験も入らない（testcase の名前が二重にならない）。run_all は流さない"""
        d = self.tree()
        f5 = next((d / "web-part/items").glob("5-*.json"))
        r5 = json.loads(f5.read_text(encoding="utf-8"))
        f5.write_text(json.dumps({**r5, "hash": "zzz"}), encoding="utf-8")
        blob6 = next((d / "web-part/blob-g48").glob("6-*.zip"))
        shutil.copy(blob6, blob6.with_name("9-pull-1.zip"))
        r6 = json.loads(next((d / "web-part/items").glob("6-*.json")).read_text(encoding="utf-8"))
        (d / "web-part/items/9-pull-1.json").write_text(json.dumps({**r6, "i": 9}), encoding="utf-8")
        rc, out, ra = self.report(d)
        self.assertEqual(rc, 1, out)
        self.assertIn("並びが違う", out)
        self.assertIn("[9] 並びに無い番号の結果がある", out)
        got = [n for n, _ in cases(d / "junit/web.xml")]
        self.assertEqual(len(got), G48_ALL - 1, out)
        self.assertFalse([n for n in got if "a1x.spec" in n])
        self.assertEqual(len(got), len(set(got)), "番号 9 の写しの試験が二重に入らない")
        ra.assert_not_called()

    def test_K1370_WR_004_kind_without_any_result_writes_no_xml_for_it(self) -> None:
        """K1370-WR-004 G59 のただ 1 つの番号 3（skeleton/s1.spec.ts）の結果が無い → ★ で 1。G59 は「まとめる結果が無い」と出して
        merge-reports を呼ばず web-skeleton.xml を作らない（blob-g59/ の置き場ごと無い形）。G48 の web.xml は 10 本で作る。run_all は流さない"""
        d = self.tree()
        self.drop(d, 3)
        shutil.rmtree(d / "web-part/blob-g59")   # run 46269222960 と同じく、その段の結果を持つ成果物が 1 つも届かない＝置き場ごと無い
        rc, out, ra = self.report(d)
        self.assertEqual(rc, 1, out)
        self.assertIn("g59：まとめる結果が無い", out)
        self.assertFalse((d / "junit/web-skeleton.xml").exists())
        self.assertEqual(len(cases(d / "junit/web.xml")), G48_ALL, out)
        ra.assert_not_called()

    def test_K1370_WR_005_complete_queue_same_as_before(self) -> None:
        """K1370-WR-005 落ちも二重も無い回は今までと同じ：G48 に赤のファイル（a3）が在るので「試験が赤のファイル 1 本」で 1・記録と照らしは流さない・
        web.xml は 10 本・web-part/aside-* は作らない。偽の結果で G48 を全部緑にした回（まとめと集合の照らしは偽）は、記録と照らし（run_all）を 1 回流し 0"""
        d = self.tree()
        rc, out, ra = self.report(d)
        self.assertEqual(rc, 1, out)
        self.assertIn("試験が赤のファイル 1 本", out)
        self.assertEqual(len(cases(d / "junit/web.xml")), G48_ALL)
        self.assertFalse(list((d / "web-part").glob("aside-*")))
        ra.assert_not_called()
        with tempfile.TemporaryDirectory() as t:
            g = pathlib.Path(t)
            k1304.put_items(g, self.items, self.h)
            for it in self.items:
                p = g / "web-part" / f"blob-{it['kind']}" / f"{it['i']}-pull-1.zip"
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(b"")
            old = os.getcwd()
            os.chdir(g)
            try:
                with mock.patch.object(web_pull, "merge", return_value=0) as mg, mock.patch.object(web_pull, "same_tests", return_value=[]), \
                        mock.patch.object(web_run, "run_all", return_value=0) as ra2, contextlib.redirect_stdout(io.StringIO()):
                    rc2 = web_run.report_items(True, [], [], self.items, self.h, {"g48": [], "g59": []}, {"GITHUB_SHA": "abc"})
            finally:
                os.chdir(old)
            self.assertEqual(rc2, 0)
            self.assertEqual(sorted(c.args[0] for c in mg.call_args_list), ["g48", "g59"])
            ra2.assert_called_once()
            self.assertIn("record", " ".join(ra2.call_args.args[0][0]))

    def test_K1370_WR_006_bad_queue_still_merges_each_kind_and_never_records(self) -> None:
        """K1370-WR-006 偽の結果：番号 1 が落ち・番号 0 が二重の回でも、段ごとに merge を 1 回ずつ呼ぶ（G48・G59）・記録と照らし（run_all）は 1 度も呼ばない・
        終わりの値は 1（K-1304 の赤の判定は変えない）。G48 の merge を呼んだ時点で、二重の 2 つ目（0-pull-2.zip）は aside-g48/ に移っている"""
        with tempfile.TemporaryDirectory() as t:
            g = pathlib.Path(t)
            k1304.put_items(g, self.items, self.h, drop=(1,), twice=(0,))
            for f in (g / "web-part/items").glob("*.json"):
                r = json.loads(f.read_text(encoding="utf-8"))
                p = g / "web-part" / f"blob-{r['kind']}" / f"{r['i']}-{r['part']}.zip"
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(b"")
            old = os.getcwd()
            os.chdir(g)
            try:
                seen: list[tuple[str, bool, bool]] = []

                def at_merge(kind, *a, **kw):   # noqa: ANN001,ANN002,ANN003
                    seen.append((kind, (g / "web-part/blob-g48/0-pull-2.zip").exists(), (g / "web-part/aside-g48/0-pull-2.zip").exists()))
                    return 0

                with mock.patch.object(web_pull, "merge", side_effect=at_merge) as mg, mock.patch.object(web_pull, "same_tests", return_value=[]), \
                        mock.patch.object(web_run, "run_all", side_effect=AssertionError("問題のある回は記録しない")), \
                        contextlib.redirect_stdout(io.StringIO()):
                    rc = web_run.report_items(True, [], [], self.items, self.h, {"g48": [], "g59": []}, {"GITHUB_SHA": "abc"})
            finally:
                os.chdir(old)
            self.assertEqual(rc, 1)
            self.assertEqual(sorted(c.args[0] for c in mg.call_args_list), ["g48", "g59"])
            self.assertIn(("g48", False, True), seen, "g48 の merge を呼んだ時点で、二重の 2 つ目は blob-g48 に無く aside-g48 に在る")

    def test_K1370_WR_007_blob_without_result_is_set_aside(self) -> None:
        """K1370-WR-007 番号 6（k/a4.spec.ts）の items の結果だけが無く blob は在る → 1・★「k/a4.spec.ts の結果が無い（落ちた）」。
        数える結果の <番号>-<組>.zip 以外は全部外すので、web.xml は 9 本で K9-UI-lib1 a4 は 0・web-part/aside-g48/6-pull-1.zip が在る。run_all は呼ばない"""
        d = self.tree()
        for f in (d / "web-part/items").glob("6-*.json"):
            f.unlink()
        rc, out, ra = self.report(d)
        self.assertEqual(rc, 1, out)
        self.assertIn("k/a4.spec.ts の結果が無い（落ちた）", out)
        got = [n for n, _ in cases(d / "junit/web.xml")]
        self.assertEqual(len(got), G48_ALL - 1, out)
        self.assertFalse([n for n in got if "K9-UI-lib1 a4" in n])
        self.assertTrue((d / "web-part/aside-g48/6-pull-1.zip").exists(), "結果の無い blob は外す")
        ra.assert_not_called()

    def test_K1370_WR_008_one_kind_merge_fails_next_kind_still_merges(self) -> None:
        """K1370-WR-008 偽の結果：並びは揃っているが G48 の merge-reports だけが 1 で終わる → ★「g48 の blob をまとめられない」・
        続けて G59 もまとめる（merge を g48・g59 で 1 回ずつ）・終わりの値は 1・記録と照らし（run_all）は呼ばない"""
        with tempfile.TemporaryDirectory() as t:
            g = pathlib.Path(t)
            k1304.put_items(g, self.items, self.h)
            for it in self.items:
                p = g / "web-part" / f"blob-{it['kind']}" / f"{it['i']}-pull-1.zip"
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(b"")
            out = io.StringIO()
            old = os.getcwd()
            os.chdir(g)
            try:
                with mock.patch.object(web_pull, "merge", side_effect=lambda kind, *a, **kw: 1 if kind == "g48" else 0) as mg, \
                        mock.patch.object(web_pull, "same_tests", return_value=[]), \
                        mock.patch.object(web_run, "run_all", side_effect=AssertionError("まとめられない回は記録しない")), contextlib.redirect_stdout(out):
                    rc = web_run.report_items(True, [], [], self.items, self.h, {"g48": [], "g59": []}, {"GITHUB_SHA": "abc"})
            finally:
                os.chdir(old)
            self.assertEqual(rc, 1, out.getvalue())
            self.assertIn("g48 の blob をまとめられない", out.getvalue())
            self.assertEqual([c.args[0] for c in mg.call_args_list], ["g48", "g59"])


    def test_K1370_WR_009_set_aside_blob_without_bad_queue_is_red(self) -> None:
        """K1370-WR-009 items は揃い（並びの問題は無い）、blob-g48/ に items の無い zip（4-pull-2.zip）が 1 つ → ★「数えない blob がある」とその道を出す・
        外した zip は web-part/aside-g48/4-pull-2.zip に在り blob-g48/4-pull-1.zip は残る・web.xml は 10 本・run_all は呼ばない。
        偽の結果で G48 を全部緑にした回（まとめと集合の照らしは偽）でも、外した blob があれば終わりの値は 1 で run_all を呼ばない（黙って緑にしない）"""
        d = self.tree()
        blob = next((d / "web-part/blob-g48").glob("4-*.zip"))
        shutil.copy(blob, blob.with_name("4-pull-2.zip"))
        rc, out, ra = self.report(d)
        self.assertEqual(rc, 1, out)
        self.assertIn("数えない blob がある", out)
        self.assertIn("4-pull-2.zip", out)
        self.assertTrue((d / "web-part/aside-g48/4-pull-2.zip").exists(), "数えない blob は外す")
        self.assertTrue((d / "web-part/blob-g48/4-pull-1.zip").exists(), "数える blob は残す")
        self.assertEqual(len(cases(d / "junit/web.xml")), G48_ALL, out)
        ra.assert_not_called()
        with tempfile.TemporaryDirectory() as t:
            g = pathlib.Path(t)
            k1304.put_items(g, self.items, self.h)
            for it in self.items:
                p = g / "web-part" / f"blob-{it['kind']}" / f"{it['i']}-pull-1.zip"
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(b"")
            (g / "web-part/blob-g48/4-pull-2.zip").write_bytes(b"")
            out2 = io.StringIO()
            old = os.getcwd()
            os.chdir(g)
            try:
                with mock.patch.object(web_pull, "merge", return_value=0), mock.patch.object(web_pull, "same_tests", return_value=[]), \
                        mock.patch.object(web_run, "run_all", side_effect=AssertionError("外した blob がある回は記録しない")) as ra2, \
                        contextlib.redirect_stdout(out2):
                    rc2 = web_run.report_items(True, [], [], self.items, self.h, {"g48": [], "g59": []}, {"GITHUB_SHA": "abc"})
            finally:
                os.chdir(old)
            self.assertEqual(rc2, 1, out2.getvalue())
            self.assertIn("数えない blob がある", out2.getvalue())
            ra2.assert_not_called()
            self.assertTrue((g / "web-part/aside-g48/4-pull-2.zip").exists())

if __name__ == "__main__":
    unittest.main()
