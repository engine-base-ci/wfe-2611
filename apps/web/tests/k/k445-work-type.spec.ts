// K-445「業務の型を選ぶ（作る面と詳細のパネル・候補 0／1／複数）」の画面の試験（実 Chrome・実装より先に積む）。
//   行 ID は 11_tickets/K-445.md の行の表（K445-UI-001〜027）。正のモック：/dev/mock/f4/f4-wt-auto・f4-wt-pick・f4-wt-none（本番と同じ部品 features/F4/work-type/views.tsx）。
//   口は網の手前で差し替える：作る面は前からの道具 create-mock.ts の mockCreate に、候補の口（まだ作っていない・K-439）だけを足す。
//   詳細は前からの土台 approve-complete.harness.ts の mockApi に、候補の口と updateTicket の業務の型の組（K-459）を足す（道具 work-type-mock.ts）。
//   決め（D-150.11・PM 2026-11-20）：候補は型を選ぶ小窓（入口「選ぶ」）を開いたときに読む（作る面・詳細を開いたときは読まない・口の数は初めのまま）。0 件でも作れる（入口を押すと欄が「使える型がまだありません。このまま作れます」）・1 件は小窓にその 1 件が選ばれた形（押さずに作ればサーバーが自動で決める＝送らない）・複数は選ばないまま作れる（承認まで詳細から選べる）・選んだ版のまま。
//   画面の文は下絵が正。下絵に無い文（読んでいる・読み込めない・候補に合う物が無い・詳細の「選ぶ」と「選んだ型」）は仮の文で、md の「仮にした文」に書いた。
//   固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { openTicketSettled } from "../features/F5/approve-complete.harness";
import {
  SCOPE,
  ME,
  TASK,
  fillRequired,
  loaded,
  mockCreate,
  openCreate,
  overflowX,
  type CreateMock,
} from "./create-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import {
  WT_A,
  WT_B,
  WT_GONE,
  WT_DIALOG_PAIRS,
  WT_NAME_PAIRS,
  WT_NOTE_PAIRS,
  errReply,
  labelOf,
  msgOf,
  routeCandidates,
  setupDetail,
  type Cand,
  type CandState,
} from "./work-type-mock";

const jstNow = (days: number): string =>
  new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
const first = (s: string): string => s.split("。")[0]!;

// 画面の文（下絵 f4-wt-* の字。下絵に無い物は仮の文）
const NONE_CREATE = "使える型がまだありません。このまま作れます";
const NONE_DETAIL = "使える型がまだありません";
const READING = "候補を読んでいます";
const READ_FAILED = "業務の型を読み込めませんでした";
const NO_MATCH = (q: string) => `「${q}」に合う型がありません。名前の一部で探してください`;

const trigger = (page: Page): Locator => page.getByRole("button", { name: "業務の型", exact: true });
const again = (page: Page): Locator => page.getByRole("button", { name: "選び直す", exact: true });
const dlg = (page: Page): Locator => page.getByRole("dialog", { name: "業務の型を選ぶ" });
const radio = (page: Page, c: Cand): Locator =>
  dlg(page).getByRole("radio", { name: new RegExp(c.name.replace(/[()（）]/g, ".")) });
const confirm = (page: Page): Locator => dlg(page).getByRole("button", { name: "この型にする", exact: true });
const create = (page: Page): Locator => page.getByRole("button", { name: "作る", exact: true });
const fieldBox = (page: Page): Locator => page.locator(".k-field").filter({ hasText: "業務の型" }).first();
const lastBody = (m: CreateMock): Record<string, unknown> => m.creates.at(-1) as Record<string, unknown>;

/** 作る面を開く（候補の口つき）。items を渡さなければ候補は 2 件 */
async function openWith(
  page: Page,
  items: Cand[] = [WT_A, WT_B],
  o: Partial<CreateMock> = {},
  width = 1440,
): Promise<{ m: CreateMock; c: CandState }> {
  const m = await mockCreate(page, o);
  const c = await routeCandidates(page, items);
  await openCreate(page, width);
  await loaded(page);
  return { m, c };
}
const draftWith = () => [
  {
    draft_id: "0193c5a0-0000-7000-8000-00000000d445",
    body: {
      scope_id: SCOPE,
      kind_id: TASK,
      title: "セイコー様へ 12月分の請求書を送る",
      assignee_member_id: ME,
      due_on: jstNow(3),
      priority: "mid",
      notify_member_ids: [],
      sections: { purpose: "請求する", done: "一致している", todo: "確かめる" },
    },
    saved_at: "2026-11-16T01:42:00Z",
  },
];
/** 作った後に詳細へ移り切るのを待つ（K-260） */
const settled = async (page: Page): Promise<void> => {
  await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "作った" })).toBeVisible();
};

