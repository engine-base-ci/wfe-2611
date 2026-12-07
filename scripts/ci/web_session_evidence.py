#!/usr/bin/env python3
"""画面の試験の組が赤のとき、その組の DB から赤の試験の人のセッションの行を書き出す（K-1545）。

  python3 scripts/ci/web_session_evidence.py collect --log P --pg NAME --out P [--reports 道 …]

赤の試験の時間の窓（Playwright の json の報告・blob の zip）と、api.log の 401 の理由の行
（apps/api/src/middleware/unresolved-log.ts の形）から人を選び、public.sessions・kaname_auth.session・
public.security_events の決めた列だけを JSON に書く。印・メール・IP・UA の列は SQL に書かない（読まない）。
id は伏せた形（# ＋ sha256 の 16 進の頭 12 桁・口の idTag と同じ字）だけ。
赤の試験が 1 つも無ければ DB に SQL を流さない。DB に届かない・SQL が落ちるときも 0 で終わる
（落ちた段は errors に例外の型の名前だけ書き、標準出力に ★ の 1 行を出す。例外の文は印を含み得るので書かない）。
標準ライブラリだけ。環境の変数は読まない。
"""
from __future__ import annotations

import argparse
import glob
import json
import re
import subprocess
import sys
import zipfile
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Callable, Iterable

SLACK = timedelta(seconds=5)
RED = {"failed", "timedOut", "interrupted"}

ALLOWED: dict[str, tuple[str, ...]] = {
    "sessions": ("member", "session", "auth_session", "kind_id", "issued_at", "last_seen_at", "revoked_at",
                 "revoke_reason_id", "device", "country", "login_kind", "terms_pending", "mfa_pending"),
    "auth_sessions": ("auth_user", "auth_session", "created_at", "updated_at", "expires_at"),
    "security_events": ("member", "kind_id", "occurred_at", "reason"),
}

DEFAULT_REPORTS = ("apps/web/pw-reports/*.json", "apps/web/test-results/report.json", "web-part/blob-*/*.zip")

LINE_RE = re.compile(
    r"^\[auth\] 401 セッションを解けなかった reason=(auth_session_missing|session_check_empty|ops_not_allowed|no_miss)"
    r" at=(\S+) method=([A-Z]+) route=(\S+) member=(#[0-9a-f]{12}|-) auth_user=(#[0-9a-f]{12}|-)$"
)
TAG_RE = re.compile(r"^#[0-9a-f]{12}$")


@dataclass(frozen=True)
class Window:
    title: str
    file: str
    start: datetime
    end: datetime


@dataclass(frozen=True)
class Hit:
    reason: str
    at: datetime
    route: str
    member: str
    auth_user: str
    test: str


def _iso(d: datetime) -> str:
    return d.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _parse_iso(s: str) -> datetime:
    d = datetime.fromisoformat(s.replace("Z", "+00:00"))
    if d.tzinfo is None:
        raise ValueError("時刻に時差が無い")
    return d.astimezone(timezone.utc)


def _from_ms(ms: float) -> datetime:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc)


def _json_windows(report: dict) -> list[Window]:
    out: list[Window] = []
    stack = list(report["suites"])
    while stack:
        suite = stack.pop(0)
        for spec in suite.get("specs", []):
            for test in spec["tests"]:
                for res in test["results"]:
                    if res["status"] in RED:
                        start = _parse_iso(res["startTime"])
                        end = start + timedelta(milliseconds=res["duration"])
                        out.append(Window(title=spec["title"], file=spec.get("file", ""), start=start, end=end))
        stack.extend(suite.get("suites", []))
    return out


def _blob_windows(path: str) -> list[Window]:
    with zipfile.ZipFile(path) as z:
        text = z.read("report.jsonl").decode("utf-8")
    begins: dict[str, float] = {}
    out: list[Window] = []
    for raw in text.splitlines():
        if not raw.strip():
            continue
        ev = json.loads(raw)
        params = ev.get("params") or {}
        if ev.get("method") == "onTestBegin":
            begins[params["result"]["id"]] = params["result"]["startTime"]
        elif ev.get("method") == "onTestEnd" and params["result"]["status"] in RED:
            start = _from_ms(begins[params["result"]["id"]])
            end = start + timedelta(milliseconds=params["result"]["duration"])
            out.append(Window(title=params["test"]["testId"], file="", start=start, end=end))
    return out


