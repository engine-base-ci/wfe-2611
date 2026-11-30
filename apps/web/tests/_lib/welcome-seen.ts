// ようこそ（K-1338）を、試験と通しでは出さない印（PM の決め 2026-11-29）。
//   製品は「見た」の記録を 2 つ持つ（出し方ごとに 1 つ・どちらも期限なし＝ブラウザを閉じれば消える cookie）：
//     k-welcome=shown        … 開いたときの形を見た（ブラウザで新しく開いたときに 1 回）
//     k-welcome-setup=done   … はじめの設定の形で［始める］か［飛ばす］を押した（押すまでは /setup/bridge の最初の画面で出る）
//   ここはその記録と同じ名前・同じ置き場の cookie を、Playwright の設定の use.storageState に渡す保存状態として 1 か所で作る。
//   Playwright Test は設定の use を browser.newContext() で作る端末にも当てるので、手で作った端末にも効く。
//   試験の中で cookie を全部消す所（context.clearCookies()）は clearCookiesKeepWelcome(context) を使い、消した後に印を置き直す。
//   ようこその試験（tests/k/k1338-welcome.spec.ts）は test.use({ storageState: { cookies: [], origins: [] } }) で外して開く
import type { BrowserContext } from "@playwright/test";

export const WELCOME_COOKIE = "k-welcome";
export const WELCOME_SEEN = "shown";
export const WELCOME_SETUP_COOKIE = "k-welcome-setup";
export const WELCOME_SETUP_DONE = "done";

type SeenCookie = {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "Lax";
};
type SeenState = { cookies: SeenCookie[]; origins: never[] };

const MARKS: readonly [string, string][] = [
  [WELCOME_COOKIE, WELCOME_SEEN],
  [WELCOME_SETUP_COOKIE, WELCOME_SETUP_DONE],
];

/** 渡した住所の host ごとに「見た」の cookie を 2 つ置く保存状態。127.0.0.1 と localhost は両方置く（試験は両方の住所で開く） */
export function welcomeSeenState(...urls: (string | undefined)[]): SeenState {
  const hosts = new Set<string>(["127.0.0.1", "localhost"]);
  for (const u of urls) if (u) hosts.add(new URL(u).hostname);
  return {
    cookies: [...hosts].flatMap((domain) =>
      MARKS.map(([name, value]) => ({
        name,
        value,
        domain,
        path: "/",
        expires: -1,
        httpOnly: false,
        secure: false,
        sameSite: "Lax" as const,
      })),
    ),
    origins: [],
  };
}

/** cookie を全部消してから「見た」の印だけを置き直す（前からの試験の beforeEach の clearCookies の代わり） */
export async function clearCookiesKeepWelcome(context: BrowserContext, ...urls: (string | undefined)[]): Promise<void> {
  await context.clearCookies();
  await context.addCookies(welcomeSeenState(...urls).cookies);
}
