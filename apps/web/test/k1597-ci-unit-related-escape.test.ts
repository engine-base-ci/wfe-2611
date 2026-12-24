// K-1597：1 段目の「変えたソースに関わる単体の試験（vitest related）」にも、統合と同じ逃がしを入れる。
// 見ること：変えたソースに関わる単体（import でたどって読む試験）の秒数が単体の全部の半分以上なら 1 段目では流さず、
//   訳を出して 2 段目の単体の全部に任せる・半分より少なければ今までどおり流す・2 段目の単体の全部と必須の ci は変わらない。
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const YML = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
const SELECT = join(ROOT, "scripts/ci/ci_select.mjs");
const UNIT_TIMES = ".github/ci/new-ci/unit-times.tsv";

/** jobs の下の 1 つの組の本文（次の組の頭まで） */
function job(name: string): string {
  const jobs = YML.slice(YML.indexOf("\njobs:\n"));
  const start = jobs.indexOf(`\n  ${name}:\n`);
  if (start < 0) throw new Error(`組が無い：${name}`);
  const rest = jobs.slice(start + 1);
  const next = /\n {2}[a-z0-9-]+:\n/.exec(rest.slice(1));
  return next ? rest.slice(0, next.index + 1) : rest;
}

/** 組の中の、名前が prefix で始まる段の本文（次の段の頭まで） */
function step(jobName: string, prefix: string): string {
  const body = job(jobName);
  const start = body.indexOf(`      - name: ${prefix}`);
  if (start < 0) throw new Error(`段が無い：${jobName} の ${prefix}`);
  const rest = body.slice(start);
  const next = rest.indexOf("\n      - ", 1);
  return next < 0 ? rest : rest.slice(0, next + 1);
}

/** 段か組の最後の `run: |` の中身（字下げを外す） */
function runOf(body: string): string {
  const at = body.lastIndexOf("        run: |\n");
  if (at < 0) throw new Error("run が無い");
  return body
    .slice(at + "        run: |\n".length)
    .split("\n")
    .map((l) => l.replace(/^ {10}/, ""))
    .join("\n");
}

function runScript(
  script: string,
  env: Readonly<Record<string, string>>,
): { status: number | null; summary: string; out: string } {
  const dir = mkdtempSync(join(tmpdir(), "k1597-run-"));
  const summary = join(dir, "summary.md");
  writeFileSync(summary, "");
  const r = spawnSync("bash", ["-c", script], {
    env: { ...process.env, GITHUB_STEP_SUMMARY: summary, ...env },
    encoding: "utf8",
  });
  return { status: r.status, summary: readFileSync(summary, "utf8"), out: r.stdout };
}

const RELATED_STEP = "変えたソースに関わる単体の試験（vitest related・1 組目だけ）";
const LEFT_STEP = "変えたソースに関わる単体の試験を 1 段目で流さない訳";
const NOTE =
  "変えたソースに関わる単体が全体の 79%（481/990 本）：1 段目の「変えたソースに関わる単体の試験」は省き、2 段目の単体の全部に任せる";

