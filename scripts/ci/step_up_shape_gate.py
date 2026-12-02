#!/usr/bin/env python3
"""本人確認の取り直しの「確かめ方を決める所」を 1 つに保つ検査（K-1316・決める人の答え c851f3b6fcee・すり抜けを塞いだ K-1369）。

確かめ方（パスキーかパスワードか）は apps/web/features/F1/security/step-up-shape.tsx だけが決める。
画面のコードがそれを写したら赤にする（20 か所に写されて運営の小窓がパスワードの欄を出した不具合の再発を止める）。

  python3 scripts/ci/step_up_shape_gate.py [--root <根>] [--paths <glob>…] [--allow <台帳>] [--min-files <数>]

見る：既定 apps/web/{app,features,components,lib}/**/*.{ts,tsx}。apps/web/tests/・apps/web/test/ の下と .spec.・.test. は見ない。
コメント（// と /* */）の中の字は数えない。
StepUp・StepUpDialog は、別名の取り込み（import { StepUp as Ask }）と名前空間の取り込み（import * as S … の <S.StepUp>）も同じに見る。
属性は値の無い形（<StepUp withPasskey />）も数える。
赤（1 行に「<道>:<行>: <型> …」・終わりの値 1）：
  SU1 getMySecurity（台帳の外）
  SU2 has_password か、語として独り立ちの hasPassword（台帳の外・hasPasswordless のような長い名前は数えない）
  SU3 <StepUp …> に withCode か withPasskey、または台帳の tokens に known= を持たないファイルでの known
  SU4 台帳の行が壊れている（理由 15 字未満・ファイルが無い・tokens の字がもう無い・count が 1 以上の整数でない。--paths に依らず全部の行）
  SU5 読んだファイルが下限より少ない（既定 200・--paths を渡したら 1）
  SU6 createElement（その別名・<名前>.createElement）・jsx・jsxs の最初の引数が StepUp で、2 つ目の引数が withCode・withPasskey・known を持つ・
      広げ（...p）を持つ・名前の変数（props）のとき。1 呼び出しに 1 行
  SU7 <StepUp …> の最上段の属性に広げ {...<式>} がある。1 つの札に 1 行
  SU8 <StepUpDialog …> の最上段の属性に withCode か withPasskey か広げ、または SU6 と同じ読み方で StepUpDialog に同じ物を渡す。
      apps/web/app/(dev)/ の下・apps/web/features/F1/security/step-up.tsx・台帳の tokens に StepUpDialog を持つファイルは数えない
  SU9 台帳の tokens に known= を持つファイルで、<StepUp> の known の数が台帳の行の count（既定 1）を超える。1 ファイルに 1 行
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
DEFAULT_ALLOW = REPO / "scripts" / "ci" / "step_up_shape_allow.json"
DEFAULT_GLOBS = [f"apps/web/{d}/**/*.{ext}" for d in ("app", "features", "components", "lib") for ext in ("ts", "tsx")]
DEFAULT_MIN = 200
MIN_REASON = 15
TOKENS = [
    ("SU1", "getMySecurity", re.compile(r"getMySecurity")),
    ("SU2", "has_password", re.compile(r"has_password")),
    ("SU2", "hasPassword", re.compile(r"(?<![\w$])hasPassword(?![\w$])")),
]
FIX = "確かめ方は apps/web/features/F1/security/step-up-shape.tsx だけが決める（StepUp には known を渡すか、何も渡さない）"
SHAPE_NAMES = ("withCode", "withPasskey", "known")
SHAPE_ATTR = re.compile(r"(withCode|withPasskey|known)(?![\w$])")
SPREAD = re.compile(r"\{\s*\.\.\.")
NAMED_IMPORT = re.compile(r"\bimport\s+(?:type\s+)?(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*[\"'][^\"']*[\"']")
NAMESPACE_IMPORT = re.compile(r"\bimport\s+(?:[\w$]+\s*,\s*)?\*\s+as\s+([\w$]+)\s+from\s*[\"'][^\"']*[\"']")
SPECIFIER = re.compile(r"^(?:type\s+)?([\w$]+)(?:\s+as\s+([\w$]+))?$")
CALLEES = ("createElement", "jsx", "jsxs")
DEV_DIR = "apps/web/app/(dev)/"
DIALOG_OWNER = "apps/web/features/F1/security/step-up.tsx"


def strip_comments(text: str) -> str:
    """// と /* */ の中を空白にする（改行は残す・字列の中は残す）"""
    out: list[str] = []
    i, n = 0, len(text)
    quote: str | None = None
    while i < n:
        ch = text[i]
        if quote:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(text[i + 1])
                i += 2
                continue
            if ch == quote:
                quote = None
            i += 1
            continue
        if ch in "\"'`":
            quote = ch
            out.append(ch)
            i += 1
            continue
        if text.startswith("//", i):
            j = text.find("\n", i)
            j = n if j < 0 else j
            out.append(" " * (j - i))
            i = j
            continue
        if text.startswith("/*", i):
            j = text.find("*/", i + 2)
            j = n if j < 0 else j + 2
            out.append("".join(c if c == "\n" else " " for c in text[i:j]))
            i = j
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def skipped(rel: str) -> bool:
    name = rel.rsplit("/", 1)[-1]
    return rel.startswith(("apps/web/tests/", "apps/web/test/")) or ".spec." in name or ".test." in name


