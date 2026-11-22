#!/usr/bin/env python3
"""段 12（F11 取引先と回す）の下絵の頁（1 枚の HTML・写しは data: で埋め込む・外の物を読み込まない）を作る。

  python3 07_functional/段12-F11/下絵の頁の作り手.py <写しの置き場（mock-shots.mjs の出す場所）> <出す先>
状態の並び・番号・名前・製品の時点は apps/web/app/(dev)/dev/mock/f11/mocks-cu.tsx・mocks-cp.tsx から読む（手で書き写さない）。
代表に聞くことは載せない（PM が別に渡す）。頁の頭に崩れの検査（.ticket-flow/tools/mock_audit.mjs）の数を載せる（写しの置き場の audit.json）。段 10 の 下絵の頁の作り手.py と同じ形（状態を番号つきで並べ、幅 375 と 1440 の写し）。
"""
import base64
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MOCK_DIR = ROOT / "apps/web/app/(dev)/dev/mock/f11"
MOCK_FILES = ("mocks-cu.tsx", "mocks-cp.tsx")
ENTRY = re.compile(
    r'\{\s*id: "([^"]+)",\s*no: "([^"]+)",\s*screen: "[^"]+",\s*ps: "([^"]+)",\s*label: "([^"]+)",'
)

# まとまり（番号の頭）ごとの題
GROUPS = {
    "1": "取引先の一覧と、取引先を足す",
    "2": "取引先のページ",
    "3": "人と見せ方・先方の人を招く",
    "4": "届いた依頼",
    "5": "チケットの詳細から検収を頼む",
    "20": "クライアントの場所：はじめの画面",
    "21": "クライアントの場所：依頼を出す",
    "22": "クライアントの場所：依頼のやり取り",
    "23": "クライアントの場所：進んでいる仕事",
    "24": "クライアントの場所：検収する",
}
PARTS = [
    ("会社の側（取引先・届いた依頼・検収を頼む）", ("1", "2", "3", "4", "5")),
    ("取引先の人の側（クライアントの場所）", ("20", "21", "22", "23", "24")),
]
PS_NAME = {"PS0": "PC をつないでいない", "PS2": "PC がつながって分身が動く"}

# キャンバスに絵が無く、描き手が仮に描いた状態（字も仮）。代表に先に見てもらう
NEW = {
    "cl-added", "cl-page-tickets", "cl-share-to-view", "cl-share-remove",
    "rq-list", "rq-accepted", "rq-declined", "rq-ask", "rq-ask-error", "rq-decline", "rq-decline-error",
    "ac-remind", "ac-reminded", "ac-cancel", "ac-visible",
    "pt-home-viewer", "pt-home-empty", "pt-home-loading", "pt-home-failed", "pt-home-notice",
    "pt-welcome", "pt-welcome-viewer", "pt-session-expired",
    "pt-new-ps0", "pt-new-empty", "pt-new-attach-bad", "pt-new-saving", "pt-new-failed", "pt-new-sent", "pt-new-viewer",
    "pt-req", "pt-req-accepted", "pt-req-declined", "pt-req-viewer", "pt-req-other",
    "pt-work", "pt-work-hidden",
    "pt-review-fix-bad", "pt-review-saving", "pt-review-failed", "pt-review-done-ok", "pt-review-done-fix",
    "pt-review-answered", "pt-review-withdrawn", "pt-review-expired", "pt-review-viewer", "pt-review-failed-load",
}