describe("K-1597 変えたソースに関わる単体の逃がし（ci.yml）", () => {
  it("K1597-CI-001 選ぶ組は、関わる単体を流すか（quick_related）と訳（related_note）を出す", () => {
    const sel = job("select");
    expect(sel).toContain("      quick_related: ${{ steps.pick.outputs.quick_related }}\n");
    expect(sel).toContain("      related_note: ${{ steps.pick.outputs.related_note }}\n");
  });

  it("K1597-CI-002 vitest related の段は、選ぶ組が「流す」と出した時だけ流れる（1 組目だけ・取り消しの時は流さない）", () => {
    const s = step("quick-unit", RELATED_STEP);
    expect(s).toContain(
      "        if: ${{ !cancelled() && matrix.shard == 1 && needs.select.outputs.quick_related == 'true' }}\n",
    );
    expect(s).toContain('pnpm exec vitest related "${REL[@]}" --run --passWithNoTests');
    // vitest related を流す段はこの 1 つだけ（条件の無い別の段が残っていない）
    expect(YML.split('vitest related "${REL[@]}"').length - 1).toBe(1);
  });

  it("K1597-CI-003 流さない時は黙って飛ばさない：訳を出す段が、流す段と裏返しの条件で流れる", () => {
    const s = step("quick-unit", LEFT_STEP);
    expect(s).toContain(
      "        if: ${{ !cancelled() && matrix.shard == 1 && needs.select.outputs.quick_related != 'true' }}\n",
    );
    expect(s).toContain('        env: { RELATED_NOTE: "${{ needs.select.outputs.related_note }}" }\n');
    const r = runScript(runOf(s), { RELATED_NOTE: NOTE });
    expect(r.status).toBe(0);
    expect(r.summary).toContain(NOTE);
    expect(r.out).toContain(NOTE);
    expect(r.out).toContain("::notice::");
    expect(r.out).toContain("2 段目の unit");
    // 選ぶ組の答えが空でも落とさず、空だと分かる字を出す
    const none = runScript(runOf(s), { RELATED_NOTE: "" });
    expect(none.status).toBe(0);
    expect(none.summary).toContain("選ぶ組の答えが無い");
  });

  it("K1597-CI-004 1 段目の関門は訳を書き出す。訳の有る無しで緑・赤は変わらない", () => {
    const gate = job("stage1");
    expect(gate).toContain("          RELATED_NOTE: ${{ needs.select.outputs.related_note }}\n");
    const ok = {
      R_SELECT: "success",
      R_TYPES: "success",
      R_BUILD: "success",
      R_SECURITY: "success",
      R_SCRIPTS: "success",
      R_QUNIT: "success",
      R_QINT: "success",
      WANT_QUNIT: "true",
      WANT_QINT: "true",
    };
    const script = runOf(gate);
    const green = runScript(script, { ...ok, RELATED_NOTE: NOTE });
    expect(green.status).toBe(0);
    expect(green.summary).toContain(NOTE);
    // 関わる単体を 2 段目に任せ、ほかに選んだ単体も無い回：選んだ単体の組は skipped で緑
    expect(runScript(script, { ...ok, R_QUNIT: "skipped", WANT_QUNIT: "false", RELATED_NOTE: NOTE }).status).toBe(0);
    expect(runScript(script, { ...ok, RELATED_NOTE: "" }).status).toBe(0);
    // 訳があっても、赤は赤のまま
    expect(runScript(script, { ...ok, R_QUNIT: "failure", RELATED_NOTE: NOTE }).status).not.toBe(0);
    expect(runScript(script, { ...ok, R_QUNIT: "skipped", RELATED_NOTE: NOTE }).status).not.toBe(0);
    expect(runScript(script, { ...ok, R_QUNIT: "cancelled", RELATED_NOTE: NOTE }).status).not.toBe(0);
  });

  it("K1597-CI-005 2 段目の単体は今までどおり全部を 12 組で流し、必須の ci は 2 段目まで待つ（試験は減らない）", () => {
    const unit = job("unit");
    expect(unit).toContain("    needs: [stage1]\n");
    expect(unit).toContain("    if: ${{ !cancelled() && needs.stage1.result == 'success' }}\n");
    expect(unit).toContain("        shard: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]\n");
    expect(unit).toContain('        run: pnpm exec vitest run --shard="$SHARD/12"\n');
    expect(unit).not.toContain("quick_related");
    expect(unit).not.toContain("ci-select");
    const ci = job("ci");
    expect(ci).toContain("    needs: [stage1, unit, integration]\n");
    expect(ci).toContain("    if: ${{ always() }}\n");
    expect(ci).toContain("          R_UNIT: ${{ needs.unit.result }}\n");
  });

  it("K1597-CI-006 上限の時間は変えていない（選んだ単体・2 段目の単体は 30 分）", () => {
    for (const name of ["quick-unit", "unit"]) expect(job(name)).toContain("    timeout-minutes: 30\n");
  });

  it("K1597-TBL-001 単体の秒数の表は「試験の道<TAB>正の秒数」の行だけで、同じ道が 2 度出ない", () => {
    const lines = readFileSync(join(ROOT, UNIT_TIMES), "utf8")
      .split("\n")
      .filter((l) => l !== "");
    expect(lines.length).toBeGreaterThan(0);
    const seen = new Set<string>();
    for (const line of lines) {
      const cols = line.split("\t");
      expect(cols.length, line).toBe(2);
      expect(cols[0], line).toMatch(/^(packages|apps)\/[^/]+\/(src|test)\/(.+\/)?[^/]+\.test\.ts$/);
      expect(Number(cols[1]), line).toBeGreaterThan(0);
      expect(seen.has(cols[0] ?? ""), line).toBe(false);
      seen.add(cols[0] ?? "");
    }
  });
});

