// 統合テスト（staging）の段 5 の画面の 1 歩（K-456）：区画を書き直す（K-447）・テスト仕様を足す（K-450）・複製（K-446）・親（K-443）・期限（K-444）・
//   つながり（K-452）・版を戻す（K-449）と、口を読み直す道具。操作と選び方は中間テスト（apps/web/tests/skeleton の k454・k455 と _lib/f4-flow.ts）と同じ
//   （写しを置いた訳は steps.ts と同じ：あちらは DB・手元の受け箱・送り元の付け替えを前提にする。staging では DB を読まない・PM の決め 2）。
//   環境の値は読まない（住所と鍵は site.ts と resend.ts だけが読む）。ここは進むための 1 歩だけを持ち、行の期待結果の確かめは試験に書く。
//   画面の名前は K-442〜K-452 の md と、その画面の試験（apps/web/tests/k/k4NN-*.spec.ts）から（実装から書かない）。staging の最初の回で違えば、ここを直す
import { expect, type Locator, type Page, type Response } from "@playwright/test";
import { h1, readAs } from "./steps";

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const apiPath = (url: string): string => new URL(url).pathname;
const answered = (page: Page, method: string, re: RegExp): Promise<Response> =>
  page.waitForResponse((r) => r.request().method() === method && re.test(apiPath(r.url())));
const UPDATE_RE = /^\/api\/v1\/tickets\/[^/]+$/;
const SECTION_RE = /^\/api\/v1\/tickets\/[^/]+\/sections\/[^/]+$/;
const SPEC_RE = /^\/api\/v1\/tickets\/[^/]+\/test-specs$/;
const RESTORE_RE = /^\/api\/v1\/tickets\/[^/]+\/versions\/\d+\/restore$/;
const LINK_RE = /^\/api\/v1\/tickets\/[^/]+\/links$/;
const CREATE_RE = /^\/api\/v1\/tickets$/;

export const jstDay = (days = 0): string => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
export const openTicket = async (page: Page, id: string, title: string): Promise<void> => {
  expect((await page.goto(`/tickets/${id}`))?.status()).toBe(200);
  await expect(h1(page, title)).toBeVisible();
};
const idOf = (page: Page): string => new URL(page.url()).pathname.split("/").pop()!;

// ---------------------------------------------------------------- 口を読み直す（同じブラウザから・GET だけ）
interface SectionRead {
  key: string;
  version: number;
  body?: { text?: string };
}
/** 口の読み直し：区画の今の版と本文 */
export async function sectionOf(page: Page, ticketId: string, key: string): Promise<{ version: number; text: string }> {
  const r = await readAs(page, `/tickets/${ticketId}`);
  const secs = ((r.data as { sections?: SectionRead[] } | null)?.sections ?? []) as SectionRead[];
  const s = secs.find((x) => x.key === key);
  if (!s) throw new Error(`口の読み直しに区画 ${key} が無い（口は ${r.status}）`);
  return { version: s.version, text: s.body?.text ?? "" };
}
/** 口の読み直し：テスト仕様の題名（古い順） */
export async function specTitles(page: Page, ticketId: string): Promise<string[]> {
  const r = await readAs(page, `/tickets/${ticketId}/test-specs`);
  expect(r.status, "テスト仕様の読み直し").toBe(200);
  return ((r.data as { title: string }[] | null) ?? []).map((x) => x.title);
}
/** 口の読み直し：つながりの種類の並び */
export async function linkKinds(page: Page, ticketId: string): Promise<string[]> {
  const r = await readAs(page, `/tickets/${ticketId}/links`);
  expect(r.status, "つながりの読み直し").toBe(200);
  return ((r.data as { kind: string }[] | null) ?? []).map((x) => x.kind);
}

