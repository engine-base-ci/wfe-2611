#!/usr/bin/env python3
"""ci_scope_pending.py — 束の CI（scope=stage）と全部の回（scope=full）で、同じ版のまだ入っていない束のチケットの試験を外す。
ci_scope.py の plan と ci_scope_stage.py の plan が呼ぶ（試験 scripts/ci/ci_scope_pending_test.py）。

  起き：切る段で版の全部の試験が r/<版> に入るので、束 1 の PR の木には束 2〜4 の（まだ実装の無い）試験がある。
  v1.0.5 の束 1 の PR #32 で K-1520〜K-1540 の試験まで流れて必ず赤になった。代表の答え：直す（2026-12-09）。

  外す試験＝チケットの目録 11_tickets/tickets.json の tests: のうち、持ち主のチケットが
    ① 入力 leaves に無く ② milestone が leaves のチケットと同じ版で
    ③ 先頭の履歴に「入った」印が無い物。入った＝(a) 番号を件名に含む束の合わせのコミット（件名が「<版>-<数> feat: 束」で始まる）か
       (b) ci_scope.impl_ids と同じ見方の実装のコミット（件名がその番号で始まり、文書と設定だけでない）が在る
       （K-1541〜K-1546 は本線に「K-1541 merge: …」の実装が在るのに (a) が無く外れた・PM14 の決め 2026-12-09）。
  葉（leaves）が持つ試験は、ほかの持ち主がまだでも外さない。版の PR（leaves が版の全部）では ① で何も外れない。
  外した試験はどの組の一覧（unit・画面・専用の段・.py）にも出さず、全部の回の vitest には --exclude で渡す。
  目録が無い作りものの木は外さない。目録が読めない・履歴が読めないは止める（黙って全部を流さない）。

  外す元（答えの pending＝{"tickets": まだ入っていないチケット, "tests": 外す試験 → 持ち主}）を使う所（2026-12-09 代表「直せよ」）：
    - spec の組の G65・G47 の並び：チケットの断片（g65.d/K-<数>.txt）の命令は gate_pending.py に包まれ、持ち主が tickets にあれば流さない。
      読むのは同じ組の本線との分かれ目の段（ci_scope.py --github-output）が書いた $RUNNER_TEMP/tf-pending.json（env を足さない）。
      分けた組（spec_run.py g65）も同じファイルで外す
    - web の組（全部の回の e2e:k・tests/skeleton・専用の段の設定の一覧）：static の出力 pending を env CI_PENDING で受け（web_run.py）、
      外す試験を含む置き場だけをファイルに開いて外す。照らし（op_gate.py --all）は tickets を --skip-task で外す
"""
from __future__ import annotations

import glob as globmod
import json
import os
import re
import sys
from types import ModuleType
from typing import NamedTuple

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tickets"))
import ticket_rows  # noqa: E402  チケットの一覧は md から読む（K-1650）

BUNDLE_SUBJECT = re.compile(r"^v\d+\.\d+\.\d+(?:\.\d+)?-\d+ feat: 束")   # 版は枝番 v1.0.5.1 も（answer=8240dcaad861）
ID_WORD = re.compile(r"K-\d+(?!\d)")


# 木の全体を読む試験：まだ入っていない束の試験・葉のファイルまで読むので、束の回（外す試験がある回）では外し、版の回（全部の回）で流す
# （v1.0.5 の束 1 の回 48251455740：K-1393 の apps/web の型が束 3 の k1524-ai-shape.test.ts を、K-378・K-144 の葉の読みが束 2 の k144.d/K-1532.ts を拾って赤）
WHOLE_TREE_TESTS = (
    "apps/web/test/k1393-web-types.test.ts",
    "apps/api/test/features/contract/k144-contract.test.ts",
    "apps/api/test/features/contract/k144-leaves.test.ts",
)
PENDING_FILE = "tf-pending.json"   # $RUNNER_TEMP の下（spec の組の G65・G47 が読む）
EMPTY: dict = {"tickets": [], "tests": {}}


class Pending(NamedTuple):
    tests: dict[str, list[str]]   # 試験の道 → 持ち主のチケット
    error: str
    tickets: tuple[str, ...] = ()   # まだ入っていないチケット（試験のファイルを持たない物も・断片の命令と照らしを外す元）


def _listed(v) -> list[str]:
    return [str(x) for x in (v if isinstance(v, list) else [v] if v else [])]


def _catalog(tickets_dir: str) -> tuple[dict[str, dict] | None, str]:
    path = os.path.join(tickets_dir, "tickets.json")
    if not os.path.isfile(path) and not ticket_rows.is_here(path):
        return None, ""
    try:
        rows = ticket_rows.read_json(path).get("tickets")
        if not isinstance(rows, list):
            raise ValueError("tickets が並びでない")
    except (OSError, ValueError, AttributeError) as e:
        return None, f"まだ入っていない束の試験を外せない：{path} が読めない（{e}）"
    return {str(t["id"]): t for t in rows if isinstance(t, dict) and t.get("id")}, ""


