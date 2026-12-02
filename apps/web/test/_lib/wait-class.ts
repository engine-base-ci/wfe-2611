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
// 限り：① は route の手当ての中で変わる名前（と、K-1396 で足した 2 つ：import の先の閉じた記録を返す物の鍵・読む関数・そのまま返す関数で試験に届く物、
//   addInitScript で fetch を差し替えて画面の側で数える記録と、それを読む関数を返す関数の返りを入れた名前）を記録とし、
//   page.on の聞き手・手当ての外で書く物は見ない（readNow の注と K-1379・K-1396 の md の「リスクと懸念」）。
//   ⑥ はファイルの単位で印を見る（同じファイルの別の試験が印を持てば通る）。URL を定数・変数で渡す待ちは見ない（道の字が文に無い）。
//   家族は画面のコードの字「/<家族>/login」（router.replace・定数・href・redirect のどれでも）から拾い、表に無い家族が出たら赤
//   （今は ops だけ。/login へ移すのは入っていない・切れた時だけで、作り物の口で答える試験では起きない）。注釈（// と /* */）は落としてから読む
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/** 木の根：この道具の置き場から上へたどり、apps/web/tests を持つ所（写しを .ticket-flow/out などに置いても同じ木を読む）。
 *  見つからなければ今の作業の場所から上へたどる */
