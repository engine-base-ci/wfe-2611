// K-1522 の画面の試験 2 本（run.spec.ts・run-more.spec.ts）が使う手助け（切る段で書いた・carry）。カードを偽の主で開く・字で探す。
import { expect, type Locator, type Page } from "@playwright/test";
import { openCard, type FakeHost } from "../../build/test-host";
import { TICKET_ID, WEB, at } from "./run.fixture";

export { expect };
export const OPEN_URL = `${WEB}/tickets/${TICKET_ID}`;
export const card = (page: Page) => page.getByRole("region", { name: "実行の進み" });
export const btn = (scope: Locator, name: string) => scope.getByRole("button", { name, exact: true });
export const val = (scope: Locator, name: string) =>
  scope.locator("dt", { hasText: new RegExp(`^${name}$`) }).locator("xpath=following-sibling::dd[1]");
export const steps = (scope: Locator) => scope.getByRole("list", { name: "進み" }).getByRole("listitem");

const clocked = new WeakSet<Page>();
export async function open(
  page: Page,
  first: unknown,
  o: { width?: number; theme?: "light" | "dark"; modes?: readonly string[]; now?: string } = {},
): Promise<FakeHost> {
  if (clocked.has(page)) await page.clock.setSystemTime(new Date(at(o.now ?? "10:45")));
  else await page.clock.install({ time: new Date(at(o.now ?? "10:45")) });
  clocked.add(page);
  const host = await openCard(page, "run", {
    input: { ticket_id: TICKET_ID },
    theme: o.theme ?? "light",
    modes: o.modes ?? ["inline", "fullscreen"],
    web: WEB,
    width: o.width ?? 1440,
  });
  if (first !== undefined) await host.push(first);
  return host;
}

export async function stepStates(scope: Locator): Promise<string[]> {
  return steps(scope).evaluateAll((xs) => xs.map((x) => `${x.textContent}:${x.getAttribute("data-state")}`));
}

export const STEP_RUN = ["受け取る:done", "作る:now", "確かめる:next", "あなたの承認:next", "実行:next"];
export const STEP_DONE = ["受け取る:done", "作る:done", "確かめる:done", "あなたの承認:now", "実行:next"];
