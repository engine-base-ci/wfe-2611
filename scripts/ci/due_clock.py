#!/usr/bin/env python3
"""画面の試験の作り物の期限（due_on の字の日付）が、時計を止めない頁で「まだ来ていない日」になっていないかの字の検査（K-1397）。

画面は期限を日本時間の今日と比べ、過ぎたら「N 日過ぎ」を出す（detail-head.tsx の daysOver）。作り物の期限を字の日付で書き、
時計を止めないと、その日を過ぎた朝から画面の字が替わり、下絵との突き合わせが赤になる（段 v1.0.3 の全部の CI 46792201842 の K571-UI-026）。
まだ来ていない日を字で書くなら、その頁の時計を page.clock.setFixedTime（か install({ time })・setSystemTime）で止めるか、
決して来ない日（FAR の年より後・例 2099-12-01）にする。

  python3 scripts/ci/due_clock.py [--root <根>] [--today YYYY-MM-DD] [--min-files N]   赤の所を「<道>:<行>: <型> …」で出し、あれば 1

赤：
  DC1 due_on の字の日付が今日（既定は日本時間の今日）以後で FAR より前なのに、そのファイルも、そのファイルを取り込む試験のファイルも時計を止めていない
  DC2 台帳 ALLOW の訳が空
  DC3 読んだファイルが下限（既定 100）より少ない（何も見ずに緑にしない）
見るのは apps/web/tests の下の .ts。// の注釈の行は数えない。取り込む試験は「from "./<名>"」か「from "../<置き場>/<名>"」の相対の取り込みだけをたどる（1 段）。
限り（字では見分けられない・精査が読む）：(1) 過ぎた日の字の期限は、日が進むと「N 日過ぎ」の N が替わる。N を読む試験は時計を止める
(2) due_on 以外の名前（支払期日の欄・due など）の日付は見ない (3) 時計を止める行が同じファイルの別の試験にあっても緑にする（ファイルの単位）
"""
from __future__ import annotations

import argparse
import datetime as dt
import pathlib
import re
import sys

REPO = pathlib.Path(__file__).resolve().parents[2]
TESTS = "apps/web/tests"
# 時計を止めずに、まだ来ていない日の期限を書いてよいファイル（訳を必ず書く）
ALLOW = {
    "apps/web/tests/k/k913-portal-work.spec.ts": "K913-UI-004 は、口が返した社内の期限が依頼の頁に出ないことを読む（日が過ぎても出ない・字の期限は画面に出ない）",
}
MIN_FILES = 100
FAR = "2090-01-01"   # これより後の日は試験の間に来ない（決して過ぎない期限の形）
DUE = re.compile(r"""\bdue_on\s*:\s*["'](\d{4}-\d{2}-\d{2})""")
CLOCK = re.compile(r"\.clock\.(setFixedTime|setSystemTime)\(|\.clock\.install\(\s*\{[^}]*\btime\b")
IMPORT_FROM = re.compile(r"""\bfrom\s+["'](\.{1,2}/[^"']+)["']""")
JST = dt.timezone(dt.timedelta(hours=9))


def files_of(root: pathlib.Path) -> list[str]:
    return [p.relative_to(root).as_posix() for p in sorted((root / TESTS).rglob("*.ts"))]


def _code(text: str) -> str:
    return "\n".join("" if ln.lstrip().startswith("//") else ln for ln in text.splitlines())


def _imports(rel: str, text: str) -> set[str]:
    """相対の取り込みの先（.ts を補った根からの道）"""
    base = pathlib.PurePosixPath(rel).parent
    out = set()
    for m in IMPORT_FROM.finditer(text):
        parts: list[str] = []
        for seg in (base / m.group(1)).parts:
            if seg == "..":
                if parts:
                    parts.pop()
            elif seg != ".":
                parts.append(seg)
        p = "/".join(parts)
        out.add(p if p.endswith(".ts") else f"{p}.ts")
    return out


def check(texts: dict[str, str], today: str) -> list[str]:
    codes = {rel: _code(t) for rel, t in texts.items()}
    clocked = {rel for rel, c in codes.items() if CLOCK.search(c)}
    importers: dict[str, set[str]] = {}
    for rel, c in codes.items():
        for dep in _imports(rel, c):
            importers.setdefault(dep, set()).add(rel)
    reds: list[str] = []
    for rel, reason in sorted(ALLOW.items()):
        if not reason.strip():
            reds.append(f"{rel}:0: DC2 台帳の訳が空")
    for rel, c in sorted(codes.items()):
        if rel in ALLOW or rel in clocked:
            continue
        if importers.get(rel) and all(i in clocked for i in importers[rel]):
            continue
        for no, line in enumerate(c.splitlines(), 1):
            for m in DUE.finditer(line):
                if today <= m.group(1) < FAR:
                    reds.append(
                        f"{rel}:{no}: DC1 期限 {m.group(1)} は今日 {today} 以後なのに、時計を止めていない"
                        "（その日を過ぎると画面に「N 日過ぎ」が出て字が替わる。page.clock.setFixedTime で止めるか、過ぎた日か決して来ない日にする）"
                    )
    return reds


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--root", default=str(REPO))
    ap.add_argument("--today", default=dt.datetime.now(JST).date().isoformat())
    ap.add_argument("--min-files", type=int, default=MIN_FILES)
    a = ap.parse_args(argv)
    root = pathlib.Path(a.root).resolve()
    files = files_of(root)
    reds = check({rel: (root / rel).read_text(encoding="utf-8") for rel in files}, a.today)
    if len(files) < a.min_files:
        reds.append(f"-:0: DC3 読んだファイルが {len(files)} で下限 {a.min_files} より少ない（何も見ずに緑にしない）")
    for r in reds:
        print(r)
    if reds:
        print(f"due_clock: 赤 {len(reds)} 件（読んだファイル {len(files)}・今日 {a.today}）")
        return 1
    print(f"due_clock: OK（読んだファイル {len(files)}・今日 {a.today}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
