// K-395「チケットの詳細で段を変える・保留・実績」の画面の試験の続き（K395-UI-014〜027）。K-1507 で k395-progress.spec.ts から 800 行の上限で分けた・中身は前のまま。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Route } from "@playwright/test";
import { TICKET } from "../features/F5/approve-complete.harness";
import { idOf, item as listItem, mockList, ok, open as openList } from "./list-mock";
import { expectDisabled } from "../_lib/hydrated";
import { expectArrived } from "../_lib/arrive";
import {
  LOCKED,
  MSG,
  detailOf,
  progressApi,
  openDetail,
  meta,
  stageBtn,
  stagePart,
  menu,
  stageItem,
  holdDialog,
  band,
  panel,
  actual,
  estimate,
  notice,
  itemTexts,
  openAttr,
  pickStage,
  openHold,
  reason,
  resume,
} from "./k395-progress-kit";

test.use({ timezoneId: "Asia/Tokyo" });

test('K395-UI-014 完了のチケットの段の選ぶ欄：選び肢は「完了」（選んだ印）と「作業中」の 2 つだけ（前の「開き直す」）。作業中を選ぶと開き直して { stage_key: "doing" } が 1 回・札は「作業中」・完了の帯は消える', async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "done" });
  await openDetail(page);
  await expect(page.locator(".k-detail-bands")).toContainText("完了しました（");
  await stageBtn(page).click();
  await expect(menu(page)).toBeVisible();
  expect(await itemTexts(page)).toEqual(["完了", "作業中"]);
  await expect(stageItem(page, "done")).toHaveAttribute("aria-selected", "true");
  await stageItem(page, "doing").click();
  await expect(stagePart(page)).toHaveText("作業中");
  await expect(page.locator(".k-detail-bands")).not.toContainText("完了しました（");
  await expect.poll(() => p.patches).toEqual([{ stage_key: "doing" }]);
});

// ---------------------------------------------------------------- 実績

test("K395-UI-015 実績の読む形：人 60・AI 12 は「1 時間 12 分（AI 12 分・人 1 時間）」／AI 0 は「1 時間」（内訳なし）／両方 0 は「0 分」。予定は「30 分」／null は空", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing" });
  await openDetail(page);
  await openAttr(page);
  await expect(actual(page).locator(".k-prog-time")).toContainText("1 時間 12 分（AI 12 分・人 1 時間）");
  await expect(estimate(page)).toHaveText("30 分");
  p.s = { stage: "doing", time: { estimate_minutes: null, human_minutes: 60, ai_minutes: 0 } };
  await page.reload();
  await openAttr(page);
  await expect(actual(page).locator(".k-prog-time")).toHaveText(/^1 時間(直す)?$/);
  await expect(actual(page).locator(".k-prog-time-sub")).toHaveCount(0);
  await expect(estimate(page)).toHaveText("");
  p.s = { stage: "doing", time: { estimate_minutes: null, human_minutes: 0, ai_minutes: 0 } };
  await page.reload();
  await openAttr(page);
  await expect(actual(page).locator(".k-prog-time")).toHaveText(/^0 分(直す)?$/);
});

test("K395-UI-016 実績を直す：欄は今の人の分（1・0）と補足で開き、1 時間 30 分で保存すると { actual_minutes: 90 } が 1 回・読み直しで「1 時間 42 分（AI 12 分・人 1 時間 30 分）」。やめると口は 0 回", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing" });
  await openDetail(page);
  await openAttr(page);
  await actual(page).getByRole("button", { name: "直す" }).click();
  const hours = panel(page).getByRole("textbox", { name: "時間", exact: true });
  const minutes = panel(page).getByRole("textbox", { name: "分", exact: true });
  await expect(hours).toHaveValue("1");
  await expect(minutes).toHaveValue("0");
  await expect(panel(page)).toContainText(MSG.aiAuto);
  await panel(page).getByRole("button", { name: "やめる" }).click();
  await expect(hours).toHaveCount(0);
  expect(p.patches).toEqual([]);
  await actual(page).getByRole("button", { name: "直す" }).click();
  await hours.fill("1");
  await minutes.fill("30");
  await panel(page).getByRole("button", { name: "保存" }).click();
  await expect(actual(page).locator(".k-prog-time")).toContainText("1 時間 42 分（AI 12 分・人 1 時間 30 分）");
  await expect.poll(() => p.patches).toEqual([{ actual_minutes: 90 }]);
});

