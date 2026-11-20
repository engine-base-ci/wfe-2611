// K-455 中間テスト（段 5・M2）：親・優先度・つながりを決める（作る面で期限・優先度・親を決める／詳細で親・つながりを決める）。親（K-443）・作る面の期限（K-444）・つながり／子（K-452）を、
//   本物のブラウザ・本物の DB・本物の口でつなぐ（段 5 の中間テスト 2・D-128.131）。**詳細で期限を変えるのは段 8（K-483・K-484）の物**で、ここは作る面で決める分だけ。
//   中の 1 本 1 本の分岐は単体の試験（口：apps/api/test/features/F4 の ticket-sort・ticket-links・画面：apps/web/tests/k の k443・k444・k452）が持つ。
//   ここは「つないだときにだけ出るもの」を見る：作る面で決めた親・期限・優先度が作った詳細と親の詳細の「子チケット」に出るか・詳細で決める／変える／外すが DB・やり取りの変更の 1 行・
//   読み直した画面にそろうか・親の期限より後の期限の子は親にできず、親の期限が延びると親にできるか・関連は両方のチケットに出て片方で外すと両方から消え、派生元は輪にできないか・
//   「子を足す」が親つきの作る面を開くか・3 段目の下と別の会社のチケットは親・つながりに選べないか。
//   口は網の手前で差し替えない（1 人目だけ届く頭 x-forwarded-for を足す・K-64 と同じ）。準備は DB に直に入れる（まだ無い口を使わない）。PC・AI・メールは使わない。
//   固定の待ちは置かない（押した結果は口の答え・画面の要素・DB の値が変わるのを待つ）。
//   ★前提：CI の web の組の G59 と同じ。★K-387（段 7）の後でないと動かない：詳細の親は updateTicket（K-440）を通る（K-440 が K-387 の表に組を足す）。
//   ★期限の「来週の月曜」は押した日から数えて 1〜7 日後の月曜。日付は固定せず、DB の値が月曜で今日より後・7 日以内かで見る。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { admin, signupViaApi } from "../_lib/api";
import {
  PARENT_ENTRY,
  CREATE_TICKET_RE,
  UPDATE_TICKET_RE,
  answered,
  changeLinesOf,
  childOf,
  childrenOf,
  createOnScreen,
  dueRow,
  esc,
  fillAndCreate,
  jstDay,
  linkCard,
  linkRow,
  linksOf,
  numRe,
  openLinkDialog,
  openTicket,
  parentDialog,
  parentRow,
  pickParentOnCreate,
  searchAndPickParent,
  setDue,
  setParentOnDetail,
  showLinks,
  sortNotesOf,
  submitLink,
  tagOf,
  ticketRow,
  unlinkButton,
} from "../_lib/f4-flow";
import { Mailbox } from "../_lib/mailbox";
import { newcomer, ownIp, type Newcomer } from "../_lib/newcomer";
import { asPerson, ticketOf } from "../_lib/prep";

const box = new Mailbox();
test.beforeAll(() => box.open());
test.afterAll(() => box.close());
test.describe.configure({ timeout: 150_000 });
test.beforeEach(async ({ context }) => {
  await context.clearCookies();
  await ownIp(context, 71);
});

