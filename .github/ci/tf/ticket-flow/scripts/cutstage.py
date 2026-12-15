"""切る段の口（references/design.md「切る段の進め方」・2026-12-02 決める人とすり合わせた形）。

  cmd_cut_review  flow.py cut-review <ID>... --cut <枝> --report <精査の報告>...
                  切る段の機械の検査（関門の一覧 gate.py の全部）を流し、緑で報告の形も合う葉だけを記録する。
                  --check なら記録せずに同じ検査だけを流す（書き手・直し手が書いた直後に自分で流す）。赤は全部まとめて出す
  cmd_freeze      flow.py freeze <版>：版の範囲を固めた印。固めた後に設計図へ足したチケットと、設計図に無いチケットは止める（次の版へ）
  cmd_blueprint   flow.py blueprint <設計図.yaml>：切る段の設計図の形・依存の輪・依存で結ばれていない葉どうしの重なり・書き手の受け持ちの数を
                  書く前に出す。固めた版なら、最初の設計図でチケットの並びを固める

報告の形（機械が見るのは形だけ。中身の正しさは精査が見る）：
  精査（1 回だけ）  判定: 合格|差し戻し ／ 対象: <ID>... ／ ## 見た行（行の表の行 ID を全部）／ ## 指摘（- F1: …）
  差し戻しの後の確かめは試験だけ：直し手が報告の後に切る段の枝でチケットか試験を直し、台の --check が今の中身で緑なら記録する
  （別の目は 1 つの物に 1 回・R-272。同じ精査の担当の 2 回目は無い・2026-12-11 決める人 answer=695602f7ccd0）
"""
from __future__ import annotations
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）

import contextlib
import io
import json
import os
import pathlib
import re
import subprocess

from common import FlowError, check_head, git, head_name, now, section, ticket_id

FID = re.compile(r"^\s*[-・]\s*(F\d+)\s*[:：]\s*(.*)$", re.M)
BP_KEYS = ("id", "title", "source", "mock", "unit", "touches", "writer")   # unit：1 つの画面か 1 つの API のまとまり（1 本＝1 つ・answer=9465e8fcdd03）


def _read(p: pathlib.Path) -> str:
    return p.read_text(encoding="utf-8")


def targets(text: str) -> set[str]:
    return {w for ln in re.findall(r"^対象\s*[:：](.*)$", text, re.M) for w in re.split(r"[\s,、]+", ln) if w}


def pick(paths: list[pathlib.Path], tid: str) -> pathlib.Path | None:
    """その葉の報告：「対象:」に ID がある物。報告が 1 つだけなら、それ"""
    hit = [p for p in paths if tid in targets(_read(p))]
    if len(hit) > 1:
        raise FlowError(f"{tid} を対象に持つ報告が 2 つある：{', '.join(map(str, hit))}")
    return hit[0] if hit else (paths[0] if len(paths) == 1 else None)


def seen_problems(text: str, t: dict) -> list[str]:
    """精査の報告の「## 見た行」に、行の表の行 ID（judge-skip の行も）が全部在るか"""
    sec = section(text, "見た行")
    if sec is None:
        return ["精査の報告に「## 見た行」（行の表の行 ID を全部）が無い"]
    need = sorted({*t.get("rows", []), *t.get("judge_skip", [])})
    lack = [r for r in need if not re.search(rf"(?<![\w-]){re.escape(r)}(?![\w-])", sec)]
    return [f"「## 見た行」に無い行：{', '.join(lack[:12])}{' …' if len(lack) > 12 else ''}（全部を見て書き足す）"] if lack else []


def fixed_problems(c, cut: str, first: str, blobs: dict, rep: pathlib.Path) -> list[str]:
    """差し戻しの後の確かめは試験だけ（answer=695602f7ccd0）：指摘に番号があり、報告の後に切る段の枝でチケットか試験（cut_blobs）を直したコミットがある。
    今の中身で台の --check が緑かは機械の検査（ci_red_of）が見る"""
    if not FID.search(section(first, "指摘") or ""):
        return ["差し戻しの精査の「## 指摘」に番号が無い（- F1: ファイル:行・何が・どう直す の形）"]
    last = git(c.root, "log", "-1", "--format=%ct", cut, "--", *(f for f in blobs if not f.startswith("/"))) if blobs else ""
    if not last or int(last) < int(rep.stat().st_mtime):
        return ["精査が差し戻しで、報告の後に切る段の枝でチケットも試験も直していない。直し手が指摘を直し、--check を緑にしてから記録する" "（確かめは試験だけ・精査の担当の 2 回目は無い）"]
    return []


# ── 固めた版 ──

def lane_base(c, name: str) -> str:
    """係の枝（c/<版>-<係>）の版の名前。係は英小文字で始まり、後ろに - と数字を持ってよい（c/<版>-fx4-1514 が版に当たらず --check が止まった・2026-12-09・R-306）"""
    rx = (c.cfg.get("cut") or {}).get("lane_rx") or r"-[a-z][a-z0-9-]*$"
    return re.sub(rx, "", name)


def frozen_of(c, st: dict, cut: str) -> tuple[str, dict] | None:
    name = cut[2:] if cut.startswith("c/") else cut
    fz = st.get("frozen") or {}
    for v in (name, lane_base(c, name)):
        if v in fz:
            return v, fz[v]
    return None