test("K395-UI-017 実績の入力の確かめ：-1・abc・1.5・分 60 は口を呼ばず欄の下に文。全角「１」「３０」と前後の空白はそろえて 90、両方空は 0 を送る", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing" });
  await openDetail(page);
  await openAttr(page);
  await actual(page).getByRole("button", { name: "直す" }).click();
  const hours = panel(page).getByRole("textbox", { name: "時間", exact: true });
  const minutes = panel(page).getByRole("textbox", { name: "分", exact: true });
  const save = panel(page).getByRole("button", { name: "保存" });
  for (const [h, mm] of [
    ["-1", "0"],
    ["abc", "0"],
    ["1.5", "0"],
    ["1", "60"],
  ]) {
    await hours.fill(h!);
    await minutes.fill(mm!);
    await save.click();
    await expect(panel(page)).toContainText(MSG.timeBad);
  }
  expect(p.patches).toEqual([]);
  await hours.fill(" １ ");
  await minutes.fill("３０");
  await save.click();
  await expect.poll(() => p.patches).toEqual([{ actual_minutes: 90 }]);
  await actual(page).getByRole("button", { name: "直す" }).click();
  await hours.fill("");
  await minutes.fill("");
  await save.click();
  await expect.poll(() => p.patches.at(-1)).toEqual({ actual_minutes: 0 });
});

test("K395-UI-018 時間に 9999：画面は削らずに { actual_minutes: 599940 } を送り、口の 422（欄 actual_minutes・上限 100000 分は K-387）を入力の下に出す・入れた字は残る", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing" });
  await openDetail(page);
  await openAttr(page);
  await actual(page).getByRole("button", { name: "直す" }).click();
  await panel(page).getByRole("textbox", { name: "時間", exact: true }).fill("9999");
  await panel(page).getByRole("textbox", { name: "分", exact: true }).fill("0");
  p.fail.push({
    status: 422,
    body: {
      error: "validation_error",
      code: "VALIDATION_ERROR",
      details: [{ field: "actual_minutes", message: MSG.tooLong }],
    },
  });
  await panel(page).getByRole("button", { name: "保存" }).click();
  await expect(panel(page)).toContainText(MSG.tooLong);
  await expect(panel(page).getByRole("textbox", { name: "時間", exact: true })).toHaveValue("9999");
  await expect.poll(() => p.patches).toEqual([{ actual_minutes: 599940 }]);
});

// ---------------------------------------------------------------- 失敗

test("K395-UI-019 手順 S1 の失敗 409（開いている間にほかの人が AI に任せた）：知らせに正本の文。読み直すと鍵の札「実行中」", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "todo" });
  await openDetail(page);
  p.fail.push({ status: 409, body: { error: "conflict", code: "E-CONF-030", message: LOCKED } });
  const r = p.reads();
  await stageBtn(page).click();
  p.s = { stage: "running" }; // ほかの人が任せた後の答え（読み直しで返す）
  await stageItem(page, "doing").click();
  await expect(notice(page)).toHaveText(LOCKED); // E-CONF-030（K-387・㉒ と同じ文）
  await expect(meta(page).locator(".k-prog-stage-locked")).toHaveText("実行中");
  await expect.poll(() => p.patches).toEqual([{ stage_key: "doing" }]);
  expect(p.reads() - r).toBeGreaterThanOrEqual(1);
});

test("K395-UI-020 手順 S1 の失敗 403（書く権限が外れた）・404（消された）：知らせに正本の文・読み直す（403 は字の札・404 は見つからない画面）", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "todo" });
  await openDetail(page);
  p.fail.push({ status: 403, body: { error: "forbidden", code: "FORBIDDEN" } });
  await stageBtn(page).click();
  p.s = { stage: "todo", can: false };
  await stageItem(page, "doing").click();
  await expect(notice(page)).toHaveText(MSG.forbidden);
  await expect(stageBtn(page)).toHaveCount(0);
  await expect(stagePart(page)).toHaveText("未着手");
  // 404
  p.s = { stage: "todo" };
  await page.reload();
  p.fail.push({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
  await stageBtn(page).click();
  p.m.on.ticket = () => ({ status: 404, body: { error: "not_found", code: "NOT_FOUND" } });
  await stageItem(page, "doing").click();
  await expect(page.getByText(MSG.gone)).toBeVisible();
});

