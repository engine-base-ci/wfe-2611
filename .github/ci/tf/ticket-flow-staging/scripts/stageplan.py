#!/usr/bin/env python3
"""staging の試験を機械で組に分ける（R-366）。1 つの組の「試験ごとの上限（分）の合計」を、組の上限 × 詰める割合までにする。

  python3 scripts/stageplan.py plan  --root . [--github-output]   組分けを JSON で出す（赤があれば 1・staging の workflow の最初の組）
  python3 scripts/stageplan.py mine  --root . --group g01         その組が流す物を 1 行に 1 つ（staging の workflow の各組）
  python3 scripts/stageplan.py check --root .                     組分けの赤だけを見る（手元）

設定 staging_plan（ticket-flow.yaml・gate.json の stage_plan に写る）：
  manifest     試験の一覧（JSON・版に入れる）：{"items": [{"id": "<行 ID>", "minutes": <上限の分>, "chain": "<続き物の名前>", "needs": ["<鍵・変数の名前>"], "run": "<流す物>"}]}
  job_minutes  組の上限（分・workflow の timeout-minutes と同じ値）   fill      詰める割合（既定 0.8）
  parallel     同時の組の数（既定 1・全部は all）                        rows      staging が判定する行 ID の形（正規表現）
  environment  needs の名前を照らす GitHub の environment           timeout_rx 時間切れと読む訳の形
決まり：上限の無い試験は赤・1 本か続き物 1 組で詰める上限を超えたら赤・続き物は同じ組に一覧の順のまま・同じ一覧なら同じ組分け（担当は組分けを書かない）。
"""
from __future__ import annotations
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）

import argparse
import json
import os
import pathlib
import re
import subprocess
import sys

from common import FlowError

DEFAULTS = {"manifest": "", "job_minutes": 0, "fill": 0.8, "parallel": 1, "rows": "", "environment": "", "timeout_rx": r"(?i)time[d ]?\s?out|exceeded"}
GATE = ".github/ticket-flow/gate.json"
PLACES = ("", "ci", "release")
ALL = "all"   # staging_plan.parallel：全部の組を同時に流す（workflow に max-parallel を書かない・R-369）


def parallel_words(n) -> str:
    return "全部同時" if n == ALL else f"同時 {n} 組"   # 設定 bundle.staging_on：staging の試験を起こして読む置き場（R-368）
PLAN_CMD, MINE_CMD, JUDGE_CMD = "stageplan.py plan", "stageplan.py mine", "stagejudge.py judge"


def _num(x) -> bool:
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def _wf(cfg: dict) -> str:
    s = str((cfg.get("bundle") or {}).get("staging") or "").strip()
    return "" if s.lower() == "none" else s


def conf(cfg: dict) -> dict:
    """設定 staging_plan（無ければ {}＝組分けを使わない）。知らない鍵は config_problems が赤にする"""
    sp = cfg.get("staging_plan")
    return {k: sp.get(k, d) for k, d in DEFAULTS.items()} if isinstance(sp, dict) and _wf(cfg) else {}


def config_problems(cfg: dict) -> list[str]:
    """設定の形（setup.py check）。staging を流すのに組分けの設定が無ければ赤"""
    sp = cfg.get("staging_plan")
    if not _wf(cfg):
        return []
    on = str((cfg.get("bundle") or {}).get("staging_on") or "")
    if on not in PLACES:
        return [f"設定 bundle.staging_on（{on!r}）は staging の試験を流す置き場：ci（CI の置き場＝設定 remote）か release（本物の置き場＝bundle.release_repo・既定）"]
    if not isinstance(sp, dict):
        return ["設定 staging_plan（staging の試験の組分け：manifest・job_minutes）が無い。staging の試験は機械が組に分け、組の上限に届く組分けは流す前に止める（R-366）"]
    p, probs = {**DEFAULTS, **sp}, [f"設定 staging_plan に知らない鍵 {k}（使える鍵：{'・'.join(DEFAULTS)}）" for k in sp if k not in DEFAULTS]
    if not isinstance(p["manifest"], str) or not p["manifest"].endswith(".json"):
        probs.append(f"設定 staging_plan.manifest（{p['manifest']!r}）は試験の一覧の道（.json・版に入れる）")
    if not _num(p["job_minutes"]) or p["job_minutes"] <= 0:
        probs.append(f"設定 staging_plan.job_minutes（{p['job_minutes']!r}）は組の上限の分（0 より大きい数・workflow の timeout-minutes と同じ値）")
    if not _num(p["fill"]) or not 0 < p["fill"] <= 1:
        probs.append(f"設定 staging_plan.fill（{p['fill']!r}）は詰める割合（0 より大きく 1 まで・既定 0.8）")
    if p["parallel"] != ALL and (not isinstance(p["parallel"], int) or isinstance(p["parallel"], bool) or p["parallel"] < 1):
        probs.append(f"設定 staging_plan.parallel（{p['parallel']!r}）は同時に流す組の数（1 以上の整数・既定 1。全部同時は {ALL}）")
    for k in ("rows", "timeout_rx"):
        try:
            re.compile(str(p[k]))
        except re.error as e:
            probs.append(f"設定 staging_plan.{k}（{p[k]!r}）が正規表現として読めない：{e}")
    return probs


