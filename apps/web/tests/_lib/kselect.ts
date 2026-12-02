// 共通の選ぶ欄 KSelect（components/k/kselect.tsx・K-1435・D-128.191）を試験から操作する道具。
//   素の <select> の selectOption の代わり。KSelect は Base UI の Select／Combobox と同じ役（引き金 combobox・一覧 listbox・項目 option）を持つ。
//   開いた一覧は body の下（portal）に出るので、項目は頁全体から探す。固定の待ちは使わない（一覧が見える・消えるを待つ）。
//   閉じた欄の箱は消えずに hidden のまま DOM に残る（Base UI 1.9.0 の Select は一度焦点が来た欄の Portal を forceMount で描き続ける）。
//   だから「開いている一覧」は見えている箱（:visible）だけに当てる（2 つ目の欄を触っても箱が 1 つに定まる）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Locator, type Page } from "@playwright/test";

/** 開いている選ぶ欄の一覧（KSelect の一覧の箱のうち、見えている物だけ。閉じた欄の hidden の箱には当てない） */
export const kList = (page: Page): Locator => page.locator(".k-kselect-popup:visible");

/** 1 つを選ぶ欄で、名前 label の項目を選ぶ（開く → 押す → 一覧が閉じる） */
export async function kPick(page: Page, box: Locator, label: string | RegExp): Promise<void> {
  await box.click();
  const list = kList(page);
  await expect(list).toBeVisible();
  await list.getByRole("option", { name: label, exact: typeof label === "string" }).click();
  await expect(list).toBeHidden();
}

/** 1 つを選ぶ欄で、上から n 番目（0 から）の押せる項目を選ぶ（selectOption({ index }) の代わり） */
export async function kPickNth(page: Page, box: Locator, n: number): Promise<void> {
  await box.click();
  const list = kList(page);
  await expect(list).toBeVisible();
  await list.locator('[role="option"]:not([aria-disabled="true"])').nth(n).click();
  await expect(list).toBeHidden();
}

/** いくつも選ぶ欄で、名前 labels の項目を順に押す（一覧は選んでも閉じない）→ Esc で閉じる */
export async function kPickMany(page: Page, box: Locator, labels: readonly (string | RegExp)[]): Promise<void> {
  await box.click();
  const list = kList(page);
  await expect(list).toBeVisible();
  for (const l of labels) await list.getByRole("option", { name: l, exact: typeof l === "string" }).click();
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
}

/** 開いた一覧の項目の名前を上から並べる */
export async function kOptions(page: Page, box: Locator): Promise<string[]> {
  await box.click();
  const list = kList(page);
  await expect(list).toBeVisible();
  const names = (await list.getByRole("option").allInnerTexts()).map((s) => s.trim());
  await page.keyboard.press("Escape");
  await expect(list).toBeHidden();
  return names;
}
