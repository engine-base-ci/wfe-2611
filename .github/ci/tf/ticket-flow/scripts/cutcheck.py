"""切る段の機械の検査（references/design.md「作る段からの戻りを切る段で無くす」）。

ここは検査の中身だけ。どれを・どの入口で流すかは関門の一覧 gate.py だけが決める（切る段と作る段の入口が同じ物を流す）。
どの検査も、設定が無ければ何もしない（プロジェクトごとの違いは ticket-flow.yaml に書く）。

  touch_rules          足す物 → 要る登録先：チケットの頭の欄・changes: から「足す物」を見て、要る登録先が changes:（＋試験・carry:）に在るか
  cut.scope_cmd        チケットが運ぶ物（changes:・tests:・carry:）を仮の変えたファイルとして範囲の道具に渡し、頭の欄（affects・ci_wide など）の足りない物を出す
  cut.prior_tests_cmd  changes: を使う前からの試験を出し、チケットの「## 前からの試験を替えた所」に 1 件ずつ「替える／替えない — 訳」を求める
  cut.smoke            新しい試験と、carry: で運ぶ前からの試験（試験の形のファイルだけ）を本物の DB で流し、準備・後片付けの赤を止める
                       （本線にまだ無い依存のチケットが作った物を、その束の枝の版で写しに置いてから流す・place_deps）
                       （新しい試験と、この葉の実装に合わせて替えた前からの試験（「## 前からの試験を替えた所」に替える）は本体の赤を見ない。
                       ほかの carry: の前からの試験は実装がもう在るので、同じ命令をもう 1 回流し、替えた試験の単位の本体の赤も止める）
  cut.steps_heading    チケットの「## 外に影響する手順」の手順ごとに、失敗の行があるか。印 [残る] の手順だけ、その後片付けの失敗の行も 1 つ
                       （1 段まで。後片付けの後片付けは求めない）。cut.require_steps が真なら節が無いチケットを止める
  止める形（cut.shapes） チケットの md と試験（tests:・carry: の試験）に、止める形（正規表現）が無いか。既定はチケットの写しの言い回し
                       （「<ID> と同じ形」など・answer=c851f3b6fcee）。プロジェクトは {files: 試験の glob, rx, why} で道具ごとの形を足す
                       （見えた直後の数え・一瞬だけの道など・SKILL.md「切る段」2）。いつも流す
  直しのチケット       版の段（fix.stage_rx）のチケットの種類と 4 つの節（fixflow.check_ticket・設定 fix があるときだけ）
  本線に在る md        切る段の枝が替えた、本線に在るチケットの md は、どれかの葉の changes: に書いてある（check_landed_md・いつも流す）
"""
from __future__ import annotations
import tf_paths  # noqa: E402,F401  6 つのスキルの台本を道に足す（scripts/tf_paths.py）

import atexit
import contextlib
import hashlib
import json
import os
import pathlib
import re
import shlex
import subprocess
import tempfile
import xml.etree.ElementTree as ET

from common import FlowError, adds, git, header_list, header_scalar, md_sections, now, parse_ticket, path_hits, prior_changed, prior_section, prior_verdict, ticket_id, tree_files

HOOK_RX = r"(?i)\b(before|after)[ _]?(all|each)\b|\bon (setup|teardown)\b|\bhook\b|\bfixture\b"
ID_RX = r"[A-Za-z][\w]*-\d+"
COPY_RX = [rf"{ID_RX}\s*(?:と|に)同じ(?:形|作り|動き|やり方|中身)",                      # K-12 と同じ形
           r"同じ(?:形|作り|やり方)(?:で|に)(?:作|書|実装|す|組)",                         # 同じ形で作る
           rf"{ID_RX}\s*(?:の[^\s。、|]{{0,16}})?(?:を|から)(?:写す|写して|写し取|コピー)",   # K-12 の確かめを写す
           r"(?:実装|コード|処理|動き|作り|部品)を(?:写す|写して|コピーす|コピーし)"]
SECTION = "前からの試験を替えた所"


def cutcfg(c) -> dict:
    return c.cfg.get("cut") or {}


def values(md: str, key: str) -> list[str]:
    """頭の欄の値（[a, b] の並びか、1 つの値）"""
    v = header_list(md, key)
    if v is not None:
        return v
    s = header_scalar(md, key)
    return [s] if s else []


