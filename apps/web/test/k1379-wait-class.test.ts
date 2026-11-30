// K-1379「画面の試験の待ち方（類 ① と ⑥）を木の全部で字で止める」の試験（K-1378 の子・字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1379-WT-…）は 11_tickets/K-1379.md の表のマスに 1 対 1 で結ぶ。字を読む道具は ./_lib/wait-class.ts。
// WT-001 は木の全部を見るので、兄弟の葉 K-1380〜K-1384（受け持ちのファイルの直し）が段の枝にそろって緑になる。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  APP_DIRS,
  FAMILIES,
  TESTS,
  allSpecs,
  countPoll,
  familiesInApp,
  familyWaits,
  readNow,
  readerNames,
  rel,
  walk,
} from "./_lib/wait-class";

const specs = allSpecs();

describe("K-1379 画面の試験の待ち方（類 ① と ⑥）", () => {
  it("K1379-WT-001 本物の木：apps/web/tests の spec に、作り物の口の記録・数を poll せずに読んで 1 件以上・中身を期待する文（場所を問わない・0・空・not は除く）と、記録を別の名前に入れる文・読みの名前で終わらない読む関数が 0（poll で待って数える文 400 以上・読んだ spec 300 本以上）", () => {
    const bad = specs.flatMap((p) => readNow(readFileSync(p, "utf8")).map((l) => `${rel(p)}:${l}`));
    const polls = specs.reduce((n, p) => n + countPoll(readFileSync(p, "utf8")), 0);
    expect(specs.length, "読んだ spec の数").toBeGreaterThanOrEqual(300);
    expect(polls, "poll で待ってから数える文の数").toBeGreaterThanOrEqual(400);
    expect(bad, "poll せずに作り物の口の記録・数を読んで 1 件以上・中身を期待する所").toEqual([]);
  });

  it("K1379-WT-002 作りもの：数え（count( の呼び）の赤の形（期待が式・和・差・配列・文の途中の expect・2 行に折れた形・not.toBe(0)・toBeTruthy・expect.soft・画面の数え await …count()・記録の toHaveLength(1)・名前と比べる toBe(before)）は 1 文ずつ数え、緑の形（poll・0 と比べる・not・注釈の中）は数えない。字や行の注釈の中の /* で後ろを消さない", () => {
    const red = [
      'expect(mk.count("publish")).toBe(1);',
      'expect(x.mk.count("save")).toEqual(2);',
      'expect(mk.count("save")).toBeGreaterThan(0);',
      'expect(mk.count("layers")).toBeGreaterThanOrEqual(2);',
      'expect(mk.count("a"), "押した後に 1 回").toBe(1);',
      'expect(\n    mk.count("longName"),\n  ).toBe(3);',
      'expect(mk.count("page", P_EXPENSE)).toBe(reread ? 2 : 1);',
      'expect(mk.count("me")).toBe(before + 1);',
      'if (!retry) return void expect(ap.count("list")).toBe(1);',
      'expect(ap.count("approve") + ap.count("decline")).toBe(2);',
      'expect(mk.count("page") - before).toBe(3);',
      'expect([mk.count("notices"), mk.count("status")]).toEqual([1, 1]);',
      'expect(mk.count("x")).not.toBe(0);',
      'expect(mk.count("x")).toBeTruthy();',
      'expect.soft(mk.count("x")).toBe(1);',
      // 場所を問わない決まりで赤にした形（画面の数え・記録の長さ・名前と比べる形）
      'expect(await page.getByRole("row").count()).toBe(3);',
      "expect(mk.calls).toHaveLength(1);",
      'expect(x.count("must")).toBe(before);',
    ];
    const green = [
      'await expect.poll(() => mk.count("publish")).toBe(1);',
      'await expect.poll(() => x.mk.count("save")).toBeGreaterThanOrEqual(2);',
      'expect(mk.count("publish")).toBe(0);',
      '// expect(mk.count("publish")).toBe(1);',
      '/* expect(mk.count("publish")).toBe(1); */ await expect.poll(() => mk.count("x")).toBe(1);',
      'if (!retry) return void (await expect.poll(() => ap.count("list")).toBe(1));',
      'expect(mk.count("publish")).toEqual(0);',
      'expect(mk.count("publish")).toBeGreaterThanOrEqual(0);',
      'expect(x.count("similar") + r.count("raise")).toBe(0);',
      'expect(mk.count("x")).not.toBe(1);',
    ];
    for (const s of red) expect(readNow(`test("x", async () => {\n  ${s}\n});`), s).toHaveLength(1);
    for (const s of green) expect(readNow(`test("x", async () => {\n  ${s}\n});`), s).toEqual([]);
    expect(countPoll(green.join("\n"))).toBe(4);
    // 字や行の注釈の中の /* を塊の注釈の始まりと読まない（後ろの数えを空にしない）
    const head = '// 口 /api/auth/passkey/* を作り物で返す\nconst G = "http://127.0.0.1:38617/**";\n';
    expect(readNow(`${head}test("x", async () => {\n  expect(mk.count("a")).toBe(1);\n  /** 注 */\n});`)).toEqual([4]);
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

  it("K1379-WT-006 本物の木：apps/web/tests の .ts の全部（spec と作り物の口の道具）で、記録を読む関数（const <f> = (…) => … の右辺が記録を読む）の名前が calls・Calls・bodies・Bodies・count・Count で終わる（読んだファイル 380 本以上）", () => {
    const files = walk(TESTS, /\.ts$/);
    const bad = files.flatMap((p) => readerNames(readFileSync(p, "utf8")).map((l) => `${rel(p)}:${l}`));
    expect(files.length, "読んだ .ts の数").toBeGreaterThanOrEqual(380);
    expect(bad, "読みの名前で終わらない、記録を読む関数").toEqual([]);
  });

  it("K1379-WT-007 作りもの：記録の読みの赤（直の読み・包み・中身・! と ?.・poll の後の中身・押した後・toPass の塊の中・別の口の waitForResponse の後・別名の文・読みの名前で終わらない読む関数）と緑（0 件・空・not・poll・下限 0・無いこと・同じ口の waitForResponse の直後・基準の数・書く関数・鍵の calls:）", () => {
    const red = [
      'expect(mk.calls.filter((c) => c.op === "resume")).toEqual([{ op: "resume" }]);',
      "expect(s.calls).toHaveLength(1);",
      "expect(r.calls[0]!.body).toEqual({ a: 1 });",
      'expect(m.bodies.create).toEqual([{ title: "x" }]);',
      'expect(JSON.stringify(s.calls[0])).toContain("x");',
      "expect([m.reads, r.calls.length]).toEqual([1, 1]);",
      "expect(s!.calls).toHaveLength(1);",
      "expect(s.calls[0]!.version).toBe(0);",
      "expect(s.calls.at(-1)!.version).toBe(0);",
      "expect(bodies[0]).toEqual({});",
      'expect(await calls("signIn")).toBe(1);',
      "expect(m.listCalls).toHaveLength(1);",
      'expect(saveCalls(mk)[0]!.id).toBe("x");',
      // poll で 1 件を待った後の中身の読みも poll にする（どの確かめの後かを条件にしない）
      "await expect.poll(() => s.calls).toHaveLength(1);\n  expect(s.calls[0]!.version).toBe(3);",
      'await page.getByRole("button").click();\n  expect(w.calls.some((c) => c.method === "POST")).toBe(true);',
      "await expect(async () => {\n    expect(s.calls).toHaveLength(1);\n  }).toPass();",
      'await page.waitForResponse((r) => r.url().endsWith("/x"));\n  expect(s.calls).toHaveLength(1);',
      // 記録を別の名前に入れる文（名前に入れると poll にできない）・読みの名前で終わらない読む関数
      'const c = mk.calls.find((x) => x.op === "move")!;',
      "const sent = m.bodies.create![1];",
      'const saves = (mk) => mk.calls.filter((c) => c.op === "save");',
      "await expect.poll(() => {\n    const b = s.calls[0];\n    return b?.body;\n  }).toEqual({ a: 1 });",
    ];
    const green = [
      "expect(s.calls).toHaveLength(0);",
      "expect(mk.calls).toEqual([]);",
      'expect(mk.calls).not.toContain("x");',
      "expect(m.bodies.publish ?? []).toEqual([]);",
      "expect([m.bodies.reply ?? [], m.bodies.update ?? []]).toEqual([[], []]);",
      "expect([m.adds.length, m.updates.length]).toEqual([0, 0]);",
      'expect(mk.calls.some((c) => c.op === "x")).toBe(false);',
      "expect(m.calls.length).toBeGreaterThanOrEqual(0);",
      "expect(m.bodies.publish).toBeUndefined();",
      "await expect.poll(() => s.calls).toHaveLength(1);",
      "await expect.poll(() => s.calls[0]?.body).toEqual({ a: 1 });",
      'await page.waitForResponse((r) => r.url().endsWith("/x") && s.calls.length > 0);\n  expect(s.calls).toHaveLength(1);',
      // 基準の数・数の読む関数・書く関数・鍵の calls:・記録を作る呼び
      "const before = mk.calls.length;",
      'const n = count(m, "GET /a");',
      'const readCount = () => w.calls.filter((c) => c.method === "GET").length;',
      "const held = async (r, key: keyof typeof calls) => {\n    calls[key] += 1;\n  };",
      "const add = (c) => m.calls.push(c);",
      "const state = { calls: [] as string[] };",
      'const saveCalls = (mk) => mk.calls.filter((c) => c.op === "save");',
      "// expect(s.calls).toHaveLength(1);",
    ];
    const wrap = (s: string) => readNow(`test("x", async () => {\n  ${s}\n});`);
    for (const s of red) expect(wrap(s), s).toHaveLength(1);
    for (const s of green) expect(wrap(s), s).toEqual([]);
    // 読む関数の名前は作り物の口の道具（export const）でも見る
    expect(
      readerNames("export const pathsOf = (m) => m.calls.map((c) => c);\nexport const pathCalls = (m) => m.calls;"),
    ).toEqual([1]);
  });

  it("K1379-WT-008 作りもの：場所を問わない（見えた直後・{ timeout } つきの見えた後・toHaveText・toContainText・toHaveCount(0) の後・押した後のどれでも）。読みの字は calls/bodies で終わる名前・count( の呼び・小文字で始まる 2 段以上の名前の長さで、! ?. を挟む長さ・定数の長さ・呼ばない count・字の中は読みにしない。行は expect の字の行", () => {
    const after = [
      'await expect(page.getByText("x")).toBeVisible();',
      'await expect(page.getByText("x")).toBeVisible({ timeout: 15_000 });',
      'await expect(band).toHaveText("PC つながっている");',
      'await expect(d.getByRole("alert")).toContainText("x");',
      "await expect(dlg(page)).toHaveCount(0);",
      "await btn.click();",
    ];
    const reads = [
      "expect(count(ws, `DELETE /api/v1/ops/peeks/${ID}`)).toBe(1);",
      "expect(d.deletes.length).toBe(1);",
      "expect(mk.sw.switches.length).toBe(2);",
      "expect(m.setupBodies).toEqual([{ token: T }]);",
      'expect(await count("select count(*)::int as n from tasks", [id])).toBe(1);',
      'expect(\n    count(ws, "POST /api/v1/x"),\n  ).toBe(1);',
    ];
    for (const a of after)
      for (const r of reads)
        expect(readNow(`test("x", async () => {\n  ${a}\n  ${r}\n});`), `${a} → ${r}`).toEqual([3]);
    for (const s of [
      "expect(yf!.why.length).toBeGreaterThan(10);",
      "expect(act?.source?.length ?? 0).toBeGreaterThan(0);",
      "expect(CFG.groups.length).toBeGreaterThan(0);",
      "expect(rows.length).toBeGreaterThan(1);",
      'await expect(count).toHaveText("1");',
      'expect(page.locator(".k-nav-count")).toBeTruthy();',
      'expect(text).toContain("calls");',
      "expect(d.deletes.length).toBe(0);",
    ])
      expect(readNow(`test("x", async () => {\n  ${s}\n});`), s).toEqual([]);
    // 文の途中の expect（for の 1 文）は expect の字の行で数える
    expect(readNow("for (const h of HOOKS)\n  expect(count(m, h)).toBe(1);")).toEqual([2]);
  });
});
