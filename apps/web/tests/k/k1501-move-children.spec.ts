// K-1501「子のあるチケットをほかのグループへ移すとき、確かめの小窓で移し方を選ぶ」の画面の試験（実 Chrome・実装より先に積む）。口と DB（updateTicket の子も一緒に移す欄・E-TKT-005）は K-1499。
//   決める人の答え（answer=2914417f515d・answer=391710f74fb2・D-128.214）：子のあるチケットの属性「グループ」でほかのグループを選ぶと小窓を出す。
//     題「子のチケットが N 件あります。どう移しますか？」（N は詳細の child_count）・選べるもの「子も一緒に移す」「このチケットだけ移す」「やめる」。子が無ければ小窓を出さずに移す。
//   小窓は共通の Confirm（components/k/dialog.tsx・tone primary・主ボタン「移す」）に、共通の RadioGroup（components/k/choice.tsx・見出し「移し方」・初めはどれも選ばない）を入れる。
//     選ぶまで「移す」は押せない。正の絵は置き場 /dev/mock/v104-notion の v104-notion-move-children（見た目は人が確かめる行 UI-009）。
//   送る体：一緒に移す { scope_id, with_children: true }・このチケットだけ { scope_id }（with_children を付けない）。断りは知らせに正本の文（E-TKT-005 は件数を出さない）。
//   口は網の手前で差し替える（tests/k/notion-detail-mock.ts・K-1454）。固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { SCOPE_KR, mockNotion, openNotion, overflowX, props, toastOf } from "./notion-detail-mock";

const TITLE2 = "子のチケットが 2 件あります。どう移しますか？";
const combo = (page: Page) => props(page).getByRole("combobox", { name: "グループ", exact: true });
const dialog = (page: Page) => page.getByRole("alertdialog");
const both = (page: Page) => dialog(page).getByRole("radio", { name: "子も一緒に移す", exact: true });
const only = (page: Page) => dialog(page).getByRole("radio", { name: "このチケットだけ移す", exact: true });
const move = (page: Page) => dialog(page).getByRole("button", { name: "移す", exact: true });
const cancel = (page: Page) => dialog(page).getByRole("button", { name: "やめる", exact: true });
async function pickKr(page: Page): Promise<void> {
  await combo(page).click();
  await page.getByRole("option", { name: "経理（KR）", exact: true }).click();
}

test("K1501-UI-001 子 2 件のチケットで経理を選ぶ：小窓「子のチケットが 2 件あります。どう移しますか？」が開き、見出し「移し方」の 2 つの丸はどちらも選ばれていない・「移す」は押せない・焦点は「やめる」・口は呼ばない", async ({
  page,
}) => {
  const m = await mockNotion(page, { detail: { child_count: 2 } });
  await openNotion(page, 1440);
  await pickKr(page);
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toHaveAccessibleName(TITLE2);
  await expect(dialog(page).getByRole("group", { name: "移し方", exact: true })).toBeVisible();
  await expect(both(page)).not.toBeChecked();
  await expect(only(page)).not.toBeChecked();
  await expectDisabled(move(page));
  await expect(cancel(page)).toBeFocused();
  expect(m.patches).toEqual([]);
});

test("K1501-UI-002 「子も一緒に移す」→「移す」：{ scope_id, with_children: true } を 1 回送り、小窓が閉じ、詳細を読み直して値は「経理（KR）」", async ({
  page,
}) => {
  const m = await mockNotion(page, { detail: { child_count: 2 } });
  await openNotion(page, 1440);
  await pickKr(page);
  await both(page).check();
  await move(page).click();
  await expect.poll(() => m.patches).toEqual([{ scope_id: SCOPE_KR, with_children: true }]);
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => m.reads).toBe(2);
  await expect(combo(page)).toContainText("経理（KR）");
});

test("K1501-UI-003 「このチケットだけ移す」→「移す」：{ scope_id } だけを 1 回送る（with_children の鍵は付けない）・値は「経理（KR）」", async ({
  page,
}) => {
  const m = await mockNotion(page, { detail: { child_count: 2 } });
  await openNotion(page, 1440);
  await pickKr(page);
  await only(page).check();
  await move(page).click();
  await expect.poll(() => m.patches).toEqual([{ scope_id: SCOPE_KR }]);
  await expect(combo(page)).toContainText("経理（KR）");
});

