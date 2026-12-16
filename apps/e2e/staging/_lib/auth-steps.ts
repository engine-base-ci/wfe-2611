// 統合テスト（staging）の入り方の 1 か所（K-456 が置き、K-1551 が 1 か所に寄せた）：メールの n 通目を Resend の記録から読む・付けるまで進めない（K-321）の
//   2 段階を画面で付ける・メールのリンクで入る・2 段階を付けた人がログインの画面で入る。どの段の統合テストもここを読む（写さない・R-079）。
//   handover-steps.ts（K-418）は名前を残すためにここを読み直して出す。enter-steps.ts（K-1151）の throughTwoFactor もここを読む。
//   totpOf の式は enter-steps.ts・handover-steps.ts にも残る：前からの形の試験（K1151-FM-009・K1152・K418-FM-009）がそのファイルの中で式を照らすため（寄せるのは形の試験を直す葉）。
//   画面の名前は本線の画面のコードから（K-1551：付けるまで進めないの画面 apps/web/features/F1/security/views.tsx の SecurityForced・
//   ログインの画面 apps/web/features/F1/login/views.tsx・6 けたの箱 code-boxes.tsx）。形の試験 K1551-FM-005 が字の在りかを照らす。
//   環境の値は読まない（住所と鍵は site.ts と resend.ts だけが読む）。鍵の字と 6 けたはどこにも書き出さない。確かめは試験に書く
import { createHmac } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { countTo, latestTo, readMail, type MailRecord } from "./resend";
import { h1, pathOf, type Person } from "./steps";

/** 付けるまで進めないの画面（apps/web/lib/mfa-gate.ts の MFA_SETUP_PATH） */
export const MFA_SETUP = "/mfa-setup";
/** 口が 403・MFA_REQUIRED を返してから画面が移るまでの上限（staging の最初の 1 回は口の起き上がりが遅い） */
const MOVE_MS = 30_000;
/** 6 けたは 30 秒ごとに変わる。使った番号の次が来るまでの上限（30 秒＋余裕） */
const NEXT_STEP_MS = 35_000;

/** その宛先に n 通目が記録に出るまで待ち（一覧は 2 秒おき・K-65 の決め）、新しいほうの 1 通を読む */
export async function nthMailTo(to: string, n: number): Promise<MailRecord> {
  await expect
    .poll(() => countTo(to), {
      message: `その宛先への ${n} 通目が Resend の記録に出る`,
      timeout: 90_000,
      intervals: [2_000],
    })
    .toBeGreaterThanOrEqual(n);
  const hit = await latestTo(to);
  if (!hit) throw new Error("Resend の記録にその宛先の 1 通が無い");
  return readMail(hit.id);
}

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

/** 30 秒の番号（RFC 6238 の T） */
export const stepOf = (at = Date.now()): number => Math.floor(at / 30_000);
/** 鍵ごとに、この回で最後に打った 30 秒の番号（鍵そのものは外に出さない・この作業の子の中だけ） */
const usedStep = new Map<string, number>();

/** まだ打っていない 30 秒の 6 けた。口は同じか前の番号の 6 けたを使い回しとして断る（packages/auth の claimStep・K-322）ので、
 *  この鍵で前に打った番号と同じ 30 秒の間は、次の番号に替わるのを待つ（時計が進むのを待つ。固定の待ちは置かない）。打つ番号を覚えて 6 けたを返す */
export async function freshTotp(secret: string): Promise<string> {
  const last = usedStep.get(secret);
  if (last !== undefined)
    await expect
      .poll(() => stepOf() > last, {
        message: "前に打った 6 けたの次の 30 秒に替わる",
        timeout: NEXT_STEP_MS,
        intervals: [1_000],
      })
      .toBe(true);
  const now = Date.now();
  usedStep.set(secret, stepOf(now));
  return totpOf(secret, now);
}

/** 付けるまで進めないの画面（/mfa-setup）に止められるのを上限つきで待ち、認証アプリ（2 段階認証）を画面で付けてから先へ進む
 *  （staging は DB で入り方を足せない）。画面はいったん中の道（/tickets など）に移ってから、口の 403・MFA_REQUIRED を受けて遅れて /mfa-setup へ移る
 *  （apps/web/lib/mfa-gate.ts）ので、道を 1 回見て決めない。止められなければ赤（付けずに先へ進まない・素通りで緑にしない）。付けた鍵の字を返す */
