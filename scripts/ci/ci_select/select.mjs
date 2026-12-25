// K-1590 CI の 1 段目に流す試験を選ぶ：変えた所に関わる統合の spec（Playwright）を機械で選ぶ（字を読むだけ・何も流さない）。
// 選ぶ訳（どれか 1 つで選ぶ・決められない時は多く流す側に倒す）：
//   ① spec そのもの、か spec の閉包（import でたどった道具・部品）にある物を変えた
//   ② spec が開く頁（page.goto の道・spec と道具の中の "/…" の字）の閉包（page・上の段の layout など・middleware から import と CSS の @import をたどった物）にある物を変えた
//   ③ 変えたファイルの道を spec か道具が字で持つ（読むファイルを決め打ちにした試験）
//   ④ 開く道を字から決められない spec（goto(変数) など）で、画面の側（どれかの頁の閉包）にある物を変えた
//   ⑤ 口の側（apps/api・packages の中で画面の閉包に無い物・migration）を変えた：どの spec が口を叩くかを決められないので全部
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathNeedles } from "./discover.mjs";
import { closure, matchRoutes, pageEntries, routeTable } from "./routes.mjs";
import { stripComments } from "./specs.mjs";

const QUOTED = /(["'`])((?:\\.|(?!\1)[^\\\n])*)\1/g;

/** 字から道を取り出す：http://host:port/x → /x・? と # の後ろは捨てる・${…} は § */
export function toPath(s) {
  let p = s.replace(/\$\{[^}]*\}/g, "§");
  const abs = /^https?:\/\/[^/]+(\/.*)?$/.exec(p);
  if (abs) p = abs[1] ?? "/";
  if (!p.startsWith("/") || p.startsWith("//")) return null;
  p = p.split(/[?#]/)[0];
  if (/^\/(api|_next|@)/.test(p)) return null;
  if (!/^\/[\w§[\]().\-/]*$/.test(p)) return null;
  return p.replace(/§[^/]*/g, "§").replace(/[^/]*§/g, "§");
}

/** spec と道具の字から、開く道（goto の引数・"/…" の字）と、決められない goto の行を出す */
export function specUrls(text) {
  const src = stripComments(text);
  const consts = new Map();
  for (const m of src.matchAll(/\bconst\s+(\w+)\s*(?::\s*[^=]+)?=\s*(["'`])((?:\\.|(?!\2)[^\\])*)\2\s*;/g)) consts.set(m[1], m[3]);
  const urls = new Set();
  const unresolved = [];
  for (const m of src.matchAll(/\.goto\(\s*([^,)]*)/g)) {
    const a = m[1].trim();
    const lit = /^(["'`])(.*)\1$/s.exec(a);
    let v = lit ? lit[2] : consts.get(a) ?? null;
    if (v === null && /^pathToFileURL\(|^`file:|^"file:|^'file:/.test(a)) continue; // 置き場のファイルを開く（頁ではない）
    const p = v === null ? null : toPath(v);
    if (p === null) {
      const line = src.slice(0, m.index).split("\n").length;
      unresolved.push({ line, arg: a.slice(0, 50) });
    } else urls.add(p);
  }
  for (const m of src.matchAll(QUOTED)) {
    const p = toPath(m[2]);
    if (p && p.length > 1) urls.add(p);
  }
  return { urls: [...urls], unresolved };
}

const API_SIDE = /^(apps\/api\/(src|migrations)\/|packages\/[^/]+\/(src|migrations|sql)\/|packages\/db\/)/;

/**
 * 統合の spec を選ぶ。ctx：{ root, files, changes, specs（統合の組の spec）}。
 * 返す形：{ selected: [{ spec, why: [...], tags: [{ kind: "own"|"page"|"path", file, page? }] }], universe（画面の閉包の Set）,
 *   table, opened（spec → 開く頁の Set）, pageClosure（頁 → 閉包の Set）}
 */
export function selectSpecs({ root, files, changes, specs }) {
  const cache = new Map();
  const table = routeTable(files);
  const pageClosure = new Map();
  const universe = new Set();
  for (const r of table) {
    const c = closure(root, pageEntries(files, r.page), cache);
    pageClosure.set(r.page, c);
    for (const p of c) universe.add(p);
  }
  const changed = changes.map((c) => c.path);
  const live = new Set(changed);
  const webChanged = changed.filter((p) => universe.has(p));
  const apiChanged = changed.filter((p) => API_SIDE.test(p) && !universe.has(p) && !/\.test\.ts$|\/test\//.test(p));
  const selected = [];
  const opened = new Map();
  for (const spec of specs) {
    const why = [];
    const tags = [];
    const own = closure(root, [spec], cache);
    const helpers = [...own].filter((p) => p.startsWith("apps/web/tests/"));
    const text = helpers.map((p) => readFileSync(join(root, p), "utf8")).join("\n");
    for (const p of own) {
      if (!live.has(p)) continue;
      why.push(p === spec ? "spec を変えた" : `閉包の ${p} を変えた`);
      tags.push({ kind: "own", file: p });
    }
    const { urls, unresolved } = specUrls(text);
    const pages = new Set(urls.flatMap((u) => matchRoutes(table, u)));
    opened.set(spec, pages);
    for (const page of pages) {
      const c = pageClosure.get(page);
      const hits = changed.filter((p) => c.has(p));
      if (hits.length > 0) why.push(`開く頁 ${page.replace("apps/web/app/", "")} の閉包の ${hits[0]}`);
      for (const file of hits) tags.push({ kind: "page", page, file });
    }
    for (const c of changes) {
      if (c.path === spec) continue;
      const n = pathNeedles(c.path).find((x) => x.includes("/") && text.includes(x));
      if (n) {
        why.push(`${c.path} の道を字で持つ（「${n}」）`);
        tags.push({ kind: "path", file: c.path });
      }
    }
    if (unresolved.length > 0 && webChanged.length > 0) {
      why.push(`開く道を決められない goto（${unresolved[0].arg} ほか ${unresolved.length} か所）で、画面の側を変えた（${webChanged[0]} ほか）`);
    }
    if (apiChanged.length > 0) why.push(`口の側を変えた（${apiChanged[0]} ほか ${apiChanged.length} 件・どの spec が叩くかを決めない）`);
    if (why.length > 0) selected.push({ spec, why: [...new Set(why)], tags });
  }
  return { selected, universe, table, opened, pageClosure };
}

/** 統合の spec に読み込まれる道具のうち、どの spec も選ばれなかった時の手がかり（数） */
export function summary(sel) {
  return `${sel.selected.length} 本（道の表 ${sel.table.length} 頁・画面の閉包 ${sel.universe.size} ファイル）`;
}