def load(text: str | None) -> list[dict]:
    """試験の一覧（manifest の中身）。形が違えば赤"""
    try:
        items = json.loads(text or "")["items"]
    except (ValueError, KeyError, TypeError) as e:
        raise FlowError(f"staging の試験の一覧が読めない（{{\"items\": [...]}} の JSON）：{e}")
    if not isinstance(items, list) or not all(isinstance(x, dict) for x in items):
        raise FlowError("staging の試験の一覧の items は、試験（{id, minutes, …}）の一覧")
    return items


def plan(p: dict, items: list[dict]) -> dict:
    """組分け。{"budget", "total", "groups": [{"name", "minutes", "ids", "run"}], "problems"}。赤のある試験は組に入れない（赤を消してから流す）"""
    budget, probs, seen, units = p["job_minutes"] * p["fill"], [], {}, {}
    for it in items:
        i, m = str(it.get("id") or "").strip(), it.get("minutes")
        seen[i] = seen.get(i, 0) + 1
        if not i:
            probs.append("staging の試験の一覧に id が無い試験がある（id は行 ID を含む名前）")
        elif not _num(m) or m <= 0:
            probs.append(f"staging の試験 {i} に上限（minutes・0 より大きい分）が無い。上限の無い試験は組に入れない（試験に上限を付け、同じ値を一覧に書く）")
        elif seen[i] == 1:
            units.setdefault(f"chain:{it['chain']}" if it.get("chain") else f"one:{i}", []).append(it)
    probs += [f"staging の試験 {i} が一覧に {n} 回ある（id は 1 回だけ）" for i, n in seen.items() if i and n > 1]
    if not items:
        probs.append("staging の試験の一覧に試験が 1 本も無い（流す物の無い回を緑にしない）")
    size = {k: sum(x["minutes"] for x in u) for k, u in units.items()}
    for k, u in units.items():
        if size[k] > budget:
            name = f"続き物 {k[6:]}（{'・'.join(x['id'] for x in u)}）" if k.startswith("chain:") else f"試験 {u[0]['id']}"
            probs.append(f"staging の{name} の上限の合計 {size[k]:g} 分が、1 つの組に詰める上限 {budget:g} 分（組の上限 {p['job_minutes']:g} 分 × {p['fill']:g}）を超える。"
                         "組に入らない：試験を分けるか上限を縮める（組の上限は上げない）")
    boxes: list[list[str]] = []
    for k in sorted((k for k in units if size[k] <= budget), key=lambda k: (-size[k], min(x["id"] for x in units[k]))):   # 大きい物から、入る最初の組へ
        home = next((b for b in boxes if sum(size[x] for x in b) + size[k] <= budget), None)
        boxes.append([k]) if home is None else home.append(k)
    groups = [{"name": f"g{n:02d}", "minutes": sum(size[k] for k in b), "ids": [x["id"] for k in b for x in units[k]],
               "run": list(dict.fromkeys(str(x.get("run") or x["id"]) for k in b for x in units[k]))} for n, b in enumerate(boxes, 1)]
    return {"budget": budget, "total": sum(size.values()), "groups": groups, "problems": probs}


