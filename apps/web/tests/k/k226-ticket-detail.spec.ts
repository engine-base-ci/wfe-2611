// K-226「チケットの詳細の本文をキャンバス（TicketDetail）に合わせる」の画面の試験（実 Chrome）。K-571（2026-11-21 の作り直し）で、区画の並び・本文の道具の帯・本文の目次・分類の区に合わせた行
//   （UI-009〜012・017）と、キャンバスとの突き合わせ（UI-027・028）を外し、題の行・パネルのタブと区・担当と日付と関連の行を新しい形に替えた。本文・結果の場所・項目の並びは k571-detail-body.spec.ts が下絵 v2 と持つ。
//   正のモック：04_design/canvas/TicketDetail.dc.html。口は網の手前で差し替える（前からの土台 tests/features/F5/approve-complete.harness.ts）。
//   画面の形（実装の役が作る）：
//     .k-detail の中に 左の列 section.k-nsplit-main と 右のパネル aside[aria-label="チケットのパネル"]（幅 380・タブはやり取りと AI だけ）
//     左の列の中：article.k-nticket（上の行 .k-ntop・題名 h1#ticket-title・属性の並び section.k-props・帯・本文・確認項目・結果の場所・
//       ゲストに見せる・実行の記録）と section[aria-label="子チケット・つながり"]（K-1454・v1.0.4 の R15）
//   キャンバスに在ってまだ使えない物は出し、グレーで押せない（D-145.9）。本当の値が無い字は空（嘘の値を書かない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  TICKET,
  mockApi,
  openTicket,
  pending,
  ticketOf,
  withBand,
  type Band,
} from "../features/F5/approve-complete.harness";
import {
  DETAIL_INERT,
  DETAIL_LATER,
  isMayAppear,
  LINE,
  RED_TEXT,
  ROOT,
  WHITE,
  WIDTHS,
  box,
  countWrites,
  cssOf,
  detailRows,
  expectInert,
  firstCharLeft,
  leftOf,
  overflowX,
} from "./detail-kit";
import { controlsOf } from "../_lib/row";
import { shellData } from "./shell-answer";
import { expectArrived } from "../_lib/arrive";

const SCOPE = "22222222-0000-4000-8000-000000000001";
const jst = (days = 0) => new Date(Date.now() + 9 * 3600_000 + days * 86400_000).toISOString().slice(0, 10);
/** 日本時間の日付 YYYY-MM-DD → 「MM/DD」（キャンバスどおり 2 桁・実行の記録の「11/01 09:00」と同じ書き方） */
const md = (ymd: string) => `${ymd.slice(5, 7)}/${ymd.slice(8, 10)}`;
const STAGE_NAME: Record<string, string> = {
  todo: "未着手",
  doing: "作業中",
  hold: "保留",
  checking: "確認中",
  awaiting_approval: "承認待ち",
  running: "実行中",
  done: "完了",
};
const WEEK = ["日", "月", "火", "水", "木", "金", "土"];
const mdw = (ymd: string) => `${md(ymd)}（${WEEK[new Date(`${ymd}T00:00:00Z`).getUTCDay()]}）`;

// K-1454（v1.0.4・R15）：詳細は Notion の頁の作法（左の列 section.k-nsplit-main ＞ article.k-nticket：上の行 .k-ntop → 題名 h1.k-ntitle → 属性の並び section.k-props → 帯 → 本文）。
//   頭の行（.k-detail-meta）と白いカード（.k-detail-card）は無くなり、種別・開始日・期限・段は属性の行（.k-prop-row[data-prop]）へ、右のパネルは「やり取り」「<名>のAI」の 2 つのタブだけ。
//   値を選ぶ欄（段・種別は KSelect・期限・開始日は DateField）は K-1455・K-1458 が入れるので、ここは行の字と並びだけを見る（K-1454 が替えた）
const main = (page: Page) => page.locator(".k-detail > section.k-nsplit-main");
const card = (page: Page) => page.locator("article.k-nticket");
const top = (page: Page) => page.locator(".k-nsplit-main .k-ntop");
const panel = (page: Page) => page.getByRole("complementary", { name: "チケットのパネル" });
const prop = (page: Page, key: string) => page.locator(`section.k-props .k-prop-row[data-prop="${key}"] .k-prop-value`);
const h1Of = (page: Page) => page.locator("h1#ticket-title");

