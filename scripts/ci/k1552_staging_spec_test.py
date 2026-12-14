#!/usr/bin/env python3
"""K-1552 の形の試験：staging の統合テスト K1151（使い始めの準備）と K1152（自分でやるチケット）が、本線の画面のコード（apps/web）に合っているか。
PC をつないだ印を、読み上げの「つながっています」（usable の無い前の答えだけ）でなく、一覧の行の state（live）と札（usable・K-1512）で見ること。
2 つの試験が選ぶ印（class・id・aria-labelledby・data-）と、比べる文（MSG）が、画面のコードか正本の目録に在ること（staging の回でしか流れない試験の
字と道が、画面を替えたチケットの CI で黙ってずれない）。行 ID は K1552-FM-NNN。staging にはつながない。チケットの CI（G65）で流れる"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
STAGING = ROOT / "apps" / "e2e" / "staging"
SPEC_SETUP = STAGING / "k1151-setup-pc-vault.spec.ts"
SPEC_OWN = STAGING / "k1152-own-ticket-talk.spec.ts"
SPECS = (SPEC_SETUP, SPEC_OWN)
WEB = ROOT / "apps" / "web"
PC = WEB / "features" / "F3" / "connect-pc"
CATALOG = ROOT / "packages" / "errors" / "src" / "catalog.ts"
TO_ITEMS = WEB / "features" / "F6" / "thread" / "to-items.ts"
G65 = ROOT / "scripts" / "ci" / "g65.d" / "K-1552.txt"
# 画面の字の置き場（下絵 (dev) と試験の置き場は外す：下絵だけに在る字で緑にしない・K1551 の「つながっています」の形）
WEB_DIRS = ("app", "components", "lib", "features")
# 文の部品を組み立てて出す 1 行（to-items.ts が「状態を 〈前〉 → 〈後〉 に変えた」を部品で組む）。字そのままでは在らないので、部品で照らす
COMPOSED = {
    "stageLine": ("状態を ", " に変えた"),
    "timeLine": ("実績を ", " に変えた"),
    "decisionLine": ('add: "決定を足した"',),
}


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code(path: pathlib.Path) -> str:
    """注釈（// の行と行末の // …・/* … */）を除いた中身。注釈に書いた説明の字で緑・赤にしない"""
    text = re.sub(r"/\*.*?\*/", "", read(path), flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines())


def titles(spec: pathlib.Path) -> list[str]:
    return re.findall(r'^test\(\s*"([^"]+)"', read(spec), flags=re.M)


def body_of(spec: pathlib.Path, row: str) -> str:
    name = next(t for t in titles(spec) if t.startswith(row + " "))
    return code(spec).split(f'test("{name}"', 1)[1].split("\ntest(", 1)[0]


def web_sources() -> list[pathlib.Path]:
    out = []
    for d in WEB_DIRS:
        for p in (WEB / d).rglob("*"):
            rel = p.relative_to(WEB).as_posix()
            if p.suffix not in (".ts", ".tsx") or "(dev)" in rel or re.search(r"\.(test|spec)\.tsx?$", rel) or "/tests/" in f"/{rel}":
                continue
            out.append(p)
    return out


_WEB_TEXT: str | None = None


def web_text() -> str:
    """画面のコードを 1 つの字に（下絵・試験を除く）。注釈は除く（説明に書いた字で在ると言わない）"""
    global _WEB_TEXT
    if _WEB_TEXT is None:
        _WEB_TEXT = "\n".join(code(p) for p in web_sources())
    return _WEB_TEXT


def selectors(spec_code: str) -> dict[str, set[str]]:
    """試験が選ぶ印：class（.k-…）・id（#…）・aria-labelledby の値・data- の名前"""
    return {
        "class": set(re.findall(r"(?<![\w-])\.(k-[a-z0-9-]+)", spec_code)),
        "id": set(re.findall(r"#([a-z][a-z0-9-]*)\b", spec_code)),
        "labelledby": set(re.findall(r'aria-labelledby="([^"]+)"', spec_code)),
        "data": set(re.findall(r"\[(data-[a-z0-9-]+)", spec_code)) | set(re.findall(r'toHaveAttribute\("(data-[a-z0-9-]+)"', spec_code)),
    }


