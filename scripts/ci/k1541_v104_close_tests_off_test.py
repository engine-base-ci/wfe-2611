#!/usr/bin/env python3
"""K-1541：段 v1.0.4 の締めの試験 K-1502・K-1506・K-1508・K-1509 を段の CI から外した後の形を言い当てる。

外す物は 12（試験 4 本・G65 の並びの結線 g65.d の 4 つ・範囲の地図 ci_scope.d の 4 つ）。外した後に、
G65 の並び（置き場・CI の定義・試験の計画）と範囲の地図とチケットの tests:・carry: に 4 本の名前が無く、
G65 の並びを K-1307 の組分け（spec_run.split）で分けても並びとちょうど同じになることを見る。

  python3 scripts/ci/k1541_v104_close_tests_off_test.py      全部の行（行 ID は K1541-CI-NNN。11_tickets/K-1541.md の行の表と 1 対 1）

段の枝が本線を取り込むと、本線に残る 4 本と結線がまた入ることがある（本線へは段が入るまで消えない）。
そのときは CI-001・CI-002 が赤になる（黙って 4 本を流し直さない）。
"""
from __future__ import annotations

import json
import pathlib
import shlex
import sys
import tempfile
import unittest

import yaml

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "ci"))
sys.path.insert(0, str(ROOT / "scripts" / "tickets"))
import build_index  # noqa: E402
import gate_cmds  # noqa: E402
import spec_run  # noqa: E402

OWNERS = ("K-1502", "K-1506", "K-1508", "K-1509")
NAMES = ("k1502_stage_cut_sync_test", "k1506_stage_md_sync_test", "k1508_stage_dynamic_route_test",
         "k1509_stage_spec_catchup_test")
GONE = tuple(f"scripts/ci/{n}.py" for n in NAMES) \
    + tuple(f"scripts/ci/g65.d/{k}.txt" for k in OWNERS) \
    + tuple(f"scripts/ci/ci_scope.d/{k}.json" for k in OWNERS)
G65_DIR = "scripts/ci/g65.d"
WF = ".github/workflows/v3-gate.yml"
PLAN = "07_qa/test-plan/test-plan.json"
SCOPE = "scripts/ci/ci_scope.json"
SCOPE_D = "scripts/ci/ci_scope.d"


def present(root: pathlib.Path, paths: tuple[str, ...] = GONE) -> list[str]:
    """木に残っている物（外したなら空）"""
    return [p for p in paths if (root / p).exists()]


def hits(texts: dict[str, str]) -> list[str]:
    """字に 4 本の名前が在る所を「どこ: 名前」で出す"""
    return sorted(f"{where}: {n}" for where, t in texts.items() for n in NAMES if n in t)


def g65_cmds(root: pathlib.Path) -> list[str]:
    return gate_cmds.commands(root / G65_DIR, last=spec_run.G65_LAST)


def g65_run(root: pathlib.Path) -> str:
    """CI の定義の spec の組の G65 の段の命令（1 組の回に流れる && の並び）"""
    wf = yaml.safe_load((root / WF).read_text(encoding="utf-8"))
    steps = [s for s in wf["jobs"]["spec"]["steps"] if str(s.get("name", "")).startswith("G65 ")]
    if len(steps) != 1:
        raise LookupError(f"{WF} の spec の組に G65 の段が {len(steps)} 個（1 個のはず）")
    return str(steps[0]["run"]).strip()


def plan_g65(root: pathlib.Path) -> str:
    plan = json.loads((root / PLAN).read_text(encoding="utf-8"))
    gates = [g for g in plan["gates"] if g["id"] == 65 and g["job"] == "spec"]
    if len(gates) != 1:
        raise LookupError(f"{PLAN} に spec の G65 が {len(gates)} 個（1 個のはず）")
    return str(gates[0]["script"]).strip()


def scope_texts(root: pathlib.Path) -> dict[str, str]:
    """範囲の地図（生成物と ci_scope.d の全部）の字"""
    out = {SCOPE: (root / SCOPE).read_text(encoding="utf-8")}
    for p in sorted((root / SCOPE_D).glob("*.json")):
        out[f"{SCOPE_D}/{p.name}"] = p.read_text(encoding="utf-8")
    return out


