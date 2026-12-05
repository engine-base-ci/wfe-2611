// K-1444「素の select を共通の選ぶ欄 KSelect に：条件を組む（features/F7/saved/condition-builder.tsx）の 項目・言い方・値 と、
//   表示設定（view-settings.tsx）の 並べ方」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。D-128.191・要望 R3。
//   的：一覧 /tickets?view=all（口は tests/k/f7-list-mock.ts で網の手前で差し替え）と、下絵の置き場 /dev/mock/f7/f7-filter-advanced。
//   口の欄の作り方（filter-params.ts の paramsOf）は変えない。選ぶ欄の操作は tests/_lib/kselect.ts（K-1435）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { kList, kOptions, kPick } from "../_lib/kselect";
import { open, rowsOf } from "./list-mock";
import { SUZUKI, mockMine, queryOf } from "./f7-list-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = (p: string) => readFileSync(join(WEB, p), "utf8");
const EDGE = 16;

const box = (p: Page) => p.getByRole("region", { name: "検索条件", exact: true });
const builder = (p: Page) => p.getByRole("region", { name: "条件を組む", exact: true });
const rows = (p: Page) => builder(p).getByRole("list", { name: "条件", exact: true }).getByRole("listitem");
const pick = (row: Locator, name: string) => row.getByRole("combobox", { name, exact: true });
const lastQuery = (m: { listCalls: URLSearchParams[] }) =>
  queryOf(m.listCalls[m.listCalls.length - 1] ?? new URLSearchParams());

async function openBuilder(page: Page, width = 1440): Promise<Awaited<ReturnType<typeof mockMine>>> {
  const m = await mockMine(page);
  await page.setViewportSize({ width, height: 900 });
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await box(page).getByRole("button", { name: "詳しく", exact: true }).click();
  await expect(builder(page)).toBeVisible();
  await builder(page).getByRole("button", { name: "＋ 条件", exact: true }).click();
  await expect(rows(page)).toHaveCount(1);
  return m;
}

test("K1444-MK-001 ファイル：condition-builder.tsx と view-settings.tsx に素の <select>・<option> が無く、共通の KSelect（@/components/k）を使う。saved.css に素の select の規則（select.k-f7-saved-pick）が無い", () => {
  for (const f of ["features/F7/saved/condition-builder.tsx", "features/F7/saved/view-settings.tsx"]) {
    const s = SRC(f).replace(/\/\/.*$/gm, "");
    expect(s, f).not.toMatch(/<select\b/);
    expect(s, f).not.toMatch(/<option\b/);
    expect(s, f).toMatch(/\bKSelect\b/);
    expect(s, f).toMatch(/from "@\/components\/k"/);
  }
  expect(SRC("features/F7/saved/saved.css")).not.toMatch(/select\.k-f7-saved-pick/);
});

test("K1444-UI-001 条件の行の 項目：KSelect の引き金（.k-kselect-trigger・combobox「項目」）で「項目を選ぶ」。開くと 担当者・状態・種別・期限・分類 の 5 つで、分類は押せない項目（aria-disabled=true）", async ({
  page,
}) => {
  await openBuilder(page);
  const f = pick(rows(page).first(), "項目");
  await expect(f).toHaveClass(/\bk-kselect-trigger\b/);
  await expect(f).toHaveText("項目を選ぶ");
  await f.click();
  await expect(kList(page).getByRole("option")).toHaveText(["担当者", "状態", "種別", "期限", "分類"]);
  await expect(kList(page).getByRole("option", { name: "分類", exact: true })).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
});

