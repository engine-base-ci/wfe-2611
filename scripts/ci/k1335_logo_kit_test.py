#!/usr/bin/env python3
"""K-1335「ロゴ一式を版に入れ、字を線に起こし、ミントと部品の決まりを正本に足す」の自己試験（作り手を一時の置き場で流し、字を読む）。

行 ID（K1335-KIT-…）は 11_tickets/K-1335.md の表のマスに 1 対 1 で結ぶ。
テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
"""
from __future__ import annotations

import base64
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
LOGO = ROOT / "04_design" / "logo"
KIT = LOGO / "kit"
GEN = LOGO / "gen_kit.py"
SHAPES = ROOT / "apps" / "web" / "components" / "k" / "brand-shapes.generated.ts"
WELCOME_CSS = ROOT / "apps" / "web" / "styles" / "brand-welcome.generated.css"
DESIGN = ROOT / "04_design" / "DESIGN-kaname.md"
TOKENS = ROOT / "apps" / "web" / "styles" / "k-tokens.css"
GATE_CFG = ROOT / "design-gate.json"
LOCK = ROOT / "pnpm-lock.yaml"
REQ = ROOT / "scripts" / "ci" / "requirements-ci.txt"
G65 = ROOT / "scripts" / "ci" / "g65.d" / "K-1335.txt"

SVGS = [
    "symbol.svg", "symbol-reverse.svg", "symbol-mono-black.svg", "symbol-mono-white.svg", "favicon.svg",
    "app-icon.svg", "app-icon-square.svg", "app-icon-light.svg", "lockup-horizontal.svg", "lockup-horizontal-reverse.svg",
    "lockup-vertical.svg", "eyecatch-1200x630.svg", "welcome-animation.svg", "loading.svg",
]
PAGES = ["index.html", "kaname-logo-kit.html"]
WORDED = ["lockup-horizontal.svg", "lockup-horizontal-reverse.svg", "lockup-vertical.svg",
          "welcome-animation.svg", "eyecatch-1200x630.svg"]
MINT = "#3CC8A8"


