#!/usr/bin/env python3
"""K-1550「ファビコンと Bridge のアイコンの石の太らせ（FAVICON_FAT）をやめ、ロゴ（symbol.svg）と同じ石の形にする」の自己試験。

行 ID（K1550-FAV-…）は 11_tickets/K-1550.md の表のマスに 1 対 1 で結ぶ。字と画像の画素を読む（ブラウザは使わない）。
Bridge のアイコンは作り手 apps/bridge/scripts/make-icons.mjs を一時の置き場の写しで node で流し、出来た PNG の画素を版の物と比べる
（zlib の版で PNG のバイトは台ごとに替わるので、バイトでなく画素で比べる）。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
"""
from __future__ import annotations

import base64
import hashlib
import json
import math
import os
import pathlib
import re
import shutil
import struct
import subprocess
import tempfile
import unittest
import zlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
LOGO = ROOT / "04_design" / "logo"
KIT = LOGO / "kit"
GEN = LOGO / "gen_kit.py"
SYMBOL = KIT / "symbol.svg"
FAVICON = KIT / "favicon.svg"
SHAPES = ROOT / "apps" / "web" / "components" / "k" / "brand-shapes.generated.ts"
APP = ROOT / "apps" / "web" / "app"
SOURCES = LOGO / "png-sources.json"
BRIDGE = ROOT / "apps" / "bridge"
MAKE_ICONS = BRIDGE / "scripts" / "make-icons.mjs"
SELF = pathlib.Path(__file__).resolve()
# 太らせの名前が残ってはいけない置き場（作り手・kit・画面の部品・頭の画像・Bridge の作り手）
SWEEP = [LOGO, ROOT / "apps" / "web" / "components", ROOT / "apps" / "web" / "app", BRIDGE / "scripts", BRIDGE / "src"]
SWEEP_EXT = {".py", ".mjs", ".js", ".ts", ".tsx", ".svg", ".html", ".css", ".json", ".md"}
CAPTION = "ロゴ（symbol.svg）と同じ石の形"
ICO_SIZE = 32
ICO_MISMATCH_MAX = 24      # 32×32 の 1024 画素のうち、縁の描き方（Chromium と 4×4 の数え方）の違いで許す数
SUB = 4                    # 1 画素を 4×4 の点で数える（make-icons.mjs と同じ）


# ---------- 字を読む道具 ----------
def attrs(tag: str) -> dict[str, str]:
    return dict(re.findall(r'\s([\w:-]+)="([^"]*)"', tag))


def svg_parts(text: str) -> tuple[str | None, list[dict[str, str]], list[str]]:
    """viewBox・楕円の属性の並び・楕円でない要素の名前（svg の外の形）"""
    tags = re.findall(r"<([a-zA-Z][\w:-]*)\b([^>]*)>", text)
    vb = next((attrs(a).get("viewBox") for n, a in tags if n == "svg"), None)
    ells = [attrs(a) for n, a in tags if n == "ellipse"]
    other = [n for n, _ in tags if n not in ("svg", "ellipse")]
    return vb, ells, other


def shape_diff(symbol_text: str, favicon_text: str) -> list[str]:
    """ファビコンの石がロゴの石と違う所（無ければ []）。楕円の数・属性（cx・cy・rx・ry・fill・transform）・楕円でない要素"""
    _, se, _ = svg_parts(symbol_text)
    _, fe, other = svg_parts(favicon_text)
    if not fe:
        return ["楕円が無い"]
    out: list[str] = []
    if other:
        out.append(f"楕円でない形が在る：{other}")
    if len(fe) != len(se):
        return out + [f"楕円の数が {len(fe)}（ロゴは {len(se)}）"]
    for i, (s, f) in enumerate(zip(se, fe)):
        for k in ("cx", "cy", "rx", "ry", "fill", "transform"):
            if s.get(k) != f.get(k):
                out.append(f"石 {i} の {k} が {f.get(k)}（ロゴは {s.get(k)}）")
    return out


