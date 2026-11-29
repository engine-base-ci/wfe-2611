// ようこそ（K-1338）を、試験と通しでは出さない印（PM の決め 2026-11-29）。
//   製品はブラウザの cookie「k-welcome=shown」（期限なし＝ブラウザを閉じれば消える）を「見た」の記録にし、在れば出さない。
//   ここはその記録と同じ名前・同じ置き場の cookie を、Playwright の設定の use.storageState に渡す保存状態として 1 か所で作る。
//   Playwright Test は設定の use を browser.newContext() で作る端末にも当てるので、手で作った端末にも効く。
//   ようこその試験（tests/k/k1338-welcome.spec.ts）は test.use({ storageState: { cookies: [], origins: [] } }) で外して開く
export const WELCOME_COOKIE = "k-welcome";
export const WELCOME_SEEN = "shown";

type SeenState = {
  cookies: { name: string; value: string; domain: string; path: string; expires: number; httpOnly: boolean; secure: boolean; sameSite: "Lax" }[];
  origins: never[];
};

/** 渡した住所の host ごとに「見た」の cookie を置く保存状態。127.0.0.1 と localhost は両方置く（試験は両方の住所で開く） */
export function welcomeSeenState(...urls: (string | undefined)[]): SeenState {
  const hosts = new Set<string>(["127.0.0.1", "localhost"]);
  for (const u of urls) if (u) hosts.add(new URL(u).hostname);
  return {
    cookies: [...hosts].map((domain) => ({
      name: WELCOME_COOKIE,
      value: WELCOME_SEEN,
      domain,
      path: "/",
      expires: -1,
      httpOnly: false,
      secure: false,
      sameSite: "Lax" as const,
    })),
    origins: [],
  };
}