test("K445-UI-001 候補 0 件：作る面を開いた直後の欄は「選ぶ」で候補の口は 0 回。押すと 1 回読んで、欄が「使える型がまだありません。このまま作れます」になり（小窓は開かない）、そのまま作ると口に work_type_id を送らずに 201 で作れる", async ({
  page,
}) => {
  const { m, c } = await openWith(page, []);
  await page.waitForLoadState("networkidle");
  expect(c.calls).toBe(0);
  await expect(trigger(page)).toContainText("選ぶ");
  await trigger(page).click();
  await expect(fieldBox(page).getByText(NONE_CREATE, { exact: true })).toBeVisible();
  await expect(dlg(page)).toHaveCount(0);
  await expect(trigger(page)).toHaveCount(0);
  expect(c.calls).toBe(1);
  await fillRequired(page);
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(Object.keys(lastBody(m))).not.toContain("work_type_id");
  await settled(page);
});

test("K445-UI-002 候補 1 件：作る面を開いたとき候補は読まず・押さずに作ると work_type_id は送らない（サーバーが 1 件なら自動で決める）。押すと小窓にその 1 件が選ばれた形で出て、決めると欄が「請求書を作る v3」と「選び直す」・作ると work_type_id が届く", async ({
  page,
}) => {
  const { m, c } = await openWith(page, [WT_A]);
  await page.waitForLoadState("networkidle");
  expect(c.calls).toBe(0);
  await trigger(page).click();
  await expect(dlg(page)).toBeVisible();
  const rows = dlg(page).getByRole("radiogroup", { name: "業務の型の候補" }).getByRole("radio");
  await expect(rows).toHaveCount(1);
  await expect(radio(page, WT_A)).toHaveAttribute("aria-checked", "true");
  await confirm(page).click();
  await expect(dlg(page)).toHaveCount(0);
  await expect(fieldBox(page)).toContainText(labelOf(WT_A));
  await expect(again(page)).toBeVisible();
  await fillRequired(page);
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(lastBody(m)["work_type_id"]).toBe(WT_A.id);

  const page2 = await page.context().newPage();
  const o2 = await openWith(page2, [WT_A]);
  await fillRequired(page2);
  await create(page2).click();
  await expect.poll(() => o2.m.creates.length).toBe(1);
  expect(Object.keys(lastBody(o2.m))).not.toContain("work_type_id");
  expect(o2.c.calls).toBe(0);
});

test("K445-UI-003 候補 2 件：欄は「選ぶ」（候補の数は出さない）・押すと小窓（題「業務の型を選ぶ」・探す欄・候補 2 つ・やめる・この型にする）が開き、最初の候補が選ばれた形・決めるは押せる", async ({
  page,
}) => {
  await openWith(page);
  await expect(trigger(page)).toContainText("選ぶ");
  await expect(trigger(page)).not.toContainText("候補");
  await trigger(page).click();
  await expect(dlg(page)).toBeVisible();
  await expect(dlg(page).getByRole("textbox", { name: "型の名前で探す", exact: true })).toBeVisible();
  const group = dlg(page).getByRole("radiogroup", { name: "業務の型の候補" });
  await expect(group.getByRole("radio")).toHaveCount(2);
  await expect(radio(page, WT_A)).toContainText(labelOf(WT_A));
  await expect(radio(page, WT_B)).toContainText(labelOf(WT_B));
  await expect(radio(page, WT_A)).toHaveAttribute("aria-checked", "true");
  await expect(radio(page, WT_B)).toHaveAttribute("aria-checked", "false");
  await expect(dlg(page).getByRole("button", { name: "やめる", exact: true })).toBeVisible();
  await expect(confirm(page)).toBeEnabled();
});

