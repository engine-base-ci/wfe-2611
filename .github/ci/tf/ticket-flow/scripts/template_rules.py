"""チケットの型（references/ticket-template.md）に合っているかを見る（R-336・案・2026-12-13）。

設定 tickets.template_from: <版>（例 v1.0.6）を書いた時から、その版とそれより後の版のチケットだけを見る。
前の版のチケット（本線に在る 1,000 本余り）は見ない（前からの物を黙って赤にしない・R-244 と同じ考え）。
設定が無いプロジェクトは今までどおり何も見ない（型を入れるかは版と版の間に決める人が決める）。

チケットの版：段の名前（cut-review も bundle.py start も c/<版> を渡す）。無ければ頭の欄 milestone:。どちらにも無ければ赤。
本線の 1,005 本のうち 816 本は milestone: を持たないが、検査は今の版の枝のチケットにしか流れないので当たらない。

見る物（赤は全部まとめて出す。1 つ目で止めない）：
  1 節の名前と順番     型に無い「##」・必須の節の欠け・順番の違い（名前の後ろに字を足した見出しも「型に無い」）
  2 頭の欄の名前       型に無い欄（stage・kind・due・split など）・必須の欄の欠け・順番の違い
  3 雛形の字の残り     <…>（日本語を含む物）が本文か頭の欄に残っている（```の中・`…`の中・<!-- --> は見ない）
  4 外に影響する手順   いつも必須（無ければ「- なし — 訳」）
  5 前からの試験を替えた所  いつも必須（無ければ「- なし — 訳」）
  6 8 観点             「### 分かれ道（8 観点）」に 8 つの観点の行が全部あり、行 ID か「無し — 訳」。挙げた行 ID は行の表に在る
  7 作り物の口の失敗の行  試験が口を差し替えている（tickets.template_mock_rx）のに、行の表の観点「失敗」に 4xx・5xx の行が無い
  8 行の表の「試験」列   列のファイルが tests: か carry: に無い（「人が確かめる」の行と judge-skip の行は見ない）

精査（CR）のやり直しにはしない：ここは gate.TICKET の 1 つで、書き手・直し手が cut-review --check で流す機械の検査。
赤は直し手が直して --check を流し直すだけ（2 回目の精査は無い・design.md「精査は 1 回」）。
"""
from __future__ import annotations
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）

import re

from common import FlowError, header_list, header_scalar, heading_rx, md_sections

RID = "R-336"

# ── 型（references/ticket-template.md と同じ。tests/test_template.py が両方を照らす）──
FIX = ("何が起きたか", "CI が拾わなかった訳")
FIX_SUB = {"何が起きたか": ("同じ形の所",), "CI が拾わなかった訳": ("次は拾う試験の行",)}
# (名前, 区分)  区分：must 必須／dep depends_on があるとき／perf screens か apis があるとき／cond 当たるときだけ／opt 任意
SECTIONS = (
    ("目的", "must"), ("完了の条件", "must"), ("決める人に聞くこと", "must"), ("目録で探した結果", "must"),
    ("前提と制約", "must"), ("実施事項", "must"), ("依存の理由", "dep"), ("外に影響する手順", "must"),
    ("テスト仕様", "must"), ("前からの試験を替えた所", "must"), ("速さ", "perf"), ("分ける手順", "cond"),
    ("決定ログ", "must"), ("書き手の決め", "cond"), ("リスクと懸念", "opt"), ("申し送り", "opt"),
)
TEST_SUB = (("行の表", "must"), ("分かれ道（8 観点）", "must"), ("テストの型の受け", "must"),
            ("G-11〜G-16 の判定", "must"), ("状態 × 入口 × 利用者の状態", "cond"))
VIEWS = ("入力", "対象の状態", "時間", "入口", "利用者の状態", "失敗", "操作の揺れ", "守り")
# (欄, 区分)  区分：must／fix 直しのとき（fixflow が中身を見る）／mock screens があるとき／choke choke_points が空のとき／opt
FIELDS = (
    ("id", "must"), ("title", "must"), ("parent", "must"), ("milestone", "must"), ("area", "must"), ("assignee", "must"),
    ("depends_on", "must"), ("fix_kind", "fix"), ("answer", "fix"), ("decisions", "must"), ("acts", "must"),
    ("screens", "must"), ("apis", "must"), ("mock", "mock"), ("flow", "must"), ("choke_points", "must"),
    ("choke_none", "choke"), ("tests", "must"), ("carry", "opt"), ("changes", "must"), ("removes", "opt"),
    ("affects", "opt"), ("ci_wide", "opt"), ("estimate_hours", "must"), ("estimate_basis", "must"),
)
MOCK_RX = r"page\.route\(|route\.fulfill\(|\bmsw\b|setupServer\(|http\.(get|post|put|patch|delete)\(|\bnock\(|vi\.mock\(|jest\.mock\(|mockResolvedValue|mockRejectedValue"
HUMAN = re.compile(r"人が確かめる")
NONE_WHY = re.compile(r"^(無し|なし|N/A)\s*[—–\-－]\s*\S")


