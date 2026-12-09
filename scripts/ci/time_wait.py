#!/usr/bin/env python3
"""画面の試験（apps/web/tests）が時間で待つ形を止める字の検査（K-1525・D-191.16）。

時間で待つ形（page.waitForTimeout・setTimeout・setInterval で眠る）は、速い回は緑・遅い回は赤になる（揺れの元）。
画面の試験は apps/web/tests/k/kit.ts の settledOn・throughBusy・gate か expect.poll で画面の状態の印を待つ。
「来ないこと（呼ばない・増えない）」を見る時だけ quietFor（1〜1000 ミリ秒）を使い、次の文は expect にする。
前からの時間の待ちは台帳 scripts/ci/time_wait_ledger.json に載せ、数は減らすだけにする。

  python3 scripts/ci/time_wait.py [--root <根>] [--min-files <n>] [--ledger <台帳>]
      赤の所を「<道>:<行>: <型> …」で出し、あれば 1

赤：
  TW1 waitForTimeout(（台帳の外）
  TW2 素の setTimeout( ・setInterval( と window./globalThis./self. の物（台帳の外。test.setTimeout は試験の上限なので数えない）
  TW3 文の頭の await quietFor( の次の空でない行が expect でない（来ないことを見る時だけ使う・待った後に押さない）
  TW4 読んだファイルが下限（既定 100）より少ない（何も見ずに緑にしない）
  TW5 台帳：数が木と違う・ファイルが無い・訳が 10 字より短い・種類が 待ち／作り物の遅れ／道具 の外・数が 1 より小さい
見るのは apps/web/tests の下の .ts・.mts・.mjs・.js（node_modules と . で始まる名前は読まない）。
注釈・字（' " `・` は ${} ごと）・正規表現の字は空白にしてから数える（行の番号は変えない）。
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
TESTS = "apps/web/tests"
LEDGER = "scripts/ci/time_wait_ledger.json"
SUFFIXES = {".ts", ".mts", ".mjs", ".js"}
MIN_FILES = 100
KINDS = ("待ち", "作り物の遅れ", "道具")
MIN_WHY = 10
TW1 = re.compile(r"\bwaitForTimeout\s*\(")
TW2 = re.compile(r"(?:(?<![.\w$])|\b(?:window|globalThis|self)\.)(?:setTimeout|setInterval)\s*\(")
QUIET = re.compile(r"^\s*await\s+quietFor\(")
EXPECT_NEXT = re.compile(r"^\s*(await\s+)?expect(\.poll|\.soft)?\s*\(")
REGEX_CHARS = "(,=:[!&|?{};"
FIX = "kit.ts の settledOn・throughBusy・gate か expect.poll で状態を待つ。来ないことを見るなら quietFor"


def _blank(s: str) -> str:
    return re.sub(r"[^\n]", " ", s)


def _skip_string(text: str, i: int) -> int:
    """text[i] の ' か " の字の閉じの位置。閉じが無ければ行の終わり（改行かファイルの終わり）の位置"""
    q = text[i]
    k = i + 1
    while k < len(text) and text[k] != "\n":
        if text[k] == "\\":
            k += 2
            continue
        if text[k] == q:
            return k
        k += 1
    return min(k, len(text))


def _skip_template(text: str, i: int) -> int:
    """text[i] の ` の字の閉じの位置（無ければファイルの長さ）。${…} の中の字・入れ子の ` も飛ばす"""
    k = i + 1
    while k < len(text):
        c = text[k]
        if c == "\\":
            k += 2
            continue
        if c == "`":
            return k
        if c == "$" and text[k + 1:k + 2] == "{":
            k = _skip_expr(text, k + 2)
        k += 1
    return len(text)


def _skip_expr(text: str, k: int) -> int:
    """${ の次の位置 k から、対になる } の位置"""
    depth = 1
    while k < len(text):
        c = text[k]
        if c in "'\"":
            k = _skip_string(text, k)
        elif c == "`":
            k = _skip_template(text, k)
        elif c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return k
        k += 1
    return len(text) - 1


def _regex_end(text: str, i: int) -> int:
    """text[i] の / から正規表現の字の閉じの / の位置。同じ行に閉じが無ければ -1（[…] の中の / で終わらない）"""
    k = i + 1
    cls = False
    while k < len(text) and text[k] != "\n":
        ch = text[k]
        if ch == "\\":
            k += 2
            continue
        if ch == "[":
            cls = True
        elif ch == "]":
            cls = False
        elif ch == "/" and not cls:
            return k
        k += 1
    return -1


def _regex_may_start(out: list[str]) -> bool:
    """今の / が正規表現の字の始まりになれるか：同じ行の前が空か、前の字が ( , = : [ ! & | ? { } ; か return"""
    tail = "".join(out[-200:])
    nl = tail.rfind("\n")
    if nl < 0 and len(out) > 200:
        line = "x" + tail
    else:
        line = tail[nl + 1:]
    before = line.rstrip()
    return before == "" or before[-1] in REGEX_CHARS or re.search(r"\breturn$", before) is not None


