// v1.0.4 の作る面の選ぶ欄（K-1442）と日付の欄（K-1443）の試験の道具。正の絵は /dev/mock/v104-controls/create*（下絵の data.ts と同じ字）。
//   作る面の口は create-mock.ts の mockCreate で網の手前で差し替え、その後ろから グループ 2 つ（営業 EG・受託開発 JD）・種別 4 つ・人 7 人を
//   下絵と同じ名前で差し替える（後から足した route が先に当たる）。下絵と本番で同じ字が並ぶので、開いた一覧の字まで突き合わせられる。
//   固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Locator, type Page, type Route } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import {
  BOSS,
  ISSUE,
  KINDS,
  MATE,
  ME,
  SCOPE,
  TASK,
  WS,
  loaded,
  mockCreate,
  openCreate,
  type CreateMock,
} from "./create-mock";
import { shellData } from "./shell-answer";

export const SCOPE_JD = "22222222-0000-4000-8000-000000000002";
export const QA = "44444444-0000-4000-8000-000000000003";
export const MEETING = "44444444-0000-4000-8000-000000000004";
/** 下絵の PEOPLE と同じ名前（並びも同じ）。本人は ME（「自分」） */
export const PEOPLE = [
  { id: ME, display_name: "高本 聖斗" },
  { id: MATE, display_name: "佐藤 美咲" },
  { id: BOSS, display_name: "鈴木 一郎" },
  { id: "11111111-0000-4000-8000-000000000004", display_name: "山田 花子" },
  { id: "11111111-0000-4000-8000-000000000005", display_name: "田中 健" },
  { id: "11111111-0000-4000-8000-000000000006", display_name: "伊藤 亮" },
  { id: "11111111-0000-4000-8000-000000000007", display_name: "渡辺 さくら" },
] as const;
/** 下絵の KIND_NAMES と同じ名前と並び（タスク・課題・QA・会議） */
export const KINDS4 = [
  KINDS[0]!,
  KINDS[1]!,
  { id: QA, name: "QA", sections: [], body_template: null },
  { id: MEETING, name: "会議", sections: [], body_template: null },
];
export { ISSUE, SCOPE, TASK };

const json = (route: Route, data: unknown, meta: Record<string, unknown> = {}) =>
  route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data, meta }) });

/** mockCreate の後ろから、グループ 2 つ・種別 4 つ・人 7 人を下絵の名前で差し替える。groups を 1 にするとグループは営業だけ */
export async function useV104Choices(page: Page, groups: 1 | 2 = 2): Promise<void> {
  const g = [
    { id: SCOPE, name: "営業", ticket_prefix: "EG", writable: true, open_count: 0 },
    { id: SCOPE_JD, name: "受託開発", ticket_prefix: "JD", writable: true, open_count: 0 },
  ].slice(0, groups);
  await page.route(/\/api\/v1\/shell$/, (r) => json(r, shellData({ groups: g })));
  await page.route(/\/api\/v1\/scopes(\?|$)/, (r) =>
    json(
      r,
      g.map((s) => ({ id: s.id, name: s.name, tenant_id: WS, ticket_prefix: s.ticket_prefix })),
      { limit: 200, writable: g.map((s) => s.id) },
    ),
  );
  await page.route(/\/api\/v1\/ticket_kinds(\?|$)/, (r) =>
    json(
      r,
      KINDS4.map((k) => ({ ...k, fields: [] })),
      { limit: 50 },
    ),
  );
  await page.route(/\/api\/v1\/members(\?|$)/, (r) =>
    json(
      r,
      PEOPLE.map((p) => ({ ...p, kind_id: "human", deleted_at: null, suspended_at: null })),
      { limit: 200 },
    ),
  );
}

/** 作る面を下絵の選択肢で開き、読み終える（種別にタスクが入る） */
export async function openV104Create(
  page: Page,
  width = 1440,
  o: Partial<CreateMock> = {},
  groups: 1 | 2 = 2,
): Promise<CreateMock> {
  const m = await mockCreate(page, o);
  await useV104Choices(page, groups);
  await openCreate(page, width);
  await loaded(page);
  return m;
}

/** 作る面の選ぶ欄（KSelect の引き金・名前は項目名） */
export const pick = (page: Page, name: string): Locator =>
  page.locator("#k-create-form").getByRole("combobox", { name, exact: true });
/** 作る面の日付の欄（DateField の引き金・名前は「<項目名> <日付か「日付を選ぶ」>」） */
export const dateBox = (page: Page, name: string): Locator =>
  page
    .locator("#k-create-form .k-datefield")
    .filter({ has: page.locator(`#${name}-label`) })
    .locator(".k-datefield-trigger");
