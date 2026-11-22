#!/usr/bin/env python3
"""段 6 の下絵の頁（1 枚の HTML・写しは data: で埋め込む・外の物を読み込まない）を作る。

  python3 07_functional/段6-F5/下絵の頁の作り手.py <写しの置き場（mock-shots.mjs の出す場所）> <出す先>
状態の並び・名前・持ち主の葉は apps/web/app/(dev)/dev/mock/f5/mocks.tsx の MOCKS から読む（手で書き写さない）。
決め（代表に聞くこと・まとめ役が決めた事）は 07_functional/段6-F5/代表に聞くこと.md をそのまま頁の頭に載せる。
段 10 の 07_functional/段10-F9/下絵の頁の作り手.py と同じ形（状態を番号つきで並べ、幅 375 と 1440 の写し）。
"""
import base64
import html
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MOCKS = ROOT / "apps/web/app/(dev)/dev/mock/f5/mocks.tsx"
ASK = ROOT / "07_functional/段6-F5/代表に聞くこと.md"
ENTRY = re.compile(r'\{ id: "([^"]+)", screen: "([^"]+)", ps: "([^"]+)", label: "([^"]+)", ticket: "([^"]+)" \}')

# 状態の頭 → まとまりの題（並びの順）
GROUPS = [
    ("stop-", "A. AI を止める・承認待ちを止める"),
    ("withdraw-", "A. 承認を取り下げる"),
    ("checks-", "B. 確認項目（AI が確かめた・人が確かめた・まだ）"),
    ("selfedit-", "C. 自分で直す"),
    ("return-", "C. 差し戻す（次は誰が直すか）"),
    ("dry-", "D. 試し打ち（自分宛）"),
    ("queue-filter-", "E. 承認待ち：絞り込みと並べ替え"),
    ("history-", "E. 承認待ち：決めた履歴"),
    ("focus-", "E. 承認待ち：続けて裁く"),
    ("complete-", "完了の後（ナレッジに残す）"),
    ("create-delegate-", "作って AI に任せる"),
    ("room-", "F. 分身の部屋：ようす"),
    ("done-", "F. 分身の部屋：やったこと"),
    ("talk-", "G. 自分の AI と話す（部屋の「話す」）"),
    ("tk-talk-", "G. チケットの右のパネルで話す"),
]
PS = {"PS0": "PS0 PC がまだ", "PS2": "PS2 使っている", "PS3": "PS3 PC が閉じている"}


def group_of(sid: str) -> str:
    best = ""
    for head, _ in GROUPS:
        if sid.startswith(head) and len(head) > len(best):
            best = head
    return best


def img(shots: Path, sid: str, w: int) -> str:
    p = shots / f"{sid}-{w}.jpg"
    if not p.exists():
        return f'<p class="miss">写しが無い（{html.escape(p.name)}）</p>'
    b = base64.b64encode(p.read_bytes()).decode()
    return f'<figure class="w{w}"><figcaption>幅 {w}</figcaption><img loading="lazy" src="data:image/jpeg;base64,{b}" alt="{html.escape(sid)} 幅 {w}"></figure>'


def md_to_html(md: str) -> str:
    out, in_list = [], False
    for line in md.splitlines():
        t = html.escape(line)
        t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
        t = re.sub(r"`(.+?)`", r"<code>\1</code>", t)
        if line.startswith("- "):
            if not in_list:
                out.append("<ul>")
                in_list = True
            out.append(f"<li>{t[2:]}</li>")
            continue
        if in_list:
            out.append("</ul>")
            in_list = False
        if line.startswith("## "):
            out.append(f"<h3>{t[3:]}</h3>")
        elif line.startswith("# "):
            out.append(f"<h2>{t[2:]}</h2>")
        elif line.strip():
            out.append(f"<p>{t}</p>")
    if in_list:
        out.append("</ul>")
    return "\n".join(out)


