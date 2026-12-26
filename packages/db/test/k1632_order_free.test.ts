// K-1632 単体の試験が「同じ DB で流す順番」に頼らない（PR #251 の 1 段目の赤：運営のプラン・操作が、前に流れた試験に消されたままだった）。
//   行 ID は K1632-ORD-NNN（チケット 11_tickets/K-1632.md のテスト仕様と 1 対 1）。
//   001〜003・007〜009 は木を読むだけ（DB を使わない）。004・005 は本物の DB で、会社を消した後も migration が置いた運営の行が在ることを見る。
//   010 は本物の DB で、前の試験が残した「開いた案」と「値段を決める人」が在っても、値段の案の試験の準備（settlePlanStage）の後は
//   案を作れて自分で決められることを見る（PR #259 の 1 段目の赤：3 組に分けて並びが変わり、flow-billing-plan と plan-terms が落ちた）。
//   004・005 は migration を当てたばかりの DB（CI の使い捨ての DB）で流す前提：前の種で運営の行を失った手元の DB は作り直す。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "../src/migrate.js";
import { KEEP_OPS, RESEEDED_OPS, resetTenantsKeepingOps, seedAccessMatrix, settlePlanStage } from "../src/seeds.js";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = join(PKG, "..", "..");
const rel = (f: string): string => relative(ROOT, f).split("\\").join("/");

// ---------------------------------------------------------------- 木を読む道具
/** 運営の会社を指す書き方（関数か、決め打ちの id） */
const OPS_MARK = /app\.ops_tenant_id\(\)|00000000-0000-4000-8000-000000000001/;
/** 関数の定義（中身は migration の時には流れない。流れるのは定義の外の文と、定義の外から呼んだ関数だけ） */
const FN_DEF =
  /create\s+(?:or\s+replace\s+)?(?:function|procedure)\s+([a-z_.0-9]+)\s*\([^]*?\bas\s+(\$[a-z_]*\$)([^]*?)\2/gi;

/** migration が運営の会社に行を置く表（表 → 置いている所）。
 *  ① 関数の定義の外の insert で、文の中に運営の会社を指す書き方がある物
 *  ② 関数の定義の外から引数なしで呼ぶ app の関数のうち、中身が運営の会社を指す物の insert の先 */
function opsTablesPlacedByMigrations(): Map<string, string[]> {
  const dir = join(PKG, "migrations");
  const bodies = new Map<string, string[]>();
  const tops: [string, string][] = [];
  for (const f of readdirSync(dir)
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    const sql = readFileSync(join(dir, f), "utf8").replace(/--[^\n]*/g, "");
    for (const m of sql.matchAll(FN_DEF)) {
      const name = m[1]!.toLowerCase();
      bodies.set(name, [...(bodies.get(name) ?? []), m[3]!]);
    }
    tops.push([f, sql.replace(FN_DEF, " ")]);
  }
  const found = new Map<string, string[]>();
  const add = (t: string, why: string): void => void found.set(t, [...(found.get(t) ?? []), why]);
  for (const [f, top] of tops) {
    for (const m of top.matchAll(/insert\s+into\s+"?([a-z_0-9.]+)"?[^;]*;/gi))
      if (OPS_MARK.test(m[0])) add(m[1]!.toLowerCase(), `${f} の直の insert`);
    for (const m of top.matchAll(/^\s*select\s+(app\.[a-z_0-9]+)\s*\(\s*\)\s*;/gim))
      for (const body of bodies.get(m[1]!.toLowerCase()) ?? [])
        if (OPS_MARK.test(body))
          for (const i of body.matchAll(/insert\s+into\s+"?([a-z_0-9.]+)"?/gi))
            add(i[1]!.toLowerCase(), `${f} が呼ぶ ${m[1]}()`);
  }
  return found;
}

/** 運営の会社を指す書き方はあるが、運営の会社の行は置かない表（表 → 理由）。足すときは migration の文で確かめて理由を書く */
const NOT_OPS_ROWS: Readonly<Record<string, string>> = {
  tenant_distributions:
    "app.template_backfill()（20261128013200）は t.id <> app.ops_tenant_id() で運営の会社を除いて、顧客の会社の使い始めの行だけを入れる",
};

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...tsFiles(p));
    else if (/\.(ts|tsx|mts)$/.test(name)) out.push(p);
  }
  return out;
}

/** 試験と src の全部（packages/*・apps/* の src と test） */
function codeFiles(): string[] {
  const out: string[] = [];
  for (const top of ["packages", "apps"])
    for (const pkg of readdirSync(join(ROOT, top)))
      for (const sub of ["src", "test"]) {
        const d = join(ROOT, top, pkg, sub);
        try {
          if (statSync(d).isDirectory()) out.push(...tsFiles(d));
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
        }
      }
  return out;
}

