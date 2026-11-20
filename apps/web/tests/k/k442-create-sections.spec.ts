// K-442「作る面の区画の入力の形（文章・箇条書き・チェックリスト・表・日付）と作る前の確かめ・作れなかったときの知らせ」の画面の試験（実 Chrome・実装より先に積む）。
//   行 ID は 11_tickets/K-442.md の行の表（K442-UI-006〜026。001〜005 は形の読み書きの単体試験 apps/web/test/k442-section-codec.test.ts）。
//   正のモック：/dev/mock/f4/f4-create-text・f4-create-checklist・f4-create-table・f4-create-missing・f4-create-error（本番と同じ部品 features/F4/sections/input-views.tsx）。
//   口は網の手前で差し替える：前からの道具 create-mock.ts の mockCreate の上に、種別の口だけを区画の形（content_type）つきの答えに重ねる
//   （後から足した route が先に効く）。本人の Bridge（127.0.0.1:38617）にも届かせない（mockCreate が 404）。固定の待ちは使わない。
//   区画の本文は 1 つの文字（箇条書き「- 」・チェックリスト「- [x] 」「- 」・表「| 列 | 列 |」・日付 YYYY-MM-DD・K-432 の決め）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { addDays, mmddWeek } from "../../features/F4/due/dates";
import {
  ME,
  NEW_ID,
  SCOPE,
  TASK,
  fillDue,
  gate,
  loaded,
  mockCreate,
  openCreate,
  overflowX,
  type CreateMock,
} from "./create-mock";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
const ERRORS = (
  JSON.parse(readFileSync(join(ROOT, "07_qa/test-specs/errors.json"), "utf8")) as {
    errors: { id: string; message: string }[];
  }
).errors;
const msg = (id: string): string => ERRORS.find((e) => e.id === id)?.message ?? `(${id} が errors.json に無い)`;
/** 作れなかったときの知らせの文（下絵の字・K-431 が failure で渡す）。見出しは最初の 1 文の「。」を除いた字・続きは本文 */
const FAIL =
  "作れませんでした。ネットがつながっていないか、Kaname が混み合っています。書いたものはこの画面に残っています。もう一度「作る」を押してください";
const failTitle = (): string => FAIL.split("。")[0]!;
const failRest = (): string => FAIL.slice(FAIL.indexOf("。") + 1);

const jstNow = (days: number): string =>
  new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);

interface SecDef {
  key: string;
  label: string;
  mode: "required" | "show";
  content_type: "text" | "bullets" | "checklist" | "table" | "date";
  hint: string | null;
}
const sec = (
  key: string,
  label: string,
  mode: SecDef["mode"],
  content_type: SecDef["content_type"],
  hint: string | null = null,
): SecDef => ({ key, label, mode, content_type, hint });
/** 5 つの形が全部ある種別（実際のタスクの形に、表と日付の区画と、作る面に出さないテスト仕様の区画を足した） */
const ALL: SecDef[] = [
  sec("purpose", "目的", "required", "text", "何のためにやるか（1〜2 文）"),
  sec("done", "完了の条件", "required", "checklist", "ここからテスト仕様の案ができる"),
  sec("constraints", "前提と制約", "show", "bullets", "支払期日・送り方・使ってはいけないもの"),
  sec("notes", "メモ", "show", "text", "気になること"),
  sec("billing", "請求の内訳", "show", "table"),
  sec("pay_date", "支払期日", "show", "date"),
  sec("todo", "実施事項", "show", "checklist"),
  sec("tests", "テスト仕様と確認の結果", "show", "table", "① 機械 ② AI ③ 人 の確認"),
];

/** 種別の口だけを区画の形つきの答えにする（mockCreate の後に呼ぶ） */
async function withKinds(page: Page, sections: SecDef[]): Promise<void> {
  await page.route(/\/api\/v1\/ticket_kinds$/, (route: Route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: [
          {
            id: TASK,
            name: "タスク",
            sections: sections.map((s, i) => ({ ...s, position: (i + 1) * 10 })),
          },
        ],
        meta: { limit: 50 },
      }),
    }),
  );
}

/** 下書きの中身（題名・担当者・期限は入れてあり、区画だけ足りない形から始める） */
const draftOf = (sections: Record<string, string>, o: Record<string, unknown> = {}) => [
  {
    draft_id: "0193c5a0-0000-7000-8000-00000000d442",
    body: {
      scope_id: SCOPE,
      kind_id: TASK,
      title: "セイコー様へ 12月分の請求書を送る",
      assignee_member_id: ME,
      due_on: jstNow(3),
      start_on: jstNow(2),
      priority: "mid",
      notify_member_ids: [],
      sections,
      ...o,
    },
    saved_at: "2026-11-16T01:42:00Z",
  },
];

