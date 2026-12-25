// v1.0.4 K-1426「チケットの設定 › 優先度」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/v104-controls/priorities・priorities-edit・priorities-delete（本番と同じ部品 features/F9/settings/priority-panel.tsx・
//   写し .ticket-flow/out/v1.0.4/controls/shots/priorities*）。入れ物・タブの骨組み・管理者だけの確かめは K-707 のまま。
//   ログイン・外枠・役は本物（signupViaApi・loginAs）。優先度の口 5 本は priorities-mock.ts、ほかの設定の口と人数は settings-mock.ts で網の手前で差し替える。
//   答えの形は 11_tickets/K-1422.md・K-1423.md。本人の Bridge（127.0.0.1:38617）は届かせない。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Browser, type Page } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { WS_WIDTHS, matchWs } from "./f9-ws-match";
import { P_HIGH, P_LOW, P_MID, mockPriorities, prioritiesTaka, type PMock } from "./priorities-mock";
import { err, mockSettings, msg } from "./settings-mock";

const PATH = "/workspace/ticket-settings";
const LIST = 'ol[aria-label="優先度"]';
const DLG = ".k-dialog";
const MOCK = "/dev/mock/v104-controls";
const WIDTHS = [320, 375, 768, 1024, 1440] as const;
const overflowX = (p: Page) =>
  p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const row = (page: Page, name: string) =>
  page
    .locator(`${LIST} li.k-f9s-stage`)
    .filter({ has: page.locator(".k-f9s-stage-row .k-color-tag-text", { hasText: new RegExp(`^${name}$`) }) });
const editBtn = (page: Page, name: string) => page.getByRole("button", { name: `${name}を直す`, exact: true });
const delBtn = (page: Page, name: string) => page.getByRole("button", { name: `${name}を消す`, exact: true });
const grip = (page: Page, name: string) => page.getByRole("button", { name: `${name}を並べ替える`, exact: true });
const edit = (page: Page, name: string) => row(page, name).locator(".k-f9s-stage-edit");
/** 一覧の段の名前（待つ形で見る：toHaveText は読み直しが終わるまで待つ） */
const faces = (page: Page) => page.locator(`${LIST} .k-f9s-stage-row .k-color-tag-text`);
const names = (page: Page) => faces(page).allTextContents();

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi("株式会社ENGINE BASE");
});

async function openTab(page: Page, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  await loginAs(page, owner.token);
  await page.goto(`${PATH}?tab=priorities`);
  await expect(page.locator(LIST)).toBeVisible();
}
async function open(page: Page, rows = prioritiesTaka()): Promise<PMock> {
  await mockSettings(page);
  const mk = await mockPriorities(page, { rows });
  await openTab(page);
  return mk;
}