def files_of(root: pathlib.Path, globs: list[str]) -> list[str]:
    found: set[str] = set()
    for g in globs:
        for p in root.glob(g):
            if p.is_file() and p.suffix in (".ts", ".tsx"):
                rel = p.relative_to(root).as_posix()
                if not skipped(rel):
                    found.add(rel)
    return sorted(found)


def local_names(body: str) -> tuple[dict[str, set[str]], set[str]]:
    """取り込みから、元の名前 → このファイルで使う名前（別名を含む）と、名前空間の名前を出す"""
    names: dict[str, set[str]] = {}
    for m in NAMED_IMPORT.finditer(body):
        for spec in m.group(1).split(","):
            s = SPECIFIER.match(" ".join(spec.split()))
            if s:
                names.setdefault(s.group(1), set()).add(s.group(2) or s.group(1))
    spaces = {m.group(1) for m in NAMESPACE_IMPORT.finditer(body)}
    return names, spaces


def component_names(base: str, names: dict[str, set[str]], spaces: set[str]) -> set[str]:
    """<札> や createElement の最初の引数として、base（StepUp・StepUpDialog）を指す字"""
    return {base} | names.get(base, set()) | {f"{s}.{base}" for s in spaces}


def tag_pattern(found: set[str]) -> re.Pattern[str]:
    alts = "|".join(re.escape(n) for n in sorted(found, key=len, reverse=True))
    return re.compile(rf"<({alts})(?![\w$.])")


def tag_attrs(text: str, start: int) -> list[tuple[str, int]]:
    """札の名前の後ろから、閉じる > までの最上段の属性（withCode・withPasskey・known・広げ "..."）と位置。値の無い属性も数える"""
    depth = 0
    quote: str | None = None
    i = start
    attrs: list[tuple[str, int]] = []
    while i < len(text):
        ch = text[i]
        if quote:
            if ch == "\\":
                i += 2
                continue
            if ch == quote:
                quote = None
        elif ch in "\"'`":
            quote = ch
        elif ch == "{":
            if depth == 0 and SPREAD.match(text, i):
                attrs.append(("...", i))
            depth += 1
        elif ch == "}":
            depth -= 1
        elif depth == 0 and ch == ">":
            break
        elif depth == 0:
            m = SHAPE_ATTR.match(text, i)
            if m and (i == 0 or not (text[i - 1].isalnum() or text[i - 1] in "_$.")):
                attrs.append((m.group(1), i))
                i = m.end()
                continue
        i += 1
    return attrs


def split_args(text: str, start: int) -> list[str]:
    """( の後ろから、閉じる ) までの最上段の引数（字のまま）"""
    depth = 0
    quote: str | None = None
    args: list[str] = []
    cur = start
    i = start
    while i < len(text):
        ch = text[i]
        if quote:
            if ch == "\\":
                i += 2
                continue
            if ch == quote:
                quote = None
        elif ch in "\"'`":
            quote = ch
        elif ch in "([{":
            depth += 1
        elif ch in ")]}":
            if depth == 0:
                args.append(text[cur:i])
                return [a.strip() for a in args]
            depth -= 1
        elif ch == "," and depth == 0:
            args.append(text[cur:i])
            cur = i + 1
        i += 1
    args.append(text[cur:])
    return [a.strip() for a in args]


