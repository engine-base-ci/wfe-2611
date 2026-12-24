// 色を 1 か所で決めているかを止める検査の本体（K-1622・D-192.13・設定は根の color-gate.json）。
//   見ること（規則 10）：前の「名前 → 色」の表と関数（old-names）・前のタグのクラスと組み立てたクラスの字（old-classes）・--k-tag-* の直読み（tag-vars）・
//     data-color と dataset.color（data-color）・状態などを Badge や data-f7-tone で描く（badge-tone）・--k-pal-* の直読み（pal-vars）・
//     新しい「名前 → 色の鍵」の表（color-table）・Chip に式の tone（tone-var）・data-f7-tone の式と色の鍵の字（tone-attr）・前の Look（old-look）。
//     拡張子は .ts・.tsx・.jsx・.mjs・.css。
//   見切れない物（字の形では決められないので、この検査は止めない。レビューの表 BR で見る）：
//     ・別の名前の変数を経た色（const t = pick(stage); … <Badge tone={t}>）。Badge の tone は意味の色（success・danger ほか）にも使うので、
//       式の中に stage・kind・priority・status の字が在るときだけ当たる（badge-tone）
//     ・data-tone（Badge・帯などの意味の色の属性）に、状態から決めた値を置くこと
//     ・色の鍵を 1 つずつ if・switch・三項で返す関数（表の形をしていない「名前 → 色」）と、鍵と値が離れた（間に別の欄が入る）表
//     ・CSS の中で、色の鍵でない条件（[data-stage="done"] など）に色のトークンを当てること（--k-tag-*・--k-pal-* を読めば当たる）
//     ・components/k の外に置いた別の名前のタグの部品（ColorTag を包まずに同じ見た目を作る）
//   前の Look（old-look）が当たるのは前の形だけ：color が無い／color が 16 の外の字／マスタの生の値（x.color・x.color_key）をそのまま渡す。
//     色の鍵つきの ColorLook（color: colorOf(参照)・16 の鍵の字・color の省いた書き方）は当たらない。color は同じ波かっこの中で、入れ子の波かっこ（${…}・{…}）より前に書く
//     （入れ子の後ろの color は見えず赤になる）。別の名前の変数に入れた生の値（const c = k.color; … color: c）は見切れない（型 ColorKey が止める）
//   当たってよいファイルは 2 つの名簿だけ：
//     allowed  ＝ ずっと当たってよい所（部品そのもの・ガントの棒）。理由つき
//     pending  ＝ まだ替えていない所（K-1623〜K-1626 が替えて、名簿から消す）。チケットつき
//   赤になるのは 2 つ：名簿に無いファイルが当たった（新しい直書き）／名簿に在るのにもう当たらない（替え終えたのに名簿が残っている）。
//   名簿を足して黙らせられない：規則ごとの pending の数の上限と、全部の規則の allowed の道は、試験 k1622-color-one-place（K1622-UT-012）が固定している。
//   pending は減るだけ：替え終えたチケットが行を消す。空になったら、この検査は「どこにも直書きが無い」を守る検査になる。
//   単体の試験（apps/web/test/k1622-color-one-place.test.ts）が CI で流す。手元では `node apps/web/test/_lib/color-gate.ts` で同じ物が流れる
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export interface GateRule {
  id: string;
  what: string;
  /** 正規表現（JavaScript・フラグは g）。1 つでも当たればそのファイルは「当たった」 */
  patterns: string[];
  /** 見る拡張子（.ts・.tsx・.jsx・.mjs・.css） */
  extensions: string[];
  /** ずっと当たってよいファイル（根からの道） */
  allowed: { path: string; reason: string }[];
  /** まだ替えていないファイル（根からの道） */
  pending: { path: string; ticket: string }[];
}
export interface GateConfig {
  roots: string[];
  ignore: string[];
  min_files: number;
  rules: GateRule[];
}
export interface GateResult {
  /** 赤の行（空なら緑） */
  bad: string[];
  /** 見たファイルの数 */
  files: number;
  /** 規則ごとの、まだ替えていないファイルの数 */
  pending: Record<string, number>;
}

/** 注釈を空白に替える（行の数は変えない）。注釈の中の名前で当たらないようにする */
export function stripComments(src: string, ext: string): string {
  const blank = (m: string): string => m.replace(/[^\n]/g, " ");
  const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (ext === ".css") return noBlock;
  // 行の注釈：行の頭か空白の後の // だけ（文字の中の https:// を消さない）
  return noBlock.replace(/(^|[\s;{}()])\/\/[^\n]*/g, (m, lead: string) => lead + blank(m.slice(lead.length)));
}

const extOf = (path: string): string => {
  const i = path.lastIndexOf(".");
  return i < 0 ? "" : path.slice(i);
};