test("K445-UI-004 選んで決める：2 つ目を押して「この型にする」を押すと小窓が閉じ、欄が「請求書（シンプル） v1」と「選び直す」になる。作ると work_type_id がその型の id", async ({
  page,
}) => {
  const { m } = await openWith(page);
  await trigger(page).click();
  await radio(page, WT_B).click();
  await expect(radio(page, WT_B)).toHaveAttribute("aria-checked", "true");
  await expect(radio(page, WT_A)).toHaveAttribute("aria-checked", "false");
  await confirm(page).click();
  await expect(dlg(page)).toHaveCount(0);
  await expect(fieldBox(page)).toContainText(labelOf(WT_B));
  await expect(again(page)).toBeVisible();
  await expect(trigger(page)).toHaveCount(0);
  await fillRequired(page);
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(lastBody(m)["work_type_id"]).toBe(WT_B.id);
  await settled(page);
});

test("K445-UI-005 選ばないまま作る：押さずに作っても、小窓を開いてやめて作っても、work_type_id を送らずに 201 で作れる（承認までは詳細から選べる・D-150.11）", async ({
  page,
}) => {
  const { m } = await openWith(page);
  await fillRequired(page);
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(Object.keys(lastBody(m))).not.toContain("work_type_id");

  const page2 = await page.context().newPage();
  const o2 = await openWith(page2);
  await trigger(page2).click();
  await dlg(page2).getByRole("button", { name: "やめる", exact: true }).click();
  await fillRequired(page2);
  await create(page2).click();
  await expect.poll(() => o2.m.creates.length).toBe(1);
  expect(Object.keys(lastBody(o2.m))).not.toContain("work_type_id");
});

test("K445-UI-006 選び直す：「選び直す」を押すと小窓は今の型が選ばれた形で開き（候補は読み直さない）、別の型を決めると欄が替わり、作ると新しい id が届く", async ({
  page,
}) => {
  const { m, c } = await openWith(page);
  await trigger(page).click();
  await radio(page, WT_B).click();
  await confirm(page).click();
  await again(page).click();
  await expect(radio(page, WT_B)).toHaveAttribute("aria-checked", "true");
  await radio(page, WT_A).click();
  await confirm(page).click();
  await expect(dlg(page)).toHaveCount(0);
  await expect(fieldBox(page)).toContainText(labelOf(WT_A));
  expect(c.calls).toBe(1);
  await fillRequired(page);
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(lastBody(m)["work_type_id"]).toBe(WT_A.id);
});

test("K445-UI-007 やめる・Esc：小窓を閉じても欄は前のまま（「選ぶ」）・何も送らず・焦点が欄の入口に戻る", async ({
  page,
}) => {
  const { m } = await openWith(page);
  for (const how of ["やめる", "Esc"] as const) {
    await trigger(page).click();
    await radio(page, WT_B).click();
    if (how === "やめる") await dlg(page).getByRole("button", { name: "やめる", exact: true }).click();
    else await page.keyboard.press("Escape");
    await expect(dlg(page)).toHaveCount(0);
    await expect(trigger(page)).toContainText("選ぶ");
    await expect(trigger(page)).toBeFocused();
  }
  expect(m.creates).toHaveLength(0);
});

test("K445-UI-008 探す（表記ゆらぎ）：「シンプル」「ｼﾝﾌﾟﾙ」（半角）で「請求書（シンプル）」の 1 つ・「請求書」で 2 つ・合うものが無ければ role=status に「合う型がありません」", async ({
  page,
}) => {
  await openWith(page);
  await trigger(page).click();
  const box = dlg(page).getByRole("textbox", { name: "型の名前で探す", exact: true });
  const rows = dlg(page).getByRole("radiogroup", { name: "業務の型の候補" }).getByRole("radio");
  for (const q of ["シンプル", "ｼﾝﾌﾟﾙ", " シンプル "]) {
    await box.fill(q);
    await expect(rows, q).toHaveCount(1);
    await expect(rows.first(), q).toContainText(labelOf(WT_B));
  }
  await box.fill("請求書");
  await expect(rows).toHaveCount(2);
  await box.fill("営業");
  await expect(rows).toHaveCount(0);
  await expect(dlg(page).getByRole("status")).toHaveText(NO_MATCH("営業"));
  await expect(confirm(page)).toBeDisabled();
});