/** 詳細の答え（前からの土台の ticketOf に、頭の行・パネルが読む値を重ねる） */
function detail(b: Band, ticket: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  const base = ticketOf(b) as unknown as Record<string, Record<string, unknown>>;
  return withBand(b, {
    ...base,
    ticket: {
      ...base["ticket"],
      scope_id: SCOPE,
      created_at: "2026-10-30T08:44:00Z", // 日本時間 10/30 17:44
      start_on: "2026-10-30",
      ...ticket,
    },
    kind: { id: "k1", name: "タスク", color: "#186F69" },
    stage: { key: b.stage, name: STAGE_NAME[b.stage] ?? b.stage },
    ...extra,
  });
}

/** 前からの土台で開く。グループ（listScopes）だけ足す */
async function open(
  page: Page,
  b: Band = { stage: "doing" },
  ticket: Record<string, unknown> = {},
  width = 1440,
  runList?: Record<string, unknown>[],
  extra: Record<string, unknown> = {},
  scopesFail = false,
) {
  const m = await mockApi(page, b);
  if (runList) await runs(page, runList); // 土台の差し替えより後に足す（後に足した差し替えが先に効く）
  m.on.ticket = () => ({ status: 200, body: { data: detail(b, ticket, extra) } });
  await page.route(/\/api\/v1\/scopes(\?|$)/, (route) =>
    route.fulfill(
      scopesFail
        ? {
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ error: "internal", code: "E-PAGE-003" }),
          }
        : {
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({ data: [{ id: SCOPE, name: "営業", ticket_prefix: "EG" }], meta: { limit: 200 } }),
          },
    ),
  );
  // K-466：詳細のグループの名前は外枠の口 getShell の groups から読む（/api/v1/scopes は呼ばない）。
  //   グループを読めないときは、外枠の答えにそのグループが無い形で受ける（承認待ちの数は 0）
  if (scopesFail)
    await page.route(/\/api\/v1\/shell(\?|$)/, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: shellData({ groups: [] }), meta: {} }),
      }),
    );
  await openTicket(page, width);
  return m;
}

/** 実行の一覧の答えを差し替える（新しい順） */
async function runs(page: Page, list: Record<string, unknown>[]) {
  await page.route(`**/api/v1/tickets/${TICKET}/runs`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: list, meta: { limit: 50 } }),
    }),
  );
}
const run = (o: Record<string, unknown>) => ({
  id: "0193c5a0-0000-7000-8000-0000000e0101",
  ticket_id: TICKET,
  phase: "make",
  status: "done",
  by: { display_name: "高本" },
  pc: "live",
  silent: false,
  progress: null,
  stopped_reason: null,
  started_at: "2026-11-01T00:00:00Z", // 日本時間 11/01 09:00
  finished_at: "2026-11-01T00:12:00Z", // 日本時間 09:12
  checks: { state: "none" },
  ...o,
});

test("K226-UI-001 幅 1440：左の列（.k-nsplit-main）と右のパネル（幅 380・左に 1px の線）が横に並ぶ。チケットは白いカードでなく縁の無い 1 枚（article.k-nticket・縁 0）（K-1454）", async ({
  page,
}) => {
  await open(page);
  const body = await box(main(page));
  const side = await box(panel(page));
  expect(Math.round(side.width)).toBe(380);
  expect(side.x).toBeGreaterThanOrEqual(body.x + body.width - 1);
  expect(await cssOf(panel(page), "border-left-color")).toBe(LINE);
  expect(await cssOf(panel(page), "border-left-width")).toBe("1px");
  expect(await cssOf(card(page), "border-top-width")).toBe("0px");
  await expect(page.locator("article.k-detail-card")).toHaveCount(0);
});

