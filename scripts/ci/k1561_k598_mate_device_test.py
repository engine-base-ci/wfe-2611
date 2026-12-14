#!/usr/bin/env python3
"""K-1561 の形の試験：画面の試験 K598-X2-01〜05（k598-revoke-hides-bell-search-saved.spec.ts）の揺れ「鈴の数は 1 のはずが 2」の直しを字で見る。
行 ID は K1561-WT-NNN。DB にも画面にもつながない（字を読むだけ）。チケットの CI（G65）で流れる。

揺れの元（版の PR #133 の全部の CI・web split-69・55a677c208 の回）：
  2 人目は招待を受ける口（openSessionFor）で入り、そのセッションは端末（device）が空。画面の最初の口の呼び（app.session_check）が端末を付ける。
  冷えた回は 2 人目の画面の最初の口の呼びが、準備の「権限を付ける」（＝その人のセッションを切る）より後に届き、端末が付かないまま切れる。
  その後の入り直し（signInAgain・Chrome の名乗り）は「この人がこの端末で前に入ったことが無い」になり、app.session_first_on_device が
  2 人目の受け箱に security.new_device を 1 つ書く。鈴はそれも数えるので 2 になる（API のログに「新しい端末からログインしました」が 2 人目宛てに 1 通）。
  1 人目（画面で登録）も同じ：登録の確定（signUp）は名乗りを渡さないので、セッションの端末は画面の最初の口の呼びで付く（verify-email の注釈）。
直し：権限を付ける前に 2 人（1 人目と 2 人目）のセッションに端末が付いたのを DB の状態で待つ。準備の後の 2 人目の受け箱が試験の置いた 1 つだけ・
1 人目の受け箱が空であることを id で見る"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
TESTS = ROOT / "apps" / "web" / "tests"
SPEC = TESTS / "skeleton" / "k598-revoke-hides-bell-search-saved.spec.ts"
G65 = ROOT / "scripts" / "ci" / "g65.d" / "K-1561.txt"
# 揺れの元の前提（製品の側。字を読むだけ・替えない）
INVITE_SESSION = ROOT / "packages" / "auth" / "src" / "invitations.ts"
SESSION_SQL = ROOT / "packages" / "db" / "migrations" / "0083_session_watch.sql"
AUTH = ROOT / "packages" / "auth" / "src" / "index.ts"
KINDS = ROOT / "apps" / "api" / "src" / "features" / "F7" / "notifications" / "kinds.ts"

POLL_RX = re.compile(r"expect\s*\.poll\(\(\) => liveDevice\((\w+)\.memberId\)[^;]*?\.not\.toBeNull\(\)", re.S)


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code_of(text: str) -> str:
    """注釈（// の行と行末の // …・/* … */）を除いた中身。注釈に書いた説明の字で緑にしない"""
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines())


def world_of(text: str) -> str:
    """関数 world の本体（行の頭の「}」まで）。無ければ空"""
    m = re.search(r"^async function world\(", text, flags=re.M)
    if not m:
        return ""
    rest = text[m.end():]
    end = re.search(r"^\}", rest, flags=re.M)
    return rest[: end.start()] if end else ""


# 準備で作る人（作る道具 → 呼び名）。どちらもセッションの端末が空で始まる（2 人目は招待を受ける口・1 人目は登録の確定）
PEOPLE = (("newcomer", "1 人目"), ("mateOf", "2 人目"))


def device_wait_violations(text: str) -> list[str]:
    """world の中で、準備で作った人（newcomer の 1 人目・mateOf の 2 人目）の権限を付ける前に、その人のセッションの端末を待っているか。
    違反の文を返す（空なら合う）。mateOf で 2 人目を作り権限を付けることは必須。1 人目は権限を付けるなら待つ"""
    body = world_of(code_of(text))
    if not body:
        return ["world の本体が読めない"]
    if not re.search(r"\b(?:let|const) \w+ = await mateOf\(", body):
        return ["world が mateOf で 2 人目を作っていない"]
    out: list[str] = []
    for maker, who in PEOPLE:
        m = re.search(rf"\b(?:let|const) (\w+) = await {maker}\(", body)
        if not m:
            continue
        name = m.group(1)
        grant = re.search(rf"\bgrant\({name}\.memberId\b", body)
        if not grant:
            if maker == "mateOf":
                out.append(f"world が {name} に権限を付けていない")
            continue
        waits = [w for w in POLL_RX.finditer(body) if w.group(1) == name]
        if not waits:
            out.append(f"権限を付ける前に {who}の端末を待っていない")
        elif not any(m.end() < w.start() < grant.start() for w in waits):
            out.append(f"{who}の端末を待つのが {maker} の後・権限を付ける前に無い")
    return out


