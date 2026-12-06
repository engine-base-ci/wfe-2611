// 押した後に移った先へ「着いた」ことを確かめる道具（K-1385・親 K-1378 の類 ⑥「一瞬だけの道を待つ」の根の直し）。
//   生の toHaveURL は、移った先が口の答えで弾かれてすぐ別の道へ移す頁（運営の外枠の 403 → /ops/login など）でも、
//   その一瞬の URL を読めた回だけ緑になる（K1008-UI-008・段 v1.0.2 の全部の CI 46285224921）。正しい待ちか誤りかは字で見分けられないので、
//   押した直後の URL の確かめは全部この道具を通す：URL が合う → 移った先が呼ぶ口（fetch・xhr。流しっぱなしの event-stream は除く）が
//   全部答え、主の枠がほかへ移らない間が QUIET_MS 続く → その後もまだ同じ URL にいる、を確かめる（BUSY_CAP_MS を超えて答えない頼みは待ちから外す）。
//   限り：呼ぶ前（押したその場）に始まった頼みは見張れない。移った先の頁が読み込みの後に始める頼みと、主の枠の移りは見張る。
//   落ち着く前に別の道へ移れば、最後の確かめが決まって赤になる（揺れが決まった赤に替わる）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Page, type Request } from "@playwright/test";

/** 落ち着いたと見なす、主の枠の移りも口の答え待ちも無い間（ミリ秒）。移った先が自分で移す頁は、外枠の口の答え（数十 ms）の直後に移る */
export const QUIET_MS = 400;
/** 口の答え待ちを待つ上限（ミリ秒）。これより長く答えない頼み（試験が答えを止めている hold・長く開いたままの口）は、待ちから外して主の枠の移りだけを見る */
export const BUSY_CAP_MS = 2_000;
type Url = string | RegExp | ((url: URL) => boolean);
/** 落ち着くのを待つ上限：渡された timeout が答え待ちの上限＋落ち着く間より短くても、その分は待つ（短い timeout で答えない口の頁が時間切れの赤にならない） */
export const settleTimeout = (t: number | undefined): number | undefined =>
  t === undefined ? undefined : Math.max(t, BUSY_CAP_MS + QUIET_MS + 1_000);

/** 押した後、移った先 url に着いて落ち着いたことを確かめる。timeout は URL が合うまでと落ち着くまでの、それぞれの上限。message は URL の確かめの文 */
export async function expectArrived(
  page: Page,
  url: Url,
  opts: { timeout?: number; message?: string } = {},
): Promise<void> {
  const busy = new Set<Request>();
  let lastNet = Date.now();
  let lastNav = Date.now();
  const isCall = (r: Request): boolean =>
    (r.resourceType() === "fetch" || r.resourceType() === "xhr") &&
    !String(r.headers()["accept"] ?? "").includes("text/event-stream");
  const onReq = (r: Request): void => {
    if (!isCall(r)) return;
    busy.add(r);
    lastNet = Date.now();
  };
  const onDone = (r: Request): void => {
    if (busy.delete(r)) lastNet = Date.now();
  };
  const onNav = (f: unknown): void => {
    if (f === page.mainFrame()) lastNav = Date.now();
  };
  page.on("request", onReq);
  page.on("requestfinished", onDone);
  page.on("requestfailed", onDone);
  page.on("framenavigated", onNav);
  const { message, ...wait } = opts;
  try {
    await expect(page, message).toHaveURL(url, wait);
    const at = Date.now();
    lastNav = Math.max(lastNav, at);
    lastNet = Math.max(lastNet, at);
    // 落ち着いた：主の枠が QUIET_MS 移らず、口の答え待ちが 0 で QUIET_MS 経った（答え待ちが BUSY_CAP_MS を超えて残るなら、移りだけで見る）
    const settled = (): boolean => {
      const now = Date.now();
      if (now - lastNav < QUIET_MS) return false;
      if (busy.size === 0) return now - lastNet >= QUIET_MS;
      return now - at >= BUSY_CAP_MS;
    };
    await expect
      .poll(settled, {
        timeout: settleTimeout(wait.timeout),
        intervals: [100],
        message: "移った先の口の答えと移りが落ち着く",
      })
      .toBe(true);
    await expect(page, message ?? "落ち着いた後も移った先にいる（一瞬だけの道でない）").toHaveURL(url, {
      timeout: 1_000,
    });
  } finally {
    page.off("request", onReq);
    page.off("requestfinished", onDone);
    page.off("requestfailed", onDone);
    page.off("framenavigated", onNav);
  }
}
