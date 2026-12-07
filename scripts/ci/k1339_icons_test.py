#!/usr/bin/env python3
"""K-1339「ファビコン・アプリのアイコン・共有画像を画面の頭に付ける」の自己試験（画像のファイルの頭・作り手の控え・作り手の動き）。

行 ID（K1339-ICON-…）は 11_tickets/K-1339.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。

画像（apps/web/app の 7 つと控え png-sources.json）は生成物：作り手 04_design/logo/gen_png.mjs を目録 scripts/ci/generated.json に
載せ、段の枝で 1 回だけ（段の全部の CI の前の作り直し・catch_up.regen）作る。葉は画像を持たない。
"""
from __future__ import annotations

import hashlib
import json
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
APP = ROOT / "apps" / "web" / "app"
KIT = ROOT / "04_design" / "logo" / "kit"
GEN = ROOT / "04_design" / "logo" / "gen_png.mjs"
SOURCES = ROOT / "04_design" / "logo" / "png-sources.json"
ALT = "Kaname ── 会社の要を、ひとつに"
PNG_SIG = b"\x89PNG\r\n\x1a\n"
NAVY = (0x22, 0x34, 0x5C)
# 作り手が書く物（apps/web/app の 7 つ）と、その元（None は作り手の中の定まった字）
OUTS = {
    "icon.svg": "favicon.svg",
    "favicon.ico": "favicon.svg",
    "apple-icon.png": "app-icon-square.svg",
    "opengraph-image.png": "eyecatch-1200x630.svg",
    "twitter-image.png": "eyecatch-1200x630.svg",
    "opengraph-image.alt.txt": None,
    "twitter-image.alt.txt": None,
}
GENERATED = [f"apps/web/app/{n}" for n in OUTS] + ["04_design/logo/png-sources.json"]
STALE_MSG = "Chromium が見つからない"


def png_size(b: bytes) -> tuple[int, int]:
    if not b.startswith(PNG_SIG) or b[12:16] != b"IHDR":
        raise AssertionError("PNG でない")
    return struct.unpack(">II", b[16:24])


def png_pixels(b: bytes) -> tuple[int, int, int, list[bytes]]:
    """8 ビット・飛び越しなしの PNG（色の型 2 か 6）を行ごとの画素のバイトに開く。(幅, 高さ, 1 画素のバイト数, 行)"""
    w, h = png_size(b)
    depth, ctype, _c, _f, interlace = b[24], b[25], b[26], b[27], b[28]
    if depth != 8 or ctype not in (2, 6) or interlace != 0:
        raise AssertionError(f"開けない PNG の形（深さ {depth}・色の型 {ctype}・飛び越し {interlace}）")
    bpp = 3 if ctype == 2 else 4
    data, i = b"", 8
    while i < len(b):
        n = struct.unpack(">I", b[i:i + 4])[0]
        kind = b[i + 4:i + 8]
        if kind == b"IDAT":
            data += b[i + 8:i + 8 + n]
        i += 12 + n
    raw = zlib.decompress(data)
    stride = w * bpp
    rows: list[bytes] = []
    prev = bytes(stride)
    for y in range(h):
        f = raw[y * (stride + 1)]
        line = bytearray(raw[y * (stride + 1) + 1:(y + 1) * (stride + 1)])
        for x in range(stride):
            a = line[x - bpp] if x >= bpp else 0
            up = prev[x]
            c = prev[x - bpp] if x >= bpp else 0
            if f == 1:
                line[x] = (line[x] + a) & 0xFF
            elif f == 2:
                line[x] = (line[x] + up) & 0xFF
            elif f == 3:
                line[x] = (line[x] + (a + up) // 2) & 0xFF
            elif f == 4:
                p = a + up - c
                pa, pb, pc = abs(p - a), abs(p - up), abs(p - c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else up if pb <= pc else c)) & 0xFF
        rows.append(bytes(line))
        prev = bytes(line)
    return w, h, bpp, rows


def sha(p: pathlib.Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def sandbox(tmp: pathlib.Path) -> dict[str, pathlib.Path]:
    """作り手を一時の置き場で流すための写し（kit・出す所・控え）"""
    kit, out = tmp / "kit", tmp / "out"
    shutil.copytree(KIT, kit)
    out.mkdir()
    for n in OUTS:
        shutil.copy2(APP / n, out / n)
    src = tmp / "png-sources.json"
    shutil.copy2(SOURCES, src)
    return {"kit": kit, "out": out, "sources": src}


def run_gen(box: dict[str, pathlib.Path], env_extra: dict[str, str] | None = None) -> subprocess.CompletedProcess:
    cmd = ["node", str(GEN), "--kit", str(box["kit"]), "--out", str(box["out"]), "--sources", str(box["sources"])]
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=180,
                          env={**os.environ, **(env_extra or {})})


