#!/usr/bin/env python3
"""画面を作る・変えるチケットに「正のモック」（突き合わせの組の id か、部品先行のモックの状態の id）が在り、持ち主と両向きで合うか（K-215・K-300・K-1355・D-143.5）。

  python3 scripts/ci/canvas_field_gate.py --ledger-base-ref <本線との分かれ目>   台帳は分かれ目の台帳より増やせない
  python3 scripts/ci/canvas_field_gate.py --no-base                              分かれ目と比べない（手元で流すとき。明示しないと赤）
  そのほか：--root <根>（既定はこの台本の置き場の 2 つ上）・--ticket <ID>（CI のチケットの回）・--leaves "<葉の番号…>"（段の全部の CI の回）・
  --leaf-files '<JSON の字>'（統合の枝の回の葉ごとの持ち物・CI の入口 leaf_files・K-1368）

当てるチケット（11_tickets/K-*.md の直下。_old は見ない）：stage が「確認中」「完了」（取り込み済み）でなく、子を持たず、
  頭の changes に apps/web/(app|features|components|styles)/ の道があるもの（lib は入れない・生成物は除く：CI の回と同じ load_ignore）。screens・area では当てない（K-1355）
当てたチケットの頭は「正のモック」を持つ：空でない canvas: [<組の id>, …] か mock: [<状態の id>, …]。canvas: [] は正と数えない
  ・canvas の組は 04_design/fidelity.json に在り、組の owner がこのチケット（状態は組が持つ）
  ・全部の画面に効くチケットは canvas: [全部の組]（ほかの id と混ぜない）
CI のチケットの回（--ticket と --ledger-base-ref）：正の無いチケットなら、git diff <分かれ目>...HEAD の名前に画面のコードがあれば赤
  （--no-base・--ticket が無い・空の回は見ない）。台帳の行は未着手のあいだだけ通す（作業中・保留は赤）
段の全部の CI の回（--leaves と --ledger-base-ref）：葉ごとに、git log --no-merges <分かれ目>..HEAD のうち葉の取り込みのコミット
  （件名が「<葉の番号> merge: 葉の持ち物を段の枝に入れる」か、その後ろに（…）が付く物・ticket-flow の merge.py と stagefix.py）が
  変えたファイルの和から、生成物（load_ignore：ticket-flow.yaml の changes_ignore と generators の outputs）を除いて見る。正の無い葉が画面のコードを変えていれば赤
  （取り込み済みの葉も見る）。段の側のコミット（「<最初の葉> docs: 段 …」「<最初の葉> merge: 段 …」）は葉の番号を名乗っても数えない。
  取り込みのコミットが 1 つも無い葉は赤（件名の形が変わった・段の枝に入っていないを黙って緑にしない・K1355-CG-024）。
  統合の枝の回（「<最初の葉> merge: 段 <名> の持ち物を統合の枝に入れる」か「… を統合の枝に入れる（…）」がある・integq.py）は、
  葉の取り込みが段ごとに 1 つにまとまるので葉ごとの差分と取り込みの数えは見ない。--leaf-files（{"<葉の番号>": ["<道>", …], …}・
  ticket-flow が渡す葉の取り込みのコミットが変えたファイルの和・changes-add の物も含む）があれば、葉ごとにその持ち物から生成物を除き、
  正の無い葉が画面のコードを変えていれば赤（K-1368）。--leaf-files が空の回は葉ごとの差分を見ないと知らせる（無い番号・changes_ignore は赤のまま）。
  --leaf-files の赤：JSON でない・{番号: [字…]} の形でない／--leaves の葉が JSON に無い／JSON の番号が --leaves に無い／
  --leaf-files があるのに --leaves が空（--no-base の回も）。段の枝の回（統合のコミットが無い）は --leaf-files を読まない
逆向き：組の owner は 11_tickets に在り、取り込み済みでなければ canvas を持ち、そこに組の id が在る（取り込み済みの持ち主は見ない）
部品先行のモック（design-system.md §8・K-300）：mock: [<状態の id>, …] は空でない canvas と混ぜない（canvas: [] が残るのは混ぜたと数えない）。
  状態は apps/web/app/(dev)/dev/mock/<置き場>/mocks.tsx の `export const MOCKS` の並びの { id: "…", …, ticket: "K-…" }（折った行も読む）。
  id は状態に在り、状態の ticket がこのチケット（その状態の置き場を changes に持つ運ぶチケットは、ほかの持ち主の状態も書ける）。
  逆向き：状態の ticket は K-<数> の形で、11_tickets に在り取り込み済みでなければ mock: に状態の id が在る（まだ無い持ち主は見ない）。
  mock: を持つチケットがあるのに置き場が 1 つも無い・読めないなら赤。台帳に載ったチケットが mock を書いたら赤
台帳 scripts/ci/canvas_field_ledger.json（{"_doc", "entries": [{ticket, reason}]}）：今ある正の無いチケットを載せて通す。減らすだけ。
  赤：空でない canvas を書いた・mock を書いた・ファイルが無いのに残る行（台帳から消す）／分かれ目の台帳に無い行／入れた時点の行の数を超えた／
  同じ行が 2 つ・理由が空。取り込み済みで当たらなくなった行は「台帳から消してよい」と出すだけ（取り込みの台本が stage を書いた回を赤にしない）。
  分かれ目に台帳のファイルが無い回（台帳を入れる回）は知らせて比べない（行の数の上限は効く）。

頭の canvas_none（前の「見た目を変えない」の宣言）は読まない（K-1355・answer=bb5f84e2f1bf）。書いてあっても赤にも緑にもしない。
"""
from __future__ import annotations

