// 押した後に移った先へ「着いた」ことを確かめる道具（K-1385・親 K-1378 の類 ⑥「一瞬だけの道を待つ」の根の直し）。
//   生の toHaveURL は、移った先が口の答えで弾かれてすぐ別の道へ移す頁（運営の外枠の 403 → /ops/login など）でも、
//   その一瞬の URL を読めた回だけ緑になる（K1008-UI-008・段 v1.0.2 の全部の CI 46285224921）。正しい待ちか誤りかは字で見分けられないので、
//   押した直後の URL の確かめは全部この道具を通す：URL が合う → 移った先が呼ぶ口（fetch・xhr。流しっぱなしの event-stream は除く）が
//   全部答え、主の枠がほかへ移らない間が QUIET_MS 続く → その後もまだ同じ URL にいる、を確かめる。
//   落ち着く前に別の道へ移れば、最後の確かめが決まって赤になる（揺れが決まった赤に替わる）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Page, type Request } from "@playwright/test";

/** 落ち着いたと見なす、口の答え待ちも主の枠の移りも無い間（ミリ秒）。移った先が自分で移す頁は、外枠の口の答え（数十 ms）の直後に移る */
export const QUIET_MS = 400;
type Url = string | RegExp | ((url: URL) => boolean);

/** 押した後、移った先 url に着いて落ち着いたことを確かめる。timeout は URL が合うまでと落ち着くまでの、それぞれの上限 */
export async function expectArrived(page: Page, url: Url, opts: { timeout?: number } = {}): Promise<void> {
  const busy = new Set<Request>();
  let last = Date.now();
  const mark = (): void => {
    last = Date.now();
  };
  const isCall = (r: Request): boolean =>
    (r.resourceType() === "fetch" || r.resourceType() === "xhr") &&
    !String(r.headers()["accept"] ?? "").includes("text/event-stream");
  const onReq = (r: Request): void => {
    if (!isCall(r)) return;
    busy.add(r);
    mark();
  };
  const onDone = (r: Request): void => {
    if (!busy.delete(r)) return;
    mark();
  };
  const onNav = (f: unknown): void => {
    if (f === page.mainFrame()) mark();
  };
  page.on("request", onReq);
  page.on("requestfinished", onDone);
  page.on("requestfailed", onDone);
  page.on("framenavigated", onNav);
  try {
    await expect(page).toHaveURL(url, opts);
    mark();
    await expect
      .poll(() => (busy.size === 0 ? Date.now() - last : 0), {
        timeout: opts.timeout,
        message: "移った先の口の答えと移りが落ち着く",
      })
      .toBeGreaterThanOrEqual(QUIET_MS);
    await expect(page, "落ち着いた後も移った先にいる（一瞬だけの道でない）").toHaveURL(url, { timeout: 1_000 });
  } finally {
    page.off("request", onReq);
    page.off("requestfinished", onDone);
    page.off("requestfailed", onDone);
    page.off("framenavigated", onNav);
  }
}
