// K-1378（親）・K-1379〜K-1384「画面の試験が、poll せずにその場で作り物の口の数を数えて 1 回以上を期待する（類 ①）・移った先が一瞬しか無い道を URL で待つ（類 ⑥）」を字で見つける道具（K-1379 の字の検査と K-1380〜K-1384 の受け持ちの検査が使う・ブラウザなし）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（.ticket-flow/out/flaky/root.md の ① と ⑥・K-1375 の申し送り・K-1376 の K1008-UI-008）:
//   ① 作り物の口の記録・数を poll せずにその場で 1 回読み、1 件以上か中身を期待する。頼みが口に着く前に読むと 0 件・空で落ちる
//      （速い回は緑・遅い回だけ赤）。決まりは場所を問わない 1 つ（下の readNow の注）：読む expect は必ず expect.poll
//      （か、直前の文が同じ口の waitForResponse/Request）。0・空・not を期待する文は「来ないこと」を見るので poll にしない。
//      どの確かめ・操作の後かは条件にしない（画面の確かめは頼みの到着を確かめない・root.md の ①）
//   ⑥ 移った先の頁が、作り物の無い口で弾かれてすぐ別の道（運営のログイン）へ移すのに、移った先を URL だけで待つ。
//      移った先にいるのは一瞬なので toHaveURL / waitForURL が取りこぼす。移った先が自分で別の道へ移す頁の家族ごとに、
//      その頁が読む口を作り物で返す印（下の FAMILIES）を試験のファイルが持つ
// 限り：① は文の字だけを見る（読みの字は名前の終わりで見分ける。1 段の名前の長さ rows.length・! と ?. を挟む長さ・呼ばない count は読みにしない）。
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

/** ① の決まり（1 つ・場所を問わない。K-1379 のレビューの申し送り・代表「形を並べず 1 つの決まりで止める」・PM 2026-11-30）：
 *  作り物の口の記録・数を読んで 1 件以上か中身を期待する expect( / expect.soft( の文は、必ず expect.poll にする
 *  （か、直前の文が waitForResponse / waitForRequest で同じ口の答えを待った文）。0・空・not を期待する文は除く。
 *  どの確かめ・どの操作の後かは条件にしない（見えた後・押した後・poll で 1 件を待った後の中身の読みも poll にする）。
 *  読みの字（字・正規表現の字を落としてから、expect の最初の引数で見る）：
 *    ・calls / Calls / bodies / Bodies で終わる名前（.calls・.bodies・calls(…)・bodies[0]・m.listCalls・m.setupBodies・読む関数 saveCalls(mk)）。鍵の calls: は外す
 *    ・count / Count で終わる名前の呼び（mk.count(…)・count(m, …)・await loc.count()）。呼ばない count（画面の要素の名前）は外す
 *    ・小文字で始まる 2 段以上の名前の長さ（d.deletes.length・mk.sw.switches.length。! と ?. を挟む名前は外す）
 *  記録を別の名前に入れる文（const|let x = … で右辺に calls/Calls/bodies/Bodies で終わる名前があり、右辺が .length か count の呼びで終わらない）も数える
 *  （名前に入れて後で読むと poll にできない。読みは poll の中で）。
 *  記録を読む関数（const <f> = (…) => … の右辺に calls/Calls/bodies/Bodies で終わる名前がある・.push(・+= などの書き・typeof・鍵の calls: は外す）の名前は calls / Calls / bodies / Bodies / count / Count で
 *  終える（終えない名前は上の読みの字に当たらないので、定めた文を数える）。
 *  外す期待：.not.（not の 0・空 not.toBe(0)・not.toHaveLength(0) は 1 件以上なので数える）・toBeGreaterThanOrEqual(0)・toBeUndefined()/toBeNull()/toBeFalsy()（引数に [n]・.at(・.find( が無いとき）・
 *    toBe/toEqual/toStrictEqual/toHaveLength の 0・[]・0 か [] だけの並び（引数に [n]・.at(・.find( が無いとき。あれば中身の読み）・.some(…)/.includes(…) の toBe(false)。
 *  塊の中も同じ（toPass の塊の中の expect も数える・poll の塊の中で記録を名前に入れる文も数える。poll の中は式で読む）。 .ticket-flow/local.yaml の cut.shapes の ① の 2 行（expect の読み・名前に入れる文）が同じ決まりを字で当てる */
