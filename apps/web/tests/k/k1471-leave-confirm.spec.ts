// K-1471「書きかけのまま離れるときに確かめる」の画面の試験（実 Chrome・口は網の手前で差し替え・tests/k/create-mock.ts）。
//   決め（D-128.181・answer=a5f380fed8c8）：書きかけ（開いたときから欄を変えた）のまま、頁の中で別の頁に移る（左のメニュー・パンくず・戻る・リンク）ときは
//   Kaname の確かめの小窓「書いた内容は全て失われます。よろしいですか？」（共通の部品 components/k/dialog の Confirm・［やめる］［離れる］）。
//   再読み込み・タブを閉じるときはブラウザの決まった小窓（beforeunload）。書きかけでなければ聞かない。作れたあと・下書きのまま閉じたあとも聞かない。
//   正の絵：/dev/mock/v104-controls/create-leave-confirm（写し .ticket-flow/out/v1.0.4/controls/shots/create-leave-confirm-1440-light.png・-375-light.png）。
//   固定の待ちは使わない。行 ID は 11_tickets/K-1471.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Dialog, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { expectArrived } from "../_lib/arrive";
import {
  draftRow,
  fillRequired,
  form,
  loaded,
  mockCreate,
  openCreate,
  openDraft,
  overflowX,
  settledDetail,
} from "./create-mock";
import { DCONV, CT_SAY, chatBox, chatSend, chatSide, howAi, mockCreateTalk } from "./create-talk-mock";
import { matchMock } from "./stage2-match";

const TITLE = "書いた内容は全て失われます。よろしいですか？";
const D1 = "0193c5a0-0000-7000-8000-00000000e472";
const titleBox = (page: Page) => page.getByRole("textbox", { name: "題名", exact: true });
const leaveDlg = (page: Page) => page.getByRole("alertdialog", { name: TITLE });
const stay = (page: Page) => leaveDlg(page).getByRole("button", { name: "やめる", exact: true });
const leave = (page: Page) => leaveDlg(page).getByRole("button", { name: "離れる", exact: true });
const menu = (page: Page) => page.getByRole("navigation", { name: "メニュー", exact: true });
const toApprovals = (page: Page) =>
  menu(page)
    .getByRole("link", { name: /^承認待ち/ })
    .first();
/** ブラウザの決まった小窓（beforeunload）を数える。受け方（accept / dismiss）は試験ごとに渡す */
function watchUnload(page: Page, answer: "accept" | "dismiss" | "none" = "accept"): Dialog[] {
  const seen: Dialog[] = [];
  page.on("dialog", (d) => {
    if (d.type() !== "beforeunload") return;
    seen.push(d);
    if (answer === "accept") void d.accept();
    if (answer === "dismiss") void d.dismiss();
  });
  return seen;
}
/** 幅 375：下のタブの［メニュー］で引き出し（#k-sheet）を開き、［承認待ち］を押す（K-1341 と同じ的） */
async function drawerApprovals(page: Page) {
  await page.locator('nav[aria-label="下のタブ"]').getByRole("button", { name: "メニュー", exact: true }).click();
  await expect(page.locator("#k-sheet")).toBeVisible();
  await page
    .locator("#k-sheet")
    .getByRole("link", { name: /^承認待ち/ })
    .first()
    .click();
}
async function openWriting(page: Page, width = 1440) {
  const m = await mockCreate(page);
  await openCreate(page, width);
  await loaded(page);
  await titleBox(page).fill("書きかけの題名");
  return m;
}

test("K1471-UI-001 書きかけで左のメニューの［承認待ち］を押す：確かめの小窓（role=alertdialog・題「書いた内容は全て失われます。よろしいですか？」・［やめる］［離れる］・主は［離れる］）が出て、まだ移らない（道は /tickets?new=1 のまま・書いた題名もそのまま）", async ({
  page,
}) => {
  await openWriting(page);
  await toApprovals(page).click();
  await expect(leaveDlg(page)).toBeVisible();
  await expect(stay(page)).toBeVisible();
  await expect(leave(page)).toBeVisible();
  await expect(page).toHaveURL(/\/tickets\?new=1$/);
  await expect(titleBox(page)).toHaveValue("書きかけの題名");
});