def ticket_refs(root: pathlib.Path) -> list[str]:
    """チケットの tests:・carry: が 4 本の試験を指す所を「ID: 欄: 道」で出す（G53 の TO3 になる物）"""
    out = []
    for path in sorted((root / "11_tickets").glob("K-*.md")):
        t = build_index.parse(str(path))
        for field in ("tests", "carry"):
            vals = t.get(field) or []
            for v in vals if isinstance(vals, list) else [vals]:
                if any(n in v for n in NAMES):
                    out.append(f"{t.get('id', path.stem)}: {field}: {v}")
    return out


def dangling(cmds: list[str], root: pathlib.Path) -> list[str]:
    """並びの命令が指す scripts/ の道のうち、木に無い物"""
    return [f"{c} → {a}" for c in cmds for a in shlex.split(c) if a.startswith("scripts/") and not (root / a).is_file()]


def shard_problems(cmds: list[str], n: int, split=spec_run.split) -> list[str]:
    """K-1307 の組分けで n 組に分けた和が並びとちょうど同じか（足し引き・重なりなし・組の中は元の順・最後の命令は最後の組の最後）"""
    groups = split(cmds, n, spec_run.G65_LAST)
    bad = []
    if len(groups) != n:
        bad.append(f"{n} 組のはずが {len(groups)} 組")
    flat = [c for g in groups for c in g]
    if sorted(flat) != sorted(cmds):
        lost = sorted(set(cmds) - set(flat))
        extra = sorted(c for c in set(flat) if flat.count(c) != cmds.count(c))
        bad.append(f"{n} 組の和が並びと違う（落ちた {lost}・数の違う {extra}）")
    pos = {c: i for i, c in enumerate(cmds)}
    for k, g in enumerate(groups, 1):
        idx = [pos.get(c, -1) for c in g]
        if idx != sorted(idx):
            bad.append(f"{n} 組の {k} 番目が元の順でない")
    if spec_run.G65_LAST in cmds and (not groups or not groups[-1] or groups[-1][-1] != spec_run.G65_LAST):
        bad.append(f"{n} 組の最後の組の最後が {spec_run.G65_LAST} でない")
    return bad


class Tree(unittest.TestCase):
    def test_K1541_CI_001_twelve_files_gone(self) -> None:
        """K1541-CI-001 対象の状態：外す 12（試験 4 本・g65.d 4 つ・ci_scope.d 4 つ）が木に無い"""
        self.assertEqual(present(ROOT), [])

    def test_K1541_CI_002_g65_lists_without_names(self) -> None:
        """K1541-CI-002 入口：G65 の並び（置き場）・CI の定義の G65 の段・試験の計画の G65 に 4 本の名前が無く、3 つが同じ並び"""
        cmds = g65_cmds(ROOT)
        run, plan = g65_run(ROOT), plan_g65(ROOT)
        self.assertEqual(hits({G65_DIR: "\n".join(cmds), WF: run, PLAN: plan}), [])
        # 並びの 1 行は gate_cmds.script（チケットの断片の命令を gate_pending.py に包む・2026-12-09 代表「直せよ」）
        line = gate_cmds.script(ROOT / G65_DIR, last=spec_run.G65_LAST)
        self.assertEqual(run, line, "CI の定義の G65 は置き場の並びそのもの（regen_all.py で作り直す）")
        self.assertEqual(plan, line, "試験の計画の G65 は置き場の並びそのもの")

    def test_K1541_CI_003_scope_map_and_no_dangling(self) -> None:
        """K1541-CI-003 守り：範囲の地図（ci_scope.json と ci_scope.d の全部）に 4 本の名前が無く、G65 の並びの命令が指す道がどれも木に在る"""
        self.assertEqual(hits(scope_texts(ROOT)), [])
        self.assertEqual(dangling(g65_cmds(ROOT), ROOT), [])

    def test_K1541_CI_004_shards_match_list(self) -> None:
        """K1541-CI-004 時間：今の並びを 1〜MAX_SHARDS 組に分けても、組の和が並びとちょうど同じ（K-1307 の組分け）"""
        cmds = g65_cmds(ROOT)
        for n in range(1, spec_run.MAX_SHARDS + 1):
            with self.subTest(n=n):
                self.assertEqual(shard_problems(cmds, n), [])

    def test_K1541_CI_005_tickets_do_not_own_gone_tests(self) -> None:
        """K1541-CI-005 失敗：どのチケットの tests:・carry: も 4 本を指さない（G53 の TO3 にならない）。K-1502・K-1506・K-1508・K-1509 の tests: は空"""
        self.assertEqual(ticket_refs(ROOT), [])
        for k in OWNERS:
            with self.subTest(k):
                self.assertEqual(build_index.parse(str(ROOT / "11_tickets" / f"{k}.md")).get("tests"), [])


