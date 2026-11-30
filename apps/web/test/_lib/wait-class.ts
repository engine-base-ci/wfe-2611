// K-1378（親）・K-1379〜K-1384「画面の試験が、poll せずにその場で作り物の口の数を数えて 1 回以上を期待する（類 ①）・移った先が一瞬しか無い道を URL で待つ（類 ⑥）」を字で見つける道具（K-1379 の字の検査と K-1380〜K-1384 の受け持ちの検査が使う・ブラウザなし）。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 揺れの形（.ticket-flow/out/flaky/root.md の ① と ⑥・K-1375 の申し送り・K-1376 の K1008-UI-008）:
//   ① 作り物の口の記録・数を poll せずにその場で 1 回読み、1 件以上か中身を期待する。頼みが口に着く前に読むと 0 件・空で落ちる
//      （速い回は緑・遅い回だけ赤）。決まりは場所を問わない 1 つ（下の readNow の注）：読む expect は必ず expect.poll
//      （waitForResponse の直後も）。0・空・not を期待する文は「来ないこと」を見るので poll にしない。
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
/** 字 t が開いたままの ` の字の中で終わるか（' と " の字の中の ` は数えない） */
function inTemplate(t: string): boolean {
  let q = "";
  for (let k = 0; k < t.length; k++) {
    const c = t[k]!;
    if (q) {
      if (c === "\\") k++;
      else if (c === q || (q !== "`" && c === "\n")) q = "";
    } else if (c === "'" || c === '"' || c === "`") q = c;
  }
  return q === "`";
}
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
      if (/[;{}]$/.test(t) && !inTemplate(buf.join("\n"))) {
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

const ALIAS = /^(?:export\s+)?(?:const|let)\s+([\w$]+|\{[^}]*\}|\[[^\]]*\])\s*(?::[^=]+)?=(?![=>])\s*(.+?);?$/;
const FN_RHS = /^(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*(?::[^=]+)?=>|^(?:async\s+)?function\b/;
const LOCATOR_MATCHER =
  /^(?:toBe(?:Visible|Hidden|Enabled|Disabled|Checked|Focused|Editable|Attached|Empty|InViewport)|toHave(?:Count|Text|Value|Values|Attribute|Class|CSS|Id|JSProperty|Role|Screenshot|Title|URL|AccessibleName|AccessibleDescription|AccessibleErrorMessage)|toContainText|toContainClass|toMatchAriaSnapshot)$/;
const ZERO = /^(?:0|\[\s*\]|\[\s*(?:(?:0|\[\s*\])\s*,\s*)*(?:0|\[\s*\])\s*,?\s*\])$/;
const ITEM = /\[\s*\d+\s*\]|\.(?:at|find)\(/;

/** 比べ方 tail（expect(…) の後ろ）が 1 件以上・中身を期待するか（0・空・not・下限 0・無いことは false） */
function wantsSome(arg: string, tail: string): boolean {
  const m = /^\.(not\.)?(\w+)\(/.exec(tail);
  if (!m) return false;
  const name = m[2]!;
  if (LOCATOR_MATCHER.test(name)) return false; // 画面の確かめ（toHaveCount など）は自分で待つ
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

/** ① の決まりに当たる文の行（上の注・expect の読みは expect の字の行・名前に入れる文は文の始まりの行） */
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

/** ① の決まり（2026-11-30 改め・代表「根本から・1 つの決まり」・PM の決め (b)）：
 *  試験のファイルと、それが import する apps/web の中の .ts（tests/_lib・*-mock.ts・*.harness.ts など・import をたどる）の中で、
 *  page.route / context.route の手当て（route( の引数の中と、引数に渡した同じファイルの関数の本体）の中で
 *  push・unshift・++・+=・代入される名前＝作り物の口の記録。名前は字の検査がその場で木から拾う（名前の一覧を持たない）。
 *  記録を読む関数（本体が記録の名前を読む const の矢印・function・物の鍵の矢印・物の中の関数）の名前の呼びも記録の読み。
 *  poll の外の expect( / expect.soft( の最初の引数が記録を読み、1 件以上か中身を期待する文は必ず expect.poll（0・空・not は除く。
 *  not の 0・空は 1 件以上なので数える）。記録を別の名前に入れる文（const|let x = <記録の読み>・数の基準 .length と数の読む関数の呼びは除く）も数える。
 *  行は expect の字の行（名前に入れる文は文の始まりの行） */
const MUTATE =
  /(?<![\w$.])((?:[\w$]+[!?]?\.)*)([\w$]+)(?:\[[^\]\n]*\])*\s*(?:\.(?:push|unshift)\(|\+\+|--|[-+*]=|=(?![=>]))/g;
const KEYWORD = /^(?:null|undefined|true|false|this|void|typeof|new|await|return|if|else|of|in)$/;
const IMPORT_FROM = /\bfrom\s*["'](\.{1,2}\/[^"']+)["']/g;

/** text の中の [開き, 閉じ] の範囲（字の中は数えない） */
function spanOf(code: string, open: number): string {
  const close = closeOf(code, open);
  return code.slice(open, close < 0 ? undefined : close + 1);
}

/** 関数の定義：名前 → 本体（const の矢印・function・物の鍵の矢印・物の中の関数） */
function functionsOf(code: string): Map<string, string> {
  const out = new Map<string, string>();
  const bodyAt = (i: number): string => {
    while (/\s/.test(code[i] ?? "")) i++;
    if (code[i] === "{") {
      const end = closeAt(code, i, "{", "}");
      return code.slice(i, end < 0 ? undefined : end + 1);
    }
    if (code[i] === "(") return spanOf(code, i);
    const stop = code.slice(i).search(/;\s*\n|,\s*\n|\n\s*\n|\n\s*[}\]]/);
    return code.slice(i, stop < 0 ? undefined : i + stop);
  };
  const heads = [
    /(?<![\w$.])(?:const|let)\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*(?::[^=\n]*?)?=>/g,
    /(?<![\w$.])function\s*\*?\s*([\w$]+)\s*(?:<[^>]*>)?\([^)]*\)[^{;]*(?=\{)/g,
    /(?<=[{,]\s*)([\w$]+)\s*:\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*(?::[^=\n]*?)?=>/g,
    /(?<=[{,;]\s*)(?:async\s+)?(?!(?:if|for|while|switch|catch|function|return)\b)([\w$]+)\s*\([^)]*\)\s*(?::[^{;\n]+)?(?=\{)/g,
  ];
  heads.forEach((rx, k) => {
    for (const m of code.matchAll(rx)) {
      const key = k >= 2 ? `.${m[1]!}` : m[1]!; // 物の鍵・物の中の関数は .名前 で呼ぶ
      if (!out.has(key)) out.set(key, bodyAt(m.index! + m[0].length));
    }
  });
  return out;
}

/** 手当ての中で変わる名前：route( の引数の中と、引数に渡した（呼んだ）同じファイルの関数の本体。手当ての中で宣言した名前は外す */
function mutatedInRoutes(code: string, counters: Set<string>): Set<string> {
  const fns = functionsOf(code);
  const out = new Set<string>();
  for (const m of code.matchAll(/\.route\(/g)) {
    const args = spanOf(code, m.index! + m[0].length - 1);
    const regions = [args];
    for (const c of args.matchAll(/(?<![\w$.])([\w$]+)\s*(?:\(|[,)])/g)) {
      const b = fns.get(c[1]!);
      if (b) regions.push(b);
    }
    for (const r of regions) {
      const local = new Set(
        [...r.matchAll(/(?<![\w$.])(?:const|let|var)\s+(?:([\w$]+)|\{([^}]*)\}|\[([^\]]*)\])/g)].flatMap((d) =>
          (d[1] ?? d[2] ?? d[3] ?? "").split(/[,:\s]+/).filter((x) => /^[\w$]+$/.test(x)),
        ),
      );
      for (const p of r.matchAll(/\(([^()]*)\)\s*(?::[^=\n]*?)?=>/g))
        for (const x of p[1]!.split(/[,:\s]+/)) if (/^[\w$]+$/.test(x)) local.add(x);
      for (const x of r.matchAll(MUTATE)) {
        const root = x[1] ? /^[\w$]+/.exec(x[1])![0] : x[2]!;
        const before = r.slice(Math.max(0, x.index! - 6), x.index!);
        if (/(?:const|let|var)\s+$/.test(before)) continue;
        if (local.has(root) || KEYWORD.test(x[2]!) || /^[A-Z]/.test(x[2]!)) continue; // 手当ての中で作った物を書くのは記録でない
        out.add(x[1] ? `.${x[2]!}` : x[2]!);
        if (/(?:\+\+|--|[-+*]=)\s*$/.test(x[0]!)) counters.add(x[2]!);
      }
    }
  }
  return out;
}

/** 試験のファイルと、import をたどった apps/web の中の .ts の字（注釈を落とした物） */
export function sourcesOf(file: string, first?: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const visit = (p: string, text?: string) => {
    if (seen.has(p)) return;
    seen.add(p);
    let t = text;
    if (t === undefined) {
      if (!existsSync(p)) return;
      t = readFileSync(p, "utf8");
    }
    const code = stripComments(t);
    out.push(code);
    for (const m of code.matchAll(IMPORT_FROM)) {
      const base = join(dirname(p), m[1]!);
      for (const c of [base, `${base}.ts`, join(base, "index.ts")])
        if (c.startsWith(join(ROOT, "apps", "web")) && existsSync(c) && statSync(c).isFile()) {
          visit(c);
          break;
        }
    }
  };
  visit(file, first);
  return out;
}

/** 記録の名前と、記録を読む関数の名前（import をたどった木から、その場で拾う） */
export function recordNames(codes: string[]): {
  records: Set<string>;
  readers: Set<string>;
  counts: Set<string>;
  setups: Set<string>;
} {
  const records = new Set<string>();
  const counters = new Set<string>();
  for (const c of codes) for (const n of mutatedInRoutes(c, counters)) records.add(n);
  const fns = codes.flatMap((c) => [...functionsOf(c)]);
  // 口を作り物にする関数（本体が .route( を呼ぶか、そういう関数を呼ぶ）は読む関数にしない
  const setups = new Set<string>();
  for (let round = 0; round < 3; round++)
    for (const [n, body] of fns)
      if (
        !setups.has(n) &&
        (/\.route\(/.test(body) ||
          [...setups].some((x) => new RegExp(`(?<![\\w$.])${x.replace(/\$/g, "\\$")}\\(`).test(body)))
      )
        setups.add(n);
  const readers = new Set<string>();
  for (let round = 0; round < 3; round++)
    for (const [n, body] of fns) {
      if (readers.has(n) || records.has(n) || setups.has(n)) continue;
      if ([...body.matchAll(MUTATE)].some((x) => records.has(x[1] ? `.${x[2]!}` : x[2]!))) continue; // 記録を書く・作る関数は読む関数にしない
      if (readsIn(body, records, readers, true)) readers.add(n);
    }
  /** 数を返す読む関数（本体が .length で終わる・名前が count / Count で終わる）：その呼びを名前に入れるのは数の基準 */
  const counts = new Set(
    fns
      .filter(
        ([n, b]) => readers.has(n) && (/(?:count|Count)$/.test(n) || /\.length\s*;?\s*\}?\s*\)?\s*$/.test(b.trim())),
      )
      .map(([n]) => n.replace(/^\./, "")),
  );
  for (const n of counters) counts.add(n.replace(/^\./, ""));
  return { records, readers, counts, setups };
}

/** 字 t（字の中は落とす）が記録を読むか：記録の名前（.name か名前だけ・鍵 name: は外す）・読む関数の呼び。
 *  noWrite なら書きの所（push・代入）は読みにしない */
function readsIn(t: string, records: Set<string>, readers: Set<string>, noWrite = false): boolean {
  const s = bare(t);
  for (const m of s.matchAll(/(?<![\w$])([\w$]+)(?![\w$])/g)) {
    const n = m[1]!;
    const after = s.slice(m.index! + n.length);
    const dot = /\.\s*$/.test(s.slice(0, m.index));
    // 画面の要素の数え（locator・getBy… の .count() など）は記録の読みにしない
    const onScreen =
      dot && /(?:\.locator\(|\.getBy\w+\(|\bpage\.)[^;]*$/.test(s.slice(Math.max(0, m.index! - 160), m.index));
    if (!onScreen && readers.has(dot ? `.${n}` : n) && /^\s*\(/.test(after)) return true;
    if (!records.has(dot ? `.${n}` : n)) continue; // 名前だけの記録は名前だけで、物の中の記録は .名前 で読む
    if (/^\s*:(?!:)/.test(after) && !/\?\s*$/.test(s.slice(0, m.index))) continue;
    if (noWrite && /^(?:\[[^\]\n]*\])*\s*(?:\.(?:push|unshift)\(|\+\+|--|[-+*]?=(?![=>]))/.test(after)) continue;
    if (/^\s*\(/.test(after)) continue;
    return true;
  }
  return false;
}

/** ① の決まりに当たる文の行（上の注）。file を渡すと import をたどって記録の名前を拾う（渡さなければ text の中だけ） */
export function readNow(text: string, file?: string): number[] {
  const { records, readers, counts, setups } = recordNames(file ? sourcesOf(file, text) : [stripComments(text)]);
  const reads = (t: string) => readsIn(t, records, readers);
  const code = stripComments(text);
  const st = statementsWithEnd(text);
  const lines = code.split("\n");
  /** 文 s の i 番目の expect( が在る行 */
  const lineOf = (s: St, i: number): number => {
    let n = 0;
    for (let l = s.line; l <= s.end; l++) {
      n += [...(lines[l - 1] ?? "").matchAll(EXPECT_START)].length;
      if (n > i) return l;
    }
    return s.line;
  };
  const bad = new Set<number>();
  st.forEach((s) => {
    const a = ALIAS.exec(s.text);
    if (a && !/(?<![\w$.])expect(?:\.soft)?\(/.test(a[2]!)) {
      const rhs = a[2]!.trim();
      if (FN_RHS.test(bare(rhs))) return;
      const b = bare(rhs).replace(/\s+/g, " ");
      const call = /^(?:await )?(?:[\w$]+[!?]?\.)*([\w$]+)\((.*)\)$/.exec(b);
      const base =
        /\.length(?: \?\? 0)?$/.test(b) ||
        [...counts].some((n) => new RegExp(`(?:^|\\.)${n.replace(/\$/g, "\\$")}(?: \\?\\? 0)?$`).test(b)) ||
        (!!call && counts.has(call[1]!) && closeOf(b, b.indexOf(`${call[1]!}(`) + call[1]!.length) === b.length - 1);
      const made = /^\{/.test(b) || (!!call && (setups.has(call[1]!) || setups.has(`.${call[1]!}`))); // 物を組む・口を作り物にする呼びは読みでない
      if (reads(rhs) && !base && !made) bad.add(s.line);
      return;
    }
    [...s.text.matchAll(EXPECT_START)].forEach((m, i) => {
      const open = m.index! + m[0].length - 1;
      const close = closeOf(s.text, open);
      if (close < 0) return;
      const arg = firstArg(s.text, open, close);
      if (/^async\b/.test(arg) || !reads(arg)) return;
      if (!wantsSome(arg, s.text.slice(close + 1))) return;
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
  const bad = texts.flatMap(({ f, t }) => readNow(t, join(TESTS, f)).map((l) => `${f}:${l}`));
  const polls = texts.reduce((n, { t }) => n + countPoll(t), 0);
  return { missing, bad, polls };
}
