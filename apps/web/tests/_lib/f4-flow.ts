// 段 5（F4 チケットを作って中身を決める）の中間テストの道具（K-454 が持ち込む・K-455 も読む）：作る面を画面で通す・複製を画面で通す・本文の区画を書き直す・
//   テスト仕様を足す・版を戻す・業務の型を選ぶ・親を決める・期限を変える・つながりを足す／外す の 1 歩と、DB を読む・準備の行を DB に直に入れる道具。
//   口は網の手前で差し替えない（page.route で答えを作らない）。人は newcomer.ts（画面とメール）、チケットは prep.ts の ticketOf（口の道）。
//   探したが無かった：目録（03_architecture/catalog.json）と apps/web/tests/_lib に、段 5 の画面（複製・区画の書き直し・テスト仕様・版・業務の型・親・期限・つながり）を
//   実ブラウザで押す道具は無い。似たもの：apps/web/tests/k の *-mock.ts は口を網の手前で差し替える単体の道具（本物の口に使えない）・skeleton/m2-bridge-ticket.spec.ts の
//   createTicket（その試験の中だけ）。prep.ts・api.ts・newcomer.ts・f5-flow.ts は読むだけで変えない（変えると範囲の台本が読んでいる試験を全部選ぶ・K-64 の申し送り）。
//   画面の名前は K-442〜K-452 の md と、その画面の試験（apps/web/tests/k/k4NN-*.spec.ts）から（実装から書かない）。
//   準備の行は DB に直に入れる（まだ無い口を準備に使わない・段 3 の決め）。業務の型（skills）は運営の会社の表で会社をまたぐので、
//   試験の間だけ今ある候補を消した扱いにして、終わりに戻す（K-439 の試験と同じ）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page, type Response } from "@playwright/test";
import { admin, uniq } from "./api";
import type { Newcomer } from "./newcomer";
import { asPerson, type TicketSections } from "./prep";

export const jstDay = (days = 0): string => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
export const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** チケットの番号（EG-12）に当たり、その後ろに数字が続く別の番号（EG-123）には当たらない */
export const numRe = (number: string): RegExp => new RegExp(`${esc(number)}(?!\\d)`);
/** 試験ごとに別の目印（題名の中に入れ、探す欄にも入れる。別の試験・別の回のチケットと混ざらない） */
export const tagOf = (what: string): string => `${what}-${uniq()}`;

// ---------------------------------------------------------------- 口の答えを待つ
/** 押した後に DB を読むと、口が書く前に読んでしまう（時間では待たない）。押す前に呼んで、押した後に await する */
export const answered = (page: Page, method: string, re: RegExp): Promise<Response> =>
  page.waitForResponse((r) => r.request().method() === method && re.test(new URL(r.url()).pathname));
export const CREATE_TICKET_RE = /^\/api\/v1\/tickets$/;
export const UPDATE_TICKET_RE = /^\/api\/v1\/tickets\/[^/]+$/;
export const SECTION_RE = /^\/api\/v1\/tickets\/[^/]+\/sections\/[^/]+$/;
export const SPEC_ADD_RE = /^\/api\/v1\/tickets\/[^/]+\/test-specs$/;
export const RESTORE_RE = /^\/api\/v1\/tickets\/[^/]+\/versions\/\d+\/restore$/;
export const LINK_ADD_RE = /^\/api\/v1\/tickets\/[^/]+\/links$/;
export const LINK_REMOVE_RE = /^\/api\/v1\/ticket_links\/[^/]+$/;
export const COMPLETE_RE = /^\/api\/v1\/tickets\/[^/]+\/complete$/;