import argparse
import functools
import json
import os
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ci_scope_pending  # noqa: E402

HERE = Path(__file__).resolve().parent
DEFAULT_ROOT = HERE.parent.parent
TICKETS_REL = "11_tickets"
FIDELITY_REL = "04_design/fidelity.json"
LEDGER_REL = "scripts/ci/canvas_field_ledger.json"
LEDGER_CAP = 27                       # 台帳を入れた時点の行の数（K-215）。減らすだけなので超えたら赤
ALL_GROUPS = "全部の組"
MERGED = {"確認中", "完了"}
STARTED = {"作業中", "保留"}             # 台帳の行は未着手のあいだだけ通す
SCREEN_CODE = re.compile(r"^apps/web/(app|features|components|styles)/")   # components は k・ui・shell など全部。lib は入れない
HEAD = re.compile(r"^---\n(.*?)\n---\n", re.S)
TICKET_FILE = re.compile(r"^K-\d+\.md$")
MOCK_GLOB = "apps/web/app/(dev)/dev/mock/*/mocks.tsx"
MOCK_ARRAY = re.compile(r"export\s+const\s+MOCKS\b[^=]*=\s*\[(.*?)\n\];", re.S)
MOCK_ENTRY = re.compile(r"\{\s*id:\s*\"([^\"]+)\",[^{}]*?\bticket:\s*\"([^\"]*)\"[^{}]*?\}", re.S)
TICKET_ID = re.compile(r"^K-\d+$")
FLOW_YAML = "ticket-flow.yaml"
BUNDLE_IN = re.compile(r"^v\d+\.\d+\.\d+(?:\.\d+)?-\d+ ")   # 束の形（bundle.py）：束の葉の持ち物は束のコミット（件名の頭が束の名・束の CI の回は合わせる前の束の枝のコミット、全部の CI の回は「<束> feat: 束」の合わせ）にまとまる（葉ごとの取り込みのコミットは無い）。版は枝番 v1.0.5.1 も
LEAF_IN = re.compile(r"^(K-\d+) merge: 葉の持ち物を段の枝に入れる(（[^）]*）)?$")   # ticket-flow の merge.py enter_leaf・stagefix.py の件名
COMMIT_SEP = "\x1e"
INTEG_IN = re.compile(r"^K-\d+ merge: 段 .+?(の持ち物を統合の枝に入れる|を統合の枝に入れる（[^）]*）)$")   # ticket-flow の integq.py の _put と段リーダーの直し


class Unreadable(Exception):
    """読む物が無い・読めない・形が違う（赤にして名前を出す）"""


# ---------------------------------------------------------------- 読む
def parse_head(text: str) -> dict:
    """チケットの頭（--- で囲む）。[a, b] は一覧にする（scripts/tickets/build_index.py の parse と同じ読み方）"""
    m = HEAD.match(text)
    if not m:
        raise ValueError("頭（--- で囲む）が無い")
    head: dict = {}
    for line in m.group(1).split("\n"):
        if not line.strip() or line.startswith("#"):
            continue
        k, _, v = line.partition(":")
        v = v.strip()
        head[k.strip()] = [x.strip() for x in v[1:-1].split(",") if x.strip()] if v.startswith("[") and v.endswith("]") else v
    return head


def as_list(v) -> list[str]:
    if isinstance(v, list):
        return v
    return [v] if v else []


