#!/usr/bin/env python3
"""staging の 1 回の回で、全部の行に結果を付ける（R-367）。赤が 1 つ出ても止めず、全部の赤を 1 枚の紙にまとめる。

  python3 scripts/stagejudge.py judge --root . --junit <JUnit のフォルダ> --out <出す所>   staging の workflow の最後の組（if: always()）

行の結果（一覧 staging_plan.manifest の試験ごと）：
  pass 通／fail 赤（中身の赤）／timeout 時間切れ／notrun 未実行（結果が無い）／over 上限超え（通ったが上限より長い＝上限が効いていない）
  blocked 前が赤で流せず（続き物の前の試験が通っていない）／skipped 飛ばし
時間の赤（timeout・notrun・over）は試験の中身の赤ではないので、紙の欄を分ける。全部 pass の時だけ緑（終わりの値 0）。
手元（release.staging）は refine で、回の結果にこの紙を重ねる：紙の無い回・紙が赤の回は緑にしない。赤の紙から、まとめて直す指示を 1 つ置く。
"""
from __future__ import annotations
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）

import argparse
import json
import os
import pathlib
import re
import sys
import tempfile
import xml.etree.ElementTree as ET

import stageplan
from common import FlowError

LABEL = {"pass": "通", "fail": "赤", "timeout": "時間切れ", "notrun": "未実行", "blocked": "前が赤で流せず", "over": "上限超え", "skipped": "飛ばし"}
BAD = ("failure", "error", "flakyFailure", "flakyError", "rerunFailure", "rerunError")
PARTS = (("中身の赤（試験か実装を直す）", ("fail",)), ("時間の赤（時間切れ・未実行・上限超え：試験の中身の赤ではない。上限・組分け・待ちを直す）", ("timeout", "notrun", "over")),
         ("前が赤で流せず（続き物：前の行を直せば流れる）", ("blocked",)), ("飛ばし（飛ばされた行は緑にしない）", ("skipped",)))
ARTIFACT = "tf-staging-result"


def cases(junit_dir: pathlib.Path) -> list[tuple[str, str | None, float, str]]:
    """JUnit の記録の testcase：(名前, 落ち方, 秒, 訳)。読めないファイルは飛ばして知らせる（その行は未実行になる・取り消された組の書きかけ）"""
    out = []
    for f in sorted(pathlib.Path(junit_dir).rglob("*.xml")):
        try:
            root = ET.parse(f).getroot()
        except ET.ParseError as e:
            print(f"::warning::JUnit の記録 {f.name} が読めない（{e}）。このファイルの行は未実行として扱う", file=sys.stderr)
            continue
        for tc in root.iter("testcase"):
            bad = next((ch for ch in tc if ch.tag in (*BAD, "skipped")), None)
            try:
                sec = float(tc.get("time") or 0)
            except ValueError:
                sec = 0.0
            out.append((f"{tc.get('classname', '')} {tc.get('name', '')}".strip(), None if bad is None else bad.tag, sec,
                        "" if bad is None else (bad.get("message") or bad.text or "").strip()[:300]))
    return out


def judge(p: dict, items: list[dict], pl: dict, cs: list[tuple]) -> dict:
    """一覧の試験ごとの結果。{"ok", "counts", "items": {id: {"status", "group", "seconds", "why"}}}"""
    group = {i: g["name"] for g in pl["groups"] for i in g["ids"]}
    rx, out, chain_bad = re.compile(p.get("timeout_rx") or stageplan.DEFAULTS["timeout_rx"]), {}, {}
    for it in items:
        i, ch = str(it.get("id") or ""), it.get("chain")
        if not i or i in out:
            continue
        hit = [c for c in cs if stageplan._has(c[0], i)]
        limit = it["minutes"] * 60 if stageplan._num(it.get("minutes")) else 0
        sec, reds = sum(c[2] for c in hit), [c for c in hit if c[1] in BAD]
        before = chain_bad.get(ch) if ch else None
        if reds:
            timed = all(rx.search(c[3]) or (limit and c[2] >= limit) for c in reds)
            st, why = ("timeout" if timed else "fail"), next((c[3] for c in reds if timed or not rx.search(c[3])), reds[0][3]) or reds[0][1]
        elif not hit or any(c[1] == "skipped" for c in hit):
            st = "blocked" if before else "notrun" if not hit else "skipped"
            why = f"続き物 {ch} の前の試験 {before} が通っていない" if before else "結果が無い（流れていないか、組が上限で止まった）" if not hit else next(c[3] for c in hit if c[1] == "skipped") or "飛ばされた"
        elif limit and sec > limit:
            st, why = "over", f"{sec:.0f} 秒かかった（上限 {limit:g} 秒）。試験の上限が効いていない：組分けの保証が崩れる"
        else:
            st, why = "pass", ""
        if ch and st != "pass":
            chain_bad.setdefault(ch, i)
        out[i] = {"status": st, "group": group.get(i, ""), "seconds": round(sec, 1), "why": why}
    counts = {k: n for k in LABEL if (n := sum(1 for v in out.values() if v["status"] == k))}
    return {"ok": bool(out) and set(counts) == {"pass"} and not pl["problems"], "counts": counts, "items": out}