def red_windows(paths: Iterable[str]) -> list[Window]:
    """赤の試験（failed・timedOut・interrupted）の時間の窓。無い道は飛ばす。読めない・形が違う物は ValueError"""
    out: list[Window] = []
    for p in paths:
        try:
            if p.endswith(".zip"):
                out.extend(_blob_windows(p))
            elif p.endswith(".json"):
                with open(p, encoding="utf-8") as f:
                    out.extend(_json_windows(json.load(f)))
        except FileNotFoundError:
            continue
        except (KeyError, TypeError, AttributeError, IndexError, zipfile.BadZipFile, UnicodeDecodeError) as e:
            raise ValueError(f"報告の形が違う：{type(e).__name__}") from e
    return out


def log_hits(text: str, windows: list[Window]) -> list[Hit]:
    """401 の理由の行のうち、赤の試験の窓（前後に SLACK の余り）の中の物。行の順"""
    out: list[Hit] = []
    for line in text.splitlines():
        m = LINE_RE.match(line.rstrip("\r"))
        if not m:
            continue
        try:
            at = _parse_iso(m.group(2))
        except ValueError:
            continue
        w = next((w for w in windows if w.start - SLACK <= at <= w.end + SLACK), None)
        if w is not None:
            out.append(Hit(reason=m.group(1), at=at, route=m.group(4), member=m.group(5), auth_user=m.group(6), test=w.title))
    return out


def _tag(col: str) -> str:
    return f"('#' || left(encode(sha256(convert_to({col}::text, 'UTF8')), 'hex'), 12))"


def build_sql(windows: list[Window], tags: list[str]) -> str:
    """1 本の文で {sessions, auth_sessions, security_events} の JSON を返す。伏せた形でない字は ValueError（SQL に入れない）"""
    for t in tags:
        if not TAG_RE.match(t):
            raise ValueError("伏せた形でない字")
    if not windows:
        raise ValueError("窓が無い")
    wins = ", ".join(
        f"('{_iso(w.start)}'::timestamptz - interval '5 seconds', '{_iso(w.end)}'::timestamptz + interval '5 seconds')"
        for w in windows
    )
    tag_arr = "array[" + ", ".join(f"'{t}'" for t in tags) + "]::text[]"
    s_cols = ", ".join([
        f"{_tag('s.member_id')} as member", f"{_tag('s.id')} as session", f"{_tag('s.auth_session_id')} as auth_session",
        "s.kind_id", "s.issued_at", "s.last_seen_at", "s.revoked_at", "s.revoke_reason_id", "s.device", "s.country",
        "s.login_kind", "s.terms_pending", "s.mfa_pending",
    ])
    a_cols = ", ".join([
        _tag('a."userId"') + " as auth_user", f"{_tag('a.id')} as auth_session",
        'a."createdAt" as created_at', 'a."updatedAt" as updated_at', 'a."expiresAt" as expires_at',
    ])
    x_user = _tag('x."userId"')
    e_cols = ", ".join([f"{_tag('e.member_id')} as member", "e.kind_id", "e.occurred_at", "e.detail->>'reason' as reason"])
    return (
        f"with w(s, e) as (values {wins}),\n"
        f"tg(t) as (select unnest({tag_arr})),\n"
        "a0 as (select x.id from kaname_auth.session x where exists (select 1 from w where x.\"createdAt\" between w.s and w.e)"
        f" or {x_user} in (select t from tg)),\n"
        "s0 as (select x.id, x.member_id, x.auth_session_id from public.sessions x"
        " where exists (select 1 from w where x.issued_at between w.s and w.e)"
        f" or {_tag('x.member_id')} in (select t from tg)"
        " or x.auth_session_id in (select id from a0)),\n"
        "m as (select distinct member_id from s0)\n"
        "select json_build_object(\n"
        f" 'sessions', coalesce((select json_agg(r order by r.issued_at) from (select {s_cols} from public.sessions s"
        " where s.member_id in (select member_id from m)) r), '[]'::json),\n"
        f" 'auth_sessions', coalesce((select json_agg(r order by r.created_at) from (select {a_cols} from kaname_auth.session a"
        " where a.id in (select id from a0) or a.id in (select auth_session_id from s0)) r), '[]'::json),\n"
        f" 'security_events', coalesce((select json_agg(r order by r.occurred_at) from (select {e_cols} from public.security_events e"
        " where e.member_id in (select member_id from m)) r), '[]'::json)\n"
        ")"
    )