def inbox_violations(text: str) -> list[str]:
    """world の中で、noteRow の戻り（id）を受け、return の前に 2 人目の受け箱を id と種類でちょうど 1 つと見ているか"""
    body = world_of(code_of(text))
    if not body:
        return ["world の本体が読めない"]
    m = re.search(r'const (\w+) = await noteRow\((\w+)\.memberId, "ticket\.assigned"', body)
    if not m:
        return ["noteRow の戻り（置いたお知らせの id）を受けていない"]
    noted, mate = m.group(1), m.group(2)
    ret = body.rfind("return {")
    me = re.search(r"\b(?:let|const) (\w+) = await newcomer\(", body)
    if not me:
        return ["world が newcomer で 1 人目を作っていない"]
    mine = re.search(
        rf"\(await notesOf\({me.group(1)}\.memberId\)\)\.map\(\(n\) => \(\{{ id: n\.id, kind: n\.kind \}}\)\),\s*"
        r'"[^"]+",\s*\)\.toEqual\(\[\]\)',
        body,
    )
    if not mine:
        return ["1 人目の受け箱を準備の後に空と見ていない"]
    if not (m.end() < mine.start() and (ret < 0 or mine.start() < ret)):
        return ["1 人目の受け箱を見るのが noteRow の後・return の前に無い"]
    check = re.search(
        rf"\(await notesOf\({mate}\.memberId\)\)\.map\(\(n\) => \(\{{ id: n\.id, kind: n\.kind \}}\)\),\s*"
        rf'"[^"]+",\s*\)\.toEqual\(\[\{{ id: {noted}, kind: "ticket\.assigned" \}}\]\)',
        body,
    )
    if not check:
        return ["2 人目の受け箱を id と種類でちょうど 1 つと見ていない"]
    if not (m.end() < check.start() and (ret < 0 or check.start() < ret)):
        return ["受け箱を見るのが noteRow の後・return の前に無い"]
    return []


def test_body(text: str, row: str) -> str:
    """試験 row（K598-X2-0N）の本体。無ければ空"""
    parts = text.split(f'test("{row} ', 1)
    return parts[1].split("\ntest(", 1)[0] if len(parts) == 2 else ""


