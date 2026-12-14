#!/usr/bin/env python3
"""K-1557 の形の試験：staging の統合テスト K-846（段 11・招く・役割・止める・外す）と K-418（段 9・引き継ぎ・配る）の道具と試験が、
本線の画面のコードと同じ部品・同じ字を使っていること。行 ID は K1557-FM-NNN。

起き（v1.0.5.2・staging-findings.md の C・E）：選ぶ欄が共通の KSelect（Base UI の button role=combobox）に替わり、確かめの小窓が部品 Confirm
（role=alertdialog）なのに、staging の道具は素の <select> の selectOption と role=dialog のままだった。staging の試験は main から手で起こす回でしか
流れないので、画面を替えたチケットの CI はどこも赤にならなかった。ここは staging につながず、道具・試験の字と画面のコードの字を突き合わせ、
チケットの CI と版の全部の回（G65）で、ずれを赤にする。画面のコードを読むだけで、画面も口も DB も動かさない"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
STAGING = ROOT / "apps" / "e2e" / "staging"
STEPS = STAGING / "_lib" / "f10-steps.ts"
SPEC_846 = STAGING / "k846-f10.spec.ts"
SPEC_418 = STAGING / "k418-handover.spec.ts"
WEB = ROOT / "apps" / "web"
F10 = WEB / "features" / "F10"
G65 = ROOT / "scripts" / "ci" / "g65.d" / "K-1557.txt"
NAME = re.compile(r'getByRole\(\s*"(alertdialog|dialog)",\s*\{\s*name:\s*("(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|/(?:[^/\\\n]|\\.)+/)')
CONFIRM = re.compile(r"<Confirm\b(.*?)/>", re.S)
TITLE = re.compile(r'title=(?:"([^"]*)"|\{`([^`]*)`\})')

# 試験と道具の字 ↔ 画面のコードの字（どちらも在ること。画面の字が替わったら、ここが赤になって staging の試験を直す元になる）
WORDS_846 = [
    ("に招待を送り直しました。7 日のあいだ入れます", "features/F10/members/use-invite-rows.ts", "に招待を送り直しました。7 日のあいだ入れます"),
    ("への招待を取り消しました", "features/F10/members/use-invite-rows.ts", "への招待を取り消しました"),
    ("送り直しました ・ あと 7 日", "features/F10/members/person-row.tsx", "送り直しました ・ あと ${r.invitedLeft}"),
    ("この招待は見つかりません", "features/F2/invite/views.tsx", 'title="この招待は見つかりません"'),
    ("この招待は取り消されています", "features/F2/invite/views.tsx", 'title="この招待は取り消されています"'),
    (" を一時的に止めました", "features/F10/member/detail-dialogs.tsx", 'done: "を一時的に止めました"'),
    ("一時的に止まっています", "features/F10/member/views.tsx", 'title="一時的に止まっています"'),
    (" を戻しました", "features/F10/member/detail-dialogs.tsx", 'done: "を戻しました"'),
    ("の役割を マネージャー にしました", "features/F10/invite/members-page.tsx", "の役割を ${to} にしました"),
    ("さんを外しました。担当のチケット 1 件は", "features/F10/member/use-member-remove.ts", ("さんを外しました。${moved}", "担当のチケット ${n} 件は ${")),
    ("さんに移りました", "features/F10/member/use-member-remove.ts", "さんに移りました"),
    ("メールを変えました", "features/F10/account/dialogs.tsx", 'title: "メールを変えました"'),
    ("このリンクはもう使いました", "features/F10/account/dialogs.tsx", 'title: "このリンクはもう使いました"'),
]
WORDS_418 = [
    ("の返事を待っています（渡し中）", "features/F8/handover/band-of.tsx", "さんの返事を待っています（渡し中）"),
    ("から、引き継いでほしいと頼まれています", "features/F8/handover/band-of.tsx", "さんから、引き継いでほしいと頼まれています"),
    ("担当者になりました", "features/F8/handover/band-of.tsx", 'title="担当者になりました"'),
    ("が引き継ぎました", "features/F8/handover/band-of.tsx", "さんが引き継ぎました"),
    ("から配られました", "features/F8/handover/band-of.tsx", "さんから配られました"),
    ("に配り中", "features/F8/handover/band-of.tsx", "グループ「${who}」に配り中"),
]
MAIL_418 = ("引き継ぎの頼みが届きました", ROOT / "apps" / "api" / "src" / "features" / "F8" / "handovers" / "mail.ts")


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code(text: str) -> str:
    """注釈（// の行と行末の // …・/* … */）を除いた中身。注釈に書いた説明の字で緑にも赤にもしない"""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines())