// ---------------------------------------------------------------- 本文の区画（K-447）
const readSection = (page: Page, label: string): Locator => page.locator(`section.k-section[aria-label="${label}"]`);
export const sectionView = readSection;
const frameOf = (page: Page, label: string): Locator => page.getByRole("group", { name: `${label}を書いている`, exact: true });
/** チェックリストの区画を書く形にして項目を 1 つ足し、書き終える。口 updateTicketSection の答えの番号を返す（existing は今の項目の数） */
export async function appendAndFinish(page: Page, label: string, item: string, existing: number): Promise<number> {
  await readSection(page, label).getByRole("button", { name: `${label}を書く`, exact: true }).click();
  const frame = frameOf(page, label);
  await expect(frame).toBeVisible();
  await frame.getByRole("button", { name: "＋ 項目を足す", exact: true }).click();
  await frame.getByRole("textbox", { name: `${existing + 1} 件目`, exact: true }).fill(item);
  const res = answered(page, "PATCH", SECTION_RE);
  await frame.getByRole("button", { name: "書き終える", exact: true }).click();
  const status = (await res).status();
  await expect(frame).toHaveCount(0);
  return status;
}
/** 項目の数（「- 」の行） */
export const itemCount = (text: string): number => text.split("\n").filter((l) => l.trim() !== "").length;

// ---------------------------------------------------------------- テスト仕様（K-450）
const specBlock = (page: Page): Locator => page.getByRole("region", { name: /テスト仕様/ });
export const specCaption = (page: Page): Locator => specBlock(page).getByRole("table").locator("caption");
/** 区画を画面に入れる（見えたとき 1 回だけ読む）。表の見出しが出るまで待つ */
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
  const res = answered(page, "POST", SPEC_RE);
  await d.getByRole("button", { name: "足す", exact: true }).click();
  const status = (await res).status();
  await expect(d).toHaveCount(0);
  return status;
}

// ---------------------------------------------------------------- 複製（K-446）
/** 開いている詳細の「複製」→ 小窓で題名を直す → 複製して開く。口（作る口）の答えの番号と、移った先の id を返す */
export async function duplicateOnDetail(page: Page, title: string): Promise<{ status: number; id: string }> {
  await page.getByRole("button", { name: "複製", exact: true }).click();
  const d = page.getByRole("dialog", { name: "複製する", exact: true });
  await expect(d).toBeVisible();
  await d.getByRole("textbox", { name: "題名", exact: true }).fill(title);
  const made = answered(page, "POST", CREATE_RE);
  await d.getByRole("button", { name: "複製して開く", exact: true }).click();
  const status = (await made).status();
  await expect(h1(page, title)).toBeVisible();
  return { status, id: idOf(page) };
}

// ---------------------------------------------------------------- 親・期限（K-443・K-444）
const PARENT_ENTRY = "親チケットを決める";
export const parentRow = (page: Page): Locator =>
  page
    .locator('aside[aria-label="チケットのパネル"] .k-detail-field')
    .filter({ has: page.locator("dt", { hasText: /^親$/ }) });
export const dueRow = (page: Page): Locator =>
  page
    .locator('aside[aria-label="チケットのパネル"] .k-detail-field')
    .filter({ has: page.locator("dt", { hasText: /^期限$/ }) });
/** 詳細：パネルの「親チケットを決める」→ 探して選び「親にする」。口 updateTicket の答えの番号を返す */
export async function setParentOnDetail(page: Page, search: string, title: string): Promise<number> {
  await parentRow(page).getByRole("button", { name: PARENT_ENTRY, exact: true }).click();
  const d = page.getByRole("dialog", { name: PARENT_ENTRY, exact: true });
  await expect(d).toBeVisible();
  await d.getByRole("textbox", { name: "番号か題名で探す", exact: true }).fill(search);
  await d.getByRole("radio", { name: new RegExp(esc(title)) }).click();
  const res = answered(page, "PATCH", UPDATE_RE);
  await d.getByRole("button", { name: "親にする", exact: true }).click();
  return (await res).status();
}
/** 親の小窓を開いて探し、候補に title が出るかを数える（「親にする」は押さない）。数と、小窓（閉じる前）を返す */
export async function parentCandidates(page: Page, search: string, title: string): Promise<{ dialog: Locator; hits: Locator }> {
  await parentRow(page).getByRole("button", { name: PARENT_ENTRY, exact: true }).click();
  const d = page.getByRole("dialog", { name: PARENT_ENTRY, exact: true });
  await expect(d).toBeVisible();
  await d.getByRole("textbox", { name: "番号か題名で探す", exact: true }).fill(search);
  return { dialog: d, hits: d.getByRole("radio", { name: new RegExp(esc(title)) }) };
}
/** 詳細：「期限を変える」→ すぐ決める（quick）→ 理由 →「〜にする」。口 updateTicket の答えの番号を返す */
export async function changeDueOnDetail(page: Page, quick: string, reason: string): Promise<number> {
  await page.getByRole("button", { name: "期限を変える", exact: true }).click();
  const d = page.getByRole("dialog", { name: "期限を変える", exact: true });
  await expect(d).toBeVisible();
  await d.getByRole("button", { name: new RegExp(`^${esc(quick)}`) }).click();
  await d.getByRole("textbox", { name: "理由", exact: true }).fill(reason);
  const res = answered(page, "PATCH", UPDATE_RE);
  await d.getByRole("button", { name: /にする$/ }).click();
  return (await res).status();
}

