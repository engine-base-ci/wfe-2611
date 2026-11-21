#!/usr/bin/env python3
"""段 5 の下絵 v2（項目＋目的＋完了の条件＋自由な本文）の頁を 1 枚の HTML に作る。
使い方：python3 下絵v2の頁を作る.py <写しの置き場> <出す先.html>（写しは mock-shots.mjs が f4v2 から撮ったもの。状態の並びは f4v2/mocks.tsx から読む）"""
import base64, html, io, json, re, sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
MOCKS = ROOT / "apps/web/app/(dev)/dev/mock/f4v2/mocks.tsx"
E = html.escape
WHAT = {
 "f4v2-create-template": "Backlog の「課題の追加」と同じ並び。頭に見出しと主ボタン「作る」（1 か所）、小さく「親チケットを決める」、種別、題名（1 行・幅いっぱい）、題名のすぐ下に大きな本文の欄（道具の帯つき。中は種別のひな形：見出し「目的」「完了の条件」「実施事項」「前提と制約」「参考」と薄い字の説明）、「つながりを足す」の 1 行、項目の表（2 列・左に薄い字の名前、右に入力）、会社が足した項目（1 列・必須は赤い＊・説明の一文）、ファイルを置く枠（まだ使えない形）、知らせる人。本文の上に「ひな形が入っています。消しても構いません」と「ひな形を消す」。項目の表の最後（会社の項目の上）に「確認項目」の行（0 件のときは 1 行の説明と「＋ 確認項目を足す」）。「目的」「完了の条件」の別の欄は無く、本文の中の見出しだけです。",
 "f4v2-create-blank": "「ひな形を消す」を押して、白紙から自由に書いた本文（見出しなし・普通の文章と箇条書きだけ）。ひな形の上の注意書きは出なくなり、確認項目は 2 件入れてある。",
 "f4v2-create-free": "本文を自由に書いた所。見出し・箇条書き・太字・色つきの字・蛍光・表・チェックの行・引用・画像が文書として入っている。確認項目は 4 件（機械・AI・人の札つき・外す・足す）。",
 "f4v2-create-long": "本文を長く書いたとき。本文の欄が画面の主役になり、項目の表・会社の項目は本文の下に続く（邪魔にならない）。",
 "f4v2-create-custom": "会社が足せる項目の 7 つの型：短い文字・長い文章・数・日付・1 つ選ぶ・複数選ぶ・チェック。左に名前（必須は赤い＊）、右に入力、その下に説明の一文（Backlog のカスタム属性と同じ形）。",
 "f4v2-create-missing": "「作る」を押したあと。題名と、会社が必須にした項目（支払期日・PJコード）の下に赤い理由が出る。本文は止めない。",
 "f4v2-detail-new": "詳細：作った直後。左は題名と本文の文書（「目的」「完了の条件」は文書の中の見出し）。右のパネルに項目の並び（取引先・節目・AI に任せるか（まだ使えない形）・会社の項目）。成果物・決定ログ・申し送りは 1 件も無いので、場所ごと出ていない。",
 "f4v2-detail-worked": "詳細：AI や人が進めた後。成果物（請求書.pdf）・決定ログ 2 件・申し送り 1 件が、在るときだけ現れる。",
 "f4v2-detail-editing": "詳細：本文を直している。紺の枠・道具の帯・書きかけ・自動で保存しました・「やめる」「書き終える」。",
 "f4v2-specs": "詳細：確認項目は右のパネルの項目の中に置く。ここは開いた形（1 件ずつ 確かめること・判定する人の札（機械／AI／人）・外す、「＋ 確認項目を足す」、「AI の案を出す」は AI が無い時点では押せない形）。閉じた形は「4 件 ・ 開く」。",
 "f4v2-complete": "「完了にする」の小窓。本文に未チェックが 2 つ残っている注意。「戻って付ける」か「このまま完了にする」を人が決める（止めない）。",
 "f4v2-nospecs": "「AI に任せる」を押したが確認項目が 0 件。「確認項目がありません。足すか、使わない理由を書いてください」と出て止まる（理由を書く欄つき）。PC がつながり AI が使える時点の画面。",
 "f4v2-versions": "版と差分（本文）。版を選んで比べる。戻すと新しい版ができ、確認の結果が古くなる。",
 "f4v2-versions-items": "版と差分（項目の変更）。期限・担当者・会社の項目などの変更を比べる。",
}
DECIDED = [
 ("1", "本文は全部自由な 1 枚の文書。種別のひな形が最初に入るだけ。AI がちゃんとできたかの確かめは別に持つ"),
 ("2", "チケットは「項目（形の決まった欄）」と「本文（自由な文書）」の 2 つ。必須や形の決まりは項目で守る"),
 ("3", "会社が足す項目は 短い文字・長い文章・数・日付・1 つ選ぶ・複数選ぶ・チェック。項目ごとに必須・説明の一文・出す種別"),
 ("4", "（9 で改めた）目的と完了の条件は別の欄にせず、本文の中の見出しにする。確認項目は項目の表に置く（10 で改めた）"),
 ("5", "成果物・決定ログ・申し送りは、出来たときだけ詳細に現れる（無い間は場所ごと出さない）"),
 ("6", "確認項目は、人も AI も作れる"),
 ("7", "実施事項は本文の中に自由に書く。完了にするとき未チェックが残っていたら、注意を出して人が決める"),
 ("8", "（9 で改めた）用意する項目は製品の仕組みが読む物だけ（カテゴリー・発生バージョンは用意しない）。「ほかの項目」の畳みはやめ、全部を項目の表に出す"),
 ("9", "作る面は Backlog と同じ並び：種別 → 題名 → 大きな本文 1 つ（中に「目的」「完了の条件」の見出し）→ 項目の表（2 列）→ 会社が足した項目 → ファイル → 知らせる人 → 作る。（AI に任せるときの本文の点検は 10 で改めた）"),
 ("10", "本文は判断の対象にしない。確認項目（テスト仕様）は項目の表の中の 1 つの項目（作る面も詳細も）。「AI に任せる」を押したとき確認項目が 0 件なら、足すか使わない理由を書くまで止まる。本文のひな形は書き方の例だと一目で分かるようにし、消せる"),
]
PM = [
 "分類の軸は、会社が足す項目の「1 つ選ぶ」の 1 つにまとめる（下絵では「分類」）",
 "版と差分は「本文」と「項目の変更」の 2 つ",
 "本文の道具は 太字・斜体・文字の色・見出し・箇条書き・チェック・表・画像・引用・コード・リンク。Markdown を貼ると変換",
 "種別を選ぶと本文に見出し 5 つと薄い字の説明のひな形が入る。注意書き「消しても、自由に書き換えても構いません」と「ひな形を消す」つき",
 "作るときに止めるのは必須の項目（題名・種別・会社が必須にした項目）だけ。本文は止めない",
 "AI が無い時点の物（AI に任せるか・AI の案を出す・分身と話す）は隠さず、グレーで押せない形（まだ使えません）",
 "確認項目が 0 件で「AI に任せる」を押すと、足すか使わない理由を書くまで止まる（本文は点検しない）",
]
ASK = [
 ("1", "「作る」を足元にも置くか", "頭の 1 か所だけにした（1 画面に主ボタンは 1 つ）", "Backlog は上下 2 か所。本文が長いと戻るのが大変なので、足元にも置くなら足元の側を主ボタンにして頭は副ボタンにする案もある"),
 ("2", "項目の表の組み方", "状態｜担当者、優先度｜節目、開始日｜期限、予定時間｜実績時間、親｜取引先。AI に任せるかは最後の 1 行（押せない形）", "Backlog と同じ 2 列。左右の並びは決めどおりにしたが、使う頻度で入れ替える案もある"),
 ("3", "会社が足した項目の置き場所", "項目の表の下、1 列。必須の物も同じ並びの中で赤い＊で示す", "必須だけを本文の上に出す案もあるが、Backlog 同様に本文を先にした"),
 ("4", "詳細の項目の置き場所（確認項目を含む）", "今の詳細と同じ右のパネル。確認項目もその中（閉じた形は「N 件・開く」）", "Backlog は本文の上に並べる。本文を広く使うため右に置いた"),
 ("5", "本文の道具の帯", "作る面は常に出す。詳細は「直す」を押したときだけ出る", "読む画面は文書として読みやすくするため"),
]
def jpeg(path, width, q):
    im = Image.open(path).convert("RGB")
    if width and im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    b = io.BytesIO(); im.save(b, "JPEG", quality=q, optimize=True)
    return "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
