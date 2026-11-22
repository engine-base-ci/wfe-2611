#!/usr/bin/env python3
"""段 13（運営とのやり取り・運営が回す）の下絵の頁（1 枚の HTML・写しは data: で埋め込む・外の物を読み込まない）を作る。

  python3 07_functional/段13-F12/下絵の頁の作り手.py <写しの置き場（<id>-375.jpg・<id>-1440.jpg・measure.json）> <出す先>
状態の並び・番号・名前は apps/web/app/(dev)/dev/mock/{f12-user,f12-ops,f12-ops2}/mocks.tsx から読む（手で書き写さない）。
代表に聞くこと・PM の決めは、同じ置き場の「代表に聞くこと.md」「切り方.md」の表を実行のたびに読んで出す。
写しが無い状態は「写しがまだありません」と出して止まらない。
"""
import base64
import html
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MOCK_DIR = ROOT / "apps/web/app/(dev)/dev/mock"
MOCK_FILES = [MOCK_DIR / d / "mocks.tsx" for d in ("f12-user", "f12-ops", "f12-ops2")]
ENTRY = re.compile(r'\{\s*id: "([^"]+)",\s*no: "([^"]+)",\s*screen: "[^"]+",\s*label: "([^"]+)",')
ASK_MD = HERE / "代表に聞くこと.md"
CUT_MD = HERE / "切り方.md"

GROUPS = {
    "1": "困ったとき・お知らせ",
    "2": "問い合わせる",
    "3": "問い合わせのやり取り",
    "4": "帯と全画面",
    "5": "請求書",
    "6": "プラン",
    "7": "運営：ワークスペースの一覧",
    "8": "運営：1 社",
    "9": "運営の人とログイン",
    "10": "運営：受信箱",
    "11": "運営：お知らせ",
    "12": "運営：請求",
    "13": "運営：配るもの",
}
PARTS = [
    ("顧客の画面（1〜6）", range(1, 7)),
    ("運営の画面（7〜13）", range(7, 14)),
]

# 絵がキャンバスに無い状態（字は仮）。先頭に目印を付ける
PROVISIONAL = {
    "uh-help-empty", "uh-help-error", "uh-notice", "uh-ask-invalid", "uh-ask-file", "uh-ask-sent", "uh-thread-done",
    "uh-thread-notfound", "uh-band-maint", "uh-stopped", "uh-stop-soon", "ub-bills-overdue", "ub-bills-empty",
    "ub-contact", "ub-bills-noaccess", "ub-plan-confirm", "ub-plan-blocked",
    "op-list-empty", "op-list-pwned", "op-pwned", "op-export", "op-ws-inquiries", "op-peek-open", "op-stopped",
    "op-ws-notice", "op-ws-nocap", "op-team-add", "op-team-edit", "op-team-remove", "op-login",
    "oq-inbox-empty", "oq-inbox-taken", "oq-notice-publish", "oq-bills-issue", "oq-pay-diff", "oq-plan-self",
    "oq-template-release", "oq-template-update",
}
MARK = "【代表がまだ見ていない絵・字は仮】"

