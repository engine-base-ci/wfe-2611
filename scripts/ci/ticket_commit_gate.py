#!/usr/bin/env python3
"""No Ticket, No Commit（D-128.147）：決まりを始めたコミットより後のコミットは、どれもメッセージにチケットの番号（K-数字）を持つ。
  python3 scripts/ci/ticket_commit_gate.py             START..HEAD のコミットを見る（START は決まりを始めた時点の先頭のコミット）
  python3 scripts/ci/ticket_commit_gate.py --selftest  番号の無いメッセージが赤になるか

チケットの番号を持つと見るのは 3 つ（v1.0.5 の版の回で束と GitHub の合わせ 192 本が赤になった・bundle_commits.py）：
  ① 件名に K-数字 がある
  ② 束の形（件名の頭が束の番号か「… into b/<束の番号>」の取り込み）で、その束が HEAD の束の並び 11_tickets/bundles/<版>.yaml に在る
     （ticket-flow の commit.pattern の {id} は束の番号か束のチケットの番号。束のチケットは並びに書いてある）
  ③ GitHub が PR を合わせて作った親 2 つのコミット（committer が GitHub・「Merge pull request #<数> from」）。中身は入ってきた側のコミットで、
     それぞれをこの検査が見る
  ④ GitHub の PR で入った親 1 つのコミット（committer が GitHub で、件名の末が「 (#<数>)」）。番号は PR の番号（決める人 answer=0e6a38cd9b85）
  ⑤ 版や束の印の付いたコミット（件名が「v<版> 」か「v<版>-<番> 」で始まる・切る段と束の形の件名）。番号は版と束の並び（answer=0e6a38cd9b85）
番号も PR も版の印も無い物は今までどおり赤。
これから先のコミットは、CI の直し（tf-fix の PR）も切る段の直しも、件名に K-数字 を付ける（直すチケットの番号。PR で入れる物は ④ で読めるが、
手元で作って押すコミットは ④ に当たらない）。
"""
from __future__ import annotations
import os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bundle_commits  # noqa: E402