async function setup(
  page: Page,
  sections: SecDef[] = ALL,
  o: Partial<CreateMock> = {},
  width = 1440,
): Promise<CreateMock> {
  const m = await mockCreate(page, o);
  await withKinds(page, sections);
  await openCreate(page, width);
  await loaded(page);
  return m;
}

/** 題名・担当者・期限だけ入れる（区画は入れない） */
async function fillBase(page: Page): Promise<void> {
  await page.getByRole("textbox", { name: "題名", exact: true }).fill("請求書を送る");
  await page.getByRole("combobox", { name: "担当者" }).click();
  await page.getByRole("option", { name: "高本", exact: true }).click();
  await fillDue(page, jstNow(3));
}

const doc = (page: Page): Locator => page.getByRole("region", { name: "本文" });
const listOf = (page: Page, name: string): Locator => page.getByRole("list", { name, exact: true });
/** 行の入れ物とその足す・外すを含む区画の欄の箱 */
const fieldOf = (page: Page, name: string): Locator =>
  page.locator(".k-field").filter({ has: page.getByRole("list", { name, exact: true }) });
const tableOf = (page: Page, name: string): Locator => page.getByRole("table", { name, exact: true });
const createBtn = (page: Page): Locator => page.getByRole("button", { name: "作る", exact: true });
const checksOf = (page: Page): Locator => page.locator(".k-create-checks li");
const lastCreate = (m: CreateMock): { sections: Record<string, string> } =>
  m.creates.at(-1) as unknown as { sections: Record<string, string> };

/** 目的と完了の条件（必須）を入れる */
async function fillRequired(page: Page): Promise<void> {
  await page.getByRole("textbox", { name: "目的", exact: true }).fill("セイコー様に請求する");
  await listOf(page, "完了の条件").getByRole("textbox", { name: "1 件目", exact: true }).fill("金額が一致している");
}

test("K442-UI-006 文章：目的の欄に書いて作ると口に 1 回・sections の目的が書いた字。何も書かない文章の区画は sections に入らない", async ({
  page,
}) => {
  const m = await setup(page);
  await fillBase(page);
  await fillRequired(page);
  await createBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  const s = lastCreate(m).sections;
  expect(s["purpose"]).toBe("セイコー様に請求する");
  expect(Object.keys(s)).not.toContain("notes");
  expect(Object.keys(s)).not.toContain("billing");
  await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]+$/);
});

test("K442-UI-007 箇条書き：「1 行目」から「＋ 行を足す」で 3 行目まで足し「3 行目を外す」で 2 行に戻る。作ると前提と制約は「- 」の 2 行で空の行は送られない", async ({
  page,
}) => {
  const m = await setup(page);
  const list = listOf(page, "前提と制約");
  const rows = list.getByRole("textbox");
  await expect(rows).toHaveCount(1);
  await rows.first().fill("支払は月末締め");
  const add = fieldOf(page, "前提と制約").getByRole("button", { name: "＋ 行を足す", exact: true });
  await add.click();
  await expect(rows).toHaveCount(2);
  await list.getByRole("textbox", { name: "2 行目", exact: true }).fill("PDF で送る");
  await add.click();
  await expect(list.getByRole("textbox", { name: "3 行目", exact: true })).toBeVisible();
  await list.getByRole("button", { name: "3 行目を外す", exact: true }).click();
  await expect(rows).toHaveCount(2);
  // 空の行を 1 つ足したまま送る
  await add.click();
  await expect(rows).toHaveCount(3);
  await fillBase(page);
  await fillRequired(page);
  await createBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(lastCreate(m).sections["constraints"]).toBe("- 支払は月末締め\n- PDF で送る");
});

