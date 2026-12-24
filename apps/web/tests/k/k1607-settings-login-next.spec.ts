// K-1607「未ログインで設定の画面を開いたら、ログインへ案内し、入った後は元の画面へ戻す」の画面の試験（実 Chrome）。
//   設定の画面の道の表（ROUTES）の全部の道で：入っていないタブで開く → /login?next=<元の道と問い> に着く（その間に「見る権限がありません」を出さない）
//   → メールとパスワードで入る → 元の道と問いに戻る。2 段階の確かめを挟んでも・はじめの設定を終えていなくても next を失わない。
//   入っていない時の案内と戻りは、設定の画面の置き場の layout.tsx（RequireSession wait="page"）の 1 つの置き方（K1607-UI-900 が表と置き場を突き合わせる）。
//   ログイン・口・DB は本物（網の手前で差し替えない。本人の Bridge にだけ届かせない）。画面で入る人のセッションを Node から使わない
//   （Node の印は signupViaApi・enableTotpViaApi の下ごしらえだけ・tests/screens/credential-e2e.ts の nodeLogin の注）。固定の待ちは使わない。
//   行 ID は 11_tickets/K-1607.md の表と 1 対 1。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { PW, enableTotpViaApi, setupDone, signupViaApi, totp } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { hydrated } from "../_lib/hydrated";
import { ownIp } from "../_lib/newcomer";

const APP = join(dirname(fileURLToPath(import.meta.url)), "../../app");
/** 許可の画面の問い（形の合う印。口には無いので、入った後は「期限が切れた」の形のまま同じ道に留まる） */
const REQUEST = "0193c5a0-0000-7000-8000-000000001607";
/** 設定の画面の道の表（未ログインで開いて、入った後に戻る先）。置き場に page.tsx を足したらここに足す（足し忘れは K1607-UI-900 が赤） */
const ROUTES: readonly string[] = [
  "/settings/company",
  "/settings/template-updates",
  "/settings/credentials",
  "/workspace/ticket-settings",
  "/workspace/ticket-settings?tab=fields",
  "/workspace/ai",
  "/account",
  "/account/ai",
  "/mfa-setup",
  `/oauth/consent?request=${REQUEST}`,
];
/** 入っていない時の案内と戻りを受け持つ置き場（どれも layout.tsx を持つ） */
const GATED_DIRS: readonly string[] = [
  "(work)/settings",
  "(work)/workspace",
  "(work)/account",
  "(app)/settings",
  "(outside)/mfa-setup",
  "(outside)/oauth",
];
/** 見られない人への案内（E-PAGE-002 の頭）。入っていない人には出さない */
const FORBIDDEN = "この画面を見る権限がありません";
const SEEN_KEY = "k1607.forbidden";

/** 入っていないタブで開く：「見る権限がありません」が一度でも描かれたかをこのタブの sessionStorage に残す（移っても消えない） */
async function openSignedOut(page: Page, route: string): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  // 試験ごとに別の届く元（頭 x-forwarded-for だけを足す・答えは作らない）：パスワードで入る口は IP ごと 1 分 10 回（契約の rateLimit）。
  //   このファイルは 1 分のうちに 12 回入るので、1 つの IP のままだと 11 回目から 429 でログインの画面に留まる。上限そのものは口の単体の試験が持つ
  await ownIp(page.context(), 107);
  await page.addInitScript(
    ({ text, key }) => {
      const look = () => {
        if (document.body?.textContent?.includes(text)) window.sessionStorage.setItem(key, "1");
      };
      new MutationObserver(look).observe(document, { childList: true, subtree: true, characterData: true });
    },
    { text: FORBIDDEN, key: SEEN_KEY },
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(route);
  await expectArrived(page, (u) => u.pathname === "/login" && u.searchParams.get("next") === route, {
    message: `${route} → /login?next=${route}`,
  });
  await expect(page.getByLabel("パスワード", { exact: true })).toBeVisible();
  expect(
    await page.evaluate((key) => window.sessionStorage.getItem(key), SEEN_KEY),
    `${route}：入っていない人に「見る権限がありません」を出さない`,
  ).toBeNull();
}

