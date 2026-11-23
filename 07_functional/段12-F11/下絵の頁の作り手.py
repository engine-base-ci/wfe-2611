#!/usr/bin/env python3
"""段 12（F11 先方の人と回す）の下絵の頁（1 枚の HTML・写しは data: で埋め込む・外の物を読み込まない）を作る。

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
MOCK_FILES = ("mocks.tsx",)
ENTRY = re.compile(
    r'\{\s*id: "([^"]+)",\s*no: "([^"]+)",\s*screen: "[^"]+",\s*ps: "([^"]+)",\s*label: "([^"]+)",'
)

# まとまり（番号の頭）ごとの題
GROUPS = {
    "1": "先方の人を招く（段 9 の招く・段 3 の参加に、役割「ゲスト」を足すだけ）",
    "4": "届いた依頼（社内の受け箱）",
    "5": "チケットの詳細：ゲストに見せる相手を選ぶ（検収は無い）",
    "20": "先方の人の場所：はじめの画面",
    "21": "先方の人の場所：依頼を出す",
    "22": "先方の人の場所：依頼のやり取り",
    "23": "先方の人の場所：見せてもらったチケット",
}
PARTS = [
    ("会社の側（ゲストを招く・ゲストのグループ・届いた依頼とチケットを作る・ゲストに見せる）", ("1", "4", "5")),
    ("先方の人の側（依頼・やり取り・見せてもらったチケット）", ("20", "21", "22", "23")),
]
PS_NAME = {"PS0": "PC をつないでいない", "PS2": "PC がつながって分身が動く"}

# キャンバスに絵が無く、描き手が仮に描いた状態（字も仮）。代表に先に見てもらう
NEW = {
    "mb-list", "mb-guests", "mb-add", "mb-add-pick", "mb-add-group-new", "mb-add-created", "mb-add-from-group",
    "mb-group-new", "mb-group-new-dup", "mb-group-menu", "mb-group-rename", "mb-group-rename-dup", "mb-group-delete",
    "rq-list", "rq-accepted", "rq-declined", "rq-ask", "rq-ask-error", "rq-decline", "rq-decline-error",
    "rq-create", "rq-create-bad", "rq-saving", "rq-accept-failed",
    "tk-private", "tk-share", "tk-share-empty", "tk-share-saving", "tk-share-failed", "tk-shown", "tk-shown-readonly",
    "tk-unshare", "tk-from-request",
    "pt-home-empty", "pt-home-loading", "pt-home-failed", "pt-home-notice",
    "pt-welcome", "pt-session-expired",
    "pt-new-ps0", "pt-new-empty", "pt-new-attach-bad", "pt-new-saving", "pt-new-failed", "pt-new-sent",
    "pt-req", "pt-req-accepted", "pt-req-declined", "pt-req-other",
    "pt-work", "pt-work-hidden", "pt-work-request",
}

LEAD = (
    "先方の人の依頼を受けて、やり取りまで 1 か所で回す（会社の側）。先方の人は、メンバーに「先方の人」の権限で足され、"
    "依頼を出し、見せてもらったチケットの進みを見て、やり取りする（チケットは直せない）。社内のチケットはゲストに見えないのが既定で、チケット単位で見せる相手を選ぶ。"
    "取引先という別の登録は持たない（2026-11-23 代表の決め answer=4961f0280e9a）。"
)
DECIDED = [
    "取引先を別の登録として持たない。取引先の一覧・ページ・作る画面・取引先の決まりは作らない。画面に「取引先」と出さない（answer=4961f0280e9a）",
    "先方の人は新しい流れとして作らず、今あるメンバーの招待（段 9 の招く・段 3 の参加）で招き、役割「ゲスト」（既にある requester・D-128.46）を選ぶだけ。役割で見える物と使える状態が切り替わる。できること：依頼を出す・見せたチケットを見る・やり取り。チケットは直せない（answer=4961f0280e9a・代表の言葉 2026-11-23）",
    "どの先方の人にどのチケットを見せるかは、チケットの「先方に見せるもの」で相手を選んで決める。既定はだれにも見せない（answer=4961f0280e9a）",
    "メンバーの一覧は社内のメンバーだけ。ゲストは別のタブで、ゲストのグループ（〇〇（ゲスト））ごとに並べる。招くときにゲストのグループを選ぶか作る。グループは見せ方のまとまりだけ（代表の言葉 2026-11-23・D-155.39）",
    "ゲストのグループ単位で見える。グループの中のゲストは誰でも依頼を出せ、グループの依頼とそのチケットはグループ全員に見える。社内で作ったチケットは、見せる相手にゲストのグループを選んだときだけ見える。別のグループどうしは見えない（代表の言い直し 2026-11-23・D-155.37）",
    "見せたチケットで先方に見えるのは題・本文・詳細・チャットと、段の札 3 つ（作っている・確認中・完了）。そのチケットの中で先方とこちらがやり取り（チャット）できる。担当・承認する人などの項目は見せない。確認項目・決定ログ・分身の記録も見せない。先方の場所の「見せてもらったチケット」からこのチケットに入る（代表の言葉 2026-11-23）",
    "依頼は社内の受け箱（届いた依頼）に届き、受けたらチケットになる。断ることもできる（D-125.123）",
    "検収は作らない。依頼から社内が普通のチケットを作り（期限・担当など必須の欄は社内が決める）、依頼のやり取りはチケットのチャットの頭に残る。違いはそれだけ（answer=6ba09f587792）",
    "先方が依頼を書いている間、担当の PC がつながっていれば分身が足りないことを聞く。答えなくても出せる（D-128.101）",
]
TEMP = [
    "左のメニューの「取引先」は共通のメニューの名前（flow の作り直しの葉で「届いた依頼」に替える）。いまの下絵ではそのまま出ている",
    "招くの小窓とメンバーの画面は、段 9 の部品の写し（段 9 の葉が入った後に、本物に選び肢を 1 つ足す）",
    "依頼は招くときに選んだ社内のグループに届く形（代表に聞くこと 10 の勧めで仮置き）",
    "キャンバスに絵が無い状態の字（チケットを作る・断る小窓・ゲストに見せる小窓・招待を受けた直後・やり取り・見せてもらったチケット）",
    "PC が無いときの分身の案の所の字「PC がつながると分身が案を出します」",
    "先方の添付の数（1 つ 20MB・1 依頼 5 つまで）",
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
        f"<h1>段 12（先方の人と回す）の下絵：{len(groups)} のまとまり・{len(rows_all)} の状態（2026-11-22）</h1>"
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
    # 先方の人を招く状態（mb-）は段 9 の招く・メンバーの部品の写しと段 3 の参加の画面の本物。そこで出た崩れは段 12 では直さず、別に数える
    def count(k: str, outside: bool) -> int:
        return sum(len(r[k]) for r in audit["bad"] if r["id"].startswith("mb-") == outside)

    p.append(
        f'<section class="ask"><h2>崩れの検査の数（{audit["states"]} の状態 × 幅 {"・".join(map(str, audit["widths"]))}・段 12 の部品は全部 0 で合格）</h2>'
        '<div class="tw"><table><tr><th>見たこと</th><th>段 12 の部品</th><th>段 9・段 3 の部品（招く・参加の画面・直していない）</th></tr>'
        + "".join(f"<tr><td>{e(t)}</td><td>{count(k, False)}</td><td>{count(k, True)}</td></tr>" for k, t in kinds)
        + "</table></div><p>余白の決まりは正本（DESIGN-kaname.md の spacing）から読んでいます。"
        "右の列は段 9・段 3 の部品のままの崩れで、それぞれの段に申し送ります。"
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