def load_tickets(root: Path) -> dict[str, dict]:
    d = root / TICKETS_REL
    if not d.is_dir():
        raise Unreadable(f"{TICKETS_REL} が無い（{d}）")
    out: dict[str, dict] = {}
    for p in sorted(d.iterdir()):
        if not (p.is_file() and TICKET_FILE.match(p.name)):
            continue
        try:
            out[p.stem] = parse_head(p.read_text(encoding="utf-8"))
        except (OSError, UnicodeDecodeError, ValueError) as e:
            raise Unreadable(f"{TICKETS_REL}/{p.name} が読めない（{e}）") from e
    if not out:
        raise Unreadable(f"{TICKETS_REL} に K-*.md が 1 枚も無い（{d}）")
    return out


def load_json(path: Path, rel: str, key: str) -> list:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as e:
        raise Unreadable(f"{rel} が無い（{path}）") from e
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as e:
        raise Unreadable(f"{rel} が読めない（{e}）") from e
    if not isinstance(data, dict) or not isinstance(data.get(key), list):
        raise Unreadable(f"{rel} の形が違う（\"{key}\" が並びでない）")
    return data[key]


def load_groups(root: Path) -> dict[str, str]:
    """組の id → 持ち主"""
    groups: dict[str, str] = {}
    for g in load_json(root / FIDELITY_REL, FIDELITY_REL, "groups"):
        if not (isinstance(g, dict) and isinstance(g.get("id"), str) and isinstance(g.get("owner"), str)):
            raise Unreadable(f"{FIDELITY_REL} の形が違う（id と owner の字を持たない組がある：{g!r:.80}）")
        groups[g["id"]] = g["owner"]
    return groups


def load_mocks(root: Path) -> dict[str, tuple[str, str]]:
    """モックの状態の id → (持ち主, 置き場の道 apps/web/app/(dev)/dev/mock/<置き場>/)。置き場のファイルが無ければ空"""
    out: dict[str, tuple[str, str]] = {}
    for path in sorted(root.glob(MOCK_GLOB)):
        rel = path.relative_to(root).as_posix()
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as e:
            raise Unreadable(f"{rel} が読めない（{e}）") from e
        m = MOCK_ARRAY.search(text)
        if not m:
            raise Unreadable(f"{rel} に `export const MOCKS = [` … `];` の並びが無い")
        found = MOCK_ENTRY.findall(m.group(1))
        if not found:
            raise Unreadable(f"{rel} の MOCKS に状態（{{ id: \"…\", …, ticket: \"…\" }}）が 1 つも無い")
        folder = rel.rsplit("/", 1)[0] + "/"
        for mid, owner in found:
            if mid in out:
                raise Unreadable(f"モックの状態 {mid} が 2 つある（{out[mid][1]} と {folder}）")
            out[mid] = (owner, folder)
    return out


def load_ledger(path: Path, rel: str) -> list[dict]:
    entries = load_json(path, rel, "entries")
    for e in entries:
        if not (isinstance(e, dict) and isinstance(e.get("ticket"), str) and isinstance(e.get("reason"), str)):
            raise Unreadable(f"{rel} の形が違う（ticket と reason の字を持たない行がある：{e!r:.80}）")
    return entries


# ---------------------------------------------------------------- 判定
def parents_of(tickets: dict[str, dict]) -> set[str]:
    return {h["parent"] for h in tickets.values() if isinstance(h.get("parent"), str) and h.get("parent")}


def is_merged(head: dict) -> bool:
    return head.get("stage") in MERGED


def screen_code(files, ignore: list[str]) -> list[str]:
    """道のうち画面のコードの置き場に当たり、生成物（load_ignore）でない物。頭の changes も CI の回の差分もこの 1 つで見る"""
    return [f for f in without_ignored(set(files), ignore) if SCREEN_CODE.match(f)]


def screen_hits(head: dict, ignore: list[str]) -> list[str]:
    """changes のうち画面のコードの置き場に当たる道（生成物は除く）"""
    return screen_code(as_list(head.get("changes")), ignore)


def applies(tid: str, head: dict, parents: set[str], ignore: list[str]) -> bool:
    """当てるのは changes が画面のコードに当たるかだけで決める（screens・area の宣言では当てない・K-1355）"""
    return not is_merged(head) and tid not in parents and bool(screen_hits(head, ignore))


def has_canvas_groups(head: dict) -> bool:
    """canvas が空でない並び（canvas: [] は無いのと同じ）"""
    cv = head.get("canvas")
    return isinstance(cv, list) and bool(cv)


def has_positive(head: dict) -> bool:
    """正のモック：mock の欄が在る（中身は mock_problems が見る）か、canvas が空でない並び"""
    return "mock" in head or has_canvas_groups(head)


