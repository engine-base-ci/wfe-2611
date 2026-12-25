// v1.0.4 K-1427「作る面・詳細の優先度を、会社の優先度のマスタから選ぶ・出す（共通の選ぶ欄 KSelect と色と印の顔・理由が必須の段で理由の欄）」の試験
//   （実 Chrome・実装より先に積む）。正のモック：/dev/mock/v104-controls/create-priority-open（写し .ticket-flow/out/v1.0.4/controls/shots/create-priority-open*）。
//   作る面の表は開発用の頁 /dev/f4-items（items-mock.ts）と本物の作る画面 /tickets?new=1（create-mock.ts）。優先度の口は priorities-mock.ts（K-1426）。
//   選ぶ欄の部品（KSelect）と顔（Face）は K-1435・K-1434 の物。本人の Bridge は届かせない。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Page } from "@playwright/test";
import { loginAs, signupViaApi } from "../_lib/api";
import { expectDisabled, hydrated } from "../_lib/hydrated";
import { draftRow, fillRequired, loaded, mockCreate, openCreate, openDraft, settledDetail } from "./create-mock";
import { KIND_A, choose, grid, mockFields, openHost, pairOf, sentFields } from "./items-mock";
import { mockPriorities, prioritiesTaka, type PrioA } from "./priorities-mock";

const make = (page: Page) => page.getByRole("button", { name: "作る", exact: true });
const pick = (page: Page) => grid(page).getByRole("combobox", { name: "優先度", exact: true });
const TOP: PrioA = {
  id: "0193c5a0-0000-7000-8000-00000000f104",
  key: "p-top",
  name: "最優先",
  color_key: "plum",
  dir: "up2",
  reason_required: false,
  is_default: false,
  position: 5,
  ticket_count: 0,
};
const MUST: PrioA = {
  ...TOP,
  id: "0193c5a0-0000-7000-8000-00000000f105",
  key: "p-must",
  name: "要確認",
  reason_required: true,
  position: 40,
  dir: "flat",
  color_key: "teal",
};
/** 開発用の作る面を、優先度の並び rows で開く（mockFields の後に足した差し替えが先に効く）。
 *  K-1559：表が見えただけで先へ進まない。手当て（hydration）の門が外れる → 優先度の口が 1 回答えた → 選ぶ欄が押せる →
 *  選ぶ欄の読み上げの名前が「優先度」、の印を順に待つ。名前が消えた回（手当ての後に Base UI の項目名の id と欄の
 *  aria-labelledby が食い違った・回 49263919127）は「見つからない」でなく、この名前の確かめで落ちる */
async function host(page: Page, rows: PrioA[] = prioritiesTaka()) {
  await mockFields(page, { masters: { [KIND_A]: [] } });
  const mk = await mockPriorities(page, { rows });
  await openHost(page, { mode: "create" });
  await hydrated(page);
  await expect.poll(() => mk.count("list"), "優先度の口が 1 回答えた").toBe(1);
  const box = pairOf(page, "優先度").getByRole("combobox");
  await expect(box, "優先度の選ぶ欄が押せる（マスタを読み終えた）").toBeEnabled();
  await expect(box, "優先度の選ぶ欄の読み上げの名前").toHaveAccessibleName("優先度");
  return mk;
}

test("K1427-UI-001 選ぶ欄は共通の選ぶ欄（KSelect）で、開くとマスタの並び（高・中・低）の顔（色と印）が出る・既定は中で選ばれ、✓ が付く・優先度の口は 1 回", async ({
  page,
}) => {
  const mk = await host(page);
  await expect(pick(page)).toContainText("中");
  await expect(pick(page).locator(".k-color-tag")).toHaveAttribute("data-color", "amber");
  await pick(page).click();
  await expect(page.getByRole("option")).toHaveText(["高", "中", "低"]);
  await expect(page.getByRole("option", { name: "高" }).locator(".k-color-tag")).toHaveAttribute("data-color", "red");
  await expect(page.getByRole("option", { name: "中" })).toHaveAttribute("aria-selected", "true");
  await expect.poll(() => mk.count("list")).toBe(1);
});

