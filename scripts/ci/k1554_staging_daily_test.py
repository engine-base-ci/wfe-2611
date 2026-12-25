#!/usr/bin/env python3
"""K-1554 の形の試験：staging の統合テスト K-596（apps/e2e/staging/k596-daily.spec.ts と _lib/daily-steps.ts）が本線の画面に合っていること。
① 2 段階を付ける道は _lib/auth-steps.ts の enterWithTwoFactor 1 か所だけ（daily-steps.ts は写しを持たない・A の素通りの元）
② 期限は詳細の属性の日付の欄（K-1455）→ 期限を変える小窓（K-484）の道で変える（前の「期限を変える」ボタンは本線に無い）
③ 道具と試験が引く画面の字が、本線の画面のコード（apps/web の製品の置き場・packages/errors の文の正本）に在る（画面を替えたらここが赤）
staging にはつながない。行 ID は K1554-DLY-NNN。チケットの CI（G65）と、画面の置き場を替えた束の CI（ci_scope.d/K-1554.json の data_links）で流れる"""
from __future__ import annotations

import json
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
STAGING = ROOT / "apps" / "e2e" / "staging"
SPEC = STAGING / "k596-daily.spec.ts"
STEPS = STAGING / "_lib" / "daily-steps.ts"
SCOPE = ROOT / "scripts" / "ci" / "ci_scope.d" / "K-1554.json"
G65 = ROOT / "scripts" / "ci" / "g65.d" / "K-1554.txt"
WEB = "apps/web/"
MIN_PRODUCT_FILES = 300   # 本線の apps/web の製品の置き場の .ts・.tsx は 1,000 本を超える。読めた数がこれより少なければ空で緑にしない