def summary(res: dict) -> str:
    return "・".join(f"{LABEL[k]} {n}" for k, n in res["counts"].items())


def paper(res: dict) -> str:
    """赤の紙：頭に本数の表、下に種類ごとの行（時間の赤と中身の赤は欄を分ける）"""
    out = ["# staging の結果（1 回の回の全部の行）", "", "| 結果 | 本数 |", "|---|---|", *[f"| {LABEL[k]} | {n} |" for k, n in res["counts"].items()], ""]
    if res["ok"]:
        return "\n".join([*out, "全部の行が通った。", ""])
    for head, kinds in PARTS:
        rows = [f"- {i}（{v['group'] or '組なし'}・{LABEL[v['status']]}）：{v['why']}" for i, v in res["items"].items() if v["status"] in kinds]
        out += [f"## {head}", "", *(rows or ["（無し）"]), ""]
    return "\n".join(out)


def refine(c, v: str, last: dict, vd: tuple | None, repo: list[str], gh=None) -> tuple | None:
    """回の結果 vd（release.verdict）に行ごとの紙を重ねる。組分けを使わない設定・終わっていない回はそのまま"""
    if vd is None or not stageplan.conf(c.cfg):
        return vd
    from ci import gh as real  # noqa: PLC0415
    gh, rid = gh or real, str(last.get("databaseId") or "")
    with tempfile.TemporaryDirectory(prefix="tf-staging-") as tmp:
        r = gh("run", "download", rid, *repo, "-n", ARTIFACT, "-D", tmp, check=False)
        f = pathlib.Path(tmp) / "result.json"
        if r.returncode != 0 or not f.is_file():
            return False, f"行ごとの結果の紙（{ARTIFACT}）がこの回に無い（判定の組が流れていない：staging の workflow を雛形の形にする・{vd[1] or '回は緑'}）"
        res = json.loads(f.read_text(encoding="utf-8"))
    out = c.root / ".ticket-flow" / "out" / "bundles" / f"{v}-full"
    out.mkdir(parents=True, exist_ok=True)
    sheet = out / f"staging-{rid}.md"
    sheet.write_text(paper(res), encoding="utf-8")
    if res.get("ok"):
        return vd
    rel = sheet.relative_to(c.root)
    (out / f"red-staging-{rid}.prompt").write_text(
        f"版 {v} の staging の回（{last.get('url', '')}）が赤：{summary(res)}。\n赤の紙 {rel} に、1 回の回の全部の行の結果がある。"
        "紙の赤を 1 回で全部直す（1 つ直して流し直す、を繰り返さない）。\n"
        "- 「中身の赤」：試験か実装を直す（元のチケットの束を start からやり直す）\n- 「時間の赤」：試験の上限・待ち・一覧（staging_plan.manifest）の分を直す。組の上限は上げない\n"
        "- 「前が赤で流せず」：前の行を直せば流れる（この行だけを直さない）\n全部の行の末に「→ 直した <コミット>」を書いてから、staging を 1 回流し直す\n", encoding="utf-8")
    return False, f"{summary(res)}（紙 {rel}）"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=("judge",))
    ap.add_argument("--root", default=".")
    ap.add_argument("--junit", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    try:
        p, items, pl = stageplan.read_plan(pathlib.Path(a.root))
    except FlowError as e:
        print(f"★ {e}", file=sys.stderr)
        return 1
    res = judge(p, items, pl, cases(pathlib.Path(a.junit)))
    out = pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    text = paper(res) + ("\n## 組分けの赤\n\n" + "\n".join(f"- {x}" for x in pl["problems"]) + "\n" if pl["problems"] else "")
    (out / "result.json").write_text(json.dumps(res, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (out / "paper.md").write_text(text, encoding="utf-8")
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write(text)
    print(f"staging の結果：{summary(res) or '行が無い'}（{'緑' if res['ok'] else '赤'}）")
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
