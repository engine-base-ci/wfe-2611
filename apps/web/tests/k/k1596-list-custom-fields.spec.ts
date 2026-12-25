// v1.0.7 K-1596「チケットの一覧で追加項目を絞り込みと列に出す」の第 1 段（口・絞り込み・表示設定）の画面の試験（実 Chrome・実装より先に積む）。
//   会社の追加項目（選ぶ型）ごとに、検索条件の帯に選ぶ欄が 1 つ・「詳しく」の項目に 1 つ。表示設定の「追加項目」の組で列に選べる（既定は出さない）。
//   追加項目のマスタは種別の口 listTicketKinds の答え（各種別の fields）から読む（口を足さない）。選んだ絞り込みは URL と口の cf（`項目:選択肢[:選択肢]` をコンマで）。
//   第 1 段では表示設定に「追加項目」の組を出さない・口に cf_fields を送らない（表に列を描く第 2 段で出す。そのときの行は K1596-UI-007・008）。
//   マスタに無い物が入った古い cf は、マスタを読んでから 1 回だけ一覧の口を読む（一瞬の 0 件を出さない）。8 つ選んだら残りの欄は押せない形と一言。
//   種別の口が読めない・読み中で URL に cf があるときは「追加項目：指定あり」と［外す］。
//   口は網の手前で差し替える（f7-list-mock.ts の mockMine・この中の mockKinds が種別の口を上書き）。固定の待ちは使わない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page, type Route } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { kList, kOptions, kPick, kPickMany } from "../_lib/kselect";
import { BAND_PAIRS, band, field } from "./band-kit";
import { KIND_QA, ME, SALES, TASK, idOf, item, mockMine, ok, queryOf, type MineMock } from "./f7-list-mock";
import { open, overflowX, rowsOf } from "./list-mock";
import { mockMilestones } from "./milestone-list-mock";
import { mockPriorities } from "./priorities-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

test.use({ timezoneId: "Asia/Tokyo" });

const ALL = "/tickets?view=all";
const NOW = "2026-11-02T10:00:00+09:00";
// 下絵（/dev/mock/v104-controls の data.ts の CUSTOM_FIELDS）と同じ id と名前
const WORK = "c0000000-0000-4000-8000-000000000001";
const FIX = "c1000000-0000-4000-8000-000000000001";
const SKILL = "c1000000-0000-4000-8000-000000000002";
const TAGS = "c0000000-0000-4000-8000-000000000002";
const TAG_A = "c2000000-0000-4000-8000-000000000001";
const TAG_B = "c2000000-0000-4000-8000-000000000002";
const NOTE = "c0000000-0000-4000-8000-000000000003";
const GONE = "c9000000-0000-4000-8000-000000000009";
const STORE_HEAD = "kaname.ticket-list.custom-columns";
const MAX_NOTE = "追加項目で絞れるのは 8 つまでです";

interface FieldA {
  id: string;
  name: string;
  field_type: string;
  position: number;
  options: { id: string; name: string; position: number }[];
}
const F_WORK: FieldA = {
  id: WORK,
  name: "作業の区分",
  field_type: "select",
  position: 1,
  options: [
    { id: FIX, name: "バグ・改修・更新", position: 1 },
    { id: SKILL, name: "スキルの更新", position: 2 },
  ],
};
const F_TAGS: FieldA = {
  id: TAGS,
  name: "札",
  field_type: "multi_select",
  position: 2,
  options: [
    { id: TAG_A, name: "A", position: 1 },
    { id: TAG_B, name: "B", position: 2 },
  ],
};
const F_NOTE: FieldA = { id: NOTE, name: "メモ", field_type: "short_text", position: 3, options: [] };
const WITH_FIELDS: FieldA[][] = [
  [F_WORK, F_NOTE],
  [F_WORK, F_TAGS],
];
const ONLY_WORK: FieldA[][] = [[F_WORK], [F_WORK]];
const NO_FIELDS: FieldA[][] = [[], []];

