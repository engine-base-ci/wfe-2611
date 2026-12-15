#!/usr/bin/env python3
"""コミットの名義（author のメール）が、配る側のチームの物でなければ赤（K-206）。

  python3 scripts/ci/author_gate.py --base-ref <比べる元> [--config <設定>]

見るのは `git log <比べる元>..HEAD` の全部（取り込みのコミットも、取り込みで入ってきた側も）の author のメールだけ。
名義の名前は見ない。`.mailmap` は効かせない（コミットに書いてある名義そのもの）。
committer は、GitHub が PR を合わせて作ったコミットを見分けるためだけに読む（bundle_commits.github_pr_merge：committer が
GitHub <noreply@github.com> で、親 2 つの「Merge pull request #<数> from …」か、親 1 つの件名の末「 (#<数>)」か件名が HEAD の束の並びに在る束の形）。そのコミットの author は
合わせのボタンを押した人の GitHub の名義で、手元の git の名義ではないので見ない（v1.0.5 の版の回で r/<版> の合わせ 48 本が赤になった）。
GitHub の画面で手で書いたコミット（件名に PR の番号が無い）は今までどおり見る。
最後の「@」の後ろ全部が、設定（既定は台本の隣の author_gate.json）の allowed_domains のどれかと同じなら合う
（大文字小文字は同じと見る。似せたドメイン・下の階のドメイン・「@」の無い名義は合わない）。

出力には、メールの「@」の前と名義の名前を出さない（CI の記録に残る）。
どの赤も、訳を出して終わりの値 1 で返す（Traceback で落とさない）。git は今いるフォルダで読む。
"""
from __future__ import annotations

import argparse
import json
import os
import pathlib
import re
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import bundle_commits  # noqa: E402

HERE = pathlib.Path(__file__).resolve().parent
CONFIG_NAME = "author_gate.json"
DOMAIN_SHOWN_MAX = 80                       # 出すドメインはここで切る
UNSAFE_IN_DOMAIN = re.compile(r"[^A-Za-z0-9.-]")   # 出すときに「?」に替える文字（制御の文字・GitHub Actions の命令の形を出さない）
SHORT_SHA = 7
# push 済みで書き換えられないコミット（理由の無い例外は足さない・ticket_commit_gate.py の EXEMPT と同じ扱い）
EXEMPT = {
    "829adb3d97": "v1.0.5.2 の PM15・r/v1.0.5.2 に入った切る段の PR（#126・#129・#131）の squash。bundle.py plan --write の自動の合わせが件名に (#数) とチケットの番号を付けず、名義が PR を出した人になった。push 済みで書き換えられない（スキル側で直す・2026-12-14 PM15 の決め）",
    "430f2fe8d5": "v1.0.5.2 の PM15・r/v1.0.5.2 に入った切る段の PR（#126・#129・#131）の squash。bundle.py plan --write の自動の合わせが件名に (#数) とチケットの番号を付けず、名義が PR を出した人になった。push 済みで書き換えられない（スキル側で直す・2026-12-14 PM15 の決め）",
    "2d51370616": "v1.0.5.2 の PM15・r/v1.0.5.2 に入った切る段の PR（#126・#129・#131）の squash。bundle.py plan --write の自動の合わせが件名に (#数) とチケットの番号を付けず、名義が PR を出した人になった。push 済みで書き換えられない（スキル側で直す・2026-12-14 PM15 の決め）",
    "07d2f9a247": "v1.0.5.2 の PM15・r/v1.0.5.2 に入った切る段の PR（#143・#146）の squash。bundle.py plan --write の自動の合わせが件名に (#数) とチケットの番号を付けず、名義が PR を出した人になった。push 済みで書き換えられない（スキル側で直す・2026-12-15 PM15 の決め）",
    "32feffd907": "v1.0.5.2 の PM15・r/v1.0.5.2 に入った切る段の PR（#143・#146）の squash。bundle.py plan --write の自動の合わせが件名に (#数) とチケットの番号を付けず、名義が PR を出した人になった。push 済みで書き換えられない（スキル側で直す・2026-12-15 PM15 の決め）",
    "768257736f": "v1.0.5.1 の PM15・r/v1.0.5.1 に push 済み。PR #87 を持ち主が画面で合わせ、committer が GitHub でない squash になった（2026-12-13 PM15 の決め）",
    "26615a4036": "v1.0.5.1 の PM15・r/v1.0.5.1 に push 済み。bundle.py plan --write の自動の合わせが件名に (#数) を付けなかった（スキル側で直す・2026-12-13 PM15 の決め）",
}


class GateError(Exception):
    """赤にする訳（1 行）"""