test("K1444-UI-002 担当者を選ぶ：言い方は「が」・値は「値を選ぶ」。値で 鈴木 を押すと引き金は「鈴木」。「この条件で見る」で口に assignee_id＝鈴木 の id が 1 回", async ({
  page,
}) => {
  const m = await openBuilder(page);
  const row = rows(page).first();
  await kPick(page, pick(row, "項目"), "担当者");
  await expect(pick(row, "項目")).toHaveText("担当者");
  await expect(pick(row, "言い方")).toHaveText("が");
  await expect(pick(row, "値")).toHaveText("値を選ぶ");
  await kPick(page, pick(row, "値"), "鈴木");
  await expect(pick(row, "値")).toHaveText("鈴木");
  const calls = m.listCalls.length;
  await builder(page).getByRole("button", { name: "この条件で見る", exact: true }).click();
  await expect.poll(() => m.listCalls.length).toBe(calls + 1);
  await expect.poll(() => lastQuery(m)).toMatchObject({ assignee_id: SUZUKI });
});

test("K1444-UI-003 項目を替える：担当者で 鈴木 を選んだ後に 状態 に替えると、値は「値を選ぶ」に戻り、言い方の選び肢は が・でない。でない にすると値の選び肢は 完了 だけ", async ({
  page,
}) => {
  await openBuilder(page);
  const row = rows(page).first();
  await kPick(page, pick(row, "項目"), "担当者");
  await kPick(page, pick(row, "値"), "鈴木");
  await kPick(page, pick(row, "項目"), "状態");
  await expect(pick(row, "値")).toHaveText("値を選ぶ");
  expect(await kOptions(page, pick(row, "言い方"))).toEqual(["が", "でない"]);
  await kPick(page, pick(row, "言い方"), "でない");
  expect(await kOptions(page, pick(row, "値"))).toEqual(["完了"]);
});

test("K1444-UI-004 キーボード：項目に焦点を当てて Enter → ↓ で 期限 に合わせて Enter → 値の選び肢は 今日・今週・来週・範囲を決める。範囲を決める を選ぶと「から」「まで」の日付の欄が出る", async ({
  page,
}) => {
  await openBuilder(page);
  const row = rows(page).first();
  const f = pick(row, "項目");
  await f.focus();
  await page.keyboard.press("Enter");
  await expect(kList(page)).toBeVisible();
  const hi = kList(page).locator('[role="option"][data-highlighted]');
  for (let i = 0; i < 6 && (await hi.textContent())?.trim() !== "期限"; i++) await page.keyboard.press("ArrowDown");
  await expect(hi).toHaveText("期限");
  await page.keyboard.press("Enter");
  await expect(kList(page)).toBeHidden();
  await expect(f).toHaveText("期限");
  expect(await kOptions(page, pick(row, "値"))).toEqual(["今日", "今週", "来週", "範囲を決める"]);
  await kPick(page, pick(row, "値"), "範囲を決める");
  await expect(row.getByLabel("から", { exact: true })).toBeVisible();
  await expect(row.getByLabel("まで", { exact: true })).toBeVisible();
});

test("K1444-UI-005 表示設定の 並べ方：KSelect の引き金（.k-kselect-trigger）で「更新が新しい順」。開くと 期限の近い順・開始日の近い順・更新が新しい順・作った順。期限の近い順を押すと口に sort=due_on が出て、引き金は「期限の近い順」", async ({
  page,
}) => {
  const m = await mockMine(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await page.getByRole("button", { name: "表示設定", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "一覧の見え方", exact: true });
  const sel = dlg.getByRole("combobox", { name: "並べ方", exact: true });
  await expect(sel).toHaveClass(/\bk-kselect-trigger\b/);
  await expect(sel).toHaveText("更新が新しい順");
  expect(await kOptions(page, sel)).toEqual(["期限の近い順", "開始日の近い順", "更新が新しい順", "作った順"]);
  await kPick(page, sel, "期限の近い順");
  await expect.poll(() => lastQuery(m)["sort"]).toBe("due_on");
  await expect(sel).toHaveText("期限の近い順");
  await expect(dlg).toBeVisible();
});

test("K1444-UI-006 表示設定の箱の中で開いた並べ方の一覧は、項目の真ん中でいちばん上（箱の裏に隠れない）", async ({
  page,
}) => {
  await mockMine(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  await page.getByRole("button", { name: "表示設定", exact: true }).click();
  await page
    .getByRole("dialog", { name: "一覧の見え方", exact: true })
    .getByRole("combobox", { name: "並べ方", exact: true })
    .click();
  const opt = kList(page).getByRole("option").first();
  await expect(opt).toBeVisible();
  expect(
    await opt.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return Boolean(top && (top === e || e.contains(top)));
    }),
  ).toBe(true);
});