/** 文言（K-443・K-444・K-452 の md・画面の試験・errors.json の正本から。実装から書かない） */
const MSG = {
  needPriorityReason: "優先度を高にする理由を書いてください", // 優先度を高にして理由が空のまま作る（作る面・D-150.20）
  dueAfterParent: "より後です", // 親の期限より後の子を親にしようとした注意（K-443）
  linked: (number: string): string => `${number} とつなぎました`, // つないだ後の小さな知らせ（K-452）
  unlinkAsk: "つながりを外しますか", // 外す確かめ（K-452）
  tooDeep: "3 段目のチケットの下には作れません", // 親の候補の 3 段目の理由（K-443）
  noMatch: "合うチケットがありません。番号か題名の一部で探してください。", // つながりの候補が無いとき（K-452）
  cycle: "E-LNK-003", // 派生元が輪になる（K-441）
  tooLate: "E-TKT-004", // 親の期限より後にできない（K-440）
  notFound: "E-PAGE-001", // 無い・見えない・別の会社（共通）
} as const;
const SECTIONS = {
  purpose: "先方に出す見積のたたき台を作って送る",
  done: "- 先方が見積を受け取った",
  todo: "- 見積を作る\n- 先方に送る",
} as const;
const mmdd = (day: string): string => `${day.slice(5, 7)}/${day.slice(8, 10)}`;
/** 「来週の月曜」の日付が、月曜で・今日より後で・7 日以内か */
function expectNextMonday(day: string): void {
  expect(new Date(`${day}T00:00:00Z`).getUTCDay(), "月曜").toBe(1);
  expect(day > jstDay(0), "今日より後").toBe(true);
  expect(day <= jstDay(7), "7 日以内").toBe(true);
}
interface Counter {
  n: number;
}
/** その詳細の updateTicket（PATCH）の要求の数を数える（口に届いたか・届いていないか） */
function countPatches(page: Page): Counter {
  const c: Counter = { n: 0 };
  page.on("request", (rq) => {
    if (rq.method() === "PATCH" && UPDATE_TICKET_RE.test(new URL(rq.url()).pathname)) c.n += 1;
  });
  return c;
}
/** 作る口（POST /tickets）の要求の数を数える */
function countPosts(page: Page): Counter {
  const c: Counter = { n: 0 };
  page.on("request", (rq) => {
    if (rq.method() === "POST" && CREATE_TICKET_RE.test(new URL(rq.url()).pathname)) c.n += 1;
  });
  return c;
}
/** DB：優先度と理由 */
const priorityOf = async (id: string) =>
  (await admin<{ priority: string; priority_reason: string | null }>("select priority, priority_reason from tickets where id = $1", [id]))[0]!;
/** 親になるチケットを口で作り、期限を遠く（30 日後）にする（子の期限が親より後にならない） */
async function parentTicket(page: Page, me: Newcomer, title: string): Promise<string> {
  const id = await ticketOf(page, me, title, SECTIONS);
  await setDue(id, jstDay(30));
  return id;
}

test("K455-M2-01 作る面：期限の小窓で「来週の月曜」・親の小窓で親を決めて作る → 詳細に親の札と期限・親の詳細の「子チケット」に出る・親の期限は変わらない", async ({
  page,
}) => {
  const me = await newcomer(page, box, "m2-01");
  const tag = tagOf("m2-01");
  const parentTitle = `親になる 中間5 ${tag}`;
  const title = `子を作る 中間5 ${tag}`;
  const p = await parentTicket(page, me, parentTitle);
  const posts = countPosts(page);
  const id = await createOnScreen(page, me, title, {
    due: "来週の月曜",
    extra: async (pg) => {
      await pickParentOnCreate(pg, tag, parentTitle);
      // 優先度を高にして理由なしで作ろうとすると、理由を求められて口へ届かない → 理由を書く
      await pg.getByRole("combobox", { name: "優先度", exact: true }).click();
      await pg.getByRole("option", { name: "高", exact: true }).click();
      await pg.getByRole("button", { name: "作る", exact: true }).click();
      await expect(pg.getByText(MSG.needPriorityReason, { exact: true })).toBeVisible();
      await expect(pg.getByRole("textbox", { name: "高にする理由", exact: true })).toBeVisible();
      expect(posts.n, "理由が無いと作る口へ届かない").toBe(0);
      await pg.getByRole("textbox", { name: "高にする理由", exact: true }).fill("先方の締め切りが早いため");
    },
  });
  const row = await ticketRow(id);
  expect(row.parent_ticket_id, "決めた親が書かれる").toBe(p);
  expectNextMonday(row.due_on);
  expect(row.assignee_member_id).toBe(me.memberId);
  expect(await priorityOf(id), "優先度は高・理由が書かれる").toEqual({ priority: "high", priority_reason: "先方の締め切りが早いため" });
  // 作った詳細：親の札と期限
  await expect(parentRow(page).locator(".k-f4-par-chip")).toContainText(parentTitle);
  await expect(dueRow(page)).toContainText(mmdd(row.due_on));
  // 親の詳細：子チケットに出る（作った直後に読み直して出る）。親の期限は変わらない
  expect(await childrenOf(p)).toHaveLength(1);
  await openTicket(page, p, parentTitle);
  await showLinks(page);
  await expect(linkCard(page).getByRole("heading", { level: 3, name: "子チケット 1", exact: true })).toBeVisible();
  await expect(linkRow(page, title)).toBeVisible();
  expect((await ticketRow(p)).due_on).toBe(jstDay(30));
});