def version_key(v: str | None) -> tuple[int, ...] | None:
    m = re.search(r"(\d+(?:\.\d+)*)", v or "")      # v1.0.6・v2・G7（数の無い名前は並べられない）
    return tuple(int(x) for x in m.group(1).split(".")) if m else None


def applies(c, md: str, stage: str) -> bool:
    """この版のチケットに型を当てるか。設定が無ければ当てない。版が分からなければ赤"""
    import decided  # noqa: PLC0415  設定が無ければ止める。外すのは決める人の答えの番号つきの rules_off だけ（一度入れたら tf-gate ⑧ が履歴で止める）
    if not decided.need(c, RID):
        return False
    start = str(c.cfg["tickets"].get("template_from") or "").strip()
    s = version_key(start)
    if s is None:
        raise FlowError(f"設定 tickets.template_from が版の形でない：{start}（例 v1.0.6）")
    mine = version_key(stage) or version_key(header_scalar(md, "milestone"))   # 段の枝（c/<版>）が正。手で書く milestone: は控え
    if mine is None:
        raise FlowError(f"チケットの版が分からない（頭の欄 milestone: も段の名前 {stage or '（無し）'} にも版が無い）。"
                        f"tickets.template_from {start} から型を当てるか決められない")
    return mine >= s


def floor(root, rev: str, path: str, read) -> tuple[str, str] | None:
    """rev までの path の履歴で一番前の template_from（(版, コミット)）。後ろにずらした・消したを見る（履歴は git が持つので状態の控えは要らない）"""
    import subprocess  # noqa: PLC0415
    git = lambda *a: subprocess.run(["git", "-C", str(root), *a], capture_output=True, text=True, encoding="utf-8", errors="replace")  # noqa: E731
    r = git("log", "--format=%H", rev, "--", path)
    if r.returncode != 0:
        raise FlowError(f"{path} の履歴が読めない：{r.stderr.strip()[:160]}")
    best = None
    for sha in r.stdout.split():
        body = git("show", f"{sha}:{path}")
        try:
            v = read(body.stdout) if body.returncode == 0 else ""
        except Exception:  # noqa: BLE001  前の形が壊れていれば、その版は数えない（今の形は別に見る）
            v = ""
        k = version_key(v)
        if k and (best is None or k < version_key(best[0])):
            best = (v, sha)
    return best


def floor_problems(now: str, seen: tuple[str, str] | None, where: str) -> list[str]:
    """今の template_from が、前に入れた一番前の版より後ろ・空なら赤（型の検査を外す道を塞ぐ）"""
    if seen is None:
        return []
    if not now:
        return [f"{where} の template_from を消した（{seen[1][:12]} で {seen[0]} から入れた型の検査は外せない）"]
    if (version_key(now) or ()) > version_key(seen[0]):
        return [f"{where} の template_from を {seen[0]} から {now} へ後ろにずらした（{seen[1][:12]}）。型の検査を外す形になるので戻す"]
    return []


# ── 読む道具 ──

def _strip_code(md: str) -> str:
    """``` の囲みを空行にする（行の数は保つ）"""
    return re.sub(r"^```.*?^```[ \t]*$", lambda m: "\n" * m.group(0).count("\n"), md, flags=re.M | re.S)


def _split(md: str) -> tuple[str, str]:
    m = re.match(r"^---\n(.*?)\n---\n?(.*)\Z", md, re.S)
    return (m.group(1), m.group(2)) if m else ("", md)


LINE = {"gap": r"[ \t]+", "tail": r"[ \t]*"}   # 型の見出しは「# の数ぴったり＋空白＋名前」だけ（読み方は common.heading_rx・md_sections）


def headings(body: str, level: int) -> list[str]:
    return [h.strip() for h in re.findall(heading_rx(r"(.+?)", marks="#" * level, **LINE), _strip_code(body), re.M)]


