#!/usr/bin/env python3
"""K-1556 の形の試験：段 6 の統合テスト（apps/e2e/staging/k773-f5.spec.ts）と道具（_lib/f5-steps.ts）を本線の画面に合わせた所が、
次に画面が替わったときにもチケットの CI で赤になるかを見る。行 ID は K1556-FM-NNN。

staging の回（main から手で起こす staging-e2e.yml）は版の PR の全部の CI で流れないので、画面の名前が替わっても staging の試験の
locator はどこも赤にならなかった（v1.0.5.2 の staging-findings.md「なぜ今まで分からなかったか」）。この試験は staging にはつながず、
字を読むだけで次を見る：
  001 入り方は auth-steps.ts の 1 か所（enterWithTwoFactor）を読み、/mfa-setup に止められるのを待ってから 2 段階を付ける（道を 1 回だけ見て素通りしない）
  002 やったことの行は「題名を含む行（li）の中のチケットの番号のリンク」で押す
  003 試験と道具が当てる画面の名前・字が、本線の画面のコード（apps/web）に在る
  004 試験と道具が読む道具の名前（import）が、読む先のファイルに在る（K-1551 が共通の歩を直しても名前がずれない）
  005 003・004 の見張りが、無い名前・無い口を見逃さない（空で緑にしない）
チケットの CI（G65）で流れる"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
STAGING = ROOT / "apps" / "e2e" / "staging"
SPEC = STAGING / "k773-f5.spec.ts"
STEPS = STAGING / "_lib" / "f5-steps.ts"
AUTH = STAGING / "_lib" / "auth-steps.ts"
WEB = ROOT / "apps" / "web"
WEB_DIRS = ("features", "components", "app", "lib")   # 画面のコード（下絵の (dev)・試験は読まない）
MIN_NAMES = 12                                         # 当てる名前を読めた数の下限（読めずに 0 件で緑にしない）

# 試験と道具が画面に当てる名前・字：name: "…"・getByLabel("…")・getByText("…")・hasText: "…"・h1(page, "…")（${…} を含む字と正規表現は読まない）
NAME_RX = re.compile(r"""(?:\bname:\s*|getByLabel\(\s*|getByText\(\s*|hasText:\s*|h1\(\s*page,\s*)"([^"$\\]+)\"""")
# 試験の頭の文言（const MSG = { … } as const）の字の値
MSG_RX = re.compile(r"const MSG = \{(.*?)\} as const;", re.S)
MSG_VALUE_RX = re.compile(r"""^\s*\w+:\s*"([^"$\\]+)",""", re.M)
IMPORT_RX = re.compile(r"""import\s*\{([^}]*)\}\s*from\s*["'](\.[^"']+)["']""", re.S)


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code(text: str) -> str:
    """注釈（// の行と行末の // …・/* … */）を除いた中身。注釈に書いた説明の字で緑にも赤にもしない"""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines())


def function_body(text: str, name: str) -> str:
    """export async function <name>(…) { … } の中身（次の行頭の } まで）"""
    m = re.search(rf"^export async function {name}\(.*?\n\}}\n", text, flags=re.S | re.M)
    if not m:
        raise AssertionError(f"関数 {name} が無い")
    return m.group(0)


def test_body(text: str, row: str) -> str:
    return text.split(f'test("{row}', 1)[1].split("\ntest(", 1)[0]


def names_in(text: str) -> list[str]:
    """画面に当てる名前・字（注釈を除いた中身から）"""
    body = code(text)
    out = set(NAME_RX.findall(body))
    m = MSG_RX.search(body)
    if m:
        out |= set(MSG_VALUE_RX.findall(m.group(1)))
    return sorted(out)


def web_sources() -> str:
    """本線の画面のコード（apps/web の features・components・app・lib の .ts・.tsx。(dev) の下絵・試験は除く）。
    注釈は除く（字を替えた後に前の字を注釈に残しても、在ると数えない）"""
    parts = []
    for d in WEB_DIRS:
        for p in sorted((WEB / d).rglob("*")):
            rel = p.relative_to(WEB).as_posix()
            if p.suffix not in (".ts", ".tsx") or "(dev)" in rel or re.search(r"\.(test|spec)\.tsx?$", rel):
                continue
            parts.append(code(read(p)))
    return "\n".join(parts)