class K1561MateDevice(unittest.TestCase):
    def test_K1561_WT_001_wait_device_before_grant(self) -> None:
        self.assertEqual(device_wait_violations(read(SPEC)), [], "1 人目と 2 人目の権限を付ける前に、それぞれのセッションの端末が付いたのを expect.poll で待つ")

    def test_K1561_WT_002_live_device_reads_session_state(self) -> None:
        text = code_of(read(SPEC))
        m = re.search(r"const liveDevice = async \(memberId: string\): Promise<string \| null> =>(.*?);\n", text, flags=re.S)
        self.assertIsNotNone(m, "手伝い liveDevice(memberId) が在る")
        body = m.group(1) if m else ""
        self.assertIn(
            '"select device from sessions where member_id = $1 and revoked_at is null order by issued_at desc limit 1"',
            body,
            "生きている（revoked_at が空の）一番新しいセッションの device を読む（切れたセッションの端末で緑にしない）",
        )
        self.assertIn("[memberId]", body, "読むのは渡した人のセッションだけ（ほかの試験の人を混ぜない）")
        self.assertIn("?.device ?? null", body, "行が無ければ null（待ちが続く）")

    def test_K1561_WT_003_inbox_only_own_note(self) -> None:
        self.assertEqual(inbox_violations(read(SPEC)), [], "準備の後の 2 人目の受け箱は試験が置いた 1 つだけ（id と種類）・1 人目の受け箱は空")

    def test_K1561_WT_004_original_expectations_kept(self) -> None:
        text = read(SPEC)
        want = {
            "K598-X2-01": ['await expect.poll(() => bellCount(w.mate.page), "鈴の数は 1").toBe(1);', "toContainText(/書き込み|担当/)",
                           '"チケットが探すで出る").toHaveCount(1)', '"保存した条件が口の一覧に出る").toContain(w.viewName)'],
            "K598-X2-02": ["await expect.poll(() => bellCount(w.mate.page)).toBe(1);", '"鈴の数が 0 になる").toBe(0)',
                           'toContainText("お知らせはまだありません")', '"詳細の口は 404（無い／見えないは同じ答え）").toBe(404)'],
            "K598-X2-03": ["expect(await bellCount(w.mate.page)).toBe(0);", '"鈴の数が 1 に戻る").toBe(1)'],
            "K598-X2-04": ["await expect(row).toHaveCount(1);", 'toContainText("お知らせはまだありません")'],
            "K598-X2-05": ['"1 人目の鈴の数は自分宛ての 1 つ").toBe(1)', '"チケットの詳細も読める").toBe(200)'],
        }
        for row, needles in want.items():
            body = test_body(text, row)
            self.assertTrue(body, f"{row} の本体が読める（行 ID を替えない）")
            for n in needles:
                self.assertIn(n, body, f"{row} の元の期待は前のまま：{n}")

    def test_K1561_WT_005_no_fixed_wait_no_route(self) -> None:
        text = code_of(read(SPEC))
        for bad in ("waitForTimeout(", "setTimeout(", "page.route(", ".route("):
            self.assertNotIn(bad, text, f"固定の待ち・網の手前の差し替えを置かない：{bad}")

    def test_K1561_WT_006_root_cause_premise(self) -> None:
        """揺れの元の前提（製品の側）。替わったら K-1561 の待ちと受け箱の見方を見直す合図"""
        self.assertRegex(code_of(read(INVITE_SESSION)), r"internalAdapter\.createSession\(userId, false\)",
                         "招待を受ける口のセッションは要求の名乗りを持たない（端末が空で始まる）")
        sql = read(SESSION_SQL)
        check = sql.split("function app.session_check(", 1)[1].split("end $$;", 1)[0]
        self.assertIn("device = coalesce(device, p_device)", check, "要求ごとの確かめが空の端末を付ける")
        first = sql.split("function app.session_first_on_device(", 1)[1].split("end $$;", 1)[0]
        self.assertRegex(first, r"o\.member_id = s\.member_id and o\.id <> s\.id and o\.device = s\.device",
                         "新しい端末は「同じ人のほかのセッションに同じ端末が無い」")
        self.assertIn("'security.new_device'", first, "新しい端末なら受け箱にお知らせを書く")
        self.assertIn('"select is_new from app.session_first_on_device($1, null, $2, $3)"', read(AUTH), "ログインのたびに新しい端末かを見る")
        self.assertRegex(read(KINDS), r'"security\.new_device": settingKind\(', "新しい端末のお知らせは鈴の種類の表に在る（鈴が数える）")

    def test_K1561_WT_007_checker_on_made_shapes(self) -> None:
        head = "async function world(page: Page, browser: B, tag: string): Promise<World> {\n"
        made = "  let me = await newcomer(page, box, tag);\n  let mate = await mateOf(browser, me, \"x\");\n"
        poll = '  await expect\n    .poll(() => liveDevice(mate.memberId), "m")\n    .not.toBeNull();\n'
        poll_me = '  await expect.poll(() => liveDevice(me.memberId), "m").not.toBeNull();\n'
        grant = '  await grant(me.memberId, g!.id, t!.t, "edit");\n  await grant(mate.memberId, g!.id, t!.t, "view");\n'
        note = '  const noted = await noteRow(mate.memberId, "ticket.assigned", { ticket, by: me.memberId });\n'
        inbox = ('  expect(\n    (await notesOf(mate.memberId)).map((n) => ({ id: n.id, kind: n.kind })),\n    "m",\n'
                 '  ).toEqual([{ id: noted, kind: "ticket.assigned" }]);\n')
        inbox_me = '  expect(\n    (await notesOf(me.memberId)).map((n) => ({ id: n.id, kind: n.kind })),\n    "m",\n  ).toEqual([]);\n'
        tail = "  return { me, mate };\n}\n"
        no_me = "権限を付ける前に 1 人目の端末を待っていない"
        no_mate = "権限を付ける前に 2 人目の端末を待っていない"
        old = head + made + grant + '  await noteRow(mate.memberId, "ticket.assigned", { ticket, by: me.memberId });\n' + tail
        self.assertEqual(device_wait_violations(old), [no_me, no_mate], "前の形（2 人とも待たずに付ける）は赤")
        self.assertEqual(inbox_violations(old), ["noteRow の戻り（置いたお知らせの id）を受けていない"], "前の形（受け箱を見ない）は赤")
        good = head + made + poll_me + poll + grant + note + inbox + inbox_me + tail
        self.assertEqual(device_wait_violations(good), [], "直した形（2 人とも待つ）は緑")
        self.assertEqual(inbox_violations(good), [], "直した形（2 人目は置いた 1 つ・1 人目は空）は緑")
        late = head + made + poll_me + grant + poll + note + tail
        self.assertEqual(device_wait_violations(late), ["2 人目の端末を待つのが mateOf の後・権限を付ける前に無い"], "付けた後に待つ形は赤")
        late_me = head + made + poll + grant + poll_me + note + tail
        self.assertEqual(device_wait_violations(late_me), ["1 人目の端末を待つのが newcomer の後・権限を付ける前に無い"], "1 人目を付けた後に待つ形は赤")
        only_me = head + made + poll_me + grant + note + inbox + inbox_me + tail
        self.assertEqual(device_wait_violations(only_me), [no_mate], "1 人目だけ待つ形は赤")
        only_mate = head + made + poll + grant + note + inbox + tail
        self.assertEqual(device_wait_violations(only_mate), [no_me], "2 人目だけ待つ形（直す前の K-1561 の形）は 1 人目の検査で赤")
        self.assertEqual(inbox_violations(only_mate), ["1 人目の受け箱を準備の後に空と見ていない"], "1 人目の受け箱を見ない形は赤")
        commented = head + made + "  // " + poll_me.strip() + "\n  // " + poll.strip().replace("\n", " ") + "\n" + grant + note + inbox + inbox_me + tail
        self.assertEqual(device_wait_violations(commented), [no_me, no_mate], "注釈の中の待ちは数えない")
        after_return = head + made + poll_me + poll + grant + note + inbox_me + "  return { me, mate };\n" + inbox + "}\n"
        self.assertEqual(inbox_violations(after_return), ["受け箱を見るのが noteRow の後・return の前に無い"], "return の後の確かめは数えない")
        me_after_return = head + made + poll_me + poll + grant + note + inbox + "  return { me, mate };\n" + inbox_me + "}\n"
        self.assertEqual(inbox_violations(me_after_return), ["1 人目の受け箱を見るのが noteRow の後・return の前に無い"], "1 人目も return の後は数えない")
        self.assertEqual(device_wait_violations(""), ["world の本体が読めない"], "読めなければ赤（空で緑にしない）")
        self.assertEqual(inbox_violations(""), ["world の本体が読めない"], "読めなければ赤（空で緑にしない）")

    def test_K1561_WT_008_same_shape_in_tree(self) -> None:
        """同じ形（mateOf で作った 2 人目の権限を変える・入り直させる）を持つ画面の試験は全部、権限を変える前に端末を待つ"""
        specs = sorted(TESTS.rglob("*.spec.ts"))
        self.assertGreater(len(specs), 300, "画面の試験を読めている（空の木で緑にしない）")
        hits: list[str] = []
        bad: list[str] = []
        for p in specs:
            text = code_of(read(p))
            if "mateOf(" in text and ("into permissions" in text or "/auth/sign-in" in text):
                hits.append(p.relative_to(ROOT).as_posix())
                if device_wait_violations(read(p)):
                    bad.append(p.relative_to(ROOT).as_posix())
        self.assertIn(SPEC.relative_to(ROOT).as_posix(), hits, "k598 は同じ形として見つかる（検査が当たっている）")
        self.assertEqual(bad, [], "同じ形の試験は権限を変える前に準備で作った人（1 人目・2 人目）の端末を待つ")

    def test_K1561_WT_009_g65(self) -> None:
        lines = [ln for ln in read(G65).splitlines() if ln.strip()]
        self.assertEqual(lines, ["python3 scripts/ci/k1561_k598_mate_device_test.py"])


if __name__ == "__main__":
    unittest.main()