test("K226-UI-002 上の行と属性：題名の上の小さな行に 番号・番号をコピー・作成の時刻（日本時間）が 1 行に並ぶ。種別・開始日・期限・段は属性の行（種別「タスク」・開始日・期限・状態「作業中」）（K-1454）", async ({
  page,
}) => {
  await open(page, { stage: "doing" }, { due_on: jst(3) });
  await expect(top(page).locator(".k-ntop-number")).toHaveText("EG-133");
  await expect(top(page).getByRole("button", { name: "番号をコピー" })).toBeVisible();
  await expect(top(page).locator(".k-ntop-dim")).toHaveText("作成 10/30 17:44");
  await expect(prop(page, "kind")).toContainText("タスク");
  await expect(prop(page, "start")).toContainText(mdw("2026-10-30"));
  await expect(prop(page, "due")).toContainText(mdw(jst(3)));
  await expect(prop(page, "stage")).toContainText("作業中");
  const ys = await Promise.all(
    [top(page).locator(".k-ntop-number"), top(page).locator(".k-ntop-dim")].map(async (l) => {
      const b = await box(l);
      return b.y + b.height / 2;
    }),
  );
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(3);
  expect((await box(top(page))).y).toBeLessThan((await box(h1Of(page))).y);
  await expect(page.locator(".k-detail-meta")).toHaveCount(0);
});

test("K226-UI-003 題名 h1：20px・700・行の高さ 1.45。h1 は 1 つ。題名の上の小さな行の右に 複製・版と差分・ほかの操作（K-1454 で題名の行から上の行へ）", async ({
  page,
}) => {
  await open(page, { stage: "doing" }, {}, 1440, undefined, { assignee: { id: "m2", display_name: "山田" } });
  const h1 = h1Of(page);
  await expect(h1).toHaveText("11 月分の請求書を送る");
  expect(await cssOf(h1, "font-size")).toBe("20px"); // 正本の h1（K-254 で絵の 22px を 20px に寄せた・answer=0101138836de）
  expect(await cssOf(h1, "font-weight")).toBe("700");
  expect(await cssOf(h1, "line-height")).toBe("29px"); // 20px × 1.45
  await expect(page.locator("h1")).toHaveCount(1);
  const acts = top(page).locator(".k-ntop-acts");
  for (const n of ["複製", "版と差分", "ほかの操作"])
    await expect(acts.getByRole("button", { name: n, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /のAI と話す/ })).toHaveCount(0);
  expect((await box(acts)).y).toBeLessThan((await box(h1)).y);
});

test("K226-UI-004 段の名前：属性の「状態」の行に段ごとの名前（未着手・作業中・保留・確認中・承認待ち・実行中・完了）が出る。札の色は段の顔（K-1434 の Face）が持つ（K-1454 で頭の行の札から属性の行へ）", async ({
  page,
}) => {
  const names: Record<string, string> = {
    todo: "未着手",
    doing: "作業中",
    hold: "保留",
    checking: "確認中",
    awaiting_approval: "承認待ち",
    running: "実行中",
    done: "完了",
  };
  const m = await open(page);
  for (const [key, name] of Object.entries(names)) {
    const b: Band = { stage: key };
    m.on.ticket = () => ({ status: 200, body: { data: detail(b, {}, { stage: { key, name } }) } });
    await page.reload();
    await expect(prop(page, "stage"), key).toContainText(name);
  }
});

test("K226-UI-005 期限：過ぎた期限は属性の「期限」に「N 日過ぎ」を赤（#B91C1C）で、過ぎていない期限は「過ぎ」を出さない。開始日は「MM/DD（曜）」（K-1454）", async ({
  page,
}) => {
  const m = await open(page, { stage: "doing" }, { due_on: jst(-1) });
  await expect(prop(page, "due")).toContainText(mdw(jst(-1)));
  await expect(prop(page, "due")).toContainText("1 日過ぎ");
  expect(await cssOf(prop(page, "due").locator("[data-over]").first(), "color")).toBe(RED_TEXT);
  m.on.ticket = () => ({ status: 200, body: { data: detail({ stage: "doing" }, { due_on: jst(2) }) } });
  await page.reload();
  await expect(prop(page, "due")).toContainText(mdw(jst(2)));
  await expect(prop(page, "due")).not.toContainText("過ぎ");
  await expect(prop(page, "start")).toContainText(mdw("2026-10-30"));
});

