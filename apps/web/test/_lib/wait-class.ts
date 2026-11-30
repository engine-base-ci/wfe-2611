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
    // 正規表現の字（前の字が ( , = : [ ! & | ? { } ; か行の頭の /…/）は、中の引用符を字の始まりにしない（[…] の中の / も終わりにしない）
    if (c === "/" && /(?:^|[(,=:[!&|?{};]|\breturn)\s*$/.test(out.slice(-40))) {
      let k = i + 1;
      let cls = false;
      for (; k < text.length && text[k] !== "\n"; k++) {
        const ch = text[k]!;
        if (ch === "\\") k++;
        else if (ch === "[") cls = true;
        else if (ch === "]") cls = false;
        else if (ch === "/" && !cls) break;
      }
      if (k < text.length && text[k] === "/") {
        out += text.slice(i, k + 1);
        i = k;
        continue;
      }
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
/** ① の見えた直後の形（K-1391 の精査 R8・代表「1 つの決まりで止める」・.ticket-flow/local.yaml の cut.shapes の 1 つ目と同じ決まり）：
 *  画面の確かめ（文の終わりが .toBeVisible();）のすぐ次の文が poll の外の expect( / expect.soft( で始まり、字のどこかに count・calls・length の語を持つ
 *  （読む関数の呼び count(m, …)・記録の名前の .setupBodies.length・pathsOf(m)…length・名前と比べる toBe(opened) も）。
 *  expect(await …) の読み（await で読む関数 calls("…")・画面の数え locator.count()）も数える（cut.shapes と同じ・画面の数えは toHaveCount で待つ）。
 *  外す：0・空・not を期待する形（)\.toBe(0)・)\.toEqual([])・)\.toStrictEqual([])・)\.toHaveLength(0)・)\.not\.）。来ないことを見るので poll にしない（PM 2026-11-30）。
 *  countNow・recordNow が「<名前>.count(」「.calls・.bodies」の字と読む関数の本体で読みを見分けるのに対し、こちらは見えた直後の位置で語だけを見る
 *  （import した読む関数・別の名前の記録・.length の比べは前の 2 つが見ない）。文は注釈を落として数え、空の行と注釈の行は間に数えない。
 *  cut.shapes の行の字より広い所：間の空の行・注釈の行・行の終わりの注釈、expect( で折れた何行にもまたがる文（0・空・not は文の全部で見る） */
const VISIBLE_END = /\.toBeVisible\(\);$/;
const READ_START = /^expect(?:\.soft)?\(/;
const READ_WORD = /\b(?:count|calls|length)\b/;
const NONE_WANTED = /\)\.(?:toBe\(0\)|toEqual\(\[\]\)|toStrictEqual\(\[\]\)|toHaveLength\(0\))|\)\.not\./;
export function visibleThenRead(text: string): number[] {
  const st = statements(text);
  return st
    .filter((s, k) => k > 0 && VISIBLE_END.test(st[k - 1]!.text) && READ_START.test(s.text))
    .filter((s) => READ_WORD.test(s.text) && !NONE_WANTED.test(s.text))
    .map((s) => s.line);
}

/** ① を直した形：着くのを poll で待ってから数える */
export const COUNT_POLL = /expect\s*\.poll\(\s*\(\)\s*=>\s*\w+(?:\.\w+)*\.count\(/g;
export function countPoll(text: string): number {
  return statements(text).reduce((n, s) => n + [...s.text.matchAll(COUNT_POLL)].length, 0);
}

/** ① の広げた形：作り物の口の記録（<名前>.calls・<名前>.bodies）を poll せずに読み、1 件以上・中身を期待する所（K-1384 のレビュー・K-1379 の精査 4 回目）。
 *  読みの形：expect( / expect.soft( の最初の引数のどこか（包んだ読み (…)・JSON.stringify(…)・String(…)・[…, x.calls.length] も）に
 *  <名前>.calls|bodies（名前と .calls の間の ! ・?. も）がある文と、const|let <x> = <名前>.calls|bodies… の別名の文（別名を後の expect が
 *  1 件以上・中身で読むとき、別名の文の行を数える）。const before = <名前>.calls.length のような基準の数（右辺が .length で終わる）は別名にしない。
 *  外す：not（呼ばない）・toBeGreaterThanOrEqual(0)・上の限り（toBeLessThan…）・some(…)/includes(…) の toBe(false)/toBeFalsy・
 *  find(…)/[n] の toBeUndefined/toBeNull/toBeFalsy、引数が記録そのもの（[ と ( を持たない）か .length で終わるときだけの 0 件・空
 *  （toEqual([])・toStrictEqual([])・toHaveLength(0)・toBe(0)・toEqual(0)・toStrictEqual(0)）。[n]・プロパティ・find・filter(…)[n] の後の 0 は中身の読み。
 *  待った後：前の文を遡り、同じ <名前>. を持つ待ち（expect.poll の塊・expect(async () => {…}).toPass( の塊・waitForResponse/waitForRequest の文）に
 *  着けば外す。間の文は読みと画面の確かめ（await expect(…)・expectArrived）だけ。ほかの await の文・押す/入れる/移る文・試験の始まりで止まって赤。
 *  poll と toPass の塊の中の読みは外す */
const REC_G = /(?<![\w$.])([\w$]+)(?:[!?]?\.[\w$]+)*?[!?]?\.(?:calls|bodies)\b/g;
const ALIAS = /^(?:(?:const|let|var)\s+)?([\w$]+|\{[^}]*\}|\[[^\]]*\])\s*(?::[^=]+)?=(?![=>])\s*(.+?);?$/;
const ACTION =
  /\.(?:click|dblclick|fill|press|pressSequentially|type|check|uncheck|setChecked|selectOption|setInputFiles|goto|reload|goBack|goForward|tap|dispatchEvent|dragTo|hover|focus|blur|clear)\(/;
const TEST_START =
  /(?<![\w$.])(?:test|it)(?:\.(?:only|skip|fixme|fail|serial))?\(\s*["'`]|\b(?:beforeEach|beforeAll)\(/;
/** 試験の外の関数の頭（遡りはここで止まる） */
const FN_START =
  /^(?:export\s+)?(?:async\s+)?function\b|^(?:export\s+)?(?:const|let)\s+[\w$]+\s*(?::[^=]+)?=\s*(?:async\s*)?\([^)]*\)[^=]*=>\s*\{$/;
const QUIET_AWAIT = /^await (?:expect(?:\.soft)?\(|expectArrived\()/;
/** 作り物の口の記録でない <名前>.calls を読む spec（apps/web/tests からの道 → 名前と訳）。外すのはその名前の読みだけ */
export const NOT_MOCK_RECORDS: Record<string, { names: string[]; why: string }> = {
  "k/k466-shell-badges.spec.ts": {
    names: ["s", "detail"],
    why: "s と detail は速さの台帳（perf_budget.json）を by.get(<道>) で引いた値で、calls はその道の頁が呼ぶ口の一覧（JSON のファイル）。作り物の口の記録ではない",
  },
};

type St = { text: string; line: number; end: number };
/** statements と同じまとめ方で、文の終わりの行も持つ */
function statementsWithEnd(text: string): St[] {
  const out: St[] = [];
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
        out.push({
          text: buf.join(" ").replace(/\s+/g, " ").replace(/\(\s+/g, "(").replace(/\s+\)/g, ")"),
          line: at,
          end: i + 1,
        });
        buf = [];
      }
    });
  return out;
}

/** 待ちの塊（expect.poll(…) と expect(async … ).toPass(…)）の行の範囲と字 */
function waitBlocks(code: string): { from: number; to: number; text: string }[] {
  const lineAt = (i: number) => code.slice(0, i).split("\n").length;
  const out: { from: number; to: number; text: string }[] = [];
  for (const m of code.matchAll(/(?<![\w$.])expect(\s*\.poll)?\(/g)) {
    const open = m.index! + m[0].length - 1;
    const close = closeOf(code, open);
    if (close < 0) continue;
    const isPoll = !!m[1];
    if (!isPoll) {
      if (!/^\s*async\b/.test(code.slice(open + 1)) || !/^\s*\.toPass\(/.test(code.slice(close + 1))) continue;
    }
    out.push({ from: lineAt(m.index!), to: lineAt(close), text: code.slice(m.index!, close + 1) });
  }
  return out;
}

/** 最初の引数（上の段の , までの字） */
function firstArg(s: string, open: number, close: number): string {
  let d = 0;
  let q = "";
  for (let k = open + 1; k < close; k++) {
    const c = s[k]!;
    if (q) {
      if (c === "\\") k++;
      else if (c === q) q = "";
    } else if (c === "'" || c === '"' || c === "`") q = c;
    else if ("([{".includes(c)) d++;
    else if (")]}".includes(c)) d--;
    else if (c === "," && d === 0) return s.slice(open + 1, k).trim();
  }
  return s.slice(open + 1, close).trim();
}

/** 上の段の , で分けた要素（[ … ] の中身） */
function elements(lit: string): string[] | null {
  const t = lit.trim();
  if (!t.startsWith("[") || closeOf(t.replace(/\[/g, "(").replace(/\]/g, ")"), 0) !== t.length - 1) return null;
  const out: string[] = [];
  let d = 0;
  let q = "";
  let from = 1;
  for (let k = 1; k < t.length - 1; k++) {
    const c = t[k]!;
    if (q) {
      if (c === "\\") k++;
      else if (c === q) q = "";
    } else if (c === "'" || c === '"' || c === "`") q = c;
    else if ("([{".includes(c)) d++;
    else if (")]}".includes(c)) d--;
    else if (c === "," && d === 0) {
      out.push(t.slice(from, k).trim());
      from = k + 1;
    }
  }
  const last = t.slice(from, t.length - 1).trim();
  if (last) out.push(last);
  return out;
}

/** 記録そのもの（並びのまま）か数か：[n]・find(…) の後（1 件の中身）でない。?? [] の付いた形も記録そのもの */
const plainOf = (arg: string): boolean =>
  /\.length$/.test(arg) ||
  !(/(?:\[[^\]]*\]|\.at\([^)]*\))(?:[!?]?\.[\w$]+|!)*(?:\s*as\s+.+)?$/.test(arg) || /\.find\(/.test(arg));
const EMPTY = /^(?:\[\s*\]|0)$/;

/** 引数 arg と比べ方 tail（expect(…) の後ろ）が、1 件以上・中身を期待するか（来ないこと・0 件・上の限りは false）。
 *  引数と期待がどちらも並びの字（[a, b] と [x, y]）なら、記録を持つ要素ごとに見る（どれか 1 つが 1 件以上・中身なら true） */
function expectsRecord(
  arg: string,
  tail: string,
  isRec: (t: string) => boolean,
  isCount: (t: string) => boolean = () => false,
): boolean {
  const m = /^\.(not\.)?(\w+)\(/.exec(tail);
  if (!m || m[1]) return false;
  const name = m[2]!;
  const argEnd = closeOf(tail, m[0].length - 1);
  const want = tail.slice(m[0].length, argEnd < 0 ? undefined : argEnd).trim();
  const ea = elements(arg);
  const ew = elements(want);
  if (ea && ew && ea.length === ew.length && /^(?:toEqual|toStrictEqual)$/.test(name))
    return ea.some((a, i) => isRec(a) && one(a.replace(/\s*\?\?\s*\[\s*\]$/, ""), name, ew[i]!, isCount(a)));
  return one(arg.replace(/\s*\?\?\s*\[\s*\]$/, ""), name, want, isCount(arg));
}
function one(arg: string, name: string, want: string, isCount: boolean): boolean {
  const plain = plainOf(arg);
  if (name === "toBeGreaterThanOrEqual" && want === "0") return false;
  // 数の字の無い名前と比べる形（toBe(before)・toBe(after)）は「増えない」を見る（countNow と同じ）
  // 名前と比べて外すのは、引数が数（.length で終わる・数を返す読む関数の呼び）で、名前が true・false・null・undefined・大文字の定数でないときだけ
  if (
    isCount &&
    /^(?:toBe|toEqual|toStrictEqual)$/.test(name) &&
    /^[a-z_$][\w$]*(?:\.[\w$]+)*$/.test(want) &&
    !/^(?:true|false|null|undefined)$/.test(want) &&
    !/\d/.test(want)
  )
    return false;
  if (/^toBeLessThan(?:OrEqual)?$/.test(name) && plain) return false;
  if ((name === "toBe" && want === "false") || name === "toBeFalsy")
    if (/\.(?:some|includes)\(.*\)$/.test(arg)) return false;
  if (/^(?:toBeUndefined|toBeNull|toBeFalsy)$/.test(name) && (plain || /(?:\.find\(.*\)|\[\d+\])$/.test(arg)))
    return false;
  if (plain && /^(?:toEqual|toStrictEqual|toHaveLength|toBe)$/.test(name) && EMPTY.test(want)) {
    if (name === "toHaveLength" || name === "toBe") return want !== "0";
    return false;
  }
  return true;
}

/** s の i（開きの字 o の位置）から対になる閉じ c の位置（字の中は数えない）。無ければ -1 */
function closeAt(s: string, i: number, o: string, c: string): number {
  let d = 0;
  let q = "";
  for (let k = i; k < s.length; k++) {
    const ch = s[k]!;
    if (q) {
      if (ch === "\\") k++;
      else if (ch === q) q = "";
    } else if (ch === "'" || ch === '"' || ch === "`") q = ch;
    else if (ch === o) d++;
    else if (ch === c && --d === 0) return k;
  }
  return -1;
}
/** 上の段の , で分ける（a の中身・かっこの外の字） */
function splitTop(a: string): string[] {
  const out: string[] = [];
  let d = 0;
  let q = "";
  let from = 0;
  for (let k = 0; k < a.length; k++) {
    const c = a[k]!;
    if (q) {
      if (c === "\\") k++;
      else if (c === q) q = "";
    } else if (c === "'" || c === '"' || c === "`") q = c;
    else if ("([{<".includes(c)) d++;
    else if (")]}>".includes(c)) d--;
    else if (c === "," && d === 0) {
      out.push(a.slice(from, k).trim());
      from = k + 1;
    }
  }
  if (a.slice(from).trim()) out.push(a.slice(from).trim());
  return out;
}
/** 記録を読む関数（const <f> = (…) => … ・function <f>(…) の本体が <名前>.calls|bodies を読む）：引数を読むなら その位置、外の名前を読むならその名前。
 *  記録を作る関数（本体が .calls.push(・calls: の字・その名前を本体の中で作る）は読む関数にしない */
type Reader = { param: number; root: string; count: boolean };
function readersOf(code: string, skip: Set<string>): Map<string, Reader> {
  const out = new Map<string, Reader>();
  const heads = [
    ...code.matchAll(
      /(?<![\w$.])(?:const|let)\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?:async\s*)?\(([^)]*)\)\s*(?::[^=\n]*?)?=>/g,
    ),
    ...code.matchAll(/(?<![\w$.])function\s+([\w$]+)\s*(?:<[^>]*>)?\(([^)]*)\)[^{]*/g),
  ];
  for (const m of heads) {
    let i = m.index! + m[0].length;
    while (/\s/.test(code[i] ?? "")) i++;
    let body: string;
    if (code[i] === "{") body = code.slice(i, closeAt(code, i, "{", "}") + 1 || undefined);
    else {
      const semi = code.slice(i).search(/;\s*\n|\n\s*\n/);
      body = code.slice(i, semi < 0 ? undefined : i + semi);
    }
    if (/\.(?:calls|bodies)(?:[!?]?\.[\w$]+)*\.push\(|\b(?:calls|bodies)\s*:/.test(body)) continue;
    const params = splitTop(m[2]!).map((x) => /^[\w$]+/.exec(x)?.[0] ?? "");
    const r = [...body.matchAll(REC_G)].map((x) => x[1]!).find((x) => !skip.has(x));
    if (!r || new RegExp(`(?:const|let|var)\\s+${r.replace(/\$/g, "\\$")}\\b`).test(body)) continue;
    out.set(m[1]!, { param: params.indexOf(r), root: r, count: /\.length\s*;?\s*\}?\s*$/.test(body.trim()) });
  }
  return out;
}

export function recordNow(text: string, file = ""): number[] {
  const skipNames = new Set(NOT_MOCK_RECORDS[file]?.names ?? []);
  const code = stripComments(text);
  const blocks = waitBlocks(code);
  const inBlock = (s: St) => blocks.find((b) => s.line <= b.to && s.end >= b.from);
  const st = statementsWithEnd(text);
  const readers = readersOf(code, skipNames);
  const callRx = readers.size
    ? new RegExp(`(?<![\\w$.])(${[...readers.keys()].map((n) => n.replace(/\$/g, "\\$")).join("|")})\\(`, "g")
    : null;
  /** 記録を読む名前：<名前>.calls|bodies の頭と、読む関数の呼び（引数を読むならその実引数の頭・外の名前ならその名前） */
  const roots = (t: string): string[] => {
    const out = [...t.matchAll(REC_G)].map((m) => m[1]!).filter((r) => !skipNames.has(r));
    if (callRx)
      for (const m of t.matchAll(callRx)) {
        const rd = readers.get(m[1]!)!;
        if (rd.param < 0) out.push(rd.root);
        else {
          const open = m.index! + m[0].length - 1;
          const close = closeAt(t, open, "(", ")");
          const a = splitTop(t.slice(open + 1, close < 0 ? undefined : close))[rd.param];
          const head = a && /^[\w$]+/.exec(a)?.[0];
          if (head) out.push(head);
        }
      }
    return out;
  };
  /** 数の読み：.length で終わるか、数を返す読む関数の呼びだけ（toBe(before) と比べて「増えない」を見る形を外すため） */
  const isCount = (t: string): boolean => {
    const a = t.trim();
    if (/\.length$/.test(a)) return true;
    const m = /^([\w$]+)\(/.exec(a);
    return !!m && !!readers.get(m[1]!)?.count && closeAt(a, m[0].length - 1, "(", ")") === a.length - 1;
  };
  /** k 番目の文の前を遡り、同じ名前 root を持つ待ちに着くか */
  const waited = (k: number, root: string): boolean => {
    const has = new RegExp(`(?<![\\w$.])${root.replace(/\$/g, "\\$")}[!?]?\\.`);
    for (let j = k - 1; j >= 0; j--) {
      const p = st[j]!;
      const b = inBlock(p);
      if (b) {
        if (has.test(b.text) || roots(b.text).includes(root)) return true;
        continue;
      }
      if (/waitFor(?:Response|Request)\(/.test(p.text)) {
        if (has.test(p.text)) return true;
        return false;
      }
      if (TEST_START.test(p.text) || FN_START.test(p.text) || ACTION.test(p.text)) return false;
      if (/\bawait\b/.test(p.text) && !QUIET_AWAIT.test(p.text.replace(/^(?:const|let|var)\s+[^=]+=\s*/, "")))
        return false;
    }
    return false;
  };
  const alias = new Map<string, { line: number; root: string; ok: boolean }>();
  const bad = new Set<number>();
  st.forEach((s, k) => {
    if (TEST_START.test(s.text)) alias.clear();
    if (inBlock(s) || /expect\s*\.poll\(/.test(s.text)) return;
    const a = ALIAS.exec(s.text);
    if (a && !/^(?:if|for|while|return)\b/.test(s.text) && !/(?<![\w$.])expect(?:\.soft)?\(/.test(a[2]!)) {
      const names = [...a[1]!.matchAll(/[\w$]+(?=\s*(?:[,}\]=]|$))/g)].map((x) => x[0]);
      const rhs = a[2]!.trim();
      const direct = roots(rhs);
      const from = [...alias.entries()].find(([n]) =>
        new RegExp(`(?<![\\w$.])${n.replace(/\$/g, "\\$")}\\b`).test(rhs),
      );
      for (const n of names) alias.delete(n);
      if (
        direct.length &&
        !/\.length(?:\s*\?\?\s*0)?$/.test(rhs) &&
        !(/^([\w$]+)\(/.exec(rhs) && readers.get(/^([\w$]+)\(/.exec(rhs)![1]!)?.count) &&
        !/^(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>|^function\b/.test(rhs)
      )
        for (const n of names) alias.set(n, { line: s.line, root: direct[0]!, ok: waited(k, direct[0]!) });
      else if (from && !direct.length) for (const n of names) alias.set(n, from[1]);
      return;
    }
    for (const m of s.text.matchAll(/(?<![\w$.])expect(?:\.soft)?\(/g)) {
      const open = m.index! + m[0].length - 1;
      const close = closeOf(s.text, open);
      if (close < 0) continue;
      const arg = firstArg(s.text, open, close);
      if (/^async\b/.test(arg)) continue;
      const tail = s.text.slice(close + 1);
      const direct = roots(arg);
      if (direct.length) {
        if (expectsRecord(arg, tail, (t) => roots(t).length > 0, isCount) && !waited(k, direct[0]!)) bad.add(s.line);
        continue;
      }
      const bare = arg.replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""');
      for (const [n, v] of alias)
        if (
          new RegExp(`(?<![\\w$.])${n.replace(/\$/g, "\\$")}\\b`).test(bare) &&
          !v.ok &&
          expectsRecord(arg, tail, (t) => new RegExp(`(?<![\\w$.])${n.replace(/\$/g, "\\$")}\\b`).test(t))
        )
          bad.add(v.line);
    }
  });
  return [...bad].sort((x, y) => x - y);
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