# 状態ごとの「だれが・どこで・何が起きるか」
WHAT = {
    # ---- 1 困ったとき・お知らせ
    "uh-help": "ENGINE BASE の高本さんが、左の「困ったとき・お知らせ」を開いた。上にお知らせ 4 件（障害・メンテ・リリース 2 件。未読の 2 件に印）、真ん中にいまの稼働状況（画面・分身の実行・PC とのつながり）、下に自分の問い合わせ 2 件。右上から「問い合わせる」を押せる（勧め：未読の印の付け方）。",
    "uh-help-empty": "はじめて開いた人。お知らせも問い合わせも無いので、一覧の所に「まだお知らせはありません」「まだ問い合わせはありません」が出る。稼働状況と「問い合わせる」はそのまま使える。",
    "uh-help-error": "お知らせや問い合わせを読めなかった。一覧の所に、何が起きたか・もう一度の手が出る。画面の枠と「問い合わせる」は残る。",
    "uh-notice": "高本さんが、メンテのお知らせを 1 件開いた。時間（11/10 2:00〜3:00）・使えなくなる範囲・本文が出て、開いた時点で「読んだ」印が付く（読んだボタンは無い）。一覧に戻ると未読の点が消えている。",
    # ---- 2 問い合わせる
    "uh-ask": "高本さんが「問い合わせる」を押した小窓。何について（使い方／うまく動かない／お金・プラン／ほか）・題・内容・ファイル・画面の情報を付けるかを決めて送る。下に規約の注記。送る前は何も運営に届かない。",
    "uh-ask-invalid": "題も内容も空のまま「送る」を押した。欄の下に「題を書いてください」「内容を書いてください」が出て、送られない。小窓は開いたまま。",
    "uh-ask-file": "画面の写し（1.2MB）と実行の記録 zip（48MB）を付けた。1 つは 10MB を超えるので、その行に「大きすぎます」と出て付かない。残りは付いたまま送れる（勧め：1 つ 10MB・5 つまで・画像と PDF と zip）。",
    "uh-ask-sent": "送った直後。画面の上に「運営に届きました」、一覧の先頭に新しい問い合わせが「返事を待っている」の印つきで出る。運営の受信箱にも同時に届く。",
    # ---- 3 やり取り
    "uh-thread": "高本さんが問い合わせ 1 件を開いた。自分の最初の書き込み（画面の情報つき）と、運営の佐野さんの返事（預けたログイン情報の期限切れ）が時間順に並ぶ。下に返事を書く欄と「解決したので済みにする」。運営の社内メモは出ない。",
    "uh-thread-done": "高本さんが「預け直したら動きました」と書いて済みにした後。上に「済み」の帯と、「もう一度聞く」。済みの後に書くと「返事を待っている」に戻って開き直る（勧め）。",
    "uh-thread-notfound": "ほかの人の問い合わせのリンクを開いた、または消えた。「この問い合わせは見つからないか、見られません」と「困ったとき・お知らせに戻る」。見えるのは書いた本人だけで、管理者も他の人の分は見ない。",
    # ---- 4 帯と全画面
    "uh-band-incident": "チケットの画面の上に、障害の帯。「分身の実行が遅れています（11/02 09:40〜）」と状態「原因が分かった」、一言、「詳しく」と「×」。直るまでは、閉じても次の画面でまた出る。",
    "uh-band-maint": "メンテの 3 日前から、ログイン後の全画面の上に出る帯。日時・使えない範囲・「詳しく」と「×」。閉じたら消える（障害の帯と違い、また出ない）。出すのは、お知らせの出す場所に「上の帯」を選んだ物だけ。",
    "uh-maint": "メンテの時間に入った。普通の画面は出ず、「ただいまメンテナンス中です」と終わる時間・お知らせの日付。終わると自動で画面が切り替わる。実行中の物は区切りまで進めて止め、実行待ちは残る。",
    "uh-down": "障害で調子が悪いときの画面。更新時刻・何が遅いか・読むことはできるか・分身の実行を止めているか（直ったら順に動く）を書く。運営から出ているお知らせへのリンクが付く。",
    "uh-stopped": "運営に止められたワークスペースに、人が入った。止めた日・理由・再開の連絡先が出て、先には進めない。使えるのは「問い合わせる」だけ（勧め）。",
    "uh-stop-soon": "運営が「11/29 に止める」と決めたあと、その会社の管理者にだけ出る帯。止める日・理由・「問い合わせる」。ほかの人には出ない。止める日までは普通に使える（勧め）。",
    "uh-peek": "運営が、問い合わせのために 1 時間だけ中を見ている間の顧客の画面。最上部の帯に「だれが・理由・残り 52 分」、画面は枠で囲まれ、見るだけで何も押せない。顧客の側の記録にも残る。",
    # ---- 5 請求書
    "ub-bills": "管理者の高本さんが、ワークスペースの管理 › 設定 › 請求書を開いた。支払い条件・振込先・請求先（会社名・宛名・メール）と、請求書の表 3 行（10 月分は「お支払い待ち」、9・8 月分は「払われた」）。各行から PDF を開ける。",
    "ub-bills-overdue": "10 月分の期限（10/31）を過ぎた。表の上に注意の 1 行、該当の行の状態が「期限を過ぎた」になる。それ以外は同じ。",
    "ub-bills-empty": "無料のプランで、まだ請求書が 1 枚も無い。表の所に「まだ請求書はありません」。請求先の欄は変えられる。",
    "ub-contact": "「請求先を変える」を押した小窓。会社名・宛名・メールの 3 つ。変えると管理者全員に画面の知らせが出て、記録に残る。新しいメールへの確かめは送らない。",
    "ub-bills-noaccess": "「プランと支払い」の権限が無い山口さんが、リンクを直に開いた。メニューには出ず、「この画面を見る権限がありません」と「管理者に頼む」。無言の空の画面にしない。",
    # ---- 6 プラン
    "ub-plan": "「プランを変える」を押した小窓。無料・チーム（いま）・ビジネス（おすすめ）の 3 つが並び、人数の上限と増える物が書いてある。上げるときと下げるときの注記が下に出る。",
    "ub-plan-confirm": "ビジネスに上げる確かめ。今月の残り日数分の日割りが次の請求書に足されること、本人確認（パスキーの取り直し）が要ること。「上げる」を押すまで変わらない。",
    "ub-plan-blocked": "無料に下げようとしたが、いま 5 人いて上限（3 人）を超える。小窓に「下げられません。人数を減らしてから」と理由が出て、「下げる」は押せない。",
    "ub-price-change": "設定の「プランと支払い」に、運営が決めた値段の変更の知らせが出た。いつから・いくらから いくらになるか・いまの契約の扱いが書いてある。人数の行（いま 5 人 / 10 人まで）はそのまま。",
    # ---- 7 運営：一覧
    "op-list": "運営の高本さんが、運営の場所（顧客の画面とは別）を開いた。上に数（会社の数・今月の実行など）、気にかける会社を上に並べた一覧、探す欄、「書き出す」。気にかけるのは 期限を過ぎた請求・止まった実行・上限・PC がつながらない会社。",
    "op-list-empty": "名前を入れて探したが 0 件。「見つかりませんでした」と、条件をクリアする手。上の数はそのまま。",
    "op-list-pwned": "漏れたパスワードの照合サービスが落ちていた間に登録した人がいる。一覧の上に帯「パスワードの照合が使えなかった登録が 3 件あります」と「見る」（勧め：置き場）。",
    "op-pwned": "帯の「見る」を押した小窓。日時・ワークスペース・人の一覧と、1 件ずつの「確かめた」。確かめた後にまた落ちたら、また 1 通メールが来る。",
    "op-export": "「書き出す」の確かめ。入る項目は 名前・プラン・人数・PC の数・今月の実行・状態だけ（管理者のメールは入れない）。書き出したことは運営の記録に残る。",
    # ---- 8 運営：1 社
    "op-ws": "運営が、合同会社ミナト企画の「いまの状態」のタブを開いた。PC のつながり・実行の数・止まった実行は種類と数だけ（中身は見えない）・最近のこと・会社の情報。上にタブ（メンバー・プランと請求・問い合わせ・記録）。",
    "op-ws-members": "メンバーのタブ。人の名前・役・最後に入った日。本人確認のメールが届かない人に「送り直す」。中身は読まず、名前と状態だけ見える。",
    "op-ws-billing": "プランと請求のタブ。いまのプラン・請求書の一覧・入金の状況。「代わりにプランを変える」は「お金」を持つ運営の人にだけ押せる。",
    "op-ws-inquiries": "その会社の問い合わせだけを並べるタブ。受信箱の行と同じ形で、押すと受信箱の 1 件に飛ぶ。",
    "op-ws-log": "記録のタブ。運営の誰が・いつ・何をしたかが並ぶ。消せない。「書き出す」ができる。",
    "op-peek": "「中を見る」の小窓。理由（問い合わせの番号など）・見る時間（1 時間）・見るだけで何も押せないこと・本人確認。理由が空だと「見る」は押せない。",
    "op-peek-open": "中を見ている間。上に帯「中を見ています・残り 52 分」と「閉じる」。見ているあいだ、顧客の画面にも同じ印が出る。時間が来ると自動で閉じる。",
    "op-stop": "「止める」の小窓。理由と、先に知らせて日を決める（既定は 7 日後）か、すぐ止めるか。先に知らせると、その会社の管理者にお知らせと帯が出る（勧め）。",
    "op-stopped": "止めている 1 社。上に「11/20 に止めました・理由」と「再開する」。止めている間、会社の人は止められた画面から先に進めない。実行中の物は区切りまで進めて止め、実行待ちは残る。",
    "op-ws-notice": "1 社だけにお知らせを送る小窓。種類・題・本文。ほかの会社には届かない。出したら、その会社の「困ったとき・お知らせ」に出る。",
    "op-ws-nocap": "「お金」の権限が無い運営の人が、プランと請求のタブを開いた。「この権限では見えません」と、頼む先。無言の空の画面にしない。",
    # ---- 9 運営の人
    "op-team": "運営の人の一覧。名前・できること（9 つの印）・パスキーを登録したか。右上に「運営の人を足す」。自分の行は変えられない。",
    "op-team-add": "運営の人を足す小窓。メール・できること 9 つ（チェック）・「パスキーの登録の案内を送る」。足した人は、届いたメールのリンクでパスキーを作って入る。",
    "op-team-edit": "できることを変える小窓。自分のは変えられない（押せない形）。「運営の人」と「値段を決める」を持つ最後の 1 人は、その印を外せない。",
    "op-team-remove": "運営の人を外す確かめ。外すと、その人のパスキーも使えなくなる。自分は外せない・最後の 1 人は外せないときは、押せない理由を出す。",
    "op-login": "運営の入口。メールとパスキーだけで入る（パスワードは無い）。運営の入口に外から作れる道は開けない。パスキーを無くしたら、別の運営の人に足し直してもらう。",
    # ---- 10 受信箱
    "oq-inbox": "運営の佐藤さんが「問い合わせ」を開いた。5 つの箱（自分・みんな・後で・済み など）・種類・新しい順の一覧。1 件を選ぶと、右にそのワークスペースの様子（プラン・人数・最近の実行）が出る。",
    "oq-inbox-thread": "1 件（承認したのに動かない）を開いた。やり取り・返す欄・社内メモ（先方に見えない）・担当▾・後で▾・「済みにする」。返事を送ると顧客の鈴に出る。",
    "oq-inbox-empty": "「後で」の箱が空。「この箱には何もありません」。ほかの箱の数は上に残る。",
    "oq-inbox-taken": "別の運営の人が担当になった問い合わせ。ほかの人は見るだけ（返事の欄は押せない形）。担当を取ると、他の人は見るだけになる（勧め）。",
    # ---- 11 お知らせ
    "oq-notices": "お知らせの一覧。出した物・予定の物・障害の状態が並ぶ。「お知らせを書く」ボタン。出した物は直せず、続報を足せる。",
    "oq-notice-new": "お知らせを作る画面。種類（障害・メンテ・リリース）・題・本文・メンテの時間と影響・誰に（全部／プランで選ぶ／ワークスペースを選ぶ）・出す場所（困ったとき・上の帯）。予定して出すときは出す日時も。",
    "oq-notice": "障害のお知らせ 1 件。状態（調べている・原因が分かった・直している・直った）の 4 つと、続報を足す欄。続報は顧客の画面の帯に出る。",
    "oq-notice-publish": "「出す」を押した確かめ。届く会社と人の数・メンテのときはメールも送ること。「出す」を押すまで顧客には見えない。",
    # ---- 12 請求
    "oq-bills": "請求の画面。月ごとに、お支払い待ち・払われた・期限を過ぎたを分けて並べる（前の月の期限超過も上に）。「今月の請求書をまとめて出す」「入金を記録」「書き出す」（勧め：状態の 3 つ）。",
    "oq-bills-issue": "「今月の請求書をまとめて出す」の確かめ。件数・合計（プランの値段＋消費税 10%・無料は出さない）・本人確認。押すまで機械が勝手に出すことは無い。",
    "oq-pay": "入金を記録する小窓。入金日・金額・振込名義・請求との差。金額が合えば「払われた」になる。打ち間違いは後から「取り消す」で打ち消しの行を足せる。",
    "oq-pay-diff": "¥6,500 足りない入金。差が小窓に出て、記録しても請求は「お支払い待ち」のまま（2 回目の入金で足せる）。多い場合も同じ。",
    # ---- 13 配るもの
    "oq-plans": "「配るもの」の「プラン」のタブ。いまの版（チーム ¥15,000・ビジネス ¥40,000）と、変える案 1 件（決める人の承認待ち）。「値段を変える案を作る」。",
    "oq-plan-edit": "値段を変える案を作る画面。前と後の差・いまの顧客の扱い（いつから変えるか）・理由。作った人は自分の案を決められない。",
    "oq-plan-review": "決める人（値段を決める権限）の画面。案の影響（何社・いくら変わるか）を見て「決める」か「差し戻す」。決めると新しい版が出る。",
    "oq-plan-self": "自分で作った案を開いた。「自分の案は決められません」と別の人に頼む案内。「決める」は押せない形。",
    "oq-plan-log": "値段の記録。いつ・だれが・どの案を決めた／差し戻したか。消せない。",
    "oq-templates": "「配るもの」の「ひな形」のタブ。種別・状態・項目の 3 つのひな形と、版・使っている会社の数。新しい版を出せる（勧め：中身は種別・状態・項目）。",
    "oq-template-release": "ひな形の新しい版を出す確かめ。使っている会社に「新しい版が届きました」と知らせること、会社が直した物は上書きされないこと。「出す」を押すまで会社には届かない。",
    "oq-operations": "「配るもの」の「操作」のタブ。ブラウザで操作する v1.4 の 1 行だけが出る読むだけの画面。「上げる」は押せない形（勧め：版はコードで出す）。",
    "oq-template-update": "会社の側（ENGINE BASE の管理者）の設定 › ひな形。運営が出した新しい版が届いた帯と、いまの物との差分。足す物を選んで「取り込む」。会社が直した物は上書きされない（勧め）。",
}


