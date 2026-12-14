#!/usr/bin/env python3
"""K-1551 の形の試験：staging の統合テストの共通の歩（入り方・2 段階を付けるまで待つ・PC をつなぐ・選ぶ欄と日付の欄）が、本線の画面のコードに合っているか。
行 ID は K1551-FM-NNN。staging にはつながない（本体の K65-STG-01〜07 が流れるのは main から手で起こす staging-e2e.yml の回だけ）。チケットの CI（G65）で流れる。

前は staging の試験の locator が画面の作り替えに置いていかれても、どこも赤にならなかった（staging の回は手で起こすだけ・2026-12-14 の回で 30 分の上限で取り消し）。
ここでは、共通の歩が頼る画面の字・印が本線の画面のコードに在るかを、両方の側で照らす（画面の字が替われば、チケットの CI で赤になる）"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
STAGING = ROOT / "apps" / "e2e" / "staging"
LIB = STAGING / "_lib"
STEPS = LIB / "steps.ts"
AUTH = LIB / "auth-steps.ts"
ENTER = LIB / "enter-steps.ts"
HAND = LIB / "handover-steps.ts"
BRIDGE = LIB / "bridge.ts"
SPEC = STAGING / "k65-walking-skeleton.spec.ts"
MINE = (STEPS, AUTH, ENTER, HAND, BRIDGE, SPEC)
G65 = ROOT / "scripts" / "ci" / "g65.d" / "K-1551.txt"
WEB = ROOT / "apps" / "web"

# 共通の歩が頼る字（道具の側の字・画面のコードの道・画面の側の字）。画面の側の字が替われば、道具を直す（K-1551 の 5 つの元 A・B・C・E を拾う）
SCREEN = [
    # A：付けるまで進めない（K-319・K-321）
    (AUTH, 'MFA_SETUP = "/mfa-setup"', "lib/mfa-gate.ts", 'MFA_SETUP_PATH = "/mfa-setup"'),
    (AUTH, "入り方を 1 つ足してください", "features/F1/security/views.tsx", "<h1>入り方を 1 つ足してください</h1>"),
    (AUTH, '".k-auth-choice", { hasText: "2 段階認証を付ける" }', "features/F1/security/views.tsx", 'title="2 段階認証を付ける"'),
    (AUTH, '".k-auth-choice"', "components/k/auth-parts.tsx", 'className="k-auth-choice"'),
    (AUTH, '"本人か確かめます"', "features/F1/security/views.tsx", 'title="本人か確かめます"'),
    (AUTH, '".k-auth-secret"', "components/k/auth-parts.tsx", 'className="k-auth-secret"'),
    (AUTH, '"確認のコード 1 けた目"', "features/F1/login/code-boxes.tsx", "aria-label={`確認のコード ${i + 1} けた目`}"),
    (AUTH, '"バックアップコード"', "features/F1/security/views.tsx", 'title="バックアップコード"'),
    (AUTH, '"保存したので閉じる"', "features/F1/security/views.tsx", ">保存したので閉じる</Button>"),
    (AUTH, '"登録できました"', "features/F1/verify-email/verify-link.tsx", "登録できました"),
    (AUTH, '{ name: "続ける", exact: true }', "features/F1/verify-email/verify-link.tsx", "<Button onClick={next}>続ける</Button>"),
    # A：入り直し（今のログインの画面）
    (AUTH, '{ name: "次へ", exact: true }', "features/F1/login/views.tsx", "          次へ\n"),
    (AUTH, 'h1(page, "確認のコード")', "features/F1/login/views.tsx", "<h1>確認のコード</h1>"),
    (AUTH, '"メールアドレス"', "features/F1/login/views.tsx", 'aria-label="メールアドレス"'),
    # B：PC をつなぐの画面の作り替え（v1.0.5・K-1510・K-1512）
    (STEPS, "/^使えます：/", "features/F3/connect-pc/pc-cards.tsx", "`使えます：${name}`"),
    (STEPS, 'section[aria-labelledby="pc-list-title"] .k-pc-row', "features/F3/connect-pc/pc-cards.tsx", '<section className="k-pc-card" aria-labelledby="pc-list-title">'),
    (STEPS, ".k-pc-row", "features/F3/connect-pc/pc-cards.tsx", '<li className="k-pc-row" data-state={d.state} data-device={d.id}>'),
    (STEPS, '".k-pc-pill:not(.k-pc-pill-off)"', "features/F3/connect-pc/pc-cards.tsx", '<span className="k-pc-pill" data-tone={p.tone}>'),
    (SPEC, 'toHaveText("使える"', "features/F3/connect-pc/usable.ts", 'ready: { tone: "success", text: "使える" },'),
    (SPEC, 'toHaveAttribute("data-state", "live")', "features/F3/connect-pc/pc-cards.tsx", "data-state={d.state}"),
    (STEPS, 'getByTestId("pairing-code")', "features/F3/connect-pc/connect-dialog.tsx", 'data-testid="pairing-code"'),
    (STEPS, "PC と使った量|PC をつなぐ", "features/F3/connect-pc/connect-dialog.tsx", 'title="PC をつなぐ"'),
    (STEPS, "PC と使った量|PC をつなぐ", "features/F3/connect-pc/pc-frame.tsx", '<h1 id="connect-pc-title">PC と使った量</h1>'),
    # C：選ぶ欄は共通の KSelect（Base UI の button role=combobox）
    (STEPS, '".k-kselect-popup:visible"', "components/k/kselect.tsx", 'className="k-kselect-popup'),
    (HAND, 'getByRole("combobox", { name: "役割" })', "features/F10/invite/views.tsx", 'label="役割"'),
    (STEPS, 'getByRole("combobox", { name: "担当者", exact: true })', "features/F4/create-ticket/create-ticket.tsx", 'label="担当者"'),
    # E：作る面の期限は共通の日付の欄・本文は見たまま編集
    (STEPS, 'pickDate(page, "due_on", ymd)', "features/F4/create-ticket/create-ticket.tsx", 'name="due_on"'),
    (STEPS, "#${name}-label", "components/k/date-field.tsx", "id={`${p.name}-label`}"),
    (STEPS, '".k-datefield-trigger"', "components/k/date-field.tsx", 'className="k-datefield-trigger"'),
    (STEPS, '".k-datefield-pop"', "components/k/date-field.tsx", 'className="k-datefield-pop'),
    (STEPS, '".k-datefield-month [aria-live]"', "components/k/date-field.tsx", '<span aria-live="polite">{monthLabel(month)}</span>'),
    (STEPS, '"次の月"', "components/k/date-field.tsx", 'aria-label="次の月"'),
    (STEPS, '"前の月"', "components/k/date-field.tsx", 'aria-label="前の月"'),
    (STEPS, '{ name: "本文", exact: true }', "features/F4/create-ticket/create-ticket.tsx", 'aria-label="本文"'),
]
# B：1 往復の確かめの口と、本物の Bridge の答えの送り口（道具の側の字・道・相手の字）
PROBE = [
    (BRIDGE, 'from("./probe.js")', "apps/bridge/src/probe.ts", "export function isProbe("),
    (BRIDGE, "b.probe.sendProbeResult(API, token, p.id, { ok: true, answer: p.challenge })", "apps/bridge/src/probe.ts",
     "export async function sendProbeResult("),
    (BRIDGE, 'r.data?.["probe"]', "apps/api/src/features/F3/connect-pc/hooks.ts", "data: { ok: true, browser, outdated, device_id: sid, probe }"),
    (BRIDGE, 'r.data?.["probe"]', "apps/api/src/features/F5/delegate/bridge.ts", "probe: { id: g.id, challenge: g.challenge }"),
]
ONE_SHOT = re.compile(r'if\s*\(\s*pathOf\(page\)\s*!==\s*"/mfa-setup"\s*\)\s*return')


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code(path: pathlib.Path) -> str:
    """注釈（// の行と行末の // …・/* … */）を除いた中身。注釈に書いた説明の字で緑にしない"""
    text = re.sub(r"/\*.*?\*/", "", read(path), flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines()) + "\n"


