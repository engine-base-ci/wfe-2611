// v1.0.4 K-1446（R8・D-128.195）「一覧の検索条件を、一覧・カレンダー・ガントで同じ検索条件の帯（FilterBar）にする」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/v104-controls の list-filter・list-filter-mine・list-filter-kind-open・list-filter-assignee-open（写し .ticket-flow/out/v1.0.4/controls/shots/list-filter*）。
//   状態は状態の色の札（1 つを選ぶ）・種別・優先度・担当者は複数選べる色の札の選ぶ欄（KSelect・K-1435）・担当者は名前で探せ「自分だけ」・節目と分類は押せない形・AI に任せている は 3 つ。
//   条件は頁の URL（stage_id・done・kind_ids・assignee_ids・priority・delegated）に置き、口 listTickets にそのまま送る（kind_ids・assignee_ids は K-1449・priority は K-1429）。
//   口は網の手前で差し替える（f7-list-mock.ts の mockMine・priorities-mock.ts の mockPriorities）。固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import { kList, kOptions, kPick, kPickMany } from "../_lib/kselect";
import { BAND_PAIRS, band, expectStageColors, field, mineBtn, opacityOf, stageChip, stages } from "./band-kit";
import { KIND_QA, ME, SALES, STAGE_DOING, STAGE_DONE, SUZUKI, TASK, mockMine, queryOf } from "./f7-list-mock";
import { WIDTHS, item, open, overflowX, rowsOf } from "./list-mock";
import { mockPriorities, prioritiesTaka, type PrioA } from "./priorities-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

const ALL = "/tickets?view=all";
const last = (m: { listCalls: URLSearchParams[] }) =>
  queryOf(m.listCalls[m.listCalls.length - 1] ?? new URLSearchParams());
const listOf = (v: string | undefined) => new Set((v ?? "").split(",").filter(Boolean));
const urlList = (u: URL, k: string) => listOf(u.searchParams.get(k) ?? undefined);

async function setup(page: Page, path = ALL, o: { prio?: PrioA[]; width?: number } = {}) {
  const m = await mockMine(page);
  const p = await mockPriorities(page, o.prio ? { rows: o.prio } : {});
  await open(page, path, o.width ?? 1440);
  await expect(rowsOf(page)).toHaveCount(3);
  return { m, p };
}