class Detectors(unittest.TestCase):
    """K1541-CI-006 入力：見る関数が、外し忘れ・作り直し忘れ・組分けの崩れを拾う（使い捨ての木で）"""

    def _tree(self, d: pathlib.Path, with_gone: bool) -> list[str]:
        (d / G65_DIR).mkdir(parents=True)
        (d / SCOPE_D).mkdir(parents=True)
        (d / "11_tickets").mkdir()
        (d / "scripts/ci/a_test.py").write_text("", encoding="utf-8")
        (d / "scripts/ci/k248_scope_reach_test.py").write_text("", encoding="utf-8")
        (d / G65_DIR / "_base.txt").write_text("python3 scripts/ci/a_test.py\n" + spec_run.G65_LAST + "\n", encoding="utf-8")
        (d / SCOPE).write_text('{"reads_ok": {}}', encoding="utf-8")
        tests = "[]"
        if with_gone:
            (d / "scripts/ci/k1509_stage_spec_catchup_test.py").write_text("", encoding="utf-8")
            (d / G65_DIR / "K-1509.txt").write_text("python3 scripts/ci/k1509_stage_spec_catchup_test.py\n", encoding="utf-8")
            (d / SCOPE_D / "K-1509.json").write_text('{"reads_ok": {"scripts/ci/k1509_stage_spec_catchup_test.py": "x"}}', encoding="utf-8")
            tests = "[scripts/ci/k1509_stage_spec_catchup_test.py]"
        (d / "11_tickets/K-1509.md").write_text(f"---\nid: K-1509\ntests: {tests}\ncarry: []\n---\n## 目的\n\nx\n", encoding="utf-8")
        return g65_cmds(d)

    def test_K1541_CI_006_detectors_catch_leftovers(self) -> None:
        """K1541-CI-006 入力：残った木では 4 つの見方がどれも K-1509 を拾い、外した木では 0 件。組分けの崩れ・消えた道も拾う"""
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            left, gone = pathlib.Path(a), pathlib.Path(b)
            cmds_left, cmds_gone = self._tree(left, True), self._tree(gone, False)
            self.assertEqual(present(left), ["scripts/ci/k1509_stage_spec_catchup_test.py",
                                             "scripts/ci/g65.d/K-1509.txt", "scripts/ci/ci_scope.d/K-1509.json"])
            self.assertEqual(hits({G65_DIR: "\n".join(cmds_left)}), [f"{G65_DIR}: k1509_stage_spec_catchup_test"])
            self.assertEqual(hits(scope_texts(left)), [f"{SCOPE_D}/K-1509.json: k1509_stage_spec_catchup_test"])
            self.assertEqual(ticket_refs(left), ["K-1509: tests: scripts/ci/k1509_stage_spec_catchup_test.py"])
            self.assertEqual(cmds_left[-1], spec_run.G65_LAST, "最後の命令は置き場のどこに在っても最後")
            self.assertEqual((present(gone), hits({G65_DIR: "\n".join(cmds_gone)}), hits(scope_texts(gone)), ticket_refs(gone)),
                             ([], [], [], []))
            # 試験のファイルだけ消して結線を残す（外し忘れの半分）：並びの命令が無い道を指す
            (left / "scripts/ci/k1509_stage_spec_catchup_test.py").unlink()
            self.assertEqual(dangling(cmds_left, left),
                             ["python3 scripts/ci/k1509_stage_spec_catchup_test.py → scripts/ci/k1509_stage_spec_catchup_test.py"])
            self.assertEqual(dangling(cmds_gone, gone), [])
        cmds = ["python3 scripts/ci/x1.py", "python3 scripts/ci/x2.py", "python3 scripts/ci/x3.py", spec_run.G65_LAST]
        self.assertEqual(shard_problems(cmds, 2), [])
        drop = shard_problems(cmds, 2, split=lambda c, n, last: [c[:1], c[2:]])
        self.assertTrue(any("和が並びと違う" in x for x in drop), drop)
        swap = shard_problems(cmds, 1, split=lambda c, n, last: [[c[1], c[0], *c[2:]]])
        self.assertTrue(any("元の順でない" in x for x in swap), swap)
        tail = shard_problems(cmds, 2, split=lambda c, n, last: [[c[-1]], c[:-1]])
        self.assertTrue(any("最後の組の最後" in x for x in tail), tail)


if __name__ == "__main__":
    unittest.main(verbosity=2)
