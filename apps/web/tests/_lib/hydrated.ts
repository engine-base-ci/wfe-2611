// K-1363：押せないことの確かめを、React の手当て（hydration）が付いた後にする道具。
//   K-1356 の門（HydrationGate）は、手当てが付くまで中身を aria-disabled="true" で包む。Playwright の toBeDisabled と
//   getByRole(…, { disabled }) は祖先の aria-disabled もたどるので、開いた直後に確かめると門の分も disabled と読み、
//   手当ての後に押せるようになる誤り（押せないはずの物が押せる）を見落とす。ここでは門が全部外れてから確かめる。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { expect, type Locator, type Page } from "@playwright/test";

const GATE = "[data-k-gate]";

/** 頁の門が全部外れる（手当てが付いた）まで待つ：data-hydrated の門が 1 つ以上あり、外れていない門が 0 */
export async function hydrated(page: Page, options?: { timeout?: number }): Promise<void> {
  await expect(page.locator(`${GATE}[data-hydrated]`).first(), "手当て（hydration）が付いた門がある").toBeAttached(
    options,
  );
  await expect(page.locator(`${GATE}:not([data-hydrated])`), "手当てが付いていない門が残っていない").toHaveCount(
    0,
    options,
  );
}

/** 手当てが付いてから toBeDisabled で確かめる（`await expect(x).toBeDisabled()` の代わり）。上限（timeout）は手当ての待ちと toBeDisabled の両方に効く */
export async function expectDisabled(
  target: Locator,
  message?: string | { timeout?: number },
  options?: { timeout?: number },
): Promise<void> {
  const msg = typeof message === "string" ? message : undefined;
  const opts = typeof message === "object" ? message : options;
  await hydrated(target.page(), opts);
  await expect(target, msg).toBeDisabled(opts);
}