test("K455-M2-02 詳細の親：決める → 変える → 外す が、読み直した画面・DB・やり取りの変更の 1 行にそろう（自分で変えたので知らせは出ない）", async ({
  page,
}) => {
  const me = await newcomer(page, box, "m2-02");
  const tag = tagOf("m2-02");
  const p1Title = `親 A 中間5 ${tag}`;
  const p2Title = `親 B 中間5 ${tag}`;
  const cTitle = `動かす子 中間5 ${tag}`;
  const p1 = await parentTicket(page, me, p1Title);
  const p2 = await parentTicket(page, me, p2Title);
  const c = await ticketOf(page, me, cTitle, SECTIONS);
  await openTicket(page, c, cTitle);
  const chip = parentRow(page).locator(".k-f4-par-chip");
  // 決める
  const entry = parentRow(page).getByRole("button", { name: PARENT_ENTRY, exact: true });
  expect(await setParentOnDetail(page, entry, tag, p1Title), "親を決める口（updateTicket）が受ける").toBe(200);
  await expect(chip).toContainText(p1Title);
  expect((await ticketRow(c)).parent_ticket_id).toBe(p1);
  await expect(parentDialog(page)).toHaveCount(0);
  // 変える
  expect(await setParentOnDetail(page, parentRow(page).getByRole("button", { name: /^親：/ }), tag, p2Title)).toBe(200);
  await expect(chip).toContainText(p2Title);
  expect((await ticketRow(c)).parent_ticket_id).toBe(p2);
  // 外す
  const removed = answered(page, "PATCH", UPDATE_TICKET_RE);
  await parentRow(page).getByRole("button", { name: "親を外す", exact: true }).click();
  expect((await removed).status()).toBe(200);
  await expect(chip).toHaveCount(0);
  await expect(parentRow(page).getByRole("button", { name: PARENT_ENTRY, exact: true })).toBeVisible();
  expect((await ticketRow(c)).parent_ticket_id).toBeNull();
  // 読み直しても同じ・やり取りの変更の行が 1 回ずつ・自分には知らせない
  await openTicket(page, c, cTitle);
  await expect(parentRow(page).locator(".k-f4-par-chip")).toHaveCount(0);
  const lines = await changeLinesOf(c);
  expect(lines).toHaveLength(3);
  expect(lines[0]).toMatch(/親を .+ に決めた/);
  expect(lines[1]).toMatch(/親を .+ → .+ に変えた/);
  expect(lines[2]).toMatch(/親を外した/);
  expect(await sortNotesOf(me.memberId, c), "担当者が自分で変えたら知らせは出ない").toBe(0);
});

test("K455-M2-03 親 × 期限：親の期限より後の期限の子は、詳細の親の小窓で注意が出て「親にする」が押せず口へ届かない → 親の期限が延びると親にできる（やり取りに 1 行）", async ({
  page,
}) => {
  const me = await newcomer(page, box, "m2-03");
  const tag = tagOf("m2-03");
  const pTitle = `期限の親 中間5 ${tag}`;
  const cTitle = `期限の子 中間5 ${tag}`;
  const p = await ticketOf(page, me, pTitle, SECTIONS);
  const c = await ticketOf(page, me, cTitle, SECTIONS);
  await setDue(p, jstDay(0)); // 親の期限を今日に（子の期限は 3 日後）
  const childDue = (await ticketRow(c)).due_on;
  const patches = countPatches(page);
  await openTicket(page, c, cTitle);
  const entry = parentRow(page).getByRole("button", { name: PARENT_ENTRY, exact: true });
  // ① 子の期限が親の期限より後：注意が出て「親にする」は押せない・口へ届かない・親は決まらない
  await entry.click();
  await searchAndPickParent(page, tag, pTitle);
  const d = parentDialog(page);
  await expect(d.locator(".k-callout")).toContainText(MSG.dueAfterParent);
  await expect(d.getByRole("button", { name: "親にする", exact: true })).toBeDisabled();
  expect(patches.n, "押せないので口へ届かない").toBe(0);
  expect((await ticketRow(c)).parent_ticket_id).toBeNull();
  await d.getByRole("button", { name: "やめる", exact: true }).click();
  await expect(parentDialog(page)).toHaveCount(0);
  // ② 親の期限が延びた（30 日後）：同じ小窓で注意が消え、親にできる
  await setDue(p, jstDay(30));
  await openTicket(page, c, cTitle);
  expect(await setParentOnDetail(page, entry, tag, pTitle), "親を決める口（updateTicket）が受ける").toBe(200);
  await expect(parentRow(page).locator(".k-f4-par-chip")).toContainText(pTitle);
  const row = await ticketRow(c);
  expect(row.parent_ticket_id).toBe(p);
  expect(row.due_on, "子の期限は変わらない（期限は段 8 の物）").toBe(childDue);
  expect(await changeLinesOf(c)).toHaveLength(1);
  expect((await changeLinesOf(c))[0]).toMatch(/親を .+ に決めた/);
  expect(await sortNotesOf(me.memberId, c)).toBe(0);
});

