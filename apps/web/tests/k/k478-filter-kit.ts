// K-478 の画面の試験 k478-filter.spec.ts・k478-filter-more.spec.ts の共通の取り出し（K-1507 で 800 行の上限で分けた・中身は前のまま）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import type { Locator, Page } from "@playwright/test";
import { queryOf } from "./f7-list-mock";

/** 押せない項目：区切りの札（Seg）は字を持つ要素に aria-disabled、四角（共通の部品 Checkbox・K-1311）は字の無い input に aria-disabled（字は包む label） */
export const pendingItem = (g: Locator, name: string) =>
  g
    .locator('[aria-disabled="true"]', { hasText: name })
    .or(g.locator("label", { hasText: name }).locator('input[aria-disabled="true"]'));

export const cards = (p: Page) => p.getByRole("group", { name: "数の札", exact: true });
export const card = (p: Page, label: string) =>
  cards(p).getByRole("button", { name: new RegExp(`^${label}\\s*\\d*$`) });
export const chips = (p: Page) => p.getByRole("group", { name: "絞りの札", exact: true });
export const chip = (p: Page, label: string) =>
  chips(p).getByRole("button", { name: new RegExp(`^${label}\\s*\\d*$`) });
export const bar = (p: Page) => p.getByRole("group", { name: "自分に関わるものの絞り込み", exact: true });
export const sortBtn = (p: Page) => bar(p).getByRole("button", { name: /^並び：/ });
export const settingsBtn = (p: Page) => p.getByRole("button", { name: "表示設定", exact: true });
export const side = (p: Page) => p.locator("aside.k-list-side");
export const box = (p: Page) => p.getByRole("region", { name: "検索条件", exact: true });
export const builder = (p: Page) => p.getByRole("region", { name: "条件を組む", exact: true });
export const lastQueryCalls = (m: { listCalls: URLSearchParams[] }) => queryOf(m.listCalls[m.listCalls.length - 1]!);
export const NONE_FOUND = "条件に合うチケットはありません";
export const MINE_KEY = "kaname.f7.mine-view";

/** 今週（月曜〜日曜）の最初と最後の日（日本時間の今日から） */
export function weekOf(today: string): { from: string; to: string } {
  const d = new Date(`${today}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  const mon = new Date(d.getTime() - back * 86_400_000);
  const sun = new Date(mon.getTime() + 6 * 86_400_000);
  return { from: mon.toISOString().slice(0, 10), to: sun.toISOString().slice(0, 10) };
}
