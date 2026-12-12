#!/usr/bin/env python3
"""束の形のコミットと GitHub が作る PR の合わせのコミットを、機械で見分ける（v1.0.5 の版の回の赤・名義・番号・順の 3 つの検査が使う）。

束の形（ticket-flow の束・commit.pattern の {id} が束の番号）：
  - 件名の頭が束の番号（「v1.0.5-2 chore: 実装済み」）で、その束が版の束の並び 11_tickets/bundles/<版>.yaml に在る
  - 取り込みのコミット（親 2 つ）で、件名が「Merge [remote-tracking ]branch '<枝>' into b/<束の番号>」（作る人が r/<版> を束の枝に取り込んだ）
  束の形のコミットのチケットは、束の並びに書いた束のチケット全部（件名の番号でなく）。並びに無い束の番号は束の形と見ない（黙って通さない）。
GitHub が作る PR の合わせのコミット（committer が GitHub <noreply@github.com> のときだけ）：
  - 親 2 つで件名が「Merge pull request #<数> from <枝>」（合わせのコミット）
  - 親 1 つで件名の末が「 (#<数>)」か、件名が束の形（束の PR を tf-gate の件名でまとめて合わせた squash のコミット・「v1.0.5-3 feat: 束 10 本（…）」）
  GitHub の画面で手で書いたコミット（件名に PR の番号が無い）は当たらない（K-206 の「画面で作ったコミットは赤」を残す）。
束の並びは版（rev）の木から読む（作業場所は見ない）。読めない並びは誤り（BundleListError）で、検査はそれを赤にする。
"""
from __future__ import annotations

import json
import re
import subprocess

BUNDLES_DIR = "11_tickets/bundles"
BUNDLE_HEAD = re.compile(r"^(v\d+\.\d+\.\d+(?:\.\d+)?-\d+)\s")   # 版は v1.0.6 のほか枝番 v1.0.5.1（設定 fix.stage_rx と同じ形・answer=8240dcaad861）
INTO_BUNDLE = re.compile(r"^Merge (?:remote-tracking )?branch '[^']+' into b/(v\d+\.\d+\.\d+(?:\.\d+)?-\d+)$")
# GitHub が作る親 2 つの合わせ：PR の合わせ・PR の「Update branch」（本線を取り込む）・PR の回で試しに作る合わせ（refs/pull/<数>/merge）
PR_MERGE = re.compile(r"^Merge (?:pull request #\d+ from \S+|branch '[^']+' into \S+|[0-9a-f]{40} into [0-9a-f]{40})$")
PR_SQUASH = re.compile(r" \(#\d+\)$")
GITHUB_COMMITTER = ("GitHub", "noreply@github.com")


class BundleListError(RuntimeError):
    """束の並びが読めない（JSON でも YAML でもない・形が違う）"""


def _git(root: str, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(["git", "-c", "core.quotePath=false", *args], cwd=root, capture_output=True, text=True, errors="replace")


def _parse(text: str, where: str) -> dict:
    try:
        return json.loads(text)
    except ValueError:
        pass
    try:
        import yaml  # noqa: PLC0415  JSON で書いていない並びだけ（PyYAML が無ければ読めない＝誤り）
        return yaml.safe_load(text)
    except Exception as e:  # noqa: BLE001  yaml が無い・読めない
        raise BundleListError(f"束の並び {where} が読めない（JSON でも YAML でもない：{type(e).__name__}）") from e


def bundles_at(root: str, rev: str = "HEAD") -> dict[str, tuple[str, ...]]:
    """rev の木の 11_tickets/bundles/*.yaml の {束の番号: (チケット, …)}。並びの置き場が無ければ空。読めない並びは BundleListError"""
    ls = _git(root, "ls-tree", "--name-only", f"{rev}:{BUNDLES_DIR}")
    if ls.returncode != 0:
        return {}
    out: dict[str, tuple[str, ...]] = {}
    for name in sorted(n for n in ls.stdout.splitlines() if n.endswith((".yaml", ".yml", ".json"))):
        where = f"{rev[:10]}:{BUNDLES_DIR}/{name}"
        r = _git(root, "show", f"{rev}:{BUNDLES_DIR}/{name}")
        if r.returncode != 0:
            raise BundleListError(f"束の並び {where} が読めない（git show）")
        d = _parse(r.stdout, where)
        rows = d.get("bundles") if isinstance(d, dict) else None
        if not isinstance(rows, list):
            raise BundleListError(f"束の並び {where} に bundles の並びが無い")
        for b in rows:
            bid, ts = (b.get("id"), b.get("tickets")) if isinstance(b, dict) else (None, None)
            if not (isinstance(bid, str) and isinstance(ts, list) and ts and all(isinstance(t, str) for t in ts)):
                raise BundleListError(f"束の並び {where} の束の形が違う（id と tickets の並びが要る）：{str(b)[:80]}")
            out[bid] = tuple(ts)
    return out


def bundle_of(subject: str, n_parents: int, bundles: dict[str, tuple[str, ...]]) -> str | None:
    """束の形のコミットなら束の番号（並びに在る物だけ）。違えば None"""
    m = INTO_BUNDLE.match(subject) if n_parents >= 2 else None
    m = m or BUNDLE_HEAD.match(subject + " ")
    return m.group(1) if m and m.group(1) in bundles else None


def github_pr_merge(committer_name: str, committer_email: str, n_parents: int, subject: str,
                    bundles: dict[str, tuple[str, ...]] | None = None) -> bool:
    """GitHub が PR を合わせて作ったコミット（合わせのコミットか squash）か。bundles を渡すと束の形の件名の squash も当たる"""
    if (committer_name, committer_email.lower()) != GITHUB_COMMITTER:
        return False
    if n_parents >= 2:
        return bool(PR_MERGE.match(subject))
    return n_parents == 1 and (bool(PR_SQUASH.search(subject)) or bundle_of(subject, 1, bundles or {}) is not None)