def missing_positive(tid: str, head: dict, ignore: list[str]) -> str:
    hits = screen_hits(head, ignore)
    more = f" ほか {len(hits) - 1} 件" if len(hits) > 1 else ""
    return (f"{tid}：changes に画面のコード（{hits[0]}{more}）があるのに正のモックが無い。"
            "canvas: [<組の id>] か mock: [<状態の id>] を書く（見た目を変えない葉も、今の画面の状態を書く）")


def canvas_problems(tid: str, head: dict, groups: dict[str, str]) -> list[str]:
    """空でない canvas（または並びでない canvas）を持つチケットの中身（形・無い組・別の持ち主・全部の組の混ぜ方）"""
    cv = head["canvas"]
    if not isinstance(cv, list):
        return [f"{tid}：canvas は [<組の id>, …] の形で書く（今は {cv!r}）"]
    bad: list[str] = []
    if ALL_GROUPS in cv and len(cv) > 1:
        bad.append(f"{tid}：canvas の {ALL_GROUPS} をほかの id と混ぜている（{', '.join(cv)}）")
    for gid in cv:
        if gid == ALL_GROUPS:
            continue
        if gid not in groups:
            bad.append(f"{tid}：canvas の組 {gid} が {FIDELITY_REL} に無い")
        elif groups[gid] != tid:
            bad.append(f"{tid}：canvas の組 {gid} の持ち主は {groups[gid]}（このチケットではない）")
    return bad


def carries(head: dict, folder: str) -> bool:
    """その状態の置き場（またはその下の道）を changes に持つ運ぶチケットか"""
    return any(c == folder or c.startswith(folder) or c == folder.rstrip("/") for c in as_list(head.get("changes")))


def mock_problems(tid: str, head: dict, mocks: dict[str, tuple[str, str]]) -> list[str]:
    """mock を持つチケットの中身（形・混ぜ方・無い状態・別の持ち主）"""
    mk = head["mock"]
    if not isinstance(mk, list):
        return [f"{tid}：mock は [<状態の id>, …] の形で書く（今は {mk!r}）"]
    bad: list[str] = []
    if has_canvas_groups(head):
        bad.append(f"{tid}：mock と canvas を混ぜている（どちらか 1 つ）")
    if not mk:
        return bad + [f"{tid}：mock が空。正のモックの状態の id を書く"]
    if not mocks:
        return bad + [f"{tid}：mock を書いたのにモックの置き場 {MOCK_GLOB} が無い"]
    for mid in mk:
        if mid not in mocks:
            bad.append(f"{tid}：mock の状態 {mid} が {MOCK_GLOB} の MOCKS に無い")
            continue
        owner, folder = mocks[mid]
        if owner != tid and not carries(head, folder):
            bad.append(f"{tid}：mock の状態 {mid} の持ち主は {owner}（このチケットではなく、置き場 {folder} を運ぶチケットでもない）")
    return bad


def mock_owner_problems(tickets: dict[str, dict], mocks: dict[str, tuple[str, str]]) -> list[str]:
    """逆向き：状態の持ち主の字は K-<数>。11_tickets に在り取り込み済みでなければ mock に状態の id が在る"""
    bad: list[str] = []
    for mid, (owner, _folder) in mocks.items():
        if not TICKET_ID.match(owner):
            bad.append(f"状態 {mid} の持ち主の字 {owner} が K-<数> の形でない")
            continue
        head = tickets.get(owner)
        if head is None or is_merged(head):
            continue
        if "mock" not in head:
            bad.append(f"状態 {mid} の持ち主 {owner} に mock が無い（mock: [{mid}, …] を書く）")
        elif mid not in as_list(head["mock"]):
            bad.append(f"状態 {mid} の持ち主 {owner} の mock に {mid} が無い")
    return bad


def owner_problems(tickets: dict[str, dict], groups: dict[str, str]) -> list[str]:
    """逆向き：組の持ち主が在り、取り込み済みでなければ canvas に組の id を書いている"""
    bad: list[str] = []
    for gid, owner in groups.items():
        head = tickets.get(owner)
        if head is None:
            bad.append(f"組 {gid} の持ち主 {owner} が {TICKETS_REL} に無い")
        elif is_merged(head):
            continue
        elif "canvas" not in head:
            bad.append(f"組 {gid} の持ち主 {owner} に canvas が無い（台帳に載っていれば台帳から外して canvas: [{gid}, …] を書く）")
        elif gid not in as_list(head["canvas"]):
            bad.append(f"組 {gid} の持ち主 {owner} の canvas に {gid} が無い")
    return bad