/** ログインの画面で入る（手当てが付いてから押す） */
async function signIn(page: Page, email: string): Promise<void> {
  await hydrated(page);
  await page.getByLabel("メールアドレス", { exact: true }).fill(email);
  await page.getByLabel("パスワード", { exact: true }).fill(PW);
  await page.getByRole("button", { name: "次へ", exact: true }).click();
}

const backTo = (page: Page, route: string) =>
  expectArrived(page, (u) => `${u.pathname}${u.search}` === route, {
    timeout: 30_000,
    message: `入った後は ${route} に戻る`,
  });

test.describe("K-1607 設定の画面の道の表 × 未ログインで開く", () => {
  for (const [i, route] of ROUTES.entries())
    test(`K1607-UI-${String(i + 1).padStart(3, "0")} ${route}：未ログインで開くと /login?next=<元の道> へ（見る権限が無いの案内は出さない）・入ると元の道に戻る`, async ({
      page,
    }) => {
      // 試験ごとに別の人（前の試験の閉じ方でセッションが閉じられた人を使い回さない）
      const u = await signupViaApi("K-1607 の会社");
      await setupDone(u);
      await openSignedOut(page, route);
      await signIn(page, u.email);
      await backTo(page, route);
    });
});

test("K1607-UI-020 2 段階の確かめを挟む：/workspace/ticket-settings?tab=fields を未ログインで開き、パスワードと 6 けたで入ると元の道と問いに戻る", async ({
  page,
}) => {
  const route = "/workspace/ticket-settings?tab=fields";
  const u = await signupViaApi("K-1607 の 2 段階の会社");
  await setupDone(u);
  const tf = await enableTotpViaApi(u.token);
  await openSignedOut(page, route);
  await signIn(page, u.email);
  const digit1 = page.getByRole("textbox", { name: "確認のコード 1 けた目", exact: true });
  await expect(digit1).toBeVisible();
  expect(new URL(page.url()).searchParams.get("next"), "6 けたの段でも next を持ったまま").toBe(route);
  await digit1.focus();
  await page.keyboard.type(totp(tf.secret)); // 6 つそろうと自動で進む（K-316）
  await backTo(page, route);
});

test("K1607-UI-021 はじめの設定を終えていない人：/account を未ログインで開き、入ると /account に戻る（はじめの設定の段へ飛ばさない・(work) は段の門の外）", async ({
  page,
}) => {
  const route = "/account";
  const u = await signupViaApi("K-1607 のはじめの会社");
  await openSignedOut(page, route);
  await signIn(page, u.email);
  await backTo(page, route);
});

test("K1607-UI-900 設定の画面の置き場（GATED_DIRS）は全部 layout.tsx を持ち、置き場の page.tsx の道は道の表（ROUTES）に全部載っている（表にあって頁の無い道も無い）", () => {
  const pages = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? pages(p) : n === "page.tsx" ? [p] : [];
    });
  const routeOf = (file: string): string =>
    "/" +
    file
      .slice(APP.length + 1)
      .split("/")
      .slice(0, -1)
      .filter((s) => !/^\(.*\)$/.test(s))
      .join("/");
  for (const d of GATED_DIRS) expect(existsSync(join(APP, d, "layout.tsx")), `${d}/layout.tsx が無い`).toBe(true);
  const built = GATED_DIRS.flatMap((d) => pages(join(APP, d))).map(routeOf);
  const known = new Set(ROUTES.map((r) => r.replace(/\?.*$/, "")));
  expect(built.length, "読んだ頁の数").toBeGreaterThanOrEqual(9);
  expect(built.filter((r) => !known.has(r)).sort(), "道の表に無い設定の画面").toEqual([]);
  expect([...known].filter((r) => !built.includes(r)).sort(), "表にあって頁の無い道").toEqual([]);
});
