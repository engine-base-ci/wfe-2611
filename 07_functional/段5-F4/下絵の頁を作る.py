#!/usr/bin/env python3
"""段 5（F4 チケットを作って中身を決める）の下絵の頁を 1 枚の HTML に作る（本番と同じ部品のモックの写しを埋め込む）。

使い方：python3 07_functional/段5-F4/下絵の頁を作る.py <写しの置き場> <説明の markdown> <出す先.html> [<出す先 2.html> ...]
- 写しは 07_functional/段5-F4/mock-shots.mjs が撮った <id>-375.png・<id>-1440.png と measure.json（モックの置き場 /dev/mock/f4）
- 状態の並びと名前は apps/web/app/(dev)/dev/mock/f4/mocks.tsx の MOCKS から読む（手で並べない）
- 状態ごとの説明は <説明の markdown>（.ticket-flow/side-notes/段5-下絵-報告.md）の「- **<id>**：…」の行から読む
- 写しは JPEG に縮めて data: で埋め込み、頁を 15MB 以下にする
"""
from __future__ import annotations

import base64
import html
import io
import json
import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
MOCKS = ROOT / "apps/web/app/(dev)/dev/mock/f4/mocks.tsx"
ASK = ROOT / "07_functional/段5-F4/代表に聞くこと.md"
LIMIT = 15 * 1024 * 1024
E = html.escape
ENTRY = re.compile(r'\{\s*id:\s*"([^"]+)",\s*screen:\s*"([^"]+)",\s*label:\s*"([^"]+)",\s*ticket:\s*"([^"]+)"', re.S)
WHAT_LINE = re.compile(r"^- \*\*(f4-[a-z0-9-]+)\*\*：(.+)$")


def jpeg(path: Path, width: int | None, q: int) -> str:
    im = Image.open(path).convert("RGB")
    if width and im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=q, optimize=True)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()


def asks() -> list[tuple[str, str, str, str]]:
    """代表に聞くこと A 章の (番号と題, 選ぶ物, おすすめ, 訳)"""
    text = ASK.read_text(encoding="utf-8")
    a = text.split("## A.", 1)[1].split("## B.", 1)[0]
    out = []
    for blk in re.split(r"\n### ", "\n" + a)[1:]:
        pass
    for m in re.finditer(r"\*\*(\d+)\. (.+?)\*\*\n((?:- .+\n?)+)", a):
        body = m.group(3)
        pick = re.search(r"- 選ぶ物：(.+)", body)
        rec = re.search(r"- おすすめ：(.+)", body)
        why = re.search(r"- 訳：(.+)", body)
        out.append((f"{m.group(1)}. {m.group(2)}", pick.group(1) if pick else "", rec.group(1) if rec else "", why.group(1) if why else ""))
    return out