test("K1427-UI-002 会社が足した段と並び：最優先（position 5）が先頭・名前を直した中「普通」が既定のまま選ばれる・消した段（読みに無い段）は出ない", async ({
  page,
}) => {
  const rows = [TOP, ...prioritiesTaka().map((r) => (r.key === "mid" ? { ...r, name: "普通" } : r))].filter(
    (r) => r.key !== "low",
  );
  await host(page, rows);
  await expect(pick(page)).toContainText("普通");
  await pick(page).click();
  await expect(page.getByRole("option")).toHaveText(["最優先", "高", "普通"]);
  await page.getByRole("option", { name: "最優先" }).click();
  await expect(pick(page)).toContainText("最優先");
  await expect(grid(page).getByRole("textbox", { name: /にする理由$/ })).toHaveCount(0);
});

test("K1427-UI-003 理由が必須の段（高・足した要確認）を選ぶと、優先度の直ぐ後に「<名前>にする理由」（＊つき）が出て、空のまま作ると「優先度を<名前>にする理由を書いてください」で止まる・必須でない段に戻すと欄が消える", async ({
  page,
}) => {
  await host(page, [...prioritiesTaka(), MUST]);
  for (const name of ["高", "要確認"]) {
    await choose(grid(page), page, "優先度", name);
    await expect(pairOf(page, `${name}にする理由`).locator(".k-f4d-req-mark")).toHaveCount(1);
    await make(page).click();
    await expect(pairOf(page, `${name}にする理由`)).toContainText(`優先度を${name}にする理由を書いてください`);
    expect(await sentFields(page)).toBeNull();
  }
  await choose(grid(page), page, "優先度", "低");
  await expect(grid(page).getByRole("textbox", { name: /にする理由$/ })).toHaveCount(0);
});

test("K1427-UI-004 マスタで高の「理由を必須にする」を外した会社：高を選んでも理由の欄は出ない", async ({ page }) => {
  await host(
    page,
    prioritiesTaka().map((r) => (r.key === "high" ? { ...r, reason_required: false } : r)),
  );
  await choose(grid(page), page, "優先度", "高");
  await expect(grid(page).getByRole("textbox", { name: /にする理由$/ })).toHaveCount(0);
});

