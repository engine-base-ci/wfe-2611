#!/usr/bin/env python3
"""ci_scope_stage.py — 段の範囲の回（scope=stage・K-1500・2026-12-03 代表の決め）の試験の選び方。ci_scope.py の plan が scope=="stage" のときだけ呼ぶ。

  段の CI は「範囲の回（段の葉が変えた所に関わる試験だけ）→ 赤を直して範囲の回をもう 1 回 → 範囲が緑なら全部（scope=full）を 1 回」。
  ticket-flow の stageq が、入力 leaves（段の葉の番号・空白区切り）と base（本線）を渡す。

  止める（全部に倒さない・組を流さない）：leaves が空・番号の形でない・葉の md が無い／比べる元が使えない／vitest の辿りが落ちた
  全部に倒さない（2026-12-09 PM14 の決め・fix4-pm14.md）：束の範囲の回は、その束の葉と変えたファイルに当たる試験と検査だけを流す。
    広い種類の変更（ci・lockfile・shared・design・db・generator・unmapped）は理由（wide_reasons）に残すだけで、選び方は同じ：
    パッケージの中の設定（package.json・tsconfig など）とコードでない物 → そのパッケージと使い手の試験・共通の部品 → import の使い手の試験・
    DB の範囲 → database の組＋変えた migration の lint＋DB を使う試験・パッケージの外 → static と spec だけ。
    検査（spec の組の段）は ci_scope.json の bundle_gates で道が当たる物だけ（出力 bundle・gates。選び方は ci_scope_bundle.py）。
    版の全体の検査は全部の回（scope=full）だけで流す
  数えない物：生成物（generated.json の outputs のうちパッケージの外。desk が段ごとに作り直す。作り手と元が変われば作り手の側で倒れる）。
    段の葉の番号の結線（scripts/ci/*.d/K-<葉>.*）と葉の tests: のファイルは、その葉の試験として選ぶ側に入れる
  選ぶ物：base…先頭の差分と葉ごとの changes: の道を、import の使い手の選び方（list_tests・affected）に渡した答え ＋ data_links ＋
    葉の tests: ＋ 葉の ci_scope.d の data_links の試験 ＋ 葉で依存がそろう中間・統合の試験 の和
  外す物（どの選び方より先）：同じ版のまだ入っていない束のチケットの試験（ci_scope_pending.py・2026-12-09）
"""
from __future__ import annotations

import glob as globmod
import json
import os
import re
from types import ModuleType
from typing import Callable

import ci_scope_bundle
import ci_scope_pending

DESIGN = ["04_design/**", "**/styles/**", "**/*.css"]             # 共通のトークン・CSS
CI_SETTINGS = [".github/**", "scripts/ci/**"]                     # CI の設定
TICKET_TOOLS = ["scripts/tickets/**"]                             # チケットの目録の作り手


def _blank(base: str) -> dict:
    return {"mode": "scoped", "full_reasons": [], "wide_reasons": [], "reasons": [], "spec_only": [], "date_only": [], "web_ticket_rows": [],
            "base": base if isinstance(base, str) else "", "changes": [], "changed_packages": [], "affected": [], "tickets": [], "integration": [],
            "integration_waiting": {}, "mismatches": [], "errors": [], "jobs": {"unit": False, "database": False, "web": False}, "unit_shards": 0,
            "unit_files": [], "migration_files": [], "coverage_args": [], "db_range": False, "gates": [], "py_tests": [], "ticket_web_tests": []}


def _stop(cs: ModuleType, p: dict, kind: str, why: str) -> dict:
    p["full_reasons"].append((kind, why))
    p["errors"].append(f"段の範囲の回：範囲を決められない（{kind}：{why}）。全部には倒さず止める")
    p["reasons"].append(f"止める理由：{kind}（{why}）")
    return cs._stop_plan(p)


def _leaf_list(cs: ModuleType, leaves: str | None, tickets_dir: str) -> tuple[list[str], str]:
    words = (leaves or "").split()
    if not words:
        return [], "入力 leaves（段の葉の番号）が無い（ticket-flow の stageq が渡す）"
    for w in words:
        if not cs.LEAF.fullmatch(w):
            return [], f"入力 leaves の「{w}」が葉の番号（K-<数字>）でない"
        if not os.path.isfile(os.path.join(tickets_dir, f"{w}.md")):
            return [], f"入力 leaves の葉 {w} のチケットの md が無い"
    return sorted(set(words), key=lambda t: int(t.split("-")[1])), ""


def _listed(v) -> list[str]:
    return [str(x) for x in (v if isinstance(v, list) else [v] if v else [])]


