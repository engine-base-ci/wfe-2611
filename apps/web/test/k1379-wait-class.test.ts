// K-1379「画面の試験の待ち方（類 ① と ⑥）を木の全部で字で止める」の試験（K-1378 の子・字を読むだけ・ブラウザなし）。
// テストの名前の頭の行 ID（K1379-WT-…）は 11_tickets/K-1379.md の表のマスに 1 対 1 で結ぶ。字を読む道具は ./_lib/wait-class.ts。
// WT-001 は木の全部を見るので、兄弟の葉 K-1380〜K-1384（受け持ちのファイルの直し）が段の枝にそろって緑になる。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_DIRS,
  FAMILIES,
  TESTS,
  allSpecs,
  countNow,
  countPoll,
  familiesInApp,
  familyWaits,
  recordNow,
  rel,
  visibleThenRead,
  walk,
} from "./_lib/wait-class";

const specs = allSpecs();

describe("K-1379 画面の試験の待ち方（類 ① と ⑥）", () => {
  it("K1379-WT-001 本物の木：apps/web/tests の spec に、poll せずに口の数を数えて 1 回以上を期待する文と、見えた直後に poll せずに口の数・記録を読む文（0・空・not を除く）が 0（直した poll の数え 400 以上・読んだ spec 300 本以上）", () => {
    const bad = specs.flatMap((p) => countNow(readFileSync(p, "utf8")).map((l) => `${rel(p)}:${l}`));
    const polls = specs.reduce((n, p) => n + countPoll(readFileSync(p, "utf8")), 0);
    expect(specs.length, "読んだ spec の数").toBeGreaterThanOrEqual(300);
    expect(polls, "poll で待ってから数える文の数（直した 433 か所を含む）").toBeGreaterThanOrEqual(400);
    expect(bad, "poll せずに口の数を数えて 1 回以上を期待する所").toEqual([]);
    // 見えた直後の形（cut.shapes の 1 つ目と同じ決まり・0・空・not は外す）
    const seen = specs.flatMap((p) => visibleThenRead(readFileSync(p, "utf8")).map((l) => `${rel(p)}:${l}`));
    expect(seen, "見えた直後に poll せずに口の数・記録を読む所").toEqual([]);
  });

  it("K1379-WT-002 作りもの：① の赤の形（期待が式・和・差・配列・文の途中の expect・2 行に折れた形・not.toBe(0)・toBeTruthy・expect.soft を含む）は 1 文ずつ数え、緑の形（poll・0 と比べる・名前と比べる・注釈の中）は数えない。字や行の注釈の中の /* で後ろを消さない", () => {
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
    ];
    const green = [
      'await expect.poll(() => mk.count("publish")).toBe(1);',
      'await expect.poll(() => x.mk.count("save")).toBeGreaterThanOrEqual(2);',
      'expect(mk.count("publish")).toBe(0);',
      'expect(await page.getByRole("row").count()).toBe(3);',
      "expect(mk.calls).toHaveLength(1);",
      '// expect(mk.count("publish")).toBe(1);',
      '/* expect(mk.count("publish")).toBe(1); */ await expect.poll(() => mk.count("x")).toBe(1);',
      'if (!retry) return void (await expect.poll(() => ap.count("list")).toBe(1));',
      'expect(mk.count("publish")).toEqual(0);',
      'expect(mk.count("publish")).toBeGreaterThanOrEqual(0);',
      'expect(x.count("must")).toBe(before);',
      'expect(x.count("similar") + r.count("raise")).toBe(0);',
      'expect(mk.count("x")).not.toBe(1);',
    ];
    for (const s of red) expect(countNow(`test("x", async () => {\n  ${s}\n});`), s).toHaveLength(1);
    for (const s of green) expect(countNow(`test("x", async () => {\n  ${s}\n});`), s).toEqual([]);
    expect(countPoll(green.join("\n"))).toBe(4);
    // 字や行の注釈の中の /* を塊の注釈の始まりと読まない（後ろの数えを空にしない）
    const head = '// 口 /api/auth/passkey/* を作り物で返す\nconst G = "http://127.0.0.1:38617/**";\n';
    expect(countNow(`${head}test("x", async () => {\n  expect(mk.count("a")).toBe(1);\n  /** 注 */\n});`)).toEqual([4]);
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

  it("K1379-WT-006 本物の木：作り物の口の記録（.calls・.bodies）を poll せずに読み、1 件以上・中身を期待する所が 0（別名・包んだ読み・! と ?. の形も・同じ名前の待ちの後・0 件・呼ばないは外す・台帳の名前は NOT_MOCK_RECORDS）", () => {
    const bad = specs.flatMap((p) =>
      recordNow(readFileSync(p, "utf8"), relative(TESTS, p)).map((l) => `${rel(p)}:${l}`),
    );
    expect(bad, "poll せずに口の記録を読んで 1 件以上・中身を期待する所").toEqual([]);
  });

  it("K1379-WT-007 作りもの：記録の読みの赤（直の読み・別名・包み・! と ?.・中身の toBe(0)・別の名前を待った後・押した後）と緑（0 件・空・呼ばない・同じ名前の待ちの後・toPass と poll の塊の中・基準の数・台帳の名前）", () => {
    const red = [
      'expect(mk.calls.filter((c) => c.op === "resume")).toEqual([{ op: "resume" }]);',
      "expect(s.calls).toHaveLength(1);",
      "expect(r.calls[0]!.body).toEqual({ a: 1 });",
      'expect(mk.calls.map((c) => c.op)).toEqual(["me"]);',
      'expect(m.calls.filter((c) => c === "POST x").length).toBe(1);',
      'expect(m.bodies.create).toEqual([{ title: "x" }]);',
      // 別名に入れて読む（別名の文の行を数える）
      'const sent = m.bodies.create![1] as Record<string, unknown>;\n  expect(sent["mode"]).toBe("x");',
      'const c = mk.calls.find((x) => x.op === "move")!;\n  expect(c.body).toEqual({ id: 1 });',
      'const ops = mk.calls.slice(before).map((c) => c.op);\n  expect(ops).toContain("page");',
      // 包んで読む
      'expect((m.bodies.create![0] as Record<string, unknown>)["plans"]).toEqual(["team"]);',
      'expect(JSON.stringify(s.calls[0])).toContain("x");',
      'expect(String(x.calls[0]!.body)).toBe("a");',
      "expect([m.reads, r.calls.length]).toEqual([1, 1]);",
      // 名前と .calls の間の ! と ?.
      "expect(s!.calls).toHaveLength(1);",
      "expect(s?.calls[0]?.body).toEqual({ a: 1 });",
      // 中身を 0 と比べる（0 件ではない）
      "expect(s.calls[0]!.version).toBe(0);",
      // 別の名前を待った直後・押した後
      'await expect.poll(() => other.count("x")).toBe(1);\n  expect(s.calls).toHaveLength(1);',
      'await expect.poll(() => s.calls).toHaveLength(1);\n  await page.getByRole("button").click();\n  expect(s.calls[1]!.body).toEqual({});',
      'await expect.poll(() => new URL(page.url()).pathname).toBe("/x");\n  expect(m.bodies).toEqual([{ t: 1 }]);',
      // 読む関数で包んだ読み（引数の名前・外の名前）
      'const saves = (mk) => mk.calls.filter((c) => c.op === "save");\n  await page.getByRole("button").click();\n  expect(saves(mk)).toHaveLength(1);',
      'const countOf = (w, m, re) => w.calls.filter((c) => c.method === m && re.test(c.path)).length;\n  await page.getByRole("button").click();\n  expect(countOf(w, "POST", /x/)).toBe(1);',
      'const homes = () => w.calls.filter((c) => c.method === "GET");\n  expect(homes()).toHaveLength(1);',
      // .at(-1) の後の 0 は中身の読み
      "expect(s.calls.at(-1)!.version).toBe(0);",
      // 名前・定数と比べる形（押した後）は中身の読み（数と名前の比べだけを外す）
      'await page.getByRole("button").click();\n  expect(w.calls.some((c) => c.method === "POST")).toBe(true);',
      'await page.getByRole("button").click();\n  expect(m.bodies.create).toEqual(BODY);',
    ];
    const green = [
      "expect(s.calls).toHaveLength(0);",
      "expect(mk.calls).toEqual([]);",
      'expect(mk.calls).not.toContain("x");',
      'expect(mk.calls.filter((c) => c.op === "save")).toEqual([]);',
      "expect(m.bodies.publish ?? []).toEqual([]);",
      "expect([m.bodies.reply ?? [], m.bodies.update ?? []]).toEqual([[], []]);",
      "expect([m.reads, r.calls.length]).toEqual([1, 0]);",
      'expect(mk.calls.some((c) => c.op === "x")).toBe(false);',
      "expect(m.calls.length).toEqual(0);",
      "expect(m.calls.length).toBeGreaterThanOrEqual(0);",
      "await expect.poll(() => s.calls).toHaveLength(1);",
      "await expect.poll(() => s.calls).toHaveLength(1);\n  expect(s.calls[0]!.version).toBe(3);",
      // 同じ名前の待ちの後は、間の読みと画面の確かめを越えて外す（改行した poll も）
      'await expect\n    .poll(() => s.calls)\n    .toHaveLength(1);\n  expect(s.calls[0]!.a).toBe(1);\n  await expect(page.getByText("x")).toBeVisible();\n  expect(s.calls[0]!.b).toBe(2);',
      'await page.waitForResponse((r) => r.url().endsWith("/x") && s.calls.length > 0);\n  expect(s.calls).toHaveLength(1);',
      "await expect(async () => {\n    expect(s.calls).toHaveLength(1);\n  }).toPass();",
      "await expect.poll(() => {\n    return s.calls[0]?.body;\n  }).toEqual({ a: 1 });",
      // 基準の数は読みにしない・数の字の無い名前と比べる形（増えない）は外す
      "const before = mk.calls.length;\n  expect(before).toBe(2);",
      'const reads = () => w.calls.filter((c) => c.m === "GET").length;\n  const before = reads();\n  expect(reads()).toBe(before);',
      // 読む関数の poll の後の読み・記録の toBeUndefined（呼ばない）・字の中の別名の名前・正規表現の字の中の引用符の後の注釈
      'const saves = (mk) => mk.calls.filter((c) => c.op === "save");\n  await expect.poll(() => saves(mk).length).toBe(1);\n  expect(saves(mk)[0]!.body).toEqual({ a: 1 });',
      "expect(m.bodies.publish).toBeUndefined();",
      'const sent = m.calls.slice();\n  await expect(page.getByText("sent")).toBeVisible();\n  await expect.poll(() => m.calls).toHaveLength(1);',
      "if (/[\"']x/.test(a)) {\n  }\n  // expect(s.calls).toHaveLength(1);",
    ];
    const wrap = (s: string) => recordNow(`test("x", async () => {\n  ${s}\n});`);
    for (const s of red) expect(wrap(s), s).toHaveLength(1);
    for (const s of green) expect(wrap(s), s).toEqual([]);
    // 台帳の例外は名前だけ：同じファイルの作り物の記録の読みは数える
    const k466 = "k/k466-shell-badges.spec.ts";
    const ledger =
      'test("x", async () => {\n  const detail = by.get("/t")!;\n  expect(detail.calls).toContain("x");\n  expect(s!.calls, "p").toContain("y");\n});';
    expect(recordNow(ledger, k466), "台帳の読み（detail・s）").toEqual([]);
    expect(
      recordNow('test("x", async () => {\n  expect(mk.calls).toHaveLength(1);\n});', k466),
      "台帳の名前でない読み",
    ).toEqual([2]);
    // 遡りは試験の外の関数の頭で止まる（前の試験の poll に着かない）
    const outer =
      'test("a", async () => {\n  await expect.poll(() => m.calls).toHaveLength(1);\n});\nfunction check(m) {\n  expect(m.calls).toHaveLength(2);\n}';
    expect(recordNow(outer), "試験の外の関数の中の読み").toEqual([5]);
  });
  it("K1379-WT-008 作りもの：見えた直後の形（cut.shapes の 1 つ目と同じ決まり）は、.toBeVisible(); のすぐ次の文が poll の外の expect で count・calls・length を読み 0・空・not でない所を 1 文ずつ数え、0・空・not・poll・見えた直後でない所は数えない（expect(await …) の読みも数える）", () => {
    const seen = 'await expect(page.getByText("x")).toBeVisible();\n  ';
    const red = [
      'expect(count(m, "GET /api/v1/ops/members")).toBe(1);',
      "expect(m.setupBodies.length).toBe(1);",
      'expect(pathsOf(m).filter((p) => p === "/api/v1/shell").length).toBe(1);',
      "expect(api.length).toBe(opened);",
      'expect(\n    count(ws, "POST /api/v1/x"),\n  ).toBe(1);',
      'expect([count({ calls }, "GET /a"), n]).toEqual([\n    1, 2,\n  ]);',
      "expect.soft(m.calls).toHaveLength(1);",
      "\n  // 注\n  expect(l.adds.length).toBe(1);",
      'expect(await calls("signIn")).toBe(1);',
      'expect(await page.locator(".row").count()).toBe(1);',
    ];
    const green = [
      "expect(m.calls.length).toBe(0);",
      "expect(m.calls).toEqual([]);",
      "expect(m.calls).toStrictEqual([]);",
      'expect(count(m, "PUT")).toHaveLength(0);',
      'expect(count(m, "POST")).not.toBe(1);',
      'await expect.poll(() => count(m, "GET /a")).toBe(1);',
      'expect(page.getByText("y")).toBeTruthy();',
    ];
    const wrap = (s: string) => visibleThenRead(`test("x", async () => {\n  ${seen}${s}\n});`);
    for (const s of red) expect(wrap(s), s).toHaveLength(1);
    for (const s of green) expect(wrap(s), s).toEqual([]);
    // 文の終わりで数える：for の 1 文の画面の確かめの次も見えた直後
    expect(
      visibleThenRead(
        'for (const d of ds)\n  await expect(page.getByText(d)).toBeVisible();\nexpect(count(m, "GET /t")).toBe(1);',
      ),
    ).toEqual([3]);
    // 見えた直後でない（押した後・別の確かめの後）は数えない（ほかの形は countNow・recordNow が見る）
    for (const s of [
      'await btn.click();\nexpect(count(m, "GET /a")).toBe(1);',
      'await expect(btn).toBeEnabled();\nexpect(count(m, "GET /a")).toBe(1);',
      '// await expect(a).toBeVisible();\nconst n = 1;\nexpect(count(m, "GET /a")).toBe(1);',
    ])
      expect(visibleThenRead(s), s).toEqual([]);
  });
});