def missing_selectors(spec_code: str, web: str) -> list[str]:
    out = []
    sel = selectors(spec_code)
    for c in sorted(sel["class"]):
        if not re.search(rf"(?<![\w-]){re.escape(c)}(?![\w-])", web):
            out.append(f".{c}")
    for i in sorted(sel["id"] | sel["labelledby"]):
        if not re.search(rf'id[=:]\s*["{{`]*\s*"?{re.escape(i)}"', web) and f'"{i}"' not in web:
            out.append(f"#{i}")
    for d in sorted(sel["data"]):
        if not re.search(rf"(?<![\w-]){re.escape(d)}(?![\w-])", web):
            out.append(f"[{d}]")
    return out


def msgs(spec_code: str) -> dict[str, str]:
    block = re.search(r"const MSG = \{(.*?)\} as const;", spec_code, flags=re.S)
    return dict(re.findall(r'(\w+):\s*"([^"]+)"', block.group(1))) if block else {}


def missing_texts(spec_code: str, web: str, catalog: str, to_items: str) -> list[str]:
    out = []
    for key, text in msgs(spec_code).items():
        if key in COMPOSED:
            if not all(part in to_items for part in COMPOSED[key]):
                out.append(f"{key}「{text}」（部品）")
            continue
        if f'"{text}"' in catalog or text in web:
            continue
        out.append(f"{key}「{text}」")
    return out


