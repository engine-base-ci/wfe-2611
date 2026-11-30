// K-1378（親）・K-1379〜K-1384「画面の試験が、poll せずにその場で作り物の口の数を数えて 1 回以上を期待する（類 ①）・移った先が一瞬しか無い道を URL で待つ（類 ⑥）」を字で見つける道具（K-1379 の字の検査と K-1380〜K-1384 の受け持ちの検査が使う・ブラウザなし）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（.ticket-flow/out/flaky/root.md の ① と ⑥・K-1375 の申し送り・K-1376 の K1008-UI-008）:
//   ① 押した後・開いた後に、作り物の口の数（mk.count("…") など）を poll せずに 1 回で数え、1 回以上を期待する。
//      頼みが口に着く前に数えると 0 で落ちる（速い回は緑・遅い回だけ赤）。数えてよい形は expect.poll で着くのを待つ形だけ
//      （0 と比べる形 toBe(0)・toEqual(0) は「来ないこと」を見るので poll にできない。この試験の外）。
//      v1.0.1 の K-1357・K-1360 の字の検査（test/_lib/count-wait.ts）は「操作の直後（間に待つ確かめが無い）」の数えと記録の配列を見る。
//      この試験は数えの形そのもの（前に画面の確かめがあっても・文の途中の expect でも）を見る。画面の確かめは頼みの到着を確かめない（root.md の ①）
//   ⑥ 移った先の頁が、作り物の無い口で弾かれてすぐ別の道（運営のログイン）へ移すのに、移った先を URL だけで待つ。
//      移った先にいるのは一瞬なので toHaveURL / waitForURL が取りこぼす。移った先が自分で別の道へ移す頁の家族ごとに、
//      その頁が読む口を作り物で返す印（下の FAMILIES）を試験のファイルが持つ
// 限り：① は 1 文の字の形だけを見る（数の字の無い名前と比べる形 toBe(before) は「増えない」を見るので外す・数を変数に入れてから比べる形・関数で包んだ数え・記録の配列の長さは見ない。長さは K-1360 が見る）。
//   ⑥ はファイルの単位で印を見る（同じファイルの別の試験が印を持てば通る）。URL を定数・変数で渡す待ちは見ない（道の字が文に無い）。
//   家族は画面のコードの字「/<家族>/login」（router.replace・定数・href・redirect のどれでも）から拾い、表に無い家族が出たら赤
//   （今は ops だけ。/login へ移すのは入っていない・切れた時だけで、作り物の口で答える試験では起きない）。注釈（// と /* */）は落としてから読む
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
export const TESTS = join(ROOT, "apps", "web", "tests");
export const APP_DIRS = ["features", "app", "components", "lib"].map((d) => join(ROOT, "apps", "web", d));

/** 下の名前で終わるファイルを全部（node_modules は見ない） */
export function walk(dir: string, ends: RegExp, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n.startsWith(".")) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, ends, out);
    else if (ends.test(n)) out.push(p);
  }
  return out;
}

/** 注釈を落とす（1 回の走査）：字（' " `）の中はそのまま・// から行の終わりまでは空・塊の注釈（/* から *\/ まで）は改行を残して空。
 *  字の中の // と /*、行の注釈の中の /* は注釈の始まりにしない。字の外の \ は正規表現の中だけと読み、次の 1 字を飛ばす（/\/api\// の \/） */
export function stripComments(text: string): string {
  let out = "";
  let q = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    const n = text[i + 1];
    if (q) {
      out += c;
      if (c === "\\" && n !== undefined) out += text[++i]!;
      else if (c === q) q = "";
      continue;
    }
    if (c === "/" && n === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      if (i < text.length) out += "\n";
      continue;
    }
    if (c === "/" && n === "*") {
      const end = text.indexOf("*/", i + 2);
      const stop = end < 0 ? text.length : end + 2;
      out += text.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop - 1;
      continue;
    }
    if (c === "\\" && n !== undefined) {
      out += c + text[++i]!;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") q = c;
    out += c;
  }
  return out;
}

/** 行を文にまとめる（注釈を落とし、; { } で終わるまで・空の行は落とす）。文の字は空白を詰め、始まりの行の番号を持つ */
export function statements(text: string): { text: string; line: number }[] {
  const out: { text: string; line: number }[] = [];
  let buf: string[] = [];
  let at = 0;
  stripComments(text)
    .split("\n")
    .forEach((raw, i) => {
      const t = raw.trim();
      if (!t) return;
      if (!buf.length) at = i + 1;
      buf.push(t);
      if (/[;{}]$/.test(t)) {
        out.push({ text: buf.join(" ").replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")"), line: at });
        buf = [];
      }
    });
  return out;
}

