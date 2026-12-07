// K-478「絞る：自分に関わるものの数の札・絞りの札・並び・見え方の設定／一覧のかんたん・条件を組む・表示設定」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f7 の f7-mine・f7-mine-mobile・f7-filter-advanced・f7-view-settings・f7-mine-settings・f7-tidy-numbers（本番と同じ部品・代表 OK 待ち）。
//   絞りは全部、一覧の口（listTickets）の問い合わせの欄で行う（K-472・K-473・K-474）。状態は URL の問い合わせ（?overdue=true など）が正。
//   札の数は答えの meta.counts（K-474）。「AI に任せている」「自分が承認」の欄の名前 delegated・approving は K-473 が足す欄（札は完了を数えないので done=false も付ける）。
//   口は網の手前で差し替える（tests/k/f7-list-mock.ts）。固定の待ちは使わない（答えと移り終わりを待つ）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test } from "@playwright/test";
import { countWrites, expectInert } from "./kit";
import { gate, item, ok, open, rowsOf, table } from "./list-mock";
import { COUNTS, ME, mockMine, queryOf, todayJst } from "./f7-list-mock";
import { expectArrived } from "../_lib/arrive";
import {
  pendingItem,
  cards,
  card,
  chips,
  chip,
  bar,
  sortBtn,
  settingsBtn,
  side,
  lastQueryCalls,
  NONE_FOUND,
  MINE_KEY,
} from "./k478-filter-kit";

test.use({ timezoneId: "Asia/Tokyo" });

// ---------------------------------------------------------------- 自分に関わるもの：札・チップ・並び
test("K478-UI-001 数の札：期限切れ・今日まで・自分が承認・AI が動いている の 4 つが押せるボタンで、数は答えの meta.counts（2・3・2・5）。「渡されたもの」の札は無い。開いたときの口は 1 回", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(cards(page).getByRole("button")).toHaveCount(4);
  const want: [string, number][] = [
    ["期限切れ", COUNTS.overdue],
    ["今日まで", COUNTS.today],
    ["自分が承認", COUNTS.approve],
    ["AI が動いている", COUNTS.ai],
  ];
  for (const [label, n] of want) {
    const c = card(page, label);
    await expect(c, label).toHaveText(new RegExp(`^${label}\\s*${n}$`));
    await expect(c, label).not.toHaveAttribute("aria-disabled", "true");
    await expect(c, label).toHaveAttribute("aria-pressed", "false");
  }
  await expect(cards(page).getByText("渡されたもの")).toHaveCount(0);
  await expect.poll(() => m.listCalls).toHaveLength(1);
  await expect.poll(() => queryOf(m.listCalls[0] ?? new URLSearchParams())["view"] ?? "mine").toBe("mine");
});

test("K478-UI-002 期限切れの札を押す：口に overdue=true（view は mine のまま）が 1 回飛び、表は答えの行に替わり、札は押した形（aria-pressed）、札の下に「期限切れで絞っています。もう一度押すと戻ります」、URL に overdue=true", async ({
  page,
}) => {
  const m = await mockMine(page, {
    rows: (q) =>
      q.get("overdue") === "true" ? [item(1, { due_on: "2026-01-05", overdue: true })] : [item(1), item(2), item(3)],
  });
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await card(page, "期限切れ").click();
  await expect(rowsOf(page)).toHaveCount(1);
  await expect(card(page, "期限切れ")).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("status").filter({ hasText: "期限切れで絞っています。もう一度押すと戻ります" }),
  ).toBeVisible();
  await expectArrived(page, /[?&]overdue=true(&|$)/);
  await expect.poll(() => m.listCalls).toHaveLength(2);
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ overdue: "true" });
  await expect.poll(() => lastQueryCalls(m)["cursor"]).toBeUndefined();
});

