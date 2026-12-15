#!/usr/bin/env python3
"""版の PR で初めて出ていた赤を、前の PR で先に止める（R-364・tf-gate が使う・design-flow 29 章と 32 章の案 1・2・4・5・6）。

⑪ 件名と名義：squash で入る PR の件名が設定 commit.pattern の形か。合わせる先にもう入ったコミット（本線に無い物）の件名と名義（設定 commit.author_pattern）も照らす。
⑫ 飛ばされた組：束の回で飛ばされた組は、設定 ci.skip_ok（組の名前の型 → 訳）に無ければ赤。設定 ci.min_jobs の組は飛ばされても無くても赤。
⑬ 揃う前の版の PR：束の並びの束が全部入るまで全部の CI を流さず赤。版の PR が開いている版に束を足す切る段の PR は赤。
⑭ 赤のまま入った PR：版の PR で、r/<版> に入った PR の先頭ごとの tf-gate が緑でない物を数える（設定 bundle.merged_red_ok の番号は除く）。0 でなければ赤。
⑮ 版でだけ流れた検査：版の回に出て、束の回のどれにも出なかった試験の組（JUnit の classname）は、設定 ci.full_only（型 → 訳）に無ければ赤。
"""
from __future__ import annotations
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）

import io
import json
import pathlib
import re
import subprocess
import zipfile

from common import path_hits

SQUASH = ("bundle", "cut", "full")                # 件名がそのまま合わせのコミットの件名になる PR（本線の直し fix は tf-gate の ⑤ が見る・追いつきは merge・写しの PR は番号を持たない）


def named(pats, name: str) -> bool:
    return any(path_hits(name, p) or p in name for p in pats or [])


def bundles_left(root: pathlib.Path, g: dict, kind: str, v: str, head: str) -> list[str]:
    """版の PR：束の並びに在って、まだ head に入っていない束（合わせのコミットの印 TF-Bundle で読む・API は使わない）"""
    import tf_gate  # noqa: PLC0415
    if kind != "full":
        return []
    done = set(tf_gate.git(root, "log", "--first-parent", "--format=%(trailers:key=TF-Bundle,valueonly)", head).split())
    return [it["id"] for it in json.loads(tf_gate.show(root, head, g["plan"].format(version=v)) or "{}").get("bundles") or [] if it["id"] not in done]


def verdict(repo: str, sha: str) -> dict | None:
    """sha を先頭にした PR の tf-gate の一番新しい回の記録（verdict.json）。読めなければ None"""
    import tf_gate  # noqa: PLC0415
    runs = tf_gate._api(f"repos/{repo}/actions/runs?event=pull_request&head_sha={sha}&per_page=100", many=False).get("workflow_runs") or []
    for run in sorted((r for r in runs if r.get("name") == "tf-gate"), key=lambda r: -r["id"])[:1]:
        for art in [x for x in tf_gate._api(f"repos/{repo}/actions/runs/{run['id']}/artifacts?per_page=100", many=False).get("artifacts") or [] if x.get("name") == "tf-gate" and not x.get("expired")]:
            try:
                return json.loads(zipfile.ZipFile(io.BytesIO(subprocess.run(["gh", "api", f"repos/{repo}/actions/artifacts/{art['id']}/zip"], capture_output=True).stdout)).read("verdict.json"))
            except (zipfile.BadZipFile, KeyError, ValueError):
                return None
    return None


def facts(repo: str, g: dict, kind: str, v: str) -> dict:
    """足す事実（GitHub の API）。切る段：その版の開いている版の PR。版：r/<版> に入った PR の先頭ごとの tf-gate の結果と、束の回に出た試験の組"""
    import tf_gate  # noqa: PLC0415
    if kind == "cut":
        return {"version_pr": [p["number"] for p in tf_gate._api(f"repos/{repo}/pulls?state=open&base={g['mainline']}&per_page=100") if (p.get("head") or {}).get("ref") == f"r/{v}"]}
    if kind != "full":
        return {}
    red, suites = [], set()
    for p in [p for p in tf_gate._api(f"repos/{repo}/pulls?state=closed&base=r/{v}&per_page=100") if p.get("merged_at")]:
        runs = [c for c in tf_gate._api(f"repos/{repo}/commits/{p['head']['sha']}/check-runs?check_name=tf-gate&per_page=100", many=False).get("check_runs") or []]
        last = max(runs, key=lambda c: c.get("id") or 0, default={})
        if last.get("conclusion") != "success":
            red.append((p["number"], str(last.get("conclusion") or "回が無い")))
        if str(p["head"]["ref"]).startswith("b/"):
            vd = verdict(repo, p["head"]["sha"])
            suites = None if vd is None or "suites" not in vd or suites is None else suites | set(vd["suites"])
    return {"red_merged": red, "bundle_suites": None if suites is None else sorted(suites)}