test("K1427-UI-005 優先度の口が読めない（503）：選ぶ欄は押せない形（disabled）で「優先度を読めませんでした」と「もう一度読む」・押すと読み直して選べる（口 2 回）／読んでいる間（答えを止めた間）も押せない形・答えると押せる", async ({
  page,
}) => {
  await mockFields(page, { masters: { [KIND_A]: [] } });
  const mk = await mockPriorities(page);
  mk.script("list", { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } });
  await openHost(page, { mode: "create" });
  await expectDisabled(pick(page));
  await expect(pairOf(page, "優先度")).toContainText("優先度を読めませんでした");
  const go = mk.hold("list");
  await pairOf(page, "優先度").getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect.poll(() => mk.count("list")).toBe(2);
  await expectDisabled(pick(page));
  go();
  await expect(pick(page)).toBeEnabled();
  await pick(page).click();
  await expect(page.getByRole("option")).toHaveText(["高", "中", "低"]);
  await expect.poll(() => mk.count("list")).toBe(2);
});

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.describe("本物の作る画面", () => {
  test.beforeAll(async () => {
    owner = await signupViaApi("株式会社ENGINE BASE");
  });
  async function openReal(page: Page, rows: PrioA[]) {
    const m = await mockCreate(page);
    await mockPriorities(page, { rows });
    await loginAs(page, owner.token);
    await openCreate(page);
    await loaded(page);
    return m;
  }
  test("K1427-UI-006 作る画面で足した段（最優先）を選んで作る：作る口の体の priority は key「p-top」・理由は送らない／要確認（必須）は理由つきで priority「p-must」と priority_reason", async ({
    page,
  }) => {
    const m = await openReal(page, [...prioritiesTaka(), TOP, MUST]);
    await fillRequired(page, "最優先で作る");
    await page.getByRole("combobox", { name: "優先度" }).click();
    await page.getByRole("option", { name: "最優先" }).click();
    await make(page).click();
    await expect.poll(() => m.creates.length).toBe(1);
    await expect.poll(() => m.creates[0]).toMatchObject({ priority: "p-top" });
    await expect.poll(() => "priority_reason" in (m.creates[0] ?? {})).toBe(false);
    // 作った後は window.location.assign で /tickets/<id> へ移る：移り終えてから次の頁へ（途中で goto すると ERR_ABORTED）
    await page.waitForURL(/\/tickets\/[^/?]+$/);
    await page.goto("/tickets?new=1");
    await loaded(page);
    await fillRequired(page, "要確認で作る");
    await page.getByRole("combobox", { name: "優先度" }).click();
    await page.getByRole("option", { name: "要確認" }).click();
    await page.getByRole("textbox", { name: "要確認にする理由", exact: true }).fill("先方の確認が要る");
    await make(page).click();
    await expect.poll(() => m.creates.length).toBe(2);
    await expect.poll(() => m.creates[1]).toMatchObject({ priority: "p-must", priority_reason: "先方の確認が要る" });
    // 必須の段で理由を書いてから、必須でない段に替えて作る → 理由は送らない（K-1424 の 409 E-CONF-042 に当てない）
    await page.waitForURL(/\/tickets\/[^/?]+$/);
    await page.goto("/tickets?new=1");
    await loaded(page);
    await fillRequired(page, "替えて作る");
    await page.getByRole("combobox", { name: "優先度" }).click();
    await page.getByRole("option", { name: "要確認" }).click();
    await page.getByRole("textbox", { name: "要確認にする理由", exact: true }).fill("書いた理由");
    await page.getByRole("combobox", { name: "優先度" }).click();
    await page.getByRole("option", { name: "最優先" }).click();
    await make(page).click();
    await expect.poll(() => m.creates.length).toBe(3);
    await expect.poll(() => m.creates[2]).toMatchObject({ priority: "p-top" });
    await expect.poll(() => "priority_reason" in (m.creates[2] ?? {})).toBe(false);
  });
  test("K1427-UI-009 下書きに残った段が今のマスタに無い（消された段 low）：下書きから開くと（K-1470 の道 ?draft=）作る画面は既定の中で始まり、作る口の体の priority は mid／作る口の断り 404 E-PAGE-001（送った段が消された）・409 E-CONF-041（理由の必須にされた）・409 E-CONF-042（開いた後に必須を外された段に理由）は欄なしで赤い箱に番号（K-1424・answer=7089daddfb52 の F1）・優先度と理由の欄の下に文は出ず、書いた題名は残る／形の外の 422（欄 priority）だけは優先度の欄の下に文が出て赤い箱は出ない", async ({
    page,
  }) => {
    const DRAFT = "0193c5a0-0000-7000-8000-00000000d427";
    // K-1470 の後は、下書きは一覧から開いたときだけ戻る（道 /tickets?new=1&draft=<id>）
    const m = await mockCreate(page, {
      drafts: [draftRow(DRAFT, { title: "下書きの題名", priority: "low", notify_member_ids: [] })],
    });
    await mockPriorities(page, { rows: prioritiesTaka().filter((r) => r.key !== "low") });
    await loginAs(page, owner.token);
    await openDraft(page, DRAFT);
    await loaded(page);
    await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("下書きの題名");
    await expect(page.getByRole("combobox", { name: "優先度" })).toContainText("中");
    await fillRequired(page, "下書きから作る");
    // K-1424（answer=7089daddfb52 の F1）：段の在る・理由の要る要らないの断りは 404・409 で、体は {error, code} だけ（欄・details なし）
    m.createReplies.push(
      { status: 404, body: { error: "not_found", code: "E-PAGE-001" } },
      { status: 409, body: { error: "conflict", code: "E-CONF-041" } },
      { status: 409, body: { error: "conflict", code: "E-CONF-042" } },
      // 形の外の 422 は欄つき（K-1424.md:93・:102・K1424-API-002 の大文字）。画面はマスタの key しか送らないが、口が返しうるので欄の下に出す
      {
        status: 422,
        body: {
          error: "validation_failed",
          code: "VALIDATION_ERROR",
          details: [{ field: "priority", message: "優先度は、チケットの設定にある段から選んでください" }],
        },
      },
    );
    await make(page).click();
    await expect.poll(() => m.creates.length).toBe(1);
    await expect.poll(() => m.creates[0]).toMatchObject({ priority: "mid" });
    // 404 は「選べない選び先」と同じ赤い箱に番号（K442-UI-018 と同じ決まり・E-PAGE-001 は種別・担当者・親・節目と同じ番号で欄を決められない）
    await expect(page.locator('[data-state="error"][data-code="E-PAGE-001"]')).toBeVisible();
    // K-1460（v1.0.4・R15）：作る画面の項目は属性の並び（section.k-props の .k-prop-row[data-prop]）。K-1454 が当て所を替えた
    const row = page.locator('section.k-props .k-prop-row[data-prop="priority"]');
    await expect(row).not.toContainText("見つかりませんでした");
    await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("下書きから作る");
    await make(page).click();
    await expect.poll(() => m.creates.length).toBe(2);
    // 409 E-CONF-041 も欄なしで赤い箱（画面は古いマスタで理由の欄を出していないことがある）
    await expect(page.locator('[data-state="error"][data-code="E-CONF-041"]')).toBeVisible();
    await expect(row).not.toContainText("この優先度にするときは、理由を書いてください");
    // 409 E-CONF-042 も欄なしで赤い箱（開いた後に高の必須を外された。画面は古いマスタで理由の欄を出し、理由を送った）
    await page.getByRole("combobox", { name: "優先度" }).click();
    await page.getByRole("option", { name: "高", exact: true }).click();
    await page.getByRole("textbox", { name: "高にする理由", exact: true }).fill("急ぎの理由");
    await make(page).click();
    await expect.poll(() => m.creates.length).toBe(3);
    await expect.poll(() => m.creates[2]).toMatchObject({ priority: "high", priority_reason: "急ぎの理由" });
    await expect(page.locator('[data-state="error"][data-code="E-CONF-042"]')).toBeVisible();
    // 優先度の欄の下にも理由の欄の下にも 042 の文を置かない（項目の並び section.k-props の中に文が無い）
    await expect(page.locator("section.k-props")).not.toContainText("この優先度には理由を書けません");
    await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("下書きから作る");
    // 形の外の 422（欄 priority）だけは FIELD_KEYS の priority で優先度の欄の下に出し、赤い箱は出さない
    await make(page).click();
    await expect.poll(() => m.creates.length).toBe(4);
    await expect(row).toContainText("優先度は、チケットの設定にある段から選んでください");
    await expect(page.locator('[data-state="error"]')).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("下書きから作る");
  });
  test("K1427-UI-007 作った後の詳細の右のパネル「優先度」は、作った段の顔（名前「最優先」・色 plum・二重の上向きの印）", async ({
    page,
  }) => {
    await openReal(page, [...prioritiesTaka(), TOP]);
    await fillRequired(page, "最優先で作る");
    await page.getByRole("combobox", { name: "優先度" }).click();
    await page.getByRole("option", { name: "最優先" }).click();
    await make(page).click();
    await settledDetail(page);
    // K-1454（v1.0.4）：優先度は右のパネルから題名の下の属性の並び（.k-prop-row[data-prop="priority"]）へ移った
    const face = page.locator('section.k-props .k-prop-row[data-prop="priority"] .k-color-tag', { hasText: "最優先" });
    await expect(face).toBeVisible();
    await expect(face).toHaveAttribute("data-color", "plum");
  });
  test("K1427-UI-010 詳細でマスタを読めない（503）：既定の 3 段の key（low）は既定の名前「低」、会社が足した key（p-top）は空（推した名前を出さない）", async ({
    page,
  }) => {
    for (const [key, want] of [
      ["low", "低"],
      ["p-top", ""],
    ] as const) {
      await openReal(page, [...prioritiesTaka(), TOP]);
      await fillRequired(page, "詳細で読めない");
      await page.getByRole("combobox", { name: "優先度" }).click();
      await page.getByRole("option", { name: key === "low" ? "低" : "最優先" }).click();
      await make(page).click();
      await settledDetail(page);
      const mk = await mockPriorities(page, { rows: [...prioritiesTaka(), TOP] });
      mk.script("list", { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } });
      await page.reload();
      await settledDetail(page);
      await expect.poll(() => mk.count("list")).toBeGreaterThan(0);
      // K-1454：優先度は題名の下の属性の並びの行
      const panel = page.locator('section.k-props .k-prop-row[data-prop="priority"]');
      if (want) await expect(panel.locator(".k-color-tag", { hasText: want })).toBeVisible();
      else {
        // 足した key は空：顔そのものが 0 個で、推した名前（最優先・既定の 3 段の名前）の字も無い
        await expect(panel).toBeVisible();
        await expect(panel.locator(".k-color-tag")).toHaveCount(0);
        for (const guess of ["最優先", "高", "中", "低"]) await expect(panel).not.toContainText(guess);
      }
    }
  });
  test("K1427-UI-011 本物の作る画面で優先度の口が読めない（503）：作る面は出る（種別の欄が読める）・優先度の欄は押せない形と「優先度を読めませんでした」・ほかの欄を埋めて作ると作る口は 1 回で、priority は送らないか既定の mid", async ({
    page,
  }) => {
    const m = await mockCreate(page);
    const mk = await mockPriorities(page);
    const down = { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } };
    mk.script("list", down, down, down);
    await loginAs(page, owner.token);
    await openCreate(page);
    await loaded(page);
    await expect.poll(() => mk.count("list")).toBeGreaterThan(0);
    await expectDisabled(page.getByRole("combobox", { name: "優先度" }));
    await expect(page.locator('section.k-props .k-prop-row[data-prop="priority"]')).toContainText(
      "優先度を読めませんでした",
    );
    await fillRequired(page, "優先度を読めずに作る");
    await make(page).click();
    await expect.poll(() => m.creates.length).toBe(1);
    await expect
      .poll(() => {
        const sent = m.creates[0] ?? {};
        return !("priority" in sent) || sent["priority"] === "mid";
      })
      .toBe(true);
  });
});

for (const w of [375, 768, 1440] as const) {
  test(`K1427-UI-008 幅 ${w}：優先度の選ぶ欄を開いた形の字と先頭の顔の色がモック create-priority-open と同じ（位置と大きさは CS-D の K-1435 の KSelect の突き合わせが見る）・横のはみ出し 0`, async ({
    page,
    browser,
  }) => {
    const mock = await browser.newPage({
      viewport: { width: w, height: 900 },
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    await mock.goto("/dev/mock/v104-controls/create-priority-open");
    await expect(mock.getByRole("option")).toHaveCount(3);
    const want = await mock.getByRole("option").allTextContents();
    expect(want).toEqual(["高", "中", "低"]);
    const wantTone = await mock.getByRole("option").first().locator(".k-color-tag").getAttribute("data-color");
    await mock.close();
    await page.setViewportSize({ width: w, height: 900 });
    await host(page);
    await pick(page).click();
    await expect(page.getByRole("option")).toHaveText(want);
    expect(await page.getByRole("option").first().locator(".k-color-tag").getAttribute("data-color")).toBe(wantTone);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
      0,
    );
  });
}
