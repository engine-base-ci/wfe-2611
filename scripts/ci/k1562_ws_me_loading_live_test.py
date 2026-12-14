#!/usr/bin/env python3
"""K-1562 の形の試験：画面の試験 k1405-ws-me-loading.spec.ts（K-1405）が、ほかの試験で閉じたログインに引きずられず、
口を止めたまま頁を替えない形か。行 ID は K1562-WT-NNN。ブラウザは使わない（spec の字を読むだけ）。チケットの CI（G65）で流れる。

揺れ（版の PR #133・回 49284475962・web split-77）：K1405-UI-017 の頁がログインの頁へ移され、会社名 .k-inv-ws-name が 15 秒見つからなかった。
持ち主のセッションは前の試験 K1405-UI-015（4 つの口を止めたまま 12 回頁を替える）の /audit の間に「端末が変わった」（device_changed）で閉じていた。
直しの形：持ち主を試験ごとに作る・止めた口は頁を替える前に放して棒が消えるのを待つ・比べる試験は外枠の口の 200 を待ってから見る"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
SPEC = ROOT / "apps" / "web" / "tests" / "k" / "k1405-ws-me-loading.spec.ts"
G65 = ROOT / "scripts" / "ci" / "g65.d" / "K-1562.txt"

NAV = re.compile(r"\b(?:openAt|openLive)\(|\bpage\.goto\(")
HOLD = re.compile(r"\.hold\(|\bholdMe\(|\bholdApi\(")


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code(text: str) -> str:
    """注釈（// の行と行末の // …・/* … */）を除いた中身。注釈に書いた説明の字で緑・赤にしない"""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines())


def test_ids(text: str) -> list[str]:
    return re.findall(r'test\("(K1405-UI-\d{3})', code(text))


def body_of(text: str, row: str) -> str:
    """試験 row の本体（次の test( か describe の終わりの手前まで）。無ければ空（呼ぶ側が赤にする）"""
    src = code(text)
    m = re.search(rf'test\("{re.escape(row)}[^"]*"', src)
    if not m:
        return ""
    rest = src[m.end():]
    end = re.search(r"\n  test\(|\n\}\);", rest)
    return rest[: end.start()] if end else rest


def fn_body(text: str, name: str) -> str:
    """一番外の関数 name の本体（次の一番外の宣言の手前まで）。無ければ空"""
    src = code(text)
    m = re.search(rf"^(?:export )?(?:async )?function {name}\(", src, flags=re.M)
    if not m:
        return ""
    rest = src[m.end():]
    nxt = re.search(r"^(?:export |async |function |const |let |test)", rest, flags=re.M)
    return rest[: nxt.start()] if nxt else rest


def loops(body: str) -> list[tuple[int, int]]:
    """for ( … ) { … } の本体の [始め, 終わり)（中括弧を数えて対を取る）"""
    spans: list[tuple[int, int]] = []
    for m in re.finditer(r"\bfor \(", body):
        depth, close = 1, -1
        for i in range(m.end(), len(body)):
            depth += {"(": 1, ")": -1}.get(body[i], 0)
            if depth == 0:
                close = i
                break
        after = re.match(r"\s*\{", body[close + 1 :]) if close >= 0 else None
        if not after:
            continue  # for (const go of open) go(); のような中括弧の無い輪は数えない
        open_at = close + 1 + after.end() - 1
        depth = 0
        for i in range(open_at, len(body)):
            if body[i] == "{":
                depth += 1
            elif body[i] == "}":
                depth -= 1
                if depth == 0:
                    spans.append((open_at, i))
                    break
    return spans


def holds(body: str) -> list[tuple[int, str | None]]:
    """口を止めた所（位置・放す名前）。const X = … .hold( / holdMe( / holdApi( は X、配列 const X = [a.hold(…), …] は X、名前なしは None"""
    out: list[tuple[int, str | None]] = []
    for m in HOLD.finditer(body):
        line_start = body.rfind("\n", 0, m.start()) + 1
        head = body[line_start : m.start()]
        named = re.match(r"\s*const (\w+) = ", head)
        out.append((m.start(), named.group(1) if named else None))
    return out