/** 選ぶ型の追加項目を n 個（区分 1〜n・選択肢は「あり」1 つ） */
const manyFields = (n: number): FieldA[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `ca000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    name: `区分 ${i + 1}`,
    field_type: "select",
    position: i + 1,
    options: [{ id: `cb000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`, name: "あり", position: 1 }],
  }));

/** 種別の口を、追加項目（fields）つきの答えに差し替える（後から足した道すじが先に当たる）。読んだ数を覚える。
 *  fail＝その番号で失敗させる／hold()＝答えを止め、返した関数を呼ぶと答える */
async function mockKinds(page: Page, fields: FieldA[][]) {
  const k = {
    reads: 0,
    fail: 0,
    gate: null as Promise<void> | null,
    hold(): () => void {
      let open: () => void = () => undefined;
      k.gate = new Promise<void>((r) => (open = r));
      return open;
    },
  };
  await page.route(/\/api\/v1\/ticket_kinds(\?|$)/, async (route: Route) => {
    k.reads += 1;
    if (k.gate) await k.gate;
    if (k.fail)
      return route.fulfill({
        status: k.fail,
        contentType: "application/json",
        body: JSON.stringify({ error: "unavailable", code: "E-SYS-001", message: "読み込めませんでした" }),
      });
    const data = [
      { id: TASK, name: "タスク", sections: [], fields: fields[0] ?? [] },
      { id: KIND_QA, name: "QA", sections: [], fields: fields[1] ?? [] },
    ];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data, meta: { limit: 50 } }),
    });
  });
  return k;
}

const lastOf = (xs: readonly URLSearchParams[]) => queryOf(xs[xs.length - 1] ?? new URLSearchParams());
const work = (p: Page) => field(p, "作業の区分");
const tags = (p: Page) => field(p, "札");
const settingsBtn = (p: Page) => p.getByRole("button", { name: "表示設定", exact: true });
const settings = (p: Page) => p.getByRole("dialog", { name: "一覧の見え方", exact: true });
const customGroup = (p: Page) => settings(p).getByRole("group", { name: "追加項目", exact: true });
const builder = (p: Page) => p.getByRole("region", { name: "条件を組む", exact: true });
/** このブラウザに覚えた追加項目の列の鍵（第 1 段では 1 つも無い） */
const storedKeys = (p: Page) =>
  p.evaluate((head) => Object.keys(window.localStorage).filter((k) => k.startsWith(head)), STORE_HEAD);
const unshown = (p: Page) => band(p).getByRole("group", { name: "追加項目", exact: true });

async function setup(
  page: Page,
  path = ALL,
  o: { fields?: FieldA[][]; width?: number; fail?: number; held?: boolean } = {},
) {
  const m = await mockMine(page);
  await mockPriorities(page);
  await mockMilestones(page);
  const k = await mockKinds(page, o.fields ?? WITH_FIELDS);
  if (o.fail !== undefined) k.fail = o.fail;
  const release = o.held ? k.hold() : () => undefined;
  await open(page, path, o.width ?? 1440);
  if (o.held) return { m, k, release };
  await expect(rowsOf(page)).toHaveCount(3);
  return { m, k, release };
}

async function openBuilderRow(page: Page) {
  await band(page).getByRole("button", { name: "詳しく", exact: true }).click();
  await expect(builder(page)).toBeVisible();
  await builder(page).getByRole("button", { name: "＋ 条件", exact: true }).click();
  return builder(page).getByRole("list", { name: "条件", exact: true }).getByRole("listitem").first();
}

test("K1596-UI-001 追加項目が 1 つも無い会社：帯に追加項目の欄が無い（選ぶ欄の数は前のまま）・「詳しく」の項目は 担当者・状態・種別・期限・分類 の 5 つのまま・表示設定に「追加項目」の組が無い・口に cf も cf_fields も付かない", async ({
  page,
}) => {
  const { m, k } = await setup(page, ALL, { fields: NO_FIELDS });
  await expect.poll(() => k.reads).toBeGreaterThan(0);
  await expect(work(page)).toHaveCount(0);
  await expect(band(page).getByText("追加項目")).toHaveCount(0);
  await settingsBtn(page).click();
  await expect(settings(page).getByRole("group", { name: "表に出す列", exact: true })).toBeVisible();
  await expect(customGroup(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  const row = await openBuilderRow(page);
  const names = await kOptions(page, row.getByRole("combobox", { name: "項目", exact: true }));
  expect(names).toEqual(["担当者", "状態", "種別", "期限", "分類"]);
  expect(m.listCalls.some((q) => q.has("cf") || q.has("cf_fields"))).toBe(false);
});

test("K1596-UI-002 追加項目がある会社：帯に選ぶ型の追加項目ごとの欄が 1 つずつ（作業の区分・札・マスタの並び・何も選ばないと「すべて」）・文字の型（メモ）は帯に出ない。開くとその項目の選択肢が並びの順。種別の口は 1 回だけ（追加項目のために口を足さない）", async ({
  page,
}) => {
  const { k } = await setup(page);
  await expect(work(page)).toBeEnabled();
  await expect(tags(page)).toBeEnabled();
  await expect(work(page)).toContainText("すべて");
  await expect(field(page, "メモ")).toHaveCount(0);
  expect(await kOptions(page, work(page))).toEqual(["バグ・改修・更新", "スキルの更新"]);
  expect(await kOptions(page, tags(page))).toEqual(["A", "B"]);
  const names = await band(page)
    .getByRole("combobox")
    .evaluateAll((els) =>
      els.map(
        (e) => e.getAttribute("aria-label") ?? e.closest(".k-kselect")?.querySelector(".k-label")?.textContent ?? "",
      ),
    );
  expect(names.indexOf("作業の区分")).toBeGreaterThan(-1);
  expect(names.indexOf("札")).toBe(names.indexOf("作業の区分") + 1);
  await expect.poll(() => k.reads).toBe(1);
});

test("K1596-UI-003 選ぶ：作業の区分で 1 つ選ぶと口と URL に cf=<項目>:<選択肢>・2 つ目も選ぶと同じ項目の後ろに並ぶ（どれか）・別の追加項目（札）も選ぶとコンマでつながる（かつ）。選んだ物を全部外すと cf は欄ごと外れ「すべて」に戻る", async ({
  page,
}) => {
  const { m } = await setup(page);
  await kPickMany(page, work(page), ["スキルの更新"]);
  await expect.poll(() => lastOf(m.listCalls)["cf"]).toBe(`${WORK}:${SKILL}`);
  await expectArrived(page, (u) => u.searchParams.get("cf") === `${WORK}:${SKILL}`);
  await expect(work(page)).toContainText("スキルの更新");
  await kPickMany(page, work(page), ["バグ・改修・更新"]);
  await expect.poll(() => lastOf(m.listCalls)["cf"]).toBe(`${WORK}:${SKILL}:${FIX}`);
  await kPickMany(page, tags(page), ["B"]);
  await expect.poll(() => lastOf(m.listCalls)["cf"]).toBe(`${WORK}:${SKILL}:${FIX},${TAGS}:${TAG_B}`);
  await expectArrived(page, (u) => u.searchParams.get("cf") === `${WORK}:${SKILL}:${FIX},${TAGS}:${TAG_B}`);
  await kPickMany(page, work(page), ["スキルの更新", "バグ・改修・更新"]);
  await expect.poll(() => lastOf(m.listCalls)["cf"]).toBe(`${TAGS}:${TAG_B}`);
  await kPickMany(page, tags(page), ["B"]);
  await expect.poll(() => lastOf(m.listCalls)["cf"]).toBeUndefined();
  await expectArrived(page, (u) => !u.searchParams.has("cf"));
  await expect(work(page)).toContainText("すべて");
  expect(m.listCalls.some((q) => q.has("cf_fields"))).toBe(false);
});

test("K1596-UI-004 URL に cf を付けて直に開く：最初の一覧の口から cf が付き（絞りなしを先に読まない）、欄に選んだ選択肢の名前。ほかの帯の欄（種別）を替えても cf は残る", async ({
  page,
}) => {
  const { m } = await setup(page, `${ALL}&cf=${WORK}:${FIX},${TAGS}:${TAG_A}:${TAG_B}`);
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(0);
  await expect.poll(() => m.listCalls[0]?.get("cf")).toBe(`${WORK}:${FIX},${TAGS}:${TAG_A}:${TAG_B}`);
  await expect(work(page)).toContainText("バグ・改修・更新");
  await expect(tags(page)).toContainText("A");
  await expect(tags(page)).toContainText("B");
  await kPickMany(page, field(page, "種別"), ["QA"]);
  await expect.poll(() => lastOf(m.listCalls)["kind_ids"]).toBe(KIND_QA);
  await expect.poll(() => lastOf(m.listCalls)["cf"]).toBe(`${WORK}:${FIX},${TAGS}:${TAG_A}:${TAG_B}`);
});

test("K1596-UI-005 マスタに無い物・形の外：無い追加項目・無い選択肢・文字の型の追加項目が入った cf で開くと、マスタを読んでから在る分だけの cf で一覧の口を読む（古い cf のままの読みが 1 回も無い＝一瞬の 0 件を出さない）・URL も在る分だけ。uuid でない cf は最初の口から送らず URL からも落とす・「読み込めませんでした。」は出ない", async ({
  page,
}) => {
  const { m } = await setup(page, `${ALL}&cf=${WORK}:${FIX}:${GONE},${GONE}:${FIX},${NOTE}:${FIX}`);
  await expectArrived(page, (u) => u.searchParams.get("cf") === `${WORK}:${FIX}`);
  await expect(work(page)).toContainText("バグ・改修・更新");
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(0);
  expect(m.listCalls.some((q) => q.get("cf") !== `${WORK}:${FIX}`)).toBe(false);
  await expect(unshown(page)).toHaveCount(0);
  await expect(page.getByText("読み込めませんでした。")).toHaveCount(0);

  const other = await page.context().newPage();
  const s = await setup(other, `${ALL}&cf=work:fix`);
  await expect.poll(() => s.m.listCalls.length).toBeGreaterThan(0);
  expect(s.m.listCalls.slice(0, 1).some((q) => q.has("cf"))).toBe(false);
  await expectArrived(other, (u) => !u.searchParams.has("cf"));
  await expect(other.getByText("読み込めませんでした。")).toHaveCount(0);
  await other.close();
});

test("K1596-UI-006 「詳しく」：項目に 担当者・状態・種別・期限 の後ろへ選ぶ型の追加項目（作業の区分・札）が並び、分類（押せない）が最後・文字の型は出ない。作業の区分を選ぶと言い方は「が」・値はその項目の選択肢。「この条件で見る」で口に cf=<項目>:<選択肢>（帯の欄も同じ値）", async ({
  page,
}) => {
  const { m } = await setup(page);
  const row = await openBuilderRow(page);
  const pick = (name: string) => row.getByRole("combobox", { name, exact: true });
  expect(await kOptions(page, pick("項目"))).toEqual(["担当者", "状態", "種別", "期限", "作業の区分", "札", "分類"]);
  await kPick(page, pick("項目"), "作業の区分");
  await expect(pick("言い方")).toHaveText("が");
  expect(await kOptions(page, pick("値"))).toEqual(["バグ・改修・更新", "スキルの更新"]);
  await kPick(page, pick("値"), "スキルの更新");
  await builder(page).getByRole("button", { name: "この条件で見る", exact: true }).click();
  await expect.poll(() => lastOf(m.listCalls)["cf"]).toBe(`${WORK}:${SKILL}`);
  await expectArrived(page, (u) => u.searchParams.get("cf") === `${WORK}:${SKILL}`);
});

// K1596-UI-007・008（表示設定の「追加項目」の組・cf_fields・列の覚え）は、表に列を描く第 2 段で戻す（11_tickets/K-1596.md「第 2 段に残すこと」）。
test("K1596-UI-013 第 1 段：追加項目がある会社でも、表示設定に「追加項目」の組が出ない（一覧・自分に関わるもの）・口に cf_fields が 1 回も付かない・列の覚え（kaname.ticket-list.custom-columns…）を書かない。前に覚えた値がこのブラウザに残っていても cf_fields を送らない", async ({
  page,
}) => {
  await page.addInitScript(
    ([head, ids]) => {
      window.localStorage.setItem(head as string, ids as string);
    },
    [STORE_HEAD, JSON.stringify([WORK, NOTE])],
  );
  const { m } = await setup(page);
  await settingsBtn(page).click();
  await expect(settings(page).getByRole("group", { name: "表に出す列", exact: true })).toBeVisible();
  await expect(customGroup(page)).toHaveCount(0);
  await expect(settings(page).getByText("作業の区分")).toHaveCount(0);
  await settings(page).getByRole("button", { name: "はじめに戻す", exact: true }).click();
  await page.keyboard.press("Escape");
  await kPickMany(page, work(page), ["スキルの更新"]);
  await expect.poll(() => lastOf(m.listCalls)["cf"]).toBe(`${WORK}:${SKILL}`);
  expect(m.listCalls.some((q) => q.has("cf_fields"))).toBe(false);
  expect(await storedKeys(page)).toEqual([STORE_HEAD]);

  const mine = await page.context().newPage();
  const mm = await mockMine(mine);
  await mockKinds(mine, WITH_FIELDS);
  await open(mine, "/tickets");
  await expect(rowsOf(mine)).toHaveCount(3);
  await settingsBtn(mine).click();
  await expect(customGroup(mine)).toHaveCount(0);
  expect(mm.listCalls.some((q) => q.has("cf_fields"))).toBe(false);
  await mine.close();
});

test("K1596-UI-014 追加項目は 8 つまで：12 個ある会社で 8 つ選ぶと、まだ選んでいない 4 つの欄は押せない形になり、見える字で「追加項目で絞れるのは 8 つまでです」。口の cf は 8 つ。1 つ外すと一言が消え、残りの欄がまた押せる", async ({
  page,
}) => {
  const fields = manyFields(12);
  const chosen = fields
    .slice(0, 7)
    .map((f) => `${f.id}:${f.options[0]!.id}`)
    .join(",");
  const { m } = await setup(page, `${ALL}&cf=${chosen}`, { fields: [fields, fields] });
  await expect(band(page).getByText(MAX_NOTE)).toHaveCount(0);
  await expect(field(page, "区分 9")).toBeEnabled();
  await kPickMany(page, field(page, "区分 8"), ["あり"]);
  await expect.poll(() => (lastOf(m.listCalls)["cf"] ?? "").split(",").length).toBe(8);
  await expect(band(page).getByText(MAX_NOTE)).toBeVisible();
  for (const n of [9, 10, 11, 12]) await expectDisabled(field(page, `区分 ${n}`));
  for (const n of [1, 8]) await expect(field(page, `区分 ${n}`), `区分 ${n}`).toBeEnabled();
  await field(page, "区分 9").click({ force: true });
  await expect(kList(page)).toBeHidden();
  await kPickMany(page, field(page, "区分 1"), ["あり"]);
  await expect.poll(() => (lastOf(m.listCalls)["cf"] ?? "").split(",").length).toBe(7);
  await expect(band(page).getByText(MAX_NOTE)).toHaveCount(0);
  await expect(field(page, "区分 9")).toBeEnabled();
});

for (const w of [320, 375, 768, 1440]) {
  test(`K1596-UI-015 幅 ${w}：追加項目が 12 個ある会社の帯は折り返して横溢れ 0（欄は 12 個とも見える・8 つ選んだ一言が出た形でも 0）`, async ({
    page,
  }) => {
    const fields = manyFields(12);
    const chosen = fields
      .slice(0, 8)
      .map((f) => `${f.id}:${f.options[0]!.id}`)
      .join(",");
    await setup(page, `${ALL}&cf=${chosen}`, { fields: [fields, fields], width: w });
    for (const n of [1, 12]) await expect(field(page, `区分 ${n}`), `区分 ${n}`).toBeVisible();
    await expect(band(page).getByText(MAX_NOTE)).toBeVisible();
    expect(await overflowX(page)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
      0,
    );
  });
}

test("K1596-UI-016 「詳しく」も 8 つまで：追加項目の行を 8 つ足すと、9 行目の項目の選びで残りの追加項目は押せない項目（aria-disabled）になり、見える字で一言。「この条件で見る」で口の cf は 8 つ", async ({
  page,
}) => {
  const fields = manyFields(10);
  const { m } = await setup(page, ALL, { fields: [fields, fields] });
  await band(page).getByRole("button", { name: "詳しく", exact: true }).click();
  const rows = builder(page).getByRole("list", { name: "条件", exact: true }).getByRole("listitem");
  const add = builder(page).getByRole("button", { name: "＋ 条件", exact: true });
  for (let i = 0; i < 8; i += 1) {
    await add.click();
    const row = rows.nth(i);
    await kPick(page, row.getByRole("combobox", { name: "項目", exact: true }), `区分 ${i + 1}`);
    await kPick(page, row.getByRole("combobox", { name: "値", exact: true }), "あり");
  }
  await expect(builder(page).getByText(MAX_NOTE)).toBeVisible();
  await add.click();
  await rows.nth(8).getByRole("combobox", { name: "項目", exact: true }).click();
  for (const name of ["区分 9", "区分 10"])
    await expect(kList(page).getByRole("option", { name, exact: true }), name).toHaveAttribute("aria-disabled", "true");
  await expect(kList(page).getByRole("option", { name: "担当者", exact: true })).not.toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await page.keyboard.press("Escape");
  await rows
    .nth(8)
    .getByRole("button", { name: /^外す：/ })
    .click();
  await builder(page).getByRole("button", { name: "この条件で見る", exact: true }).click();
  await expect.poll(() => (lastOf(m.listCalls)["cf"] ?? "").split(",").length).toBe(8);
});

test("K1596-UI-017 種別の口が 503 で URL に cf：帯に「追加項目：指定あり」と［外す］（何で絞っているか見える）・cf は URL に残り一覧の口の全部の読みに付く。［外す］で cf が URL と口から外れ、字とボタンが消える", async ({
  page,
}) => {
  const cf = `${WORK}:${FIX}`;
  const { m, k } = await setup(page, `${ALL}&cf=${cf}`, { fail: 503 });
  await expect.poll(() => k.reads).toBeGreaterThan(0);
  await expect(unshown(page)).toContainText("追加項目：指定あり");
  await expect(work(page)).toHaveCount(0);
  await expectArrived(page, (u) => u.searchParams.get("cf") === cf);
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(0);
  expect(m.listCalls.some((q) => q.get("cf") !== cf)).toBe(false);
  await unshown(page).getByRole("button", { name: "外す", exact: true }).click();
  await expect.poll(() => lastOf(m.listCalls)["cf"]).toBeUndefined();
  await expectArrived(page, (u) => !u.searchParams.has("cf"));
  await expect(unshown(page)).toHaveCount(0);
});

test("K1596-UI-018 種別の口の答えを待つ間で URL に cf：帯に「追加項目：指定あり」と［外す］が出て、一覧の口はまだ読まない（表は読み込み中の形）。答えが来ると欄に選んだ選択肢の名前・字とボタンは消え、一覧の口は cf つきで読む", async ({
  page,
}) => {
  const cf = `${WORK}:${FIX}`;
  const { m, k, release } = await setup(page, `${ALL}&cf=${cf}`, { held: true });
  await expect.poll(() => k.reads).toBe(1);
  await expect(unshown(page)).toContainText("追加項目：指定あり");
  await expect(unshown(page).getByRole("button", { name: "外す", exact: true })).toBeVisible();
  expect(m.listCalls.length).toBe(0);
  await expect(page.getByText("条件に合う")).toHaveCount(0);
  release();
  await expect(rowsOf(page)).toHaveCount(3);
  await expect(work(page)).toContainText("バグ・改修・更新");
  await expect(unshown(page)).toHaveCount(0);
  await expect.poll(() => m.listCalls.length).toBeGreaterThan(0);
  expect(m.listCalls.some((q) => q.get("cf") !== cf)).toBe(false);
});

test("K1596-UI-019 自分に関わるもの（帯の無い見え方）に cf つきで入る：milestone_id と同じく、形の合う cf はそのまま口に付く（マスタを待たない・種別の口を cf のために呼ばない）・形の外の cf は送らず URL からも落とす・「読み込めませんでした。」は出ない", async ({
  page,
}) => {
  const cf = `${WORK}:${FIX}`;
  const m = await mockMine(page);
  await mockKinds(page, WITH_FIELDS);
  await open(page, `/tickets?cf=${cf}&milestone_id=${GONE}`);
  await expect(rowsOf(page)).toHaveCount(3);
  await expect.poll(() => m.listCalls[0]?.get("cf")).toBe(cf);
  await expect.poll(() => m.listCalls[0]?.get("milestone_id")).toBe(GONE);
  await expect.poll(() => m.listCalls[0]?.get("view") ?? "mine").toBe("mine");
  await expect(page.getByText("読み込めませんでした。")).toHaveCount(0);

  const other = await page.context().newPage();
  const mm = await mockMine(other);
  await mockKinds(other, WITH_FIELDS);
  await open(other, "/tickets?cf=work:fix");
  await expect(rowsOf(other)).toHaveCount(3);
  expect(mm.listCalls.some((q) => q.has("cf"))).toBe(false);
  await expectArrived(other, (u) => !u.searchParams.has("cf"));
  await other.close();
});

/** 月（カレンダー）か棒（ガント）の読みと、期限なしの読みを分けて覚える */
async function setupView(page: Page, view: "calendar" | "gantt", cf = "") {
  const seen = { main: [] as URLSearchParams[], none: [] as URLSearchParams[] };
  const m: MineMock = await mockMine(page, {
    reply: (q) => {
      (q.get("due") === "none" ? seen.none : seen.main).push(q);
      return ok(q.get("due") === "none" ? [] : [item(1, { number: "EG-1", due_on: "2026-11-05" })], {
        next_cursor: null,
      });
    },
  });
  await mockPriorities(page);
  await mockMilestones(page);
  await mockKinds(page, WITH_FIELDS);
  await page.clock.setFixedTime(new Date(NOW));
  await open(page, `/tickets?view=${view}&scope=${SALES}${cf}`);
  await expect(band(page)).toBeVisible();
  return { m, seen };
}

for (const view of ["calendar", "gantt"] as const) {
  test(`K1596-UI-009 ${view === "calendar" ? "カレンダー" : "ガント"}の帯にも同じ追加項目の欄：選ぶと主の読みと「期限なし」の読みの両方に cf が付く・cf_fields は付かない`, async ({
    page,
  }) => {
    const { seen } = await setupView(page, view);
    await kPickMany(page, work(page), ["バグ・改修・更新"]);
    await expect.poll(() => lastOf(seen.main)["cf"]).toBe(`${WORK}:${FIX}`);
    await expect.poll(() => lastOf(seen.none)["cf"]).toBe(`${WORK}:${FIX}`);
    await expectArrived(page, (u) => u.searchParams.get("cf") === `${WORK}:${FIX}`);
    expect([...seen.main, ...seen.none].every((q) => !q.has("cf_fields"))).toBe(true);
  });
}

test("K1596-UI-010 見え方を切り替える：カレンダー・ガントのタブの道に cf が付き、カレンダーを押すと同じ選びの欄で開く", async ({
  page,
}) => {
  await setup(page, `${ALL}&scope=${SALES}&cf=${WORK}:${SKILL}`);
  const tabs = page.getByRole("navigation", { name: "チケットの見え方" });
  for (const name of ["カレンダー", "ガント"]) {
    const href = await tabs.getByRole("link", { name, exact: true }).getAttribute("href");
    expect(new URL(href ?? "", "http://x").searchParams.get("cf"), name).toBe(`${WORK}:${SKILL}`);
  }
  await tabs.getByRole("link", { name: "カレンダー", exact: true }).click();
  await expectArrived(
    page,
    (u) => u.searchParams.get("view") === "calendar" && u.searchParams.get("cf") === `${WORK}:${SKILL}`,
  );
  await expect(work(page)).toContainText("スキルの更新");
});

/** 保存の口（POST /api/v1/saved_views）を差し替え、届いた体を覚える（K-1495 の mockSaveView と同じ答えの形） */
async function mockSaveView(page: Page) {
  const bodies: Record<string, unknown>[] = [];
  await page.route(/\/api\/v1\/saved_views(\?|$)/, async (route: Route) => {
    const req = route.request();
    if (req.method() !== "POST") return route.fallback();
    const body = (req.postDataJSON() as Record<string, unknown> | null) ?? {};
    bodies.push(body);
    const at = "2026-11-20T00:00:00Z";
    const data = {
      id: idOf(901),
      ...body,
      member_id: ME,
      member_name: "高本",
      mine: true,
      can_edit: true,
      created_at: at,
      updated_at: at,
    };
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ data }) });
  });
  return bodies;
}
/** 保存の体の filters.params（無ければ空） */
const savedParams = (body: Record<string, unknown> | undefined): Record<string, unknown> =>
  ((body?.["filters"] as Record<string, unknown> | undefined)?.["params"] ?? {}) as Record<string, unknown>;

test("K1596-UI-011 保存した見方：追加項目で絞って「検索条件を保存」→ 小窓の要約に「作業の区分：バグ・改修・更新」・保存の体の filters.params.cf が その値（cf_fields は入らない）", async ({
  page,
}) => {
  await setup(page, `${ALL}&scope=${SALES}&cf=${WORK}:${FIX}`);
  const bodies = await mockSaveView(page);
  await expect(work(page)).toContainText("バグ・改修・更新");
  await band(page).getByRole("button", { name: "検索条件を保存", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "検索条件を保存", exact: true });
  await expect(dlg.getByRole("list", { name: "条件", exact: true })).toContainText("作業の区分：バグ・改修・更新");
  await dlg.getByRole("textbox", { name: "名前", exact: true }).fill("改修の分");
  await dlg.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(() => bodies.length).toBe(1);
  await expect
    .poll(() => bodies[0])
    .toMatchObject({
      name: "改修の分",
      scope_id: SALES,
      filters: { v: 1, view: "all", params: { cf: `${WORK}:${FIX}` } },
    });
  await expect.poll(() => "cf_fields" in savedParams(bodies[0])).toBe(false);
});

test("K1596-UI-020 500 字を超える cf も保存できる：追加項目 7 つで絞って（cf は 517 字）「検索条件を保存」→ 保存の体の filters.params.cf が同じ字のまま（切らない）・小窓が閉じる・誤りの字が出ない", async ({
  page,
}) => {
  const fields = manyFields(7);
  const cf = fields.map((f) => `${f.id}:${f.options[0]!.id}`).join(",");
  expect(cf.length).toBe(517);
  await setup(page, `${ALL}&scope=${SALES}&cf=${cf}`, { fields: [fields, fields] });
  const bodies = await mockSaveView(page);
  await expect(field(page, "区分 7")).toContainText("あり");
  await band(page).getByRole("button", { name: "検索条件を保存", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "検索条件を保存", exact: true });
  await expect(dlg.getByRole("list", { name: "条件", exact: true })).toContainText("区分 7：あり");
  await dlg.getByRole("textbox", { name: "名前", exact: true }).fill("7 つで絞った分");
  await dlg.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect.poll(() => bodies.length).toBe(1);
  await expect.poll(() => savedParams(bodies[0])["cf"]).toBe(cf);
});

/** 頁の横の溢れ（document の scrollWidth − clientWidth）を数で測る */
const docOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const w of [320, 375, 768, 1440]) {
  test(`K1596-UI-012 幅 ${w}：追加項目の欄が 2 つ増えた帯と、欄を開いた形で横溢れ 0`, async ({ page }) => {
    await setup(page, ALL, { width: w });
    expect(await docOverflow(page)).toBe(0);
    await work(page).click();
    await expect(kList(page)).toBeVisible();
    expect(await overflowX(page)).toBe(0);
    expect(await docOverflow(page)).toBe(0);
  });
}

/** 開いた一覧の行（字・高さ）を帯の組に足す */
const OPEN_PAIRS = [
  ...BAND_PAIRS,
  {
    name: "cf-item",
    role: "cf-item",
    canvas: ".k-kselect-popup .k-kselect-item",
    app: ".k-kselect-popup .k-kselect-item",
    props: ["height", "font-size", "color", "texts"],
  },
];
for (const w of MATCH_WIDTHS) {
  test(`K1596-MK-001 list-filter-custom-open 幅 ${w}：追加項目「作業の区分」の欄を開いた形（選んだ バグ・改修・更新）が下絵と同じ（matchMock の bad が 0）`, async ({
    browser,
  }) => {
    const { bad } = await matchMock(
      browser,
      "list-filter-custom-open",
      w,
      async (page) => {
        await setup(page, `${ALL}&cf=${WORK}:${FIX}`, { width: w, fields: ONLY_WORK });
        await expect(work(page)).toContainText("バグ・改修・更新");
        await work(page).click();
        await expect(kList(page)).toBeVisible();
      },
      { pairs: OPEN_PAIRS, base: "/dev/mock/v104-controls", blur: false },
    );
    expect(bad, bad.join("\n")).toEqual([]);
  });
}