def _files(repo: str, globs: list[str]) -> set[str]:
    return {os.path.relpath(x, repo).replace(os.sep, "/") for g in globs
            for x in globmod.glob(os.path.join(repo, g), recursive=True) if os.path.isfile(x)}


def _merged_ids(cs: ModuleType, repo: str, head: str) -> set[str]:
    """先頭の履歴の、束の合わせのコミットの件名にある番号"""
    out = cs.git(repo, "log", "--format=%s", head, "--").stdout.decode("utf-8", "replace")
    return {i for s in out.splitlines() if BUNDLE_SUBJECT.match(s) for i in ID_WORD.findall(s)}


# 試験・試験の道具のファイル（切る段が置く物）。これだけを変えたコミットは実装に数えない
TEST_PATH = re.compile(r"(^|/)(tests?|__tests__)/|\.(test|spec)\.[cm]?[jt]sx?$|(^|/)test_[^/]*\.py$|_test\.py$")


def _impl_ids(cs: ModuleType, repo: str, head: str, wanted: set[str]) -> set[str]:
    """ci_scope.impl_ids と同じ見方で、試験のファイルを除いた変えたファイルで数える。切る段の直し（件名「K-<数> fix:」で試験とチケットだけ）を
    実装と数えると、まだ実装の無い束の試験が束 1 の回に入り必ず赤になる（v1.0.5 束 1 の回 48330669250：K-1532 の試験 51 本・2026-12-10）"""
    if not wanted:
        return set()
    real = cs.impl_ids(repo, head, wanted)
    if not real:
        return real
    gen = cs.generated_outputs(repo)
    done: set[str] = set()
    for line in cs.git(repo, "log", "--format=%H%x09%s", head).stdout.decode("utf-8", "replace").splitlines():
        sha, _, subj = line.partition("\t")
        m = cs.TICKET.match(subj)
        hit = ({m.group(0)} & real) - done if m else set()
        if not hit:
            continue
        r = cs.git(repo, "diff-tree", "--no-commit-id", "--name-only", "-r", "--root", "-z", sha)
        files = [f for f in r.stdout.decode("utf-8", "replace").split("\0") if f and not TEST_PATH.search(f)]
        if files and not cs._not_impl(files, gen):
            done |= hit
            if done == real:
                break
    return done


def pending_tests(cs: ModuleType, repo: str, tickets_dir: str, head: str, leaves: list[str]) -> Pending:
    cat, err = _catalog(tickets_dir)
    if err or not cat or not leaves:
        return Pending({}, err)
    leaf_set = set(leaves)
    versions = set()
    for t in leaves:
        m = (cat.get(t) or {}).get("milestone")
        if not m and os.path.isfile(os.path.join(tickets_dir, f"{t}.md")):
            m = cs.parse_ticket(os.path.join(tickets_dir, f"{t}.md")).get("milestone")
        if m:
            versions.add(str(m))
    cand = [t for i, t in cat.items() if i not in leaf_set and str(t.get("milestone") or "") in versions]
    if not cand:
        return Pending({}, "")
    try:
        merged = _merged_ids(cs, repo, head)
        merged |= _impl_ids(cs, repo, head, {str(t["id"]) for t in cand} - merged)
    except RuntimeError as e:   # ci_scope.git の失敗（止める）
        return Pending({}, f"まだ入っていない束の試験を外せない：{head} の履歴が読めない（{e}）")
    keep = _files(repo, [g for t in leaves for g in _listed((cat.get(t) or {}).get("tests"))])
    keep |= {f for t in leaves for f in cs._ticket_tests(repo, tickets_dir, t)[0]}
    out: dict[str, list[str]] = {}
    pend: set[str] = set()
    for t in cand:
        tid = str(t["id"])
        if tid in merged:
            continue
        pend.add(tid)
        for f in _files(repo, _listed(t.get("tests"))) - keep:
            out.setdefault(f, []).append(tid)
    return Pending({f: sorted(set(o), key=_num) for f, o in sorted(out.items())}, "", tuple(sorted(pend, key=_num)))


def _num(tid: str) -> int:
    return int(tid.split("-")[1])


def _drop(v: list[str], ex: dict) -> list[str]:
    return [x for x in v if x not in ex]


