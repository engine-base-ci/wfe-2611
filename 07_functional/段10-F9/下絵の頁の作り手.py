#!/usr/bin/env python3
"""段 10 の下絵 v2（作り直し 2026-11-21）の頁（1 枚の HTML・写しは data: で埋め込む・外の物を読み込まない）を作る。

  python3 07_functional/段10-F9/下絵の頁の作り手.py <写しの置き場（mock-shots.mjs の出す場所）> <出す先>
状態の並び・番号・名前は apps/web/app/(dev)/dev/mock/f9/mocks.tsx の MOCKS から読む（手で書き写さない）。
段 5 の下絵 v2 の頁と同じ形（状態を番号つきで並べ、幅 375 と 1440 の写し）に、状態の一覧と幅の切り替えを足した。
"""
import base64
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MOCKS = ROOT / "apps/web/app/(dev)/dev/mock/f9/mocks.tsx"
ENTRY = re.compile(r'\{\s*id: "([^"]+)",\s*no: "([^"]+)",\s*screen: "[^"]+",\s*label: "([^"]+)",')

# まとまり（番号の頭）ごとの題
GROUPS = {
    "1": "ナレッジ：木とページ",
    "2": "ナレッジ：ページを書いている",
    "3": "「必ず守る」の印",
    "4": "上の棚に上げる",
    "5": "承認する側の一覧",
    "6": "グループを選んで共有",
    "7": "写して直す",
    "8": "似たページ",
    "9": "管理：見直すページ",
    "10": "空・読み込み・失敗・見られない",
    "11": "狭い幅（スマホ・タブレット）",
    "12": "チケット：始める前",
    "13": "チケット：進めている間",
    "14": "チケット：完了にするとき",
    "15": "設定：種別",
    "16": "設定：状態",
    "17": "設定：項目",
    "18": "メンバー",
}
PARTS = [
    ("ナレッジ（主の画面）", range(1, 12)),
    ("チケットの側に出る分（段 5・段 6 の詳細に足す物だけ）", range(12, 15)),
    ("設定（管理者）とメンバー", range(15, 19)),
]

