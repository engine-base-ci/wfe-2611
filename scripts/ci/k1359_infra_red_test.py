#!/usr/bin/env python3
"""K-1359：画面の試験の組で、画面のサーバー・口が組の途中で落ちた・Bridge の組み立てが無いときに、
その組を「台の赤」として 1 つの testcase で出し、試験の赤（何百本の ERR_CONNECTION_REFUSED・dist が無い）と混ぜない。

テストの名前の頭の行 ID（K1359-CI-…）は 11_tickets/K-1359.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。

作る物（実装の段）：scripts/ci/web_infra.py（probe・targets・missing_files・junit_dir・write_red・INFRA）と、
web_run.py（段を流す前に probe・G73 は組み立てを見る）・web_pull.py（赤のファイルの後に probe・落ちていたら止める・合わせる側で台の赤を数える）。
ブラウザも DB も使わない（立てるのはこの試験の中の小さな HTTP のサーバーだけ。git と playwright は差し替える）。
"""
from __future__ import annotations

import http.server
import json
import os
import pathlib
import socket
import sys
import tempfile
import threading
import unittest
import xml.etree.ElementTree as ET
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
import web_infra  # noqa: E402
import web_pull  # noqa: E402
import web_run  # noqa: E402

BRIDGE_DIST = "apps/bridge/dist/browser.js"


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Ok(http.server.BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, *a: object) -> None:  # 試験の出力を汚さない
        pass


class Server:
    """この試験の中だけの、答える HTTP のサーバー（画面と口の代わり）"""

    def __enter__(self) -> str:
        self.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Ok)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        return f"http://127.0.0.1:{self.httpd.server_address[1]}"

    def __exit__(self, *a: object) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()


def red_cases(path: pathlib.Path) -> list[ET.Element]:
    root = ET.parse(path).getroot()
    return [tc for tc in root.iter("testcase") if tc.findall("failure")]


class Tmp(unittest.TestCase):
    """組の作業場所（web-part・junit）を毎回まっさらな置き場にする"""

    def setUp(self) -> None:
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.cwd = os.getcwd()
        os.chdir(self.dir.name)
        self.addCleanup(os.chdir, self.cwd)
        self.junit = pathlib.Path(self.dir.name) / "junit"
        env = {"PLAYWRIGHT_JUNIT_OUTPUT_NAME": str(self.junit / "web.xml"), "GITHUB_RUN_ID": "1", "GITHUB_RUN_ATTEMPT": "1",
               "WEB_PROBE": "1"}
        p = mock.patch.dict(os.environ, env)
        p.start()
        self.addCleanup(p.stop)

    def infra_files(self) -> list[pathlib.Path]:
        return sorted(self.junit.glob("web-infra-*.xml")) if self.junit.is_dir() else []


class Probe(Tmp):
    def test_K1359_CI_001_probe(self) -> None:
        """K1359-CI-001 probe：答えるサーバーだけなら None。1 つでも届かない（閉じた番号）なら、その住所を含む理由の字を返す（試し直しても届かない時だけ）"""
        dead = f"http://127.0.0.1:{free_port()}/health"
        with Server() as up:
            self.assertIsNone(web_infra.probe([up + "/dev/k/showcase", up + "/health"], timeout=2, tries=2))
            why = web_infra.probe([up + "/health", dead], timeout=2, tries=2)
        self.assertIsInstance(why, str)
        self.assertIn(dead, why)

    def test_K1359_CI_002_targets(self) -> None:
        """K1359-CI-002 targets：見る先は workflow の立ち上げの確かめと同じ 2 つ（画面 BASE_URL の /dev/k/showcase・口 API_BASE の /health）。
        値が無ければ組の既定（3124・3011）"""
        self.assertEqual(
            web_infra.targets({"BASE_URL": "http://127.0.0.1:4000", "API_BASE": "http://127.0.0.1:4001"}),
            ["http://127.0.0.1:4000/dev/k/showcase", "http://127.0.0.1:4001/health"],
        )
        self.assertEqual(web_infra.targets({}), ["http://127.0.0.1:3124/dev/k/showcase", "http://127.0.0.1:3011/health"])

    def test_K1359_CI_003_write_red(self) -> None:
        """K1359-CI-003 write_red：JUnit の置き場（PLAYWRIGHT_JUNIT_OUTPUT_NAME のフォルダ）に web-infra-<組>-<段>.xml を 1 つ。
        testcase は 1 つだけ・classname「台」・名前は「台の赤 <組> <段>」・failure の message に理由。別の組・段は別のファイル（上書きしない）"""
        self.assertEqual(web_infra.junit_dir(), str(self.junit))
        a = pathlib.Path(web_infra.write_red("pull-2", "g48", "画面のサーバー http://127.0.0.1:3124 に届かない"))
        b = pathlib.Path(web_infra.write_red("pull-3", "g48", "口 http://127.0.0.1:3011 に届かない"))
        self.assertEqual(a, self.junit / "web-infra-pull-2-g48.xml")
        self.assertNotEqual(a, b)
        cases = [tc for tc in ET.parse(a).getroot().iter("testcase")]
        self.assertEqual(len(cases), 1)
        self.assertEqual(cases[0].get("classname"), "台")
        self.assertEqual(cases[0].get("name"), "台の赤 pull-2 g48")
        self.assertIn("3124", cases[0].find("failure").get("message"))
        self.assertEqual(len(red_cases(b)), 1, "別の組のファイルは残る")
        self.assertEqual(web_infra.INFRA, 3)


