#!/usr/bin/env python3
"""K-1560 の形の試験：設定の画面（/settings/company）の名前の保存が、Enter を押し続けても 1 回だけ送ること。
前の形は、送っている間の印（savingName）を答えの後すぐ外す一方、同じ名前かの比べは描き直しの前の読み（data.workspace.name）のままだった。
答えが返ってから描き直しが届くまでの 1 つの仕事の間に Enter が来ると、古い名前と比べて同じ名前をもう 1 回送る（版の PR #133 の全部の CI・
e10f7ba3 の回の web split-71 で K831-UI-005 が Expected 1 / Received 2）。
直した形：保存が返った名前とそのときの読みの名前を ref（savedName）に持ち、読みがまだ前の名前なら保存が返った名前と比べる。
読みが替わったら（描き直し・読み直し）effect で ref を空に戻す（読みが保存の前の名前に戻ったときに、利用者の保存を黙って止めない）。
画面の試験 K831-UI-005 は、Enter を頁の中で 1 仕事ずつ押し続けて、その間に必ず当たる形にした（apps/web/tests/k/k831-settings.spec.ts）。
行 ID は K1560-FM-NNN。python3 の標準だけ。チケットの CI（G65）で流れる"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
SCREEN = ROOT / "apps/web/features/F10/ws/settings-screen.tsx"
VIEWS = ROOT / "apps/web/features/F10/ws/settings.tsx"
SPEC = ROOT / "apps/web/tests/k/k831-settings.spec.ts"
G65 = ROOT / "scripts/ci/g65.d/K-1560.txt"

DECL = "const savedName = useRef<{ from: string; to: string } | null>(null);"
EFFECT = "useEffect(() => { savedName.current = null; }, [q.data?.workspace.name]);"
NOW = "const now = savedName.current?.from === data.workspace.name ? savedName.current.to : data.workspace.name;"
GUARD = "if (savingName.current || nameProblem(text) || next === now) return;"
MARK = "savedName.current = { from: data.workspace.name, to: ws?.name ?? next };"
PATCH = "patch((a) => withWorkspace(a, ws ?? { name: next }));"
RELEASE = "savingName.current = false;"
FIRST_RETURN = "if (roles === undefined) return"

# 直す前の saveName（c/v1.0.5.2 の 20f623f4ff の形）。照らす道具がこの形を見落とさないことを FM-005 で見る
OLD_SCREEN = """
  const savingName = useRef(false);
  if (roles === undefined) return <LoadingFrame admin={false} />;
  const saveName = async (text: string) => {
    const next = cleanName(text);
    if (savingName.current || nameProblem(text) || next === data.workspace.name) return;
    savingName.current = true;
    try {
      const r = await call("updateWorkspace", { body: { name: next }, screenId: SCREEN });
      if (r.ok) {
        const ws = (r.data as unknown as { workspace?: Partial<SettingsAnswer["workspace"]> }).workspace;
        patch((a) => withWorkspace(a, ws ?? { name: next }));
        setName({ status: "saved", at: clockText(new Date()) });
      } else setName({ error: SAVE_FAILED });
    } catch {
      setName({ error: SAVE_FAILED });
    } finally {
      savingName.current = false;
    }
  };
"""


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def strip_comments(text: str) -> str:
    """注釈（/* … */・// の行と行末の // …）を除く。注釈に書いた説明の字で緑・赤にしない"""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines())


def squash(text: str) -> str:
    """空白の並びを 1 つに（整形の折り返しで照らしが外れない）"""
    return re.sub(r"\s+", " ", text)


def save_name_body(code: str) -> str:
    """saveName の中身（次の `const … = async` か `// ----` の区切りまで）"""
    if "const saveName = async" not in code:
        return ""
    body = code.split("const saveName = async", 1)[1]
    return re.split(r"\n  const \w+ = async", body, maxsplit=1)[0]


