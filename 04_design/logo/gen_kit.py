#!/usr/bin/env python3
"""Kaname ロゴ一式（積み石）の作り手（K-1335）。

1 つの入力（石の形・色・書体）から、kit/ の SVG 13 枚・見本の頁 2 枚（index.html と画像を埋め込んだ kaname-logo-kit.html）・
画面の部品が読む形（apps/web/components/k/brand-shapes.generated.ts）・ようこその 1 巡の動き（apps/web/styles/brand-welcome.generated.css）を書く。

字（「Kaname」と共有画像の一言）は、pnpm の lock に固定した @fontsource-variable/noto-sans-jp 5.3.1 の woff2 を読み、
太さを固定した形（fontTools.varLib.instancer）の輪郭を path に起こす（どの環境でも同じ形）。ネットは読まない。

  python3 04_design/logo/gen_kit.py [--kit <置き場>] [--shapes <ファイル>] [--welcome-css <ファイル>]

書体の置き場の既定は apps/web/node_modules/@fontsource-variable/noto-sans-jp/files（環境変数 KANAME_LOGO_FONT_DIR で替えられる）。
書体が無い・版が違うときは何も書かずに終わりの値 1 で止まる。
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FONT_PACKAGE = "@fontsource-variable/noto-sans-jp"
FONT_VERSION = "5.3.1"
DEFAULT_FONT_DIR = ROOT / "apps" / "web" / "node_modules" / "@fontsource-variable" / "noto-sans-jp" / "files"
DEFAULT_KIT = HERE / "kit"
DEFAULT_SHAPES = ROOT / "apps" / "web" / "components" / "k" / "brand-shapes.generated.ts"
DEFAULT_WELCOME_CSS = ROOT / "apps" / "web" / "styles" / "brand-welcome.generated.css"
# ようこその絵の座標の 1 の長さ（正本の部品 brand-welcome.unit → gen_tokens.py が k-tokens.css に書く）
WELCOME_UNIT_TOKEN = "--k-c-brand-welcome-unit"

NAVY = "#22345C"   # 正本の primary（明）
MINT = "#3CC8A8"   # 正本の brand-mint
W = "#FFFFFF"
# 積み石（決めた形）。石 3 つ：下・中・上（ミント）。(cx, cy, rx, ry, 傾き)
STONES = [(50, 78, 34, 13, -4), (47, 55, 24, 11, 6), (53, 34, 15, 10, -8)]
VB = "12 20 76 74"          # 石の外形にぴったり
WELCOME_VB = "-330 0 880 230"
WELCOME_STONES = "translate(110 92) scale(1.55) translate(-50 -57)"
WELCOME_WORD_SIZE = 40      # ようこその名前の大きさ（WORD を縮めて置く）
WELCOME_WORD_X, WELCOME_WORD_Y = 110, 208   # 名前の真ん中と基線
LOCKUP_H_VB = "0 0 330 100"
WORD_TEXT = "Kaname"
WORD_WEIGHT = 600
WORD_SPACING = -0.5
TAGLINE = "会社の要を、ひとつに"
TAGLINE_WEIGHT = 400
SHAPES_WORD_SIZE = 46       # 画面が読む名前の線の大きさ（横組みと同じ）

# ようこそ（1 巡を繰り返す）：下の石が転がる → 中の石が落ちて乗る → 上の石が落ちて乗る → 名前が出る → 止まる
ROLL_DELAY = 0.2
DROP_DUR = 0.75
DROP_EASE = "cubic-bezier(.3,1.35,.5,1)"
WORD_DUR = 0.8
HOLD = 1.2


class FontMissing(Exception):
    pass


def num(v: float) -> str:
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


# ---------- 形 ----------
def stones(c: str, a: str, cls: str | None = None) -> str:
    out = ""
    for i, (cx, cy, rx, ry, r) in enumerate(STONES):
        f = a if i == 2 else c
        e = f'<ellipse cx="{cx}" cy="{cy}" rx="{num(rx)}" ry="{num(ry)}" fill="{f}" transform="rotate({r} {cx} {cy})"/>'
        out += f'<g class="{cls}{i}">{e}</g>' if cls else e
    return out


def sym(c: str, a: str) -> str:
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{VB}">{stones(c, a)}</svg>'


def square(vb: str) -> str:
    """viewBox を、真ん中を変えずに長い辺の正方形へ広げる（タブとアプリのアイコンは正方形の枠に描かれる）"""
    x, y, w, h = (float(v) for v in vb.split())
    side = max(w, h)
    return f"{num(x - (side - w) / 2)} {num(y - (side - h) / 2)} {num(side)} {num(side)}"


# ファビコン（ブラウザのタブ・Bridge のアプリのアイコンの元）：ロゴ（symbol.svg）と同じ石を、石の外形の枠 VB を正方形に広げた枠に置く。
# 石は太らせない・枠を詰めない（2026-12-11 代表・answer=0b40c441f2cd・K-1550）
FAVICON_VB = square(VB)


# ---------- 書体 ----------
def font_dir() -> pathlib.Path:
    return pathlib.Path(os.environ.get("KANAME_LOGO_FONT_DIR") or DEFAULT_FONT_DIR)


def check_font(d: pathlib.Path) -> list[pathlib.Path]:
    hint = f"pnpm install を流してください（{FONT_PACKAGE} {FONT_VERSION}）"
    files = sorted(d.glob("*.woff2")) if d.is_dir() else []
    if not files:
        raise FontMissing(f"書体が見つからない：{d} に woff2 が無い。{hint}")
    pkg = d.parent / "package.json"
    try:
        version = json.loads(pkg.read_text(encoding="utf-8")).get("version")
    except (OSError, ValueError):
        raise FontMissing(f"書体が見つからない：{pkg} が読めない。{hint}")
    if version != FONT_VERSION:
        raise FontMissing(f"書体が見つからない：{pkg} の版が {version}（要るのは {FONT_VERSION}）。{hint}")
    return files


def font_order(p: pathlib.Path) -> tuple[int, int, str]:
    # 西洋の字の分けを先に、残りは番号の順（同じ字が 2 つの分けに在っても、いつも同じ物を選ぶ）
    m = re.search(r"-(\d+)-wght-normal\.woff2$", p.name)
    if m:
        return (1, int(m.group(1)), p.name)
    return (0, 0 if "-latin-wght" in p.name else 1, p.name)


class Fonts:
    def __init__(self, files: list[pathlib.Path]) -> None:
        from fontTools.ttLib import TTFont  # noqa: F401（無ければ main が知らせる）
        self.files = sorted(files, key=font_order)
        self.cmaps: dict[pathlib.Path, dict[int, str]] = {}
        self.inst: dict[tuple[pathlib.Path, int], object] = {}

    def cmap(self, p: pathlib.Path) -> dict[int, str]:
        if p not in self.cmaps:
            from fontTools.ttLib import TTFont
            self.cmaps[p] = TTFont(str(p)).getBestCmap()
        return self.cmaps[p]

    def instance(self, p: pathlib.Path, wght: int):
        key = (p, wght)
        if key not in self.inst:
            from fontTools.ttLib import TTFont
            from fontTools.varLib import instancer
            self.inst[key] = instancer.instantiateVariableFont(TTFont(str(p)), {"wght": wght})
        return self.inst[key]

    def find(self, ch: str) -> pathlib.Path:
        for p in self.files:
            if ord(ch) in self.cmap(p):
                return p
        raise FontMissing(f"書体が見つからない：字「{ch}」を持つ woff2 が無い（{FONT_PACKAGE} {FONT_VERSION}）。pnpm install を流してください")


def kern(font, left: str, right: str) -> int:
    """GPOS の kern（字の組の詰め）。PairPos の 1 と 2 の形だけを読む"""
    if "GPOS" not in font:
        return 0
    t = font["GPOS"].table
    idx = sorted({i for fr in t.FeatureList.FeatureRecord if fr.FeatureTag == "kern" for i in fr.Feature.LookupListIndex})
    for li in idx:
        lk = t.LookupList.Lookup[li]
        for st in lk.SubTable:
            if lk.LookupType == 9:
                st = st.ExtSubTable
            if getattr(st, "LookupType", 2) != 2 or left not in st.Coverage.glyphs:
                continue
            if st.Format == 1:
                ps = st.PairSet[st.Coverage.glyphs.index(left)]
                for rec in ps.PairValueRecord:
                    if rec.SecondGlyph == right:
                        return getattr(rec.Value1, "XAdvance", 0) or 0
                continue
            if st.Format == 2:
                c1 = st.ClassDef1.classDefs.get(left, 0)
                c2 = st.ClassDef2.classDefs.get(right, 0)
                v = st.Class1Record[c1].Class2Record[c2].Value1
                return (getattr(v, "XAdvance", 0) or 0) if v else 0
    return 0


def word(fonts: Fonts, text: str, size: float, weight: int, x: float, y: float, anchor: str = "start",
         spacing: float = 0.0) -> tuple[str, float]:
    """字を線（path の d）に起こす。返すのは (d, 字の幅)。置き場は SVG の <text> と同じ（x・y は基線・anchor は start か middle）"""
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    glyphs = []
    for ch in text:
        f = fonts.instance(fonts.find(ch), weight)
        glyphs.append((f, f.getBestCmap()[ord(ch)]))
    pens = []
    pen_x = 0.0
    for i, (f, gn) in enumerate(glyphs):
        scale = size / f["head"].unitsPerEm
        pens.append((f, gn, scale, pen_x))
        pen_x += f["hmtx"][gn][0] * scale + spacing
        if i + 1 < len(glyphs) and glyphs[i + 1][0] is f:
            pen_x += kern(f, gn, glyphs[i + 1][1]) * scale
    width = pen_x
    x0 = x - width / 2 if anchor == "middle" else x
    out = []
    for f, gn, scale, px in pens:
        sp = SVGPathPen(f.getGlyphSet(), ntos=num)
        f.getGlyphSet()[gn].draw(TransformPen(sp, (scale, 0, 0, -scale, x0 + px, y)))
        out.append(sp.getCommands())
    return "".join(out), width - spacing


def vmetrics(fonts: Fonts, ch: str, weight: int, size: float) -> tuple[float, float]:
    f = fonts.instance(fonts.find(ch), weight)
    s = size / f["head"].unitsPerEm
    return f["hhea"].ascent * s, -f["hhea"].descent * s


# ---------- ようこその 1 巡 ----------
def welcome_timeline() -> tuple[list[tuple[float, float, float, float]], float, dict[str, float]]:
    # 転がりは roll.py の解を固定した表（roll-frames.json）を読む。その場で解かない（OS の数学の部品の違いで解が変わる）
    data = json.loads((HERE / "roll-frames.json").read_text(encoding="utf-8"))
    fr = [tuple(f) for f in data["frames"]]
    rd = float(data["seconds"])
    starts = {"mid": rd + 0.45, "top": rd + 1.1, "word": rd + 1.8}
    cycle = round(starts["word"] + WORD_DUR + HOLD, 2)
    return fr, cycle, starts


def welcome_keyframes(prefix: str, unit: str | None = None) -> tuple[str, float]:
    """1 巡の長さの中の割合で書いた動き 4 つ（名前は prefix + roll・drop-mid・drop-top・word）。
    unit は絵の座標の 1 の長さのトークン（画面の CSS 用・生の px を書かない）。無ければ px で書く（SVG の中）"""
    fr, cycle, starts = welcome_timeline()
    ln = (lambda v: f"{v}px") if unit is None else (lambda v: f"calc({v} * var({unit}))")  # noqa: E731
    pct = lambda t: f"{t / cycle * 100:.2f}%"  # noqa: E731
    lin = "animation-timing-function:linear"
    first = fr[0]
    f2 = lambda v: f"{v:.2f}".replace("-0.00", "0.00")  # noqa: E731
    tf = lambda x, y, r: f"transform:translate({ln(f2(x))},{ln(f2(y))}) rotate({f2(r)}deg)"  # noqa: E731
    roll = [f"0%{{{tf(*first[1:])};{lin}}}"]
    roll += [f"{pct(ROLL_DELAY + t)}{{{tf(x, y, r)};{lin}}}" for t, x, y, r in fr]
    roll.append("100%{transform:translate(0px,0px) rotate(0deg)}")

    def drop(s: float) -> str:
        a = f"opacity:0;transform:translateY({ln(-60)}) scale(.92)"
        return (f"0%{{{a}}}{pct(s)}{{{a};animation-timing-function:{DROP_EASE}}}"
                f"{pct(s + DROP_DUR * .55)}{{opacity:1;animation-timing-function:{DROP_EASE}}}"
                f"{pct(s + DROP_DUR * .78)}{{transform:translateY({ln(1.5)}) scaleY(.9) scaleX(1.05);animation-timing-function:{DROP_EASE}}}"
                f"{pct(s + DROP_DUR)},100%{{opacity:1;transform:none}}")
    s = starts["word"]
    a = f"opacity:0;transform:translateY({ln(8)})"
    word_kf = f"0%{{{a}}}{pct(s)}{{{a};animation-timing-function:ease-out}}{pct(s + WORD_DUR)},100%{{opacity:1;transform:none}}"
    css = (f"@keyframes {prefix}roll{{{''.join(roll)}}}\n"
           f"@keyframes {prefix}drop-mid{{{drop(starts['mid'])}}}\n"
           f"@keyframes {prefix}drop-top{{{drop(starts['top'])}}}\n"
           f"@keyframes {prefix}word{{{word_kf}}}")
    return css, cycle


# ---------- 出来上がり ----------
def build(fonts: Fonts) -> tuple[dict[str, str], str, str, float]:
    from gen_loading import L1, svg as loading_svg
    files: dict[str, str] = {
        "symbol.svg": sym(NAVY, MINT),
        "symbol-reverse.svg": sym(W, MINT),
        "symbol-mono-black.svg": sym("#111", "#111"),
        "symbol-mono-white.svg": sym(W, W),
        "favicon.svg": f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{FAVICON_VB}">{stones(NAVY, MINT)}</svg>',
        "app-icon.svg": f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="28" fill="{NAVY}"/><g transform="translate(60 61) scale(0.95) translate(-50 -57)">{stones(W, MINT)}</g></svg>',
        # 角の無い版（iOS のホーム画面は自分で角を丸める・透明の角は黒く出ることがある・answer=78bb3b61b298）
        "app-icon-square.svg": f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" fill="{NAVY}"/><g transform="translate(60 61) scale(0.95) translate(-50 -57)">{stones(W, MINT)}</g></svg>',
        "app-icon-light.svg": f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="28" fill="#F4F6FA"/><g transform="translate(60 61) scale(0.95) translate(-50 -57)">{stones(NAVY, MINT)}</g></svg>',
    }
    wm = lambda size, x, y, anchor="start": word(fonts, WORD_TEXT, size, WORD_WEIGHT, x, y, anchor, WORD_SPACING)[0]  # noqa: E731
    wp = lambda d, fill, cls="": f'<path{cls} data-part="word" fill="{fill}" d="{d}"/>'  # noqa: E731
    h46 = wm(46, 104, 66)
    files["lockup-horizontal.svg"] = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{LOCKUP_H_VB}"><g transform="translate(-6 -12) scale(1.1)">{stones(NAVY, MINT)}</g>{wp(h46, NAVY)}</svg>'
    files["lockup-horizontal-reverse.svg"] = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 90"><rect width="330" height="100" fill="{NAVY}"/><g transform="translate(-6 -12) scale(1.1)">{stones(W, MINT)}</g>{wp(h46, W)}</svg>'
    files["lockup-vertical.svg"] = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><g transform="translate(100 70) scale(1.4) translate(-50 -57)">{stones(NAVY, MINT)}</g>{wp(wm(40, 100, 178, "middle"), NAVY)}</svg>'
    tag = word(fonts, TAGLINE, 40, TAGLINE_WEIGHT, 404, 378)[0]
    files["eyecatch-1200x630.svg"] = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{NAVY}"/><stop offset="1" stop-color="#16233F"/></linearGradient></defs>
<rect width="1200" height="630" fill="url(#g)"/>
<g opacity="0.07" transform="translate(760 40) scale(6.4) translate(-12 -14)">{stones(W, W)}</g>
<g transform="translate(150 175) scale(2.6) translate(-12 -14)">{stones(W, MINT)}</g>
{wp(wm(120, 400, 300), W)}
<path data-part="tagline" fill="#C7D7F5" d="{tag}"/></svg>'''
    # 画面の部品が読む名前の線（大きさ 46・箱の左上が原点）。ようこそはこれを WELCOME.word で縮めて置く（画面の部品 K-1338 も同じ置き方）
    asc, desc = vmetrics(fonts, WORD_TEXT[0], WORD_WEIGHT, SHAPES_WORD_SIZE)
    word_d, word_w = word(fonts, WORD_TEXT, SHAPES_WORD_SIZE, WORD_WEIGHT, 0, asc, "start", WORD_SPACING)
    sc = round(WELCOME_WORD_SIZE / SHAPES_WORD_SIZE, 4)
    welcome_word = f"translate({num(WELCOME_WORD_X - word_w * sc / 2)} {num(WELCOME_WORD_Y - asc * sc)}) scale({sc})"
    # ようこそ（1 巡を繰り返す・名前は kw-）。置き場は外の g の transform 属性、動きの class は中の path（CSS の動きが置き場を消さない）
    kf, cycle = welcome_keyframes("kw-")
    c = f"{cycle}s"
    anim_css = (kf + "\n"
                ".kw-s0,.kw-s1,.kw-s2,.kw-word{transform-box:fill-box;transform-origin:50% 50%;animation-duration:" + c + ";animation-iteration-count:infinite;animation-timing-function:linear}\n"
                ".kw-s1,.kw-s2{transform-origin:50% 100%}\n"
                ".kw-s0{animation-name:kw-roll}.kw-s1{animation-name:kw-drop-mid}.kw-s2{animation-name:kw-drop-top}.kw-word{animation-name:kw-word}\n"
                "@media (prefers-reduced-motion:reduce){.kw-s0,.kw-s1,.kw-s2,.kw-word{animation:none;opacity:1}}")
    files["welcome-animation.svg"] = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{WELCOME_VB}"><style>{anim_css}</style>'
                                      f'<g transform="{WELCOME_STONES}">{stones(NAVY, MINT, cls="kw-s")}</g>'
                                      f'<g transform="{welcome_word}">{wp(word_d, NAVY, cls=" class=\"kw-word\"")}</g></svg>')
    # 読み込み中（gen_loading の案 1・名前は kl-）
    files["loading.svg"] = loading_svg(L1, NAVY, MINT)
    files["index.html"] = page(cycle)
    files["kaname-logo-kit.html"] = embed(files["index.html"], files)

    # 画面の部品が読む形
    stone_rows = "\n".join(f"  {{ cx: {cx}, cy: {cy}, rx: {rx}, ry: {ry}, rotate: {r} }}," for cx, cy, rx, ry, r in STONES)
    shapes = (
        "// 作り手 04_design/logo/gen_kit.py が書く。手で直さない（K-1335）。\n"
        "// ロゴ（積み石）の形だけを持つ。色は画面の部品が正本のトークン（primary・brand-mint）で塗る。\n"
        "// 名前の線は Noto Sans JP 600 を線に起こした形（どの環境でも同じ形）。\n\n"
        "export type Stone = { readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number; readonly rotate: number };\n\n"
        "/** 石 3 つ：下・中・上（上がミント）。rotate は中心まわりの傾き（度） */\n"
        f"export const STONES: readonly Stone[] = [\n{stone_rows}\n];\n\n"
        f"/** 名前「{WORD_TEXT}」の線（大きさ {SHAPES_WORD_SIZE}・基線は上から baseline）。箱は 0 0 width height */\n"
        "export const WORD = {\n"
        f"  d: \"{word_d}\",\n"
        f"  width: {num(word_w)},\n"
        f"  height: {num(asc + desc)},\n"
        f"  baseline: {num(asc)},\n"
        "} as const;\n\n"
        "/** SVG の viewBox の字：symbol は石の外形にぴったり・lockupHorizontal は横組み */\n"
        f"export const VIEWBOX = {{ symbol: \"{VB}\", lockupHorizontal: \"{LOCKUP_H_VB}\" }} as const;\n\n"
        "/** ようこその絵の置き場（welcome-animation.svg と同じ）：viewBox・石 3 つの g の transform・名前（WORD）の外の g の transform。\n"
        " *  動きの class は中の要素に付け、置き場は外の g の transform 属性に置く（CSS の動きの transform が SVG の transform 属性に勝つため） */\n"
        f"export const WELCOME = {{ viewBox: \"{WELCOME_VB}\", stones: \"{WELCOME_STONES}\", word: \"{welcome_word}\" }} as const;\n"
    )
    wkf, _ = welcome_keyframes("k-brand-welcome-", WELCOME_UNIT_TOKEN)
    welcome_css = (
        "/* 作り手 04_design/logo/gen_kit.py が書く。手で直さない（K-1335）。 */\n"
        "/* ようこその 1 巡（下の石が転がる → 中の石が落ちて乗る → 上の石が落ちて乗る → 名前が出る → 止まる）。\n"
        "   どの動きも同じ 1 巡の長さ（--k-brand-welcome-cycle）の中の割合で書く。当てる規則は brand-welcome.css（K-1338）。\n"
        "   下の石は transform-origin 50% 50%・中と上の石は 50% 100%（どれも transform-box: fill-box）で当てる。\n"
        f"   動きの長さは絵の座標の数 × {WELCOME_UNIT_TOKEN}（正本の brand-welcome.unit・k-tokens.css）。生の長さを書かない（D8）。 */\n"
        f":root{{--k-brand-welcome-cycle:{cycle}s}}\n" + wkf + "\n"
    )
    return files, shapes, welcome_css, cycle


def page(cycle: float) -> str:
    card = lambda t, n, bg="#fff", w=220, note="": f'<figure><div class="pv" style="background:{bg}"><img src="{n}" style="width:{w}px;max-width:100%"></div><figcaption><b>{t}</b><span>{n}</span>{note}</figcaption></figure>'  # noqa: E731
    return f'''<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kaname ロゴ一式</title>
<link rel="icon" href="favicon.svg"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&display=swap">
<style>body{{margin:0;background:#F4F6FA;color:#101C33;font-family:"Noto Sans JP",sans-serif;padding:24px 16px}}h1{{font-size:26px;margin:0 0 4px}}h2{{font-size:18px;margin:28px 0 10px}}.lead{{color:#4A5675;margin:0 0 8px;max-width:72ch}}
.grid{{display:flex;flex-wrap:wrap;gap:14px}}figure{{margin:0;background:#fff;border:1px solid #DCE4F2;border-radius:12px;overflow:hidden;width:280px}}.pv{{height:200px;display:flex;align-items:center;justify-content:center;border-bottom:1px solid #DCE4F2}}
figcaption{{padding:10px 12px;font-size:13px;display:flex;flex-direction:column;gap:2px}}figcaption span{{color:#7A86A5;font-size:12px}}figure.wide{{width:min(100%,620px)}}figure.wide .pv{{height:auto;padding:0}}
.welcome{{background:#fff;border:1px solid #DCE4F2;border-radius:16px;height:360px;display:flex;align-items:center;justify-content:center;max-width:620px}}
.fav{{display:flex;gap:16px;align-items:center}}</style></head><body>
<h1>Kaname ロゴ一式（積み石）</h1><p class="lead">大小の丸い石が少し傾きながら支え合い、いちばん上にミントの石。紺 #22345C（正本の primary）・ミント #3CC8A8（正本の brand-mint）。字は Noto Sans JP 600 を線に起こした形（書体の無い環境でも同じ形）。</p>
<h2>ようこそ（積み上がるアニメーション）</h2><div class="welcome" id="w"><img id="wa" src="welcome-animation.svg" style="width:100%;max-width:600px"></div>
<p class="lead" style="margin-top:8px">いちばん下の石が横から転がってくる。楕円なので、重さ・重力・転がりの抵抗を入れた運動の式を 1/60 秒ずつ解いた動き：立ち上がる所で重心が上がって遅く、寝る所で速く、最後は立ち上がりを越えられずに揺れ戻って寝て止まる。そのあと上の 2 つが落ちて弾みながら乗り、最後にミントの石、名前が出て {num(HOLD)} 秒止まる（1 巡 {num(cycle)} 秒・開いている間は繰り返す）。動きを減らす設定の人には、最初から出来上がった形を出す。</p>
<h2>ローディング（順に灯る）</h2><div class="grid">
<figure><div class="pv"><img src="loading.svg" style="width:96px"></div><figcaption><b>ローディング</b><span>loading.svg</span>下から順に石がふっと持ち上がって戻る（1.4 秒で 1 巡・繰り返し）</figcaption></figure>
<figure><div class="pv" style="gap:24px"><img src="loading.svg" style="width:48px"><img src="loading.svg" style="width:24px"></div><figcaption><b>小さいサイズ（48・24px）</b><span>loading.svg</span>画面の読み込み中と入口の箱の中は 24px。ボタンの中には出さない（ボタンは回る輪のまま）</figcaption></figure></div>
<h2>アイコンだけ</h2><div class="grid">{card("シンボル（主）", "symbol.svg", w=130)}{card("シンボル（反転）", "symbol-reverse.svg", "#22345C", 130)}{card("1 色（黒）", "symbol-mono-black.svg", w=130)}{card("1 色（白）", "symbol-mono-white.svg", "#22345C", 130)}</div>
<h2>アプリのアイコン・ファビコン</h2><div class="grid">{card("アプリのアイコン（紺）", "app-icon.svg", w=140)}{card("アプリのアイコン（角の無い紺・iOS のホーム画面用）", "app-icon-square.svg", w=140)}{card("アプリのアイコン（明るい）", "app-icon-light.svg", w=140)}
<figure><div class="pv"><div class="fav"><img src="favicon.svg" width="64"><img src="favicon.svg" width="32"><img src="favicon.svg" width="16"></div></div><figcaption><b>ファビコン（64・32・16px）</b><span>favicon.svg</span>ロゴ（symbol.svg）と同じ石の形を正方形の枠に置いた版</figcaption></figure></div>
<h2>Kaname 入り</h2><div class="grid">{card("横組み", "lockup-horizontal.svg", w=260)}{card("横組み（反転）", "lockup-horizontal-reverse.svg", "#22345C", 260)}{card("縦組み", "lockup-vertical.svg", w=170)}</div>
<h2>アイキャッチ（SNS で共有したときの画像 1200×630）</h2><div class="grid">{card("アイキャッチ", "eyecatch-1200x630.svg", w=600).replace("<figure>", "<figure class='wide'>")}</div>
</body></html>
'''


def embed(html: str, files: dict[str, str]) -> str:
    """index.html の画像を data: に埋め込んだ 1 枚で見る頁"""
    def data(n: str) -> str:
        return "data:image/svg+xml;base64," + base64.b64encode(files[n].encode("utf-8")).decode("ascii")
    out = re.sub(r'(<img[^>]*\ssrc=")([\w.-]+\.svg)(")', lambda m: m.group(1) + data(m.group(2)) + m.group(3), html)
    return out.replace('href="favicon.svg"', f'href="{data("favicon.svg")}"')


def write(path: pathlib.Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Kaname ロゴ一式の作り手（K-1335）")
    ap.add_argument("--kit", type=pathlib.Path, default=DEFAULT_KIT)
    ap.add_argument("--shapes", type=pathlib.Path, default=DEFAULT_SHAPES)
    ap.add_argument("--welcome-css", type=pathlib.Path, default=DEFAULT_WELCOME_CSS)
    a = ap.parse_args(argv)
    sys.path.insert(0, str(HERE))
    try:
        files = check_font(font_dir())
        try:
            fonts = Fonts(files)
        except ImportError:
            raise FontMissing("書体が開けない：fontTools と brotli が無い（pip install -r scripts/ci/requirements-ci.txt）")
        kit_files, shapes, welcome_css, cycle = build(fonts)
    except FontMissing as e:
        print(str(e), file=sys.stderr)
        return 1
    for n, s in kit_files.items():
        write(a.kit / n, s)
    write(a.shapes, shapes)
    write(a.welcome_css, welcome_css)
    print(f"ロゴ一式を書いた：kit {len(kit_files)} ファイル・{a.shapes.name}・{a.welcome_css.name}（ようこその 1 巡 {cycle} 秒）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
