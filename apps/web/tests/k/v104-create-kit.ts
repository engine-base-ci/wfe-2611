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
/** 下絵の種別（SAMPLE_KINDS）と同じ名前・並び・色の鍵（タスク・課題・QA・会議） */
export const KINDS4 = [
  { ...KINDS[0]!, color_key: "teal" },
  { ...KINDS[1]!, color_key: "orange" },
  { id: QA, name: "QA", sections: [], body_template: null, color_key: "red" },
  { id: MEETING, name: "会議", sections: [], body_template: null, color_key: "violet" },
];
export { ISSUE, SCOPE, TASK };

/** 本物の既定の状態のマスタ 7 つ（0071_tickets.sql の初めの段の並び：未着手・作業中・保留・確認中・承認待ち・実行中・完了。完了は並べ替えで最後に固定）。
 *  下絵の作る面の状態（置き場の data.ts の CREATE_STAGE_OPTIONS・K-1442 が替える）も同じ 7 つ。答えの形は listTicketStages（K-705：id・key・name・color_key・position・lock）。
 *  作るときに選べるのは 未着手・作業中 だけ（仕組みの段 lock system・完了 lock end・保留 key hold は選べない・D-128.198・K-1488） */
export const STAGES = [
  {
    id: "55555555-0000-4000-8000-000000000001",
    key: "todo",
    name: "未着手",
    color_key: "gray",
    position: 0,
    lock: "start",
  },
  {
    id: "55555555-0000-4000-8000-000000000002",
    key: "doing",
    name: "作業中",
    color_key: "indigo",
    position: 1,
    lock: null,
  },
  {
    id: "55555555-0000-4000-8000-000000000003",
    key: "hold",
    name: "保留",
    color_key: "brown",
    position: 2,
    lock: null,
  },
  {
    id: "55555555-0000-4000-8000-000000000004",
    key: "checking",
    name: "確認中",
    color_key: "violet",
    position: 3,
    lock: "system",
  },
  {
    id: "55555555-0000-4000-8000-000000000005",
    key: "awaiting_approval",
    name: "承認待ち",
    color_key: "orange",
    position: 4,
    lock: "system",
  },
  {
    id: "55555555-0000-4000-8000-000000000006",
    key: "running",
    name: "実行中",
    color_key: "blue",
    position: 5,
    lock: "system",
  },
  {
    id: "55555555-0000-4000-8000-000000000007",
    key: "done",
    name: "完了",
    color_key: "green",
    position: 6,
    lock: "end",
  },
] as const;
/** 下絵の MILESTONES と同じ名前と期日の節目（listTicketMilestones の答えの形・CS-H の K-1490：id・name・due_on・description・position・ticket_count） */
export const MILESTONES = [
  {
    id: "66666666-0000-4000-8000-000000000001",
    name: "12 月の締め",
    due_on: "2026-12-25",
    color_key: "indigo",
    description: null,
    position: 0,
    ticket_count: 0,
  },
  {
    id: "66666666-0000-4000-8000-000000000002",
    name: "保守契約の更新",
    due_on: "2027-01-15",
    color_key: "indigo",
    description: null,
    position: 1,
    ticket_count: 0,
  },
  {
    id: "66666666-0000-4000-8000-000000000003",
    name: "新年度の準備",
    due_on: "2027-03-31",
    color_key: "indigo",
    description: null,
    position: 2,
    ticket_count: 0,
  },
] as const;

const json = (route: Route, data: unknown, meta: Record<string, unknown> = {}) =>
  route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ data, meta }) });

