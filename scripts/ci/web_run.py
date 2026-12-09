#!/usr/bin/env python3
"""web の組の実ブラウザの試験を流す（K-177）。全部の回は今までの命令、チケットの範囲の回は選んだ試験だけ。

  python3 scripts/ci/web_run.py g48|g59     env：CI_FULL（true/false）・CI_WEB_SPECS（JSON の一覧）・CI_WEB_TASKS（JSON・g48 だけ）

g48：試験を流す → 結果の記録（ci_results.py record）→ 照らす（op_gate.py：全部の回は --all・範囲の回は選んだ試験の持ち主だけ --task）
g59：中間の試験（apps/web/tests/skeleton）。範囲の回は選んだものだけ。どちらも、選んだ物が無ければ何も流さない（0 で終わる）
外す試験（2026-12-09 代表「直せよ」）：env CI_PENDING（static の出力 pending＝{"tickets", "tests"}・ci_scope_pending.py）の tests を、
  どの段（全部の回の e2e:k・tests/skeleton・専用の段の設定の一覧・範囲の回の一覧・取りに行く並び）からも外す。外す物を含む置き場だけを
  ファイルに開く（web_pull.expand）。全部の回の照らし（op_gate.py --all）は tickets を --skip-task で外す。CI_PENDING が読めなければ流さず ★
gate <段>：専用の段の画面の試験（ci_scope.json の web_select.gates・K-238）。全部の回は設定の一覧、範囲の回は CI_WEB_GATES の選んだ試験だけ。
  選ばれていなければ何も流さない（0 で終わる）。g48・g59 は、CI_WEB_GATES に流す物があれば「両方の段が空＝壊れている」にしない

分けて流す（K-1304・取りに行く形）：置き場の変数 WEB_SHARDS（無ければ 1）の数だけ台を立て、どの台も G48 と G59 の
  「まだ流していない試験のファイル」を 1 本ずつ取りに行って流す（組を前もって決めない・過去の時間が無くても偏らない）。専用の段は 1 組ずつ。
  shards --github-output <道>：static の組で、WEB_SHARDS_VAR から web_shards（数）と web_parts（web の組の matrix の一覧）を出す。
    1（か空）なら ["all"]＝今と同じ 1 組。2 以上なら ["pull-1"…"pull-N", "g<専用の段>"…]。数でない・範囲の外は赤
  pull-<i> の組の G48 の段（G59 の段は何もしない）：並び（queue）を作る → 取り台から 1 本ずつ取る → そのファイルだけを blob で流す。
    並び：G48（全部の回は e2e:k の引数・範囲の回は選んだ試験）と G59（tests/skeleton か選んだ試験）を playwright --list で
      ファイルに開き、試験の数の多い順（同じならファイル名）に並べる。どの台も同じ版から同じ並びを作る（並びの印 hash で確かめる）
    取り台：CI の置き場の git の印 refs/tf-claim/<回>-<試み>-<並びの印>/<番号> を「無いときだけ作る」push で取る
      （サーバーが印の鍵を取って作るので、同じ番号を 2 つの台が取ることは無い・取れなかった台は次の番号へ）
    流した結果：web-part/blob-<段>/<番号>-<組>.zip と web-part/items/<番号>-<組>.json（段・ファイル・終わりの番号・並びの印）
  g48-report：web-report の組で、並びを作り直し、どの番号にも結果がちょうど 1 つ（落ちも二重も無い）・並びの印が同じかを見る（問題は ★ で 1）。
    問題があってもなくても、番号ごとに数える結果を 1 つ（並びと同じ段・ファイル・印で blob が在る物・二重なら組の番号の小さい方）だけ残し、
    ほかの blob は web-part/aside-<段>/ へ外してから（K-1370）、G48 の blob を 1 つの JSON（pw-reports/k.json）と JUnit（junit/web.xml）に、
    G59 の blob を junit/web-skeleton.xml にまとめる（結果が 1 つも無い段は ★ で飛ばす・まとめられない段があっても次の段はまとめる）。
    外した blob があれば ★ で 1（並びの問題が無くても黙って緑にしない）。
    まとめた試験の集合が並びの試験の集合と同じかを確かめ、並びに問題が無く・外した blob も無く・どの段もまとめられ・G48 が全部緑なら
    今と同じ ci_results.py record と op_gate.py を 1 回流す。
    最後に、この回の取り台の印を消す
静的な割り振り（束の形・env WEB_SPLIT=static）：束の形は書き込みの権限を持たない（contents: read）ので取り台を使えない。
  組の名前は split-<i>（専用の段は同じ）。どの台も同じ並びを作り、web_pull.assign（前の回の時間か試験の数で長い順に一番軽い箱へ）で
  決定的に割り振って、自分の番号の分だけ流す（印も push も無し）。結果の置き場と形は取りに行く形と同じで、g48-report はそのまま合わせる。
  WEB_SPLIT が空なら pull（自分の台の形）。知らない値は赤
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys

import ci_scope_pending  # noqa: E402
import web_infra  # noqa: E402
import web_pull  # noqa: E402

WEB = "apps/web/"
MAX_SHARDS = 40            # 変数の誤り（桁の打ち間違い）で台を食いつぶさない上限
TIMES_FILE = "scripts/ci/web-times.json"   # 前の回のファイルごとの時間（秒）。静的な割り振りの重さと組の数の元（WEB_TIMES が無いとき）
TARGET_SEC = 300          # 静的な割り振りの 1 組の目安（5 分）。組の数＝時間の合計 ÷ 目安の切り上げ（変数の数より少なくしない）
TIME_MAX = 100            # 時間から出す組の数の上限（台の同時の数の内）
PART_DIR = "web-part"      # 分けた組が残す物（blob の報告・終わりの番号）。報告の置き場（playwright-report・pw-reports）とは別の名前


def pending_env(env) -> tuple[dict, str]:  # noqa: ANN001
    """env CI_PENDING（外す元）。無い・空は空。読めない・形が違うは誤りの文"""
    return ci_scope_pending.from_env(env)


def commands(part: str, full: bool, specs: list[str], tasks: list[str], pending: dict | None = None) -> list[list[str]]:
    ex = (pending or {}).get("tests") or {}
    rel = web_pull.step_args(part, False, specs, ex)
    if part == "g48":
        if full:
            run = (["pnpm", "--filter", "@kaname/web", "exec", "playwright", "test", *web_pull.step_args("g48", True, [], ex)] if ex
                   else ["pnpm", "--filter", "@kaname/web", "e2e:k"])
            gate = ["--all", *[x for t in (pending or {}).get("tickets") or [] for x in ("--skip-task", t)]]
        else:
            if not rel:
                return []
            run = ["pnpm", "--filter", "@kaname/web", "exec", "playwright", "test", *rel]
            gate = [x for sp in specs if sp not in ex for x in ("--rows-in", sp)]   # 流した試験に書かれた行だけを照らす（持ち主で決めない・K-177）
        return [run,
                ["python3", "scripts/ci/ci_results.py", "record", "--report", "apps/web/pw-reports/k.json",
                 "--sha", os.environ.get("GITHUB_SHA", ""), "--records", "07_qa/ci-results"],
                ["python3", "scripts/ci/op_gate.py", "--spec", "07_qa/test-specs/k", "--tickets", "11_tickets/tickets.json",
                 *gate, "--pending-from-report"]]
    if part == "g59":
        if not full and not rel:
            return []
        run = web_pull.step_args("g59", True, [], ex) if full else rel
        return [["pnpm", "--filter", "@kaname/web", "exec", "playwright", "test", *run]] if run else []
    raise SystemExit(f"知らない段 {part}（g48・g59）")


def gate_commands(gid: str, full: bool, selected: dict, cfg_tests: list[str], pending: dict | None = None) -> list[list[str]]:
    """専用の段の命令：全部の回は設定の一覧、範囲の回は選んだ試験だけ（どちらも外す試験を除く）。無ければ命令 0"""
    specs = cfg_tests if full else list(selected.get(gid) or [])
    rel = web_pull.step_args(f"g{gid}", False, specs, (pending or {}).get("tests") or {})
    return [["pnpm", "--filter", "@kaname/web", "exec", "playwright", "test", *rel]] if rel else []


def gate_tests(gid: str) -> list[str]:
    cfg = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "ci_scope.json"), encoding="utf-8"))
    return list((((cfg.get("web_select") or {}).get("gates") or {}).get(gid) or {}).get("tests") or [])


def gate_selection(gid: str) -> list[str] | None:
    """範囲の回の専用の段の一覧。渡っていない（無い・空・JSON でない・鍵が無い）なら None"""
    raw = os.environ.get("CI_WEB_GATES") or ""
    try:
        got = json.loads(raw) if raw.strip() else None
    except json.JSONDecodeError:
        return None
    if not isinstance(got, dict) or gid not in got:
        return None
    return list(got[gid] or [])


def shard_count(raw: str, cap: int = MAX_SHARDS) -> int:
    """変数 WEB_SHARDS の値 → 分ける数。空（変数が無い）は 1。整数で 1〜cap の外は ValueError（黙って 1 にしない）"""
    raw = (raw or "").strip()
    if not raw:
        return 1
    if not re.fullmatch(r"[0-9]+", raw) or not 1 <= int(raw) <= cap:   # 全角の数字（１）は通さない
        raise ValueError(f"WEB_SHARDS は 1〜{cap} の整数（今の値 {raw!r}）")
    return int(raw)


def with_times(env) -> dict:
    """WEB_TIMES が無ければ置き場の時間のファイル（TIMES_FILE）を渡す env"""
    e = dict(env)
    if not (e.get("WEB_TIMES") or "").strip() and os.path.isfile(TIMES_FILE):
        e["WEB_TIMES"] = TIMES_FILE
    return e


def by_time(n: int, mode: str, env) -> int:
    """静的な割り振りの組の数を、前の回の時間の合計から決める（1 組が TARGET_SEC に収まる数・変数の数 n より少なくしない・TIME_MAX まで）。
    起き：v1.0.5 束 1 の回 48330669250 は画面の試験 354 本で 355 分を 20 組に分け、1 組 12〜25 分かかった（2026-12-10 代表「時間で機械的に」）"""
    if mode != "static":
        return n
    t = web_pull.load_times(with_times(env))
    if not t:
        return n
    need = -(-int(sum(t.values())) // TARGET_SEC)
    return max(n, min(TIME_MAX, need))


SPLIT_PREFIX = {"pull": "pull", "static": "split"}   # 分け方 → 組の名前の頭


def split_mode(raw: str) -> str:
    """env WEB_SPLIT → 分け方。空は pull（自分の台の形・取り台）。static は束の形（書き込みの権限なしの静的な割り振り）。ほかは ValueError"""
    raw = (raw or "").strip() or "pull"
    if raw not in SPLIT_PREFIX:
        raise ValueError(f"WEB_SPLIT は {'・'.join(SPLIT_PREFIX)} のどれか（今の値 {raw!r}）")
    return raw


def parts(n: int, gate_ids: list[str], mode: str = "pull") -> list[str]:
    """web の組の matrix の一覧。1 なら今と同じ 1 組（all）。2 以上なら G48 と G59 を流す台を n 台（pull-<i>＝取りに行く・
    split-<i>＝静的な割り振り）・専用の段を 1 つずつ"""
    if n == 1:
        return ["all"]
    return [f"{SPLIT_PREFIX[mode]}-{i}" for i in range(1, n + 1)] + [f"g{g}" for g in sorted(gate_ids, key=int)]


def part_runs(step: str, part: str) -> bool:
    """段（g48・g59・g<専用の段>）をこの組（WEB_PART）で流すか。all は全部・pull-<i>／split-<i> は G48 の段が G48 と G59 を流す"""
    return part == "all" or part == step or (step == "g48" and part.startswith(("pull-", "split-")))


def gate_ids() -> list[str]:
    cfg = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "ci_scope.json"), encoding="utf-8"))
    return list((((cfg.get("web_select") or {}).get("gates")) or {}).keys())


def write_outputs(path: str, n: int, gate_ids: list[str], mode: str = "pull") -> None:
    with open(path, "a", encoding="utf-8") as f:
        f.write(f"web_shards={n}\nweb_parts={json.dumps(parts(n, gate_ids, mode))}\n")


def run_all(cmds: list[list[str]], env: dict) -> int:
    for c in cmds:
        print("$ " + " ".join(c), flush=True)
        r = subprocess.run(c, env=env)
        if r.returncode != 0:
            return r.returncode
    return 0


def env_for(part: str, base: dict) -> dict:
    """報告の置き場（op_gate と ci_results が読む）。組の段の JUnit の置き場（PLAYWRIGHT_JUNIT_OUTPUT_NAME）はそのまま"""
    if part == "g48":
        return {**base, "PW_REPORT": "pw-reports/k.json"}
    return {**base, "PW_REPORT": "pw-reports/skeleton.json", "PLAYWRIGHT_HTML_OUTPUT_DIR": "playwright-report-skeleton"}


NONE = -999   # 段の中の印：この回は流す物が無かった（選ばれなかった）


def mark(part: str, code: int) -> None:
    """all でない組の終わりの印 web-part/<組>.rc（終わりの番号か none）。上げる物を空にしない・g48-report が数える"""
    os.makedirs(PART_DIR, exist_ok=True)
    with open(os.path.join(PART_DIR, f"{part}.rc"), "w", encoding="utf-8") as f:
        f.write(("none" if code == NONE else str(code)) + "\n")


def pull_lists(full: bool) -> tuple[list[str], list[str]]:
    """取りに行く並びの元：G48 と G59 の選んだ試験（全部の回は使わない）"""
    return json.loads(os.environ.get("CI_WEB_SPECS") or "[]"), json.loads(os.environ.get("CI_WEB_OTHER") or "[]")


def infra_stop(web_part: str, step: str, gid: str = "") -> int | None:
    """流す前に、組の中で立てた画面と口に届くか（段 73 は組み立てた Bridge も）を見る（K-1359）。
    落ちていれば台の赤を 1 つ書いて INFRA・届けば None。WEB_PROBE が "1" の回だけ見る"""
    if not web_infra.enabled(os.environ):
        return None
    missing = web_infra.missing_files(gid) if gid else []
    reason = "・".join([f"組み立て {m} が無い" for m in missing] + [r for r in [web_infra.probe(web_infra.targets(os.environ))] if r])
    if not reason:
        return None
    web_infra.write_red(web_part, step, reason)
    return web_infra.INFRA


def run_pull(part: str, full: bool, gates: dict) -> int:
    g48, g59 = pull_lists(full)
    if not full and not g48 and not g59:
        if any(gates.values()):
            print(f"{part}：この回は G48・G59 に当たる画面の試験が無い（専用の段だけ流す）")
            return NONE
        print(f"★ {part}：web の組が動いているのに、流す画面の試験の一覧が両方の段で空（範囲の台本の出力 web_g48・web_g59 が渡っていない）")
        return 1
    stop = infra_stop(part, "g48")   # 並びを作る前（落ちた台は 1 本も取らない・ほかの組の台が流す）
    if stop is not None:
        return stop
    items, h, _ = web_pull.make_queue(full, g48, g59, dict(os.environ))
    if part.startswith("split-"):
        return web_pull.run_static(part, shard_count(os.environ.get("WEB_SHARDS", ""), TIME_MAX), items, h, with_times(os.environ))
    return web_pull.pull(part, items, h, dict(os.environ))


def report(full: bool, tasks: list[str], gates: dict) -> int:
    g48, g59 = pull_lists(full)
    if not full and not g48 and not g59:
        if any(gates.values()):
            print("g48-report：この回は G48・G59 に当たる画面の試験が無い（ほかの段だけ流す）")
            return 0
        print("★ g48-report：web の組が動いているのに、流す画面の試験の一覧が両方の段で空（範囲の台本の出力 web_g48・web_g59 が渡っていない）")
        return 1
    env = dict(os.environ)
    items, h, kinds = web_pull.make_queue(full, g48, g59, env)
    return report_items(full, g48, tasks, items, h, kinds, env)


def release() -> int:
    """この回の取り台の印を消す（web-release の組・web-report と並べて走る。並びは作らず、この回の印を全部）"""
    n = web_pull.release(f"{web_pull.CLAIM_NS}/{os.environ.get('GITHUB_RUN_ID', 'local')}-{os.environ.get('GITHUB_RUN_ATTEMPT', '1')}-")
    print(f"取り台の印を消した：{n} 本")
    return 0


def report_items(full: bool, g48: list[str], tasks: list[str], items: list[dict], h: str, kinds: dict, env: dict) -> int:
    bad, res = web_pull.check_items(items, h)
    for b in bad:
        print(f"★ FAIL {b}")
    # 落ち・二重・印の違いがあっても、番号ごとに数える結果を 1 つだけ残して段ごとにまとめ、流れた試験の JUnit を作る（K-1370）。
    #   問題があれば ★ で 1・記録と照らしは流さない（K-1304 の赤の判定はそのまま）
    aside = web_pull.set_aside(items, h)
    for p in aside:
        print(f"★ FAIL 数えない blob がある：{p}（外して web-part/aside-<段>/ に移した）")
    rc = 1 if bad or aside else 0
    broken = bool(bad or aside)   # 並びの番号に問題がある・数えない blob を外した・まとめられない段がある回は記録しない（WR-009）
    infra = web_pull.infra_items(res)
    for ln in infra:
        print(f"★ {ln}")
    skip = {(r["kind"], r["file"]) for r in res.values() if r.get("infra")}   # 台の赤で止めたファイル（blob は消してある）
    outs = {"g48": ("apps/web/pw-reports/k.json", env.get("PLAYWRIGHT_JUNIT_OUTPUT_NAME") or os.path.abspath("junit/web.xml")),
            "g59": ("apps/web/pw-reports/skeleton.json", os.path.abspath("junit/web-skeleton.xml"))}
    for kind, tests in kinds.items():
        js, xml = outs[kind]
        blobs = os.path.join(web_pull.PART_DIR, f"blob-{kind}")
        if not (os.path.isdir(blobs) and any(f.endswith(".zip") for f in os.listdir(blobs))):
            print(f"★ FAIL {kind}：まとめる結果が無い")
            rc, broken = 1, True
            continue
        if web_pull.merge(kind, js, xml, env) != 0:
            print(f"★ FAIL {kind} の blob をまとめられない")
            rc, broken = 1, True
            continue   # 次の段もまとめる（G48 が落ちても G59 の JUnit を残す）
        # 台の赤で止めたファイルの試験は「流れていない」に数えない（台の赤 1 つで出す）
        for b in web_pull.same_tests([t for t in tests if (kind, t[0]) not in skip], js):
            print(f"★ FAIL {kind}：{b}")
            rc = 1
    reds = {kind: sorted(r["file"] for r in res.values() if r["kind"] == kind and r["rc"] != 0 and not r.get("infra")) for kind in kinds}
    for kind, files in reds.items():
        if files:
            print(f"★ FAIL {kind} の試験が赤のファイル {len(files)} 本（例 {files[:5]}）")
            rc = 1
    print("集合の照らし：" + "・".join(f"{k} ファイル {len({f for f, _ in v})}・試験 {len(v)}" for k, v in kinds.items()) + f"（並びの印 {h}）")
    if infra:
        # 台が落ちた回：元気な組の行はまとめ（照らしに載る）、記録と照らしは流さず赤（G48 が赤の回と同じ）
        web_infra.write_red("report", "g48", "・".join(infra))
        return 1
    if "g48" in kinds and not reds["g48"] and not broken:
        cmds = commands("g48", full, g48, tasks, pending_env(env)[0])[1:]   # 今と同じ記録と照らし（外したチケットは照らさない）
        rc = max(rc, run_all(cmds, {**env_for("g48", env)}))
    return rc


def other_has_work(gates: dict) -> bool:
    return bool(json.loads(os.environ.get("CI_WEB_OTHER") or "[]")) or any(gates.values())


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(line_buffering=True)   # CI の記録に順に出す（段ごとの時間が読めるように）
    part = sys.argv[1] if len(sys.argv) > 1 else ""
    if part == "release":
        return release()
    if part == "shards":
        out = sys.argv[3] if len(sys.argv) > 3 and sys.argv[2] == "--github-output" else ""
        try:
            n = shard_count(os.environ.get("WEB_SHARDS_VAR", ""))
            mode = split_mode(os.environ.get("WEB_SPLIT", ""))
            n = by_time(n, mode, os.environ)
        except ValueError as e:
            print(f"★ shards：{e}")
            return 1
        gids = gate_ids()
        print(f"web の組：{n} つに分ける（{mode}）→ {json.dumps(parts(n, gids, mode))}")
        if out:
            write_outputs(out, n, gids, mode)
        return 0
    web_part = os.environ.get("WEB_PART") or "all"
    try:
        mode = split_mode(os.environ.get("WEB_SPLIT", ""))
        n = shard_count(os.environ.get("WEB_SHARDS", ""), TIME_MAX if mode == "static" else MAX_SHARDS)
    except ValueError as e:
        print(f"★ {part}：{e}")
        return 1
    if part != "g48-report" and web_part not in parts(n, gate_ids(), mode):
        print(f"★ {part}：組 WEB_PART={web_part!r} は分ける数 {n} の組の一覧 {parts(n, gate_ids(), mode)} に無い（黙って何も流さずに緑にしない）")
        return 1
    full = os.environ.get("CI_FULL") == "true"
    _, perr = pending_env(os.environ)
    if perr:
        print(f"★ {part}：外す元が読めない（{perr}）。黙って全部を流さない")
        return 1
    try:
        gates = json.loads(os.environ.get("CI_WEB_GATES") or "{}")
    except json.JSONDecodeError:
        gates = {}
    gates = gates if isinstance(gates, dict) else {}
    if part == "g48-report":
        if n < 2:
            print("★ g48-report：分ける数が 1（今の 1 組は web の組が記録と照らしまで流す）")
            return 1
        return report(full, json.loads(os.environ.get("CI_WEB_TASKS") or "[]"), gates)
    step = f"g{sys.argv[2] if len(sys.argv) > 2 else ''}" if part == "gate" else part
    if not part_runs(step, web_part):
        print(f"{step}：この組（{web_part}）では流さない（ほかの組が流す・K-1304）")
        return 0
    code = run_step(part, web_part, n, full, gates)
    if web_part != "all":
        mark(web_part, code)
    return 0 if code == NONE else code


def run_step(part: str, web_part: str, n: int, full: bool, gates: dict) -> int:
    """この組で流す段を流す。流す物が無かった（選ばれなかった）なら NONE"""
    if part == "gate":
        gid = sys.argv[2] if len(sys.argv) > 2 else ""
        cfg_tests = gate_tests(gid)
        if not cfg_tests:
            print(f"★ gate：専用の段 {gid} が ci_scope.json の web_select.gates に無い")
            return 1
        if not full:
            sel = gate_selection(gid)
            if sel is None:
                print(f"★ gate {gid}：範囲の台本の一覧 CI_WEB_GATES が渡っていない（無い・空・JSON でない・段 {gid} の鍵が無い）")
                return 1
            if not sel:
                rest = json.loads(os.environ.get("CI_WEB_SPECS") or "[]") + json.loads(os.environ.get("CI_WEB_OTHER") or "[]")
                # 専用の段が 2 つ以上あるので、ほかの専用の段に流す物が在れば、この段は選ばれなかっただけ（K-379）
                if rest or any(v for k, v in gates.items() if k != gid):
                    print(f"gate {gid}：この回は専用の段 {gid} の画面の試験が選ばれていない（ほかの段だけ流す）")
                    return NONE
                print(f"★ gate {gid}：web の組が動いているのに、どの段にも流す画面の試験が無い（範囲の台本の出力が渡っていない）")
                return 1
            gates = {gid: sel}
        stop = infra_stop(web_part, f"g{gid}", gid)   # 段の名前 g<段>（G70 と G73 の台の赤が同じ名前で上書きしない）
        if stop is not None:
            return stop
        return run_all(gate_commands(gid, full, gates, cfg_tests, pending_env(os.environ)[0]), dict(os.environ))
    if web_part.startswith(("pull-", "split-")):
        return run_pull(web_part, full, gates)
    specs = json.loads(os.environ.get("CI_WEB_SPECS") or "[]")
    tasks = json.loads(os.environ.get("CI_WEB_TASKS") or "[]")
    cmds = commands(part, full, specs, tasks, pending_env(os.environ)[0])
    if not cmds:
        if other_has_work(gates):   # もう片方の段（G48／G59）には流す物がある。この段は選ばれなかっただけ
            print(f"{part}：この段に当たる画面の試験は無い（もう片方の段だけ流す）")
            return NONE
        # web の組が動いているのに両方の段の一覧が空＝範囲の台本の出力が渡っていない（壊れている）。黙って緑にしない
        print(f"★ {part}：web の組が動いているのに、流す画面の試験の一覧が両方の段で空（範囲の台本の出力 web_g48・web_g59 が渡っていない）")
        return 1
    stop = infra_stop(web_part, part)
    if stop is not None:
        return stop
    return run_all(cmds, env_for(part, dict(os.environ)))


if __name__ == "__main__":
    sys.exit(main())
