// K-1385「押した後に移った先へ着いたことを確かめる道具 expectArrived（tests/_lib/arrive.ts）」の試験（親 K-1378・実 Chrome・製品の画面は使わない）。
//   行 ID（K1385-AR-…・親 K-1378 の番号）は 11_tickets/K-1385.md の表のマスに 1 対 1 で結ぶ。
//   作り：頁と口は作り物の場所（http://arrive.test）を route で返す。/a の［移る］は history で /b へ移り、/b の口を読む。
//   口の答えと、その後に自分で別の道へ移るかを頁ごとに決めて、道具が「着いて落ち着いた」だけを通すかを見る（時間で待たずに道具の答えを見る）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";

const ORIGIN = "http://arrive.test";
/** /a の頁：［移る］で /b へ移り、口 /api/shell を読む。答えが 403 なら /login へ移す（運営の外枠と同じ形）。after は答えの後の動き */
const pageA = (after: "stay" | "away-on-403" | "away-soon" | "load-b") => `<!doctype html><html><body>
<button id="go">移る</button><p id="where">a</p>
<script>
document.getElementById("go").onclick = async () => {
  ${after === "load-b" ? 'location.href = "/b"; return;' : ""}
  history.pushState({}, "", "/b");
  document.getElementById("where").textContent = "b";
  ${after === "away-soon" ? 'setTimeout(() => location.replace("/c"), 100);' : ""}
  const r = await fetch("/api/shell");
  ${after === "away-on-403" ? 'if (r.status === 403) location.replace("/login");' : ""}
};
</script></body></html>`;

/** 読み込んで少し後（描いた後に読む形・200ms）に口 /api/shell を読む /b（外枠と同じ形：403 なら /login へ移す）。
 *  押した操作（click）は移った先の読み込みまで待って返るので、読み込みの間に始まる頼みは道具が見張る前に始まる（道具の限り）。
 *  ここでは道具が見張り始めた後に始まる頼みを作る */
const PAGE_B = `<!doctype html><html><body><p id="where">b</p><script>
setTimeout(() => fetch("/api/shell").then((r) => { if (r.status === 403) location.replace("/login"); }), 200);
</script></body></html>`;

async function serve(
  page: Page,
  after: Parameters<typeof pageA>[0],
  shell: { status: number; delayMs?: number; never?: boolean },
) {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/shell") {
      if (shell.never) return; // 答えない（試験が答えを止めている hold と同じ形）
      if (shell.delayMs) await new Promise((r) => setTimeout(r, shell.delayMs));
      return route.fulfill({ status: shell.status, json: {} });
    }
    const body = p === "/a" ? pageA(after) : p === "/b" && after === "load-b" ? PAGE_B : `<p>${p}</p>`;
    return route.fulfill({ status: 200, contentType: "text/html", body });
  });
  await page.goto(`${ORIGIN}/a`);
}

test("K1385-AR-001 押した後に移った先が口を読んで答えをもらい、そこに留まる：expectArrived は通る", async ({
  page,
}) => {
  await serve(page, "stay", { status: 200 });
  await page.locator("#go").click();
  await expectArrived(page, /\/b$/);
  await expect(page.locator("#where")).toHaveText("b");
});

test("K1385-AR-002 移った先が口の答え（403）ですぐ別の道（/login）へ移す：生の toHaveURL は一瞬の /b を読めても、expectArrived は赤", async ({
  page,
}) => {
  await serve(page, "away-on-403", { status: 403, delayMs: 50 });
  await page.locator("#go").click();
  await expect(expectArrived(page, /\/b$/, { timeout: 3_000 })).rejects.toThrow();
  await expectArrived(page, /\/login$/);
});

test("K1385-AR-003 移った先が口と関わりなく少し後に別の道（/c）へ移す：expectArrived は赤", async ({ page }) => {
  await serve(page, "away-soon", { status: 200 });
  await page.locator("#go").click();
  await expect(expectArrived(page, /\/b$/, { timeout: 3_000 })).rejects.toThrow();
  await expectArrived(page, /\/c$/);
});

test("K1385-AR-004 移った先が描いた後に読む口の答えが遅い（600ms）：expectArrived は答えが着いてから返り、留まれば通る", async ({
  page,
}) => {
  await serve(page, "load-b", { status: 200, delayMs: 600 });
  let answeredAt = 0;
  page.on("response", (r) => {
    if (r.url().endsWith("/api/shell")) answeredAt = Date.now();
  });
  await page.locator("#go").click();
  await expectArrived(page, /\/b$/);
  const returnedAt = Date.now();
  expect(answeredAt, "口の答えが着いている").toBeGreaterThan(0);
  expect(answeredAt, "答えが着いた後に返った").toBeLessThanOrEqual(returnedAt);
});

test("K1385-AR-005 移った先が描いた後に読む口が 600ms 後に 403 を返し /login へ移す：expectArrived は答えを待って赤", async ({
  page,
}) => {
  await serve(page, "load-b", { status: 403, delayMs: 600 });
  await page.locator("#go").click();
  await expect(expectArrived(page, /\/b$/, { timeout: 5_000 })).rejects.toThrow();
  await expectArrived(page, /\/login$/);
});

test("K1385-AR-006 移った先の口が答えないまま（hold と同じ）で留まる：答え待ちの上限（BUSY_CAP_MS）の後に、移りだけで落ち着いたと見て通る", async ({
  page,
}) => {
  await serve(page, "load-b", { status: 200, never: true });
  await page.locator("#go").click();
  await expectArrived(page, /\/b$/, { timeout: 5_000 });
  await expect(page.locator("#where")).toHaveText("b");
});

test("K1385-AR-007 渡した timeout が答え待ちの上限より短い（1 秒）：移った先の口が答えないまま留まっても、落ち着くまでの待ちは上限＋落ち着く間まで延び、時間切れにならずに通る", async ({
  page,
}) => {
  await serve(page, "load-b", { status: 200, never: true });
  await page.locator("#go").click();
  await expectArrived(page, /\/b$/, { timeout: 1_000 });
  await expect(page.locator("#where")).toHaveText("b");
});