def screen_problems(raw: str) -> list[str]:
    """settings-screen.tsx の名前の保存が「描き直しの前の押し」で送り直さない形かを照らし、足りない所を全部返す"""
    code = strip_comments(raw)
    flat = squash(code)
    body = squash(save_name_body(code))
    out: list[str] = []
    if squash(DECL) not in flat:
        out.append("savedName の ref の宣言が無い")
    elif FIRST_RETURN in flat and flat.index(squash(DECL)) > flat.index(FIRST_RETURN):
        out.append("savedName の宣言が最初の return より後（hooks の順）")
    if squash(EFFECT) not in flat:
        out.append("読みが替わったら savedName を空に戻す effect が無い")
    elif (squash(DECL) in flat and flat.index(squash(EFFECT)) < flat.index(squash(DECL))) or (
        FIRST_RETURN in flat and flat.index(squash(EFFECT)) > flat.index(FIRST_RETURN)
    ):
        out.append("savedName を空に戻す effect の置き場が savedName の後・最初の return の前でない（hooks の順）")
    if not body:
        return [*out, "saveName が無い"]
    if squash(NOW) not in body:
        out.append("今の名前を savedName と読みから決める 1 行が無い")
    if squash(GUARD) not in body:
        out.append("送らない条件が next === now でない")
    if "=== data.workspace.name)" in body or re.search(r"next === data\.workspace\.name\b", body):
        out.append("描き直しの前の読み（data.workspace.name）とだけ比べる形が残っている")
    if squash(MARK) not in body:
        out.append("答えが ok のとき savedName に from（読みの名前）と to（保存が返った名前）を記さない")
    elif squash(PATCH) in body and body.index(squash(MARK)) > body.index(squash(PATCH)):
        out.append("savedName を記すのが patch より後")
    if body.count(RELEASE) != 1 or "finally {" not in body or body.index(RELEASE) < body.index("finally {"):
        out.append("savingName を外すのが finally の 1 か所でない")
    return out


def titles(spec: str) -> list[str]:
    return re.findall(r'^test\(\s*"([^"]+)"', spec, flags=re.M)


def body_of(spec: str, row: str) -> str:
    name = next(t for t in titles(spec) if t.startswith(row + " "))
    return strip_comments(spec).split(f'test("{name}"', 1)[1].split("\ntest(", 1)[0]


def helper_of(spec: str, name: str) -> str:
    code = strip_comments(spec)
    head = f"const {name} = "
    if head not in code:
        return ""
    return re.split(r"\n(?:const|test|let|type|for) ", code.split(head, 1)[1], maxsplit=1)[0]