def ticket_problems(tickets: dict[str, dict], groups: dict[str, str], ledgered: set[str],
                    mocks: dict[str, tuple[str, str]] | None = None, ignore: list[str] | None = None) -> list[str]:
    parents = parents_of(tickets)
    mocks = mocks or {}
    bad: list[str] = []
    for tid, head in tickets.items():
        if is_merged(head):
            continue
        if "mock" in head:
            bad += mock_problems(tid, head, mocks)
        elif "canvas" in head and (has_canvas_groups(head) or not isinstance(head["canvas"], list)):
            bad += canvas_problems(tid, head, groups)
        elif applies(tid, head, parents, ignore or []) and tid not in ledgered:
            bad.append(missing_positive(tid, head, ignore or []))
    return bad + owner_problems(tickets, groups) + mock_owner_problems(tickets, mocks)


def ledger_problems(entries: list[dict], tickets: dict[str, dict], ignore: list[str] | None = None) -> tuple[list[str], list[str]]:
    parents = parents_of(tickets)
    bad: list[str] = []
    notes: list[str] = []
    seen: set[str] = set()
    if len(entries) > LEDGER_CAP:
        bad.append(f"台帳が {len(entries)} 行。入れた時点の {LEDGER_CAP} 行を超えた（台帳は減らすだけ）")
    for e in entries:
        tid = e["ticket"]
        if tid in seen:
            bad.append(f"台帳の {tid} が 2 行ある")
        seen.add(tid)
        if not e["reason"].strip():
            bad.append(f"台帳の {tid} の理由が空")
        head = tickets.get(tid)
        if head is None:
            bad.append(f"台帳の {tid} のファイルが {TICKETS_REL} に無い：台帳から消す")
        elif has_canvas_groups(head):
            bad.append(f"台帳の {tid} は canvas を書いた：台帳から消す")
        elif "mock" in head:
            bad.append(f"台帳の {tid} は mock を書いた：台帳から消す")
        elif head.get("stage") in STARTED:
            bad.append(f"台帳の {tid} は {head.get('stage')}：着手した：canvas を書いて台帳から消す（台帳は未着手のあいだだけ）")
        elif not applies(tid, head, parents, ignore or []):
            notes.append(f"台帳の {tid} はもう当たらない（取り込み済み・子を持つ・画面に触らない）：台帳から消してよい")
    return bad, notes


def _git(root: Path, *args: str) -> subprocess.CompletedProcess:
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True, env=env)


def base_problems(root: Path, ref: str, entries: list[dict]) -> tuple[list[str], list[str]]:
    if _git(root, "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}").returncode != 0:
        return [f"比べる版 {ref} が読めない（分かれ目の台帳と比べられない）"], []
    if _git(root, "cat-file", "-e", f"{ref}:./{LEDGER_REL}").returncode != 0:
        return [], [f"版 {ref} に {LEDGER_REL} が無い：台帳を入れる回（比べない。{LEDGER_CAP} 行の上限は効く）"]
    r = _git(root, "show", f"{ref}:./{LEDGER_REL}")
    try:
        data = json.loads(r.stdout) if r.returncode == 0 else None
        base = {e["ticket"] for e in data["entries"]}
    except (TypeError, KeyError, json.JSONDecodeError) as e:
        return [f"版 {ref} の {LEDGER_REL} が読めない（{r.stderr.strip() or e}）"], []
    return [f"台帳の {t} は分かれ目（{ref}）の台帳に無い（台帳は増やせない）" for t in sorted({e["ticket"] for e in entries} - base)], []


def diff_problems(root: Path, ref: str, tid: str, tickets: dict[str, dict], ignore: list[str]) -> list[str]:
    """--ticket のチケットに正のモックが無ければ、分かれ目との実際の差分（名前）に画面のコードがあれば赤"""
    head = tickets.get(tid)
    if head is None:
        return [f"--ticket の {tid} が {TICKETS_REL} に無い"]
    if has_positive(head):
        return []
    r = _git(root, "diff", "--name-only", f"{ref}...HEAD")
    if r.returncode != 0:
        return [f"分かれ目 {ref} との差分が読めない（{r.stderr.strip()}）"]
    hits = screen_code(r.stdout.splitlines(), ignore)
    return [f"{tid}：正のモックが無いのに分かれ目（{ref}）との差分に画面のコードがある：{n}（changes に書いて canvas か mock を書く）"
            for n in hits]