def object_keys(obj: str) -> list[str]:
    """{ … } の最上段の鍵（短い書き方も・広げは "..."）"""
    inner = obj.strip()[1:-1] if obj.strip().endswith("}") else obj.strip()[1:]
    keys: list[str] = []
    for part in split_args(inner + ")", 0):
        part = part.strip()
        if not part:
            continue
        if part.startswith("..."):
            keys.append("...")
            continue
        m = re.match(r"^[\"']?([\w$]+)[\"']?\s*(?::|\(|$)", part)
        if m:
            keys.append(m.group(1))
    return keys


def passes_shape(second: str | None) -> bool:
    """createElement の 2 つ目の引数が確かめ方を運べるか（鍵・広げ・名前の変数）"""
    if not second:
        return False
    if second.startswith("{"):
        return any(k in SHAPE_NAMES or k == "..." for k in object_keys(second))
    return re.fullmatch(r"[\w$.]+", second) is not None and second not in ("null", "undefined")


def call_pattern(names: dict[str, set[str]]) -> re.Pattern[str]:
    callees: set[str] = set(CALLEES)
    for c in CALLEES:
        callees |= names.get(c, set())
    alts = "|".join(re.escape(n) for n in sorted(callees, key=len, reverse=True))
    return re.compile(rf"(?<![\w$.])(?:[\w$]+\.)?({alts})\s*\(")


def line_of(text: str, pos: int) -> int:
    return text.count("\n", 0, pos) + 1


def load_allow(path: pathlib.Path) -> list[dict]:
    rows = json.loads(path.read_text(encoding="utf-8")).get("allow", [])
    return [r for r in rows if isinstance(r, dict)]


def good_count(r: dict) -> bool:
    c = r.get("count", 1)
    return isinstance(c, int) and not isinstance(c, bool) and c >= 1


def check_ledger(root: pathlib.Path, rows: list[dict]) -> list[str]:
    reds: list[str] = []
    for r in rows:
        f = str(r.get("file", ""))
        tokens = [str(t) for t in r.get("tokens", [])]
        reason = str(r.get("reason", ""))
        if len(reason) < MIN_REASON:
            reds.append(f"{f}:0: SU4 台帳の理由が {MIN_REASON} 字より短い（「{reason}」）")
            continue
        if not good_count(r):
            reds.append(f"{f}:0: SU4 台帳の count が 1 以上の整数でない（「{r.get('count')}」）")
            continue
        p = root / f
        if not p.is_file():
            reds.append(f"{f}:0: SU4 台帳の行のファイルが無い（行を消す）")
            continue
        body = strip_comments(p.read_text(encoding="utf-8"))
        gone = [t for t in tokens if t not in body]
        if gone:
            reds.append(f"{f}:0: SU4 台帳の tokens の字がもう無い（{', '.join(gone)}・古い例外は消す）")
    return reds


def check_tokens(rel: str, body: str, allowed: set[str]) -> list[str]:
    reds: list[str] = []
    for no, line in enumerate(body.splitlines(), 1):
        for kind, token, pat in TOKENS:
            if token not in allowed and pat.search(line):
                reds.append(f"{rel}:{no}: {kind} {token} を画面のコードで読んでいる。{FIX}")
    return reds


def check_step_up_tags(rel: str, body: str, step_up: set[str], allowed: set[str], known_max: int) -> list[str]:
    reds: list[str] = []
    known_seen = 0
    for m in tag_pattern(step_up).finditer(body):
        attrs = tag_attrs(body, m.end())
        known_seen += sum(1 for a, _ in attrs if a == "known")
        bad = [(a, p) for a, p in attrs if a not in ("...", "known") or (a == "known" and "known=" not in allowed)]
        if bad:
            names = "・".join(a for a, _ in bad)
            reds.append(f"{rel}:{line_of(body, bad[0][1])}: SU3 <{m.group(1)}> に {names} を渡している。{FIX}")
        spread = [p for a, p in attrs if a == "..."]
        if spread:
            reds.append(f"{rel}:{line_of(body, spread[0])}: SU7 <{m.group(1)}> に広げ {{...}} を渡している（withCode・withPasskey を運べる。名前で書く）。{FIX}")
    if "known=" in allowed and known_seen > known_max:
        reds.append(f"{rel}:0: SU9 台帳で許した known が {known_seen} か所で count {known_max} を超える（読んだ形を渡すのは count か所まで）。{FIX}")
    return reds


