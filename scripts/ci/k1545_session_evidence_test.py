#!/usr/bin/env python3
"""K-1545：画面の試験の組が赤のとき、その組の DB から赤の試験の人のセッションの証拠を書き出す台本
scripts/ci/web_session_evidence.py と、その結線（CI の定義の web の組）を言い当てる。

  python3 scripts/ci/k1545_session_evidence_test.py      全部の行（行 ID は K1545-CI-NNN。11_tickets/K-1545.md の行の表と 1 対 1）

DB にはつながない（SQL を流す所は偽の関数を渡す）。ブラウザも使わない。
"""
from __future__ import annotations

import json
import pathlib
import sys
import tempfile
import unittest
import zipfile
from datetime import datetime, timezone

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
import web_session_evidence as wse  # noqa: E402

TOKEN = "tok-SECRET-1545-must-not-leak"
FORBIDDEN_COLS = ("token", "ipAddress", "userAgent", "last_ip", "ip_region", "email", "device_token_hash")
T0 = datetime(2026, 12, 6, 22, 5, 5, tzinfo=timezone.utc)
MS0 = int(T0.timestamp() * 1000)
TAG_M = "#0123456789ab"
TAG_U = "#abcdef012345"


def iso(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def json_report(results: list[tuple[str, str, int, int]]) -> dict:
    """Playwright の json の報告の形（suites → specs → tests → results）。results は (題, 状態, 始まりの ms, 長さの ms)"""
    specs = [{"title": t, "file": "skeleton/k593-filter-save-reopen.spec.ts",
              "tests": [{"results": [{"status": s, "startTime": iso(st), "duration": d}]}]} for t, s, st, d in results]
    return {"suites": [{"title": "k593", "file": "skeleton/k593-filter-save-reopen.spec.ts", "specs": [],
                        "suites": [{"title": "inner", "specs": specs, "suites": []}]}]}


def blob_zip(path: pathlib.Path, results: list[tuple[str, str, int, int]]) -> None:
    """Playwright の blob の報告（zip の中の report.jsonl・onTestBegin の startTime と onTestEnd の status・duration）"""
    lines = []
    for i, (tid, status, st, d) in enumerate(results):
        rid = f"r{i}"
        lines.append({"method": "onTestBegin", "params": {"testId": tid, "result": {"id": rid, "startTime": st}}})
        lines.append({"method": "onTestEnd", "params": {"test": {"testId": tid}, "result": {"id": rid, "duration": d, "status": status, "errors": []}}})
    with zipfile.ZipFile(path, "w") as z:
        z.writestr("report.jsonl", "\n".join(json.dumps(x) for x in lines) + "\n")


def log_line(reason: str, ms: int, member: str = "-", auth_user: str = "-", route: str = "/api/v1/shell") -> str:
    return f"[auth] 401 セッションを解けなかった reason={reason} at={iso(ms)} method=GET route={route} member={member} auth_user={auth_user}"


def load_web_steps() -> list[dict]:
    """CI の定義（v3-gate.yml）の web の組の段"""
    wf = yaml.safe_load((ROOT / ".github" / "workflows" / "v3-gate.yml").read_text(encoding="utf-8"))
    return wf["jobs"]["web"]["steps"]


class Runner:
    """SQL を流す所の偽物。呼ばれた SQL を覚え、決めた JSON の字を返す"""

    def __init__(self, answer: dict | Exception) -> None:
        self.sql: list[str] = []
        self.answer = answer

    def __call__(self, sql: str) -> str:
        self.sql.append(sql)
        if isinstance(self.answer, Exception):
            raise self.answer
        return json.dumps(self.answer)


DB_ANSWER = {
    "sessions": [{"member": TAG_M, "session": "#111111111111", "auth_session": "#222222222222", "kind_id": "web",
                  "issued_at": iso(MS0 + 1000), "last_seen_at": iso(MS0 + 20000), "revoked_at": iso(MS0 + 20500),
                  "revoke_reason_id": "permission_changed", "device": "chrome/windows", "country": None,
                  "login_kind": None, "terms_pending": False, "mfa_pending": False,
                  "token": TOKEN, "last_ip": "10.93.138.163", "ip_region": "JP"}],
    "auth_sessions": [{"auth_user": TAG_U, "auth_session": "#222222222222", "created_at": iso(MS0 + 1000),
                       "updated_at": iso(MS0 + 1000), "expires_at": iso(MS0 + 7 * 86400000),
                       "token": TOKEN, "ipAddress": "10.93.138.163", "userAgent": "HeadlessChrome"}],
    "security_events": [{"member": TAG_M, "kind_id": "sessions_revoked", "occurred_at": iso(MS0 + 20500),
                         "reason": "permission_changed", "detail": {"ip": "10.93.138.163"}, "email": "x@example.test"}],
}


class K1545(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = pathlib.Path(self.tmp.name)

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def write_json(self, results: list[tuple[str, str, int, int]]) -> pathlib.Path:
        p = self.dir / "k.json"
        p.write_text(json.dumps(json_report(results)), encoding="utf-8")
        return p

    def run_collect(self, reports: list[pathlib.Path], log: str, runner: Runner) -> dict:
        logp = self.dir / "api.log"
        logp.write_text(log, encoding="utf-8")
        out = self.dir / "session-evidence.json"
        got = wse.collect(str(logp), [str(p) for p in reports], runner, str(out))
        self.assertTrue(out.exists(), "書き出す物が無い")
        self.assertEqual(json.loads(out.read_text(encoding="utf-8")), got)
        return got

    def test_K1545_CI_001_red_windows_json_and_blob(self) -> None:
        """赤の試験の窓：json の報告と blob の zip の両方から、failed・timedOut・interrupted だけを始まりと終わりで出す"""
        j = self.write_json([("緑", "passed", MS0 - 60000, 5000), ("K593-M3-03 開き直す", "failed", MS0, 21000),
                             ("飛ばした", "skipped", MS0 + 30000, 0)])
        b = self.dir / "307-pull-35.zip"
        blob_zip(b, [("t-ok", "passed", MS0 + 40000, 5000), ("t-to", "timedOut", MS0 + 50000, 60000),
                     ("t-int", "interrupted", MS0 + 120000, 1000)])
        ws = wse.red_windows([str(j), str(b), str(self.dir / "無い.json")])
        got = sorted((w.title, w.start, w.end) for w in ws)
        self.assertEqual(got, sorted([
            ("K593-M3-03 開き直す", T0, datetime.fromtimestamp((MS0 + 21000) / 1000, tz=timezone.utc)),
            ("t-to", datetime.fromtimestamp((MS0 + 50000) / 1000, tz=timezone.utc), datetime.fromtimestamp((MS0 + 110000) / 1000, tz=timezone.utc)),
            ("t-int", datetime.fromtimestamp((MS0 + 120000) / 1000, tz=timezone.utc), datetime.fromtimestamp((MS0 + 121000) / 1000, tz=timezone.utc)),
        ]))
        self.assertEqual([w.file for w in ws if w.title.startswith("K593")], ["skeleton/k593-filter-save-reopen.spec.ts"])

    def test_K1545_CI_002_no_red_no_db(self) -> None:
        """赤の試験が無い（全部緑・飛ばしただけ・報告が無い）：DB に SQL を 1 本も流さず、red が空の物を書く"""
        for reports in ([self.write_json([("緑", "passed", MS0, 1000), ("飛", "skipped", MS0, 0)])], []):
            r = Runner(DB_ANSWER)
            got = self.run_collect(reports, log_line("session_check_empty", MS0 + 100, auth_user=TAG_U) + "\n", r)
            self.assertEqual(r.sql, [])
            self.assertEqual(got["red"], [])
            self.assertEqual(got["hits"], [])
            self.assertEqual(got["people"], {"sessions": [], "auth_sessions": [], "security_events": []})

    def test_K1545_CI_003_log_hits_in_window(self) -> None:
        """401 の行のうち、赤の試験の窓（前後 5 秒の余り）の中の物だけを拾う。形の違う行・伏せた形でない印の行は拾わない"""
        w = wse.Window(title="red", file="f", start=T0, end=datetime.fromtimestamp((MS0 + 21000) / 1000, tz=timezone.utc))
        text = "\n".join([
            "[api:dev] 起動 port 3011",
            log_line("session_check_empty", MS0 + 20500, auth_user=TAG_U),            # 中
            log_line("ops_not_allowed", MS0 - 4000, member=TAG_M, auth_user=TAG_U),    # 前の余りの中
            log_line("auth_session_missing", MS0 + 26500),                              # 後の余りの外
            log_line("no_miss", MS0 - 6000),                                            # 前の余りの外
            log_line("session_check_empty", MS0 + 1000, member="#ZZZ'; drop table x;--"),  # 伏せた形でない
            "[auth] 401 セッションを解けなかった reason=bogus at=x",                       # 形が違う
        ])
        hits = wse.log_hits(text, [w])
        self.assertEqual([(h.reason, h.member, h.auth_user, h.test) for h in hits],
                         [("session_check_empty", "-", TAG_U, "red"), ("ops_not_allowed", TAG_M, TAG_U, "red")])

    def test_K1545_CI_004_sql_has_no_secret_columns_and_rejects_bad_tags(self) -> None:
        """SQL：窓の時刻と伏せた形を持ち、印・IP・UA・メールの列を読まない。伏せた形でない字は ValueError（SQL に入れない）"""
        w = wse.Window(title="red", file="f", start=T0, end=datetime.fromtimestamp((MS0 + 21000) / 1000, tz=timezone.utc))
        sql = wse.build_sql([w], [TAG_M, TAG_U])
        for col in FORBIDDEN_COLS:
            self.assertNotRegex(sql, rf'(?<![A-Za-z_]){col}(?![A-Za-z_])', f"読まない列 {col} を SQL が読む")
        for want in (TAG_M, TAG_U, "2026-12-06T22:05:05.000Z", "public.sessions", "kaname_auth.session", "public.security_events"):
            self.assertIn(want, sql)
        for bad in ("#0123", "0123456789ab", "#0123456789ab'--", "#0123456789AB"):
            with self.assertRaises(ValueError):
                wse.build_sql([w], [bad])

    def test_K1545_CI_005_collect_writes_only_allowed_keys(self) -> None:
        """赤がある回：SQL を 1 本だけ流し、答えの行から決めた鍵だけを残す（印・IP・UA・メール・detail は書き出す物に入らない）"""
        j = self.write_json([("K593-M3-03 開き直す", "failed", MS0, 21000)])
        r = Runner(DB_ANSWER)
        got = self.run_collect([j], log_line("session_check_empty", MS0 + 20500, auth_user=TAG_U) + "\n", r)
        self.assertEqual(len(r.sql), 1)
        self.assertIn(TAG_U, r.sql[0])
        self.assertEqual([x["title"] for x in got["red"]], ["K593-M3-03 開き直す"])
        self.assertEqual(len(got["hits"]), 1)
        self.assertEqual(set(got["people"]["sessions"][0]), set(wse.ALLOWED["sessions"]))
        self.assertEqual(got["people"]["sessions"][0]["revoke_reason_id"], "permission_changed")
        self.assertEqual(set(got["people"]["auth_sessions"][0]), set(wse.ALLOWED["auth_sessions"]))
        self.assertEqual(set(got["people"]["security_events"][0]), set(wse.ALLOWED["security_events"]))
        text = json.dumps(got, ensure_ascii=False)
        for leak in (TOKEN, "10.93.138.163", "HeadlessChrome", "x@example.test", '"JP"'):
            self.assertNotIn(leak, text)
        for keys in wse.ALLOWED.values():
            self.assertFalse(set(keys) & set(FORBIDDEN_COLS), "決めた鍵に読まない列の名前がある")

    def test_K1545_CI_006_db_failure_is_recorded_not_raised(self) -> None:
        """DB に届かない・SQL が落ちる：投げずに errors に種類を書き、赤の窓と 401 の行は残して書き出す（組の赤はもともと赤）"""
        j = self.write_json([("K593-M3-03 開き直す", "failed", MS0, 21000)])
        got = self.run_collect([j], log_line("auth_session_missing", MS0 + 20500) + "\n",
                               Runner(RuntimeError(f"psql: connection refused {TOKEN}")))
        self.assertEqual(len(got["red"]), 1)
        self.assertEqual(len(got["hits"]), 1)
        self.assertEqual(got["people"], {"sessions": [], "auth_sessions": [], "security_events": []})
        self.assertEqual(len(got["errors"]), 1)
        self.assertIn("RuntimeError", got["errors"][0])
        self.assertNotIn(TOKEN, json.dumps(got, ensure_ascii=False))  # 例外の文は書かない（種類だけ）

    def test_K1545_CI_007_ci_step_only_on_failure_before_upload(self) -> None:
        """CI の定義の web の組：書き出す段は if: failure() で、web-logs を上げる段より前。web-logs は書き出した物も上げる"""
        steps = load_web_steps()
        idx = [i for i, s in enumerate(steps) if "web_session_evidence.py" in str(s.get("run", ""))]
        self.assertEqual(len(idx), 1, "書き出す段が 1 つでない")
        ev = steps[idx[0]]
        self.assertEqual(ev.get("if"), "${{ failure() }}")
        self.assertIn("collect", ev["run"])
        self.assertIn('--pg "$PG_NAME"', ev["run"])
        self.assertIn('--out "$RUNNER_TEMP/session-evidence.json"', ev["run"])
        up = [i for i, s in enumerate(steps) if str(s.get("with", {}).get("name", "")).startswith("web-logs-")]
        self.assertEqual(len(up), 1)
        self.assertLess(idx[0], up[0], "上げる段より後ろにある")
        self.assertIn("${{ runner.temp }}/session-evidence.json", steps[up[0]]["with"]["path"])
        stop = [i for i, s in enumerate(steps) if str(s.get("name", "")).startswith("DB を消す")]
        self.assertTrue(stop and idx[0] < stop[0], "DB を消した後に書き出そうとしている")
        gen = (ROOT / "05_flow/build_testplan.py").read_text(encoding="utf-8")
        self.assertIn("web_session_evidence.py collect", gen, "生成の元（build_testplan.py）に段が無い（regen_all.py で消える）")

    def test_K1545_CI_009_upload_warns_when_missing(self) -> None:
        """手順 2 の失敗：書き出す物が無い回も、web-logs を上げる段は if-no-files-found: warn（赤にせず api.log と web.log は上がる）"""
        steps = load_web_steps()
        up = [s for s in steps if str(s.get("with", {}).get("name", "")).startswith("web-logs-")]
        self.assertEqual(len(up), 1)
        self.assertEqual(up[0]["with"].get("if-no-files-found"), "warn")
        for want in ("${{ runner.temp }}/api.log", "${{ runner.temp }}/web.log", "${{ runner.temp }}/session-evidence.json"):
            self.assertIn(want, up[0]["with"]["path"])

    def test_K1545_CI_008_api_wiring(self) -> None:
        """口の結線：app.ts が全部の道の頭で logUnresolved401 を使い、認証の部品の口で写しの頭の理由を元の頭に移す"""
        app = (ROOT / "apps/api/src/app.ts").read_text(encoding="utf-8")
        self.assertRegex(app, r'app\.use\("\*", logUnresolved401\(\)\)')
        self.assertLess(app.index("logUnresolved401()"), app.index('app.on(["GET", "POST"], "/api/auth/*"'))
        self.assertRegex(app, r"carrySessionMiss\(web, h\)")


if __name__ == "__main__":
    unittest.main(verbosity=2)
