#!/usr/bin/env python3
"""持ち主の承認を版ごとに 2 回に絞る（R-358・設定 approvals_mode: two の時だけ効く。無ければ今までどおり GitHub のコード所有者の承認）。

1 回目：版の最初の切る段の PR（合わせる先 r/<版> に束の並びがまだ無い時）だけ。tf-gate がこの台本で、今の先頭に付いた持ち主の承認を読む。
2 回目：版の PR（r/<版> → 本線）。本線のルール（承認 1 件・コード所有者・最後の push の後の承認）がそのまま求める。
その間（切る段の出し直し・束・追いつき）は tf-gate の緑だけで入る。置き場のルール（trust.rulesets）は r/** からコード所有者の承認を外す。
r/<版> の検査の側（.github・守りのファイル）は、tf-gate ②（束・切る段は変えられない）と ⑦（追いつきは本線の先頭とちょうど合わせた木だけ）が
本線と同じ中身に保つ。検査を変えられるのは本線の PR＝持ち主の承認だけ。

承認の後：tf-gate は新しいコミットの回でしか流れ直さない。機械（bundle.py run の stagegate.nudge）が、承認の付いた先頭の上に中身の同じ空のコミットを積む。
⑩ は「今の先頭と木が同じコミットに付いた承認」を数える（中身が 1 字でも違えば数えない）。r/** のルールは、この設定の時だけ「push で古い承認を消す」を外す。
"""
from __future__ import annotations
import tf_paths  # noqa: E402,F401  5 つのスキルの台本を道に足す（scripts/tf_paths.py）

import pathlib

STATES = ("APPROVED", "CHANGES_REQUESTED", "DISMISSED")   # 承認を付ける・外すレビュー（COMMENTED は前の承認を変えない）


def approved(reviews: list[dict], head: str, approvers: list[str], same=None) -> bool:
    """持ち主のだれかの一番新しいレビューが、今の先頭 head（same があれば head と木が同じコミットも）に付いた承認か（前の中身の承認・後で取り消した承認は数えない）"""
    last = {str((r.get("user") or {}).get("login") or "").lower(): r for r in reviews if r.get("state") in STATES}
    return any((x := last.get(a.lower())) and x["state"] == "APPROVED" and (x.get("commit_id") == head or bool(same and same(str(x.get("commit_id") or ""), head))) for a in approvers)


def same_tree(root: pathlib.Path):
    """2 つのコミットの木が同じか（承認の後に機械が積む空のコミットだけを通す：tf-gate は新しいコミットの回でしか流れ直さない・stagegate.nudge）"""
    import tf_gate  # noqa: PLC0415
    from common import FlowError  # noqa: PLC0415

    def eq(a: str, b: str) -> bool:
        try:
            return bool(a) and tf_gate.git(root, "rev-parse", "-q", "--verify", f"{a}^{{tree}}").strip() == tf_gate.git(root, "rev-parse", "-q", "--verify", f"{b}^{{tree}}").strip()
        except FlowError:
            return False
    return eq


def first_cut(root: pathlib.Path, g: dict, base: str, v: str) -> bool:
    """版の最初の切る段か：合わせる先 r/<版> の先頭 base に束の並びがまだ無い"""
    import tf_gate  # noqa: PLC0415
    return tf_gate.show(root, base, g["plan"].format(version=v)) is None


def problems(root: pathlib.Path, g: dict, info: dict, base: str, head: str, fx: dict | None) -> list[str]:
    """⑩ の赤：版の最初の切る段の PR に、今の先頭に付いた持ち主の承認が無い"""
    if g.get("approvals") != "two" or info.get("kind") != "cut" or not first_cut(root, g, base, info["version"]):
        return []
    if fx is None or "reviews" not in fx:
        return ["⑩ PR のレビューを読めていない（版の最初の切る段の PR は持ち主の承認を tf-gate が読む・R-358）"]
    if approved(fx["reviews"], head, g.get("approvers") or [], same_tree(root)):
        return []
    return [f"⑩ 版 {info['version']} の最初の切る段の PR に、今の先頭（{head[:12]}）に付いた持ち主（{', '.join(g.get('approvers') or []) or '設定 approvers が無い'}）の"
            "承認が無い。持ち主が GitHub で承認すると、機械（bundle.py run）が中身の同じ空のコミットを積み、tf-gate が流れ直す（持ち主の承認は版ごとに 2 回：ここと版の PR・R-358）"]
