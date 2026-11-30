// K-1379「画面の試験の待ち方（類 ① と ⑥）を木の全部で字で止める」の試験（K-1378 の子・字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1379-WT-…）は 11_tickets/K-1379.md の表のマスに 1 対 1 で結ぶ。字を読む道具は ./_lib/wait-class.ts。
// WT-001 は木の全部を見るので、兄弟の葉 K-1380〜K-1384（受け持ちのファイルの直し）が段の枝にそろって緑になる。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_DIRS,
  FAMILIES,
  ROOT,
  allSpecs,
  countPoll,
  familiesInApp,
  familyWaits,
  readNow,
  recordNames,
  sourcesOf,
  stripComments,
  rel,
  walk,
} from "./_lib/wait-class";

const specs = allSpecs();

/** 作り物の口の前置き（作りもの用）：route の手当ての中で push・+=・代入する名前が記録（.calls・.create・.reads・last）。
 *  count は数を返す読む関数、saves は記録を返す読む関数。手当ての中で作った物（row）に書くのは記録でない */
const PRE = [
  "const mk = { calls: [] as { op: string }[], bodies: { create: [] as unknown[] }, reads: 0 };",
  "const box = { items: [] as unknown[] };",
  "const count = (m: typeof mk, op: string) => m.calls.filter((c) => c.op === op).length;",
  'const saves = (m: typeof mk) => m.calls.filter((c) => c.op === "save");',
  "let last: unknown = null;",
  'await page.route("**/api/**", async (route) => {',
  '  mk.calls.push({ op: "x" });',
  "  mk.bodies.create.push({});",
  "  mk.reads += 1;",
  "  last = route.request().postDataJSON();",
  '  const row = { title: "" };',
  '  row.title = "x";',
  "  await route.fulfill({ json: {} });",
  "});",
].join("\n");
/** 前置きの後の 1 つの試験の中に s を置いた字（s の 1 行目は PRE の行数＋2 行目） */
const inTest = (s: string) => `${PRE}\ntest("x", async () => {\n  ${s}\n});`;
const FIRST = PRE.split("\n").length + 2;