// ---------------------------------------------------------------- モックと本番の突き合わせ
for (const w of WS_WIDTHS) {
  for (const [id, drive] of [
    ["priorities", async () => undefined],
    ["priorities-edit", async (p: Page) => editBtn(p, "高").click()],
    ["priorities-delete", async (p: Page) => delBtn(p, "低").click()],
  ] as const) {
    test(`K1426-UI-001 ${id} 幅 ${w}：一覧（つまみ・色と印の顔・理由が必須と既定の札・使っている数・直す・消す）・直す欄（名前・色 16・印 4・理由を必須にする・やめる・保存する）・消す小窓（移す先・N 件を移して消す）・「優先度を足す」の位置と大きさと字がモックと同じ（matchWs の bad が 0）`, async ({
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
          await mockPriorities(page);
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
test("K1426-UI-002 タブ「優先度」が種別・状態の次に在り（項目の前に節目〔K-1493〕）、押すと ?tab=priorities に移って優先度の口を 1 回読む・再読み込みでも同じタブ・見出しの説明は「種別・状態・優先度・節目・項目」（節目は K-1493 が足す）", async ({
  page,
}) => {
  await mockSettings(page);
  const mk = await mockPriorities(page);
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
  await page.getByRole("tab", { name: "優先度", exact: true }).click();
  await expectArrived(page, /tab=priorities/);
  await expect(page.locator(LIST)).toBeVisible();
  await expect.poll(() => mk.count("list")).toBe(1);
  await page.reload();
  await expect(page.getByRole("tab", { name: "優先度", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(LIST)).toBeVisible();
});

test("K1426-UI-003 一覧：上から 高・中・低・顔は色と印（高＝red と上向き・中＝amber と横・低＝gray と下向き）・高に「理由が必須」・中に「既定」・「8 件で使用中」「41 件で使用中」「12 件で使用中」・説明文", async ({
  page,
}) => {
  await open(page);
  await expect(faces(page)).toHaveText(["高", "中", "低"]);
  await expect(row(page, "高").locator(".k-f9s-stage-row .k-color-tag")).toHaveAttribute("data-color", "red");
  await expect(row(page, "中").locator(".k-f9s-stage-row .k-color-tag")).toHaveAttribute("data-color", "amber");
  await expect(row(page, "低").locator(".k-f9s-stage-row .k-color-tag")).toHaveAttribute("data-color", "gray");
  await expect(row(page, "高")).toContainText("理由が必須");
  await expect(row(page, "中")).toContainText("既定");
  await expect(row(page, "低")).not.toContainText("既定");
  for (const [n, c] of [
    ["高", 8],
    ["中", 41],
    ["低", 12],
  ] as const)
    await expect(row(page, n).locator(".k-f9s-lock")).toHaveText(`${c} 件で使用中`);
  await expect(page.getByText("上から順に、優先度を選ぶ所に並びます", { exact: false })).toBeVisible();
});

test("K1426-UI-004 既定の段（中）の「消す」は押せない形（title「新しいチケットの既定の段なので消せません」）で押しても小窓も口も出ない・高と低は押せる", async ({
  page,
}) => {
  const mk = await open(page);
  await expect(delBtn(page, "中")).toHaveAttribute("aria-disabled", "true");
  await expect(delBtn(page, "中")).toHaveAttribute("title", "新しいチケットの既定の段なので消せません");
  await delBtn(page, "中").click({ force: true });
  await expect(page.locator(DLG)).toHaveCount(0);
  await expect.poll(() => mk.count("remove")).toBe(0);
  await expect(delBtn(page, "高")).not.toHaveAttribute("aria-disabled", "true");
  await expect(delBtn(page, "低")).not.toHaveAttribute("aria-disabled", "true");
});

// ---------------------------------------------------------------- 直す
test("K1426-UI-005 「直す」で行が開き、名前（今の名前）・色 16（今の色「赤」が選ばれる）・印 4（今の「上向き」が選ばれる）・「理由を必須にする」（高は入っている）・やめる・保存する・開くのは 1 行だけ・「やめる」は口を呼ばず閉じる", async ({
  page,
}) => {
  const mk = await open(page);
  await editBtn(page, "高").click();
  const e = edit(page, "高");
  await expect(e.getByRole("textbox", { name: "名前", exact: true })).toHaveValue("高");
  await expect(e.locator(".k-color-swatch")).toHaveCount(16);
  await expect(e.getByRole("radio", { name: "赤", exact: true })).toBeChecked();
  await expect(e.getByRole("group", { name: "印", exact: true }).getByRole("radio")).toHaveCount(4);
  await expect(e.getByRole("radio", { name: "上向き", exact: true })).toBeChecked();
  await expect(e.getByRole("checkbox", { name: "理由を必須にする" })).toBeChecked();
  await editBtn(page, "低").click();
  await expect(page.locator(`${LIST} .k-f9s-stage-edit`)).toHaveCount(1);
  await edit(page, "低").getByRole("button", { name: "やめる", exact: true }).click();
  await expect(page.locator(`${LIST} .k-f9s-stage-edit`)).toHaveCount(0);
  await expect.poll(() => mk.count("update")).toBe(0);
});

test("K1426-UI-006 名前・色・印・理由を直して保存：書く口 1 回・体は変えた欄だけ（name・color_key・dir・reason_required）・お知らせ「優先度「最低」を保存しました」・直す欄が閉じ顔が替わり、優先度を読み直す", async ({
  page,
}) => {
  const mk = await open(page);
  await editBtn(page, "低").click();
  const e = edit(page, "低");
  await e.getByRole("textbox", { name: "名前", exact: true }).fill("最低");
  await e.getByRole("radio", { name: "藍", exact: true }).check();
  await e.getByRole("radio", { name: "二重の上向き", exact: true }).check();
  await e.getByRole("checkbox", { name: "理由を必須にする" }).check();
  await e.getByRole("button", { name: "保存する", exact: true }).click();
  await expect.poll(() => mk.count("update")).toBe(1);
  await expect
    .poll(() => mk.last("update"))
    .toMatchObject({
      id: P_LOW,
      body: { name: "最低", color_key: "indigo", dir: "up2", reason_required: true },
    });
  await expect(page.getByRole("status").filter({ hasText: "優先度「最低」を保存しました" })).toBeVisible();
  await expect(page.locator(`${LIST} .k-f9s-stage-edit`)).toHaveCount(0);
  await expect(row(page, "最低").locator(".k-f9s-stage-row .k-color-tag")).toHaveAttribute("data-color", "indigo");
  await expect(row(page, "最低")).toContainText("理由が必須");
  await expect.poll(() => mk.count("list")).toBe(2);
});

test("K1426-UI-007 何も変えていないと「保存する」は押せない形で口を呼ばない・名前が空／全角空白だけ →「名前を入れてください」・21 字 →「名前は 20 字までです」・aria-invalid・口を呼ばない", async ({
  page,
}) => {
  const mk = await open(page);
  await editBtn(page, "低").click();
  const e = edit(page, "低");
  const save = e.getByRole("button", { name: "保存する", exact: true });
  await expect(save).toHaveAttribute("aria-disabled", "true");
  const box = e.getByRole("textbox", { name: "名前", exact: true });
  for (const [v, text] of [
    ["", "名前を入れてください"],
    ["　", "名前を入れてください"],
    ["字".repeat(21), "名前は 20 字までです"],
  ] as const) {
    await box.fill(v);
    await save.click({ force: true });
    await expect(e.getByText(text)).toBeVisible();
    await expect(box).toHaveAttribute("aria-invalid", "true");
  }
  await expect.poll(() => mk.count("update")).toBe(0);
});

test("K1426-UI-008 既定の段（中）の直す欄：「理由を必須にする」は押せない形で、説明「既定の段は理由を必須にできません」・保存の体に reason_required は入らない", async ({
  page,
}) => {
  const mk = await open(page);
  await editBtn(page, "中").click();
  const e = edit(page, "中");
  const box = e.getByRole("checkbox", { name: "理由を必須にする" });
  await expectDisabled(box);
  await expect(e.getByText("既定の段は理由を必須にできません")).toBeVisible();
  await e.getByRole("textbox", { name: "名前", exact: true }).fill("普通");
  await e.getByRole("button", { name: "保存する", exact: true }).click();
  await expect.poll(() => mk.count("update")).toBe(1);
  await expect.poll(() => mk.last("update")?.body).toEqual({ name: "普通" });
});

test("K1426-UI-009 口が 409 E-PRI-001（同じ名前）：名前の欄の下に正本の文・欄は閉じず中身が残る／503・網の切れは赤い箱（role=alert）に正本の文で中身は残り押し直せる／二度押しでも口は 1 回／E-PRI-007 は理由の欄の所に正本の文・404 は赤い箱と読み直し", async ({
  page,
}) => {
  const mk = await open(page);
  mk.script("update", err(409, "E-PRI-001"), err(503, "E-PAGE-003"), "network");
  await editBtn(page, "低").click();
  const e = edit(page, "低");
  await e.getByRole("textbox", { name: "名前", exact: true }).fill("高");
  const save = e.getByRole("button", { name: "保存する", exact: true });
  await save.click();
  await expect(e.getByText(msg("E-PRI-001"))).toBeVisible();
  await expect(e.getByRole("textbox", { name: "名前", exact: true })).toHaveValue("高");
  await e.getByRole("textbox", { name: "名前", exact: true }).fill("最低");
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
  // 画面からは起こせないが口が返しうる 2 つ：E-PRI-007 は理由の欄の下（欄は閉じない）・404（開いている間に消された）は赤い箱と読み直し
  mk.script("update", err(409, "E-PRI-007"), err(404, "E-PAGE-001"));
  await editBtn(page, "高").click();
  const e2 = edit(page, "高");
  await e2.getByRole("textbox", { name: "名前", exact: true }).fill("急ぎ");
  await e2.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(e2.getByText(msg("E-PRI-007"))).toBeVisible();
  await expect(page.locator(`${LIST} .k-f9s-stage-edit`)).toHaveCount(1);
  const lists = mk.count("list");
  await e2.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: msg("E-PAGE-001").split("。")[0]! })).toBeVisible();
  await expect.poll(() => mk.count("list")).toBeGreaterThan(lists);
});

// ---------------------------------------------------------------- 足す
test("K1426-UI-010 「優先度を足す」の小窓（名前・色〔初めは藍〕・印〔初めは横〕・理由を必須にする〔初めは外れ〕）で足す：409 E-PRI-001 は小窓の名前の欄の下で閉じない・口 1 回（体は name・color_key・dir・reason_required）・閉じる・一覧の最後に出る・お知らせ「優先度「最優先」を足しました」／空の名前は口を呼ばない", async ({
  page,
}) => {
  const mk = await open(page);
  await page.getByRole("button", { name: "優先度を足す", exact: true }).click();
  const d = page.locator(DLG);
  await expect(d.getByRole("heading", { name: "優先度を足す" })).toBeVisible();
  await expect(d.getByRole("radio", { name: "藍", exact: true })).toBeChecked();
  await expect(d.getByRole("radio", { name: "横", exact: true })).toBeChecked();
  await expect(d.getByRole("checkbox", { name: "理由を必須にする" })).not.toBeChecked();
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByText("名前を入れてください")).toBeVisible();
  await expect.poll(() => mk.count("create")).toBe(0);
  mk.script("create", err(409, "E-PRI-001"));
  await d.getByRole("textbox", { name: "名前", exact: true }).fill("高");
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect(d.getByText(msg("E-PRI-001"))).toBeVisible();
  await expect(page.locator(DLG)).toHaveCount(1);
  await d.getByRole("textbox", { name: "名前", exact: true }).fill("最優先");
  await d.getByRole("radio", { name: "赤", exact: true }).check();
  await d.getByRole("radio", { name: "二重の上向き", exact: true }).check();
  await d.getByRole("checkbox", { name: "理由を必須にする" }).check();
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await expect.poll(() => mk.count("create")).toBe(2);
  await expect
    .poll(() => mk.last("create")?.body)
    .toEqual({ name: "最優先", color_key: "red", dir: "up2", reason_required: true });
  await expect(page.locator(DLG)).toHaveCount(0);
  await expect(faces(page)).toHaveText(["高", "中", "低", "最優先"]);
  await expect(page.getByRole("status").filter({ hasText: "優先度「最優先」を足しました" })).toBeVisible();
});

test("K1426-UI-011 8 段のときは「優先度を足す」が押せない形（title「優先度は 8 つまでです」）・口が 409 E-PRI-002 のときは小窓の中の赤字で閉じない", async ({
  page,
}) => {
  const eight = [
    ...prioritiesTaka(),
    ...[4, 5, 6, 7, 8].map((i) => ({
      ...prioritiesTaka()[2]!,
      id: `0193c5a0-0000-7000-8000-00000000f10${i}`,
      key: `p-${i}`,
      name: `段${i}`,
      is_default: false,
      position: i * 10,
    })),
  ];
  const mk = await open(page, eight);
  const add = page.getByRole("button", { name: "優先度を足す", exact: true });
  await expect(add).toHaveAttribute("aria-disabled", "true");
  await expect(add).toHaveAttribute("title", "優先度は 8 つまでです");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const mk2 = await open(page);
  mk2.script("create", err(409, "E-PRI-002"));
  await page.getByRole("button", { name: "優先度を足す", exact: true }).click();
  await page.locator(DLG).getByRole("textbox", { name: "名前", exact: true }).fill("九つ目");
  await page.locator(DLG).getByRole("button", { name: "足す", exact: true }).click();
  await expect(page.locator(DLG).getByText(msg("E-PRI-002"))).toBeVisible();
  await expect(page.locator(DLG)).toHaveCount(1);
  await expect.poll(() => mk.count("create")).toBe(0);
  await expect.poll(() => mk2.count("create")).toBe(1);
});

// ---------------------------------------------------------------- 消す
test("K1426-UI-012 使っていない段を消す：確かめの小窓（「優先度「最優先」を消す」・元に戻せない旨・移す先の欄は無い）→「消す」で口 1 回（move_to なし）・一覧から消えお知らせ／「やめる」は口を呼ばない", async ({
  page,
}) => {
  const rows = [
    ...prioritiesTaka(),
    {
      ...prioritiesTaka()[2]!,
      id: "0193c5a0-0000-7000-8000-00000000f104",
      key: "p-top",
      name: "最優先",
      position: 40,
      ticket_count: 0,
    },
  ];
  const mk = await open(page, rows);
  await delBtn(page, "最優先").click();
  const d = page.locator(DLG);
  await expect(d.getByRole("heading", { name: "優先度「最優先」を消す" })).toBeVisible();
  await expect(d.getByRole("combobox", { name: "移す先の段" })).toHaveCount(0);
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  await expect.poll(() => mk.count("remove")).toBe(0);
  await delBtn(page, "最優先").click();
  await page.locator(DLG).getByRole("button", { name: "消す", exact: true }).click();
  await expect.poll(() => mk.count("remove")).toBe(1);
  expect(mk.last("remove")!.moveTo).toBeNull();
  await expect(faces(page)).toHaveText(["高", "中", "低"]);
  await expect(page.getByRole("status").filter({ hasText: "優先度「最優先」を消しました" })).toBeVisible();
});

test("K1426-UI-013 使っている段を消す：小窓に「「低」は 12 件のチケットで使われています」・移す先の段（共通の選ぶ欄・既定の「中」が選ばれ、低は選べない）・「12 件を移して消す」で口 1 回（move_to＝中の id）・一覧から消え、中の数が 53 件に", async ({
  page,
}) => {
  const mk = await open(page);
  await delBtn(page, "低").click();
  const d = page.locator(DLG);
  await expect(d).toContainText("「低」は 12 件のチケットで使われています");
  const sel = d.getByRole("combobox", { name: "移す先の段" });
  await expect(sel).toContainText("中");
  await sel.click();
  await expect(page.getByRole("option")).toHaveText(["高", "中"]);
  await page.getByRole("option", { name: "中" }).click();
  await d.getByRole("button", { name: "12 件を移して消す", exact: true }).click();
  await expect.poll(() => mk.count("remove")).toBe(1);
  await expect.poll(() => mk.last("remove")).toMatchObject({ id: P_LOW, moveTo: P_MID });
  await expect(faces(page)).toHaveText(["高", "中"]);
  await expect(row(page, "中").locator(".k-f9s-lock")).toHaveText("53 件で使用中");
});

test("K1426-UI-014 消す口の失敗：409 E-PRI-005（その間に使われた）は小窓に正本の文と移す先の欄を出して閉じない・409 E-PRI-006（移す先が消された）は小窓の中の赤字と一覧の読み直し・503 は赤い箱。どれも一覧に残る", async ({
  page,
}) => {
  const rows = [
    ...prioritiesTaka(),
    {
      ...prioritiesTaka()[2]!,
      id: "0193c5a0-0000-7000-8000-00000000f104",
      key: "p-top",
      name: "最優先",
      position: 40,
      ticket_count: 0,
    },
  ];
  const mk = await open(page, rows);
  mk.script("remove", err(409, "E-PRI-005", { ticket_count: 3 }));
  await delBtn(page, "最優先").click();
  // その間に 3 件で使われた（読み直すと 3 件と答える・口の答えと読み直しをそろえる）
  mk.rows = mk.rows.map((r) => (r.key === "p-top" ? { ...r, ticket_count: 3 } : r));
  const n5 = mk.count("list");
  await page.locator(DLG).getByRole("button", { name: "消す", exact: true }).click();
  const d = page.locator(DLG);
  await expect(d).toContainText(msg("E-PRI-005"));
  await expect(d.getByRole("combobox", { name: "移す先の段" })).toBeVisible();
  await expect(d.getByRole("button", { name: "3 件を移して消す", exact: true })).toBeVisible();
  // E-PRI-005 でも一覧を読み直す（前提と制約「消す」）
  await expect.poll(() => mk.count("list")).toBeGreaterThan(n5);
  const n6 = mk.count("list");
  mk.script("remove", err(409, "E-PRI-006"));
  await d.getByRole("button", { name: "3 件を移して消す", exact: true }).click();
  await expect(d.getByText(msg("E-PRI-006"))).toBeVisible();
  // E-PRI-006 でも読み直す（E-PRI-005 の読み直しとは別に数える）
  await expect.poll(() => mk.count("list")).toBeGreaterThan(n6);
  mk.script("remove", err(503, "E-PAGE-003"));
  await d.getByRole("button", { name: "3 件を移して消す", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: msg("E-PAGE-003").split("。")[0]! })).toBeVisible();
  await expect(row(page, "最優先")).toHaveCount(1);
});

// ---------------------------------------------------------------- 並べ替え
test("K1426-UI-015 キーボードで並べ替え：低のつまみで Enter（つかむ）→ ↑ ↑ → Enter（落とす）で書く口 1 回・体の priority_ids は全部の id（低・高・中）・並びが替わる・Esc は元に戻して口を呼ばない", async ({
  page,
}) => {
  const mk = await open(page);
  await grip(page, "低").focus();
  await page.keyboard.press("Enter");
  await expect(grip(page, "低")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Escape");
  await expect(faces(page)).toHaveText(["高", "中", "低"]);
  await expect.poll(() => mk.count("reorder")).toBe(0);
  await grip(page, "低").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await expect.poll(() => mk.count("reorder")).toBe(1);
  await expect.poll(() => mk.last("reorder")?.body).toEqual({ priority_ids: [P_LOW, P_HIGH, P_MID] });
  await expect(faces(page)).toHaveText(["低", "高", "中"]);
});

test("K1426-UI-016 つまみを掴んで落とす（マウス）で書く口 1 回・並べ替えの 409 E-PRI-004 は帯に正本の文・並びを元に戻して読み直す", async ({
  page,
}) => {
  const mk = await open(page);
  await grip(page, "低").dragTo(grip(page, "高"));
  await expect.poll(() => mk.count("reorder")).toBe(1);
  await expect(faces(page)).toHaveText(["低", "高", "中"]);
  mk.script("reorder", err(409, "E-PRI-004"));
  await grip(page, "中").dragTo(grip(page, "低"));
  await expect(page.getByText(msg("E-PRI-004"))).toBeVisible();
  await expect.poll(() => names(page)).toEqual(["低", "高", "中"]);
  await expect.poll(() => mk.count("list")).toBeGreaterThan(1);
});

// ---------------------------------------------------------------- 読めない・幅・字
test("K1426-UI-017 優先度の口が 503 のときは読めなかった旨と「もう一度読む」・押すと読み直して一覧が出る（口 2 回）／段の名前の HTML は文字として出る", async ({
  page,
}) => {
  await mockSettings(page);
  const mk = await mockPriorities(page, {
    rows: [
      ...prioritiesTaka(),
      {
        ...prioritiesTaka()[2]!,
        id: "0193c5a0-0000-7000-8000-00000000f104",
        key: "p-x",
        name: "<img src=x>",
        position: 40,
      },
    ],
  });
  mk.script("list", err(503, "E-PAGE-003"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page, owner.token);
  await page.goto(`${PATH}?tab=priorities`);
  await expect(page.getByText("優先度を読めませんでした")).toBeVisible();
  await expect(page.locator(LIST)).toHaveCount(0);
  await page.getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(page.locator(LIST)).toBeVisible();
  await expect.poll(() => mk.count("list")).toBe(2);
  await expect(row(page, "<img src=x>")).toBeVisible();
  await expect(page.locator(`${LIST} img`)).toHaveCount(0);
});

// ---------------------------------------------------------------- 権限を外された直後
test("K1426-UI-019 管理者の束を外された直後（口が 403 E-PAGE-002）：開いていた直す欄で保存すると赤い箱（role=alert）に正本の文で中身は残り口は 1 回／優先度の読みが 403 なら「この画面を見る権限がありません」（K-707 と同じ）で一覧は出ない", async ({
  page,
}) => {
  const mk = await open(page);
  mk.script("update", err(403, "E-PAGE-002"));
  await editBtn(page, "低").click();
  const e = edit(page, "低");
  await e.getByRole("textbox", { name: "名前", exact: true }).fill("最低");
  await e.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: msg("E-PAGE-002").split("。")[0]! })).toBeVisible();
  await expect(e.getByRole("textbox", { name: "名前", exact: true })).toHaveValue("最低");
  await expect.poll(() => mk.count("update")).toBe(1);
  const page2 = await page.context().newPage();
  await mockSettings(page2);
  const mk2 = await mockPriorities(page2);
  mk2.script("list", err(403, "E-PAGE-002"));
  await page2.setViewportSize({ width: 1440, height: 900 });
  await loginAs(page2, owner.token);
  await page2.goto(`${PATH}?tab=priorities`);
  await expect(page2.locator('[data-code="E-PAGE-002"]')).toBeVisible();
  await expect(page2.locator(LIST)).toHaveCount(0);
});

for (const w of WIDTHS) {
  test(`K1426-UI-018 幅 ${w}：横のはみ出し 0（数値）・直す欄・消す小窓を開いても 0`, async ({ page }) => {
    await mockSettings(page);
    await mockPriorities(page);
    await openTab(page, w);
    expect(await overflowX(page)).toBe(0);
    await editBtn(page, "高").click();
    expect(await overflowX(page)).toBe(0);
    await edit(page, "高").getByRole("button", { name: "やめる", exact: true }).click();
    await delBtn(page, "低").click();
    expect(await overflowX(page)).toBe(0);
  });
}