const EXPECT_START = /(?<![.\w$])expect(?:\.soft)?\(/g;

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

/** 字（' " `）と正規表現の字を "" にする（読みの字を字の中から拾わない） */
const bare = (s: string): string =>
  s
    .replace(/(["'`])(?:\\.|(?!\1)[^\\])*\1/g, '""')
    .replace(/(^|[(,=:[!&|?{};])\s*\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\\n])+\/[a-z]*/g, '$1""');

/** 読みの字（上の注のとおり） */
export const READ =
  /(?<![\w$])[\w$]*(?:calls|Calls|bodies|Bodies)\b(?!\s*:)|(?<![\w$])[\w$]*(?:count|Count)\(|(?<![\w$.!?])[a-z_$][\w$]*(?:\.[\w$]+)+\.length\b/;
/** 記録の名前（別名の文と読む関数で見る） */
const RECORD = /(?<![\w$])[\w$]*(?:calls|Calls|bodies|Bodies)\b(?!\s*:)/;
/** 記録に書く形（読む関数にしない）：.push(・数を足す・入れる・typeof の型 */
const WRITE =
  /\btypeof\s+[\w$]+|[\w$]*(?:calls|Calls|bodies|Bodies)(?:\[[^\]]*\]|[!?]?\.[\w$]+)*(?:\.push\(|\s*(?:\+\+|--|[-+*]?=(?![=>])))/g;
const READER_NAME = /(?:calls|Calls|bodies|Bodies|count|Count)$/;
const ALIAS = /^(?:export\s+)?(?:const|let)\s+([\w$]+|\{[^}]*\}|\[[^\]]*\])\s*(?::[^=]+)?=(?![=>])\s*(.+?);?$/;
const FN_RHS = /^(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*(?::[^=]+)?=>|^(?:async\s+)?function\b/;
const ZERO = /^(?:0|\[\s*\]|\[\s*(?:(?:0|\[\s*\])\s*,\s*)*(?:0|\[\s*\])\s*,?\s*\])$/;
const ITEM = /\[\s*\d+\s*\]|\.(?:at|find)\(/;

/** 比べ方 tail（expect(…) の後ろ）が 1 件以上・中身を期待するか（0・空・not・下限 0・無いことは false） */
function wantsSome(arg: string, tail: string): boolean {
  const m = /^\.(not\.)?(\w+)\(/.exec(tail);
  if (!m) return false;
  const name = m[2]!;
  const end = closeOf(tail, m[0].length - 1);
  const want = tail.slice(m[0].length, end < 0 ? undefined : end).trim();
  // not は来ないことを見るので外す。ただし not の 0・空（not.toBe(0)・not.toHaveLength(0)）は 1 件以上を期待する
  if (m[1]) return /^(?:toBe|toEqual|toStrictEqual|toHaveLength)$/.test(name) && ZERO.test(want);
  const item = ITEM.test(arg);
  if (name === "toBeGreaterThanOrEqual" && want === "0") return false;
  if (/^(?:toBeUndefined|toBeNull|toBeFalsy)$/.test(name) && !item) return false;
  if (/^(?:toBe|toEqual|toStrictEqual|toHaveLength)$/.test(name) && ZERO.test(want) && !item) return false;
  if (name === "toBe" && want === "false" && /\.(?:some|includes)\(.*\)$/.test(arg)) return false;
  return true;
}

/** ① の決まりに当たる文の行（上の注）。直前の文が waitForResponse / waitForRequest で、同じ記録の名前の頭を持てば外す */
/** 名前に入れる文の見分け：読む関数の名前が読みの名前で終わらない（reader）・記録を別の名前に入れる（alias）・どちらでもない（null）・名前に入れる文でない（undefined） */
function nameKind(t: string): "reader" | "alias" | null | undefined {
  const a = ALIAS.exec(t);
  if (!a || /(?<![\w$.])expect(?:\.soft)?\(/.test(a[2]!)) return undefined;
  const rhs = bare(a[2]!).trim();
  if (FN_RHS.test(rhs)) {
    const name = /^[\w$]+$/.test(a[1]!) ? a[1]! : "";
    return name && RECORD.test(rhs.replace(WRITE, "")) && !READER_NAME.test(name) ? "reader" : null;
  }
  return RECORD.test(rhs) && !/(?:\.length|(?:count|Count)\([^()]*(?:\([^()]*\)[^()]*)*\))(?:\s*\?\?\s*0)?$/.test(rhs)
    ? "alias"
    : null;
}

/** 記録を読む関数の名前が読みの名前（calls・Calls・bodies・Bodies・count・Count）で終わらない文の行（spec と作り物の口の道具の両方で見る） */
export function readerNames(text: string): number[] {
  return statementsWithEnd(text)
    .filter((s) => nameKind(s.text) === "reader")
    .map((s) => s.line);
}

export function readNow(text: string): number[] {
  const code = stripComments(text);
  const st = statementsWithEnd(text);
  const lines = code.split("\n");
  /** 文 s の i 番目の expect( が在る行（文の字は行をつないだ物なので、同じ順で行の字から数える） */
  const lineOf = (s: St, i: number): number => {
    let n = 0;
    for (let l = s.line; l <= s.end; l++) {
      n += [...(lines[l - 1] ?? "").matchAll(EXPECT_START)].length;
      if (n > i) return l;
    }
    return s.line;
  };
  const bad = new Set<number>();
  st.forEach((s, k) => {
    const kind = nameKind(s.text);
    if (kind !== undefined) {
      if (kind) bad.add(s.line);
      return;
    }
    [...s.text.matchAll(EXPECT_START)].forEach((m, i) => {
      const open = m.index! + m[0].length - 1;
      const close = closeOf(s.text, open);
      if (close < 0) return;
      const arg = firstArg(s.text, open, close);
      if (/^async\b/.test(arg) || !READ.test(bare(arg))) return;
      if (!wantsSome(arg, s.text.slice(close + 1))) return;
      const prev = st[k - 1]?.text ?? "";
      const head = /^(?:await\s+)?([\w$]+)/.exec(arg.replace(/^[^\w$]+/, ""))?.[1];
      if (
        /waitFor(?:Response|Request)\(/.test(prev) &&
        head &&
        new RegExp(`(?<![\\w$.])${head.replace(/\$/g, "\\$")}\\b`).test(prev)
      )
        return;
      bad.add(lineOf(s, i));
    });
  });
  return [...bad].sort((x, y) => x - y);
}

/** ① を直した形：着くのを poll で待ってから数える */
export const COUNT_POLL = /expect\s*\.poll\(\s*\(\)\s*=>\s*\w+(?:\.\w+)*\.count\(/g;
export function countPoll(text: string): number {
  return statements(text).reduce((n, s) => n + [...s.text.matchAll(COUNT_POLL)].length, 0);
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
  const bad = texts.flatMap(({ f, t }) => readNow(t).map((l) => `${f}:${l}`));
  const polls = texts.reduce((n, { t }) => n + countPoll(t), 0);
  return { missing, bad, polls };
}
