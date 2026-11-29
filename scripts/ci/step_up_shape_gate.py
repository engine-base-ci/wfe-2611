#!/usr/bin/env python3
"""本人確認の取り直しの「確かめ方を決める所」を 1 つに保つ検査（K-1316・決める人の答え c851f3b6fcee）。

確かめ方（パスキーかパスワードか）は apps/web/features/F1/security/step-up-shape.tsx だけが決める。
画面のコードがそれを写したら赤にする（20 か所に写されて運営の小窓がパスワードの欄を出した不具合の再発を止める）。

  python3 scripts/ci/step_up_shape_gate.py [--root <根>] [--paths <glob>…] [--allow <台帳>] [--min-files <数>]

見る：既定 apps/web/{app,features,components,lib}/**/*.{ts,tsx}。apps/web/tests/・apps/web/test/ の下と .spec.・.test. は見ない。
コメント（// と /* */）の中の字は数えない。
赤（1 行に「<道>:<行>: <型> …」・終わりの値 1）：
  SU1 getMySecurity（台帳の外）
  SU2 has_password（台帳の外）
  SU3 <StepUp …> に withCode= か withPasskey=、または台帳の tokens に known= を持たないファイルでの known=
  SU4 台帳の行が壊れている（理由 15 字未満・ファイルが無い・tokens の字がもう無い。--paths に依らず全部の行）
  SU5 読んだファイルが下限より少ない（既定 200・--paths を渡したら 1）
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
TOKENS = {"SU1": "getMySecurity", "SU2": "has_password"}
FIX = "確かめ方は apps/web/features/F1/security/step-up-shape.tsx だけが決める（StepUp には known を渡すか、何も渡さない）"
STEP_UP_TAG = re.compile(r"<StepUp(?![\w$])")
SHAPE_ATTR = re.compile(r"(?<![\w$.])(withCode|withPasskey|known)\s*=")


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


def tag_attrs(text: str, start: int) -> list[tuple[str, int]]:
    """<StepUp の後ろから、閉じる > までの最上段の属性名（withCode・withPasskey・known）と位置"""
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


def line_of(text: str, pos: int) -> int:
    return text.count("\n", 0, pos) + 1


def load_allow(path: pathlib.Path) -> list[dict]:
    rows = json.loads(path.read_text(encoding="utf-8")).get("allow", [])
    return [r for r in rows if isinstance(r, dict)]


def check_ledger(root: pathlib.Path, rows: list[dict]) -> list[str]:
    reds: list[str] = []
    for r in rows:
        f = str(r.get("file", ""))
        tokens = [str(t) for t in r.get("tokens", [])]
        reason = str(r.get("reason", ""))
        if len(reason) < MIN_REASON:
            reds.append(f"{f}:0: SU4 台帳の理由が {MIN_REASON} 字より短い（「{reason}」）")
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


def check_file(rel: str, text: str, allowed: set[str]) -> list[str]:
    reds: list[str] = []
    body = strip_comments(text)
    for no, line in enumerate(body.splitlines(), 1):
        for kind, token in TOKENS.items():
            if token in line and token not in allowed:
                reds.append(f"{rel}:{no}: {kind} {token} を画面のコードで読んでいる。{FIX}")
    for m in STEP_UP_TAG.finditer(body):
        bad = [(a, p) for a, p in tag_attrs(body, m.end()) if a != "known" or "known=" not in allowed]
        if bad:
            names = "・".join(f"{a}=" for a, _ in bad)
            reds.append(f"{rel}:{line_of(body, bad[0][1])}: SU3 <StepUp> に {names} を渡している。{FIX}")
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
    for r in rows:
        allow_by_file.setdefault(str(r.get("file", "")), set()).update(str(t) for t in r.get("tokens", []))
    files = files_of(root, a.paths or DEFAULT_GLOBS)
    minimum = a.min_files if a.min_files is not None else (1 if a.paths else DEFAULT_MIN)
    reds = check_ledger(root, rows)
    for rel in files:
        reds.extend(check_file(rel, (root / rel).read_text(encoding="utf-8"), allow_by_file.get(rel, set())))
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
