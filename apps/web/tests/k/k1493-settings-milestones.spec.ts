// v1.0.4 K-1493「チケットの設定 › 節目」の画面の試験（実 Chrome・実装より先に積む）。決め D-128.210（answer=64c4dc682019）。
//   正のモック：/dev/mock/v104-controls/milestones・milestones-edit・milestones-delete（本番と同じ部品 features/F9/settings/milestone-panel.tsx・
//   写し .ticket-flow/out/v1.0.4/controls/shots/milestones*）。入れ物・タブの骨組み・管理者だけの確かめは K-707 のまま。
//   ログイン・外枠・役は本物（signupViaApi・loginAs）。節目の口 5 本は milestones-mock.ts、ほかの設定の口と人数は settings-mock.ts で網の手前で差し替える。
//   答えの形は 11_tickets/K-1490.md・K-1491.md。今日は 2026-12-02（下絵の TODAY）に止める。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Browser, type Page } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { WS_WIDTHS, matchWs } from "./f9-ws-match";
import { M_DEC, M_HOSHU, M_NENDO, milestonesTaka, mockMilestones, type MileA, type MMock } from "./milestones-mock";
import { err, mockSettings, msg } from "./settings-mock";

const PATH = "/workspace/ticket-settings";
const LIST = 'ol[aria-label="マイルストーン"]';
const DLG = ".k-dialog";
const MOCK = "/dev/mock/v104-controls";
const NOW = new Date("2026-12-02T09:00:00+09:00");
const WIDTHS = [320, 375, 768, 1024, 1440] as const;
const overflowX = (p: Page) =>
  p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const row = (page: Page, name: string) =>
  page
    .locator(`${LIST} li.k-f9s-stage`)
    .filter({ has: page.locator(".k-color-tag-text", { hasText: new RegExp(`^${name}$`) }) });
const editBtn = (page: Page, name: string) => page.getByRole("button", { name: `${name}を直す`, exact: true });
const delBtn = (page: Page, name: string) => page.getByRole("button", { name: `${name}を消す`, exact: true });
const grip = (page: Page, name: string) => page.getByRole("button", { name: `${name}を並べ替える`, exact: true });
const edit = (page: Page, name: string) => row(page, name).locator(".k-f9s-stage-edit");
const faces = (page: Page) => page.locator(`${LIST} .k-f9s-stage-row .k-color-tag-text`);
const names = (page: Page) => faces(page).allTextContents();
const addBtn = (page: Page) => page.getByRole("button", { name: "マイルストーンを足す", exact: true });
/** 日付の欄（K-1436 の DateField）で日を 1 つ選ぶ：引き金を押し、格子の日を押す（1 回で決まって閉じる） */
async function pickDay(scope: ReturnType<Page["locator"]>, page: Page, label: string): Promise<void> {
  await scope.locator(".k-datefield-trigger").click();
  await page.locator(".k-datefield-pop").getByRole("button", { name: label, exact: true }).click();
  await expect(page.locator(".k-datefield-pop")).toBeHidden();
}

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

async function openTab(page: Page, width = 1440): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  await loginAs(page, owner.token);
  await page.goto(`${PATH}?tab=milestones`);
  await expect(page.locator(LIST)).toBeVisible();
}
async function open(page: Page, rows: MileA[] = milestonesTaka()): Promise<MMock> {
  await mockSettings(page);
  const mk = await mockMilestones(page, { rows });
  await openTab(page);
  return mk;
}

