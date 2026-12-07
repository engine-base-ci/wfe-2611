#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""丸い選択・四角い選択を、共通の部品の外で直に書いていないかをファイルで止める（決まりの正本：design-system.md §9）。

画面のコードに丸・四角を直に書くと、所ごとに並べ方と余白がばらばらになり、1 か所直しても別の画面で同じずれが出る。
だから丸・四角を書いてよいのは共通の部品のファイルだけにする。言語・道具に依らない（読む拡張子・部品・例外は設定で受ける）。

見つける形（注を除いた本文で）：
  - type か role が checkbox・radio の字（kinds で足せる。例 switch を部品に入れるなら ["checkbox","radio","switch"]）（type="radio"・type='checkbox'・type={"radio"}・role="switch" など）
  - 物の形の type（type: "checkbox"）
  - ネイティブの <input（小文字）のタグを括弧の深さで読み（属性の => や > で切らない）、後ろの属性が勝つ順に type を決める：
      字でない type（type={kind}）／中身の読めない spread（{...props}・入れ子の spread）／spread の物の丸・四角（{...{type: "radio"}}）。
      読めない spread は黙って通さず赤。spread の後ろに字の type（type="text" など）があれば type は読めるので通す
  - 設定の forbidden_imports（丸・四角の部品を持つ外の部品集の import など）に当たる行

設定（choice-gate.json・無ければ赤。プロジェクトの根か --config で渡す）：
  {
    "roots": ["apps/web/app", "apps/web/components"],        # 読むフォルダ（根からの相対）
    "extensions": [".tsx", ".jsx", ".vue", ".svelte", ".html"],
    "component_files": ["apps/web/components/ui/choice.tsx"],  # 丸・四角を書いてよい部品（checkbox と radio の両方を書いていること）
    "exceptions": [{"path": "…", "reason": "…"}],            # 理由の無い例外・もう直に書いていない例外は赤
    "kinds": ["checkbox", "radio"],                           # 見つける種類（任意・既定はこの 2 つ）
    "forbidden_imports": ["from \\"@some-ui/checkbox\\""],      # 正規表現（任意）
    "ignore": ["**/*.test.tsx"],                              # 読まないファイル（glob・任意）
    "min_files": 1                                            # 読んだファイルがこれより少なければ赤（何も見ていないのに緑にしない）
  }

使い方: python3 choice_direct_gate.py [--root <プロジェクトの根>] [--config <choice-gate.json>] [--json]
終わり方: 0 緑 ／ 1 直に書いた所がある・設定の誤り ／ 2 設定が無い
"""
import argparse
import fnmatch
import json
import os
import re
import sys

DEFAULT_KINDS = ["checkbox", "radio"]


def patterns(kinds):
    k = "(?:" + "|".join(re.escape(x) for x in kinds) + ")"
    return [
        ("type か role の字", re.compile(r"""\b(?:type|role)\s*=\s*\{?\s*["'`]""" + k + r"""["'`]\s*\}?""", re.I)),
        ("物の形の type", re.compile(r"""\btype\s*:\s*["'`]""" + k + r"""["'`]""", re.I)),
    ]


def _close(s, i):
    """s[i] が { ならそれに対応する } の位置、そうでなければ深さ 0 の > の位置（文字列の中の括弧は数えない）。無ければ len(s)"""
    depth, q, brace = 0, None, s[i:i + 1] == "{"
    while i < len(s):
        c = s[i]
        if q:
            if c == "\\":
                i += 1
            elif c == q:
                q = None
        elif c in "\"'`":
            q = c
        elif c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0 and brace:
                return i
        elif c == ">" and depth == 0 and not brace:
            return i
        i += 1
    return len(s)


