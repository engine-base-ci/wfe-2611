// K-1590 CI の 1 段目に流す試験を選ぶ：統合の spec が execFileSync／spawnSync で呼ぶ台本を、spec の字から拾う（流すのは ../ci_spec_scripts.mjs）。
// 拾える形：bin が字（process.execPath は node）・引数が字の配列（要素は字か join(ROOT, "…")）・cwd が ROOT 系の名前か WEB か無し。
//   字の配列を受け取って execFileSync／spawnSync に渡す包みの関数（const runPy = (args) => execFileSync("python3", args, …)）の呼び出しも拾う。
// 終了コードで決まる（decisive）：execFileSync が失敗を飲む try の中に無い／spawnSync なら status が 0 であることを期待している。
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, posix } from "node:path";

const ROOT_NAMES = new Set(["ROOT", "root", "REPO", "REPO_ROOT", "repoRoot"]);
const WEB_NAMES = new Set(["WEB", "web", "WEB_ROOT"]);

/** 注釈を空白にする（字・テンプレートの字・正規表現の中は残す。行の数は変えない） */
export function stripComments(src) {
  let out = "";
  let i = 0;
  let prev = ""; // 直前の空白でない字（正規表現の始まりの見分け）
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === "/" && n === "/") {
      while (i < src.length && src[i] !== "\n") {
        out += " ";
        i++;
      }
      continue;
    }
    if (c === "/" && n === "*") {
      while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) {
        out += src[i] === "\n" ? "\n" : " ";
        i++;
      }
      out += "  ";
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === "`" || (c === "/" && /[(,=:[!&|?{};]|^$/.test(prev))) {
      const end = skipQuoted(src, i);
      out += src.slice(i, end);
      i = end;
      prev = c;
      continue;
    }
    out += c;
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}

/** i の引用（" ' ` /）の終わりの次の位置。テンプレートの ${…} は中を数えて飛ばす */
function skipQuoted(src, i) {
  const q = src[i];
  let j = i + 1;
  while (j < src.length) {
    const c = src[j];
    if (c === "\\") {
      j += 2;
      continue;
    }
    if (q === "`" && c === "$" && src[j + 1] === "{") {
      j = matchClose(src, j + 1) + 1;
      continue;
    }
    if (c === q) return j + 1;
    if (q !== "`" && c === "\n") return j; // 閉じない字（正規表現の見誤り）はその行で切る
    j++;
  }
  return j;
}

/** src[open] の括弧（( [ {）に対応する閉じの位置（無ければ末尾） */
export function matchClose(src, open) {
  const pairs = { "(": ")", "[": "]", "{": "}" };
  const stack = [pairs[src[open]]];
  let j = open + 1;
  while (j < src.length && stack.length > 0) {
    const c = src[j];
    if (c === '"' || c === "'" || c === "`") {
      j = skipQuoted(src, j);
      continue;
    }
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === stack[stack.length - 1]) stack.pop();
    j++;
  }
  return j - 1;
}

/** 括弧の中の字を、深さ 0 の , で分ける */
export function splitArgs(inner) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (let j = 0; j < inner.length; j++) {
    const c = inner[j];
    if (c === '"' || c === "'" || c === "`") {
      const end = skipQuoted(inner, j);
      cur += inner.slice(j, end);
      j = end - 1;
      continue;
    }
    if (c === "(" || c === "[" || c === "{") depth++;
    if (c === ")" || c === "]" || c === "}") depth--;
    if (c === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += c;
  }
  if (cur.trim() !== "") out.push(cur.trim());
  return out;
}