test("K445-UI-009 候補の口が 500（作る面）：入口を押すと、欄に「業務の型を読み込めませんでした。このまま作れます」と「もう一度読む」。作れる（work_type_id なし）。口が通るようにして「もう一度読む」を押すと小窓が開く", async ({
  page,
}) => {
  const m = await mockCreate(page);
  const c = await routeCandidates(page);
  c.status = 500;
  await openCreate(page);
  await loaded(page);
  await trigger(page).click();
  const box = fieldBox(page);
  await expect(box).toContainText(READ_FAILED);
  await expect(box).toContainText("このまま作れます");
  await fillRequired(page);
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(Object.keys(lastBody(m))).not.toContain("work_type_id");

  const page2 = await page.context().newPage();
  const m2 = await mockCreate(page2);
  const c2 = await routeCandidates(page2);
  c2.status = 500;
  await openCreate(page2);
  await loaded(page2);
  await trigger(page2).click();
  await expect(fieldBox(page2)).toContainText(READ_FAILED);
  c2.status = 200;
  await fieldBox(page2).getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(dlg(page2)).toBeVisible();
  await expect(dlg(page2).getByRole("radio")).toHaveCount(2);
  expect(m2.creates).toHaveLength(0);
});

test("K445-UI-010 読んでいる間でも作れる：入口を押して候補の答えを止めた間は欄に「候補を読んでいます」・そのまま作ると work_type_id を送らずに作れる", async ({
  page,
}) => {
  const m = await mockCreate(page);
  const c = await routeCandidates(page);
  const release = c.hold();
  await openCreate(page);
  await loaded(page);
  await trigger(page).click();
  await expect(fieldBox(page)).toContainText(READING);
  await fillRequired(page);
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(Object.keys(lastBody(m))).not.toContain("work_type_id");
  release();
});

test("K445-UI-011 作る口が 404（E-WT-001・欄なし）：選んだ型が選べなくなったとき、作る面は答えの code で正本 E-WT-001 の文を 1 つの赤い箱（data-state=error・data-code=E-WT-001）に出す（どの欄かは出さない・E-PAGE-001 の箱は出ない）・題名と本文と選んだ型は残り・選び直せる（何も作られない）", async ({
  page,
}) => {
  const { m } = await openWith(page);
  await page.route(/\/api\/v1\/tickets$/, async (route: Route) => {
    if (route.request().method() !== "POST") return route.fallback();
    // 控え帳：選べない・見えない選び先の断りは欄なし（field・details は付かない）。業務の型は 404 E-WT-001
    await route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify(errReply(404, "E-WT-001").body),
    });
  });
  await trigger(page).click();
  await radio(page, WT_B).click();
  await confirm(page).click();
  await fillRequired(page, "請求書を送る");
  await create(page).click();
  const box = page.locator('[data-state="error"][data-code="E-WT-001"]');
  await expect(box).toBeVisible();
  await expect(box).toContainText(first(msgOf("E-WT-001")));
  await expect(page.locator('[data-state="error"][data-code="E-PAGE-001"]')).toHaveCount(0);
  await expect(page.locator(".k-err")).toHaveCount(0); // どの欄の下にも理由は出ない
  await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("請求書を送る");
  await expect(page.getByRole("textbox", { name: "目的", exact: true })).toHaveValue("書いた");
  await expect(fieldBox(page)).toContainText(labelOf(WT_B));
  await expect(again(page)).toBeVisible();
  expect(m.creates).toHaveLength(0);
  await again(page).click();
  await expect(dlg(page)).toBeVisible();
});

test("K445-UI-012 書きかけを開き直すと選びは空に戻る（選びは下書きに残さない・K-431 の extra）：題名と本文は戻り、欄は「選ぶ」・作ると work_type_id は送らない", async ({
  page,
}) => {
  const { m } = await openWith(page, [WT_A, WT_B], { drafts: draftWith() });
  await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue(
    "セイコー様へ 12月分の請求書を送る",
  );
  await expect(trigger(page)).toContainText("選ぶ");
  await expect(again(page)).toHaveCount(0);
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(Object.keys(lastBody(m))).not.toContain("work_type_id");
});