test("K1501-UI-004 「やめる」と Esc：どちらも口は呼ばず、小窓が閉じて値は「営業（EG）」のまま・焦点はグループの欄に戻る。開き直すとどちらも選ばれていない形から始まる", async ({
  page,
}) => {
  const m = await mockNotion(page, { detail: { child_count: 2 } });
  await openNotion(page, 1440);
  await pickKr(page);
  await both(page).check();
  await cancel(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(combo(page)).toContainText("営業（EG）");
  await expect(combo(page)).toBeFocused();
  await pickKr(page);
  await expect(dialog(page)).toBeVisible();
  // 開き直すと、前に選んだ「子も一緒に移す」は残らず、どちらも選ばれていない形から始まる
  await expect(both(page)).not.toBeChecked();
  await expect(only(page)).not.toBeChecked();
  await expectDisabled(move(page));
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(combo(page)).toContainText("営業（EG）");
  // 印の送り：ここで送る 1 回だけが届いていれば、前の「やめる」と Esc は送っていない
  await pickKr(page);
  await only(page).check();
  await move(page).click();
  await expect.poll(() => m.patches).toEqual([{ scope_id: SCOPE_KR }]);
});

test("K1501-UI-005 子が無いチケット（child_count 0）：小窓を出さずに { scope_id } を 1 回送る", async ({ page }) => {
  const m = await mockNotion(page, { detail: { child_count: 0 } });
  await openNotion(page, 1440);
  await pickKr(page);
  await expect.poll(() => m.patches).toEqual([{ scope_id: SCOPE_KR }]);
  await expect(dialog(page)).toHaveCount(0);
});

test("K1501-UI-006 断り（403 E-TKT-005・409 E-HND-004）：どちらも小窓が閉じ、知らせに正本の文・値は「営業（EG）」に戻る", async ({
  page,
}) => {
  const m = await mockNotion(page, { detail: { child_count: 2 } });
  await openNotion(page, 1440);
  const cases = [
    {
      body: {
        error: "forbidden",
        code: "E-TKT-005",
        message:
          "一緒に移す子・孫に、あなたが直せないチケットがあります。このチケットだけ移すか、その子のグループの人に頼んでください",
      },
      status: 403,
      text: "一緒に移す子・孫に、あなたが直せないチケットがあります。このチケットだけ移すか、その子のグループの人に頼んでください",
    },
    {
      body: {
        error: "conflict",
        code: "E-HND-004",
        message: "いま{名前}さんの返事を待っています。先にその渡しを取り消してください",
        detail: { 名前: "佐藤" },
      },
      status: 409,
      text: "いま佐藤さんの返事を待っています。先にその渡しを取り消してください",
    },
  ];
  for (const c of cases) {
    m.reply = () => ({ status: c.status, body: c.body });
    await pickKr(page);
    await both(page).check();
    await move(page).click();
    await expect(toastOf(page).getByText(c.text)).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await expect(combo(page)).toContainText("営業（EG）");
  }
  await expect
    .poll(() => m.patches)
    .toEqual([
      { scope_id: SCOPE_KR, with_children: true },
      { scope_id: SCOPE_KR, with_children: true },
    ]);
});

test("K1501-UI-007 答えを待つ間：「移す」を押した後は「移す」も「やめる」も押せず、Esc でも閉じない・口は 1 回。答えが来ると閉じる", async ({
  page,
}) => {
  const m = await mockNotion(page, { detail: { child_count: 2 } });
  await openNotion(page, 1440);
  const release = m.hold();
  await pickKr(page);
  await both(page).check();
  await move(page).click();
  await expect.poll(() => m.patches.length).toBe(1);
  await expectDisabled(cancel(page));
  await move(page).click({ force: true });
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeVisible();
  release();
  await expect(dialog(page)).toHaveCount(0);
  await expect.poll(() => m.patches).toEqual([{ scope_id: SCOPE_KR, with_children: true }]);
});

test("K1501-UI-008 幅 375：小窓は画面の中（左右の端が 0〜375）・頁の横溢れ 0・丸の行（sm）の高さは字 × 行の高さ（19.2px）以上で 2 つが重ならない・2 つのボタンの高さは 24px 以上", async ({
  page,
}) => {
  await mockNotion(page, { detail: { child_count: 2 } });
  await openNotion(page, 375);
  await pickKr(page);
  const box = await dialog(page).boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(375);
  expect(await overflowX(page)).toBe(0);
  // 丸の行は共通の Radio の size="sm"（字 12px × 行の高さ 1.6 ＝ 19.2px・min-height は無い）。端数の丸めで 0.5px まで許す
  const rows = [];
  for (const l of [both(page), only(page)]) rows.push((await l.locator("xpath=ancestor::label[1]").boundingBox())!);
  for (const r of rows) expect(r.height).toBeGreaterThanOrEqual(19.2 - 0.5);
  expect(rows[0]!.y + rows[0]!.height).toBeLessThanOrEqual(rows[1]!.y);
  for (const b of [move(page), cancel(page)]) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(24);
});

for (const w of [375, 768, 1440]) {
  test(`K1501-UI-010 幅 ${w} で小窓を開く：document.documentElement.scrollWidth - clientWidth が 0（頁の横溢れ 0）・小窓の右の端が幅の中`, async ({
    page,
  }) => {
    await mockNotion(page, { detail: { child_count: 2 } });
    await openNotion(page, w);
    await pickKr(page);
    await expect(dialog(page)).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBe(0);
    const box = await dialog(page).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(w);
  });
}

test("K1501-UI-009 人が確かめる：小窓の見た目（題・2 つの丸の字の並び・「やめる」「移す」の置き場）が答えの字どおりで、前からの Confirm の小窓と同じ形。ここでは題の字と丸の字の並びだけを見る", async ({
  page,
}) => {
  await mockNotion(page, { detail: { child_count: 2 } });
  await openNotion(page, 1440);
  await pickKr(page);
  await expect(dialog(page).locator(".k-dialog-title")).toHaveText(TITLE2);
  await expect(dialog(page).locator(".k-choice-text")).toHaveText(["子も一緒に移す", "このチケットだけ移す"]);
  await expect(dialog(page).locator(".k-dialog-actions button")).toHaveText(["やめる", "移す"]);
});
