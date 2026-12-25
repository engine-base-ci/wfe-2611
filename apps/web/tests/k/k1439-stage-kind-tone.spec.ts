// K-1439「状態・種別の色の決めを components/k/tone.ts 1 か所に」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   何にどの色の段を使うかは tone.ts の stageTone(name, key)・kindTone(name, color) だけ（D-128.190）。画面ごとの表（STAGE_TONE・KIND_TONE・色の値の表）を持たない。
//   K-1624：カレンダー・概要・ガント・スマホの行は、口の色の鍵（color_key）→ colorOf だけで決める形に替わった（ST-002・ST-004・UI-005・UI-006）
//   的：下絵の置き場 /dev/mock/v104-controls/tone-tags と /dev/mock/v104-detail/v104-page（下絵）、本番の /tickets?view=all（口は list-mock の差し替え）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { SAMPLE_KINDS, SAMPLE_STAGES } from "../../features/F4/ticket-list/sample-masters";
import { SALES, mockMine } from "./f7-list-mock";
import { item, mockList, ok, open, rowsOf } from "./list-mock";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const src = (f: string): string => strip(readFileSync(join(WEB, f), "utf8"));
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

/** 色のタグの鍵・地と、正本のトークン --k-pal-<鍵>-soft を解いた値（K-1623） */
const look = (l: Locator) =>
  l.evaluate((el) => {
    const color = el.getAttribute("data-color");
    const s = document.createElement("span");
    s.style.color = `var(--k-pal-${color}-soft)`;
    el.appendChild(s);
    const want = getComputedStyle(s).color;
    s.remove();
    return { color, bg: getComputedStyle(el).backgroundColor, want, text: el.textContent };
  });
/** 見本のマスタの色。「渡し中」は一覧の見本の行（f7/states/masters.ts・K-1624）だけが持つ状態 */
const sampleColor = (name: string): string =>
  [...SAMPLE_KINDS, ...SAMPLE_STAGES, { name: "渡し中", color_key: "amber" }].find((x) => x.name === name)?.color_key ??
  "gray";

async function guard(page: Page): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "" }));
}

// ---- ファイルの突き合わせ ----