# 状態ごとの「だれが・どこで・何が起きるか」
WHAT = {
    "kn-tree": "管理者の高本さんが、会社の棚のページを読んでいる。左は木（IDE の左と同じ）で、棚は 3 つ：会社／グループ（入っている営業と、受託開発から共有された物）／自分。棚の下はフォルダとページ。右はページで、上の帯に場所・「必ず守る」・「直す」・「…」、その下に題名・1 行の説明（AI に渡す目次になる）・本文・足元に最後に直した人と AI が開いた数。木の上の「ページ｜管理」は管理者とマネージャーにだけ出る。複数の会社に入っている人は、左上で会社を切り替えると木ごと替わる。",
    "kn-write": "鈴木さんが、自分の棚にページを書いている。題名・1 行の説明（下に「AI は毎回、題名とこの 1 行だけを読み、要るときにページを開きます」）・本文。本文は段 5 のチケットの本文と同じ書き心地（道具の帯・Markdown を貼ると変換）。枠に色は付けず、右上に「自動で保存しました」「やめる」「書き終える」。入れる形は、どのページもこの 1 つだけ。",
    "kn-must": "高本さんが、会社の棚の「経費の精算」に「必ず守る」を付けた直後。上の帯の「必ず守る」が押し込んだ形になり、題名の下に「AI に毎回このページを全部渡します。チケットの確認項目にも入ります」。木の行にも盾の印が付く。",
    "kn-must-full": "「必ず守る」を付けようとしたが、会社の棚の上限に届いていた。中央の小窓に「会社の『必ず守る』は 30 個までです」と、いま付いているページの一覧。どれかの「外す」を押すと付けられる。",
    "kn-raise": "鈴木さんが、自分の棚のページで「上の棚に上げる」を押した。小窓に、上げる先（営業の棚）・承認する人（営業のマネージャーの佐藤さん）・入れるフォルダ・ひとこと。「上げるのを頼む」を押す。会社の棚に上げるときは、承認する人が管理者になる。",
    "kn-raise-waiting": "頼んだ後。ページの題名の下に帯「営業の棚に上げるのを頼んでいます／佐藤さんの承認を待っています」と「取り下げる」。木の行に時計の印。承認されるまで、営業の棚には出ない。",
    "kn-raise-declined": "断られた。帯に、だれが・いつ・理由。「直してもう一度頼む」か「このお知らせを消す」。木の行に戻りの印。",
    "kn-approvals": "営業のマネージャーの佐藤さんが、木の上の「管理」を押して「承認待ち」を開いた。上の棚に上げる頼み（個人 → 営業）と、ほかのグループからの共有の頼みが 1 枚ずつ並ぶ。どこからどこへ・題名・1 行の説明・ひとこと・似たページがあればその注意。「中身を見る」「断る…」「承認する」。3 枚目は「断る…」を押した形で、理由を書かないと断れない。",
    "kn-share": "佐藤さんが、営業のページで「グループを選んで共有」を押した。見せるグループにチェックを付ける（もう共有しているグループは「共有している」）。元は 1 つのままで、営業で直すと共有先にも効く。相手のグループのマネージャーが承認すると見える。フォルダごとの共有も同じ小窓。",
    "kn-shared-view": "受託開発の田中さんから見た形。グループの棚に、営業のフォルダが「共有」の印つきで出る。ページの題名の下に「営業から共有されたページです。直せるのは営業のマネージャーです」。直せないので、主のボタンは「写して直す」。",
    "kn-copy": "鈴木さんが、会社のページを「写して直す」で自分の棚に写した。写しの上に「どのページの写しか」と「元のページを開く」。元が「必ず守る」のページなので「食い違う所は、会社のページが効きます」と出る。木の行に写しの印。",
    "kn-similar": "鈴木さんが新しいページを書いて「書き終える」を押したら、似たページが見つかった。中央の小窓に、似たページの題名・場所・1 行の説明と「開く」。「戻って直す」か「このまま作る」。上の棚に上げるのを頼むときも、同じ小窓が出る（主のボタンは「このまま頼む」）。",
    "kn-review": "管理者の高本さんが「管理 › 見直すページ」を開いた。1 枚の画面に 3 つ：使われていないページ（AI が 90 日のあいだ 1 度も開いていない）／食い違っているページ（上の棚と下の棚で違うことが書いてある。どこが違うかを 1 行）／よく破られる決まり（この 30 日に AI が守れなかった数の多い順。「書き方を直す」でそのページを直す）。",
    "kn-empty": "まだ 1 枚も無い会社。木は 3 つの棚だけが出て、右に「まだページがありません」と「最初のページを書く」。",
    "kn-loading": "読み込み中。木は薄い帯、右は回る印。",
    "kn-failed": "ページを読めなかった。右に、何が起きたか・次の一手・番号（エラーの正本の文）。木はそのまま使える。",
    "kn-noaccess": "見られないページのリンクを開いた（鈴木さんが、共有されていない受託開発のページを開いた）。右に「この画面を見る権限がありません」と「マネージャーに頼む」（エラーの正本の文）。無言の空の画面にしない。",
    "kn-drawer": "幅 1023 以下。本文の上に「木を開く」といまの場所が出て、押すと木が左から引き出しで出る（この写しは開いた形）。外をタップか × で閉じる。パソコンの幅は 1 と同じなので、写しは幅 375 だけ。",
    "kn-more": "【代表がまだ見ていない絵・字は仮】ページの上の帯の「…」を押した形。メニューに「前の版を見る」「リンクをコピー」「別のフォルダへ動かす」「消す…」が並ぶ。",
    "kn-add": "【代表がまだ見ていない絵・字は仮】木の「＋」を押した形。1 つの小窓「ページかフォルダを足す」で、足す物（ページ／フォルダ）・題名か名前・入れる場所を決める。ページは「書き始める」で書く画面へ、フォルダは「足す」で木に出る。",
    "kn-move": "【代表がまだ見ていない絵・字は仮】「…」の「別のフォルダへ動かす」を押した小窓。同じ棚の中のフォルダから行き先を選ぶ。",
    "kn-delete": "【代表がまだ見ていない絵・字は仮】「…」の「消す…」を押した確かめの小窓。消すと木から消え、元に戻す画面は作らない。「必ず守る」が付いている・上げるのを頼んでいる・共有しているページは、先に外してからでないと消せない。",
    "kn-versions": "【代表がまだ見ていない絵・字は仮】「…」の「前の版を見る」を押した小窓。書き終えるたびに残る版を、だれが・いつ直したかと一緒に読める。読むだけで、前の版に戻す操作は作らない。",
    "tk-guard": "高本さんがチケットで「AI に任せる」を押した直後。右のパネルの「やり取り」に、AI が「このチケットで守る物」を書き込む：必ず守るのページ（確認項目に入れた）と、目次から選んで開いたページ。ここに無いページが要るときは、人がやり取りに書いて足す。別の AI での突き合わせは入れていない。",
    "tk-opened": "AI が進めている間。12 の一覧は 1 行に畳まれ、AI が開いたページは 1 行ずつやり取りに残る（どのページを・どの棚の物かを・いつ）。機械で分かる確かめは機械が見て、守れていなかった決まりがあれば 1 行出る（この数が 9 の「よく破られる決まり」に出る）。",
    "tk-blocked": "右のパネルの「項目」の確認項目。必ず守るのページから入った行には「ナレッジ：ページの名前」が小さく付く。必ず守るから入った行にチェックの付いていない物が残ったまま「完了にする」を押すと、中央の小窓「まだ完了にできません」に残りが並び、完了には進めない。人が足した確認項目は、残っていても止めず注意の 1 行だけ。メールを送るなど外に出る操作は、チェックとは別に人の承認。",
    "set-kinds": "管理者が「ワークスペースの管理 › チケットの設定」の「種別」を開いた。左に種別の並び（色の点・名前）、右に選んだ種別の 名前・色（8 つから選ぶ）・本文のひな形。ひな形は、作る面で例として入るだけ（書く人は消してよい）。前の「チケットの形（区画を足す）」は無い。",
    "set-stages": "「状態」のタブ。チケットの状態（作業の段）の 名前・色・並び。左のつまみで並べ替え、「直す」で名前と色を変える（この写しは「先方の返事待ち」を直している形）。始めの状態と終わりの状態は消せない。",
    "set-fields": "「項目」のタブ。会社が足す項目の並びと、選んだ項目の 名前・型（1 行・複数行・数・日付・1 つ選ぶ・複数選ぶ・チェック）・選ぶ物・必須か・説明・どの種別で出すか。",
    "set-field-add": "【代表がまだ見ていない絵・字は仮】「項目」のタブで「項目を足す」を押した小窓。名前・型・選ぶ物・必須か・説明・どの種別で出すか（既定は全部にチェック）。足した直後は一覧に出て、その項目が選ばれる。",
    "set-field-delete": "【代表がまだ見ていない絵・字は仮】項目を消す確かめの小窓。その項目に値が入っているチケットの数と「値が見えなくなります。消すと元に戻せません」を見せてから消す。",
    "mem-groups": "メンバーの画面。グループごとに 1 行（人数・招待中・マネージャー）で並び、グループを押すと、そのグループのメンバーが出る（この写しは営業を開いた形）。1 人 1 行の形は段 9 のまま。",
}
ONLY_375 = {"kn-drawer"}