class RunStep(Tmp):
    """web_run.run_step：段を流す前に probe。落ちていれば試験を 1 本も流さず台の赤 1 つ・終わりの番号 INFRA"""

    def run_g48(self, down: str | None) -> tuple[int, mock.MagicMock]:
        env = {"CI_WEB_SPECS": '["apps/web/tests/k/a.spec.ts"]', "CI_WEB_TASKS": "[]", "WEB_PART": "all"}
        with mock.patch.dict(os.environ, env), mock.patch.object(web_infra, "probe", return_value=down), \
                mock.patch.object(web_run.subprocess, "run", return_value=mock.Mock(returncode=0)) as run:
            return web_run.run_step("g48", "all", 1, False, {}), run

    def test_K1359_CI_004_g48_down(self) -> None:
        """K1359-CI-004 画面のサーバーが落ちている（組み立てが無く立ち上がらなかった・途中で落ちた）組の G48：playwright を呼ばない・
        台の赤 web-infra-all-g48.xml が 1 つ・終わりの番号は INFRA。届くときは今までどおり流す（台の赤のファイルを作らない）"""
        code, run = self.run_g48("画面のサーバー http://127.0.0.1:3124 に届かない")
        self.assertEqual(code, web_infra.INFRA)
        run.assert_not_called()
        self.assertEqual([p.name for p in self.infra_files()], ["web-infra-all-g48.xml"])
        self.assertEqual(len(red_cases(self.infra_files()[0])), 1)
        code, run = self.run_g48(None)
        self.assertEqual(code, 0)
        self.assertTrue(run.called, "届くときは流す")
        self.assertEqual(len(self.infra_files()), 1, "届くときは台の赤を足さない")

    def test_K1359_CI_005_gate73_bridge(self) -> None:
        """K1359-CI-005 G73：組み立てた Bridge（apps/bridge/dist/browser.js）が無ければ、playwright を呼ばずに台の赤 1 つ（理由に道の名前）・INFRA。
        在って画面も届けば流す。missing_files はほかの段（70）には何も求めない"""
        self.assertEqual(web_infra.missing_files("70", root=self.dir.name), [])
        self.assertEqual(web_infra.missing_files("73", root=self.dir.name), [BRIDGE_DIST])
        env = {"CI_FULL": "true", "WEB_PART": "all"}
        with mock.patch.dict(os.environ, env), mock.patch.object(sys, "argv", ["web_run.py", "gate", "73"]), \
                mock.patch.object(web_run, "gate_tests", return_value=["apps/web/tests/bridge/k379-bridge-chrome.spec.ts"]), \
                mock.patch.object(web_infra, "probe", return_value=None), \
                mock.patch.object(web_infra, "missing_files", return_value=[BRIDGE_DIST]), \
                mock.patch.object(web_run.subprocess, "run", return_value=mock.Mock(returncode=0)) as run:
            code = web_run.run_step("gate", "all", 1, True, {})
        self.assertEqual(code, web_infra.INFRA)
        run.assert_not_called()
        (f,) = self.infra_files()
        self.assertIn(BRIDGE_DIST, red_cases(f)[0].find("failure").get("message"))
        with mock.patch.dict(os.environ, env), mock.patch.object(sys, "argv", ["web_run.py", "gate", "73"]), \
                mock.patch.object(web_run, "gate_tests", return_value=["apps/web/tests/bridge/k379-bridge-chrome.spec.ts"]), \
                mock.patch.object(web_infra, "probe", return_value=None), \
                mock.patch.object(web_infra, "missing_files", return_value=[]), \
                mock.patch.object(web_run.subprocess, "run", return_value=mock.Mock(returncode=0)) as run:
            self.assertEqual(web_run.run_step("gate", "all", 1, True, {}), 0)
        self.assertTrue(run.called)