def main() -> None:
    shots, dest = Path(sys.argv[1]), Path(sys.argv[2])
    states = ENTRY.findall(MOCKS.read_text(encoding="utf-8"))
    if not states:
        sys.exit("mocks.tsx の MOCKS に状態が無い")
    measure = {}
    mp = shots / "measure.json"
    if mp.exists():
        for r in json.loads(mp.read_text(encoding="utf-8"))["states"]:
            measure.setdefault(r["id"], []).append(r)
    by_group: dict[str, list] = {h: [] for h, _ in GROUPS}
    for s in states:
        by_group.setdefault(group_of(s[0]), []).append(s)
    toc, body, n = [], [], 0
    for head, title in GROUPS:
        rows = by_group.get(head) or []
        if not rows:
            continue
        body.append(f'<h2 id="g-{html.escape(head)}">{html.escape(title)}</h2>')
        toc.append(f'<li><a href="#g-{html.escape(head)}">{html.escape(title)}</a>（{len(rows)}）</li>')
        for sid, screen, ps, label, ticket in rows:
            n += 1
            over = [f'{r["w"]}:{r["over"]}' for r in measure.get(sid, []) if r.get("over")]
            warn = f'<span class="warn">はみ出し {", ".join(over)}</span>' if over else ""
            body.append(
                f'<section class="state" id="{html.escape(sid)}"><div class="head"><b>{n}.</b> {html.escape(label)}'
                f' <code>{html.escape(sid)}</code> <span class="ps">{html.escape(PS.get(ps, ps))}</span>'
                f' <span class="tk">画面 {html.escape(screen)}・葉 {html.escape(ticket)}</span>{warn}</div>'
                f'<div class="shots">{img(shots, sid, 375)}{img(shots, sid, 1440)}</div></section>'
            )
    ask = md_to_html(ASK.read_text(encoding="utf-8")) if ASK.exists() else "<p>代表に聞くこと.md が無い</p>"
    css = (
        "body{font-family:system-ui,'Hiragino Sans',sans-serif;margin:0;padding:24px;color:#1d1d1f;background:#f6f6f4;line-height:1.6}"
        "h1{font-size:22px}h2{font-size:18px;margin-top:40px;border-top:2px solid #ccc;padding-top:16px}h3{font-size:15px;margin-top:20px}"
        ".ask{background:#fff;border:1px solid #ddd;border-radius:10px;padding:16px 24px;max-width:1100px}"
        ".state{background:#fff;border:1px solid #e3e3e0;border-radius:10px;padding:12px 16px;margin:16px 0}"
        ".head{font-size:14px;margin-bottom:8px}.head code{background:#eee;padding:0 6px;border-radius:4px}"
        ".ps,.tk{color:#666;font-size:12px;margin-left:8px}.warn{color:#b00;margin-left:8px}"
        ".shots{display:flex;gap:16px;align-items:flex-start;overflow-x:auto}figure{margin:0}figcaption{font-size:11px;color:#888}"
        ".w375 img{width:375px;border:1px solid #ccc}.w1440 img{width:900px;border:1px solid #ccc}.miss{color:#b00}"
        "ul.toc{columns:2}"
    )
    page = (
        "<!doctype html><html lang=\"ja\"><head><meta charset=\"utf-8\"><title>段 6 の下絵（AI に任せて、確かめて、終える）</title>"
        f"<style>{css}</style></head><body>"
        "<h1>段 6 の下絵（F5 AI に任せて、確かめて、終える）</h1>"
        f"<p>本番と同じ部品で作ったモック（/dev/mock/f5）の写し。{len(states)} 状態・幅 375 と 1440。どの状態も「代表に聞くこと」の★の勧めの形で描いています。字は仮の所があります（キャンバスに絵が無い状態）。</p>"
        f"<h2>目次</h2><ul class=\"toc\"><li><a href=\"#ask\">代表に聞くこと・まとめ役が決めた事</a></li>{''.join(toc)}</ul>"
        f"<h2 id=\"ask\">代表に聞くこと・まとめ役が決めた事</h2><div class=\"ask\">{ask}</div>"
        + "".join(body)
        + "</body></html>"
    )
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(page, encoding="utf-8")
    print(f"{dest}：{len(states)} 状態・{dest.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