ASK_MD = Path(__file__).resolve().parent / "代表に聞くこと.md"


def ask_rows() -> list[list[str]]:
    """代表に聞くこと.md の表（# ・聞くこと・実例・勧め・当たる葉）を読む（手で書き写さない）。"""
    rows = []
    for line in ASK_MD.read_text(encoding="utf-8").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 5 and cells[0].isdigit():
            rows.append(cells)
    if not rows:
        raise SystemExit(f"{ASK_MD} の表が読めない")
    return rows


def rich(text: str) -> str:
    t = html.escape(text)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    return re.sub(r"`(.+?)`", r"<code>\1</code>", t)


DECIDED = [
    "AI に従わせたいことは全部ナレッジ。物ごとに画面を分けず、IDE の左のようなフォルダの木で整理する。入れる形は 1 つ（自由なページ）",
    "下の棚の物を上の棚に上げるときは、上の棚を管理する人の承認（個人 → グループはマネージャー、グループ → 会社は管理者。断るときは理由）",
    "個人から見える 1 つの木に、会社・グループ・自分の物が貯まる。複数の会社に入っている人は、会社ごとに木が替わる",
    "「必ず守る」のページだけ毎回全部 AI に渡す。それ以外は題名と 1 行の説明の目次だけを渡し、AI が要るページを開く。食い違いは 会社 › グループ › 個人。似たページは書くとき・上げるときに出す",
    "守らせ方は 4 つ：始める前に AI が守る物の一覧を出す／機械で分かる物は機械が見る／全部にチェックが付くまで完了に進めない・外に出る操作は人の承認／破られた決まりを数えて管理者に見せる（別の AI の突き合わせは入れない）",
    "グループのナレッジは「グループを選んで共有」。元は 1 つ・相手のグループのマネージャーが承認",
    "会社・グループのページは、自分の棚に写して直せる。どのページの写しかは残る。「必ず守る」は写しても上が効く",
    "（11/22）業務の型は、物としては無くす。種別の本文のひな形と、ナレッジのページで受ける",
    "（11/22）「必ず守る」の上限は 会社 30・グループ 20・個人 10、1 ページは 2,000 字ほどまで（数は運営の側で後から変えられる）",
    "（11/22）画面の言葉は「グループ」にそろえる",
    "（11/22）完了を止めるのは「必ず守る」から入った確認項目だけ。人が足した物は注意だけ",
    "（11/22）上の棚に上げて承認されたら、ページは上の棚に移る（自分の棚には残らない）",
]
TEMP = [
    "使われていないページ＝AI が 90 日のあいだ 1 度も開いていないページ／よく破られる決まり＝この 30 日の数の多い順（日数は仮）",
    "似たページの小窓は「書き終える」「上げるのを頼む」を押したときに出る",
    "木の上の「ページ｜管理」は、管理者とマネージャーにだけ出る（マネージャーに出るのは自分のグループの分）",
    "承認待ちの間は「上の棚に上げる」を出さず、帯の「取り下げる」だけにした",
    "幅 1023 以下（タブレット・スマホ）は、木を引き出しにした",
    "「ワークスペースの管理」の中の「決まり」は「チケットの設定」（種別・状態・項目）に替えた（決まりはナレッジに入るため）",
    "状態：始めの状態と終わりの状態は消せない（名前と色は変えられる）。種別と状態の色は、正本の見分けの色 8 つから選ぶ",
    "チケットのやり取りに「守れていなかった決まりが 1 つ … AI が直した」の 1 行を出した（これを数えて 9 に出す）",
    "確認項目の行に、どのページから入ったかを小さく出した（ナレッジ：請求書の送り方）",
    "画面に出る文は全部「仮」",
]
CHANGED = [
    "前の下絵は 232 の状態（決まり・守ること・上に回す決まり・チケットの形・区画・業務の型・記憶 … と物ごとに画面）でした。これをやめ、<b>ナレッジ 1 つ</b>（木とページ）にしました。全部で 18 のまとまり・25 の状態です。",
    "決まり・守ること・やり方は、ナレッジの中のフォルダとページになります（入れる形は自由なページ 1 つ。1 行・条件の組み立て・5 つの欄の入力は無くしました）。",
    "設定に残るのは、種別（名前・色・本文のひな形）・状態（名前・色・並び）・項目の 3 つだけ。「チケットの形（区画を足す）」は無くしました。",
    "メンバーは、グループごとに 1 行で並べ、グループを押すとメンバーが出る形にしました。",
]