class NameSavedOnce(unittest.TestCase):
    def test_K1560_FM_001_saved_name_ref_before_first_return(self) -> None:
        problems = screen_problems(read(SCREEN))
        hooks = [p for p in problems if "宣言" in p]
        self.assertEqual(hooks, [], "savedName は useRef<{ from: string; to: string } | null>(null) で、最初の return より前")

    def test_K1560_FM_002_same_name_is_judged_with_saved_name(self) -> None:
        problems = [
            p
            for p in screen_problems(read(SCREEN))
            if "宣言" not in p and "記さない" not in p and "patch より後" not in p and "finally" not in p and "effect" not in p
        ]
        self.assertEqual(problems, [], "送らない条件は next === now（now は読みがまだ前の名前なら保存が返った名前）")

    def test_K1560_FM_003_mark_before_patch_and_release_in_finally(self) -> None:
        problems = [p for p in screen_problems(read(SCREEN)) if "記さない" in p or "patch より後" in p or "finally" in p]
        self.assertEqual(problems, [], "答えが ok なら patch の前に savedName を記し、savingName は finally の 1 か所で外す")

    def test_K1560_FM_004_ui005_presses_enter_through_the_window(self) -> None:
        spec = read(SPEC)
        body = squash(body_of(spec, "K831-UI-005"))
        self.assertNotIn('press("Enter")', body, "UI-005 は Enter を 2 回押すだけの形でない（間に当たらない）")
        order = [
            'const open = mk.hold("rename");',
            "const burst = enterBurst(page);",
            'await expect.poll(() => mk.count("rename")).toBe(1);',
            "open();",
            "const run = await burst;",
        ]
        at = [body.find(s) for s in order]
        self.assertNotIn(-1, at, f"UI-005 の順の印が欠けている: {[s for s, i in zip(order, at) if i < 0]}")
        self.assertEqual(at, sorted(at), "留める → 押し続ける → 1 回目が届く → 答えを返す → 押し終わり、の順")
        for want in (
            ').toBe(AFTER_SAVED);',
            'expect(run.sent, "頁が名前の保存の口を呼んだ数").toBe(1);',
            'await expect.poll(() => mk.count("rename")).toBe(1);',
            'await expect.poll(() => mk.last("rename")?.body).toEqual({ name: "連打の名前" });',
        ):
            self.assertIn(want, body, want)

    def test_K1560_FM_005_guard_finds_the_old_shape(self) -> None:
        old = screen_problems(OLD_SCREEN)
        for want in (
            "savedName の ref の宣言が無い",
            "送らない条件が next === now でない",
            "描き直しの前の読み（data.workspace.name）とだけ比べる形が残っている",
            "記さない",
            "effect が無い",
        ):
            self.assertTrue(any(want in p for p in old), f"直す前の形で「{want}」を出す: {old}")
        fixed = OLD_SCREEN.replace(
            "  const savingName = useRef(false);\n",
            f"  const savingName = useRef(false);\n  {DECL}\n  {EFFECT}\n",
        ).replace(
            "    if (savingName.current || nameProblem(text) || next === data.workspace.name) return;",
            f"    {NOW}\n    {GUARD}",
        ).replace(
            "        patch((a) =>",
            f"        {MARK}\n        patch((a) =>",
        )
        self.assertEqual(screen_problems(fixed), [], "直した形は何も出さない")
        first = "  if (roles === undefined) return <LoadingFrame admin={false} />;\n"
        late = fixed.replace(f"  {DECL}\n  {EFFECT}\n{first}", f"  {EFFECT}\n{first}  {DECL}\n")
        self.assertNotEqual(late, fixed, "作り物の入れ替えが効いた")
        self.assertTrue(any("savedName の宣言が最初の return より後" in p for p in screen_problems(late)), "宣言が return の後なら出す")
        late_effect = fixed.replace(f"  {EFFECT}\n{first}", f"{first}  {EFFECT}\n")
        self.assertNotEqual(late_effect, fixed, "作り物の入れ替えが効いた（effect）")
        self.assertTrue(any("effect の置き場" in p for p in screen_problems(late_effect)), "effect が return の後なら出す")

    def test_K1560_FM_008_saved_name_cleared_when_read_changes(self) -> None:
        problems = [p for p in screen_problems(read(SCREEN)) if "effect" in p]
        self.assertEqual(
            problems,
            [],
            "savedName の宣言の後・最初の return の前に、名前の読みを依存にして savedName.current = null とする effect が在る"
            "（読みが保存の前の名前に戻っても、利用者の保存を黙って止めない）",
        )
        old = screen_problems(OLD_SCREEN)
        self.assertTrue(any("effect が無い" in p for p in old), f"直す前の写しで出す: {old}")
        fixed = OLD_SCREEN.replace("  const savingName = useRef(false);\n", f"  const savingName = useRef(false);\n  {DECL}\n  {EFFECT}\n")
        self.assertNotEqual(fixed, OLD_SCREEN, "作り物の入れ替えが効いた")
        self.assertFalse(any("effect" in p for p in screen_problems(fixed)), "直した写しでは effect について出さない")

    def test_K1560_FM_007_enter_burst_hits_every_task(self) -> None:
        spec = read(SPEC)
        burst = squash(helper_of(spec, "enterBurst"))
        self.assertRegex(spec, r"const AFTER_SAVED = (\d{2,});", "保存しましたの後に押す回数は 10 回以上")
        for want in (
            "new MessageChannel()",
            "ch.port2.postMessage(0);",
            "document.querySelector<HTMLInputElement>('input[name=\"ws-name\"]')",
            'new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })',
            '"PATCH" && url.pathname.endsWith("/api/v1/workspace")) sent += 1;',
            'includes("保存しました")',
            "finally { window.fetch = real;",
        ):
            self.assertIn(want, burst, want)
        views = squash(strip_comments(read(VIEWS)))
        self.assertIn('name="ws-name"', views, "押し続ける的（名前の欄の name）が画面に在る")
        self.assertIn('if (e.key !== "Enter" || e.nativeEvent.isComposing) return;', views, "名前の欄は Enter の keydown で保存へ渡す")

    def test_K1560_FM_006_runs_in_g65(self) -> None:
        self.assertTrue(G65.is_file(), "G65 の置き場（g65.d/K-1560.txt）に命令が在る")
        lines = [ln for ln in read(G65).splitlines() if ln.strip()]
        self.assertEqual(lines, ["python3 scripts/ci/k1560_settings_name_once_test.py"], "1 行 1 命令・この形の試験だけ")


if __name__ == "__main__":
    unittest.main(verbosity=2)