def fn_body(text: str, name: str) -> str | None:
    """export async function <name>( … ) { … } の中身（次の行頭の } まで）。無ければ None"""
    m = re.search(rf"^export (?:async )?function {name}\(.*?\n\}}\n", text, flags=re.S | re.M)
    return m.group(0) if m else None


def skips_gate(body: str) -> bool:
    """付けるまで進めないの画面を 1 回だけ見て素通りする形（道が /mfa-setup でなければ何もせず戻る）か、待たずに先へ進む形なら True"""
    if ONE_SHOT.search(body):
        return True
    poll = re.search(r'expect\s*\.poll\(\s*\(\)\s*=>\s*pathOf\(page\).*?\)\s*\.toBe\((MFA_SETUP|"/mfa-setup")\)', body, flags=re.S)
    return poll is None or bool(re.search(r"\breturn\b", body[: poll.start()]))


def missing(pairs: list[tuple[pathlib.Path, str, str, str]], root: pathlib.Path) -> list[str]:
    """道具の側・画面の側のどちらかに字が無い組（無ければ []）。画面の側は root からの道"""
    out = []
    for lib, needle, rel, mark in pairs:
        if needle not in code(lib):
            out.append(f"{lib.name} に {needle}")
        target = root / rel
        if not target.is_file() or mark not in read(target):
            out.append(f"{rel} に {mark.strip()}")
    return out