def apply(cs: ModuleType, p: dict, ex: dict[str, list[str]], rules: dict, tickets: tuple[str, ...] | list[str] = ()) -> dict:
    """外す試験を全部の一覧から除いた新しい答え（元の p は変えない）。理由に 1 行ずつ書く。pending に外す元を持たせる"""
    if not ex:
        return {**p, "excluded_tests": {}, "pending": {"tickets": list(tickets), "tests": {}}}
    if p["mode"] != "full":
        ex = {**ex, **{f: ["木の全体を読む試験・版の回で流す"] for f in WHOLE_TREE_TESTS if f not in ex}}
    # 外す元（spec の組の G65・G47 が読む）と外した試験は同じ物（木の全体を読む試験も外す元に入れる・PEND-051）
    q = {**p, "excluded_tests": dict(ex), "jobs": dict(p["jobs"]), "pending": {"tickets": list(tickets), "tests": dict(ex)}}
    for k in ("unit_files", "py_tests", "ticket_web_tests", "web_g48", "web_g59"):
        if k in p:
            q[k] = _drop(list(p[k] or []), ex)
    if "web_gates" in p:
        q["web_gates"] = {g: _drop(list(v or []), ex) for g, v in (p["web_gates"] or {}).items()}
    if p["mode"] == "full":
        unit = [f for f in ex if cs.match(f, cs.TEST_GLOBS) and not f.startswith(cs.WEB_E2E_PREFIX)]
        q["coverage_args"] = list(p.get("coverage_args") or []) + [f"--exclude={f}" for f in unit]
    else:
        if p["jobs"].get("unit") and not q["unit_files"]:
            q["jobs"]["unit"] = False
        q["unit_shards"] = cs._shards(len(q["unit_files"]), rules["files_per_shard"]) if q["jobs"].get("unit") else 0
        web_left = q.get("web_g48") or q.get("web_g59") or any((q.get("web_gates") or {}).values())
        if p["jobs"].get("web") and "web_g48" in p and not web_left:
            q["jobs"]["web"] = False
    q["reasons"] = list(p.get("reasons") or []) + [
        f"外す試験：{f}（{o[0]}）" if f in WHOLE_TREE_TESTS else f"外す試験：{f}（持ち主 {'・'.join(o)}・同じ版のまだ入っていない束のチケット）"
        for f, o in ex.items()]
    return q


def write_file(env, pending: dict | None) -> str:  # noqa: ANN001
    """$RUNNER_TEMP/tf-pending.json に外す元を書く（RUNNER_TEMP が無い手元では書かない）。書いた道か空"""
    tmp = (env or {}).get("RUNNER_TEMP") or ""
    if not tmp:
        return ""
    path = os.path.join(tmp, PENDING_FILE)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(pending or EMPTY, fh, ensure_ascii=False)
    return path


def check(v) -> tuple[dict, str]:  # noqa: ANN001
    """外す元の形を確かめる。{"tickets": [文字], "tests": {文字: [文字]}} でなければ誤りの文"""
    if not isinstance(v, dict) or not isinstance(v.get("tickets", []), list) or not isinstance(v.get("tests", {}), dict) \
            or not all(isinstance(x, str) for x in v.get("tickets", [])) \
            or not all(isinstance(k, str) and isinstance(o, list) for k, o in (v.get("tests") or {}).items()):
        return dict(EMPTY), "外す元の形が読めない（{\"tickets\": [...], \"tests\": {...}} でない）"
    return {"tickets": list(v.get("tickets") or []), "tests": dict(v.get("tests") or {})}, ""


def read_file(env) -> tuple[dict, str]:  # noqa: ANN001
    """$RUNNER_TEMP/tf-pending.json を読む。無い（範囲の段が無い台）は env CI_PENDING（from_env）、それも無い（手元）は空。読めない・形が違うは誤りの文（黙って流さない）"""
    tmp = (env or {}).get("RUNNER_TEMP") or ""
    path = os.path.join(tmp, PENDING_FILE) if tmp else ""
    if not path or not os.path.isfile(path):
        return from_env(env)   # web の組など範囲の段の無い台：static の出力 pending（env CI_PENDING）を読む（どちらも無ければ空）
    try:
        with open(path, encoding="utf-8") as fh:
            got = json.load(fh)
    except (OSError, ValueError) as e:
        return dict(EMPTY), f"{path} が読めない（{e}）"
    v, err = check(got)
    return v, (f"{path}: {err}" if err else "")


def from_env(env) -> tuple[dict, str]:  # noqa: ANN001
    """web の組の env CI_PENDING（static の出力 pending）を読む。無い・空は空。JSON でない・形が違うは誤りの文"""
    raw = ((env or {}).get("CI_PENDING") or "").strip()
    if not raw:
        return dict(EMPTY), ""
    try:
        got = json.loads(raw)
    except ValueError as e:
        return dict(EMPTY), f"CI_PENDING が JSON でない（{e}）"
    v, err = check(got)
    return v, (f"CI_PENDING: {err}" if err else "")