def _attrs(s):
    """タグの属性を順に読む：("{…}" の spread か 名前, 値)。値は ("str", 字)・("expr", 式)・None"""
    out, i = [], 0
    while i < len(s):
        c = s[i]
        if c == ">":
            break
        if c == "{":
            j = _close(s, i)
            out.append(("...", ("expr", s[i + 1:j].strip()[3:].strip())))
            i = j + 1
            continue
        m = re.match(r"[\w:.-]+", s[i:])
        if not m:
            i += 1
            continue
        name, i = m.group(0), i + len(m.group(0))
        val = None
        k = len(s[i:]) - len(s[i:].lstrip())
        if s[i + k:i + k + 1] == "=":
            i += k + 1
            i += len(s[i:]) - len(s[i:].lstrip())
            if s[i:i + 1] == "{":
                j = _close(s, i)
                val, i = ("expr", s[i + 1:j].strip()), j + 1
            elif s[i:i + 1] in ("\"", "'"):
                j = s.find(s[i], i + 1)
                j = len(s) if j < 0 else j
                val, i = ("str", s[i + 1:j]), j + 1
        out.append((name, val))
    return out


LIT = re.compile(r"""^["'`]([^"'`]*)["'`]$""")


def _input_type(attrs):
    """ネイティブの input の type を後ろの属性が勝つ順に読む：("lit", 字)・("dyn", 式)・("unread", spread)・None
    （字の丸・四角は、属性でも spread の物でも上の 2 つの字の形が拾う）"""
    state = None
    for name, val in attrs:
        if name == "type" and val:
            m = LIT.match(val[1].strip()) if val[0] == "expr" else None
            state = ("lit", val[1]) if val[0] == "str" else ("lit", m.group(1)) if m else ("dyn", val[1])
        elif name == "...":
            objs = _spread_objects(val[1])
            if objs is None or any("..." in o for o in objs):
                state = ("unread", val[1])
                continue
            for o in objs:
                m = re.search(r"""\btype\s*:\s*([^,}]+)""", o)
                if m:
                    lit = LIT.match(m.group(1).strip())
                    state = ("lit", lit.group(1)) if lit else ("dyn", m.group(1).strip())
    return state


def _spread_objects(expr):
    """spread の中身が書いたその場の物だけなら、その物の字の列を返す（{…}・条件 ? {…} : {…}・条件 && {…}）。
    名前・関数の呼び出しなど中身が読めない形は None"""
    e = expr.strip()
    while e.startswith("(") and e.endswith(")"):
        e = e[1:-1].strip()
    if e.startswith("{") and _close(e, 0) == len(e) - 1:
        return [e]
    m = re.match(r"^[^{}]*(\?)\s*", e, re.S) or re.match(r"^[^{}]*?(&&)\s*", e, re.S)  # 条件の中の && より ? を先に
    if not m:
        return None
    rest, objs = e[m.end():], []
    while rest:
        if not rest.startswith("{"):
            return None
        j = _close(rest, 0)
        objs.append(rest[:j + 1])
        rest = rest[j + 1:].strip()
        if rest.startswith(":") and m.group(1) == "?" and len(objs) == 1:
            rest = rest[1:].strip()
        elif rest:
            return None
    return objs or None


def input_hits(body):
    """ネイティブの <input（小文字）のタグを括弧の深さで読み、字でない type・読めない spread を拾う"""
    hits = []
    for m in re.finditer(r"<input\b", body):
        end = _close(body, m.end())
        state = _input_type(_attrs(body[m.end():end]))
        line = body.count("\n", 0, m.start()) + 1
        if state and state[0] == "dyn":
            hits.append((line, "字でない type の input", f"type={state[1][:40]}"))
        elif state and state[0] == "unread":
            hits.append((line, "読めない spread の input", f"{{...{state[1][:40]}}}（type が読めない）"))
    return hits


def strip_comments(text):
    """注を空白に替える（行の番号は保つ）。文字列の中の // は URL などなので残す"""
    def blank(m):
        return re.sub(r"[^\n]", " ", m.group(0))
    text = re.sub(r"<!--.*?-->", blank, text, flags=re.S)
    text = re.sub(r"/\*.*?\*/", blank, text, flags=re.S)
    return re.sub(r"""(?<![:"'`\w])//[^\n]*""", blank, text)


