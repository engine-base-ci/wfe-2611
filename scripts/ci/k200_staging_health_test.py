#!/usr/bin/env python3
"""K-200 の試験：staging の健康診断の台本（scripts/ci/staging_health.py）と手順書。行 ID は K200-SH-NNN。
staging そのものにはつながない：手元に立てた作りものの口と画面（127.0.0.1）に当てる。住所と鍵は環境の値の名前で渡す（値は試験の作りもの）"""
from __future__ import annotations

import json
import os
import pathlib
import subprocess
import sys
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts" / "ci" / "staging_health.py"
LAST = sorted(p.name for p in (ROOT / "packages" / "db" / "migrations").glob("*.sql"))[-1]
MARK = "k200-secret-marker-9f3a"          # 鍵の代わりの作りもの。出力に 1 文字も出てはいけない
NAMES = ("STAGING_BASE_URL", "STAGING_API_BASE")


class Fake:
    """作りものの口（/health・/api/auth/ok の事前の問い合わせ）と画面（/login）。振る舞いは cfg で変える"""

    def __init__(self, **cfg):
        self.cfg = {"health_status": 200, "health_body": None, "last": LAST, "allow": "same", "login": 200, "sleep": 0.0, **cfg}
        fake = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):  # 試験の出力を汚さない
                pass

            def _send(self, status: int, body: bytes = b"", headers: dict[str, str] | None = None) -> None:
                self.send_response(status)
                for k, v in (headers or {}).items():
                    self.send_header(k, v)
                self.send_header("content-length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self) -> None:
                c = fake.cfg
                if c["sleep"]:
                    time.sleep(c["sleep"])
                if self.path == "/health":
                    body = c["health_body"]
                    if body is None:
                        body = json.dumps({"ok": True, "version": "0.1.0",
                                           "migrations": {"expected": ["0001_foundation.sql", c["last"]], "order": "ok"}})
                    self._send(c["health_status"], body.encode("utf-8"), {"content-type": "application/json"})
                elif self.path == "/login":
                    self._send(c["login"], b"<html></html>", {"content-type": "text/html"})
                else:
                    self._send(404)

            def do_OPTIONS(self) -> None:
                c = fake.cfg
                if self.path != "/api/auth/ok" or c["allow"] is None:
                    self._send(404)
                    return
                allow = self.headers.get("origin", "") if c["allow"] == "same" else c["allow"]
                self._send(204, b"", {"access-control-allow-origin": allow})

        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def close(self) -> None:
        self.srv.shutdown()
        self.srv.server_close()


def run(env: dict[str, str], *args: str) -> subprocess.CompletedProcess:
    base = {k: v for k, v in os.environ.items() if not k.startswith("STAGING_")}
    return subprocess.run([sys.executable, str(SCRIPT), *args], env={**base, **env}, capture_output=True, text=True,
                          encoding="utf-8", timeout=60)


class StagingHealth(unittest.TestCase):
    def setUp(self) -> None:
        self.fakes: list[Fake] = []

    def tearDown(self) -> None:
        for f in self.fakes:
            f.close()

    def fake(self, **cfg) -> Fake:
        f = Fake(**cfg)
        self.fakes.append(f)
        return f

    def both(self, f: Fake) -> dict[str, str]:
        return {"STAGING_BASE_URL": f.url, "STAGING_API_BASE": f.url}

    def test_K200_SH_001_all_green(self) -> None:
        r = run(self.both(self.fake()))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        for word in ("/health", "migration", "CORS", "/login"):
            self.assertRegex(r.stdout, rf"OK[^\n]*{word}", f"{word} の行が OK で出る")
        self.assertNotIn("★", r.stdout)

    def test_K200_SH_002_startup_failed(self) -> None:
        body = json.dumps({"code": "STARTUP_FAILED", "message": "いまサービスを始められません", "reason": ["secrets:vault=error"]})
        r = run(self.both(self.fake(health_status=503, health_body=body)))
        self.assertEqual(r.returncode, 1)
        self.assertIn("STARTUP_FAILED", r.stdout)
        self.assertIn("secrets:vault=error", r.stdout, "落ちた確かめの名前を出す")

    def test_K200_SH_003_deploy_is_behind(self) -> None:
        r = run(self.both(self.fake(last="0001_foundation.sql")))
        self.assertEqual(r.returncode, 1)
        self.assertIn("配りが遅れている", r.stdout)
        self.assertIn(LAST, r.stdout, "手元の最後の migration の名前")
        self.assertIn("0001_foundation.sql", r.stdout, "staging の最後の migration の名前")

    def test_K200_SH_004_cors(self) -> None:
        for allow in ("https://someone-else.example", None):
            with self.subTest(allow=allow):
                r = run(self.both(self.fake(allow=allow)))
                self.assertEqual(r.returncode, 1)
                self.assertRegex(r.stdout, r"★[^\n]*CORS")

    def test_K200_SH_005_web_login_down(self) -> None:
        r = run(self.both(self.fake(login=500)))
        self.assertEqual(r.returncode, 1)
        self.assertRegex(r.stdout, r"★[^\n]*/login[^\n]*500")

    def test_K200_SH_006_names_missing(self) -> None:
        f = self.fake()
        for name in NAMES:
            with self.subTest(missing=name):
                env = self.both(f)
                env[name] = ""
                r = run(env)
                self.assertEqual(r.returncode, 2)
                self.assertIn(name, r.stdout + r.stderr)
                self.assertNotRegex(r.stdout, r"(?m)^OK")
        r = run(self.both(f), "--need", "STAGING_RESEND_READ_KEY")
        self.assertEqual(r.returncode, 2, "--need の名前が無ければ、口に当てる前に止まる")
        self.assertIn("STAGING_RESEND_READ_KEY", r.stdout + r.stderr)
        self.assertNotRegex(r.stdout, r"(?m)^OK")
        r = run({**self.both(f), "STAGING_RESEND_READ_KEY": MARK}, "--need", "STAGING_RESEND_READ_KEY")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_K200_SH_007_output_has_no_values(self) -> None:
        ok = self.fake()
        bad = self.fake(login=500, allow="https://someone-else.example")
        for f in (ok, bad):
            r = run({**self.both(f), "STAGING_RESEND_READ_KEY": MARK}, "--need", "STAGING_RESEND_READ_KEY")
            out = r.stdout + r.stderr
            self.assertNotIn(MARK, out, "--need の値を出力に書かない")
            self.assertNotIn(f.url, out, "住所をそのまま書かない（頭の 12 文字まで）")
            self.assertIn(f.url[:12], out, "どの住所に当てたかは頭の 12 文字で分かる")

    def test_K200_SH_008_unreachable_and_slow(self) -> None:
        dead = self.fake()
        url = dead.url
        dead.close()
        self.fakes.remove(dead)
        r = run({"STAGING_BASE_URL": url, "STAGING_API_BASE": url}, "--timeout", "2")
        self.assertEqual(r.returncode, 1)
        self.assertIn("届かない", r.stdout)
        t0 = time.monotonic()
        r = run(self.both(self.fake(sleep=5.0)), "--timeout", "1")
        self.assertEqual(r.returncode, 1)
        self.assertIn("時間切れ", r.stdout)
        self.assertLess(time.monotonic() - t0, 15, "答えない口を待ち続けない")

    def test_K200_SH_009_https_only_outside_loopback(self) -> None:
        r = run({"STAGING_BASE_URL": "http://staging.example.invalid", "STAGING_API_BASE": "http://staging.example.invalid"},
                "--timeout", "1")
        self.assertEqual(r.returncode, 2, "手元（127.0.0.1）のほかは https だけ。当てる前に止まる")
        self.assertIn("https", r.stdout + r.stderr)
        self.assertNotIn("届かない", r.stdout, "当てに行っていない")

    def test_K200_SH_010_health_200_but_wrong(self) -> None:
        bodies = {
            "JSON でない": "<html>ok</html>",
            "ok が false": json.dumps({"ok": False, "version": "0.1.0", "migrations": {"expected": [LAST], "order": "ng"}}),
            "migrations が無い": json.dumps({"ok": True, "version": "0.1.0"}),
        }
        for label, body in bodies.items():
            with self.subTest(label):
                r = run(self.both(self.fake(health_body=body)))
                self.assertEqual(r.returncode, 1, "200 でも中身が違えば緑にしない")
                self.assertRegex(r.stdout, r"★[^\n]*/health")

    def test_K200_SH_011_trailing_slash(self) -> None:
        f = self.fake()
        r = run({"STAGING_BASE_URL": f.url + "/", "STAGING_API_BASE": f.url + "/"})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def test_K200_SH_012_docs(self) -> None:
        readme = (ROOT / "infra" / "provision" / "README.md").read_text(encoding="utf-8")
        self.assertNotIn("Railway", readme, "古い順序（Railway）が残っている")
        doc = (ROOT / "infra" / "STAGING.md").read_text(encoding="utf-8")
        self.assertIn("python3 scripts/ci/staging_health.py", doc, "S5 の確かめは台本の命令")
        for name in ("STAGING_BASE_URL", "STAGING_API_BASE", "STAGING_DATABASE_ADMIN_URL", "STAGING_RESEND_READ_KEY"):
            self.assertIn(name, doc, f"CI の秘密の名前 {name}")
        self.assertIn("Only build production", doc, "作業中の版の配りを止める設定（D-140.4）")
        self.assertNotIn("GitHub のリモート", doc, "§0「いま無いもの」が 2026-09 のまま")
        self.assertNotIn("kaname.secrets", doc, "前の CI（act）の秘密のファイルの書き方")


if __name__ == "__main__":
    unittest.main(verbosity=2)