/** ① の形：poll の外の expect( / expect.soft( で、最初の引数のどこかに <名前>.count( を持つ（await の数えは除く）文の比べ方を拾う。
 *  1 回以上を期待する比べ方：toBeGreaterThan・toBeTruthy・not.toBe(0)・not.toEqual(0)、toBe・toEqual・toBeGreaterThanOrEqual は期待の式に 1 以上の数の字がある形
 *  （1・before + 1・reread ? 2 : 1・[1, 1, 1]）。0 と比べる形と、数の字の無い名前だけと比べる形（toBe(before)：増えない＝来ないこと）は外す */
const EXPECT_START = /(?<![.\w])expect(?:\.soft)?\(/g;
const COUNT_IN = /(?<!await\s)\b\w+(?:\.\w+)*\.count\(/;

/** s の i（開きかっこの位置）から、対になる閉じかっこの位置（字の中のかっこは数えない）。無ければ -1 */
function closeOf(s: string, i: number): number {
  let d = 0;
  let q = "";
  for (let k = i; k < s.length; k++) {
    const c = s[k]!;
    if (q) {
      if (c === "\\") k++;
      else if (c === q) q = "";
    } else if (c === "'" || c === '"' || c === "`") q = c;
    else if (c === "(") d++;
    else if (c === ")" && --d === 0) return k;
  }
  return -1;
}

function expectsSome(tail: string): boolean {
  const m = /^\.(not\.)?(toBe|toEqual|toBeGreaterThanOrEqual|toBeGreaterThan|toBeTruthy)\(/.exec(tail);
  if (!m) return false;
  const argEnd = closeOf(tail, m[0].length - 1);
  const arg = tail.slice(m[0].length, argEnd < 0 ? undefined : argEnd).trim();
  if (m[1]) return (m[2] === "toBe" || m[2] === "toEqual") && arg === "0";
  if (m[2] === "toBeGreaterThan" || m[2] === "toBeTruthy") return true;
  return /\b[1-9]\d*\b/.test(arg);
}

export function countNow(text: string): number[] {
  return statements(text).flatMap((s) =>
    [...s.text.matchAll(EXPECT_START)]
      .filter((m) => {
        const open = m.index! + m[0].length - 1;
        const close = closeOf(s.text, open);
        if (close < 0) return false;
        return COUNT_IN.test(s.text.slice(open + 1, close)) && expectsSome(s.text.slice(close + 1));
      })
      .map(() => s.line),
  );
}
/** ① を直した形：着くのを poll で待ってから数える */
export const COUNT_POLL = /expect\.poll\(\(\) => \w+(?:\.\w+)*\.count\(/g;
export function countPoll(text: string): number {
  return statements(text).reduce((n, s) => n + [...s.text.matchAll(COUNT_POLL)].length, 0);
}

/** ① の広げた形：作り物の口の記録（<名前>.calls・<名前>.bodies）を poll せずに読み、1 件以上・中身を期待する文（K-1384 のレビュー）。
 *  外す：0 件・空の並びと比べる形・not（呼ばない）・すぐ前 2 文に口の答えを待つ確かめ（expect.poll・waitForResponse・waitForRequest・toPass）がある形 */
const RECORD = /(?<![.\w])expect\(\s*\w+(?:\.\w+)*\.(?:calls|bodies)\b/;
const RECORD_MATCH =
  /\)\.(not\.)?(toEqual|toStrictEqual|toHaveLength|toBe|toMatchObject|toContain|toContainEqual|toBeGreaterThan|toBeGreaterThanOrEqual|toBeTruthy|toBeDefined)\((.*)$/;
const ARRIVAL_WAIT = /expect\.poll|waitForResponse|waitForRequest|toPass\(/;
/** 作り物の口の記録でない <名前>.calls を読む spec（apps/web/tests からの道 → 訳） */
export const NOT_MOCK_RECORDS: Record<string, string> = {
  "k/k466-shell-badges.spec.ts":
    "detail.calls は速さの台帳（JSON のファイル）の読みで、作り物の口の記録ではない（試験の本体は async でない）",
};
export function recordNow(text: string, file = ""): number[] {
  if (file in NOT_MOCK_RECORDS) return [];
  const st = statements(text);
  return st.flatMap((s, k) => {
    if (s.text.includes("expect.poll") || !RECORD.test(s.text)) return [];
    const m = RECORD_MATCH.exec(s.text);
    if (!m || m[1]) return [];
    const arg = m[3]!.trim();
    if ((m[2] === "toEqual" || m[2] === "toStrictEqual") && /^\[\s*\]\)/.test(arg)) return [];
    if ((m[2] === "toHaveLength" || m[2] === "toBe") && /^0\)/.test(arg)) return [];
    const prev = st
      .slice(Math.max(0, k - 2), k)
      .map((x) => x.text)
      .join(" ");
    return ARRIVAL_WAIT.test(prev) ? [] : [s.line];
  });
}

/** ⑥ 移った先が自分で別の道へ移す頁の家族：家族の道で URL を待つファイルが持つ印（その頁が読む口を作り物で返す・注釈の外の字で見る） */
export const FAMILIES: Record<string, (code: string) => boolean> = {
  // 運営の外枠（features/F12/ops/ops-frame.tsx ほか）は外枠の口 GET /api/v1/ops/shell が 403 なら /ops/login へ移す（K-1376）。印は次のどれか：
  //   ・tests/k/ops-mock.ts の mockOps を import して呼ぶ（f10-ops-kit.ts の同じ名前の mockOps は外枠の口を返さないので数えない。signInOps も外枠を作り物にしない）
  //   ・外枠の口を当てる route（最初の引数に ops/shell の字）・口を全部受ける route（最初の引数が /\/api\// か "**/api/**"）
  ops: (code) =>
    (/import\s*\{[^}]*\bmockOps\b[^}]*\}\s*from\s*["'](?:\.\.?\/)+(?:k\/)?ops-mock["']/.test(code) &&
      /\bmockOps\(/.test(code)) ||
    /\.route\(\s*[^,]*?ops\\?\/\(?shell/.test(code) ||
    /\.route\(\s*(?:\/\\\/api\\\/\/|["'`]\*\*\/api\/\*\*["'`])\s*,/.test(code),
};
const URL_WAIT = /(?:toHaveURL|waitForURL|expectArrived)\(/;

/** ⑥：ファイルの中で家族の道（/<家族>/login 以外）を URL で待つ文（改行した待ちも 1 文）と、そのファイルが印を持つか */
export function familyWaits(text: string): { family: string; lines: number[]; marked: boolean }[] {
  const st = statements(text);
  const code = stripComments(text);
  return Object.entries(FAMILIES).map(([family, mark]) => {
    const at = new RegExp(`\\\\?/${family}\\b`);
    const login = new RegExp(`${family}\\\\?/login`);
    const hit = st
      .filter((s) => URL_WAIT.test(s.text) && !/\.not\./.test(s.text) && at.test(s.text) && !login.test(s.text))
      .map((s) => s.line);
    return { family, lines: hit, marked: mark(code) };
  });
}

/** 画面のコードが持つ字「/<家族>/login」の家族（移す行き先・定数・href・redirect のどれでも・注釈の外） */
export function familiesInApp(text: string): string[] {
  const out = new Set<string>();
  for (const m of stripComments(text).matchAll(/[`"']\/(\w+)\/login\b/g)) out.add(m[1]!);
  return [...out];
}

/** apps/web/tests の spec の全部（絶対の道） */
export const allSpecs = (): string[] => walk(TESTS, /\.spec\.ts$/);
/** ROOT からの道 */
export const rel = (p: string): string => relative(ROOT, p);

/** 受け持ちの spec（apps/web/tests からの道）の、無いファイル・poll せずに数える所（<道>:<行>）・poll で待って数える文の数 */
export function groupCheck(files: readonly string[]): { missing: string[]; bad: string[]; polls: number } {
  const missing = files.filter((f) => !existsSync(join(TESTS, f)));
  const texts = files
    .filter((f) => existsSync(join(TESTS, f)))
    .map((f) => ({ f, t: readFileSync(join(TESTS, f), "utf8") }));
  const bad = texts.flatMap(({ f, t }) => countNow(t).map((l) => `${f}:${l}`));
  const polls = texts.reduce((n, { t }) => n + countPoll(t), 0);
  return { missing, bad, polls };
}
