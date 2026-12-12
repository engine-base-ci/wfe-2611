#!/usr/bin/env python3
"""CI の段の命令の並びを、チケットごとのファイル（<名前>.d/_base.txt・K-<数字>.txt）から作る部品（K-376）。

自己試験を足すチケットが皆、作り手の同じ 1 行（命令を && でつないだ行）を変えると、同時に作った 2 本が取り込みでぶつかる。
足す分をチケットごとのファイルに分ければ、別のファイルなのでぶつからない。同じ命令を 2 つの行が持てば止める（黙って 2 回流さない）。

  files(dir)              置き場のファイルを並べる順に出す（_base.txt が先・続いて K- の番号の順。README.md と隠しファイルは外す）
  owned(dir, last)        (持ち主のチケット K-<数>｜_base.txt なら None, 命令) の並び（last を最後へ）
  commands(dir, last)     1 行 1 命令で読み、last を最後へ動かした並び
  script(dir, last)       並びの命令を全部流し、赤の命令をまとめて出して赤で終わる 1 行（作り手が CI の定義に書く）。
                          1 行は「python3 scripts/ci/gate_cmds.py run <命令> …」：集める処理はこの台本の run が持ち、
                          CI の定義には ; でつないだ命令を書かない（R-114・前は r= と || r= と test -z を ; でつないだ 1 行だった）。
                          前は " && " でつなぎ、先頭の 1 本が赤だと後ろが 1 本も流れず、赤が 1 回に 1 つずつしか見えなかった
                          （v1.0.5 の全部の CI で k172 の赤が後ろの 10 本の赤を隠した・決める人 answer=0e6a38cd9b85）。チケットの断片の命令は
                          「python3 scripts/ci/gate_pending.py K-<数> <命令>」に包む：同じ版のまだ入っていない束のチケットの命令を
                          束の CI で流さない（外す元は同じ組の本線との分かれ目の段が書く・ci_scope_pending.py・2026-12-09）

決まり：置ける名前は _base.txt・K-<数字>.txt（数字は 0 で始めない）・README.md と隠しファイル。中のフォルダは置けない。
空の行と # で始まる行は飛ばす。行の中のつなぎ（; | & # ` $(）は止める：つなぐのは作り手だけ
（行の途中の # はつないだ後ろの命令を全部注釈にし、| は終わりの値を隠すので、段が試験を流さずに緑になる）。
"""
from __future__ import annotations

import re
import shlex
import subprocess
import sys
from pathlib import Path

BASE = "_base.txt"
WRAP = "python3 scripts/ci/gate_pending.py"   # チケットの断片の命令を包む（持ち主がまだ入っていなければ流さない）
RUNNER = "python3 scripts/ci/gate_cmds.py run"   # 並びを全部流して赤をまとめる入口（CI の定義はこれを 1 回呼ぶ）
WRAPPED = re.compile(r"^" + re.escape(WRAP) + r" K-[1-9][0-9]* ")
TICKET = re.compile(r"^K-([1-9][0-9]*)\.txt$")   # ASCII の数字だけ（全角の数字は止める）
SKIP = ("README.md",)
JOINERS = (";", "|", "&", "#", "`", "$(")


class GateListError(Exception):
    """置き場の形が決まりに合わない、または並びが作れない。"""


def files(directory: Path) -> list[Path]:
    """置き場のファイルを並べる順に出す。決まりに合わない名前・フォルダ・_base.txt が無い・置き場が無いは止める。"""
    directory = Path(directory)
    if not directory.is_dir():
        raise GateListError(f"{directory}: 置き場が無い（{BASE} を置いた置き場が要る）")
    tickets: list[tuple[int, Path]] = []
    base: Path | None = None
    for path in sorted(directory.iterdir()):
        name = path.name
        if name in SKIP or name.startswith("."):   # 隠しファイル（Mac の .DS_Store など）は並びではない
            continue
        if not path.is_file():
            raise GateListError(f"{directory}: {name} はフォルダ（置けるのは {BASE}・K-<数字>.txt・README.md のファイルだけ）")
        if name == BASE:
            base = path
            continue
        m = TICKET.match(name)
        if not m:
            raise GateListError(
                f"{directory}: {name} は置けない名前（置けるのは {BASE}・K-<数字>.txt（0 で始めない）・README.md）")
        tickets.append((int(m.group(1)), path))
    if base is None:
        raise GateListError(f"{directory}: {BASE} が無い")
    return [base, *(p for _, p in sorted(tickets))]


