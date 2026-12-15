#!/usr/bin/env python3
"""本物の置き場への上げ（references/design.md「本物の置き場」・R-322〜R-324）。bundle.py の close() が呼ぶ。本線の前（版の PR が緑）：r/<版> の sha を本物の置き場（bundle.release_remote・none なら CI の置き場）の staging の枝に上げ（書き手 staging_author の空のコミット）、
staging_deploy を流し、staging の試験（bundle.staging）を本物の置き場（release_repo）の staging_ref で起こして読む。本線の後：本線を早送りで上げるだけ。"""
from __future__ import annotations

import json
import os
import pathlib
import re
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）
from common import Ctx, FlowError, git, is_ancestor  # noqa: E402

AUTHOR = re.compile(r"^([^<>]+?) <([^<>\s@]+@[^<>\s]+)>$")


def conf(cfg: dict) -> dict:
    b = cfg.get("bundle") or {}
    k = {x: "" if str(b.get(y) or "").strip().lower() in ("", "none") else str(b[y]).strip() for x, y in
         (("own", "release_remote"), ("repo", "release_repo"), ("branch", "staging_branch"), ("author", "staging_author"), ("deploy", "staging_deploy"), ("wf", "staging"), ("ref", "staging_ref"), ("on", "staging_on"))}
    return {**k, "remote": k["own"] or cfg.get("remote") or "", "main": cfg.get("remote_mainline") or cfg.get("mainline") or "main"}


def config_problems(cfg: dict, root: pathlib.Path) -> list[str]:
    """設定の形（setup.py check）。上げ先が分からない・形が違えば赤"""
    b, k, probs = cfg.get("bundle") or {}, conf(cfg), []
    if "staging_branch" not in b:   # 本線に入れた版を staging に配る枝（本線の上げ先と違えば黙って配りが漏れる）
        probs.append("設定 bundle.staging_branch（staging が配る元の remote の枝。版の PR が緑になったら r/<版> をそこに上げて配る）が無い。staging を配らないなら none")
    if b.get("release_remote") is None:
        return probs + ["設定 bundle.release_remote（本物の置き場＝本番・staging を配る置き場の git の remote 名）が無い。CI の置き場がそのまま本物なら none"]
    url = git(root, "remote", "get-url", k["own"], check=False) if k["own"] else ""
    m = re.search(r"github\.com[:/](.+?)(?:\.git)?$", url)
    probs += [f"設定 bundle.release_remote の remote {k['own']} が無い（git remote add {k['own']} <本物の置き場の URL>）"] if k["own"] and not url else []
    probs += [f"設定 bundle.release_repo（本物の置き場の owner/name・staging の試験を gh -R で起こす所）が無い（remote {k['own']}）"] if url and not k["repo"] else []
    probs += [f"設定 bundle.release_repo（{k['repo']}）が remote {k['own']} の置き場 {m.group(1)} と違う"] if m and k["repo"] and m.group(1) != k["repo"] else []
    probs += [f"設定 bundle.release_repo（{k['repo']}）は owner/name の形"] if k["repo"] and not re.fullmatch(r"[\w.-]+/[\w.-]+", k["repo"]) else []
    probs += [f"設定 bundle.staging_author（{k['author']}）は \"名前 <メール>\" の形"] if k["author"] and not AUTHOR.fullmatch(k["author"]) else []
    probs += [f"設定 bundle.staging_ref（staging の試験を起こす枝・{{version}} を使える）が無い（bundle.staging {k['wf']}）"] if k["wf"] and not k["ref"] else []
    return probs + [f"設定 bundle.staging_{x} があるのに bundle.staging_branch が none（置く所・配る物が無い）" for x in ("author", "deploy") if k[x] and not k["branch"]]


def remote_tip(c: Ctx, rm: str, branch: str) -> str:
    """置き場の今の先頭を手元の refs/tf/release/<remote>/<枝> に取り寄せて返す（無ければ空）"""
    if not git(c.root, "ls-remote", rm, f"refs/heads/{branch}"):
        return ""
    git(c.root, "fetch", "-q", rm, f"+refs/heads/{branch}:refs/tf/release/{rm}/{branch}")
    return git(c.root, "rev-parse", f"refs/tf/release/{rm}/{branch}")