// ---------------------------------------------------------------- モックとの突き合わせ
for (const [id, drive] of [
  [
    "list-filter",
    async (p: Page) => {
      await stageChip(p, "作業中").click();
      await expect(stageChip(p, "作業中")).toHaveAttribute("aria-pressed", "true");
      await kPickMany(p, field(p, "種別"), ["タスク", "QA"]);
    },
  ],
  ["list-filter-mine", async (p: Page) => mineBtn(p).click()],
  [
    "list-filter-kind-open",
    async (p: Page) => {
      await kPickMany(p, field(p, "種別"), ["タスク", "QA"]);
      await field(p, "種別").click();
      await expect(kList(p)).toBeVisible();
    },
  ],
  [
    "list-filter-assignee-open",
    async (p: Page) => {
      await kPickMany(p, field(p, "担当者"), [/鈴木/]);
      await field(p, "担当者").click();
      await expect(kList(p)).toBeVisible();
    },
  ],
] as const) {
  for (const w of MATCH_WIDTHS) {
    test(`K1446-UI-001 ${id} 幅 ${w}：帯の箱・状態の札（色・押した形・点）・項目名・選ぶ欄の箱・自分だけ・言葉の欄がモックと同じ（matchMock の bad が 0）`, async ({
      browser,
    }) => {
      const { bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await setup(page, ALL, { width: w });
          await drive(page);
        },
        { pairs: BAND_PAIRS, base: "/dev/mock/v104-controls", blur: !id.endsWith("-open") },
      );
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

// ---------------------------------------------------------------- 状態の札
test("K1446-UI-002 状態の札は会社の状態のマスタの並びと色：7 つとも色のタグ（data-color がマスタの色の鍵・丸つき）・「すべて」「完了以外」は色なし。押した札は紺の輪とチェックが付き、タグの色は変わらない", async ({
  page,
}) => {
  await setup(page);
  await expect(stages(page).getByRole("button")).toHaveText([
    "すべて",
    "未着手",
    "作業中",
    "保留",
    "確認中",
    "承認待ち",
    "実行中",
    "完了",
    "完了以外",
  ]);
  await expectStageColors(page);
  const chip = stageChip(page, "作業中");
  const ringOf = () =>
    chip.evaluate((el) => [getComputedStyle(el).borderTopColor, getComputedStyle(el).boxShadow].join(" / "));
  const tagBg = () => chip.locator(".k-color-tag").evaluate((el) => getComputedStyle(el).backgroundColor);
  const [ring, bg] = [await ringOf(), await tagBg()];
  await expect(chip.locator("svg")).toHaveCount(0);
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect.poll(ringOf).not.toBe(ring);
  await expect(chip.locator("svg.k-filter-stage-check")).toHaveCount(1);
  expect(await tagBg()).toBe(bg);
  await expect(stages(page).locator('[aria-pressed="true"]')).toHaveCount(1);
});

test("K1446-UI-003 状態の札を押す：作業中＝口と URL に stage_id（段の口を 1 回読んで名前から引く）・完了＝完了の段の stage_id・完了以外＝done=false（stage_id なし）・すべて＝どちらも無し", async ({
  page,
}) => {
  const { m } = await setup(page);
  await stageChip(page, "作業中").click();
  await expect.poll(() => last(m)).toMatchObject({ view: "all", stage_id: STAGE_DOING });
  await expectArrived(page, (u) => u.searchParams.get("stage_id") === STAGE_DOING);
  await stageChip(page, "完了").click();
  await expect.poll(() => last(m)["stage_id"]).toBe(STAGE_DONE);
  await stageChip(page, "完了以外").click();
  await expect.poll(() => last(m)["done"]).toBe("false");
  await expect.poll(() => last(m)["stage_id"]).toBeUndefined();
  await stageChip(page, "すべて").click();
  await expect.poll(() => last(m)["done"]).toBeUndefined();
  await expectArrived(page, (u) => !u.searchParams.has("done") && !u.searchParams.has("stage_id"));
  await expect.poll(() => m.reads.stages).toBe(1);
});

// ---------------------------------------------------------------- 種別・担当者・優先度（複数）
test("K1446-UI-004 種別を 2 つ選ぶ：口と URL に kind_ids＝2 つの id（コンマ）・kind_id は付けない。1 つ外すと 1 つだけ・全部外すと欄が消える", async ({
  page,
}) => {
  const { m } = await setup(page);
  await kPickMany(page, field(page, "種別"), ["タスク", "QA"]);
  await expect.poll(() => listOf(last(m)["kind_ids"])).toEqual(new Set([TASK, KIND_QA]));
  expect(last(m)["kind_id"]).toBeUndefined();
  await expectArrived(page, (u) => urlList(u, "kind_ids").size === 2 && !u.searchParams.has("kind_id"));
  await kPickMany(page, field(page, "種別"), ["タスク"]);
  await expect.poll(() => last(m)["kind_ids"]).toBe(KIND_QA);
  await kPickMany(page, field(page, "種別"), ["QA"]);
  await expect.poll(() => last(m)["kind_ids"]).toBeUndefined();
  await expectArrived(page, (u) => !u.searchParams.has("kind_ids"));
});

test("K1446-UI-005 担当者は名前で探せる：一覧の上の探す欄に「　鈴 」（全角の空白つき）と打つと鈴木だけが残る。選ぶと口に assignee_ids＝鈴木・欄の中に鈴木の顔", async ({
  page,
}) => {
  const { m } = await setup(page);
  await field(page, "担当者").click();
  await expect(kList(page)).toBeVisible();
  await kList(page).locator(".k-kselect-search-input").fill("　鈴 ");
  await expect(kList(page).getByRole("option")).toHaveCount(1);
  await kList(page).getByRole("option", { name: /鈴木/ }).click();
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
  await expect.poll(() => last(m)["assignee_ids"]).toBe(SUZUKI);
  await expect(field(page, "担当者")).toContainText("鈴木");
});

test("K1446-UI-006 「自分だけ」：押すと担当者は自分 1 人（口に assignee_ids＝自分・押した形）・もう一度押すと外れる。鈴木を選んでいても押すと自分だけになる", async ({
  page,
}) => {
  const { m } = await setup(page);
  await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "false");
  await mineBtn(page).click();
  await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => last(m)["assignee_ids"]).toBe(ME);
  await expect(field(page, "担当者")).toContainText("高本");
  await mineBtn(page).click();
  await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => last(m)["assignee_ids"]).toBeUndefined();
  await kPickMany(page, field(page, "担当者"), [/鈴木/]);
  await expect.poll(() => last(m)["assignee_ids"]).toBe(SUZUKI);
  await mineBtn(page).click();
  await expect.poll(() => last(m)["assignee_ids"]).toBe(ME);
  await expect(mineBtn(page)).toHaveAttribute("aria-pressed", "true");
});

