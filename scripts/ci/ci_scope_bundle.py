#!/usr/bin/env python3
"""ci_scope_bundle.py — 束の範囲の回（scope=stage・葉が渡された回）で流す検査を決める（2026-12-09 PM14 の決め・fix4-pm14.md）。

  束の範囲の回は、その束のチケット（葉）と変えたファイルに当たる検査と試験だけを流す。版の全体の検査（spec_sync・stack の記録・
  No Ticket, No Commit・着手前のチケットの行・CI の形の試験ほか）は全部の回（scope=full）だけで流す。
  決まりは scripts/ci/ci_scope.json の bundle_gates.gates（検査の番号 → 当たるファイルの glob）。
    ・ここに在る番号：束の道（差分と葉の changes:）が glob に当たる回だけ流す
    ・ここに無い番号（spec の組の段）：版の全体の検査。束の範囲の回では流さない（全部の回で流す）
  CI の定義（05_flow/build_testplan.py）は spec の組の段に
    (steps.scope.outputs.bundle != 'true' || contains(steps.scope.outputs.gates, ',<番号>,'))
  を付ける。出力 bundle は束の範囲の回だけ true（チケットの回・全部の回は false で、今までと同じに流れる）
"""
from __future__ import annotations

from types import ModuleType
from typing import Callable

KEY = "bundle_gates"


def rule_gates(rules: dict) -> dict[str, list[str]]:
    """bundle_gates.gates（番号 → glob の並び）。無ければ空（どの検査も束の範囲の回では流さない）。形が違えば止める"""
    bg = rules.get(KEY)
    if bg is None:
        return {}
    g = bg.get("gates") if isinstance(bg, dict) else None
    ok = isinstance(g, dict) and all(isinstance(k, str) and k.isdigit() and isinstance(v, list) and v and all(isinstance(x, str) for x in v)
                                    for k, v in g.items())
    if not ok:
        raise ValueError(f"ci_scope.json の {KEY}.gates は {{\"<番号>\": [glob…], …}}（空の並びは書かない）")
    return g


def gates(cs: ModuleType, paths: list[str], rules: dict) -> list[str]:
    """束の道（差分と葉の changes:）が当たる検査の番号（数の順）"""
    return sorted((k for k, globs in rule_gates(rules).items() if any(cs.match(x, globs) for x in paths)), key=int)


def db_part(cs: ModuleType, p: dict, rules: dict, db_paths: set[str], db_tests: Callable[[], list] | None) -> set[str]:
    """DB の範囲（migration・SQL・行の守り・migration の並び）を触った束：全部に倒さず、database の組＋変えた migration の lint＋DB を使う試験。
    答えは足す試験（DB を使う試験）"""
    if not db_paths:
        return set()
    p["db_range"] = True
    p["migration_files"] = cs._migrations(p["changes"], rules["db"])[2]   # 理由（db）は ci_scope_stage の広い種類が残す
    return set(db_tests()) if db_tests else set()


def is_db(cs: ModuleType, x: str, rules: dict) -> bool:
    db = rules["db"]
    return cs.match(x, list(db.get("paths", [])) + list(db.get("migrations", []))) or x == (db.get("migration_list") or {}).get("file")


def outputs(p: dict, j: Callable[[object], str], empty: object) -> dict[str, str]:
    """ci_scope.outputs に足す出力（外す元 pending と束の範囲の回の印 bundle）"""
    return {"pending": j(p.get("pending") or empty),   # 外す元（web の組が env CI_PENDING で受ける・2026-12-09）
            "bundle": "true" if p.get("bundle") else "false"}