class Pull(Tmp):
    """web_pull.pull：赤のファイルの後に probe。落ちていればそのファイルを台の赤にして、次の番号を取らずに止める"""

    ITEMS = [{"i": 0, "kind": "g48", "file": "k/a.spec.ts", "tests": 3}, {"i": 1, "kind": "g48", "file": "k/b.spec.ts", "tests": 2},
             {"i": 2, "kind": "g48", "file": "k/c.spec.ts", "tests": 1}]

    def pull(self, probes: list[str | None], rcs: list[int]) -> tuple[int, list[int]]:
        taken: list[int] = []
        rc_iter = iter(rcs)

        def fake_run(cmd: list[str], env: dict) -> mock.Mock:
            blob = env["PLAYWRIGHT_BLOB_OUTPUT_FILE"]
            pathlib.Path(blob).write_bytes(b"zip")
            return mock.Mock(returncode=next(rc_iter))

        def fake_claim(ns: str, i: int, part: str) -> bool:
            taken.append(i)
            return True

        with mock.patch.object(web_pull, "claimed", side_effect=lambda ns: set(taken)), \
                mock.patch.object(web_pull, "claim", side_effect=fake_claim), \
                mock.patch.object(web_pull.subprocess, "run", side_effect=fake_run), \
                mock.patch.object(web_infra, "probe", side_effect=probes):
            code = web_pull.pull("pull-1", [dict(x) for x in self.ITEMS], "h1", {})
        return code, taken

    def test_K1359_CI_006_pull_down_after_red(self) -> None:
        """K1359-CI-006 2 本目が赤で、その後の probe が届かない：3 本目を取らない・2 本目の結果に infra（理由）・2 本目の blob を消す
        （ERR_CONNECTION_REFUSED の赤をまとめに入れない）・台の赤 web-infra-pull-1-g48.xml が 1 つ・終わりの番号 INFRA。
        赤でも probe が届けば試験の赤のまま次を取る（台の赤のファイルを作らない）"""
        code, taken = self.pull(["画面のサーバー http://127.0.0.1:3124 に届かない"], [0, 1])   # probe は赤の 2 本目の後の 1 回だけ
        self.assertEqual(code, web_infra.INFRA)
        self.assertEqual(taken, [0, 1], "落ちた後は次の番号を取らない（ほかの組の台が流す）")
        r = json.loads(pathlib.Path("web-part/items/1-pull-1.json").read_text(encoding="utf-8"))
        self.assertIn("3124", r["infra"])
        self.assertFalse(r["blob"])
        self.assertFalse(pathlib.Path("web-part/blob-g48/1-pull-1.zip").exists())
        self.assertTrue(pathlib.Path("web-part/blob-g48/0-pull-1.zip").exists(), "落ちる前の緑のファイルは残す")
        self.assertEqual([p.name for p in self.infra_files()], ["web-infra-pull-1-g48.xml"])

    def test_K1359_CI_007_pull_red_but_up(self) -> None:
        """K1359-CI-007 赤のファイルの後も probe が届く：試験の赤（終わりの番号 1）・3 本とも流す・infra を書かない・台の赤のファイル無し。
        緑のファイルの後には probe を呼ばない（流すたびに待たない）"""
        with mock.patch.object(web_infra, "write_red") as wr:
            code, taken = self.pull([None], [0, 1, 0])
        self.assertEqual(code, 1)
        self.assertEqual(taken, [0, 1, 2])
        wr.assert_not_called()
        r = json.loads(pathlib.Path("web-part/items/1-pull-1.json").read_text(encoding="utf-8"))
        self.assertNotIn("infra", r)

    def test_K1359_CI_008_report_counts_infra(self) -> None:
        """K1359-CI-008 合わせる側（g48-report）：結果に infra のある番号は「台の赤」の字と理由で問題に出す（「落ちた」と言わない）。
        report_items は blob をまとめずに 1 を返し、台の赤 web-infra-report-g48.xml を 1 つ書く（理由は台の赤の番号とファイルの数）"""
        os.makedirs("web-part/items")
        for it, extra in ((self.ITEMS[0], {"rc": 0, "blob": True}), (self.ITEMS[1], {"rc": 1, "blob": False, "infra": "画面のサーバー http://127.0.0.1:3124 に届かない"})):
            pathlib.Path(f"web-part/items/{it['i']}-pull-1.json").write_text(json.dumps({**it, **extra, "part": "pull-1", "hash": "h1"}), encoding="utf-8")
        pathlib.Path("web-part/items/2-pull-2.json").write_text(json.dumps({**self.ITEMS[2], "rc": 0, "blob": True, "part": "pull-2", "hash": "h1"}), encoding="utf-8")
        bad, _ = web_pull.check_items([dict(x) for x in self.ITEMS], "h1")
        self.assertEqual(len(bad), 1)
        self.assertIn("台の赤", bad[0])
        self.assertIn("3124", bad[0])
        self.assertNotIn("落ちた", bad[0])
        with mock.patch.object(web_pull, "merge") as merge:
            rc = web_run.report_items(True, [], [], [dict(x) for x in self.ITEMS], "h1", {"g48": []}, dict(os.environ))
        self.assertEqual(rc, 1)
        merge.assert_not_called()
        self.assertEqual([p.name for p in self.infra_files()], ["web-infra-report-g48.xml"])

    def test_K1359_CI_010_probe_switch(self) -> None:
        """K1359-CI-010 見る・見ないの切り替え：web_infra.enabled は WEB_PROBE が "1" の時だけ真（前からの台本の試験は立てたサーバー無しで web_run.py を流すので、
        値の無い回は今までどおり見ない）。web の組（matrix の全部の組）の env に WEB_PROBE '1'。値の無い回の run_step は probe を呼ばない"""
        self.assertTrue(web_infra.enabled({"WEB_PROBE": "1"}))
        self.assertFalse(web_infra.enabled({}))
        self.assertFalse(web_infra.enabled({"WEB_PROBE": "0"}))
        import yaml  # noqa: PLC0415（この行だけが workflow を読む）
        wf = yaml.safe_load((ROOT / ".github/workflows/v3-gate.yml").read_text(encoding="utf-8"))
        self.assertEqual(str(wf["jobs"]["web"]["env"]["WEB_PROBE"]), "1")
        env = {"CI_WEB_SPECS": '["apps/web/tests/k/a.spec.ts"]', "CI_WEB_TASKS": "[]", "WEB_PART": "all", "WEB_PROBE": ""}
        with mock.patch.dict(os.environ, env), mock.patch.object(web_infra, "probe", return_value="落ちている") as probe, \
                mock.patch.object(web_run.subprocess, "run", return_value=mock.Mock(returncode=0)):
            self.assertEqual(web_run.run_step("g48", "all", 1, False, {}), 0)
        probe.assert_not_called()

    def test_K1359_CI_009_regression_registered(self) -> None:
        """K1359-CI-009 この試験は G65（前からの CI の台本の試験）に載る：scripts/ci/g65.d/K-1359.txt がこの試験を流す 1 行"""
        line = (ROOT / "scripts/ci/g65.d/K-1359.txt").read_text(encoding="utf-8").strip()
        self.assertEqual(line, "python3 scripts/ci/k1359_infra_red_test.py")


if __name__ == "__main__":
    unittest.main()
