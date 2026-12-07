// K-1470「チケットを作る面の自動の下書きをやめる」の画面の試験（実 Chrome・口は網の手前で差し替え・tests/k/create-mock.ts）。
//   決め（D-128.180・answer=a5f380fed8c8）：書いている間は残さない（サーバーにもこの PC にも）。下書きは「下書きのまま閉じる」を押したときだけ残す。
//   「作る」はいつも空から始め、続きは下書きから開いたとき（/tickets?new=1&draft=<id>）だけ出る。
//   固定の待ちは使わない（書いた後に「送らない」ことは、時計を進めてから数える）。行 ID は 11_tickets/K-1470.md の表。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { expectDisabled } from "../_lib/hydrated";
import { expectArrived } from "../_lib/arrive";
import {
  ME,
  MATE,
  TASK,
  WS,
  acceptLeave,
  bodyBox,
  createCopies,
  draftRow,
  fillRequired,
  form,
  gate,
  holdCreate,
  loaded,
  mockCreate,
  openCreate,
  openDraft,
  overflowX,
  settledDetail,
  writeBody,
} from "./create-mock";

const D1 = "0193c5a0-0000-7000-8000-00000000e470";
const D2 = "0193c5a0-0000-7000-8000-00000000e471";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const titleBox = (page: Page) => page.getByRole("textbox", { name: "題名", exact: true });
const closeKeep = (page: Page) => page.getByRole("button", { name: "下書きのまま閉じる", exact: true });
const make = (page: Page) => page.getByRole("button", { name: "作る", exact: true });
const draftPosts = (page: Page, list: string[]) =>
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/api\/v1\/me\/ticket-drafts$/.test(r.url())) list.push(r.postData() ?? "");
  });
/** 段落 1 つの文書の木 */
const P = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const FULL = {
  title: "続きの題名",
  kind_id: TASK,
  body: { doc: P("続きの本文"), edited: true, dismissed: true },
  priority: "mid",
  notify_member_ids: [MATE],
  fields: {},
  specs: ["続きの確認項目"],
};
const NOT_FOUND = "この下書きは見つかりませんでした";
const LOAD_FAILED = "下書きを読み込めませんでした";
const SAVE_FAILED = "下書きを残せませんでした";

test("K1470-UI-001 開いた直後（?new=1）：サーバーに下書きが在り、下書きの一覧の口（件数の先読み・K-1472）の答えを止めていても、欄はすぐ出る（「書きかけを読み込んでいます…」は 3 秒たっても出ない）。題名は空・種別はタスク・本文は種別のひな形。答えが届いても下書きの中身は出さない", async ({
  page,
}) => {
  await page.clock.install();
  const slow = gate();
  const m = await mockCreate(page, {
    drafts: [draftRow(D1, { title: "サーバーにある下書き" })],
    holdDrafts: slow.wait,
  });
  await openCreate(page);
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("");
  await expect(bodyBox(page).locator('[data-ghost="true"]').first()).toBeVisible();
  await page.clock.runFor(3_100);
  await expect(page.getByText("書きかけを読み込んでいます")).toHaveCount(0);
  const answered = page.waitForResponse(
    (r) => r.request().method() === "GET" && /\/api\/v1\/me\/ticket-drafts$/.test(r.url()),
  );
  slow.open();
  await answered;
  await expect.poll(() => m.draftGets).toBeGreaterThanOrEqual(1);
  await expect(page.getByRole("button", { name: "作る", exact: true })).toBeEnabled();
  await expect(titleBox(page)).toHaveValue("");
  await expect(page.getByText("サーバーにある下書き")).toHaveCount(0);
});

test("K1470-UI-002 書いても残さない：題名・本文・担当者・期限を書き、時計を 10 秒進めても下書きを残す口（POST /me/ticket-drafts）は 0 本。この PC の置き場に作る面の写しの鍵（kaname.ticket-draft:・kaname.ticket-draft-id:）が無い", async ({
  page,
}) => {
  await page.clock.install();
  const m = await mockCreate(page);
  const posts: string[] = [];
  draftPosts(page, posts);
  await openCreate(page);
  await loaded(page);
  await fillRequired(page, "書いても残さない", "本文も書く");
  await page.clock.runFor(10_000);
  await expect(titleBox(page)).toHaveValue("書いても残さない");
  expect(posts).toEqual([]);
  expect(m.draftSaves).toEqual([]);
  expect(await createCopies(page)).toEqual([]);
});