/** 字（"…"・'…'・置き換えの無い `…`）の値。字でなければ null */
function literal(s) {
  const m = /^(["'])((?:\\.|(?!\1).)*)\1$/s.exec(s) ?? /^`([^`$]*)`$/s.exec(s);
  if (!m) return null;
  const body = m.length === 3 ? m[2] : m[1];
  return body.replace(/\\(.)/g, "$1");
}

/** 引数の配列の字を読む：[{ value, root }]（root は join(ROOT, …) で根からの道）。consts は同じファイルの字の配列の名前 → 中身。読めなければ null と訳 */
function readArgArray(s, consts = new Map()) {
  if (!s.startsWith("[") || !s.endsWith("]")) return { args: null, why: `引数が配列の字でない（${s.slice(0, 40)}）` };
  const args = [];
  for (const el of splitArgs(s.slice(1, -1))) {
    const spread = /^\.\.\.(\w+)$/.exec(el);
    if (spread && consts.has(spread[1])) {
      args.push(...consts.get(spread[1]));
      continue;
    }
    const v = literal(el);
    if (v !== null) {
      args.push({ value: v, root: false });
      continue;
    }
    const j = /^(?:path\.)?join\(\s*(\w+)\s*,(.*)\)$/s.exec(el);
    if (j && ROOT_NAMES.has(j[1])) {
      const parts = splitArgs(j[2]).map(literal);
      if (parts.every((p) => p !== null)) {
        args.push({ value: posix.join(...parts), root: true });
        continue;
      }
    }
    return { args: null, why: `引数が組み立てられている（${el.slice(0, 40)}）` };
  }
  return { args, why: null };
}

function readBin(s) {
  if (s === "process.execPath") return "node";
  return literal(s);
}

/** options の字から cwd を読む："root"・"web"・null（読めない）。join(WEB, "../..") のような根か apps/web に戻る形も読む */
function readCwd(opts) {
  if (!opts) return "web";
  const m = /\bcwd\s*:\s*((?:(?:path\.)?join\([^)]*\))|[^,}\n]+)/.exec(opts);
  if (!m) return /\bcwd\b/.test(opts) ? null : "web";
  const v = m[1].trim();
  if (ROOT_NAMES.has(v)) return "root";
  if (WEB_NAMES.has(v)) return "web";
  const j = /^(?:path\.)?join\(\s*(\w+)\s*,(.*)\)$/s.exec(v);
  if (!j) return null;
  const from = ROOT_NAMES.has(j[1]) ? "." : WEB_NAMES.has(j[1]) ? "apps/web" : null;
  const parts = splitArgs(j[2]).map(literal);
  if (from === null || parts.some((x) => x === null)) return null;
  const to = posix.normalize(posix.join(from, ...parts));
  return to === "." ? "root" : to === "apps/web" ? "web" : null;
}