CSS = (
    "body{font-family:system-ui,sans-serif;margin:24px;background:#f4f5f8;color:#1b2030;line-height:1.6}"
    "section{background:#fff;border-radius:10px;padding:16px;margin:0 0 18px}h1{font-size:20px}"
    "h2{font-size:16px;margin:0 0 6px}h3{font-size:18px;margin:28px 0 10px}h4{font-size:14px;margin:14px 0 6px}"
    "small{color:#667;font-weight:400}p,li,td,th{font-size:14px}p{margin:0 0 10px}"
    ".r{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}figure{margin:0}"
    "img{border:1px solid #dde;border-radius:6px;height:auto;max-width:100%;cursor:zoom-in}"
    "img.big{width:auto!important;max-width:none;cursor:zoom-out}figure:has(img.big){overflow:auto;max-width:100%}"
    "figcaption{font-size:12px;color:#667}.what{background:#eef3fb;border-radius:6px;padding:8px 12px}"
    ".lead{font-size:15px;font-weight:600}.meta{font-size:12px;color:#556}"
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
    data = base64.b64encode((shots / f"{sid}-{w}.jpg").read_bytes()).decode()
    name = "スマホ（幅 375）" if w == 375 else "パソコン（幅 1440）"
    return (
        f'<figure data-w="{w}"><img alt="{sid} 幅 {w}" width="{SHOW[w]}" src="data:image/jpeg;base64,{data}">'
        f"<figcaption>{name}</figcaption></figure>"
    )


def items(rows: list[str]) -> str:
    return "".join(f"<li>{r}</li>" for r in rows)


def build(shots: Path) -> str:
    entries = ENTRY.findall(MOCKS.read_text(encoding="utf-8"))
    if not entries:
        raise SystemExit(f"{MOCKS} の MOCKS が読めない")
    missing = [i for i, _, _ in entries if i not in WHAT]
    if missing:
        raise SystemExit(f"説明（WHAT）の無い状態: {missing}")
    measure = json.loads((shots / "measure.json").read_text(encoding="utf-8"))
    over = [f'{r["id"]}@{r["w"]}:{r["over"]}' for r in measure["states"] if r["over"] > 0]
    e = html.escape
    groups: dict[str, list[tuple[str, str, str]]] = {}
    for sid, no, label in entries:
        groups.setdefault(no.split("-")[0], []).append((sid, no, label))

    p = [
        '<!DOCTYPE html><html lang="ja"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<title>段 10 下絵 v2</title><style>{CSS}</style><body data-w=\"both\">"
        f"<h1>段 10（会社のやり方を整える）の下絵 v2（足した 7 状態つき）：{len(groups)} のまとまり・{len(entries)} の状態（2026-11-22）</h1>"
        '<section><p class="lead">やりたいことは 1 つ：AI がチケットを不備なく進められるよう、会社・グループ・個人のナレッジを貯めて、AI が読んで守る。</p>'
        f"<ul>{items(CHANGED)}</ul></section>"
    ]
    new = [(sid, no, label) for sid, no, label in entries if WHAT[sid].startswith("【代表がまだ見ていない絵")]
    p.append(
        '<section class="ask"><h2>先に見てほしい絵（前に見せた下絵に無かった ' + str(len(new)) + " 状態・字は仮）</h2><ul>"
        + "".join(f'<li><a href="#{sid}"><b>{no}</b>　{e(label)}</a></li>' for sid, no, label in new)
        + "</ul><p>違う所があれば言ってください。無ければこの形で作ります。</p></section>"
    )
    asks = ask_rows()
    p.append(
        f'<section class="ask"><h2>代表に聞くこと（{len(asks)} 個・全部「勧め」で進めています。違う所だけ言ってください）</h2>'
        '<div class="tw"><table><tr><th>#</th><th>聞くこと</th><th>実例</th><th>勧め（この形で作る）</th></tr>'
    )
    for n, q, ex, rec, _leaf in asks:
        p.append(f"<tr><td>{n}</td><td>{rich(q)}</td><td>{rich(ex)}</td><td>{rich(rec)}</td></tr>")
    p.append("</table></div></section>")
    p.append(f"<section><h2>下絵で仮に置いた物（違えば直します）</h2><ul>{items([e(t) for t in TEMP])}</ul></section>")
    p.append(f"<section><h2>代表が決めたこと（この下絵の元）</h2><ol>{items([e(t) for t in DECIDED])}</ol></section>")

    p.append('<section><h2>状態の一覧（番号を押すと、その図へ）</h2>')
    for title, rng in PARTS:
        p.append(f'<h4>{e(title)}</h4><ul class="toc">')
        for g in rng:
            for sid, no, label in groups.get(str(g), []):
                p.append(f'<li><a href="#{sid}"><b>{no}</b>{e(label)}</a></li>')
        p.append("</ul>")
    p.append(
        f'<p class="meta" style="margin-top:12px">横のはみ出し（幅 375・768・1440 × {len(entries)} の状態）：'
        f'{"0（全部）" if not over else "あり " + " ".join(over)}。写しは幅 375 と 1440。図は押すと原寸になります。</p></section>'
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
                widths = (375,) if sid in ONLY_375 else (375, 1440)
                p.append(
                    f'<div id="{sid}"><h4>{head} <small>{sid}</small></h4><p class="what">{e(WHAT[sid])}</p>'
                    f'<div class="r">{"".join(figure(shots, sid, w) for w in widths)}</div></div>'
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
