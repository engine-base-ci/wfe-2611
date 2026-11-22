#!/usr/bin/env python3
"""段 11（F10 人とアカウントを管理する）の下絵の頁（1 枚の HTML・写しは data: で埋め込む・外の物を読み込まない）を作る。

  python3 07_functional/段11-F10/下絵の頁の作り手.py <写しの置き場（mock-shots.mjs の出す場所）> <出す先>
状態の並び・番号・名前は apps/web/app/(dev)/dev/mock/f10/mocks.tsx の MOCKS から、
当たる葉は 切り方.md 1 章の表の「下絵の状態」の列から、聞くことは 代表に聞くこと.md の表から読む（手で書き写さない）。
段 10 の 07_functional/段10-F9/下絵の頁の作り手.py と同じ形。
"""
import base64
import html
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
MOCKS = ROOT / "apps/web/app/(dev)/dev/mock/f10/mocks.tsx"
ASK_MD = HERE / "代表に聞くこと.md"
CUT_MD = HERE / "切り方.md"
ENTRY = re.compile(r'\{\s*id: "([^"]+)",\s*no: "([^"]+)",\s*screen: "[^"]+",\s*label:\s*"([^"]+)",')

GROUPS = {
    "1": "メンバー（グループごとの並び・役割・招待）",
    "2": "グループと層",
    "3": "メンバーの 1 人",
    "4": "記録と書き出し",
    "5": "ワークスペースの設定",
    "6": "自分の設定：プロフィール・メール・抜ける",
    "7": "自分の設定：ログインと安全（端末）",
    "8": "自分の設定：知らせ",
    "9": "右上の自分のメニュー・左上の切り替え",
}
PARTS = [
    ("ワークスペースの管理（管理者と、権限を付けた人）", range(1, 6)),
    ("自分の設定（だれでも）", range(6, 10)),
]
# キャンバスに絵が無く、まとめ役が仮に描いた状態（代表に聞くこと.md の「先に見てもらう絵」と同じ）
NO_CANVAS = {
    "gr-layer-add", "gr-layers",
    "md-move", "md-also", "md-perm", "md-suspend", "md-resume", "md-2fa-reset", "md-failed",
    "lg-mine", "lg-export", "lg-export-running", "lg-export-ready", "lg-empty", "lg-failed",
    "st-name-error", "st-no-access", "mb-no-access",
    "me-email", "me-email-error", "me-email-sent", "me-email-done", "me-session-revoke",
    "me-notify-copy", "me-notify-failed", "me-name-error",
}