function findRoot(): string {
  for (const start of [dirname(fileURLToPath(import.meta.url)), process.cwd()]) {
    let d = start;
    for (;;) {
      if (existsSync(join(d, "apps", "web", "tests"))) return d;
      const up = dirname(d);
      if (up === d) break;
      d = up;
    }
  }
  throw new Error("wait-class：apps/web/tests を持つ木の根が見つからない");
}
export const ROOT = findRoot();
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
/** 上の段の , で分ける（かっこの外の字・字の中は数えない） */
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
    else if ("([{".includes(c)) d++;
    else if (")]}".includes(c)) d--;
    else if (c === "," && d === 0) {
      out.push(a.slice(from, k).trim());
      from = k + 1;
    }
  }
  if (a.slice(from).trim()) out.push(a.slice(from).trim());
  return out;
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
/** 引数の並び（かっこの入れ子 3 段まで）。`def: () => Reply` のように引数の中にかっこがあっても閉じまで取る */
const PARAMS = String.raw`\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)`;
/** 作り物の口の記録でない返り：画面の中で読む（page.evaluate・画面の字や値を読む locator の関数）・ブラウザの置き場（localStorage）・DB の問い合わせ */
const FOREIGN =
  /\.(?:evaluate|evaluateAll|evaluateHandle|\$eval|\$\$eval|textContent|innerText|innerHTML|inputValue|getAttribute|allInnerTexts|allTextContents|boundingBox)\(|\b(?:localStorage|sessionStorage)\b|\.query\(/;
const TEST_HEAD = /(?<![\w$.])(?:test|it)(?:\.(?:only|skip|fixme|fail|serial))?\(\s*["'`]|\b(?:beforeEach|beforeAll)\(/;

type Fn = { key: string; body: string; from: number; to: number; params: string };
/** 関数の定義（const の矢印・function・物の鍵の矢印・物の中の関数）。鍵は名前（物の鍵・物の中の関数は .名前）と本体の位置 */
function functionsOf(code: string): Fn[] {
  const out: Fn[] = [];
  const seen = new Set<string>();
  const bodyAt = (i: number): { from: number; to: number } => {
    while (/\s/.test(code[i] ?? "")) i++;
    if (code[i] === "{" || code[i] === "(") {
      const end = closeAt(code, i, code[i]!, code[i] === "{" ? "}" : ")");
      return { from: i, to: end < 0 ? code.length : end + 1 };
    }
    const stop = code.slice(i).search(/;\s*\n|,\s*\n|\n\s*\n|\n\s*[}\]]/);
    return { from: i, to: stop < 0 ? code.length : i + stop };
  };
  const heads: [RegExp, boolean][] = [
    [
      new RegExp(
        String.raw`(?<![\w$.])(?:const|let)\s+([\w$]+)\s*(?::[^=\n]+)?=\s*(?:async\s*)?(?:${PARAMS}|[\w$]+)\s*(?::[^=\n]*?)?=>`,
        "g",
      ),
      false,
    ],
    [new RegExp(String.raw`(?<![\w$.])function\s*\*?\s*([\w$]+)\s*(?:<[^>]*>)?${PARAMS}[^{;]*(?=\{)`, "g"), false],
    [
      new RegExp(String.raw`(?<=[{,]\s*)([\w$]+)\s*:\s*(?:async\s*)?(?:${PARAMS}|[\w$]+)\s*(?::[^=\n]*?)?=>`, "g"),
      true,
    ],
    [
      new RegExp(
        String.raw`(?<=[{,;]\s*)(?:async\s+)?(?!(?:if|for|while|switch|catch|function|return)\b)([\w$]+)\s*${PARAMS}\s*(?::[^{;\n]+)?(?=\{)`,
        "g",
      ),
      true,
    ],
  ];
  for (const [rx, member] of heads)
    for (const m of code.matchAll(rx)) {
      const key = member ? `.${m[1]!}` : m[1]!;
      if (seen.has(key)) continue;
      seen.add(key);
      const b = bodyAt(m.index! + m[0].length);
      const head = m[0];
      const po = head.indexOf("(", head.indexOf(m[1]!) + m[1]!.length);
      const pc = po < 0 ? -1 : closeOf(head, po);
      const params = po < 0 || pc < 0 ? "" : head.slice(po + 1, pc);
      out.push({ key, body: code.slice(b.from, b.to), from: b.from, to: b.to, params });
    }
  return out;
}

/** 字 s の中で呼ばれる・渡される同じファイルの関数（名前だけの関数） */
const namedIn = (s: string, fns: Fn[]): Fn[] => {
  const t = bare(s); // 字の中の名前（"publish" など）は関数の名前にしない
  return fns.filter(
    (f) => !f.key.startsWith(".") && new RegExp(`(?<![\\w$.])${f.key.replace(/\$/g, "\\$")}(?![\\w$])`).test(t),
  );
};

/** 口を作り物にする所の字の範囲：route( の引数と、口を作り物にする関数の呼びの引数（afterWrite などの手当てに渡す関数）と、
 *  そこで呼ぶ・渡す同じファイルの関数の本体（答えを組む関数・3 段まで）。ここの中の文は記録を書く側で、読みではない */
function handlerSpans(
  code: string,
  fns: Fn[],
  setups: Set<string>,
  handed: Map<string, Map<number, Set<string>>>,
): [number, number][] {
  const spans: [number, number][] = [];
  const span = (open: number): [number, number] => {
    const close = closeOf(code, open);
    return [open, close < 0 ? code.length : close + 1];
  };
  // route( の引数の全部と、そこで呼ぶ・渡す同じファイルの関数の本体（答えを組む関数・3 段まで）
  for (const m of code.matchAll(/\.route\(/g)) spans.push(span(m.index! + m[0].length - 1));
  const done = new Set<string>();
  for (let round = 0; round < 3; round++)
    for (const [a, b] of [...spans])
      for (const f of namedIn(code.slice(a, b), fns))
        if (!done.has(f.key)) {
          done.add(f.key);
          spans.push([f.from, f.to]);
        }
  // 口を作り物にする関数の呼びの引数のうち、物の鍵で渡し、その関数の route( の手当ての中で使われる鍵（afterWrite など）の、
  // その場に書いた関数の本体だけ。手順の関数（名前で渡す・その場に書いても手当てで使わない鍵や並びの引数）は外さない
  const fnLit = new RegExp(
    String.raw`^\s*([\w$]+)\s*(?::\s*(?:async\s*)?(?:(?:${PARAMS}|[\w$]+)\s*(?::[^=\n]*?)?=>|function\b[^{]*)|${PARAMS}\s*(?::[^{]+)?(?=\{))\s*`,
  );
  for (const n of setups)
    if (!n.startsWith("."))
      for (const m of code.matchAll(new RegExp(`(?<![\\w$.]|function\\s)${n.replace(/\$/g, "\\$")}\\s*\\(`, "g"))) {
        const [a, b] = span(m.index! + m[0].length - 1);
        if (fns.some((f) => f.key === n && a >= f.from - 200 && a < f.from)) continue; // 定義の頭の引数は外す
        const byPos = handed.get(n);
        if (!byPos) continue;
        // 引数を上の段の , で分け、その位置の引数が物 { … } なら、そのいちばん外の鍵の、その場に書いた関数の本体だけを外す
        let at = a + 1;
        splitTop(code.slice(a + 1, b - 1)).forEach((arg, i) => {
          const start = code.indexOf(arg, at);
          at = start + arg.length;
          const keys = byPos.get(i);
          if (!keys || !arg.startsWith("{")) return;
          let off = start + 1;
          for (const prop of splitTop(arg.slice(1, -1))) {
            const ps = code.indexOf(prop, off);
            off = ps + prop.length;
            const fm = fnLit.exec(prop);
            if (!fm || !keys.has(fm[1]!)) continue;
            let i2 = ps + fm[0].length;
            while (/\s/.test(code[i2] ?? "")) i2++;
            if (code[i2] !== "{" && code[i2] !== "(") continue;
            const end = closeAt(code, i2, code[i2]!, code[i2] === "{" ? "}" : ")");
            spans.push([i2, end < 0 ? code.length : end + 1]);
          }
        });
      }
  return spans;
}

/** 手当ての中で変わる名前（物の中の名前は .名前・名前だけの記録は bare のときだけ）。手当ての中で作った物に書く名前は外す */
function mutatedInRoutes(code: string, counters: Set<string>, bare: boolean, inner?: Set<string>): Set<string> {
  const fns = functionsOf(code);
  const out = new Set<string>();
  for (const m of code.matchAll(/\.route\(/g)) {
    const open = m.index! + m[0].length - 1;
    const close = closeOf(code, open);
    const args = code.slice(open, close < 0 ? undefined : close + 1);
    for (const r of [args, ...namedIn(args, fns).map((f) => f.body)]) {
      const local = new Set(
        [...r.matchAll(/(?<![\w$.])(?:const|let|var)\s+(?:([\w$]+)|\{([^}]*)\}|\[([^\]]*)\])/g)].flatMap((d) =>
          (d[1] ?? d[2] ?? d[3] ?? "").split(/[,:\s]+/).filter((x) => /^[\w$]+$/.test(x)),
        ),
      );
      for (const p of r.matchAll(new RegExp(String.raw`(${PARAMS})\s*(?::[^=\n]*?)?=>`, "g")))
        for (const x of p[1]!.slice(1, -1).split(/[,:\s()]+/)) if (/^[\w$]+$/.test(x)) local.add(x);
      for (const x of r.matchAll(MUTATE)) {
        const root = x[1] ? /^[\w$]+/.exec(x[1])![0] : x[2]!;
        if (/(?:const|let|var)\s+$/.test(r.slice(Math.max(0, x.index! - 6), x.index!))) continue;
        if (local.has(root) || KEYWORD.test(x[2]!) || /^[A-Z]/.test(x[2]!)) continue;
        if (!x[1] && !bare) {
          // 名前だけの記録（閉じた変数）は、そのファイルの中で読む関数・物の鍵で渡す所・返す所から試験に届く（recordNames）。
          // 届くのは足していく記録（push・unshift・++・+=）だけ（= で入れ替える印 loggedIn などは記録にしない）
          if (!/=(?![=>])$/.test(x[0]!.trimEnd()) || /[-+*]=$/.test(x[0]!.trimEnd())) inner?.add(x[2]!);
          continue;
        }
        out.add(x[1] ? `.${x[2]!}` : x[2]!);
        if (/(?:\+\+|--|[-+*]=)\s*$/.test(x[0]!)) counters.add(x[2]!);
      }
    }
  }
  return out;
}

/** 試験のファイルと、import をたどった apps/web の中の .ts の字（注釈を落とした物・1 つ目が試験のファイル） */
export function sourcesOf(file: string, first?: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const web = join(ROOT, "apps", "web");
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
        if (c.startsWith(web) && existsSync(c) && statSync(c).isFile()) {
          visit(c);
          break;
        }
    }
  };
  visit(file, first);
  return out;
}

