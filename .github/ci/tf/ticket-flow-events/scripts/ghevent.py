#!/usr/bin/env python3
"""GitHub の出来事で次を起こす（R-359）：出来事（PR が開いた・入った・閉じた、tf-gate の回が終わった）を読んで、次の一手を機械で決め、PR に書いて知らせる。

  ghevent.py --event <名前> --payload <出来事の JSON の道> --repo <owner/name> [--root <木>]     GitHub Actions の中で流す

だれも見張らない：出来事が起きた時にだけ動き、待つ間は何も流れない（60 秒ごとの見張り bundle.py run の代わりにする物）。
決めるのは decide（出来事と枝の名前だけから・同じ出来事はいつも同じ答え）。知らせるのは deliver（PR のコメント 1 つ・同じ知らせは 2 度書かない・
持ち主の承認が要る時だけ持ち主を呼ぶ＝GitHub がその人に通知する）。設定 events.wake_cmd があれば、次の一手の JSON を環境変数 TF_EVENT で渡して流す
（AI を起こす道は案件ごとに設定で決める・スキルは道を決め打たない）。

流すのは workflow tf-events（templates/tf-events.yml・setup.py gate が書く）：PR が開いた・閉じた、PR のレビュー、tf-gate の回の終わり、手で起こす（PR の番号）。
PR のコードは動かさない（合わせる先の台本だけ）。必須の確かめは増やさない（tf-gate 1 つのまま）。

staging が緑になるまで版の PR を本線に入れない・GitHub の側（R-363）：版の PR に付いた承認は、木が PR の先頭と同じ staging の回（gate.json の staging）が
回も全部の組も success でなければ外す（飛ばされた・取り消された・組が無い・まだ流れている・回が無い・読めない、は緑でない）。
staging の回が別の置き場に在れば、読むだけの鍵（環境変数 TF_STAGING_TOKEN・設定 bundle.staging_token_secret の secret）で読む。

まだ確かめていない物（試しの置き場で見る）：GITHUB_TOKEN で承認を外せるか・pull_request_review の回の権限・別の置き場を読む鍵・AI を起こす道。
"""
from __future__ import annotations
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）

import argparse
import json
import os
import pathlib
import subprocess
import sys

from common import FlowError

GATE = "tf-gate"                                                                    # 必須の確かめの workflow の名前
OPENED = ("opened", "reopened")


def act(kind: str, subject: str, pr: int | None, text: str, owner: bool = False) -> dict:
    return {"kind": kind, "subject": subject, "pr": pr, "text": text, "owner": owner}


def merged(kind: str, v: str, b: str, n: int) -> list[dict]:
    """PR が入った時の次の一手（PR の種類ごと）"""
    return {"cut": [act("cut-in", v, n, f"版 {v} の切る段が r/{v} に入った。次：全部の束を始める（bundle.py start）")],
            "bundle": [act("bundle-in", b, n, f"束 {b} が r/{v} に入った。次：この束を待っていた束の PR を出す。全部の束が入っていれば版の PR を出す（bundle.py run {v}）")],
            "catchup": [act("caught-up", v, n, f"r/{v} が本線に追いついた。次：止めていた束の PR・版の PR を流し直す（bundle.py run {v}）")],
            "full": [act("version-in", v, n, f"版 {v} が本線に入った。次：片付けと記録（bundle.py status {v}）", owner=True)],
            "fix": [act("main-moved", "main", n, "本線の検査の側が動いた（本線の直し）。次：開いている版を追いつかせる（bundle.py catchup <版>）")],
            "ci": [act("main-moved", "main", n, "本線の検査の側が動いた（写しの入れ直し）。次：開いている版を追いつかせる（bundle.py catchup <版>）")]}.get(kind, [])