class StagingSpecsFollowScreens(unittest.TestCase):
    def test_K1552_FM_001_live_is_the_row_state_not_the_old_status(self) -> None:
        for spec in SPECS:
            text = code(spec)
            self.assertNotRegex(text, r"\bliveOn\b", f"{spec.name}：つながった印を読み上げの「つながっています」で見ない（usable の無い前の答えだけ）")
            self.assertNotIn("つながっています", text, f"{spec.name}：前の答えの字で待たない")
            self.assertIn("const PC_SEC = 'section[aria-labelledby=\"pc-list-title\"]';", text, f"{spec.name}：PC の行は「つないでいる PC」の区画の中で探す")
            self.assertRegex(text, r"const pcRow = \(page: Page, label: string\) => page\.locator\(`\$\{PC_SEC\} \.k-pc-row`, \{ hasText: label \}\);",
                             f"{spec.name}：行は PC の名前で 1 つに絞る")
            self.assertRegex(text, r'pcRow\(page, label\)\.locator\("\.k-pc-pill:not\(\.k-pc-pill-off\)"\)',
                             f"{spec.name}：札は「いつも使う」の押せない札を外して読む")
            self.assertRegex(text, r'toHaveAttribute\("data-state", "live", \{\s*timeout: LIMIT\.firstView,?\s*\}\)',
                             f"{spec.name}：最初の知らせから行の state が live になるのを 30 秒まで待つ")

    def test_K1552_FM_002_setup_order_without_the_loop(self) -> None:
        body = body_of(SPEC_SETUP, "K1151-STG-01")
        self.assertNotIn("startLoop(", body, "K1151 は PC の輪を回さない（1 往復の確かめに答えない）")
        order = [
            "pc.claim(await codeOnScreen(page))",
            "hasText: MSG.paired",
            "await pc.beat()",
            "name: MSG.trip",
            'toHaveAttribute("data-state", "done"',
            "toContainText(MSG.replied)",
            'toHaveAttribute("data-state", "now")',
            "await expect(connect, ",
            'page.goto("/setup/bridge")',
            'toHaveAttribute("data-state", "live"',
            "toHaveText(MSG.probing)",
        ]
        at = [body.find(x) for x in order]
        for x, i in zip(order, at):
            self.assertGreaterEqual(i, 0, f"K1151-STG-01 に {x} が在る")
        self.assertEqual(at, sorted(at), "引き取り → 小窓の 2 段目 → 知らせ → 小窓の 3 段目（1 つ目が済み・2 つ目がいま）→ 小窓は開いたまま → "
                                         "PC と使った量を開き直す → 行が live → 札「確かめています」、の順（小窓が開いている間は新しい行が一覧に並ばない）")
        self.assertRegex(body, r'const connect = page\.getByRole\("dialog", \{ name: "PC をつなぐ", exact: true \}\);',
                         "小窓は題「PC をつなぐ」で選ぶ")
        self.assertRegex(body, r'connect\.getByRole\("list", \{ name: MSG\.trip, exact: true \}\)\.getByRole\("listitem"\)',
                         "知らせの印は小窓の中の 3 段目の進み（1 往復の確かめ）で見る")
        self.assertRegex(body, r"await expect\(connect, [^\n]*\)\.toBeVisible\(\);", "確かめに答えない間は小窓が開いたまま（使えるにしか閉じない）")
        self.assertRegex(body, r"connect\.getByRole\(\"status\"\)\.filter\(\{ hasText: MSG\.paired \}\)", "2 段目の知らせは小窓の中の status")
        self.assertNotRegex(body.split('page.goto("/setup/bridge")', 1)[0], r"pcRow\(|pcPill\(",
                            "小窓が開いている間は一覧の行を見ない（新しい行は並ばない）")

    def test_K1552_FM_003_own_ticket_order_with_the_loop(self) -> None:
        body = body_of(SPEC_OWN, "K1152-STG-02")
        order = [
            "pc.claim(await codeOnScreen(page))",
            "pc.startLoop()",
            '"PC をつなぐ"',
            'toHaveAttribute("data-state", "live"',
            "toHaveText(MSG.usable",
            "createTicket(page, me",
            "clickAndAnswer(page, delegateBtn(page)",
        ]
        at = [body.find(x) for x in order]
        for x, i in zip(order, at):
            self.assertGreaterEqual(i, 0, f"K1152-STG-02 に {x} が在る")
        self.assertEqual(at, sorted(at), "引き取り → 輪 → 小窓が閉じる（使えるになった）→ 行が live → 札「使える」→ チケットを作る → 任せる、の順"
                                         "（行は小窓が閉じてから並ぶ・使えるになってから仕事を渡す）")
        self.assertRegex(body, r'page\.getByRole\("dialog", \{ name: "PC をつなぐ", exact: true \}\),\s*"[^"]+",\s*\)\.toHaveCount\(0, \{ timeout: LIMIT\.usable \}\);',
                         "使えるになったら小窓は自分で閉じる。1 往復の確かめは LIMIT.usable まで待つ")
        first_usable = body.find("timeout: LIMIT.usable")
        self.assertGreaterEqual(first_usable, 0, "LIMIT.usable の待ちが在る")
        self.assertLess(first_usable, body.find('toHaveAttribute("data-state", "live"'),
                        "行の live を見る前に LIMIT.usable まで待つ（行は ready で小窓が閉じて初めて並ぶ・30 秒で赤にしない）")
        self.assertRegex(body, r"toHaveText\(MSG\.usable, \{\s*timeout: LIMIT\.usable,?\s*\}\)", "札「使える」も LIMIT.usable まで待つ")
        self.assertRegex(code(SPEC_OWN), r"usable: 60_000", "1 往復の確かめの待ちは 60 秒（Bridge の確かめの上限 120 秒・口の 180 秒より短い）")
        self.assertNotIn("startLoop(", body_of(SPEC_OWN, "K1152-STG-01"), "1 本目は PC を使わない")

    def test_K1552_FM_004_pc_marks_match_the_screen_code(self) -> None:
        usable, cards, dialog, parts, hook, pc_page, steps = (read(PC / f) for f in
                                                              ("usable.ts", "pc-cards.tsx", "connect-dialog.tsx", "pc-row-parts.tsx",
                                                               "use-connect-pc.ts", "connect-pc.tsx", "verify-steps.tsx"))
        setup, own = msgs(code(SPEC_SETUP)), msgs(code(SPEC_OWN))
        self.assertIn(f'export const PAIRED_TEXT = "{setup["paired"]}";', usable, "小窓の 2 段目の字は usable.ts の PAIRED_TEXT")
        self.assertIn(f'checking: {{ tone: "progress", text: "{setup["probing"]}" }}', usable, "checking の札の字")
        self.assertIn(f'ready: {{ tone: "success", text: "{own["usable"]}" }}', usable, "ready の札の字")
        self.assertRegex(dialog, r'title="PC をつなぐ"', "つなぐ小窓の題")
        self.assertRegex(dialog, r'<RowNote tone="ok">\{PAIRED_TEXT\}</RowNote>', "2 段目はアプリがコードを受け取ると RowNote（ok）")
        self.assertRegex(parts, r'role=\{tone === "danger" \? "alert" : "status"\}', "RowNote の ok は status")
        self.assertIn('aria-labelledby="pc-list-title"', cards, "「つないでいる PC」の区画")
        self.assertRegex(cards, r'<li className="k-pc-row" data-state=\{d\.state\}', "行の state は data-state")
        self.assertRegex(cards, r'className="k-pc-pill" data-tone=\{p\.tone\}>\s*\{p\.text\}', "行の札は k-pc-pill に pillOf の字")
        self.assertIn('className="k-pc-pill k-pc-pill-off"', cards, "「いつも使う」の押せない札は k-pc-pill-off を持つ")
        self.assertRegex(hook, r'freshUsable === "ready"', "小窓が自分で閉じるのは新しい行が ready になったとき")
        self.assertRegex(hook, r'dialogOpen && where === "web"\s*\?\s*\(devices \?\? \[\]\)\.filter\(\(d\) => openIds\.current\.has\(d\.id\) \|\| usableOf\(d\) === null\)',
                         "小窓が開いている間は、後から出た行（usable の在る答え）を一覧に並べない（試験が一覧の行を小窓の後で見る訳）")
        self.assertIn("devices={s.listed}", pc_page, "一覧に並べるのは listed")
        self.assertIn("check={s.fresh ? stepsOf(s.fresh) : null}", pc_page, "小窓の 3 段目は新しい行の進み")
        self.assertIn('if (u === "checking") return o?.verify === "checking" || o?.verify === "ready" ? roundTrip(2) : roundTrip(1);', usable,
                      "verify を渡さない小窓では checking が roundTrip(1)（1 つ目が済み・2 つ目がいま）")
        self.assertRegex(usable, rf'const ROUND_TRIP = \["{re.escape(setup["replied"])}", ', "1 往復の 1 段目の字")
        self.assertIn(f'<VerifySteps label="{setup["trip"]}" steps={{check}} />', dialog, "小窓の 3 段目の進みの読み上げの名前")
        self.assertIn('<ol className="k-v105-steps" aria-label={label}>', steps, "進みは名前つきの list")
        self.assertIn("<li key={s.text} data-state={s.state}>", steps, "段の state は li の data-state")
        self.assertRegex(cards, r'u === "ready" \? `使えます：\$\{name\}` : !u && d\.state === "live" \? `つながっています：\$\{name\}`',
                         "読み上げの「つながっています」は usable の無い前の答えだけ（試験が待たない訳）")

    def test_K1552_FM_005_every_selector_and_text_exists_on_screen(self) -> None:
        web, catalog, to_items = web_text(), read(CATALOG), read(TO_ITEMS)
        for spec in SPECS:
            text = code(spec)
            self.assertGreaterEqual(sum(len(v) for v in selectors(text).values()), 8, f"{spec.name}：選ぶ印を読めている（空で緑にしない）")
            self.assertGreaterEqual(len(msgs(text)), 4, f"{spec.name}：MSG を読めている")
            self.assertEqual(missing_selectors(text, web), [], f"{spec.name}：選ぶ印が画面のコード（下絵・試験の外）に在る")
            self.assertEqual(missing_texts(text, web, catalog, to_items), [], f"{spec.name}：比べる文が画面のコードか目録に在る")

    def test_K1552_FM_006_guard_finds_drift(self) -> None:
        # 道具が見落とさない：下絵だけに在る字・無い class・無い id・無い data-・組み立ての部品が欠けた文を、どれも足りないと言う
        web = 'export const A = <li className="k-pc-row" data-state={s} id="pc-list-title">使える</li>;'
        fake = ('const PC_SEC = \'section[aria-labelledby="gone-title"]\';\n'
                'const x = page.locator(".k-pc-row .k-gone #nope [data-zz]");\n'
                'const MSG = {\n  a: "使える",\n  b: "つながっています",\n  stageLine: "が状態を 未着手 → 作業中 に変えた",\n} as const;\n')
        self.assertEqual(missing_selectors(fake, web), [".k-gone", "#gone-title", "#nope", "[data-zz]"], "無い印を全部出す")
        self.assertEqual(missing_texts(fake, web, "", "実績を "), ["b「つながっています」", "stageLine「が状態を 未着手 → 作業中 に変えた」（部品）"],
                         "無い文と部品の欠けた文を出す")
        mock_only = [p for p in (WEB / "app" / "(dev)").rglob("*.tsx") if "つながっています" in read(p)]
        self.assertTrue(mock_only, "下絵には「つながっています」の字が在る（下絵を読むと見落とす形の見本）")
        self.assertTrue(all("(dev)" in p.as_posix() for p in mock_only))
        self.assertFalse(any("(dev)" in p.as_posix() for p in web_sources()), "下絵の置き場は画面のコードに数えない")

    def test_K1552_FM_007_runs_in_g65(self) -> None:
        self.assertTrue(G65.is_file(), "G65 の置き場（g65.d/K-1552.txt）に命令が在る")
        lines = [ln.strip() for ln in read(G65).splitlines() if ln.strip()]
        self.assertEqual(lines, ["python3 scripts/ci/k1552_staging_spec_test.py"], "1 行 1 命令・この形の試験だけ")


if __name__ == "__main__":
    unittest.main(verbosity=2)