def part(body: str, name: str, level: int) -> str | None:
    """見出し name（level）の中身：次の同じか上の見出しまで"""
    got = md_sections(_strip_code(body), re.escape(name), marks="#" * level, stop=rf"#{{1,{level}}}[ \t]", **LINE)
    return got[0].strip() if got else None


def table(text: str) -> list[list[str]]:
    """表の行（頭と区切りの行を除く）。マスは前後の空白を外す。ticket_rules.table_cells とは別に持つ：あちらは最初の表だけ・空の行を飛ばすので、
    2 つ目の表の行と空の行（「試験」列が空）が検査から落ちる"""
    rows = [ln.strip() for ln in (text or "").splitlines() if ln.strip().startswith("|")]
    out = [[x.strip() for x in r.strip("|").split("|")] for r in rows]
    return [r for i, r in enumerate(out) if i > 0 and not all(re.fullmatch(r":?-{2,}:?", x or "-") for x in r)]


def _order(seen: list[str], want: list[str]) -> bool:
    idx = [want.index(s) for s in seen if s in want]
    return idx == sorted(idx)


# ── 1〜8 ──

def check_sections(body: str, fields: dict) -> list[str]:
    probs = []
    fix = bool(fields.get("fix_kind"))
    names = [n for n, _ in SECTIONS]
    want = (list(FIX) if fix else []) + names
    seen = headings(body, 2)
    for h in seen:
        if h not in want:
            hint = next((n for n in want if h.startswith(n)), None)
            probs.append(f"型に無い節「## {h}」" + (f"（見出しは「## {hint}」だけにする。後ろの字は本文へ）" if hint
                                                   else "（直しの節は fix_kind があるときだけ）" if h in FIX else ""))
    need = {n for n, k in SECTIONS if k == "must"}
    if fields.get("depends_on"):
        need.add("依存の理由")
    if fields.get("screens") or fields.get("apis"):
        need.add("速さ")
    if fix:
        need |= set(FIX)
    probs += [f"必須の節「## {n}」が無い" + ("（無ければ「- なし — 訳」の 1 行）" if n in ("外に影響する手順", "前からの試験を替えた所") else "")
              for n in want if n in need and n not in seen]
    if not _order(seen, want):
        probs.append("節の順番が型と違う（" + " → ".join(s for s in seen if s in want) + "）")
    for n in ("外に影響する手順", "前からの試験を替えた所", "決める人に聞くこと"):
        if n in seen and not (part(body, n, 2) or "").strip():
            probs.append(f"「## {n}」が空（無ければ「- なし — 訳」/「無し」と書く）")
    for top, subs in FIX_SUB.items():
        if fix and top in seen:
            have = headings(part(body, top, 2) or "", 3)
            probs += [f"「## {top}」の下に「### {s}」が無い" for s in subs if s not in have]
    probs += check_test_subs(part(body, "テスト仕様", 2))
    return probs


def check_test_subs(spec: str | None) -> list[str]:
    if spec is None:
        return []
    probs, want = [], [n for n, _ in TEST_SUB]
    seen = headings(spec, 3)
    probs += [f"「## テスト仕様」の下に型に無い小見出し「### {h}」" for h in seen if h not in want]
    probs += [f"「## テスト仕様」の下に「### {n}」が無い" for n, k in TEST_SUB if k == "must" and n not in seen]
    if not _order(seen, want):
        probs.append("「## テスト仕様」の小見出しの順番が型と違う")
    last = TEST_SUB[-1][0]
    if last in seen and seen[-1] != last:
        probs.append(f"「### {last}」は最後の小見出しに置く（機械は次の ## まで読み、後ろの表の空きマスも赤に数える）")
    return probs


def check_fields(head: str, fields: dict) -> list[str]:
    probs = []
    keys = re.findall(r"^([A-Za-z_][\w-]*):", head, re.M)
    want = [k for k, _ in FIELDS]
    extra = [k for k in keys if k not in want]
    if extra:
        probs.append(f"型に無い頭の欄 {', '.join(extra)}（stage・kind・due は型から外した。要るなら決める人に出す）")
    lack = [k for k, kind in FIELDS if k not in keys and (kind == "must"
            or (kind == "mock" and fields.get("screens")) or (kind == "choke" and not fields.get("choke_points")))]
    if lack:
        probs.append(f"必須の頭の欄が無い：{', '.join(lack)}")
    if not _order(keys, want):
        probs.append("頭の欄の順番が型と違う")
    return probs


