// K-1357・K-1360「操作の直後に、作り物の口の記録の数を poll せずに 1 回だけ読む」を字で見つける道具（試験のファイルが使う・ブラウザなし）。
// 揺れの形（揺れの調べの類 ① の残り・K708-UI-017 ほか）：押す・打つ → expect(mk.count("x")).toBe(1)。
//   作り物の口の記録（route の中で積む配列・数）は、押した直後にはまだ頼みが着いていないことがある。1 回だけ読むと 0 で落ちる。
// 止める決まり：操作の後、間に待つ確かめ（初めて出る字の await expect・expect.poll・waitFor…・toPass）が無いまま、記録の数を 1 回だけ読んで
//   0 でない数と比べる文と、記録の中身を配列の字（toEqual([…])・toStrictEqual([…])）と比べる文（着く前は空の配列で落ちる）。
//   記録の式は入れ子の丸かっこ（m.calls.filter((c) => …).length）と非 null の印（m.bodies.x!.length）も読む。直しは await expect.poll(() => <数>).toBe(<N>)（期待は同じ・固定の待ちは使わない）。
// 限り：(1) 0 と比べる文（「呼ばない」の確かめ）は拾わない（着く前に読んでも赤にならない向き）(2) 1 行で終わる expect だけを読む
//   (3) 操作の後に const/let X = await …（答え・測った値を待って取る）があれば、待ったと数える（その後の読みは拾わない）。
//       同じ test の中で const/let X = <await でない式> と組んだ値（画面から集めた並び・期待の写し）は記録でないので拾わない
//   (5) 空の配列と比べる文（toEqual([])：呼ばないの確かめ）も 0 と同じく拾わない
//   (4) 操作が口を呼ぶかは字では分からない（操作の直後の数の読みは全部拾う）
//   (6) await expect(…) は、同じ test で前に出たのと同じ字なら待ちに数えない（前の操作の後と同じ画面をもう一度見るだけ）。
//       初めて出る字の確かめは待ちに数える：押した直後に出る形（toBeDisabled・aria-disabled・「…しています」）の確かめも、字では
//       頼みの到着と見分けられないので待ちに数える（精査が読む）
//   (7) 操作は押す・打つ・選ぶ・開く・戻る・進む・hover・focus・dragTo・mouse.*・関数で包んだ操作。keyboard.* は .press( 等で数える
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export type Hit = { file: string; line: number; text: string };