def check_frozen(c, st: dict, tid: str, cut: str) -> None:
    hit = frozen_of(c, st, cut)
    if not hit:
        return
    v, fz = hit
    if fz.get("ids") is None:
        raise FlowError(f"版 {v} は範囲を固めた。先に切る段の設計図を flow.py blueprint <設計図> で通して、チケットの並びを固める")
    if tid not in fz["ids"]:
        raise FlowError(f"{tid} は、範囲を固めた版 {v} の設計図に無い。固めた後のご要望は次の版の切る段の枝に入れる（今の版は止めずに進める）")


def cmd_freeze(c, a) -> None:
    with c.locked() as st:
        fz = st.setdefault("frozen", {})
        if a.version in fz:
            print(f"版 {a.version} はもう固めてある（{fz[a.version]['at']}）")
            return
        fz[a.version] = {"at": now(), "ids": None, "why": a.why or ""}
    print(f"版 {a.version} の範囲を固めた。設計図（flow.py blueprint）を通すとチケットの並びも固まり、ほかのチケットは cut-review が止める")


# ── 設計図 ──

def load_blueprint(path: pathlib.Path) -> dict:
    from common import _yaml  # noqa: PLC0415
    bp = _yaml(_read(path))
    if not isinstance(bp, dict) or not bp.get("stage") or not isinstance(bp.get("tickets"), list):
        raise FlowError(f"設計図 {path} は stage: <版か段> と tickets: [{{id, title, source, mock, touches, depends_on, writer}}…] の形にする")
    return bp


def blueprint_problems(c, bp: dict) -> list[str]:
    import starting  # noqa: PLC0415
    tk = bp["tickets"]
    out, ids = [], [str(x.get("id", "")) for x in tk if isinstance(x, dict)]
    for i, x in enumerate(tk):
        lack = [k for k in BP_KEYS if not isinstance(x, dict) or x.get(k) in (None, "", [])]
        if lack:
            out.append(f"tickets[{i}]（{(x or {}).get('id', '?') if isinstance(x, dict) else '?'}）に {', '.join(lack)} が無い")
    dup = sorted({i for i in ids if ids.count(i) > 1})
    if dup:
        out.append(f"同じ番号が 2 回：{', '.join(dup)}")
    deps = {str(x["id"]): {str(d) for d in (x.get("depends_on") or [])} for x in tk if isinstance(x, dict) and x.get("id")}
    for cyc in cycles(deps):
        out.append(f"依存の輪：{' → '.join(cyc)}")
    units: dict[str, list[str]] = {}               # 1 つの画面か 1 つの API のまとまりで 1 本（2026-12-05 代表 answer=9465e8fcdd03・R-257）
    for x in tk:
        if isinstance(x, dict) and x.get("unit"):
            if isinstance(x["unit"], list):
                out.append(f"{x.get('id')} の unit が {len(x['unit'])} つ（{', '.join(map(str, x['unit'][:4]))}）。1 本は 1 つの画面か 1 つの API のまとまり")
            else:
                units.setdefault(str(x["unit"]).strip(), []).append(str(x.get("id")))
    for u, its in sorted(units.items()):
        if len(its) > 1:
            out.append(f"{', '.join(its)} は同じまとまり {u}。1 本にまとめる（1 つの画面か 1 つの API のまとまりで 1 本）")
    per = int((c.cfg.get("cut") or {}).get("per_writer") or 1)   # 1 本が大きくなったので 1 人 1 本（answer=9465e8fcdd03）
    load: dict[str, list[str]] = {}
    for x in tk:
        if isinstance(x, dict) and x.get("writer"):
            load.setdefault(str(x["writer"]), []).append(str(x.get("id")))
    for w, its in sorted(load.items()):
        if len(its) > per:
            out.append(f"書き手 {w} の受け持ちが {len(its)} 本（{', '.join(its)}）。1 人 {per} 本まで")
    touch = {str(x["id"]): starting.touch_set(c, None, {"changes": list(x.get("touches") or [])}) for x in tk if isinstance(x, dict) and x.get("id")}
    keys = sorted(touch)
    for i, a_ in enumerate(keys):
        for b in keys[i + 1:]:
            both = starting.overlapping(touch[a_], touch[b])
            if both:                                  # 同じファイルを触る物は必ず 1 本（依存で結んでも分けない・answer=9465e8fcdd03・R-257）
                out.append(f"{a_} と {b} は同じファイルを触る：{', '.join(both[:6])}。1 本にまとめる" "（足すだけの一覧なら catch_up.union・生成物は changes_ignore）")
    return out


def reach(deps: dict, a: str, b: str) -> bool:
    """a から依存をたどって b に着くか"""
    seen, todo = set(), list(deps.get(a, ()))
    while todo:
        x = todo.pop()
        if x == b:
            return True
        if x not in seen:
            seen.add(x)
            todo.extend(deps.get(x, ()))
    return False


def cycles(deps: dict) -> list[list[str]]:
    out, color, stack = [], {}, []

    def visit(n: str) -> None:
        color[n] = 1
        stack.append(n)
        for d in sorted(deps.get(n, ())):
            if d not in deps:
                continue
            if color.get(d) == 1:
                out.append([*stack[stack.index(d):], d])
            elif not color.get(d):
                visit(d)
        stack.pop()
        color[n] = 2
    for n in sorted(deps):
        if not color.get(n):
            visit(n)
    return out


