// 利用者の側の画面（段 13：K-956・K-953・K-1007・K-957・K-1008）の見た目の突き合わせの道具（K-956 が持ち込む）：
//   モック /dev/mock/f12-user/<状態> と本番の画面を同じ幅で開き、同じ役の要素の値を比べる。比べ方は段 10 の f9-ws-match.ts と同じ
//   （scripts/ci/fidelity_compare.mjs の readVals・compareRows）。外枠（左のバー・頭）は比べない（外枠は別の部品・名前は本物のログインの人）。
//   写しは test-results/f12-user-match/ に両方を撮って残す（人が見比べる用・判定には使わない）。テストはチケットを作る人が書き、実装する人は変えない
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Browser, type Page } from "@playwright/test";
import {
  loadedFonts,
  readVals,
  type FidelityPair,
  type FidelityRow,
} from "../../../../scripts/ci/fidelity_compare.mjs";
import { readSettled } from "./match-settle";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../../test-results/f12-user-match");
export const USER_WIDTHS = [375, 768, 1440] as const;
const BOX = ["width", "height", "x", "y", "background-color", "border-top-color", "border-top-left-radius"];
const TEXT = ["font-size", "font-weight", "color", "line-height", "texts"];
const CTRL = ["width", "height", "x", "y", "font-size", "color", "background-color", "border-top-color", "texts"];
const pair = (role: string, sel: string, props: string[]): FidelityPair => ({
  name: role,
  role,
  canvas: sel,
  app: sel,
  props,
});

/** 本文（外枠の中）と小窓・帯・画面いっぱいの形の役割の組 */
export const USER_PAIRS: FidelityPair[] = [
  pair("head", ".k-page-head", [...BOX, "texts"]),
  pair("h1", ".k-page-head h1", ["x", "y", ...TEXT]),
  pair("sub", ".k-page-sub", ["x", ...TEXT]),
  pair("section", ".k-section", BOX),
  pair("item", ".k-uh-item", ["x", "height", "font-size", "color", "texts"]),
  pair("item-when", ".k-uh-item-when", ["x", ...TEXT]),
  pair("new-dot", ".k-uh-new", ["width", "height", "background-color"]),
  pair("status", ".k-uh-status li", ["height", "x", "texts"]),
  pair("callout", ".k-callout", [...BOX, "texts"]),
  pair("meta", ".k-uh-notice-meta", [...BOX, "texts"]),
  pair("msg", ".k-uh-msg-box", [...BOX, "texts"]),
  pair("compose", ".k-uh-compose", BOX),
  pair("file", ".k-uh-file", ["height", "x", "texts"]),
  pair("band", ".k-band", [...BOX, "texts"]),
  pair("full", ".k-uh-full-card", [...BOX, "texts"]),
  pair("peek", ".k-uh-peek-bar", [...BOX, "texts"]),
  pair("state", "[role='status'], [role='alert']", ["x", "width", ...TEXT]),
  pair("dialog", ".k-dialog", ["width", "x", "y", "background-color", "border-top-left-radius"]),
  pair("dialog-title", ".k-dialog h2", ["x", "y", ...TEXT]),
  pair("dialog-btn", ".k-dialog button[data-variant]", ["x", "y", ...CTRL]),
];

const settle = (p: Page) =>
  p.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));

/** モックの状態 id と、本番の画面をその状態にする手順を受け、同じ幅で値を比べた行を返す。skip は「役:値の名前」 */
export async function matchUser(
  browser: Browser,
  id: string,
  width: number,
  drive: (page: Page) => Promise<void>,
  opts: { pairs?: FidelityPair[]; skip?: readonly string[] } = {},
): Promise<{ rows: FidelityRow[]; bad: string[] }> {
  const pairs = opts.pairs ?? USER_PAIRS;
  const vp = { width, height: width === 375 ? 812 : 900 };
  const blockBridge = (p: Page) => p.route(/127\.0\.0\.1:38617/, (r) => r.fulfill({ status: 404, body: "" }));
  mkdirSync(OUT, { recursive: true });

  const mock = await browser.newPage({ viewport: vp, colorScheme: "light", reducedMotion: "reduce" });
  await blockBridge(mock);
  expect((await mock.goto(`/dev/mock/f12-user/${id}`))?.status(), `モック ${id}`).toBe(200);
  await expect(mock.locator(`[data-mock="${id}"]`)).toBeVisible();
  await mock.evaluate(() => document.fonts.ready);
  // 本番の側と同じく焦点を外す（小窓は開くと最初の欄に焦点を置き、焦点のある欄は項目名が濃い・D-128.193。片方だけ外すと焦点の在り処が食い違う・K-1440）
  await mock.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await mock.mouse.move(0, 0);
  await settle(mock);
  const mockVals = await readVals(mock, pairs, "canvas");
  const mockFonts = await loadedFonts(mock);
  await mock.screenshot({ path: join(OUT, `${id}-${width}-mock.png`), fullPage: true });
  await mock.close();

  const app = await browser.newPage({ viewport: vp, colorScheme: "light", reducedMotion: "reduce" });
  await blockBridge(app);
  await drive(app);
  await app.evaluate(() => document.fonts.ready);
  await app.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await app.mouse.move(0, 0);
  await settle(app);
  // 本番の側は中身が後から出る画面がある：下絵と合うまで上限まで読み直す（K-1565・共通の関数 match-settle.ts）
  const out = await readSettled(app, { id, width, pairs, skip: opts.skip, mockVals, mockFonts });
  await app.screenshot({ path: join(OUT, `${id}-${width}-app.png`), fullPage: true });
  await app.close();

  return out;
}

/** 横にはみ出した長さ（0 以下ならはみ出していない） */
export const overflowX = (p: Page): Promise<number> =>
  p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