const OP =
  /\.(click|dblclick|press|pressSequentially|type|check|uncheck|setChecked|selectOption|setInputFiles|tap|dispatchEvent|fill|goto|reload|goBack|goForward|hover|focus|dragTo)\(|\.mouse\.\w+\(|^await (?!expect\b)[a-z]\w*\(/;
const WAITED = /^await expect\b|expect\.poll\(|\.waitFor\w*\(|\.toPass\(/;
const STARTS = /^\s*(?:test(?:\.\w+)?\(|(?:export\s+)?(?:async\s+)?function\b|test\.(?:beforeEach|afterEach)\()/;
// expect(<記録>…).toBe(N)・toEqual(N)・toHaveLength(N)・toBeGreaterThan(OrEqual)(N)。0 と等しい（呼ばない）の確かめは拾わない（toBeGreaterThan(0) は拾う）
const READ =
  /^expect\(\s*(?!await\b)([a-z]\w*)((?:!?\.\w+|!|\((?:[^()]|\([^()]*\))*\))*)\s*(?:,[^)]*)?\)\.(toBe|toEqual|toStrictEqual|toHaveLength|toBeGreaterThan|toBeGreaterThanOrEqual)\(\s*(.+?)\)\s*;?\s*$/;
const NOT_RECORD = /^(page|pg|other|context|document|window|process|res|r|resp|response|json|body|data|el|box)$/;

function strip(line: string): string {
  let q = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (q) {
      if (c === "\\") i++;
      else if (c === q) q = "";
    } else if (c === "'" || c === '"' || c === "`") q = c;
    else if (c === "/" && line[i + 1] === "/") return line.slice(0, i).trim();
  }
  return line.trim();
}

/** 字（' " `）の外の丸かっこの開き − 閉じ */
function parenDelta(t: string): number {
  let q = "";
  let d = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!;
    if (q) {
      if (c === "\\") i++;
      else if (c === q) q = "";
    } else if (c === "'" || c === '"' || c === "`") q = c;
    else if (c === "(") d++;
    else if (c === ")") d--;
  }
  return d;
}

/** 1 つのファイルの字から、操作の直後に記録の数を 1 回だけ読む文を出す。
 *  const/let X = await …（何かの答えを待って取った）は待ちに数え、その文が複数行なら閉じるまでの中の行は読まない
 *  （await matchMock(browser, …, async (p) => { await d.go(p) }) の中の操作を、外の test の操作に数えない） */
export function scanCounts(file: string, src: string): Hit[] {
  const out: Hit[] = [];
  let last: "op" | "wait" | null = null;
  let inside = 0;
  let locals = new Set<string>();
  let seen = new Set<string>();
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    if (STARTS.test(raw)) {
      last = null;
      inside = 0;
      locals = new Set();
      seen = new Set();
    }
    const t = strip(raw);
    if (!t) continue;
    if (inside > 0) {
      inside += parenDelta(t);
      continue;
    }
    const local = /^(?:const|let)\s+(\w+)\s*(?::[^=]+)?=\s*(?!\(?\s*await\b)/.exec(t);
    if (local) locals.add(local[1]!); // test の中で組んだ値（画面から集めた並び・期待の写し）は記録ではない
    if (/^(?:const|let)\s+[^=]+=\s*\(?\s*await\b/.test(t)) {
      last = "wait";
      inside = Math.max(0, parenDelta(t));
      continue;
    }
    if (/^await expect\(/.test(t)) {
      // 複数行の await expect(…) は閉じるまでを 1 つの文として読む。同じ test で前に出たのと同じ字の確かめは、
      //   前の操作の後と同じ画面をもう一度見るだけで、今の操作の頼みが着いたことを示さないので、待ちに数えない
      let st = t;
      let d = parenDelta(t);
      // 字の中の正規表現（/\//g など）を注釈と読み違えてかっこが閉じないときに、次の test まで読み飛ばさない（test の始まりで止める・40 行まで）
      for (let k = 0; d > 0 && i + 1 < lines.length && k < 40 && !STARTS.test(lines[i + 1]!); k++) {
        const n = strip(lines[++i]!);
        st += " " + n;
        d += parenDelta(n);
      }
      const key = st.replace(/\s+/g, " ");
      if (!seen.has(key)) last = "wait";
      seen.add(key);
      continue;
    }
    if (WAITED.test(t)) {
      last = "wait";
      continue;
    }
    const m = READ.exec(t);
    if (m) {
      const [, root, rest, how, want] = m;
      const none = (/^0$/.test(want!.trim()) && how !== "toBeGreaterThan") || /^\[\s*\]$/.test(want!.trim());
      // 数で読む（count(…)・.length・toHaveLength）か、記録の中身を配列の字と比べる（toEqual([…])・toStrictEqual([…])）
      const counts =
        how === "toHaveLength" ||
        /\.(count|length)\b/.test(rest ?? "") ||
        (/^to(Strict)?Equal$/.test(how!) && /^\[/.test(want!.trim()));
      if (last === "op" && counts && !none && !NOT_RECORD.test(root!) && !locals.has(root!))
        out.push({ file, line: i + 1, text: t });
      continue;
    }
    if (!t.startsWith("expect") && OP.test(t)) last = "op";
  }
  return out;
}

/** apps/web/tests の下の .ts を全部読む（spec と作り物の道具） */
export function testFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (n.endsWith(".ts")) out.push(p);
    }
  };
  walk(root);
  return out.sort();
}

/** 置き場の中のファイルを、pick（apps/web/tests からの道）で選んで読む */
export function scanTree(testsDir: string, pick: (rel: string) => boolean): { files: number; hits: Hit[] } {
  const fs = testFiles(testsDir)
    .map((p) => ({ p, rel: relative(testsDir, p) }))
    .filter((f) => pick(f.rel));
  return { files: fs.length, hits: fs.flatMap((f) => scanCounts(f.rel, readFileSync(f.p, "utf8"))) };
}

/** K-1357 の受け持ち：tests/k の k1〜k5 で始まる番号のファイルと tests/features。K-1360 はそれ以外の全部 */
export const inK1357 = (rel: string): boolean => /^k\/k[1-5]\d*-/.test(rel) || rel.startsWith("features/");