def load_domains(path: pathlib.Path) -> frozenset[str]:
    """設定のドメインの並びを小文字の集まりで返す。無い・壊れている・住所そのものが書いてあるなら GateError"""
    problem = f"設定 {CONFIG_NAME} が無い・読めない・形が違う（allowed_domains はドメインの並び。住所そのものは書かない）"
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        raise GateError(problem) from e
    domains = data.get("allowed_domains") if isinstance(data, dict) else None
    if not isinstance(domains, list) or not domains:
        raise GateError(problem)
    if not all(isinstance(d, str) and d.strip() and "@" not in d for d in domains):
        raise GateError(problem)
    return frozenset(d.strip().lower() for d in domains)


def run_git(*args: str) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(["git", *args], capture_output=True, text=True, errors="replace")
    except OSError as e:
        raise GateError(f"git が流せない（{type(e).__name__}）") from e


def github_pr_merge_head() -> bool:
    """PR の回（GITHUB_EVENT_NAME が pull_request*）で、HEAD が GitHub の作る合わせのコミット（GITHUB_SHA・親が 2 つ）か"""
    if not os.environ.get("GITHUB_EVENT_NAME", "").startswith("pull_request"):
        return False
    head = run_git("rev-parse", "HEAD").stdout.strip()
    return bool(head) and head == os.environ.get("GITHUB_SHA", "") and run_git("rev-parse", "-q", "--verify", "HEAD^2").returncode == 0


def authors_since(base_ref: str) -> tuple[list[tuple[str, str]], int]:
    """比べる元より後ろのコミットの（短い番号, author のメール）と、見ない GitHub の PR の合わせの数。比べる元が読めなければ GateError"""
    if not base_ref or base_ref.startswith("-"):
        raise GateError("比べる元が空か、参照の形でない（--base-ref に本線との分かれ目を渡す）")
    if run_git("rev-parse", "--verify", "-q", f"{base_ref}^{{commit}}").returncode != 0:
        raise GateError("比べる元が読めない（無い参照・無いコミット）")
    tip = ["HEAD^@"] if github_pr_merge_head() else ["HEAD"]   # PR の回の HEAD は GitHub が作る合わせのコミット：誰も積んでいないので見ない（親は見る）
    r = run_git("log", "--no-mailmap", "-z", f"--abbrev={SHORT_SHA}", "--format=%h%x1f%ae%x1f%cn%x1f%ce%x1f%p%x1f%s",
                f"^{base_ref}", *tip, "--")
    if r.returncode != 0:
        raise GateError("比べる元から HEAD までの履歴が読めない")
    try:
        bundles = bundle_commits.bundles_at(".", "HEAD")
    except bundle_commits.BundleListError as e:
        raise GateError(str(e)) from e
    rows, merged = [], 0
    for rec in r.stdout.split("\0"):
        rec = rec.strip("\n")
        if not rec:
            continue
        sha, mail, cname, cmail, parents, subject = (rec.split("\x1f", 5) + [""] * 6)[:6]
        if any(sha.startswith(k) or k.startswith(sha) for k in EXEMPT):
            continue
        if bundle_commits.github_pr_merge(cname, cmail, len(parents.split()), subject, bundles):
            merged += 1
            continue
        rows.append((sha, mail))
    return rows, merged


def domain_of(mail: str) -> str | None:
    """最後の「@」の後ろ全部。「@」が無ければ None"""
    return mail.rsplit("@", 1)[1] if "@" in mail else None


def shown(domain: str | None) -> str:
    """赤の文に出す形（「@」の前は出さない・ドメインは安全な文字だけ）"""
    if domain is None:
        return "「@」の無い名義"
    return "***@" + UNSAFE_IN_DOMAIN.sub("?", domain)[:DOMAIN_SHOWN_MAX]


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="コミットの名義がチームの物でなければ赤（K-206）")
    ap.add_argument("--base-ref", required=True, help="比べる元（ここより後ろのコミットだけを見る）")
    ap.add_argument("--config", default=str(HERE / CONFIG_NAME), help="設定（既定は台本の隣）")
    a = ap.parse_args(argv)
    try:
        allowed = load_domains(pathlib.Path(a.config))
        rows, merged = authors_since(a.base_ref)
    except GateError as e:
        print(f"★ {e}")
        print("FAIL")
        return 1
    bad = [(sha, dom) for sha, dom in ((s, domain_of(m)) for s, m in rows)
           if dom is None or dom.lower() not in allowed]
    print(f"コミット {len(rows)} 本を見た（author のメールのドメインだけ・GitHub が作った PR の合わせ {merged} 本は見ない）")
    for sha, dom in bad:
        print(f"★ {sha} 名義がチームの物でない（{shown(dom)}）。`git config user.email` を確かめ、"
              "積んだコミットは名義を付け直す（git commit --amend --reset-author --no-edit）")
    print("FAIL" if bad else "OK")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