def strip_code(text: str) -> str:
    """注釈・字・正規表現の字を空白にする（区切りの字は残す・改行は残す）。apps/web/test/_lib/wait-class.ts の stripComments と同じ規則"""
    out: list[str] = []
    i = 0
    n = len(text)
    while i < n:
        c = text[i]
        nx = text[i + 1] if i + 1 < n else ""
        if c == "/" and nx == "/":
            end = text.find("\n", i)
            end = n if end < 0 else end
            out.append(_blank(text[i:end]))
            i = end
            continue
        if c == "/" and nx == "*":
            end = text.find("*/", i + 2)
            end = n if end < 0 else end + 2
            out.append(_blank(text[i:end]))
            i = end
            continue
        if c in "'\"`":
            end = _skip_template(text, i) if c == "`" else _skip_string(text, i)
            closed = end < n and text[end] == c
            out.append(c + _blank(text[i + 1:end]) + (c if closed else ""))
            i = end + 1 if closed else end
            continue
        if c == "/":
            end = _regex_end(text, i) if _regex_may_start(out) else -1
            if end > 0:
                out.append("/" + _blank(text[i + 1:end]) + "/")
                i = end + 1
                continue
        out.append(c)
        i += 1
    return "".join(out)


def files_of(root: pathlib.Path) -> list[str]:
    base = root / TESTS
    if not base.is_dir():
        return []
    out = []
    for p in sorted(base.rglob("*")):
        rel_parts = p.relative_to(base).parts
        if not p.is_file() or p.suffix not in SUFFIXES:
            continue
        if any(part == "node_modules" or part.startswith(".") for part in rel_parts):
            continue
        out.append(p.relative_to(root).as_posix())
    return out


def waits_of(rel: str, code: str) -> list[str]:
    """TW1・TW2 の 1 か所ずつの赤の文（台帳と比べる前の全部）"""
    reds: list[str] = []
    for no, line in enumerate(code.split("\n"), 1):
        for _ in TW1.finditer(line):
            reds.append(f"{rel}:{no}: TW1 時間で待っている（{FIX}）")
        for _ in TW2.finditer(line):
            reds.append(f"{rel}:{no}: TW2 時間で待っている（{FIX}）")
    return reds


def quiet_reds(rel: str, code: str) -> list[str]:
    """TW3：文の頭の await quietFor( の次の空でない行が expect でない"""
    lines = code.split("\n")
    reds: list[str] = []
    for idx, line in enumerate(lines):
        if not QUIET.match(line) or "function quietFor" in line:
            continue
        nxt = next((ln for ln in lines[idx + 1:] if ln.strip()), "")
        if not EXPECT_NEXT.match(nxt):
            reds.append(f"{rel}:{idx + 1}: TW3 quietFor の次が expect でない（来ないことを見る時だけ使う・待った後に押さない）")
    return reds


def read_ledger(path: pathlib.Path) -> tuple[dict, list[str]]:
    if not path.is_file():
        return {}, []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        return {}, [f"{LEDGER}:0: TW5 台帳が読めない（{e}）"]
    files = data.get("files") if isinstance(data, dict) else None
    if not isinstance(files, dict):
        return {}, [f"{LEDGER}:0: TW5 台帳に files の表が無い"]
    return files, []


def entry_reds(rel: str, e: object, found: dict[str, list[str]]) -> list[str]:
    """台帳の 1 本の赤（TW5）。木の数が台帳より多い時はその TW1・TW2 の行も出す"""
    if not isinstance(e, dict):
        return [f"{rel}:0: TW5 台帳の形が {{count, kind, why}} でない"]
    reds: list[str] = []
    count, kind, why = e.get("count"), e.get("kind"), e.get("why")
    if rel not in found:
        reds.append(f"{rel}:0: TW5 台帳のファイルが木に無い（消したなら台帳からも外す）")
    if not isinstance(why, str) or len(why.strip()) < MIN_WHY:
        reds.append(f"{rel}:0: TW5 訳（why）が {MIN_WHY} 字より短い")
    if kind not in KINDS:
        reds.append(f"{rel}:0: TW5 種類（kind）が {'・'.join(KINDS)} の外：{kind}")
    if not isinstance(count, int) or isinstance(count, bool) or count < 1:
        reds.append(f"{rel}:0: TW5 数（count）が 1 より小さい：{count}")
        return reds
    if rel in found and len(found[rel]) != count:
        tree = len(found[rel])
        reds.append(f"{rel}:0: TW5 台帳 {count}・木 {tree}（直したら台帳を下げる・足したなら画面の状態の印で待つ形にする）")
        if tree > count:
            reds += found[rel]
    return reds


def check(root: pathlib.Path, ledger_path: pathlib.Path, min_files: int) -> tuple[list[str], int]:
    files = files_of(root)
    ledger, reds = read_ledger(ledger_path)
    found: dict[str, list[str]] = {}
    for rel in files:
        code = strip_code((root / rel).read_text(encoding="utf-8"))
        found[rel] = waits_of(rel, code)
        if rel not in ledger:
            reds += found[rel]
        reds += quiet_reds(rel, code)
    for rel, e in ledger.items():
        reds += entry_reds(rel, e, found)
    if len(files) < min_files:
        reds.append(f"-:0: TW4 読んだファイルが {len(files)} で下限 {min_files} より少ない（何も見ずに緑にしない）")
    return reds, len(files)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--root", default=str(REPO))
    ap.add_argument("--min-files", type=int, default=MIN_FILES)
    ap.add_argument("--ledger", default=None)
    a = ap.parse_args(argv)
    root = pathlib.Path(a.root).resolve()
    ledger_path = pathlib.Path(a.ledger) if a.ledger else root / LEDGER
    reds, n = check(root, ledger_path, a.min_files)
    for r in reds:
        print(r)
    if reds:
        print(f"time_wait: 赤 {len(reds)} 件（読んだファイル {n}）")
        return 1
    print(f"time_wait: OK（読んだファイル {n}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