test("K442-UI-008 チェックリスト：完了の条件に 1 件目を書いて済みにし 2 件目を足すと「- [x] 」と「- 」の行。済みを外すと「- 」に戻る", async ({
  page,
}) => {
  const m = await setup(page);
  await page.getByRole("textbox", { name: "目的", exact: true }).fill("セイコー様に請求する");
  const list = listOf(page, "完了の条件");
  await list.getByRole("textbox", { name: "1 件目", exact: true }).fill("金額が一致している");
  const check = list.getByRole("checkbox", { name: "1 件目を済みにする", exact: true });
  await check.check();
  await fieldOf(page, "完了の条件").getByRole("button", { name: "＋ 項目を足す", exact: true }).click();
  await list.getByRole("textbox", { name: "2 件目", exact: true }).fill("PDF を送る");
  await fillBase(page);
  await createBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(lastCreate(m).sections["done"]).toBe("- [x] 金額が一致している\n- PDF を送る");

  // 済みを外した形（別の開き直し）
  const page2 = await page.context().newPage();
  const m2 = await setup(page2);
  await page2.getByRole("textbox", { name: "目的", exact: true }).fill("セイコー様に請求する");
  const list2 = listOf(page2, "完了の条件");
  await list2.getByRole("textbox", { name: "1 件目", exact: true }).fill("金額が一致している");
  const c2 = list2.getByRole("checkbox", { name: "1 件目を済みにする", exact: true });
  await c2.check();
  await c2.uncheck();
  await fillBase(page2);
  await createBtn(page2).click();
  await expect.poll(() => m2.creates.length).toBe(1);
  expect(lastCreate(m2).sections["done"]).toBe("- 金額が一致している");
});

const TABLE3 = "| 項目 | 数量 | 単価 |\n| 月額保守費（12 月分） | 1 | 80,000 |\n| 追加対応（10 月分） | 2 | 15,000 |";

test("K442-UI-009 表：下書きの 3 列（項目・数量・単価・2 行）を直す・行を足す・外す。作ると見出し行つきの文字で届き、数量と単価の欄は右寄せ", async ({
  page,
}) => {
  const m = await setup(page, ALL, {
    drafts: draftOf({ purpose: "請求する", done: "- 一致している", billing: TABLE3 }),
  });
  const t = tableOf(page, "請求の内訳");
  await expect(t.getByRole("columnheader")).toHaveText(["項目", "数量", "単価"]);
  await expect(t.getByRole("row")).toHaveCount(3); // 見出し + 2 行
  await t.getByRole("textbox", { name: "1 行目の数量", exact: true }).fill("2");
  await t.getByRole("button", { name: "＋ 行を足す", exact: true }).click();
  await t.getByRole("textbox", { name: "3 行目の項目", exact: true }).fill("出張費");
  await t.getByRole("textbox", { name: "3 行目の数量", exact: true }).fill("1");
  await t.getByRole("textbox", { name: "3 行目の単価", exact: true }).fill("5,000");
  await t.getByRole("button", { name: "2 行目を外す", exact: true }).click();
  await expect(t.getByRole("row")).toHaveCount(3); // 見出し + 2 行
  expect(
    await t.getByRole("textbox", { name: "1 行目の数量", exact: true }).evaluate((e) => getComputedStyle(e).textAlign),
  ).toBe("right");
  await createBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(lastCreate(m).sections["billing"]).toBe(
    "| 項目 | 数量 | 単価 |\n| 月額保守費（12 月分） | 2 | 80,000 |\n| 出張費 | 1 | 5,000 |",
  );
});

test("K442-UI-010 表：下書きの無い表は項目・内容の 2 列で空の 1 行。1 行書いて作ると見出し行つき・何も書かなければ sections に入らない", async ({
  page,
}) => {
  const m = await setup(page);
  const t = tableOf(page, "請求の内訳");
  await expect(t.getByRole("columnheader")).toHaveText(["項目", "内容"]);
  await expect(t.getByRole("textbox")).toHaveCount(2);
  await t.getByRole("textbox", { name: "1 行目の項目", exact: true }).fill("保守費");
  await t.getByRole("textbox", { name: "1 行目の内容", exact: true }).fill("月額");
  await fillBase(page);
  await fillRequired(page);
  await createBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(lastCreate(m).sections["billing"]).toBe("| 項目 | 内容 |\n| 保守費 | 月額 |");

  const page2 = await page.context().newPage();
  const m2 = await setup(page2);
  await fillBase(page2);
  await fillRequired(page2);
  await createBtn(page2).click();
  await expect.poll(() => m2.creates.length).toBe(1);
  expect(Object.keys(lastCreate(m2).sections)).not.toContain("billing");
});

