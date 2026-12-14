#!/usr/bin/env python3
"""K-1558 の形の試験：staging の統合テスト K-999・K-1102（運営）・K-922（ゲスト）の道具と試験が、本線の画面の部品の形に合うか。
行 ID は K1558-FM-NNN。staging にはつながない（本体が流れるのは、main から手で起こす staging-e2e.yml の回だけ）。チケットの CI（G65）で流れる。

見るのは、staging の回でしか赤にならなかった形（共通の選ぶ欄に selectOption・必須の欄を見出しの字で探す・出す場所の既定・
止める小窓の押す字・止める日だけの会社に［再開する］が無い・値段の案が頁に移った・本人確認の取り直し）を、字で先に止めること"""
from __future__ import annotations

import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
STAGING = ROOT / "apps" / "e2e" / "staging"
LIB = STAGING / "_lib"
F12 = LIB / "f12-steps.ts"
OPS = LIB / "ops-steps.ts"
GUEST = LIB / "guest-steps.ts"
SPEC_OPS = STAGING / "k1102-f12-ops.spec.ts"
SPEC_F12 = STAGING / "k999-f12.spec.ts"
SPEC_GUEST = STAGING / "k922-guest.spec.ts"
MINE = [F12, OPS, GUEST, SPEC_OPS, SPEC_F12, SPEC_GUEST]
G65 = ROOT / "scripts" / "ci" / "g65.d" / "K-1558.txt"
# 画面の側の正本（字を読むだけ。製品の部品は読み込まない）
WEB = ROOT / "apps" / "web"
KSELECT = WEB / "components" / "k" / "kselect.tsx"
FIELD = WEB / "components" / "k" / "field.tsx"
ASK_VIEW = WEB / "features" / "F12" / "help" / "views.tsx"
TENANT_FRAME = WEB / "features" / "F12" / "ops" / "tenant-frame.tsx"
TENANT_DIALOGS = WEB / "features" / "F12" / "ops" / "tenant-dialogs.tsx"
WS_SHAPE = WEB / "features" / "F12" / "ops" / "ws-dialogs-shape.ts"
PLANS_VIEW = WEB / "features" / "F12" / "ops2" / "views-plans.tsx"
GUEST_GROUP = WEB / "features" / "F10" / "invite" / "guest-group-views.tsx"


def read(path: pathlib.Path) -> str:
    return path.read_text(encoding="utf-8")


def code(path: pathlib.Path) -> str:
    """注釈（// の行と行末の // …・/* … */）を除いた中身。注釈に書いた説明の字で赤にしない"""
    text = re.sub(r"/\*.*?\*/", "", read(path), flags=re.S)
    return "\n".join(re.sub(r"(^|\s)//.*$", "", ln) for ln in text.splitlines())


def fn(path: pathlib.Path, name: str) -> str:
    """関数 name の本体（次の一番外の宣言の手前まで）。無ければ空（呼ぶ側が赤にする）"""
    text = code(path)
    m = re.search(rf"^(?:export )?(?:async )?function {name}\(", text, flags=re.M)
    if not m:
        return ""
    rest = text[m.end():]
    nxt = re.search(r"^(?:export |async |function |const |/\*\*)", rest, flags=re.M)
    return rest[: nxt.start()] if nxt else rest


def stop_label_rx() -> re.Pattern[str]:
    """道具の STOP_ON_LABEL（/…/）を Python の正規表現に直す"""
    m = re.search(r"export const STOP_ON_LABEL = /(.+)/;", read(OPS))
    if not m:
        raise AssertionError("ops-steps.ts に STOP_ON_LABEL が無い")
    return re.compile(m.group(1).replace("\\/", "/"))