test("K455-M2-04 つながり：関連は両方の詳細に出て、片方で外すと両方から消える → 派生元を足すと、逆向きの派生元（輪）は 409 で足せない", async ({
  page,
}) => {
  const me = await newcomer(page, box, "m2-04");
  const tag = tagOf("m2-04");
  const aTitle = `つなぐ元 中間5 ${tag}`;
  const bTitle = `つなぐ先 中間5 ${tag}`;
  const a = await ticketOf(page, me, aTitle, SECTIONS);
  const b = await ticketOf(page, me, bTitle, SECTIONS);
  const na = (await ticketRow(a)).number;
  const nb = (await ticketRow(b)).number;
  // 関連を足す（A の詳細）
  await openTicket(page, a, aTitle);
  await showLinks(page);
  let d = await openLinkDialog(page, "関連", tag, nb);
  const added = await submitLink(page, d);
  expect(added.status(), "つながりを足す口が受ける").toBe(201);
  await expect(page.getByRole("region", { name: "知らせ", exact: true }).getByText(MSG.linked(nb), { exact: true })).toBeVisible();
  await expect(linkRow(page, numRe(nb))).toContainText("関連");
  expect(await linksOf(a)).toHaveLength(1);
  // 相手の詳細にも出る（関連は向きが無い）
  await openTicket(page, b, bTitle);
  await showLinks(page);
  await expect(linkRow(page, numRe(na))).toContainText("関連");
  // 相手の側から外す → 確かめ → 両方から消える
  await unlinkButton(page, na).click();
  const ask = page.getByRole("alertdialog");
  await expect(ask).toContainText(MSG.unlinkAsk);
  const removed = answered(page, "DELETE", /^\/api\/v1\/ticket_links\/[^/]+$/);
  await ask.getByRole("button", { name: "外す", exact: true }).click();
  expect((await removed).status()).toBeLessThan(300);
  await expect(linkRow(page, numRe(na))).toHaveCount(0);
  expect(await linksOf(b), "行は 1 つ・外すと両方から消える").toHaveLength(0);
  await openTicket(page, a, aTitle);
  await showLinks(page);
  await expect(linkRow(page, numRe(nb))).toHaveCount(0);
  // 派生元を足す（A の派生元は B）
  d = await openLinkDialog(page, "派生元", tag, nb);
  expect((await submitLink(page, d)).status()).toBe(201);
  await expect(linkRow(page, numRe(nb))).toContainText("派生元");
  expect(await linksOf(a)).toEqual([{ from_ticket_id: a, to_ticket_id: b, kind: "derived_from" }]);
  // 逆向き（B の派生元を A にする）は輪になるので 409・小窓の赤い箱に口の文・つながりは増えない
  await openTicket(page, b, bTitle);
  await showLinks(page);
  d = await openLinkDialog(page, "派生元", tag, na);
  const loop = await submitLink(page, d);
  expect(loop.status(), "派生元が輪になる").toBe(409);
  const body = (await loop.json()) as { code?: string; message?: string };
  expect(body.code).toBe(MSG.cycle);
  await expect(d.getByRole("alert")).toHaveText(body.message ?? "(口の文が無い)");
  expect(await linksOf(b)).toHaveLength(1);
});

