#!/usr/bin/env python3
"""押せないことの確かめを、手当て（hydration）が付いてから読む形に保つ字の検査と直し（K-1363）。

K-1356 の門は、手当てが付くまで画面の中身を aria-disabled="true" で包む。Playwright の toBeDisabled と
getByRole(…, { disabled }) は祖先の aria-disabled もたどるので、開いた直後に読むと門の分も disabled と読む。
画面の試験は apps/web/tests/_lib/hydrated.ts の expectDisabled（手当てを待ってから toBeDisabled）か、
hydrated(page) を待ってから getByRole(…, { disabled }) を使う。

  python3 scripts/ci/disabled_wait.py [--root <根>]          赤の所を「<道>:<行>: <型> …」で出し、あれば 1
  python3 scripts/ci/disabled_wait.py --fix [--root <根>]    DW1 を expectDisabled に書き替え、取り込みの行を足す（DW2 は手で直す）

赤：
  DW1 .toBeDisabled( を直に使う（expect(x).toBeDisabled() → await expectDisabled(x)）
  DW2 getByRole(…, { …disabled… }) の前に、同じ試験（test( の始まりから）の中で hydrated( を待っていない
  DW3 読んだファイルが下限（既定 100）より少ない（何も見ずに緑にしない）
見るのは apps/web/tests の下の .ts（台帳 ALLOW のファイルは見ない）。// の注釈の行は数えない。
"""
from __future__ import annotations

import argparse
import os
import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
TESTS = "apps/web/tests"
HELPER = "apps/web/tests/_lib/hydrated.ts"
# 手当ての前の形そのものを確かめる試験（門の試験）だけは直に読む
ALLOW = {
    HELPER: "道具そのもの（手当てを待ってから toBeDisabled を呼ぶ）",
    "apps/web/tests/k/k1356-hydration-gate.spec.ts": "K-1356 の門の試験。手当ての前に disabled と読まれることを確かめる（K1356-UI-001・UI-004）",
    "apps/web/tests/k/k1363-hydrated.spec.ts": "K-1363 の道具の試験。直の toBeDisabled が手当ての前に通ってしまう弱さを確かめる（K1363-UI-001）",
}
MIN_FILES = 100
TO_BE_DISABLED = re.compile(r"\.toBeDisabled\(")
ROLE_DISABLED = re.compile(r"getByRole\([^;]*?\bdisabled\s*:")
TEST_START = re.compile(r"^\s*test(\.(only|skip|fixme|fail|slow))?\(")
IMPORT_LINE = re.compile(r"^import\b.*?;[ \t]*$", re.M | re.S)


def files_of(root: pathlib.Path) -> list[str]:
    out = []
    for p in sorted((root / TESTS).rglob("*.ts")):
        rel = p.relative_to(root).as_posix()
        if rel not in ALLOW:
            out.append(rel)
    return out


def _code_lines(text: str) -> list[str]:
    return ["" if ln.lstrip().startswith("//") else ln for ln in text.splitlines()]


def check_text(rel: str, text: str) -> list[str]:
    reds: list[str] = []
    lines = _code_lines(text)
    for no, line in enumerate(lines, 1):
        if TO_BE_DISABLED.search(line):
            reds.append(f"{rel}:{no}: DW1 .toBeDisabled を直に読んでいる（await expectDisabled(<的>) にする・{HELPER}）")
        if ROLE_DISABLED.search(line):
            waited = False
            for back in range(no - 1, -1, -1):
                if "hydrated(" in lines[back]:
                    waited = True
                    break
                if TEST_START.match(lines[back]):
                    break
            if not waited:
                reds.append(f"{rel}:{no}: DW2 getByRole の disabled を、手当てを待たずに読んでいる（前に await hydrated(page) を置く）")
    return reds


def _match_open(text: str, close: int) -> int:
    """text[close] の ')' に対応する '(' の位置（字列の中は数えない簡単な数え方）"""
    depth = 0
    i = close
    while i >= 0:
        ch = text[i]
        if ch == ")":
            depth += 1
        elif ch == "(":
            depth -= 1
            if depth == 0:
                return i
        i -= 1
    return -1


def _match_close(text: str, open_: int) -> int:
    depth = 0
    for i in range(open_, len(text)):
        if text[i] == "(":
            depth += 1
        elif text[i] == ")":
            depth -= 1
            if depth == 0:
                return i
    return -1


def fix_text(rel: str, text: str) -> tuple[str, int]:
    """expect(<引数>).toBeDisabled(<opts>) → expectDisabled(<引数>[, <opts>])。直した数を返す"""
    n = 0
    pos = 0
    while True:
        m = TO_BE_DISABLED.search(text, pos)
        if not m:
            break
        line_start = text.rfind("\n", 0, m.start()) + 1
        if text[line_start:m.start()].lstrip().startswith("//"):   # 注釈の行は直さない（数えもしない）
            pos = m.end()
            continue
        close = m.start() - 1
        while close >= 0 and text[close] in " \t\n":
            close -= 1
        if close < 0 or text[close] != ")":
            raise ValueError(f"{rel}: .toBeDisabled の前が expect(…) の形でない")
        open_ = _match_open(text, close)
        if open_ < 6 or text[open_ - 6:open_] != "expect":
            raise ValueError(f"{rel}: .toBeDisabled の前が expect(…) の形でない")
        args = text[open_ + 1:close]
        oc = _match_close(text, m.end() - 1)
        opts = text[m.end():oc].strip()
        new = "expectDisabled(" + args.rstrip().rstrip(",") + (f", {opts}" if opts else "") + ")"
        text = text[:open_ - 6] + new + text[oc + 1:]
        n += 1
    if n and "expectDisabled }" not in text and not re.search(r"import\s*\{[^}]*\bexpectDisabled\b", text):
        rel_dir = pathlib.PurePosixPath(rel).parent
        imp = os.path.relpath(HELPER[:-3], rel_dir).replace(os.sep, "/")
        imp = imp if imp.startswith(".") else f"./{imp}"
        line = f'import {{ expectDisabled }} from "{imp}";\n'
        last = None
        for last in IMPORT_LINE.finditer(text):
            pass
        pos = last.end() + 1 if last else 0
        text = text[:pos] + line + text[pos:]
    return text, n


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--root", default=str(REPO))
    ap.add_argument("--fix", action="store_true")
    ap.add_argument("--min-files", type=int, default=MIN_FILES)
    a = ap.parse_args(argv)
    root = pathlib.Path(a.root).resolve()
    files = files_of(root)
    if a.fix:
        total = 0
        for rel in files:
            p = root / rel
            new, n = fix_text(rel, p.read_text(encoding="utf-8"))
            if n:
                p.write_text(new, encoding="utf-8")
                total += n
        print(f"disabled_wait: {total} か所を expectDisabled に直した")
    reds: list[str] = []
    for rel in files:
        reds += check_text(rel, (root / rel).read_text(encoding="utf-8"))
    if len(files) < a.min_files:
        reds.append(f"-:0: DW3 読んだファイルが {len(files)} で下限 {a.min_files} より少ない（何も見ずに緑にしない）")
    for r in reds:
        print(r)
    if reds:
        print(f"disabled_wait: 赤 {len(reds)} 件（読んだファイル {len(files)}）")
        return 1
    print(f"disabled_wait: OK（読んだファイル {len(files)}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