# 道具・試験が引く字（左）と、本線の画面のコードに在るはずの字（右）と、その置き場。画面を替えたら、道具とこの表を一緒に直す
SCREEN_WORDS: list[tuple[str, str, str, str]] = [
    # (行の名前, 道具か試験の字, 画面のコードの字, 置き場)
    ("待つ画面の見出し", '"確認メールを送りました"', "<h1>確認メールを送りました</h1>", "apps/web/features/F1/sign-up/signup-waiting.tsx"),
    ("外枠の鈴の名前", "/^お知らせ（\\d+ 件）$/", "`お知らせ（${notices} 件）`", "apps/web/components/k/shell.tsx"),
    ("お知らせの箱", 'name: "お知らせ", exact: true', 'aria-label="お知らせ"', "apps/web/features/F7/notice/notice-panel.tsx"),
    ("承認待ちのお知らせの文", '"の確認が終わり、あなたの承認を待っています"', "の確認が終わり、あなたの承認を待っています`", "apps/web/features/F7/notice/notice-text.ts"),
    ("承認待ちの帯の題", '"あなたの承認を待っています"', 'waitingMe: "あなたの承認を待っています"', "apps/web/features/F5/approve-complete/decide.tsx"),
    ("探す欄", '"チケット・ナレッジ・決定を探す"', 'placeholder="チケット・ナレッジ・決定を探す"', "apps/web/components/k/shell.tsx"),
    ("探すの箱", 'name: "探す", exact: true', 'aria-label="探す"', "apps/web/features/F7/search/search-panel.tsx"),
    ("探して 0 件", '"に合うものがありません"', "」に合うものがありません`", "apps/web/features/F7/search/search-panel.tsx"),
    ("状態の札「完了以外」", 'name: "完了以外", exact: true', 'STAGE_NOT_DONE = "完了以外"', "apps/web/features/F4/ticket-list/filter-bar.tsx"),
    ("状態の札の押した印", '"aria-pressed", "true"', "aria-pressed={value.stage === name}", "apps/web/features/F4/ticket-list/filter-bar.tsx"),
    ("保存の小窓の題", 'name: "検索条件を保存"', 'title="検索条件を保存"', "apps/web/features/F7/saved/save-view-dialog.tsx"),
    ("保存の小窓の名前の欄", 'name: "名前", exact: true', 'label="名前"', "apps/web/features/F7/saved/save-view-dialog.tsx"),
    ("保存の小窓のボタン", 'name: "保存する", exact: true', "保存する\n", "apps/web/features/F7/saved/save-view-dialog.tsx"),
    ("左のメニュー", 'name: "メニュー", exact: true', '<nav aria-label="メニュー"', "apps/web/components/k/shell.tsx"),
    ("詳細の期限の欄", "name: /^期限 ", 'label="期限"', "apps/web/features/F7/due/due-slot.tsx"),
    ("日付の欄の引き金の名前（題と値）", "name: /^期限 \\d{2}\\/\\d{2}/", "aria-labelledby={`${p.name}-label ${p.name}-value`}", "apps/web/components/k/date-field.tsx"),
    ("日付の欄の小窓", '"期限を選ぶ"', "aria-label={`${p.label}を選ぶ`}", "apps/web/components/k/date-field.tsx"),
    ("日付の欄のすぐ決める（字と日付がすき間なしで続く）", "\\\\s*\\\\d{2}/\\\\d{2}", "<small>{mmddWeek(q.ymd)}</small>", "apps/web/components/k/date-field.tsx"),
    ("すぐ決めるの「明日」", 'changeDue(page, "明日"', '{ label: "明日", ymd: addDays(today, 1) }', "apps/web/features/F4/due/dates.ts"),
    ("期限を変える小窓", 'name: "期限を変える", exact: true', 'aria-label="期限を変える"', "apps/web/features/F7/due/due-popover.tsx"),
    ("期限を変える理由", 'name: "理由"', 'label="理由"', "apps/web/features/F7/due/due-popover.tsx"),
    ("期限を変えるボタン", "/^\\d{2}\\/\\d{2} にする$/", "{`${mmdd(picked)} にする`}", "apps/web/features/F7/due/due-popover.tsx"),
    ("期限を変えた知らせ", "`期限を ${due.shown} に変えました`", "`期限を ${label(due_on)} に変えました`", "apps/web/features/F7/due/use-due-change.ts"),
    ("期限の画面の字 MM/DD", "`${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`", "`${day.slice(5, 7)}/${day.slice(8, 10)}`", "apps/web/features/F7/due/due-dates.ts"),
    ("詳細の「…」", 'name: "ほかの操作"', '<MenuTrigger label="ほかの操作"', "apps/web/features/F4/detail-more/views.tsx"),
    ("「…」の「消す」", 'name: "消す", exact: true', '{ key: "delete", label: "消す"', "apps/web/features/F4/detail-more/views.tsx"),
    ("消す小窓の題", '"このチケットを消しますか"', 'title="このチケットを消しますか"', "apps/web/features/F7/delete/delete-dialogs.tsx"),
    ("消した知らせ", '"を消しました"', "`${info.number} を消しました`", "apps/web/features/F7/delete/use-ticket-delete.ts"),
    ("消した知らせの「元に戻す」", 'name: "元に戻す", exact: true', 'UNDO_LABEL = "元に戻す"', "apps/web/features/F7/delete/undo-toast.tsx"),
    ("見つからない画面の文", '"見つかりませんでした。消されたか、見る権限が無いかもしれません"',
     '"message": "見つかりませんでした。消されたか、見る権限が無いかもしれません"', "packages/errors/src/catalog.ts"),
]


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code(path: pathlib.Path) -> str:
    """注釈（// の行と行末の // …・/* … */）を除いた中身。注釈に書いた説明の字で緑にしない"""
    text = re.sub(r"/\*.*?\*/", "", read(path), flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines())


def product_files(root: pathlib.Path) -> list[str]:
    """本線の画面の製品の置き場（apps/web の .ts・.tsx。下絵 (dev)・試験・生成の手前の物を除く）と文の正本"""
    out = subprocess.run(["git", "ls-files", "-z", "--", "apps/web", "packages/errors/src/catalog.ts"], cwd=root,
                         capture_output=True, text=True, check=True).stdout
    keep = []
    for f in (x for x in out.split("\0") if x):
        if not f.endswith((".ts", ".tsx")):
            continue
        if re.search(r"/\(dev\)/|/tests?/|\.test\.|\.spec\.|/node_modules/|\.next/", f):
            continue
        keep.append(f)
    return keep