// ---------------------------------------------------------------- モックと本番の突き合わせ
for (const w of WS_WIDTHS) {
  for (const [id, drive] of [
    ["milestones", async () => undefined],
    ["milestones-edit", async (p: Page) => editBtn(p, "12 月の締め").click()],
    ["milestones-delete", async (p: Page) => delBtn(p, "12 月の締め").click()],
  ] as const) {
    test(`K1493-UI-001 ${id} 幅 ${w}：一覧（つまみ・旗と期日の顔・使っている数・直す・消す）・直す欄（名前・期日・説明・やめる・保存する）・消す小窓（移すか外すか・移す先の節目・N 件を移して消す）・「節目を足す」の位置と大きさと字がモックと同じ（matchWs の bad が 0）`, async ({
      browser,
    }: {
      browser: Browser;
    }) => {
      const { bad, rows } = await matchWs(
        browser,
        id,
        w,
        async (page) => {
          await mockSettings(page);
          await mockMilestones(page);
          await openTab(page, w);
          await drive(page);
        },
        { base: MOCK },
      );
      expect(rows.length, "比べた役が 1 つも無い").toBeGreaterThan(1);
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

// ---------------------------------------------------------------- 開く・読む
test("K1493-UI-002 タブ「節目」が種別・状態・優先度の次・項目の前に在り、押すと ?tab=milestones に移って節目の口を 1 回読む・再読み込みでも同じタブ・見出しの説明は「種別・状態・優先度・節目・項目」", async ({
  page,
}) => {
  await mockSettings(page);
  const mk = await mockMilestones(page);
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(PATH);
  await expect(page.getByRole("tablist", { name: "チケットの設定の中" }).getByRole("tab")).toHaveText([
    "種別",
    "状態",
    "優先度",
    "マイルストーン",
    "追加項目",
  ]);
  await expect(
    page.getByText("チケットの種別・状態・優先度・マイルストーン・追加項目を、会社のやり方に合わせます"),
  ).toBeVisible();
  await page.getByRole("tab", { name: "マイルストーン", exact: true }).click();
  await expectArrived(page, /tab=milestones/);
  await expect(page.locator(LIST)).toBeVisible();
  await expect.poll(() => mk.count("list")).toBe(1);
  await page.reload();
  await expect(page.getByRole("tab", { name: "マイルストーン", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(LIST)).toBeVisible();
});

test("K1493-UI-003 一覧：上から 12 月の締め・保守契約の更新・新年度の準備・顔は旗の形と期日（12/25・01/15・03/31）・「14 件で使用中」「6 件で使用中」「まだ使われていません」・説明文（期日を過ぎた節目も消すまで選べる）", async ({
  page,
}) => {
  await open(page);
  await expect(faces(page)).toHaveText(["12 月の締め", "保守契約の更新", "新年度の準備"]);
  for (const [n, due, lock] of [
    ["12 月の締め", "12/25", "14 件で使用中"],
    ["保守契約の更新", "01/15", "6 件で使用中"],
    ["新年度の準備", "03/31", "まだ使われていません"],
  ] as const) {
    await expect(row(page, n).locator(".k-color-tag")).toHaveAttribute("data-color", "indigo");
    await expect(row(page, n).locator(".k-face .k-color-tag-icon")).toHaveCount(1);
    await expect(row(page, n).locator(".k-face .k-face-sub")).toHaveText(due);
    await expect(row(page, n).locator(".k-f9s-lock")).toHaveText(lock);
  }
  await expect(
    page.getByText(
      "上から順に、マイルストーンを選ぶ所に並びます。左のつまみで並べ替えます。期日を過ぎたマイルストーンも、消すまでは選べます。",
    ),
  ).toBeVisible();
});

test("K1493-UI-004 節目が 0 件：一覧の代わりに「節目はまだありません」・「節目を足す」は押せる・口は読む 1 回だけ", async ({
  page,
}) => {
  await mockSettings(page);
  const mk = await mockMilestones(page, { rows: [] });
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(`${PATH}?tab=milestones`);
  await expect(page.getByText("マイルストーンはまだありません", { exact: true })).toBeVisible();
  await expect(page.locator(`${LIST} li`)).toHaveCount(0);
  await expect(addBtn(page)).not.toHaveAttribute("aria-disabled", "true");
  await expect.poll(() => mk.count("list")).toBe(1);
  await expect.poll(() => mk.calls.filter((c) => c.op !== "list").length).toBe(0);
});

// ---------------------------------------------------------------- 直す
test("K1493-UI-005 「直す」で行が開き、名前（今の名前）・期日（12/25 の日付の欄）・説明（空）・やめる・保存する・開くのは 1 行だけ・「やめる」は口を呼ばず閉じる", async ({
  page,
}) => {
  const mk = await open(page);
  await editBtn(page, "12 月の締め").click();
  const e = edit(page, "12 月の締め");
  await expect(e.getByRole("textbox", { name: "名前", exact: true })).toHaveValue("12 月の締め");
  await expect(e.locator(".k-datefield-trigger")).toContainText("12/25");
  await expect(e.getByRole("textbox", { name: "説明", exact: true })).toHaveValue("");
  await expect(editBtn(page, "12 月の締め")).toHaveCount(0);
  await editBtn(page, "新年度の準備").click();
  await expect(page.locator(`${LIST} .k-f9s-stage-edit`)).toHaveCount(1);
  await edit(page, "新年度の準備").getByRole("button", { name: "やめる", exact: true }).click();
  await expect(page.locator(`${LIST} .k-f9s-stage-edit`)).toHaveCount(0);
  await expect.poll(() => mk.count("update")).toBe(0);
});

test("K1493-UI-006 名前・期日・説明を直して保存：書く口 1 回・体は変えた欄だけ（name・due_on・description）・お知らせ「節目「12 月の請求の締め」を保存しました」・直す欄が閉じ顔の名前と期日が替わり、節目を読み直す", async ({
  page,
}) => {
  const mk = await open(page);
  await editBtn(page, "12 月の締め").click();
  const e = edit(page, "12 月の締め");
  await e.getByRole("textbox", { name: "名前", exact: true }).fill("12 月の請求の締め");
  await pickDay(e, page, "12月28日（月）");
  await e.getByRole("textbox", { name: "説明", exact: true }).fill("この日までに 12 月分の請求をすべて送る");
  await e.getByRole("button", { name: "保存する", exact: true }).click();
  await expect.poll(() => mk.count("update")).toBe(1);
  await expect
    .poll(() => mk.last("update"))
    .toMatchObject({
      id: M_DEC,
      body: { name: "12 月の請求の締め", due_on: "2026-12-28", description: "この日までに 12 月分の請求をすべて送る" },
    });
  await expect.poll(() => Object.keys(mk.last("update")?.body ?? {}).sort()).toEqual(["description", "due_on", "name"]);
  await expect(
    page.getByRole("status").filter({ hasText: "マイルストーン「12 月の請求の締め」を保存しました" }),
  ).toBeVisible();
  await expect(page.locator(`${LIST} .k-f9s-stage-edit`)).toHaveCount(0);
  await expect(row(page, "12 月の請求の締め").locator(".k-face .k-face-sub")).toHaveText("12/28");
  await expect.poll(() => mk.count("list")).toBe(2);
});

test("K1493-UI-007 期日だけを直すと体は due_on だけ・説明を消すと description は null・今日より前の日（12/01）も選んで保存できる・何も変えていないと「保存する」は押せない形で口を呼ばない", async ({
  page,
}) => {
  const mk = await open(page, [{ ...milestonesTaka()[0]!, description: "請求を送る" }, ...milestonesTaka().slice(1)]);
  await editBtn(page, "12 月の締め").click();
  const e = edit(page, "12 月の締め");
  const save = e.getByRole("button", { name: "保存する", exact: true });
  await expect(save).toHaveAttribute("aria-disabled", "true");
  await save.click({ force: true });
  await expect.poll(() => mk.count("update")).toBe(0);
  await pickDay(e, page, "12月24日（木）");
  await save.click();
  await expect.poll(() => mk.last("update")?.body).toEqual({ due_on: "2026-12-24" });
  await editBtn(page, "12 月の締め").click();
  const e2 = edit(page, "12 月の締め");
  await e2.getByRole("textbox", { name: "説明", exact: true }).fill("");
  await e2.getByRole("button", { name: "保存する", exact: true }).click();
  await expect.poll(() => mk.count("update")).toBe(2);
  await expect.poll(() => mk.last("update")?.body).toEqual({ description: null });
  // 期日を過ぎた日も選べる（D-128.210・min を渡さない）：今日 12/02 より前の 12/01 を選んで保存できる
  await editBtn(page, "12 月の締め").click();
  const e3 = edit(page, "12 月の締め");
  await pickDay(e3, page, "12月1日（火）");
  await e3.getByRole("button", { name: "保存する", exact: true }).click();
  await expect.poll(() => mk.count("update")).toBe(3);
  await expect.poll(() => mk.last("update")?.body).toEqual({ due_on: "2026-12-01" });
});

test("K1493-UI-008 名前が空／全角空白だけ →「名前を入れてください」・41 字 →「名前は 40 字までです」・説明 501 字 →「説明は 500 字までです」・aria-invalid・口を呼ばない／40 字・500 字ちょうどは保存できる", async ({
  page,
}) => {
  const mk = await open(page);
  await editBtn(page, "新年度の準備").click();
  const e = edit(page, "新年度の準備");
  const save = e.getByRole("button", { name: "保存する", exact: true });
  const box = e.getByRole("textbox", { name: "名前", exact: true });
  for (const [v, text] of [
    ["", "名前を入れてください"],
    ["　", "名前を入れてください"],
    ["字".repeat(41), "名前は 40 字までです"],
  ] as const) {
    await box.fill(v);
    await save.click({ force: true });
    await expect(e.getByText(text)).toBeVisible();
    await expect(box).toHaveAttribute("aria-invalid", "true");
  }
  await box.fill("新年度の準備");
  const desc = e.getByRole("textbox", { name: "説明", exact: true });
  await desc.fill("説".repeat(501));
  await save.click({ force: true });
  await expect(e.getByText("説明は 500 字までです")).toBeVisible();
  await expect(desc).toHaveAttribute("aria-invalid", "true");
  await expect.poll(() => mk.count("update")).toBe(0);
  await box.fill("字".repeat(40));
  await desc.fill("説".repeat(500));
  await save.click();
  await expect.poll(() => mk.count("update")).toBe(1);
});

test("K1493-UI-009 直すの失敗：409 E-MIL-001（同じ名前）は名前の欄の下に正本の文で欄は閉じず中身が残る／503・網の切れは赤い箱（role=alert）で押し直せる／二度押しでも口は 1 回／404（開いている間に消された）は赤い箱と読み直し", async ({
  page,
}) => {
  const mk = await open(page);
  mk.script("update", err(409, "E-MIL-001"), err(503, "E-PAGE-003"), "network");
  await editBtn(page, "新年度の準備").click();
  const e = edit(page, "新年度の準備");
  const box = e.getByRole("textbox", { name: "名前", exact: true });
  const save = e.getByRole("button", { name: "保存する", exact: true });
  await box.fill("保守契約の更新");
  await save.click();
  await expect(e.getByText(msg("E-MIL-001"))).toBeVisible();
  await expect(box).toHaveValue("保守契約の更新");
  await box.fill("4 月の準備");
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: msg("E-PAGE-003").split("。")[0]! })).toBeVisible();
  await save.click();
  await expect(page.getByRole("alert").filter({ hasText: msg("E-PAGE-007").split("。")[0]! })).toBeVisible();
  const go = mk.hold("update");
  await save.click();
  await save.click({ force: true });
  go();
  await expect(page.locator(`${LIST} .k-f9s-stage-edit`)).toHaveCount(0);
  await expect.poll(() => mk.count("update")).toBe(4);
  mk.script("update", err(404, "E-PAGE-001"));
  await editBtn(page, "保守契約の更新").click();
  const e2 = edit(page, "保守契約の更新");
  await e2.getByRole("textbox", { name: "名前", exact: true }).fill("保守の更新");
  const lists = mk.count("list");
  await e2.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: msg("E-PAGE-001").split("。")[0]! })).toBeVisible();
  await expect.poll(() => mk.count("list")).toBeGreaterThan(lists);
});

