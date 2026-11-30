// K-1385「押した後に移った先へ着いたことを確かめる道具 expectArrived（tests/_lib/arrive.ts）」の試験（親 K-1378・実 Chrome・製品の画面は使わない）。
//   行 ID（K1378-AR-…・親 K-1378 の番号）は 11_tickets/K-1385.md の表のマスに 1 対 1 で結ぶ。
//   作り：頁と口は作り物の場所（http://arrive.test）を route で返す。/a の［移る］は history で /b へ移り、/b の口を読む。
//   口の答えと、その後に自分で別の道へ移るかを頁ごとに決めて、道具が「着いて落ち着いた」だけを通すかを見る（時間で待たずに道具の答えを見る）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";

const ORIGIN = "http://arrive.test";
/** /a の頁：［移る］で /b へ移り、口 /api/shell を読む。答えが 403 なら /login へ移す（運営の外枠と同じ形）。after は答えの後の動き */
const pageA = (after: "stay" | "away-on-403" | "away-soon") => `<!doctype html><html><body>
<button id="go">移る</button><p id="where">a</p>
<script>
document.getElementById("go").onclick = async () => {
  history.pushState({}, "", "/b");
  document.getElementById("where").textContent = "b";
  ${after === "away-soon" ? 'setTimeout(() => location.replace("/c"), 100);' : ""}
  const r = await fetch("/api/shell");
  ${after === "away-on-403" ? 'if (r.status === 403) location.replace("/login");' : ""}
};
</script></body></html>`;

async function serve(page: Page, after: Parameters<typeof pageA>[0], shell: { status: number; delayMs?: number }) {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/shell") {
      if (shell.delayMs) await new Promise((r) => setTimeout(r, shell.delayMs));
      return route.fulfill({ status: shell.status, json: {} });
    }
    return route.fulfill({ status: 200, contentType: "text/html", body: p === "/a" ? pageA(after) : `<p>${p}</p>` });
  });
  await page.goto(`${ORIGIN}/a`);
}

test("K1378-AR-001 押した後に移った先が口を読んで答えをもらい、そこに留まる：expectArrived は通る", async ({
  page,
}) => {
  await serve(page, "stay", { status: 200 });
  await page.locator("#go").click();
  await expectArrived(page, /\/b$/);
  await expect(page.locator("#where")).toHaveText("b");
});

test("K1378-AR-002 移った先が口の答え（403）ですぐ別の道（/login）へ移す：生の toHaveURL は一瞬の /b を読めても、expectArrived は赤", async ({
  page,
}) => {
  await serve(page, "away-on-403", { status: 403, delayMs: 50 });
  await page.locator("#go").click();
  await expect(expectArrived(page, /\/b$/, { timeout: 3_000 })).rejects.toThrow();
  await expect(page).toHaveURL(/\/login$/);
});

test("K1378-AR-003 移った先が口と関わりなく少し後に別の道（/c）へ移す：expectArrived は赤", async ({ page }) => {
  await serve(page, "away-soon", { status: 200 });
  await page.locator("#go").click();
  await expect(expectArrived(page, /\/b$/, { timeout: 3_000 })).rejects.toThrow();
  await expect(page).toHaveURL(/\/c$/);
});

test("K1378-AR-004 移った先の口の答えが遅い（600ms）：expectArrived は答えが着くのを待ち、留まれば通る", async ({
  page,
}) => {
  await serve(page, "stay", { status: 200, delayMs: 600 });
  const answered = page.waitForResponse((r) => r.url().endsWith("/api/shell"));
  await page.locator("#go").click();
  await expectArrived(page, /\/b$/);
  expect((await answered).status()).toBe(200);
});