test("K442-UI-011 日付：「日付を選ぶ」の欄から小窓を開き「明日」を決めると、小窓が閉じ欄が「MM/DD（曜）」・焦点が欄に戻る。作ると sections の支払期日は明日の YYYY-MM-DD", async ({
  page,
}) => {
  const m = await setup(page);
  const field = page.getByRole("button", { name: "支払期日", exact: true });
  await expect(field).toContainText("日付を選ぶ");
  await field.click();
  const dlg = page.getByRole("dialog");
  await expect(dlg).toBeVisible();
  await dlg.getByRole("button", { name: /^明日/ }).click();
  const tomorrow = addDays(jstNow(0), 1);
  await dlg
    .getByRole("button", { name: `${tomorrow.slice(5, 7)}/${tomorrow.slice(8, 10)} にする`, exact: true })
    .click();
  await expect(dlg).toHaveCount(0);
  await expect(field).toContainText(mmddWeek(tomorrow));
  await expect(field).toBeFocused();
  await fillBase(page);
  await fillRequired(page);
  await createBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(lastCreate(m).sections["pay_date"]).toBe(tomorrow);
});

test("K442-UI-012 日付の小窓をやめる・Esc：欄は前の日付のまま・口は呼ばず・焦点が欄に戻る", async ({ page }) => {
  const m = await setup(page, ALL, { drafts: draftOf({ purpose: "請求する", done: "- 一致", pay_date: jstNow(5) }) });
  const field = page.getByRole("button", { name: "支払期日", exact: true });
  const before = mmddWeek(jstNow(5));
  await expect(field).toContainText(before);
  for (const how of ["やめる", "Esc"] as const) {
    await field.click();
    const dlg = page.getByRole("dialog");
    await expect(dlg).toBeVisible();
    await dlg.getByRole("button", { name: /^明日/ }).click();
    if (how === "やめる") await dlg.getByRole("button", { name: "やめる", exact: true }).click();
    else await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
    await expect(field).toContainText(before);
    await expect(field).toBeFocused();
  }
  expect(m.creates).toHaveLength(0);
});

test("K442-UI-013 必須の印・補足・薄い手がかり：必須の見出しに「必須」・必須の補足は見出しの横・必須でない区画の補足は欄の中の薄い字「例：…」（表と日付には無い）", async ({
  page,
}) => {
  await setup(page);
  const h2 = (name: string) =>
    doc(page)
      .locator("h2")
      .filter({ has: page.locator("span", { hasText: name }) });
  await expect(h2("目的").locator("b")).toHaveText("必須");
  await expect(h2("完了の条件").locator("b")).toHaveText("必須");
  await expect(h2("完了の条件")).toContainText("ここからテスト仕様の案ができる");
  // 必須でない区画：見出しに補足も印も無い
  await expect(h2("前提と制約")).not.toContainText("支払期日・送り方");
  await expect(h2("前提と制約").locator("b")).toHaveCount(0);
  // 欄の中の薄い字（空のときだけ見える・字を入れても属性は残るが見えない）
  const first = listOf(page, "前提と制約").getByRole("textbox").first();
  await expect(first).toHaveAttribute("placeholder", "例：支払期日・送り方・使ってはいけないもの");
  await expect(page.getByRole("textbox", { name: "メモ", exact: true })).toHaveAttribute(
    "placeholder",
    "例：気になること",
  );
  await expect(first).toHaveValue("");
  // 表と日付には薄い字が無い
  const cells = tableOf(page, "請求の内訳").getByRole("textbox");
  for (let i = 0; i < (await cells.count()); i++) expect(await cells.nth(i).getAttribute("placeholder")).toBeNull();
  await expect(page.getByRole("button", { name: "支払期日", exact: true })).not.toHaveAttribute("placeholder", /.+/);
});

test("K442-UI-014 必須が空のまま作る：口は 0 回・必須の目的と完了の条件の欄の直下に「この区画は書かないと作れません」・目的は aria-invalid・チェックリストの入れ物の説明が理由に結ばれる", async ({
  page,
}) => {
  const m = await setup(page);
  await fillBase(page);
  await createBtn(page).click();
  const why = msg("E-VAL-013");
  const errs = doc(page).locator(".k-err").filter({ hasText: why });
  await expect(errs).toHaveCount(2);
  await expect(page.getByRole("textbox", { name: "目的", exact: true })).toHaveAttribute("aria-invalid", "true");
  const eid = await fieldOf(page, "完了の条件").locator(".k-err").getAttribute("id");
  expect(eid).toBeTruthy();
  await expect(listOf(page, "完了の条件")).toHaveAttribute("aria-describedby", eid!);
  expect(m.creates).toHaveLength(0);
  // 必須でない区画には理由が出ない
  await expect(fieldOf(page, "前提と制約").locator(".k-err")).toHaveCount(0);
});

