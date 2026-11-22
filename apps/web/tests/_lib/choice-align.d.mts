// choice-align.mjs の型（K-642）。TypeScript（apps/web の試験）から読む
import type { Page } from "@playwright/test";

/** 測った印 1 つ。diff＝印の縦の真ん中 − 字の 1 行目の縦の真ん中（px・下が正）。lines は最初の字の行の数、blockMid は最初の字の全部の行の縦の真ん中 */
export interface ChoiceAlignRow {
  where: string;
  diff: number;
  boxMid: number;
  textMid: number;
  lines: number;
  blockMid: number;
}
/** 1 頁の結果。measured＝字のある見えている印の数・hidden＝見えない印の数・bare＝字の無い印・bad＝上限を超えた印 */
export interface ChoiceAlignResult {
  limit: number;
  measured: number;
  hidden: number;
  bare: string[];
  rows: ChoiceAlignRow[];
  bad: ChoiceAlignRow[];
}
export const CHOICE_ALIGN_LIMIT_PX: number;
export function measureChoiceAlign(limit: number): ChoiceAlignResult;
export function choiceAlignOf(page: Page, limit?: number): Promise<ChoiceAlignResult>;
export function choiceAlignLines(r: ChoiceAlignResult, where?: string): string[];