test("K1446-UI-007 優先度：選ぶ物は会社の優先度のマスタの並び（高・中・低）。高と低を選ぶと口と URL に priority＝high,low（key をコンマ）", async ({
  page,
}) => {
  const { m, p } = await setup(page);
  expect(await kOptions(page, field(page, "優先度"))).toEqual(["高", "中", "低"]);
  await kPickMany(page, field(page, "優先度"), ["高", "低"]);
  await expect.poll(() => listOf(last(m)["priority"])).toEqual(new Set(["high", "low"]));
  await expectArrived(page, (u) => urlList(u, "priority").size === 2);
  await expect.poll(() => p.count("list")).toBe(1);
});

test("K1446-UI-008 マスタに無くなった key は選択から外す：URL に priority=high,gone で開くと、マスタを読んだ後の口と URL は priority=high だけ", async ({
  page,
}) => {
  const { m } = await setup(page, `${ALL}&priority=high,gone`);
  await expect.poll(() => last(m)["priority"]).toBe("high");
  await expectArrived(page, (u) => u.searchParams.get("priority") === "high");
  await expect(field(page, "優先度")).toContainText("高");
});

test("K1446-UI-009 優先度のマスタが読めない（503）：優先度の選ぶ欄は押せない形（disabled）・URL の priority=low は消さずに口へ送る", async ({
  page,
}) => {
  const m = await mockMine(page);
  const p = await mockPriorities(page);
  p.script("list", { status: 503, body: { error: "unavailable", code: "E-PAGE-003" } });
  await open(page, `${ALL}&priority=low`);
  await expect(rowsOf(page)).toHaveCount(3);
  await expectDisabled(field(page, "優先度"));
  await expect.poll(() => last(m)["priority"]).toBe("low");
  await expectArrived(page, (u) => u.searchParams.get("priority") === "low");
});

test("K1446-UI-010 分類と節目は押せない形（ネイティブの disabled）で、押しても口を呼ばない・一覧も開かない", async ({
  page,
}) => {
  const { m } = await setup(page);
  const calls = m.listCalls.length;
  for (const name of ["分類", "マイルストーン"]) {
    await expectDisabled(field(page, name), name);
    await field(page, name).click({ force: true });
    await expect(kList(page), name).toBeHidden();
  }
  await expect.poll(() => m.listCalls.length).toBe(calls);
  expect(m.otherCalls.filter((c) => !c.startsWith("GET "))).toEqual([]);
});

test("K1446-UI-011 AI に任せている：任せている＝delegated=true・任せていない＝delegated=false（URL も同じ）", async ({
  page,
}) => {
  const { m } = await setup(page);
  await kPick(page, field(page, "AI に任せている"), "任せている");
  await expect.poll(() => last(m)["delegated"]).toBe("true");
  await kPick(page, field(page, "AI に任せている"), "任せていない");
  await expect.poll(() => last(m)["delegated"]).toBe("false");
  await expectArrived(page, (u) => u.searchParams.get("delegated") === "false");
});