def load_ignore(root: Path) -> list[str]:
    """生成物の git の glob の型：ticket-flow.yaml の changes_ignore と generators の outputs（生成器の出力・ticket-flow の has_screen と同じ正本）。
    changes_ignore が無い・並びでない・generators の outputs が字の並びでないは Unreadable"""
    msg = f"{FLOW_YAML} の changes_ignore が読めない（生成物を外せない）"
    try:
        import yaml  # CI の容れ物と手元に在る（ほかの検査と同じ）
        data = yaml.safe_load((root / FLOW_YAML).read_text(encoding="utf-8"))
    except Exception as e:  # noqa: BLE001 — 無い・読めない・形違いはどれも赤にして名前を出す
        raise Unreadable(f"{msg}：{e}") from e
    ign = data.get("changes_ignore") if isinstance(data, dict) else None
    if not (isinstance(ign, list) and all(isinstance(x, str) for x in ign)):
        raise Unreadable(msg)
    gens = (data.get("generators") or {}).get("list") if isinstance(data.get("generators"), dict) else []
    outs = [o for g in gens or [] if isinstance(g, dict) for o in g.get("outputs") or []]
    if not all(isinstance(o, str) for o in outs):
        raise Unreadable(f"{FLOW_YAML} の generators の outputs が字の並びでない（生成物を外せない）")
    return list(dict.fromkeys([*ign, *outs]))


def commit_log(root: Path, ref: str) -> list[tuple[str, set[str]]]:
    """分かれ目からの合わせでないコミットの（件名, 変えたファイル）"""
    r = _git(root, "log", "--no-merges", f"--format={COMMIT_SEP}%s", "--name-only", f"{ref}..HEAD")
    if r.returncode != 0:
        raise Unreadable(f"分かれ目 {ref} からのコミットが読めない（{r.stderr.strip()}）")
    out: list[tuple[str, set[str]]] = []
    for chunk in r.stdout.split(COMMIT_SEP)[1:]:
        lines = chunk.split("\n")
        out.append((lines[0].strip(), {ln.strip() for ln in lines[1:] if ln.strip()}))
    return out


def leaf_commits(log: list[tuple[str, set[str]]]) -> dict[str, set[str]]:
    """葉の取り込みの件名のコミットが変えたファイル（葉の番号 → 道の集まり）。取り込みのコミットが無い葉は入らない"""
    out: dict[str, set[str]] = {}
    for subject, files in log:
        m = LEAF_IN.match(subject)
        if m:
            out.setdefault(m.group(1), set()).update(files)
    return out


def leaf_files(root: Path, ref: str, tid: str, ignore: list[str]) -> list[str]:
    """葉の取り込みのコミットが変えたファイルの和から、生成物を除いた物"""
    return without_ignored(leaf_commits(commit_log(root, ref)).get(tid, set()), ignore)


def _glob_class(pat: str, i: int) -> tuple[str, int] | None:
    """[…] の字の組（p[i] は [）を正規の式に移す。/ には当てない。閉じが無ければ None（[ は字のまま）"""
    j = i + 1
    neg = j < len(pat) and pat[j] in "!^"
    j += neg
    items: list[str] = []
    first = True
    while j < len(pat) and (pat[j] != "]" or first):
        first = False
        c = pat[j]
        if c == "\\" and j + 1 < len(pat):
            j += 1
            c = pat[j]
        if j + 2 < len(pat) and pat[j + 1] == "-" and pat[j + 2] != "]":
            hi = pat[j + 2]
            if hi == "\\" and j + 3 < len(pat):
                j += 1
                hi = pat[j + 2]
            items.append(f"{re.escape(c)}-{re.escape(hi)}")
            j += 3
            continue
        items.append(re.escape(c))
        j += 1
    if j >= len(pat):
        return None
    body = "".join(items)
    return (f"[^/{body}]" if neg else f"(?:(?!/)[{body}])"), j + 1


@functools.lru_cache(maxsize=None)
def _glob_re(pat: str) -> re.Pattern[str]:
    """git の :(glob) の当て方（wildmatch の WM_PATHNAME）を正規の式に移す。
    * と ? は / をまたがない・[…] は字の組（/ に当てない）・頭か / の後で / か末に続く ** は 0 段以上のフォルダ（それ以外の ** は * と同じ）・\\ は次の字をそのまま"""
    out: list[str] = []
    i, n = 0, len(pat)
    while i < n:
        c = pat[i]
        if c == "*":
            j = i
            while j < n and pat[j] == "*":
                j += 1
            if j - i >= 2 and (i == 0 or pat[i - 1] == "/") and (j == n or pat[j] == "/"):
                if j == n:
                    out.append(".*")
                    i = j
                else:
                    out.append("(?:.*/)?")
                    i = j + 1
                continue
            out.append("[^/]*")
            i = j
        elif c == "?":
            out.append("[^/]")
            i += 1
        elif c == "[" and (cls := _glob_class(pat, i)) is not None:
            out.append(cls[0])
            i = cls[1]
        elif c == "\\" and i + 1 < n:
            out.append(re.escape(pat[i + 1]))
            i += 2
        else:
            out.append(re.escape(c))
            i += 1
    return re.compile("".join(out), re.DOTALL)