class StagingCommonSteps(unittest.TestCase):
    def test_K1551_FM_001_two_factor_waits_for_the_gate(self) -> None:
        text = code(AUTH)
        body = fn_body(text, "throughTwoFactor")
        self.assertIsNotNone(body, "auth-steps.ts に throughTwoFactor が在る（入り方の 1 か所）")
        self.assertFalse(skips_gate(body), "throughTwoFactor は /mfa-setup に移されるのを上限つきで待つ（道を 1 回見て素通りしない）")
        self.assertRegex(body, r"\.not\.toBe\(MFA_SETUP\)", "付け終わったら /mfa-setup を離れるのを待つ")
        self.assertRegex(body, r"return secret;", "付けた鍵の字を返す（入り直しの 6 けたに使う）")
        for p in MINE:
            self.assertNotRegex(code(p), ONE_SHOT, f"{p.name}：付けるまで進めないの画面を 1 回だけ見て素通りする形が無い")
        for p in (ENTER, HAND):
            for name in ("throughTwoFactor", "enterWithTwoFactor", "nthMailTo"):
                self.assertIsNone(fn_body(code(p), name), f"{p.name}：{name} を写して持たない（auth-steps.ts を読む）")
        self.assertRegex(code(ENTER), r'import \{ freshTotp, throughTwoFactor \} from "\./auth-steps";')
        self.assertRegex(code(HAND), r'export \{ enterWithTwoFactor, nthMailTo, throughTwoFactor \} from "\./auth-steps";',
                         "handover-steps.ts は前の名前のまま auth-steps.ts の物を出す（K-418・K-716・K-846・K-922・K-999・K-1102 が読む）")
        enter = fn_body(text, "enterWithTwoFactor")
        self.assertIsNotNone(enter)
        self.assertRegex(enter, r"const secret = await throughTwoFactor\(page, p\);", "リンクで入る道は必ず 2 段階を付ける")
        self.assertRegex(enter, r'toBe\("/tickets"\)', "付けた後に使い始めの画面へ入る")

    def test_K1551_FM_002_k65_enters_through_the_gate(self) -> None:
        steps = code(STEPS)
        for gone in ("enterByLink", "loginByForm"):
            self.assertNotIn(gone, steps, f"steps.ts に {gone} が無い（付けるまで進めないを通らない・今の画面に無いボタンを押す道）")
        spec = code(SPEC)
        self.assertNotRegex(spec, r"\benterByLink\b|\bloginByForm\b")
        self.assertRegex(spec, r'import \{ enterWithTwoFactor, loginWithTwoFactor \} from "\./_lib/auth-steps";')
        head = re.search(r"async function signUpAndEnter\(page: Page, me: Person\): Promise<string> \{(.*?)\n\}\n", spec, flags=re.S)
        self.assertIsNotNone(head, "K-65 の頭の歩は鍵の字を返す")
        self.assertRegex(head.group(1), r"const secret = await enterWithTwoFactor\(page, link!, me\);")
        self.assertRegex(head.group(1), r'expect\(pathOf\(page\), "[^"]+"\)\.toBe\("/tickets"\);', "2 段階を付けた後に使い始めの画面にいる")
        stg06 = spec.split('test("K65-STG-06', 1)[1].split("\ntest(", 1)[0]
        self.assertRegex(stg06, r"const secret = await signUpAndEnter\(first\.page, me\);")
        self.assertRegex(stg06, r"await loginWithTwoFactor\(again\.page, me, secret\);", "入り直しは今のログインの画面で 6 けたまで")
        login = fn_body(code(AUTH), "loginWithTwoFactor")
        self.assertIsNotNone(login)
        self.assertRegex(login, r'getByRole\("button", \{ name: "次へ", exact: true \}\)\.click\(\)')
        self.assertRegex(login, r'h1\(page, "確認のコード"\)')
        self.assertRegex(login, r'\.not\.toBe\("/login"\)', "ログインの画面を離れるまで待つ")

    def test_K1551_FM_003_never_reuses_a_code(self) -> None:
        auth = code(AUTH)
        fresh = fn_body(auth, "freshTotp")
        self.assertIsNotNone(fresh, "auth-steps.ts に freshTotp が在る")
        self.assertRegex(fresh, r"\.poll\(\(\) => stepOf\(\) > last", "前に打った 30 秒の番号の次に替わるのを待つ（口は同じか前の番号を断る）")
        self.assertRegex(fresh, r"usedStep\.set\(secret, stepOf\(now\)\)", "打つ番号を覚える")
        self.assertRegex(auth, r"export const stepOf = \(at = Date\.now\(\)\): number => Math\.floor\(at / 30_000\);")
        self.assertRegex(auth, r"const NEXT_STEP_MS = 35_000;", "次の 30 秒を待つ上限は 30 秒より長い")
        for p in (AUTH, ENTER, HAND, SPEC):
            self.assertNotRegex(code(p), r"keyboard\.type\(totpOf\(", f"{p.name}：6 けたは freshTotp で打つ（同じ 30 秒の使い回しで断られない）")
        self.assertEqual(len(re.findall(r"keyboard\.type\(await freshTotp\(secret\)\)", auth)), 2, "付ける時・ログインの時")
        self.assertEqual(len(re.findall(r"keyboard\.type\(await freshTotp\(secret\)\)", code(ENTER))), 1, "本人確認の取り直しの時")
        guard = read(ROOT / "packages" / "auth" / "src" / "two_factor.ts")
        self.assertIn("Number(x.value) >= step", guard, "口の側：前に取った番号と同じか後の番号は使い回しとして断る（だから待つ）")

    def test_K1551_FM_004_quiet_pc_answers_the_probe(self) -> None:
        text = code(BRIDGE)
        beat = re.search(r"beat: async \(\) => \{(.*?)\n    \},", text, flags=re.S)
        self.assertIsNotNone(beat, "知らせの 1 回が在る")
        self.assertRegex(beat.group(1), r'if \(r\.data\?\.\["probe"\] != null\) await answer\(r\.data\["probe"\]\);', "知らせの答えの確かめに答える")
        take = re.search(r"take: async \(\) => \{(.*?)\n    \},", text, flags=re.S)
        self.assertIsNotNone(take)
        self.assertRegex(take.group(1), r'if \(r\.data\?\.\["job"\] == null && r\.data\?\.\["probe"\] != null\) \{\s*await answer\(r\.data\["probe"\]\);\s*r = await once\(\);',
                         "仕事の無い確かめに答えてから 1 回だけ取り直す")
        ans = re.search(r"const answer = async \(p: unknown\): Promise<void> => \{(.*?)\n  \};", text, flags=re.S)
        self.assertIsNotNone(ans)
        self.assertRegex(ans.group(1), r"if \(!b\.probe\.isProbe\(p\)\) throw", "形の違う確かめは投げる")
        self.assertRegex(ans.group(1), r'if \(r !== "ready"\) throw', "ready にならなければ投げる（確かめが通らないのに緑にしない）")
        self.assertEqual(missing(PROBE, ROOT), [], "道具と口・本物の Bridge の両方に字が在る")

    def test_K1551_FM_005_screen_names_are_on_the_screens(self) -> None:
        self.assertEqual(missing(SCREEN, WEB), [], "共通の歩が頼る画面の字が、道具と本線の画面のコードの両方に在る")
        steps = code(STEPS)
        self.assertRegex(steps, r"export const pcRow = \(page: Page, label: string\): Locator =>\s*page\.locator\('section\[aria-labelledby=\"pc-list-title\"\] \.k-pc-row'\)\.filter\(\{ hasText: label \}\);",
                         "PC をつないだ後の確かめの共通の 1 歩 pcRow（PM の決め）")
        self.assertRegex(steps, r'export const pcPill = \(row: Locator\): Locator => row\.locator\("\.k-pc-pill:not\(\.k-pc-pill-off\)"\);')
        live = re.search(r"export const liveOn = \(page: Page\): Locator =>(.*?);\n", steps, flags=re.S)
        self.assertIsNotNone(live, "liveOn の名前は残す（K-596・K-716・K-773・K-1151・K-1152 が pcRow・pcPill に寄せるまで）")
        self.assertRegex(live.group(1), r'getByRole\("status"\)\s*\.filter\(\{ hasText: /\^使えます：/ \}\)')
        self.assertNotIn("つながっています", steps, "前の「つながっています」（usable の無い古い口だけの字）を待たない")
        spec = code(SPEC)
        self.assertNotRegex(spec, r"\bliveOn\b", "K-65 は liveOn をやめ、pcRow・pcPill で見る")
        use = re.search(r"async function usableOnScreen\(page: Page, pc: StagingPc\): Promise<void> \{(.*?)\n\}\n", spec, flags=re.S)
        self.assertIsNotNone(use)
        self.assertRegex(use.group(1), r'await expect\(pcPill\(row\), "[^"]+"\)\.toHaveText\("使える", \{\s*timeout: LIMIT\.usable,')
        self.assertRegex(use.group(1), r'await expect\(row, "[^"]+"\)\.toHaveAttribute\("data-state", "live"\);')

    def test_K1551_FM_006_selects_are_kselect(self) -> None:
        for p in MINE:
            self.assertNotIn("selectOption(", code(p), f"{p.name}：素の <select> の selectOption を使わない（共通の選ぶ欄は kPick）")
        kpick = fn_body(code(STEPS), "kPick")
        self.assertIsNotNone(kpick, "steps.ts に kPick が在る")
        self.assertRegex(kpick, r'await expect\(list, "[^"]+"\)\.toBeVisible\(\);')
        self.assertRegex(kpick, r'await expect\(list, "[^"]+"\)\.toBeHidden\(\);', "選ぶと一覧が閉じるのを待つ")
        self.assertNotRegex(kpick, r"\.first\(\)|\.nth\(", "当たる項目が 2 つ以上なら赤（黙って 1 つ目を押さない）")
        self.assertRegex(code(HAND), r'await kPick\(page, d\.getByRole\("combobox", \{ name: "役割" \}\), role\);')
        for p in (STEPS, HAND):
            self.assertRegex(code(p), r'await kPick\(page, page\.getByRole\("combobox", \{ name: "担当者", exact: true \}\), [\w.]+, "text"\);',
                             f"{p.name}：担当者は字で選ぶ（本人の行は名前の後ろに「自分」）")

    def test_K1551_FM_007_due_is_the_date_field(self) -> None:
        steps = code(STEPS)
        due = fn_body(steps, "fillDue")
        self.assertIsNotNone(due)
        self.assertRegex(due, r'if \(ymd < jst\(0\)\) throw', "今日より前は選べない（暦の min）")
        self.assertRegex(due, r'await pickDate\(page, "due_on", ymd\);')
        self.assertRegex(due, r'toContainText\(`\$\{ymd\.slice\(5, 7\)\}/\$\{ymd\.slice\(8, 10\)\}（\$\{dow\}）`\)', "欄に選んだ日（MM/DD（曜））が出る")
        pick = fn_body(steps, "pickDate")
        self.assertIsNotNone(pick)
        self.assertRegex(pick, r'toHaveText\(`\$\{yy\}年 \$\{mm\}月`\)', "選ぶ日の月まで送れたかを見てから押す")
        self.assertRegex(pick, r'await expect\(pop, "[^"]+"\)\.toBeHidden\(\);', "日を押すと暦が閉じる")
        for p in MINE:
            text = code(p)
            self.assertNotRegex(text, r'getByRole\("textbox", \{ name: "(期限|目的|完了の条件)"', f"{p.name}：今の作る面に無い欄を探さない")
            self.assertNotIn("期限を決める", text, f"{p.name}：前の期限の小窓（K-444）を探さない")
        body = fn_body(steps, "writeBody")
        self.assertIsNotNone(body)
        self.assertRegex(body, r'prev\.startsWith\("- "\) && line\.startsWith\("- "\)', "続く「- 」の行を見分ける（前の行も「- 」）")
        self.assertRegex(body, r"await page\.keyboard\.type\(inList \? line\.slice\(2\) : line\);",
                         "続く「- 」の行は頭の「- 」を落として打つ（Enter が箇条書きを続ける・打てば入れ子になる）")
        self.assertNotRegex(body, r"await page\.keyboard\.type\(line\);", "前の形（どの行もそのまま打つ）に戻さない")
        hand = fn_body(code(HAND), "createTicketFor")
        self.assertIsNotNone(hand)
        self.assertRegex(hand, r"await fillDue\(page, jst\(3\)\);")
        self.assertRegex(hand, r'await writeBody\(page, \[purpose, "先方が受け取った"\]\.join\("\\n"\)\);')

    def test_K1551_FM_008_no_way_around(self) -> None:
        banned = {
            r"\btest\.(skip|fixme|fail|only)\b|\bdescribe\.(skip|only|fixme)\b": "飛ばす・赤を見込む・1 本だけ流す",
            r"waitForTimeout\(": "固定の待ち",
            r"\.route\(|routeFromHAR|\.fulfill\(": "口の答えを網の手前で作る",
            r"x-forwarded-for": "送り元の付け替え",
            r"\bconsole\.\w+\(|\.screenshot\(|tracing\.": "標準出力・写しを残す",
        }
        for p in MINE:
            for pattern, why in banned.items():
                self.assertNotRegex(code(p), pattern, f"{p.name}：{why}")
        for p in (AUTH, ENTER, HAND, SPEC):
            self.assertNotRegex(code(p), r"\.catch\(\s*\(\s*\)\s*=>", f"{p.name}：失敗を握りつぶさない")
        for p in (STEPS, AUTH, ENTER, HAND):
            self.assertNotRegex(code(p), r"process\.env|\benv\[", f"{p.name}：環境の値を読まない（読むのは site.ts・resend.ts・bridge.ts だけ）")
        self.assertNotRegex(code(SPEC), r"(?<!test\.)\bsetTimeout\(", "試験の中で時間で待たない")

    def test_K1551_FM_009_runs_in_g65(self) -> None:
        self.assertTrue(G65.is_file(), "G65 の置き場（g65.d/K-1551.txt）に命令が在る")
        lines = [ln.strip() for ln in read(G65).splitlines() if ln.strip()]
        self.assertEqual(lines, ["python3 scripts/ci/k1551_staging_common_test.py"], "1 行 1 命令・この形の試験だけ")

    def test_K1551_FM_010_time_limits(self) -> None:
        spec = code(SPEC)
        self.assertRegex(spec, r"usable: 60_000,", "引き取りから「使えます」までの上限（知らせ・1 往復の確かめ・一覧の読み直し）")
        self.assertEqual(len(re.findall(r"await usableOnScreen\(page, pc\);", spec)), 2, "「使える」を待つ 2 か所（STG-01 の輪・輪を回さない PC）は同じ 1 歩")
        self.assertEqual(len(re.findall(r"timeout: LIMIT\.usable", spec)), 1, "上限は usableOnScreen の 1 か所")
        self.assertRegex(spec, r'await expect\(\s*page\.getByRole\("dialog", \{ name: "PC をつなぐ" \}\),\s*"[^"]+",?\s*\)\.toHaveCount\(0\);',
                         "使えるになると、つなぐ小窓が自分で閉じる")
        auth = code(AUTH)
        self.assertRegex(auth, r"const MOVE_MS = 30_000;", "画面が移るのを待つのは 30 秒まで（止められなければ赤）")
        self.assertEqual(len(re.findall(r"timeout: MOVE_MS", auth)), 5, "付けるまで進めないに移る・離れる・続けた先・6 けたを聞かれる・ログインを離れる")

    def test_K1551_FM_011_checks_catch_the_old_shapes(self) -> None:
        old = ('export async function throughTwoFactor(page: Page, p: Person): Promise<void> {\n'
               '  if (pathOf(page) !== "/mfa-setup") return;\n  await page.locator(".k-auth-choice").click();\n}\n')
        self.assertTrue(skips_gate(old), "前の形（道を 1 回見て素通り）を見つける")
        self.assertTrue(skips_gate("export async function throughTwoFactor() {\n  await page.click();\n}\n"), "待たない形を見つける")
        early = ('export async function throughTwoFactor() {\n  if (x) return "";\n'
                 '  await expect.poll(() => pathOf(page), { timeout: 1 }).toBe(MFA_SETUP);\n}\n')
        self.assertTrue(skips_gate(early), "待つ前に戻る形を見つける")
        self.assertFalse(skips_gate(fn_body(code(AUTH), "throughTwoFactor") or ""), "今の形は通す")
        import tempfile  # noqa: PLC0415
        with tempfile.TemporaryDirectory() as d:
            planted = pathlib.Path(d)
            (planted / "lib").mkdir()
            (planted / "lib" / "mfa-gate.ts").write_text('export const MFA_SETUP_PATH = "/mfa-setup-v2";\n', encoding="utf-8")
            self.assertEqual(missing([SCREEN[0]], planted), ['lib/mfa-gate.ts に MFA_SETUP_PATH = "/mfa-setup"'], "画面の字が替われば赤")
            self.assertEqual(len(missing(SCREEN[1:3], planted)), 2, "画面のファイルが無ければ赤（読めないのに緑にしない）")


if __name__ == "__main__":
    unittest.main(verbosity=2)