test("K395-UI-021 手順 S1〜S3 の失敗 503・網の切れ：知らせに正本の文。札は前の段のまま。保留の小窓と実績の入力は開いたままで字は残り、もう一度押すと送れる", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "todo" });
  await openDetail(page);
  // S1：503
  p.fail.push({ status: 503, body: { error: "unavailable", code: "SERVICE_UNAVAILABLE" } });
  await pickStage(page, "doing");
  await expect(notice(page)).toHaveText(MSG.maintenance);
  await expect(stagePart(page)).toHaveText("未着手");
  // S2：網の切れ（保留の小窓）
  p.s = { stage: "doing" };
  await page.reload();
  await openHold(page);
  await reason(page).fill("先方待ち");
  await resume(page).fill("返事が来たら");
  p.fail.push("abort");
  await holdDialog(page).getByRole("button", { name: "保留にする" }).click();
  await expect(page.getByText(MSG.loadFailed).first()).toBeVisible();
  await expect(holdDialog(page)).toBeVisible();
  await expect(reason(page)).toHaveValue("先方待ち");
  await expect(resume(page)).toHaveValue("返事が来たら");
  await holdDialog(page).getByRole("button", { name: "保留にする" }).click();
  await expect(holdDialog(page)).toHaveCount(0);
  await expect(stagePart(page)).toHaveText("保留");
  // S3：503（実績）
  p.s = { stage: "doing" };
  await page.reload();
  await openAttr(page);
  await actual(page).getByRole("button", { name: "直す" }).click();
  await panel(page).getByRole("textbox", { name: "時間", exact: true }).fill("2");
  p.fail.push({ status: 503, body: { error: "unavailable", code: "SERVICE_UNAVAILABLE" } });
  await panel(page).getByRole("button", { name: "保存" }).click();
  await expect(page.getByText(MSG.maintenance).first()).toBeVisible();
  await expect(panel(page).getByRole("textbox", { name: "時間", exact: true })).toHaveValue("2");
  await panel(page).getByRole("button", { name: "保存" }).click();
  await expect(actual(page).locator(".k-prog-time")).toContainText("2 時間 12 分");
  await expect.poll(() => p.patches.at(-1)).toEqual({ actual_minutes: 120 });
});

test("K395-UI-022 手順 S1 の失敗 401：/login?next=%2Ftickets%2F<id> へ", async ({ page }) => {
  const p = await progressApi(page, { stage: "todo" });
  await openDetail(page);
  p.fail.push({ status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } });
  await pickStage(page, "doing");
  await expectArrived(page, new RegExp(`/login\\?next=%2Ftickets%2F${TICKET}$`));
});

test("K395-UI-023 手順 S4 の失敗：完了の小窓（K-572 の流れ）の「このまま完了にする」で 409（E-CONF-019・その間に保留にされた）→ 小窓は閉じ、知らせに正本の文・読み直すと札は「保留」", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing" });
  await openDetail(page);
  await pickStage(page, "done");
  const dlg = page.getByRole("dialog", { name: "完了にする" });
  await expect(dlg).toBeVisible();
  p.m.on.complete = () => ({ status: 409, body: { error: "conflict", code: "E-CONF-019", message: MSG.onlyDoing } });
  p.s = { stage: "hold" };
  await dlg.getByRole("button", { name: "このまま完了にする" }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText(MSG.onlyDoing).first()).toBeVisible();
  await expect(stagePart(page)).toHaveText("保留");
});

// ---------------------------------------------------------------- 操作の揺れ・ほかの段・幅

test("K395-UI-024 答えを止めたまま、段の項目・「保留にする」・「保存」・「作業中に戻す」を 2 回押す：どれも口はちょうど 1 回。送っている間は押せない", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "todo" });
  await openDetail(page);
  // 段の項目
  let open = p.hold();
  await pickStage(page, "doing");
  await expectDisabled(stageBtn(page));
  await stageBtn(page).click({ force: true });
  await expect(menu(page)).toHaveCount(0);
  open();
  await expect(stagePart(page)).toHaveText("作業中");
  await expect.poll(() => p.patches).toHaveLength(1);
  // 保留にする
  await openHold(page);
  await reason(page).fill("先方待ち");
  await resume(page).fill("返事が来たら");
  open = p.hold();
  const send = holdDialog(page).getByRole("button", { name: "保留にする" });
  await send.click();
  await send.click({ force: true });
  await expectDisabled(send);
  open();
  await expect(holdDialog(page)).toHaveCount(0);
  await expect.poll(() => p.patches).toHaveLength(2);
  // 作業中に戻す
  open = p.hold();
  const back = band(page).getByRole("button", { name: "作業中に戻す" });
  await back.click();
  await back.click({ force: true });
  open();
  await expect(band(page)).toHaveCount(0);
  await expect.poll(() => p.patches).toHaveLength(3);
  // 保存
  await openAttr(page);
  await actual(page).getByRole("button", { name: "直す" }).click();
  await panel(page).getByRole("textbox", { name: "時間", exact: true }).fill("3");
  open = p.hold();
  const save = panel(page).getByRole("button", { name: "保存" });
  await save.click();
  await save.click({ force: true });
  await expectDisabled(save);
  open();
  await expect(actual(page).locator(".k-prog-time")).toContainText("3 時間");
  await expect.poll(() => p.patches).toHaveLength(4);
});