def _has(name: str, rid: str) -> bool:
    """名前が行 ID を語として含む（tf_gate._has_id と同じ読み・- を使えない言語は _）"""
    return any(re.search(rf"(?<![0-9A-Za-z]){re.escape(r)}(?![0-9A-Za-z])", name) for r in (rid, rid.replace("-", "_")))


def row_problems(p: dict, items: list[dict], rows: list[str]) -> list[str]:
    """staging が判定する行（rows の形に当たる行 ID）のうち、一覧のどの試験の id にも無い物"""
    if not p.get("rows"):
        return []
    ids = [str(it.get("id") or "") for it in items]
    return [f"staging の行 {r} を持つ試験が一覧 {p['manifest']} に無い（staging で判定する行は、行 ID を id に含む試験を一覧に書く。無い行は流れず、判定もされない）"
            for r in sorted(set(rows)) if re.search(p["rows"], r) and not any(_has(i, r) for i in ids)]


def cover_problems(p: dict, items: list[dict], mds: dict, read) -> list[str]:
    """staging の行を CI の代わりの試験で緑にしない：staging の行は CI の判定に入れず（judge-skip の囲み）、CI の試験は staging の試験のファイルを読まない"""
    rx, runs = p.get("rows") or "", sorted({r for it in items if re.search(r"[/.]", r := str(it.get("run") or ""))})
    probs = [f"チケット {t} の staging の行 {r} が CI の判定に入っている（judge-skip の囲みに「- {r}: staging が判定する」と書く。CI の別の試験で代わりに緑にしない：判定するのは staging）"
             for t, md in sorted(mds.items()) for r in md.get("rows") or [] if rx and re.search(rx, r)]
    for t, md in sorted(mds.items()):
        for f in md.get("tests") or []:
            hit = [r for r in runs if f not in runs and r in (read(f) or "")]
            probs += [f"チケット {t} の CI の試験 {f} が staging の試験のファイル {'・'.join(hit)} を読んでいる（中身を流さずに字を確かめる代わりの試験。staging の行は staging の回が判定する：この試験を消す）"] if hit else []
    return probs


def gate_problems(g: dict, info: dict, read) -> list[str]:
    """tf-gate の ⑯：PR の先頭の木の一覧で、組分けの赤（どの PR でも）と、行の漏れ（切る段の PR と版の PR）。read は道 → 中身（無ければ None）"""
    p = g.get("stage_plan") or {}
    if not p:
        return []
    text = read(p["manifest"])
    if text is None:
        return [f"⑯ staging の試験の一覧 {p['manifest']}（設定 staging_plan.manifest）が無い"]
    try:
        items = load(text)
    except FlowError as e:
        return [f"⑯ {e}"]
    rows = [r for t in (info.get("mds") or {}).values() for r in [*t.get("rows", []), *t.get("judge_skip", [])]] if info.get("kind") in ("cut", "full") else []
    cover = cover_problems(p, items, info.get("mds") or {}, read) if info.get("kind") in ("cut", "full") else []
    return [f"⑯ {x}" for x in plan(p, items)["problems"] + row_problems(p, items, rows) + cover]


def needs_problems(items: list[dict], have: set[str]) -> list[str]:
    """試験が要る鍵・変数の名前（needs）のうち、置き場に無い物。値は読まない"""
    lack: dict[str, list[str]] = {}
    for it in items:
        for n in it.get("needs") or []:
            if n not in have:
                lack.setdefault(str(n), []).append(str(it.get("id")))
    return [f"staging の試験が要る名前 {n} が置き場の鍵・変数に無い（要る試験：{'・'.join(ids[:8])}{' …' if len(ids) > 8 else ''}）。流しても環境の不足で赤になる：持ち主が置いてから流す"
            for n, ids in sorted(lack.items())]