test("K1470-UI-003 帯に保存の状態を出さない：書く前も書いた後も、頭（header.k-page-head）に「下書きの保存」の status が無く、画面に「自動で保存」の字が無い。頭の右は「下書きのまま閉じる」と「作る」のまま", async ({
  page,
}) => {
  await mockCreate(page);
  await openCreate(page);
  await loaded(page);
  const head = page.locator("header.k-page-head");
  await expect(head.locator('[aria-label="下書きの保存"]')).toHaveCount(0);
  await titleBox(page).fill("書いた後");
  await expect(head.locator('[aria-label="下書きの保存"]')).toHaveCount(0);
  await expect(page.getByText(/自動で保存/)).toHaveCount(0);
  await expect(head.getByRole("button", { name: "下書きのまま閉じる", exact: true })).toBeVisible();
  await expect(head.getByRole("button", { name: "作る", exact: true })).toBeVisible();
});

test("K1470-UI-004 前の写しを出さず消す：開く前にこの PC に前の形の写し（kaname.ticket-draft:〈会社〉:〈本人〉に題名入り・kaname.ticket-draft-id:〈会社〉:〈本人〉）と詳細の本文の写し（kaname.ticket-draft.body.〈id〉）を置く → 開くと題名は空で、前の形の 2 つの鍵は消え、詳細の本文の写しは残る", async ({
  page,
}) => {
  await mockCreate(page);
  await page.addInitScript(
    ([ws, me, id]) => {
      if (window.sessionStorage.getItem("k1470.seeded")) return;
      window.sessionStorage.setItem("k1470.seeded", "1");
      window.localStorage.setItem(
        `kaname.ticket-draft:${ws}:${me}`,
        JSON.stringify({ id, body: { title: "前の写し" } }),
      );
      window.sessionStorage.setItem(`kaname.ticket-draft-id:${ws}:${me}`, id!);
      window.localStorage.setItem(`kaname.ticket-draft.body.${id}`, JSON.stringify({ doc: { type: "doc" } }));
    },
    [WS, ME, D1],
  );
  await openCreate(page);
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("");
  await expect.poll(() => createCopies(page)).toEqual([]);
  expect(await page.evaluate((id) => window.localStorage.getItem(`kaname.ticket-draft.body.${id}`), D1)).not.toBeNull();
});

test("K1470-UI-005 作るはいつも空から：サーバーに下書きが 2 件あり、前にこの画面で「下書きのまま閉じる」を押した後でも、左のメニューの［チケットを作る］で開いた作る面は題名が空・本文に下書きの字が無い（一覧の口を読んでも中身は出さない）", async ({
  page,
}) => {
  const m = await mockCreate(page, {
    drafts: [draftRow(D1, FULL), draftRow(D2, { ...FULL, title: "もう 1 つ" })],
  });
  await openCreate(page);
  await loaded(page);
  await titleBox(page).fill("閉じて残す");
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  await page
    .getByRole("navigation", { name: "メニュー", exact: true })
    .getByRole("button", { name: "チケットを作る" })
    .click();
  await expect(form(page)).toBeVisible();
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("");
  await expect(bodyBox(page)).not.toContainText("続きの本文");
  await expect(titleBox(page)).not.toHaveValue("もう 1 つ");
  await expect.poll(() => m.drafts.length).toBe(3);
});

test("K1470-UI-006 作る：作る口の体に draft_id（正式な uuid）があり source_draft_id は無い。作る前に下書きを残す口は呼ばない（作る口だけ 1 本）。作れたら詳細へ移る", async ({
  page,
}) => {
  const m = await mockCreate(page);
  const posts: string[] = [];
  draftPosts(page, posts);
  await openCreate(page);
  await loaded(page);
  await fillRequired(page, "作る", "本文");
  await make(page).click();
  await settledDetail(page);
  await expect.poll(() => m.creates).toHaveLength(1);
  await expect.poll(() => String(m.creates[0]!["draft_id"])).toMatch(UUID);
  expect(m.creates[0]).not.toHaveProperty("source_draft_id");
  await expect.poll(() => posts, "作る前も後も下書きを残す口を呼ばない").toEqual([]);
});