test('K395-UI-025 会社が足した段（鍵が null・名前「見積中」）：欄は「見積中」・選び肢は 見積中（先頭・選んだ印）と 4 つの段・完了は押せない。「作業中」で { stage_key: "doing" }', async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "custom", key: null, name: "見積中" });
  await openDetail(page);
  await expect(stagePart(page)).toHaveText("見積中");
  await stageBtn(page).click();
  await expect(menu(page)).toBeVisible();
  expect(await itemTexts(page)).toEqual(["見積中", "未着手", "作業中", "保留", "完了"]);
  await expect(stageItem(page, "見積中")).toHaveAttribute("aria-selected", "true");
  await expect(stageItem(page, "done")).toHaveAttribute("aria-disabled", "true");
  await stageItem(page, "doing").click();
  await expect(stagePart(page)).toHaveText("作業中");
  await expect.poll(() => p.patches).toEqual([{ stage_key: "doing" }]);
});

test("K395-UI-026 一覧から開いた窓（幅 1440・K-1411）× 保留・書ける人：K-1455（v1.0.4・CS-E の決め 案 A）から窓でも頁と同じに、属性の「状態」は選ぶ欄（combobox「状態」・字「保留」）・保留の帯「保留中です」が出て、「理由を見る」は出ない（帯が出ているので）。開くだけでは口を呼ばない", async ({
  page,
}) => {
  // 一覧の画面の差し替えは K-251・K-252 の道具（list-mock.ts）。窓（K-1411）の中の詳細の答えだけを、この試験の詳細（保留・書ける人）に替える。
  //   K-1455（v1.0.4）から窓の中の詳細も頁と同じに段を変えられ、保留の帯も出る（前の「横の詳細は字の札のまま・帯と理由を見るは出さない」は改めた）
  await mockList(page, {
    list: () => ok([listItem(1, { stage: { id: "st", name: "保留", key: "hold" } })], { next_cursor: null }),
  });
  let patches = 0;
  await page.route(`**/api/v1/tickets/${idOf(1)}`, (route: Route) => {
    if (route.request().method() === "PATCH") patches++;
    const d = detailOf({ stage: "hold" }) as { ticket: Record<string, unknown> };
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { ...d, ticket: { ...d.ticket, id: idOf(1), number: "EG-101" } } }),
    });
  });
  await openList(page, "/tickets?view=all&open=EG-101");
  const side = page.locator('[role="dialog"].k-peek');
  // K-1455：窓の中の詳細も段を変えられる（slot.tsx の窓の分かれ道を外した・K1455-UI-016 と同じ決め）
  await expect(side.locator('.k-prop-row[data-prop="stage"] .k-kselect-trigger')).toHaveText("保留");
  await expect(side.getByRole("combobox", { name: "状態", exact: true })).toHaveCount(1);
  await expect(side.locator(".k-band").filter({ hasText: "保留中です" })).toHaveCount(1);
  await expect(side.getByRole("button", { name: "理由を見る" })).toHaveCount(0);
  expect(patches).toBe(0);
});

test("K395-UI-027 幅 320・375・768・1024・1440 で段の選ぶ欄の一覧・保留の小窓・帯・実績の入力：横溢れ 0。一覧の選び肢の真ん中は本文の道具の帯の下に潜らない", async ({
  page,
}) => {
  const p = await progressApi(page, { stage: "doing" });
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  for (const w of [320, 375, 768, 1024, 1440]) {
    p.s = { stage: "doing" };
    await openDetail(page, w);
    await stageBtn(page).click();
    await expect(menu(page)).toBeVisible();
    expect(await over(), `メニュー 幅 ${w}`).toBe(0);
    for (const it of await menu(page).getByRole("option").all()) {
      const b = (await it.boundingBox())!;
      const top = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x!, y!)?.closest('[role="option"]') !== null,
        [b.x + b.width / 2, b.y + b.height / 2],
      );
      expect(top, `幅 ${w} の項目が上の帯の下に潜らない`).toBe(true);
    }
    await page.keyboard.press("Escape");
    await openHold(page);
    expect(await over(), `保留の小窓 幅 ${w}`).toBe(0);
    await holdDialog(page).getByRole("button", { name: "やめる" }).click();
    p.s = { stage: "hold" };
    await page.reload();
    await expect(band(page)).toBeVisible();
    expect(await over(), `保留の帯 幅 ${w}`).toBe(0);
    await openAttr(page);
    await actual(page).getByRole("button", { name: "直す" }).click();
    expect(await over(), `実績の入力 幅 ${w}`).toBe(0);
  }
});
