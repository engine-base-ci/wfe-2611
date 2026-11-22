#!/usr/bin/env python3
"""段 10b（チケットの整理）の下絵の頁（1 枚の HTML・写しは data: で埋め込む・外の物を読み込まない）を作る。

  python3 07_functional/段10b-整理/下絵の頁の作り手.py <写しの置き場（mock-shots.mjs の出す場所）> <出す先>
状態の並び・番号・名前・製品の時点は apps/web/app/(dev)/dev/mock/f9b/mocks.tsx から読む（手で書き写さない）。
代表に聞くことは頁に載せない（PM が問い合わせで聞く）。段 12 の 下絵の頁の作り手.py と同じ形（状態を番号つきで並べ、幅 375 と 1440 の写し）。
"""
import base64
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MOCK_DIR = ROOT / "apps/web/app/(dev)/dev/mock/f9b"
MOCK_FILES = ("mocks.tsx",)
ENTRY = re.compile(
    r'\{\s*id: "([^"]+)",\s*no: "([^"]+)",\s*screen: "[^"]+",\s*ps: "([^"]+)",\s*label: "([^"]+)",'
)

# まとまり（番号の頭）ごとの題
GROUPS = {
    "1": "AI との会話で前のチケットを見つけて引用する",
    "2": "引用して作る面に下書き",
    "3": "繰り返しの気づき（チケット一覧のいちばん上）",
    "4": "チケットを消すと整理からも外れる",
    "5": "人が昔のチケットを探す（上の帯の探す欄）",
}
PARTS = [("画面に出る所（どれも前から在る画面に足すだけ）", ("1", "2", "3", "4", "5"))]
PS_NAME = {"PS0": "PC をつないでいない", "PS2": "PC がつながって分身が動く"}

# キャンバスに絵が無い（この段は全部）。字は全部仮
NEW: set[str] = set()
ALL_TEMP = True

LEAD = (
    "チケットは一生残る記録。中身は変えずに、AI が裏でチケットを整理し（フォルダ・目次・繰り返しの型。人に見せる木は作らない）、"
    "それを使って前にやった同じようなことを見つけて引用し、似たチケットを作り、繰り返しの仕事に気づかせます。"
)
DECIDED = [
    "整理（フォルダ・目次・繰り返しの型）は裏で探すための仕組みだけ。木や目次の画面は作らない（代表 2026-11-22）",
    "人が昔のチケットを探すのは、今の探す欄と一覧。本文の言葉でも当たるように足すだけ",
    "整理は本人の PC の AI がやる。PC がつながっていない間は仕分け待ちに貯め、つながったら進める（決定 §99）",
    "AI は目次と言葉で何度か探して読んで選ぶ。探した数と時間を記録し、多くなったら意味で探す仕組み（Ruri）を足す（決定 §98・§99）",
    "見られないチケットの中身は、会話・気づき・AI に渡す物のどこにも出ない（フォルダや型の名前も、見られるチケットがある時だけ）",
    "人がチケットを消すと、すぐ整理から外れる。30 日以内に戻すと、また整理される（決定 §151）",
    "引用して作るときは、作る面に下書きを入れて開く。作るのは人",
]
TEMP = [
    "キャンバスに絵が無いので、15 の状態の字は全部仮です",
    "繰り返しの気づきは、チケット一覧のいちばん上のカードに置いた",
    "会話の吹き出しと入力欄は見本の形（本物は段 6 で作る会話の部品に、カードを差し込む）",
]
ONLY_375: set[str] = set()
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


def entries() -> list[tuple[str, str, str, str]]:
    found = []
    for f in MOCK_FILES:
        found += ENTRY.findall((MOCK_DIR / f).read_text(encoding="utf-8"))
    if not found:
        raise SystemExit(f"{MOCK_DIR} の状態が読めない")
    unknown = sorted(NEW - {sid for sid, *_ in found})
    if unknown:
        raise SystemExit(f"NEW に一覧に無い状態: {unknown}")
    return found