test("K1471-UI-002 ［やめる］・Esc：小窓が閉じ、移らない。書いた題名はそのまま。焦点は押した［承認待ち］に戻る", async ({
  page,
}) => {
  await openWriting(page);
  await toApprovals(page).click();
  await stay(page).click();
  await expect(leaveDlg(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/tickets\?new=1$/);
  await expect(titleBox(page)).toHaveValue("書きかけの題名");
  await toApprovals(page).click();
  await expect(leaveDlg(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(leaveDlg(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/tickets\?new=1$/);
  await expect(toApprovals(page)).toBeFocused();
});

test("K1471-UI-003 ［離れる］：押した先（/approvals）へ移る。頁を読み直さず（外枠の左のメニューは同じ要素のまま）、ブラウザの決まった小窓は出ない", async ({
  page,
}) => {
  const unload = watchUnload(page);
  await openWriting(page);
  const nav = await menu(page).elementHandle();
  await toApprovals(page).click();
  await leave(page).click();
  await expectArrived(page, /\/approvals$/);
  expect(await nav!.evaluate((el) => el.isConnected)).toBe(true);
  expect(unload).toHaveLength(0);
});

test("K1471-UI-004 書きかけでない：開いただけ・道の印（?title=・?parent=）で入った値のままでは、左のメニューで聞かずに移る（小窓 0・ブラウザの小窓 0）。書いてから元に戻した（題名を空に）ときも聞かない", async ({
  page,
}) => {
  const unload = watchUnload(page);
  await mockCreate(page);
  await openCreate(page);
  await loaded(page);
  await toApprovals(page).click();
  await expectArrived(page, /\/approvals$/);
  await page.goto("/tickets?new=1&title=" + encodeURIComponent("道の印の題名"));
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("道の印の題名");
  await toApprovals(page).click();
  await expectArrived(page, /\/approvals$/);
  await openCreate(page);
  await loaded(page);
  await titleBox(page).fill("一度書いた");
  await titleBox(page).fill("");
  await toApprovals(page).click();
  await expectArrived(page, /\/approvals$/);
  await expect(leaveDlg(page)).toHaveCount(0);
  expect(unload).toHaveLength(0);
});

test("K1471-UI-005 上の帯のいまの場所（パンくず）の「チケット」：書きかけなら同じ小窓。［離れる］で /tickets（作る面が消えて一覧）", async ({
  page,
}) => {
  await openWriting(page);
  await page
    .getByRole("navigation", { name: "いまの場所" })
    .getByRole("link", { name: "チケット", exact: true })
    .click();
  await expect(leaveDlg(page)).toBeVisible();
  await leave(page).click();
  await expectArrived(page, /\/tickets$/);
  await expect(form(page)).toHaveCount(0);
});

test("K1471-UI-006 ブラウザの［戻る］：/tickets → 左のメニューの［チケットを作る］→ 書く → 戻る で小窓。道は /tickets?new=1 のまま（［やめる］で書いたまま）。もう一度［戻る］→［離れる］で /tickets に戻る（2 回目の［戻る］も聞く）", async ({
  page,
}) => {
  await mockCreate(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/tickets");
  await menu(page).getByRole("button", { name: "チケットを作る" }).click();
  await expect(form(page)).toBeVisible();
  await loaded(page);
  await titleBox(page).fill("戻る前の題名");
  await page.goBack();
  await expect(leaveDlg(page)).toBeVisible();
  await expect(page).toHaveURL(/\/tickets\?new=1$/);
  await stay(page).click();
  await expect(titleBox(page)).toHaveValue("戻る前の題名");
  await page.goBack();
  await expect(leaveDlg(page)).toBeVisible();
  await leave(page).click();
  await expectArrived(page, /\/tickets$/);
  await expect(form(page)).toHaveCount(0);
});

test("K1471-UI-007 再読み込み（書きかけ）：ブラウザの決まった小窓（beforeunload）が出る。とどまる（dismiss）と書いた題名のまま・離れる（accept）と空の作る面で開き直す。Kaname の小窓は出さない", async ({
  page,
}) => {
  await openWriting(page);
  const first = page.waitForEvent("dialog");
  void page.evaluate(() => window.location.reload());
  const d = await first;
  expect(d.type()).toBe("beforeunload");
  await d.dismiss();
  await expect(titleBox(page)).toHaveValue("書きかけの題名");
  await expect(leaveDlg(page)).toHaveCount(0);
  const unload = watchUnload(page, "accept");
  await page.reload();
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("");
  expect(unload).toHaveLength(1);
});

test("K1471-UI-008 書きかけでなければ、再読み込み・別の道へ goto でブラウザの小窓は出ない", async ({ page }) => {
  const unload = watchUnload(page);
  await mockCreate(page);
  await openCreate(page);
  await loaded(page);
  await page.reload();
  await loaded(page);
  await page.goto("/approvals");
  expect(unload).toHaveLength(0);
});

test("K1471-UI-009 「作る」で作れたあとは聞かない：書いて作る → 詳細へ移る間に Kaname の小窓もブラウザの小窓も出ない。作る口が断った（422）ときは書きかけのまま（左のメニューで聞く）", async ({
  page,
}) => {
  const unload = watchUnload(page);
  const m = await mockCreate(page);
  await openCreate(page);
  await loaded(page);
  m.createReplies.push({
    status: 422,
    body: {
      error: "validation_failed",
      code: "VALIDATION_ERROR",
      details: [{ field: "title", message: "題名を直してください" }],
    },
  });
  await fillRequired(page, "作る前の題名", "本文");
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expect.poll(() => m.creates.length).toBe(1);
  await toApprovals(page).click();
  await expect(leaveDlg(page)).toBeVisible();
  await stay(page).click();
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await settledDetail(page);
  await expect(leaveDlg(page)).toHaveCount(0);
  expect(unload).toHaveLength(0);
});

test("K1471-UI-010 「下書きのまま閉じる」のあとは聞かない：書いて閉じる → 一覧へ移る間も、その後に左のメニューで移っても、小窓は出ない。残せなかった（500）ときは作る面に留まり、書きかけのまま（左のメニューで聞く）", async ({
  page,
}) => {
  const unload = watchUnload(page);
  const m = await openWriting(page);
  m.draftSaveStatus = 500;
  await page.getByRole("button", { name: "下書きのまま閉じる", exact: true }).click();
  await expect.poll(() => m.draftSaves.length).toBe(1);
  await toApprovals(page).click();
  await expect(leaveDlg(page)).toBeVisible();
  await stay(page).click();
  m.draftSaveStatus = 201;
  await page.getByRole("button", { name: "下書きのまま閉じる", exact: true }).click();
  await expectArrived(page, /\/tickets$/);
  await toApprovals(page).click();
  await expectArrived(page, /\/approvals$/);
  await expect(leaveDlg(page)).toHaveCount(0);
  expect(unload).toHaveLength(0);
});

test("K1471-UI-011 作り方の切り替え（自分で書く ↔ AI と話して作る）は同じ作る面の中なので聞かない。書いた題名はそのまま", async ({
  page,
}) => {
  await mockCreateTalk(page);
  await openCreate(page);
  await loaded(page);
  await titleBox(page).fill("切り替えても残る");
  await howAi(page).click();
  await expect(chatSide(page)).toBeVisible();
  await expect(leaveDlg(page)).toHaveCount(0);
  await page.locator(".k-create-how").getByRole("button", { name: "自分で書く", exact: true }).click();
  await expect(leaveDlg(page)).toHaveCount(0);
  await expect(titleBox(page)).toHaveValue("切り替えても残る");
});

test("K1471-UI-012 AI と話した（会話を始めた）だけでも書きかけ：欄を変えていなくても、AI に 1 回言った後に左のメニューを押すと小窓。言う前（書く欄に字を打っただけ）は聞かない", async ({
  page,
}) => {
  const t = await mockCreateTalk(page);
  await openCreate(page);
  await loaded(page);
  await howAi(page).click();
  await chatBox(page).fill(CT_SAY);
  await toApprovals(page).click();
  await expectArrived(page, /\/approvals$/);
  await openCreate(page);
  await loaded(page);
  await howAi(page).click();
  await chatBox(page).fill(CT_SAY);
  await chatSend(page).click();
  await expect.poll(() => t.says.length).toBe(1);
  await expect.poll(() => t.says[0]!.id).toBe(DCONV);
  await toApprovals(page).click();
  await expect(leaveDlg(page)).toBeVisible();
});

test("K1471-UI-013 過去のチケットから複製（書きかけ）：元を選ぶ小窓を開く前に同じ確かめの小窓。［やめる］なら元を選ぶ小窓は開かず書いたまま。［離れる］なら作る面が空に戻り、元を選ぶ小窓が開く。書きかけでなければ聞かずに開く", async ({
  page,
}) => {
  await openWriting(page);
  const dup = page.locator(".k-create-how").getByRole("button", { name: "過去のチケットから複製", exact: true });
  const pickDlg = page.getByRole("dialog", { name: /複製/ });
  await dup.click();
  await expect(leaveDlg(page)).toBeVisible();
  await stay(page).click();
  await expect(pickDlg).toHaveCount(0);
  await expect(titleBox(page)).toHaveValue("書きかけの題名");
  await dup.click();
  await leave(page).click();
  await expect(pickDlg).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pickDlg).toHaveCount(0);
  await expect(titleBox(page)).toHaveValue("");
  await dup.click();
  await expect(leaveDlg(page)).toHaveCount(0);
  await expect(pickDlg).toBeVisible();
});

test("K1471-UI-014 ログアウト（自分のメニュー）を書きかけで押す：同じ小窓。［やめる］ならログアウトの口を呼ばず作る面のまま。［離れる］ならログアウトの口を 1 回呼んで /login へ（ブラウザの小窓は出ない）", async ({
  page,
}) => {
  const unload = watchUnload(page);
  await openWriting(page);
  const outs: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/auth\/sign-out$/.test(r.url())) outs.push(r.url());
  });
  await page.getByRole("button", { name: "自分のメニュー" }).click();
  await page.getByRole("menuitem", { name: "ログアウト" }).click();
  await expect(leaveDlg(page)).toBeVisible();
  await stay(page).click();
  expect(outs).toEqual([]);
  await expect(titleBox(page)).toHaveValue("書きかけの題名");
  await page.getByRole("button", { name: "自分のメニュー" }).click();
  await page.getByRole("menuitem", { name: "ログアウト" }).click();
  await leave(page).click();
  await expectArrived(page, /\/login/);
  expect(outs).toHaveLength(1);
  expect(unload).toHaveLength(0);
});

test("K1471-UI-015 キーボード：小窓が開くと［やめる］に焦点・Tab は小窓の中を回る（外の要素に出ない）・Enter で［やめる］を押すと閉じる", async ({
  page,
}) => {
  await openWriting(page);
  await toApprovals(page).focus();
  await page.keyboard.press("Enter");
  await expect(leaveDlg(page)).toBeVisible();
  await expect(stay(page)).toBeFocused();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Tab");
    expect(await leaveDlg(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await stay(page).focus();
  await page.keyboard.press("Enter");
  await expect(leaveDlg(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/tickets\?new=1$/);
});

test("K1471-UI-016 今と同じ道（左のメニューの［チケットを作る］・道 /tickets?new=1）と、本文へ飛ぶリンク（#k-main）と、新しいタブで開く（⌘／Ctrl＋クリック）は聞かず、書いた中身はそのまま", async ({
  page,
  context,
}) => {
  await openWriting(page);
  await menu(page).getByRole("button", { name: "チケットを作る" }).click();
  await expect(leaveDlg(page)).toHaveCount(0);
  await expect(titleBox(page)).toHaveValue("書きかけの題名");
  await page.evaluate(() => (document.querySelector("a.k-skip") as HTMLAnchorElement | null)?.click());
  await expect(leaveDlg(page)).toHaveCount(0);
  const popup = context.waitForEvent("page");
  await toApprovals(page).click({ modifiers: [process.platform === "darwin" ? "Meta" : "Control"] });
  const other = await popup;
  await expect(leaveDlg(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/tickets\?new=1/);
  await expect(titleBox(page)).toHaveValue("書きかけの題名");
  await other.close();
});

test("K1471-UI-017 下書きから開いた面：開いたときから欄を変えていなければ聞かずに移る。変えたら聞く", async ({
  page,
}) => {
  await mockCreate(page, { drafts: [draftRow(D1, { title: "下書きの題名", notify_member_ids: [] })] });
  await openDraft(page, D1);
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("下書きの題名");
  await toApprovals(page).click();
  await expectArrived(page, /\/approvals$/);
  await openDraft(page, D1);
  await loaded(page);
  await titleBox(page).fill("下書きの題名を直す");
  await toApprovals(page).click();
  await expect(leaveDlg(page)).toBeVisible();
});

test("K1471-UI-018 幅 375：下のタブの［メニュー］の引き出しの［承認待ち］を押すと同じ小窓。小窓は画面の中に収まり横溢れ 0・［やめる］［離れる］は高さ 44px 以上", async ({
  page,
}) => {
  await openWriting(page, 375);
  await drawerApprovals(page);
  await expect(leaveDlg(page)).toBeVisible();
  expect(await overflowX(page)).toBe(0);
  const box = await leaveDlg(page).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(375);
  for (const b of [stay(page), leave(page)]) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test("K1471-UI-020 ログインが切れた（作る口が 401）：書きかけでも聞かずに入り直しの画面（/login?next=）へ移る。Kaname の小窓もブラウザの小窓も出ない（入り直しは利用者が選んで離れるのではない）", async ({
  page,
}) => {
  const unload = watchUnload(page, "dismiss");
  const m = await mockCreate(page);
  await openCreate(page);
  await loaded(page);
  m.createReplies.push({ status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } });
  await fillRequired(page, "切れる前の題名");
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expectArrived(page, /\/login\?next=%2Ftickets%3Fnew%3D1$/);
  await expect(leaveDlg(page)).toHaveCount(0);
  expect(unload).toHaveLength(0);
});

const LEAVE_PAIRS: FidelityPair[] = [
  {
    name: "dialog",
    role: "dialog",
    canvas: ".k-dialog[data-size='confirm']",
    app: ".k-dialog[data-size='confirm']",
    props: ["width", "x", "y", "background-color", "border-top-left-radius"],
  },
  {
    name: "title",
    role: "title",
    canvas: ".k-dialog .k-dialog-title",
    app: ".k-dialog .k-dialog-title",
    props: ["font-size", "font-weight", "color", "texts"],
  },
  {
    name: "acts",
    role: "acts",
    canvas: ".k-dialog .k-dialog-actions button",
    app: ".k-dialog .k-dialog-actions button",
    props: ["height", "font-size", "color", "background-color", "texts"],
  },
];
for (const w of [375, 1440] as const)
  test(`K1471-UI-019 下絵との突き合わせ（幅 ${w}）：確かめの小窓の箱・題・［やめる］［離れる］の値が下絵 /dev/mock/v104-controls/create-leave-confirm と同じ（写し create-leave-confirm-${w}-light.png）`, async ({
    browser,
  }) => {
    const { rows, bad } = await matchMock(
      browser,
      "create-leave-confirm",
      w,
      async (page) => {
        await openWriting(page, w);
        if (w === 375) {
          await drawerApprovals(page);
        } else await toApprovals(page).click();
        await expect(leaveDlg(page)).toBeVisible();
      },
      { base: "/dev/mock/v104-controls", pairs: LEAVE_PAIRS, blur: true },
    );
    expect(rows.length, `幅 ${w}：比べた値が 0 件`).toBeGreaterThan(0);
    expect(bad, bad.join("\n")).toEqual([]);
  });