test("K1446-UI-012 URL に帯の欄を付けて直に開く：最初の口の問い合わせから全部付き（絞りなしを先に読まない）、帯が同じ値を指す（完了以外・種別 2 つの顔・担当者 鈴木・優先度 低・任せている）", async ({
  page,
}) => {
  const { m } = await setup(
    page,
    `${ALL}&done=false&kind_ids=${TASK},${KIND_QA}&assignee_ids=${SUZUKI}&priority=low&delegated=true`,
  );
  const first = () => queryOf(m.listCalls[0] ?? new URLSearchParams());
  await expect
    .poll(first)
    .toMatchObject({ view: "all", done: "false", assignee_ids: SUZUKI, priority: "low", delegated: "true" });
  await expect.poll(() => listOf(first()["kind_ids"])).toEqual(new Set([TASK, KIND_QA]));
  await expect(stageChip(page, "完了以外")).toHaveAttribute("aria-pressed", "true");
  await expect(field(page, "種別")).toContainText("タスク");
  await expect(field(page, "種別")).toContainText("QA");
  await expect(field(page, "担当者")).toContainText("鈴木");
  await expect(field(page, "優先度")).toContainText("低");
  await expect(field(page, "AI に任せている")).toContainText("任せている");
});

test("K1446-UI-013 前の 1 個の欄（保存した見方・古い URL の kind_id・assignee_id）：開いたときは前のまま口に送り、帯は選んだ形で出す。種別を足すと kind_ids＝2 つに寄せ、kind_id は URL と口から消える", async ({
  page,
}) => {
  const { m } = await setup(page, `${ALL}&kind_id=${KIND_QA}&assignee_id=${SUZUKI}`);
  await expect
    .poll(() => queryOf(m.listCalls[0] ?? new URLSearchParams()))
    .toMatchObject({ kind_id: KIND_QA, assignee_id: SUZUKI });
  await expect(field(page, "種別")).toContainText("QA");
  await expect(field(page, "担当者")).toContainText("鈴木");
  await kPickMany(page, field(page, "種別"), ["タスク"]);
  await expect.poll(() => listOf(last(m)["kind_ids"])).toEqual(new Set([TASK, KIND_QA]));
  await expect.poll(() => last(m)["kind_id"]).toBeUndefined();
  await expect.poll(() => last(m)["assignee_id"]).toBe(SUZUKI);
  await expectArrived(page, (u) => !u.searchParams.has("kind_id") && urlList(u, "kind_ids").size === 2);
});

test("K1446-UI-014 一度に選べるのは 8 つまで：優先度 9 段のマスタで 8 つ選ぶと、残りの 1 つは押せない形（aria-disabled）・選んだ物は外せる", async ({
  page,
}) => {
  const nine: PrioA[] = Array.from({ length: 9 }, (_, i) => ({
    ...prioritiesTaka()[1]!,
    id: `0193c5a0-0000-7000-8000-0000000f0${String(i).padStart(3, "0")}`,
    key: `p-${i}`,
    name: `段${i}`,
    is_default: i === 0,
    position: i * 10,
  }));
  const { m } = await setup(page, ALL, { prio: nine });
  await kPickMany(
    page,
    field(page, "優先度"),
    nine.slice(0, 8).map((x) => x.name),
  );
  await expect.poll(() => listOf(last(m)["priority"]).size).toBe(8);
  await field(page, "優先度").click();
  await expect(kList(page).getByRole("option", { name: "段8" })).toHaveAttribute("aria-disabled", "true");
  await kList(page).getByRole("option", { name: "段0" }).click();
  await expect(kList(page).getByRole("option", { name: "段8" })).not.toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expect.poll(() => listOf(last(m)["priority"]).size).toBe(7);
});

test("K1446-UI-015 読み直しの間も帯は薄くならない：状態の札を押して答えを待つ間、帯の不透明度は 1（薄くするのは表の箱だけ・K-1400）", async ({
  page,
}) => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => (release = r));
  const m = await mockMine(page, {
    rows: async (q) => {
      if (q.get("done") === "false") await gate;
      return [item(1)];
    },
  });
  await mockPriorities(page);
  await open(page, ALL);
  await expect(rowsOf(page)).toHaveCount(1);
  await stageChip(page, "完了以外").click();
  await expect.poll(() => last(m)["done"]).toBe("false");
  expect(await opacityOf(band(page))).toBe(1);
  release();
  await expect(rowsOf(page)).toHaveCount(1);
});