def _leaf_changes(cs: ModuleType, repo: str, tickets_dir: str, leaves: list[str]) -> list[str]:
    """葉ごとの changes: の道（glob は開く・まだ無い道はそのまま）"""
    out: set[str] = set()
    for t in leaves:
        for g in (x.strip("'\"") for x in _listed(cs.parse_ticket(os.path.join(tickets_dir, f"{t}.md")).get("changes"))):   # "…" で囲んだ道（括弧を含む道）は囲みを外す
            got = [os.path.relpath(x, repo).replace(os.sep, "/") for x in globmod.glob(os.path.join(repo, g), recursive=True) if os.path.isfile(x)]
            out.update(got or ([g] if not any(c in g for c in "*?[") else []))
    return sorted(out)


def _leaf_links(repo: str, leaves: list[str]) -> list[dict]:
    """葉の scripts/ci/ci_scope.d/K-<葉>.json の data_links（読めない形は見ない：G の検査が赤にする）"""
    out = []
    for t in leaves:
        p = os.path.join(repo, "scripts", "ci", "ci_scope.d", f"{t}.json")
        try:
            d = json.load(open(p, encoding="utf-8")) if os.path.isfile(p) else {}
        except (OSError, ValueError):
            d = {}
        out += [l for l in (d.get("data_links") or []) if isinstance(l, dict)] if isinstance(d, dict) else []
    return out


def _own_wiring(path: str, leaves: list[str], leaf_tests: set[str]) -> bool:
    """段の葉の番号の結線（scripts/ci/<名前>.d/K-<葉>.<拡張子>）か、葉の tests: のファイル"""
    if path in leaf_tests:
        return True
    m = re.fullmatch(r"scripts/ci/[^/]+\.d/(K-\d+)\.[^/]+", path)
    return bool(m and m.group(1) in leaves)


def _wide_kinds(cs: ModuleType, repo: str, rules: dict, paths: list[str], ws: dict, shared: set[str], gen_out: set[str],
                gen_scripts: set[str], leaves: list[str], leaf_tests: set[str]) -> list[tuple[str, str]]:
    """広い種類（種類, 道）。理由に残すだけで全部には倒さない（2026-12-09）。生成物（パッケージの外）と葉の結線・葉の試験は数えない"""
    db = rules["db"]
    db_globs = list(db.get("paths", [])) + list(db.get("migrations", []))
    mig_list = (db.get("migration_list") or {}).get("file")
    out: list[tuple[str, str]] = []
    for x in paths:
        pk = cs.owner(x, ws)
        if (pk is None and x in gen_out) or _own_wiring(x, leaves, leaf_tests):
            continue
        kinds = [cat for cat in ("ci", "lockfile") if cs.match(x, rules["full"].get(cat, []))]
        if cs.match(x, DESIGN):
            kinds.append("design")
        if cs.match(x, db_globs) or x == mig_list:
            kinds.append("db")
        if x in gen_scripts or cs.match(x, TICKET_TOOLS):
            kinds.append("generator")
        if cs.match(x, CI_SETTINGS) and "ci" not in kinds:
            kinds.append("ci")
        if pk in shared:
            kinds.append("shared")
        if not kinds and pk is None and not cs.match(x, (rules.get("spec") or {}).get("package_paths", [])):
            if cs.root_kind(x, rules, repo) == "unmapped":
                kinds.append("unmapped")
        out += [(k, x) for k in kinds]
    return out


def _pick_tests(cs: ModuleType, repo: str, tickets_dir: str, head: str, leaves: list[str], p: dict) -> tuple[set[str], set[str], list[str]]:
    """葉の tests:（.ts は単体・画面は web・.py は spec の組）と中間・統合の試験 → (単体, 画面, .py)"""
    direct, web, py = set(), set(), set()
    for t in leaves:
        tt, miss = cs._ticket_tests(repo, tickets_dir, t)
        p["reasons"] += [f"段の範囲の回：{t} の tests: の {g} が何にも当たらない（その葉の行だけが照らしで赤）" for g in miss]
        integ, itests, empty, waiting = cs._integration(repo, tickets_dir, t, head)
        p["integration"] = sorted(set(p["integration"]) | set(integ))
        p["integration_waiting"].update(waiting)
        p["reasons"] += [f"段の範囲の回：{e} の tests が何にも当たらない" for e in empty]
        for f in list(tt) + list(itests):
            if f.startswith(cs.WEB_E2E_PREFIX):
                web.add(f)
            elif f.endswith(".py"):
                py.add(f)
            elif cs.match(f, cs.TEST_GLOBS):
                direct.add(f)
    return direct, web, sorted(py)