def templates(src: str) -> list[re.Pattern[str]]:
    """画面のコードの `…${…}…` の字を、${…} を「何か 1 字以上」にした形にする（「確認のコード ${i + 1} けた目」など、組み立てる名前）"""
    out = []
    for t in re.findall(r"`([^`]*\$\{[^`]*)`", src):
        pieces = re.split(r"\$\{[^}]*\}", t)
        if sum(len(x.strip()) for x in pieces) < 2:
            continue
        out.append(re.compile("^" + ".+?".join(re.escape(x) for x in pieces) + "$"))
    return out


def missing_on_screen(names: list[str], src: str) -> list[str]:
    """画面のコードに字のまま無く、組み立てる形にも当たらない名前"""
    tpl = None
    out = []
    for n in names:
        if n in src:
            continue
        tpl = templates(src) if tpl is None else tpl
        if not any(t.match(n) for t in tpl):
            out.append(n)
    return out


def exported(text: str) -> set[str]:
    body = code(text)
    out = set(re.findall(r"^export\s+(?:async\s+)?(?:function|const|let|interface|type|class)\s+(\w+)", body, flags=re.M))
    for group in re.findall(r"^export\s*\{([^}]*)\}", body, flags=re.M):
        out |= {x.split(" as ")[-1].strip() for x in group.split(",") if x.strip()}
    return out


def missing_imports(path: pathlib.Path, text: str) -> list[str]:
    """相対の import の名前のうち、読む先のファイルが export していないもの（「<名前> ← <先>」）"""
    out = []
    for names, target in IMPORT_RX.findall(code(text)):
        dest = (path.parent / target).with_suffix(".ts")
        have = exported(read(dest)) if dest.is_file() else set()
        for n in names.split(","):
            n = re.sub(r"^\s*type\s+", "", n).split(" as ")[0].strip()
            if n and n not in have:
                out.append(f"{n} ← {target}")
    return out