// ---------------------------------------------------------------- 足す
test("K1493-UI-010 「節目を足す」の小窓（名前・期日〔初めは空〕・説明）で足す：名前か期日が空なら口を呼ばない（「名前を入れてください」「期日を選んでください」）・409 E-MIL-001 は小窓の名前の欄の下で閉じない・口 1 回（体は name・due_on・description）・閉じる・一覧の最後に出る・お知らせ「節目「4 月の新人の受け入れ」を足しました」", async ({
  page,
}) => {
  const mk = await open(page);
  await addBtn(page).click();
  const d = page.locator(DLG);
  await expect(d.getByRole("heading", { name: "マイルストーンを足す" })).toBeVisible();
  await expect(d.locator(".k-datefield-trigger")).toContainText("日付を選ぶ");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByText("名前を入れてください")).toBeVisible();
  await expect(d.getByText("期日を選んでください")).toBeVisible();
  await expect.poll(() => mk.count("create")).toBe(0);
  mk.script("create", err(409, "E-MIL-001"));
  await d.getByRole("textbox", { name: "名前", exact: true }).fill("保守契約の更新");
  await pickDay(d, page, "12月10日（木）");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByText(msg("E-MIL-001"))).toBeVisible();
  await expect(page.locator(DLG)).toHaveCount(1);
  await d.getByRole("textbox", { name: "名前", exact: true }).fill("4 月の新人の受け入れ");
  await d.getByRole("textbox", { name: "説明", exact: true }).fill("入社の前に席と端末を用意する");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect.poll(() => mk.count("create")).toBe(2);
  await expect
    .poll(() => mk.last("create")?.body)
    .toEqual({ name: "4 月の新人の受け入れ", due_on: "2026-12-10", description: "入社の前に席と端末を用意する" });
  await expect(page.locator(DLG)).toHaveCount(0);
  await expect(faces(page)).toHaveText(["12 月の締め", "保守契約の更新", "新年度の準備", "4 月の新人の受け入れ"]);
  await expect(
    page.getByRole("status").filter({ hasText: "マイルストーン「4 月の新人の受け入れ」を足しました" }),
  ).toBeVisible();
});