def where(c, k: dict) -> tuple[list[str], str]:
    """staging の試験を起こして読む置き場 (gh の -R の引数, git の remote)。設定 bundle.staging_on: ci なら CI の置き場（設定 remote）、無ければ本物の置き場（前の形）"""
    if k.get("on") != "ci":
        return (["-R", k["repo"]] if k.get("repo") else []), k["remote"]
    rm = str(c.cfg.get("remote") or "")
    url = subprocess.run(["git", "-C", str(c.root), "remote", "get-url", rm], capture_output=True, text=True).stdout
    m = re.search(r"github\.com[:/](.+?)(?:\.git)?\s*$", url)
    if not m:
        raise FlowError(f"設定 bundle.staging_on: ci：CI の置き場（設定 remote {rm}）が GitHub の置き場として読めない（{url.strip() or '住所が無い'}）。staging の試験を起こせない")
    return ["-R", m.group(1)], rm


def gate_staging(cfg: dict) -> dict:
    """gate.json の staging（GitHub の側が staging の回を読む所）。CI の置き場で流す設定なら repo は空＝自分の置き場の回を自分の鍵で読む"""
    k = __import__("release").conf(cfg)
    return {"wf": k["wf"], "repo": "" if k.get("on") == "ci" else k["repo"], "ref": k["ref"]}


def have_names(repo: str, env: str, gh=None) -> set[str]:
    """置き場と environment の鍵・変数の名前（名前だけ）。読めなければ赤（無いと読み違えて流さない）"""
    from ci import gh as real  # noqa: PLC0415
    gh, out = gh or real, set()
    for path in [*([f"repos/{repo}/environments/{env}/secrets", f"repos/{repo}/environments/{env}/variables"] if env else []), f"repos/{repo}/actions/secrets", f"repos/{repo}/actions/variables"]:
        r = gh("api", "--paginate", "--slurp", path, check=False)
        if r.returncode != 0:
            raise FlowError(f"置き場 {repo} の鍵・変数の名前（{path}）が読めない：{(r.stderr or '').strip()[:160]}。staging の試験が要る名前を照らせないので、回を起こさない")
        got = json.loads(r.stdout or "[]")
        out |= {x["name"] for page in (got if isinstance(got, list) else [got]) for k in ("secrets", "variables") for x in page.get(k) or []}
    return out


