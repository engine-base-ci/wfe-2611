// K-1385「押した後・移った後の URL を生の toHaveURL で確かめる（一瞬だけの道を待つ・類 ⑥）」を字で見つける道具（親 K-1378・ブラウザなし）。
//   K-1385 の字の検査と、書き替えの葉（K-1380〜K-1384・K-1386〜K-1389）の受け持ちの検査が使う。注釈を落とし文にまとめる所は兄弟の K-1379 の ./wait-class.ts。
//   決まり（1 つ・押す形を並べない）：spec の中の生の `await expect(<頁>[, "文"]).toHaveURL(…)` は、すぐ前の文が goto（`.goto(`）のときだけ許す。
//   それ以外（押す・打つ・手伝いの関数・戻る・読み直し・時計を進める・答えを放す・画面の確かめの後 など）は全部 expectArrived（tests/_lib/arrive.ts）を使う。
//   not.toHaveURL（離れたこと）は止めない
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { TESTS, statements } from "./wait-class";

/** 生の toHaveURL の文の始まり */
const RAW_URL = /^await expect\(\w+(?:\.\w+)*(?:,[^;]*?)?\)\.toHaveURL\(/;
/** 許す前の文：goto で開いた直後 */
const GOTO = /\.goto\(/;
/** 切る段の cut.shapes に入れる形（PM に返す rx と同じ字）：前の行に .goto( が無い行の次の行の生の toHaveURL */
export const RAW_AFTER_NON_GOTO =
  /^(?![^\n]*\.goto\()[^\n]*\n[ \t]*await expect\(\w+(?:\.\w+)*(?:,[^\n]*?)?\)\.toHaveURL\(/gm;
const ARRIVED = /\bawait expectArrived\(/g;

/** goto の直後でない生の toHaveURL の行（1 から数える・注釈の外・文の単位） */
export function rawUrl(text: string): number[] {
  const st = statements(text);
  return st.flatMap((s, i) => (RAW_URL.test(s.text) && !GOTO.test(st[i - 1]?.text ?? "") ? [s.line] : []));
}
export const arrivedCount = (text: string): number =>
  statements(text).reduce((n, s) => n + [...s.text.matchAll(ARRIVED)].length, 0);

/** 受け持ちの spec（apps/web/tests からの道）の、無いファイル・goto の直後でない生の toHaveURL（<道>:<行>）・expectArrived の数 */
export function groupArrive(files: readonly string[]): { missing: string[]; bad: string[]; arrived: number } {
  const missing = files.filter((f) => !existsSync(join(TESTS, f)));
  const texts = files
    .filter((f) => existsSync(join(TESTS, f)))
    .map((f) => ({ f, t: readFileSync(join(TESTS, f), "utf8") }));
  return {
    missing,
    bad: texts.flatMap(({ f, t }) => rawUrl(t).map((l) => `${f}:${l}`)),
    arrived: texts.reduce((n, { t }) => n + arrivedCount(t), 0),
  };
}