def decide(event: str, ev: dict, g: dict, first_cut: bool = False) -> list[dict]:
    """出来事 → 次の一手の一覧。ticket-flow の PR でない物・次の一手が無い出来事は空（赤にしない）。枝の名前の字は tf_gate.target が確かめる"""
    import tf_gate  # noqa: PLC0415
    if event in ("pull_request", "pull_request_target"):
        pr = ev.get("pull_request") or {}
        prs = [(pr, ev.get("action") or "")]
    elif event == "pull_request_review" and ev.get("action") == "submitted":
        prs = [(ev.get("pull_request") or {}, "review-" + str((ev.get("review") or {}).get("state") or "").lower())]
    elif event == "workflow_run" and (run := ev.get("workflow_run") or {}).get("name") == GATE and ev.get("action") == "completed":
        prs = [(p, "gate-" + str(run.get("conclusion") or "")) for p in run.get("pull_requests") or []]
    else:
        return []
    out: list[dict] = []
    for pr, what in prs:
        try:
            kind, v, b = tf_gate.target(g, str((pr.get("base") or {}).get("ref") or ""), str((pr.get("head") or {}).get("ref") or ""))
        except FlowError:
            continue                                                                # ticket-flow の PR でない（ほかの PR には何も書かない）
        n, name = pr.get("number"), b or v or kind
        if what in OPENED and kind == "cut" and first_cut and g.get("approvals") == "two":
            out.append(act("approve-1", v, n, f"版 {v} の最初の切る段の PR。持ち主の承認（版ごとに 2 回のうち 1 回目）を待つ。チケット・試験・束の並びをこの PR で見る", owner=True))
        elif what == "closed":
            out += merged(kind, v, b, n) if pr.get("merged") else [act("closed", name, n, f"{name} の PR が入らずに閉じた。次：訳を見て出し直す")]
        elif what == "review-approved" and kind == "cut" and first_cut and g.get("approvals") == "two" \
                and str(((ev.get("review") or {}).get("user") or {}).get("login") or "").lower() in [x.lower() for x in g.get("approvers") or []]:
            out.append(act("approved-1", v, n, f"版 {v} の最初の切る段の PR に持ち主の承認が付いた。次：機械（bundle.py run {v}）が中身の同じ空のコミットを積み、tf-gate が流れ直す（R-358）"))
        elif what == "gate-success" and kind == "full" and (g.get("staging") or {}).get("wf"):
            out.append(act("gate-green", v, n, f"版 {v} の PR は全部の CI と tf-gate が緑。次：staging の緑を待つ（緑になったら持ち主を呼ぶ。それまでの承認は外す・R-363）"))
        elif what == "gate-success" and kind == "full":
            out.append(act("approve-2", v, n, f"版 {v} の PR は全部の CI と tf-gate が緑。持ち主の承認（版ごとに 2 回のうち 2 回目）を待つ", owner=True))
        elif what.startswith("gate-") and what not in ("gate-success", "gate-skipped"):
            out.append(act("red", name, n, f"{name} の PR の tf-gate が {what[5:] or '?'}（全部の箱が終わった）。次：赤を全部出してからまとめて直す（赤の紙・R-354）"))
    return out


def api(run, path: str, token: str = "", *more: str) -> dict:
    """GitHub の API を読む・書く。token があればその鍵で（別の置き場の staging の回）。落ちたら赤"""
    r = run(["gh", "api", path, *more], capture_output=True, text=True, env={**os.environ, **({"GH_TOKEN": token} if token else {})})
    if r.returncode != 0:
        raise FlowError(f"GitHub の {path.split('?')[0]} が読めない：{(r.stderr or '').strip()[:160]}")
    return json.loads(r.stdout or "{}") or {}


def staging_state(g: dict, repo: str, pr: dict, v: str, run=subprocess.run, token: str = "") -> tuple[str, str, str]:
    """版の PR の先頭の staging の様子 (success・failure・pending・unreadable, 訳, 回の URL)。木が PR の先頭と同じ一番新しい回だけを見る"""
    import release  # noqa: PLC0415
    s = g.get("staging") or {}
    if not s.get("wf"):
        return "success", "staging を使わない設定", ""
    there = s.get("repo") or repo
    try:
        tree = (api(run, f"repos/{repo}/git/commits/{(pr.get('head') or {}).get('sha')}").get("tree") or {}).get("sha")
        runs = api(run, f"repos/{there}/actions/workflows/{s['wf']}/runs?branch={str(s.get('ref') or '').format(version=v)}&per_page=30", token).get("workflow_runs") or []
        for r in sorted(runs, key=lambda x: -int(x.get("id") or 0)):
            if not tree or (api(run, f"repos/{there}/git/commits/{r.get('head_sha')}", token).get("tree") or {}).get("sha") != tree:
                continue
            if r.get("status") != "completed":
                return "pending", "staging の回がまだ流れている", str(r.get("html_url") or "")
            ok, why = release.verdict(r, api(run, f"repos/{there}/actions/runs/{r['id']}/jobs?per_page=100", token).get("jobs") or [])
            return ("success" if ok else "failure"), why, str(r.get("html_url") or "")
    except FlowError as e:
        return "unreadable", f"{e}（別の置き場なら、読むだけの鍵を secret に置き、名前を設定 bundle.staging_token_secret に書く）", ""
    return "pending", "この木の staging の回がまだ無い", ""


def staged(event: str, ev: dict, pr: dict, v: str, st: tuple[str, str, str]) -> list[dict]:
    """版の PR：staging の様子で決める一手。承認が staging の緑より早ければ外す。手で起こされた時（staging の回が終わった）は緑なら持ち主を呼ぶ"""
    n, (state, why, url) = pr.get("number"), st
    if event == "pull_request_review" and str((ev.get("review") or {}).get("state") or "").lower() == "approved" and state != "success":
        return [{**act("approval-early", v, n, f"版 {v} の staging がまだ緑でない（{why}）ので、この承認を外した。staging が緑になってから承認する"
                                               "（staging が緑になるまで版の PR を本線に入れない・R-363）", owner=True), "dismiss": (ev.get("review") or {}).get("id")}]
    if event == "workflow_dispatch" and state == "success":
        return [act("approve-2", v, n, f"版 {v} の PR は全部の CI と tf-gate が緑、staging も緑（{url or why}）。持ち主の承認（版ごとに 2 回のうち 2 回目）を待つ", owner=True)]
    if event == "workflow_dispatch" and state in ("failure", "unreadable"):
        return [act("staging-red", v, n, f"版 {v} の staging が緑でない（{why} {url}）。次：原因の束を start からやり直す（緑になるまで本線に入れない・R-363）")]
    return []