def missing_words(table: list[tuple[str, str, str, str]], steps_text: str, files: dict[str, str]) -> list[str]:
    """表の行ごとに：道具か試験に左の字が無い・置き場が製品の置き場に無い・置き場に右の字が無い、を並べる（空なら合っている）"""
    bad = []
    for name, used, shown, place in table:
        if used not in steps_text:
            bad.append(f"{name}：道具・試験に「{used}」が無い（表と道具がずれた）")
        if place not in files:
            bad.append(f"{name}：置き場 {place} が本線の製品の置き場に無い（画面が移った）")
        elif shown not in files[place]:
            bad.append(f"{name}：{place} に「{shown}」が無い（画面の字が替わった。道具と表を今の画面に合わせる）")
    return bad


class DailyStagingFitsScreen(unittest.TestCase):
    def test_K1554_DLY_001_two_factor_only_in_auth_steps(self) -> None:
        steps = code(STEPS)
        for banned, why in {
            r"createHmac|totpOf|\bthroughTwoFactor\b": "2 段階の写し（totpOf・throughTwoFactor）",
            r"/mfa-setup|k-auth-choice|k-auth-secret|確認のコード 1 けた目": "付けるまで進めないの画面を自分で操作する字",
            r"node:crypto": "鍵を作る部品",
        }.items():
            self.assertNotRegex(steps, banned, f"daily-steps.ts は {why} を持たない（auth-steps.ts の 1 か所を使う）")
        self.assertRegex(steps, r'import \{[^}]*\benterWithTwoFactor\b[^}]*\} from "\./auth-steps";',
                         "enterWithTwoFactor を _lib/auth-steps.ts から読む")
        body = steps.split("export async function signUpAndEnter", 1)[1].split("\nexport ", 1)[0]
        self.assertEqual(len(re.findall(r"\benterWithTwoFactor\(", body)), 1, "signUpAndEnter が 1 回だけ呼ぶ")
        self.assertRegex(body, r"verifyLink\([\s\S]*await enterWithTwoFactor\(page, link!, me\);\s*return status;",
                         "メールのリンクを読んだ後に、そのリンクとその人で入り、登録の口の番号を返す")
        self.assertNotRegex(body, r"page\.goto\(|\"続ける\"|登録できました",
                            "リンクを開く・続けるは enterWithTwoFactor の中だけ（2 か所で操作しない）")
        self.assertNotRegex(code(SPEC), r"\b(throughTwoFactor|totpOf)\b|/mfa-setup", "試験も 2 段階を自分で付けない")

    def test_K1554_DLY_002_due_through_date_field(self) -> None:
        steps = code(STEPS)
        body = steps.split("export async function changeDue", 1)[1].split("\nexport ", 1)[0]
        order = [
            r'getByRole\("button", \{ name: /\^期限 \\d\{2\}\\/\\d\{2\}/ \}\)\.click\(\)',
            r'getByRole\("dialog", \{ name: "期限を選ぶ", exact: true \}\)',
            r"new RegExp\(`\^\$\{pick\}",
            r"toHaveCount\(0\)",
            r'getByRole\("dialog", \{ name: "期限を変える", exact: true \}\)',
            r'getByRole\("textbox", \{ name: "理由" \}\)\.fill\(reason\)',
            r'pressAndAnswer\(page, submit, "PATCH", TICKET_RE\)',
        ]
        at = 0
        for rx in order:
            m = re.compile(rx).search(body, at)
            self.assertIsNotNone(m, f"changeDue が順に持つ：{rx}")
            at = m.end()
        self.assertNotRegex(steps, r'getByRole\("button", \{ name: "期限を変える"',
                            "前の「期限を変える」ボタンは本線に無い（K-1455 で日付の欄になった）")
        self.assertRegex(body, r"Promise<DueChanged>", "口の番号と押した日（MM/DD）を返す")
        self.assertEqual(re.findall(r"TICKET_RE = (/[^\n]+/);", steps),
                         ["/^\\/api\\/v1\\/tickets\\/[^/]+$/"], "期限の口は PATCH /api/v1/tickets/:id（updateTicket）")

    def test_K1554_DLY_003_screen_words_exist_on_mainline(self) -> None:
        files = {f: (ROOT / f).read_text(encoding="utf-8", errors="replace") for f in product_files(ROOT)}
        steps_text = code(STEPS) + "\n" + code(SPEC)
        self.assertEqual(missing_words(SCREEN_WORDS, steps_text, files), [], "道具と試験が引く字が本線の画面に在る")

    def test_K1554_DLY_004_checker_is_not_vacuous(self) -> None:
        files = product_files(ROOT)
        self.assertGreaterEqual(len([f for f in files if f.startswith(WEB)]), MIN_PRODUCT_FILES,
                                "本線の画面の製品の置き場を読めた（空で緑にしない）")
        self.assertFalse(any("/(dev)/" in f or "/tests/" in f for f in files), "下絵（(dev)）と画面の試験は照らす先に入れない")
        fake = {"apps/web/x.tsx": 'aria-label="お知らせ"'}
        table = [("在る", '"お知らせ"', 'aria-label="お知らせ"', "apps/web/x.tsx"),
                 ("字が替わった", '"お知らせ"', 'aria-label="通知"', "apps/web/x.tsx"),
                 ("移った", '"お知らせ"', 'aria-label="お知らせ"', "apps/web/y.tsx"),
                 ("道具に無い", '"鈴"', 'aria-label="お知らせ"', "apps/web/x.tsx")]
        bad = missing_words(table, 'name: "お知らせ"', fake)
        self.assertEqual(len(bad), 3, f"字の替わり・置き場の移り・表と道具のずれを 1 つずつ拾う：{bad}")
        self.assertTrue(bad[0].startswith("字が替わった：") and bad[1].startswith("移った：") and bad[2].startswith("道具に無い："))
        self.assertGreaterEqual(len(SCREEN_WORDS), 30, "表は道具と試験が引く画面の字を全部持つ（減らさない）")

    def test_K1554_DLY_005_due_checked_by_answer_not_by_look(self) -> None:
        # 期限の段だけ（注釈の見出し「// 期限を変える」から「// 消す」の前まで）を、注釈を除いて見る
        part = read(SPEC).split("// 期限を変える", 1)[1].split("// 消す", 1)[0]
        body = "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in part.splitlines())
        self.assertRegex(body, r"const before = jstYmd\(Date\.now\(\), 1\);[\s\S]*changeDue\(page, \"明日\"[\s\S]*const after = jstYmd\(Date\.now\(\), 1\);",
                         "明日は押す前と後で 1 回ずつ読む（日本の 0 時をまたぐ回）")
        self.assertRegex(body, r'expect\(due\.status[^)]*\)\.toBe\(200\)', "口が 200")
        self.assertRegex(body, r"\[mmddOf\(before\), mmddOf\(after\)\][^\n]*\.toContain\(due\.shown\)", "押した日が明日")
        self.assertRegex(body, r"getByText\(`期限を \$\{due\.shown\} に変えました`\)", "知らせは押した日で出る（形でなく字で比べる）")
        self.assertRegex(body, r"expect\s*\.poll\([\s\S]*readAs\(page, `/tickets/\$\{t\}`\)[\s\S]*due_on[\s\S]*\.toMatch\(new RegExp\(`\^\(\$\{before\}\|\$\{after\}\)\$`\)\)",
                         "別の GET の読み直しで期限が明日になるまで待つ（画面の知らせから裏の終わりを推さない）")

    def test_K1554_DLY_006_jst_dates(self) -> None:
        src = code(STEPS)
        m = re.search(r"export const jstYmd = \(at: number, days = 0\): string =>\s*([^;]+);", src)
        n = re.search(r"export const mmddOf = \(ymd: string\): string => ([^;]+);", src)
        self.assertIsNotNone(m, "jstYmd(at, days) が在る")
        self.assertIsNotNone(n, "mmddOf(ymd) が在る")
        script = (f"const jstYmd = (at, days = 0) => {m.group(1)}; const mmddOf = (ymd) => {n.group(1)};"
                  " const at = Date.UTC(2030, 0, 1, 14, 59, 59);"   # 日本の 2030-01-01 23:59:59
                  " process.stdout.write(JSON.stringify([jstYmd(at), jstYmd(at, 1), jstYmd(at + 2000, 1), jstYmd(Date.UTC(2030, 11, 31, 3), 1), mmddOf('2030-02-03')]));")
        out = subprocess.run(["node", "-e", script], text=True, capture_output=True, cwd=ROOT, check=True).stdout
        self.assertEqual(json.loads(out), ["2030-01-01", "2030-01-02", "2030-01-03", "2031-01-01", "02/03"],
                         "日本の暦の日（0 時の前後・年の境目）と画面の字 MM/DD")

    def test_K1554_DLY_007_quick_pick_name(self) -> None:
        m = re.search(r"new RegExp\(`\^\$\{pick\}((?:[^`])*)`\)", code(STEPS))
        self.assertIsNotNone(m, "すぐ決めるの名前は pick と日付で引く")
        rx = re.compile("^明日" + m.group(1).replace("\\\\", "\\"))
        for name in ("明日12/15（月）", "明日 12/15（月）"):
            self.assertIsNotNone(rx.search(name), f"すき間の有無に依らず当たる：{name}")
        for name in ("明日", "今日12/14（日）", "明日まで"):
            self.assertIsNone(rx.search(name), f"ほかの日・日付の無い字に当たらない：{name}")

    def test_K1554_DLY_008_runs_when_screen_changes(self) -> None:
        self.assertEqual([ln.strip() for ln in read(G65).splitlines() if ln.strip()],
                         ["python3 scripts/ci/k1554_staging_daily_test.py"], "G65 の置き場に 1 行 1 命令")
        scope = json.loads(read(SCOPE))
        links = [l for l in scope.get("data_links", []) if "scripts/ci/k1554_staging_daily_test.py" in l.get("tests", [])]
        self.assertEqual(len(links), 1, "この試験を流す線が 1 つ")
        paths = links[0]["paths"]
        want = {place for *_, place in SCREEN_WORDS} | {"apps/e2e/staging/k596-daily.spec.ts", "apps/e2e/staging/_lib/daily-steps.ts"}
        self.assertEqual(sorted(paths), sorted(want),
                         "線の置き場は表の画面の置き場と道具・試験だけ（足りない・余り・作り物の道は赤。表の置き場を替えた束の CI でこの試験が流れる）")
        for p in paths:
            self.assertTrue((ROOT / p).is_file(), f"{p}：実在する置き場")
        self.assertIn("scripts/ci/k1554_staging_daily_test.py", scope.get("reads_ok", {}), "ファイルを読む訳が在る")

    def test_K1554_DLY_009_pc_usable_by_row(self) -> None:
        # PC をつないだ確かめは共通の歩 pcRow・pcPill（行の札が「使える」・行の data-state が live）で見る。liveOn は前の名前で次の版で消す
        spec = code(SPEC)
        self.assertNotRegex(spec, r"\bliveOn\b", "liveOn（前の名前・新しく使わない）を使わない")
        self.assertRegex(spec, r"pcRow\(page, pc\.label\)", "PC の行は pcRow(page, pc.label) で引く")
        self.assertRegex(spec, r"pcPill\(", "行の札は pcPill で見る")
        self.assertRegex(spec, r'toHaveAttribute\("data-state", "live"\)', "行は生きている（data-state が live）")


if __name__ == "__main__":
    unittest.main(verbosity=2)