const HUB = "packages/hub/src/hub.ts";
const LEAF = "packages/hub/src/leaf.ts";
const T = [
  "apps/api/test/t1.test.ts",
  "apps/api/test/t2.test.ts",
  "apps/api/test/t3.test.ts",
  "apps/api/test/t4.test.ts",
] as const;

/**
 * 小さい木を git の置き場として作る。単体は 4 本：t1 は口のソース（mid）経由で hub を読む・t2 は @kaname/hub で hub を読む・
 * t3 は leaf を読む・t4 は何も読まない。times は単体の秒数の表（null なら表を置かない）。返すのは [置き場の道, 最初のコミット]
 */
function fixture(times: Readonly<Record<string, number>> | null): [string, string] {
  const dir = mkdtempSync(join(tmpdir(), "k1597-sel-"));
  const put = (rel: string, body: string): void => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), body);
  };
  put(".github/ci/new-ci/integration-times.tsv", "k/a.spec.ts\t10\n");
  put(
    ".github/ci/new-ci/integration.sh",
    "pnpm exec playwright test \\\n  tests/k \\\n  --list --reporter=json >/dev/null\n",
  );
  if (times) {
    put(
      UNIT_TIMES,
      Object.entries(times)
        .map(([f, s]) => `${f}\t${s}\n`)
        .join(""),
    );
  }
  put("packages/hub/package.json", '{ "name": "@kaname/hub", "exports": { ".": "./src/hub.ts" } }\n');
  put(HUB, "export const hub = 1;\n");
  put(LEAF, "export const leaf = 1;\n");
  put("apps/api/src/mid.ts", 'import { hub } from "@kaname/hub";\nexport const mid = hub;\n');
  put(T[0], 'import { mid } from "../src/mid.js";\nexport const x = mid;\n');
  put(T[1], 'import type { hub } from "@kaname/hub";\nexport type X = typeof hub;\n');
  put(T[2], 'import { leaf } from "../../../packages/hub/src/leaf.js";\nexport const x = leaf;\n');
  put(T[3], "export const x = 1;\n");
  put("docs/other.md", "x\n");
  const g = (...args: string[]): string => execFileSync("git", args, { cwd: dir, encoding: "utf8" });
  g("init", "-q");
  g("add", "-A");
  g("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "-m", "base");
  return [dir, g("rev-parse", "HEAD").trim()];
}

type Picked = {
  selected: boolean;
  unit: string[];
  related: string[];
  quickRelated: boolean;
  relatedTests?: string[];
  relatedSec?: number;
  unitAllSec?: number;
  relatedNote: string;
};

function pick(dir: string, base: string | null): { r: Picked; gh: string[]; out: string } {
  const id = Math.random().toString(36).slice(2);
  const out = join(dir, "..", `sel-${id}.json`);
  const gh = join(dir, "..", `gh-${id}.txt`);
  writeFileSync(gh, "");
  const args = [SELECT, ...(base ? ["--base", base] : []), "--out", out, "--github-output", gh];
  const stdout = execFileSync("node", args, { cwd: dir, encoding: "utf8" });
  return { r: JSON.parse(readFileSync(out, "utf8")) as Picked, gh: readFileSync(gh, "utf8").split("\n"), out: stdout };
}