test("K478-UI-003 今日まで・自分が承認・AI が動いている の札：口の問い合わせは 今日まで＝due_from と due_to が日本時間の今日・done=false／自分が承認＝approving=true・done=false／AI が動いている＝delegated=true・done=false（欄の名前は K-473 のとおり）。押した札だけが押した形", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  const today = todayJst();
  await card(page, "今日まで").click();
  await expect(card(page, "今日まで")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ due_from: today, due_to: today, done: "false" });
  await card(page, "自分が承認").click();
  await expect(card(page, "自分が承認")).toHaveAttribute("aria-pressed", "true");
  await expect(card(page, "今日まで")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ approving: "true", done: "false" });
  await expect.poll(() => lastQueryCalls(m)["due_from"]).toBeUndefined();
  await card(page, "AI が動いている").click();
  await expect(card(page, "AI が動いている")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ delegated: "true", done: "false" });
  await expect.poll(() => lastQueryCalls(m)["approving"]).toBeUndefined();
});

test("K478-UI-004 押している札をもう一度押す：絞りが外れ、口は元の問い合わせ（絞りの欄なし）で読み直し、行は元に戻り、札の数は押す前と同じ（数は絞りで変わらない）・「絞っています」の一言は消え、URL から欄が消える", async ({
  page,
}) => {
  const m = await mockMine(page, {
    rows: (q) => (q.get("overdue") === "true" ? [item(9)] : [item(1), item(2), item(3)]),
  });
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  const before = await cards(page).innerText();
  await card(page, "期限切れ").click();
  await expect(rowsOf(page)).toHaveCount(1);
  expect(await cards(page).innerText()).toBe(before);
  await card(page, "期限切れ").click();
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(card(page, "期限切れ")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("status").filter({ hasText: "絞っています" })).toHaveCount(0);
  await expect.poll(() => lastQueryCalls(m)["overdue"]).toBeUndefined();
  await expect(page).not.toHaveURL(/overdue=/);
  expect(await cards(page).innerText()).toBe(before);
});

test("K478-UI-005 絞りの札：すべて・自分が担当 11・AI に任せている 5・自分が承認 2 の 4 つが押せ、「渡されたもの」は押せない形（aria-disabled・薄さ 0.55・押しても口を呼ばない）。「自分が担当」は assignee_id=自分・done=false", async ({
  page,
}) => {
  const m = await mockMine(page);
  const writes = countWrites(page);
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(chip(page, "すべて")).toHaveAttribute("aria-pressed", "true");
  for (const [label, n] of [
    ["自分が担当", COUNTS.assigned],
    ["AI に任せている", COUNTS.ai],
    ["自分が承認", COUNTS.approve],
  ] as const)
    await expect(chip(page, label), label).toHaveText(new RegExp(`^${label}\\s*${n}$`));
  const calls = m.listCalls.length;
  await expectInert(
    page,
    chips(page).getByRole("button", { name: "渡されたもの", exact: true }),
    "渡されたもの",
    writes,
  );
  await expect.poll(() => m.listCalls.length).toBe(calls);
  // 「条件を保存」は K-479 が動かすまで押せない形のボタン（button の役・aria-disabled・Tab で止まらない・title に準備中）
  const save = bar(page).getByRole("button", { name: "条件を保存", exact: true });
  await expectInert(page, save, "条件を保存", writes);
  await expect(save).toHaveAttribute("tabindex", "-1");
  expect(await save.getAttribute("title")).toContain("準備中");
  await chip(page, "自分が担当").click();
  await expect(chip(page, "自分が担当")).toHaveAttribute("aria-pressed", "true");
  await expect(chip(page, "すべて")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ assignee_id: ME, done: "false" });
  await chip(page, "すべて").click();
  await expect(chip(page, "すべて")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => lastQueryCalls(m)["assignee_id"]).toBeUndefined();
});

test("K478-UI-006 札と絞りの札は同じ絞り：期限切れの札を押すと絞りの札は「すべて」から外れ、絞りの札「自分が担当」を押すと期限切れの札が押した形でなくなる（絞りは同時に 1 つ）", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await card(page, "期限切れ").click();
  await expect(chip(page, "すべて")).toHaveAttribute("aria-pressed", "false");
  await chip(page, "自分が担当").click();
  await expect(card(page, "期限切れ")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => lastQueryCalls(m)["overdue"]).toBeUndefined();
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ assignee_id: ME });
});

test("K478-UI-007 数を返さない口（meta.counts が無い）：札と絞りの札の数は空（0 と書かない・D-144.3）で、札は押せて絞れる。数が無いのに「0」「NaN」は出ない", async ({
  page,
}) => {
  const m = await mockMine(page, { counts: null });
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  const text = await cards(page).innerText();
  expect(text).not.toMatch(/\d/);
  expect(await chips(page).innerText()).not.toMatch(/\d/);
  await card(page, "期限切れ").click();
  await expect(card(page, "期限切れ")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ overdue: "true" });
});