def norm(s: str) -> str:
    """字の型をそろえる：${…} は「{}」・正規表現の頭と尻（^ $）と囲み（/ /）・引用は外す"""
    s = s.strip()
    if len(s) >= 2 and s[0] == s[-1] and s[0] in "\"`/":
        s = s[1:-1]
    return re.sub(r"\$\{[^}]*\}", "{}", s).strip("^$")


def confirm_titles(files: list[pathlib.Path]) -> set[str]:
    """部品 Confirm（role=alertdialog）の題（${…} は「{}」）"""
    out: set[str] = set()
    for f in files:
        for block in CONFIRM.findall(read(f)):
            for m in TITLE.finditer(block):
                out.add(norm(m.group(1) if m.group(1) is not None else m.group(2)))
    return out


def dialog_names(text: str) -> list[tuple[str, str]]:
    """道具の getByRole("alertdialog"|"dialog", { name: … }) の（役・名前の型）"""
    return [(role, norm(name)) for role, name in NAME.findall(code(text))]


def kind_mismatches(text: str, titles: set[str]) -> list[str]:
    """確かめの小窓の役の取り違え：Confirm の題を role=dialog で探す・Confirm でない題を role=alertdialog で探す"""
    bad = []
    for role, name in dialog_names(text):
        hit = any(name == t or name.endswith(t) or t.endswith(name) for t in titles if len(min(name, t, key=len)) >= 6)
        if role == "dialog" and hit:
            bad.append(f"{name}：部品 Confirm の題なので role=alertdialog で探す")
        if role == "alertdialog" and not hit:
            bad.append(f"{name}：部品 Confirm の題に無い（role=alertdialog の小窓が画面に無い）")
    return bad


def native_selects(text: str) -> list[str]:
    """素の <select> の操作（共通の KSelect には効かない）"""
    return re.findall(r"\.selectOption\(", code(text))


def families(spec: str) -> list[list[str]]:
    """試験 1 本ごとの someone(tag, 名字) の名字の並び"""
    bodies = re.split(r"^test\(", spec, flags=re.M)[1:]
    return [re.findall(r'someone\(\s*"[^"]+",\s*"([^"]+)"\s*\)', b) for b in bodies]


def family_problems(spec: str) -> list[str]:
    out = []
    for i, fam in enumerate(families(spec), start=1):
        if not fam:
            out.append(f"{i} 本目：人を someone(tag, 名字) で作っていない")
        if len(set(fam)) != len(fam):
            out.append(f"{i} 本目：名字が重なる（{'・'.join(fam)}）。帯の名前で人を見分けられない")
        out += [f"{i} 本目：名字「{f}」が person の名前の頭（統合テスト）と同じ" for f in fam if f.startswith("統合テスト") or " " in f]
    bare = re.findall(r"\bperson\(\s*\"", code(spec))   # 人の札を直に書いた person("…")（someone の中は person(tag)）
    if bare:
        out.append(f"someone を通さない person( が {len(bare)} 件（帯の名前で人を見分けられない）")
    return out


def SCREEN_TSX() -> list[pathlib.Path]:
    """画面の部品の .tsx（試験と下絵を除く）"""
    return sorted([*(WEB / "features").rglob("*.tsx"), *(WEB / "components").rglob("*.tsx")])


def tool_classes(text: str) -> set[str]:
    """道具の page.locator("…") の中の画面の class（k- で始まる）"""
    out: set[str] = set()
    for sel in re.findall(r"""locator\(\s*(?:"([^"]*)"|'([^']*)')""", code(text)):
        out |= set(re.findall(r"\.(k-[\w-]+)", sel[0] or sel[1]))
    return out


def classes_missing(classes: set[str], files: list[pathlib.Path]) -> list[str]:
    """画面の部品（.tsx）に無い class。道具がその class を待つと staging の回で時間切れになる"""
    body = "\n".join(read(f) for f in files)
    return sorted(c for c in classes if not re.search(rf"(?<![\w-]){re.escape(c)}(?![\w-])", body))


def missing_words(spec: str, words: list[tuple[str, str, str | tuple[str, ...]]]) -> list[str]:
    """画面の字は 1 つか、組み立てで分かれた字の組（全部が在ること）。試験の字の固定の部分は、画面の側のどれかで見る"""
    out = []
    for mine, web_file, web_word in words:
        if mine not in spec:
            out.append(f"試験に「{mine}」が無い")
        path = WEB / web_file
        if not path.is_file():
            out.append(f"画面のコード {web_file} が無い")
            continue
        body = read(path)
        for w in (web_word,) if isinstance(web_word, str) else web_word:
            if w not in body:
                out.append(f"画面のコード {web_file} に「{w}」が無い（画面の字が替わった：staging の試験を合わせる）")
    return out