test("K226-UI-006 期限・開始日・作成の時刻が無い（null）：属性の期限・開始日に日付を出さず、「—」も出さない。上の行の「作成」の後ろは空（K-1454）", async ({
  page,
}) => {
  await open(page, { stage: "doing" }, { due_on: null, start_on: null, created_at: null });
  for (const k of ["due", "start"]) {
    await expect(prop(page, k), k).not.toContainText(/\d{2}\/\d{2}/);
    await expect(prop(page, k), k).not.toContainText("—");
  }
  expect((await top(page).locator(".k-ntop-dim").innerText()).replace("作成", "").trim()).toBe("");
  await expect(top(page)).not.toContainText("—");
});

test("K226-UI-007 番号をコピー：押すとクリップボードに番号「EG-133」が入り、「番号をコピーしました」が読み上げに出る（role=status）", async ({
  page,
}) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page);
  await top(page).getByRole("button", { name: "番号をコピー" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("EG-133");
  await expect(page.getByRole("status").filter({ hasText: "番号をコピーしました" })).toHaveCount(1);
});

test("K226-UI-030 番号をコピーできない（クリップボードが断る）：「番号をコピーできませんでした」が読み上げに出て、「コピーしました」は出ない", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new DOMException("denied", "NotAllowedError")) },
    });
  });
  await open(page);
  await top(page).getByRole("button", { name: "番号をコピー" }).click();
  await expect(page.getByRole("status").filter({ hasText: "番号をコピーできませんでした" })).toHaveCount(1);
  await expect(page.getByText("番号をコピーしました")).toHaveCount(0);
});

test("K226-UI-008 まだ使えない操作（複製・ほかの操作・版と差分・子を足す・つながりを足す。本文の道具 14 個は K-571 で無くなった）：在る・aria-disabled・薄さ 0.55・押しても Enter でも何も起きない。パネルのやり取りは押せる（K-392）", async ({
  page,
}) => {
  const writes = countWrites(page);
  await open(page);
  const main = page.locator(".k-detail");
  // K-764：パネルのタブ「高本のAI」は押せる形になった（段 6 の右のパネルの AI のタブ）。題の行の「〈名前〉のAI と話す」は K-571 で外した（K226-UI-003）
  // 後ろの葉が本物にする 5 つ（DETAIL_LATER：K-446 複製・K-458 ほかの操作・K-449 版と差分・K-452 子を足す・つながりを足す）は
  //   「在る」だけ見て、押せないかは見ない（押せるようになっても赤にならない・K-431 が 1 回だけ替えた）
  // K-452：子チケット・つながりのカードは畳んだ形で始まる（［開く］で子を足す・つながりを足すが出る）
  await main
    .getByRole("region", { name: "子チケット・つながり" })
    .getByRole("button", { name: "開く", exact: true })
    .click();
  for (const n of DETAIL_LATER) await expect(main.getByRole("button", { name: n, exact: true }), n).toHaveCount(1);
  for (const n of DETAIL_INERT) await expectInert(page, main.getByRole("button", { name: n, exact: true }), n, writes);
  const ai = panel(page)
    .getByRole("navigation", { name: "パネルのタブ" })
    .getByRole("button", { name: "高本のAI", exact: true });
  await expect(ai).not.toHaveAttribute("aria-disabled", "true");
  // K-392：パネルのタブ「やり取り」は押せる形（aria-disabled が無い・tabIndex で飛ばさない）
  const talk = panel(page)
    .getByRole("navigation", { name: "パネルのタブ" })
    .getByRole("button", { name: "やり取り", exact: true });
  await expect(talk).not.toHaveAttribute("aria-disabled", "true");
  await expect(talk).not.toHaveAttribute("tabindex", "-1");
});