def body(a: dict, approvers: list[str]) -> str:
    """PR に書く知らせ。1 行目の印で同じ知らせを見分ける"""
    who = " ".join(f"@{x}" for x in approvers) if a["owner"] else ""
    return f"<!-- tf-event:{a['kind']}:{a['subject']} -->\n**ticket-flow**：{a['text']}" + (f"\n\n{who}" if who else "")


def deliver(acts: list[dict], g: dict, repo: str, run=subprocess.run, wake: str = "") -> list[str]:
    """知らせを PR に書く（同じ文がもう在れば書かない）。wake があれば次の一手を TF_EVENT で渡して流す。書けなければ赤（黙って飛ばさない）"""
    done = []
    for a in acts:
        text = body(a, g.get("approvers") or [])
        if a.get("dismiss") and a["pr"] is not None:                                # 早い承認を外す（外せなければ赤・黙って残さない）
            api(run, f"repos/{repo}/pulls/{a['pr']}/reviews/{a['dismiss']}/dismissals", "", "-X", "PUT", "-f", f"message={a['text'][:300]}", "-f", "event=DISMISS")
            done.append(f"#{a['pr']} dismiss {a['dismiss']}")
        if a["pr"] is not None:
            r = run(["gh", "pr", "view", str(a["pr"]), "--repo", repo, "--json", "comments"], capture_output=True, text=True)
            if r.returncode != 0:
                raise FlowError(f"PR #{a['pr']} のコメントを読めない：{(r.stderr or '').strip()[:200]}")
            if not any((x.get("body") or "").strip() == text for x in json.loads(r.stdout or "{}").get("comments") or []):
                w = run(["gh", "pr", "comment", str(a["pr"]), "--repo", repo, "--body", text], capture_output=True, text=True)
                if w.returncode != 0:
                    raise FlowError(f"PR #{a['pr']} に知らせを書けない：{(w.stderr or '').strip()[:200]}")
                done.append(f"#{a['pr']} {a['kind']}")
        if wake:
            k = run(wake, shell=True, env={**os.environ, "TF_EVENT": json.dumps(a, ensure_ascii=False)}, capture_output=True, text=True)
            if k.returncode != 0:
                raise FlowError(f"設定 events.wake_cmd が落ちた（{a['kind']}）：{(k.stderr or k.stdout or '').strip()[-200:]}")
            done.append(f"wake {a['kind']}")
    return done


def main() -> int:
    import approvals  # noqa: PLC0415
    import tf_gate  # noqa: PLC0415
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    for k in ("--event", "--payload", "--repo"):
        ap.add_argument(k, required=True)
    ap.add_argument("--root", default=".")
    a = ap.parse_args()
    root = pathlib.Path(a.root).resolve()
    try:
        ev = json.loads(pathlib.Path(a.payload).read_text(encoding="utf-8"))
        g = json.loads(tf_gate.show(root, "HEAD", tf_gate.CONFIG) or "null") or {}
        if not g:
            raise FlowError(f"{tf_gate.CONFIG} が無い（管理者が setup.py gate の物を入れる）")
        asked = str((ev.get("inputs") or {}).get("pr") or "")
        if a.event == "workflow_dispatch" and not asked.isdigit():
            raise FlowError(f"手で起こす時は PR の番号（inputs.pr）が要る（今は {asked!r}）")
        pr = api(subprocess.run, f"repos/{a.repo}/pulls/{asked}") if a.event == "workflow_dispatch" else ev.get("pull_request") or {}
        base, ref, head_ref = str((pr.get("base") or {}).get("sha") or ""), str((pr.get("base") or {}).get("ref") or ""), str((pr.get("head") or {}).get("ref") or "")
        first = bool(base) and ref.startswith("r/") and bool(approvals.first_cut(root, g, base, ref[2:]))
        acts = decide(a.event, ev, g, first)
        try:
            kind, v, _b = tf_gate.target(g, ref, head_ref) if pr else ("", "", "")
        except FlowError:
            kind, v = "", ""                                                        # ticket-flow の PR でない
        if kind == "full" and a.event in ("pull_request_review", "workflow_dispatch"):
            acts += staged(a.event, ev, pr, v, staging_state(g, a.repo, pr, v, token=os.environ.get("TF_STAGING_TOKEN", "")))
        done = deliver(acts, g, a.repo, wake=str(g.get("wake_cmd") or ""))
    except (FlowError, ValueError, OSError) as e:
        print(f"赤 — {e}", file=sys.stderr)
        return 1
    print("\n".join(done) or "次の一手は無い（何も書かない）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