test("K1444-UI-009 表示設定の箱の中の選ぶ欄：並べ方の一覧を Esc で閉じると一覧だけが閉じ、「一覧の見え方」の箱と引き金は残り、焦点は並べ方の引き金。一覧の項目（body の下の置き場）を押しても箱は閉じず、選んだ「作った順」が引き金に出る。その後の Esc で箱が閉じ、焦点は「表示設定」に戻る", async ({
  page,
}) => {
  const m = await mockMine(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  const settings = page.getByRole("button", { name: "表示設定", exact: true });
  await settings.click();
  const dlg = page.getByRole("dialog", { name: "一覧の見え方", exact: true });
  const sel = dlg.getByRole("combobox", { name: "並べ方", exact: true });
  await sel.click();
  await expect(kList(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
  await expect(dlg).toBeVisible();
  await expect(sel).toBeFocused();
  await sel.click();
  await kList(page).getByRole("option", { name: "作った順", exact: true }).click();
  await expect(kList(page)).toBeHidden();
  await expect(dlg).toBeVisible();
  await expect(sel).toHaveText("作った順");
  await expect.poll(() => lastQuery(m)["sort"]).toBe("created_at");
  await sel.focus();
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
  await expect(settings).toBeFocused();
});

test("K1444-UI-007 幅 375：条件の行に 項目・言い方・値 を入れても横溢れ 0。値の一覧の箱は左右とも画面の端から 16px 以上離れる", async ({
  page,
}) => {
  await openBuilder(page, 375);
  const row = rows(page).first();
  await kPick(page, pick(row, "項目"), "担当者");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
  ).toBeLessThanOrEqual(0);
  await pick(row, "値").click();
  await expect(kList(page)).toBeVisible();
  const r = await kList(page).evaluate((e) => {
    const b = e.getBoundingClientRect();
    return { left: b.left, right: document.documentElement.clientWidth - b.right };
  });
  expect(r.left).toBeGreaterThanOrEqual(EDGE - 0.5);
  expect(r.right).toBeGreaterThanOrEqual(EDGE - 0.5);
});

test("K1444-UI-008 下絵 f7-filter-advanced（幅 375・1440）：見本の 3 行の 項目 は 担当者・期限・状態、言い方は が・が・でない、値は 鈴木・今週（11/02〜11/08）・完了 を KSelect の引き金で見せ、横溢れ 0", async ({
  page,
}) => {
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "" }));
  for (const w of [375, 1440]) {
    await page.setViewportSize({ width: w, height: 900 });
    expect((await page.goto("/dev/mock/f7/f7-filter-advanced"))?.status()).toBe(200);
    const r = rows(page);
    await expect(r).toHaveCount(3);
    const fields = r.getByRole("combobox", { name: "項目", exact: true });
    await expect(fields).toHaveText(["担当者", "期限", "状態"]);
    await expect(r.getByRole("combobox", { name: "言い方", exact: true })).toHaveText(["が", "が", "でない"]);
    await expect(r.getByRole("combobox", { name: "値", exact: true })).toHaveText([
      "鈴木",
      "今週（11/02〜11/08）",
      "完了",
    ]);
    for (const f of await fields.all()) await expect(f).toHaveClass(/\bk-kselect-trigger\b/);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    ).toBeLessThanOrEqual(0);
  }
});