test("K1493-UI-011 説明を空のまま足すと体に description が入らない／200 のときは「節目を足す」が押せない形（title「節目は 200 までです」）・口が 409 E-MIL-002 のときは小窓の中の赤字で閉じない／503・網の切れは小窓の中の赤い箱で閉じず中身が残る／二度押しでも口は 1 回", async ({
  page,
}) => {
  const many: MileA[] = Array.from({ length: 200 }, (_, i) => ({
    id: `0193c5a0-0000-7000-8000-0000000b${String(i).padStart(4, "0")}`,
    name: `マイルストーン${i + 1}`,
    due_on: "2027-01-01",
    description: null,
    position: (i + 1) * 10,
    ticket_count: 0,
  }));
  const mk = await open(page, many);
  await expect(addBtn(page)).toHaveAttribute("aria-disabled", "true");
  await expect(addBtn(page)).toHaveAttribute("title", "マイルストーンは 200 までです");
  await addBtn(page).click({ force: true });
  await expect(page.locator(DLG)).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const mk2 = await open(page);
  await addBtn(page).click();
  const d = page.locator(DLG);
  await d.getByRole("textbox", { name: "名前", exact: true }).fill("決算の準備");
  await pickDay(d, page, "12月15日（火）");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect.poll(() => mk2.last("create")?.body).toEqual({ name: "決算の準備", due_on: "2026-12-15" });
  mk2.script("create", err(409, "E-MIL-002"));
  await addBtn(page).click();
  await d.getByRole("textbox", { name: "名前", exact: true }).fill("決算の確定");
  await pickDay(d, page, "12月16日（水）");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByText(msg("E-MIL-002"))).toBeVisible();
  await expect(page.locator(DLG)).toHaveCount(1);
  await expect.poll(() => mk.count("create")).toBe(0);
  await expect.poll(() => mk2.count("create")).toBe(2);
  // 503・網の切れは小窓の中の赤い箱（role=alert）で閉じず、入れた名前が残る
  mk2.script("create", err(503, "E-PAGE-003"), "network");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByRole("alert").filter({ hasText: msg("E-PAGE-003").split("。")[0]! })).toBeVisible();
  await expect(page.locator(DLG)).toHaveCount(1);
  await expect(d.getByRole("textbox", { name: "名前", exact: true })).toHaveValue("決算の確定");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByRole("alert").filter({ hasText: msg("E-PAGE-007").split("。")[0]! })).toBeVisible();
  await expect(page.locator(DLG)).toHaveCount(1);
  // 答えを待つ間は「足す」が押せない：二度押しでも口は 1 回
  const go = mk2.hold("create");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await d.getByRole("button", { name: "足す", exact: true }).click({ force: true });
  go();
  await expect(page.locator(DLG)).toHaveCount(0);
  await expect.poll(() => mk2.count("create")).toBe(5);
});

