// 統合テスト（staging）の段 8 の画面の 1 歩（K-596・K-1554）：メールのリンクで入る・鈴を開く・探す・絞って保存する・期限を変える・消す／元に戻す。
//   操作と選び方は中間テスト（apps/web/tests/skeleton の k591〜k598 と _lib/f7-flow.ts）と同じ。写しを置いた訳は steps.ts と同じ
//   （あちらは DB・手元の受け箱・送り元の付け替えを前提にする。staging では DB を読まない・PM の決め 2）。
//   2 段階の付け方（付けるまで進めない・K-319・K-321）は持たない：リンクを開いてから使い始めの画面までは _lib/auth-steps.ts の enterWithTwoFactor 1 か所（K-1551 が直す）を使う（K-1554）。
//   環境の値は読まない（住所と鍵は site.ts と resend.ts だけが読む）。ここは進むための 1 歩だけを持ち、行の期待結果の確かめは試験に書く。
//   画面の名前は本線の画面のコード（K-1554 の表・scripts/ci/k1554_staging_daily_test.py が本線の画面の字と照らす）。画面を替えたら、ここと表を一緒に直す
import { expect, type Locator, type Page } from "@playwright/test";
import { enterWithTwoFactor } from "./auth-steps";
import { latestTo, readMail, verifyLink } from "./resend";
import { h1, submitSignup, type Person } from "./steps";

const apiPath = (url: string): string => new URL(url).pathname;

// ---------------------------------------------------------------- 登録して入る（K-51・K-319・K-321）
/** 登録の画面 → Resend の記録に出た確認のメール → リンクを開いて入る（auth-steps.ts の enterWithTwoFactor：「続ける」→ 付けるまで進めないの画面に着くのを待って 2 段階を付ける → 使い始めの画面 /tickets）。登録の口の答えの番号を返す */
export async function signUpAndEnter(page: Page, me: Person): Promise<number> {
  const status = await submitSignup(page, me);
  await expect(h1(page, "確認メールを送りました")).toBeVisible();
  const found: { mail: Awaited<ReturnType<typeof latestTo>> } = { mail: null };
  await expect
    .poll(async () => (found.mail ??= await latestTo(me.email)) !== null, {
      message: "確認のメールが Resend の記録に出る",
      timeout: 90_000,
      intervals: [2_000],
    })
    .toBe(true);
  const link = verifyLink(await readMail(found.mail!.id));
  expect(link !== null, "メールの本文に確認のリンクがある").toBe(true);
  await enterWithTwoFactor(page, link!, me);
  return status;
}

// ---------------------------------------------------------------- 押して、その口の答えの番号を返す
export async function pressAndAnswer(page: Page, button: Locator, method: string, re: RegExp): Promise<number> {
  const answered = page.waitForResponse((r) => r.request().method() === method && re.test(apiPath(r.url())));
  await button.click();
  return (await answered).status();
}
export const NOTICE_RE = /^\/api\/v1\/notifications\/[^/]+$/;
export const SEARCH_RE = /^\/api\/v1\/search$/;
export const TICKET_RE = /^\/api\/v1\/tickets\/[^/]+$/;
export const RESTORE_RE = /^\/api\/v1\/tickets\/[^/]+\/restore$/;
export const SAVED_RE = /^\/api\/v1\/saved_views$/;

