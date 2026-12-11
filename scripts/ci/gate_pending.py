#!/usr/bin/env python3
"""G65・G47 の並びのチケットの断片の命令を包む（2026-12-09 代表「直せよ」・ci_scope_pending.py）。

  python3 scripts/ci/gate_pending.py K-<数> <命令…>

持ち主のチケットが「同じ版のまだ入っていない束のチケット」なら命令を流さず「外す：…」を 1 行出して 0 で終わる。
そうでなければ命令をそのまま流し、その終わりの番号で終わる。
外す元は同じ組の本線との分かれ目の段（ci_scope.py --github-output）が書いた $RUNNER_TEMP/tf-pending.json。
ファイルが無い（手元・範囲の段が無い）なら全部流す。読めない・形が違うなら命令を流さず ★ で 1（黙って流さない・黙って外さない）。
"""
from __future__ import annotations

import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ci_scope_pending  # noqa: E402

OWNER = re.compile(r"K-[1-9][0-9]*")


def main(argv: list[str], env=None, run=subprocess.run) -> int:  # noqa: ANN001
    env = os.environ if env is None else env
    if len(argv) < 2 or not OWNER.fullmatch(argv[0]):
        print("使い方：gate_pending.py K-<数> <命令…>", flush=True)
        return 2
    owner, cmd = argv[0], argv[1:]
    pend, err = ci_scope_pending.read_file(env)
    if err:
        print(f"★ {owner} の命令を流せない：外す元 {err}", flush=True)
        return 1
    if owner in pend["tickets"]:
        print(f"外す：{owner} の命令 {' '.join(cmd)}（同じ版のまだ入っていない束のチケット）", flush=True)
        return 0
    return run(cmd).returncode


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
