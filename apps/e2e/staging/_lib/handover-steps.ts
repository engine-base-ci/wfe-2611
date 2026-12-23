// 統合テスト（staging）の段 9 の画面の 1 歩（K-418）：メールのリンクで入る（付けるまで進めないの 2 段階を画面で付ける）・人を招く（K-420）・
//   招待のリンクで参加する（K-335）・担当者を選んでチケットを作る・引き継いでもらう（K-411）・承認待ちで受ける（K-412）・配る（K-415）。
//   操作と選び方は中間テスト（apps/web/tests/skeleton の k416・k417 と _lib/f8-flow.ts）と同じ。写しを置いた訳は steps.ts と同じ
//   （あちらは DB・手元の受け箱・送り元の付け替えを前提にする。staging では DB を読まない・PM の決め 2）。
//   環境の値は読まない（住所と鍵は site.ts と resend.ts だけが読む）。ここは進むための 1 歩だけを持ち、行の期待結果の確かめは試験に書く。
//   画面の名前は K-319・K-335・K-411・K-412・K-415・K-420 の仕様の表とモックから（実装から書かない）。staging の最初の回で違えば、ここを直す
//   K-1551（staging の赤の元 A・C・E）：付けるまで進めないの 2 段階と、メールの n 通目は auth-steps.ts の 1 か所を読み、名前はそのままここから出す
//   （K-418・K-716・K-846・K-922・K-999・K-1102 の試験と guest-steps.ts が読む）。役割の欄は共通の選ぶ欄 KSelect なので steps.ts の kPick で選ぶ。
//   作る面の期限は共通の日付の欄・目的と完了の条件は本文の欄（見たまま編集）なので steps.ts の fillDue・writeBody で入れる。
//   totpOf の式はここにも残す：f10-steps.ts が読み、形の試験 K418-FM-009 がこのファイルの中で式を照らすため（寄せるのは形の試験を直す葉）
//   K-1571：押して口の答えを待つのは steps.ts の pressFor（上限つき）。承認待ちの「自分が持つ」は答える口（answerTicketHandover の accept・
//   PATCH /ticket_handovers/:id）を送る（queue-row-group.tsx・K-415）。claim の口（CLAIM_RE）は「人を決める」の小窓で人を選んだ時の口
import { createHmac } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";
import { type MailRecord } from "./resend";
import { fillDue, h1, jst, kPick, pathOf, pressFor, writeBody, type Person } from "./steps";
import { throughTwoFactor } from "./auth-steps";