export const datePop = (page: Page): Locator => page.locator(".k-datefield-pop");

/** 日付の欄を開き、読み上げの名前（例「12月4日（金）」）の日を押す。月は「次の月」で送る（24 か月まで） */
export async function pickDay(page: Page, name: string, ymd: string): Promise<void> {
  await dateBox(page, name).click();
  const pop = datePop(page);
  await expect(pop).toBeVisible();
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  const month = pop.locator(".k-datefield-month [aria-live]");
  for (let i = 0; i < 24 && (await month.textContent()) !== `${y}年 ${m}月`; i += 1)
    await pop.getByRole("button", { name: "次の月", exact: true }).click();
  await expect(month).toHaveText(`${y}年 ${m}月`);
  const week = "日月火水木金土"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  await pop.getByRole("button", { name: `${m}月${d}日（${week}）`, exact: true }).click();
  await expect(pop).toBeHidden();
}

const pair = (name: string, sel: string, props: string[]): FidelityPair => ({
  name,
  role: name,
  canvas: sel,
  app: sel,
  props,
});
const FIELD = ["height", "font-size", "color", "background-color", "border-top-color", "border-top-left-radius"];
const TEXT = ["font-size", "font-weight", "color", "line-height"];
/** 作る面の選ぶ欄・日付の欄の役（下絵と本番は作る面の上の段の並びが違う：本番は親・つながり・ファイルを置く所を持つので、位置 x・y は比べない） */
export const CREATE_PAIRS: FidelityPair[] = [
  pair("kselect-label", ".k-f4d-page .k-kselect .k-label", TEXT),
  pair("kselect-trigger", ".k-f4d-page .k-kselect-trigger", FIELD),
  // 顔は欄ごとに分けて比べる。節目は下絵が「12 月の締め」を選んだ形・本番はまだ押せない欄（値なし）で数が違うので、節目の顔は比べない
  //   （グループは種別の段 .k-f4d-kind-row の中だけ・人は丸を持つ顔だけ・種別と状態は色の札 .k-chip）
  pair("kselect-face", ".k-f4d-kind-row .k-kselect-trigger .k-face", [
    "height",
    "font-size",
    "color",
    "background-color",
  ]),
  pair("kselect-person", ".k-f4d-page .k-kselect-trigger .k-face:has(.k-person-avatar)", [
    "height",
    "font-size",
    "color",
    "texts",
  ]),
  pair("kselect-chip", ".k-f4d-page .k-kselect-trigger .k-chip", [
    "height",
    "font-size",
    "color",
    "background-color",
    "texts",
  ]),
  pair("kselect-err", ".k-f4d-page .k-kselect[data-invalid] .k-err", [...TEXT, "texts"]),
  pair("kselect-err-trigger", ".k-f4d-page .k-kselect[data-invalid] .k-kselect-trigger", [
    "border-top-color",
    "background-color",
  ]),
  pair("popup", ".k-kselect-popup", ["background-color", "border-top-left-radius"]),
  pair("item", ".k-kselect-popup .k-kselect-item", ["height", "font-size", "color", "texts"]),
  pair("item-chip", ".k-kselect-popup .k-kselect-item .k-chip", ["height", "color", "background-color", "texts"]),
  pair("item-selected", ".k-kselect-popup .k-kselect-item[data-selected]", ["background-color", "texts"]),
  pair("search", ".k-kselect-popup .k-kselect-search", ["height", "background-color"]),
  pair("datefield-trigger", ".k-f4d-page .k-datefield-trigger", FIELD),
  pair("datefield-err", ".k-f4d-page .k-datefield[data-invalid] .k-err", [...TEXT, "texts"]),
  pair("datefield-pop", ".k-datefield-pop", ["width", "background-color", "border-top-left-radius"]),
  pair("datefield-head", ".k-datefield-head", ["texts"]),
  pair("datefield-q", ".k-datefield-q", ["height", "font-size", "texts"]),
  pair("datefield-day", ".k-datefield-day", ["width", "height", "font-size"]),
  pair("datefield-pressed", '.k-datefield-day[aria-pressed="true"] .k-datefield-dot', [
    "background-color",
    "color",
    "texts",
  ]),
  pair("datefield-range", ".k-datefield-day[data-range]", ["texts"]),
  pair("datefield-month", ".k-datefield-month [aria-live]", ["texts"]),
  pair("datefield-foot", ".k-datefield-foot", ["texts"]),
];