test("K442-UI-015 作る前に：開いた直後は「× 目的」「× 完了の条件」を含み項目はどれも ✓ か × で始まり「△」は無い。書くと「✓ 目的」「✓ 完了の条件」に変わる", async ({
  page,
}) => {
  await setup(page);
  await expect(checksOf(page).filter({ hasText: "× 目的" })).toHaveCount(1);
  await expect(checksOf(page).filter({ hasText: "× 完了の条件" })).toHaveCount(1);
  const texts = (await checksOf(page).allInnerTexts()).map((t) => t.trim());
  expect(texts.length).toBeGreaterThan(0);
  for (const t of texts) expect(t, t).toMatch(/^[✓×] /);
  expect(texts.join("\n")).not.toContain("△");
  await fillRequired(page);
  await expect(checksOf(page).filter({ hasText: "✓ 目的" })).toHaveCount(1);
  await expect(checksOf(page).filter({ hasText: "✓ 完了の条件" })).toHaveCount(1);
  expect((await checksOf(page).allInnerTexts()).join("\n")).not.toContain("△");
});

test("K442-UI-016 空の行だけの区画は書いていないのと同じ：必須の完了の条件が空白だけの済みの行なら作る前には ×・作ると理由が出て口は 0 回。必須でない箇条書きの空の行は送られない", async ({
  page,
}) => {
  const m = await setup(page);
  await page.getByRole("textbox", { name: "目的", exact: true }).fill("セイコー様に請求する");
  const list = listOf(page, "完了の条件");
  await list.getByRole("textbox", { name: "1 件目", exact: true }).fill("   ");
  await list.getByRole("checkbox", { name: "1 件目を済みにする", exact: true }).check();
  await expect(checksOf(page).filter({ hasText: "× 完了の条件" })).toHaveCount(1);
  await fillBase(page);
  await createBtn(page).click();
  await expect(fieldOf(page, "完了の条件").locator(".k-err")).toHaveText(msg("E-VAL-013"));
  expect(m.creates).toHaveLength(0);
  // 直して作ると、空の箇条書きは送られない
  await list.getByRole("textbox", { name: "1 件目", exact: true }).fill("金額が一致している");
  await listOf(page, "前提と制約").getByRole("textbox").first().fill("  ");
  await createBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  expect(Object.keys(lastCreate(m).sections)).not.toContain("constraints");
});

test("K442-UI-017 テスト仕様の区画は出さない：種別に「テスト仕様と確認の結果」（表・鍵 tests）があっても作る面にその名前の欄は 0・「テスト仕様」の枠は押せない 2 つのボタンだけで押しても口を呼ばない", async ({
  page,
}) => {
  const m = await setup(page);
  await expect(page.getByRole("table", { name: "テスト仕様と確認の結果" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "テスト仕様と確認の結果" })).toHaveCount(0);
  await expect(doc(page).locator("h2", { hasText: "テスト仕様と確認の結果" })).toHaveCount(0);
  const box = page.getByRole("region", { name: "テスト仕様" });
  await expect(box.getByRole("heading", { name: "テスト仕様" })).toBeVisible();
  const before = m.draftSaves.length;
  for (const n of ["＋ 項目を足す", "抜けを点検する"]) {
    const b = box.getByRole("button", { name: n, exact: true });
    await expect(b, n).toHaveAttribute("aria-disabled", "true");
    await b.click({ force: true });
  }
  expect(m.creates).toHaveLength(0);
  expect(m.draftSaves.length).toBe(before);
});

test("K442-UI-018 書きかけの戻し：下書きの実施事項「- [x] 見積を確かめる\\n- 請求書を作る」は 2 行で 1 件目が済み・前提と制約「書いた」（「- 」の無い行）は 1 行。そのまま作ると文字は変わらず送られる", async ({
  page,
}) => {
  const m = await setup(page, ALL, {
    drafts: draftOf({
      purpose: "請求する",
      done: "- 一致している",
      todo: "- [x] 見積を確かめる\n- 請求書を作る",
      constraints: "書いた",
    }),
  });
  const todo = listOf(page, "実施事項");
  await expect(todo.getByRole("textbox")).toHaveCount(2);
  await expect(todo.getByRole("textbox", { name: "1 件目", exact: true })).toHaveValue("見積を確かめる");
  await expect(todo.getByRole("checkbox", { name: "1 件目を済みにする", exact: true })).toBeChecked();
  await expect(todo.getByRole("checkbox", { name: "2 件目を済みにする", exact: true })).not.toBeChecked();
  const cons = listOf(page, "前提と制約").getByRole("textbox");
  await expect(cons).toHaveCount(1);
  await expect(cons.first()).toHaveValue("書いた");
  await createBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  const s = lastCreate(m).sections;
  // 打たない限り文字は変わらない（開いただけで「- 」に直さない・読んだままで送る）
  expect(s["todo"]).toBe("- [x] 見積を確かめる\n- 請求書を作る");
  expect(s["constraints"]).toBe("書いた");
});