/** mockCreate の後ろから、グループ 2 つ・種別 4 つ・人 7 人を下絵の名前で差し替える。groups を 1 にするとグループは営業だけ */
export async function useV104Choices(
  page: Page,
  groups: 1 | 2 = 2,
  milestones: readonly (typeof MILESTONES)[number][] = MILESTONES,
): Promise<void> {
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
  await page.route(/\/api\/v1\/ticket_stages(\?|$)/, (r) => json(r, STAGES, { limit: 50 }));
  await page.route(/\/api\/v1\/ticket_milestones(\?|$)/, (r) => json(r, milestones, { limit: 200 }));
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
  milestones: readonly (typeof MILESTONES)[number][] = MILESTONES,
): Promise<CreateMock> {
  const m = await mockCreate(page, o);
  await useV104Choices(page, groups, milestones);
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
const TEXT = ["font-size", "font-weight", "color", "line-height"];
/** 作る面の選ぶ欄・日付の欄の役（下絵と本番は作る面の上の段の並びが違う：本番は親・つながり・ファイルを置く所を持つので、位置 x・y は比べない） */
export const CREATE_PAIRS: FidelityPair[] = [
  // 項目名・欄の引き金そのものは比べない（CS-E の K-1460 が作る面の属性の並びを替えると当て所が替わる・K-1460 の申し送り）
  // 顔は欄ごとに比べる（グループは種別の段 .k-f4d-kind-row の中・節目を除く全部の顔 .k-face〔グループ・人〕・人は丸を持つ顔・種別・状態・優先度は色のタグ .k-color-tag・K-1623）。
  //   節目の顔（旗の印 lucide-flag を持つ顔）は MILESTONE_PAIRS で別に比べる（下絵は節目を選んだ形で開くので、節目を選ぶ drive の葉 K-1442 だけが足す）
  // グループの顔：下絵は種別の段 .k-f4d-kind-row の中・本番は K-1460 の属性の並び（data-prop group・kind の行）の中
  {
    name: "kselect-face",
    role: "kselect-face",
    canvas: ".k-f4d-kind-row .k-kselect-trigger .k-face",
    app: 'section.k-props .k-prop-row:is([data-prop="group"], [data-prop="kind"]) .k-kselect-trigger .k-face',
    props: ["height", "font-size", "color", "background-color"],
  },
  // 下絵はグループ・種別が題名の上の種別の段、本番（K-1460）は属性の並びの 状態→担当者→優先度→種別→…→グループ の順で、字の一覧の並びが替わる。
  //   グループの顔は上の kselect-face が比べるので、ここは両側ともグループの顔を除いた並び（担当者）を比べる。優先度の顔は色のタグなので kselect-chip-priority が比べる
  {
    name: "kselect-faces",
    role: "kselect-faces",
    canvas: ".k-f4d-page .k-kselect-trigger .k-face:not(:has(.lucide-flag)):not(.k-f4d-kind-row *)",
    app: '.k-f4d-page .k-kselect-trigger .k-face:not(:has(.lucide-flag)):not(.k-prop-row[data-prop="group"] *)',
    props: ["height", "font-size", "texts"],
  },
  pair("kselect-person", ".k-f4d-page .k-kselect-trigger .k-face:has(.k-person-avatar)", [
    "height",
    "font-size",
    "color",
    "texts",
  ]),
  // 色の札は欄ごとに比べる（最初の 1 つの値を比べるので、並びが違うと種別の札と状態の札を比べてしまう・K-1460 の並び）。
  //   種別：下絵は種別の段の中・本番は data-prop="kind" の行。状態：下絵は種別の段の外・本番は data-prop="stage" の行
  {
    name: "kselect-chip-kind",
    role: "kselect-chip-kind",
    canvas: ".k-f4d-kind-row .k-kselect-trigger .k-color-tag",
    app: 'section.k-props .k-prop-row[data-prop="kind"] .k-kselect-trigger .k-color-tag',
    props: ["height", "font-size", "color", "background-color", "texts"],
  },
  {
    name: "kselect-chip-stage",
    role: "kselect-chip-stage",
    canvas: '.k-f4d-page .k-kselect:has(input[name="stage"]) .k-kselect-trigger .k-color-tag',
    app: 'section.k-props .k-prop-row[data-prop="stage"] .k-kselect-trigger .k-color-tag',
    props: ["height", "font-size", "color", "background-color", "texts"],
  },
  {
    name: "kselect-chip-priority",
    role: "kselect-chip-priority",
    canvas: '.k-f4d-page .k-kselect:has(input[name="priority"]) .k-kselect-trigger .k-color-tag',
    app: 'section.k-props .k-prop-row[data-prop="priority"] .k-kselect-trigger .k-color-tag',
    props: ["height", "font-size", "color", "background-color", "texts"],
  },
  // 誤りの字も欄ごとに比べる（並びが下絵 グループ→種別→担当者・本番 担当者→種別→グループ と違う）。下絵の種別の段は 1 つ目がグループ・2 つ目が種別
  {
    name: "kselect-err-group",
    role: "kselect-err-group",
    canvas: ".k-f4d-kind-row > .k-f4d-kind:nth-child(1) .k-kselect[data-invalid] .k-err",
    app: 'section.k-props .k-prop-row[data-prop="group"] .k-kselect[data-invalid] .k-err',
    props: [...TEXT, "texts"],
  },
  {
    name: "kselect-err-kind",
    role: "kselect-err-kind",
    canvas: ".k-f4d-kind-row > .k-f4d-kind:nth-child(2) .k-kselect[data-invalid] .k-err",
    app: 'section.k-props .k-prop-row[data-prop="kind"] .k-kselect[data-invalid] .k-err',
    props: [...TEXT, "texts"],
  },
  {
    name: "kselect-err-assignee",
    role: "kselect-err-assignee",
    canvas: ".k-f4d-page .k-kselect[data-invalid]:not(.k-f4d-kind-row *) .k-err",
    app: 'section.k-props .k-prop-row[data-prop="assignee"] .k-kselect[data-invalid] .k-err',
    props: [...TEXT, "texts"],
  },
  pair("kselect-err-trigger", ".k-f4d-page .k-kselect[data-invalid] .k-kselect-trigger", ["border-top-color"]),
  pair("popup", ".k-kselect-popup", ["background-color", "border-top-left-radius"]),
  pair("item", ".k-kselect-popup .k-kselect-item", ["height", "font-size", "color", "texts"]),
  pair("item-chip", ".k-kselect-popup .k-kselect-item .k-color-tag", ["height", "color", "background-color", "texts"]),
  pair("item-selected", ".k-kselect-popup .k-kselect-item[data-selected]", ["background-color", "texts"]),
  pair("search", ".k-kselect-popup .k-kselect-search", ["height", "background-color"]),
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
/** 節目の欄の顔（旗の印と期日・K-1442 が節目を選んだ形で突き合わせるときに CREATE_PAIRS に足す） */
export const MILESTONE_PAIRS: FidelityPair[] = [
  pair("kselect-milestone", ".k-f4d-page .k-kselect-trigger .k-face:has(.lucide-flag)", [
    "height",
    "font-size",
    "color",
    "texts",
  ]),
];