// ---------------------------------------------------------------- 消す
test("K1493-UI-012 使っていない節目を消す：確かめの小窓（「節目「新年度の準備」を消す」・元に戻せない旨・移すか外すかの選びも移す先の欄も無い）→「消す」で口 1 回（move_to も clear も無い）・一覧から消えお知らせ／「やめる」は口を呼ばない", async ({
  page,
}) => {
  const mk = await open(page);
  await delBtn(page, "新年度の準備").click();
  const d = page.locator(DLG);
  await expect(d.getByRole("heading", { name: "マイルストーン「新年度の準備」を消す" })).toBeVisible();
  await expect(d).toContainText("消したマイルストーンは元に戻せません。");
  await expect(d).not.toContainText("チケットの記録にはマイルストーンを替えたことが残ります");
  await expect(d.getByRole("radio")).toHaveCount(0);
  await expect(d.getByRole("combobox", { name: "移す先のマイルストーン" })).toHaveCount(0);
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  await expect.poll(() => mk.count("remove")).toBe(0);
  await delBtn(page, "新年度の準備").click();
  await page.locator(DLG).getByRole("button", { name: "消す", exact: true }).click();
  await expect.poll(() => mk.count("remove")).toBe(1);
  await expect.poll(() => mk.last("remove")).toMatchObject({ id: M_NENDO, moveTo: null, clear: null });
  await expect(faces(page)).toHaveText(["12 月の締め", "保守契約の更新"]);
  await expect(
    page.getByRole("status").filter({ hasText: "マイルストーン「新年度の準備」を消しました" }),
  ).toBeVisible();
});

