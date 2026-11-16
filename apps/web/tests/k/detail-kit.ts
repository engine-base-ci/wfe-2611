// チケットの詳細・帯・小窓・承認待ちの画面の試験の道具（K-226 が持つ。K-227・K-228・K-229・K-231 の試験が読む）。
//   口の差し替えは前からの土台 tests/features/F5/approve-complete.harness.ts（mockApi・ticketOf など）を使い、ここには足りない物だけを置く。
//   ・押せない物の確かめ（expectInert）：在る・aria-disabled="true"・薄さ 0.55（正本の使えない状態の部品）・押しても Enter でも
//     道が変わらず、口が呼ばれず、小窓が開かない
//   ・キャンバスとの突き合わせ（fidelityConfigTest・fidelityCompareTests）：04_design/fidelity.json の組を読み、組の幅ごとにキャンバスと画面の値を比べる
//   ・詳細の本文と右のパネルの操作要素の一覧（detailRows）：前からの「操作要素の漏れ」の試験（K62-UI-000・K63-UI-020）が、
//     K-60・K-62・K-63 の表に足して読む（帯と小窓の中の操作要素は K-63・K-62 の表が持つ）
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { expect, test, type Locator, type Page, type Request } from "@playwright/test";
import {
  compareFonts,
  compareRows,
  loadedFonts,
  mismatches,
  readVals,
  type FidelityPair,
} from "../../../../scripts/ci/fidelity_compare.mjs";
import { FIDELITY_STATES, routeCanvasFonts } from "../_lib/fidelity-states";
import type { SpecRow } from "../_lib/row";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, "../../../..");
export const WIDTHS = [320, 375, 768, 1024, 1440] as const;
/** 正本の使えない状態の部品（button-disabled・input-disabled・tab-disabled）の薄さ（本番の組み立てで「.55」になっても同じに数で比べる） */
export const DISABLED_OPACITY = 0.55;
/** 計算後の薄さを数で（祖先の薄さは掛けない・その要素の opacity だけ） */
export const opacityOf = async (loc: Locator) => Number.parseFloat(await cssOf(loc, "opacity"));
export const LINE = "rgb(221, 226, 233)";
export const WHITE = "rgb(255, 255, 255)";
export const RED_TEXT = "rgb(185, 28, 28)";

export const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
export const box = async (loc: Locator) => (await loc.first().boundingBox())!;
export const cssOf = (loc: Locator, prop: string) =>
  loc.first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
/** 要素の左の端（左へのはみ出しは scrollWidth − clientWidth に出ないので、箱の左の端で見る） */
export const leftOf = (loc: Locator) => loc.first().evaluate((e) => e.getBoundingClientRect().left);
/** 要素の文字の 1 文字目の左の端 */
export const firstCharLeft = (loc: Locator) =>
  loc.first().evaluate((e) => {
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    const t = walk.nextNode();
    if (!t) return Number.NaN;
    const r = document.createRange();
    r.setStart(t, 0);
    r.setEnd(t, 1);
    return r.getBoundingClientRect().left;
  });