def parse_cells(line: str) -> list[str]:
    return [c.strip() for c in line.strip().strip("|").split("|")]


def ask_rows() -> tuple[list[list[str]], list[list[str]]]:
    """代表に聞くこと.md の 2 つの表を読む。重い 4 つ＝(#・聞くこと・実例・選ぶ物・勧め)・ほか＝(#・聞くこと・実例・勧め)"""
    heavy, light = [], []
    for line in ASK_MD.read_text(encoding="utf-8").splitlines():
        if not line.startswith("|"):
            continue
        c = parse_cells(line)
        if not c[0].isdigit():
            continue
        if len(c) == 6:
            heavy.append(c[:5])
        elif len(c) == 5:
            light.append(c[:4])
    if not heavy and not light:
        raise SystemExit(f"{ASK_MD} の表が読めない")
    return heavy, light


def cut_md() -> tuple[str, list[list[str]]]:
    """切り方.md から、やりたいこと（最初の太字の段落）と「## 0. 決めたこと」の表（# と 決め）を読む"""
    text = CUT_MD.read_text(encoding="utf-8")
    lead = next((ln for ln in text.splitlines() if ln.startswith("**やりたいことは")), "")
    rows, inside = [], False
    for line in text.splitlines():
        if line.startswith("## "):
            inside = line.startswith("## 0.")
            continue
        if inside and line.startswith("|"):
            c = parse_cells(line)
            if len(c) >= 2 and re.match(r"^\d+(\.\d+)*$", c[0]):
                rows.append(c[:2])
    return lead, rows


