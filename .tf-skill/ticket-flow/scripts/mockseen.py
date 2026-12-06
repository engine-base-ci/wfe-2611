"""下絵の決まり（2026-12-06 代表「下絵は画面ごとに 1 つ。前の段の下絵にデザインを書き加えていく。そのまま使うのに、前と違う物を作るのは
ありえない」・R-259）。決める人に見せる前（flow.py seen）に機械が全部見る。設定 mock:（言語・道具の名前はプロジェクトの設定に）

  globs   下絵の置き場のファイル（glob の並び）
  index   画面 → 下絵の置き場の対応の正本（版の中の yaml か json：{<画面 id>: <下絵の道>}）。道が / で終わればフォルダ（その下の
          ファイルが全部その画面の物・1 画面＝1 フォルダの下絵）
  shared  画面でない下絵の部品（外枠・共通の部品の置き場・glob の並び。① で数えない）
  frame   画面の下絵が持つ本番の外枠の部品の形（正規表現：例 import の行）
  mark    印（ロゴ・アイコン）を描く所の形（正規表現）
  brand   印の正本の部品の形（正規表現）。mark に当たる行は brand にも当たること

  ① 画面ごとに 1 つ：globs のファイルは index の値か shared のどれか（index に無い 2 つ目の置き場は赤）。index の道が版に無いのも赤
  ② 前の版の外枠と印：本線から変えた画面の下絵が frame を持たない（フォルダならその下のどれも持たない）・mark の行が brand を持たない
     （自前の外枠・印）は赤
  ③ 違いの一覧：本線との差（足した・変えた・消した下絵と行の増減）を seen が記録して出す（決める人は足した所を見る）
  ④ 見せる頁は台で撮った写しだけ：starting._shot（撮った回が緑・その回の下絵＝今の下絵・頁はその回の写し）
"""
from __future__ import annotations

import json
import re

from common import Ctx, FlowError, git, path_hits

KEYS = ("globs", "index", "frame", "mark", "brand")


def cfg(c: Ctx) -> dict:
    m = c.cfg.get("mock") or {}
    lack = [k for k in KEYS if not m.get(k)]
    if lack:
        raise FlowError(f"設定 mock の {', '.join(lack)} が無い（下絵の決まり・R-259：{', '.join(KEYS)}）")
    return m


def files(c: Ctx, ref: str) -> dict[str, str]:
    """ref の下絵の置き場のファイル → 版"""
    globs = [str(g) for g in (c.cfg.get("mock") or {}).get("globs") or []]
    out = {}
    for ln in git(c.root, "ls-tree", "-r", ref, check=False).splitlines():
        meta, _, f = ln.partition("\t")
        if f and any(path_hits(f, g) for g in globs):
            out[f] = meta.split()[2]
    return out


def _index(c: Ctx, ref: str, path: str) -> dict[str, str]:
    import yaml  # noqa: PLC0415
    text = git(c.root, "show", f"{ref}:{path}", check=False)
    if not text:
        raise FlowError(f"下絵の対応の正本 mock.index の {path} が {ref} に無い")
    d = json.loads(text) if path.endswith(".json") else yaml.safe_load(text)
    if not isinstance(d, dict):
        raise FlowError(f"mock.index の {path} は {{<画面 id>: <下絵の道>}} の形にする")
    return {str(k): str(v) for k, v in d.items()}


def _under(f: str, p: str) -> bool:
    return f.startswith(p) if p.endswith("/") else f == p


def problems(c: Ctx, ref: str) -> list[str]:
    m = cfg(c)
    have = files(c, ref)
    idx = _index(c, ref, str(m["index"]))
    shared = [str(g) for g in m.get("shared") or []]
    out = [f"① 画面 {s} の下絵 {p} が版に無い" for s, p in sorted(idx.items()) if not any(_under(f, p) for f in have)]
    extra = sorted(f for f in have if not any(_under(f, p) for p in idx.values()) and not any(path_hits(f, g) for g in shared))
    if extra:
        out.append(f"① 対応の正本 {m['index']} に無い下絵の置き場：{', '.join(extra[:8])}（画面ごとに 1 つ。前の版の置き場に書き加える）")
    base = git(c.root, "merge-base", c.mainline, ref)
    diff = git(c.root, "diff", "--name-only", "--no-renames", base, ref, check=False).splitlines()
    for p in sorted(set(idx.values())):
        changed = [f for f in diff if f in have and _under(f, p)]
        if not changed:
            continue
        texts = {f: git(c.root, "show", f"{ref}:{f}", check=False) for f in (sorted(f for f in have if _under(f, p)))}
        if not any(re.search(str(m["frame"]), t, re.M) for t in texts.values()):
            out.append(f"② {p} が本番の外枠の部品（mock.frame）を使っていない（自前の外枠を描かない）")
        for f in changed:
            bad = [ln.strip()[:80] for ln in texts[f].splitlines() if re.search(str(m["mark"]), ln) and not re.search(str(m["brand"]), ln)]
            if bad:
                out.append(f"② {f} の印を印の正本の部品（mock.brand）以外で描いた：{' ／ '.join(bad[:3])}")
    return out


def changes(c: Ctx, ref: str) -> list[dict]:
    """③ 本線との違いの一覧（下絵の置き場の物だけ）"""
    base = git(c.root, "merge-base", c.mainline, ref)
    globs = [str(g) for g in (c.cfg.get("mock") or {}).get("globs") or []]
    out = []
    for ln in git(c.root, "diff", "--numstat", "--no-renames", base, ref, check=False).splitlines():
        add, rem, f = (ln.split("\t") + ["", "", ""])[:3]
        if f and any(path_hits(f, g) for g in globs):
            out.append({"file": f, "add": add, "del": rem})
    return out