def build(shots: Path, what: dict[str, str], q: int, wide: int | None) -> str:
    states = ENTRY.findall(MOCKS.read_text(encoding="utf-8"))
    missing = [s[0] for s in states if s[0] not in what]
    if missing:
        raise SystemExit(f"説明の無い状態：{missing}")
    measure = json.loads((shots / "measure.json").read_text(encoding="utf-8"))
    over = [f"{m['id']}@{m['w']}:{m['over']}" for m in measure if m["over"] > 0 or m.get("tabsOver", 0) > 0]
    hidden = [f"{m['id']}@{m['w']}" for m in measure if m.get("buttonsSeen") is False]
    out = [
        '<!DOCTYPE html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
        "<title>段 5 チケットを作って中身を決める 下絵</title>",
        "<style>body{font-family:system-ui,sans-serif;margin:24px;background:#f4f5f8;color:#1b2030;line-height:1.6}"
        "section{background:#fff;border-radius:10px;padding:16px;margin:0 0 18px}h1{font-size:20px}h2{font-size:16px;margin:0 0 6px}"
        "small{color:#667;font-weight:400}p,li,td,th{font-size:14px}"
        ".r{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}figure{margin:0}img{border:1px solid #dde;border-radius:6px;height:auto;max-width:100%}"
        "figcaption{font-size:12px;color:#667}.what{background:#eef3fb;border-radius:6px;padding:8px 12px;margin:0 0 10px}"
        ".meta{font-size:12px;color:#556;margin:0 0 8px}table{border-collapse:collapse;width:100%}td,th{border-top:1px solid #e3e6ee;padding:6px 8px;text-align:left;vertical-align:top}"
        "th{background:#f7f8fb}</style>",
        f"<h1>段 5（チケットを作って中身を決める）の下絵：{len(states)} の状態（2026-11-20）</h1>",
        "<p><b>本番と同じ部品で作った下絵です。</b>アプリの中の開発用の置き場 <code>/dev/mock/f4/&lt;名前&gt;</code> に、本番の外枠・チケットの詳細・作る面・小窓の部品を並べて作りました。写しは幅 375（スマホ）と 1440（PC）。768 は横のはみ出しだけ測りました。</p>",
        "<section><h2>段 5 で、利用者ができるようになること</h2><ol>"
        "<li><b>チケットを作る面の残り</b>：区画ごとに文章・箇条書き・チェックリスト・表・日付で書く。親・期限・業務の型を小窓で決める</li>"
        "<li><b>過去のチケットから複製</b>：元を選び、写すものを選んで作る（実施事項のチェックは外して写す）</li>"
        "<li><b>本文を直す・版を戻す</b>：区画ごとに書き直し、版と差分を見て戻す。見出しを足す・並べる</li>"
        "<li><b>テスト仕様</b>：項目を足す・直す・OFF にする（理由が必須）。抜けを機械で点検する</li>"
        "<li><b>振り分ける</b>：期限・優先度・親・子・つながり（関連と派生元）を決める</li>"
        "</ol><p>AI と話して作る・AI の案・AI の点検は PC がつながる AI の段で作るので、押せない形のまま出します。分類・添付・取引先・節目も押せない形です。どの状態も登録した直後（製品の時点 PS0）から出ます。</p></section>",
        "<section><h2>代表に聞くこと（16 個・おすすめで下絵を作りました）</h2>"
        "<table><tr><th>問い</th><th>選ぶ物</th><th>おすすめ</th></tr>",
    ]
    out += [f"<tr><td>{E(t)}</td><td>{E(p)}</td><td>{E(r)}</td></tr>" for t, p, r, _w in asks()]
    out.append("</table></section>")
    out.append(
        f"<section><p class=\"meta\">横のはみ出し（幅 375・768・1440 × {len(states)} の状態）：{'0（全部）' if not over else E(' '.join(over))}。"
        f"小窓のボタンが画面の外に出た状態：{'無し' if not hidden else E(' '.join(hidden))}。</p></section>"
    )
    for i, (sid, screen, label, leaf) in enumerate(states, 1):
        out.append(
            f'<section id="{E(sid)}"><h2>{i}. {E(label)} <small>{E(sid)}</small></h2>'
            f'<p class="what">{E(what[sid])}</p>'
            f'<p class="meta">画面：{E(screen)} ・ 製品の時点：PS0 から ・ 葉：{E(leaf)}</p>'
            f'<div class="r"><figure><img alt="{E(sid)} 幅 375" width="260" src="{jpeg(shots / f"{sid}-375.png", None, q)}"><figcaption>幅 375</figcaption></figure>'
            f'<figure><img alt="{E(sid)} 幅 1440" width="720" src="{jpeg(shots / f"{sid}-1440.png", wide, q)}"><figcaption>幅 1440</figcaption></figure></div></section>'
        )
    out.append("</html>")
    return "".join(out)


def main() -> None:
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    shots = Path(sys.argv[1])
    what: dict[str, str] = {}
    for ln in Path(sys.argv[2]).read_text(encoding="utf-8").splitlines():
        m = WHAT_LINE.match(ln)
        if m:
            what[m.group(1)] = m.group(2)
    for q, wide in ((80, None), (72, 1200), (65, 1000)):
        text = build(shots, what, q, wide)
        if len(text.encode()) <= LIMIT:
            break
    else:
        raise SystemExit("15MB を超えた")
    for dst in sys.argv[3:]:
        Path(dst).write_text(text, encoding="utf-8")
        print(dst, f"{len(text.encode()) / 1024 / 1024:.1f}MB")


if __name__ == "__main__":
    main()