def rich(text: str) -> str:
    t = html.escape(text)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    return re.sub(r"`(.+?)`", r"<code>\1</code>", t)


CSS = (
    "body{font-family:system-ui,sans-serif;margin:24px;background:#f4f5f8;color:#1b2030;line-height:1.6}"
    "section{background:#fff;border-radius:10px;padding:16px;margin:0 0 18px}h1{font-size:20px}"
    "h2{font-size:16px;margin:0 0 6px}h3{font-size:18px;margin:28px 0 10px}h4{font-size:14px;margin:14px 0 6px}"
    "small{color:#667;font-weight:400}p,li,td,th{font-size:14px}p{margin:0 0 10px}"
    ".r{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}figure{margin:0}"
    "img{border:1px solid #dde;border-radius:6px;height:auto;max-width:100%;cursor:zoom-in}"
    "img.big{width:auto!important;max-width:none;cursor:zoom-out}figure:has(img.big){overflow:auto;max-width:100%}"
    "figcaption{font-size:12px;color:#667}.what{background:#eef3fb;border-radius:6px;padding:8px 12px}"
    ".lead{font-size:15px;font-weight:600}.meta{font-size:12px;color:#556}.noshot{color:#9a3412;font-size:13px}"
    "table{border-collapse:collapse;width:100%}td,th{border-top:1px solid #e3e6ee;padding:6px 8px;text-align:left;vertical-align:top}"
    "th{background:#f7f8fb;white-space:nowrap}.ask{border-left:4px solid #b45309}"
    ".toc{columns:2;column-gap:28px;padding-left:0;list-style:none;margin:0}.toc li{break-inside:avoid;margin:2px 0}"
    ".toc b{display:inline-block;min-width:38px}.tw{overflow-x:auto}[id]{scroll-margin-top:56px}"
    "@media(max-width:700px){.toc{columns:1}body{margin:12px}th{white-space:normal}td,th{padding:4px}}"
    ".bar{position:sticky;top:0;z-index:5;display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#1b2030;color:#fff;"
    "border-radius:8px;padding:8px 12px;margin:0 0 18px;font-size:13px}"
    ".bar button{font:inherit;border:1px solid #6b7585;background:transparent;color:#fff;border-radius:6px;padding:3px 12px;cursor:pointer}"
    ".bar button[aria-pressed=true]{background:#fff;color:#1b2030;border-color:#fff}"
    "body[data-w='1440'] figure[data-w='375'],body[data-w='375'] figure[data-w='1440']{display:none}"
    "body[data-w='1440'] figure[data-w='1440'] img:not(.big){width:min(100%,1100px)}"
    "body[data-w='375'] figure[data-w='375'] img:not(.big){width:375px}"
)
JS = (
    "document.querySelectorAll('.bar button').forEach(function(b){b.addEventListener('click',function(){"
    "document.body.dataset.w=b.dataset.w;document.querySelectorAll('.bar button').forEach(function(x){"
    "x.setAttribute('aria-pressed',x===b?'true':'false')})})});"
    "document.querySelectorAll('figure img').forEach(function(i){i.addEventListener('click',function(){i.classList.toggle('big')})});"
)
SHOW = {375: 260, 1440: 720}