test("K445-UI-013 作れなかったとき（500）：選んだ型は画面に残り、押し直すと同じ id が 1 回で届いて作れる。型を決めても下書きの口に work_type_id は届かない", async ({
  page,
}) => {
  const { m } = await openWith(page);
  let fail = true;
  await page.route(/\/api\/v1\/tickets$/, (route: Route) =>
    route.request().method() === "POST" && fail
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "internal", code: null }),
        })
      : route.fallback(),
  );
  await trigger(page).click();
  await radio(page, WT_B).click();
  await confirm(page).click();
  await fillRequired(page);
  await create(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "作れませんでした" })).toBeVisible();
  await expect(fieldBox(page)).toContainText(labelOf(WT_B));
  expect(m.creates).toHaveLength(0);
  fail = false;
  await create(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(lastBody(m)["work_type_id"]).toBe(WT_B.id);
  for (const d of m.draftSaves) expect(Object.keys((d["body"] ?? {}) as object)).not.toContain("work_type_id");
});

test("K445-UI-014 幅 375・768・1440（作る面）：開いた直後（口 0 回）・候補 0 件の注・小窓を開いた状態で横溢れ 0・小窓の右端が画面の中", async ({
  page,
}) => {
  for (const w of [375, 768, 1440]) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await openWith(page, [], {}, w);
    await expect(trigger(page)).toBeVisible();
    expect(await overflowX(page), `幅 ${w}・開いた直後`).toBe(0);
    await trigger(page).click();
    await expect(fieldBox(page).getByText(NONE_CREATE, { exact: true })).toBeVisible();
    expect(await overflowX(page), `幅 ${w}・候補 0 件`).toBe(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await openWith(page, [WT_A, WT_B], {}, w);
    await trigger(page).click();
    await expect(dlg(page)).toBeVisible();
    expect(await overflowX(page), `幅 ${w}・小窓`).toBe(0);
    const box = (await dlg(page).boundingBox())!;
    expect(box.x, `幅 ${w}`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `幅 ${w}`).toBeLessThanOrEqual(w);
  }
});