def _literal_hit(f: str, g: str) -> bool:
    """git の :(glob) が wildmatch の前にする型の字そのままの照らし（match_pathspec_item）：
    型の末の / を除いた字が道と同じか、道がその字と / で始まる（フォルダの下の全部）。型が / で終わるときは同じ名前のファイルには当てない"""
    base = g.rstrip("/")
    if not base:
        return False
    return (f == base and base == g) or f.startswith(base + "/")


def without_ignored(files: set[str], ignore: list[str]) -> list[str]:
    """生成物の型（git の :(glob) の当て方：字そのままの照らし、次に wildmatch）のどれにも当たらない物を並べて返す"""
    pats = [(g, _glob_re(g)) for g in ignore]
    return sorted(f for f in files if not any(_literal_hit(f, g) or r.fullmatch(f) for g, r in pats))


def leaves_problems(root: Path, ref: str, leaves: list[str], tickets: dict[str, dict],
                    leaf_files_text: str = "") -> tuple[list[str], list[str]]:
    """段の全部の CI の回：取り込みのコミットが無い葉・正の無い葉の取り込みが画面のコードを変えていれば赤（取り込み済みの葉も見る）。
    統合の枝の回（段の持ち物が段ごとに 1 つのコミットにまとまる）は葉ごとの差分と取り込みの数えを見ない。--leaf-files があれば
    葉ごとの持ち物で照らし（K-1368）、無ければ知らせて返す"""
    if not leaves:
        return [], []
    bad = [f"--leaves の {t} が {TICKETS_REL} に無い" for t in leaves if t not in tickets]
    try:
        ignore = load_ignore(root)
        log = commit_log(root, ref)
    except Unreadable as e:
        return bad + [str(e)], []
    if any(INTEG_IN.match(subject) for subject, _ in log):
        if leaf_files_text:
            return bad + integ_leaf_problems(leaves, tickets, leaf_files_text, ignore), []
        return bad, [f"統合の枝の回（分かれ目 {ref} から段を統合の枝に入れるコミットがある）：葉の取り込みは段ごとにまとまるので、"
                     "葉ごとの差分は見ない"]
    commits = leaf_commits(log)
    bundle = {f for subject, files in log if BUNDLE_IN.match(subject) for f in files}   # 束の形の回は束の実装のコミットの和を葉の持ち物とみる
    for tid in leaves:
        head = tickets.get(tid)
        if head is None:
            continue
        if tid not in commits and bundle:
            if not has_positive(head):   # 束の実装のコミットのうち、その葉の changes: に当たる物だけをその葉の持ち物とみる
                mine = {f for f in bundle if any(_literal_hit(f, g) or _glob_re(g).fullmatch(f) for g in as_list(head.get("changes")))}
                bad += _leaf_hits(tid, f"束の実装のコミットのうちこの葉の changes: に当たる物（分かれ目 {ref} から）", without_ignored(mine, ignore))
        elif tid not in commits:
            bad.append(f"葉 {tid} の取り込みのコミットが見つからない：件名の形が変わったか、段の枝に入っていない（分かれ目 {ref} から）")
        elif not has_positive(head):
            bad += _leaf_hits(tid, f"葉の取り込みのコミット（分かれ目 {ref} から）", without_ignored(commits[tid], ignore))
    return bad, []


def parse_leaf_files(text: str) -> dict[str, list[str]]:
    """--leaf-files の JSON の字（{"<葉の番号>": ["<道>", …], …}）。形が違えば Unreadable"""
    try:
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise Unreadable(f"--leaf-files の形が違う（JSON でない：{e.msg}）") from e
    if not (isinstance(data, dict)
            and all(isinstance(v, list) and all(isinstance(p, str) for p in v) for v in data.values())):
        raise Unreadable('--leaf-files の形が違う（{"<葉の番号>": ["<道>", …], …} の JSON の字）')
    return data


