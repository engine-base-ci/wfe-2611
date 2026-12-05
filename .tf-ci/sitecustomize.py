# 台で Python が開いたファイルのうち、.ticket-flow と ~/.claude の下の物を控える（無い物を見つけるため・検査の中身は変えない）
import os
import sys

_path = os.environ.get("TF_AUDIT")
if _path:
    _fd = os.open(_path, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o644)

    def _hook(ev, args):
        if ev != "open" or not args or isinstance(args[0], int):
            return
        try:
            p = os.fsdecode(args[0])
        except Exception:
            return
        if ".ticket-flow" in p or "/.claude/" in p:
            os.write(_fd, f"{'有' if os.path.exists(p) else '無'}\t{p}\n".encode())

    sys.addaudithook(_hook)