def snapshot(box: dict[str, pathlib.Path]) -> dict[str, tuple[bytes, int]]:
    files = [box["out"] / n for n in OUTS] + [box["sources"]]
    return {str(p): (p.read_bytes(), p.stat().st_mtime_ns) for p in files}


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
        """共有の 2 枚が同じ絵・alt の字が決めたとおりで改行も空白も無い（Next.js は .alt.txt をそのまま og:image:alt に入れる）"""
        self.assertEqual((APP / "opengraph-image.png").read_bytes(), (APP / "twitter-image.png").read_bytes())
        for n in ("opengraph-image.alt.txt", "twitter-image.alt.txt"):
            self.assertEqual((APP / n).read_bytes(), ALT.encode("utf-8"), n)

    def test_K1339_ICON_004_generator_reads_kit_writes_outputs_offline(self) -> None:
        """作り手は kit の 3 枚（favicon・角の無い app-icon-square・eyecatch）を読み、7 つの名前と控えに書く。ネットを読まない"""
        s = GEN.read_text(encoding="utf-8")
        for n in ("favicon.svg", "app-icon-square.svg", "eyecatch-1200x630.svg", "png-sources.json"):
            self.assertIn(n, s)
        for n in OUTS:
            self.assertIn(n, s, n)
        self.assertNotRegex(s, r"[\"'`]app-icon\.svg[\"'`]", "角の丸い app-icon.svg を読まない（answer=78bb3b61b298・PM の決め）")
        self.assertNotIn("http://", s)
        self.assertNotIn("https://", s)

    def test_K1339_ICON_005_layout_uses_file_conventions(self) -> None:
        """layout.tsx は twitter の札だけを足し、icons・openGraph の画像の道を手で書かない"""
        s = (APP / "layout.tsx").read_text(encoding="utf-8")
        self.assertIn("summary_large_image", s)
        self.assertNotIn("icons:", s)
        self.assertNotIn("openGraph:", s)

    def test_K1339_ICON_006_ci_wiring(self) -> None:
        """G65 の置き場に 1 行"""
        g = ROOT / "scripts" / "ci" / "g65.d" / "K-1339.txt"
        self.assertEqual(g.read_text(encoding="utf-8").strip().splitlines(), ["python3 scripts/ci/k1339_icons_test.py"])

    def test_K1339_ICON_007_sources_match_current_files(self) -> None:
        """控えの作り手・元・出来上がりの sha256 が今のファイルと同じ（SVG を直して作り直さずに CI に出すと赤）"""
        src = json.loads(SOURCES.read_text(encoding="utf-8"))
        self.assertEqual(src.get("gen"), sha(GEN), "控えの作り手の sha256 が今の gen_png.mjs と違う")
        outs = src.get("outputs")
        self.assertIsInstance(outs, dict)
        self.assertEqual(sorted(outs), sorted(OUTS))
        for name, frm in OUTS.items():
            ent = outs[name]
            self.assertEqual(ent.get("from"), frm, name)
            if frm is not None:
                self.assertEqual(ent.get("src"), sha(KIT / frm), f"{name} の元 {frm} が控えと違う")
            self.assertEqual(ent.get("out"), sha(APP / name), f"{name} が控えと違う（手で直した・作り直していない）")

    def test_K1339_ICON_008_registered_as_generated(self) -> None:
        """作り手は目録に載り、出来上がりは生成物（changes_ignore・中身が同じ回は書かない）で、この葉の持ち物でない"""
        cat = json.loads((ROOT / "scripts" / "ci" / "generated.json").read_text(encoding="utf-8"))
        gens = [g for g in cat["generators"] if g.get("run") == "node 04_design/logo/gen_png.mjs"]
        self.assertEqual(len(gens), 1, "目録に gen_png.mjs の作り手が 1 つ")
        self.assertEqual(sorted(gens[0]["outputs"]), sorted(GENERATED))
        lazy = {n["path"]: n.get("reason", "") for n in cat.get("not_always_written", [])}
        for p in GENERATED:
            self.assertTrue(lazy.get(p, "").strip(), f"not_always_written に {p} と訳")
        cfg = (ROOT / "ticket-flow.yaml").read_text(encoding="utf-8")
        ign = set(re.findall(r'^\s+-\s+"([^"]+)"', cfg.split("changes_ignore:", 1)[1].split("\n\n", 1)[0], re.M))
        for p in GENERATED:
            self.assertIn(p, ign, f"ticket-flow.yaml の changes_ignore に {p}")
        head = (ROOT / "11_tickets" / "K-1339.md").read_text(encoding="utf-8").split("\n---", 1)[0]
        changes = re.search(r"^changes:\s*\[(.*)\]\s*$", head, re.M)
        self.assertIsNotNone(changes)
        mine = {c.strip() for c in changes.group(1).split(",")}
        self.assertFalse(mine & set(GENERATED), "生成物を changes: に書かない（段の枝で 1 回作る）")

    def test_K1339_ICON_009_no_write_when_sources_match(self) -> None:
        """控えが今の元と出来上がりと合うとき、作り手は何も書かず、Chromium を読まずに 0 で終わる"""
        with tempfile.TemporaryDirectory() as t:
            box = sandbox(pathlib.Path(t))
            before = snapshot(box)
            empty = pathlib.Path(t) / "no-playwright"
            empty.mkdir()
            r = run_gen(box, {"KANAME_PLAYWRIGHT_FROM": str(empty)})
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertIn("変わっていない", r.stdout)
            self.assertEqual(snapshot(box), before, "書いていないはずのファイルの中身か更新の時刻が変わった")

    def test_K1339_ICON_010_regenerates_when_source_changed(self) -> None:
        """控えの元の sha256 が今と違う（ロゴを直した）とき、作り手は全部を作り直し、控えを今の元に合わせる"""
        with tempfile.TemporaryDirectory() as t:
            box = sandbox(pathlib.Path(t))
            src = json.loads(box["sources"].read_text(encoding="utf-8"))
            src["outputs"]["apple-icon.png"]["src"] = "0" * 64
            box["sources"].write_text(json.dumps(src), encoding="utf-8")
            (box["out"] / "opengraph-image.png").write_bytes(b"not a png")   # 1 つでも違えば 7 つ全部を作り直す
            r = run_gen(box)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            now = json.loads(box["sources"].read_text(encoding="utf-8"))
            self.assertEqual(now["outputs"]["apple-icon.png"]["src"], sha(box["kit"] / "app-icon-square.svg"))
            for name in OUTS:
                self.assertEqual(now["outputs"][name]["out"], sha(box["out"] / name), name)
            self.assertEqual(png_size((box["out"] / "apple-icon.png").read_bytes()), (180, 180))
            self.assertEqual(png_size((box["out"] / "opengraph-image.png").read_bytes()), (1200, 630))
            self.assertEqual((box["out"] / "opengraph-image.png").read_bytes(), (box["out"] / "twitter-image.png").read_bytes())

    def test_K1339_ICON_011_fails_without_chromium_when_stale(self) -> None:
        """作り直しが要るのに Chromium（@playwright/test）が見つからないとき、1 で止まり、何も書かない"""
        with tempfile.TemporaryDirectory() as t:
            box = sandbox(pathlib.Path(t))
            src = json.loads(box["sources"].read_text(encoding="utf-8"))
            src["gen"] = "0" * 64
            box["sources"].write_text(json.dumps(src), encoding="utf-8")
            before = {k: v[0] for k, v in snapshot(box).items()}
            empty = pathlib.Path(t) / "no-playwright"
            empty.mkdir()
            r = run_gen(box, {"KANAME_PLAYWRIGHT_FROM": str(empty)})
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn(STALE_MSG, r.stderr)
            self.assertIn("pnpm install", r.stderr)
            self.assertEqual({k: v[0] for k, v in snapshot(box).items()}, before, "止まったのにファイルを書いた")

    def test_K1339_ICON_013_desk_worktree_without_node_modules_reads_main_checkout(self) -> None:
        """段の作り直しと同じ形（node_modules の無い一時の作業場所・環境変数なし）で控えが古いと、主の作業場所の Chromium を読んで 7 つを書く"""
        with tempfile.TemporaryDirectory() as t:
            wt = pathlib.Path(t) / "desk"
            subprocess.run(["git", "worktree", "add", "-q", "--detach", str(wt), "HEAD"], cwd=ROOT, check=True, capture_output=True)
            try:
                self.assertFalse((wt / "apps" / "web" / "node_modules").exists(), "一時の作業場所に node_modules が在る")
                src_p = wt / "04_design" / "logo" / "png-sources.json"
                src = json.loads(src_p.read_text(encoding="utf-8"))
                src["gen"] = "0" * 64
                src_p.write_text(json.dumps(src), encoding="utf-8")
                env = {k: v for k, v in os.environ.items() if k != "KANAME_PLAYWRIGHT_FROM"}
                r = subprocess.run(["node", str(wt / "04_design" / "logo" / "gen_png.mjs")], cwd=wt, capture_output=True, text=True,
                                   encoding="utf-8", timeout=180, env=env)
                self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
                now = json.loads(src_p.read_text(encoding="utf-8"))
                self.assertEqual(now["gen"], sha(wt / "04_design" / "logo" / "gen_png.mjs"))
                for name in OUTS:
                    self.assertEqual(now["outputs"][name]["out"], sha(wt / "apps" / "web" / "app" / name), name)
            finally:
                subprocess.run(["git", "worktree", "remove", "--force", str(wt)], cwd=ROOT, capture_output=True)

    def test_K1339_ICON_012_apple_icon_square_opaque_navy(self) -> None:
        """apple-icon.png は角の無い不透明な紺の地（4 隅の画素が不透明で #22345C・answer=78bb3b61b298・iOS が角を丸める）"""
        w, h, bpp, rows = png_pixels((APP / "apple-icon.png").read_bytes())
        for x, y in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
            px = rows[y][x * bpp:(x + 1) * bpp]
            if bpp == 4:
                self.assertEqual(px[3], 255, f"隅 ({x},{y}) が透明")
            for got, want in zip(px[:3], NAVY):
                self.assertLessEqual(abs(got - want), 3, f"隅 ({x},{y}) の色 {px[:3].hex()} が紺 #22345C でない")


if __name__ == "__main__":
    unittest.main()
