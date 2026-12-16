#!/usr/bin/env python3
"""K-1571 の形の試験：staging の統合テスト（apps/e2e/staging）の道具が、押した後の口の答え・知らせ・道・頁の要素を上限つきで待ち、
今の製品の決め（答える口の accept・写しの id は写す口の答え・確認項目 0 件の小窓は理由を書いて越える）の形で動くか。
行 ID は K1571-FM-NNN。staging にはつながない（staging の回で決まる物〔チケットの judge-skip の囲み〕は main から手で起こす staging-e2e.yml の回だけで流れる）。
チケットの CI（G65）で流れる。

前は押した後に口の答えを待つ道具に上限が無く（@playwright/test の actionTimeout の既定 0）、口が呼ばれない赤が試験の上限（240〜480 秒）の
「時間切れ」に見えた（staging の回 49721846176 の K418-STG-02・K716-STG-02・K596-STG-01）。ここでは道具の字の形を照らし、
apps/e2e/staging の中の待ち（waitForResponse・waitForRequest・waitForURL・waitForEvent・locator.waitFor）が全部上限を持つことを数える"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
STAGING = ROOT / "apps" / "e2e" / "staging"
LIB = STAGING / "_lib"
STEPS = LIB / "steps.ts"
AUTH = LIB / "auth-steps.ts"
HAND = LIB / "handover-steps.ts"
F9 = LIB / "f9-steps.ts"
ENTER = LIB / "enter-steps.ts"
F10 = LIB / "f10-steps.ts"
F5 = LIB / "f5-steps.ts"
K65 = STAGING / "k65-walking-skeleton.spec.ts"
K456 = STAGING / "k456-f4.spec.ts"
K846 = STAGING / "k846-f10.spec.ts"
K1152 = STAGING / "k1152-own-ticket-talk.spec.ts"
G65 = ROOT / "scripts" / "ci" / "g65.d" / "K-1571.txt"
# 上限の無い待ちが残っていた道具 8 つと、任せる手順の写しを持っていた K-65 の試験（K-1571 の切る段で替えた・carry:）
CHANGES = (
    "apps/e2e/staging/_lib/daily-steps.ts",
    "apps/e2e/staging/_lib/enter-steps.ts",
    "apps/e2e/staging/_lib/f10-steps.ts",
    "apps/e2e/staging/_lib/f12-steps.ts",
    "apps/e2e/staging/_lib/f4-steps.ts",
    "apps/e2e/staging/_lib/f5-steps.ts",
    "apps/e2e/staging/_lib/guest-steps.ts",
    "apps/e2e/staging/_lib/ops-steps.ts",
    "apps/e2e/staging/k65-walking-skeleton.spec.ts",
)
REST = tuple(ROOT / f for f in CHANGES if "/_lib/" in f)
# 待ちの呼び出し（page.waitForResponse(…)・locator.waitFor(…) など）。上限は引数の中の timeout:
WAIT = re.compile(r"\.waitFor(?:Response|Request|URL|Event)?\(")
# 道具の中で直に張る口・道の待ち（8 つは steps.ts の answerOf／pressFor を読む）
DIRECT = re.compile(r"\.waitFor(?:Response|Request|URL)\(")
HEADING_WAIT = 'expect(h1(page, "登録できました")).toBeVisible()'
REASON = "定型の作業・staging の通し"


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code(path_or_text: pathlib.Path | str) -> str:
    """注釈（// の行と行末の // …・/* … */）を除いた中身。注釈に書いた説明の字で緑にしない"""
    text = read(path_or_text) if isinstance(path_or_text, pathlib.Path) else path_or_text
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines()) + "\n"


def fn_body(text: str, name: str) -> str | None:
    """[export] [async] function <name>( … ) { … } の中身（次の行頭の } まで）。無ければ None"""
    m = re.search(rf"^(?:export )?(?:async )?function {name}\(.*?\n\}}\n", text, flags=re.S | re.M)
    return m.group(0) if m else None