const times = (a: number, b: number, c: number, d: number): Record<string, number> => ({
  [T[0]]: a,
  [T[1]]: b,
  [T[2]]: c,
  [T[3]]: d,
});

describe("K-1597 変えたソースに関わる単体の逃がし（ci_select.mjs）", () => {
  it("K1597-SEL-001 関わる単体が全部の半分以上（秒）：1 段目では流さず 2 段目に任せる。変えたソースの並びは残し、訳を出す", () => {
    const [dir, base] = fixture(times(30, 30, 20, 20));
    writeFileSync(join(dir, HUB), "export const hub = 2;\n");
    const { r, gh, out } = pick(dir, base);
    expect(r.related).toEqual([HUB]);
    expect(r.relatedTests).toEqual([T[0], T[1]]); // 口のソース経由・@kaname/〜 経由の両方をたどる
    expect(r.relatedSec).toBe(60);
    expect(r.unitAllSec).toBe(100);
    expect(r.quickRelated).toBe(false);
    expect(r.relatedNote).toBe(
      "変えたソースに関わる単体が全体の 60%（2/4 本）：1 段目の「変えたソースに関わる単体の試験」は省き、2 段目の単体の全部に任せる",
    );
    expect(out).toContain(r.relatedNote);
    expect(gh).toContain("quick_related=false");
    expect(gh).toContain(`related_note=${r.relatedNote}`);
    // ほかに選んだ単体が無いので、選んだ単体の組そのものを流さない（関門は skipped を認める）
    expect(r.unit).toEqual([]);
    expect(gh).toContain("quick_unit=false");
  });

  it("K1597-SEL-002 半分をわずかに下回る（49%）：今までどおり 1 段目で流す", () => {
    const [dir, base] = fixture(times(25, 24, 26, 25));
    writeFileSync(join(dir, HUB), "export const hub = 2;\n");
    const { r, gh } = pick(dir, base);
    expect(r.relatedTests).toEqual([T[0], T[1]]);
    expect(r.quickRelated).toBe(true);
    expect(r.relatedNote).toBe("変えたソースに関わる単体 2/4 本（見込み 49 秒）：1 段目で流す");
    expect(gh).toContain("quick_related=true");
    expect(gh).toContain("quick_unit=true");
  });

  it("K1597-SEL-003 ちょうど半分（境目）：2 段目に任せる（統合と同じ「以上」）", () => {
    const [dir, base] = fixture(times(25, 25, 25, 25));
    writeFileSync(join(dir, HUB), "export const hub = 2;\n");
    const { r, gh } = pick(dir, base);
    expect(r.quickRelated).toBe(false);
    expect(r.relatedNote).toContain("全体の 50%（2/4 本）");
    expect(gh).toContain("quick_related=false");
  });

  it("K1597-SEL-004 狭いソースだけを変えた：関わる単体は 1 本で、1 段目で流す", () => {
    const [dir, base] = fixture(times(30, 30, 20, 20));
    writeFileSync(join(dir, LEAF), "export const leaf = 2;\n");
    const { r, gh } = pick(dir, base);
    expect(r.related).toEqual([LEAF]);
    expect(r.relatedTests).toEqual([T[2]]);
    expect(r.quickRelated).toBe(true);
    expect(gh).toContain("quick_related=true");
  });

  it("K1597-SEL-005 変えたソースが無い（書類だけ）：流す物が無い（false）。訳にそう書く", () => {
    const [dir, base] = fixture(times(30, 30, 20, 20));
    writeFileSync(join(dir, "docs/other.md"), "y\n");
    const { r, gh } = pick(dir, base);
    expect(r.related).toEqual([]);
    expect(r.relatedTests).toEqual([]);
    expect(r.quickRelated).toBe(false);
    expect(r.relatedNote).toContain("変えたソースが無い");
    expect(gh).toContain("quick_related=false");
    expect(gh).toContain("quick_unit=false");
  });

  it("K1597-SEL-006 変えたソースを読む単体が 0 本：1 段目で流す（vitest related に渡す。重くならない）", () => {
    const [dir, base] = fixture(times(30, 30, 20, 20));
    writeFileSync(join(dir, "packages/hub/src/alone.ts"), "export const alone = 1;\n");
    const { r, gh } = pick(dir, base);
    expect(r.related).toEqual(["packages/hub/src/alone.ts"]);
    expect(r.relatedTests).toEqual([]);
    expect(r.quickRelated).toBe(true);
    expect(r.relatedNote).toBe("変えたソースに関わる単体 0/4 本（見込み 0 秒）：1 段目で流す");
    expect(gh).toContain("quick_related=true");
    expect(gh).toContain("quick_unit=true");
  });

  it("K1597-SEL-007 秒数の表が無い置き場：全部を同じ重さで見る（本数の割合）。2/4 本は任せる・1/4 本は流す", () => {
    const [dir, base] = fixture(null);
    writeFileSync(join(dir, HUB), "export const hub = 2;\n");
    const wide = pick(dir, base).r;
    expect(wide.quickRelated).toBe(false);
    expect(wide.relatedNote).toContain("全体の 50%（2/4 本）");
    const [dir2, base2] = fixture(null);
    writeFileSync(join(dir2, LEAF), "export const leaf = 2;\n");
    expect(pick(dir2, base2).r.quickRelated).toBe(true);
  });

  it("K1597-SEL-008 表に無い試験（足したばかり）は表の中央の値で見る", () => {
    // t2 が表に無い：中央の値 10 秒で見て、関わる 20 秒 ÷ 全部 40 秒＝半分 → 任せる
    const [dir, base] = fixture({ [T[0]]: 10, [T[2]]: 10, [T[3]]: 10 });
    writeFileSync(join(dir, HUB), "export const hub = 2;\n");
    const { r } = pick(dir, base);
    expect(r.relatedSec).toBe(20);
    expect(r.unitAllSec).toBe(40);
    expect(r.quickRelated).toBe(false);
  });

  it("K1597-SEL-009 重い試験 1 本だけでも秒数で半分以上なら任せる・軽い試験が多くても秒数で半分より少なければ流す", () => {
    const [dir, base] = fixture(times(1, 1, 97, 1));
    writeFileSync(join(dir, LEAF), "export const leaf = 2;\n");
    expect(pick(dir, base).r.quickRelated).toBe(false); // 1/4 本だが 97%
    const [dir2, base2] = fixture(times(1, 1, 97, 1));
    writeFileSync(join(dir2, HUB), "export const hub = 2;\n");
    expect(pick(dir2, base2).r.quickRelated).toBe(true); // 2/4 本だが 2%
  });

  it("K1597-SEL-010 関わる単体は任せるが、変えた試験は 1 段目で流す（選んだ単体の組は流れる）", () => {
    const [dir, base] = fixture(times(30, 30, 20, 20));
    writeFileSync(join(dir, HUB), "export const hub = 2;\n");
    writeFileSync(join(dir, T[3]), "export const x = 2;\n");
    const { r, gh } = pick(dir, base);
    expect(r.unit).toEqual([T[3]]);
    expect(r.quickRelated).toBe(false);
    expect(gh).toContain("quick_unit=true");
    expect(gh).toContain("quick_related=false");
  });

  it("K1597-SEL-011 本線の参照が無い時は選ばない：quick_related は false で、訳は「選ばない」", () => {
    const [dir] = fixture(times(30, 30, 20, 20));
    const { r, gh } = pick(dir, null);
    expect(r.selected).toBe(false);
    expect(r.quickRelated).toBe(false);
    expect(gh).toContain("quick_related=false");
    expect(gh).toContain("related_note=本線の参照が渡されていない（選ばない・2 段目の全部だけ）");
  });

  it("K1597-SEL-012 消したソースは渡さない（vitest related に無い道を渡さない）", () => {
    const [dir, base] = fixture(times(30, 30, 20, 20));
    execFileSync("git", ["rm", "-q", LEAF], { cwd: dir });
    const { r } = pick(dir, base);
    expect(r.related).toEqual([]);
    expect(r.quickRelated).toBe(false);
  });
});