def problems(root: pathlib.Path, g: dict, info: dict, base: str, head: str, fx: dict | None) -> list[str]:
    """試験を流す前に分かる赤（⑪〜⑭）"""
    import tf_gate  # noqa: PLC0415
    kind, v, fx, out = info["kind"], info.get("version") or "", fx or {}, []
    rx, who = g.get("title_rx") or "", g.get("author_rx") or ""
    if rx and kind in SQUASH and "title" in fx and not re.search(rx, fx["title"]):
        out.append(f"⑪ PR の件名 {fx['title'][:60]!r} が設定 commit.pattern の形でない（squash で合わせるとこの件名がコミットの件名になり、版の全部の CI で初めて赤になる。PR の件名を直す）")
    if (rx or who) and kind in ("bundle", "cut", "catchup"):
        main = f"refs/remotes/origin/{g['mainline']}"
        if not _has(root, main):
            out.append(f"⑪ 本線の先頭（{main}）を読めない（合わせる先にもう入ったコミットの件名と名義を照らせない）")
        else:
            for ln in tf_gate.git(root, "log", "--first-parent", "--no-merges", "--format=%h%x09%an <%ae>%x09%s", base, "--not", main).splitlines():
                h, a, s = (ln.split("\t", 2) + ["", ""])[:3]
                out += [f"⑪ 合わせる先のコミット {h} の件名 {s[:60]!r} が設定 commit.pattern の形でない（版の全部の CI を待たずにここで直す）"] if rx and not re.search(rx, s) else []
                out += [f"⑪ 合わせる先のコミット {h} の名義 {a!r} が設定 commit.author_pattern の形でない"] if who and not re.search(who, a) else []
    if kind == "bundle":
        jobs = [j for j in fx.get("jobs") or [] if j.get("name")]
        out += [f"⑫ 束の回で組 {j['name']} が飛ばされた（skipped）。設定 ci.skip_ok に訳が無い（束の緑が版の全部の CI と同じ検査を通っていない。飛ばしてよい組なら「組の名前の型: 訳」を書く）"
                for j in jobs if j.get("conclusion") == "skipped" and not named(g.get("skip_ok"), j["name"])]
        out += [f"⑫ 束の回で、必ず流す組 {m}（設定 ci.min_jobs）が{'飛ばされた' if any(named([m], j['name']) for j in jobs) else '無い'}"
                for m in g.get("min_jobs") or [] if jobs and not any(named([m], j["name"]) and j.get("conclusion") == "success" for j in jobs)]
    if left := info.get("incomplete") or []:
        out.append(f"⑬ 版 {v} の束 {'・'.join(left)} がまだ r/{v} に入っていない。版の PR の全部の CI は束が全部入ってから流す（今回は流さない・揃えば次の回で流れる）")
    if kind == "cut" and fx.get("version_pr"):
        ids = lambda at: {it["id"] for it in json.loads(tf_gate.show(root, at, g["plan"].format(version=v)) or "{}").get("bundles") or []}  # noqa: E731
        if new := sorted(ids(head) - ids(base)):
            out.append(f"⑬ 版 {v} の版の PR（#{', #'.join(map(str, fx['version_pr']))}）が開いているのに、切る段の PR が束 {'・'.join(new)} を足す。版の PR を閉じてから足す（揃ったら bundle.py run が出し直す）")
    ok = {str(k).lstrip("#") for k in g.get("merged_red_ok") or {}}
    if bad := [(n, c) for n, c in fx.get("red_merged") or [] if str(n) not in ok]:
        out.append(f"⑭ r/{v} に、tf-gate が緑でないまま入った PR が {len(bad)} 本ある（" + "・".join(f"#{n} {c}" for n, c in bad[:10]) + "）。緑の物だけを合わせた版になっていない。"
                   "中身を緑の PR で入れ直すか、持ち主が訳を設定 bundle.merged_red_ok（PR の番号: 訳）に書く")
    return out + __import__("stageplan").gate_problems(g, info, lambda p: tf_gate.show(root, head, p))   # ⑯ staging の組分けと行（R-366）


def _has(root: pathlib.Path, ref: str) -> bool:
    return subprocess.run(["git", "-C", str(root), "rev-parse", "-q", "--verify", ref], capture_output=True).returncode == 0


def after(g: dict, info: dict, fx: dict | None, suites) -> list[str]:
    """試験の記録を読んだ後に分かる赤（⑮）。束の回の記録が読めない時は比べない（訳を 1 行出す）"""
    if info["kind"] != "full" or fx is None or "bundle_suites" not in fx:
        return []
    if fx["bundle_suites"] is None:
        print("⑮ 束の回の記録（verdict.json の suites）を読めない束がある。版でだけ流れた検査は比べていない", flush=True)
        return []
    only = sorted(s for s in set(suites) - set(fx["bundle_suites"]) if s and not named(g.get("full_only"), s))
    return [f"⑮ 版の回でだけ流れた試験の組が {len(only)} つある（{'・'.join(only[:10])}{' …' if len(only) > 10 else ''}）。束の緑が見ていない検査。"
            "束の回でも流すか、設定 ci.full_only に「組の名前の型: 訳」を書く"] if only else []
