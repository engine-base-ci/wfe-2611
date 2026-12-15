#!/usr/bin/env python3
"""CI の回を出して記録で判定する部品（references/design.md の §4・軸 A2・A4）。チケットごとの CI は流さない。

  ci.py trial            作った CI の形を、本線に入れる前にお試しのチケット 1 本で確かめる（trial.py）

束の CI と版の全部の CI は PR で GitHub が流して決める（tf-gate・scripts/tf_gate.py が照らす）。ここは gh の呼び方と画面の行。
JUnit XML を 1 つの artifact（設定 ci.artifact）で出す（references/ci-contract.md）。
"""
from __future__ import annotations

import argparse
import os
import pathlib
import re
import shutil
import subprocess
import sys
import time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）
from common import Ctx, FlowError  # noqa: E402
from tf_gate import judge  # noqa: E402,F401  trial.py が使う（照らしは tf_gate の 1 つ）


# 一時の失敗（問い合わせの上限・GitHub の 5xx・網の揺れ）。これで止めると、台が何時間も空いた
# （2026-11-22：同時 24 本の CI の聞き直しで 1 時間 5000 回の上限に当たり、25 本が止まったまま）
_TRANSIENT = ("rate limit", "abuse detection", "HTTP 500", "HTTP 502", "HTTP 503", "HTTP 504", "i/o timeout", "context deadline exceeded", "connection reset",
              "TLS handshake timeout", "could not resolve host")


def _rate_reset_wait() -> float:
    """問い合わせの上限が解けるまでの秒（分からなければ 60 秒）"""
    r = subprocess.run(["gh", "api", "rate_limit", "--jq", ".resources.core | [.remaining, .reset] | @tsv"], capture_output=True, text=True)
    try:
        remaining, reset = (int(x) for x in r.stdout.split())
        return 5.0 if remaining > 0 else max(reset - time.time(), 0) + 5
    except ValueError:
        return 60.0


def gh(*args: str, check: bool = True) -> subprocess.CompletedProcess:
    """gh を呼ぶ（本線の置き場）。一時の失敗は待って同じ呼び出しを繰り返す（上限なら解ける時刻まで・ほかは 15 秒から倍に）。1 回の呼び出しで待つのは合わせて 20 分まで。超えたら赤で止める（呼ぶ側の繰り返しと重なって bundle.py run が 2 時間止まった・2026-12-09・R-306）"""
    give_up, backoff = time.time() + float(os.environ.get("TICKET_FLOW_GH_GIVE_UP_MIN") or 20) * 60, 15.0
    while True:
        r = subprocess.run(["gh", *args], capture_output=True, text=True, encoding="utf-8", errors="replace")
        err = (r.stderr or "") + ("" if r.returncode == 0 else r.stdout or "")
        if r.returncode == 0 or not any(k.lower() in err.lower() for k in _TRANSIENT) or time.time() > give_up:
            break
        wait = _rate_reset_wait() if "rate limit" in err.lower() or "abuse" in err.lower() else backoff
        backoff = min(backoff * 2, 300.0)
        print(f"GitHub が一時の失敗を返した（{err.strip()[:120]}）。{int(wait)} 秒待って同じ問い合わせを繰り返す", file=sys.stderr, flush=True)
        time.sleep(min(wait, max(give_up - time.time(), 1)))
    if r.returncode != 0 and time.time() > give_up:
        raise FlowError(f"gh {' '.join(args[:3])}：GitHub の一時の失敗が 20 分続いた（{err.strip()[:200]}）。止める。GitHub の様子を見てから同じ命令を流す")
    if check and r.returncode != 0:
        raise FlowError(f"gh {' '.join(args[:3])}：{(r.stderr or r.stdout).strip()[:400]}")
    return r


def web_rows(c: Ctx, t: dict, sha: str) -> list[str]:
    """葉の画面の行（画面・ブラウザの試験・見た目の突き合わせ）：行 ID が ci.web_rows に当たる行と、画面の試験のファイル（ci.web_tests）に名前が出てくる行（starting.has_screen と同じ物差し）"""
    ci = c.cfg.get("ci") or {}
    rx = re.compile(ci.get("web_rows") or r"-UI-")
    out = {r for r in t.get("rows") or [] if rx.search(r)}
    for f in [f for f in t.get("tests") or [] if ci.get("web_tests") and re.search(ci["web_tests"], f)]:
        body = subprocess.run(["git", "-C", str(c.root), "show", f"{sha}:{f}"], capture_output=True, text=True, errors="replace").stdout
        out |= {r for r in t.get("rows") or [] if r in body or r.replace("-", "_") in body}
    return sorted(out)


def scan_range(c: Ctx, tip: str, base: str) -> list[str]:
    """上げる前の秘密の検査で読むコミットの範囲（git log の引数）：GitHub にまだ無いコミットだけ（<tip> --not --remotes=<remote>）。手元の本線の枝の古さに左右されない（TF-40：手元の main が 4030 コミット遅れて全部の履歴を読み、昔の 65 件で止まった）。GitHub の写し（refs/remotes/<remote>/）が無い時だけ refs/heads/<base>..<tip>"""
    rm = c.cfg["remote"]
    has_copy = subprocess.run(["git", "-C", str(c.root), "for-each-ref", "--count=1", "--format=%(refname)", f"refs/remotes/{rm}/"],
                              capture_output=True, text=True).stdout.strip()
    return [tip, "--not", f"--remotes={rm}"] if has_copy else [f"refs/heads/{base}..{tip}"]


def secret_scan(c: Ctx, tip: str, base: str) -> None:
    """上げる前に、GitHub にまだ無いコミット（scan_range）の秘密を探す（gitleaks があれば）。見つかったら上げない"""
    if not shutil.which("gitleaks"):
        print("注意：gitleaks が無いので、上げる前の秘密の検査を飛ばした（setup.py check が知らせる）")
        return
    r = subprocess.run(["gitleaks", "git", "--no-banner", "--redact", "--log-opts", " ".join(scan_range(c, tip, base)), str(c.root)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise FlowError(f"上げる前の秘密の検査で見つかった（gitleaks）。上げない：{(r.stdout + r.stderr)[-400:]}")


def main() -> int:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("trial")   # 作った CI の形を、本線に入れる前にお試しのチケット 1 本で確かめる（trial.py）
    a = ap.parse_args()
    try:
        from trial import run_trial  # noqa: PLC0415
        return run_trial(Ctx("."))
    except FlowError as e:
        print(f"止めた — {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