test("K442-UI-019 書きかけの保存：箇条書きの 1 行目を書くと下書きの口に sections.constraints が「- 支払は月末締め」の文字で届く", async ({
  page,
}) => {
  const m = await setup(page);
  await listOf(page, "前提と制約").getByRole("textbox").first().fill("支払は月末締め");
  await expect
    .poll(() => (m.draftSaves.at(-1)?.["body"] as { sections?: Record<string, string> } | undefined)?.sections)
    .toMatchObject({ constraints: "- 支払は月末締め" });
});

/** 作る口（POST /api/v1/tickets）だけを差し替える。ほかは mockCreate の答え */
async function routeCreate(page: Page, h: (route: Route) => Promise<void> | void): Promise<void> {
  await page.route(/\/api\/v1\/tickets$/, async (route) => {
    if (route.request().method() === "POST") return h(route);
    return route.fallback();
  });
}

async function fillAll(page: Page): Promise<void> {
  await fillBase(page);
  await fillRequired(page);
}

test("K442-UI-020 作る口が 500：箱の下の alert に「作れませんでした」と続き・書いた字は残り作るは押せる。通るようにして押し直すと 1 回で作れて、読み直した詳細に作った題名が出る", async ({
  page,
}) => {
  const m = await setup(page);
  let fail = true;
  await routeCreate(page, (route) =>
    fail
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ error: "internal", code: null }),
        })
      : route.fallback(),
  );
  await fillAll(page);
  await createBtn(page).click();
  const note = page.getByRole("alert").filter({ hasText: failTitle() });
  await expect(note).toBeVisible();
  await expect(note).toContainText(failRest());
  await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue("請求書を送る");
  await expect(page.getByRole("textbox", { name: "目的", exact: true })).toHaveValue("セイコー様に請求する");
  await expect(createBtn(page)).toBeEnabled();
  expect(m.creates).toHaveLength(0);
  fail = false;
  await createBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
  await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]+$/);
  expect(page.url()).toContain(NEW_ID);
  await expect(page.getByRole("heading", { level: 1, name: "作った" })).toBeVisible();
});

test("K442-UI-021 網が切れた（作る口の呼びが fetch で落ちる）：K442-UI-020 と同じ知らせ・画面の未処理の例外は 0・書いたものは残り押し直せる", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const m = await setup(page);
  let cut = true;
  await routeCreate(page, (route) => (cut ? route.abort("failed") : route.fallback()));
  await fillAll(page);
  await createBtn(page).click();
  const note = page.getByRole("alert").filter({ hasText: failTitle() });
  await expect(note).toBeVisible();
  await expect(note).toContainText(failRest());
  await expect(page.getByRole("textbox", { name: "目的", exact: true })).toHaveValue("セイコー様に請求する");
  await expect(createBtn(page)).toBeEnabled();
  expect(errors, errors.join("\n")).toEqual([]);
  cut = false;
  await createBtn(page).click();
  await expect.poll(() => m.creates.length).toBe(1);
});

test("K442-UI-022 二度押し：答えを止めた間に作るを押し、題名の欄で Enter も押しても、作る口は 1 回だけ。答えを返すと詳細へ移る", async ({
  page,
}) => {
  const m = await setup(page);
  const g = gate();
  let posts = 0;
  await routeCreate(page, async (route) => {
    posts += 1;
    await g.wait;
    return route.fallback();
  });
  await fillAll(page);
  await createBtn(page).click();
  await expect.poll(() => posts).toBe(1);
  await page.getByRole("textbox", { name: "題名", exact: true }).press("Enter");
  expect(posts).toBe(1);
  g.open();
  await expect.poll(() => m.creates.length).toBe(1);
  await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]+$/);
  expect(posts).toBe(1);
});