test("K1446-UI-016 一覧だけの頭の行と親子：一覧の帯は 検索条件・かんたん／詳しく・保存・畳む の頭と、親子の札（前からの札）を持つ。「詳しく」の条件を当てると帯の kind_ids・assignee_ids は外れ、条件の kind_id になる", async ({
  page,
}) => {
  const { m } = await setup(page, `${ALL}&kind_ids=${TASK}&assignee_ids=${ME}`);
  for (const t of ["かんたん", "詳しく"])
    await expect(band(page).getByRole("button", { name: t, exact: true }), t).toBeVisible();
  const family = band(page).getByRole("group", { name: "親子", exact: true });
  await family.getByRole("button", { name: "親だけ", exact: true }).click();
  await expect(family.getByRole("button", { name: "親だけ", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => last(m)["parent"]).toBe("none");
  await band(page).getByRole("button", { name: "詳しく", exact: true }).click();
  const builder = page.getByRole("region", { name: "条件を組む", exact: true });
  await builder.getByRole("button", { name: "＋ 条件", exact: true }).click();
  const row = builder.getByRole("list", { name: "条件", exact: true }).getByRole("listitem").first();
  await kPick(page, row.getByRole("combobox", { name: "項目", exact: true }), "種別");
  await kPick(page, row.getByRole("combobox", { name: "値", exact: true }), "QA");
  await builder.getByRole("button", { name: "この条件で見る", exact: true }).click();
  await expect.poll(() => last(m)["kind_id"]).toBe(KIND_QA);
  expect(last(m)["kind_ids"]).toBeUndefined();
  expect(last(m)["assignee_ids"]).toBeUndefined();
});

test("K1446-UI-017 幅 320・375・768・1024・1440：帯を出した一覧と、担当者の一覧を開いた形で横溢れ 0", async ({
  page,
}) => {
  await mockMine(page);
  await mockPriorities(page);
  for (const w of WIDTHS) {
    await open(page, ALL, w);
    await expect(rowsOf(page)).toHaveCount(3);
    expect(await overflowX(page), `幅 ${w}`).toBe(0);
    await field(page, "担当者").click();
    await expect(kList(page)).toBeVisible();
    expect(await overflowX(page), `幅 ${w} 担当者を開いた形`).toBe(0);
    await page.keyboard.press("Escape");
    await expect(kList(page)).toBeHidden();
  }
});

test("K1446-UI-018 幅 375：項目は 1 列に並び、選ぶ欄の左の端が 1 本にそろう（種別・優先度・分類・節目・担当者・AI に任せている の箱の左の端の差が 1px 以内）", async ({
  page,
}) => {
  await setup(page, ALL, { width: 375 });
  const xs: number[] = [];
  for (const name of ["種別", "優先度", "分類", "マイルストーン", "担当者", "AI に任せている"]) {
    const b = await field(page, name).boundingBox();
    expect(b, name).not.toBeNull();
    xs.push(b!.x);
  }
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(1);
});

// ---------------------------------------------------------------- 選ぶ物に無い id・形の外の URL・見え方の切り替え
const GONE_KIND = "66666666-0000-4000-8000-0000000000ff";
const GONE_PERSON = "33333333-0000-4000-8000-0000000000ff";

test("K1446-UI-019 選ぶ物に無い id（消した種別・抜けた人・前の保存した見方）：URL のまま口に送り（外さない）、選ぶ欄には「（見つからない種別）」「（見つからない人）」の顔で選んだ形に出す。一覧の最後の項目として外せ、外すと欄が消える", async ({
  page,
}) => {
  const { m } = await setup(page, `${ALL}&kind_ids=${GONE_KIND}&assignee_ids=${SUZUKI},${GONE_PERSON}`);
  await expect.poll(() => queryOf(m.listCalls[0] ?? new URLSearchParams())["kind_ids"]).toBe(GONE_KIND);
  await expect.poll(() => listOf(last(m)["assignee_ids"])).toEqual(new Set([SUZUKI, GONE_PERSON]));
  await expect(field(page, "種別")).toContainText("（見つからない種別）");
  await expect(field(page, "担当者")).toContainText("（見つからない人）");
  const kinds = await kOptions(page, field(page, "種別"));
  expect(kinds[kinds.length - 1]).toBe("（見つからない種別）");
  await kPickMany(page, field(page, "種別"), ["（見つからない種別）"]);
  await expect.poll(() => last(m)["kind_ids"]).toBeUndefined();
  await expectArrived(page, (u) => !u.searchParams.has("kind_ids"));
});

test("K1446-UI-020 人の名前が読めない（members が 503）：担当者の選ぶ欄は押せない形（disabled）で、URL に担当者があれば欄に「指定あり」。URL の assignee_ids は消さずに口へ送る。「自分だけ」は押せる", async ({
  page,
}) => {
  const m = await mockMine(page);
  await mockPriorities(page);
  await page.route(/\/api\/v1\/members(\?|$)/, (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: "unavailable", code: "E-PAGE-003" }),
    }),
  );
  await open(page, `${ALL}&assignee_ids=${SUZUKI}`);
  await expect(rowsOf(page)).toHaveCount(3);
  await expectDisabled(field(page, "担当者"));
  await expect(field(page, "担当者")).toContainText("指定あり");
  await expect.poll(() => last(m)["assignee_ids"]).toBe(SUZUKI);
  await expect(mineBtn(page)).toBeEnabled();
});