def push(c: Ctx, rm: str, sha: str, branch: str, lease: str = "") -> None:
    r = subprocess.run(["git", "-C", str(c.root), "push", "-q", *([f"--force-with-lease=refs/heads/{branch}:{lease}"] if lease else []), rm, f"{sha}:refs/heads/{branch}"],
                       capture_output=True, text=True)
    if r.returncode:
        raise FlowError(f"{rm} の {branch} に {sha[:12]} を上げられない：{(r.stderr or r.stdout).strip()[-400:]}")
    print(f"{rm} の {branch} を {sha[:12]} に上げた", flush=True)


def push_main(c: Ctx, k: dict, sha: str) -> None:
    """本物の置き場の本線を sha へ（早送りだけ・強制で上げない）。CI の置き場がそのまま本物なら GitHub が PR で入れた"""
    tip = remote_tip(c, k["remote"], k["main"]) if k["own"] else sha
    if tip and tip != sha and not is_ancestor(c.root, tip, sha):
        raise FlowError(f"本物の置き場（{k['remote']}）の本線 {k['main']}（{tip[:12]}）が CI の置き場の本線（{sha[:12]}）の祖先でない。本物の置き場に CI を通っていない変更がある：決める人に出す（強制で上げない）")
    if tip != sha:
        push(c, k["remote"], sha, k["main"])


def author_commit(c: Ctx, k: dict, sha: str, tip: str) -> str:
    """staging の枝の先に置く書き手 staging_author の空のコミット（木と親は sha・無料の Vercel は持ち主の書いたコミットだけ配る）。先が既にその形なら使い回す"""
    if tip and git(c.root, "log", "-1", "--format=%P|%an <%ae>", tip) == f"{sha}|{k['author']}" and git(c.root, "rev-parse", f"{tip}^{{tree}}") == git(c.root, "rev-parse", f"{sha}^{{tree}}"):
        return tip
    name, mail = AUTHOR.fullmatch(k["author"]).groups()
    env = {**os.environ, "GIT_AUTHOR_NAME": name, "GIT_AUTHOR_EMAIL": mail, "GIT_COMMITTER_NAME": name, "GIT_COMMITTER_EMAIL": mail}
    return subprocess.run(["git", "-C", str(c.root), "commit-tree", f"{sha}^{{tree}}", "-p", sha, "-m", f"chore: staging に {sha[:12]} を配る"],
                          env=env, capture_output=True, text=True, check=True).stdout.strip()


def push_staging(c: Ctx, k: dict, v: str, sha: str) -> str:
    """staging の枝を sha（書き手があればその空のコミット）へ。前の先の木が CI の本線か r/<版> のどれかの木でなければ赤（道具の枝に置かれた人の変更を上書きしない）"""
    tip = remote_tip(c, k["remote"], k["branch"])
    want = author_commit(c, k, sha, tip) if k["author"] else sha
    known = set(git(c.root, "log", "-n", "500", "--format=%T", f"refs/remotes/{c.cfg['remote']}/{k['main']}", f"refs/heads/r/{v}", check=False).split())
    if tip and tip != want and git(c.root, "rev-parse", f"{tip}^{{tree}}") not in known:
        raise FlowError(f"staging の枝 {k['branch']}（{k['remote']}）の先 {tip[:12]} に本線にも r/{v} にも無い変更がある。道具の枝を上書きしない：その変更を本線に入れるか枝から外すかを決める人に出す")
    if tip != want:
        push(c, k["remote"], want, k["branch"], lease=tip if tip and not is_ancestor(c.root, tip, want) else "")   # 前の版の先は外す（置き場が動いていれば止まる）
    return want