/** 会社を直に全部消す文（1 つの文字列の中に、消す言葉と会社の表の名前が並ぶ） */
const DIRECT_WIPE = [/\btruncate\b[^"'`;]*\btenants\b/i, /\bdelete\s+from\s+"?tenants"?(?!\s+where\b)/i];

/** DB の全部の会社を 1 社ずつ数える運営の口（外枠の数・app の関数 ops_ + shell）を呼ぶ字。
 *  2 つに割って書く（1 つの文字列にすると、この試験のファイル自身が当たる） */
const SHELL_CALL = new RegExp(`${["ops", "shell"].join("/")}|${["ops", "shell"].join("_")}\\(`);
/** 外枠の数の欄（数を読む試験かどうかの印） */
const SHELL_FIELDS =
  /\["(inbox|invoices|workspaces|runs_month|pwned)"\]|\.(inbox|invoices|workspaces|runs_month|pwned)\b/;
/** 外枠の口の字を持つ試験（apps/api/test・packages/db/test）の全部 → 準備の形。試験を足したらここに足す（無いと K1632-ORD-008 が赤）。
 *  reset：外枠の数を「足す前と後の差」で読む。beforeAll で resetTenantsKeepingOps を通し、前の試験が残した会社を片付けてから始める
 *  status：本物のログインの土台（ops.harness.ts）で、答えの番号（200・401・403）だけを見る。数の欄を読まない
 *  probe：口の振る舞いを試験の物に差し替えて呼ぶ（DB の関数に届かない）
 *  nodb：試験のファイルを読むだけ（口を呼ばない） */
const SHELL_TESTS: Readonly<Record<string, "reset" | "status" | "probe" | "nodb">> = {
  "apps/api/test/features/F12/ops-workspaces.test.ts": "reset",
  "apps/api/test/features/F12/ops-plan-keys.test.ts": "reset",
  "apps/api/test/features/F12/ops-pwned.test.ts": "reset",
  "apps/api/test/features/F12/ops-pwned-pending.test.ts": "reset",
  "apps/api/test/features/F12/flow-inquiry-reply.test.ts": "reset",
  "apps/api/test/features/F12/ops-login.test.ts": "status",
  "apps/api/test/features/F12/ops-setup.test.ts": "status",
  "apps/api/test/features/F12/ops-team-edit.test.ts": "status",
  "apps/api/test/features/F12/k1564-ops-sign-out.test.ts": "status",
  "apps/api/test/features/F12/ops-entry.test.ts": "probe",
  "apps/api/test/generated/get_ops_shell.test.ts": "nodb",
};
/** 行の注（// …）を落とす（注の中の字は呼び出しに数えない） */
const noComments = (s: string): string => s.replace(/(^|\s)\/\/[^\n]*/g, "$1");

/** 値段の案の表の名前 */
const PROPOSALS_T = ["ops", "plan", "proposals"].join("_");
/** この試験のファイル（値段の案の印の字を持つが、表 PLAN_TESTS には入れない。前提は K1632-ORD-010 が自分で作って片付ける） */
const SELF = rel(fileURLToPath(import.meta.url));
/** 値段の案に触る試験の印：案の表・決める人を数える関数・値段の案の土台 */
const PLAN_MARK = new RegExp(`${PROPOSALS_T}|${["plan", "deciders", "besides"].join("_")}|ops-plans\\.harness`);
/** 値段の案に触る試験（apps/api/test・packages/db/test）の全部 → 前提の作り方。試験を足したらここに足す（無いと K1632-ORD-009 が赤）。
 *  stage：土台 startOpsPlans（ops-plans.harness.ts）で始める。土台が settlePlanStage を通すので、前の試験が残した開いた案・決める人に頼らない
 *  own：DB の試験。種（seedAccessMatrix）で運営の人を入れ替え、自分のプランの開いた案を消した印にし、足した決める人は外した印にして終わる
 *  nodb：試験のファイルを読むだけ（口の名前を試験の名前に持つ生成物。DB に触らない） */
const PLAN_TESTS: Readonly<Record<string, "stage" | "own" | "nodb">> = {
  "apps/api/test/features/F12/flow-billing-plan.test.ts": "stage",
  "apps/api/test/features/F12/ops-mcp-plan-caps.test.ts": "stage",
  "apps/api/test/features/F12/ops-plan-keys.test.ts": "stage",
  "apps/api/test/features/F12/ops-plans-add.test.ts": "stage",
  "apps/api/test/features/F12/ops-plans-decide.test.ts": "stage",
  "apps/api/test/features/F12/ops-plans-impact.test.ts": "stage",
  "apps/api/test/features/F12/ops-plans-read.test.ts": "stage",
  "apps/api/test/features/F12/ops-plans-write.test.ts": "stage",
  "apps/api/test/features/F12/plan-now-version.test.ts": "stage",
  "apps/api/test/features/F12/plan-terms.test.ts": "stage",
  "apps/api/test/features/F12/plan-trial.test.ts": "stage",
  "packages/db/test/people_clone_ops.test.ts": "own",
  "apps/api/test/generated/get_ops_plan_proposals.test.ts": "nodb",
  "apps/api/test/generated/get_ops_plan_proposals_id_impact.test.ts": "nodb",
  "apps/api/test/generated/patch_ops_plan_proposals_id.test.ts": "nodb",
  "apps/api/test/generated/post_ops_plan_proposals.test.ts": "nodb",
  "apps/api/test/generated/post_ops_plan_proposals_id_decide.test.ts": "nodb",
  "apps/api/test/generated/post_ops_plan_proposals_id_return.test.ts": "nodb",
  "apps/api/test/generated/post_ops_plan_proposals_id_submit.test.ts": "nodb",
};
/** 運営の人のできること 9 つ（apps/api/test/harness.ts の makeHarness が見本の運営の人に持たせる物と同じ） */
const NINE_CAPS = [
  "inquiry",
  "peek",
  "money",
  "stop",
  "notice",
  "distribute",
  "plan_propose",
  "plan_decide",
  "ops_people",
] as const;

// ---------------------------------------------------------------- 木を読むだけの試験
describe("K-1632 会社を消す道は 1 つで、migration が置いた運営の行を全部入れ直す（木を読む）", () => {
  it("K1632-ORD-001 migration が運営の会社に行を置く表は、写して入れ直す表（KEEP_OPS）か、別の道で入れ直す表（RESEEDED_OPS）に全部入っている", () => {
    const placed = opsTablesPlacedByMigrations();
    // 見つけ方が空振りしていない（今の migration が置いている 7 つは必ず見つかる）
    for (const t of [
      "tenants",
      "plans",
      "plan_versions",
      "distributions",
      "distribution_versions",
      "operations",
      "terms_versions",
    ])
      expect([...placed.keys()], `${t} を migration が運営の会社に置いている`).toContain(t);
    const kept = new Set([...KEEP_OPS.map(([t]) => t), ...Object.keys(RESEEDED_OPS)]);
    const missing = [...placed]
      .filter(([t]) => !kept.has(t) && !(t in NOT_OPS_ROWS))
      .map(([t, why]) => `${t}（${[...new Set(why)].join("・")}）`);
    expect(
      missing,
      "会社を消すと戻らない運営の行がある。packages/db/src/seeds.ts の KEEP_OPS（写して入れ直す）か RESEEDED_OPS（別の道で入れ直す）に足す",
    ).toEqual([]);
    // 外した表は、今も見つかる物だけ（要らなくなった外しを残さない）
    for (const t of Object.keys(NOT_OPS_ROWS)) expect([...placed.keys()], `外した表 ${t}`).toContain(t);
    // 写す表・入れ直す表は、migration が置いている表だけ（置いていない表を足して数を合わせない）
    for (const t of kept) expect([...placed.keys()], `入れ直す表 ${t}`).toContain(t);
  });

  it("K1632-ORD-002 写して入れ直す表は親が先（版の行は親の行を入れ直した後）で、同じ表を 2 回書いていない", () => {
    const order = KEEP_OPS.map(([t]) => t);
    expect(new Set(order).size).toBe(order.length);
    expect(order.indexOf("plans")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("plans")).toBeLessThan(order.indexOf("plan_versions"));
    expect(order.indexOf("distributions")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("distributions")).toBeLessThan(order.indexOf("distribution_versions"));
    for (const [t, copy, restorable] of KEEP_OPS) {
      expect(t).toMatch(/^[a-z_]+$/);
      expect(copy.trim(), `${t} の写す条件`).not.toBe("");
      expect(restorable.trim(), `${t} の入れ直す条件`).not.toBe("");
    }
  });

  it("K1632-ORD-003 試験と src は会社（tenants）を直に全部消さない。消す道は resetTenantsKeepingOps だけで、種（seedAccessMatrix）と rls.test.ts はそれを通る", () => {
    const files = codeFiles();
    expect(files.length, "試験と src を読めている").toBeGreaterThan(500);
    expect(files.map(rel)).toContain("packages/db/test/rls.test.ts");
    expect(files.map(rel)).toContain("packages/db/src/seeds.ts");
    const direct = files
      .filter((f) => {
        const s = readFileSync(f, "utf8");
        return DIRECT_WIPE.some((re) => re.test(s));
      })
      .map(rel);
    expect(
      direct,
      "会社を直に消している。packages/db/src/seeds.ts の resetTenantsKeepingOps(c, [一緒に消す表], 種) を通す（運営の会社の行を入れ直す）",
    ).toEqual([]);
    // 検査の形が効いている（前の rls.test.ts と前の種の文は当たる・会社を 1 つ消す文は当たらない）
    const hits = (s: string): boolean => DIRECT_WIPE.some((re) => re.test(s));
    //   （見本の文は 2 つに割って書く：1 つの文字列にすると、この試験のファイル自身が当たる）
    const wipe = "truncate";
    const all = "tenants";
    expect(hits(`"${wipe} permissions, support_access_grants, members, scopes, layers, ${all} cascade"`)).toBe(true);
    expect(hits(`"${wipe.toUpperCase()} audit_events, ${all} CASCADE"`)).toBe(true);
    expect(hits(`"delete from ${all}"`)).toBe(true);
    expect(hits(`"delete from ${all} where id = $1"`)).toBe(false);
    expect(hits(`"${wipe} audit_events cascade"; const t = "${all}";`)).toBe(false);
    // 消す道は 1 つ：関数の中で tenants を足して truncate し、種と rls.test.ts が呼ぶ
    const seeds = readFileSync(join(PKG, "src", "seeds.ts"), "utf8");
    expect(seeds).toContain(
      'await c.query(`truncate ${[...also, "tenants"].map((t) => `"${t}"`).join(", ")} cascade`);',
    );
    expect(seeds).toContain("return resetTenantsKeepingOps(c, MATRIX_TRUNCATE, () => seedMatrixRows(c));");
    expect(seeds.match(/\.query\(\s*[`"']\s*truncate\b/gi)?.length, "seeds.ts の truncate は関数の中の 1 つだけ").toBe(
      1,
    );
    const rls = readFileSync(join(PKG, "test", "rls.test.ts"), "utf8");
    expect(rls).toMatch(/await resetTenantsKeepingOps\(\s*c,/);
  });

  it("K1632-ORD-007 1 段目の「変えたソースに関わる単体の試験」は、選んだ単体と同じ組（quick-unit の 3 組）に分けて流す（1 組目だけが 1 つの DB で全部を続けて流さない）", () => {
    const yml = readFileSync(join(ROOT, ".github", "workflows", "ci.yml"), "utf8");
    const from = yml.indexOf("\n  quick-unit:\n");
    expect(from).toBeGreaterThan(0);
    const job = yml.slice(from + 1, yml.indexOf("\n  quick-integration:\n"));
    expect(job).toContain("        shard: [1, 2, 3]");
    const runs = job.split("\n").filter((l) => l.includes("pnpm exec vitest "));
    expect(runs.length).toBe(2);
    const related = runs.filter((l) => l.includes("vitest related "));
    expect(related.length).toBe(1);
    // どちらの流し方も、組の数（matrix の 3）で分ける
    for (const l of runs) expect(l).toContain('--shard="$SHARD/3"');
    // 関わる試験の段は 1 組目だけに絞らず、SHARD を matrix から受け取る
    const step = job.slice(job.indexOf("      - name: 変えたソースに関わる単体の試験"));
    expect(step).not.toContain("matrix.shard == ");
    expect(step).toContain('        env: { SHARD: "${{ matrix.shard }}" }\n');
  });

  it("K1632-ORD-008 DB の全部の会社を数える運営の口（外枠の数）を呼ぶ試験は表（SHELL_TESTS）に全部在り、数を差で読む試験は準備（beforeAll）で resetTenantsKeepingOps を通す", () => {
    // 前提：単体の試験のファイルは 1 つの DB で直列に流れる（並びで流れるなら、準備の片付けがほかの試験の行を消す）
    const cfg = readFileSync(join(ROOT, "vitest.config.ts"), "utf8");
    expect(cfg).toMatch(/^\s*fileParallelism: false,/m);
    expect(cfg).toContain('globalSetup: ["packages/db/test/global-lock.ts"]');
    const tests = [...tsFiles(join(ROOT, "apps", "api", "test")), ...tsFiles(join(PKG, "test"))].filter((f) =>
      f.endsWith(".test.ts"),
    );
    expect(tests.length, "試験を読めている").toBeGreaterThan(300);
    const text = (f: string): string => noComments(readFileSync(join(ROOT, f), "utf8"));
    const found = tests.map(rel).filter((f) => SHELL_CALL.test(text(f)));
    expect(
      found.sort(),
      "外枠の口を呼ぶ試験が表と合わない。この試験の SHELL_TESTS に足し、数を差で読むなら beforeAll で resetTenantsKeepingOps を通す",
    ).toEqual(Object.keys(SHELL_TESTS).sort());
    // 検査の形が効いている（呼び出しの字は当たる・注の中の字は当たらない）
    const path = ["", "ops", "shell"].join("/");
    expect(SHELL_CALL.test(noComments(`await t.call(who, "GET", "${path}");`))).toBe(true);
    expect(SHELL_CALL.test(noComments(`c.query("select app.${["ops", "shell"].join("_")}()")`))).toBe(true);
    expect(SHELL_CALL.test(noComments(`const a = 1; // GET ${path} を呼ぶ`))).toBe(false);
    for (const [f, kind] of Object.entries(SHELL_TESTS)) {
      const s = text(f);
      const prep = /\nbeforeAll\(async \(\) => \{\n([^]*?)\n\}\);/.exec(s)?.[1] ?? "";
      const resets = /await resetTenantsKeepingOps\(\s*c,/.test(prep);
      if (kind === "reset") {
        expect(resets, `${f}：beforeAll で resetTenantsKeepingOps を通す`).toBe(true);
        // 片付けは、運営の人・会社を作る前（作った後に通すと自分の行が消える）
        const at = prep.indexOf("await resetTenantsKeepingOps(");
        const made = prep.search(/await t\.(ops|ws|world)\(/);
        expect(made, `${f}：準備で運営の人か会社を作っている`).toBeGreaterThan(0);
        expect(at, `${f}：片付けは作る前`).toBeLessThan(made);
        continue;
      }
      // 片付けを通さない試験は、外枠の数の欄を読まない（数を差で読むようになったら reset に移す）
      expect(SHELL_FIELDS.test(s), `${f}：外枠の数の欄を読んでいる`).toBe(false);
      if (kind === "status") expect(s, f).toMatch(/from "\.\/ops(-team)?\.harness\.js"/);
      if (kind === "probe") {
        const calls = s.split(`"${path}"`).length - 1;
        expect(calls, `${f}：外枠の口を呼ぶ所`).toBeGreaterThan(0);
        expect(s.split('withProbe(["getOpsShell"]').length - 1, `${f}：呼ぶ所は全部、差し替えた振る舞いの中`).toBe(
          calls,
        );
      }
      if (kind === "nodb") expect(s, f).not.toMatch(/harness\.js|fixture\.js|DATABASE_URL/);
    }
  });

  it("K1632-ORD-009 値段の案に触る試験は表（PLAN_TESTS）に全部在り、土台 startOpsPlans は運営の人・案を作る前に settlePlanStage を通す。見本の案は本物のプランに付け替えず、見本の運営の人のできることは土台を閉じるときに戻す", () => {
    const tests = [...tsFiles(join(ROOT, "apps", "api", "test")), ...tsFiles(join(PKG, "test"))].filter((f) =>
      f.endsWith(".test.ts"),
    );
    expect(tests.length, "試験を読めている").toBeGreaterThan(300);
    const text = (f: string): string => noComments(readFileSync(join(ROOT, f), "utf8"));
    expect(tests.map(rel), "この試験のファイルを読めている").toContain(SELF);
    const found = tests.map(rel).filter((f) => f !== SELF && PLAN_MARK.test(text(f)));
    expect(
      found.sort(),
      "値段の案に触る試験が表と合わない。この試験の PLAN_TESTS に足し、土台 startOpsPlans で始める（開いた案・決める人を自分で片付けない）",
    ).toEqual(Object.keys(PLAN_TESTS).sort());
    // 検査の形が効いている（表の名前・土台の import は当たる・注の中の字は当たらない）
    expect(PLAN_MARK.test(noComments(`await c.query("select id from ${PROPOSALS_T}");`))).toBe(true);
    expect(PLAN_MARK.test(noComments('import { startOpsPlans } from "./ops-plans.harness.js";'))).toBe(true);
    expect(PLAN_MARK.test(noComments(`const a = 1; // ${PROPOSALS_T} を読む`))).toBe(false);
    for (const [f, kind] of Object.entries(PLAN_TESTS)) {
      const s = text(f);
      if (kind === "stage") {
        expect(s, `${f}：土台 startOpsPlans を読む`).toMatch(/\bstartOpsPlans\b[^;]*from "\.\/ops-plans\.harness\.js"/);
        const prep = /\nbeforeAll\(async \(\) => \{\n([^]*?)\n\}\);/.exec(s)?.[1] ?? "";
        const at = prep.search(/= await startOpsPlans\(/);
        expect(at, `${f}：beforeAll で startOpsPlans を呼ぶ`).toBeGreaterThan(0);
        // 値段を決めるを持つ運営の人を、土台を始める前に作らない（作ると settlePlanStage がその人の plan_decide を外す）
        expect(prep.slice(0, at), `${f}：startOpsPlans の前に値段を決める人を作らない`).not.toMatch(
          /plan_decide|ALL_CAPS/,
        );
        continue;
      }
      if (kind === "nodb") {
        expect(s, f).not.toMatch(/harness\.js|fixture\.js|DATABASE_URL|\.query\(/);
        continue;
      }
      expect(s, `${f}：種で運営の人を入れ替える`).toMatch(/await seedAccessMatrix\(/);
      expect(s, `${f}：自分のプランの開いた案を消した印にする`).toContain(
        `update ${PROPOSALS_T} set deleted_at = now() where plan_id = $1 and state in ('draft', 'waiting') and deleted_at is null`,
      );
      expect(s, `${f}：足した決める人は外した印にする`).toContain(
        'await admin.query("update ops_members set revoked_at = now() where id = $1", [d2]);',
      );
    }
    // 土台：startOpsPlans は、運営の人（t.ops）・案・プランの行に触る前に settlePlanStage を通し、戻す関数を close に積む
    const harness = text("apps/api/test/features/F12/ops-plans.harness.ts");
    expect(harness).toMatch(/import \{ settlePlanStage \} from "@kaname\/db\/seeds";/);
    const body = harness.slice(harness.indexOf("export async function startOpsPlans("));
    expect(body.startsWith("export async function startOpsPlans(")).toBe(true);
    const settle = body.indexOf("afterClose(await settlePlanStage(t.f.admin));");
    expect(settle, "startOpsPlans が settlePlanStage を通す").toBeGreaterThan(0);
    expect(settle, "通すのは土台 startOpsAct の直後").toBeGreaterThan(body.indexOf("await startOpsAct("));
    const firstWrite = body.search(/\.query\(|insert into|t\.ops\(/);
    expect(firstWrite, "startOpsPlans が DB に書く所").toBeGreaterThan(0);
    expect(settle, "settlePlanStage は DB に書く前").toBeLessThan(firstWrite);
    // 前提を作る関数は 1 つ：開いた案を全部消した印にする文と、plan_decide を外す文・戻す文を持つ
    const seeds = text("packages/db/src/seeds.ts");
    const fn = seeds.slice(seeds.indexOf("export async function settlePlanStage("));
    expect(fn.startsWith("export async function settlePlanStage(")).toBe(true);
    const fnBody = fn.slice(0, fn.indexOf("\n}\n") + 3);
    expect(fnBody).toContain(
      `"update ${PROPOSALS_T} set deleted_at = now() where state in ('draft', 'waiting') and deleted_at is null"`,
    );
    expect(fnBody).toContain(
      "update ops_members set caps = array_remove(caps, 'plan_decide') where id = any($1::uuid[])",
    );
    expect(fnBody).toContain('"update ops_members set caps = $2 where id = $1"');
    // 見本の行を外す所（fixture.ts の dropMatrixOpsSeeds）：見本のプランの案は消す。本物のプラン（free）に付け替えない
    const fixture = text("apps/api/test/features/fixture.ts");
    const drop = fixture.slice(fixture.indexOf("async function dropMatrixOpsSeeds("));
    const dropBody = drop.slice(0, drop.indexOf("\n}\n") + 3);
    expect(dropBody).toContain(
      `await c.query(\`delete from ${PROPOSALS_T} where plan_id in (\${seedPlans})\`, [OPS]);`,
    );
    expect(dropBody, "案を付け替える表の並びに入れない").not.toContain(`["${PROPOSALS_T}", "plan_id"]`);
    expect(dropBody).not.toMatch(new RegExp(`update \\$?\\{?${PROPOSALS_T}`));
    // 場合表の土台（harness.ts の makeHarness）：見本の運営の人に 9 つを持たせる前の caps を写し、close で戻す
    const mh = text("apps/api/test/harness.ts");
    expect(mh).toContain('"select caps from ops_members where member_id = $1", [S.opsId]');
    const close = mh.slice(mh.indexOf("    close: async () => {"));
    const restore = close.indexOf(
      'await admin.query("update ops_members set caps = $2 where member_id = $1", [S.opsId, seedOpsCaps]);',
    );
    expect(restore, "close で見本の運営の人の caps を戻す").toBeGreaterThan(0);
    expect(restore, "戻すのは接続を閉じる前").toBeLessThan(close.indexOf("await admin.end();"));
  });
});

// ---------------------------------------------------------------- 本物の DB
const URL = process.env["DATABASE_URL"]!;
const admin = new pg.Pool({ connectionString: URL, max: 2 });

/** 運営の会社の、種が入れた見本でない行（表 → 行の id を並べた物）。写す条件と同じ条件で数える */
async function opsRows(c: pg.PoolClient): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const [t, copy] of KEEP_OPS)
    out[t] = (await c.query<{ id: string }>(`select id::text as id from "${t}" where ${copy} order by 1`)).rows.map(
      (r) => r.id,
    );
  return out;
}
const keysOf = async (c: pg.PoolClient, table: "plans" | "distributions" | "operations"): Promise<string[]> =>
  (
    await c.query<{ key: string }>(
      `select key from "${table}" where tenant_id = app.ops_tenant_id() and deleted_at is null order by 1`,
    )
  ).rows.map((r) => r.key);

/** migration が置いた運営の行が在る（プラン 3 つ・配るもの 3 つ・操作 1 つ・それぞれの版・運営の会社・規約の版） */
async function expectOpsDefaults(c: pg.PoolClient, when: string): Promise<void> {
  expect(await keysOf(c, "plans"), `${when}：運営のプラン`).toEqual(
    expect.arrayContaining(["business", "free", "team"]),
  );
  expect(await keysOf(c, "distributions"), `${when}：配るもの`).toEqual(
    expect.arrayContaining(["field", "kind", "state"]),
  );
  expect(await keysOf(c, "operations"), `${when}：操作`).toContain("browser");
  const n = async (sql: string): Promise<number> => Number((await c.query<{ n: string }>(sql)).rows[0]!.n);
  expect(
    await n(
      "select count(distinct p.key) as n from plan_versions v join plans p on p.id = v.plan_id where p.tenant_id = app.ops_tenant_id() and p.key in ('free', 'team', 'business')",
    ),
    `${when}：プラン 3 つに版の行`,
  ).toBe(3);
  expect(
    await n(
      "select count(distinct d.key) as n from distribution_versions v join distributions d on d.id = v.distribution_id where d.tenant_id = app.ops_tenant_id() and d.key in ('kind', 'state', 'field')",
    ),
    `${when}：配るもの 3 つに版の行`,
  ).toBe(3);
  expect(await n("select count(*) as n from tenants where id = app.ops_tenant_id()"), `${when}：運営の会社`).toBe(1);
  expect(
    await n("select count(distinct kind) as n from terms_versions where tenant_id = app.ops_tenant_id()"),
    `${when}：規約とプライバシーの版`,
  ).toBe(2);
}

describe("K-1632 会社を消した後も、migration が置いた運営の行が在る（本物の DB）", () => {
  beforeAll(async () => {
    await migrate(URL, PKG);
  });
  afterAll(async () => {
    await admin.end();
  });

  it("K1632-ORD-004 場合表の種（seedAccessMatrix）を 2 回流しても、運営のプラン・配るもの・操作（browser）と版の行は 1 行も減らない", async () => {
    const c = await admin.connect();
    try {
      await expectOpsDefaults(c, "種の前");
      const before = await opsRows(c);
      await seedAccessMatrix(c);
      expect(await opsRows(c)).toEqual(before);
      await seedAccessMatrix(c);
      expect(await opsRows(c)).toEqual(before);
      await expectOpsDefaults(c, "種の後");
    } finally {
      c.release();
    }
  });

  it("K1632-ORD-005 rls.test.ts と同じ消し方（種を入れない）でも、運営の行は 1 行も減らず、その後の種（seedAccessMatrix）でも減らない", async () => {
    const c = await admin.connect();
    try {
      const before = await opsRows(c);
      const got = await resetTenantsKeepingOps(
        c,
        ["permissions", "support_access_grants", "members", "scopes", "layers"],
        async () => "種の答え",
      );
      expect(got).toBe("種の答え");
      // 顧客の会社は全部消えている（消す働きは変えていない）
      expect(
        Number(
          (await c.query<{ n: string }>("select count(*) as n from tenants where id <> app.ops_tenant_id()")).rows[0]!
            .n,
        ),
      ).toBe(0);
      expect(await opsRows(c)).toEqual(before);
      await expectOpsDefaults(c, "直に消した後");
      // PR #251 の並び（rls → 種 → プランを引く試験）
      await seedAccessMatrix(c);
      expect(await opsRows(c)).toEqual(before);
      await expectOpsDefaults(c, "直に消した後の種の後");
    } finally {
      c.release();
    }
  });

  it("K1632-ORD-010 前の試験が残した開いた案と値段を決める人が在ると、案を作る所と自分で決める所が落ちる。settlePlanStage の後はどちらも通り、返した関数で決める人のできることが元に戻る", async () => {
    const c = await admin.connect();
    const made: { ops?: string; proposals: string[]; seedOps?: string; seedCaps?: string[] } = { proposals: [] };
    const one = async (sql: string, p: unknown[] = []): Promise<string> =>
      (await c.query<{ id: string }>(sql, p)).rows[0]!.id;
    const n = async (sql: string, p: unknown[] = []): Promise<number> =>
      Number((await c.query<{ n: string }>(sql, p)).rows[0]!.n);
    const open = `state in ('draft', 'waiting') and deleted_at is null`;
    try {
      const S = await seedAccessMatrix(c);
      // 種が置く見本の案は、見本のプラン（key が seed・k9-…）にだけ付く（本物のプランには付かない）
      const seeded = await c.query<{ key: string }>(
        `select p.key from ${PROPOSALS_T} q join plans p on p.id = q.plan_id where q.deleted_at is null`,
      );
      expect(seeded.rows.length, "種が案の行を置く").toBeGreaterThan(0);
      for (const r of seeded.rows) expect(r.key, "見本の案が付くプラン").toMatch(/^(seed$|k9-)/);
      // ---- 前の試験が残す形を作る ----
      // ① 場合表の土台（makeHarness）と同じ文で、見本の運営の人に 9 つ全部（値段を決めるも）を持たせる
      const seedOps = await c.query<{ id: string; caps: string[] }>(
        "select id, caps from ops_members where member_id = $1",
        [S.opsId],
      );
      made.seedOps = seedOps.rows[0]!.id;
      made.seedCaps = seedOps.rows[0]!.caps;
      await c.query("update ops_members set caps = $2 where id = $1", [made.seedOps, [...NINE_CAPS]]);
      // ② 本物のプラン free に、その人の下書きの案（開いた案）を 1 つ
      const free = await one("select id from plans where tenant_id = app.ops_tenant_id() and key = 'free'");
      const leftover = await one(
        `insert into ${PROPOSALS_T} (plan_id, reason, proposed_by) values ($1, 'K1632 前の試験の残り', $2) returning id`,
        [free, made.seedOps],
      );
      made.proposals.push(leftover);
      // この試験の運営の人（案を作り、値段を決める）
      const scope = await one("select scope_id as id from members where id = $1", [S.opsId]);
      const member = await one(
        "insert into members (tenant_id, scope_id, kind_id, display_name) values ($1, $2, 'human', 'K1632 の木村') returning id",
        [S.opsTenant, scope],
      );
      made.ops = await one(
        "insert into ops_members (tenant_id, member_id, caps) values ($1, $2, '{plan_propose,plan_decide}') returning id",
        [S.opsTenant, member],
      );
      const besides = (): Promise<number> => n("select app.plan_deciders_besides($1) as n", [made.ops]);
      const openOnFree = (): Promise<number> =>
        n(`select count(*) as n from ${PROPOSALS_T} where plan_id = $1 and ${open}`, [free]);
      const insertOpen = `insert into ${PROPOSALS_T} (plan_id, reason, proposed_by) values ($1, 'K1632 この回の案', $2) returning id`;
      const selfDecided = `insert into ${PROPOSALS_T} (plan_id, reason, proposed_by, decided_by, state, decided_at)
                           values ($1, 'K1632 この回の決めた案', $2, $2, 'decided', now()) returning id`;
      // ---- 残りが在るまま：PR #259 の 2 つの赤と同じ所で落ちる ----
      expect(await openOnFree()).toBe(1);
      expect(await besides()).toBe(1);
      await expect(c.query(insertOpen, [free, made.ops]), "開いた案が在るプランに案を作る").rejects.toThrow(
        /ops_plan_proposals_open_uq/,
      );
      await expect(c.query(selfDecided, [free, made.ops]), "ほかに決める人が居るのに自分で決める").rejects.toThrow(
        /自分の案は自分で決められない/,
      );
      // ---- 準備を通す：どの順でも同じ所から始まる ----
      const restore = await settlePlanStage(admin);
      expect(await n(`select count(*) as n from ${PROPOSALS_T} where ${open}`), "開いた案は 1 つも無い").toBe(0);
      expect(await besides(), "ほかに値段を決める人は居ない").toBe(0);
      // 外すのは plan_decide だけ（ほかのできることは残す）。この回の人は準備の後に作る物なので、持たせ直す（土台と同じ順）
      const stripped = (await c.query<{ caps: string[] }>("select caps from ops_members where id = $1", [made.seedOps]))
        .rows[0]!.caps;
      expect([...stripped].sort()).toEqual(NINE_CAPS.filter((x) => x !== "plan_decide").sort());
      await c.query("update ops_members set caps = '{plan_propose,plan_decide}' where id = $1", [made.ops]);
      expect(await besides()).toBe(0);
      made.proposals.push(await one(insertOpen, [free, made.ops]));
      expect(await openOnFree()).toBe(1);
      made.proposals.push(await one(selfDecided, [free, made.ops]));
      // ---- 戻す：前の試験の人のできることは元のまま（共用の DB・G-10）。消した印にした残りの案は戻さない ----
      await restore();
      const back = (await c.query<{ caps: string[] }>("select caps from ops_members where id = $1", [made.seedOps]))
        .rows[0]!.caps;
      expect([...back].sort()).toEqual([...NINE_CAPS].sort());
      expect(await besides()).toBe(1);
      expect(
        await n(`select count(*) as n from ${PROPOSALS_T} where id = $1 and deleted_at is not null`, [leftover]),
      ).toBe(1);
    } finally {
      // この試験が足した案・運営の人を外し、見本の運営の人のできることを種の形に戻す（後に流れる試験に残さない）
      if (made.proposals.length > 0)
        await c.query(`delete from ${PROPOSALS_T} where id = any($1::uuid[])`, [made.proposals]);
      if (made.ops) await c.query("delete from ops_members where id = $1", [made.ops]);
      if (made.seedOps) await c.query("update ops_members set caps = $2 where id = $1", [made.seedOps, made.seedCaps]);
      c.release();
    }
  });

  it("K1632-ORD-006 一緒に消す表の名前が表の名前の形でなければ、何も流さずに止まる", async () => {
    const seen: string[] = [];
    const fake = { query: async (sql: string) => void seen.push(sql) } as unknown as pg.PoolClient;
    await expect(resetTenantsKeepingOps(fake, ["members; drop table tenants"], async () => 1)).rejects.toThrow(
      /表の名前でない/,
    );
    expect(seen).toEqual([]);
  });
});