def box(vb: str) -> tuple[float, float, float, float]:
    x, y, w, h = (float(v) for v in vb.split())
    return x, y, w, h


def frame_problems(symbol_vb: str, favicon_vb: str | None) -> list[str]:
    """ファビコンの枠：正方形・ロゴの枠と同じ真ん中・辺はロゴの枠の長い辺（詰めも広げもしない）"""
    if not favicon_vb:
        return ["viewBox が無い"]
    sx, sy, sw, sh = box(symbol_vb)
    fx, fy, fw, fh = box(favicon_vb)
    out: list[str] = []
    if fw != fh:
        out.append(f"正方形でない：{favicon_vb}")
    if (fx + fw / 2, fy + fh / 2) != (sx + sw / 2, sy + sh / 2):
        out.append(f"真ん中がロゴの枠 {symbol_vb} と違う：{favicon_vb}")
    if max(fw, fh) != max(sw, sh):
        out.append(f"辺が {max(fw, fh)}（ロゴの枠の長い辺は {max(sw, sh)}）")
    return out


def extents(e: dict[str, str]) -> tuple[float, float, float, float]:
    """回した楕円の外の箱（左・上・右・下）"""
    cx, cy, rx, ry = (float(e[k]) for k in ("cx", "cy", "rx", "ry"))
    m = re.search(r"rotate\(\s*([-\d.]+)", e.get("transform", ""))
    a = math.radians(float(m.group(1))) if m else 0.0
    hw = math.hypot(rx * math.cos(a), ry * math.sin(a))
    hh = math.hypot(rx * math.sin(a), ry * math.cos(a))
    return cx - hw, cy - hh, cx + hw, cy + hh


