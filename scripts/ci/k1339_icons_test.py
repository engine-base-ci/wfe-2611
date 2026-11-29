#!/usr/bin/env python3
"""K-1339「ファビコン・アプリのアイコン・共有画像を画面の頭に付ける」の自己試験（画像のファイルの頭と作り手の字を読む）。

行 ID（K1339-ICON-…）は 11_tickets/K-1339.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
"""
from __future__ import annotations

import hashlib
import json
import pathlib
import struct
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
APP = ROOT / "apps" / "web" / "app"
KIT = ROOT / "04_design" / "logo" / "kit"
GEN = ROOT / "04_design" / "logo" / "gen_png.mjs"
ALT = "Kaname ── 会社の要を、ひとつに"
PNG_SIG = b"\x89PNG\r\n\x1a\n"
OUTS = ["icon.svg", "favicon.ico", "apple-icon.png", "opengraph-image.png", "opengraph-image.alt.txt",
        "twitter-image.png", "twitter-image.alt.txt"]


def png_size(b: bytes) -> tuple[int, int]:
    if not b.startswith(PNG_SIG) or b[12:16] != b"IHDR":
        raise AssertionError("PNG でない")
    return struct.unpack(">II", b[16:24])


class IconsTest(unittest.TestCase):
    def test_K1339_ICON_001_icon_svg_is_kit_favicon(self) -> None:
        """icon.svg は kit の favicon.svg とバイトで同じで、<text> が無い"""
        b = (APP / "icon.svg").read_bytes()
        self.assertEqual(b, (KIT / "favicon.svg").read_bytes())
        self.assertNotIn(b"<text", b)

    def test_K1339_ICON_002_sizes(self) -> None:
        """apple-icon 180×180・共有の 2 枚 1200×630・favicon.ico は 1 枚で 32×32 の PNG"""
        self.assertEqual(png_size((APP / "apple-icon.png").read_bytes()), (180, 180))
        for n in ("opengraph-image.png", "twitter-image.png"):
            self.assertEqual(png_size((APP / n).read_bytes()), (1200, 630), n)
        ico = (APP / "favicon.ico").read_bytes()
        reserved, kind, count = struct.unpack("<HHH", ico[:6])
        self.assertEqual((reserved, kind, count), (0, 1, 1))
        w, h, _c, _r, _p, _bpp, size, off = struct.unpack("<BBBBHHII", ico[6:22])
        self.assertEqual((w, h), (32, 32))
        inner = ico[off: off + size]
        self.assertEqual(png_size(inner), (32, 32))

    def test_K1339_ICON_003_share_images_and_alt(self) -> None:
        """共有の 2 枚が同じ絵・alt の字が決めたとおり"""
        self.assertEqual((APP / "opengraph-image.png").read_bytes(), (APP / "twitter-image.png").read_bytes())
        for n in ("opengraph-image.alt.txt", "twitter-image.alt.txt"):
            self.assertEqual((APP / n).read_text(encoding="utf-8").strip(), ALT, n)

    def test_K1339_ICON_004_generator_reads_kit_writes_outputs_offline(self) -> None:
        """作り手は kit の 3 枚を読み、7 つの名前に書く。ネットを読まない"""
        s = GEN.read_text(encoding="utf-8")
        for n in ("favicon.svg", "app-icon.svg", "eyecatch-1200x630.svg"):
            self.assertIn(n, s)
        for n in OUTS:
            self.assertIn(n, s, n)
        self.assertNotIn("http://", s)
        self.assertNotIn("https://", s)

    def test_K1339_ICON_005_layout_uses_file_conventions(self) -> None:
        """layout.tsx は twitter の札だけを足し、icons・openGraph の画像の道を手で書かない"""
        s = (APP / "layout.tsx").read_text(encoding="utf-8")
        self.assertIn("summary_large_image", s)
        self.assertNotIn("icons:", s)
        self.assertNotIn("openGraph:", s)

    def test_K1339_ICON_007_png_sources_match_current_svgs(self) -> None:
        """控えの元の SVG の名前と sha256 が、今の kit のファイルと同じ（SVG を直して作り手を流し忘れると赤）"""
        src = json.loads((ROOT / "04_design" / "logo" / "png-sources.json").read_text(encoding="utf-8"))
        want = {"favicon.ico": "favicon.svg", "apple-icon.png": "app-icon.svg",
                "opengraph-image.png": "eyecatch-1200x630.svg", "twitter-image.png": "eyecatch-1200x630.svg"}
        for out, frm in want.items():
            self.assertIn(out, src)
            self.assertEqual(src[out]["from"], frm, out)
            self.assertEqual(src[out]["sha256"], hashlib.sha256((KIT / frm).read_bytes()).hexdigest(), out)

    def test_K1339_ICON_006_ci_wiring(self) -> None:
        """G65 の置き場に 1 行"""
        g = ROOT / "scripts" / "ci" / "g65.d" / "K-1339.txt"
        self.assertEqual(g.read_text(encoding="utf-8").strip().splitlines(), ["python3 scripts/ci/k1339_icons_test.py"])


if __name__ == "__main__":
    unittest.main()