test("K1439-ST-001 状態・種別の段の表（const STAGE_TONE・const KIND_TONE・種別の色の値 #RRGGBB → 段の表）と、表を名前で直に引く所（STAGE_TONE[…]・KIND_TONE[…]＝鍵の決めを通らない）が components/k/tone.ts の外の features・components・app に 0 件（お知らせの種類の表 features/F12/help/views.tsx の KIND_TONE は種別でないので除く）", () => {
  const bad: string[] = [];
  for (const root of ["features", "components", "app"])
    for (const f of walk(join(WEB, root))) {
      const rel = relative(WEB, f);
      if (rel === "components/k/tone.ts" || rel === "features/F12/help/views.tsx") continue;
      const c = strip(readFileSync(f, "utf8"));
      if (/\bconst (STAGE_TONE|KIND_TONE)\b/.test(c)) bad.push(`${rel}：表`);
      if (/\b(STAGE_TONE|KIND_TONE)\s*\[/.test(c)) bad.push(`${rel}：表を直に引く（stageTone・kindTone を通さない）`);
      if (
        /"#[0-9A-Fa-f]{6}":\s*"(teal|warning|lavender|primary|indigo|amber|coral|sage|plum|teal-light|tertiary)"/.test(
          c,
        )
      )
        bad.push(`${rel}：色の値の表`);
    }
  expect(bad).toEqual([]);
});

test("K1439-ST-002 読む所：F7 overview/head.tsx は STAGE_TONE・KIND_TONE の表を持たず書き出しもしない（K-1624）。一覧（list-table.tsx）と詳細の頭（detail-head.tsx）は色のタグに colorOf(参照) を渡し（K-1623）、カレンダー（calendar-view.tsx）は口の色の鍵（colorOf(r.kind)・colorOf(r.stage)・K-1624）で決め、既定の teal に倒さない", () => {
  const head = src("features/F7/overview/head.tsx");
  expect(head).not.toMatch(/\b(STAGE_TONE|KIND_TONE)\b/);
  expect(head).not.toMatch(/export type Tone\s*=/);
  const list = src("features/F4/ticket-list/list-table.tsx");
  expect(list).toMatch(/<ColorTag color=\{colorOf\(row\.stage\)\}/);
  expect(list).toMatch(/<ColorTag color=\{colorOf\(row\.kind\)\}/);
  expect(list).not.toMatch(/data-tone=|stageTone|kindTone/);
  const detail = src("features/F4/create-ticket/detail-head.tsx");
  expect(detail).toMatch(/<ColorTag color=\{colorOf\(kind\)\}/);
  expect(detail).toMatch(/<ColorTag color=\{colorOf\(stage\)\}/);
  expect(detail).not.toMatch(/toneOf\(|stageTone|kindTone/);
  const cal = src("features/F7/calendar/calendar-view.tsx");
  expect(cal).toMatch(/colorOf\(\s*r\.kind\s*\)/);
  expect(cal).toMatch(/colorOf\(\s*r\.stage\s*\)/);
  expect(cal).not.toMatch(/\b(kindTone|stageTone)\b/);
  expect(cal).not.toMatch(/\?\?\s*"teal"/);
});

test("K1439-ST-003 札の CSS：一覧・詳細の札は色のタグ ColorTag（color-tag.css）だけで塗り、前の札のクラス（.k-list-tag・.k-detail-kind・.k-detail-stage）の規則が ticket-list.css・ticket-detail.css に 0・使う所も features・components・app に 0（K-1623）。下絵の 6 か所の種別は KindPill で出す", () => {
  const OLD = /\bk-(list-tag|detail-kind|detail-stage)\b/;
  expect(src("features/F4/ticket-list/ticket-list.css")).not.toMatch(OLD);
  expect(src("features/F4/create-ticket/ticket-detail.css")).not.toMatch(OLD);
  const bad: string[] = [];
  for (const root of ["features", "components", "app"])
    for (const f of walk(join(WEB, root))) if (OLD.test(strip(readFileSync(f, "utf8")))) bad.push(relative(WEB, f));
  expect(bad).toEqual([]);
  for (const f of [
    "features/F11/share/frame.tsx",
    "app/(dev)/dev/mock/f5/states/core-page.tsx",
    "app/(dev)/dev/mock/f5/states/room-pages.tsx",
    "app/(dev)/dev/mock/f6/mocks.tsx",
    "app/(dev)/dev/mock/f7/states/saved.tsx",
    "app/(dev)/dev/mock/f9/ticket-mocks.tsx",
  ])
    expect(src(f), f).toMatch(/<KindPill\b/);
});

test("K1439-ST-004 状態の札を塗るほかの所も決めは 1 つ。口の色の鍵 colorOf で決める所（K-1624）：概要の内訳（overview-data.ts）・スマホの自分に関わるものの行（mine-parts.tsx の MobileTicketRow は色の鍵を受け、mine-chips-slot.tsx が colorOf(r.stage) を渡す）・ガント（gantt-view.tsx が色の鍵と完了の印を運び、gantt-bar.tsx・gantt-inner.tsx・凡例 gantt-chart.tsx が同じ鍵で塗り、完了の薄い棒は状態の鍵 done で決める）。詳細の頭・F6 の段の札（3 か所）・下絵 saved.tsx・会社の側の下絵の枠 frame.tsx も色のタグ（colorOf・K-1623）", () => {
  expect(src("features/F7/overview/overview-data.ts")).toMatch(/color:\s*colorOf\(\s*s\s*\)/);
  const mine = src("features/F7/overview/mine-parts.tsx");
  expect(mine).toMatch(/color:\s*ColorKey/);
  expect(mine).toMatch(/<ColorTag\s+color=\{\s*color\s*\}/);
  expect(src("features/F7/due/mine-chips-slot.tsx")).toMatch(/color:\s*colorOf\(\s*r\.stage\s*\)/);
  const prog = src("features/F6/progress/views.tsx");
  expect(prog.match(/<ColorTag color=\{colorOf\(stage\)\}/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
  for (const f of ["features/F11/share/frame.tsx", "app/(dev)/dev/mock/f7/states/saved.tsx"])
    expect(src(f), f).toMatch(/<StagePill\b/);
  for (const f of ["features/F6/progress/views.tsx", "features/F11/share/frame.tsx"])
    expect(src(f), f).not.toMatch(/stageTone|kindTone/);
  const view = src("features/F7/gantt/gantt-view.tsx");
  expect(view).toMatch(/color:\s*colorIn\(\s*r\["stage"\]\s*\)/);
  expect(view).toMatch(/done:\s*keyOf\(\s*r\["stage"\]\s*\)\s*===\s*"done"/);
  const chart = src("features/F7/gantt/gantt-chart.tsx");
  expect(chart).toMatch(/colorKey:\s*r\.color\b/);
  expect(chart).toMatch(/color:\s*colorOf\(\s*s\s*\)/);
  const bar = src("features/F7/gantt/gantt-bar.tsx");
  expect(bar).toMatch(/colorOf\(\s*\{\s*color_key:[^}]*data\["colorKey"\]/);
  expect(bar).not.toMatch(/stage\s*===\s*"完了"/);
  expect(src("features/F7/gantt/gantt-inner.tsx")).toMatch(/colorOf\(\s*\{\s*color_key:[^}]*row\["colorKey"\]/);
  for (const f of ["gantt-view.tsx", "gantt-chart.tsx", "gantt-bar.tsx", "gantt-inner.tsx"])
    expect(src(`features/F7/gantt/${f}`), f).not.toMatch(/\bstageTone\b/);
});

// ---- 下絵 ----

test("K1439-UI-001 下絵 tone-tags（幅 1440）：一覧の種別と状態は色のタグで、どれも data-color が見本のマスタの色の鍵・地はその鍵の淡い色", async ({
  page,
}) => {
  await guard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/mock/v104-controls/tone-tags"))?.status()).toBe(200);
  await expect(page.locator('[data-mock="tone-tags"]')).toBeVisible();
  const tags = page.locator(".k-list-table tbody .k-color-tag");
  expect(await tags.count()).toBeGreaterThanOrEqual(4);
  for (const l of await tags.all()) {
    const t = await look(l);
    const name = (t.text ?? "").trim();
    expect(t.color, name).toBe(sampleColor(name));
    expect(t.bg, name).toBe(t.want);
  }
});

test("K1439-UI-002 下絵 v104-page の詳細の頭：種別「タスク」の札は見本のマスタの色 teal の色のタグ", async ({
  page,
}) => {
  await guard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/mock/v104-detail/v104-page"))?.status()).toBe(200);
  const t = await look(page.locator('[data-part="kind"] .k-color-tag').first());
  expect([t.text, t.color]).toEqual(["タスク", "teal"]);
  expect(t.bg).toBe(t.want);
});

// ---- 本番 ----

test("K1439-UI-003 本番の一覧 /tickets?view=all（幅 1440）：種別・状態の札は口の答えの色の鍵（color_key）だけで決まる（名前「QA」でも teal を渡せば teal・「進めている」に名前を替えても渡した pink）・色の鍵が無い自作の種別と段は灰。地はその鍵の淡い色", async ({
  page,
}) => {
  const k = (name: string, color_key?: string) => ({ id: `k-${name}`, name, ...(color_key ? { color_key } : {}) });
  const s = (name: string, key: string | null, color_key?: string) => ({
    id: `s-${name}`,
    name,
    key,
    ...(color_key ? { color_key } : {}),
  });
  const rows = [
    item(1, { kind: k("タスク", "teal"), stage: s("進めている", "doing", "pink") }),
    item(2, { kind: k("QA", "teal"), stage: s("完了", "done", "green") }),
    item(3, { kind: k("課題", "orange"), stage: s("保留", "hold", "brown") }),
    item(4, { kind: k("会議", "violet"), stage: s("承認待ち", "awaiting_approval", "orange") }),
    item(5, { kind: k("自作の種別"), stage: s("自作の段", null) }),
  ];
  await mockList(page, { list: () => ok(rows, { next_cursor: null }) });
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(5);
  const want: [string, string][][] = [
    [
      ["タスク", "teal"],
      ["進めている", "pink"],
    ],
    [
      ["QA", "teal"],
      ["完了", "green"],
    ],
    [
      ["課題", "orange"],
      ["保留", "brown"],
    ],
    [
      ["会議", "violet"],
      ["承認待ち", "orange"],
    ],
    [
      ["自作の種別", "gray"],
      ["自作の段", "gray"],
    ],
  ];
  for (const [i, pairs] of want.entries()) {
    const tags = rowsOf(page).nth(i).locator(".k-color-tag");
    await expect(tags).toHaveCount(2);
    for (const [j, [text, color]] of pairs.entries()) {
      const t = await look(tags.nth(j));
      expect([t.text?.trim(), t.color], `行 ${i + 1}`).toEqual([text, color]);
      expect(t.bg).toBe(t.want);
    }
  }
});

test("K1439-UI-005 本番の概要 /tickets?view=overview（幅 1440）：状態の内訳の札は口の色の鍵で塗る（名前を「進めている」「済み」に替えても color_key のまま・自作の段も選んだ色・color_key が無い段は gray・K-1624）", async ({
  page,
}) => {
  await mockMine(page);
  await page.route(/\/api\/v1\/scopes\/[^/]+\/overview(\?|$)/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        data: {
          by_stage: [
            { stage: { id: "s-doing", key: "doing", name: "進めている", color_key: "indigo" }, count: 2 },
            { stage: { id: "s-done", key: "done", name: "済み", color_key: "green" }, count: 1 },
            { stage: { id: "s-own", key: null, name: "自作の段", color_key: "pink" }, count: 1 },
            { stage: { id: "s-old", key: null, name: "色の無い段" }, count: 1 },
          ],
          milestones: [],
          recent: [],
          total: 5,
        },
      }),
    }),
  );
  await open(page, `/tickets?view=overview&scope=${SALES}`);
  const counts = page.locator(".k-f7-overview-counts > div");
  await expect(counts).toHaveCount(4);
  const want: [string, string][] = [
    ["進めている", "indigo"],
    ["済み", "green"],
    ["自作の段", "pink"],
    ["色の無い段", "gray"],
  ];
  for (const [i, [label, color]] of want.entries()) {
    await expect(counts.nth(i).locator("dt")).toHaveText(label);
    await expect(counts.nth(i).locator("dt .k-color-tag")).toHaveAttribute("data-color", color);
  }
});

test("K1439-UI-006 本番の自分に関わるもの /tickets（幅 375・スマホの 1 件 1 行）：行の状態の札は口の色の鍵で塗る（名前を替えた「進めている」indigo・「済み」green・自作の段 pink・color_key の無い段 gray・K-1624）", async ({
  page,
}) => {
  const st = (name: string, key: string | null, color_key?: string) => ({
    id: `s-${name}`,
    name,
    key,
    ...(color_key ? { color_key } : {}),
  });
  const rows = [
    item(1, { stage: st("進めている", "doing", "indigo") }),
    item(2, { stage: st("済み", "done", "green") }),
    item(3, { stage: st("自作の段", null, "pink") }),
    item(4, { stage: st("色の無い段", null) }),
  ];
  await mockList(page, { list: () => ok(rows, { next_cursor: null }) });
  await open(page, "/tickets", 375);
  const tags = page.locator(".k-f7-overview-phone .k-f7-overview-mrow .k-color-tag");
  await expect(tags).toHaveCount(4);
  const got: [string, string | null][] = [];
  for (const l of await tags.all())
    got.push([((await l.textContent()) ?? "").trim(), await l.getAttribute("data-color")]);
  expect(got.sort()).toEqual(
    [
      ["進めている", "indigo"],
      ["済み", "green"],
      ["自作の段", "pink"],
      ["色の無い段", "gray"],
    ].sort(),
  );
});

for (const id of ["prog-readonly", "prog-locked", "prog-menu"] as const)
  test(`K1439-UI-007 下絵 /dev/mock/f6/${id}（幅 1440）：詳細の頭とメニューの段の札（鍵 data-stage を持つ物の中の色のタグ）はどれも data-color が見本のマスタの色の鍵で、地はその鍵の淡い色`, async ({
    page,
  }) => {
    await guard(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    expect((await page.goto(`/dev/mock/f6/${id}`))?.status()).toBe(200);
    const tags = page.locator("[data-stage] .k-color-tag");
    await expect(tags.first()).toBeVisible();
    for (const l of await tags.all()) {
      const t = await look(l);
      const name = (t.text ?? "").trim();
      expect(t.color, name).toBe(sampleColor(name));
      expect(t.bg, name).toBe(t.want);
    }
  });

for (const w of [375, 768, 1440]) {
  test(`K1439-UI-004 幅 ${w}：本番の一覧 /tickets?view=all に色の札の行を並べても頁が横にはみ出さない（scrollWidth − clientWidth が 0）`, async ({
    page,
  }) => {
    const rows = [
      item(1, { kind: { id: "k-QA", name: "QA" }, stage: { id: "s-done", name: "完了", key: "done" } }),
      item(2, { kind: { id: "k-own", name: "自作の種別" }, stage: { id: "s-own", name: "自作の段", key: null } }),
    ];
    await mockList(page, { list: () => ok(rows, { next_cursor: null }) });
    await open(page, "/tickets?view=all", w);
    await expect(rowsOf(page)).toHaveCount(2);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBe(0);
  });
}