def args_at(text: str, open_at: int) -> str:
    """text[open_at] の ( から対になる ) までの中身。字の囲み（" ' `）の中の括弧は数えない"""
    depth, i, quote = 0, open_at, None
    while i < len(text):
        ch = text[i]
        if quote:
            if ch == "\\":
                i += 2
                continue
            if ch == quote:
                quote = None
        elif ch in "\"'`":
            quote = ch
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                return text[open_at + 1 : i]
        i += 1
    return text[open_at + 1 :]


def unbounded(text: str) -> list[str]:
    """待ちの呼び出しのうち、引数に timeout: を持たない物（行の頭 60 字）。無ければ []"""
    out = []
    for m in WAIT.finditer(text):
        if not re.search(r"\btimeout\s*:", args_at(text, m.end() - 1)):
            line = text.count("\n", 0, m.start()) + 1
            out.append(f"{line} 行目 {text[m.start() : m.start() + 60].strip()}")
    return out


def staging_sources() -> list[pathlib.Path]:
    return sorted(p for p in STAGING.rglob("*.ts") if p.is_file())


class StagingWaitsAreBounded(unittest.TestCase):
    def test_K1571_FM_001_answer_wait_has_a_limit(self) -> None:
        text = code(STEPS)
        self.assertRegex(text, r"export const ANSWER_MS = 30_000;", "押した後の口の答えを待つ上限は 30 秒")
        answer = fn_body(text, "answerOf")
        self.assertIsNotNone(answer, "steps.ts に answerOf が在る（上限つきの待ちの 1 か所）")
        self.assertRegex(answer, r"\.waitForResponse\(\s*\(r\) => r\.request\(\)\.method\(\) === method && re\.test\(apiPath\(r\.url\(\)\)\),\s*\{ timeout: ANSWER_MS \}\)",
                         "method と道で口の答えを待ち、上限は ANSWER_MS")
        self.assertRegex(answer, r"e instanceof errors\.TimeoutError", "上限で切れた時だけ文を替える（ほかの Error はそのまま投げる）")
        self.assertIn("throw new Error(`押したが ${what} の口が ${ANSWER_MS / 1000} 秒のうちに呼ばれない`);", answer,
                      "切れた時は口の名前の入った文で赤（住所は出さない）")
        self.assertRegex(answer, r"what = `\$\{method\} \$\{re\.source\}`", "名前の既定は method と道の形")
        press = fn_body(text, "pressFor")
        self.assertIsNotNone(press, "steps.ts に pressFor が在る")
        self.assertLess(press.find("answerOf(page, method, re, what)"), press.find("await button.click()"),
                        "押す前に待ちを張る（押した直後の答えを取りこぼさない）")
        self.assertRegex(press, r"catch \(e\) \{\s*answered\.then\(ignore, ignore\);\s*throw e;", "押すのが投げたら待ちを捨てて同じ Error で投げる")

    def test_K1571_FM_002_old_helpers_read_the_limited_wait(self) -> None:
        steps = code(STEPS)
        sign = fn_body(steps, "submitSignup")
        self.assertIsNotNone(sign)
        self.assertRegex(sign, r'pressFor\(page, button, "POST", /\^\\/api\\/v1\\/auth\\/sign-up\$/, "登録"\)', "登録は pressFor（上限つき）")
        click = fn_body(steps, "clickAndAnswer")
        self.assertIsNotNone(click)
        self.assertRegex(click, r'pressFor\(page, button, "POST", re\)', "clickAndAnswer は pressFor の 1 行")
        hand = fn_body(code(HAND), "pressAndAnswer")
        self.assertIsNotNone(hand)
        self.assertRegex(hand, r"pressFor\(page, button, method, re\)", "handover の pressAndAnswer は pressFor の 1 行")
        self.assertRegex(code(F9), r"const answered = \(page: Page, method: string, re: RegExp\): Promise<Response> => answerOf\(page, method, re\);",
                         "f9 の answered は answerOf の 1 行")
        for p in (STEPS, HAND, F9):
            self.assertEqual(len(DIRECT.findall(code(p))), 1 if p == STEPS else 0,
                             f"{p.name}：口の答えを直に待つのは steps.ts の answerOf の 1 か所だけ")

    def test_K1571_FM_003_delegate_passes_the_no_specs_dialog(self) -> None:
        text = code(STEPS)
        self.assertRegex(text, r'export const noSpecsDialog = \(page: Page\): Locator => page\.getByRole\("dialog", \{ name: "AI に任せる", exact: true \}\);',
                         "確認項目 0 件の小窓は題「AI に任せる」の dialog（K-573）")
        body = fn_body(text, "delegateWithReason")
        self.assertIsNotNone(body, "steps.ts に delegateWithReason が在る（任せる手順の 1 か所）")
        self.assertRegex(body, r"got\(\) !== null \|\| \(await dialog\.isVisible\(\)\)", "任せる口の答えか小窓のどちらかを待つ")
        self.assertEqual(len(re.findall(r"timeout: ANSWER_MS", body)), 2, "小窓か口の待ちと、理由を書いた後の口の待ちの 2 つとも上限つき")
        self.assertIn("押したが 任せる口が呼ばれず、確認項目 0 件の小窓も出ない", body, "どちらも来なければ中身の分かる文で赤")
        self.assertRegex(body, r'getByRole\("textbox", \{ name: "確認項目を使わない理由" \}\)\.fill\(reason\)', "小窓なら理由を書く")
        self.assertRegex(body, r'getByRole\("button", \{ name: "理由を書いて任せる", exact: true \}\)\.click\(\)', "理由を書いて任せる")
        self.assertRegex(body, r"return \{ status: got\(\) \?\? 0, noSpecs \};", "小窓が出たか（noSpecs）を返す（呼ぶ側が出るはずかを確かめる）")
        self.assertRegex(body, r"finally \{\s*page\.off\(\"response\", on\);", "見張りは必ず外す")

    def test_K1571_FM_004_take_it_is_the_answer_api(self) -> None:
        body = fn_body(code(HAND), "answerInQueue")
        self.assertIsNotNone(body)
        self.assertRegex(body, r'pressFor\(page, button, "PATCH", ANSWER_RE,', "「受ける」「自分が持つ」は答える口（PATCH /ticket_handovers/:id）")
        self.assertRegex(body, r'expect\(sent\?\.decision, [^\n]*\)\.toBe\("accept"\);', "送った体の decision が accept")
        self.assertNotIn("CLAIM_RE", body, "claim の口（人を決める）を待たない")
        self.assertRegex(code(HAND), r"export const ANSWER_RE = /\^\\/api\\/v1\\/ticket_handovers\\/\[\^/\]\+\$/;")

    def test_K1571_FM_005_copy_id_from_the_answer(self) -> None:
        body = fn_body(code(F9), "copyToMine")
        self.assertIsNotNone(body)
        self.assertLess(body.find("const from = pathOf(page);"), body.find('answered(page, "POST", COPY_RE)'), "押す前の道を覚える")
        self.assertRegex(body, r"body\?\.data\?\.id", "写しの id は写す口の答えの data.id")
        self.assertRegex(body, r"toMatch\(/\^\[0-9a-f-\]\{36\}\$/\)", "id は uuid の形")
        self.assertRegex(body, r"expect\(`/knowledge/\$\{id\}`, [^\n]*\)\.not\.toBe\(from\);", "写しは元のページと別の id")
        self.assertRegex(body, r"expect\.poll\(\(\) => pathOf\(page\), [^\n]*\)\.toBe\(`/knowledge/\$\{id\}`\);", "道が写しのページに替わるのを待つ")
        self.assertNotRegex(body, r"split\(\"/\"\)\.pop\(\)", "道から id を取らない（元のページの id を返していた）")

    def test_K1571_FM_006_heading_is_kept_in_the_error(self) -> None:
        text = code(AUTH)
        self.assertRegex(text, r"const HEADING_MS = 20_000;")
        self.assertRegex(text, r"const HEADING_MAX = 40;")
        body = fn_body(text, "signedUpOrSay")
        self.assertIsNotNone(body, "auth-steps.ts に signedUpOrSay が在る（export）")
        self.assertTrue(body.startswith("export "), "ほかの道具が読めるよう export")
        self.assertRegex(body, r'h1\(page, "登録できました"\)\s*\.waitFor\(\{ state: "visible", timeout: HEADING_MS \}\)', "見出しを上限 HEADING_MS で待つ")
        self.assertIn("確かめのリンクの画面に見出し「登録できました」が出ない（出ていた見出し：${await shownHeadings(page)}）", body,
                      "出なければ出ていた見出しの字を落ちた文に入れる")
        self.assertIn('.replace(/https?:\\/\\/\\S+/g, "［住所］")', text, "住所を伏せる")
        self.assertIn('.replace(/[A-Za-z0-9_-]{20,}/g, "［印］")', text, "20 字以上の英数字の並び（印・鍵）を伏せる")
        self.assertIn(".slice(0, HEADING_MAX)", text, "40 字で切る")
        self.assertIn('"（h1 が無い）"', text, "h1 が無ければそう書く")
        self.assertRegex(fn_body(text, "enterWithTwoFactor") or "", r"await signedUpOrSay\(page\);", "リンクで入る道はこれを読む")

    def test_K1571_FM_007_specs_follow_the_decisions(self) -> None:
        self.assertRegex(code(K456), r'(?m)^test\.describe\.configure\(\{ mode: "serial" \}\);', "k456-f4.spec.ts は serial（01 が赤なら 02 は流れない）")
        spec = code(K846)
        stg02 = spec.split('test("K846-STG-02', 1)[1].split("\ntest(", 1)[0]
        self.assertNotIn("403", stg02, "K846-STG-02 はメンバーの記録の読みに 403 を期待しない（K-1529・D-191.12）")
        self.assertRegex(stg02, r'\.toBe\("self"\)', "メンバーの範囲は self")
        self.assertRegex(stg02, r'\.toBe\("groups"\)', "マネージャーにした直後、入り直さず groups")
        own = code(K1152)
        self.assertRegex(own, r'import \{[^}]*\baddSpecOnScreen\b[^}]*\} from "\./_lib/f5-steps";',
                         "k1152 は確認項目を足すのに f5-steps.ts の addSpecOnScreen を読む（新しい道具を作らない）")
        stg01 = own.split('test("K1152-STG-01', 1)[1].split("\ntest(", 1)[0]
        add = stg01.find("addSpecOnScreen(page, ")
        done = stg01.find('kPick(page, stageBox(page), "完了")')
        self.assertGreaterEqual(add, 0, "K1152-STG-01 で確認項目を 1 件足す（未チェックが無いと完了の小窓は出ない・本文の「- 」は taskItem でない）")
        self.assertGreaterEqual(done, 0, "K1152-STG-01 で状態の欄の「完了」を選ぶ")
        self.assertLess(add, done, "確認項目を足すのは「完了」を選ぶより前")
        self.assertLess(done, stg01.find('getByRole("dialog", { name: "完了にする", exact: true })'), "小窓「完了にする」を見るのは「完了」を選んだ後")
        stg02 = own.split('test("K1152-STG-02', 1)[1].split("\ntest(", 1)[0]
        self.assertNotIn("addSpecOnScreen(", stg02, "K1152-STG-02 は確認項目を足さない（0 件の小窓・noSpecs true を期待するまま）")

    def test_K1571_FM_008_every_wait_in_staging_has_a_limit(self) -> None:
        sources = staging_sources()
        self.assertGreaterEqual(len(sources), 20, "staging の試験と道具を読めている（空で緑にしない）")
        found = {p.relative_to(ROOT).as_posix(): unbounded(code(p)) for p in sources}
        self.assertEqual({k: v for k, v in found.items() if v}, {},
                         "apps/e2e/staging の待ち（waitForResponse・waitForRequest・waitForURL・waitForEvent・locator.waitFor）は全部 timeout: を持つ")
        for p in REST:
            text = code(p)
            self.assertEqual(DIRECT.findall(text), [], f"{p.name}：口の答え・道を直に待たない（steps.ts の answerOf／pressFor を読む）")
            self.assertRegex(text, r'import \{[^}]*\b(answerOf|pressFor)\b[^}]*\} from "\./steps";', f"{p.name}：steps.ts の answerOf か pressFor を読む")
        f10 = code(F10)
        self.assertRegex(f10, r'page\.waitForEvent\("filechooser", \{ timeout: ANSWER_MS \}\)', "ファイルを選ぶ窓も上限 ANSWER_MS で待つ")
        self.assertRegex(f10, r'import \{[^}]*\bANSWER_MS\b[^}]*\} from "\./steps";', "上限は steps.ts の ANSWER_MS（写さない）")

    def test_K1571_FM_009_heading_wait_is_one_place(self) -> None:
        hits = [p.relative_to(ROOT).as_posix() for p in staging_sources() if HEADING_WAIT in code(p)]
        self.assertEqual(hits, [], "見出し「登録できました」を出た字を残さずに待つ所が無い（auth-steps.ts の signedUpOrSay を読む）")
        for p, name in ((ENTER, "signUpAndEnter"), (F10, "enterKeepingKey")):
            body = fn_body(code(p), name)
            self.assertIsNotNone(body, f"{p.name} に {name} が在る")
            self.assertRegex(body, r"await signedUpOrSay\(page\);", f"{p.name} の {name} は signedUpOrSay を読む")
            self.assertRegex(code(p), r'import \{[^}]*\bsignedUpOrSay\b[^}]*\} from "\./(auth|handover)-steps";', f"{p.name}：signedUpOrSay を読む")
        self.assertRegex(code(ENTER), r'import \{ freshTotp, throughTwoFactor \} from "\./auth-steps";',
                         "enter-steps.ts の前からの import の行はそのまま（K1551-FM-001 が字で見る・signedUpOrSay は別の行で読む）")

    def test_K1571_FM_010_delegate_is_one_place(self) -> None:
        k65 = code(K65)
        self.assertIsNone(fn_body(k65, "delegateOnScreen"), "K-65 の試験は任せる手順の写しを持たない（steps.ts の delegateWithReason を読む・R-079）")
        self.assertEqual(len(re.findall(rf'delegateWithReason\((?:page|again\.page), "{REASON}"\)', k65)), 3, "K-65 の任せる 3 か所が delegateWithReason")
        self.assertRegex(k65, r'import \{[^}]*\bdelegateWithReason\b[^}]*\} from "\./_lib/steps";')
        f5 = fn_body(code(F5), "delegateOnScreen")
        self.assertIsNotNone(f5, "f5-steps.ts の delegateOnScreen は名前のまま（k773-f5.spec.ts が読む）")
        self.assertRegex(f5, r"await delegateWithReason\(page, ", "中身は delegateWithReason")
        self.assertRegex(f5, r"expect\([^\n]*noSpecs[^\n]*\)\.toBe\(false\);", "確認項目を足してから任せるので小窓は出ない（出れば赤）")
        clicks = [p.relative_to(ROOT).as_posix() for p in staging_sources() if "delegateBtn(page).click()" in code(p)]
        self.assertEqual(clicks, ["apps/e2e/staging/_lib/steps.ts"], "「AI に任せる」を押すのは delegateWithReason の 1 か所だけ")

    def test_K1571_FM_011_guard_finds_unbounded_waits(self) -> None:
        fake = code(
            "const a = page.waitForResponse((r) => r.ok());\n"
            "const b = page.waitForResponse((r) => f(r), { timeout: ANSWER_MS });\n"
            'const c = page.waitForEvent("filechooser");\n'
            'await h1(page, "x").waitFor();\n'
            'await h1(page, "x").waitFor({ state: "visible", timeout: 20_000 });\n'
            'const d = page.waitForURL("/a(b)", { timeout: 5 }); // waitForURL("/x")\n'
            'const e = page.waitForRequest((r) => g("a)b"));\n'
        )
        got = unbounded(fake)
        self.assertEqual([g.split(" ")[0] for g in got], ["1", "3", "4", "7"], "上限の無い待ちを全部出し、上限つきと注釈の中は出さない")
        self.assertEqual(args_at('f(a, "(", g(1))', 1), 'a, "(", g(1)', "字の中の括弧は数えない")

    def test_K1571_FM_012_runs_in_g65(self) -> None:
        self.assertTrue(G65.is_file(), "G65 の置き場（g65.d/K-1571.txt）に命令が在る")
        lines = [ln.strip() for ln in read(G65).splitlines() if ln.strip()]
        self.assertEqual(lines, ["python3 scripts/ci/k1571_staging_spec_test.py"], "1 行 1 命令・この形の試験だけ")


if __name__ == "__main__":
    unittest.main(verbosity=2)