def check_placeholders(md: str) -> list[str]:
    text = re.sub(r"<!--.*?-->", "", _strip_code(md), flags=re.S)
    text = re.sub(r"`[^`\n]*`", "", text)
    left = [m for m in re.findall(r"<[^<>\n]{1,80}>", text) if re.search(r"[぀-ヿ一-鿿]", m)]
    return [f"雛形の字が残っている：{', '.join(dict.fromkeys(left[:6]))}{' …' if len(left) > 6 else ''}"
            "（当たらない節は節ごと消す。当たる節は中身を書く）"] if left else []


def check_views(spec: str | None, rows: set[str], row_rx: re.Pattern) -> list[str]:
    tbl = table(part(spec or "", "分かれ道（8 観点）", 3) or "")
    got = {r[0]: (r[1] if len(r) > 1 else "") for r in tbl if r}
    probs = []
    for v in VIEWS:
        cell = got.get(v)
        if cell is None:
            probs.append(f"8 観点の「{v}」の行が無い")
        elif not row_rx.search(cell) and not NONE_WHY.match(cell):
            probs.append(f"8 観点の「{v}」が行 ID でも「無し — 訳」でもない（{cell or '空'}）")
        else:
            gone = [x for x in row_rx.findall(cell) if x not in rows]
            if gone:
                probs.append(f"8 観点の「{v}」の行 {', '.join(gone)} が行の表に無い")
    return probs


def row_table(spec: str | None) -> list[list[str]]:
    return table(part(spec or "", "行の表", 3) or "")


def check_fail_rows(c, a_show, tests: list[str], tbl: list[list[str]]) -> list[str]:
    rx = re.compile(c.cfg["tickets"].get("template_mock_rx") or MOCK_RX)
    stubbed = [f for f in tests if rx.search(a_show(f) or "")]
    if not stubbed:
        return []
    fail = [r for r in tbl if len(r) > 3 and r[1] == "失敗" and re.search(r"\b[45]\d\d\b", " ".join(r[2:]))]
    return [] if fail else [f"試験が口を差し替えている（{', '.join(stubbed[:3])}）のに、行の表の観点「失敗」に 4xx・5xx の行が無い"
                            "（作り物の口がいつも 200 を返して、失敗の画面を 1 度も流さない形を止める）"]


def check_test_column(tbl: list[list[str]], tests: list[str], carry: list[str], skipped: set[str]) -> list[str]:
    mine, probs = set(tests) | set(carry), []
    for r in tbl:
        if len(r) < 5 or r[0] in skipped or HUMAN.search(" ".join(r)):
            continue
        files = [x for x in re.split(r"[,、\s]+", r[4].replace("`", "")) if x]
        if not files:
            probs.append(f"行 {r[0]} の「試験」列が空")
        probs += [f"行 {r[0]} の試験 {f} が tests: にも carry: にも無い" for f in files if "/" in f and f not in mine]
    return probs


def check(c, tid: str, md: str, t: dict, stage: str, show) -> list[str]:
    """型の検査を全部流し、赤の文の並びを返す（型を当てない版なら空）"""
    if not applies(c, md, stage):
        return []
    head, body = _split(md)
    f = c.cfg["tickets"]["fields"]
    fields = {k: (header_list(md, k) if header_list(md, k) is not None else header_scalar(md, k)) for k, _ in FIELDS}
    fields["depends_on"] = header_list(md, f["depends_on"]) or []
    spec = part(body, "テスト仕様", 2)
    row_rx = re.compile(r"\b" + c.cfg["tickets"]["row_pattern"].replace("{nodash}", r"[A-Z]+\d+") + r"\b")
    tbl = row_table(spec)
    probs = check_fields(head, fields) + check_sections(body, fields) + check_placeholders(md)
    if spec is not None:
        probs += check_views(spec, {r[0] for r in tbl if r}, row_rx)
        probs += check_fail_rows(c, show, t.get("tests") or [], tbl)
        probs += check_test_column(tbl, t.get("tests") or [], header_list(md, "carry") or [], set(t.get("judge_skip") or []))
    return probs


def raise_all(tid: str, probs: list[str]) -> None:
    if probs:
        raise FlowError(f"{tid} のチケットの型（{RID}・references/ticket-template.md）：\n  " + "\n  ".join(probs)
                        + "\n直し手がまとめて直し、cut-review --check を流し直す（精査はやり直さない）")