test("K1470-UI-007 開くたびに下書きの id は別：1 つ目の作る面で「下書きのまま閉じる」、開き直した 2 つ目でも「下書きのまま閉じる」→ 残す口の draft_id が 2 つとも正式な uuid で違い、サーバーの下書きは 2 件（上書きし合わない）", async ({
  page,
}) => {
  const m = await mockCreate(page);
  await openCreate(page);
  await loaded(page);
  await titleBox(page).fill("1 つ目");
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  await openCreate(page);
  await loaded(page);
  await titleBox(page).fill("2 つ目");
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  await expect.poll(() => m.draftSaves.filter((b) => UUID.test(String(b["draft_id"]))).length).toBe(2);
  await expect.poll(() => new Set(m.draftSaves.map((b) => b["draft_id"])).size).toBe(2);
  await expect
    .poll(() => m.drafts.map((d) => (d.body as { title?: string }).title).sort())
    .toEqual(["1 つ目", "2 つ目"]);
});

test("K1470-UI-008 下書きのまま閉じる（正常）：題名・本文・確認項目を書いて押す → 残す口を 1 本（draft_id は uuid・body に題名と本文の木と確認項目・discard は付けない）→ 一覧（/tickets）へ移り作る面が消える。消す保存は 0", async ({
  page,
}) => {
  const m = await mockCreate(page);
  await openCreate(page);
  await loaded(page);
  await titleBox(page).fill("閉じる前の題名");
  await writeBody(page, "閉じる前の本文");
  await page.getByRole("button", { name: "＋ 確認項目を足す" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("閉じる前の確認項目");
  await page.getByRole("dialog").getByRole("button", { name: /足す$/ }).click();
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  await expect(form(page)).toHaveCount(0);
  await expect.poll(() => m.draftSaves).toHaveLength(1);
  const saved = () => (m.draftSaves[0] ?? {}) as { draft_id?: string; body?: Record<string, unknown> };
  await expect.poll(() => String(saved().draft_id)).toMatch(UUID);
  expect(m.draftSaves[0]).not.toHaveProperty("discard");
  await expect.poll(() => saved().body?.["title"]).toBe("閉じる前の題名");
  await expect.poll(() => JSON.stringify(saved().body?.["body"])).toContain("閉じる前の本文");
  await expect.poll(() => saved().body?.["specs"]).toEqual(["閉じる前の確認項目"]);
  expect(m.draftDeletes).toBe(0);
});

test("K1470-UI-009 下書きのまま閉じるの二度押し：残す口の答えを止めて 2 回押す → 残す口は 1 本・答えを待つ間ボタンは押せない・「作る」も押せない。答えが届くと一覧へ移る。逆に「作る」の答えを待つ間は「下書きのまま閉じる」を押せず、押しても残す口は呼ばない", async ({
  page,
}) => {
  const m = await mockCreate(page);
  const hold = gate();
  let posts = 0;
  await page.route(/\/api\/v1\/me\/ticket-drafts$/, async (route) => {
    if (route.request().method() === "POST") {
      posts += 1;
      await hold.wait;
    }
    await route.fallback();
  });
  await openCreate(page);
  await loaded(page);
  await titleBox(page).fill("二度押し");
  await closeKeep(page).dblclick();
  await expect.poll(() => posts).toBe(1);
  await expectDisabled(closeKeep(page));
  await expectDisabled(make(page));
  hold.open();
  await expectArrived(page, /\/tickets$/);
  await expect.poll(() => posts).toBe(1);
  // 作る口の答えを待つ間は「下書きのまま閉じる」を押せない（同じ下書きの id で残す口と作る口が競らない）
  await openCreate(page);
  await loaded(page);
  await fillRequired(page, "作る間に閉じない");
  const open = holdCreate(m);
  await make(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  await expectDisabled(closeKeep(page));
  await closeKeep(page).click({ force: true });
  await expect.poll(() => posts, "作る間に押しても残す口は呼ばない").toBe(1);
  open();
  await settledDetail(page);
});

test("K1470-UI-010 下書きのまま閉じるが残せない（500・429・通信の失敗・5 秒答えない）：作る面に留まり、赤い箱「下書きを残せませんでした」と「書いたものはこの画面に残っています」。書いたものはそのまま。もう一度押して残せたら一覧へ移り、2 回の draft_id は同じ", async ({
  browser,
}) => {
  for (const how of ["500", "429", "network", "hang"] as const) {
    const ctx = await browser.newContext();
    try {
      const page = await ctx.newPage();
      if (how === "hang") await page.clock.install();
      const m = await mockCreate(page);
      let fail = true;
      await page.route(/\/api\/v1\/me\/ticket-drafts$/, async (route) => {
        if (route.request().method() !== "POST" || !fail) return route.fallback();
        m.draftSaves.push(route.request().postDataJSON() as Record<string, unknown>);
        if (how === "network") return route.abort("failed");
        if (how === "hang") return new Promise<void>(() => undefined);
        return route.fulfill({
          status: Number(how),
          contentType: "application/json",
          body: JSON.stringify({ error: "x", code: how === "429" ? "RATE_LIMITED" : "INTERNAL", retry_after_sec: 60 }),
        });
      });
      await openCreate(page);
      await loaded(page);
      await titleBox(page).fill(`残せない ${how}`);
      await writeBody(page, "残せない本文");
      await closeKeep(page).click();
      await expect.poll(() => m.draftSaves.length, how).toBe(1);
      if (how === "hang") await page.clock.runFor(5_000);
      const box = page.getByRole("alert").filter({ hasText: SAVE_FAILED });
      await expect(box, how).toBeVisible();
      await expect(box, how).toContainText("書いたものはこの画面に残っています");
      await expectArrived(page, /\/tickets\?new=1$/, { message: how });
      await expect(titleBox(page), how).toHaveValue(`残せない ${how}`);
      await expect(bodyBox(page), how).toContainText("残せない本文");
      fail = false;
      await closeKeep(page).click();
      await expectArrived(page, /\/tickets$/, { message: how });
      await expect.poll(() => m.draftSaves.length, how).toBe(2);
      await expect.poll(() => new Set(m.draftSaves.map((b) => b["draft_id"])).size, how).toBe(1);
    } finally {
      await ctx.close();
    }
  }
});

test("K1470-UI-011 下書きのまま閉じるが 413（送る内容が 1MB を超えた）：作る面に留まり「送る内容が大きすぎます」の箱。書いたものは残り、画面の読み込みの誤り（読み込めませんでした）は出ない。もう一度押して 500 なら、前の知らせは消えて「下書きを残せませんでした」だけになる", async ({
  page,
}) => {
  const m = await mockCreate(page, { draftSaveStatus: 413 });
  await openCreate(page);
  await loaded(page);
  await titleBox(page).fill("大きすぎる下書き");
  await closeKeep(page).click();
  await expect.poll(() => m.draftSaves.length).toBe(1);
  await expect(page.getByText("送る内容が大きすぎます").first()).toBeVisible();
  await expect(page.getByText(/読み込めません/)).toHaveCount(0);
  await expectArrived(page, /\/tickets\?new=1$/);
  await expect(titleBox(page)).toHaveValue("大きすぎる下書き");
  // もう一度押したら前の知らせは消え、今の答えの知らせだけが出る（500 なら「下書きを残せませんでした」に替わる）
  m.draftSaveStatus = 500;
  await closeKeep(page).click();
  await expect.poll(() => m.draftSaves.length).toBe(2);
  await expect(page.getByRole("alert").filter({ hasText: SAVE_FAILED })).toBeVisible();
  await expect(page.getByText("送る内容が大きすぎます")).toHaveCount(0);
});

test("K1470-UI-012 下書きのまま閉じるでログインが切れていた（401）：入り直しへ（/login?next= に今の道 /tickets?new=1）。この PC に作る面の写しは残さない", async ({
  page,
}) => {
  const m = await mockCreate(page, { draftSaveStatus: 401 });
  await openCreate(page);
  await loaded(page);
  await titleBox(page).fill("切れる前の題名");
  await closeKeep(page).click();
  await expect.poll(() => m.draftSaves.length).toBe(1);
  await expectArrived(page, /\/login\?next=%2Ftickets%3Fnew%3D1$/);
  expect(await createCopies(page)).toEqual([]);
});

test("K1470-UI-013 もうチケットになった下書きへ閉じる（下書きから開いた後、別のタブでその下書きから作った：残す口が body と saved_at が null の 201）：作る面に留まり「この下書きは別のタブでチケットになりました」。もう一度押すと新しい draft_id で残して一覧へ移る", async ({
  page,
}) => {
  const m = await mockCreate(page, { drafts: [draftRow(D1, FULL)] });
  await openDraft(page, D1);
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("続きの題名");
  // 別のタブでこの下書きから作った（本物と同じく、サーバーの下書きは消え、その id は使い済み）
  m.usedDrafts.push(D1);
  m.drafts = m.drafts.filter((d) => d.draft_id !== D1);
  await titleBox(page).fill("続きの題名を直した");
  await closeKeep(page).click();
  await expect(page.getByText("この下書きは別のタブでチケットになりました")).toBeVisible();
  await expectArrived(page, new RegExp(`/tickets\\?new=1&draft=${D1}$`));
  await expect(titleBox(page)).toHaveValue("続きの題名を直した");
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  await expect.poll(() => m.draftSaves[0]?.["draft_id"]).toBe(D1);
  await expect.poll(() => String(m.draftSaves[1]?.["draft_id"])).toMatch(UUID);
  await expect.poll(() => m.draftSaves[1]?.["draft_id"]).not.toBe(D1);
  await expect.poll(() => m.drafts.map((d) => (d.body as { title?: string }).title)).toEqual(["続きの題名を直した"]);
});

test("K1470-UI-014 何も書かずに「下書きのまま閉じる」（開いたときから欄を変えていない）：残す口を呼ばずに一覧へ移る（空の下書きを作らない）", async ({
  page,
}) => {
  const m = await mockCreate(page);
  const posts: string[] = [];
  draftPosts(page, posts);
  await openCreate(page);
  await loaded(page);
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  await expect(
    page.getByRole("table", { name: "チケットの一覧" }).or(page.getByText("まだチケットはありません")),
  ).toBeVisible();
  expect(posts, "一覧が出た後も残す口は 0 本").toEqual([]);
  expect(m.drafts).toEqual([]);
});

test("K1470-UI-015 下書きから開く（/tickets?new=1&draft=<id>）：下書きの一覧の口を 1 回だけ読み、その id の下書きの題名・本文（ひな形を消したまま）・確認項目が戻る（知らせる人は UI-016 で作る口の体を見る）。ほかの下書きは出さない", async ({
  page,
}) => {
  const m = await mockCreate(page, {
    drafts: [draftRow(D2, { ...FULL, title: "別の下書き" }), draftRow(D1, FULL)],
  });
  await openDraft(page, D1);
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("続きの題名");
  await expect(bodyBox(page)).toContainText("続きの本文");
  await expect(bodyBox(page).locator('[data-ghost="true"]')).toHaveCount(0);
  await expect(page.getByRole("region", { name: "チケットを作る" })).toContainText("続きの確認項目");
  await expect.poll(() => m.draftGets).toBe(1);
});

test("K1470-UI-016 下書きから開いて作る：作る口の draft_id が開いた下書きの id（source_draft_id は無い）・知らせる人は下書きの人（山田）。作れたら、その下書きはサーバーの一覧から消え、別の下書きは残る", async ({
  page,
}) => {
  const m = await mockCreate(page, {
    drafts: [draftRow(D2, { ...FULL, title: "残る下書き" }), draftRow(D1, FULL)],
  });
  await openDraft(page, D1);
  await loaded(page);
  await fillRequired(page, "続きの題名");
  await make(page).click();
  await settledDetail(page);
  await expect.poll(() => m.creates[0]!["draft_id"]).toBe(D1);
  await expect.poll(() => m.creates[0]!["notify_member_ids"]).toEqual([MATE]);
  expect(m.creates[0]).not.toHaveProperty("source_draft_id");
  await expect.poll(() => m.drafts.map((d) => d.draft_id)).toEqual([D2]);
});

test("K1470-UI-017 下書きから開いて直し「下書きのまま閉じる」：残す口の draft_id は開いた下書きの id（上書き）・サーバーの下書きの数は増えず、中身が直した題名になる", async ({
  page,
}) => {
  const m = await mockCreate(page, { drafts: [draftRow(D1, FULL)] });
  await openDraft(page, D1);
  await loaded(page);
  await titleBox(page).fill("直した題名");
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  await expect.poll(() => m.draftSaves.map((b) => b["draft_id"])).toEqual([D1]);
  await expect.poll(() => m.drafts).toHaveLength(1);
  await expect.poll(() => (m.drafts[0]!.body as { title?: string }).title).toBe("直した題名");
});

test("K1470-UI-018 下書きが見つからない（一覧の口に無い id・uuid の形でない id）：空の作る面が開き、知らせ「この下書きは見つかりませんでした」。形でない id でも空の作る面と同じ知らせ（openDraft は形でない id で口を呼ばない：K1470-UN-004）。この面で閉じると新しい id で残す", async ({
  page,
}) => {
  const m = await mockCreate(page, { drafts: [draftRow(D2, { title: "別の下書き" })] });
  await openDraft(page, D1);
  await loaded(page);
  await expect(page.getByText(NOT_FOUND)).toBeVisible();
  await expect(titleBox(page)).toHaveValue("");
  await expect.poll(() => m.draftGets).toBe(1);
  await openDraft(page, "前のタブ");
  await loaded(page);
  await expect(page.getByText(NOT_FOUND)).toBeVisible();
  await expect(titleBox(page)).toHaveValue("");
  await titleBox(page).fill("新しく書く");
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  await expect.poll(() => String(m.draftSaves.at(-1)?.["draft_id"])).toMatch(UUID);
  expect([D1, D2]).not.toContain(m.draftSaves.at(-1)?.["draft_id"]);
});

test("K1470-UI-019 下書きから開くとき一覧の口が読めない（500・通信の失敗）：「下書きを読み込めませんでした」と［もう一度］。欄は出さない（空の作る面で上書きしない）。［もう一度］は一覧の口を毎回読み直し（先に読んだ答えを使い回さない）、読めたら下書きの中身が出る", async ({
  page,
}) => {
  await mockCreate(page, { drafts: [draftRow(D1, FULL)] });
  let how: "500" | "network" | null = "500";
  let gets = 0;
  await page.route(/\/api\/v1\/me\/ticket-drafts$/, async (route) => {
    if (route.request().method() === "GET") gets += 1;
    if (route.request().method() !== "GET" || how === null) return route.fallback();
    if (how === "network") return route.abort("failed");
    return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "x" }) });
  });
  await openDraft(page, D1);
  await expect(page.getByText(LOAD_FAILED)).toBeVisible();
  await expect(titleBox(page)).toHaveCount(0);
  await expect.poll(() => gets).toBe(1);
  how = "network";
  await page.getByRole("button", { name: "もう一度", exact: true }).click();
  await expect.poll(() => gets, "［もう一度］は一覧の口を読み直す（先の答えを使い回さない）").toBe(2);
  await expect(page.getByText(LOAD_FAILED)).toBeVisible();
  how = null;
  await page.getByRole("button", { name: "もう一度", exact: true }).click();
  await expect.poll(() => gets).toBe(3);
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("続きの題名");
  await expect(page.getByText(LOAD_FAILED)).toHaveCount(0);
});