def _lines(path: Path) -> list[str]:
    out: list[str] = []
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        bad = [j for j in JOINERS if j in line]
        if bad:
            raise GateListError(
                f"{path.name}: 1 行に 1 つの命令（{' '.join(bad)} は書けない。つなぐのは作り手だけ）: {line}")
        out.append(line)
    return out


def owned(directory: Path, last: str | None = None) -> list[tuple[str | None, str]]:
    """(持ち主, 命令) の並び。持ち主は K-<数>.txt の K-<数>・_base.txt は None。同じ命令が 2 回なら止める。
    last はどのファイルにあっても最後へ動かす（無ければ止める）。"""
    seen: dict[str, str] = {}
    found: list[tuple[str | None, str]] = []
    for path in files(directory):
        m = TICKET.match(path.name)
        for cmd in _lines(path):
            if cmd in seen:
                raise GateListError(f"同じ命令が 2 回（{seen[cmd]} と {path.name}）: {cmd}")
            seen[cmd] = path.name
            found.append((f"K-{m.group(1)}" if m else None, cmd))
    if not found:
        raise GateListError(f"{directory}: 命令が 1 つも無い")
    if last is not None:
        if last not in seen:
            raise GateListError(f"{directory}: 最後に置く命令がどのファイルにも無い: {last}")
        found = [x for x in found if x[1] != last] + [x for x in found if x[1] == last]
    return found


def commands(directory: Path, last: str | None = None) -> list[str]:
    """置き場の命令の並び（owned の命令だけ）。"""
    return [cmd for _, cmd in owned(directory, last=last)]


SCRIPT_PATH = re.compile(r"[\w./-]+\.(?:py|mjs|ts|sh)\b")


def label(cmd: str) -> str:
    """赤の一覧に出す命令の名前：命令が流す台本の道（最後の 1 つ）。無ければ字・数字・. / : - _ だけにした命令"""
    paths = SCRIPT_PATH.findall(cmd)
    return paths[-1] if paths else re.sub(r"[^\w./:-]+", "_", cmd).strip("_") or "命令"


def script(directory: Path, last: str | None = None) -> str:
    """並びの命令を全部流す 1 行。赤の命令は名前を r に足して流し続け、最後に赤があれば一覧を出して 1 で終わる（全部 0 のときだけ緑）。
    チケットの断片の命令は gate_pending.py に包む。命令の中につなぎ（; | & # ` $(）が無いことは owned が止める"""
    cmds = [f"{WRAP} {owner} {cmd}" if owner else cmd for owner, cmd in owned(directory, last=last)]
    return RUNNER + " " + " ".join(shlex.quote(c) for c in cmds)


def run(cmds: list[str], runner=subprocess.run) -> int:
    """命令を順に全部流す（シェルを通さない）。赤の命令は名前を集めて流し続け、最後に赤があれば一覧を出して 1 で終わる（全部 0 のときだけ 0）"""
    if not cmds:
        print("★ FAIL 流す命令が無い", flush=True)
        return 1
    reds: list[str] = []
    for cmd in cmds:
        print("$ " + cmd, flush=True)
        if runner(shlex.split(cmd)).returncode != 0:
            reds.append(label(WRAPPED.sub("", cmd)))
    if reds:
        print("★ FAIL 赤の命令: " + " ".join(reds), flush=True)
        return 1
    return 0


if __name__ == "__main__":
    if sys.argv[1:2] != ["run"]:
        print("使い方：gate_cmds.py run <命令> …（作り手が script で書く）", flush=True)
        sys.exit(2)
    sys.exit(run(sys.argv[2:]))