DECIDED = [
    "1 人が複数のグループに入れる（主の所属＋兼ねる）。アカウントは 1 人 1 つ。グループごとに役割を分けられる",
    "役割は 管理者・マネージャー（配る・承認する・記憶を確かめる）・メンバー・閲覧のみ。必要な人だけ「できること」を個別に足す・外す",
    "招く・役割を変える・外すのは、管理者と、その権限を付けた人だけ。役割・グループ・できること・止める・外す・「誰ができるか」を変えるときは本人確認を取り直す（15 分以内なら省く）",
    "外すと、その人の個人の記憶・会話・預けたログイン情報・PC の接続・出した招待はすぐ消える。やり取り・決定ログ・成果物は残り、名前もそのまま出る。30 日のあいだに同じメールで招き直すと、グループと役割だけ戻る",
    "ワークスペースを消すときは、消える物を見せ、先に書き出せて、名前を打って確かめ、本人確認。14 日は取り消せる",
    "自分の設定のプロフィールは、欄をその場で直してすぐ保存（保存のボタンは置かない）。名前は 100 字・呼ばれ方は 20 字。メールを変えるときは新しいアドレスに確かめのメール",
    "記録：会社全体は権限を付けた人（既定は管理者）が見る。自分の操作と自分が関わるチケットの記録は誰でも見られる。契約中はずっと残す",
    "知らせは受け箱と、読んでいない物だけを 30 分ごとにまとめたメール（静かにする時間・いま止める）",
    "キャンバスに在る物は、まだ作らない物でも隠さず、押せない形（グレー）で出す（プランと支払い・請求書・依頼の届け先・消したチケットを戻す・使った量 など）",
]
TEMP = [
    "画面に出る文は全部「仮」。キャンバスに絵が無い状態（下の一覧で【絵なし・仮】と付けた物）は、まとめ役が今の部品で仮に描いた",
    "メンバーの並びは、段 10 の「グループごとに 1 行・押すと中のメンバー」の形を土台にし、段 9・段 10 でグレーだった物（役割の ▾・行の「⋯」・＋ グループ・このグループに招く・送り直す・知らせる）を押せる形にした",
    "本人確認の取り直しが要る操作は、足のボタンを「本人確認して〇〇」にした",
    "「2 段階認証を戻す」「自分の使った量」「プランを変える」は押せない形（聞くこと 2）",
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
    ".lead{font-size:15px;font-weight:600}.meta{font-size:12px;color:#556}.tag{color:#b45309;font-weight:600}"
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


def table_rows(md: Path, ncells: int) -> list[list[str]]:
    rows = []
    for line in md.read_text(encoding="utf-8").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == ncells and re.fullmatch(r"(\d+|K-\d+)", cells[0]):
            rows.append(cells)
    return rows


def leaf_of_state() -> dict[str, str]:
    """切り方.md 1 章の表（番号・中身・種・依存・下絵の状態）から、状態 → 葉 を引く。"""
    out: dict[str, str] = {}
    for cells in table_rows(CUT_MD, 5):
        for sid in re.split(r"[・、\s]+", cells[4]):
            if re.fullmatch(r"[a-z]+-[a-z0-9-]+", sid):
                out[sid] = cells[0]
    return out


def rich(text: str) -> str:
    t = html.escape(text)
    t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
    return re.sub(r"`(.+?)`", r"<code>\1</code>", t)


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
    leaf = leaf_of_state()
    lost = [sid for sid, _, _ in entries if sid not in leaf]
    if lost:
        raise SystemExit(f"切り方.md の表に当たる葉が無い状態: {lost}")
    asks = table_rows(ASK_MD, 5)
    if not asks:
        raise SystemExit(f"{ASK_MD} の表が読めない")
    measure = json.loads((shots / "measure.json").read_text(encoding="utf-8"))
    over = [f'{r["id"]}@{r["w"]}:{r["over"]}' for r in measure["states"] if r["over"] > 0]
    hidden = [f'{r["id"]}@{r["w"]}' for r in measure["states"] if r.get("buttonsSeen") is False]
    e = html.escape
    groups: dict[str, list[tuple[str, str, str]]] = {}
    for sid, no, label in entries:
        groups.setdefault(no.split("-")[0], []).append((sid, no, label))

    p = [
        '<!DOCTYPE html><html lang="ja"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<title>段 11 下絵</title><style>{CSS}</style><body data-w=\"both\">"
        f"<h1>段 11（人とアカウントを管理する）の下絵：{len(groups)} のまとまり・{len(entries)} の状態（2026-11-22）</h1>"
        '<section><p class="lead">管理者が、人を招き・グループと役割を決め・止め・外し、何が起きたかを記録で追い、ワークスペースの設定を整える。'
        "だれでも、自分の名前・メール・端末・知らせを自分で整える。</p>"
        "<p>どれも本番と同じ部品で描いた画面の写しです。段 11 は作る順で 2 つ以上先なので、いまは下絵と聞くことまで。"
        "見てもらって違う所を直してから、チケットを書きます。</p></section>"
    ]
    new = [(sid, no, label) for sid, no, label in entries if sid in NO_CANVAS]
    p.append(
        f'<section class="ask"><h2>特に見てほしい絵（キャンバスに絵が無く、仮に描いた {len(new)} 状態）</h2><ul>'
        + "".join(f'<li><a href="#{sid}"><b>{no}</b>　{e(label)}</a></li>' for sid, no, label in new)
        + "</ul><p>違う所があれば言ってください。無ければこの形で作ります。</p></section>"
    )
    p.append(
        f'<section class="ask"><h2>代表に聞くこと（{len(asks)} 個・全部「勧め」で進めます。違う所だけ言ってください）</h2>'
        '<div class="tw"><table><tr><th>#</th><th>聞くこと</th><th>実例</th><th>勧め（この形で作る）</th></tr>'
    )
    for n, q, ex, rec, _leaf in asks:
        p.append(f"<tr><td>{n}</td><td>{rich(q)}</td><td>{rich(ex)}</td><td>{rich(rec)}</td></tr>")
    p.append("</table></div></section>")
    p.append(f"<section><h2>下絵で仮に置いた物（違えば直します）</h2><ul>{items([e(t) for t in TEMP])}</ul></section>")
    p.append(f"<section><h2>もう決まっていること（この下絵の元・聞きません）</h2><ol>{items([e(t) for t in DECIDED])}</ol></section>")

    p.append('<section><h2>状態の一覧（番号を押すと、その図へ）</h2>')
    for title, rng in PARTS:
        p.append(f'<h4>{e(title)}</h4><ul class="toc">')
        for g in rng:
            for sid, no, label in groups.get(str(g), []):
                tag = ' <span class="tag">【絵なし・仮】</span>' if sid in NO_CANVAS else ""
                p.append(f'<li><a href="#{sid}"><b>{no}</b>{e(label)}</a>{tag}</li>')
        p.append("</ul>")
    p.append(
        f'<p class="meta" style="margin-top:12px">横のはみ出し（幅 375・768・1440 × {len(entries)} の状態）：'
        f'{"0（全部）" if not over else "あり " + " ".join(over)}。小窓の足のボタンが画面の外：'
        f'{"0" if not hidden else " ".join(hidden)}。写しは幅 375 と 1440。図は押すと原寸になります。</p></section>'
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
                note = "キャンバスに絵が無く、仮に描いた。" if sid in NO_CANVAS else "キャンバスの絵から描いた。"
                p.append(
                    f'<div id="{sid}"><h4>{no}　{e(label)} <small>{sid}</small></h4>'
                    f'<p class="what">{e(note)}作る葉（仮）：{e(leaf[sid])}</p>'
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