def cmd_blueprint(c, a) -> None:
    path = pathlib.Path(a.file).resolve()
    bp = load_blueprint(path)
    probs = blueprint_problems(c, bp)
    ids = [str(x.get("id")) for x in bp["tickets"] if isinstance(x, dict)]
    with c.locked() as st:
        hit = (st.get("frozen") or {}).get(str(bp["stage"]))
        if hit and hit.get("ids") is not None:
            late = [i for i in ids if i not in hit["ids"]]
            if late:
                probs.append(f"範囲を固めた版 {bp['stage']} に、固めた後のチケットがある：{', '.join(late)}（次の版の設計図に入れる）")
        if probs:
            raise FlowError(f"設計図 {path} の赤（{len(probs)} 件）：\n  " + "\n  ".join(probs))
        if hit is not None and hit.get("ids") is None:
            hit["ids"] = ids
            hit["blueprint"] = str(path)
        st.setdefault("blueprints", {})[str(bp["stage"])] = {"ids": ids, "path": str(path), "at": now(),   # bundle.py plan が見る（R-248）
                                                             "rows": [{"id": str(x.get("id")), "touches": x.get("touches") or [], "depends_on": x.get("depends_on") or [], "unit": x.get("unit")}
                                                                      for x in bp["tickets"] if isinstance(x, dict)]}
    known = set(ids)
    outside = sorted({str(d) for x in bp["tickets"] if isinstance(x, dict) for d in (x.get("depends_on") or []) if str(d) not in known})
    print(f"設計図 {path.name}：{len(ids)} 本・同じまとまり・同じファイルの重なり・依存の輪なし" + (f"・版 {bp['stage']} のチケットの並びを固めた" if hit is not None else "")
          + (f"\n注意 — 設計図の外の依存（本線か前の段に在ることを確かめる）：{', '.join(outside)}" if outside else ""))


# ── cut-review ──

def red_of(c, tid: str, cut: str) -> tuple[dict, list[str], dict]:
    """1 本ぶんの切る段の機械の検査（関門の一覧 gate.py を全部）。赤なら FlowError"""
    import cutcheck  # noqa: PLC0415
    import gate  # noqa: PLC0415
    blobs, skipped = cutcheck.cut_blobs(c, tid, cut)
    return blobs, skipped, gate.run(c, tid, cut, stage=cut, at_cut=True)


def verdict(path: pathlib.Path) -> str:
    m = re.search(r"^判定[:：]\s*(\S+)", path.read_text(encoding="utf-8"), re.M)
    if not m:
        raise FlowError(f"報告 {path} に「判定: 合格／差し戻し」の行が無い")
    return m.group(1)


def report_problems(c, tid: str, cut: str, reports: list[pathlib.Path], blobs: dict) -> tuple[pathlib.Path, str]:
    import cutcheck  # noqa: PLC0415
    rep = pick(reports, tid)
    if not rep:
        raise FlowError(f"{tid} の精査の報告が無い（報告の「対象:」に {tid} を書く）")
    _md, t = cutcheck.ticket_at(c, tid, cut)
    first = _read(rep)
    probs = seen_problems(first, t)
    v = verdict(rep)
    if v != "合格":
        probs += fixed_problems(c, cut, first, blobs, rep)
    if probs:
        raise FlowError(f"{tid} の報告の形：" + "／".join(probs))
    return rep, v


def cmd_cut_review(c, a) -> None:
    ids = [t for arg in a.ids for t in arg.split()]
    if a.check and getattr(a, "pr", False):             # 台の中の切る段の PR の回：枝は PR から
        return only_check(c, ids, "", out=getattr(a, "out", None), pr=True)
    if not ids or not a.cut:
        raise FlowError("cut-review には <ID>... と --cut <切る段の枝> が要る（記録するなら --report <精査の報告> も）")
    if a.check:
        return only_check(c, ids, a.cut, getattr(a, "wait", False), getattr(a, "out", None))
    if not a.report:
        raise FlowError("記録には --report <精査の報告> が要る（記録せずに検査だけなら --check）")
    st = c.load()
    hit = frozen_of(c, st, a.cut)
    left = sorted(set((hit[1].get("ids") or []) if hit else []) - set(ids) - set(st.get("cut_reviews") or {}))
    if left:   # 固めた版の記録は設計図の葉の精査（と直し）が全部済んでから、まとめて 1 回（1 本ずつ出さない・R-036）
        raise FlowError(f"版 {hit[0]} の設計図に記録の無い葉がまだある：{', '.join(left[:12])}{' …' if len(left) > 12 else ''}。"
                        "全部の精査（と直し）が済むのを待ち、cut-review を設計図の全部の葉でまとめて 1 回（R-036）")
    reports = [pathlib.Path(p).resolve() for p in a.report]
    reds: dict[str, str] = {}
    for tid in ids:
        msgs, blobs = [], {}
        try:
            blobs, skipped, checks = (ci_red_of if on_ci(c) else red_of)(c, tid, a.cut)      # 機械の検査を先に（手元は切る段の PR の回の結果）（赤は報告の形の赤と一緒に出す）
        except FlowError as e:
            msgs.append(str(e))
        try:
            rep, v = report_problems(c, tid, a.cut, reports, blobs)
        except FlowError as e:
            msgs.append(str(e))
        if msgs:
            reds[tid] = "\n    ".join(msgs)
            continue
        with c.locked() as st:
            st.setdefault("cut_reviews", {})[tid] = {"ref": a.cut, "sha": git(c.root, "rev-parse", a.cut), "path": str(rep), "verdict": v,
                                                     "blobs": blobs, "skipped": skipped,
                                                     "checks": checks, "at": now()}
        done = "・".join(k for k in ("steps", "fix", "scope", "prior", "smoke") if k in checks)
        print(f"{tid}：切る段の精査を記録した（{v}{'→直して試験が緑' if v != '合格' else ''}・{a.cut}）" + (f"・切る段の検査 {done} 緑" if done else "")
              + (f"・枝に無い生成の試験は飛ばした：{', '.join(skipped)}" if skipped else ""))
    if reds:
        raise FlowError(f"{len(reds)} 本は記録していない（{len(ids) - len(reds)} 本は記録した）：\n" + "\n".join(f"  {k}: {v}" for k, v in reds.items()))