test("K442-UI-023 口が必須の区画の欠けを返した（409・E-VAL-013・欄なし）：画面が code で決めて必須の区画（目的・完了の条件）の欄の下にその文が出て、書いた字は残る", async ({
  page,
}) => {
  await setup(page);
  await routeCreate(page, (route) =>
    route.fulfill({
      status: 409,
      contentType: "application/json",
      body: JSON.stringify({ error: "conflict", code: "E-VAL-013", message: msg("E-VAL-013") }),
    }),
  );
  await fillAll(page);
  await createBtn(page).click();
  await expect(fieldOf(page, "前提と制約")).toBeVisible();
  // 口は欄を教えない（409・欄なし）。画面は code から、種別の必須の区画（目的・完了の条件）の下に出す
  const under = page.locator(".k-field").filter({ has: page.getByRole("textbox", { name: "目的", exact: true }) });
  await expect(under.locator(".k-err")).toHaveText(msg("E-VAL-013"));
  await expect(fieldOf(page, "完了の条件").locator(".k-err")).toHaveText(msg("E-VAL-013"));
  await expect(fieldOf(page, "前提と制約").locator(".k-err"), "必須でない区画には出ない").toHaveCount(0);
  await expect(page.locator('[data-state="error"]'), "欄の下に出すので画面全体の赤い箱は出ない").toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "目的", exact: true })).toHaveValue("セイコー様に請求する");
});

test("K442-UI-024 幅 375・768・1440：5 つの形が全部出ている作る面と日付の小窓を開いた状態で横溢れ 0・小窓の右端が画面の中", async ({
  page,
}) => {
  for (const w of [375, 768, 1440]) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await setup(page, ALL, { drafts: draftOf({ purpose: "請求する", done: "- 一致", billing: TABLE3 }) }, w);
    await expect(tableOf(page, "請求の内訳")).toBeVisible();
    expect(await overflowX(page), `幅 ${w}・作る面`).toBe(0);
    await page.getByRole("button", { name: "支払期日", exact: true }).click();
    const dlg = page.getByRole("dialog");
    await expect(dlg).toBeVisible();
    expect(await overflowX(page), `幅 ${w}・小窓`).toBe(0);
    const box = (await dlg.boundingBox())!;
    expect(box.x, `幅 ${w}`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `幅 ${w}`).toBeLessThanOrEqual(w);
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
  }
});

test("K442-UI-026 選べなくなった選び先（作る口が 404・E-PAGE-001・欄なし・field も details も無い）：作る面は答えの code で正本 E-PAGE-001 の文を 1 つの赤い箱（data-state=error・data-code=E-PAGE-001）に出す・どの欄の下にも理由は出ない・書いた字は残り押し直せる", async ({
  page,
}) => {
  const m = await setup(page);
  await routeCreate(page, (route) =>
    route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: "not_found", code: "E-PAGE-001", message: msg("E-PAGE-001") }),
    }),
  );
  await fillAll(page);
  await createBtn(page).click();
  const note = page.locator('[data-state="error"][data-code="E-PAGE-001"]');
  await expect(note).toBeVisible();
  await expect(note).toContainText(msg("E-PAGE-001").split("。")[0]!);
  await expect(page.locator(".k-err")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "目的", exact: true })).toHaveValue("セイコー様に請求する");
  await expect(createBtn(page)).toBeEnabled();
  expect(m.creates).toHaveLength(0);
});

// ---------------------------------------------------------------- モックとの突き合わせ（共通の道具 matchMock）
const BOX = ["width", "height", "background-color", "border-top-color", "border-top-left-radius"];
const CTRL = ["width", "height", "font-size", "color", "background-color", "border-top-color", "texts"];
const PAIRS: FidelityPair[] = [
  ["field", ".k-create-doc textarea.k-input", [...CTRL.filter((p) => p !== "texts"), "min-height"]],
  ["row", ".k-create-doc .k-f4-in-row", ["height", "gap", "texts"]],
  ["check", ".k-create-doc .k-f4-in-check", ["width", "height"]],
  ["table", ".k-create-doc .k-f4-in-table", [...BOX, "texts"]],
  ["date", ".k-create-doc .k-f4-in-date", [...CTRL]],
  ["add", ".k-create-doc .k-f4-in-add", ["font-size", "color", "texts"]],
  ["reason", ".k-create-doc .k-err", ["font-size", "color", "texts"]],
  ["checks", ".k-create-checks li", ["font-size", "color", "texts"]],
  ["notice", '[role="alert"] .k-callout-title', ["font-size", "font-weight", "color", "texts"]],
].map(([role, sel, props]) => ({
  name: String(role),
  role: String(role),
  canvas: String(sel),
  app: String(sel),
  props: props as string[],
}));

