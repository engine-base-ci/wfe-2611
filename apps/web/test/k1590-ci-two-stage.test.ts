// K-1590：CI を 2 段で流す定義（.github/workflows/ci.yml）と、1 段目に流す試験を選ぶ台本（scripts/ci/ci_select.mjs）の試験。
// 見ること：2 段目は 1 段目を待たずに始まる（K-1890）・必須の ci は両方の段が緑の時だけ緑・選んだ試験の組を黙って飛ばせない・
//   1 段目と 2 段目の統合の台が同じ・選ぶ台本が頁の閉包と道の字と変えた試験から選ぶ・本線の参照が無い時は選ばない。
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const YML = readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8");
const SELECT = join(ROOT, "scripts/ci/ci_select.mjs");

/** jobs の下の 1 つの組の本文（次の組の頭まで） */
function job(name: string): string {
  const jobs = YML.slice(YML.indexOf("\njobs:\n"));
  const start = jobs.indexOf(`\n  ${name}:\n`);
  if (start < 0) throw new Error(`組が無い：${name}`);
  const rest = jobs.slice(start + 1);
  const next = /\n {2}[a-z0-9-]+:\n/.exec(rest.slice(1));
  return next ? rest.slice(0, next.index + 1) : rest;
}

/** 組の最後の `run: |` の中身（字下げを外す） */
function lastRun(name: string): string {
  const body = job(name);
  const at = body.lastIndexOf("        run: |\n");
  if (at < 0) throw new Error(`run が無い：${name}`);
  return body
    .slice(at + "        run: |\n".length)
    .split("\n")
    .map((l) => l.replace(/^ {10}/, ""))
    .join("\n");
}

function runScript(script: string, env: Readonly<Record<string, string>>): number | null {
  const dir = mkdtempSync(join(tmpdir(), "k1590-run-"));
  const r = spawnSync("bash", ["-c", script], {
    env: { ...process.env, GITHUB_STEP_SUMMARY: join(dir, "summary.md"), ...env },
    encoding: "utf8",
  });
  return r.status;
}

const needs = (name: string): string[] =>
  (/\n {4}needs: \[([^\]]*)\]/.exec(job(name))?.[1] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");