def figure(shots: Path, sid: str, w: int) -> str:
    name = "スマホ（幅 375）" if w == 375 else "パソコン（幅 1440）"
    f = shots / f"{sid}-{w}.jpg"
    if not f.exists():
        return f'<figure data-w="{w}"><p class="noshot">写しがまだありません（{sid}・幅 {w}）</p><figcaption>{name}</figcaption></figure>'
    data = base64.b64encode(f.read_bytes()).decode()
    return (
        f'<figure data-w="{w}"><img alt="{sid} 幅 {w}" width="{SHOW[w]}" src="data:image/jpeg;base64,{data}">'
        f"<figcaption>{name}</figcaption></figure>"
    )


def items(rows: list[str]) -> str:
    return "".join(f"<li>{r}</li>" for r in rows)


def what_of(sid: str) -> str:
    text = WHAT[sid]
    return MARK + text if sid in PROVISIONAL and not text.startswith(MARK) else text


def table(head: list[str], rows: list[list[str]]) -> str:
    th = "".join(f"<th>{h}</th>" for h in head)
    body = "".join("<tr>" + "".join(f"<td>{rich(c)}</td>" for c in r) + "</tr>" for r in rows)
    return f'<div class="tw"><table><tr>{th}</tr>{body}</table></div>'


def read_entries() -> list[tuple[str, str, str]]:
    entries: list[tuple[str, str, str]] = []
    for f in MOCK_FILES:
        found = ENTRY.findall(f.read_text(encoding="utf-8"))
        if not found:
            raise SystemExit(f"{f} の MOCKS が読めない")
        entries += found
    return entries