class StagingScreensShape(unittest.TestCase):
    def test_K1557_FM_001_runs_in_g65(self) -> None:
        self.assertTrue(G65.is_file(), "G65 の置き場（g65.d/K-1557.txt）に命令が在る")
        lines = [ln.strip() for ln in read(G65).splitlines() if ln.strip()]
        self.assertEqual(lines, ["python3 scripts/ci/k1557_staging_screens_test.py"], "1 行 1 命令・この形の試験だけ")

    def test_K1557_FM_002_heir_is_picked_from_kselect(self) -> None:
        steps = read(STEPS)
        self.assertEqual(native_selects(steps), [], "f10-steps.ts に素の <select> の selectOption が無い")
        self.assertRegex(code(steps), r'pickIn\(page, d\.getByRole\("combobox", \{ name: "全部の引き継ぎ先", exact: true \}\), heir\.name\)',
                         "全部の引き継ぎ先は ▾ を押して一覧の 1 つを押す")
        self.assertRegex(code(steps), r'getByRole\("option", \{ name: label, exact: true \}\)', "一覧の 1 つは role=option で選ぶ")
        remove = read(F10 / "member" / "dialog-remove.tsx")
        self.assertRegex(remove, r'<Select\s+name="heir-all"\s+label="全部の引き継ぎ先"', "画面の全部の引き継ぎ先は共通の Select")
        select = read(WEB / "components" / "k" / "select.tsx")
        self.assertIn("<KSelect", select, "共通の Select の中は KSelect")
        self.assertNotIn("<select", read(WEB / "components" / "k" / "kselect.tsx"), "KSelect は素の <select> を描かない")

    def test_K1557_FM_003_role_is_picked_from_kselect(self) -> None:
        steps = code(read(STEPS))
        self.assertIn('getByRole("combobox", { name: `${who.name}の役割`, exact: true })', steps, "役割の ▾ は「〇〇の役割」の選ぶ欄")
        self.assertIn("pressWithStepUp(page, option(page, role), \"PATCH\", ROLE_RE, me, secret)", steps,
                      "一覧の役割を押して、役割を変える口の答えを待つ")
        self.assertNotRegex(steps, r'"menuitem", \{ name: role|の役割を変える', "前の「役割を変える」のボタンとメニューの形を使わない")
        row = read(F10 / "members" / "person-row.tsx")
        self.assertRegex(row, r"<KSelect\b[^>]*?label=\{`\$\{r\.name\}の役割`\}", "画面の役割の ▾ は KSelect・名前は「〇〇の役割」")

    def test_K1557_FM_004_confirm_dialogs_are_alertdialogs(self) -> None:
        titles = confirm_titles(sorted(F10.rglob("*.tsx")))
        self.assertTrue({"招待を取り消しますか", "{} さんを一時的に止めますか", "{} さんを戻しますか"} <= titles,
                        "画面の招待を取り消す・止める・戻すの確かめは部品 Confirm（role=alertdialog）")
        self.assertEqual(kind_mismatches(read(STEPS), titles), [], "f10-steps.ts の小窓の役が画面の部品と合う")
        alert = [n for r, n in dialog_names(read(STEPS)) if r == "alertdialog"]
        self.assertEqual(sorted(alert), sorted(["招待を取り消しますか", "{} さんを一時的に止めますか", "{} さんを戻しますか"]),
                         "止める・戻すの小窓は、止める人の名前の入った題で選ぶ（正規表現の尻だけで選ばない）")
        spec = code(read(SPEC_846))
        self.assertIn("suspendButton(page, b)", spec, "試験は止める人（2 人目）の小窓を選ぶ")
        self.assertIn("resumeButton(page, b)", spec, "試験は戻す人（2 人目）の小窓を選ぶ")

    def test_K1557_FM_005_members_groups_opened(self) -> None:
        steps = code(read(STEPS))
        self.assertIn("button.k-f10m-toggle[aria-expanded=\"false\"]", steps.replace("'", '"'), "畳まれたグループの見出しを探す")
        self.assertRegex(steps, r'await expect\(closed, "グループを全部開いた"\)\.toHaveCount\(0\)', "開き終わったのを数で確かめる")
        views = read(F10 / "members" / "views.tsx")
        self.assertIn('className="k-f10m-toggle"', views, "画面のグループの見出しは k-f10m-toggle")
        self.assertIn('page.locator(".k-f10m-group")', steps, "道具はグループの入れ物 k-f10m-group の描画を待つ")
        self.assertIn("k-f10m-group", views, "画面のグループの入れ物は k-f10m-group（道具の待ちと同じ字）")
        used = tool_classes(read(STEPS))
        self.assertTrue({"k-f10m-group", "k-f10m-toggle", "k-f10m-row"} <= used, "道具の待つ class を読めている")
        self.assertEqual(classes_missing(used, SCREEN_TSX()), [], "道具の page.locator の class が全部、画面の部品に在る")
        self.assertIn("aria-expanded={open}", views, "見出しは開いているかを aria-expanded で持つ")
        self.assertRegex(views, r"\{open \? \(\s*<ul", "行は開いたグループだけに描かれる（開かずに探すと見つからない）")

    def test_K1557_FM_006_words_of_846_on_screen(self) -> None:
        self.assertEqual(missing_words(read(SPEC_846) + read(STEPS), WORDS_846), [],
                         "K-846 の試験と道具の字が、本線の画面のコードに在る")

    def test_K1557_FM_007_words_of_418_on_screen(self) -> None:
        spec = read(SPEC_418)
        self.assertEqual(missing_words(spec, WORDS_418), [], "K-418 の試験の帯の字が、本線の画面のコードに在る")
        word, mail = MAIL_418
        self.assertIn(word, spec, "試験は渡しのメールの件名を見る")
        self.assertIn(word, read(mail), "渡しのメールの件名が口のコードに在る")

    def test_K1557_FM_008_people_have_distinct_family_names(self) -> None:
        spec = read(SPEC_418)
        self.assertEqual(family_problems(spec), [], "1 本の中の人は違う名字（帯は名字だけを出す）")
        self.assertEqual([len(f) for f in families(spec)], [2, 3], "01 は 2 人・02 は 3 人")
        self.assertIn("const short = (p: Person): string => p.name.split(/[\\s\\u3000]/)[0] ?? p.name;", spec,
                      "帯に出る名前は名前の最初の語")
        self.assertRegex(code(spec), r"return \{ \.\.\.p, name: `\$\{family\} \$\{p\.name\}` \};",
                         "名字は person の名前の頭に付ける（「統合テスト」の印は残す）")

    def test_K1557_FM_009_checks_catch_planted_mistakes(self) -> None:
        titles = {"招待を取り消しますか", "{} さんを一時的に止めますか"}
        self.assertEqual(len(native_selects('await d.getByRole("combobox").selectOption({ label: x });')), 1, "素の select を見逃さない")
        self.assertEqual(native_selects('// 前は .selectOption( だった\nawait pickIn(page, t, x);'), [], "注釈の字では赤にしない")
        self.assertEqual(len(kind_mismatches('page.getByRole("dialog", { name: "招待を取り消しますか" })', titles)), 1,
                         "Confirm の題を role=dialog で探すのを見逃さない")
        self.assertEqual(len(kind_mismatches('page.getByRole("alertdialog", { name: "メールを変える" })', titles)), 1,
                         "Confirm でない題を role=alertdialog で探すのを見逃さない")
        self.assertEqual(kind_mismatches('page.getByRole("alertdialog", { name: `${who.name} さんを一時的に止めますか`, exact: true })',
                                         titles), [], "名前を差し込んだ題は Confirm の題と同じ型")
        same = 'test("A", async () => {\n  const a = someone("x", "甲田");\n  const b = someone("y", "甲田");\n});\n'
        self.assertTrue(any("重なる" in p for p in family_problems(same)), "名字の重なりを見逃さない")
        bare = 'test("A", async () => {\n  const a = person("x");\n});\n'
        self.assertTrue(family_problems(bare), "someone を通さない人を見逃さない")
        self.assertTrue(missing_words("字なし", [("無い字", "features/F10/members/person-row.tsx", "画面に無い字 k1557")]),
                        "試験にも画面にも無い字を見逃さない")
        moved = "features/F10/member/use-member-remove.ts"
        self.assertTrue(missing_words("さんに移りました", [("さんに移りました", moved, "さんへ移りました")]),
                        "画面の字が差し替わった（さんに → さんへ）のを見逃さない")
        self.assertEqual(len(missing_words("外した", [("外した", moved, ("さんを外しました。${moved}", "画面に無い字 k1557"))])), 1,
                         "組み立ての字の組の 1 つが画面に無いのを見逃さない")
        planted = tool_classes('await page.locator("li.k-nothere-k1557").first().click();\n// page.locator(".k-in-note")')
        self.assertEqual(planted, {"k-nothere-k1557"}, "道具の class を読む（注釈の中は読まない）")
        self.assertEqual(classes_missing(planted, SCREEN_TSX()), ["k-nothere-k1557"], "画面に無い class を道具が待つのを見逃さない")


if __name__ == "__main__":
    unittest.main(verbosity=2)