def run_gen(kit: pathlib.Path, shapes: pathlib.Path, env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
    e = {**os.environ, **(env or {})}
    return subprocess.run([sys.executable, str(GEN), "--kit", str(kit), "--shapes", str(shapes),
                           "--welcome-css", str(shapes.with_name("brand-welcome.generated.css"))],
                          cwd=ROOT, capture_output=True, text=True, timeout=300, env=e)


def front(md: str) -> str:
    parts = re.split(r"^---$", md, flags=re.M)
    return parts[1] if len(parts) > 1 else ""


def block(text: str, key: str, indent: int) -> str:
    """YAML の `key:` の下の段（同じ深さの次の鍵まで）を字で切り出す"""
    m = re.search(rf"^{' ' * indent}{re.escape(key)}:\s*$", text, flags=re.M)
    if not m:
        return ""
    rest = text[m.end():]
    end = re.search(rf"^{' ' * indent}[A-Za-z0-9_-]+:", rest, flags=re.M)
    return rest[: end.start()] if end else rest


class LogoKitTest(unittest.TestCase):
    def test_K1335_KIT_001_no_text_elements_words_are_paths(self) -> None:
        """kit の SVG に <text> が無い。名前入りの 5 枚は名前の path、共有画像は一言の path も持つ"""
        for n in SVGS:
            s = (KIT / n).read_text(encoding="utf-8")
            self.assertNotIn("<text", s, n)
        for n in WORDED:
            s = (KIT / n).read_text(encoding="utf-8")
            self.assertRegex(s, r'<path[^>]*data-part="word"', n)
        eye = (KIT / "eyecatch-1200x630.svg").read_text(encoding="utf-8")
        self.assertRegex(eye, r'<path[^>]*data-part="tagline"')

    def test_K1335_KIT_002_generator_reproduces_every_output(self) -> None:
        """作り手を一時の置き場で流すと、kit の 14 枚・頁 2 枚・画面が読む形 2 つが版の物とバイトで同じ"""
        with tempfile.TemporaryDirectory() as d:
            kit = pathlib.Path(d) / "kit"
            kit.mkdir()
            shapes = pathlib.Path(d) / "brand-shapes.generated.ts"
            r = run_gen(kit, shapes)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            for n in SVGS + PAGES:
                self.assertTrue((kit / n).is_file(), f"作り手が {n} を書かない")
                self.assertEqual((kit / n).read_bytes(), (KIT / n).read_bytes(), f"{n} が版の物と違う")
            self.assertEqual(shapes.read_bytes(), SHAPES.read_bytes(), "brand-shapes.generated.ts が版の物と違う")
            wcss = shapes.with_name("brand-welcome.generated.css")
            self.assertEqual(wcss.read_bytes(), WELCOME_CSS.read_bytes(), "brand-welcome.generated.css が版の物と違う")

    def test_K1335_KIT_003_font_comes_from_locked_package_not_network(self) -> None:
        """作り手にネットを読む呼び出しが無い（名前空間と頁の書体の住所の字は数えない）。読む版は pnpm-lock.yaml と同じ"""
        src = "\n".join((LOGO / f).read_text(encoding="utf-8") for f in ("gen_kit.py", "gen_loading.py", "roll.py"))
        bad = re.compile(r"\bimport\s+(urllib|requests|socket|http\.client)\b|\bfrom\s+(urllib|requests|socket|http)\b|\burlopen\s*\(|"
                         r"""["'](curl|wget)["']|\b(curl|wget)\s+-""")
        hit = bad.search(src)
        self.assertIsNone(hit, hit.group(0) if hit else "")
        self.assertIn("5.3.1", src)
        self.assertIn("'@fontsource-variable/noto-sans-jp@5.3.1'", LOCK.read_text(encoding="utf-8"))

    def test_K1335_KIT_004_missing_font_stops_without_writing(self) -> None:
        """書体の置き場が空なら、終わりの値 1・「書体が見つからない」「pnpm install」・何も書かない"""
        with tempfile.TemporaryDirectory() as d:
            empty = pathlib.Path(d) / "fonts"
            empty.mkdir()
            kit = pathlib.Path(d) / "kit"
            kit.mkdir()
            shapes = pathlib.Path(d) / "shapes.ts"
            r = run_gen(kit, shapes, {"KANAME_LOGO_FONT_DIR": str(empty)})
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn("書体が見つからない", r.stderr)
            self.assertIn("pnpm install", r.stderr)
            self.assertEqual(list(kit.iterdir()), [])
            self.assertFalse(shapes.exists())
            self.assertFalse(shapes.with_name("brand-welcome.generated.css").exists())

    def test_K1335_KIT_011_wrong_font_version_stops_without_writing(self) -> None:
        """書体の部品の版が 5.3.1 でなければ、終わりの値 1・「書体が見つからない」と両方の版の字・何も書かない"""
        real = ROOT / "apps" / "web" / "node_modules" / "@fontsource-variable" / "noto-sans-jp" / "files"
        files = sorted(real.glob("*.woff2"))
        self.assertTrue(files, "書体の部品が無い（pnpm install）")
        with tempfile.TemporaryDirectory() as d:
            pkg = pathlib.Path(d) / "noto-sans-jp"
            (pkg / "files").mkdir(parents=True)
            (pkg / "package.json").write_text('{"name": "@fontsource-variable/noto-sans-jp", "version": "5.0.0"}', encoding="utf-8")
            for f in files:
                (pkg / "files" / f.name).write_bytes(f.read_bytes())
            kit = pathlib.Path(d) / "kit"
            kit.mkdir()
            shapes = pathlib.Path(d) / "shapes.ts"
            r = run_gen(kit, shapes, {"KANAME_LOGO_FONT_DIR": str(pkg / "files")})
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertIn("書体が見つからない", r.stderr)
            self.assertIn("5.0.0", r.stderr)
            self.assertIn("5.3.1", r.stderr)
            self.assertEqual(list(kit.iterdir()), [])
            self.assertFalse(shapes.exists())

    def test_K1335_KIT_005_one_page_kit_embeds_outlined_images(self) -> None:
        """1 枚で見る頁は画像を全部 data: で埋め込み、埋め込んだ SVG にも <text> が無い。「字は仮に Inter」が無い"""
        html = (KIT / "kaname-logo-kit.html").read_text(encoding="utf-8")
        srcs = re.findall(r'<img[^>]*\ssrc="([^"]*)"', html)
        self.assertGreaterEqual(len(srcs), len(SVGS) - 1)
        for s in srcs:
            self.assertTrue(s.startswith("data:image/svg+xml;base64,"), s[:60])
            svg = base64.b64decode(s.split(",", 1)[1]).decode("utf-8")
            self.assertNotIn("<text", svg)
        self.assertNotIn("仮に Inter", html)
        self.assertNotIn("仮に Inter", (KIT / "index.html").read_text(encoding="utf-8"))

    def test_K1335_KIT_006_mint_in_design_and_tokens_both_themes(self) -> None:
        """正本の colors と dark の colors に brand-mint、k-tokens.css の明と暗に --k-brand-mint。状態とデータの表に無い"""
        fm = front(DESIGN.read_text(encoding="utf-8"))
        colors = block(fm, "colors", 0)
        self.assertRegex(colors, rf'^\s+brand-mint:\s*"{MINT}"', "colors に brand-mint が無い")
        dark = block(fm, "dark", 0)
        self.assertRegex(block(dark, "colors", 2), rf'^\s+brand-mint:\s*"{MINT}"', "dark.colors に brand-mint が無い")
        for k in ("state", "data"):
            self.assertNotIn(MINT[1:].upper(), block(fm, k, 0).upper(), k)
        css = TOKENS.read_text(encoding="utf-8")
        hits = re.findall(rf"--k-brand-mint:\s*{MINT}", css, flags=re.I)
        self.assertGreaterEqual(len(hits), 2, "明と暗の両方に --k-brand-mint が要る")

    def test_K1335_KIT_007_shapes_module_has_no_colors(self) -> None:
        """画面が読む形は手で直さない印を持ち、色の値を持たない。石 3 つと名前の線を持つ"""
        ts = SHAPES.read_text(encoding="utf-8")
        self.assertIn("手で直さない", "\n".join(ts.splitlines()[:3]))
        self.assertIn("gen_kit.py", ts[:300])
        self.assertIsNone(re.search(r"#[0-9A-Fa-f]{3,8}\b", ts), "色の値が在る")
        self.assertRegex(ts, r"export const STONES\b")
        self.assertEqual(len(re.findall(r"\bcx:\s*[\d.]+", ts.split("export const STONES", 1)[1].split("];", 1)[0])), 3)
        css = WELCOME_CSS.read_text(encoding="utf-8")
        self.assertIn("手で直さない", "\n".join(css.splitlines()[:3]))
        self.assertIsNone(re.search(r"#[0-9A-Fa-f]{3,8}\b", css), "動きの CSS に色の値が在る")
        for name in ("k-brand-welcome-roll", "k-brand-welcome-drop-mid", "k-brand-welcome-drop-top", "k-brand-welcome-word"):
            self.assertRegex(css, rf"@keyframes {name}\b")
        m = re.search(r"export const WORD\b[\s\S]*?\bd:\s*\"([^\"]+)\"", ts)
        self.assertTrue(m and len(m.group(1)) > 20, "WORD.d が空")

    def test_K1335_KIT_008_components_rules_and_gate_selectors(self) -> None:
        """正本の components に brand-logo・brand-loading・brand-welcome（出す所か出す時の字つき）。loading はボタンの中に出さない。対応は design-gate.json"""
        import json
        fm = front(DESIGN.read_text(encoding="utf-8"))
        comps = block(fm, "components", 0)
        for name in ("brand-logo", "brand-loading", "brand-welcome"):
            b = block(comps, name, 2)
            self.assertTrue(b.strip(), f"components に {name} が無い")
            line = re.search(rf"^  {name}:.*$", comps, flags=re.M).group(0)
            self.assertTrue(re.search(r"出す(所|時)", line + b), f"{name} に出す所・出す時が無い")
        load = re.search(r"^  brand-loading:.*$", comps, flags=re.M).group(0) + block(comps, "brand-loading", 2)
        self.assertIn("ボタンの中", load)
        sel = json.loads(GATE_CFG.read_text(encoding="utf-8"))["component_selectors"]
        want = {"brand-logo": ".k-brand-logo", "brand-loading": ".k-brand-loading", "brand-welcome": ".k-brand-welcome"}
        for k, v in want.items():
            got = sel.get(k)
            got = got.get("selector") if isinstance(got, dict) else got
            self.assertEqual(got, v, k)

    def test_K1335_KIT_010_css_names_do_not_collide(self) -> None:
        """kit の SVG どうしで CSS のクラスと @keyframes の名前が重ならない。loading は kl-・welcome は kw-。ようこそは繰り返す"""
        owner: dict[str, str] = {}
        for n in SVGS:
            s = (KIT / n).read_text(encoding="utf-8")
            css = "".join(re.findall(r"<style>([\s\S]*?)</style>", s))
            names = set(re.findall(r"\.([A-Za-z_][\w-]*)", re.sub(r"\d+\.\d+|\.\d+", "", css)))
            names |= {"@" + k for k in re.findall(r"@keyframes\s+([\w-]+)", css)}
            for nm in names:
                self.assertNotIn(nm, owner, f"{nm} が {owner.get(nm)} と {n} の両方に在る")
                owner[nm] = n
            if n == "loading.svg":
                self.assertTrue(names and all(x.lstrip("@").startswith("kl-") for x in names), names)
            if n == "welcome-animation.svg":
                self.assertTrue(names and all(x.lstrip("@").startswith("kw-") for x in names), names)
                self.assertIn("infinite", css)
        w = WELCOME_CSS.read_text(encoding="utf-8")
        keys = re.findall(r"@keyframes\s+([\w-]+)", w)
        self.assertTrue(keys and all(k.startswith("k-brand-welcome-") for k in keys), keys)
        self.assertIn("--k-brand-welcome-cycle", w)

    def test_K1335_KIT_012_app_icon_square_has_no_corners(self) -> None:
        """角の無いアプリのアイコン（iOS のホーム画面用・K-1339 が読む）：紺の地の 120 の正方形で角丸が無く、中は app-icon.svg と同じ"""
        sq = (KIT / "app-icon-square.svg").read_text(encoding="utf-8")
        rd = (KIT / "app-icon.svg").read_text(encoding="utf-8")
        self.assertIn('viewBox="0 0 120 120"', sq)
        rect = re.search(r"<rect\b[^>]*/>", sq)
        self.assertIsNotNone(rect, "地の rect が無い")
        r = rect.group(0)
        self.assertRegex(r, r'\bwidth="120"')
        self.assertRegex(r, r'\bheight="120"')
        self.assertRegex(r, r'(?i)\bfill="#22345C"')
        self.assertNotRegex(r, r"\br[xy]=", "角丸（rx・ry）が在る")
        self.assertNotRegex(r, r'\b[xy]="[1-9]', "地が全面でない")
        inner = lambda t: t.split("/>", 1)[1] if "<rect" in t.split("/>", 1)[0] else t  # noqa: E731
        self.assertEqual(inner(sq), inner(rd), "石の置き場が app-icon.svg と違う")

    def test_K1335_KIT_013_shapes_module_names_and_forms(self) -> None:
        """画面が読む形の名前と形（K-1336・K-1337・K-1338 が使う）：Stone は名前つき 5 つ・STONES は下・中・上・WORD は d・width・height・baseline・
        VIEWBOX は symbol と lockupHorizontal の viewBox の字・WELCOME は welcome-animation.svg と同じ置き場"""
        ts = SHAPES.read_text(encoding="utf-8")
        self.assertRegex(ts, r"export type Stone = \{\s*readonly cx: number;\s*readonly cy: number;\s*readonly rx: number;\s*readonly ry: number;\s*readonly rotate: number;?\s*\}")
        body = ts.split("export const STONES", 1)[1].split("];", 1)[0]
        stones = re.findall(r"\{\s*cx:\s*([-\d.]+),\s*cy:\s*([-\d.]+),\s*rx:\s*([-\d.]+),\s*ry:\s*([-\d.]+),\s*rotate:\s*([-\d.]+)\s*\}", body)
        self.assertEqual(len(stones), 3, "STONES は { cx, cy, rx, ry, rotate } の 3 つ")
        cys = [float(x[1]) for x in stones]
        self.assertEqual(cys, sorted(cys, reverse=True), "STONES は下・中・上の順（上がミント）")
        word = re.search(r"export const WORD = \{([\s\S]*?)\}\s*as const", ts)
        self.assertIsNotNone(word)
        keys = re.findall(r"^\s*(\w+):", word.group(1), flags=re.M)
        self.assertEqual(sorted(keys), ["baseline", "d", "height", "width"])
        num = {k: float(re.search(rf"\b{k}:\s*([\d.]+)", word.group(1)).group(1)) for k in ("width", "height", "baseline")}
        self.assertTrue(0 < num["baseline"] <= num["height"], "baseline は箱の上から基線までの長さ")
        vb = re.search(r"export const VIEWBOX = \{\s*symbol:\s*\"([^\"]+)\",\s*lockupHorizontal:\s*\"([^\"]+)\"\s*\}", ts)
        self.assertIsNotNone(vb, "VIEWBOX は { symbol, lockupHorizontal } の viewBox の字")
        for v in vb.groups():
            self.assertEqual(len(v.split()), 4, v)
        wel = re.search(r"export const WELCOME = \{\s*viewBox:\s*\"([^\"]+)\",\s*stones:\s*\"([^\"]+)\",\s*word:\s*\"([^\"]+)\"\s*\}", ts)
        self.assertIsNotNone(wel, "WELCOME は { viewBox, stones, word } の字")
        anim = (KIT / "welcome-animation.svg").read_text(encoding="utf-8")
        self.assertIn(f'viewBox="{wel.group(1)}"', anim)
        self.assertIn(f'transform="{wel.group(2)}"', anim)
        m = re.fullmatch(r"translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\)", wel.group(3))
        self.assertIsNotNone(m, "WELCOME.word は translate(x y) scale(s)")
        x, y, sc = (float(v) for v in m.groups())
        self.assertAlmostEqual(sc, 40 / 46, places=3)
        self.assertAlmostEqual(x + num["width"] * sc / 2, 110, delta=0.05, msg="名前の真ん中が x=110 でない")
        self.assertAlmostEqual(y + num["baseline"] * sc, 208, delta=0.05, msg="名前の基線が y=208 でない")
        d = re.search(r'export const WORD = \{[\s\S]*?\bd:\s*"([^"]+)"', ts).group(1)
        path = re.search(r'<g\b([^>]*)>\s*(<path\b[^>]*data-part="word"[^>]*/?>)', anim)
        self.assertIsNotNone(path, "welcome-animation.svg の名前の path が <g> の中に無い")
        self.assertIn(f'transform="{wel.group(3)}"', path.group(1), "ようこその名前の外の <g> が WELCOME.word で置かれていない")
        self.assertNotRegex(path.group(2), r"\stransform=", "名前の path に transform の属性が在る（動きの CSS が置き場を消す）")
        self.assertIn(f'd="{d}"', path.group(2), "ようこその名前の線が WORD.d でない")

    def test_K1335_KIT_014_token_names_for_parts(self) -> None:
        """部品が読むトークンの名前（K-1336・K-1337・K-1338）：k-tokens.css の --k-c-brand-* と、1 巡の長さ --k-brand-welcome-cycle が下絵どおり 7.6 秒"""
        css = TOKENS.read_text(encoding="utf-8")
        want = {"--k-c-brand-logo-height": "28px", "--k-c-brand-logo-gap": "10px", "--k-c-brand-loading-width": "24px",
                "--k-c-brand-loading-height": "24px", "--k-c-brand-welcome-height": "230px"}
        for k, v in want.items():
            self.assertRegex(css, rf"{re.escape(k)}:\s*{v};", k)
        w = WELCOME_CSS.read_text(encoding="utf-8")
        self.assertRegex(w, r":root\s*\{\s*--k-brand-welcome-cycle:\s*7\.6s;?\s*\}")

    def test_K1335_KIT_015_generated_check_and_prettier_ignore(self) -> None:
        """作り手の 2 つの出力は生成物の検査の checked_elsewhere に KIT-002 として載り（F3 にしない）、generators に無い。brand-shapes は整形の外"""
        import json
        cat = json.loads((ROOT / "scripts" / "ci" / "generated.json").read_text(encoding="utf-8"))
        two = {"apps/web/components/k/brand-shapes.generated.ts", "apps/web/styles/brand-welcome.generated.css"}
        hits = [c for c in cat.get("checked_elsewhere", []) if two & set(c.get("outputs", []))]
        self.assertEqual(len(hits), 1, "checked_elsewhere に 2 つを持つ項目がちょうど 1 つ")
        self.assertEqual(set(hits[0]["outputs"]), two)
        self.assertIn("K1335-KIT-002", hits[0].get("by", ""))
        outs = {o for g in cat["generators"] for o in g.get("outputs", [])}
        self.assertFalse(two & outs, "作り直しに fontTools が要るので generators に載せない")
        lines = [ln.strip() for ln in (ROOT / ".prettierignore").read_text(encoding="utf-8").splitlines()]
        self.assertIn("apps/web/components/k/brand-shapes.generated.ts", lines)

    def test_K1335_KIT_009_ci_wiring_and_pinned_parts(self) -> None:
        """G65 の置き場に 1 行。CI の部品に fonttools と brotli が版の固定で在る"""
        self.assertEqual(G65.read_text(encoding="utf-8").strip().splitlines(), ["python3 scripts/ci/k1335_logo_kit_test.py"])
        req = REQ.read_text(encoding="utf-8")
        self.assertRegex(req, r"(?mi)^fonttools==\d+\.\d+")
        self.assertRegex(req, r"(?mi)^brotli==\d+\.\d+")


if __name__ == "__main__":
    unittest.main()