def deploy(c: Ctx, k: dict, v: str, tip: str) -> None:
    """配る命令（staging_deploy・環境 TF_SHA と TF_BRANCH）を staging の枝の先ごとに 1 回。0 以外は赤（飲み込まない・次の run が同じ先で流し直す）"""
    mark = c.root / ".ticket-flow" / "out" / "bundles" / f"{v}-full" / f"deployed-{tip[:12]}.json"
    if mark.is_file():
        return
    r = subprocess.run(k["deploy"], shell=True, cwd=c.root, env={**os.environ, "TF_SHA": tip, "TF_BRANCH": k["branch"]}, capture_output=True, text=True)
    if r.returncode:
        raise FlowError(f"配る命令（bundle.staging_deploy：{k['deploy']}）が {r.returncode} で落ちた（{tip[:12]}）：{(r.stdout + r.stderr).strip()[-600:]}")
    mark.parent.mkdir(parents=True, exist_ok=True) or mark.write_text(json.dumps({"sha": tip, "branch": k["branch"]}) + "\n", encoding="utf-8") or print(f"staging に {tip[:12]} を配った", flush=True)


def verdict(run: dict, jobs: list[dict]) -> tuple[bool, str] | None:
    """staging の回の結果（終わっていなければ None）。飛ばされた・取り消された回と組・組の無い回は緑にしない"""
    if run.get("status") != "completed":
        return None
    if run.get("conclusion") != "success":
        return False, f"回が {run.get('conclusion') or '結果無し'}"
    bad = [f"{j.get('name') or '?'} が {j.get('conclusion') or j.get('status') or '?'}" for j in jobs if j.get("conclusion") != "success"]
    return (False, "組 " + "・".join(bad)) if bad else (True, "") if jobs else (False, "組が無い（流れた組の無い回を緑にしない）")


def staging(c: Ctx, k: dict, v: str) -> dict | None:
    """staging の試験を本物の置き場の staging_ref の先で 1 回起こして読む（{"ok", "url", "why"}・終わっていなければ None）。赤は PM を呼ぶ"""
    import pmcall  # noqa: PLC0415
    from ci import gh  # noqa: PLC0415
    (repo, rm), ref = __import__("stageplan").where(c, k), k["ref"].format(version=v)   # 起こして読む置き場（設定 bundle.staging_on・R-368）
    head = remote_tip(c, rm, ref)

    def runs() -> list[dict]:
        out = gh("run", "list", *repo, "--workflow", k["wf"], "--commit", head, "--json", "databaseId,url,status,conclusion,headSha", "--limit", "20", check=False)
        return [x for x in json.loads(out.stdout or "[]") if x.get("headSha") == head] if out.returncode == 0 else []
    if not head:
        raise FlowError(f"staging の試験を起こす枝 {ref}（bundle.staging_ref）が {rm} に無い")
    if not (got := runs()) and not __import__("stageplan").before_run(c, k, v, head):   # 流す前に分かる赤（組分け・要る名前）なら起こさない（R-366）
        gh("workflow", "run", k["wf"], *repo, "--ref", ref)
    last = (got or runs() or [{}])[0]
    vd = __import__("stagejudge").refine(c, v, last, verdict(last, (json.loads(gh("run", "view", str(last["databaseId"]), *repo, "--json", "jobs").stdout or "{}").get("jobs") or []) if last.get("status") == "completed" else []), repo)   # 行ごとの紙を重ねる（R-367）
    if vd and not vd[0]:
        pmcall.raise_call(c, "staging", v, why := f"版 {v}（{head[:12]}）の staging の試験が赤：{vd[1]}（{last.get('url', '')}）。原因の束を start からやり直す")
        print(why, flush=True)
    return None if vd is None else {"ok": vd[0], "why": vd[1], "url": last.get("url", "")}


def before_main(c: Ctx, v: str, sha: str) -> dict | None:
    """本線の前（版の PR が緑）：r/<版> の sha を staging の枝に置いて配り、staging の試験を読む。試験が終わっていなければ None・staging を使わないなら {}"""
    k = conf(c.cfg)
    if k["branch"] and (tip := push_staging(c, k, v, sha)) and k["deploy"]:
        deploy(c, k, v, tip)
    return staging(c, k, v) if k["wf"] else {}


def after_main(c: Ctx, v: str, sha: str) -> bool:
    """本線に入った版を本物の置き場の本線に早送りで上げる"""
    return push_main(c, conf(c.cfg), sha) or True