def plan(cs: ModuleType, repo: str, base: str, head: str, rules: dict, tickets_dir: str,
         list_tests: Callable[[list[str]], dict], leaves: str | None, db_tests: Callable[[], list] | None = None) -> dict:
    """段の範囲の回の答え（ci_scope.plan と同じ形）。cs は呼んだ ci_scope の module（例外の類を同じにする）"""
    p = _blank(base)
    ids, why = _leaf_list(cs, leaves, tickets_dir)
    if why:
        return _stop(cs, p, "leaves", why)
    p["tickets"] = ids
    pend = ci_scope_pending.pending_tests(cs, repo, tickets_dir, head, ids)   # 外すのは選び方の全部より先（2026-12-09 代表の答え）
    if pend.error:
        return _stop(cs, p, "pending", pend.error)
    try:
        changes = cs.changed_files(repo, base, head)
    except cs.BaseError as e:
        p["base"] = ""
        return _stop(cs, p, "base", str(e))
    p["changes"] = changes
    p["date_only"] = cs.date_only(repo, base, head, changes)
    diff = [x for c in changes if c.path not in p["date_only"] for x in [c.path] + ([c.old] if c.old else [])]
    if any("\n" in x or "\r" in x for x in diff):
        return _stop(cs, p, "badpath", "改行を含むパス")
    gone = {c.path for c in changes if c.status.startswith("D")} | {c.old for c in changes if c.old}
    paths = sorted((set(diff) | set(_leaf_changes(cs, repo, tickets_dir, ids))) - set(pend.tests))   # 外す試験は選ぶ元にも全部に倒す元にもしない
    ws = cs.workspace(repo)
    leaf_tests = {f for t in ids for f in cs._ticket_tests(repo, tickets_dir, t)[0]}
    gen_out = cs.generated_outputs(repo)
    kinds = _wide_kinds(cs, repo, rules, paths, ws, cs.shared_packages(ws, rules["shared_min_dependents"]), gen_out,
                        cs.generator_scripts(repo), ids, leaf_tests)
    p["wide_reasons"] += kinds   # 全部に倒さない（2026-12-09）：理由に残し、束の範囲の試験と検査だけを選ぶ
    p["reasons"] += [f"段の範囲の回：広い変更でも全部に倒さない（{k}：{x}・版の全体は全部の回）" for k, x in kinds]
    return ci_scope_pending.apply(cs, _scoped(cs, p, repo, head, rules, tickets_dir, list_tests, ids, paths, gone, ws, gen_out, db_tests),
                                  pend.tests, rules, pend.tickets)


def _scoped(cs: ModuleType, p: dict, repo: str, head: str, rules: dict, tickets_dir: str, list_tests: Callable[[list[str]], dict],
            ids: list[str], paths: list[str], gone: set[str], ws: dict, gen_out: set[str], db_tests: Callable[[], list] | None = None) -> dict:
    """全部に倒さない回：import の使い手の選び方 ＋ data_links ＋ 葉の試験 ＋ DB の範囲の試験の和。検査は bundle_gates で道が当たる物だけ"""
    code_pk, whole_pk, vin, direct, readers, web_direct = _path_sets(cs, p, repo, rules, ids, paths, gone, ws, gen_out)
    direct |= ci_scope_bundle.db_part(cs, p, rules, {x for x in paths if ci_scope_bundle.is_db(cs, x, rules)}, db_tests)
    tdirect, tweb, py = _pick_tests(cs, repo, tickets_dir, head, ids, p)
    direct |= tdirect
    try:
        vlist = sorted(vin | readers)
        rel = cs.check_answer(list_tests(vlist), vlist) if vlist else {}
    except cs.ToolError as e:
        return _stop(cs, p, "tool", str(e))
    files = {f for f in direct if cs.match(f, cs.TEST_GLOBS)} | {t for v in rel.values() for t in v}
    for pk in cs.affected(whole_pk, ws):
        files.update(cs.test_files(repo, ws[pk]["dir"]))
    p["changed_packages"] = sorted(code_pk)
    aff = cs.affected(code_pk, ws)
    p["affected"] = sorted(aff)
    p["spec_only"] = sorted(set(p["spec_only"]))
    p["unit_files"] = sorted(files)
    p["unit_shards"] = cs._shards(len(files), rules["files_per_shard"])
    p["coverage_args"] = ["--coverage.enabled=false"]   # 試験の無いコードと coverage はチケットの回と全部の回が見る
    p["py_tests"] = py
    p["ticket_web_tests"] = sorted(tweb)
    p["gates"] = ci_scope_bundle.gates(cs, paths, rules)   # 束の範囲の回の検査（版の全体の検査は全部の回だけ・2026-12-09）
    p["bundle"] = True
    p = _jobs_and_web(cs, p, repo, rules, tickets_dir, ids, paths, gen_out, aff | cs.affected(whole_pk, ws), bool(files), tweb, web_direct)
    p["reasons"] = [f"段の範囲の回：葉 {' '.join(ids)}（試験 {len(p['unit_files'])} 本）"] + p["reasons"] + [f"static と spec だけ：{x}" for x in p["spec_only"]]
    return cs._stop_plan(p) if p["errors"] else p