def find_direct(text, pats):
    body = strip_comments(text)
    by_line = {}
    for h in input_hits(body):
        by_line.setdefault(h[0], h)
    hits = list(by_line.values())
    for name, pat in pats:
        for m in pat.finditer(body):
            line = body.count("\n", 0, m.start()) + 1
            hits.append((line, name, m.group(0).strip()[:60]))
    return sorted(set(hits))


def load_config(root, path):
    path = path or os.path.join(root, "choice-gate.json")
    if not os.path.exists(path):
        return None, path
    with open(path, encoding="utf-8") as f:
        return json.load(f), path


def config_errors(cfg):
    errs = []
    for key in ("roots", "extensions", "component_files"):
        if not cfg.get(key):
            errs.append(f"設定の {key} が空（使わないなら、このゲートを外す理由を書く）")
    for ex in cfg.get("exceptions", []):
        if not str(ex.get("reason", "")).strip():
            errs.append(f"例外 {ex.get('path')} に理由が無い")
    return errs


def scan(root, cfg):
    exts = tuple(cfg["extensions"])
    ignore = cfg.get("ignore", [])
    files = []
    for r in cfg["roots"]:
        base = os.path.join(root, r)
        if not os.path.isdir(base):
            continue
        for dp, dns, fns in os.walk(base):
            dns[:] = [d for d in dns if d not in ("node_modules", ".git", ".next", "dist", "build")]
            for fn in fns:
                rel = os.path.relpath(os.path.join(dp, fn), root)
                if fn.endswith(exts) and not any(fnmatch.fnmatch(rel, g) for g in ignore):
                    files.append(rel)
    return sorted(files)


def run(root, cfg):
    errs = config_errors(cfg)
    pats = patterns(cfg.get("kinds", DEFAULT_KINDS)) + [("禁じた import", re.compile(p)) for p in cfg.get("forbidden_imports", [])]
    files = scan(root, cfg)
    comps = set(cfg["component_files"])
    exc = {e["path"]: e.get("reason", "") for e in cfg.get("exceptions", [])}
    direct, used_exc = [], set()
    for rel in files:
        with open(os.path.join(root, rel), encoding="utf-8", errors="replace") as f:
            hits = find_direct(f.read(), pats)
        if rel in comps:
            continue
        if rel in exc:
            if hits:
                used_exc.add(rel)
            continue
        for line, name, snip in hits:
            direct.append(f"{rel}:{line} {name}：{snip}")
    for c in comps:
        p = os.path.join(root, c)
        if not os.path.exists(p):
            errs.append(f"部品のファイル {c} が無い")
            continue
        with open(p, encoding="utf-8", errors="replace") as f:
            body = strip_comments(f.read()).lower()
        for k in ("checkbox", "radio"):
            if k not in body:
                errs.append(f"部品のファイル {c} に {k} が無い（丸と四角の両方を部品が持つ）")
    for p in exc:
        if p not in used_exc:
            errs.append(f"例外 {p} はもう直に書いていない（例外から外す）")
    if len(files) < int(cfg.get("min_files", 1)):
        errs.append(f"読んだファイルが {len(files)} 個で、min_files {cfg.get('min_files', 1)} より少ない（roots・extensions を確かめる）")
    return {"files": len(files), "direct": direct, "errors": errs, "exceptions": sorted(exc)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=".")
    ap.add_argument("--config")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    root = os.path.abspath(a.root)
    cfg, path = load_config(root, a.config)
    if cfg is None:
        print(f"✗ 設定が無い：{path}（choice-gate.json を書くまで赤。書き方はこのファイルの頭の注）")
        return 2
    r = run(root, cfg)
    ok = not r["direct"] and not r["errors"]
    if a.json:
        print(json.dumps({"ok": ok, **r}, ensure_ascii=False, indent=2))
    else:
        print(f"{'✓' if ok else '✗'} 丸・四角を直に書いた所 {len(r['direct'])} か所・設定の誤り {len(r['errors'])} 件"
              f"（読んだファイル {r['files']}・部品 {len(cfg['component_files'])}・例外 {len(r['exceptions'])}）")
        for d in r["direct"]:
            print("  直に書いた：" + d)
        for e in r["errors"]:
            print("  設定：" + e)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