class K1558StagingScreens(unittest.TestCase):
    def test_K1558_FM_001_no_select_option_on_kselect(self) -> None:
        self.assertRegex(read(KSELECT), r"S\.Trigger|C\.Trigger", "画面の選ぶ欄は Base UI の Trigger（button role=combobox）で <select> ではない")
        for p in MINE:
            self.assertNotIn(".selectOption(", code(p), f"{p.name}：共通の選ぶ欄（KSelect）に selectOption を使わない（押して option を選ぶ）")
        for p, box in [(F12, "何について"), (OPS, "出す場所"), (OPS, "理由"), (OPS, "見る時間")]:
            self.assertRegex(code(p), rf'getByRole\("combobox", \{{ name: "{box}", exact: true \}}\)', f"{p.name}：{box} は combobox で探す")
        self.assertRegex(code(GUEST), r'getByRole\("combobox", \{ name: "依頼が届く社内のグループ 必須", exact: true \}\)',
                         "届け先は combobox で探す（名前は字と「 必須」の印）")
        for p in (F12, OPS, GUEST):
            self.assertRegex(code(p), r'page\.getByRole\("option"', f"{p.name}：一覧の行は小窓の外（portal）なので page から探す")

    def test_K1558_FM_002_required_fields_by_role(self) -> None:
        self.assertRegex(read(FIELD), r'className="k-req" aria-hidden="true"', "必須の印 * は見出しの字に入り、読み上げない（getByLabel の exact は印つきの字で比べる）")
        for label in ("題", "内容"):
            self.assertRegex(read(ASK_VIEW), rf'label="{label}"\s+name="\w+"\s+required', f"問い合わせる小窓の {label} は必須の欄")
            self.assertNotRegex(code(F12), rf'getByLabel\("{label}"', f"f12-steps.ts：必須の {label} を getByLabel で探さない")
            self.assertRegex(code(F12), rf'getByRole\("textbox", \{{ name: "{label}", exact: true \}}\)', f"f12-steps.ts：{label} は読み上げの名前で探す")
        body = fn(OPS, "ensureProposal")
        self.assertNotRegex(body, r'getByLabel\("理由"', "値段の案の理由（必須）を getByLabel で探さない")
        self.assertRegex(body, r'getByRole\("textbox", \{ name: "理由", exact: true \}\)', "理由は読み上げの名前で探す")

    def test_K1558_FM_003_notice_goes_to_list(self) -> None:
        self.assertRegex(read(TENANT_DIALOGS), r'\{ value: "band", label: "画面の上の帯" \}', "出す場所の選び肢に帯がある")
        self.assertRegex(read(WEB / "features" / "F12" / "ops" / "ws-dialogs.tsx"), r'NOTICE_START: NoticeState = \{[^}]*where: "band"',
                         "出す場所の既定は帯（帯だけのお知らせは顧客のお知らせの一覧に出ない）")
        body = fn(OPS, "sendWorkspaceNotice")
        self.assertRegex(body, r'name: "出す場所", exact: true \}\), "どちらも"\)', "1 社へのお知らせは出す場所「どちらも」（一覧で読み直すため）")
        self.assertIn('readAs(page, "/notices")', read(SPEC_OPS), "試験は顧客のお知らせの一覧で読み直す")

    def test_K1558_FM_004_stop_button_label(self) -> None:
        self.assertRegex(read(WS_SHAPE), r'`\$\{mdOf\(form\.stopOn\)\} に止める`', "日を決めて止めるの押す字は「M/DD に止める」")
        rx = stop_label_rx()
        for ok in ("1/05 に止める", "12/21 に止める"):
            self.assertRegex(ok, rx, f"STOP_ON_LABEL が {ok} に当たる")
        for ng in ("止める", "すぐ止める", "12/2 に止める", "2026-12-21 に止める"):
            self.assertNotRegex(ng, rx, f"STOP_ON_LABEL が {ng} に当たらない")
        body = fn(OPS, "scheduleStop")
        self.assertIn("STOP_ON_LABEL", body, "scheduleStop は「M/DD に止める」を押す")
        self.assertNotRegex(body, r'name: "止める", exact: true', "小窓の押す字は「止める」ではない")

    def test_K1558_FM_005_resume_only_after_stopped(self) -> None:
        self.assertRegex(read(TENANT_FRAME), r'\{isStopped \? "再開する" : "止める"\}', "⋯ の「再開する」は止めている会社だけ")
        self.assertRegex(read(WS_SHAPE), r"if \(!s\.stopped_at && ws\.state !== \"stopped\"\) return null;",
                         "止める日が決まっただけの会社には止めている帯（［再開する］）が出ない")
        now = fn(OPS, "stopNow")
        self.assertRegex(now, r'"規約に反する"', "すぐ止めるは 規約に反する（すぐは 規約に反する・危ない だけ）")
        self.assertRegex(now, r'getByRole\("radio", \{ name: /\^すぐ止める/ \}\)\.check\(\)', "「すぐ止める」を選ぶ")
        self.assertRegex(now, r'name: "すぐ止める", exact: true \}\), STOP_RE\)', "［すぐ止める］で止める口")
        self.assertIn("このワークスペースは止めています", fn(OPS, "resume"), "再開は止めている帯が出てから押す")
        spec = code(SPEC_OPS)
        body = spec.split('test("K1102-STG-01', 1)[1].split("\ntest(", 1)[0]
        order = [body.find(x) for x in ("scheduleStop(ops", "stopNow(ops", "resume(ops")]
        self.assertTrue(all(i >= 0 for i in order) and order == sorted(order), "STG-01 は 日を決める → すぐ止める → 再開 の順")
        self.assertRegex(body, r'toContain\("stop"\)', "日を決めた後、管理者の帯に stop")
        self.assertRegex(body, r'not\.toContain\("stop"\)', "再開の後、帯に stop が無い")
        self.assertRegex(body, r'\["stopped_at"\], "止めた時刻が在る（止めている）"\)\.toBe\("string"\)', "すぐ止めた後は stopped_at が在る")

    def test_K1558_FM_006_proposal_is_a_page(self) -> None:
        plans = read(PLANS_VIEW)
        self.assertIn("下書きにする", plans, "案の頁の保存は「下書きにする」")
        self.assertNotIn("保存する", plans, "案の頁に「保存する」は無い")
        self.assertIn('の値段を変える案', plans, "案の頁の見出し")
        body = fn(OPS, "ensureProposal")
        self.assertRegex(body, r'name: "変える案を作る", exact: true \}\)\.nth\(1\)', "2 つ目（team）の［変える案を作る］")
        self.assertNotIn('getByRole("dialog")', body, "案は小窓でなく頁")
        self.assertRegex(body, r'name: /の値段を変える案\$/', "頁の見出しを待つ")
        self.assertRegex(body, r'getByLabel\("人数", \{ exact: true \}\)', "人数を変える（何も変えない案は no_change で断られる）")
        self.assertRegex(body, r"Number\(await members\.inputValue\(\)\) \+ 1", "人数を 1 人増やす")
        self.assertRegex(body, r'name: "下書きにする", exact: true \}\), PROPOSALS_RE, "POST"\)', "［下書きにする］で作る口")
        self.assertNotIn("保存する", body)
        spec = code(SPEC_OPS).split('test("K1102-STG-02', 1)[1]
        self.assertLess(spec.find('toEqual(["free", "team", "business"])'), spec.find("ensureProposal("),
                        "STG-02 はプランの並び（2 つ目が team）を確かめてから案を作る")

    def test_K1558_FM_007_step_up_on_guarded(self) -> None:
        guard = fn(OPS, "pressGuarded")
        self.assertRegex(guard, r"if \(first !== 403\) return first;", "1 回目が 403 のときだけ取り直す")
        self.assertRegex(guard, r'name: "パスキーで確かめる", exact: true', "取り直しは［パスキーで確かめる］")
        for name, re_name in [("openPeek", "PEEK_RE"), ("scheduleStop", "STOP_RE"), ("stopNow", "STOP_RE"), ("resume", "RESUME_RE")]:
            self.assertRegex(fn(OPS, name), rf"pressGuarded\(page, .*{re_name}\)", f"{name} は取り直しを通す（中を見る・止める・再開は取り直しを求める口）")

    def test_K1558_FM_008_choose_waits_for_value(self) -> None:
        for p, fname in [(OPS, "choose")]:
            body = fn(p, fname)
            self.assertIn("await box.click();", body)
            self.assertRegex(body, r"await expect\(box\)\.toContainText\(picked\);", f"{p.name}：選んだ字が欄に出るまで待つ")
        self.assertRegex(code(F12), r'await expect\(kind\)\.toContainText\("うまく動かない"\);', "何について に選んだ字が出るまで待つ")
        self.assertRegex(code(GUEST), r"await expect\(inbox\)\.toContainText\(picked\);", "届け先に選んだ字が出るまで待つ")
        for p in MINE:
            self.assertNotRegex(code(p), r"waitForTimeout|\.route\(|process\.env|console\.", f"{p.name}：固定の待ち・網の手前・環境の値・標準出力を使わない")

    def test_K1558_FM_010_stop_only_own_throwaway_company(self) -> None:
        body = code(SPEC_OPS).split('test("K1102-STG-01', 1)[1].split("\ntest(", 1)[0]
        self.assertRegex(body, r'const me = person\(', "STG-01 は回ごとの新しい人と会社を作る")
        self.assertRegex(body, r"const wsId = await workspaceIdOf\(ops, me\.company\);", "止める会社は STG-01 が登録した会社の id")
        for call in ("scheduleStop(ops, wsId!)", "stopNow(ops, wsId!)", "resume(ops, wsId!)"):
            self.assertIn(call, body, f"{call}：止める・戻すのはその会社だけ")
        self.assertRegex(body, r'stopNow\(ops, wsId!\), "[^"]+"\)\.toBe\(201\)', "すぐ止めるが落ちたら（201 でない）そこで赤")

    def test_K1558_FM_011_resume_checked_after_stop(self) -> None:
        body = code(SPEC_OPS).split('test("K1102-STG-01', 1)[1].split("\ntest(", 1)[0]
        self.assertRegex(body, r'resume\(ops, wsId!\), "[^"]+"\)\.toBe\(201\)', "再開（戻す）が落ちたら（201 でない）赤")
        self.assertRegex(body, r'ws3\["stop"\] \?\? null, "[^"]+"\)\.toBeNull\(\)', "再開の後、運営の口の読み直しで止める印が無い")
        self.assertRegex(fn(OPS, "resume"), r'await expect\(page\.getByText\("このワークスペースは止めています", \{ exact: true \}\)\)\.toBeVisible\(\);',
                         "再開は止めている帯を待ってから押す（帯が出なければ時間切れで赤）")

    def test_K1558_FM_009_g65(self) -> None:
        lines = [ln for ln in read(G65).splitlines() if ln.strip()]
        self.assertEqual(lines, ["python3 scripts/ci/k1558_staging_screens_test.py"])


if __name__ == "__main__":
    unittest.main()
