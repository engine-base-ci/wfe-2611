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
/** 許す前の文：goto で開いた直後（字の中の .goto( は数えない・rx と同じ） */
const GOTO = /\.goto\(/;
const STRINGS = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g;
const codeOf = (t: string): string => t.replace(STRINGS, '""');
/** 切る段の cut.shapes に入れる rx（PM に返す字そのもの・Python の re と JS の RegExp で同じに動く・字の ` は \x60 と書く）。rawUrl と同じ所を当てる：
 *  文の終わりの行（コードが ; { } で終わる・後ろの // の注釈は見ない）の次から前の文（折れていてよい・空の行と注釈の行を含む）が続き、
 *  前の文のコード（字の中と // の注釈の外）に .goto( が無く、その後に空の行・注釈の行だけを挟んで生の toHaveURL の行が来る。
 *  当てる所は「前の文の 1 つ前の文の終わりの行」（先読みで当てるので、続けて 2 つある生の toHaveURL も 2 つと数える）。
 *  限り（rawUrl と rx の両方）：1 行に 2 文（`await page.goto("/a"); await a.click();`）の次の行は前の文が goto に見えて数えない。
 *  rx だけの限り（rx は数えず rawUrl は赤）：ファイルの 1 文目の次・間に塊の注釈・前の文が複数行のテンプレート字・前の文に引用符を含む正規表現の字（/it's/）・CRLF の行。
 *  どれも fbe5d1bfcd と今の木で 0 か所 */
const C = String.raw`(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\x60(?:[^\x60\\\n]|\\.)*\x60|\\.|/(?![/*])|[^\n"'\x60\\/])`;
const END = String.raw`${C}*[;{}][ \t]*(?://[^\n]*)?\n`;
const MID = String.raw`(?!${END})[^\n]*\n`;
const GAP = String.raw`[ \t]*(?://[^\n]*)?\n`;
const RAW = String.raw`[ \t]*await expect\(\w+(?:\.\w+)*(?:,[^\n]*?)?\)\.toHaveURL\(`;
export const RAW_AFTER_NON_GOTO_SRC = String.raw`^${END}(?=(?!(?:${MID})*?${C}*\.goto\()(?:${MID})*${END}(?:${GAP})*${RAW})`;
export const RAW_AFTER_NON_GOTO = new RegExp(RAW_AFTER_NON_GOTO_SRC, "gm");
const ARRIVED = /\bawait expectArrived\(/g;

/** goto の直後でない生の toHaveURL の行（1 から数える・注釈の外・文の単位） */
export function rawUrl(text: string): number[] {
  const st = statements(text);
  return st.flatMap((s, i) => (RAW_URL.test(s.text) && !GOTO.test(codeOf(st[i - 1]?.text ?? "")) ? [s.line] : []));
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
