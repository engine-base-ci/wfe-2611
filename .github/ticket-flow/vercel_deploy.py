#!/usr/bin/env python3
"""staging に配る（ticket-flow の bundle.staging_deploy が本線の後に流す・環境 TF_SHA と TF_BRANCH）。

  TF_SHA=<staging の枝の先 40 字> TF_BRANCH=<staging の枝> python3 scripts/ci/vercel_deploy.py

Vercel のチーム engine-bases-projects に、kaname-api → kaname-web の順で POST /v13/deployments
（gitSource：github・org engine-base・repo Kaname・ref=$TF_BRANCH・sha=$TF_SHA・target production）を出し、READY まで待つ。
ERROR・BLOCKED・CANCELED・待ちの上限は exit 1（次の束の run が同じ先で流し直す）。

鍵は Vercel の CLI の auth.json（vercel login が書く）から読むだけ。出さない・書かない・引数や URL に入れない。
無料の Vercel（Hobby）は書き手が持ち主のコミットだけ配る：その空のコミットは ticket-flow の bundle.staging_author が置く。
"""
from __future__ import annotations

import json
import os
import pathlib
import re
import sys
import time
import urllib.error
import urllib.request

API = "https://api.vercel.com"
TEAM = "engine-bases-projects"
PROJECTS = ("kaname-api", "kaname-web")          # この順で配る（web は api を呼ぶ）
GIT = {"type": "github", "org": "engine-base", "repo": "Kaname"}
BAD = {"ERROR", "BLOCKED", "CANCELED"}
WAIT_S = int(os.environ.get("VERCEL_DEPLOY_WAIT_S", "1800"))
POLL_S = 10


class DeployError(Exception):
    pass


def auth_file() -> pathlib.Path:
    home = pathlib.Path.home()
    for p in (home / "Library" / "Application Support" / "com.vercel.cli" / "auth.json",   # macOS
              home / ".local" / "share" / "com.vercel.cli" / "auth.json"):               # Linux
        if p.is_file():
            return p
    raise DeployError("Vercel の CLI の auth.json が無い（vercel login を流す）")


def token() -> str:
    try:
        d = json.loads(auth_file().read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise DeployError(f"Vercel の auth.json が読めない：{type(e).__name__}") from None
    tok, exp = d.get("token"), d.get("expiresAt")
    if not isinstance(tok, str) or not tok:
        raise DeployError("Vercel の auth.json に鍵が無い（vercel login を流す）")
    if isinstance(exp, (int, float)) and exp / (1000 if exp > 1e12 else 1) < time.time():
        raise DeployError("Vercel の鍵の期限が切れている（vercel login か vercel whoami で入れ直す）")
    return tok


def call(method: str, path: str, tok: str, body: dict | None = None) -> dict:
    req = urllib.request.Request(f"{API}{path}{'&' if '?' in path else '?'}slug={TEAM}", method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": f"Bearer {tok}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            msg = (json.loads(e.read() or b"{}").get("error") or {}).get("message") or ""
        except ValueError:
            msg = ""
        raise DeployError(f"Vercel の API {method} {path.split('?')[0]} が {e.code}：{msg[:300]}") from None
    except urllib.error.URLError as e:
        raise DeployError(f"Vercel の API に届かない：{e.reason}") from None


def deploy(project: str, sha: str, branch: str, tok: str) -> str:
    d = call("POST", "/v13/deployments", tok, {"name": project, "project": project, "target": "production",
                                                "gitSource": {**GIT, "ref": branch, "sha": sha}})
    dep = d.get("id")
    if not dep:
        raise DeployError(f"{project}：配りの番号が返らない")
    print(f"{project}：配り {dep} を出した（{sha[:12]}・{branch}）", flush=True)
    end = time.time() + WAIT_S
    while True:
        st = call("GET", f"/v13/deployments/{dep}", tok)
        state = st.get("readyState") or st.get("status") or ""
        if state == "READY":
            print(f"{project}：READY（{st.get('url') or dep}）", flush=True)
            return dep
        if state in BAD:
            raise DeployError(f"{project}：配り {dep} が {state}（{(st.get('errorMessage') or st.get('readySubstate') or '')[:300]}）")
        if time.time() > end:
            raise DeployError(f"{project}：配り {dep} が {WAIT_S} 秒で READY にならない（今 {state or '不明'}）")
        time.sleep(POLL_S)


def main() -> int:
    sha, branch = os.environ.get("TF_SHA", ""), os.environ.get("TF_BRANCH", "")
    try:
        if not re.fullmatch(r"[0-9a-f]{40}", sha):
            raise DeployError(f"TF_SHA が 40 字の sha でない：{sha[:50]!r}")
        if not re.fullmatch(r"[A-Za-z0-9._/-]{1,200}", branch) or ".." in branch or branch.startswith("-"):
            raise DeployError(f"TF_BRANCH が枝の名前の形でない：{branch[:50]!r}")
        tok = token()
        for p in PROJECTS:
            deploy(p, sha, branch, tok)
    except DeployError as e:
        print(f"止めた — {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