START = "2fc247a62ee2c34dd400118e301514c00b922777"   # 2026-11-05：この時点の先頭のコミット。これより前は決まりを始める前なので見ない
TICKET = re.compile(r"\bK-\d+\b")
VERSION_HEAD = re.compile(r"^v\d+\.\d+\.\d+(?:\.\d+)?(?:-\d+)? ")   # ⑤ 版の印「v1.0.5 」・束の印「v1.0.5-2 」で始まる件名
# 決める人の決定 F2（本線を人の手で直すときはフックを外して行う）で PM が手で入れた取り込み。番号を付け忘れた merge コミット。
#   本線は push 済みで書き換えないので、理由つきでここに載せる（理由の無い例外は足さない・2026-11-09）
EXEMPT = {
    "b8a343ce2c": "v1.0.5.2 の版の PR（#152）の squash「chore: v1.0.5.2 版を本線へ」。bundle.py の版の PR の件名に版の印もチケットの番号も無かった。本線は push 済みで書き換えられない（スキル側は件名を「<版> chore: 版を本線へ」に直してある・2026-12-17 v1.0.6.1 の PM・決める人 answer=d65ceb74cae6 の後の全部の CI で見つけた）",
    "829adb3d97": "v1.0.5.2 の PM15・r/v1.0.5.2 に入った切る段の PR（#126・#129・#131）の squash。bundle.py plan --write の自動の合わせが件名に (#数) とチケットの番号を付けず、名義が PR を出した人になった。push 済みで書き換えられない（スキル側で直す・2026-12-14 PM15 の決め）",
    "430f2fe8d5": "v1.0.5.2 の PM15・r/v1.0.5.2 に入った切る段の PR（#126・#129・#131）の squash。bundle.py plan --write の自動の合わせが件名に (#数) とチケットの番号を付けず、名義が PR を出した人になった。push 済みで書き換えられない（スキル側で直す・2026-12-14 PM15 の決め）",
    "2d51370616": "v1.0.5.2 の PM15・r/v1.0.5.2 に入った切る段の PR（#126・#129・#131）の squash。bundle.py plan --write の自動の合わせが件名に (#数) とチケットの番号を付けず、名義が PR を出した人になった。push 済みで書き換えられない（スキル側で直す・2026-12-14 PM15 の決め）",
    "07d2f9a247": "v1.0.5.2 の PM15・r/v1.0.5.2 に入った切る段の PR（#143・#146）の squash。bundle.py plan --write の自動の合わせが件名に (#数) とチケットの番号を付けず、名義が PR を出した人になった。push 済みで書き換えられない（スキル側で直す・2026-12-15 PM15 の決め）",
    "32feffd907": "v1.0.5.2 の PM15・r/v1.0.5.2 に入った切る段の PR（#143・#146）の squash。bundle.py plan --write の自動の合わせが件名に (#数) とチケットの番号を付けず、名義が PR を出した人になった。push 済みで書き換えられない（スキル側で直す・2026-12-15 PM15 の決め）",
    "1fa39691": "2026-11-09 決める人「フックを外して入れる」で進め方の変更（K-103・D-132）を本線に入れた merge コミット（k103-process への本線の取り込み）。番号の付け忘れ",
    "07430fbeba": "統合の枝（int/m1128）の担当の合わせ・push 済みで書き換えられない・11-28 PM の決め（件名 merge int/m1128 で番号の付け忘れ。以後は int_put.sh が件名に K-<番号> の無いコミットを受けない）",
    "8a8d172705": "統合の枝（int/m1128）の担当の合わせ・push 済みで書き換えられない・11-28 PM の決め（件名 merge int/m1128 で番号の付け忘れ。以後は int_put.sh が件名に K-<番号> の無いコミットを受けない）",
    "56e2f69a55": "統合の枝（int/m1128）の担当の合わせ・push 済みで書き換えられない・11-28 PM の決め（件名 merge int/m1128 で番号の付け忘れ。以後は int_put.sh が件名に K-<番号> の無いコミットを受けない）",
    "01405cf1da": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "08c5ca284b": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "1474d29d82": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "19c033d06e": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "1e517cdb49": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "2a2b4609f6": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "37a8f74c1a": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "389ffecc42": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "45f7e2fa76": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "47a21c18c4": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "5e94a08e48": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "70ee287901": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "718daf36eb": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "7a70cd648e": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "8ef1f0f8d0": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "8ef289705f": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "91d7260109": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "93c36d64d7": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "9cb70e6c76": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "a1d8f89f03": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "adf1953d9e": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "af9992ba89": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "be7a593b86": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "bed7efd592": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "c836cc1b0f": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "d3dd2f9d52": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "d783fda85b": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "db4cd3be70": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "e05107a651": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "e845f92b68": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "f83556aca2": "v1.0.5 の PM・切る段が手元で作って push した物で書き換えられない（PR の (#数)・版の印も無い）。2026-12-10 PM14 の決め（決める人 answer=0e6a38cd9b85 の形に当たらない残り・これからは件名に K-数字）",
    "8e70b920b0": "スキルの bundle.py catchup が作る追いつきのコミット（件名に K-数字を付けない・PR #34 で r に入った）。スキル側で件名を直すまでの例外（2026-12-10 PM14）",
    "26615a4036": "v1.0.5.1 の PM15・push 済みで書き換えられない。2026-12-13 PM15 の決め（answer=0e6a38cd9b85 の形に合わせる）：スキルの bundle.py plan --write が自動の合わせの件名に (#数) を付けなかった切る段のコミット（スキル側で件名に (#数) を付けて直す）",
    "81a8b65f01": "v1.0.5.1 の PM15・push 済みで書き換えられない。2026-12-13 PM15 の決め（answer=0e6a38cd9b85 の形に合わせる）：PR #77 の gate.json の書き直しが件名に K-数字 も (#数) も無いまま本線に入った",
    "768257736f": "v1.0.5.1 の PM15・r/v1.0.5.1 に push 済み。PR #87 を持ち主が画面で合わせ、committer が GitHub でない squash になり ④ に当たらない（2026-12-13 PM15 の決め）",
    "87c3c362f4": "v1.0.5.1 の PM15・r/v1.0.5.1 に push 済み。PR #88 の gate.json の書き直しが件名に K-数字 も (#数) も無いまま入った（2026-12-13 PM15 の決め）",
    "b4d6b302fd": "v1.0.5.1 の PM15・本線に push 済み。PR #88 の gate.json の書き直し（本線の側の元のコミット・87c3c362f4 は r の側の写し）が件名に K-数字 も (#数) も無いまま入った（2026-12-13 PM15 の決め）",
}


def bad(messages: list[tuple[str, str]], bundles: dict[str, tuple[str, ...]] | None = None,
        meta: dict[str, tuple[str, str, int]] | None = None) -> list[str]:
    """番号の無いコミット。meta は sha → (committer の名前, committer のメール, 親の数)。bundles は束の並び"""
    def ok(sha: str, subj: str) -> bool:
        cn, ce, np = (meta or {}).get(sha, ("", "", 1))
        return (bool(TICKET.search(subj)) or any(sha.startswith(k) for k in EXEMPT)
                or bundle_commits.bundle_of(subj, np, bundles or {}) is not None
                or bundle_commits.github_pr_merge(cn, ce, np, subj)   # ③ 親 2 つの合わせ・④ 親 1 つで末が (#<数>)（どちらも committer が GitHub）
                or bool(VERSION_HEAD.match(subj)))
    return [f"{sha[:10]} {subj}" for sha, subj in messages if not ok(sha, subj)]