def before_run(c, k: dict, v: str, head: str, gh=None) -> None:
    """staging の回を起こす前（release.staging）：起こす枝の先頭の一覧で、組分けの赤と、要る名前の不足を見る。赤なら回を起こさない"""
    p = conf(c.cfg)
    if not p:
        return None
    r = subprocess.run(["git", "-C", str(c.root), "show", f"{head}:{p['manifest']}"], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        raise FlowError(f"版 {v}：staging を起こす枝の先頭（{head[:12]}）に試験の一覧 {p['manifest']} が無い")
    items = load(r.stdout)
    probs = plan(p, items)["problems"]
    if not probs and p["environment"] and any(it.get("needs") for it in items):
        url = subprocess.run(["git", "-C", str(c.root), "remote", "get-url", str(c.cfg.get("remote") or "")], capture_output=True, text=True).stdout
        slug = (where(c, {"remote": "", **k})[0] or [None, (re.search(r"github\.com[:/](.+?)(?:\.git)?\s*$", url) or [None, ""])[1]])[1]
        probs = needs_problems(items, have_names(slug, p["environment"], gh))
    if probs:
        raise FlowError(f"版 {v}：staging の回を起こさない（流す前に分かる赤 {len(probs)} 件・R-366）：\n  " + "\n  ".join(probs))
    return None


def _steps(job: dict) -> list[dict]:
    return [s for s in job.get("steps") or [] if isinstance(s, dict)]


def workflow_problems(p: dict, text: str | dict) -> list[str]:
    """staging の workflow の形（setup.py check）：組分けの組・組ごとに流す組（上限・同時の数・最初の赤で止めない・結果を必ず上げる）・必ず流す判定の組"""
    import yaml  # noqa: PLC0415
    jobs = {n: j for n, j in ((text if isinstance(text, dict) else yaml.safe_load(text) or {}).get("jobs") or {}).items() if isinstance(j, dict)}
    has = lambda j, cmd: any(cmd in str(s.get("run") or "") for s in _steps(j))  # noqa: E731
    up = lambda j: [s for s in _steps(j) if str(s.get("uses") or "").startswith("actions/upload-artifact")]  # noqa: E731
    probs = [f"組 {n} が枝の条件（if: {j['if']}）で飛ぶ（github.ref：staging は設定 bundle.staging_ref の枝で起こすので、枝の条件は書かない）"
             for n, j in jobs.items() if "github.ref" in str(j.get("if") or "")]
    probs += [f"{what}（{cmd}）を流す組が無い" for cmd, what in ((PLAN_CMD, "機械の組分け"), (MINE_CMD, "組ごとに自分の試験を取る所"), (JUDGE_CMD, "全部の行に結果を付ける判定")) if not any(has(j, cmd) for j in jobs.values())]
    for n, j in jobs.items():
        if has(j, MINE_CMD):
            st = j.get("strategy") or {}
            probs += [f"組 {n} の timeout-minutes（{j.get('timeout-minutes')!r}）が設定 staging_plan.job_minutes（{p['job_minutes']:g}）と違う（組分けはこの上限で詰める）"] if j.get("timeout-minutes") != p["job_minutes"] else []
            probs += [f"組 {n} の strategy.fail-fast が false でない（1 つの組の赤でほかの組を止めない：1 回の回で全部の行の結果を出す）"] if st.get("fail-fast") is not False else []
            probs += [f"組 {n} の strategy.max-parallel（{st.get('max-parallel')!r}）が設定 staging_plan.parallel（{p['parallel']}）と違う（{ALL} なら max-parallel の行を書かない）"] if st.get("max-parallel") != (None if p["parallel"] == ALL else p["parallel"]) else []
            probs += [f"組 {n} に結果（JUnit）を上げる所（actions/upload-artifact）が無い"] if not up(j) else []
        if has(j, JUDGE_CMD) and str(j.get("if") or "").strip() != "always()":
            probs.append(f"組 {n}（判定）の if が always() でない（前の組が赤でも取り消されても、必ず全部の行に結果を付ける）")
        probs += [f"組 {n} の結果を上げる所の if が always() でない（{s.get('if')!r}：取り消された組の結果も上げる。!cancelled() では上限で止まった組の結果が残らない）"
                  for s in up(j) if (has(j, MINE_CMD) or has(j, JUDGE_CMD)) and str(s.get("if") or "").strip() != "always()"]
    return probs


def settings(root: pathlib.Path) -> dict:
    """台（.github/ticket-flow/gate.json の stage_plan）でも手元（設定）でも同じ物"""
    g = pathlib.Path(root) / GATE
    if g.is_file():
        return json.loads(g.read_text(encoding="utf-8")).get("stage_plan") or {}
    from common import Ctx  # noqa: PLC0415
    return conf(Ctx(root).cfg)


def read_plan(root: pathlib.Path) -> tuple[dict, list[dict], dict]:
    p = settings(root)
    if not p:
        raise FlowError("設定 staging_plan が無い（staging の試験の組分けを使わない設定）")
    f = pathlib.Path(root) / p["manifest"]
    items = load(f.read_text(encoding="utf-8") if f.is_file() else None)
    return p, items, plan(p, items)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=("plan", "mine", "check"))
    ap.add_argument("--root", default=".")
    ap.add_argument("--group", default="")
    ap.add_argument("--github-output", action="store_true")
    a = ap.parse_args(argv)
    try:
        p, _items, pl = read_plan(pathlib.Path(a.root))
    except FlowError as e:
        print(f"★ {e}", file=sys.stderr)
        return 1
    if pl["problems"]:
        print("★ staging の組分けの赤（流す前に直す・R-366）：\n  " + "\n  ".join(pl["problems"]), file=sys.stderr)
        return 1
    if a.cmd == "mine":
        g = next((g for g in pl["groups"] if g["name"] == a.group), None)
        if g is None:
            print(f"★ 組 {a.group!r} が組分けに無い（在る組：{'・'.join(x['name'] for x in pl['groups'])}）", file=sys.stderr)
            return 1
        print("\n".join(g["run"]))
    elif a.cmd == "plan":
        print(json.dumps(pl, ensure_ascii=False, indent=1))
        if a.github_output:
            with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
                f.write(f"groups={json.dumps([g['name'] for g in pl['groups']])}\n")
    else:
        print(f"staging の組分け：{len(pl['groups'])} 組・上限の合計 {pl['total']:g} 分・1 組 {pl['budget']:g} 分まで（{parallel_words(p['parallel'])}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