/** 当たった行（1 始まり）。当たらなければ空 */
export function hitsOf(rule: GateRule, path: string, src: string): number[] {
  const ext = extOf(path);
  if (!rule.extensions.includes(ext)) return [];
  const text = stripComments(src, ext);
  const lines = new Set<number>();
  for (const p of rule.patterns) {
    for (const m of text.matchAll(new RegExp(p, "g"))) {
      lines.add(text.slice(0, m.index).split("\n").length);
    }
  }
  return [...lines].sort((a, b) => a - b);
}

/** 検査の本体：files は「根からの道 → 中身」 */
export function checkColors(cfg: GateConfig, files: ReadonlyMap<string, string>): GateResult {
  const bad: string[] = [];
  const pending: Record<string, number> = {};
  if (files.size < cfg.min_files)
    bad.push(`見たファイルが ${files.size} しか無い（${cfg.min_files} 以上のはず。roots が違う）`);
  for (const rule of cfg.rules) {
    const allowed = new Map(rule.allowed.map((a) => [a.path, a.reason]));
    const waiting = new Map(rule.pending.map((p) => [p.path, p.ticket]));
    for (const a of rule.allowed) if (!a.reason.trim()) bad.push(`${rule.id} allowed ${a.path}：理由が無い`);
    for (const p of rule.pending) {
      if (!/^K-\d+$/.test(p.ticket)) bad.push(`${rule.id} pending ${p.path}：替えるチケット（K-…）が無い`);
      if (allowed.has(p.path)) bad.push(`${rule.id} ${p.path}：allowed と pending の両方に在る`);
    }
    const seen = new Set<string>();
    for (const [path, src] of files) {
      const lines = hitsOf(rule, path, src);
      if (lines.length === 0) continue;
      seen.add(path);
      if (allowed.has(path) || waiting.has(path)) continue;
      bad.push(
        `${rule.id} ${path}:${lines.slice(0, 5).join(",")} — ${rule.what}。色は colorOf と ColorTag（components/k/color-tag.tsx）で出す`,
      );
    }
    for (const [path, ticket] of waiting) {
      if (!files.has(path)) bad.push(`${rule.id} pending ${path}（${ticket}）：ファイルが無い。名簿から消す`);
      else if (!seen.has(path)) bad.push(`${rule.id} pending ${path}（${ticket}）：もう当たらない。名簿から消す`);
    }
    for (const path of allowed.keys())
      if (!files.has(path)) bad.push(`${rule.id} allowed ${path}：ファイルが無い。名簿から消す`);
    pending[rule.id] = rule.pending.length;
  }
  return { bad, files: files.size, pending };
}

const SKIP = new Set(["node_modules", ".next", ".next-prod", ".turbo", "dist", "build", "coverage", "test-results"]);

/** roots の下の、規則が見る拡張子のファイルを読む（道は / 区切り・根から） */
export function readFiles(root: string, cfg: GateConfig): Map<string, string> {
  const exts = new Set(cfg.rules.flatMap((r) => r.extensions));
  const ignore = cfg.ignore.map((g) => new RegExp(g));
  const out = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir).sort()) {
      if (SKIP.has(name)) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      const rel = relative(root, full).split(sep).join("/");
      if (!exts.has(extOf(name)) || ignore.some((g) => g.test(rel))) continue;
      out.set(rel, readFileSync(full, "utf8"));
    }
  };
  for (const r of cfg.roots) walk(join(root, r));
  return out;
}

export const REPO_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
export const loadConfig = (root: string = REPO_ROOT): GateConfig =>
  JSON.parse(readFileSync(join(root, "color-gate.json"), "utf8")) as GateConfig;

/** 置き場ぜんぶを見る */
export function runColorGate(root: string = REPO_ROOT): GateResult {
  const cfg = loadConfig(root);
  return checkColors(cfg, readFiles(root, cfg));
}

// 手元で直に流したとき（node apps/web/test/_lib/color-gate.ts）。--hits は、当たったファイルを規則ごとに全部出す（名簿を作るとき用）
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cfg = loadConfig();
  const files = readFiles(REPO_ROOT, cfg);
  if (process.argv.includes("--hits")) {
    for (const rule of cfg.rules) {
      for (const [path, src] of files) {
        const lines = hitsOf(rule, path, src);
        if (lines.length) process.stdout.write(`${rule.id}\t${path}\t${lines.join(",")}\n`);
      }
    }
  } else {
    const r = checkColors(cfg, files);
    for (const b of r.bad) process.stdout.write(`  ★ ${b}\n`);
    const left = Object.entries(r.pending)
      .map(([k, n]) => `${k} ${n}`)
      .join("・");
    process.stdout.write(
      `${r.bad.length ? "FAIL" : "PASS"} — 色の直書き：見たファイル ${r.files}・まだ替えていない所 ${left}\n`,
    );
    process.exitCode = r.bad.length ? 1 : 0;
  }
}