def on_ci(c) -> bool:
    """CI の台の外（手元）にいる。切る段の検査は台（検査の PR cutcheck/<x> → c/<版> の pull_request の回）だけで流し、手元は PR を出して台の結果を読む。記録（--report）もその回の結果で書く（道は 1 つ・tf-redesign 28 の決め 1・2）"""
    return not os.environ.get("GITHUB_ACTIONS")


def capacity(c) -> int:
    """切る段の PR の回で同時に流す組の数 ci.parallel（R-223）。CI の置き場は本線の置き場 1 つ（別の置き場は無い・tf-redesign 25 #14）"""
    return max(1, int((c.cfg.get("ci") or {}).get("parallel") or 1))


def groups_of(c, ids: list[str]) -> list[str]:
    """組の数＝min(容量, 本数)・1 組の本数＝本数 ÷ 組の数の切り上げ（R-223）。少なく絞るのも細かく割るのもここだけで決まる（2026-12-04 実測：14 組×6 本 3 分 04 秒・84 組×1 本 8 分 13 秒・1 組の 97 秒のうち検査 9 秒）"""
    if not ids:
        return []
    per = -(-len(ids) // min(capacity(c), len(ids)))
    return [" ".join(ids[i:i + per]) for i in range(0, len(ids), per)]


def pr_event(c) -> tuple[str, list[str]]:
    """台の中（切る段の PR の pull_request の回）：(切る段の枝, PR で変えたチケット)。切る段の枝 c/<x> を PR の head に置き（記録の「版 c/<x> <sha>」と同じ名前）、本線が無ければ GitHub の本線（無ければ PR の base）に置く。枝の名前と sha は字を確かめてから使う"""
    path = os.environ.get("GITHUB_EVENT_PATH") or ""
    if not path:
        raise FlowError("--pr は切る段の PR の pull_request の回（GITHUB_EVENT_PATH）の中だけで流す")
    pr = (json.loads(pathlib.Path(path).read_text(encoding="utf-8")) or {}).get("pull_request") or {}
    ref = str((pr.get("head") or {}).get("ref") or "")
    base, head = (str((pr.get(k) or {}).get("sha") or "") for k in ("base", "head"))
    name = head_name(check_head, ref)
    if not name or not all(re.fullmatch(r"[0-9a-f]{40}", x) for x in (base, head)):
        raise FlowError(f"切る段の検査の PR の形でない（head {ref!r}・sha {base[:12]} {head[:12]}）。検査の PR は {check_head('<版>')} → c/<版>")
    cut = "c/" + name
    git(c.root, "update-ref", f"refs/heads/{cut}", head)
    rm = c.cfg.get("remote") or "origin"
    if not git(c.root, "rev-parse", "-q", "--verify", f"refs/heads/{c.mainline}", check=False):
        main = f"refs/remotes/{rm}/{c.cfg.get('remote_mainline') or c.mainline}"
        git(c.root, "update-ref", f"refs/heads/{c.mainline}", git(c.root, "rev-parse", "-q", "--verify", main, check=False) or base)
    for ln in git(c.root, "for-each-ref", "--format=%(refname) %(objectname)", f"refs/remotes/{rm}/c/").splitlines():   # 係の枝・ほかの版も手元の名前に
        ref, sha = ln.split()
        local = "refs/heads/" + ref[len(f"refs/remotes/{rm}/"):]
        if local != f"refs/heads/{cut}" and not git(c.root, "rev-parse", "-q", "--verify", local, check=False):
            git(c.root, "update-ref", local, sha)
    import shared  # noqa: PLC0415
    files = git(c.root, "-c", "core.quotePath=false", "diff", "--name-only", "--diff-filter=ACMR", f"{base}...{head}").splitlines()
    names = {i for f in files if shared.is_ticket_md(c, f) and (i := ticket_id(c.cfg, f))}
    import cutcheck  # noqa: PLC0415
    named = targets(str(pr.get("body") or ""))        # 手元が出した葉（send_pr の「対象:」）。在ればその葉だけ：合わせる先が古くて差分に出る前の葉を見ない（R-349）
    at = {i for f in git(c.root, "ls-tree", "--name-only", head, c.cfg["tickets"]["dir"].rstrip("/") + "/").splitlines() if (i := ticket_id(c.cfg, f))}
    # 名指しの葉は差分に無くても head に在れば見る（合わせる先にもう入った葉の出し直し）。件数がずれた前のチケットは名指しに無くても見る（R-352）
    return cut, sorted(((at & set(named)) if named else names) | set(cutcheck.drifted(c, head)))


def send_pr(c, ids: list[str], cut: str) -> None:
    """手元：切る段の枝を cutcheck/<x> に上げ、検査の PR（cutcheck/<x> → c/<版>）を開く（在れば上げ直すだけ）。台がその pull_request の回で検査を流す。切る段の PR（cut/<版> → r/<版>・bundle.py plan --write）とは別の枝（38）。同じ枝を別の PR の head に使っていれば止める（bundle.head_free）。同じ持ち物の結果がもう在る葉だけなら出さない（その結果を使う・2026-12-05）。c/<版> は管理者が版の始めに本線から作る（c/** は管理者だけ）"""
    import bundle  # noqa: PLC0415
    import cutcheck  # noqa: PLC0415
    have = [x for x in ids if ci_result(c, x, cut, cutcheck.cut_blobs(c, x, cut)[0])[0]]
    if have:
        print(f"同じ持ち物の台の結果がある（出さない）：{', '.join(have)}")
    if len(have) == len(ids):
        return
    name = cut[2:] if cut.startswith("c/") else cut
    base, head = f"c/{lane_base(c, name)}", check_head(name)
    if not git(c.root, "ls-remote", "--heads", c.cfg["remote"], f"refs/heads/{base}", check=False):
        raise FlowError(f"{base} が GitHub に無い。版の始めに代表が本線から {base} を作る（c/** を作れるのは管理者だけ）")
    bundle.head_free(c, head, base)
    before_send(c, base, git(c.root, "rev-parse", cut))
    git(c.root, "update-ref", f"refs/heads/{head}", git(c.root, "rev-parse", cut))
    body = f"ticket-flow：切る段の検査（合わせない）\n対象: {' '.join(ids)}"   # 台はこの葉だけを見る（pr_event・R-349）。在る PR は上げる前に替える
    (old := bundle.pr_of(c, head, base)) and old["state"] == "OPEN" and bundle.gh("pr", "edit", str(old["number"]), "--body", body)
    pr = bundle.open_pr(c, head, base, f"chore: {name} 切る段の検査（合わせない・台が検査を流す）", auto=False, tr={}, body=body)
    no_conflict(pr, head, base)
    print(f"切る段の検査の PR（{head} → {base}・{pr['url']}）に上げた。台がその回で検査を流す（組は容量 {capacity(c)} まで）")


def before_send(c, base: str, tip: str) -> None:
    """検査の PR を上げる前に手元で見る（GitHub はぶつかる PR に回を作らず、workflow が無ければ回は出ない：待って止まらない・TF-43）：GitHub の base（c/<版>）に切る段の検査の workflow と .github/ci/tf の写しが在り、上げる tip が base とぶつからない。無い・ぶつかれば上げずに赤"""
    import trust  # noqa: PLC0415
    rm = c.cfg["remote"]
    git(c.root, "fetch", "-q", rm, f"+refs/heads/{base}:refs/remotes/{rm}/{base}")
    at = git(c.root, "rev-parse", f"refs/remotes/{rm}/{base}")
    lack = [p for p in (f".github/workflows/{trust.CUT_CHECK}", CHECK_DIR)
            if subprocess.run(["git", "-C", str(c.root), "cat-file", "-e", f"{at}:{p}"], capture_output=True).returncode != 0]
    if lack:
        raise FlowError(f"GitHub の {base}（{at[:10]}）に {'・'.join(lack)} が無い：検査の PR を上げても台の回が出ない。上げない。"
                        f"本線に入れて（workflow は雛形 assets/cutcheck.example.yml から tf-fix/<名前> の PR・写しは setup.py sync-ci）、"
                        f"代表が {base} を本線に合わせてから --check を流し直す")
    r = subprocess.run(["git", "-C", str(c.root), "-c", "core.quotepath=off", "merge-tree", "--write-tree", "--name-only", at, tip],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        files = [ln for ln in r.stdout.split("\n\n", 1)[0].splitlines()[1:] if ln.strip()]
        raise FlowError(f"切る段の枝（{tip[:10]}）が GitHub の {base}（{at[:10]}）とぶつかる"
                        f"{'：' + ', '.join(files[:8]) if files else '（' + r.stderr.strip()[:200] + '）'}。GitHub はぶつかる PR に回を作らない。上げない。"
                        f"切る段の枝に {base} を取り込んでぶつかりを直してから --check を流し直す")


def no_conflict(pr: dict | None, head: str, base: str) -> None:
    """上げた後：GitHub が検査の PR を CONFLICTING と言えば待たずに赤（回は出ない・TF-43）"""
    if pr and pr.get("state") == "OPEN" and pr.get("mergeable") == "CONFLICTING":
        raise FlowError(f"切る段の検査の PR（{head} → {base}・{pr.get('url')}）を GitHub が CONFLICTING（ぶつかる）と言う。GitHub はぶつかる PR に回を作らない。"
                        f"切る段の枝に {base} を取り込んでぶつかりを直してから --check を流し直す")


CHECK_DIR = ".github/ci/tf"   # 切る段の検査の台本の写しの置き場（本線の .github/ci・入れ直しは setup.py sync-ci の PR・台は合わせる先から取り出して動かす）
CHECK_SCRIPTS = ("flow.py", "common.py", "shared.py", "tf_gate.py", "cutstage.py", "cutcheck.py", "gate.py", "starting.py", "mockseen.py", "decided.py",
                 "fixflow.py", "human.py", "ticket_rules.py", "template_rules.py", "project_rules.py", "versioncheck.py", "bundle.py", "pin.py", "ci.py", "redpaper.py", "gen.py", "approvals.py", "release.py", "ghevent.py", "gatemore.py", "stageplan.py", "stagejudge.py")
# cut-review --check が流す物（flow.py → cutstage → gate の関門・cutcheck の写しと依存の置き（bundle.source_of → ci.gh）・bundle の pin と redpaper）と、
# CI が流す生成器の照らし（gen.py check・R-301）。ほかの台本は台に要らない


def check_files() -> dict[str, bytes]:
    """切る段の検査の台本（<スキル>/<道> → 中身）：このスキルの CHECK_SCRIPTS と、決まりが使うほかのスキルの要る物（ticket_rules.USES）。台の写し（CHECK_DIR）・毎回の照らし（trust.check_drift）・印（skill_mark）は全部これ 1 つから"""
    import ticket_rules  # noqa: PLC0415
    want = [(tf_paths.owner(f"scripts/{n}"), tf_paths.ROOTS[tf_paths.owner(f"scripts/{n}")], f"scripts/{n}") for n in CHECK_SCRIPTS]
    want += [(n, tf_paths.ROOTS[n], "scripts/tf_paths.py") for n in sorted({w[0] for w in want})]   # 台の写しでも 6 つのスキルが互いを見つける
    want += [(name, ticket_rules.uses_root(name), f) for name, files in ticket_rules.USES.items() for f in files]
    put: dict[str, bytes] = {}
    for name, root, f in want:
        if not (root / f).is_file():
            raise FlowError(f"切る段の検査に要る {name} の {f} が {root} に無い（決まりが使う）")
        put[f"{name}/{f}"] = (root / f).read_bytes()
    return put


def skill_mark(c) -> str:
    """切る段の検査の台本の印。台の回の結果（「スキル <印>」）が今のスキルで流した物かを見る（スキルを直した後に、直す前の赤を使い回さない・2026-12-05 PM11）。台は本線の CHECK_DIR の写しで流すので、写しがスキルと同じ時だけ手元の印と同じになる"""
    import hashlib  # noqa: PLC0415
    h = hashlib.sha256()
    for k, v in sorted(check_files().items()):
        h.update(k.encode() + b"\0" + hashlib.sha256(v).digest())
    return h.hexdigest()[:16]


def lane_runs(c, runs: list[dict], name: str) -> tuple[list[dict], int]:
    """回の一覧のうち、切る段の検査の PR（cutcheck/<x>・x の版が name の版と同じ）の終わった回を新しい順に。使うのは 1 回目の回だけ（流し直しの回の数も返す）。記録（ci_result）と tf-gate の ⑨（tf_gate.cut_reader）が同じ物で選ぶ"""
    ours = lambda x: (str(x.get("path") or "").endswith("/cutcheck.yml") and x.get("status") == "completed"  # noqa: E731
                      and (n := head_name(check_head, str(x.get("head_branch") or ""))) is not None and lane_base(c, n) == lane_base(c, name))
    got = sorted(filter(ours, runs), key=lambda x: x.get("created_at") or "", reverse=True)
    return [x for x in got if str(x.get("run_attempt")) == "1"], len([x for x in got if str(x.get("run_attempt")) != "1"])


def run_texts(c, repo: str, runs: list[dict], tid: str, memo: dict | None = None):
    """回（新しい順）の artifact から、この葉の結果 cutcheck-<ID>.txt を 1 つずつ（文・回・artifact）。回の artifact の一覧は memo に控える（葉の数だけ読み直さない）"""
    import io  # noqa: PLC0415
    import zipfile  # noqa: PLC0415
    memo, file = {} if memo is None else memo, f"cutcheck-{tid}.txt"
    for run in runs:
        if run["id"] not in memo:
            a = subprocess.run(["gh", "api", f"repos/{repo}/actions/runs/{run['id']}/artifacts?per_page=100"], cwd=c.root, capture_output=True)
            memo[run["id"]] = [x for x in json.loads(a.stdout or b"{}").get("artifacts") or [] if not x.get("expired")] if a.returncode == 0 else []
        for art in memo[run["id"]]:
            try:
                z = zipfile.ZipFile(io.BytesIO(artifact_zip(c, repo, art["id"])))
            except zipfile.BadZipFile as e:
                raise FlowError(f"{tid}：切る段の PR の回 {run['id']} の artifact {art.get('name')} を読めない（{e}）") from e
            if file in z.namelist():
                yield z.read(file).decode("utf-8", "replace"), run, art


def ci_result(c, tid: str, cut: str, blobs: dict) -> tuple[str | None, dict | None, str]:
    """切る段の検査の PR（cutcheck/<x> → c/<版>・係の枝も同じ版）の pull_request の回の結果のうち、この葉に使える物（新しい回から）：1 回目の回（run_attempt 1・流し直しの回は使わない：同じ名前の一番新しい回だけが残り、前の赤を消せるため）で、今のスキルの写しで流した（スキル <印>）物で、今の版（版 <枝> <sha>）か、この葉の持ち物の印（印 <ID> {…}）が今と同じ物。スキルを直したら直す前の結果は使わない（2026-12-05 PM11）。ほかの人のコミットで切る段の枝の先頭が進んでも、この葉の持ち物が同じなら受ける（R-225）。(本文, {"id": <回>/<artifact>}, 名前／訳)"""
    repo, name = "{owner}/{repo}", cut[2:] if cut.startswith("c/") else cut
    r = subprocess.run(["gh", "api", f"repos/{repo}/actions/runs?event=pull_request&per_page=100"], cwd=c.root, capture_output=True)
    if r.returncode != 0:
        return None, None, f"切る段の PR の回の一覧が読めない：{(r.stderr + r.stdout).decode('utf-8', 'replace').strip()[:300]}"
    runs, again = lane_runs(c, json.loads(r.stdout or b"{}").get("workflow_runs") or [], name)
    note = f"（流し直しの回 {again} 個は使わない：1 回目の回だけ・流し直すなら新しいコミットで）" if again else ""
    sha, mine = git(c.root, "rev-parse", cut), f"スキル {skill_mark(c)}"
    seen = old = 0
    for text, run, art in run_texts(c, repo, runs, tid):
        seen += 1
        if not re.search(rf"^{mine}$", text, re.M):
            old += 1
            continue
        m = re.search(rf"^印 {re.escape(tid)} (\{{.*\}})$", text, re.M)
        if f"版 {cut} {sha}" in text or (m and json.loads(m.group(1)) == blobs):
            return text, {"id": f"{run['id']}/{art['id']}"}, f"cutcheck-{tid}"
    if not seen:
        return None, None, f"切る段の検査の PR（{check_head(name)} → c/{lane_base(c, name)}）の回に {tid} の結果が無い（{len(runs)} 回を見た）{note}"
    return None, None, (f"切る段の PR の回の結果が今の版（{cut} {sha[:10]}）の物でも、この葉の持ち物が今と同じ物でもない（{tid} の結果 {seen} 個を見た・" f"うち {old} 個は前のスキルで流した物）{note}")


def artifact_zip(c, repo: str, art: int) -> bytes:
    """artifact の zip（id ごとに中身は変わらない）。一度落とした物は手元に控えて落とし直さない（検査のたびに過去の回の全部を落とし、GitHub の落とす量の上限 503 Egress に当たった・2026-12-09）。一時の 5xx は 3 回まで間を空けて繰り返し、駄目なら赤（R-306）"""
    import time  # noqa: PLC0415
    d = c.root / ".ticket-flow" / "cache" / "artifacts"
    p = d / f"{art}.zip"
    if p.is_file():
        return p.read_bytes()
    for n in range(4):
        r = subprocess.run(["gh", "api", f"repos/{repo}/actions/artifacts/{art}/zip"], cwd=c.root, capture_output=True)
        err = (r.stderr or b"").decode("utf-8", "replace")
        if r.returncode == 0:
            d.mkdir(parents=True, exist_ok=True)
            tmp = p.with_suffix(".part")
            tmp.write_bytes(r.stdout)
            tmp.replace(p)
            return r.stdout
        if not re.search(r"HTTP 5\d\d|Egress", err) or n == 3:
            break
        time.sleep(15 * (n + 1))
    raise FlowError(f"切る段の検査の artifact {art} が落とせない（{err.strip()[:200]}）。一時の物なら少し待って同じ命令を流す")


def red_text(text: str, tid: str) -> str:
    """台の結果の RED <ID> の行から、次の葉の行の前まで（赤の訳を全部・切らない）"""
    out: list[str] = []
    for ln in text.splitlines():
        if out and re.match(r"(OK  |RED |印 |結果 |版 |スキル |注意 — )", ln):
            break
        if out or ln.startswith(f"RED {tid}"):
            out.append(ln)
    return "\n".join(out)


def wait_ci(c, ids: list[str], cut: str) -> None:
    """--check --wait：台に出した後、葉ごとに使える結果が出るまで待ち、OK／RED を手元に出す（直した人がその場で赤を受け取る・待つのはcut.check_wait_min 分まで・2026-12-05 代表）"""
    import time  # noqa: PLC0415
    import cutcheck  # noqa: PLC0415
    limit = time.time() + float((c.cfg.get("cut") or {}).get("check_wait_min", 30)) * 60
    import bundle  # noqa: PLC0415
    left, reds = list(ids), {}
    name = cut[2:] if cut.startswith("c/") else cut
    head, base = check_head(name), f"c/{lane_base(c, name)}"
    while left and time.time() < limit:
        no_conflict(bundle.pr_of(c, head, base), head, base)   # 待つ間に GitHub がぶつかると言えば待たない
        for tid in list(left):
            blobs = cutcheck.cut_blobs(c, tid, cut)[0]
            text, _art, _w = ci_result(c, tid, cut, blobs)
            if text:
                left.remove(tid)
                red = red_text(text, tid)
                print(red or f"OK  {tid}", flush=True)
                if red:
                    reds[tid] = red
        if left:
            time.sleep(float(os.environ.get("TICKET_FLOW_CI_POLL", "20")))
    if left:
        raise FlowError(f"{len(left)} 本の台の結果が {(c.cfg.get('cut') or {}).get('check_wait_min', 30)} 分で出なかった：{', '.join(left)}")
    if reds:
        raise FlowError(f"{len(reds)}/{len(ids)} 本が赤：{', '.join(reds)}。全部直してから同じ命令を流し直す")


def ci_red_of(c, tid: str, cut: str) -> tuple[dict, list[str], dict]:
    """記録（--report）を台の回の結果で書く：今の版（sha）で OK の出力と関門の結果（「結果 <ID> {…}」）が無ければ止める。手元では検査を流し直さない（R-225）。同じ名前の artifact が幾つあっても、新しい順に見て今の版の物を使う（古い版を拾った・K-1442）。記録の checks は手元の記録と同じ形（関門の結果＋台の印）：重い検査の結果が無ければ gate.heavy_missing が止める（始める道と同じ物・K-1499）"""
    import cutcheck  # noqa: PLC0415
    import gate  # noqa: PLC0415
    gate.state_only(c, tid, cut)                     # 台は PM の状態を持たない（固めた版）
    blobs, skipped = cutcheck.cut_blobs(c, tid, cut)
    text, mark, where = ci_result(c, tid, cut, blobs)
    if not text:
        raise FlowError(f"{tid}：{where}。flow.py cut-review {tid} --cut {cut} --check（--wait で結果まで待つ）で切る段の PR に上げ、緑を待って記録し直す")
    if not re.search(rf"^OK  {re.escape(tid)}$", text, re.M):
        raise FlowError(f"{tid}：台の回の結果が赤（または {tid} の行が無い）。赤を直して --check で台に出し直す\n{red_text(text, tid)}".rstrip())
    m = re.search(rf"^結果 {re.escape(tid)} (\{{.*\}})$", text, re.M)
    if not m:
        raise FlowError(f"{tid}：台の回の結果に関門の結果（結果 {tid} {{…}}）が無い（前のスキルで流した台）。--check で台に出し直す")
    print("".join(f"{ln}\n" for ln in text.splitlines() if ln.startswith(f"注意 — {tid} ")), end="")   # 台の検査の知らせ
    checks = {**json.loads(m.group(1)), "ci": f"{where} {mark['id']}"}
    lack = gate.heavy_missing(c, checks)
    if lack:
        raise FlowError(f"{tid}：台の回の結果に、切る段の検査 {', '.join(lack)} の結果が無い（台の設定が手元と違う）。台の設定を合わせて --check で出し直す")
    return blobs, skipped, checks


def blob_line(c, tid: str, cut: str) -> list[str]:
    """赤の結果にも持ち物の印を残す（tf-gate の ⑨ が、同じ中身の新しい赤を古い緑より先に使う・R-338）。印が取れない赤（チケットが無いなど）は印なし"""
    import cutcheck  # noqa: PLC0415
    try:
        return [f"印 {tid} {json.dumps(cutcheck.cut_blobs(c, tid, cut)[0], ensure_ascii=False)}"]
    except FlowError:
        return []


def only_check(c, ids: list[str], cut: str, wait: bool = False, out: str | None = None, pr: bool = False) -> None:
    """記録せずに cut-review と同じ機械の検査だけを流す。赤は全部まとめて出す。手元では流さず切る段の PR に上げる（台がその回で流す・--wait で結果まで待つ）。台の中（GITHUB_ACTIONS）で流す。記録（--report）はその回の結果で書く（道は 1 つ）。pr：台の中の切る段の PR の回（assets/cutcheck.example.yml）：ids が無ければ PR で変えたチケットを組に分けて GITHUB_OUTPUT に groups を書く。out：1 本ずつの結果のファイル（cutcheck-<ID>.txt・回の artifact）をその置き場に書き、GITHUB_OUTPUT に ids（JSON の並び）を書く"""
    if pr:
        if on_ci(c):
            raise FlowError("--pr は台の中（切る段の PR の pull_request の回）だけで流す。手元は --check で切る段の PR に上げる")
        cut, changed = pr_event(c)
        if not ids:
            gs = groups_of(c, changed)
            print(f"切る段の PR で変えたチケット {len(changed)} 本・{len(gs)} 組（容量 {capacity(c)}）")
            with open(os.environ.get("GITHUB_OUTPUT") or os.devnull, "a", encoding="utf-8") as f:
                f.write(f"groups={json.dumps(gs)}\n")
            return None
    elif on_ci(c):
        send_pr(c, ids, cut)
        return wait_ci(c, ids, cut) if wait else None
    head = [f"版 {cut} {git(c.root, 'rev-parse', cut)}",   # 台の回の出力に残し、記録が同じ版かを見る（ci_red_of）
            f"スキル {skill_mark(c)}"]                     # 流した検査の台本の写しの印（ci_result が今のスキルの物だけを使う）
    print("\n".join(head))
    reds: dict = {}
    for tid in ids:
        told = io.StringIO()
        try:
            with contextlib.redirect_stdout(told):          # 検査の知らせ（注意 — …）も回の結果に残し、記録の時に手元に出す
                blobs, _sk, res = red_of(c, tid, cut)
            lines = [f"OK  {tid}",
                     f"印 {tid} {json.dumps(blobs, ensure_ascii=False)}",   # この葉の持ち物の印（先頭が進んでも同じ物なら記録に使える・ci_result）
                     f"結果 {tid} {json.dumps(res, ensure_ascii=False)}"]   # 台の回の記録（ci_red_of）が手元の記録と同じ checks を書く
        except FlowError as e:
            reds[tid] = str(e)
            lines = [f"RED {tid}: {e}", *blob_line(c, tid, cut)]
        print(told.getvalue(), end="")
        lines += [ln for ln in told.getvalue().splitlines() if ln.startswith(f"注意 — {tid} ")]
        print("\n".join(lines))
        if out:
            pathlib.Path(out).mkdir(parents=True, exist_ok=True)
            (pathlib.Path(out) / f"cutcheck-{tid}.txt").write_text("\n".join(head + lines) + "\n", encoding="utf-8")
    if out and os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"ids={json.dumps(ids)}\n")
    if reds:
        raise FlowError(f"{len(reds)}/{len(ids)} 本が赤：{', '.join(reds)}。全部直してから同じ命令を流し直す")