// ---------------------------------------------------------------- つながり・子（K-452）
export const linkCard = (page: Page): Locator => page.getByRole("region", { name: "子チケット・つながり" });
/** カードを画面に入れる（見えたとき 1 回読む）。見出しが出るまで待つ */
export async function showLinks(page: Page): Promise<void> {
  await expect(linkCard(page)).toBeVisible();
  await linkCard(page).scrollIntoViewIfNeeded();
  await expect(linkCard(page).getByRole("heading", { level: 3, name: /^つながり \d+$/ })).toBeVisible();
}
export const linkRow = (page: Page, text: string): Locator => linkCard(page).getByRole("listitem").filter({ hasText: text });
/** 「つながりを足す」→ 種類 → 探して題名で選ぶ（「つなぐ」は押さない）。小窓を返す */
export async function openLinkDialog(page: Page, kind: "関連" | "派生元", search: string, title: string): Promise<Locator> {
  await linkCard(page).getByRole("button", { name: "つながりを足す", exact: true }).click();
  const d = page.getByRole("dialog", { name: "つながりを足す", exact: true });
  await expect(d).toBeVisible();
  await d.getByRole("radio", { name: new RegExp(`^${kind}`) }).check();
  await d.getByLabel("チケットを探す", { exact: true }).fill(search);
  await d.getByRole("list", { name: "候補" }).getByRole("button").filter({ hasText: title }).click();
  return d;
}
/** 小窓の「つなぐ」。口の答えの番号を返す */
export async function submitLink(page: Page, d: Locator): Promise<number> {
  const res = answered(page, "POST", LINK_RE);
  await d.getByRole("button", { name: "つなぐ", exact: true }).click();
  return (await res).status();
}
/** つながりを足す小窓を開いて探し、候補の一覧（ボタン）を返す（「つなぐ」は押さない） */
export async function linkCandidates(page: Page, search: string): Promise<{ dialog: Locator; items: Locator }> {
  await linkCard(page).getByRole("button", { name: "つながりを足す", exact: true }).click();
  const d = page.getByRole("dialog", { name: "つながりを足す", exact: true });
  await expect(d).toBeVisible();
  await d.getByLabel("チケットを探す", { exact: true }).fill(search);
  return { dialog: d, items: d.getByRole("list", { name: "候補" }).getByRole("button") };
}

// ---------------------------------------------------------------- 版と差分（K-449）
/** 版と差分を開き、区画 label の版 n を選んで「版 n に戻す」→ 確かめ → 戻す。口の答えの番号を返し、小窓を閉じる */
export async function restoreSection(page: Page, label: string, n: number): Promise<number> {
  await page
    .getByRole("toolbar", { name: "本文の道具", exact: true })
    .getByRole("button", { name: "版と差分", exact: true })
    .click();
  const d = page.getByRole("dialog").filter({ has: page.getByRole("heading", { name: "版と差分", exact: true }) });
  await expect(d).toBeVisible();
  await d
    .getByRole("complementary", { name: "版の一覧", exact: true })
    .getByRole("button", { name: new RegExp(`^${esc(label)} ・ 版 ${n}（?`) })
    .click();
  await d.getByRole("button", { name: `版 ${n} に戻す`, exact: true }).click();
  const c = page.getByRole("alertdialog");
  await expect(c).toBeVisible();
  const res = answered(page, "POST", RESTORE_RE);
  await c.getByRole("button", { name: `版 ${n} に戻す`, exact: true }).click();
  const status = (await res).status();
  await expect(c).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(d).toHaveCount(0);
  return status;
}