test("K1470-UI-020 下書きから開くときの読み込み（D-144.9・K-1401 の棒）：帯（h1「チケットを作る」）はすぐ出る・本文は時計を進めずに棒（.k-page-loading-body・data-state=loading・aria-busy）と読み上げ「書きかけを読み込んでいます…」・積み石は出ない・読み終えるまで欄を出さず「作る」は押せない・答えると欄が出て棒と読み上げが消える", async ({
  page,
}) => {
  const slow = gate();
  await mockCreate(page, { holdDrafts: slow.wait, drafts: [draftRow(D1, FULL)] });
  await openDraft(page, D1);
  const wrap = page.locator(".k-create-wrap");
  await expect(page.locator("header.k-page-head h1")).toHaveText("チケットを作る");
  await expect(titleBox(page)).toHaveCount(0);
  await expectDisabled(make(page));
  const body = wrap.locator('.k-page-loading-body[data-state="loading"]');
  await expect(body.locator(".k-skel-bar").first()).toBeVisible();
  await expect(body).toHaveAttribute("aria-busy", "true");
  await expect(wrap.getByRole("status")).toHaveText("書きかけを読み込んでいます…");
  await expect(wrap.locator(".k-brand-loading")).toHaveCount(0);
  slow.open();
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("続きの題名");
  await expect(wrap.locator(".k-page-loading-body")).toHaveCount(0);
  await expect(page.getByText("書きかけを読み込んでいます")).toHaveCount(0);
});