def build(shots: Path) -> str:
    rows_all = entries()
    measure = json.loads((shots / "measure.json").read_text(encoding="utf-8"))
    over = [f'{r["id"]}@{r["w"]}:{r["over"]}' for r in measure["states"] if r["over"] > 0]
    clip = [f'{r["id"]}@{r["w"]}' for r in measure["states"] if r.get("clipped")]
    offs = [f'{r["id"]}@{r["w"]}' for r in measure["states"] if r.get("offs")]
    hid = [f'{r["id"]}@{r["w"]}' for r in measure["states"] if r.get("buttonsSeen") is False]
    e = html.escape
    groups: dict[str, list[tuple[str, str, str, str]]] = {}
    for sid, no, ps, label in rows_all:
        groups.setdefault(no.split("-")[0], []).append((sid, no, ps, label))
    p = [
        '<!DOCTYPE html><html lang="ja"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<title>段 10b 下絵</title><style>{CSS}</style><body data-w=\"both\">"
        f"<h1>段 10b（チケットの整理）の下絵：{len(groups)} のまとまり・{len(rows_all)} の状態（2026-11-22）</h1>"
        f'<section><p class="lead">{e(LEAD)}</p>'
        "<p>本番と同じ部品で並べた形です。キャンバスに絵が無いので、画面の字は全部仮です。"
        "この段は作る順でまだ先なので、詳細のチケットはまだ書いていません（下絵と聞くことを先に見てもらうため）。</p></section>"
    ]
    p.append(f"<section><h2>下絵で仮に置いた物（違えば直します）</h2><ul>{items([e(t) for t in TEMP])}</ul></section>")
    p.append(f"<section><h2>決まっていること（この下絵の元）</h2><ol>{items([e(t) for t in DECIDED])}</ol></section>")
    p.append('<section><h2>状態の一覧（番号を押すと、その図へ）</h2>')
    for title, keys in PARTS:
        p.append(f'<h4>{e(title)}</h4><ul class="toc">')
        for g in keys:
            for sid, no, _ps, label in groups.get(g, []):
                p.append(f'<li><a href="#{sid}"><b>{no}</b>{e(label)}</a></li>')
        p.append("</ul>")
    p.append(
        f'<p class="meta" style="margin-top:12px">横のはみ出し（幅 375・768・1440 × {len(rows_all)} の状態）：'
        f'{"0（全部）" if not over else "あり " + " ".join(over)}。字の切れ：{"0" if not clip else " ".join(clip)}。アイコン・丸／四角の選択と字の上下の中心のずれ 1px 超え：{"0" if not offs else " ".join(offs)}。小窓のボタンが画面の外：{"0" if not hid else " ".join(hid)}。写しは幅 375 と 1440。図は押すと原寸になります。</p></section>'
    )
    p.append(
        '<div class="bar"><span>幅の切り替え</span>'
        '<button type="button" data-w="both" aria-pressed="true">両方</button>'
        '<button type="button" data-w="1440" aria-pressed="false">パソコン</button>'
        '<button type="button" data-w="375" aria-pressed="false">スマホ</button></div>'
    )
    for title, keys in PARTS:
        p.append(f"<h3>{e(title)}</h3>")
        for g in keys:
            rows = groups.get(g, [])
            if not rows:
                continue
            p.append(f'<section id="g{g}"><h2>{g}. {e(GROUPS[g])}</h2>')
            for sid, no, ps, label in rows:
                tag = "【字は仮】" if (ALL_TEMP or sid in NEW) else ""
                widths = (375,) if sid in ONLY_375 else (375, 1440)
                p.append(
                    f'<div id="{sid}"><h4>{no}　{e(label)} <small>{sid}</small></h4>'
                    f'<p class="what">{tag}{e(PS_NAME.get(ps, ps))}の時点。</p>'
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