// ---------------------------------------------------------------- モックとの突き合わせ（共通の道具 matchMock）
//   候補は小窓を開いたときに読むので、下絵の 3 つは読み替えて、モックにも本番にも在る役だけを比べる（役は work-type-mock.ts の頭の注）
const STATES: Record<string, { items: Cand[]; pairs: FidelityPair[]; drive: (p: Page) => Promise<void> }> = {
  "f4-wt-pick": {
    items: [WT_A, WT_B],
    pairs: WT_DIALOG_PAIRS,
    drive: async (p) => {
      await trigger(p).click();
      await expect(dlg(p)).toBeVisible();
    },
  },
  "f4-wt-auto": {
    items: [WT_A],
    pairs: WT_NAME_PAIRS,
    drive: async (p) => {
      await trigger(p).click();
      await confirm(p).click();
      await expect(fieldBox(p)).toContainText(labelOf(WT_A));
    },
  },
  "f4-wt-none": {
    items: [],
    pairs: WT_NOTE_PAIRS,
    drive: async (p) => {
      await trigger(p).click();
      await expect(fieldBox(p).getByText(NONE_CREATE, { exact: true })).toBeVisible();
    },
  },
};
for (const [id, s] of Object.entries(STATES)) {
  for (const w of MATCH_WIDTHS) {
    test(`K445-UI-015 ${id} 幅 ${w}：${id === "f4-wt-pick" ? "小窓（箱・題・探す欄・候補の数と幅・ボタン）" : id === "f4-wt-auto" ? "決めたあとの欄の名前" : "候補 0 件の欄の注"}の値がモックと同じ`, async ({
      browser,
    }) => {
      const { rows, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await openWith(page, s.items, {}, w);
          await s.drive(page);
        },
        { pairs: s.pairs, base: "/dev/mock/f4", blur: true },
      );
      expect(rows.length, "比べた役がある").toBeGreaterThan(0);
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

// ---------------------------------------------------------------- 詳細のパネル（業務の型の行）
test("K445-UI-017 詳細・選んでいない：行は「選ぶ」の入口・開いたときに候補の口は 0 回・押すと 1 回だけ読んで小窓が開く（開き直しても読み直さない）", async ({
  page,
}) => {
  const { c } = await setupDetail(page);
  await openTicketSettled(page);
  await page.waitForLoadState("networkidle");
  await expect(trigger(page)).toContainText("選ぶ");
  expect(c.calls).toBe(0);
  await trigger(page).click();
  await expect(dlg(page)).toBeVisible();
  await expect.poll(() => c.calls).toBe(1);
  await expect(dlg(page).getByRole("radio")).toHaveCount(2);
  await dlg(page).getByRole("button", { name: "やめる", exact: true }).click();
  await trigger(page).click();
  await expect(dlg(page)).toBeVisible();
  expect(c.calls).toBe(1);
});

test("K445-UI-018 詳細・選ぶ：「この型にする」で updateTicket に { work_type_id } が 1 回（Idempotency-Key つき）・小窓が閉じ・詳細を読み直し（別の GET）、行が「選んだ型 v1」と「選び直す」になる", async ({
  page,
}) => {
  const { d } = await setupDetail(page);
  await openTicketSettled(page);
  await trigger(page).click();
  await radio(page, WT_B).click();
  await confirm(page).click();
  await expect(dlg(page)).toHaveCount(0);
  await expect.poll(() => d.patches.length).toBe(1);
  expect(d.patches[0]!.body).toEqual({ work_type_id: WT_B.id });
  expect(d.patches[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
  await expect.poll(() => d.ticketReads).toBe(2);
  await expect(page.getByText("選んだ型 v1", { exact: true })).toBeVisible();
  await expect(again(page)).toBeVisible();
  await expect(trigger(page)).toHaveCount(0);
});

test("K445-UI-019 詳細・選んである：行は getTicket の版どおり「選んだ型 v2」（候補に v3 が出ていても v2・選んだ版のまま）・開いたときに候補の口は 0 回", async ({
  page,
}) => {
  const { c } = await setupDetail(page, { workTypeId: WT_A.id, version: 2, items: [WT_A, WT_B] });
  await openTicketSettled(page);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("選んだ型 v2", { exact: true })).toBeVisible();
  await expect(page.getByText("選んだ型 v3")).toHaveCount(0);
  await expect(again(page)).toBeVisible();
  expect(c.calls).toBe(0);

  // 候補に無い id（取り下げた型）でも、行は版だけで同じに出る
  const page2 = await page.context().newPage();
  await setupDetail(page2, { workTypeId: WT_GONE, version: 4, items: [WT_A, WT_B] });
  await openTicketSettled(page2);
  await expect(page2.getByText("選んだ型 v4", { exact: true })).toBeVisible();
  await expect(again(page2)).toBeVisible();
});

test("K445-UI-020 詳細・選び直す：「選び直す」で小窓は今の型が選ばれた形で開き、別の型を決めると { work_type_id } が 1 回・行が新しい版「選んだ型 v1」になる", async ({
  page,
}) => {
  const { d } = await setupDetail(page, { workTypeId: WT_A.id, version: 3 });
  await openTicketSettled(page);
  await again(page).click();
  await expect(radio(page, WT_A)).toHaveAttribute("aria-checked", "true");
  await radio(page, WT_B).click();
  await confirm(page).click();
  await expect.poll(() => d.patches.length).toBe(1);
  expect(d.patches[0]!.body).toEqual({ work_type_id: WT_B.id });
  await expect(page.getByText("選んだ型 v1", { exact: true })).toBeVisible();
});

test("K445-UI-021 詳細・承認の手続きに入った・完了した（409・E-WT-020）：小窓の上の role=alert に正本の文・小窓は開いたまま・行は前のまま・詳細は読み直さない", async ({
  page,
}) => {
  const { d } = await setupDetail(page, { workTypeId: WT_A.id, version: 3 });
  d.on.patch = () => errReply(409, "E-WT-020");
  await openTicketSettled(page);
  await again(page).click();
  await radio(page, WT_B).click();
  await confirm(page).click();
  await expect(dlg(page).getByRole("alert")).toContainText(msgOf("E-WT-020"));
  await expect(dlg(page)).toBeVisible();
  expect(d.ticketReads).toBe(1);
  await dlg(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(page.getByText("選んだ型 v3", { exact: true })).toBeVisible();
});

test("K445-UI-022 詳細・選べない型（404・E-WT-001・欄なし）：小窓の上の role=alert に正本の文・小窓は開いたまま・もう一度選べる", async ({
  page,
}) => {
  const { d } = await setupDetail(page);
  d.on.patch = () => errReply(404, "E-WT-001");
  await openTicketSettled(page);
  await trigger(page).click();
  await radio(page, WT_B).click();
  await confirm(page).click();
  await expect(dlg(page).getByRole("alert")).toContainText(msgOf("E-WT-001"));
  await expect(dlg(page)).toBeVisible();
  await expect(confirm(page)).toBeEnabled();
  await radio(page, WT_A).click();
  await expect(radio(page, WT_A)).toHaveAttribute("aria-checked", "true");
});

for (const [name, status, code, text] of [
  ["書けない（403）", 403, "FORBIDDEN", first(msgOf("E-PAGE-002"))],
  ["送れない（500）", 500, "INTERNAL", first(msgOf("E-PAGE-007"))],
] as const) {
  test(`K445-UI-023 詳細・${name}：小窓の上の role=alert に正本の文の 1 文目・小窓は開いたまま・行は変わらない`, async ({
    page,
  }) => {
    const { d } = await setupDetail(page);
    d.on.patch = () => ({ status, body: { error: "x", code } });
    await openTicketSettled(page);
    await trigger(page).click();
    await radio(page, WT_B).click();
    await confirm(page).click();
    await expect(dlg(page).getByRole("alert")).toContainText(text);
    await expect(dlg(page)).toBeVisible();
    expect(d.ticketReads).toBe(1);
  });
}

test("K445-UI-024 詳細・候補 0 件：小窓に「使える型がまだありません」・候補の行は 0・「この型にする」は押せない・口は呼ばない", async ({
  page,
}) => {
  const { d } = await setupDetail(page, { items: [] });
  await openTicketSettled(page);
  await trigger(page).click();
  await expect(dlg(page).getByText(NONE_DETAIL, { exact: true })).toBeVisible();
  await expect(dlg(page).getByRole("radio")).toHaveCount(0);
  await expect(confirm(page)).toBeDisabled();
  expect(d.patches).toHaveLength(0);
});

test("K445-UI-025 詳細・二度押し：答えを止めた間に「この型にする」を 2 回押しても updateTicket は 1 回（答えを返すと閉じる）", async ({
  page,
}) => {
  const { d } = await setupDetail(page);
  await openTicketSettled(page);
  await trigger(page).click();
  await radio(page, WT_B).click();
  const release = d.hold();
  await confirm(page).click();
  await expect.poll(() => d.patches.length).toBe(1);
  await confirm(page).click({ force: true });
  expect(d.patches).toHaveLength(1);
  release();
  await expect(dlg(page)).toHaveCount(0);
  expect(d.patches).toHaveLength(1);
});

test("K445-UI-026 詳細・候補の口が 500：小窓の中に「業務の型を読み込めませんでした」と「もう一度読む」。通るようにして押すと候補が出る", async ({
  page,
}) => {
  const { c } = await setupDetail(page);
  c.status = 500;
  await openTicketSettled(page);
  await trigger(page).click();
  await expect(dlg(page)).toContainText(READ_FAILED);
  await expect(confirm(page)).toBeDisabled();
  c.status = 200;
  await dlg(page).getByRole("button", { name: "もう一度読む", exact: true }).click();
  await expect(dlg(page).getByRole("radio")).toHaveCount(2);
});

test("K445-UI-027 詳細・幅 375・768・1440：選んでいない・選んである行と小窓を開いた状態で横溢れ 0・小窓の右端が画面の中", async ({
  page,
}) => {
  for (const w of [375, 768, 1440]) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await setupDetail(page);
    await openTicketSettled(page, w);
    expect(await overflowX(page), `幅 ${w}・行`).toBe(0);
    await trigger(page).click();
    await expect(dlg(page)).toBeVisible();
    expect(await overflowX(page), `幅 ${w}・小窓`).toBe(0);
    const box = (await dlg(page).boundingBox())!;
    expect(box.x, `幅 ${w}`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `幅 ${w}`).toBeLessThanOrEqual(w);
  }
});