def ticket_at(c, tid: str, ref: str) -> tuple[str, dict]:
    md_path = c.ticket_path(tid, pathlib.Path(".")).as_posix()
    r = subprocess.run(["git", "-C", str(c.root), "show", f"{ref}:{md_path}"], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        raise FlowError(f"切る段の枝 {ref} に {md_path} が無い（先に切る段で切る）")
    return r.stdout, parse_ticket(r.stdout, tid, c.cfg)


def carry_of(c, md: str) -> list[str]:
    return values(md, cutcfg(c).get("carry_field") or "carry")


def entries(c, md: str, t: dict) -> list[str]:
    """チケットが運ぶ物：changes:・tests:・carry:"""
    return [*(t.get("changes") or []), *(t.get("tests") or []), *carry_of(c, md)]


def covered(need: str, have: list[str]) -> bool:
    return any(path_hits(need, e) or path_hits(e, need) for e in have)


def cut_blobs(c, tid: str, ref: str) -> tuple[dict[str, str], list[str]]:
    """切る段の枝 ref にある、このチケットの md・tests: の試験・carry: の物（段の設計図 cut.shared を除く）の中身の印（精査の後に変わっていないかを見る物差し）と、飛ばした物の名前。tests: のうち生成物（設定 changes_ignore）は、枝に在れば印を取り、無ければ飛ばす（新しい口の生成の試験は、口が契約に入るまで切る段の枝に無い）"""
    md, t = ticket_at(c, tid, ref)
    tests = t.get("tests") or []
    gen = c.cfg.get("changes_ignore") or []
    out: dict[str, str] = {}
    skipped: list[str] = []
    import shared  # noqa: PLC0415
    own = [c.ticket_path(tid, pathlib.Path(".")).as_posix(), *tests]
    for f in dict.fromkeys([*own, *(f for f in carry_of(c, md) if f in own or not shared.is_shared(c, f))]):   # 段の設計図（cut.shared）は数えない
        b = subprocess.run(["git", "-C", str(c.root), "rev-parse", "--verify", "-q", f"{ref}:{f}"], capture_output=True, text=True)
        if b.returncode != 0:
            if f in tests and any(path_hits(f, g) for g in gen):   # 作り手が後で作る生成の試験：精査が読む物ではない
                skipped.append(f)
                continue
            raise FlowError(f"切る段の枝 {ref} に {f} が無い")
        out[f] = b.stdout.strip()
    if d := search_drift(c, tid, ref):   # ほかのチケットが入って件数がずれたら、md が同じでも前の緑の印と違う物になる（R-352）
        out[DRIFT] = d
    return out, sorted(set(skipped))


DRIFT = "/search"   # 印の中の「```search の件数のずれ」の鍵。道ではない（頭が / の道は置き場に無い）：道として読む所は paths を通す
_DRIFTS: dict[tuple, str | None] = {}


def paths(blobs: dict) -> list[str]:
    return [f for f in blobs if f != DRIFT]


def search_drift(c, tid: str, ref: str) -> str | None:
    """件数を書いた ```search を ref の木で数え直した食い違いの印（合っていれば None・件数を書いていなければ見ない）。同じコミットは 1 回だけ数える"""
    import ticket_rules  # noqa: PLC0415
    key = (str(c.root), git(c.root, "rev-parse", f"{ref}^{{commit}}"), tid)
    if key not in _DRIFTS:
        md, d = ticket_at(c, tid, ref)[0], None
        if ticket_rules.needs_tree(c, md) and any(re.search(r"→\s*\d+\s*件", ln) for ln in ticket_rules.search_lines(md)):
            hit = ticket_rules.count_drift(c, md, _one_tree(c, key[1]))
            d = hashlib.sha256("\n".join(hit).encode()).hexdigest()[:10] if hit else None
        _DRIFTS[key] = d
    return _DRIFTS[key]


_TREE: list = []   # [(root, sha), 木, 片付け]：数え直しの木は同じコミットで 1 つだけ作る（1 本ごとに作ると 1 本 2 秒・2026-12-15 実測）


def _drop() -> None:
    while _TREE:
        _TREE.pop()[2].close()


def _one_tree(c, sha: str) -> pathlib.Path:
    if _TREE and _TREE[0][0] != (str(c.root), sha):
        _drop()
    if not _TREE:
        st = contextlib.ExitStack()
        _TREE.append(((str(c.root), sha), st.enter_context(cut_tree(c, sha)), st))
        atexit.register(_drop)
    return _TREE[0][1]


def drifted(c, ref: str) -> list[str]:
    """ref で本線と違うチケット（この版が足した・変えた物）のうち、件数がずれている物（台の検査の PR が名指しに無くても見る・R-352）"""
    d = c.cfg["tickets"]["dir"].rstrip("/")
    ids = sorted({i for f in git(c.root, "diff", "--name-only", "--diff-filter=AM", c.mainline, ref, "--", d).splitlines() if f.rpartition("/")[0] == d and (i := ticket_id(c.cfg, f))})
    return [i for i in ids if search_drift(c, i, ref)]   # 木を作るのは件数を書いたチケットだけ


# ── touch_rules ──

def applies(when, md: str, t: dict) -> bool:
    """when の鍵は全部満たすときに当たる：field（頭の欄に値がある・match で値の形も）／changes（changes: のどれかが glob に当たる）／tests（tests: のどれかが glob に当たる）／rows（行 ID のどれかが正規表現に当たる）"""
    if not isinstance(when, dict) or not when:
        raise FlowError(f"touch_rules の when が形に合わない：{when!r}（例 {{field: apis}}・{{changes: 'db/migrations/**'}}）")
    for k, v in when.items():
        if k == "match":
            continue
        if k == "field":
            vals = [x for f in ([v] if isinstance(v, str) else v) for x in values(md, f)]
            ok = bool(vals) and (not when.get("match") or any(re.search(when["match"], x) for x in vals))
        elif k in ("changes", "tests"):
            ok = any(path_hits(e, g) for e in (t.get(k) or []) for g in ([v] if isinstance(v, str) else v))
        elif k == "rows":
            ok = any(re.search(v, r) for r in t.get("rows") or [])
        else:
            raise FlowError(f"touch_rules の when に知らない鍵 {k}（field・match・changes・tests・rows）")
        if not ok:
            return False
    return True


def rule_name(rule: dict) -> str:
    return str(rule.get("why") or rule.get("name") or rule.get("when"))


def check_touch(c, tid: str, md: str, t: dict) -> list[str]:
    """当たった規則の名前の一覧。要る登録先が足りなければ止める"""
    hit, probs = [], []
    have = entries(c, md, t)
    for rule in c.cfg.get("touch_rules") or []:
        if not applies(rule.get("when"), md, t):
            continue
        hit.append(rule_name(rule))
        miss = [n for n in rule.get("needs") or [] if not covered(n, have)]
        if miss:
            probs.append(f"「{rule_name(rule)}」に当たるのに changes: に {', '.join(miss)} が無い")
    if probs:
        raise FlowError(f"{tid} の登録先の抜け（touch_rules）：" + " ／ ".join(probs) + "。切る段で changes: に足して精査に見せる（作る段で足すと戻りになる）")
    return hit


# ── 外に影響する手順（失敗の道の行・1 段まで）──

FAIL_RX = r"失敗|落ち|エラー|時間切れ|切れ|拒"
CLEANUP_RX = r"後片付け|片付け|戻す|戻し|消す|消し|解放|外す"
STEP_RX = re.compile(r"^\s*[-・]\s*(?:(?P<id>[A-Za-z]{0,3}\d+)\s*[:：.．)）]\s*)?(?P<name>\S.*?)\s*$")


def steps_of(md: str, heading: str) -> list[dict] | None:
    """「## <heading>」の 1 行ずつの手順。節が無ければ None"""
    got = md_sections(md, re.escape(heading))
    if not got:
        return None
    out = []
    for line in got[0].splitlines():
        x = STEP_RX.match(line)
        if not x:
            continue
        stays = "[残る]" in line
        name = x.group("name").replace("[残る]", "").strip()
        short = re.split(r"[:：（(]", name, 1)[0].strip()
        out.append({"id": x.group("id"), "name": name, "short": short, "stays": stays})
    return out


def _refers(step: dict, text: str) -> bool:
    sid = step["id"]
    if sid:
        rx = rf"手順\s*{sid}(?!\d)" if sid.isdigit() else rf"(?<![A-Za-z0-9]){re.escape(sid)}(?!\d)"
        if re.search(rx, text):
            return True
    return len(step["short"]) >= 2 and step["short"] in text


def check_steps(c, tid: str, md: str, t: dict) -> dict | None:
    """手順ごとの失敗の行と、[残る] の手順の後片付けの失敗の行（1 段まで）。行は試験の行の表（行 ID を持つ | の行）から探す"""
    cc = cutcfg(c)
    heading = cc.get("steps_heading") or "外に影響する手順"
    steps = steps_of(md, heading)
    if steps is None:
        if cc.get("require_steps"):
            raise FlowError(f"{tid} に「## {heading}」の節が無い（DB に書く・外を呼ぶ・セッションや錠を作る・後片付け を 1 行ずつ。"
                            "失敗すると何かが残る手順には [残る] を付ける）。外に影響しないなら「- なし — <訳>」と書く")
        return None
    rows = [l for l in md.splitlines() if l.lstrip().startswith("|") and any(r in l for r in t.get("rows") or [])]
    fail = re.compile(cc.get("fail_rx") or FAIL_RX)
    clean = re.compile(cc.get("cleanup_rx") or CLEANUP_RX)
    probs = []
    for st in steps:
        if st["short"].startswith("なし"):
            continue
        label = f"{st['id'] + ' ' if st['id'] else ''}{st['short']}"
        mine = [r for r in rows if _refers(st, r) and fail.search(r)]   # その手順を引き、失敗を書いた行
        if not mine:
            probs.append(f"手順「{label}」の失敗の行が無い")
        is_cleanup = bool(clean.search(st["name"]))                    # 後片付けの手順には、さらに後片付けを求めない（1 段まで）
        clean_fail = [r for r in mine if re.search(f"(?:{clean.pattern}).*?(?:{fail.pattern})", r)]   # 「後片付けが失敗」の順の行
        if st["stays"] and not is_cleanup and not (clean_fail and len(mine) >= 2):
            probs.append(f"[残る] の手順「{label}」の後片付けが失敗したときの行が無い（1 段まで。後片付けの後片付けは要らない）")
    if probs:
        raise FlowError(f"{tid} の失敗の道（「## {heading}」）：" + " ／ ".join(probs)
                        + "。行の表に、その手順の番号か名前と「失敗」を書いた行を足す（試験も）")
    return {"ok": True, "steps": len(steps), "stays": sum(1 for x in steps if x["stays"])}


# ── 切る段の枝の写し（範囲・前からの試験・試験の準備を流す所）──

@contextlib.contextmanager
def cut_tree(c, ref: str):
    d = pathlib.Path(tempfile.mkdtemp(prefix="tf-cut-")) / "tree"
    git(c.root, "worktree", "add", "-q", "--detach", str(d), ref)
    try:
        yield d
    finally:
        if pathlib.Path(c.root).is_dir():   # 置き場ごと消えていれば木も無い
            git(c.root, "worktree", "remove", "--force", str(d), check=False)
            git(c.root, "worktree", "prune", check=False)


def fill(tpl: str, **kw: list[str] | str) -> str:
    for k, v in kw.items():
        tpl = tpl.replace("{" + k + "}", " ".join(shlex.quote(x) for x in v) if isinstance(v, list) else shlex.quote(v))
    return tpl


def run(cmd: str, cwd: pathlib.Path, env: dict | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, shell=True, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace", env={**os.environ, **(env or {})})


def tail(r: subprocess.CompletedProcess, n: int = 12) -> str:
    return "\n".join((r.stdout + r.stderr).strip().splitlines()[-n:])


def check_scope(c, tid: str, ref: str, md: str, t: dict, tree: pathlib.Path) -> dict:
    tpl = cutcfg(c).get("scope_cmd")
    files = list(dict.fromkeys(entries(c, md, t)))   # 仮の差分＝作る段の本物の差分に入る物の全部（運ぶ前からの試験・道具の部品も範囲に数える）
    r = run(fill(tpl, files=files, ticket=tid, ref=ref), tree)
    if r.returncode != 0:
        raise FlowError(f"{tid} の範囲を決められない（cut.scope_cmd が {r.returncode} で終わった）：\n{tail(r)}")
    out = r.stdout.strip()
    try:
        got = json.loads(out[out.find("{"):]) if "{" in out else None
    except ValueError:
        got = None
    if not isinstance(got, dict):
        raise FlowError(f"cut.scope_cmd の出力が JSON の {{…}} でない：{out[-300:]}")
    miss = {}
    for f in cutcfg(c).get("scope_fields") or ["affects", "ci_wide"]:
        want = got.get(f) or []
        want = [want] if isinstance(want, str) else [str(x) for x in want]
        lack = [w for w in want if w not in values(md, f)]
        if lack:
            miss[f] = lack
    if miss:
        raise FlowError(f"{tid} の頭の欄が、チケットが運ぶ物（changes:・tests:・carry:）から出した範囲に足りない："
                        + " ／ ".join(f"{f}: に {', '.join(v)}" for f, v in miss.items())
                        + "。切る段で頭の欄に足す（作る段の CI の前で止まって戻らないように）")
    return {"ok": True, "scope": got, "files": files}


def check_prior(c, tid: str, ref: str, md: str, t: dict, tree: pathlib.Path) -> dict:
    tpl = cutcfg(c).get("prior_tests_cmd")
    r = run(fill(tpl, files=t.get("changes") or [], ticket=tid, ref=ref), tree)
    if r.returncode != 0:
        raise FlowError(f"{tid} の前からの試験を出せない（cut.prior_tests_cmd が {r.returncode} で終わった）：\n{tail(r)}")
    out = r.stdout.strip()
    try:
        found = json.loads(out) if out.startswith("[") else [l.strip() for l in out.splitlines() if l.strip()]
    except ValueError:
        found = [l.strip() for l in out.splitlines() if l.strip()]
    own = set(t.get("tests") or [])
    found = sorted({f for f in found if f not in own})
    heading = cutcfg(c).get("prior_heading") or SECTION
    carry = set(t.get("tests") or []) | set(carry_of(c, md))
    lacking, not_carried = [], []
    for f in found:
        word, rest = prior_verdict(c, md, f)
        if word == "替えない":
            if not re.search(r"^\s*[—–\-:：（(]+\s*\S{2,}", rest):
                lacking.append(f"{f}（替えないの訳が無い）")
        elif word == "替える":
            if f not in carry:
                not_carried.append(f)
        else:
            lacking.append(f)
    probs = []
    if lacking:
        probs.append(f"「## {heading}」に {', '.join(lacking)} の行が無い（1 件ずつ「- <ファイル>: 替える」か「- <ファイル>: 替えない — <訳>」）")
    if not_carried:
        probs.append(f"替える前からの試験 {', '.join(not_carried)} が tests: にも carry: にも無い（切る段で替えて運ぶ。作る段では試験を替えられない）")
    if probs:
        raise FlowError(f"{tid} の前からの試験（changes: を使う試験 {len(found)} 件）：" + " ／ ".join(probs))
    return {"ok": True, "found": found}


def reds(xml_path: pathlib.Path, setup_red: str, hook_rx: str, units: set[str] | None = None) -> tuple[list[str], list[str]]:
    """JUnit の記録の赤を、準備・後片付けの赤と本体の赤に分けて返す。units を渡したら、本体の赤はその試験の単位（名前の区切りのどれか・pytest は [ の前とクラス・* で終わる単位は前の部分）に当たる testcase だけ"""
    root = ET.parse(xml_path).getroot()
    red_rx = re.compile(setup_red) if setup_red else None
    hook = re.compile(hook_rx or HOOK_RX)
    out, body = [], []
    suites = [root] if root.tag == "testsuite" else list(root.iter("testsuite"))
    for s in suites:
        for e in s:
            if e.tag in ("error", "failure"):   # 試験の外（組の準備）で落ちた
                first = (e.get("message") or e.text or "").strip().splitlines()
                out.append(f"{s.get('name', '')}（試験の外）：{first[0][:160] if first else ''}")
        for tc in s.findall("testcase"):
            for e in [*tc.findall("failure"), *tc.findall("error")]:
                msg = f"{e.get('message') or ''}\n{e.text or ''}"
                name = f"{tc.get('classname', '')} {tc.get('name', '')}"
                first = (e.get("message") or e.text or "").strip().splitlines()
                said = f"{tc.get('name', '')}：{first[0][:160] if first else ''}"
                setup = hook.search(name) or hook.search(e.get("message") or "") or (red_rx and red_rx.search(msg))
                parts = {x.strip() for x in re.split(r" [>›] ", tc.get("name", ""))} | {tc.get("name", "").split("[")[0], tc.get("classname", "").rsplit(".", 1)[-1]}
                if setup:
                    out.append(said)
                elif units is None or any(p == u or (u.endswith("*") and p.startswith(u[:-1])) for p in parts for u in units):
                    body.append(said)
    return out, body


UNIT_RX = re.compile(r"""^\s*(?:(?:test|it|describe)(?:\.(?!step\b)\w+)*\s*\(\s*(['"`])(.+?)\1|(?:async\s+)?def\s+(test\w*)\s*\(|class\s+(Test\w*))""")


def changed_units(c, ref: str, f: str) -> set[str]:
    """切る段の枝で中身を替えた試験の単位の名前（test・it・describe の名前・pytest の test_ 関数と Test クラス）。替えた行を含む単位＝その行より前でいちばん近い宣言。単位の外（import・頭の部品）だけの変更は単位を足さない（壊れれば準備の赤で出る）"""
    base = git(c.root, "merge-base", ref, c.mainline, check=False) or ref
    lines = set()
    for m in re.finditer(r"^@@ -\S+ \+(\d+)(?:,(\d+))? @@", git(c.root, "diff", "-U0", base, ref, "--", f, check=False), re.M):
        start, n = int(m.group(1)), int(m.group(2) if m.group(2) is not None else 1)
        lines.update(range(start, start + max(n, 1)))
    decl, units = None, set()
    text = subprocess.run(["git", "-C", str(c.root), "show", f"{ref}:{f}"], capture_output=True, text=True, encoding="utf-8", errors="replace").stdout
    for i, line in enumerate(text.splitlines(), 1):
        m = UNIT_RX.match(line)
        decl = next((g.split("${")[0] + "*" if "${" in g else g for g in (m.group(2), m.group(3), m.group(4)) if g), decl) if m else decl
        if i in lines and decl:
            units.add(decl)
    return units


def carried_tests(c, md: str, t: dict) -> list[str]:
    """carry: で運ぶ前からの試験：試験の形のファイルだけ（親のチケット・共有の台帳は流す物ではない）"""
    own = set(t.get("tests") or [])
    return [f for f in dict.fromkeys(carry_of(c, md)) if c.is_test(f) and f not in own]


def lock_files(c) -> list[str]:
    """依存の錠と、錠と食い違うと入れられない連れのファイル（設定 cut.lock_files：ファイル・フォルダ・glob・言語や道具の名前はスキルに書かない）。依存の葉の物を写しに置くときは同じ元から置く（宣言だけ新しく錠が古いと入れられない・2026-12-04 K-1442）。生成物（changes_ignore）とは別：葉の持ち物としてコミットしてよい（2026-12-05 PM12・K-1504）"""
    return list((c.cfg.get("cut") or {}).get("lock_files") or [])


def place_deps(c, tid: str, ref: str, md: str, t: dict, tree: pathlib.Path) -> list[str]:
    """試験の準備を流す前に、依存のチケット（とその依存・本線にまだ無い物）が作った物を写しに置く（2026-11-27：依存の migration の表・列・関数が無いだけで赤になった・K-993 ほか）。置く元は、その依存を持つ束の枝（作っている間）か合わせる先 r/<版>（入った後）。まだ束が無ければ置かない（切る段の枝の版＝写しのまま）。置くのは元が本線から変えたファイルだけ（試験・チケットの md・このチケットが運ぶ物は置かない）。遠い依存から置き、近い依存の版を上にする。置いた (チケット, 元) の並び"""
    import bundle  # noqa: PLC0415
    from starting import overlap_ignore  # noqa: PLC0415
    keep = set(entries(c, md, t)) - set(t.get("changes") or [])
    md_of = lambda d: c.ticket_path(d, pathlib.Path(".")).as_posix()  # noqa: E731
    on_main = lambda d: bool(git(c.root, "rev-parse", "-q", "--verify", f"{c.mainline}:{md_of(d)}", check=False))  # noqa: E731
    order: list[str] = []

    def walk(d: str, seen: frozenset) -> None:
        if d in seen or d in order or on_main(d):
            return
        try:
            ds = ticket_at(c, d, ref)[1].get("depends_on") or []
        except FlowError:
            ds = []
        for e in ds:
            walk(e, seen | {d})
        order.append(d)
    for d in t.get("depends_on") or []:
        walk(d, frozenset({tid}))
    out, ign = [], overlap_ignore(c)
    for d in order:
        src = bundle.source_of(c, d)
        if not src:
            continue
        base = git(c.root, "merge-base", c.mainline, src, check=False)
        placed: set[str] = set()
        for f in git(c.root, "diff", "--name-only", "--no-renames", base, src, check=False).splitlines():
            if not f.strip() or any(path_hits(f, g) for g in ign) or c.is_test(f) or f in keep or f.startswith(c.cfg["tickets"]["dir"].rstrip("/") + "/"):
                continue
            body = subprocess.run(["git", "-C", str(c.root), "show", f"{src}:{f}"], capture_output=True)
            dst = tree / f
            if body.returncode != 0:
                dst.unlink(missing_ok=True)
                continue
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(body.stdout)
            placed.add(f)
        for lock, ob in tree_files(c.root, src, lock_files(c) if placed else []).items():   # 依存の物を置いたら、錠と連れも同じ元から（フォルダ・glob も）
            (tree / lock).parent.mkdir(parents=True, exist_ok=True)
            (tree / lock).write_bytes(subprocess.run(["git", "-C", str(c.root), "cat-file", "blob", ob], capture_output=True, check=True).stdout)
        out.append(f"{d}（{src}）")
    return out


def run_smoke(c, tid: str, ref: str, md: str, t: dict, tree: pathlib.Path) -> dict:
    """cut.smoke を流す。新しい試験（tests:）と、この葉の実装に合わせて替えた前からの試験（「## 前からの試験を替えた所」に替えると書いたcarry: の試験）は実装がまだ無いので、準備・後片付けの赤だけを見る（answer=8f745003d023）。ほかの carry: の前からの試験は実装がもう本線か r/<版> に在るので、同じ命令をもう 1 回流して、切る段で替えた試験の単位（changed_units）の本体の赤も止める（2026-11-30：待ちを書き替えた前からの試験を流さずに精査へ出した）。触っていない単位の本体の赤は数えない（K-1364：替えたのは 1 行なのに、同じファイルの負荷の試験が手元の DB で赤になって止まった）。名前の絞りを命令に渡す設定は足さない（どの道具でも JUnit の名前で照らす）"""
    cc = cutcfg(c)
    deps = place_deps(c, tid, ref, md, t, tree)
    carried = carried_tests(c, md, t)
    checked = [f for f in carried if not prior_changed(c, md, f)]
    units = sorted({u for f in checked for u in changed_units(c, ref, f)})
    rec = {"at": now(), "carried": carried, "checked": checked, "units": units, "deps": deps, "junit": [], "setup_red": [], "body_red": []}
    groups = [("cut-smoke.xml", [*(t.get("tests") or []), *(f for f in carried if f not in checked)], False), ("cut-smoke-carried.xml", checked, True)]
    for name, tests, body in [g for g in groups if g[1]] or groups[:1]:
        junit = c.out_dir(tid) / name
        junit.unlink(missing_ok=True)
        r = run(fill(cc["smoke"], tests=tests, junit=str(junit), ticket=tid, ref=ref), tree, env={"TICKET_FLOW_JUNIT": str(junit)})
        rec["junit"].append(str(junit))
        if not junit.is_file():
            rec["setup_red"].append(f"JUnit の記録が出なかった（準備で落ちた疑い・{name}）：{tail(r, 6)}")
            continue
        try:
            setup, red = reds(junit, cc.get("setup_red") or "", cc.get("hook_rx") or "", set(units) if body else None)
        except ET.ParseError as e:
            setup, red = [f"JUnit の記録を読めない（{name}）：{e}"], []
        rec["setup_red"] += setup
        rec["body_red"] += red if body else []
    rec["ok"] = not rec["setup_red"] and not rec["body_red"]
    return rec


COPY_WHY = ("写しの言い回し。写さずに共通の部品を使う（無ければ先に部品の葉を切り、depends_on にする）。部品の決まりには見た目だけでなく" "「いつ・どの形で出すか」（動き）も書く（design-system.md §8）")


def shapes(c) -> list[dict]:
    """止める形の一覧：既定の写しの言い回し（チケットの md）＋設定 cut.shapes（files が無ければチケットの md・あれば試験の glob）"""
    return [*({"rx": x, "why": COPY_WHY} for x in COPY_RX), *(cutcfg(c).get("shapes") or [])]


def check_shapes(c, tid: str, ref: str, md: str, t: dict) -> dict:
    """チケットの md（```search の囲みの中は数えない）と試験（tests:・carry: の試験の形・枝に在る物）を止める形で見る。当たれば止める"""
    texts = {"": re.sub(r"^```search[ \t]*\n.*?^```", lambda m: "\n" * m.group().count("\n"), md, flags=re.M | re.S).replace(tid, "")}
    for f in dict.fromkeys([*(t.get("tests") or []), *carried_tests(c, md, t)]):
        r = subprocess.run(["git", "-C", str(c.root), "show", f"{ref}:{f}"], capture_output=True, text=True, encoding="utf-8")
        if r.returncode == 0:   # 無い生成の試験は cut_blobs が扱う
            texts[f] = r.stdout
    hits = []
    for sh in shapes(c):
        globs = [sh["files"]] if isinstance(sh.get("files"), str) else sh.get("files") or []
        rx = re.compile(sh["rx"], re.M)
        for f, text in texts.items():
            if not (any(path_hits(f, g) for g in globs) if globs else f == ""):   # files があれば試験・無ければチケットの md
                continue
            for m in rx.finditer(text):
                line = text.count("\n", 0, m.start()) + 1
                hits.append(f"{f or '（チケット）'}:{line} {text.splitlines()[line - 1].strip()[:80]} — {sh.get('why', '')}")
    if hits:
        raise FlowError(f"{tid} に止める形がある（切る段で直してから cut-review をやり直す）：\n  " + "\n  ".join(hits[:12]))
    return {"ok": True, "shapes": len(shapes(c)), "files": len(texts) - 1}


def own_changes(root: pathlib.Path, rng: str) -> set[str]:
    """枝の自分の線（first-parent）のコミットが、それぞれ自分で変えたファイル。ふつうのコミットは親との差、合わせのコミットは機械の3 方向の合わせとの差（--remerge-diff：解いた所と、合わせの中で書き換えた所）。取り込んだほかの枝が運んだ物は数えない"""
    out = git(root, "log", "--first-parent", "--no-renames", "--diff-merges=remerge", "--format=", "--name-only", rng)
    return {f for f in out.splitlines() if f.strip()}


def check_landed_md(c, ref: str) -> None:
    """切る段の枝 ref が自分のコミットで替えた（own_changes・ほかの枝を取り込んで運んだ物は数えない）、本線に在るチケット（入った物・前からの物）の md で、本線の版とまだ違う物は、その md を changes: に書いた葉がこの枝にいること。本線に在る md は束の作業場所に置かない（shared.place が置くのは版のチケットの物だけ）ので、チケットの持ち物として運ぶほかに届く道が無い。書いたチケットがいなければ黙って落ちる（2026-12-02 v1.0.3：切る段の枝で消した 7 本の頭が合わせた木に届かず、全部の CI が赤）"""
    import shared  # noqa: PLC0415
    fork = git(c.root, "merge-base", c.mainline, ref, check=False)
    if not fork:
        return
    blob = lambda rev, f: git(c.root, "rev-parse", "-q", "--verify", f"{rev}:{f}", check=False)  # noqa: E731
    mine = own_changes(c.root, f"{fork}..{ref}") & set(git(c.root, "diff", "--name-only", "--no-renames", fork, ref, check=False).splitlines())
    md = [f for f in mine if shared.is_ticket_md(c, f) and blob(c.mainline, f)]
    landed = sorted(adds(c.root, md, fork, c.mainline, ref))   # 本線にまだ足す物が有る md（1 つの規則：運んだ葉が先に入り、本線でほかの行も変わっていても誤らない）
    named = [g for _k, (_md, t) in siblings_in(c, ref, "").items() for g in (t.get("changes") or [])] if landed else []
    lost = [f for f in landed if not any(path_hits(f, g) for g in named)]
    if lost:
        raise FlowError(f"切る段の枝 {ref} で、本線に在るチケットの md を替えたのに、どのチケットの changes: にも無い（束の枝に届かない）："
                        f"{', '.join(lost[:12])}{' …' if len(lost) > 12 else ''}。替えを運ぶチケットの changes: に書くか、切る段の枝で本線の版に戻してから cut-review をやり直す")


def config_problems(cfg: dict) -> list[str]:
    probs = []
    for i, rule in enumerate(cfg.get("touch_rules") or []):
        if not isinstance(rule, dict) or not isinstance(rule.get("when"), dict) or not rule.get("needs"):
            probs.append(f"touch_rules[{i}] は {{when: {{…}}, needs: [glob…], why: …}} の形にする")
            continue
        bad = set(rule["when"]) - {"field", "match", "changes", "tests", "rows"}
        if bad:
            probs.append(f"touch_rules[{i}].when に知らない鍵 {', '.join(sorted(bad))}")
    cc = cfg.get("cut") or {}
    for i, sh in enumerate(cc.get("shapes") or []):
        if not isinstance(sh, dict) or not sh.get("rx") or not sh.get("why"):
            probs.append(f"cut.shapes[{i}] は {{files: [試験の glob]（無ければチケットの md）, rx: …, why: …}} の形にする")
            continue
        try:
            re.compile(sh["rx"])
        except re.error as e:
            probs.append(f"cut.shapes[{i}] の rx が正規表現でない：{e}")
    if "copy_phrases" in (cfg.get("cut") or {}):
        probs.append("cut.copy_phrases は cut.shapes に移す（{rx: …, why: …}・files を書かなければチケットの md を見る）")
    import shared  # noqa: PLC0415
    probs += shared.problems(cfg)
    cc = cfg.get("cut") or {}
    for key, ph in (("scope_cmd", "{files}"), ("prior_tests_cmd", "{files}"), ("smoke", "{tests}")):
        if cc.get(key) and ph not in cc[key]:
            probs.append(f"cut.{key} に {ph} が無い（チケットの物を渡せない）")
    for key in ("setup_red", "hook_rx", "fail_rx", "cleanup_rx"):
        if cc.get(key):
            try:
                re.compile(cc[key])
            except re.error as e:
                probs.append(f"cut.{key} の正規表現が誤り：{e}")
    return probs


# ── ぶつかりの元（2026-11-19 決める人「根本から汎用的にも変えろ」） ──

def siblings_in(c, ref: str, me: str) -> dict[str, tuple[str, dict]]:
    """切る段の枝 ref にあって、まだ本線に入っていないほかのチケット：{ID: (md, t)}"""
    t = c.cfg["tickets"]
    out = {}
    r = subprocess.run(["git", "-C", str(c.root), "ls-tree", "--name-only", ref, f"{t['dir']}/"], capture_output=True, text=True)
    for f in r.stdout.split():
        k = ticket_id(c.cfg, f)
        if not k or k == me:
            continue
        # 本線に同じ md が在るチケットは、もう入った物か前からの物：数えない
        if subprocess.run(["git", "-C", str(c.root), "cat-file", "-e", f"{c.mainline}:{f}"], capture_output=True).returncode == 0:
            continue
        try:
            out[k] = ticket_at(c, k, ref)
        except FlowError:
            continue
    return out


def check_hotspots(c, tid: str, ref: str, md: str, t: dict) -> None:
    """同じ切る段の、依存で結ばれていないほかの葉と、変えるファイルが重なれば止める（作り始めてから取り込みでぶつかる元を、切る段で決める）。依存で結ばれた葉どうしの重なりは知らせるだけ（止めない）。決め方は 3 つ：ファイルを葉ごとのファイルに分ける（.d/ など）／足すだけの一覧なら catch_up.union、別々の所を直すだけなら overlap_ok に足す／依存にする"""
    import starting  # noqa: PLC0415
    sib = siblings_in(c, ref, tid)
    if not sib:
        return
    deps = {k: set((v[1].get("depends_on") or [])) for k, v in sib.items()}
    deps[tid] = set(t.get("depends_on") or [])

    def reach(a: str, b: str) -> bool:      # a が b に（依存をたどって）つながるか
        seen, todo = set(), [a]
        while todo:
            x = todo.pop()
            if x == b:
                return True
            if x in seen:
                continue
            seen.add(x)
            todo.extend(deps.get(x) or [])
        return False
    mine = starting.touch_set(c, md, t)
    hits, told = [], []
    for k, (smd, st_) in sorted(sib.items()):
        both = starting.overlapping(mine, starting.touch_set(c, smd, st_))
        if not both:
            continue
        say = f"{k}（{', '.join(both[:6])}{' …' if len(both) > 6 else ''}）"
        (told if reach(tid, k) or reach(k, tid) else hits).append(say)
    if told:
        print(f"注意 — {tid} は、依存で結ばれた葉と変えるファイルが重なる（止めない・同じ束に入り、作る人が 1 人で書く）：" + " ／ ".join(told))
    if hits:
        raise FlowError(f"{tid} は、同じ切る段の依存で結ばれていない葉と、変えるファイルが重なる（束の枝でぶつかる元）："
                        + " ／ ".join(hits) + "。切る段で 1 つに決める：ファイルを葉ごとのファイルに分ける／足すだけの一覧なら設定 catch_up.union、"
                        "別々の所を直すだけなら設定 overlap_ok に足す／依存にする")