// ---------------------------------------------------------------- 鈴・探す・絞って保存・期限・消す（K-467・K-471・K-478・K-479・K-484・K-590）
/** 外枠の鈴（名前は「お知らせ」か「お知らせ（N 件）」） */
export const bell = (page: Page): Locator => page.getByRole("button", { name: /^お知らせ/ }).first();
export const noticeBox = (page: Page): Locator => page.getByRole("region", { name: "お知らせ", exact: true });
export async function openBell(page: Page): Promise<Locator> {
  await bell(page).click();
  await expect(noticeBox(page)).toBeVisible();
  return noticeBox(page);
}
/** 探す欄を開いて打つ → 口の答えを待つ。箱を返す */
export async function searchFor(page: Page, q: string): Promise<Locator> {
  await page.getByPlaceholder("チケット・ナレッジ・決定を探す").click();
  const box = page.getByRole("region", { name: "探す", exact: true });
  await expect(box).toBeVisible();
  const answered = page.waitForResponse((r) => r.request().method() === "GET" && SEARCH_RE.test(apiPath(r.url())));
  await page.keyboard.type(q);
  expect((await answered).status(), "探す口が受ける").toBe(200);
  return box;
}
/** 一覧（グループ見え方）で「完了以外」に絞り、保存の小窓で名前を付けて保存する。保存の口の答えの番号を返す */
export async function saveNotDoneView(page: Page, name: string): Promise<number> {
  await page.getByRole("button", { name: "完了以外", exact: true }).click();
  await expect(page.getByRole("button", { name: "完了以外", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "検索条件を保存", exact: true }).click();
  const d = page.getByRole("dialog", { name: "検索条件を保存" });
  await d.getByRole("textbox", { name: "名前", exact: true }).fill(name);
  return pressAndAnswer(page, d.getByRole("button", { name: "保存する", exact: true }), "POST", SAVED_RE);
}
/** 日本の暦の日（YYYY-MM-DD）。at は読んだ時刻（試験の中で 1 回だけ読み、0 時をまたぐ回は前と後の 2 つを渡す・K-1364 の教え） */
export const jstYmd = (at: number, days = 0): string =>
  new Date(at + 9 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);
/** YYYY-MM-DD → 画面の字 MM/DD（features/F7/due/due-dates.ts の label と同じ字の並び） */
export const mmddOf = (ymd: string): string => `${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`;
export interface DueChanged {
  /** 期限の口（PATCH /api/v1/tickets/:id）の答えの番号 */
  status: number;
  /** 小窓の「MM/DD にする」に出ていた MM/DD（押した日） */
  shown: string;
}
/** 詳細の属性の「期限」の日付の欄（K-1455・名前「期限 MM/DD（曜）」）を開き、すぐ決める 1 つ（今日・明日…）を押す →
 *  期限を変える小窓（K-484・role=dialog「期限を変える」）がその日を選んだ形で開く → 理由を書いて「MM/DD にする」を押す。口の答えの番号と押した日を返す */
export async function changeDue(page: Page, pick: string, reason: string): Promise<DueChanged> {
  await page.getByRole("button", { name: /^期限 \d{2}\/\d{2}/ }).click();
  const choose = page.getByRole("dialog", { name: "期限を選ぶ", exact: true });
  await expect(choose).toBeVisible();
  // 名前は字と小さな日付がすき間なしで続く（「明日12/15（月）」）
  await choose.getByRole("button", { name: new RegExp(`^${pick}\\s*\\d{2}/\\d{2}`) }).click();
  await expect(choose, "すぐ決めるを押すと日付の欄は閉じる").toHaveCount(0);
  const d = page.getByRole("dialog", { name: "期限を変える", exact: true });
  await expect(d).toBeVisible();
  await d.getByRole("textbox", { name: "理由" }).fill(reason);
  const submit = d.getByRole("button", { name: /^\d{2}\/\d{2} にする$/ });
  const shown = ((await submit.innerText()).match(/^(\d{2}\/\d{2})/) ?? [])[1] ?? "";
  return { status: await pressAndAnswer(page, submit, "PATCH", TICKET_RE), shown };
}
/** 詳細の「…」→「消す」→ 小窓の「消す」。消す口の答えの番号を返す（子・孫の扱いを選ばなくてよいチケット） */
export async function deleteHere(page: Page): Promise<number> {
  await page.getByRole("button", { name: "ほかの操作" }).click();
  await page.getByRole("menuitem", { name: "消す", exact: true }).click();
  const d = page.getByRole("dialog", { name: "このチケットを消しますか" });
  await expect(d).toBeVisible();
  return pressAndAnswer(page, d.getByRole("button", { name: "消す", exact: true }), "DELETE", TICKET_RE);
}