class F5StagingFollowsScreen(unittest.TestCase):
    def test_K1556_FM_001_enters_through_shared_two_factor(self) -> None:
        steps = code(read(STEPS))
        body = code(function_body(read(STEPS), "signUpAndEnter"))
        self.assertNotRegex(steps, r"function\s+throughTwoFactor\b", "2 段階を付ける歩を自分で持たない（前の歩は /mfa-setup を素通りし、付ける画面の字も前のままだった）")
        self.assertNotIn('!== "/mfa-setup"', steps, "道を 1 回だけ見て決める形を残さない")
        self.assertRegex(steps, r'import\s*\{[^}]*\benterWithTwoFactor\b[^}]*\}\s*from\s*"\./auth-steps"', "入り方は auth-steps.ts の 1 か所を読む")
        self.assertEqual(body.count("await enterWithTwoFactor(page, link!, me)"), 1, "登録の確認のリンクで、2 段階を付けて入る（1 回）")
        self.assertNotIn("page.goto(", body, "リンクを開くのも auth-steps.ts（自分で開いて「続ける」を押す道を残さない）")
        self.assertLess(body.index("enterWithTwoFactor("), body.rindex('.toBe("/tickets")'), "付け終わると使い始めの画面（/tickets）へ入る")
        auth = code(function_body(read(AUTH), "throughTwoFactor"))
        self.assertNotIn('!== "/mfa-setup"', auth, "読む先の歩も道を 1 回だけ見て戻らない（K-1551）")
        wait = re.search(r"expect\s*\.poll\(\(\) => pathOf\(page\)[^;]*?\.toBe\((?:MFA_SETUP|\"/mfa-setup\")\)", auth, flags=re.S)
        self.assertIsNotNone(wait, "読む先の歩は /mfa-setup に止められるのを待つ（上限つき・止められなければ赤）")
        self.assertLess(wait.end(), auth.index(".k-auth-choice"), "待ってから付ける画面を押す")

    def test_K1556_FM_002_done_row_link_by_ticket_number(self) -> None:
        body = code(test_body(read(SPEC), "K773-STG-03"))
        self.assertNotRegex(body, r'getByRole\("link"\)\s*\.or\(', "題名で絞ったリンクか押せる物を探さない（リンクの名前は番号だけで題名を含まない）")
        self.assertRegex(body, r'const row = page\.getByRole\("listitem"\)\.filter\(\{ hasText: shared\.title! \}\)\.last\(\);',
                         "行は題名を含む li の内側（後ろ）")
        self.assertRegex(body, r'const link = row\.getByRole\("link"\);', "押すのは行の中のリンク（チケットの番号）")
        self.assertRegex(body, r"expect\(link[^)]*\)\.toHaveCount\(1\)", "行のリンクは 1 つ")
        self.assertRegex(body, r"await link\.click\(\);\s*await expect\.poll\(\(\) => pathOf\(page\)[^)]*\)\.toBe\(`/tickets/\$\{shared\.ticketId\}`\)",
                         "押すとそのチケットの詳細（/tickets/<id>）へ移る")

    def test_K1556_FM_003_names_exist_on_screen(self) -> None:
        src = web_sources()
        self.assertGreater(len(src), 100_000, "画面のコードを読めている")
        for p in (SPEC, STEPS):
            names = names_in(read(p))
            self.assertEqual(missing_on_screen(names, src), [], f"{p.name}：当てる名前・字が本線の画面のコードに無い（画面が替わったら試験と道具を直す）")
        total = len(set(names_in(read(SPEC))) | set(names_in(read(STEPS))))
        self.assertGreaterEqual(total, MIN_NAMES, f"当てる名前を {MIN_NAMES} 以上読めている（読めずに緑にしない）")

    def test_K1556_FM_004_imports_exist_in_tools(self) -> None:
        for p in (SPEC, STEPS):
            self.assertEqual(missing_imports(p, read(p)), [], f"{p.name}：読む道具の名前が読む先に無い")
        self.assertGreaterEqual(len(IMPORT_RX.findall(code(read(SPEC)))), 3, "試験は道具（bridge・f5-steps・site・steps）を読む")

    def test_K1556_FM_005_watchers_do_not_miss(self) -> None:
        src = 'const A = "あなたの承認を待っています";\nconst L = `確認のコード ${i + 1} けた目`;\n'
        fake = 'const MSG = {\n  a: "あなたの承認を待っています",\n  b: "どこにも無い字",\n  c: /正規表現は読まない/,\n} as const;\n' \
               'page.getByLabel("確認のコード 1 けた目"); page.getByText("無い見出し"); // name: "注釈の字は読まない"\n'
        names = names_in(fake)
        self.assertEqual(names, ["あなたの承認を待っています", "どこにも無い字", "無い見出し", "確認のコード 1 けた目"])
        self.assertEqual(missing_on_screen(names, src), ["どこにも無い字", "無い見出し"], "無い名前は出し、組み立てる名前は通す")
        self.assertEqual(missing_on_screen([], src), [], "名前が無ければ何も出さない（数の下限は 003 が見る）")
        commented = src + "// 注釈にだけ在る名前\n/* 注釈にだけ在る字 */\n"
        self.assertEqual(missing_on_screen(["注釈にだけ在る名前", "注釈にだけ在る字"], code(commented)), ["注釈にだけ在る名前", "注釈にだけ在る字"],
                         "画面のコードの注釈にだけ在る名前は無いとして出す（web_sources は注釈を除く）")
        tool = STAGING / "_lib" / "steps.ts"
        bad = 'import { h1, 無い名前, type Person } from "./_lib/steps";\nimport { x } from "./_lib/無いファイル";\n'
        self.assertEqual(missing_imports(STAGING / "k0-fake.spec.ts", bad), ["無い名前 ← ./_lib/steps", "x ← ./_lib/無いファイル"],
                         "読む先に無い名前・無いファイルを出す")
        self.assertIn("h1", exported(read(tool)), "export const を名前に数える")


if __name__ == "__main__":
    unittest.main(verbosity=2)