test("K1470-UI-021 古い形（sections を持つ）の下書きを開く：sections は本文に入れず、題名は戻る。作ると作る口に sections は送らない", async ({
  page,
}) => {
  const m = await mockCreate(page, {
    drafts: [draftRow(D1, { title: "前の形の題名", sections: { purpose: "前の目的" }, notify_member_ids: [] })],
  });
  await openDraft(page, D1);
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("前の形の題名");
  await expect(bodyBox(page)).not.toContainText("前の目的");
  await fillRequired(page, "前の形の題名");
  await make(page).click();
  await settledDetail(page);
  expect(m.creates[0]).not.toHaveProperty("sections");
});

test("K1470-UI-022 再読み込み：書いた後に再読み込みして（ブラウザの決まった小窓は「離れる」で受ける）開き直した ?new=1 は空・下書きを残す口は 0。下書きから開いた面の再読み込みは、サーバーに残っている中身（直す前）で開き直す。幅 375・1440 で閉じられない知らせを出しても横溢れ 0", async ({
  page,
}) => {
  acceptLeave(page);
  const m = await mockCreate(page, { drafts: [draftRow(D1, FULL)], draftSaveStatus: 500 });
  await openCreate(page);
  await loaded(page);
  await titleBox(page).fill("再読み込みで消える");
  await page.reload();
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("");
  await openDraft(page, D1);
  await loaded(page);
  await titleBox(page).fill("直したが残していない");
  await page.reload();
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("続きの題名");
  expect(m.draftSaves).toEqual([]);
  for (const [i, w] of [375, 1440].entries()) {
    await page.setViewportSize({ width: w, height: 900 });
    await titleBox(page).fill(`幅 ${w}`);
    await closeKeep(page).click();
    await expect.poll(() => m.draftSaves.length, `幅 ${w}`).toBe(i + 1);
    await expect(page.getByRole("alert").filter({ hasText: SAVE_FAILED })).toBeVisible();
    expect(await overflowX(page), `幅 ${w}`).toBe(0);
  }
});

test("K1470-UI-023 下書きから開いて何も変えずに「下書きのまま閉じる」：残す口を呼ばずに一覧へ移り、サーバーの下書きは 1 件のまま（中身もそのまま）", async ({
  page,
}) => {
  const m = await mockCreate(page, { drafts: [draftRow(D1, FULL)] });
  const posts: string[] = [];
  draftPosts(page, posts);
  await openDraft(page, D1);
  await loaded(page);
  await expect(titleBox(page)).toHaveValue("続きの題名");
  await closeKeep(page).click();
  await expectArrived(page, /\/tickets$/);
  await expect(
    page.getByRole("table", { name: "チケットの一覧" }).or(page.getByText("まだチケットはありません")),
  ).toBeVisible();
  expect(posts, "一覧が出た後も残す口は 0 本（頼みの知らせで数える）").toEqual([]);
  await expect.poll(() => m.drafts.map((d) => (d.body as { title?: string }).title)).toEqual(["続きの題名"]);
});
