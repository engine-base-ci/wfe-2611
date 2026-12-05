// 押して開く新しいタブ（popup・context の page の出来事）の作り物（K-1388・K-1380・2026-11-30）。
//   page.route の作り物は、その頁にしか当たらない。新しいタブは作り物の無いまま本物の口を読み、印が作り物なので 401 → /login へ移す。
//   生の toHaveURL や waitForURL は、移る前の一瞬を読めた回だけ緑になり、expectArrived では決まって赤になる。
//   新しいタブの行き先を確かめる試験は、タブを待つ前にこれを呼ぶ。口を全部受け、/api/v1/shell だけ外枠の答えを返す（ほかは空の一覧）。
//   元の頁（opener）の頼みは受けずに先へ流す（fallback）：元の頁が本物の口を使う試験（k691 は本物のログイン）でも、元の頁の答えは変わらない。
//   元の頁に page.route があれば、そちらが先に当たる（k702）。
import type { Page, Request } from "@playwright/test";
import { shellData } from "../k/shell-answer";

// 頁に結び付かない頼み（service worker 等）は frame() が投げる。そのときは新しいタブの側として扱う
const fromOpener = (req: Request, opener: Page): boolean => {
  try {
    return req.frame().page() === opener;
  } catch {
    return false;
  }
};

export const mockNewTab = (page: Page) =>
  page.context().route(/\/api\/(v1|auth-ext|auth)\//, (r) => {
    if (fromOpener(r.request(), page)) return r.fallback();
    const p = new URL(r.request().url()).pathname;
    if (p === "/api/v1/shell") return r.fulfill({ status: 200, json: { data: shellData(), meta: {} } });
    return r.fulfill({ status: 200, json: { data: [], meta: {} } });
  });