/** 同じファイルの const NAME = [字, …]（字だけの配列）を名前 → 引数にする（...NAME で広げる形を読む） */
function constArrays(src) {
  const out = new Map();
  for (const m of src.matchAll(/\bconst\s+(\w+)\s*(?::\s*[^=]+)?=\s*\[/g)) {
    const open = m.index + m[0].length - 1;
    const { args } = readArgArray(src.slice(open, matchClose(src, open) + 1));
    if (args) out.set(m[1], args);
  }
  return out;
}

/** pos を含む try { } の範囲と、その catch が投げ直すか。try の中で無ければ null */
function enclosingTry(src, pos) {
  let best = null;
  for (const m of src.matchAll(/\btry\s*\{/g)) {
    const open = m.index + m[0].length - 1;
    if (open > pos) break;
    const close = matchClose(src, open);
    if (close < pos) continue;
    const after = src.slice(close + 1);
    const c = /^\s*catch\s*(\([^)]*\))?\s*\{/.exec(after);
    let rethrows = false;
    if (c) {
      const cOpen = close + 1 + c[0].length - 1;
      rethrows = /\bthrow\b/.test(src.slice(cOpen, matchClose(src, cOpen)));
    }
    best = { open, close, rethrows };
  }
  return best;
}

function lineOf(src, pos) {
  let n = 1;
  for (let j = 0; j < pos; j++) if (src[j] === "\n") n++;
  return n;
}

/** 包みの関数：名前 → { param, bin, opts, kind, swallows }（本体の execFileSync／spawnSync の 2 つ目の引数が受け取った名前の物） */
function findWrappers(src) {
  const wrappers = new Map();
  const DEF =
    /(?:(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\(\s*(\w+)\b[^)]*\)\s*(?::\s*[^=]+?)?=>|function\s+(\w+)\s*\(\s*(\w+)\b[^)]*\)\s*(?::\s*[^{]+)?\{)/g;
  for (const m of src.matchAll(DEF)) {
    const name = m[1] ?? m[3];
    const param = m[2] ?? m[4];
    const start = m.index + m[0].length;
    const tail = src.slice(start);
    const bodyStart = tail.search(/\S/);
    const body =
      tail[bodyStart] === "{" || m[3]
        ? src.slice(start, matchClose(src, m[3] ? start - 1 : start + bodyStart) + 1)
        : tail.slice(
            0,
            (() => {
              const semi = tail.search(/;\s*\n/);
              return semi < 0 ? 600 : semi;
            })(),
          );
    const call = new RegExp(`\\b(execFileSync|spawnSync)\\s*\\(`).exec(body);
    if (!call) continue;
    const open = call.index + call[0].length - 1;
    const parts = splitArgs(body.slice(open + 1, matchClose(body, open)));
    if (parts[1] !== param) continue;
    const t = enclosingTry(body, call.index);
    wrappers.set(name, {
      bin: parts[0] ? readBin(parts[0]) : null,
      opts: parts[2] ?? null,
      kind: call[1],
      swallows: t !== null && !t.rethrows,
      bodyRange: [m.index, m.index + m[0].length + body.length],
    });
  }
  return wrappers;
}

/** spawnSync の結果の名前が status 0 を期待されているか */
function spawnChecked(src, callPos) {
  const before = src.slice(Math.max(0, callPos - 80), callPos);
  const v = /(?:const|let)\s+(\w+)\s*=\s*$/.exec(before);
  if (!v) return false;
  const rest = src.slice(callPos, callPos + 4000);
  return new RegExp(`expect\\(\\s*${v[1]}\\.status\\b[^;]*?\\)\\s*\\.toBe\\(\\s*0\\s*\\)`).test(rest);
}

/**
 * spec の字から、呼ぶ台本を拾う。
 * 返す形：{ commands: [{ bin, args, rootArgs, cwd, decisive, line, kind }], unresolved: [{ line, reason }] }
 *   args は字のまま（join(ROOT, …) は根からの道）、rootArgs はその添え字（流すときに根の絶対の道にする）
 */
export function extractSpecCommands(text, specRel) {
  const src = stripComments(text);
  const wrappers = findWrappers(src);
  const consts = constArrays(src);
  const commands = [];
  const unresolved = [];
  const names = ["execFileSync", "spawnSync", ...wrappers.keys()];
  const CALL = new RegExp(`(?<![\\w.$])(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\s*\\(`, "g");
  for (const m of src.matchAll(CALL)) {
    const pos = m.index;
    // import の行・包みの関数の定義の中の呼び出しは数えない
    if (/import\s*\{[^}]*$/.test(src.slice(Math.max(0, pos - 200), pos))) continue;
    if ([...wrappers.values()].some((w) => pos >= w.bodyRange[0] && pos < w.bodyRange[1])) continue;
    const before = src.slice(Math.max(0, pos - 30), pos);
    if (/(?:function|const|let)\s+$/.test(before)) continue;
    const open = pos + m[0].length - 1;
    const parts = splitArgs(src.slice(open + 1, matchClose(src, open)));
    const line = lineOf(src, pos);
    const w = wrappers.get(m[1]);
    const binS = w ? null : parts[0];
    const bin = w ? w.bin : readBin(binS ?? "");
    const arr = w ? parts[0] : parts[1];
    const opts = w ? w.opts : (parts[2] ?? null);
    const kind = w ? w.kind : m[1];
    if (!bin) {
      unresolved.push({ line, reason: `${specRel}:${line} 命令の名前が字でない（${(binS ?? "").slice(0, 40)}）` });
      continue;
    }
    if (arr === undefined) {
      unresolved.push({ line, reason: `${specRel}:${line} 引数が無い形は拾わない` });
      continue;
    }
    const { args, why } = readArgArray(arr, consts);
    if (!args) {
      unresolved.push({ line, reason: `${specRel}:${line} ${why}` });
      continue;
    }
    const cwd = readCwd(opts);
    if (!cwd) {
      unresolved.push({ line, reason: `${specRel}:${line} cwd が ROOT・WEB でない` });
      continue;
    }
    const t = enclosingTry(src, pos);
    const swallowedHere = t !== null && !t.rethrows;
    const decisive = kind === "spawnSync" ? !w && spawnChecked(src, pos) : !swallowedHere && !(w && w.swallows);
    commands.push({
      bin,
      args: args.map((a) => a.value),
      rootArgs: args.flatMap((a, k) => (a.root ? [k] : [])),
      cwd,
      decisive,
      line,
      kind,
    });
  }
  return { commands, unresolved };
}

/** 統合の組が流す spec の並び（.github/ci/new-ci/integration.sh の playwright test の引数・apps/web からの道）。読めなければ null */
export function integrationTargets(root) {
  const sh = join(root, ".github/ci/new-ci/integration.sh");
  if (!existsSync(sh)) return null;
  const src = readFileSync(sh, "utf8").replace(/\\\n/g, " ");
  // playwright test の行が幾つかある（TARGETS で置き場を替える行は字の並びを持たない）。字の並びを持つ最初の行を使う
  for (const m of src.matchAll(/playwright test\s+([^\n]*?)\s--(?:shard|list)/g)) {
    const targets = m[1].split(/\s+/).filter((t) => t.startsWith("tests/"));
    if (targets.length > 0) return targets;
  }
  return null;
}

/** files（repo からの道）のうち、統合の組が流す spec（targets が null なら apps/web/tests の下の spec 全部） */
export function integrationSpecs(root, files) {
  const targets = integrationTargets(root);
  const specs = files.filter((p) => p.startsWith("apps/web/tests/") && /\.(spec|test)\.ts$/.test(p));
  if (!targets) return { specs, targets: null };
  const want = targets.map((t) => `apps/web/${t}`);
  return {
    specs: specs.filter((p) => want.some((w) => p === w || p.startsWith(`${w}/`))),
    targets,
  };
}

/** 道が在るファイルか */
export function isFile(abs) {
  return existsSync(abs) && statSync(abs).isFile();
}