/** モック（render-create.tsx の BUILDERS）の区画の並び：目的・完了の条件・前提と制約・実施事項・参照するもの・未決事項。表と日付は f4-create-table だけ（請求の内訳・支払期日が実施事項の前） */
const MOCK_KINDS: SecDef[] = [
  sec("purpose", "目的", "required", "text"),
  sec("done", "完了の条件", "required", "text", "テスト仕様の元になる"),
  sec("constraints", "前提と制約", "show", "text", "支払期日・送り方・使ってはいけないもの"),
  sec("todo", "実施事項", "show", "checklist"),
  sec("refs", "参照するもの", "show", "bullets", "# でチケット、ナレッジのページ名、添付を置く"),
  sec("risks", "未決事項と質問・リスクと懸念", "show", "text", "「/注意」で注意の枠、「/質問」で質問の枠"),
];
const TABLE_KINDS: SecDef[] = [
  ...MOCK_KINDS.slice(0, 3),
  sec("billing", "請求の内訳", "show", "table"),
  sec("pay_date", "支払期日", "show", "date"),
  ...MOCK_KINDS.slice(3),
];
const GOAL = "セイコー様に 12 月分の保守費を請求し、12/31 までに入金してもらう。";
const DONE3 =
  "金額が見積 EG-097 の月額と一致している\nインボイスの必須記載事項を満たしている\nPDF が経理部 山田様 に送られている（CC 鈴木様）";
const TODO3 = "- 見積の月額を確かめる\n- 請求書 PDF を作る\n- メールで送る";
const BASE_SECTIONS = { purpose: GOAL, done: DONE3 };
const BILL = "| 項目 | 数量 | 単価 |\n| 月額保守費（12 月分） | 1 | 80,000 |\n| 追加対応（10 月分） | 2 | 15,000 |";

interface StateDrive {
  sections: Record<string, string>;
  /** 区画の種別（モックの区画の並びに合わせる） */
  kinds: SecDef[];
  act?: (p: Page) => Promise<void>;
  post500?: boolean;
}
// 状態ごとに、区画の並びと書きかけをモック（render-create.tsx）と同じにする：役ごとの「当たった数」が両側で同じになる
const STATES: Record<string, StateDrive> = {
  "f4-create-text": {
    kinds: MOCK_KINDS,
    sections: {
      ...BASE_SECTIONS,
      constraints: "支払期日は月末締め翌月末。請求書は PDF で、経理部の山田様宛に送る。",
      todo: TODO3,
      refs: "- EG-097 保守契約の見積\n- ナレッジ「請求のルール」",
    },
  },
  "f4-create-checklist": {
    kinds: MOCK_KINDS,
    sections: {
      ...BASE_SECTIONS,
      todo: "- [x] 見積の月額を確かめる\n- 請求書 PDF を作る\n- メールで送る\n- 支払期日をメールに書く",
    },
  },
  "f4-create-table": {
    kinds: TABLE_KINDS,
    sections: { ...BASE_SECTIONS, billing: BILL, pay_date: "2026-12-31", todo: TODO3 },
  },
  "f4-create-missing": {
    // 必須の 2 区画（目的・完了の条件）だけ空。実施事項 3 件は書きかけ
    kinds: MOCK_KINDS,
    sections: { todo: TODO3 },
    act: async (p) => {
      await createBtn(p).click();
      await expect(p.locator(".k-create-doc .k-err").first()).toBeVisible();
    },
  },
  "f4-create-error": {
    kinds: MOCK_KINDS,
    sections: { ...BASE_SECTIONS, todo: TODO3 },
    post500: true,
    act: async (p) => {
      await createBtn(p).click();
      await expect(p.getByRole("alert").filter({ hasText: failTitle() })).toBeVisible();
    },
  },
};

for (const [id, c] of Object.entries(STATES)) {
  for (const w of MATCH_WIDTHS) {
    test(`K442-UI-025 ${id} 幅 ${w}：区画の欄・行・チェック・表・日付の欄・理由・作る前にの並び・失敗の知らせの値がモックと同じ`, async ({
      browser,
    }) => {
      const { rows, bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await mockCreate(page, { drafts: draftOf(c.sections) });
          await withKinds(page, c.kinds);
          if (c.post500)
            await routeCreate(page, (route) =>
              route.fulfill({
                status: 500,
                contentType: "application/json",
                body: JSON.stringify({ error: "internal", code: null }),
              }),
            );
          await openCreate(page, w);
          await loaded(page);
          await expect(page.getByRole("textbox", { name: "題名", exact: true })).toHaveValue(
            "セイコー様へ 12月分の請求書を送る",
          );
          if (c.act) await c.act(page);
        },
        { pairs: PAIRS, base: "/dev/mock/f4", blur: true },
      );
      expect(rows.length, "比べた役がある").toBeGreaterThan(0);
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}
