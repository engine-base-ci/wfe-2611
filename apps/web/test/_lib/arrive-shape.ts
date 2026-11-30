// K-1385「押した直後に生の toHaveURL で移った先を確かめる（一瞬だけの道を待つ・類 ⑥）」を字で見つける道具（親 K-1378・ブラウザなし）。
//   K-1385 の字の検査と、書き替えの葉（K-1380〜K-1384・K-1386〜K-1389）の受け持ちの検査が使う。注釈を落とす所は兄弟の K-1379 の ./wait-class.ts。
//   止める形（切る段の cut.shapes に PM が入れる rx と同じ）：押す文（.click・.dblclick・.press・.tap・.check(…); か release…();）の次の行
//   （間に空の行・// の注釈の行があってもよい）が、生の await expect(<頁>[, "文"]).toHaveURL(…)（頁は page・tab・b.page など）。
//   直した形：await expectArrived(<頁>, …)（tests/_lib/arrive.ts）。not.toHaveURL（離れたこと）は止めない
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { TESTS, stripComments } from "./wait-class";

/** 切る段の cut.shapes に入れる形（PM に返す rx と同じ字） */
export const CLICK_THEN_URL =
  /(?:\.(?:click|dblclick|press|tap|check)\([^\n]*\)|\brelease\w*\(\));[^\n]*\n(?:[ \t]*(?:\/\/[^\n]*)?\n)*[ \t]*await expect\(\w+(?:\.\w+)*(?:,[^\n]*?)?\)\.toHaveURL\(/g;
const ARRIVED = /\bawait expectArrived\(/g;

/** 押した直後の生の toHaveURL の行（1 から数える・注釈の外） */
export function clickThenUrl(text: string): number[] {
  const code = stripComments(text);
  return [...code.matchAll(CLICK_THEN_URL)].map((m) => code.slice(0, m.index! + m[0].length).split("\n").length);
}
export const arrivedCount = (text: string): number => [...stripComments(text).matchAll(ARRIVED)].length;

/** 受け持ちの spec（apps/web/tests からの道）の、無いファイル・押した直後の生の toHaveURL（<道>:<行>）・expectArrived の数 */
export function groupArrive(files: readonly string[]): { missing: string[]; bad: string[]; arrived: number } {
  const missing = files.filter((f) => !existsSync(join(TESTS, f)));
  const texts = files
    .filter((f) => existsSync(join(TESTS, f)))
    .map((f) => ({ f, t: readFileSync(join(TESTS, f), "utf8") }));
  return {
    missing,
    bad: texts.flatMap(({ f, t }) => clickThenUrl(t).map((l) => `${f}:${l}`)),
    arrived: texts.reduce((n, { t }) => n + arrivedCount(t), 0),
  };
}