describe("K-1590 CI の 2 段の形（ci.yml）", () => {
  it("K1590-CI-001 2 段目は 1 段目の関門を待たずに始まる（K-1890）：unit・extra-tools は何も待たず、画面を使う integration・extra-playwright は build だけを待つ。どれにも流さない条件（組の if）が無い", () => {
    for (const name of ["unit", "extra-tools"]) expect(needs(name), name).toEqual([]);
    for (const name of ["integration", "extra-playwright"]) expect(needs(name), name).toEqual(["build"]);
    for (const name of ["unit", "integration", "extra-playwright", "extra-tools"])
      expect(job(name), name).not.toMatch(/^ {4}(needs:(?! \[build\]$)|if:)/m);
  });

  it("K1590-CI-002 1 段目の関門は 型・ビルド・セキュリティ・選ぶ組・spec が呼ぶ台本・選んだ単体・選んだ統合 の全部を待ち、飛ばされない", () => {
    expect([...needs("stage1")].sort()).toEqual(
      ["build", "quick-integration", "quick-scripts", "quick-unit", "security", "select", "types"].sort(),
    );
    expect(job("stage1")).toContain("    if: ${{ always() }}\n");
  });

  it("K1590-CI-003 必須の ci は stage1・unit・integration と、K-1591 で足した extra-playwright・extra-tools を待ち、飛ばされない", () => {
    expect([...needs("ci")].sort()).toEqual(["extra-playwright", "extra-tools", "integration", "stage1", "unit"]);
    expect(job("ci")).toContain("    if: ${{ always() }}\n");
  });

  const OK1 = {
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

  it("K1590-CI-004 関門：全部 success なら 0。選ぶ組が「流さない」と出した組は skipped で 0", () => {
    const script = lastRun("stage1");
    expect(runScript(script, OK1)).toBe(0);
    expect(runScript(script, { ...OK1, R_QINT: "skipped", WANT_QINT: "false" })).toBe(0);
    expect(
      runScript(script, { ...OK1, R_QUNIT: "skipped", WANT_QUNIT: "false", R_QINT: "skipped", WANT_QINT: "false" }),
    ).toBe(0);
  });

  it.each([
    ["型が赤", { R_TYPES: "failure" }],
    ["ビルドが赤", { R_BUILD: "failure" }],
    ["セキュリティが赤", { R_SECURITY: "failure" }],
    ["spec が呼ぶ台本が赤", { R_SCRIPTS: "failure" }],
    ["選ぶ組が赤", { R_SELECT: "failure", WANT_QUNIT: "", WANT_QINT: "" }],
    ["選んだ単体が赤", { R_QUNIT: "failure" }],
    ["選んだ統合が赤", { R_QINT: "failure" }],
    ["選んだ統合を流すはずなのに skipped", { R_QINT: "skipped" }],
    ["選んだ単体を流すはずなのに skipped", { R_QUNIT: "skipped" }],
    ["選んだ統合が取り消し", { R_QINT: "cancelled" }],
    ["流さないはずなのに流れて赤", { R_QINT: "failure", WANT_QINT: "false" }],
    ["選ぶ組の答えが空", { WANT_QINT: "" }],
  ])("K1590-CI-005 関門：%s は 0 で終わらない", (_name, over) => {
    expect(runScript(lastRun("stage1"), { ...OK1, ...over })).not.toBe(0);
  });

  it("K1590-CI-006 必須の ci：5 つとも success の時だけ 0（2 段目が skipped・1 段目だけ緑 では 0 にならない）", () => {
    const script = lastRun("ci");
    const ok = {
      R_STAGE1: "success",
      R_UNIT: "success",
      R_INTEGRATION: "success",
      R_EXTRA_PW: "success",
      R_EXTRA_TOOLS: "success",
    };
    expect(runScript(script, ok)).toBe(0);
    for (const over of [
      { R_UNIT: "skipped", R_INTEGRATION: "skipped" },
      { R_STAGE1: "failure", R_UNIT: "skipped", R_INTEGRATION: "skipped" },
      { R_UNIT: "failure" },
      { R_INTEGRATION: "failure" },
      { R_INTEGRATION: "cancelled" },
      { R_INTEGRATION: "skipped" },
      { R_EXTRA_PW: "failure" },
      { R_EXTRA_TOOLS: "failure" },
      { R_EXTRA_PW: "skipped" },
      { R_EXTRA_TOOLS: "cancelled" },
      { R_EXTRA_TOOLS: "" },
      { R_STAGE1: "skipped" },
      { R_STAGE1: "" },
    ]) {
      expect(runScript(script, { ...ok, ...over })).not.toBe(0);
    }
  });

  it("K1590-CI-007 1 段目の統合と 2 段目の統合は同じ台（steps が同じ。違うのは選んだ並びの取り込みと、試験を流す段の名前と env と、ログの名前だけ）", () => {
    const steps = (name: string): string[] => {
      const body = job(name);
      return body
        .slice(body.indexOf("    steps:\n"))
        .split("\n")
        .filter((l) => l.trim() !== "" && !/^ {2}#/.test(l));
    };
    const quick = steps("quick-integration");
    const full = steps("integration");
    const drop = (lines: readonly string[]): string[] =>
      lines.filter(
        (l) =>
          !/name: (選んだ)?統合の試験（/.test(l) &&
          !/env: \{ SHARD: /.test(l) &&
          !/name: (quick-)?integration-logs-/.test(l) &&
          !/name: ci-select, path:/.test(l),
      );
    const q = drop(quick);
    const f = drop(full);
    // 1 段目だけにある行：選んだ並びを取り込む download-artifact の uses の 1 行（最後の download-artifact）
    expect(q.length).toBe(f.length + 1);
    const merged = [...q];
    const at = merged.lastIndexOf("      - uses: actions/download-artifact@v4");
    merged.splice(at, 1);
    expect(merged).toEqual(f);
    expect(job("quick-integration")).toContain("ONLY: ");
    expect(job("quick-integration")).toContain("bash .github/ci/new-ci/integration.sh");
  });

  it("K1590-CI-008 選んだ統合の組は選ぶ組の答えで流す・流さないを決め、組の数も選ぶ組の答えを使う", () => {
    const q = job("quick-integration");
    expect(q).toContain("    if: ${{ needs.select.outputs.quick_integration == 'true' }}\n");
    expect(q).toContain("        shard: ${{ fromJSON(needs.select.outputs.shards) }}\n");
    expect([...needs("quick-integration")].sort()).toEqual(["build", "select"]);
    expect(job("quick-unit")).toContain("    if: ${{ needs.select.outputs.quick_unit == 'true' }}\n");
  });

  it("K1590-CI-009 DB は services（Docker Hub だけ）で起こさず、配り元を 2 つ試す台本で起こす", () => {
    expect(YML).not.toMatch(/^ {4}services:/m);
    expect(YML).not.toMatch(/image:\s*pgvector\/pgvector/);
    for (const name of ["quick-unit", "quick-integration", "unit", "integration", "security"]) {
      const body = job(name);
      const up = body.indexOf("        run: bash .github/ci/new-ci/pg-up.sh\n");
      expect(up, name).toBeGreaterThan(body.indexOf("      - uses: actions/checkout@v4"));
      // DB を使う最初の命令（pnpm install）より前に起こす
      expect(up, name).toBeLessThan(body.indexOf("pnpm install --frozen-lockfile"));
    }
    const sh = readFileSync(join(ROOT, ".github/ci/new-ci/pg-up.sh"), "utf8");
    expect(sh).toContain('"mirror.gcr.io/pgvector/pgvector:pg16" "docker.io/pgvector/pgvector:pg16"');
    expect(sh).toContain("set -euo pipefail");
    expect(sh).toMatch(/取り込めなかった：[\s\S]*exit 1/);
  });
});

/** 小さい木を git の置き場として作る。返すのは [置き場の道, 最初のコミット] */
function fixture(): [string, string] {
  const dir = mkdtempSync(join(tmpdir(), "k1590-sel-"));
  const put = (rel: string, body: string): void => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), body);
  };
  put(
    ".github/ci/new-ci/integration-times.tsv",
    "k/a.spec.ts\t10\nk/b.spec.ts\t10\nk/c.spec.ts\t10\nk/d.spec.ts\t10\nk/e.spec.ts\t10\n",
  );
  put(
    ".github/ci/new-ci/integration.sh",
    "pnpm exec playwright test \\\n  tests/k \\\n  --list --reporter=json >/dev/null\n",
  );
  put("apps/web/app/a/page.tsx", 'import { A } from "../../components/a";\nexport default A;\n');
  put("apps/web/app/b/page.tsx", 'import { B } from "../../components/b";\nexport default B;\n');
  put("apps/web/components/a.tsx", "export const A = () => null;\n");
  put("apps/web/components/b.tsx", "export const B = () => null;\n");
  for (const n of ["a", "b"]) {
    put(
      `apps/web/tests/k/${n}.spec.ts`,
      `import { test } from "@playwright/test";\ntest("${n}", async ({ page }) => { await page.goto("/${n}"); });\n`,
    );
  }
  put(
    "apps/web/tests/k/c.spec.ts",
    'import { readFileSync } from "node:fs";\nimport { test } from "@playwright/test";\ntest("c", () => { readFileSync("docs/notes/plan.md"); });\n',
  );
  for (const n of ["d", "e"]) {
    put(
      `apps/web/tests/k/${n}.spec.ts`,
      `import { test } from "@playwright/test";\ntest("${n}", async ({ page }) => { await page.goto("/b"); });\n`,
    );
  }
  put("docs/notes/plan.md", "x\n");
  put("docs/other.md", "x\n");
  put("apps/web/test/tree.test.ts", 'import { readdirSync } from "node:fs";\nreaddirSync(".");\n');
  put("apps/web/test/plain.test.ts", "export const x = 1;\n");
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
  integration: string[];
  quickIntegration: boolean;
  shards: number[];
};