test("K1493-UI-013 使っている節目を別の節目に移して消す：小窓に「「12 月の締め」は 14 件のチケットで使われています」・「別の節目に移す」が選ばれ、移す先（共通の選ぶ欄・消す節目は出ない・並びの先頭の保守契約の更新が選ばれる）→「14 件を移して消す」で口 1 回（move_to＝保守契約の更新の id）・一覧から消え、保守契約の更新が 20 件に", async ({
  page,
}) => {
  const mk = await open(page);
  await delBtn(page, "12 月の締め").click();
  const d = page.locator(DLG);
  await expect(d).toContainText("「12 月の締め」は 14 件のチケットで使われています");
  await expect(d.getByRole("radio", { name: "別のマイルストーンに移す", exact: true })).toBeChecked();
  const sel = d.getByRole("combobox", { name: "移す先のマイルストーン" });
  await expect(sel).toContainText("保守契約の更新");
  await sel.click();
  await expect(page.getByRole("option")).toHaveText([/保守契約の更新/, /新年度の準備/]);
  await page.getByRole("option", { name: /保守契約の更新/ }).click();
  await d.getByRole("button", { name: "14 件を移して消す", exact: true }).click();
  await expect.poll(() => mk.count("remove")).toBe(1);
  await expect.poll(() => mk.last("remove")).toMatchObject({ id: M_DEC, moveTo: M_HOSHU, clear: null });
  await expect(faces(page)).toHaveText(["保守契約の更新", "新年度の準備"]);
  await expect(row(page, "保守契約の更新").locator(".k-f9s-lock")).toHaveText("20 件で使用中");
});

