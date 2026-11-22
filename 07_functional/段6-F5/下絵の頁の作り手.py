#!/usr/bin/env python3
"""段 6 の下絵の頁（1 枚の HTML・写しは data: で埋め込む・外の物を読み込まない）を作る。

  python3 07_functional/段6-F5/下絵の頁の作り手.py <写しの置き場（mock-shots.mjs の出す場所）> <出す先>
状態の並び・名前・持ち主の葉は apps/web/app/(dev)/dev/mock/f5/mocks.tsx の MOCKS から読む（手で書き写さない）。
頁は絵だけ（聞くことは載せない。代表には PM が 1 つずつ聞く）。状態ごとに「パソコン（1440）」「スマホ（375）」を見出しつきで横に並べ、768 を含む 3 つの幅の測った数（はみ出し・切れ・固定の帯のずれ）を載せる。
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
    ("bulk-", "E. 承認待ち：まとめて承認（全部・選んだもの）"),
    ("create-talk-", "G. チケットを作る画面の右の AI との会話"),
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
    name = "スマホ（幅 375）" if w == 375 else "パソコン（幅 1440）"
    if not p.exists():
        return f'<figure class="w{w}"><figcaption>{name}</figcaption><p class="miss">写しが無い（{html.escape(p.name)}）</p></figure>'
    b = base64.b64encode(p.read_bytes()).decode()
    return f'<figure class="w{w}"><figcaption>{name}</figcaption><img loading="lazy" src="data:image/jpeg;base64,{b}" alt="{html.escape(sid)} {name}"></figure>'


RESEARCH = (
    "<h2>AI と話す所：似た道具から取り入れた点</h2><ol>"
    "<li>ChatGPT・Gemini・Claude：答えている間、入力欄の「送る」が同じ場所・同じ大きさの「止める」に替わる → 同じにした</li>"
    "<li>会話の画面の作り方の解説（Stream ほか）：「考えています」の字の状態と、書きながら返す返事 → 作業中の 1 行と、末尾が点滅する書きかけの返事</li>"
    "<li>Microsoft Power Apps・Business Central・SAP Fiori：AI の案を欄ごとに受け入れるか、まとめて受け入れる → 案のカードの［全部使う］［選んで使う］・使った欄に印</li>"
    "<li>文書の AI（CKEditor・Word 向け）：人が直した中身を毎回 AI に渡す（見える印は無い）→ 送った言葉の上に「題名・完了の条件（直した）を AI に渡しました」と小さく出す</li>"
    "<li>ChatGPT・Claude の会話の一覧：日付でまとめる → 会話の一覧に「今日」「それ以前」の見出し</li>"
    "</ol>"
)


def choice_summary(measure: dict) -> str:
    rows = [r for rs in measure.values() for r in rs if r.get("choiceMax") is not None]
    if not rows:
        return ""
    mx = max(r["choiceMax"] for r in rows)
    n = len({r["id"] for r in rows})
    return (f"<h2>丸い選択・四角い選択と字のずれ（測った数）</h2><p>選択がある {n} 状態 × 幅 375・768・1440 で、選択の中心と字の 1 行目の中心のずれを測った。"
            f"<b>一番大きいずれは {mx}px</b>（1px 以下が合格）。状態ごとの数は各状態の上に「選択と字のずれ」として載せた。</p>")


AUDIT_KINDS = [("over", "はみ出し"), ("cut", "切れ"), ("vfold", "縦折れ"), ("touch", "くっつき"),
               ("edge", "端の余白"), ("bfold", "ボタンの字の折れ"), ("align", "選択の丸と字のずれ"), ("fixed", "固定の帯の重なり")]


def audit_summary(shots: Path) -> str:
    """mock_audit.mjs の audit.json（写しの置き場に写して置く）の 8 つの数を載せる"""
    ap = shots / "audit.json"
    if not ap.exists():
        return ""
    t = json.loads(ap.read_text(encoding="utf-8"))["totals"]
    cells = "・".join(f"{name} {t.get(k, 0)}" for k, name in AUDIT_KINDS)
    return (f"<h2>崩れの検査（mock_audit・幅 375・768・1440）</h2><p>全部の状態を 3 つの幅で開き、8 つを数えた：<b>{html.escape(cells)}</b>"
            "（全部 0 が合格）。上の帯の下にくっついている箱も別に数えた：作る画面の頭は 0。上の帯に付いて残るのは、スマホの会話の頭の帯（端から端）と、チケットの右のパネル（縦いっぱいの柱）だけで、どちらも帯としての作り。</p>")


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
            ms = sorted(measure.get(sid, []), key=lambda r: r["w"])
            def ch(r):
                return "" if r.get("choiceMax") is None else f'・選択と字のずれ {r["choiceMax"]}px'
            nums = "　".join(f'幅 {r["w"]}：はみ出し {r.get("over", 0)}・切れ {r.get("clipped", 0)}・帯のずれ {r.get("misplaced", 0)}{ch(r)}' for r in ms)
            bad = any(r.get("over") or r.get("clipped") or r.get("misplaced") or (r.get("choiceMax") or 0) > 1 for r in ms)
            warn = f'<div class="{"warn" if bad else "ok"}">{html.escape(nums) or "測っていない"}</div>'
            body.append(
                f'<section class="state" id="{html.escape(sid)}"><div class="head"><b>{n}.</b> {html.escape(label)}'
                f' <code>{html.escape(sid)}</code> <span class="ps">{html.escape(PS.get(ps, ps))}</span>'
                f' <span class="tk">画面 {html.escape(screen)}・葉 {html.escape(ticket)}</span></div>'
                f'{warn}<div class="shots">{img(shots, sid, 1440)}{img(shots, sid, 375)}</div></section>'
            )
    css = (
        "body{font-family:system-ui,'Hiragino Sans',sans-serif;margin:0;padding:24px;color:#1d1d1f;background:#f6f6f4;line-height:1.6}"
        "h1{font-size:22px}h2{font-size:18px;margin-top:40px;border-top:2px solid #ccc;padding-top:16px}h3{font-size:15px;margin-top:20px}"
        ".state{background:#fff;border:1px solid #e3e3e0;border-radius:10px;padding:12px 16px;margin:16px 0}"
        ".head{font-size:14px;margin-bottom:8px}.head code{background:#eee;padding:0 6px;border-radius:4px}"
        ".ps,.tk{color:#666;font-size:12px;margin-left:8px}.warn{color:#b00;margin-left:8px}"
        ".shots{display:flex;gap:16px;align-items:flex-start;overflow-x:auto}figure{margin:0}figcaption{font-size:11px;color:#888}"
        ".w375 img{width:375px;border:1px solid #ccc;border-radius:12px}.w1440 img{width:960px;border:1px solid #ccc}figcaption{font-size:13px;font-weight:600;color:#333;margin-bottom:4px}.ok{color:#2a6;font-size:12px}.warn{color:#b00;font-size:12px}.miss{color:#b00}"
        "ul.toc{columns:2}"
    )
    page = (
        "<!doctype html><html lang=\"ja\"><head><meta charset=\"utf-8\"><title>段 6 の下絵（AI に任せて、確かめて、終える）</title>"
        f"<style>{css}</style></head><body>"
        "<h1>段 6 の下絵（F5 AI に任せて、確かめて、終える）</h1>"
        f"<p>本番と同じ部品で作ったモック（/dev/mock/f5）の写し。{len(states)} 状態・幅 375 と 1440。状態ごとに左がパソコン（幅 1440）、右がスマホ（幅 375・実寸に近い大きさ）。各状態の上の数は 375・768・1440 で測った「横のはみ出し」「右端で切れている要素」「固定の帯のずれ」（全部 0 が合格）と「選択と字のずれ」（1px 以下が合格）。字は仮の所があります（キャンバスに絵が無い状態）。</p>"
        + RESEARCH
        + audit_summary(shots)
        + choice_summary(measure)
        + f"<h2>目次</h2><ul class=\"toc\">{''.join(toc)}</ul>"
        + "".join(body)
        + "</body></html>"
    )
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(page, encoding="utf-8")
    print(f"{dest}：{len(states)} 状態・{dest.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