export const openTicket = async (page: Page, ticketId: string, title: string): Promise<void> => {
  expect((await page.goto(`/tickets/${ticketId}`))?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
};
export const idOfPage = (page: Page): string => new URL(page.url()).pathname.split("/").pop()!;

// ---------------------------------------------------------------- 準備（口の道・DB に直に）
type Row = Record<string, unknown>;
/** 子チケットを口で 1 枚作る（親を付ける・担当は本人・期限は 2 日後）。作る画面は K-442 が持つ */
export async function childOf(
  page: Page,
  me: Newcomer,
  parentId: string,
  title: string,
  sections: TicketSections,
): Promise<string> {
  const [s] = await admin<{ s: string }>("select scope_id as s from tickets where id = $1", [parentId]);
  const kinds = await asPerson(page, me.token, "GET", "/ticket_kinds");
  const kind = ((kinds.data as unknown as { id: string; name: string }[] | null) ?? []).find((k) => k.name === "タスク");
  if (!kind) throw new Error(`チケットの種類「タスク」が無い（口は ${kinds.status}）`);
  const r = await asPerson(page, me.token, "POST", "/tickets", {
    scope_id: s!.s,
    kind_id: kind.id,
    title,
    assignee_member_id: me.memberId,
    parent_ticket_id: parentId,
    due_on: jstDay(2),
    sections,
  });
  if (r.status !== 201) throw new Error(`子チケットを作る口が ${r.status}`);
  const id = (r.data?.["id"] ?? (r.data?.["ticket"] as Row | undefined)?.["id"]) as string | undefined;
  if (!id) throw new Error("作った子チケットの id が答えに無い");
  return id;
}
/** 実施事項に済みの行を入れる（K-432 の形：1 つの文字・済みは「- [x] 」）。複製が「チェックは外して写す」ことを見るための元（K-438 の試験と同じ入れ方） */
export async function markTodoChecked(ticketId: string, text: string): Promise<void> {
  await admin("update ticket_sections set body = $2::jsonb where ticket_id = $1 and section_key = 'todo'", [
    ticketId,
    JSON.stringify({ text }),
  ]);
}
export interface SpecSeed {
  check_kind: "machine" | "ai" | "human";
  title: string;
  judge_type?: string;
  params?: Row;
}
/** テスト仕様の行を DB に直に入れる（作る口を準備に使わない） */
export async function seedSpecs(ticketId: string, memberId: string, items: SpecSeed[]): Promise<void> {
  for (const it of items)
    await admin(
      `insert into test_specs (tenant_id, ticket_id, check_kind, title, judge_type, params, created_by, updated_by)
       select t.tenant_id, t.id, $2, $3, $4, $5::jsonb, $6, $6 from tickets t where t.id = $1`,
      [ticketId, it.check_kind, it.title, it.judge_type ?? null, JSON.stringify(it.params ?? {}), memberId],
    );
}
export const setDue = (ticketId: string, day: string): Promise<unknown[]> =>
  admin("update tickets set due_on = $2::date where id = $1", [ticketId, day]);
/** 段を作業中にする（完了の小窓の入口が出る形・K-63。人が作業中にする手は段 7 の物なので準備は DB に直に） */
export const setDoing = (ticketId: string): Promise<unknown[]> =>
  admin(
    "update tickets set stage_id = (select id from ticket_stages where tenant_id = tickets.tenant_id and key = 'doing') where id = $1",
    [ticketId],
  );

// ---------------------------------------------------------------- DB を読む
export const ticketRow = async (id: string) =>
  (
    await admin<{
      number: string;
      title: string;
      parent_ticket_id: string | null;
      due_on: string;
      assignee_member_id: string | null;
      work_type_id: string | null;
      work_type_version: number | null;
      stage: string;
      completed_at: Date | null;
    }>(
      `select t.number, t.title, t.parent_ticket_id, t.due_on::text as due_on, t.assignee_member_id, t.work_type_id, t.work_type_version,
              s.key as stage, t.completed_at
         from tickets t join ticket_stages s on s.id = t.stage_id where t.id = $1`,
      [id],
    )
  )[0]!;
/** 区画の今（版・本文・版の数）。消した区画は読まない */
export const sectionNow = async (ticketId: string, key: string) =>
  (
    await admin<{ version: number; text: string; versions: number }>(
      `select s.version, s.body->>'text' as text,
              (select count(*)::int from ticket_section_versions v where v.section_id = s.id) as versions
         from ticket_sections s where s.ticket_id = $1 and s.section_key = $2 and s.deleted_at is null`,
      [ticketId, key],
    )
  )[0]!;
/** 区画の版 n の本文 */
export const sectionAt = async (ticketId: string, key: string, version: number): Promise<string> =>
  (
    await admin<{ t: string }>(
      `select v.body->>'text' as t from ticket_section_versions v join ticket_sections s on s.id = v.section_id
        where s.ticket_id = $1 and s.section_key = $2 and v.version = $3`,
      [ticketId, key, version],
    )
  )[0]!.t;
export const specsOf = (ticketId: string) =>
  admin<{ id: string; check_kind: string; title: string; judge_type: string | null; version: number; off_reason: string | null }>(
    `select id, check_kind, title, judge_type, version, off_reason from test_specs
      where ticket_id = $1 and deleted_at is null order by created_at, id`,
    [ticketId],
  );
export const linksOf = (ticketId: string) =>
  admin<{ from_ticket_id: string; to_ticket_id: string; kind: string }>(
    `select from_ticket_id, to_ticket_id, kind from ticket_links
      where (from_ticket_id = $1 or to_ticket_id = $1) and deleted_at is null order by created_at, id`,
    [ticketId],
  );
export const childrenOf = (ticketId: string) =>
  admin<{ id: string; title: string; assignee_member_id: string | null }>(
    "select id, title, assignee_member_id from tickets where parent_ticket_id = $1 and deleted_at is null order by created_at, id",
    [ticketId],
  );
/** やり取りの変更の 1 行（古い順・本文） */
export const changeLinesOf = async (ticketId: string): Promise<string[]> =>
  (
    await admin<{ body: string }>(
      "select body from ticket_messages where ticket_id = $1 and kind = 'change' and deleted_at is null order by created_at, id",
      [ticketId],
    )
  ).map((r) => r.body);
/** その人の受け箱の行（inapp）のうち、期限・優先度・親を担当者以外が変えたときの知らせの数（自分で変えたら 0・K-440） */
export const sortNotesOf = async (memberId: string, ticketId: string): Promise<number> =>
  (
    await admin<{ n: number }>(
      `select count(*)::int as n from notifications
        where member_id = $1 and channel_id = 'inapp' and event_kind_id = 'ticket.sort_changed'
          and payload->>'ticket_id' = $2 and deleted_at is null`,
      [memberId, ticketId],
    )
  )[0]!.n;

// ---------------------------------------------------------------- 作る面
/** 期限：日付の欄（前の形）でも、押すと小窓が開くボタン（K-444 の後）でも決める。小窓は「すぐ決める」の名前（来週の月曜など）を選んで「〜にする」 */
export async function decideDue(page: Page, quick: string): Promise<void> {
  const dueBox = page.getByRole("textbox", { name: "期限", exact: true });
  const dueButton = page.getByRole("button", { name: "期限", exact: true });
  await expect(dueBox.or(dueButton)).toBeVisible();
  if (await dueBox.count()) {
    await dueBox.fill(jstDay(3));
    return;
  }
  await dueButton.click();
  const dlg = page.getByRole("dialog", { name: "期限を決める", exact: true });
  await dlg.getByRole("button", { name: new RegExp(`^${esc(quick)}`) }).click();
  await dlg.getByRole("button", { name: /にする$/ }).click();
  await expect(dlg).toHaveCount(0);
}
export interface CreateOpts {
  /** 期限の「すぐ決める」の名前（既定は来週の月曜） */
  due?: string;
  /** 担当者と期限を決めた後・本文を書く前に呼ぶ（親・業務の型を決める） */
  extra?: (page: Page) => Promise<void>;
  purpose?: string;
  done?: string;
  todo?: string;
}
/** 開いている作る面に書いて「作る」を押す。作る口が 201 を答え、詳細へ移るまで待つ。できたチケットの id を返す */
export async function fillAndCreate(page: Page, me: Newcomer, title: string, o: CreateOpts = {}): Promise<string> {
  await expect(page.getByRole("region", { name: "チケットを作る", exact: true })).toBeVisible();
  await page.getByRole("textbox", { name: "題名", exact: true }).fill(title);
  await page.getByRole("combobox", { name: "担当者", exact: true }).click();
  await page.getByRole("option", { name: me.name, exact: true }).click();
  await decideDue(page, o.due ?? "来週の月曜");
  if (o.extra) await o.extra(page);
  await page.getByRole("textbox", { name: "目的", exact: true }).fill(o.purpose ?? "中間テスト 5 の目的");
  await page
    .getByRole("list", { name: "完了の条件", exact: true })
    .getByRole("textbox", { name: "1 件目", exact: true })
    .fill(o.done ?? "中間テスト 5 の完了の条件");
  await page
    .getByRole("list", { name: "実施事項", exact: true })
    .getByRole("textbox", { name: "1 件目", exact: true })
    .fill(o.todo ?? "中間テスト 5 の実施事項");
  const made = answered(page, "POST", CREATE_TICKET_RE);
  await page.getByRole("button", { name: "作る", exact: true }).click();
  expect((await made).status(), "作る口が受ける").toBe(201);
  await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
  return idOfPage(page);
}
/** 左のメニューの「チケットを作る」で作る面を開く */
export async function openCreateFromMenu(page: Page): Promise<void> {
  await page.goto("/tickets");
  await page
    .getByRole("navigation", { name: "メニュー", exact: true })
    .getByRole("button", { name: "チケットを作る", exact: true })
    .click();
  await expect(page.getByRole("region", { name: "チケットを作る", exact: true })).toBeVisible();
}
export async function createOnScreen(page: Page, me: Newcomer, title: string, o: CreateOpts = {}): Promise<string> {
  await openCreateFromMenu(page);
  return fillAndCreate(page, me, title, o);
}

// ---------------------------------------------------------------- 複製（K-446）
export const dupDialog = (page: Page): Locator => page.getByRole("dialog", { name: "複製する", exact: true });
export const dupCheck = (page: Page, name: string): Locator => dupDialog(page).getByRole("checkbox", { name, exact: true });
export interface DupResult {
  status: number;
  id: string;
}
/** 小窓「複製する」が開いている上で、題名を直して（外すチェックを外して）「複製して開く」。口 createTicket の答えと、移った先の id を返す */
export async function submitDuplicate(page: Page, title: string, uncheck: string[] = []): Promise<DupResult> {
  const d = dupDialog(page);
  await d.getByRole("textbox", { name: "題名", exact: true }).fill(title);
  for (const n of uncheck) await dupCheck(page, n).uncheck();
  const made = answered(page, "POST", CREATE_TICKET_RE);
  await d.getByRole("button", { name: "複製して開く", exact: true }).click();
  const status = (await made).status();
  await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
  return { status, id: idOfPage(page) };
}
/** 開いている詳細の「複製」→ 小窓 → 複製して開く */
export async function duplicateOnDetail(page: Page, title: string, uncheck: string[] = []): Promise<DupResult> {
  await page.getByRole("button", { name: "複製", exact: true }).click();
  await expect(dupDialog(page)).toBeVisible();
  return submitDuplicate(page, title, uncheck);
}
/** 開いている作る面の「過去のチケットから複製」→ 元を探して選ぶ →「この元から作る」→ 小窓 → 複製して開く */
export async function duplicateFromCreate(page: Page, search: string, source: RegExp, title: string, uncheck: string[] = []): Promise<DupResult> {
  await page.getByRole("button", { name: "過去のチケットから複製", exact: true }).click();
  const pick = page.getByRole("dialog", { name: "過去のチケットから複製", exact: true });
  await expect(pick).toBeVisible();
  await pick.getByRole("textbox", { name: "番号か題名で探す", exact: true }).fill(search);
  await pick.getByRole("radio", { name: source }).click();
  await pick.getByRole("button", { name: "この元から作る", exact: true }).click();
  await expect(dupDialog(page)).toBeVisible();
  return submitDuplicate(page, title, uncheck);
}

// ---------------------------------------------------------------- 本文の区画を書き直す（K-447）
export const readSection = (page: Page, label: string): Locator => page.locator(`section.k-section[aria-label="${label}"]`);
export const startBtn = (page: Page, label: string): Locator =>
  readSection(page, label).getByRole("button", { name: `${label}を書く`, exact: true });
export const frameOf = (page: Page, label: string): Locator => page.getByRole("group", { name: `${label}を書いている`, exact: true });
export const finishBtn = (page: Page, label: string): Locator =>
  frameOf(page, label).getByRole("button", { name: "書き終える", exact: true });
export const statusOf = (page: Page, label: string): Locator => frameOf(page, label).getByRole("status");
/** 先に直されたときの帯の題：409 の直後は口の文の名前つき「〇〇さんが先に直しました」、開き直した後（名前が分からない）は「ほかの人が先に直しました」（K-447・D-150.13）。どちらも「が先に直しました」で見る */
export const BAND_RE = /が先に直しました/;
export const conflictBand = (page: Page, label: string): Locator =>
  readSection(page, label).getByRole("alert").filter({ hasText: BAND_RE });
/** チェックリストの区画を書く形にして、項目を 1 つ足す（「＋ 項目を足す」→ 最後の欄に書く）。書き終えるまではしない。足した欄の番号（n 件目）を返す */
export async function startAndAppend(page: Page, label: string, item: string, existing: number): Promise<number> {
  await startBtn(page, label).click();
  const frame = frameOf(page, label);
  await expect(frame).toBeVisible();
  await frame.getByRole("button", { name: "＋ 項目を足す", exact: true }).click();
  const n = existing + 1;
  await frame.getByRole("textbox", { name: `${n} 件目`, exact: true }).fill(item);
  return n;
}
/** 書き終える。口 updateTicketSection の答えの番号を返す */
export async function finishSection(page: Page, label: string): Promise<number> {
  const res = answered(page, "PATCH", SECTION_RE);
  await finishBtn(page, label).click();
  return (await res).status();
}
/** 実施事項を書き直して書き終える（項目を 1 つ足す）。口の答えの番号を返す。書き終えたら枠が閉じるまで待つ */
export async function appendAndFinish(page: Page, label: string, item: string, existing: number): Promise<number> {
  await startAndAppend(page, label, item, existing);
  const status = await finishSection(page, label);
  await expect(frameOf(page, label)).toHaveCount(0);
  return status;
}

// ---------------------------------------------------------------- テスト仕様（K-450）
export const specBlock = (page: Page): Locator => page.getByRole("region", { name: /テスト仕様/ });
export const specCaption = (page: Page): Locator => specBlock(page).getByRole("table").locator("caption");
/** 区画を画面に入れる（見えたとき 1 回だけ読む・K-450）。表の見出しが出るまで待つ */
export async function showSpecs(page: Page): Promise<void> {
  await specBlock(page).scrollIntoViewIfNeeded();
  await expect(specCaption(page)).toBeVisible();
}
/** 「＋ 項目を足す」→ 確認すること・種類（③ 人）→ 足す。口 createTestSpec の答えの番号を返す */
export async function addHumanSpec(page: Page, title: string): Promise<number> {
  await specBlock(page).getByRole("button", { name: "＋ 項目を足す", exact: true }).click();
  const d = page.getByRole("dialog", { name: "テスト項目を足す", exact: true });
  await expect(d).toBeVisible();
  await d.getByLabel("確認すること", { exact: true }).fill(title);
  await d.getByRole("combobox", { name: "種類", exact: true }).click();
  await page.getByRole("option", { name: "③ 人", exact: true }).click();
  const res = answered(page, "POST", SPEC_ADD_RE);
  await d.getByRole("button", { name: "足す", exact: true }).click();
  const status = (await res).status();
  await expect(d).toHaveCount(0);
  return status;
}

// ---------------------------------------------------------------- 版と差分（K-449）
export const verButton = (page: Page): Locator =>
  page.getByRole("toolbar", { name: "本文の道具", exact: true }).getByRole("button", { name: "版と差分", exact: true });
export const vdialog = (page: Page): Locator =>
  page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "版と差分", exact: true }) });