LEAD = (
    "取引先の依頼を受けて、やり取りと検収まで 1 か所で回す（会社の側）。取引先の人は、依頼を出し、進みと成果物を見て OK を返す（クライアントの場所）。"
)
DECIDED = [
    "取引先はワークスペースに 1 社 1 つ。担当グループをいくつでも付けられ、先方の人と決まりは共通（D-128.54）",
    "先方に見せるのは「見せる」にした物だけ。既定は社内だけ。確認項目・決定ログ・分身の記録は見せられない。本文は 1 枚の文書として見せるか社内だけか（D-128.53・D-128.100）",
    "依頼は「依頼」として届き、受けたらチケットになる。断ることもできる（D-125.123）",
    "会社が「確認してもらう」を押すと、先方が OK／直してほしい を返せる。OK がそのチケットの完了の条件（D-125.124）",
    "先方が依頼を書いている間、担当の PC がつながっていれば分身が足りないことを聞く。答えなくても出せる（D-128.101）",
    "先方の人の役割は「依頼できる」「見るだけ」。先方へのメールはリンクだけ（D-128.53・D-128.103）",
]
TEMP = [
    "キャンバスに絵が無い状態の字（取引先を足した後・依頼を受ける／断る小窓・検収の帯・催促・見るだけの人・招待を受けた直後・やり取り・進んでいる仕事の 1 件）",
    "PC が無いときの分身の案の所の字「PC がつながると分身が案を出します」",
    "先方の添付の数（1 つ 20MB・1 依頼 5 つまで）",
    "取引先の決まりの札は字のまま並べ、「決まりを足す」は押せない形（聞くこと 1 の答えで決める）",
    "一覧の「すべて 6」に合わせて、キャンバスに無い 2 社（有限会社アオイ・株式会社ミライ）を足した",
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
    # 崩れの検査（.ticket-flow/tools/mock_audit.mjs）の数。写しと同じ置き場の audit.json
    audit = json.loads((shots / "audit.json").read_text(encoding="utf-8"))
    e = html.escape
    groups: dict[str, list[tuple[str, str, str, str]]] = {}
    for sid, no, ps, label in rows_all:
        groups.setdefault(no.split("-")[0], []).append((sid, no, ps, label))
    p = [
        '<!DOCTYPE html><html lang="ja"><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<title>段 12 下絵</title><style>{CSS}</style><body data-w=\"both\">"
        f"<h1>段 12（取引先と回す）の下絵：{len(groups)} のまとまり・{len(rows_all)} の状態（2026-11-22）</h1>"
        f'<section><p class="lead">{e(LEAD)}</p>'
        "<p>本番と同じ部品で並べた形です。字の多くはキャンバスのとおり。キャンバスに絵が無い状態は字も仮です。"
        "この段は作る順でまだ先なので、詳細のチケットはまだ書いていません（下絵を先に見てもらうため）。</p></section>"
    ]
    kinds = [
        ("over", "横のはみ出し"),
        ("cut", "右端で切れた字・箱"),
        ("vfold", "字が 1 字ずつ縦に折れた"),
        ("touch", f"くっつき（箱どうし {audit['thresholds']['gap']}px 未満・字と箱や枠の内側 {audit['thresholds']['inner']}px 未満）"),
        ("edge", f"画面の左右の端との余白が {audit['thresholds']['edge']}px 未満"),
        ("bfold", "ボタン・札の短い字の折れ"),
        ("align", "丸・四角の選択の印と字の 1 行目のずれ（1px 超）"),
        ("fixed", "上・下の固定の帯と中身の重なり"),
    ]
    p.append(
        f'<section class="ask"><h2>崩れの検査の数（{audit["states"]} の状態 × 幅 {"・".join(map(str, audit["widths"]))}・全部 0 で合格）</h2>'
        '<div class="tw"><table><tr><th>見たこと</th><th>数</th></tr>'
        + "".join(f"<tr><td>{e(t)}</td><td>{audit['totals'][k]}</td></tr>" for k, t in kinds)
        + "</table></div><p>余白の決まりは正本（DESIGN-kaname.md の spacing）から読んでいます。"
        "数のほかに、状態ごとの実寸の写しを 1 枚ずつ目で見ました。</p></section>"
    )
    new = [(sid, no, label) for sid, no, _ps, label in rows_all if sid in NEW]
    p.append(
        f'<section class="ask"><h2>先に見てほしい絵（キャンバスに絵が無かった {len(new)} 状態・字は仮）</h2><ul class="toc">'
        + "".join(f'<li><a href="#{sid}"><b>{no}</b>{e(label)}</a></li>' for sid, no, label in new)
        + "</ul><p>違う所があれば言ってください。無ければこの形で作ります。</p></section>"
    )
    # 代表に聞くことはこの頁に載せない（2026-11-22 PM：聞くことは PM が別に渡す）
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
        f'{"0（全部）" if not over else "あり " + " ".join(over)}。写しは幅 375 と 1440。図は押すと原寸になります。</p></section>'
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
                tag = "【キャンバスに絵が無い・字は仮】" if sid in NEW else ""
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
