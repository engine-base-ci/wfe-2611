// 本文の編集の部品の道具に届く道（K-1451〜K-1453・D-128.201）。固定の帯は無い：
//   字の道具は字を選ぶと浮く帯（名前『選んだ字の道具』・K-1451）、部品の道具は行の頭の「/」の小窓（名前『部品を入れる』・K-1452）、
//   行の左の「＋」（下に部品を足す）と「⋮⋮」（つかんで動かす・押すとメニュー・K-1453）。
//   的は開発用の置き場 /dev/mock/f4v2-editor/<状態>（本物の部品を 1 つ置いた頁・doc-json に onChange に渡った文書の木が出る）。
//   前からの試験（k567・k568・k587）もこの道を使う。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Locator, type Page } from "@playwright/test";
import { hydrated } from "../_lib/hydrated";

export const BUBBLE = "選んだ字の道具";
/** 浮く帯の道具の名前と並び（表の外）。表の中にカーソルが在るときは最後に『表』が付く */
export const BUBBLE_NAMES = [
  "太字",
  "斜体",
  "下線",
  "取り消し線",
  "行の中のコード",
  "リンク",
  "文字の色",
  "背景の色",
  "上付き",
  "下付き",
  "寄せ",
  "戻す",
  "やり直す",
] as const;
/** 『寄せ』のメニューの項目 */
export const ALIGN_NAMES = ["左寄せ", "中央", "右寄せ", "両端"] as const;
export const SLASH = "部品を入れる";
/** 「/」の小窓の項目の名前と並び */
export const SLASH_NAMES = [
  "見出し 1",
  "見出し 2",
  "見出し 3",
  "本文",
  "箇条書き",
  "番号つき",
  "チェック",
  "表",
  "引用",
  "コードの囲み",
  "区切りの線",
  "画像",
] as const;
export const NO_HIT = "当てはまる部品はありません";
export const PLACEHOLDER = "「/」で見出し・チェック・表などを入れる。そのまま書いてもよい";

export type Node = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: Node[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
};

/** 置き場を開く（口は呼ばない：呼んだら 599）。幅 375 は高さ 812 */
export async function openEditor(page: Page, state: string, doc: string, width = 1440, mode = "edit") {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "部品は口を呼ばない" }));
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(`/dev/mock/f4v2-editor/${state}?doc=${doc}&mode=${mode}`);
  expect(res?.status(), "頁を開けない").toBe(200);
  await expect(page.locator(`[data-mock="${state}"]`)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

export const body = (page: Page): Locator => page.getByRole("textbox", { name: "本文", exact: true });
export const bubble = (page: Page): Locator => page.getByRole("toolbar", { name: BUBBLE, exact: true });
export const bubbleTool = (page: Page, name: string): Locator =>
  bubble(page).getByRole("button", { name, exact: true });
export const slashBox = (page: Page): Locator => page.getByRole("listbox", { name: SLASH, exact: true });
export const slashItem = (page: Page, name: string): Locator =>
  slashBox(page).getByRole("option", { name, exact: true });
export const outDoc = async (page: Page): Promise<Node> =>
  JSON.parse(await page.getByTestId("doc-json").innerText()) as Node;
export const outText = (page: Page): Promise<string> => page.getByTestId("doc-text").innerText();
export const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

export function walk(n: Node, f: (n: Node) => void): void {
  f(n);
  (n.content ?? []).forEach((c) => walk(c, f));
}
export const find = (n: Node, pred: (n: Node) => boolean): Node[] => {
  const r: Node[] = [];
  walk(n, (x) => pred(x) && r.push(x));
  return r;
};
export const hasMark = (n: Node, mark: string, text?: string): boolean =>
  find(
    n,
    (x) => x.type === "text" && (text === undefined || x.text === text) && !!x.marks?.some((m) => m.type === mark),
  ).length > 0;
/** 一番上の段の種類の並び */
export const tops = (n: Node): string[] => (n.content ?? []).map((c) => c.type);
/** 一番上の段の字（段の中の字を全部つないだ物） */
export const topTexts = (n: Node): string[] =>
  (n.content ?? []).map((c) =>
    find(c, (x) => x.type === "text")
      .map((x) => x.text ?? "")
      .join(""),
  );

/** 押せない形か（native の disabled か aria-disabled）。手当て（K-1356 の門）を待ってから読む（K-1363 の DW2） */
export const isOff = async (l: Locator): Promise<boolean> => {
  await hydrated(l.page());
  return (await l.isDisabled()) || (await l.getAttribute("aria-disabled")) === "true";
};

/** 本文の頭から n 字を選ぶ（キーボードで・Home → Shift+→ を n 回）。浮く帯が出るまで待つ */
export async function selectHead(page: Page, n: number) {
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  for (let i = 0; i < n; i++) await page.keyboard.press("Shift+ArrowRight");
  await expect(bubble(page)).toBeVisible();
}
/** 本文の全部を選ぶ。浮く帯が出るまで待つ */
export async function selectAllBody(page: Page) {
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await expect(bubble(page)).toBeVisible();
}
/** 浮く帯の『寄せ』のメニューから寄せ方を選ぶ */
export async function pickAlign(page: Page, name: (typeof ALIGN_NAMES)[number]) {
  await bubbleTool(page, "寄せ").click();
  await page.getByRole("menu", { name: "寄せ", exact: true }).getByRole("menuitemradio", { name, exact: true }).click();
}
/** いまの行の頭で「/」を打ち、小窓が開くまで待つ */
export async function openSlash(page: Page) {
  await page.keyboard.press("Home");
  await page.keyboard.type("/");
  await expect(slashBox(page)).toBeVisible();
}
/** いまの行の頭で「/」を打って部品を選ぶ。小窓が閉じるまで待つ */
export async function pickBlock(page: Page, name: (typeof SLASH_NAMES)[number]) {
  await openSlash(page);
  await slashItem(page, name).click();
  await expect(slashBox(page)).toBeHidden();
}
