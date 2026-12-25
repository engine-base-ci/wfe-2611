// v1.0.4 の検索条件の帯（FilterBar・features/F4/ticket-list/filter-bar.tsx・K-1446・D-128.195）の試験の道具。K-1446（一覧）・K-1447（カレンダー）・K-1448（ガント）が読む。
//   帯は 3 つの見え方で同じ部品なので、引き方（領域「検索条件」・札の組「状態」・選ぶ欄）とモックと比べる役の組（BAND_PAIRS）を 1 か所に置く。
//   選ぶ欄は共通の KSelect（K-1435）。操作は tests/_lib/kselect.ts の kPick・kPickMany。優先度の口は priorities-mock.ts（K-1426）。
//   位置（x・y）は比べない（帯の外の頭の高さがモックと本番で同じでも、選んだ顔の数で行の高さが動く）。選んだ顔の字は見本の名前が違うので比べない。
//   固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Locator, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";

export const band = (p: Page): Locator => p.getByRole("region", { name: "検索条件", exact: true });
export const stages = (p: Page): Locator => band(p).getByRole("group", { name: "状態", exact: true });
export const stageChip = (p: Page, name: string): Locator =>
  stages(p).getByRole("button", { name: new RegExp(`^${name}$`) });
export const field = (p: Page, name: string): Locator => band(p).getByRole("combobox", { name, exact: true });
export const mineBtn = (p: Page): Locator => band(p).getByRole("button", { name: "自分だけ", exact: true });
export const wordBox = (p: Page): Locator => band(p).getByRole("searchbox", { name: "題名か番号で絞る" });

/** 状態のマスタの既定（f7-list-mock.ts の答え・下絵の見本と同じ並び）の名前 → 色の鍵（K-1623）。「すべて」「完了以外」は色なし（data-plain） */
export const STAGE_COLORS: Readonly<Record<string, string>> = {
  未着手: "gray",
  作業中: "indigo",
  保留: "brown",
  確認中: "violet",
  承認待ち: "orange",
  実行中: "blue",
  完了: "green",
};

const BOX = ["width", "height", "background-color", "border-top-color", "border-top-left-radius"];
const CTRL = ["height", "font-size", "color", "background-color", "border-top-color", "opacity", "texts"];
const pair = (name: string, sel: string, props: string[]): FidelityPair => ({
  name,
  role: name,
  canvas: sel,
  app: sel,
  props,
});

export const BAND_PAIRS: FidelityPair[] = [
  pair("band", ".k-filter-bar", ["width", "background-color", "border-top-color", "border-top-left-radius"]),
  pair("stage", ".k-filter-stage", ["width", ...CTRL]),
  pair("stage-on", '.k-filter-stage[aria-pressed="true"]', ["width", ...CTRL, "font-weight"]),
  pair("stage-tag", ".k-filter-stage .k-color-tag", ["width", "height", "color", "background-color", "texts"]),
  pair("stage-dot", ".k-filter-stage .k-color-tag-dot", ["width", "height", "background-color"]),
  pair("label", ".k-filter-bar .k-kselect .k-label", ["font-size", "color", "texts"]),
  pair("trigger", ".k-filter-bar .k-kselect-trigger", BOX),
  pair("mine", ".k-filter-mine", ["width", ...CTRL]),
  pair("word", ".k-filter-q", ["height", "background-color", "border-top-color"]),
];

/** 札の色：状態の札ごとに色のタグ 1 つ（data-color がマスタの色の鍵・丸 1 つ）。「すべて」「完了以外」は色のタグなし・data-plain */
export async function expectStageColors(p: Page): Promise<void> {
  for (const [name, color] of Object.entries(STAGE_COLORS)) {
    const t = stageChip(p, name).locator(".k-color-tag");
    await expect(t, name).toHaveCount(1);
    await expect(t, name).toHaveAttribute("data-color", color);
    await expect(t.locator(".k-color-tag-dot"), name).toHaveCount(1);
  }
  for (const name of ["すべて", "完了以外"]) {
    await expect(stageChip(p, name), name).toHaveAttribute("data-plain", "true");
    await expect(stageChip(p, name).locator(".k-color-tag"), name).toHaveCount(0);
  }
}

/** 祖先まで掛けた不透明度（読み直しの間に帯を薄くしないことを見る） */
export const opacityOf = (l: Locator): Promise<number> =>
  l.evaluate((el) => {
    let o = 1;
    for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
    return o;
  });
