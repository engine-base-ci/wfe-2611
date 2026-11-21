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
 "f4v2-create-template": "種別「タスク」を選んだ直後。上から 種別・題名／項目（担当者・期限・優先度、会社が必須にした支払期日・PJコード）／目的（必須）／完了の条件（必須）／「ほかの項目」（畳んだ形）／本文（道具の帯と、見出しと薄い字の説明のひな形）。主ボタンは足元の「作る」だけ。",
 "f4v2-create-free": "本文を自由に書いた所。見出し・太字・色つきの字・蛍光・表・チェックの行・引用・画像が文書として入っている。目的と完了の条件も書いてある。",
 "f4v2-create-more": "「ほかの項目」を開いた形。開始日・予定時間・親・節目・取引先・AI に任せるか（まだ使えない形）・知らせる人、会社が足した必須でない項目（請求額・分類）が出る。",
 "f4v2-create-custom": "会社が足せる項目の 7 つの型：短い文字・長い文章・数・日付・1 つ選ぶ・複数選ぶ・チェック。項目ごとに必須の赤い＊と説明の一文。必須のもの（支払期日・PJコード）は最初から見える側に、そうでないものは「ほかの項目」の中に出る。",
 "f4v2-create-missing": "「作る」を押したあと。目的・完了の条件・必須の項目（PJコード）の下に赤い理由が出る。本文は止めない。",
 "f4v2-detail-new": "詳細：作った直後。右に項目の並び（取引先・節目・AI に任せるか（まだ使えない形）・会社の項目）。左に 目的・完了の条件・本文（文書として見える）。成果物・決定ログ・申し送りは 1 件も無いので、場所ごと出ていない。",
 "f4v2-detail-worked": "詳細：AI や人が進めた後。成果物（請求書.pdf）・決定ログ 2 件・申し送り 1 件が、在るときだけ現れる。",
 "f4v2-detail-editing": "詳細：本文を直している。紺の枠・道具の帯・「書きかけ」・自動で保存しました・「やめる」「書き終える」。目的と完了の条件は別の欄なので、本文を直している間も読める。",
 "f4v2-specs": "詳細：確認項目（テスト仕様）。種類の札（① 機械・② AI・③ 人）。人も項目を足せる。「AI の案を出す」は AI が無い時点では押せない形。",
 "f4v2-complete": "「完了にする」の小窓。本文に未チェックが 2 つ残っている注意。「戻って付ける」か「このまま完了にする」を人が決める（止めない）。",
 "f4v2-versions": "版と差分。「目的」「完了の条件」「本文」のどれかを選んで、版を比べる。戻すと新しい版ができ、確認の結果が古くなる。",
}
DECIDED = [
 ("1", "本文は全部自由な 1 枚の文書。種別のひな形が最初に入るだけ。AI がちゃんとできたかの確かめは別に持つ"),
 ("2", "チケットは「項目（形の決まった欄）」と「本文（自由な文書）」の 2 つ。必須や形の決まりは項目で守る"),
 ("3", "会社が足す項目は 短い文字・長い文章・数・日付・1 つ選ぶ・複数選ぶ・チェック。項目ごとに必須・説明の一文・出す種別"),
 ("4", "目的と完了の条件は 2 つとも項目（必須・中は自由）。ここから確認項目を作って機械が流す"),
 ("5", "成果物・決定ログ・申し送りは、出来たときだけ詳細に現れる（無い間は場所ごと出さない）"),
 ("6", "確認項目は、人も AI も作れる"),
 ("7", "実施事項は本文の中に自由に書く。完了にするとき未チェックが残っていたら、注意を出して人が決める"),
 ("8", "用意する項目は製品の仕組みが読む物だけ（カテゴリー・発生バージョンは用意しない）。作る面で最初から見えるのは 題名・種別・担当者・期限・優先度・目的・完了の条件・本文・会社が必須にした項目。残りは「ほかの項目」に畳む"),
]
PM = [
 "分類の軸は、会社が足す項目の「1 つ選ぶ」の 1 つにまとめる（下絵では「分類」）",
 "版と差分は「目的」「完了の条件」「本文」それぞれに持つ",
 "本文の道具は 太字・斜体・文字の色・見出し・箇条書き・チェック・表・画像・引用・コード・リンク。Markdown を貼ると変換",
 "種別を選ぶと本文に見出しと薄い字の説明のひな形が入る。ひな形の見出しは消しても止めない",
 "作るときに止めるのは必須の項目（題名・種別・目的・完了の条件・会社が必須にした項目）だけ。本文は止めない",
 "AI に任せる前・完了の時の確認項目の扱いは決定済みのまま",
 "AI が無い時点の物（AI に任せるか・AI の案を出す・分身と話す）は隠さず、グレーで押せない形（まだ使えません）",
]
ASK = [
 ("1", "「ほかの項目」の畳み方", "項目の箱の中の一番下に、1 行の開閉で置いた（畳んだ形では 目的・完了の条件の下）", "別の箱に分けると画面が伸びて、本文が遠くなるため"),
 ("2", "目的・完了の条件の置き場所", "担当者・期限・優先度の下、本文の上。どちらも広い入力欄で、必須の赤い＊と説明の一文つき", "項目なので本文と別の欄にしたが、本文の直前に置くと「目的 → 条件 → 本文」の順で読める"),
 ("3", "会社が必須にした項目（支払期日・PJコード）の置き場所", "最初から見える項目の中、優先度の下に並べた。必須でない物は「ほかの項目」の中", "決め 8 のとおり。必須だけが最初から見える"),
 ("4", "詳細の項目の並び", "今の詳細と同じ右のパネルに 担当・日付と時間・つながり（優先度・取引先・節目・親）・会社の項目 の 4 つ。AI に任せるかは押せない形", "Backlog は項目を本文の上に並べるが、本文を広く使うため右に置いた。上に出す案もある"),
 ("5", "本文の道具の帯", "作る面は常に出す。詳細は「直す」を押したときだけ出る（読むときは文書だけ）", "読む画面は文書として読みやすくするため"),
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
     "<section><h2>前の下絵から変えた所</h2><ul><li>本文を「区画ごとに形の決まった入力欄（文章・箇条書き・チェックリスト・表・日付）」にするのをやめ、<b>項目（形の決まった欄）＋目的＋完了の条件＋自由な本文</b>にしました（Backlog の「課題の追加」と同じ考え方）。</li><li>本文は 1 枚の自由な文書。見出し・太字・文字の色・表・チェック・画像を、見たまま直せます（下絵では道具の帯と、文書として描いた本文で見せています）。</li><li>会社が足す項目を 7 つの型で持てます。実施事項は本文の中に書き、完了のとき未チェックが残っていれば注意を出します。</li><li>成果物・決定ログ・申し送りは、出来たときだけ詳細に現れます。</li></ul></section>",
     "<section><h2>代表が決めた 8 つ</h2><table><tr><th>#</th><th>決め</th></tr>" + "".join(f"<tr><td>{a}</td><td>{E(b)}</td></tr>" for a, b in DECIDED) + "</table></section>",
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