test("K478-UI-008 絞って 0 件：表は空になり「条件に合うチケットはありません」が出る。札をもう一度押すと戻る。空の答えのときも札の数は変わらない", async ({
  page,
}) => {
  await mockMine(page, { rows: (q) => (q.get("overdue") === "true" ? [] : [item(1), item(2), item(3)]) });
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await card(page, "期限切れ").click();
  await expect(rowsOf(page)).toHaveCount(0);
  await expect(page.getByText(NONE_FOUND, { exact: true })).toBeVisible();
  await expect(card(page, "期限切れ")).toHaveText(/^期限切れ\s*2$/);
  await card(page, "期限切れ").click();
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(page.getByText(NONE_FOUND, { exact: true })).toHaveCount(0);
});

test("K478-UI-009 絞った読み直しが失敗（500）：正本のエラー（E-PAGE-007）と「もう一度」が出て、押すと同じ絞りで読み直して表が戻る。札は押した形のまま", async ({
  page,
}) => {
  let fail = true;
  const m = await mockMine(page, {
    reply: (q) =>
      q.get("overdue") === "true" && fail
        ? { status: 500, body: { error: "server_error", code: "INTERNAL" } }
        : undefined,
  });
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await card(page, "期限切れ").click();
  await expect(page.getByText("読み込めませんでした。")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "もう一度", exact: true }).click();
  await expect(rowsOf(page)).toHaveCount(3);
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ overdue: "true" });
});

test("K478-UI-010 並び：「並び：期限の近い順」を押すとメニューに 4 つ（期限の近い順・更新が新しい順・作った順・開始日の近い順）。「更新が新しい順」を選ぶと口に sort=updated_at・ボタンの字が替わる・URL に sort=updated_at。Esc で閉じて焦点がボタンに戻る", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(sortBtn(page)).toHaveText(/^並び：期限の近い順/);
  await sortBtn(page).click();
  await expect(page.getByRole("menuitem")).toHaveText(["期限の近い順", "更新が新しい順", "作った順", "開始日の近い順"]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(sortBtn(page)).toBeFocused();
  await sortBtn(page).click();
  await page.getByRole("menuitem", { name: "更新が新しい順", exact: true }).click();
  await expect(sortBtn(page)).toHaveText(/^並び：更新が新しい順/);
  await expect.poll(() => lastQueryCalls(m)).toMatchObject({ sort: "updated_at" });
  await expectArrived(page, /[?&]sort=updated_at(&|$)/);
});

test("K478-UI-011 URL が正：?overdue=true を直に開くと、最初の口の問い合わせから overdue=true で（絞りなしを先に読まない）札が押した形。再読み込みしても同じ。?sort=updated_at も同じ", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(page, "/tickets?overdue=true&sort=updated_at");
  await expect(rowsOf(page)).toHaveCount(3);
  await expect
    .poll(() => queryOf(m.listCalls[0] ?? new URLSearchParams()))
    .toMatchObject({ overdue: "true", sort: "updated_at" });
  await expect(card(page, "期限切れ")).toHaveAttribute("aria-pressed", "true");
  await expect(sortBtn(page)).toHaveText(/^並び：更新が新しい順/);
  await page.reload();
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(card(page, "期限切れ")).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => queryOf(m.listCalls.at(-1) ?? new URLSearchParams()))
    .toMatchObject({ overdue: "true", sort: "updated_at" });
});

test("K478-UI-012 速く 2 つ押す：先に押した札（期限切れ）の答えが後から届いても描かない。後に押した札（今日まで）の答えの行だけが残る", async ({
  page,
}) => {
  const hold = gate();
  await mockMine(page, {
    reply: async (q) => {
      if (q.get("overdue") === "true") {
        await hold.wait;
        return ok([item(7, { title: "古い答え" })], { next_cursor: null });
      }
      if (q.get("due_from")) return ok([item(8, { title: "新しい答え" })], { next_cursor: null });
      return undefined;
    },
  });
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await card(page, "期限切れ").click();
  await card(page, "今日まで").click();
  await expect(table(page)).toContainText("新しい答え");
  hold.open();
  await expect(card(page, "今日まで")).toHaveAttribute("aria-pressed", "true");
  await expect(table(page)).toContainText("新しい答え");
  await expect(table(page)).not.toContainText("古い答え");
});