test("K1446-UI-021 形の外の URL（手で打った）：kind_ids の uuid でない要素・9 人の assignee_ids・大文字の priority・delegated=yes は、最初の口の前に落として 8 つまでにし（口は 422 にならない）、URL も同じ形に置き換える", async ({
  page,
}) => {
  const nine = Array.from({ length: 9 }, (_, i) => `33333333-0000-4000-8000-${String(i).padStart(12, "0")}`);
  const { m } = await setup(
    page,
    `${ALL}&kind_ids=not-a-uuid,${TASK}&assignee_ids=${nine.join(",")}&priority=HIGH,low&delegated=yes`,
  );
  const first = () => queryOf(m.listCalls[0] ?? new URLSearchParams());
  await expect.poll(() => first()["kind_ids"]).toBe(TASK);
  await expect.poll(() => listOf(first()["assignee_ids"]).size).toBe(8);
  await expect.poll(() => first()["priority"]).toBe("low");
  await expect.poll(() => first()["delegated"]).toBeUndefined();
  await expectArrived(
    page,
    (u) =>
      u.searchParams.get("kind_ids") === TASK &&
      !u.searchParams.has("delegated") &&
      u.searchParams.get("priority") === "low",
  );
  await expect(page.getByText("読み込めませんでした。")).toHaveCount(0);
});

test("K1446-UI-022 見え方を切り替えても帯の条件を引き継ぐ：グループの一覧で絞ると、タブ「カレンダー」「ガント」「一覧」の道に帯の欄（stage_id・done・kind_ids・assignee_ids・priority・delegated）と scope が付き（sort・parent は付かない）、押すと同じ欄の URL で開く（開いた先の帯の値は K1447-UI-010）。「自分に関わるもの」「概要」の道には付かない", async ({
  page,
}) => {
  await setup(page, `/tickets?view=all&scope=${SALES}&parent=none`);
  await stageChip(page, "完了以外").click();
  await kPickMany(page, field(page, "種別"), ["QA"]);
  await mineBtn(page).click();
  await expectArrived(page, (u) => u.searchParams.get("assignee_ids") === ME && u.searchParams.has("kind_ids"));
  const tabs = page.getByRole("navigation", { name: "チケットの見え方" });
  const hrefOf = async (name: string) =>
    new URL((await tabs.getByRole("link", { name, exact: true }).getAttribute("href")) ?? "", "http://x");
  for (const name of ["カレンダー", "ガント", "一覧"]) {
    const u = await hrefOf(name);
    expect(u.searchParams.get("scope"), name).toBe(SALES);
    expect(u.searchParams.get("done"), name).toBe("false");
    expect(u.searchParams.get("kind_ids"), name).toBe(KIND_QA);
    expect(u.searchParams.get("assignee_ids"), name).toBe(ME);
    expect(u.searchParams.has("parent"), name).toBe(false);
  }
  for (const name of ["自分に関わるもの", "概要"]) {
    const u = await hrefOf(name);
    expect(u.searchParams.has("kind_ids"), name).toBe(false);
  }
  await tabs.getByRole("link", { name: "カレンダー", exact: true }).click();
  await expectArrived(
    page,
    (u) =>
      u.searchParams.get("view") === "calendar" &&
      u.searchParams.get("assignee_ids") === ME &&
      u.searchParams.get("kind_ids") === KIND_QA,
  );
});
