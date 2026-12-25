"""ticket_rows.py — チケットの一覧（11_tickets/tickets.json と同じ中身）を、正本 11_tickets/K-*.md からその場で読む（K-1650）。

一覧は版に入れない（PR のたびに全部の枝がぶつかり、CI が最初からになっていた）。読む側は、作られたファイルを探さずここを呼ぶ。
手元に残った古い tickets.json は読まない（このリポジトリの 11_tickets を読むときは、いつも md から作る）。
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_index  # noqa: E402

DIR_NAME = "11_tickets"
JSON_PATH = f"{DIR_NAME}/tickets.json"
TICKET_MD = re.compile(rf"^{DIR_NAME}/K-\d+\.md$")


def is_here(path: str) -> bool:
    """path が、このリポジトリの 11_tickets/tickets.json か"""
    return os.path.realpath(path) == os.path.realpath(os.path.join(build_index.DIR, "tickets.json"))


def read_json(path: str) -> dict:
    """tickets.json を渡された道具の読み口。このリポジトリの一覧なら md から作り、ほかの道（作りものの木など）はそのファイルを読む"""
    if is_here(path):
        return {"tickets": build_index.load()}
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def ensure() -> None:
    """ファイルそのものを読む道具（spec-validator の印の検査など）のために、11_tickets の一覧を今の md から書く"""
    ts = build_index.load()
    build_index.write("tickets.json", build_index.as_json(ts))


def _git(repo: str, *args: str, stdin: bytes | None = None) -> bytes:
    r = subprocess.run(["git", "-c", "core.quotePath=false", *args], cwd=repo, input=stdin, capture_output=True)
    if r.returncode != 0:
        raise RuntimeError(f"git {' '.join(args)}: {r.stderr.decode('utf-8', 'replace').strip()[:200]}")
    return r.stdout


def rows_at(repo: str, rev: str, cache: dict[str, dict] | None = None) -> list[dict] | None:
    """その版の 11_tickets/K-*.md から一覧を作る（作業場所は見ない）。チケットが 1 枚も無ければ None。
    cache（中身の印 → 読んだチケット）を渡すと、版が変わっても同じ中身は読み直さない"""
    memo = {} if cache is None else cache
    want: list[tuple[str, str]] = []   # (中身の印, 道)
    for line in _git(repo, "ls-tree", "-z", rev, f"{DIR_NAME}/").decode("utf-8", "replace").split("\0"):
        head, _, path = line.partition("\t")
        if TICKET_MD.match(path):
            want.append((head.split(" ")[2], path))
    if not want:
        return None
    need = list(dict.fromkeys(i for i, _ in want if i not in memo))
    if need:
        buf = _git(repo, "cat-file", "--batch", stdin="".join(i + "\n" for i in need).encode())
        pos = 0
        for i, path in ((i, next(p for j, p in want if j == i)) for i in need):
            nl = buf.index(b"\n", pos)
            size = int(buf[pos:nl].split(b" ")[2])
            memo[i] = build_index.parse_text(buf[nl + 1:nl + 1 + size].decode("utf-8"), path)
            pos = nl + 1 + size + 1
    return sorted(({**memo[i], "file": p} for i, p in want), key=lambda t: build_index.num(t["id"]))