def check_dialog_tags(rel: str, body: str, dialog: set[str]) -> list[str]:
    reds: list[str] = []
    for m in tag_pattern(dialog).finditer(body):
        bad = [(a, p) for a, p in tag_attrs(body, m.end()) if a != "known"]
        if bad:
            names = "・".join(a for a, _ in bad)
            reds.append(f"{rel}:{line_of(body, bad[0][1])}: SU8 <{m.group(1)}> に {names} を手で渡している（StepUp を使う）。{FIX}")
    return reds


def check_calls(rel: str, body: str, names: dict[str, set[str]], step_up: set[str], dialog: set[str] | None) -> list[str]:
    reds: list[str] = []
    for m in call_pattern(names).finditer(body):
        args = split_args(body, m.end())
        first = re.sub(r"\s+", "", args[0]) if args else ""
        second = args[1] if len(args) > 1 else None
        if not passes_shape(second):
            continue
        if first in step_up:
            reds.append(f"{rel}:{line_of(body, m.start())}: SU6 {m.group(1)}({first}, …) で確かめ方を渡している。{FIX}")
        elif dialog is not None and first in dialog:
            reds.append(f"{rel}:{line_of(body, m.start())}: SU8 {m.group(1)}({first}, …) で StepUpDialog に確かめ方を手で渡している（StepUp を使う）。{FIX}")
    return reds


def check_file(rel: str, text: str, allowed: set[str], known_max: int = 1) -> list[str]:
    body = strip_comments(text)
    names, spaces = local_names(body)
    step_up = component_names("StepUp", names, spaces)
    dialog_exempt = rel.startswith(DEV_DIR) or rel == DIALOG_OWNER or "StepUpDialog" in allowed
    dialog = None if dialog_exempt else component_names("StepUpDialog", names, spaces)
    reds = check_tokens(rel, body, allowed)
    reds.extend(check_step_up_tags(rel, body, step_up, allowed, known_max))
    if dialog is not None:
        reds.extend(check_dialog_tags(rel, body, dialog))
    reds.extend(check_calls(rel, body, names, step_up, dialog))
    return reds


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--root", default=str(REPO))
    ap.add_argument("--paths", action="append", default=None)
    ap.add_argument("--allow", default=str(DEFAULT_ALLOW))
    ap.add_argument("--min-files", type=int, default=None)
    a = ap.parse_args(argv)
    root = pathlib.Path(a.root).resolve()
    rows = load_allow(pathlib.Path(a.allow))
    allow_by_file: dict[str, set[str]] = {}
    known_by_file: dict[str, int] = {}
    for r in rows:
        f = str(r.get("file", ""))
        allow_by_file.setdefault(f, set()).update(str(t) for t in r.get("tokens", []))
        if good_count(r):
            known_by_file[f] = max(known_by_file.get(f, 1), r.get("count", 1))
    files = files_of(root, a.paths or DEFAULT_GLOBS)
    minimum = a.min_files if a.min_files is not None else (1 if a.paths else DEFAULT_MIN)
    reds = check_ledger(root, rows)
    for rel in files:
        reds.extend(check_file(rel, (root / rel).read_text(encoding="utf-8"), allow_by_file.get(rel, set()),
                               known_by_file.get(rel, 1)))
    if len(files) < minimum:
        reds.append(f"-:0: SU5 読んだファイルが {len(files)} で下限 {minimum} より少ない（何も見ずに緑にしない）")
    for r in reds:
        print(r)
    if reds:
        print(f"step_up_shape_gate: 赤 {len(reds)} 件（読んだファイル {len(files)}）")
        return 1
    print(f"step_up_shape_gate: OK（読んだファイル {len(files)}・台帳 {len(rows)} 行）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