def released_between(body: str, name: str | None, start: int, end: int) -> bool:
    """名前 name の止めを [start, end) の中で放したか（X()・X.release(…)・for (const g of X) g()）。名前なしは放せない"""
    if name is None:
        return False
    seg = body[start:end]
    n = re.escape(name)
    return bool(
        re.search(rf"(?<![\w.]){n}\((?!page)", seg)
        or re.search(rf"\b{n}\.release\(", seg)
        or re.search(rf"for \(const (\w+) of {n}\) \1\(\)", seg)
    )


def nav_while_held(body: str) -> list[int]:
    """頁を替える所のうち、前に止めた口を放さないまま来る所の位置（行の番号・1 から）。
    同じ並びの 2 つ目の移り・輪の中の移り（輪の外で止めて輪の中で放さない／輪の中で止めて輪の中で放さない＝次の回が止めたまま移る）を見る"""
    navs = [m.start() for m in NAV.finditer(body)]
    hs = holds(body)
    spans = loops(body)
    bad: set[int] = set()
    for pos, name in hs:
        later = [n for n in navs if n > pos]
        # 同じ並び：止めた後の 1 つ目の移りは止めた頁を開く移り。2 つ目より前に放していなければ赤
        if len(later) >= 2 and not released_between(body, name, pos, later[1]):
            bad.add(later[1])
        for a, b in spans:
            in_loop = [n for n in navs if a < n < b]
            if not in_loop:
                continue
            if pos < a and not released_between(body, name, a, b):
                bad.update(in_loop)  # 輪の外で止めた口を、輪が回るたびに止めたまま移る
            elif a < pos < b and not released_between(body, name, pos, b):
                bad.update(in_loop)  # 輪の中で止めて放さない：次の回の移りが止めたまま
    return sorted(body.count("\n", 0, p) + 1 for p in bad)


def in_order(body: str, steps: list[str]) -> list[str]:
    """steps を前から順に探し、順に見つからない手（無い・前の手より前にしか無い）を返す"""
    missing: list[str] = []
    at = 0
    for s in steps:
        i = body.find(s, at)
        if i < 0:
            missing.append(s)
        else:
            at = i + len(s)
    return missing


def spec_violations(text: str) -> list[str]:
    """spec の全部の試験で、止めたまま頁を替える試験の ID"""
    return [row for row in test_ids(text) if nav_while_held(body_of(text, row))]


OLD_015 = """
    const ops = await mockOps(page);
    ops.hold("audit");
    const mk = await mockApi(page);
    mk.hold("getMember");
    for (const path of ["/audit", "/members/1"]) {
      for (const width of [375, 1440]) {
        await openAt(page, owner.token, path, width);
        await expect(loadingBody(page)).toBeVisible();
      }
    }
"""
GOOD_015 = """
    const ops = await mockOps(page);
    for (const path of ["/audit"]) {
      for (const width of [375, 1440]) {
        const open = [ops.hold("audit"), ops.hold("me")];
        await openLive(page, path, width);
        await expect(loadingBody(page)).toBeVisible();
        for (const go of open) go();
        await expect(loadingBody(page)).toHaveCount(0);
      }
    }
"""
TWO_NAVS_HELD = """
    const release = mk.hold("audit");
    await openAt(page, owner.token, "/audit");
    await openAt(page, owner.token, "/settings/company");
    release();
"""
TWO_NAVS_RELEASED = """
    const release = mk.hold("audit");
    await openAt(page, owner.token, "/audit");
    release();
    await openAt(page, owner.token, "/settings/company");
"""
MOCK_THEN_APP = """
    await page.goto(MOCK("v104-pages-audit"));
    const release = mk.hold("audit");
    await openLive(page, "/audit");
"""
HOLD_ME_STATUS = """
    const nt = await holdApi(page, /notification-settings/);
    await openAt(page, owner.token, "/notifications");
    nt.release(503);
    await openAt(page, owner.token, "/account");
"""
UNNAMED_TWO_NAVS = """
    await holdApi(page, /notification-settings/);
    await openAt(page, owner.token, "/notifications");
    await openAt(page, owner.token, "/account");
"""