test("K455-M2-05 子を足す：親の詳細の「子を足す」→ 親つきの作る面 → 作ると、子は親の下に入り、親の詳細の「子チケット」に出る", async ({
  page,
}) => {
  const me = await newcomer(page, box, "m2-05");
  const tag = tagOf("m2-05");
  const pTitle = `子を足す親 中間5 ${tag}`;
  const title = `足した子 中間5 ${tag}`;
  const p = await parentTicket(page, me, pTitle);
  await openTicket(page, p, pTitle);
  await showLinks(page);
  await expect(linkCard(page).getByRole("heading", { level: 3, name: "子チケット 0", exact: true })).toBeVisible();
  await linkCard(page).getByRole("button", { name: "子を足す", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/tickets" && u.searchParams.get("new") === "1" && u.searchParams.get("parent") === p);
  await expect(page.locator(".k-f4-par-chip"), "作る面は親の札つきで開く").toContainText(pTitle);
  const id = await fillAndCreate(page, me, title, { due: "来週の月曜" });
  const row = await ticketRow(id);
  expect(row.parent_ticket_id).toBe(p);
  expectNextMonday(row.due_on);
  await expect(parentRow(page).locator(".k-f4-par-chip")).toContainText(pTitle);
  await openTicket(page, p, pTitle);
  await showLinks(page);
  await expect(linkCard(page).getByRole("heading", { level: 3, name: "子チケット 1", exact: true })).toBeVisible();
  await expect(linkRow(page, title)).toBeVisible();
  expect((await childrenOf(p)).map((k) => k.id)).toEqual([id]);
});

test("K455-M2-06 守り：3 段目のチケットは親に選べない・別の会社のチケットは親にもつながりにも出ず、口で直に足そうとしても 404（つながりは増えない）", async ({
  page,
}) => {
  const me = await newcomer(page, box, "m2-06");
  const tag = tagOf("m2-06");
  const pTitle = `1 段目 中間5 ${tag}`;
  const cTitle = `2 段目 中間5 ${tag}`;
  const gTitle = `3 段目 中間5 ${tag}`;
  const tTitle = `親を探す子 中間5 ${tag}`;
  const xTitle = `他社のチケット 中間5 ${tag}`;
  const p = await ticketOf(page, me, pTitle, SECTIONS);
  const c = await childOf(page, me, p, cTitle, SECTIONS);
  const g = await childOf(page, me, c, gTitle, SECTIONS);
  const t = await ticketOf(page, me, tTitle, SECTIONS);
  // 別の会社（同じ名前の目印を題名に持つチケットが 1 枚）
  const x = await signupViaApi(`他社 ${tag}`);
  const xt = await ticketOf(page, { memberId: x.memberId, token: x.token } as Newcomer, xTitle, SECTIONS);
  expect(xt).not.toBe(t);
  await openTicket(page, t, tTitle);
  // 親の小窓：3 段目は押せない（理由つき）・選べる 2 段目までを選ぶと決められる・別の会社のチケットは候補に出ない
  await parentRow(page).getByRole("button", { name: PARENT_ENTRY, exact: true }).click();
  const dlg = parentDialog(page);
  await expect(dlg).toBeVisible();
  await dlg.getByRole("textbox", { name: "番号か題名で探す", exact: true }).fill(tag);
  const deep = dlg.getByRole("radio", { name: new RegExp(esc(gTitle)) });
  await expect(deep).toHaveAttribute("aria-disabled", "true");
  await expect(deep).toContainText(MSG.tooDeep);
  await deep.click({ force: true });
  await expect(deep).toHaveAttribute("aria-checked", "false");
  await expect(dlg.getByRole("button", { name: "親にする", exact: true })).toBeDisabled();
  await expect(dlg.getByRole("radio", { name: new RegExp(esc(xTitle)) }), "別の会社のチケットは候補に出ない").toHaveCount(0);
  await searchAndPickParent(page, tag, cTitle);
  await expect(dlg.getByRole("button", { name: "親にする", exact: true })).toBeEnabled();
  await dlg.getByRole("button", { name: "やめる", exact: true }).click();
  expect((await ticketRow(t)).parent_ticket_id, "やめたので親は決まらない").toBeNull();
  expect((await ticketRow(g)).parent_ticket_id).toBe(c);
  // つながりの小窓：別の会社のチケットは候補に出ない
  await showLinks(page);
  await linkCard(page).getByRole("button", { name: "つながりを足す", exact: true }).click();
  const ld = page.getByRole("dialog", { name: "つながりを足す", exact: true });
  await ld.getByLabel("チケットを探す", { exact: true }).fill(tag);
  const list = ld.getByRole("list", { name: "候補", exact: true }).getByRole("button");
  await expect(list.filter({ hasText: pTitle })).toBeVisible();
  await expect(list.filter({ hasText: xTitle }), "別の会社のチケットは候補に出ない").toHaveCount(0);
  await ld.getByLabel("チケットを探す", { exact: true }).fill(xTitle);
  await expect(ld.getByText(MSG.noMatch, { exact: true })).toBeVisible();
  await ld.getByRole("button", { name: "やめる", exact: true }).click();
  // 口で直に足そうとしても、別の会社のチケットは「無い」答え（存在を漏らさない）
  const direct = await asPerson(page, me.token, "POST", `/tickets/${t}/links`, { other_ticket_id: xt, kind: "related" });
  expect(direct.status).toBe(404);
  expect(direct.code).toBe(MSG.notFound);
  expect(await linksOf(t)).toHaveLength(0);
});