export async function throughTwoFactor(page: Page, p: Person): Promise<string> {
  await expect
    .poll(() => pathOf(page), { message: "付けるまで進めないの画面に止められる", timeout: MOVE_MS })
    .toBe(MFA_SETUP);
  await expect(h1(page, "入り方を 1 つ足してください"), "付けるまで進めないの画面が読み終わっている").toBeVisible();
  await page.locator(".k-auth-choice", { hasText: "2 段階認証を付ける" }).click();
  const check = page.getByRole("dialog", { name: "本人か確かめます", exact: true });
  await check.getByLabel("パスワード", { exact: true }).fill(p.password);
  await check.getByRole("button", { name: "確かめる", exact: true }).click();
  const totp = page.getByRole("dialog", { name: "2 段階認証を付ける", exact: true });
  const secret = (await totp.locator(".k-auth-secret").innerText()).trim();
  await totp.getByLabel("確認のコード 1 けた目", { exact: true }).click();
  await page.keyboard.type(await freshTotp(secret));
  await page
    .getByRole("dialog", { name: "バックアップコード", exact: true })
    .getByRole("button", { name: "保存したので閉じる", exact: true })
    .click();
  await expect
    .poll(() => pathOf(page), { message: "付けるまで進めないの画面を離れる", timeout: MOVE_MS })
    .not.toBe(MFA_SETUP);
  return secret;
}

/** 確かめのリンクの画面で見出し「登録できました」を待つ上限（expect の既定 20 秒と同じ。locator.waitFor の既定は上限が無い） */
const HEADING_MS = 20_000;
/** 確かめのリンクの画面の見出しに出してよい字の長さ（verify-link.tsx の見出しはどれも 20 字に届かない。長い字は途中で切る） */
const HEADING_MAX = 40;
/** 見出しの字を記録に出せる形にする：住所と、長い英数字の並び（印・鍵）を伏せ、長さを切る */
const safeHeading = (s: string): string =>
  s
    .replace(/https?:\/\/\S+/g, "［住所］")
    .replace(/[A-Za-z0-9_-]{20,}/g, "［印］")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, HEADING_MAX);
/** いま出ている h1 の字（伏せた形）を「／」でつなぐ。無ければ「（h1 が無い）」 */
async function shownHeadings(page: Page): Promise<string> {
  const all = (await page.locator("h1").allInnerTexts()).map(safeHeading).filter((t) => t !== "");
  return all.length > 0 ? all.join("／") : "（h1 が無い）";
}
/** 確かめのリンクの画面で h1「登録できました」を上限 HEADING_MS で待つ。出なければ、出ていた見出しの字だけ（リンクや印は出さない）を
 *  落ちた文に入れて投げる（K-1571：staging の回 49721846176 の K456-STG-01 は、どの見出しだったかが記録に残らなかった。
 *  見出しは「登録できました」のほか「少し待ってください」〔429〕・「リンクの期限が切れました」など・verify-link.tsx） */
export async function signedUpOrSay(page: Page): Promise<void> {
  const ok = await h1(page, "登録できました")
    .waitFor({ state: "visible", timeout: HEADING_MS })
    .then(
      () => true,
      () => false,
    );
  if (!ok)
    throw new Error(
      `確かめのリンクの画面に見出し「登録できました」が出ない（出ていた見出し：${await shownHeadings(page)}）`,
    );
}

/** メールのリンクを開く（200）→「登録できました」→「続ける」→ 2 段階を付ける → 使い始めの画面（/tickets）。付けた鍵の字を返す
 *  （呼ぶ側の名前と引数は前のまま・K-1553〜K-1558 が読む） */
export async function enterWithTwoFactor(page: Page, link: string, p: Person): Promise<string> {
  expect((await page.goto(link))?.status(), "リンクの先が開ける").toBe(200);
  await signedUpOrSay(page);
  await page.getByRole("button", { name: "続ける", exact: true }).click();
  await expect.poll(() => pathOf(page), { message: "続けた先へ移る", timeout: MOVE_MS }).not.toBe("/verify-email");
  const secret = await throughTwoFactor(page, p);
  await expect.poll(() => pathOf(page), "使い始めの画面（チケットの画面）へ入る").toBe("/tickets");
  return secret;
}

/** 2 段階を付けた人が、ログインの画面（/login）でメールとパスワード →「次へ」→「確認のコード」で 6 けた（6 つそろうと自分で進む）。
 *  ログインの画面を離れる（か、同意し直しの段 ?step=terms に止まる）まで待つ。前の「ログイン」のボタンは今の画面に無い（K-1551） */
export async function loginWithTwoFactor(page: Page, p: Person, secret: string): Promise<void> {
  await page.goto("/login");
  await page.getByLabel("メールアドレス", { exact: true }).fill(p.email);
  await page.getByLabel("パスワード", { exact: true }).fill(p.password);
  await page.getByRole("button", { name: "次へ", exact: true }).click();
  await expect(h1(page, "確認のコード"), "2 段階を付けた人は 6 けたを聞かれる").toBeVisible({ timeout: MOVE_MS });
  await page.getByLabel("確認のコード 1 けた目", { exact: true }).click();
  await page.keyboard.type(await freshTotp(secret));
  await expect
    .poll(() => `${pathOf(page)}${new URL(page.url()).searchParams.get("step") === "terms" ? "?step=terms" : ""}`, {
      message: "ログインの画面を離れる",
      timeout: MOVE_MS,
    })
    .not.toBe("/login");
}