def _empty_people() -> dict[str, list[dict]]:
    return {k: [] for k in ALLOWED}


def _pick(rows: object, keys: tuple[str, ...]) -> list[dict]:
    if not isinstance(rows, list):
        raise ValueError("行が配列でない")
    return [{k: r[k] for k in keys if k in r} for r in rows if isinstance(r, dict)]


def _fail(errors: list[str], step: str, e: BaseException) -> None:
    errors.append(f"{step}: {type(e).__name__}")
    print(f"★ K-1545 書き出し：{step} で {type(e).__name__}")


def _write(out_path: str, result: dict) -> dict:
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2)
    return result


def collect(log_path: str, report_paths: list[str], run_sql: Callable[[str], str], out_path: str) -> dict:
    errors: list[str] = []
    try:
        windows = red_windows(report_paths)
    except Exception as e:  # noqa: BLE001 — 組はもともと赤。投げずに型の名前だけ残す
        _fail(errors, "red_windows", e)
        windows = []
    red = [{"title": w.title, "file": w.file, "start": _iso(w.start), "end": _iso(w.end)} for w in windows]
    if not windows:
        return _write(out_path, {"red": [], "hits": [], "people": _empty_people(), "errors": errors})

    try:
        with open(log_path, encoding="utf-8", errors="replace") as f:
            text = f.read()
    except OSError as e:
        _fail(errors, "api.log", e)
        text = ""
    try:
        hits = log_hits(text, windows)
    except Exception as e:  # noqa: BLE001
        _fail(errors, "log_hits", e)
        hits = []

    tags: list[str] = []
    for h in hits:
        for t in (h.member, h.auth_user):
            if t != "-" and t not in tags:
                tags.append(t)
    people = _empty_people()
    try:
        answer = json.loads(run_sql(build_sql(windows, tags)))
        people = {k: _pick(answer.get(k, []), keys) for k, keys in ALLOWED.items()}
    except Exception as e:  # noqa: BLE001
        _fail(errors, "db", e)
        people = _empty_people()

    result = {
        "red": red,
        "hits": [{"reason": h.reason, "at": _iso(h.at), "route": h.route, "member": h.member,
                  "auth_user": h.auth_user, "test": h.test} for h in hits],
        "people": people,
        "errors": errors,
    }
    return _write(out_path, result)


def _docker_sql(pg_name: str) -> Callable[[str], str]:
    def run(sql: str) -> str:
        return subprocess.run(
            ["docker", "exec", pg_name, "psql", "-U", "postgres", "-d", "kaname_test", "-XAtq", "-v", "ON_ERROR_STOP=1", "-c", sql],
            capture_output=True, text=True, timeout=60, check=True,
        ).stdout
    return run


def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="web_session_evidence.py")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("collect")
    c.add_argument("--log", required=True)
    c.add_argument("--pg", required=True)
    c.add_argument("--out", required=True)
    c.add_argument("--reports", nargs="*")
    a = ap.parse_args(argv)
    reports = a.reports if a.reports else sorted(p for pat in DEFAULT_REPORTS for p in glob.glob(pat))
    try:
        got = collect(a.log, reports, _docker_sql(a.pg), a.out)
        print(f"K-1545 書き出し：赤 {len(got['red'])}・401 の行 {len(got['hits'])}・"
              f"セッション {len(got['people']['sessions'])}・errors {len(got['errors'])} → {a.out}")
    except Exception as e:  # noqa: BLE001 — 書く所で落ちても上げる段を止めない
        print(f"★ K-1545 書き出し：collect で {type(e).__name__}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