export { enterWithTwoFactor, nthMailTo, throughTwoFactor } from "./auth-steps";

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---------------------------------------------------------------- メール（Resend の記録）
/** 本文の中の招待のリンク（/invite/<印>）。無ければ null（印は記録に出さない：伏せる台本 scrub.mjs が /invite/ の形で伏せる） */
export function inviteLink(m: Pick<MailRecord, "text" | "html">): string | null {
  const hit = /https?:\/\/[^\s"'<>]+\/invite\/[A-Za-z0-9_-]+/.exec(`${m.text}\n${m.html}`);
  return hit ? hit[0] : null;
}

// ---------------------------------------------------------------- 付けるまで進めない（K-319・K-321）
/** 認証アプリの 6 けた（RFC 6238・SHA-1・30 秒）。鍵は画面に出た字（4 字ずつの空白を除く）。どこにも書き出さない */
export function totpOf(secretBase32: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = secretBase32.replace(/[\s=]/g, "").toUpperCase();
  let bits = "";
  for (const c of clean) bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => Number.parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const off = mac[mac.length - 1]! & 0x0f;
  const num = (mac.readUInt32BE(off) & 0x7fffffff) % 1_000_000;
  return String(num).padStart(6, "0");
}

// ---------------------------------------------------------------- 招く・参加する（K-420・K-335）
export type InviteRole = "メンバー" | "マネージャー";
/** メンバーの画面の「＋ 招く」→ メールを足す → 役割 →「招く」。「〇〇 に招待を送りました」が出るまで待つ */
export async function inviteOnScreen(page: Page, email: string, role: InviteRole): Promise<void> {
  expect((await page.goto("/members"))?.status(), "メンバーの画面が開ける").toBe(200);
  await page.getByRole("button", { name: "＋ 招く", exact: true }).click();
  const d = page.getByRole("dialog", { name: "招く" });
  await d.getByRole("textbox", { name: /^メール/ }).fill(email);
  await d.getByRole("button", { name: "足す", exact: true }).click();
  await kPick(page, d.getByRole("combobox", { name: "役割" }), role);
  await d.getByRole("button", { name: "招く", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: `${email} に招待を送りました` })).toBeVisible();
}
/** 招待のリンクを開き、名前とパスワードで「参加する」→（2 段階を付ける）→ 中の画面へ入る */
export async function joinByInvite(page: Page, link: string, p: Person): Promise<string> {
  expect((await page.goto(link))?.status(), "招待のリンクの先が開ける").toBe(200);
  await page.getByLabel("名前", { exact: true }).fill(p.name);
  await page.getByLabel("パスワード", { exact: true }).fill(p.password);
  await page.getByRole("button", { name: "参加する" }).click();
  await expect.poll(() => pathOf(page), { message: "招待の画面を離れる", timeout: 30_000 }).not.toMatch(/^\/invite\//);
  const secret = await throughTwoFactor(page, p);
  await expect.poll(() => pathOf(page), "中の画面へ入る").toMatch(/^\/(tickets|setup)/);
  return secret;
}

// ---------------------------------------------------------------- チケット・渡す・受ける・配る（K-411・K-412・K-415）
/** 左のメニューの「チケットを作る」から、担当者を選んで作る → 詳細へ。できたチケットの id を返す。
 *  目的と完了の条件は本文の欄に 2 行で書く（前の textbox「目的」「完了の条件」は今の作る面に無い・K-442） */
export async function createTicketFor(page: Page, title: string, assignee: string, purpose: string): Promise<string> {
  await page.goto("/tickets");
  await page
    .getByRole("navigation", { name: "メニュー", exact: true })
    .getByRole("button", { name: "チケットを作る" })
    .click();
  await expect(page.getByRole("region", { name: "チケットを作る" })).toBeVisible();
  await page.getByRole("textbox", { name: "題名", exact: true }).fill(title);
  await kPick(page, page.getByRole("combobox", { name: "担当者", exact: true }), assignee, "text");
  await fillDue(page, jst(3));
  await writeBody(page, [purpose, "先方が受け取った"].join("\n"));
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expect.poll(() => pathOf(page), "作ったら詳細へ移る").toMatch(/^\/tickets\/[0-9a-f-]{36}$/);
  await expect(h1(page, title)).toBeVisible();
  return pathOf(page).split("/").pop()!;
}
export const openTicket = async (page: Page, id: string, title: string): Promise<void> => {
  expect((await page.goto(`/tickets/${id}`))?.status()).toBe(200);
  await expect(h1(page, title)).toBeVisible();
};
export const openQueue = async (page: Page): Promise<void> => {
  expect((await page.goto("/approvals"))?.status()).toBe(200);
  await expect(h1(page, "承認待ち")).toBeVisible();
};
export const bandOf = (page: Page, title: RegExp): Locator =>
  page.locator(".k-detail-bands .k-band").filter({ has: page.locator(".k-band-title", { hasText: title }) });
export const queueRow = (page: Page, title: string): Locator => page.locator("tr.k-hnd-row").filter({ hasText: title });
/** 押して、その口（method・道が re に合う）の答えの番号を返す（上限つき・steps.ts の pressFor） */
async function pressAndAnswer(page: Page, button: Locator, method: string, re: RegExp): Promise<number> {
  return (await pressFor(page, button, method, re)).status();
}
export const CREATE_RE = /^\/api\/v1\/tickets\/[^/]+\/handovers$/;
export const ANSWER_RE = /^\/api\/v1\/ticket_handovers\/[^/]+$/;
/** 「人を決める」の小窓で人を選んだ時の口（claimTicketHandover）。「自分が持つ」の口ではない（K-1571） */
export const CLAIM_RE = /^\/api\/v1\/ticket_handovers\/[^/]+\/claim$/;
/** 担当者 ▾ → 相手を選ぶ小窓で人かグループ（"group" は最初のグループ）を押す（開いている詳細の上で） */
async function pickTarget(page: Page, to: string | "group"): Promise<void> {
  await page.getByRole("button", { name: /^担当者 .+（担当者を変える）$/ }).click();
  const pick = page.getByRole("dialog", { name: "担当者を選ぶ" });
  if (to === "group")
    await pick.getByRole("list", { name: "グループ", exact: true }).getByRole("button").first().click();
  else await pick.getByRole("button", { name: new RegExp(`^${esc(to)}`) }).click();
}
/** 引き継いでもらう（渡す）。渡す口の答えの番号を返す */
export async function passOnScreen(page: Page, to: string, reason: string): Promise<number> {
  await pickTarget(page, to);
  const d = page.getByRole("dialog", { name: "引き継いでもらう" });
  await d.getByRole("textbox", { name: /^理由/ }).fill(reason);
  return pressAndAnswer(page, d.getByRole("button", { name: "引き継いでもらう", exact: true }), "POST", CREATE_RE);
}
/** 配る（人かグループ）。配る口の答えの番号を返す */
export async function distributeOnScreen(page: Page, to: string | "group", reason: string): Promise<number> {
  await pickTarget(page, to);
  const d = page.getByRole("dialog", { name: "配る" });
  await d.getByRole("textbox", { name: /^理由/ }).fill(reason);
  return pressAndAnswer(page, d.getByRole("button", { name: "配る", exact: true }), "POST", CREATE_RE);
}
/** 承認待ちの行の右の主のボタン（受ける・自分が持つ）。どちらも答える口（answerTicketHandover・PATCH /ticket_handovers/:id）に
 *  { decision: "accept" } を送る（受けるは K-412、グループに配られた行の自分が持つは K-415 の queue-row-group.tsx）。口の答えの番号を返す */
export async function answerInQueue(page: Page, title: string, label: "受ける" | "自分が持つ"): Promise<number> {
  const button = queueRow(page, title).getByRole("button", { name: label, exact: true });
  const res = await pressFor(page, button, "PATCH", ANSWER_RE, `「${label}」の答える口（PATCH ticket_handovers）`);
  const sent = res.request().postDataJSON() as { decision?: unknown } | null;
  expect(sent?.decision, `「${label}」は答える口に accept を送る`).toBe("accept");
  return res.status();
}