test("K478-UI-013 キーボード：札に焦点を置いて Space で押せ、もう一度 Enter で戻る。表示設定は Enter で開き Esc で閉じて焦点がボタンに戻る", async ({
  page,
}) => {
  const m = await mockMine(page);
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await card(page, "期限切れ").focus();
  await page.keyboard.press("Space");
  await expect(card(page, "期限切れ")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");
  await expect(card(page, "期限切れ")).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => m.listCalls).toHaveLength(3);
  await settingsBtn(page).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "自分に関わるものの見え方", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "自分に関わるものの見え方", exact: true })).toHaveCount(0);
  await expect(settingsBtn(page)).toBeFocused();
});

// ---------------------------------------------------------------- 自分に関わるもの：見え方の設定（自分だけ・端末に覚える）
test("K478-UI-014 自分に関わるものの見え方：「上の数字」の「期限切れ」を外すと札が 3 つになり、「右に出すもの」の「最近のお知らせ」を外すと右の列の見出しが消える。開き直しても残り、「はじめに戻す」で元に戻る（口は呼ばない）", async ({
  page,
}) => {
  const m = await mockMine(page);
  const writes = countWrites(page);
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  const calls = m.listCalls.length;
  await settingsBtn(page).click();
  const dlg = page.getByRole("dialog", { name: "自分に関わるものの見え方", exact: true });
  await dlg.getByRole("checkbox", { name: "期限切れ", exact: true }).uncheck();
  await dlg.getByRole("checkbox", { name: "最近のお知らせ", exact: true }).uncheck();
  await expect(cards(page).getByRole("button")).toHaveCount(3);
  await expect(card(page, "期限切れ")).toHaveCount(0);
  await expect(side(page).getByRole("heading", { name: "最近のお知らせ", exact: true })).toHaveCount(0);
  // 見出しの中に押せない「すべて」が付く（K-251 の BoxHead）ので名前の頭で探す
  await expect(side(page).getByRole("heading", { name: /^自分の承認を待っているもの/ })).toBeVisible();
  await page.reload();
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(cards(page).getByRole("button")).toHaveCount(3);
  await settingsBtn(page).click();
  await dlg.getByRole("button", { name: "はじめに戻す", exact: true }).click();
  await expect(cards(page).getByRole("button")).toHaveCount(4);
  await expect(side(page).getByRole("heading", { name: "最近のお知らせ", exact: true })).toBeVisible();
  expect(writes.n).toBe(0);
  await expect.poll(() => m.listCalls.length).toBeGreaterThanOrEqual(calls);
  expect(await page.evaluate((k) => window.localStorage.getItem(k), MINE_KEY)).not.toBeNull();
});

test("K478-UI-015 見え方の設定で、まだ使えない項目は押せない形：「今週まで」「自分が担当・承認するものの動き」「表の分け方」の グループ・状態、「入れるもの」の 3 つ。チェックも選びも付かず、口を呼ばず、押しても札と右の列は変わらない", async ({
  page,
}) => {
  await mockMine(page);
  const writes = countWrites(page);
  await open(page, "/tickets");
  await expect(rowsOf(page)).toHaveCount(3);
  await settingsBtn(page).click();
  const dlg = page.getByRole("dialog", { name: "自分に関わるものの見え方", exact: true });
  const before = await cards(page).innerText();
  const pending: [string, string][] = [
    ["上の数字（つかんで並べ替え）", "今週まで"],
    ["右に出すもの（つかんで並べ替え）", "自分が担当・承認するものの動き"],
    ["表の分け方", "グループ"],
    ["表の分け方", "状態"],
    ["入れるもの", "担当しているもの"],
    ["入れるもの", "承認するもの・渡されたもの"],
    ["入れるもの", "自分が担当・承認するもの"],
  ];
  for (const [group, name] of pending) {
    const it = pendingItem(dlg.getByRole("group", { name: group, exact: true }), name);
    await expectInert(page, it, name, writes, 1);
  }
  expect(await cards(page).innerText()).toBe(before);
});