def _path_sets(cs: ModuleType, p: dict, repo: str, rules: dict, ids: list[str], paths: list[str], gone: set[str], ws: dict,
               gen_out: set[str]) -> tuple[set[str], set[str], set[str], set[str], set[str], set[str]]:
    """道 → (変えたパッケージ・丸ごと流すパッケージ・import を辿る道・直に選ぶ試験・読み手・画面の試験)。data_links と葉の地図を含む"""
    code_pk, whole_pk, vin, direct, readers, web_direct = set(), set(), set(), set(), set(), set()
    links = list(rules.get("data_links") or [])
    for x in paths:
        for l in links:
            if cs.match(x, l.get("paths", [])):
                lt = l.get("tests", [])
                direct.update(t for t in lt if not t.startswith(cs.WEB_E2E_PREFIX))
                web_direct.update(t for t in lt if t.startswith(cs.WEB_E2E_PREFIX))
                readers.update(l.get("readers", []))
        if ci_scope_bundle.is_db(cs, x, rules):   # DB の範囲は _scoped が database の組と DB を使う試験に回す（パッケージを丸ごとにしない）
            continue
        pk = cs.owner(x, ws)
        if pk is None:
            if x not in gen_out:
                p["spec_only"].append(x)
            continue
        if cs.match(x, (rules.get("spec") or {}).get("package_paths", [])):
            p["spec_only"].append(x)
            continue
        if cs.match(x, [g for v in rules["full"].values() for g in v]):   # パッケージの中の設定：そのパッケージと使い手まで（import を辿らない）
            whole_pk.update([pk] if x not in gone else [])
            continue
        code_pk.add(pk)
        vin.add(x)
        if x in gone or not x.endswith(cs.IMPORT_EXT):
            whole_pk.add(pk)
        if x not in gone and cs.match(x, cs.TEST_GLOBS):
            direct.add(x)
    for l in _leaf_links(repo, ids):   # 葉の地図の試験（道が変わっていなくても流す）
        lt = [str(t) for t in l.get("tests", [])]
        direct.update(t for t in lt if not t.startswith(cs.WEB_E2E_PREFIX))
        web_direct.update(t for t in lt if t.startswith(cs.WEB_E2E_PREFIX))
        readers.update(l.get("readers", []))
    return code_pk, whole_pk, vin, direct, readers, web_direct


def _jobs_and_web(cs: ModuleType, p: dict, repo: str, rules: dict, tickets_dir: str, ids: list[str], paths: list[str], gen_out: set[str],
                  jaff: set[str], unit: bool, tweb: set[str], web_direct: set[str]) -> dict:
    """jobs（unit・database・web）と画面の組の選び（_web_pick・with_web_selection・check_gates）"""
    jd, jw = rules["jobs"].get("database", {}), rules["jobs"].get("web", {})
    web_dom = set(cs.web_select.domain_g48(repo)) | set(cs.web_select.domain_g59(repo))
    web_direct = (web_direct & web_dom) if web_dom else set()
    p["jobs"] = {"unit": unit,
                 "database": bool(p.get("db_range")) or bool(jaff & set(jd.get("packages", []))) or any(cs.match(x, jd.get("paths", [])) for x in paths if x not in gen_out),
                 "web": bool(jaff & set(jw.get("packages", []))) or any(cs.match(x, jw.get("paths", [])) for x in paths if x not in gen_out)
                 or bool(tweb) or bool(web_direct)}
    if web_dom:
        if p["jobs"]["web"]:
            sel = cs._web_pick(repo, tickets_dir, rules, p, list(ids))
            g48, g59 = set(cs.web_select.domain_g48(repo)), set(cs.web_select.domain_g59(repo))
            mine = set(tweb) | web_direct   # 葉と中間・統合の tests: の画面の試験・地図の画面の試験は黙って落とさない（一覧に無い物は足さない）
            sel = {**sel, "g48": sorted(set(sel["g48"]) | (mine & g48)), "g59": sorted(set(sel["g59"]) | (mine & g59))}
            p = cs.with_web_selection(p, sel)
        p["errors"] = list(p.get("errors") or []) + cs.web_select.check_gates(repo, rules.get("web_select") or {})
    return p