class SpecShape(unittest.TestCase):
    spec = ""

    @classmethod
    def setUpClass(cls) -> None:
        cls.spec = read(SPEC)

    def test_K1562_WT_001_owner_per_test(self) -> None:
        src = code(self.spec)
        self.assertRegex(src, r"test\.beforeEach\(async \(\) => \{\s*owner = await signupViaApi\(WS_NAME\);\s*\}\);",
                         "持ち主（会社とログイン）は試験ごとに作る")
        self.assertNotIn("test.beforeAll(", src, "1 本の印を全部の試験で使い回さない（閉じると後の試験が全部ログインの頁へ移る）")

    def test_K1562_WT_002_open_live_waits_shell_200(self) -> None:
        self.assertRegex(code(self.spec), r"const SHELL_RE = /\\/api\\/v1\\/shell\(\\\?\|\$\)/;", "外枠の口の道")
        body = fn_body(self.spec, "openLive")
        self.assertTrue(body, "手伝い openLive が無い")
        wait = body.find("page.waitForResponse(SHELL_RE, { timeout: 15_000 })")
        open_ = body.find("await openAt(page, owner.token, path, width);")
        status = body.find("expect((await shell).status(),")
        self.assertTrue(wait >= 0 and open_ >= 0 and status >= 0, "待つ・開く・状態の番号を見る の 3 つが在る")
        self.assertLess(wait, open_, "答えを待つ手は開く前に置く（開いた後に置くと速い答えを取り逃がす）")
        self.assertLess(open_, status, "開いた後に答えの番号を見る")
        self.assertRegex(body[status:], r"\)\.toBe\(200\);", "200 でなければ見る物を探さずに赤")

    def steps_red(self, row: str, steps: list[str], upto: int) -> list[str]:
        """試験 row の本体で steps の頭から upto 個が順に在るか（無い・順でない手を返す）。本体が読めなければ赤"""
        body = body_of(self.spec, row)
        self.assertTrue(body, f"{row} の本体が読めない")
        return in_order(body, steps[:upto])

    UI017 = [
        "await page.setViewportSize({ width: 1440, height: 900 });",
        'await page.goto(MOCK("v104-pages-audit"));',
        "const drawn = await auditShape(page);",
        'const release = mk.hold("audit");',
        'await openLive(page, "/audit");',
        "await expect(wsName(page)).toHaveText(WS_NAME);",
        "await expect(loadingBody(page)).toBeVisible();",
        "expect(await auditShape(page)).toEqual(drawn);",
        "release();",
        "await expect(page.locator(`${LOG} .k-f10w-entry`)).toHaveCount(MORE.length);",
        "await expect(loadingBody(page)).toHaveCount(0);",
    ]
    UI018 = [
        'await page.goto(MOCK("v104-pages-member"));',
        "const drawn = await memberShape(page);",
        'const release = mk.hold("getMember");',
        "await openLive(page, MEMBER_PATH);",
        "await expect(wsName(page)).toHaveText(WS_NAME);",
        "expect(await memberShape(page)).toEqual(drawn);",
        "release();",
        'await expect(page.locator(`${MEMBER} h1`)).toHaveText("鈴木 一郎");',
        "await expect(loadingBody(page)).toHaveCount(0);",
    ]
    UI015 = [
        'const open = [ops.hold("audit"), ops.hold("settings"), ops.hold("me"), mk.hold("getMember")];',
        "await openLive(page, path, width);",
        "await expect(page.locator(h1), at).toBeVisible();",
        "await expect(loadingBody(page), at).toBeVisible();",
        "expect(over, at).toBe(0);",
        "for (const go of open) go();",
        "await expect(loadingBody(page), `${at}：放した後は棒 0`).toHaveCount(0);",
    ]

    def test_K1562_WT_003_ui017_open(self) -> None:
        self.assertEqual(self.steps_red("K1405-UI-017", self.UI017, 5), [], "下絵の形を取った後に止めて openLive で開く")
        self.assertNotIn("openAt(", body_of(self.spec, "K1405-UI-017"), "UI-017 は openLive で開く（外枠の口の 200 を待つ）")

    def test_K1562_WT_004_ui017_compare(self) -> None:
        self.assertEqual(self.steps_red("K1405-UI-017", self.UI017, 8), [], "開いた後に会社名・棒・形の比べ（元の期待）")

    def test_K1562_WT_005_ui017_release(self) -> None:
        self.assertEqual(self.steps_red("K1405-UI-017", self.UI017, 11), [], "比べた後に放して行と棒 0 を待つ")

    def test_K1562_WT_006_ui018_open(self) -> None:
        self.assertEqual(self.steps_red("K1405-UI-018", self.UI018, 4), [], "下絵の形を取った後に止めて openLive で開く")
        self.assertNotIn("openAt(", body_of(self.spec, "K1405-UI-018"))

    def test_K1562_WT_007_ui018_compare(self) -> None:
        self.assertEqual(self.steps_red("K1405-UI-018", self.UI018, 6), [], "開いた後に会社名と形の比べ（元の期待）")

    def test_K1562_WT_008_ui018_release(self) -> None:
        self.assertEqual(self.steps_red("K1405-UI-018", self.UI018, 9), [], "比べた後に放して見出しと棒 0 を待つ")

    def ui015_inner(self) -> str:
        body = body_of(self.spec, "K1405-UI-015")
        self.assertTrue(body, "K1405-UI-015 の本体が読めない")
        spans = loops(body)
        self.assertEqual(len(spans), 2, "道の輪と幅の輪の 2 つ")
        return body[spans[1][0] : spans[1][1]]

    def test_K1562_WT_009_ui015_hold_then_open(self) -> None:
        self.assertEqual(in_order(self.ui015_inner(), self.UI015[:2]), [], "幅の輪の中で 4 つの口を止めてから openLive")

    def test_K1562_WT_010_ui015_checks(self) -> None:
        self.assertEqual(in_order(self.ui015_inner(), self.UI015[:5]), [], "開いた後に見出し・棒・横溢れ 0（元の期待）")

    def test_K1562_WT_011_ui015_release(self) -> None:
        self.assertEqual(in_order(self.ui015_inner(), self.UI015), [], "見た後に全部放して棒 0 を待ってから次の回")

    def test_K1562_WT_012_ui015_scope_kept(self) -> None:
        body = body_of(self.spec, "K1405-UI-015")
        spans = loops(body)
        self.assertTrue(spans, "輪が読めない")
        self.assertEqual(len(HOLD.findall(body[: spans[0][0]])), 0, "輪の外で口を止めない")
        self.assertIn("for (const width of [375, 768, 1440])", body)
        for path in ('"/audit"', '"/settings/company"', "MEMBER_PATH", '"/notifications"'):
            self.assertIn(path, body, f"{path} の頁は残す（元の行の範囲を減らさない）")

    def test_K1562_WT_013_no_nav_while_held_in_spec(self) -> None:
        rows = test_ids(self.spec)
        self.assertGreaterEqual(len(rows), 19, "K1405-UI-001〜019 が読める（0 本で緑にしない）")
        self.assertEqual(spec_violations(self.spec), [], "口を止めたまま頁を替える試験が無い")

    def test_K1562_WT_014_checker_forms(self) -> None:
        self.assertTrue(nav_while_held(OLD_015), "前の UI-015 の形（輪の外で止めて輪の中で移る）は赤")
        self.assertEqual(nav_while_held(GOOD_015), [], "頁ごとに止めて放してから次へ は緑")
        self.assertEqual(nav_while_held(TWO_NAVS_HELD), [4], "止めたまま 2 つ目の頁へ移る所（4 行目）")
        self.assertEqual(nav_while_held(TWO_NAVS_RELEASED), [])
        self.assertEqual(nav_while_held(MOCK_THEN_APP), [], "下絵を開いた後に止めて本番を開く は緑")
        self.assertEqual(nav_while_held(HOLD_ME_STATUS), [], "X.release(503) で放した後の移りは緑")
        self.assertEqual(nav_while_held(UNNAMED_TWO_NAVS), [4], "名前なしの止めは放せない：2 つ目の移りが赤")
        self.assertEqual(nav_while_held(""), [])
        self.assertEqual(in_order("a b c", ["a", "c"]), [])
        self.assertEqual(in_order("c a", ["a", "c"]), ["c"], "前の手より前にしか無い手は順に無い")
        self.assertEqual(body_of(self.spec, "K1405-UI-999"), "", "無い行は空（呼ぶ側が赤にする）")

    def test_K1562_WT_015_g65(self) -> None:
        lines = [ln for ln in read(G65).splitlines() if ln.strip()]
        self.assertEqual(lines, ["python3 scripts/ci/k1562_ws_me_loading_live_test.py"])


if __name__ == "__main__":
    unittest.main()