export const verItem = (d: Locator, label: string, version: number): Locator =>
  d.getByRole("complementary", { name: "版の一覧", exact: true }).getByRole("button", { name: new RegExp(`^${esc(label)} ・ 版 ${version}（?`) });
export async function openVersions(page: Page): Promise<Locator> {
  await verButton(page).click();
  const d = vdialog(page);
  await expect(d).toBeVisible();
  await expect(d.getByRole("complementary", { name: "版の一覧", exact: true })).toBeVisible();
  return d;
}
/** 版と差分を開き、区画 label の版 n を選んで「版 n に戻す」→ 確かめ → 戻す。口 restoreTicketVersion の答えの番号を返し、小窓を閉じる */
export async function restoreSection(page: Page, label: string, n: number): Promise<number> {
  const d = await openVersions(page);
  await verItem(d, label, n).click();
  await d.getByRole("button", { name: `版 ${n} に戻す`, exact: true }).click();
  const c = page.getByRole("alertdialog");
  await expect(c).toBeVisible();
  const res = answered(page, "POST", RESTORE_RE);
  await c.getByRole("button", { name: `版 ${n} に戻す`, exact: true }).click();
  const status = (await res).status();
  await expect(c).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(vdialog(page)).toHaveCount(0);
  return status;
}

// ---------------------------------------------------------------- 業務の型（K-445・運営の型は会社をまたぐ表）
const OPS = "00000000-0000-4000-8000-000000000001"; // 運営の会社（K-439 の試験と同じ）
const FIELDS = { when: "請求書を作るとき", checks: "金額と宛名", format: "月別の表", cautions: "税込で書く", operations: ["browser"] };
let stash: string[] = [];
const madeTypes: string[] = [];
export interface WorkType {
  id: string;
  name: string;
}
/** 今ある業務の型の候補を消した扱いにする（試験の間だけ。1 回目の呼び出しで退避する） */
async function stashCandidates(): Promise<void> {
  if (stash.length > 0 || madeTypes.length > 0) return;
  stash = (
    await admin<{ id: string }>("select id from skills where tenant_id = $1 and kind_id = 'work_type' and deleted_at is null", [OPS])
  ).map((r) => r.id);
  if (stash.length > 0) await admin("update skills set deleted_at = now() where id = any($1::uuid[])", [stash]);
}
/** 候補を 1 つ置く（運営の会社の全社向け・使っている版 1）。名前は試験ごとに別にする */
export async function addWorkType(name: string): Promise<WorkType> {
  await stashCandidates();
  const key = `k454-${randomUUID().slice(0, 8)}`;
  const [row] = await admin<{ id: string }>(
    `insert into skills (tenant_id, key, name, kind_id, purpose, current_version) values ($1, $2, $3, 'work_type', $4, 1) returning id`,
    [OPS, key, name, `${name}ための型`],
  );
  await admin(
    "insert into skill_versions (skill_id, version, state, fields, package_ref, released_at) values ($1, 1, 'active', $2::jsonb, $3, now())",
    [row!.id, JSON.stringify(FIELDS), `c4://secret-pkg/${key}`],
  );
  madeTypes.push(row!.id);
  return { id: row!.id, name };
}
/** 候補を 0 件にする（今ある物を退避するだけ） */
export const noWorkTypes = (): Promise<void> => stashCandidates();
/** 新しい版を出す（使っている版が 2 になる）。選んだ型の版は変わらないことを見るため */
export async function releaseNext(typeId: string, version: number): Promise<void> {
  await admin(
    "insert into skill_versions (skill_id, version, state, fields, released_at) values ($1, $2, 'active', $3::jsonb, now())",
    [typeId, version, JSON.stringify(FIELDS)],
  );
  await admin("update skills set current_version = $2 where id = $1", [typeId, version]);
}
/** 試験の終わりに戻す：置いた型を消した扱いに・退避した型を戻す */
export async function restoreWorkTypes(): Promise<void> {
  if (madeTypes.length > 0) await admin("update skills set deleted_at = now() where id = any($1::uuid[])", [madeTypes.splice(0)]);
  if (stash.length > 0) await admin("update skills set deleted_at = null where id = any($1::uuid[])", [stash.splice(0)]);
}
export const typeButton = (page: Page): Locator => page.getByRole("button", { name: "業務の型", exact: true });
export const typeDialog = (page: Page): Locator => page.getByRole("dialog", { name: "業務の型を選ぶ", exact: true });
/** 業務の型の入口（作る面・詳細とも同じ名前）→ 小窓で候補 name →「この型にする」。小窓が閉じるまで待つ（口の答えは呼ぶ側が待つ） */
export async function chooseType(page: Page, name: string): Promise<void> {
  await typeButton(page).click();
  const d = typeDialog(page);
  await expect(d).toBeVisible();
  await d.getByRole("radio", { name: new RegExp(esc(name)) }).click();
  await d.getByRole("button", { name: "この型にする", exact: true }).click();
  await expect(d).toHaveCount(0);
}