test("K226-UI-013 パネルのタブ：やり取り（今いる）・高本のAI の 2 つ（「項目」は無い）。属性は題名の下の並び（region「属性」）で、パネルの中に見出し「担当」「日付と時間」「関連」は無い（K-1454）", async ({
  page,
}) => {
  await open(page);
  const tabs = panel(page).getByRole("navigation", { name: "パネルのタブ" });
  await expect(tabs.getByRole("button")).toHaveText(["やり取り", "高本のAI"]);
  await expect(tabs.getByRole("button", { name: "やり取り", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(main(page).getByRole("region", { name: "属性", exact: true })).toBeVisible();
  for (const n of ["担当", "日付と時間", "関連"])
    await expect(panel(page).getByRole("heading", { name: n, exact: true })).toHaveCount(0);
});

/** 属性の並びの「行の名前 → 値の字」（印・aria-hidden の飾りと必須の印を除く。値の欄〔選ぶ欄・日付の欄〕の字は残す・K-1454） */
async function fieldsOf(page: Page, names: readonly string[]) {
  const all = await page.locator("section.k-props").evaluate((sec) => {
    const out: Record<string, string> = {};
    sec.querySelectorAll(".k-prop-row").forEach((row) => {
      const name = row.querySelector(".k-prop-name")?.textContent?.trim() ?? "";
      const v = row.querySelector(".k-prop-value")?.cloneNode(true) as Element | undefined;
      v?.querySelectorAll('[aria-hidden="true"], .k-prop-req').forEach((x) => x.remove());
      out[name] = (v?.textContent ?? "").replace(/\s+/g, " ").trim();
    });
    return out;
  });
  return Object.fromEntries(names.filter((n) => n in all).map((n) => [n, all[n] ?? ""]));
}

test("K226-UI-014 担当：属性の担当者は名前・承認する人は承認待ちの承認する人の名前・優先度は中。承認待ちでなければ承認する人は空（K-1454 でパネルから属性の並びへ）", async ({
  page,
}) => {
  const m = await open(page, { stage: "awaiting_approval", approval: pending({ approver_name: "佐藤" }) });
  const f = await fieldsOf(page, ["担当者", "承認する人", "優先度"]);
  expect(f["担当者"]).toContain("高本");
  expect(f["承認する人"]).toBe("佐藤");
  expect(f["優先度"]).toContain("中");
  m.on.ticket = () => ({ status: 200, body: { data: detail({ stage: "doing" }) } });
  await page.reload();
  expect((await fieldsOf(page, ["承認する人"]))["承認する人"]).toBe("");
});

test("K226-UI-015 日付と時間：属性の開始日と期限は「MM/DD（曜）」・過ぎた期限は「N 日過ぎ」を赤・予定時間は空。期限の行には期限を変える入口が 1 つ（▾ か日付の欄・K-1455）（K-1454）", async ({
  page,
}) => {
  // K-1455：期限の日付の欄は getTicket の can.due が真のときだけ（偽・無しは字だけ・K1455-UI-014・K484-UI-016）。書ける人の形で開く
  await open(page, { stage: "doing" }, { due_on: jst(-2) }, 1440, undefined, {
    can: { delegate: false, complete: false, due: true },
  });
  const f = await fieldsOf(page, ["開始日", "期限", "予定時間"]);
  expect(f["開始日"]).toContain(mdw("2026-10-30"));
  expect(f["期限"]).toContain(mdw(jst(-2)));
  expect(f["期限"]).toContain("2 日過ぎ");
  expect(f["予定時間"]).toBe("");
  expect(await cssOf(prop(page, "due").locator("[data-over]").first(), "color")).toBe(RED_TEXT);
  const opener = prop(page, "due").locator('button[aria-label="期限を変える"], .k-datefield-trigger');
  await expect(opener).toHaveCount(1);
});

test("K226-UI-016 関連と優先度：属性のグループは名前と接頭辞「営業（EG）」・節目の行は在る（選ぶ欄は K-1458）。優先度は中（high は高）。グループの口が 500 ならグループの行は出さない（K-1454）", async ({
  page,
}) => {
  const m = await open(page);
  const f = await fieldsOf(page, ["グループ", "マイルストーン", "優先度"]);
  expect(f["グループ"]).toContain("営業（EG）");
  expect("マイルストーン" in f).toBe(true); // 節目は K-1458 の選ぶ欄（CS-H の節目）。値の字は節目の葉が決めるので行が在ることだけ
  expect(f["優先度"]).toContain("中");
  m.on.ticket = () => ({ status: 200, body: { data: detail({ stage: "doing" }, { priority: "high" }) } });
  await page.reload();
  expect((await fieldsOf(page, ["優先度"]))["優先度"]).toContain("高");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await open(page, { stage: "doing" }, {}, 1440, undefined, {}, true);
  // グループが分からないときは行ごと出さない（items-panel の group は任意・K-484）
  expect((await fieldsOf(page, ["グループ"]))["グループ"] ?? "").toBe("");
  expect((await fieldsOf(page, ["優先度"]))["優先度"]).toContain("中");
  await expect(h1Of(page)).toHaveText("11 月分の請求書を送る");
});

test("K226-UI-018 実行の記録（最新）：いちばん新しい 1 件だけを「高本のAI ・ 11/01 09:00 → 09:12（12 分）」で。走っている実行は終わりの時刻が空。実行が無いと「まだ AI に任せていません」", async ({
  page,
}) => {
  const two = [run({}), run({ id: "0193c5a0-0000-7000-8000-0000000e0100", by: { display_name: "佐藤" } })];
  await open(page, { stage: "doing" }, {}, 1440, two);
  // K-1454：実行の記録（最新）は右のパネルから左の列（確認項目・ゲストに見せるの後）へ
  const sec = main(page).getByRole("region", { name: "実行の記録（最新）" });
  await expect(sec).toContainText("高本のAI ・ 11/01 09:00 → 09:12（12 分）");
  await expect(sec).not.toContainText("佐藤のAI");
  await expect(sec).toHaveAttribute("data-runs", "2");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await open(page, { stage: "doing" }, {}, 1440, [run({ status: "running", finished_at: null })]);
  await expect(sec).toContainText("高本のAI ・ 11/01 09:00 →");
  await expect(sec).not.toContainText("分）");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await open(page, { stage: "doing" }, {}, 1440, []);
  await expect(sec).toContainText("まだ AI に任せていません");
  await expect(sec).toHaveAttribute("data-runs", "0");
});

test("K226-UI-019 「実行の記録をすべて見る」：押すと小窓「実行の記録」に全部の実行が新しい順で出る。絞り込みの札は在るが押せない。Esc で閉じる", async ({
  page,
}) => {
  const writes = countWrites(page);
  const two = [run({}), run({ id: "0193c5a0-0000-7000-8000-0000000e0100", by: { display_name: "佐藤" } })];
  await open(page, { stage: "doing" }, {}, 1440, two);
  await main(page).getByRole("button", { name: "実行の記録をすべて見る" }).click();
  const dlg = page.getByRole("dialog", { name: "実行の記録" });
  await expect(dlg).toBeVisible();
  const items = dlg.getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toContainText("高本のAI");
  await expect(items.nth(1)).toContainText("佐藤のAI");
  const chips = dlg.getByRole("group", { name: "絞り込み" }).getByRole("button");
  await expect.poll(() => chips.count()).toBeGreaterThan(0);
  for (let i = 0; i < (await chips.count()); i++) {
    await expect(chips.nth(i)).toHaveAttribute("aria-disabled", "true");
  }
  expect(writes.n).toBe(0);
  await page.keyboard.press("Escape");
  await expect(dlg).toHaveCount(0);
});

test("K226-UI-020 子チケット・つながり：チケット 1 枚（article.k-nticket）のいちばん下に別のカード（K-1880 で枠の中のいちばん下に移した＝上に残る題名の段が、このカードを見ている間も残る）（白・線・角丸 8）・見出し 14px・子を足す と つながりを足す（押せない）・中に嘘の行を出さない", async ({
  page,
}) => {
  await open(page);
  const sec = main(page).getByRole("region", { name: "子チケット・つながり" });
  const last = await card(page).evaluate((el) => el.lastElementChild?.getAttribute("aria-label"));
  expect(last).toBe("子チケット・つながり");
  expect(await cssOf(sec, "background-color")).toBe(WHITE);
  expect(await cssOf(sec, "border-top-color")).toBe(LINE);
  expect(await cssOf(sec, "border-top-left-radius")).toBe("8px");
  expect(await cssOf(sec.getByRole("heading", { name: "子チケット・つながり" }), "font-size")).toBe("14px");
  await expect(sec.getByRole("link")).toHaveCount(0);
  await expect(sec.locator("[data-ticket-link]")).toHaveCount(0);
});

test("K226-UI-021 戻る道：本文に「チケットへ戻る」が無い。上の帯のいまの場所の「チケット」を押すと /tickets", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByRole("link", { name: "チケットへ戻る" })).toHaveCount(0);
  await page
    .getByRole("navigation", { name: "いまの場所" })
    .getByRole("link", { name: "チケット", exact: true })
    .click();
  await expectArrived(page, /\/tickets$/);
});

for (const w of [768, 375]) {
  test(`K226-UI-022 幅 ${w}：右のパネルは本文の下に出る（画面に被さらない・固定でない）`, async ({ page }) => {
    await open(page, { stage: "doing" }, {}, w);
    expect(await cssOf(panel(page), "position")).not.toBe("fixed");
    const body = await box(main(page));
    const side = await box(panel(page));
    expect(side.y).toBeGreaterThanOrEqual(body.y + body.height - 1);
  });
}

test("K226-UI-023 幅 320・375・768・1024・1440：横溢れ 0。題名 h1 の箱と 1 文字目の左の端が画面の中", async ({
  page,
}) => {
  const bad: string[] = [];
  for (const w of WIDTHS) {
    await open(page, { stage: "doing" }, {}, w);
    const o = await overflowX(page);
    if (o !== 0) bad.push(`幅 ${w}：横溢れ ${o}px`);
    const h1 = h1Of(page);
    if ((await leftOf(h1)) < 0) bad.push(`幅 ${w}：h1 の左が画面の外`);
    if ((await firstCharLeft(h1)) < 0) bad.push(`幅 ${w}：h1 の 1 文字目が画面の外`);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
  expect(bad).toEqual([]);
});

test("K226-UI-024 幅 375・1440：本文とパネルの押せるものは 24px 以上", async ({ page }) => {
  for (const w of [375, 1440]) {
    await open(page, { stage: "doing" }, {}, w);
    const small = await page.$$eval(".k-detail a[href], .k-detail button", (els) =>
      els
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && (r.width < 24 || r.height < 24);
        })
        .map((e) => e.getAttribute("aria-label") ?? e.textContent?.trim()),
    );
    expect(small, `幅 ${w}`).toEqual([]);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

const SPEC_ROWS = ["create-ticket", "delegate", "approve-complete"].flatMap((f) =>
  readFileSync(join(ROOT, `07_qa/test-specs/k/${f}.md`), "utf8")
    .split("\n")
    .map((ln) => /（([a-z]+)）「(.+?)」/.exec(ln))
    .filter((x): x is RegExpExecArray => !!x)
    .map((x) => `${x[1]}|${x[2]}`),
);

test("K226-UI-025 操作要素の漏れ：詳細の本文と右のパネルの操作要素（帯と小窓の中を除く）が全部、K-226 の一覧か K-60・K-62・K-63 の表に在る", async ({
  page,
}) => {
  await open(page, { stage: "awaiting_approval", approval: pending() }, {}, 1440, [run({})]);
  const have = new Set([...SPEC_ROWS, ...detailRows([]).map((r) => `${r.role}|${r.name}`)]);
  const inBands = new Set(
    (
      await Promise.all(
        ["承認と実行", "AI に任せる"].map(async (n) => {
          const r = page.getByRole("region", { name: n });
          return (await r.count()) ? controlsOf(page, `section[aria-label="${n}"]`) : [];
        }),
      )
    )
      .flat()
      .map((c) => `${c.role}|${c.name}`),
  );
  const leak = (await controlsOf(page, ".k-detail"))
    .map((c) => `${c.role}|${c.name}`)
    .filter((k) => !inBands.has(k) && !have.has(k))
    // 後ろの葉が足す操作要素（本文を書く・並べ替える・消す・親・テスト仕様など）は漏れと数えない（DETAIL_MAY_APPEAR・K-431）
    .filter((k) => !isMayAppear(k.slice(k.indexOf("|") + 1)));
  expect(leak).toEqual([]);
});

test("K226-UI-026 台帳と流用：class_ledger に詳細の画面のファイル（ticket-detail.tsx・run-log.tsx）の行が無く、詳細に外枠の右のパネルの決まり（.k-panel）が無い", async ({
  page,
}) => {
  const ledger = JSON.parse(readFileSync(join(ROOT, "scripts/ci/class_ledger.json"), "utf8")) as {
    entries: { cls: string; file: string }[];
  };
  const left = ledger.entries.filter((e) => /ticket-detail\.tsx|run-log\.tsx/.test(e.file));
  expect(left).toEqual([]);
  await open(page);
  await expect(page.locator(".k-detail .k-panel")).toHaveCount(0);
});

test("K226-UI-029 右のパネルの「パネルを閉じる」：押すとパネルが消えて本文の箱が広がり、「パネルを開く」で戻る（書く口は呼ばない）", async ({
  page,
}) => {
  const writes = countWrites(page);
  await open(page);
  const before = await box(main(page));
  await panel(page).getByRole("button", { name: "パネルを閉じる" }).click();
  await expect(panel(page)).toBeHidden();
  const wide = await box(main(page));
  expect(wide.width).toBeGreaterThan(before.width + 300);
  await page.locator(".k-detail").getByRole("button", { name: "パネルを開く" }).click();
  await expect(panel(page)).toBeVisible();
  expect(Math.round((await box(panel(page))).width)).toBe(380);
  expect(writes.n).toBe(0);
});

test("K226-UI-031 パネルを閉じるとキーボードの場所が「パネルを開く」に移り、開く（Enter）と「パネルを閉じる」に戻る", async ({
  page,
}) => {
  await open(page);
  await panel(page).getByRole("button", { name: "パネルを閉じる" }).click();
  const reopen = page.locator(".k-detail").getByRole("button", { name: "パネルを開く" });
  await expect(reopen).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole("button", { name: "パネルを閉じる" })).toBeFocused();
});

test("K226-UI-032 「実行の記録」の小窓は右から出る板（キャンバス TdRunLog）：右の端に寄せて幅 540・上から下まで画面いっぱい。幅 375 は画面の幅", async ({
  page,
}) => {
  for (const w of [1440, 375]) {
    await open(page, { stage: "doing" }, {}, w, [run({})]);
    await main(page).getByRole("button", { name: "実行の記録をすべて見る" }).click();
    const dlg = page.getByRole("dialog", { name: "実行の記録" });
    await expect(dlg).toBeVisible();
    const b = await box(dlg);
    const vp = page.viewportSize()!;
    expect(Math.round(b.width), `幅 ${w}`).toBe(Math.min(540, vp.width));
    expect(Math.round(b.x + b.width), `幅 ${w} の右の端`).toBe(vp.width);
    expect(Math.round(b.y), `幅 ${w} の上の端`).toBe(0);
    expect(Math.round(b.height), `幅 ${w} の高さ`).toBe(vp.height);
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});