def build(shots, q, wide):
    states = re.findall(r'\{ id: "([^"]+)", screen: "[^"]+", label: "([^"]+)"', MOCKS.read_text(encoding="utf-8"))
    ms = json.loads((shots / "measure.json").read_text(encoding="utf-8"))
    over = [f"{m['id']}@{m['w']}:{m['over']}" for m in ms if m["over"] > 0 or m.get("tabsOver", 0) > 0]
    o = ['<!DOCTYPE html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>段 5 下絵 v2</title>',
     "<style>body{font-family:system-ui,sans-serif;margin:24px;background:#f4f5f8;color:#1b2030;line-height:1.6}section{background:#fff;border-radius:10px;padding:16px;margin:0 0 18px}h1{font-size:20px}h2{font-size:16px;margin:0 0 6px}small{color:#667;font-weight:400}p,li,td,th{font-size:14px}.r{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}figure{margin:0}img{border:1px solid #dde;border-radius:6px;height:auto;max-width:100%}figcaption{font-size:12px;color:#667}.what{background:#eef3fb;border-radius:6px;padding:8px 12px;margin:0 0 10px}.meta{font-size:12px;color:#556}table{border-collapse:collapse;width:100%}td,th{border-top:1px solid #e3e6ee;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f7f8fb}</style>",
     f"<h1>段 5（チケットを作って中身を決める）の下絵 v2：{len(states)} の状態（2026-11-21）</h1>",
     "<section><h2>前の下絵から変えた所</h2><ul><li>最初の v2 は「項目 → 目的 → 完了の条件 → 本文」と箱を並べ、3 つの箱を埋めるフォームになっていました。これをやめ、<b>Backlog の「課題の追加」と同じ並び</b>（種別 → 題名 → 大きな本文 1 つ → 項目の表 → 会社が足した項目 → ファイル → 知らせる人）に作り直しました。</li><li>「目的」「完了の条件」は別の欄にせず、本文の中の見出し（ひな形に最初から入る）にしました。</li><li>「ほかの項目」の畳みはやめ、項目は全部、本文の下の表（2 列）に出しています。</li><li>最新の決め（10）：本文は判断の対象にしない（点検の状態は消しました）。確認項目は項目の表の中の 1 項目にし（作る面も詳細も）、0 件で「AI に任せる」を押した状態を足しました。本文のひな形は例だと分かる注意書きと「ひな形を消す」を足し、消して白紙から書いた状態も足しました。</li></ul></section>",
     "<section><h2>代表が決めた 10 個</h2><table><tr><th>#</th><th>決め</th></tr>" + "".join(f"<tr><td>{a}</td><td>{E(b)}</td></tr>" for a, b in DECIDED) + "</table></section>",
     "<section><h2>PM が決めた物（違えば直します）</h2><ul>" + "".join(f"<li>{E(x)}</li>" for x in PM) + "</ul></section>",
     "<section><h2>見て決めてほしい所（作っていて迷った所）</h2><table><tr><th>物</th><th>下絵のおすすめ</th><th>理由・別の案</th></tr>" + "".join(f"<tr><td>{a}. {E(b)}</td><td>{E(c)}</td><td>{E(d)}</td></tr>" for a, b, c, d in ASK) + "</table></section>",
     f"<section><p class=\"meta\">横のはみ出し（幅 375・768・1440 × {len(states)} の状態）：{'0（全部）' if not over else E(' '.join(over))}。写しは幅 375 と 1440。</p></section>"]
    for i, (sid, label) in enumerate(states, 1):
        o.append(f'<section id="{E(sid)}"><h2>{i}. {E(label)} <small>{E(sid)}</small></h2><p class="what">{E(WHAT[sid])}</p><div class="r"><figure><img alt="{E(sid)} 幅 375" width="260" src="{jpeg(shots / f"{sid}-375.png", None, q)}"><figcaption>幅 375</figcaption></figure><figure><img alt="{E(sid)} 幅 1440" width="720" src="{jpeg(shots / f"{sid}-1440.png", wide, q)}"><figcaption>幅 1440</figcaption></figure></div></section>')
    o.append("</html>")
    return "".join(o)
shots = Path(sys.argv[1])
for q, wide in ((80, None), (72, 1200), (65, 1000)):
    t = build(shots, q, wide)
    if len(t.encode()) <= 10 * 1024 * 1024: break
Path(sys.argv[2]).write_text(t, encoding="utf-8")
print(sys.argv[2], f"{len(t.encode())/1024/1024:.1f}MB")