test("K1493-UI-014 使っている節目を、節目を外して消す：「節目を外す（節目なしにする）」を選ぶと移す先の欄は押せない形・ボタンは「14 件の節目を外して消す」→ 口 1 回（clear=true・move_to なし）／ほかに節目が無いときは「別の節目に移す」が押せない形で「節目を外す」が初めから選ばれる", async ({
  page,
}) => {
  const mk = await open(page);
  await delBtn(page, "12 月の締め").click();
  const d = page.locator(DLG);
  await d.getByRole("radio", { name: "マイルストーンを外す（マイルストーンなしにする）", exact: true }).check();
  await expectDisabled(d.getByRole("combobox", { name: "移す先のマイルストーン" }));
  await d.getByRole("button", { name: "14 件のマイルストーンを外して消す", exact: true }).click();
  await expect.poll(() => mk.count("remove")).toBe(1);
  await expect.poll(() => mk.last("remove")).toMatchObject({ id: M_DEC, moveTo: null, clear: "true" });
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await open(page, [milestonesTaka()[0]!]);
  await delBtn(page, "12 月の締め").click();
  const d2 = page.locator(DLG);
  await expectDisabled(d2.getByRole("radio", { name: "別のマイルストーンに移す", exact: true }));
  await expect(
    d2.getByRole("radio", { name: "マイルストーンを外す（マイルストーンなしにする）", exact: true }),
  ).toBeChecked();
  await expect(d2.getByRole("button", { name: "14 件のマイルストーンを外して消す", exact: true })).toBeVisible();
});

test("K1493-UI-015 消す口の失敗：409 E-MIL-004（その間に使われた）は小窓に正本の文と移すか外すかの選びを出して閉じない・409 E-MIL-005（移す先が消された）は小窓の中の赤字と一覧の読み直し・503 は赤い箱。どれも一覧に残る", async ({
  page,
}) => {
  const mk = await open(page);
  mk.script("remove", err(409, "E-MIL-004", { ticket_count: 3 }));
  await delBtn(page, "新年度の準備").click();
  // その間に 3 件で使われた（読み直すと 3 件と答える・口の答えと読み直しをそろえる）
  mk.rows = mk.rows.map((r) => (r.id === M_NENDO ? { ...r, ticket_count: 3 } : r));
  await page.locator(DLG).getByRole("button", { name: "消す", exact: true }).click();
  const d = page.locator(DLG);
  await expect(d).toContainText(msg("E-MIL-004"));
  await expect(d.getByRole("radio", { name: "別のマイルストーンに移す", exact: true })).toBeChecked();
  await expect(d.getByRole("button", { name: "3 件を移して消す", exact: true })).toBeVisible();
  // E-MIL-004 の後の読み直しが済んでから数える（E-MIL-005 の後の読み直しを別に見る）
  await expect.poll(() => mk.count("list")).toBeGreaterThan(1);
  mk.script("remove", err(409, "E-MIL-005"));
  const lists = mk.count("list");
  await d.getByRole("button", { name: "3 件を移して消す", exact: true }).click();
  await expect(d.getByText(msg("E-MIL-005"))).toBeVisible();
  await expect.poll(() => mk.count("list")).toBeGreaterThan(lists);
  mk.script("remove", err(503, "E-PAGE-003"));
  await d.getByRole("button", { name: "3 件を移して消す", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: msg("E-PAGE-003").split("。")[0]! })).toBeVisible();
  await expect(row(page, "新年度の準備")).toHaveCount(1);
});