/** 口に飛んだ要求を数える（押せない物を押しても数が増えないことを見る）。GET の読み直しは数えない */
export function countWrites(page: Page) {
  const c = { n: 0, paths: [] as string[] };
  page.on("request", (r: Request) => {
    if (!/\/api\//.test(r.url()) || r.method() === "GET" || r.method() === "OPTIONS") return;
    c.n++;
    c.paths.push(`${r.method()} ${new URL(r.url()).pathname}`);
  });
  return c;
}

/** 押せない物：在る・aria-disabled・薄さ 0.55・押しても Enter でも、道が変わらず・書く口が呼ばれず・小窓の数が変わらない（既定は 0。小窓の中の物は開いている数を渡す） */
export async function expectInert(page: Page, loc: Locator, name: string, writes: { n: number }, openDialogs = 0) {
  await expect(loc, name).toHaveCount(1);
  await expect(loc, name).toHaveAttribute("aria-disabled", "true");
  expect(await opacityOf(loc), `${name} の薄さ`).toBeCloseTo(DISABLED_OPACITY, 3);
  const url = page.url();
  const before = writes.n;
  await loc.click({ force: true });
  await loc.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  expect(page.url(), `${name} を押して道が変わった`).toBe(url);
  expect(writes.n, `${name} を押して書く口が呼ばれた`).toBe(before);
  // 押す前から開いていた小窓（openDialogs）の数のまま：新しく開かず、開いていた小窓も閉じない
  await expect(page.locator('[role="dialog"], [role="alertdialog"]'), `${name} を押して小窓の数が変わった`).toHaveCount(
    openDialogs,
  );
}

// ---------------------------------------------------------------- キャンバスとの突き合わせ
export interface FidelityGroup {
  id: string;
  kind: string;
  canvas: string;
  app: string;
  state: string;
  widths: number[];
  pairs: FidelityPair[];
  owner: string;
  enrolled: boolean;
}
const readGroups = () =>
  (JSON.parse(readFileSync(join(ROOT, "04_design/fidelity.json"), "utf8")) as { groups: FidelityGroup[] }).groups;
export const groupOf = (id: string) => readGroups().find((g) => g.id === id);

/** 突き合わせの設定：組が在り・enrolled・持ち主・画面を整える道具に鍵・画面の側のセレクタに外枠の右のパネル（.k-panel）が無い */
export function fidelityConfigTest(rowTitle: string, ids: string[], owner: string) {
  test(rowTitle, () => {
    for (const id of ids) {
      const g = groupOf(id);
      expect(g, `組 ${id}`).toBeTruthy();
      expect(g!.enrolled, `組 ${id} の enrolled`).toBe(true);
      expect(g!.owner, `組 ${id} の持ち主`).toBe(owner);
      for (const p of g!.pairs) expect(p.app, `${id}・${p.name}`).not.toContain(".k-panel");
      expect(FIDELITY_STATES[g!.state], `組 ${id} の画面を整える道具 ${g!.state}`).toBeTruthy();
    }
  });
}

/** 組の幅ごとに、キャンバスと画面の組の値と読み込んだ書体が同じ（違う所を全部出して赤） */
export function fidelityCompareTests(rowId: string, id: string, label: string) {
  const g = groupOf(id);
  for (const w of g?.widths ?? [1440, 375]) {
    test(`${rowId} ${id}（${label}）幅 ${w}：組の値と読み込んだ書体がキャンバスと同じ`, async ({ browser }) => {
      expect(g, `組 ${id}`).toBeTruthy();
      const canvasPage = await browser.newPage({ viewport: { width: w, height: 1000 }, colorScheme: "light" });
      await routeCanvasFonts(canvasPage);
      await canvasPage.goto(pathToFileURL(join(ROOT, `04_design/canvas/${g!.canvas}.dc.html`)).href);
      for (const p of g!.pairs) await canvasPage.locator(p.canvas).first().waitFor({ state: "visible" });
      await canvasPage.evaluate(() => document.fonts.ready);
      const canvasVals = await readVals(canvasPage, g!.pairs, "canvas");
      const canvasFonts = await loadedFonts(canvasPage);
      await canvasPage.close();

      const appPage = await browser.newPage({ viewport: { width: w, height: 1000 }, colorScheme: "light" });
      await appPage.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
      await FIDELITY_STATES[g!.state]!(appPage, g!.app);
      for (const p of g!.pairs) await appPage.locator(p.app).first().waitFor({ state: "visible" });
      await appPage.evaluate(() => document.fonts.ready);
      const appVals = await readVals(appPage, g!.pairs, "app");
      const appFonts = await loadedFonts(appPage);
      await appPage.close();

      const rows = [...compareRows(g!.pairs, canvasVals, appVals), compareFonts(canvasFonts, appFonts)];
      const bad = rows.filter((r) => !r.ok).map((r) => `${r.part}・${r.prop}：キャンバス ${r.canvas} ／ 画面 ${r.app}`);
      expect(mismatches(rows), bad.join("\n")).toBe(0);
    });
  }
}

// ---------------------------------------------------------------- 詳細の本文と右のパネルの操作要素（K-226）
/** キャンバス TicketDetail の本文の道具（14 個・キャンバスの順） */
export const DOC_TOOLS = [
  "太字",
  "斜体",
  "見出し",
  "箇条書き",
  "番号つき",
  "チェックリスト",
  "表",
  "画像・添付",
  "引用",
  "コード",
  "注意の枠",
  "チケットを引く",
  "人を呼ぶ",
  "リンク",
] as const;

/** まだ使えない操作（押せない形で出す・D-145.9）の名前。題名の行・本文の道具の帯・パネルのタブ・子チケットのカード */
export const DETAIL_INERT = [
  "複製",
  "ほかの操作",
  ...DOC_TOOLS,
  "版と差分",
  "やり取り",
  "子を足す",
  "つながりを足す",
] as const;

const asRow = (role: string, name: string): SpecRow => ({
  id: "K226-UI-025",
  role,
  name,
  item: `（${role}）「${name}」`,
  expect: "詳細の本文と右のパネルの操作要素（K-226）",
});

/** 詳細の本文と右のパネルに K-226 が置く操作要素（区画の名前は本文の目次のリンクの名前になる）。me は見ている人の名前 */
export function detailRows(sectionLabels: string[], me = "高本"): SpecRow[] {
  const buttons = [
    "番号をコピー",
    ...DETAIL_INERT,
    `${me}のAI と話す`,
    "属性",
    `${me}のAI`,
    "期限を変える",
    "パネルを閉じる",
    "パネルを開く",
    "実行の記録をすべて見る",
  ];
  return [...buttons.map((n) => asRow("button", n)), ...sectionLabels.map((n) => asRow("link", n))];
}