describe("K-1379 画面の試験の待ち方（類 ① と ⑥）", () => {
  it("K1379-WT-001 本物の木：apps/web/tests の spec に、作り物の口の記録（spec と import をたどった .ts の page.route / context.route の手当ての中で push・++・+=・代入される名前）と読む関数を poll せずに読んで 1 件以上・中身を期待する文と、記録を別の名前に入れる文が 0（0・空・not は除く・poll で待って数える文 400 以上・読んだ spec 300 本以上）", () => {
    const bad = specs.flatMap((p) => readNow(readFileSync(p, "utf8"), p).map((l) => `${rel(p)}:${l}`));
    const polls = specs.reduce((n, p) => n + countPoll(readFileSync(p, "utf8")), 0);
    expect(specs.length, "読んだ spec の数").toBeGreaterThanOrEqual(300);
    expect(polls, "poll で待ってから数える文の数").toBeGreaterThanOrEqual(400);
    expect(bad, "poll せずに作り物の口の記録を読んで 1 件以上・中身を期待する所").toEqual([]);
  });

  it("K1379-WT-002 作りもの：数え（記録の数・数を返す読む関数）の赤の形（toBe(1)・toEqual(2)・toBeGreaterThan(0)・toBeGreaterThanOrEqual(2)・メッセージつき・2 行に折れた形・期待が式・和・差・配列・文の途中の expect・not.toBe(0)・toBeTruthy・expect.soft・名前と比べる toBe(before)・足す数）は 1 文ずつ数え、緑の形（poll・0 と比べる・not・注釈の中・画面の要素の数え）は数えない。字や行の注釈の中の /* で後ろを消さない", () => {
    const red = [
      'expect(count(mk, "x")).toBe(1);',
      'expect(count(mk, "x")).toEqual(2);',
      'expect(count(mk, "x")).toBeGreaterThan(0);',
      'expect(count(mk, "x")).toBeGreaterThanOrEqual(2);',
      'expect(count(mk, "x"), "押した後に 1 回").toBe(1);',
      'expect(\n    count(mk, "longName"),\n  ).toBe(3);',
      'expect(count(mk, "page")).toBe(reread ? 2 : 1);',
      'expect(count(mk, "me")).toBe(before + 1);',
      'if (!retry) return void expect(count(mk, "list")).toBe(1);',
      'expect(count(mk, "a") + count(mk, "b")).toBe(2);',
      'expect(count(mk, "page") - before).toBe(3);',
      'expect([count(mk, "a"), count(mk, "b")]).toEqual([1, 1]);',
      'expect(count(mk, "x")).not.toBe(0);',
      'expect(count(mk, "x")).toBeTruthy();',
      'expect.soft(count(mk, "x")).toBe(1);',
      'expect(count(mk, "must")).toBe(before);',
      "expect(mk.reads).toBe(1);",
      "expect(mk.calls.length).toBe(1);",
    ];
    const green = [
      'await expect.poll(() => count(mk, "x")).toBe(1);',
      "await expect.poll(() => mk.reads).toBeGreaterThanOrEqual(2);",
      'expect(count(mk, "x")).toBe(0);',
      'expect(await page.getByRole("row").count()).toBe(3);',
      'await expect(page.getByRole("row")).toHaveCount(3);',
      '// expect(count(mk, "x")).toBe(1);',
      '/* expect(count(mk, "x")).toBe(1); */ await expect.poll(() => mk.reads).toBe(1);',
      'if (!retry) return void (await expect.poll(() => count(mk, "list")).toBe(1));',
      'expect(count(mk, "x")).toEqual(0);',
      'expect(count(mk, "x")).toBeGreaterThanOrEqual(0);',
      'expect(count(mk, "a") + count(mk, "b")).toBe(0);',
      'expect(count(mk, "x")).not.toBe(1);',
    ];
    for (const s of red) expect(readNow(inTest(s)), s).toHaveLength(1);
    for (const s of green) expect(readNow(inTest(s)), s).toEqual([]);
    // 字や行の注釈の中の /* を塊の注釈の始まりと読まない（後ろの読みを空にしない）
    const head = '// 口 /api/auth/passkey/* を作り物で返す\nconst G = "http://127.0.0.1:38617/**";\n';
    expect(readNow(`${head}${inTest("expect(mk.reads).toBe(1);\n  /** 注 */")}`)).toEqual([FIRST + 2]);
  });

  it("K1379-WT-003 本物の木：/ops の下（/ops/login 以外）へ移るのを URL で待つ spec は、運営の外枠の口を作り物で返す印を持つ（待つファイル 8 本以上）", () => {
    const waiting = specs
      .map((p) => ({ p, f: familyWaits(readFileSync(p, "utf8")) }))
      .flatMap(({ p, f }) => f.filter((x) => x.lines.length > 0).map((x) => ({ p, ...x })));
    const bad = waiting.filter((x) => !x.marked).map((x) => `${rel(x.p)}:${x.lines.join(",")}（${x.family}）`);
    expect(new Set(waiting.map((x) => x.p)).size, "家族の道を URL で待つ spec の数").toBeGreaterThanOrEqual(8);
    expect(bad, "移った先の口を作り物で返さずに、自分で移す頁を URL で待つ所").toEqual([]);
  });

  it("K1379-WT-004 作りもの：⑥ は印の無いファイルの家族の道の待ち（改行した待ちも 1 文）だけを数え、ログインの道・not・印のあるファイルは数えない。注釈の中の字・route の外の字・別物の mockOps・import の無い呼び・signInOps は印にならない", () => {
    const wait = "await expect(page).toHaveURL(/\\/ops$/);";
    const none = familyWaits(`test("x", async () => {\n  ${wait}\n});`)[0]!;
    expect(none).toMatchObject({ family: "ops", lines: [2], marked: false });
    for (const mark of [
      "await page.route(/\\/api\\/v1\\/ops\\/(shell|workspaces)(\\?|$)/, (r) => r.fulfill({ json: {} }));",
      "await page.route(/\\/api\\//, async (route) => route.fulfill({ json: {} }));",
      'await page.route("**/api/**", async (route) => route.fulfill({ json: {} }));',
      'import { mockOps, shellOf } from "./ops-mock";\nawait mockOps(page);',
    ])
      expect(familyWaits(`${mark}\n${wait}`)[0]!.marked, mark).toBe(true);
    for (const other of [
      "await expect(page).toHaveURL(/\\/ops\\/login/);",
      'await page.waitForURL((u) => u.pathname === "/ops/login");',
      "await expect(page).not.toHaveURL(/\\/ops$/);",
      "await expect(page).toHaveURL(/\\/tickets$/);",
    ])
      expect(familyWaits(other)[0]!.lines, other).toEqual([]);
    expect(familyWaits('await page.waitForURL((u) => u.pathname === "/ops/billing");')[0]!.lines).toEqual([1]);
    // 改行した待ちも 1 文で数える（始まりの行）
    expect(familyWaits("await page.waitForURL(\n  (u) => u.pathname === `/ops/notices/${id}`,\n);")[0]!.lines).toEqual([
      1,
    ]);
    // 注釈の中の字は印に数えない・route の外の ops/shell の字も印にならない
    for (const fake of [
      "// /api/v1/ops/shell を作り物で返す\n" + wait,
      "/* await mockOps(page); */\n" + wait,
      'const want = "GET /api/v1/ops/shell";\n' + wait,
      "await page.route(/\\/api\\/v1\\/ops\\/peeks\\//, (r) => r.fulfill({ json: {} }));\n" + wait,
      // 同じ名前の別物（f10-ops-kit の mockOps は外枠の口を返さない）・import の無い呼び・運営で入るだけ（signInOps）
      'import { mockOps } from "./f10-ops-kit";\nawait mockOps(page);\n' + wait,
      "await mockOps(page);\n" + wait,
      "await signInOps(page, base);\n" + wait,
      // 字の中の /** の後ろも注釈にしない（後ろの印の無い待ちを数える）
      'const G = "http://127.0.0.1:38617/**";\n' + wait,
    ])
      expect(familyWaits(fake)[0]!.marked, fake).toBe(false);
  });

  it("K1379-WT-005 本物の木：画面のコードの字「/<家族>/login」の家族が全部 FAMILIES にある（読んだ画面のファイル 300 本以上・ops を 1 本以上で見つける）", () => {
    const files = APP_DIRS.flatMap((d) => walk(d, /\.(ts|tsx)$/));
    const found = new Map<string, string[]>();
    for (const p of files)
      for (const f of familiesInApp(readFileSync(p, "utf8"))) found.set(f, [...(found.get(f) ?? []), rel(p)]);
    expect(files.length, "読んだ画面のファイルの数").toBeGreaterThanOrEqual(300);
    expect(found.get("ops")?.length ?? 0, "運営のログインへ移す画面").toBeGreaterThanOrEqual(1);
    const missing = [...found.keys()].filter((f) => !(f in FAMILIES));
    expect(missing, "自分で移す頁の家族のうち、URL で待つ試験の印が表に無い物").toEqual([]);
    expect(familiesInApp("router.replace(`/ops/login?next=${x}`);\nwindow.location.replace(`/login?next=1`);")).toEqual(
      ["ops"],
    );
    // 定数・href・redirect の字も拾い、注釈の中は拾わない
    expect(familiesInApp('const LOGIN_HREF = "/portal/login";\nredirect("/ops/login");\n// "/x/login"')).toEqual([
      "portal",
      "ops",
    ]);
  });

  it("K1379-WT-006 本物の木：記録の名前を木から拾える（spec と import をたどった .ts の route の手当てから）。記録を拾えた spec 200 本以上・読む関数を拾えた spec 70 本以上・import の先から記録を拾えた spec 150 本以上（何も拾わずに緑にしない）", () => {
    let rec = 0;
    let readers = 0;
    let viaImport = 0;
    for (const p of specs) {
      const own = recordNames([stripComments(readFileSync(p, "utf8"))]);
      const all = recordNames(sourcesOf(p));
      if (all.records.size) rec++;
      if (all.readers.size) readers++;
      if (all.records.size > own.records.size) viaImport++;
    }
    expect(rec, "記録を拾えた spec").toBeGreaterThanOrEqual(200);
    expect(readers, "読む関数を拾えた spec").toBeGreaterThanOrEqual(70);
    expect(viaImport, "import の先（作り物の口の道具）から記録を拾えた spec").toBeGreaterThanOrEqual(150);
  });

  it("K1379-WT-007 作りもの：記録の読みの赤（直の読み・包み・中身・! と ?.・名前だけの記録・読む関数・poll で 1 件を待った後の中身・押した後・toPass の塊の中・waitForResponse の直後・名前に入れて後で 1 件以上・中身で読む文・引数にかっこのある矢印関数の本体で書く記録）と緑（0 件・空・not・poll・下限 0・無いこと・基準の数・数の読む関数の基準・物を組む文・注釈の中・名前に入れただけ・後の比べが not と無いことだけ・poll の塊の中の別名）", () => {
    const red = [
      'expect(mk.calls.filter((c) => c.op === "resume")).toEqual([{ op: "resume" }]);',
      "expect(mk.calls).toHaveLength(1);",
      'expect(mk.calls[0]!.op).toBe("x");',
      'expect(mk.bodies.create).toEqual([{ title: "x" }]);',
      'expect(JSON.stringify(mk.calls[0])).toContain("x");',
      "expect([mk.reads, mk.calls.length]).toEqual([1, 1]);",
      "expect(mk.calls.at(-1)!.op).toBe(0);",
      "expect(last).toEqual({ a: 1 });",
      "expect(saves(mk)).toHaveLength(1);",
      'await expect.poll(() => mk.calls).toHaveLength(1);\n  expect(mk.calls[0]!.op).toBe("x");',
      'await page.getByRole("button").click();\n  expect(mk.calls.some((c) => c.op === "x")).toBe(true);',
      "await expect(async () => {\n    expect(mk.calls).toHaveLength(1);\n  }).toPass();",
      'await page.waitForResponse((r) => r.url().endsWith("/x"));\n  expect(mk.calls).toHaveLength(1);',
      'const c = mk.calls.find((x) => x.op === "move")!;\n  expect(c.op).toBe("move");',
      "const sent = mk.bodies.create[1];\n  expect(sent).toEqual({ a: 1 });",
      // 引数の中にかっこがある矢印関数（def: () => R）の本体で書く記録も拾う
      'const answer = async (route: Route, def: () => unknown) => {\n    box.items.push(def());\n    await route.fulfill({});\n  };\n  await page.route("**/y", (r) => answer(r, () => 1));\n  expect(box.items).toHaveLength(1);',
    ];
    const green = [
      "expect(mk.calls).toHaveLength(0);",
      "expect(mk.calls).toEqual([]);",
      'expect(mk.calls).not.toContainEqual({ op: "x" });',
      "expect([mk.bodies.create, mk.calls]).toEqual([[], []]);",
      'expect(mk.calls.some((c) => c.op === "x")).toBe(false);',
      "expect(mk.calls.length).toBeGreaterThanOrEqual(0);",
      "expect(last).toBeNull();",
      "await expect.poll(() => mk.calls).toHaveLength(1);",
      'await expect.poll(() => mk.calls[0]?.op).toBe("x");',
      "const before = mk.calls.length;",
      "const n = mk.reads;",
      'const k = count(mk, "x");',
      "const state = { calls: [] as string[] };",
      "// expect(mk.calls).toHaveLength(1);",
      // 名前に入れただけ・後の比べが not と無いことだけ・poll の塊の中の別名
      'const c = mk.calls.find((x) => x.op === "move")!;',
      'const c = mk.calls.find((x) => x.op === "y");\n  expect(c).toBeUndefined();\n  expect(c?.op).not.toBe("y");',
      'await expect.poll(() => {\n    const b = mk.calls[0];\n    return b?.op;\n  }).toBe("x");',
    ];
    for (const s of red) expect(readNow(inTest(s)), s).toHaveLength(1);
    for (const s of green) expect(readNow(inTest(s)), s).toEqual([]);
  });

  it("K1379-WT-008 作りもの：場所を問わない（見えた直後・{ timeout } つきの見えた後・toHaveText・toContainText・toHaveCount(0) の後・押した後のどれでも）。記録でない物（手当ての中で作った物に書いた名前・route の外でだけ変わる物・同じ名前の別の物・画面の要素の数え・字の中）は読みにしない。行は expect の字の行", () => {
    const after = [
      'await expect(page.getByText("x")).toBeVisible();',
      'await expect(page.getByText("x")).toBeVisible({ timeout: 15_000 });',
      'await expect(band).toHaveText("PC つながっている");',
      'await expect(d.getByRole("alert")).toContainText("x");',
      "await expect(dlg(page)).toHaveCount(0);",
      "await btn.click();",
    ];
    const reads = [
      'expect(count(mk, "DELETE /x")).toBe(1);',
      "expect(mk.calls.length).toBe(1);",
      "expect(mk.reads).toBe(2);",
      "expect(mk.bodies.create).toEqual([{ token: T }]);",
      "expect(last).toEqual({ a: 1 });",
      'expect(\n    count(mk, "POST /x"),\n  ).toBe(1);',
    ];
    for (const a of after)
      for (const r of reads) expect(readNow(inTest(`${a}\n  ${r}`)), `${a} → ${r}`).toEqual([FIRST + 1]);
    for (const s of [
      'expect(item.title).toBe("a");',
      "expect(MSG.done).toBeTruthy();",
      "const calls = [1];\n  expect(calls).toHaveLength(1);",
      "expect(rows.length).toBeGreaterThan(1);",
      'expect(await page.locator(".row").count()).toBe(1);',
      'expect(text).toContain("calls");',
      "expect(mk.calls.length).toBe(0);",
    ])
      expect(readNow(inTest(s)), s).toEqual([]);
    // 文の途中の expect（for の 1 文）は expect の字の行で数える
    expect(readNow(inTest("for (const h of HOOKS)\n    expect(count(mk, h)).toBe(1);"))).toEqual([FIRST + 1]);
  });

  it("K1379-WT-009 cut_check.py wait（cut.scope_cmd の後ろにつなぐ）：渡された画面の試験に readNow が当たれば <道>:<行> を出して 1、当たらなければ 0。画面の試験でないファイルは見ない。緑のときは標準出力が空・道具の無い木は 0", () => {
    const dir = mkdtempSync(join(ROOT, ".k1379-wait-"));
    try {
      mkdirSync(join(dir, "apps/web/tests/k"), { recursive: true });
      mkdirSync(join(dir, "apps/web/test/_lib"), { recursive: true });
      writeFileSync(
        join(dir, "apps/web/test/_lib/wait-class.ts"),
        readFileSync(join(ROOT, "apps/web/test/_lib/wait-class.ts"), "utf8"),
      );
      writeFileSync(join(dir, "apps/web/tests/k/red.spec.ts"), inTest("expect(mk.calls).toHaveLength(1);"));
      writeFileSync(
        join(dir, "apps/web/tests/k/green.spec.ts"),
        inTest("await expect.poll(() => mk.calls).toHaveLength(1);"),
      );
      // 当たる中身でも画面の試験でないファイルは見ない
      writeFileSync(join(dir, "apps/web/test/k1.test.ts"), inTest("expect(mk.calls).toHaveLength(1);"));
      const run = (...files: string[]) =>
        spawnSync("python3", [join(ROOT, "scripts/ci/cut_check.py"), "wait", "--files", ...files], {
          cwd: dir,
          encoding: "utf8",
        });
      const red = run("apps/web/tests/k/red.spec.ts", "apps/web/tests/k/green.spec.ts", "apps/web/lib/k1.ts");
      expect(red.status, red.stderr).toBe(1);
      expect(red.stderr).toContain(`apps/web/tests/k/red.spec.ts:${FIRST}`);
      expect(red.stderr).not.toContain("green.spec.ts");
      const green = run("apps/web/tests/k/green.spec.ts", "apps/web/test/k1.test.ts");
      expect(green.status, green.stderr).toBe(0);
      expect(green.stdout, "緑のときは標準出力に何も出さない（cut.scope_cmd の JSON を壊さない）").toBe("");
      // 道具の無い木（K-1379 が入っていない段の枝）は見ずに 0（標準エラーに 1 行）
      rmSync(join(dir, "apps/web/test/_lib/wait-class.ts"));
      const none = run("apps/web/tests/k/red.spec.ts");
      expect(none.status, none.stderr).toBe(0);
      expect(none.stdout).toBe("");
      expect(none.stderr).toContain("wait-class.ts が無い");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("K1379-WT-010 作りもの：route の手当ての本体の中の文・手当てに渡す関数（afterWrite）や答えを組む関数の中の文・page.evaluate／localStorage／画面の字／DB の返りを読む関数（sentSpecs・readVals・copyOf など）の呼びとその返りを入れた名前は、作り物の口の記録の読みとして当てない（緑）。同じ記録を手当ての外で読む形・口を作り物にする関数に渡した手順の関数の中（名前で渡す・その場に書いて並びの引数か手当てで使わない鍵で渡す）・手当ての字と同じ名前の関数の中・記録でない返りを入れた試験の外の本当の記録の読みは当てる（赤）", () => {
    const green = [
      // 分けて受ける { afterWrite } と、呼びの側の afterWrite() { … } の書き方も手当てに渡す関数
      'const mockW = async (p: Page, { afterWrite }: { afterWrite?: () => void }) => {\n    await p.route("**/h", async (r) => {\n      afterWrite?.();\n      await r.fulfill({});\n    });\n  };\n  await mockW(page, { afterWrite: () => {\n    const n = mk.calls.at(-1);\n    expect(n).toBeTruthy();\n  } });',
      'const mockV = async (p: Page, o: { afterWrite?: () => void }) => {\n    await p.route("**/i", async (r) => {\n      o.afterWrite?.();\n      await r.fulfill({});\n    });\n  };\n  await mockV(page, {\n    afterWrite() {\n      expect(mk.calls.at(-1)).toBeTruthy();\n    },\n  });',
      // 手当ての中の文（答えを組む側）・口を作り物にする関数に渡す手当て（afterWrite）の中の文
      'await page.route("**/b", async (route) => {\n    const r = mk.calls.find((c) => c.op === "x");\n    await route.fulfill({ json: r });\n  });',
      'const mockX = async (p: Page, o: { afterWrite?: () => void }) => {\n    await p.route("**/c", async (r) => {\n      o.afterWrite?.();\n      await r.fulfill({});\n    });\n  };\n  await mockX(page, {\n    afterWrite: () => {\n      const n = mk.calls.at(-1);\n      expect(n).toBeTruthy();\n    },\n  });',
      // 記録でない返り：page.evaluate・localStorage を読む関数・画面の字を読む関数の返りの下の名前
      "const v = await page.evaluate(() => ({ calls: 1 }));\n  expect(v.calls).toBe(1);",
      'const copyOf = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem("k") ?? "{}"));\n  const c = await copyOf(page);\n  expect(c.calls).toBe(1);',
      'const sent = async (p: Page) => JSON.parse((await p.getByRole("status").textContent()) ?? "{}");\n  expect((await sent(page)).calls).toEqual([1]);',
      'const admin = async (sql: string) => (await pg.query(sql)).rows;\n  const ids = await admin("select 1");\n  expect(ids.calls).toEqual([1]);',
    ];
    const red = [
      // 手当てが受け取った物の鍵でない名前（r.request の request・.then の then）で渡す関数、ほかの位置の引数の入れ子の鍵は外さない
      'const mockZ = async (p: Page, o: { afterWrite?: () => void; extra?: { afterWrite?: () => void } }) => {\n    await p.route("**/g", async (r) => {\n      o.afterWrite?.();\n      void r.request().url();\n      await r.fulfill({}).then(() => undefined);\n    });\n  };\n  await mockZ(page, { request: () => {\n    expect(mk.calls).toHaveLength(1);\n  } });',
      'const mockZ = async (p: Page, o: { afterWrite?: () => void; extra?: { afterWrite?: () => void } }) => {\n    await p.route("**/g", async (r) => {\n      o.afterWrite?.();\n      void r.request().url();\n      await r.fulfill({}).then(() => undefined);\n    });\n  };\n  await mockZ(page, { then: () => {\n    expect(mk.calls).toHaveLength(1);\n  } });',
      'const mockZ = async (p: Page, o: { afterWrite?: () => void; extra?: { afterWrite?: () => void } }) => {\n    await p.route("**/g", async (r) => {\n      o.afterWrite?.();\n      void r.request().url();\n      await r.fulfill({}).then(() => undefined);\n    });\n  };\n  await mockZ(page, { extra: { afterWrite: () => {\n    expect(mk.calls).toHaveLength(1);\n  } } });',
      // その場に書いた手順の関数（並びの引数・手当てで使わない鍵）の中の読みは外さない
      'const withMock = async (p: Page, run: () => Promise<void>) => {\n    await p.route("**/e", async (r) => {\n      await r.fulfill({});\n    });\n    await run();\n  };\n  await withMock(page, async () => {\n    expect(mk.calls).toHaveLength(1);\n  });',
      'const mockY = async (p: Page, o: { run?: () => Promise<void>; afterWrite?: () => void }) => {\n    await p.route("**/f", async (r) => {\n      o.afterWrite?.();\n      await r.fulfill({});\n    });\n    await o.run?.();\n  };\n  await mockY(page, {\n    run: async () => {\n      expect(mk.calls).toHaveLength(1);\n    },\n  });',
      // 手当ての外（試験の本文）で同じ記録を読む・答えを組む関数でない読む関数の呼び
      'await page.route("**/b", async (route) => {\n    await route.fulfill({ json: {} });\n  });\n  expect(mk.calls.find((c) => c.op === "x")).toBeTruthy();',
      'const mockX = async (p: Page, o: { afterWrite?: () => void }) => {\n    await p.route("**/c", async (r) => {\n      o.afterWrite?.();\n      await r.fulfill({});\n    });\n  };\n  await mockX(page, {});\n  expect(mk.calls.at(-1)).toBeTruthy();',
      "const v = await page.evaluate(() => ({ calls: 1 }));\n  expect(mk.calls).toHaveLength(v.calls);",
      "expect(saves(mk)).toHaveLength(1);",
      // 口を作り物にする関数に渡した手順の関数（その場に書いた関数でない）の中の読みは外さない
      'const mockX = async (p: Page, o: { afterWrite?: () => void }) => {\n    await p.route("**/c", async (r) => {\n      o.afterWrite?.();\n      await r.fulfill({});\n    });\n  };\n  const drive = async () => {\n    expect(mk.calls).toHaveLength(1);\n  };\n  await mockX(page, {}, drive);',
      // 手当ての中の字（"publish"）と同じ名前の関数の本体は外さない
      'await page.route("**/d", async (route) => {\n    await route.fulfill({ json: { op: "publish" } });\n  });\n  const publish = () => {\n    expect(mk.calls).toHaveLength(1);\n  };',
    ];
    for (const s of green) expect(readNow(inTest(s)), s).toEqual([]);
    for (const s of red) expect(readNow(inTest(s)), s).toHaveLength(1);
    // 記録でない返りを入れた名前は、入れた試験の中だけ（別の試験の本当の記録 mk.calls は当てる）
    expect(
      readNow(
        `${PRE}\ntest("a", async () => {\n  const mk = await page.evaluate(() => ({ calls: [1] }));\n  expect(mk.calls).toHaveLength(1);\n});\ntest("b", async () => {\n  expect(mk.calls).toHaveLength(1);\n});`,
      ),
    ).toEqual([FIRST + 4]);
  });
});