# ---------- 画素を読む道具 ----------
def png_rgba(data: bytes) -> tuple[int, int, bytes]:
    """8 bit・RGBA・飛び越し無しの PNG を、行の filter を戻した RGBA の並びにする"""
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("PNG の頭でない")
    i, idat, w, h = 8, b"", 0, 0
    while i < len(data):
        n = struct.unpack(">I", data[i:i + 4])[0]
        t = data[i + 4:i + 8]
        body = data[i + 8:i + 8 + n]
        if t == b"IHDR":
            w, h, depth, ctype, _, _, inter = struct.unpack(">IIBBBBB", body)
            if (depth, ctype, inter) != (8, 6, 0):
                raise ValueError(f"RGBA 8 bit でない：{depth} {ctype} {inter}")
        elif t == b"IDAT":
            idat += body
        i += 12 + n
    raw = zlib.decompress(idat)
    stride = w * 4
    out = bytearray()
    prev = bytearray(stride)
    for y in range(h):
        f = raw[y * (stride + 1)]
        line = bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        for x in range(stride):
            a = line[x - 4] if x >= 4 else 0
            b = prev[x]
            c = prev[x - 4] if x >= 4 else 0
            if f == 1:
                line[x] = (line[x] + a) & 255
            elif f == 2:
                line[x] = (line[x] + b) & 255
            elif f == 3:
                line[x] = (line[x] + (a + b) // 2) & 255
            elif f == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        out += line
        prev = line
    return w, h, bytes(out)


def ico_png(data: bytes) -> bytes:
    """ico の 1 枚目の PNG"""
    kind, count = struct.unpack("<HH", data[2:6])
    if (struct.unpack("<H", data[:2])[0], kind) != (0, 1) or count < 1:
        raise ValueError("ico の頭でない")
    size, off = struct.unpack("<II", data[14:22])
    return data[off:off + size]


def icns_pngs(data: bytes) -> dict[str, bytes]:
    if data[:4] != b"icns":
        raise ValueError("icns の頭でない")
    out, i = {}, 8
    while i < len(data):
        t = data[i:i + 4].decode("latin1")
        n = struct.unpack(">I", data[i + 4:i + 8])[0]
        out[t] = data[i + 8:i + n]
        i += n
    return out


def inside(e: dict[str, str], x: float, y: float) -> bool:
    cx, cy, rx, ry = (float(e[k]) for k in ("cx", "cy", "rx", "ry"))
    m = re.search(r"rotate\(\s*([-\d.]+)(?:[\s,]+([-\d.]+)[\s,]+([-\d.]+))?", e.get("transform", ""))
    a = math.radians(float(m.group(1))) if m else 0.0
    ox = float(m.group(2)) if m and m.group(2) else 0.0
    oy = float(m.group(3)) if m and m.group(3) else 0.0
    c, s = math.cos(-a), math.sin(-a)
    dx, dy = x - ox, y - oy
    px, py = ox + dx * c - dy * s, oy + dx * s + dy * c
    return ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1


def coverage(svg_text: str, size: int) -> list[float]:
    """size×size の画素ごとの、石が覆う割合（0〜1）。枠は長い辺に合わせて真ん中に置く（make-icons.mjs・ブラウザと同じ置き方）"""
    vb, ells, _ = svg_parts(svg_text)
    vx, vy, vw, vh = box(vb or "0 0 1 1")
    scale = max(vw, vh) / size
    ox, oy = vx - (size * scale - vw) / 2, vy - (size * scale - vh) / 2
    out = []
    for j in range(size):
        for i in range(size):
            hit = sum(1 for sj in range(SUB) for si in range(SUB)
                      if any(inside(e, ox + (i + (si + .5) / SUB) * scale, oy + (j + (sj + .5) / SUB) * scale) for e in ells))
            out.append(hit / (SUB * SUB))
    return out


def mask_mismatch(rgba: bytes, svg_text: str, size: int) -> int:
    """画像の不透明（alpha 128 以上）と、svg の石が半分以上覆う画素が食い違う数"""
    cov = coverage(svg_text, size)
    return sum(1 for k, c in enumerate(cov) if (rgba[k * 4 + 3] >= 128) != (c >= .5))


def sweep_hits(word: str) -> list[str]:
    hits = []
    for base in SWEEP:
        if not base.exists():
            continue
        for p in sorted(base.rglob("*")):
            if p.is_file() and p.suffix in SWEEP_EXT and p.resolve() != SELF and "node_modules" not in p.parts:
                if word in p.read_text(encoding="utf-8", errors="replace"):
                    hits.append(str(p.relative_to(ROOT)))
    return hits


def render_bridge(icon_svg: bytes) -> dict[str, bytes]:
    """make-icons.mjs を一時の置き場の写しで流し、出来た 3 つを返す（版の apps/bridge/build には書かない）"""
    with tempfile.TemporaryDirectory() as d:
        t = pathlib.Path(d)
        (t / "apps" / "bridge" / "scripts").mkdir(parents=True)
        (t / "apps" / "web" / "app").mkdir(parents=True)
        shutil.copy(MAKE_ICONS, t / "apps" / "bridge" / "scripts" / "make-icons.mjs")
        (t / "apps" / "web" / "app" / "icon.svg").write_bytes(icon_svg)
        r = subprocess.run(["node", str(t / "apps" / "bridge" / "scripts" / "make-icons.mjs")],
                           capture_output=True, text=True, timeout=600, env={**os.environ})
        if r.returncode != 0:
            raise AssertionError("make-icons.mjs が落ちた：" + r.stdout + r.stderr)
        return {n: (t / "apps" / "bridge" / "build" / n).read_bytes() for n in ("icon.png", "icon.icns", "icon.ico")}


class FaviconStonesTest(unittest.TestCase):
    def test_K1550_FAV_001_no_fattening_left(self) -> None:
        """太らせの名前 FAVICON_FAT が作り手・画面の部品・頭の画像・Bridge の作り手の置き場に 0 件。作り手の stones に太らせの引数が無い"""
        self.assertEqual(sweep_hits("FAVICON_FAT"), [])
        gen = GEN.read_text(encoding="utf-8")
        sig = re.search(r"^def stones\(([^)]*)\)", gen, flags=re.M)
        self.assertIsNotNone(sig, "作り手に stones が無い")
        self.assertNotIn("fat", sig.group(1))
        self.assertNotIn("FAVICON_FAT", SHAPES.read_text(encoding="utf-8"))
        self.assertGreater(len(sweep_hits("viewBox")), 0, "置き場を何も読めていない（空で緑にしない）")

    def test_K1550_FAV_002_favicon_stones_equal_symbol(self) -> None:
        """kit の favicon.svg の石 3 つが symbol.svg の石と、cx・cy・rx・ry・fill・transform まで同じ（楕円のほかの形が無い）"""
        self.assertEqual(shape_diff(SYMBOL.read_text(encoding="utf-8"), FAVICON.read_text(encoding="utf-8")), [])
        self.assertEqual(len(svg_parts(FAVICON.read_text(encoding="utf-8"))[1]), 3)

    def test_K1550_FAV_003_square_frame_same_center_no_crop(self) -> None:
        """favicon.svg の枠は、ロゴの枠 12 20 76 74 を真ん中を変えずに長い辺の正方形へ広げた 12 19 76 76。石の外の箱は全部枠の中"""
        svb, _, _ = svg_parts(SYMBOL.read_text(encoding="utf-8"))
        fvb, ells, _ = svg_parts(FAVICON.read_text(encoding="utf-8"))
        self.assertEqual(svb, "12 20 76 74")
        self.assertEqual(frame_problems(svb, fvb), [])
        self.assertEqual(fvb, "12 19 76 76")
        x, y, w, h = box(fvb)
        for e in ells:
            l, t, r, b = extents(e)
            self.assertTrue(x <= l and y <= t and r <= x + w and b <= y + h, f"石がはみ出す：{e}")

    def test_K1550_FAV_004_tab_icon_svg_follows_kit(self) -> None:
        """タブの印 apps/web/app/icon.svg は kit の favicon.svg とバイトで同じ。控え png-sources.json の icon.svg・favicon.ico の元が今の favicon.svg、出来上がりが今のファイル"""
        fav = FAVICON.read_bytes()
        self.assertEqual((APP / "icon.svg").read_bytes(), fav)
        src = json.loads(SOURCES.read_text(encoding="utf-8"))["outputs"]
        want = hashlib.sha256(fav).hexdigest()
        for n in ("icon.svg", "favicon.ico"):
            self.assertEqual(src[n]["from"], "favicon.svg", n)
            self.assertEqual(src[n]["src"], want, f"{n} の控えの元が今の favicon.svg でない（作り直していない）")
            self.assertEqual(src[n]["out"], hashlib.sha256((APP / n).read_bytes()).hexdigest(), f"{n} の控えの出来上がりが今のファイルでない")

    def test_K1550_FAV_005_tab_favicon_ico_pixels_are_logo_stones(self) -> None:
        """favicon.ico の 32×32 の不透明の所が、favicon.svg の石が半分以上覆う画素と食い違う数が 24 以下（太らせた形・前の枠なら超える）"""
        w, h, rgba = png_rgba(ico_png((APP / "favicon.ico").read_bytes()))
        self.assertEqual((w, h), (ICO_SIZE, ICO_SIZE))
        self.assertGreater(sum(1 for k in range(w * h) if rgba[k * 4 + 3] >= 128), 200, "石がほとんど描かれていない")
        self.assertLessEqual(mask_mismatch(rgba, FAVICON.read_text(encoding="utf-8"), ICO_SIZE), ICO_MISMATCH_MAX)

    def test_K1550_FAV_006_bridge_icons_rendered_from_tab_icon(self) -> None:
        """Bridge の icon.png（1024）・icon.icns（ic07・ic08・ic09・ic10）・icon.ico（256）の画素が、今の icon.svg から make-icons.mjs で作った物と全部同じ"""
        fresh = render_bridge((APP / "icon.svg").read_bytes())
        build = BRIDGE / "build"
        self.assertEqual(png_rgba((build / "icon.png").read_bytes()), png_rgba(fresh["icon.png"]), "icon.png")
        got, want = icns_pngs((build / "icon.icns").read_bytes()), icns_pngs(fresh["icon.icns"])
        self.assertEqual(sorted(got), ["ic07", "ic08", "ic09", "ic10"])
        for t in got:
            self.assertEqual(png_rgba(got[t]), png_rgba(want[t]), f"icon.icns の {t}")
        self.assertEqual(png_rgba(ico_png((build / "icon.ico").read_bytes())), png_rgba(ico_png(fresh["icon.ico"])), "icon.ico")

    def test_K1550_FAV_007_kit_pages_caption_and_embedded_favicon(self) -> None:
        """見本の頁 2 枚と kit の説明 README.md のファビコンの説明が「ロゴ（symbol.svg）と同じ石の形」で「太らせ」が無い。1 枚で見る頁に埋め込んだファビコン 4 つ（頭の印と 64・32・16px）が今の favicon.svg"""
        for n in ("index.html", "kaname-logo-kit.html", "README.md"):
            html = (KIT / n).read_text(encoding="utf-8")
            self.assertIn(CAPTION, html, n)
            self.assertNotIn("太らせ", html, n)
        html = (KIT / "kaname-logo-kit.html").read_text(encoding="utf-8")
        fav = FAVICON.read_bytes()
        datas = re.findall(r'(?:href|src)="data:image/svg\+xml;base64,([^"]+)"', html)
        hits = [d for d in datas if b"<ellipse" in base64.b64decode(d) and b"<rect" not in base64.b64decode(d)
                and svg_parts(base64.b64decode(d).decode("utf-8"))[0] == svg_parts(fav.decode("utf-8"))[0]]
        self.assertEqual(len(hits), 4, "埋め込んだファビコンが頭の印と 3 つの大きさの 4 つでない")
        for d in hits:
            self.assertEqual(base64.b64decode(d), fav)

    def test_K1550_FAV_008_tools_catch_fattened_and_shifted_forms(self) -> None:
        """道具が太らせた形・ずれた枠・空を見逃さない（作りもの）"""
        sym = SYMBOL.read_text(encoding="utf-8")
        fat = re.sub(r'r([xy])="([\d.]+)"', lambda m: f'r{m.group(1)}="{float(m.group(2)) + 2.5:g}"', sym)
        self.assertEqual(len([p for p in shape_diff(sym, fat) if " の rx " in p or " の ry " in p]), 6)
        self.assertEqual(shape_diff(sym, sym), [])
        self.assertEqual(shape_diff(sym, '<svg viewBox="0 0 1 1"></svg>'), ["楕円が無い"])
        self.assertIn("楕円でない形が在る：['rect']", shape_diff(sym, sym.replace("<ellipse", '<rect width="1" height="1"/><ellipse', 1)))
        self.assertEqual(frame_problems("12 20 76 74", "12 19 76 76"), [])
        self.assertTrue(any("真ん中" in p for p in frame_problems("12 20 76 74", "10 14 80 80")))
        self.assertTrue(any("辺が" in p for p in frame_problems("12 20 76 74", "10 17 80 80")))
        self.assertTrue(any("正方形でない" in p for p in frame_problems("12 20 76 74", "12 20 76 74")))
        self.assertEqual(frame_problems("12 20 76 74", None), ["viewBox が無い"])
        # 太らせた前の形（10 14 80 80・rx ry に 2.5）で描いた 32×32 は、ロゴの石の画素と 24 を超えて食い違う
        old = re.sub(r'viewBox="[^"]+"', 'viewBox="10 14 80 80"', fat)
        cov = coverage(old, ICO_SIZE)
        rgba = bytes(v for c in cov for v in (0, 0, 0, 255 if c >= .5 else 0))
        self.assertGreater(mask_mismatch(rgba, sym.replace('viewBox="12 20 76 74"', 'viewBox="12 19 76 76"'), ICO_SIZE), ICO_MISMATCH_MAX)


if __name__ == "__main__":
    unittest.main()