export type Names = {
  handed: Map<string, Map<number, Set<string>>>;
  records: Set<string>;
  readers: Set<string>;
  counts: Set<string>;
  setups: Set<string>;
  foreign: Set<string>;
  factories: Set<string>;
  returners: Set<string>;
  /** import の先の閉じた記録から拾った物（返す物の .鍵・閉じた記録を読む関数）と、画面の中の記録の名前（K-1396 の下限の数え） */
  closed: Set<string>;
  pages: Set<string>;
};
/** 画面の中の記録：addInitScript の中で fetch を差し替える所（window.fetch = …）で変わる物の名前（w.__k221.signIn += 1 の __k221。宣言の名前 w・orig・u は入れない）。
 *  画面が口を呼んだ回数を画面の側で数える記録で、page.evaluate で読む（記録でない返りにしない） */
function pageRecordsOf(code: string): Set<string> {
  const out = new Set<string>();
  for (const m of code.matchAll(/\.addInitScript\(/g)) {
    const open = m.index! + m[0].length - 1;
    const close = closeOf(code, open);
    const args = code.slice(open, close < 0 ? undefined : close + 1);
    if (!/(?<![\w$])(?:window|globalThis|self)\.fetch\s*=(?![=>])/.test(args)) continue;
    for (const x of args.matchAll(MUTATE)) {
      if (/(?:const|let|var)\s+$/.test(args.slice(Math.max(0, x.index! - 6), x.index!))) continue; // 宣言（const w = window）は記録にしない
      const segs = (x[1] ?? "").split(/[!?]?\./).filter(Boolean);
      const n = segs.length > 1 ? segs[1]! : x[2]!;
      if (!/^(?:fetch|window|globalThis|self)$/.test(n) && !KEYWORD.test(n)) out.add(n);
    }
  }
  return out;
}
const reEsc = (n: string): string => n.replace(/\$/g, "\\$");
/** 本体が関数を返す（return (k) => … ・return function …） */
const RETURNS_FN = /(?<![\w$])return\s*(?=(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*(?::[^=\n]+)?=>|(?:async\s+)?function\b)/;
/** 記録の名前・記録を読む関数・数を返す読む関数・口を作り物にする関数・記録でない返りの関数（import をたどった木から、その場で拾う）。
 *  codes の 1 つ目は試験のファイル（名前だけの記録はそこからだけ拾う） */
export function recordNames(codes: string[]): Names {
  const records = new Set<string>();
  const counters = new Set<string>();
  const inner = codes.map(() => new Set<string>());
  codes.forEach((c, i) => {
    for (const n of mutatedInRoutes(c, counters, i === 0, inner[i])) records.add(n);
  });
  const pageRecs = new Set(codes.flatMap((c) => [...pageRecordsOf(c)]));
  const fns = codes.flatMap((c) => functionsOf(c));
  const calls = (body: string, set: Set<string>) =>
    [...set].some((x) => !x.startsWith(".") && new RegExp(`(?<![\\w$.])${x.replace(/\$/g, "\\$")}\\s*\\(`).test(body));
  const setups = new Set<string>();
  const foreign = new Set<string>();
  for (let round = 0; round < 3; round++)
    for (const f of fns) {
      if (!setups.has(f.key) && (/\.route\(/.test(f.body) || calls(f.body, setups))) setups.add(f.key);
      if (!foreign.has(f.key) && !setups.has(f.key) && (FOREIGN.test(f.body) || calls(f.body, foreign)))
        foreign.add(f.key);
    }
  // import の先の閉じた記録（f10-kit の mockApi の const calls）を、口を作り物にする関数が返す物の鍵で渡す所（return { calls, … }・{ log: calls }）は、
  // 試験から .鍵 で読む記録（返す物の外の物 { position: seq } は数えない）
  const closed = new Set<string>();
  codes.forEach((c, i) => {
    if (!inner[i]!.size) return;
    for (const f of functionsOf(c)) {
      if (!setups.has(f.key)) continue;
      // 返す物：return { … } と、return <名前>; の名前に入れた物 const <名前> = { … }
      const opens = [...f.body.matchAll(/(?<![\w$])return\s*\{/g)].map((r) => r.index! + r[0].length - 1);
      for (const r of f.body.matchAll(/(?<![\w$])return\s+([\w$]+)\s*;/g))
        for (const d of f.body.matchAll(
          new RegExp(String.raw`(?<![\w$.])(?:const|let)\s+${reEsc(r[1]!)}\s*(?::[^=\n]+)?=\s*\{`, "g"),
        ))
          opens.push(d.index! + d[0].length - 1);
      for (const open of opens) {
        const close = closeAt(f.body, open, "{", "}");
        for (const prop of splitTop(f.body.slice(open + 1, close < 0 ? undefined : close))) {
          const m = /^(?:([\w$]+)\s*:\s*)?([\w$]+)$/.exec(prop.trim());
          if (m && inner[i]!.has(m[2]!)) {
            records.add(`.${m[1] ?? m[2]!}`);
            closed.add(`.${m[1] ?? m[2]!}`);
          }
        }
      }
    }
  });
  const readers = new Set<string>();
  const none: Set<string> = new Set();
  const readsPage = (body: string) =>
    /\.evaluate\(/.test(body) &&
    [...pageRecs].some((n) => new RegExp(`(?<![\\w$])${reEsc(n)}(?![\\w$])`).test(bare(body)));
  // import の先の閉じた記録を読む同じファイルの関数（f10-kit の of・last・count）と、画面の中の記録を page.evaluate で読む関数も読む関数
  codes.forEach((c, i) => {
    const own = inner[i]!;
    for (const f of functionsOf(c)) {
      if (setups.has(f.key)) continue;
      if (readsPage(f.body)) {
        foreign.delete(f.key);
        if (!RETURNS_FN.test(f.body)) readers.add(f.key); // 読む関数を返す関数（callWatch）は下の factories
        continue;
      }
      if (!own.size || foreign.has(f.key)) continue;
      if ([...f.body.matchAll(MUTATE)].some((x) => !x[1] && own.has(x[2]!))) continue; // 記録を書く関数は読む関数にしない
      if (readsIn(f.body, { records: own, readers: none, foreignRoots: none }, true)) {
        readers.add(f.key);
        closed.add(f.key);
      }
    }
  });
  for (let round = 0; round < 3; round++)
    for (const f of fns) {
      if (readers.has(f.key) || records.has(f.key) || setups.has(f.key) || foreign.has(f.key)) continue;
      if ([...f.body.matchAll(MUTATE)].some((x) => records.has(x[1] ? `.${x[2]!}` : x[2]!))) continue; // 記録を書く・作る関数は読む関数にしない
      if (readsIn(f.body, { records, readers, foreignRoots: none }, true)) readers.add(f.key);
    }
  /** 数を返す読む関数（名前が count / Count で終わる・本体が .length で終わる）と、足す数の名前：名前に入れるのは数の基準 */
  const counts = new Set(
    fns
      .filter(
        (f) =>
          readers.has(f.key) && (/(?:count|Count)$/.test(f.key) || /\.length\s*;?\s*\}?\s*\)?\s*$/.test(f.body.trim())),
      )
      .map((f) => f.key.replace(/^\./, "")),
  );
  for (const n of counters) counts.add(n);
  /** 口を作り物にする関数ごとに、route( の手当ての中で使う鍵の名前（o.afterWrite の afterWrite など）：呼びの引数の物の鍵がこれなら手当てに渡す関数 */
  // 口を作り物にする関数ごとに、引数の位置 → route( の手当ての中で使う、その引数の物のいちばん外の鍵（o.afterWrite の afterWrite・分けて受ける { afterWrite } の afterWrite）
  const handed = new Map<string, Map<number, Set<string>>>();
  for (const f of fns)
    if (setups.has(f.key)) {
      const route = [...f.body.matchAll(/\.route\(/g)]
        .map((m) => {
          const open = m.index! + m[0].length - 1;
          const close = closeOf(f.body, open);
          return bare(f.body.slice(open, close < 0 ? undefined : close));
        })
        .join("\n");
      const byPos = new Map<number, Set<string>>();
      splitTop(f.params).forEach((p, i) => {
        const keys = new Set<string>();
        const name = /^([\w$]+)/.exec(p)?.[1];
        if (name)
          for (const k of route.matchAll(
            new RegExp(`(?<![\\w$.])${name.replace(/\$/g, "\\$")}[!?]?\\.\\s*([\\w$]+)`, "g"),
          ))
            keys.add(k[1]!);
        const destr = /^\{([^}]*)\}/.exec(p)?.[1];
        if (destr)
          for (const d of destr.split(",")) {
            const k = /^\s*([\w$]+)/.exec(d)?.[1];
            const local = /:\s*([\w$]+)/.exec(d)?.[1] ?? k;
            if (
              k &&
              local &&
              new RegExp(`(?<![\\w$.])${local.replace(/\$/g, "\\$")}(?![\\w$])(?!\\s*:(?!:))`).test(route)
            )
              keys.add(k);
          }
        if (keys.size) byPos.set(i, keys);
      });
      handed.set(f.key, byPos);
    }
  /** 読む関数を返す関数（callWatch：本体の return の後ろの関数が記録か画面の中の記録を読む）。返りを入れた名前（calls・calls2）が読む関数 */
  const factories = new Set<string>();
  for (const f of fns) {
    if (f.key.startsWith(".") || setups.has(f.key)) continue;
    const r = RETURNS_FN.exec(f.body);
    if (!r) continue;
    const back = f.body.slice(r.index);
    if (readsPage(back) || readsIn(back, { records, readers, foreignRoots: none }, true)) {
      factories.add(f.key);
      foreign.delete(f.key);
    }
  }
  /** 閉じた記録をそのまま返す口の作り物の関数（f12-mock-kit の guard：return calls;）。返りを入れた名前が記録 */
  const returners = new Set<string>();
  codes.forEach((c, i) => {
    if (!inner[i]!.size) return;
    for (const f of functionsOf(c))
      if (
        setups.has(f.key) &&
        [...inner[i]!].some((n) => new RegExp(String.raw`(?<![\w$])return\s+${reEsc(n)}\s*;?\s*$`, "m").test(f.body))
      )
        returners.add(f.key);
  });
  return { records, readers, counts, setups, foreign, handed, factories, returners, closed, pages: pageRecs };
}

const LOCATOR_FN = /^(?:count|first|last|all|nth|allTextContents|allInnerTexts)$/;
type Ctx = { records: Set<string>; readers: Set<string>; foreignRoots: Set<string>; foreignFns?: Set<string> };
/** 字 t（字の中は落とす）が記録を読むか：記録の名前（.名前・名前だけ・鍵 name: は外す）・読む関数の呼び。
 *  記録でない返りを入れた名前（foreignRoots）の下の .名前 は読みにしない。noWrite なら書きの所（push・代入）は読みにしない */
function readsIn(t: string, c: Ctx, noWrite = false): boolean {
  const s = bare(t);
  for (const m of s.matchAll(/(?<![\w$])([\w$]+)(?![\w$])/g)) {
    const n = m[1]!;
    const head = s.slice(0, m.index);
    const after = s.slice(m.index! + n.length);
    const dot = /\.\s*$/.test(head);
    const root = dot ? /([\w$]+)(?:[!?]?\.[\w$]+|\[[^\]]*\]|!|\([^()]*\))*[!?]?\.\s*$/.exec(head)?.[1] : undefined;
    if (root && c.foreignRoots.has(root)) continue;
    // 記録でない返りの関数の呼びの直ぐ後の .名前（(await sent(page)).calls・copyOf(page).doc）も読みにしない
    const called = dot && /([\w$]+)\s*\([^()]*\)\s*\)?\s*[!?]?\.\s*$/.exec(head)?.[1];
    if (
      called &&
      (c.foreignFns?.has(called) ||
        /^(?:evaluate|evaluateAll|textContent|innerText|inputValue|getAttribute)$/.test(called))
    )
      continue;
    const onScreen =
      dot && /(?:\.locator\(|\.getBy\w+\(|\bpage\.)[^;]*$/.test(s.slice(Math.max(0, m.index! - 160), m.index));
    // 画面の要素の関数と同じ名前の読む関数（.count・.last など）の、引数の無い呼び（loc.count()）は画面の要素の数え
    const locatorCall = dot && LOCATOR_FN.test(n) && /^\s*\(\s*\)/.test(after);
    if (!onScreen && !locatorCall && c.readers.has(dot ? `.${n}` : n) && /^\s*\(/.test(after)) return true;
    if (!c.records.has(dot ? `.${n}` : n)) continue;
    if (/^\s*:(?!:)/.test(after) && !/\?\s*$/.test(head)) continue;
    if (noWrite && /^(?:\[[^\]\n]*\])*\s*(?:\.(?:push|unshift)\(|\+\+|--|[-+*]?=(?![=>]))/.test(after)) continue;
    if (/^\s*\(/.test(after)) continue;
    return true;
  }
  return false;
}

/** ① の決まりに当たる文の行（上の注）。file を渡すと import をたどって記録の名前を拾う（渡さなければ text の中だけ） */
export function readNow(text: string, file?: string): number[] {
  const code = stripComments(text);
  const sources = file ? sourcesOf(file, text) : [code];
  const names = recordNames(sources);
  const fns = functionsOf(code);
  const lineAt = (i: number) => code.slice(0, i).split("\n").length;
  // 手当ての中の文と、poll の塊の中の文は数えない（書く側・待つ側）
  const skip = new Set<number>();
  for (const [a, b] of handlerSpans(code, fns, names.setups, names.handed))
    for (let l = lineAt(a); l <= lineAt(b); l++) skip.add(l);
  for (const m of code.matchAll(/(?<![\w$.])expect\s*\.poll\(/g)) {
    const open = m.index! + m[0].length - 1;
    const close = closeOf(code, open);
    for (let l = lineAt(open) + 1; l <= lineAt(close < 0 ? code.length : close); l++) skip.add(l);
  }
  const st = statementsWithEnd(text).filter((s) => !skip.has(s.line));
  // 記録でない返り（page.evaluate・localStorage・DB の問い合わせ・それを使う関数）を入れた名前。試験の始まりで空にし、入れた文より後だけに効かせる
  const foreignRoots = new Set<string>();
  const foreignOf = (x: St): string[] => {
    const a = ALIAS.exec(x.text);
    if (!a) return [];
    const b = bare(a[2]!)
      .replace(/\s+/g, " ")
      .replace(/^\(?(?:await )?/, "");
    const head = /^(?:[\w$]+[!?]?\.)*([\w$]+)\s*(?:<[^()]*>)?\(/.exec(b);
    const foreign =
      !!head &&
      (/^(?:evaluate|evaluateAll|evaluateHandle|\$eval|\$\$eval|textContent|innerText|innerHTML|inputValue|getAttribute|allInnerTexts|allTextContents|boundingBox)$/.test(
        head[1]!,
      ) ||
        names.foreign.has(head[1]!));
    return foreign ? [...a[1]!.matchAll(/[\w$]+/g)].map((y) => y[0]) : [];
  };
  const readers = new Set(names.readers); // 読む関数を返す関数の返りを入れた名前を足す（試験の中で増える・名前の一覧を持たない）
  const records = new Set(names.records); // 閉じた記録を返す関数の返りを入れた名前を足す
  const ctx: Ctx = { records, readers, foreignRoots, foreignFns: names.foreign };
  const reads = (t: string) => readsIn(t, ctx);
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
  /** 記録を入れた名前（試験の始まりで空にする）→ 文の行。後の expect が 1 件以上・中身でその名前を読めば、名前に入れた文を数える */
  let held = new Map<string, number>();
  st.forEach((s) => {
    if (TEST_HEAD.test(s.text)) {
      held = new Map();
      foreignRoots.clear();
    }
    for (const n of foreignOf(s)) foreignRoots.add(n);
    const a = ALIAS.exec(s.text);
    if (a && !/(?<![\w$.])expect(?:\.soft)?\(/.test(a[2]!)) {
      const rhs = a[2]!.trim();
      const b = bare(rhs).replace(/\s+/g, " ");
      if (FN_RHS.test(b)) return;
      const made0 = /^(?:await )?([\w$]+)\(.*\)$/.exec(b);
      if (made0 && (names.factories.has(made0[1]!) || names.returners.has(made0[1]!))) {
        for (const x of a[1]!.matchAll(/[\w$]+/g)) (names.factories.has(made0[1]!) ? readers : records).add(x[0]);
        return;
      }
      const call = /^(?:await )?(?:[\w$]+[!?]?\.)*([\w$]+)\((.*)\)$/.exec(b);
      const base =
        /\.length(?: \?\? 0)?$/.test(b) ||
        [...names.counts].some((n) => new RegExp(`(?:^|\\.)${n.replace(/\$/g, "\\$")}(?: \\?\\? 0)?$`).test(b)) ||
        (!!call &&
          names.counts.has(call[1]!) &&
          closeOf(b, b.indexOf(`${call[1]!}(`) + call[1]!.length) === b.length - 1);
      const made = /^\{/.test(b) || (!!call && (names.setups.has(call[1]!) || names.setups.has(`.${call[1]!}`)));
      if (reads(rhs) && !base && !made) for (const x of a[1]!.matchAll(/[\w$]+/g)) held.set(x[0], s.line);
      return;
    }
    [...s.text.matchAll(EXPECT_START)].forEach((m, i) => {
      const open = m.index! + m[0].length - 1;
      const close = closeOf(s.text, open);
      if (close < 0) return;
      const arg = firstArg(s.text, open, close);
      if (/^async\b/.test(arg)) return;
      const tail = s.text.slice(close + 1);
      if (!wantsSome(arg, tail)) return;
      if (reads(arg)) bad.add(lineOf(s, i));
      const word = bare(arg);
      for (const [n, l] of held)
        if (new RegExp(`(?<![\\w$.])${n.replace(/\$/g, "\\$")}(?![\\w$])`).test(word)) bad.add(l);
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