def main() -> int:
    if "--selftest" in sys.argv:
        ok = bad([("a" * 40, "K-51 feat: 登録する"), ("b" * 40, "chore: 番号なし")]) == ["bbbbbbbbbb chore: 番号なし"]
        bs = {"v1.0.5-2": ("K-1521",)}
        gh = ("GitHub", "noreply@github.com")
        rows = [("c" * 40, "v1.0.5-2 chore: 実装済み"), ("d" * 40, "v1.0.5-9 chore: 並びに無い束"),
                ("e" * 40, "Merge remote-tracking branch 'ci3/r/v1.0.5' into b/v1.0.5-2"),
                ("f" * 40, "Merge pull request #6 from engine-base-ci/b/v1.0.5-2"),
                ("1" * 40, "Merge pull request #7 from engine-base-ci/tf-fix/x"), ("2" * 40, "ci: 番号なしの squash (#25)"),
                ("3" * 40, "Merge remote-tracking branch 'ci3/r/v1.0.5' into b/v1.0.5-2"),
                ("4" * 40, "Merge branch 'main' into r/v1.0.5"), ("5" * 40, "Merge " + "a" * 40 + " into " + "b" * 40),
                ("6" * 40, "Merge branch 'main' into r/v1.0.5")]
        meta = {"e" * 40: ("t", "t@example.com", 2), "f" * 40: (*gh, 2), "1" * 40: ("GitHub", "x@example.com", 2),
                "2" * 40: (*gh, 1), "3" * 40: ("t", "t@example.com", 1),
                "4" * 40: (*gh, 2), "5" * 40: (*gh, 2), "6" * 40: ("t", "t@example.com", 2)}
        ok = ok and bad(rows, bs, meta) == ["1111111111 Merge pull request #7 from engine-base-ci/tf-fix/x",
                                            "3333333333 Merge remote-tracking branch 'ci3/r/v1.0.5' into b/v1.0.5-2",
                                            "6666666666 Merge branch 'main' into r/v1.0.5"]
        # ④ ⑤（answer=0e6a38cd9b85）：GitHub の PR の (#<数>)・版や束の印は番号あり。番号も PR も版の印も無い物は今までどおり赤
        more = [("4" * 40, "ci: GitHub の PR で入った (#27)"), ("5" * 40, "chore: 手元で押した (#27)"), ("6" * 40, "v1.0.5 fix: 切る段の直し"),
                ("7" * 40, "v1.0.5-3 feat: 束 10 本"), ("8" * 40, "chore: 番号も PR も版の印も無い"), ("9" * 40, "fix: 末でない (#27) の後ろに字"),
                ("a1" * 20, "chore: 版の印が頭でない v1.0.5 fix"), ("b2" * 20, "v1.0 fix: 版の形でない"), ("c3" * 40, "Merge pull request #8 from x/y")]
        more_meta = {"4" * 40: (*gh, 1), "5" * 40: ("t", "t@example.com", 1), "9" * 40: (*gh, 1), "c3" * 40: ("t", "t@example.com", 2)}
        ok = ok and bad(more, {}, more_meta) == ["5555555555 chore: 手元で押した (#27)", "8888888888 chore: 番号も PR も版の印も無い",
                                                 "9999999999 fix: 末でない (#27) の後ろに字", "a1a1a1a1a1 chore: 版の印が頭でない v1.0.5 fix",
                                                 "b2b2b2b2b2 v1.0 fix: 版の形でない", "c3c3c3c3c3 Merge pull request #8 from x/y"]
        print("selftest ok" if ok else "selftest NG")
        return 0 if ok else 1
    out = subprocess.run(["git", "log", "--format=%H%x1f%cn%x1f%ce%x1f%P%x1f%s", f"{START}..HEAD"], capture_output=True, text=True)
    if out.returncode != 0:
        print(f"★ FAIL git log が読めない: {out.stderr.strip()[:200]}")
        return 1
    try:
        bundles = bundle_commits.bundles_at(".", "HEAD")
    except bundle_commits.BundleListError as e:
        print(f"★ FAIL {e}")
        return 1
    parts = [l.split("\x1f", 4) for l in out.stdout.splitlines() if l.count("\x1f") >= 4]
    rows = [(p[0], p[4]) for p in parts]
    b = bad(rows, bundles, {p[0]: (p[1], p[2], len(p[3].split())) for p in parts})
    for x in b:
        print(f"  ★ チケットの番号（K-数字）の無いコミット: {x}")
    print(f"コミット {len(rows)} 本・番号の無いもの {len(b)} 本")
    print("PASS — どのコミットにもチケットの番号がある" if not b else "FAIL — チケットの番号の無いコミットがある（No Ticket, No Commit）")
    return 0 if not b else 1


if __name__ == "__main__":
    sys.exit(main())