function pick(dir: string, base: string | null, ghOut?: string): Picked {
  const out = join(dir, "..", `sel-${Math.random().toString(36).slice(2)}.json`);
  const args = [SELECT, ...(base ? ["--base", base] : []), "--out", out, ...(ghOut ? ["--github-output", ghOut] : [])];
  execFileSync("node", args, { cwd: dir, encoding: "utf8" });
  return JSON.parse(readFileSync(out, "utf8")) as Picked;
}

describe("K-1590 1 段目に流す試験を選ぶ（ci_select.mjs）", () => {
  it("K1590-SEL-001 頁が読み込む部品を変えたら、その頁を開く spec だけを選ぶ", () => {
    const [dir, base] = fixture();
    writeFileSync(join(dir, "apps/web/components/a.tsx"), "export const A = () => 1;\n");
    const r = pick(dir, base);
    expect(r.selected).toBe(true);
    expect(r.integration).toEqual(["k/a.spec.ts"]);
    expect(r.quickIntegration).toBe(true);
    expect(r.shards).toEqual([1]);
    expect(r.related).toEqual(["apps/web/components/a.tsx"]);
  });

  it("K1590-SEL-002 spec が道を字で持つファイルを変えたら、その spec を選ぶ", () => {
    const [dir, base] = fixture();
    writeFileSync(join(dir, "docs/notes/plan.md"), "y\n");
    expect(pick(dir, base).integration).toEqual(["k/c.spec.ts"]);
  });

  it("K1590-SEL-003 spec そのものを変えた・足したら、その spec を選ぶ", () => {
    const [dir, base] = fixture();
    writeFileSync(
      join(dir, "apps/web/tests/k/b.spec.ts"),
      'import { test } from "@playwright/test";\ntest("b2", () => {});\n',
    );
    writeFileSync(
      join(dir, "apps/web/tests/k/new.spec.ts"),
      'import { test } from "@playwright/test";\ntest("n", () => {});\n',
    );
    expect(pick(dir, base).integration).toEqual(["k/b.spec.ts", "k/new.spec.ts"]);
  });

  it("K1590-SEL-004 どの頁にも spec にも関わらないファイルだけを変えたら、統合は選ばない（流さない）。木を読む単体は必ず選ぶ", () => {
    const [dir, base] = fixture();
    writeFileSync(join(dir, "docs/other.md"), "y\n");
    const r = pick(dir, base);
    expect(r.integration).toEqual([]);
    expect(r.quickIntegration).toBe(false);
    expect(r.shards).toEqual([]);
    expect(r.unit).toEqual(["apps/web/test/tree.test.ts"]);
  });

  it("K1590-SEL-005 選んだ統合が全体の半分以上（秒）なら、1 段目の統合は流さない（2 段目に任せる）。選んだ並びは残す", () => {
    const [dir, base] = fixture();
    writeFileSync(join(dir, "apps/web/components/b.tsx"), "export const B = () => 1;\n");
    const r = pick(dir, base);
    expect(r.integration).toEqual(["k/b.spec.ts", "k/d.spec.ts", "k/e.spec.ts"]);
    expect(r.quickIntegration).toBe(false);
    expect(r.shards).toEqual([]);
  });

  it("K1590-SEL-006 変えた単体の試験は選ぶ", () => {
    const [dir, base] = fixture();
    writeFileSync(join(dir, "apps/web/test/plain.test.ts"), "export const x = 2;\n");
    expect(pick(dir, base).unit).toEqual(["apps/web/test/plain.test.ts", "apps/web/test/tree.test.ts"]);
  });

  it("K1590-SEL-007 本線の参照が無い時は選ばない（1 段目の選んだ試験は流さない）。GitHub に渡す答えは false と空の並び", () => {
    const [dir] = fixture();
    const gh = join(dir, "..", `gh-${Math.random().toString(36).slice(2)}.txt`);
    writeFileSync(gh, "");
    const r = pick(dir, null, gh);
    expect(r.selected).toBe(false);
    expect(r.quickIntegration).toBe(false);
    const lines = readFileSync(gh, "utf8").split("\n");
    expect(lines).toContain("quick_unit=false");
    expect(lines).toContain("quick_integration=false");
    expect(lines).toContain("shards=[]");
    expect(lines).toContain("shard_count=0");
  });

  it("K1590-SEL-008 GitHub に渡す答え：選んだ時は true と組の並び", () => {
    const [dir, base] = fixture();
    writeFileSync(join(dir, "apps/web/components/a.tsx"), "export const A = () => 1;\n");
    const gh = join(dir, "..", `gh-${Math.random().toString(36).slice(2)}.txt`);
    writeFileSync(gh, "");
    pick(dir, base, gh);
    const lines = readFileSync(gh, "utf8").split("\n");
    expect(lines).toContain("quick_unit=true");
    expect(lines).toContain("quick_integration=true");
    expect(lines).toContain("shards=[1]");
    expect(lines).toContain("shard_count=1");
  });

  it("K1590-SEL-009 本線の参照が実在しない時・秒数の表が無い時は 0 で終わらない", () => {
    const [dir] = fixture();
    const bad = spawnSync("node", [SELECT, "--base", "no-such-ref"], { cwd: dir, encoding: "utf8" });
    expect(bad.status).not.toBe(0);
    const empty = mkdtempSync(join(tmpdir(), "k1590-empty-"));
    execFileSync("git", ["init", "-q"], { cwd: empty });
    const noTable = spawnSync("node", [SELECT], { cwd: empty, encoding: "utf8" });
    expect(noTable.status).not.toBe(0);
  });
});