// ---------------------------------------------------------------- 並べ替え
test("K1493-UI-016 キーボードで並べ替え：新年度の準備のつまみで Enter（つかむ）→ ↑ ↑ → Enter（落とす）で書く口 1 回・体の milestone_ids は全部の id（新年度・12 月・保守）・並びが替わる・Esc は元に戻して口を呼ばない", async ({
  page,
}) => {
  const mk = await open(page);
  await grip(page, "新年度の準備").focus();
  await page.keyboard.press("Enter");
  await expect(grip(page, "新年度の準備")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Escape");
  await expect(faces(page)).toHaveText(["12 月の締め", "保守契約の更新", "新年度の準備"]);
  await expect.poll(() => mk.count("reorder")).toBe(0);
  await grip(page, "新年度の準備").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect.poll(() => mk.count("reorder")).toBe(1);
  await expect.poll(() => mk.last("reorder")?.body).toEqual({ milestone_ids: [M_NENDO, M_DEC, M_HOSHU] });
  await expect(faces(page)).toHaveText(["新年度の準備", "12 月の締め", "保守契約の更新"]);
});

test("K1493-UI-017 つまみを掴んで落とす（マウス）で書く口 1 回・並べ替えの 409 E-MIL-003 は帯に正本の文・並びを元に戻して読み直す", async ({
  page,
}) => {
  const mk = await open(page);
  await grip(page, "新年度の準備").dragTo(grip(page, "12 月の締め"));
  await expect.poll(() => mk.count("reorder")).toBe(1);
  await expect(faces(page)).toHaveText(["新年度の準備", "12 月の締め", "保守契約の更新"]);
  // 並べ替えの成功の後の読み直しが済んでから数える（E-MIL-003 の後の読み直しを別に見る）
  await expect.poll(() => mk.count("list")).toBeGreaterThan(1);
  mk.script("reorder", err(409, "E-MIL-003"));
  const lists = mk.count("list");
  await grip(page, "保守契約の更新").dragTo(grip(page, "新年度の準備"));
  await expect(page.getByText(msg("E-MIL-003"))).toBeVisible();
  await expect.poll(() => names(page)).toEqual(["新年度の準備", "12 月の締め", "保守契約の更新"]);
  await expect.poll(() => mk.count("list")).toBeGreaterThan(lists);
});

// ---------------------------------------------------------------- 読めない・幅・字
test("K1493-UI-018 節目の口が 503 のときは「節目を読めませんでした」と「もう一度読む」・押すと読み直して一覧が出る（口 2 回）／名前と説明の HTML は文字として出る", async ({
  page,
}) => {
  await mockSettings(page);
  const mk = await mockMilestones(page, {
    rows: [
      ...milestonesTaka(),
      {
        id: "0193c5a0-0000-7000-8000-00000000a004",
        name: "<img src=x>",
        due_on: "2027-02-01",
        description: "<b>太</b>",
        position: 40,
        ticket_count: 0,
      },
    ],
  });
  mk.script("list", err(503, "E-PAGE-003"));
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(`${PATH}?tab=milestones`);
  await expect(page.getByText("マイルストーンを読めませんでした")).toBeVisible();
  await page.getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(page.locator(LIST)).toBeVisible();
  await expect.poll(() => mk.count("list")).toBe(2);
  await expect(row(page, "<img src=x>")).toBeVisible();
  await editBtn(page, "<img src=x>").click();
  await expect(edit(page, "<img src=x>").getByRole("textbox", { name: "説明", exact: true })).toHaveValue("<b>太</b>");
  await expect(page.locator(`${LIST} img`)).toHaveCount(0);
  await expect(page.locator(`${LIST} b`)).toHaveCount(0);
});

for (const w of WIDTHS) {
  test(`K1493-UI-019 幅 ${w}：横のはみ出し 0（数値）・直す欄・消す小窓を開いても 0`, async ({ page }) => {
    await mockSettings(page);
    await mockMilestones(page);
    await openTab(page, w);
    expect(await overflowX(page)).toBe(0);
    await editBtn(page, "12 月の締め").click();
    expect(await overflowX(page)).toBe(0);
    await edit(page, "12 月の締め").getByRole("button", { name: "やめる", exact: true }).click();
    await delBtn(page, "12 月の締め").click();
    expect(await overflowX(page)).toBe(0);
  });
}