// ---------------------------------------------------------------- 親・期限・つながり（K-443・K-444・K-452）
export const PARENT_ENTRY = "親チケットを決める";
export const parentDialog = (page: Page): Locator => page.getByRole("dialog", { name: PARENT_ENTRY, exact: true });
/** 詳細の右のパネルの「親」の行 */
export const parentRow = (page: Page): Locator =>
  page
    .locator('aside[aria-label="チケットのパネル"] .k-detail-field')
    .filter({ has: page.locator("dt", { hasText: /^親$/ }) });
/** 詳細の右のパネルの「期限」の行 */
export const dueRow = (page: Page): Locator =>
  page
    .locator('aside[aria-label="チケットのパネル"] .k-detail-field')
    .filter({ has: page.locator("dt", { hasText: /^期限$/ }) });
/** 開いている小窓「親チケットを決める」で、探して title の候補を選ぶ（「親にする」は押さない） */
export async function searchAndPickParent(page: Page, search: string, title: string): Promise<Locator> {
  const d = parentDialog(page);
  await expect(d).toBeVisible();
  await d.getByRole("textbox", { name: "番号か題名で探す", exact: true }).fill(search);
  const item = d.getByRole("radio", { name: new RegExp(esc(title)) });
  await item.click();
  return item;
}
/** 作る面：入口を押し、探して選び「親にする」。札（親：番号 題名）が出るまで待つ */
export async function pickParentOnCreate(page: Page, search: string, title: string): Promise<void> {
  await page.getByRole("button", { name: PARENT_ENTRY, exact: true }).click();
  await searchAndPickParent(page, search, title);
  await parentDialog(page).getByRole("button", { name: "親にする", exact: true }).click();
  await expect(parentDialog(page)).toHaveCount(0);
  await expect(page.locator(".k-f4-par-chip")).toContainText(title);
}
/** 詳細：パネルの入口（または今の親の札）を押し、探して選び「親にする」。口 updateTicket の答えの番号を返す */
export async function setParentOnDetail(page: Page, entry: Locator, search: string, title: string): Promise<number> {
  await entry.click();
  await searchAndPickParent(page, search, title);
  const res = answered(page, "PATCH", UPDATE_TICKET_RE);
  await parentDialog(page).getByRole("button", { name: "親にする", exact: true }).click();
  return (await res).status();
}
export const dueDialog = (page: Page): Locator => page.getByRole("dialog", { name: "期限を変える", exact: true });
/** 詳細：「期限を変える」→ すぐ決める（quick）→ 理由 →「〜にする」。口の答えを返す（小窓は呼ぶ側が見る） */
export async function changeDueOnDetail(page: Page, quick: string, reason: string): Promise<Response> {
  await page.getByRole("button", { name: "期限を変える", exact: true }).click();
  const d = dueDialog(page);
  await expect(d).toBeVisible();
  await d.getByRole("button", { name: new RegExp(`^${esc(quick)}`) }).click();
  await d.getByRole("textbox", { name: "理由", exact: true }).fill(reason);
  const res = answered(page, "PATCH", UPDATE_TICKET_RE);
  await d.getByRole("button", { name: /にする$/ }).click();
  return res;
}
export const linkCard = (page: Page): Locator => page.getByRole("region", { name: "子チケット・つながり", exact: true });
export const linkDialog = (page: Page): Locator => page.getByRole("dialog", { name: "つながりを足す", exact: true });
/** 詳細のカードを画面に入れる（見えたとき 1 回読む・K-452）。見出しが出るまで待つ */
export async function showLinks(page: Page): Promise<void> {
  await expect(linkCard(page)).toBeVisible();
  await linkCard(page).scrollIntoViewIfNeeded();
  await expect(linkCard(page).getByRole("heading", { level: 3, name: /^つながり \d+$/ })).toBeVisible();
}
export const linkRow = (page: Page, text: string | RegExp): Locator =>
  linkCard(page).getByRole("listitem").filter({ hasText: text });
export const unlinkButton = (page: Page, number: string): Locator =>
  linkCard(page).getByRole("button", { name: `${number} とのつながりを外す`, exact: true });
/** 「つながりを足す」→ 種類 → 探して選ぶ（「つなぐ」は押さない）。小窓を返す */
export async function openLinkDialog(page: Page, kind: "関連" | "派生元", search: string, number: string): Promise<Locator> {
  await linkCard(page).getByRole("button", { name: "つながりを足す", exact: true }).click();
  const d = linkDialog(page);
  await expect(d).toBeVisible();
  await d.getByRole("radio", { name: new RegExp(`^${kind}`) }).check();
  await d.getByLabel("チケットを探す", { exact: true }).fill(search);
  await d.getByRole("list", { name: "候補", exact: true }).getByRole("button").filter({ hasText: numRe(number) }).click();
  return d;
}
/** 小窓の「つなぐ」。口の答えを返す */
export async function submitLink(page: Page, d: Locator): Promise<Response> {
  const res = answered(page, "POST", LINK_ADD_RE);
  await d.getByRole("button", { name: "つなぐ", exact: true }).click();
  return res;
}