def measure_over(shots: Path) -> tuple[list[str], str]:
    m = shots / "measure.json"
    if not m.exists():
        return [], "（測った記録 measure.json がまだありません）"
    data = json.loads(m.read_text(encoding="utf-8"))
    return [f'{r["id"]}@{r["w"]}:{r["over"]}' for r in data.get("states", []) if r.get("over", 0) > 0], ""


def build(shots: Path) -> str:
    entries = read_entries()
    missing = [i for i, _, _ in entries if i not in WHAT]
    if missing:
        raise SystemExit(f"説明（WHAT）の無い状態: {missing}")
    over, no_measure = measure_over(shots)
    e = html.escape
    groups: dict[str, list[tuple[str, str, str]]] = {}
    for sid, no, label in entries:
        groups.setdefault(no.split("-")[0], []).append((sid, no, label))
    lead, decided = cut_md()
    heavy, light = ask_rows()

    p = [
        '<!DOCTYPE html><html lang="ja"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<title>段 13 下絵</title><style>{CSS}</style><body data-w=\"both\">"
        f"<h1>段 13（運営とのやり取り・運営が回す）の下絵：{len(groups)} のまとまり・{len(entries)} の状態（2026-11-22）</h1>"
        f'<section><p class="lead">{rich(lead.strip("*")) if lead else ""}</p>'
        "<p>この段は作る順で 2 つ以上先なので、答えをもらってから詳細を切ります。</p></section>"
    ]
    new = [(sid, no, label) for sid, no, label in entries if sid in PROVISIONAL]
    p.append(
        f'<section class="ask"><h2>先に見てほしい絵（キャンバスに無い {len(new)} 状態・字は仮）</h2><ul>'
        + "".join(f'<li><a href="#{sid}"><b>{no}</b>　{e(label)}</a></li>' for sid, no, label in new)
        + "</ul><p>違う所があれば言ってください。無ければこの形で作ります。</p></section>"
    )
    p.append(
        f'<section class="ask"><h2>代表に聞くこと（{len(heavy) + len(light)} 個・全部「勧め」で進めています。違う所だけ言ってください）</h2>'
        f"<h4>重い 4 つ（切り方に効く）</h4>{table(['#', '聞くこと', '実例', '選ぶ物', '勧め'], heavy)}"
        f"<h4>画面の字と細かい振る舞い</h4>{table(['#', '聞くこと', '実例', '勧め'], light)}</section>"
    )
    p.append(f"<section><h2>PM が決めたこと（正本から決まる物・作り方）</h2>{table(['#', '決め'], decided)}</section>")

    p.append("<section><h2>状態の一覧（番号を押すと、その図へ）</h2>")
    for title, rng in PARTS:
        p.append(f'<h4>{e(title)}</h4><ul class="toc">')
        for g in rng:
            for sid, no, label in groups.get(str(g), []):
                p.append(f'<li><a href="#{sid}"><b>{no}</b>{e(label)}</a></li>')
        p.append("</ul>")
    over_txt = "0（全部）" if not over else "あり " + " ".join(over)
    p.append(
        f'<p class="meta" style="margin-top:12px">横のはみ出し（幅 375・768・1440 × {len(entries)} の状態）：'
        f"{over_txt}{no_measure}。写しは幅 375 と 1440。図は押すと原寸になります。</p></section>"
    )
    p.append(
        '<div class="bar"><span>幅の切り替え</span>'
        '<button type="button" data-w="both" aria-pressed="true">両方</button>'
        '<button type="button" data-w="1440" aria-pressed="false">パソコン</button>'
        '<button type="button" data-w="375" aria-pressed="false">スマホ</button></div>'
    )
    for title, rng in PARTS:
        p.append(f"<h3>{e(title)}</h3>")
        for g in rng:
            rows = groups.get(str(g), [])
            if not rows:
                continue
            p.append(f'<section id="g{g}"><h2>{g}. {e(GROUPS[str(g)])}</h2>')
            for sid, no, label in rows:
                head = f"{no}　{e(label)}" if len(rows) > 1 else e(label)
                p.append(
                    f'<div id="{sid}"><h4>{head} <small>{sid}</small></h4><p class="what">{e(what_of(sid))}</p>'
                    f'<div class="r">{"".join(figure(shots, sid, w) for w in (375, 1440))}</div></div>'
                )
            p.append("</section>")
    p.append(f"<script>{JS}</script></body></html>")
    return "".join(p)


def main() -> None:
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    shots, out = Path(sys.argv[1]), Path(sys.argv[2])
    page = build(shots)
    out.write_text(page, encoding="utf-8")
    print(f"{out}: {len(page) // 1024} KB")


if __name__ == "__main__":
    main()