def integ_leaf_problems(leaves: list[str], tickets: dict[str, dict], text: str, ignore: list[str]) -> list[str]:
    """統合の枝の回：--leaf-files の葉ごとの持ち物から生成物を除き、正の無い葉が画面のコードを変えていれば赤（K-1368）。
    --leaves の葉が JSON に無い・JSON の番号が --leaves に無いも赤（黙って 0 件と数えない）"""
    try:
        given = parse_leaf_files(text)
    except Unreadable as e:
        return [str(e)]
    bad = [f"--leaf-files の {t} が --leaves に無い" for t in sorted(set(given) - set(leaves))]
    for tid in leaves:
        head = tickets.get(tid)
        if head is None:
            continue
        if tid not in given:
            bad.append(f"葉 {tid} の持ち物が --leaf-files に無い（統合の枝の回は葉ごとの持ち物を CI の入口 leaf_files で受けて見る）")
        elif not has_positive(head):
            bad += _leaf_hits(tid, "--leaf-files の持ち物（CI の入口 leaf_files・統合の枝の回）", without_ignored(set(given[tid]), ignore))
    return bad


def _leaf_hits(tid: str, source: str, files: list[str]) -> list[str]:
    return [f"{tid}：正のモックが無いのに、{source}が画面のコードを変えている：{n}"
            "（changes に書いて canvas か mock を書く）"
            for n in files if SCREEN_CODE.match(n)]   # files は呼ぶ側が without_ignored で生成物を除いた物


def run(root: Path, base_ref: str | None, no_base: bool, ticket: str | None = None,
        leaves: list[str] | None = None, leaf_files_text: str = "") -> int:
    if not no_base and base_ref is None:
        print("canvas_field_gate：--ledger-base-ref <版> か --no-base が要る（黙って比べずに緑にしない）")
        return 1
    try:
        tickets = load_tickets(root)
        groups = load_groups(root)
        entries = load_ledger(root / LEDGER_REL, LEDGER_REL)
        uses_mock = any("mock" in h and not is_merged(h) for h in tickets.values())
        mocks = load_mocks(root) if uses_mock else {}
    except Unreadable as e:
        print(f"canvas_field_gate：赤 — {e}")
        return 1
    try:   # 頭の changes と --ticket の差分から生成物を除く。読めなければ除かない＝画面に当たる側に倒す（黙って緑にしない）。--leaves の回の読めなさは leaves_problems が赤にする
        ignore = load_ignore(root)
    except Unreadable:
        ignore = []
    pending, err = ci_scope_pending.read_file(os.environ)   # 束の回：同じ版のまだ入っていない束のチケットは見ない（その束の回と版の回で見る）
    if err:
        print(f"canvas_field_gate：赤 — {err}")
        return 1
    tickets = {k: v for k, v in tickets.items() if k not in set(pending["tickets"])}
    bad, notes = ledger_problems(entries, tickets, ignore)
    bad += ticket_problems(tickets, groups, {e["ticket"] for e in entries}, mocks, ignore)
    if leaf_files_text and not leaves:
        bad.append("--leaf-files を渡したのに --leaves が空（葉ごとの持ち物を照らす葉が無い・黙って 0 にしない）")
    if not no_base:
        more, more_notes = base_problems(root, base_ref or "", entries)
        bad, notes = bad + more, notes + more_notes
        if ticket and not more:
            bad += diff_problems(root, base_ref or "", ticket, tickets, ignore)
        if leaves and not more:
            more, more_notes = leaves_problems(root, base_ref or "", leaves, tickets, leaf_files_text)
            bad, notes = bad + more, notes + more_notes
    for n in notes:
        print(f"  知らせ：{n}")
    if bad:
        print(f"canvas_field_gate：赤 {len(bad)} 件（D-143.5・画面のチケットは正の組を書く）")
        for b in bad:
            print(f"  - {b}")
        return 1
    print(f"canvas_field_gate：OK（チケット {len(tickets)} 枚・組 {len(groups)}・モックの状態 {len(mocks)}・台帳 {len(entries)} 行）")
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").rsplit("\n\n", 1)[0], formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--ledger-base-ref", default=None)
    g.add_argument("--no-base", action="store_true")
    ap.add_argument("--ticket", default="", help="この枝のチケット（正のモックが無ければ実際の差分も見る。空なら見ない）")
    ap.add_argument("--leaves", default="", help="段の全部の CI の葉の番号（空白区切り。正の無い葉の取り込みのコミットを見る。空なら見ない）")
    ap.add_argument("--leaf-files", default="",
                    help='統合の枝の回の葉ごとの持ち物（{"<葉の番号>": ["<道>", …], …} の JSON の字・CI の入口 leaf_files。空なら渡していない）')
    a = ap.parse_args(argv)
    return run(a.root.resolve(), a.ledger_base_ref, a.no_base, a.ticket.strip() or None, a.leaves.split(),
               a.leaf_files.strip())


if __name__ == "__main__":
    sys.exit(main())
