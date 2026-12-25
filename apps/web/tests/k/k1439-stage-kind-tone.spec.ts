// K-1439「状態・種別の色の決めを components/k/tone.ts 1 か所に」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   何にどの色の段を使うかは tone.ts の stageTone(name, key)・kindTone(name, color) だけ（D-128.190）。画面ごとの表（STAGE_TONE・KIND_TONE・色の値の表）を持たない。
//   K-1624：カレンダー・概要・ガント・スマホの行は、口の色の鍵（color_key）→ colorOf だけで決める形に替わった（ST-002・ST-004・UI-005・UI-006）
//   的：下絵の置き場 /dev/mock/v104-controls/tone-tags と /dev/mock/v104-detail/v104-page（下絵）、本番の /tickets?view=all（口は list-mock の差し替え）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { kindTone, stageTone } from "../../components/k/tone";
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

/** 札の data-f7-tone・地と、同じ要素の上で解いた --k-f7-tone */
const look = (l: Locator) =>
  l.evaluate((el) => {
    const s = document.createElement("span");
    s.style.color = "var(--k-f7-tone)";
    el.appendChild(s);
    const want = getComputedStyle(s).color;
    s.remove();
    return {
      tone: el.getAttribute("data-f7-tone"),
      bg: getComputedStyle(el).backgroundColor,
      want,
      text: el.textContent,
    };
  });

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

test("K1439-ST-002 読む所：F7 overview/head.tsx は STAGE_TONE・KIND_TONE の表を持たず書き出しもしない（K-1624）。一覧（list-table.tsx）は stageTone(…name, …key) と kindTone(…name)、詳細の頭（detail-head.tsx）は kindTone(kind.name, kind.color)、カレンダー（calendar-view.tsx）は口の色の鍵（colorOf(r.kind)・colorOf(r.stage)・K-1624）で決め、既定の teal に倒さない", () => {
  const head = src("features/F7/overview/head.tsx");
  expect(head).not.toMatch(/\b(STAGE_TONE|KIND_TONE)\b/);
  expect(head).not.toMatch(/export type Tone\s*=/);
  const list = src("features/F4/ticket-list/list-table.tsx");
  expect(list).toMatch(/stageTone\(\s*row\.stage\.name\s*,\s*row\.stage\.key\s*\)/);
  expect(list).toMatch(/kindTone\(\s*row\.kind\.name\s*\)/);
  expect(list).not.toMatch(/data-tone=/);
  const detail = src("features/F4/create-ticket/detail-head.tsx");
  expect(detail).toMatch(/kindTone\(\s*kind\.name\s*,\s*kind\.color\s*\)/);
  expect(detail).not.toMatch(/toneOf\(/);
  const cal = src("features/F7/calendar/calendar-view.tsx");
  expect(cal).toMatch(/colorOf\(\s*r\.kind\s*\)/);
  expect(cal).toMatch(/colorOf\(\s*r\.stage\s*\)/);
  expect(cal).not.toMatch(/\b(kindTone|stageTone)\b/);
  expect(cal).not.toMatch(/\?\?\s*"teal"/);
});

test("K1439-ST-003 札の CSS：ticket-list.css に .k-list-tag[data-tone=…] の規則が 0 で .k-list-tag[data-f7-tone] が var(--k-f7-tone) を塗る。ticket-detail.css に .k-detail-kind[data-tone=…] が 0 で .k-detail-kind[data-f7-tone] が var(--k-f7-tone) を塗る。詳細の頭・F6 の段の札も .k-detail-stage[data-stage=…] の鍵の規則が 0 で .k-detail-stage[data-f7-tone] が var(--k-f7-tone) を塗る。種別の札を字の値 data-tone で塗る所（下絵 6 か所）も 0 で kindTone(名前) で塗る", () => {
  const list = src("features/F4/ticket-list/ticket-list.css");
  expect(list).not.toMatch(/\.k-list-tag\[data-tone=/);
  expect(list).toMatch(/\.k-list-tag\[data-f7-tone\]\s*\{[^}]*background:\s*var\(--k-f7-tone\)/);
  const det = src("features/F4/create-ticket/ticket-detail.css");
  expect(det).not.toMatch(/\.k-detail-kind\[data-tone=/);
  expect(det).toMatch(/\.k-detail-kind\[data-f7-tone\]\s*\{[^}]*background:\s*var\(--k-f7-tone\)/);
  // 詳細の頭・F6 の段の札（.k-detail-stage）も鍵の CSS（data-stage）で塗らず、stageTone の答え（data-f7-tone）で塗る
  expect(det).not.toMatch(/\.k-detail-stage\[data-stage=/);
  expect(det).toMatch(/\.k-detail-stage\[data-f7-tone\]\s*\{[^}]*background:\s*var\(--k-f7-tone\)/);
  // 種別の札を字の値（data-tone="primary" ほか）で塗る所も 0（.k-detail-kind[data-tone=…] を消すと地が既定に倒れる）。
  //   下絵の 6 か所（F11 share/frame.tsx・mock f5 core-page・room-pages・f6 mocks・f7 saved・f9 ticket-mocks）は kindTone("名前") の答えで塗る
  const bad: string[] = [];
  for (const root of ["features", "components", "app"])
    for (const f of walk(join(WEB, root)))
      if (/className="k-(detail-kind|list-tag)"[^>]*data-tone=/.test(strip(readFileSync(f, "utf8"))))
        bad.push(relative(WEB, f));
  expect(bad).toEqual([]);
  for (const [f, name] of [
    ["features/F11/share/frame.tsx", "タスク"],
    ["app/(dev)/dev/mock/f5/states/core-page.tsx", "タスク"],
    ["app/(dev)/dev/mock/f5/states/room-pages.tsx", "タスク"],
    ["app/(dev)/dev/mock/f6/mocks.tsx", "タスク"],
    ["app/(dev)/dev/mock/f7/states/saved.tsx", "タスク"],
    ["app/(dev)/dev/mock/f9/ticket-mocks.tsx", "請求"],
  ] as const)
    expect(src(f), f).toMatch(
      new RegExp(`className="k-detail-kind"\\s+data-f7-tone=\\{\\s*kindTone\\(\\s*"${name}"\\s*\\)\\s*\\}`),
    );
});

test("K1439-ST-004 状態の札を塗るほかの所も決めは 1 つ。口の色の鍵 colorOf で決める所（K-1624）：概要の内訳（overview-data.ts）・スマホの自分に関わるものの行（mine-parts.tsx の MobileTicketRow は色の鍵を受け、mine-chips-slot.tsx が colorOf(r.stage) を渡す）・ガント（gantt-view.tsx が色の鍵と完了の印を運び、gantt-bar.tsx・gantt-inner.tsx・凡例 gantt-chart.tsx が同じ鍵で塗り、完了の薄い棒は状態の鍵 done で決める）。stageTone(名前, 鍵) を呼ぶ所：詳細の頭の段の札（detail-head.tsx の StagePill）・F6 の段の札（progress/views.tsx の StageTag・鍵の札・字の札の 3 か所）・下絵 f7/states/saved.tsx・会社の側の詳細の下絵の枠 F11 share/frame.tsx（字の鍵 awaiting_approval）", () => {
  expect(src("features/F7/overview/overview-data.ts")).toMatch(/color:\s*colorOf\(\s*s\s*\)/);
  const mine = src("features/F7/overview/mine-parts.tsx");
  expect(mine).toMatch(/color:\s*ColorKey/);
  expect(mine).toMatch(/<ColorTag\s+color=\{\s*color\s*\}/);
  expect(src("features/F7/due/mine-chips-slot.tsx")).toMatch(/color:\s*colorOf\(\s*r\.stage\s*\)/);
  expect(src("features/F4/create-ticket/detail-head.tsx")).toMatch(
    /data-f7-tone=\{\s*stageTone\(\s*stage\.name\s*,\s*stage\.key\s*\)\s*\}/,
  );
  const prog = src("features/F6/progress/views.tsx");
  expect(
    prog.match(/data-f7-tone=\{\s*stageTone\(\s*stage\.name\s*,\s*stage\.key\s*\)\s*\}/g)?.length ?? 0,
  ).toBeGreaterThanOrEqual(3);
  expect(src("app/(dev)/dev/mock/f7/states/saved.tsx")).toMatch(
    /data-f7-tone=\{\s*stageTone\(\s*stage\.name\s*,\s*stage\.key\s*\)\s*\}/,
  );
  // 会社の側のチケットの詳細の下絵の枠（F11 share/frame.tsx）は鍵を字の値で持つ（承認待ち）ので、名前と同じ鍵で stageTone を呼ぶ
  expect(src("features/F11/share/frame.tsx")).toMatch(
    /data-f7-tone=\{\s*stageTone\(\s*stage\s*,\s*"awaiting_approval"\s*\)\s*\}/,
  );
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

test("K1439-UI-001 下絵 tone-tags（幅 1440）：一覧の種別と状態の札はどれも data-f7-tone が kindTone・stageTone(名前) の答えで、地は --k-f7-tone", async ({
  page,
}) => {
  await guard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/mock/v104-controls/tone-tags"))?.status()).toBe(200);
  await expect(page.locator('[data-mock="tone-tags"]')).toBeVisible();
  const tags = page.locator(".k-list-tag");
  expect(await tags.count()).toBeGreaterThanOrEqual(4);
  const kinds = new Set(["タスク", "QA", "課題", "会議"]);
  for (const l of await tags.all()) {
    const t = await look(l);
    const name = (t.text ?? "").trim();
    expect(t.tone, name).toBe(kinds.has(name) ? kindTone(name) : stageTone(name));
    expect(t.bg, name).toBe(t.want);
  }
});

test("K1439-UI-002 下絵 v104-page の詳細の頭：種別「タスク」（色の値 #22345C）の札は名前の決めが勝って teal、地は --k-f7-tone", async ({
  page,
}) => {
  await guard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/mock/v104-detail/v104-page"))?.status()).toBe(200);
  const t = await look(page.locator('[data-part="kind"]').first());
  expect([t.text, t.tone]).toEqual(["タスク", "teal"]);
  expect(t.bg).toBe(t.want);
});

// ---- 本番 ----

test("K1439-UI-003 本番の一覧 /tickets?view=all（幅 1440）：種別 タスク teal・QA danger・課題 warning・会議 tertiary・自作の種別 neutral。状態は鍵で決まり（doing を「進めている」に名前を替えても indigo・done success・hold hold）、鍵の無い自作の段は neutral。札の地はどれも --k-f7-tone", async ({
  page,
}) => {
  const k = (name: string) => ({ id: `k-${name}`, name });
  const s = (name: string, key: string | null) => ({ id: `s-${name}`, name, key });
  const rows = [
    item(1, { kind: k("タスク"), stage: s("進めている", "doing") }),
    item(2, { kind: k("QA"), stage: s("完了", "done") }),
    item(3, { kind: k("課題"), stage: s("保留", "hold") }),
    item(4, { kind: k("会議"), stage: s("承認待ち", "awaiting_approval") }),
    item(5, { kind: k("自作の種別"), stage: s("自作の段", null) }),
  ];
  await mockList(page, { list: () => ok(rows, { next_cursor: null }) });
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(5);
  const want: [string, string][][] = [
    [
      ["タスク", "teal"],
      ["進めている", "indigo"],
    ],
    [
      ["QA", "danger"],
      ["完了", "success"],
    ],
    [
      ["課題", "warning"],
      ["保留", "hold"],
    ],
    [
      ["会議", "tertiary"],
      ["承認待ち", "warning"],
    ],
    [
      ["自作の種別", "neutral"],
      ["自作の段", "neutral"],
    ],
  ];
  for (const [i, pairs] of want.entries()) {
    const tags = rowsOf(page).nth(i).locator(".k-list-tag");
    await expect(tags).toHaveCount(2);
    for (const [j, [text, tone]] of pairs.entries()) {
      const t = await look(tags.nth(j));
      expect([t.text?.trim(), t.tone], `行 ${i + 1}`).toEqual([text, tone]);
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
  test(`K1439-UI-007 下絵 /dev/mock/f6/${id}（幅 1440）：詳細の頭とメニューの段の札（.k-detail-stage・鍵 data-stage を持つ物）はどれも data-f7-tone が stageTone(名前, 鍵) の答えで、地は --k-f7-tone`, async ({
    page,
  }) => {
    await guard(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    expect((await page.goto(`/dev/mock/f6/${id}`))?.status()).toBe(200);
    const tags = page.locator(".k-detail-stage[data-stage]");
    await expect(tags.first()).toBeVisible();
    for (const l of await tags.all()) {
      const t = await look(l);
      const key = await l.getAttribute("data-stage");
      const name = (t.text ?? "").trim();
      expect(t.tone, `${name}（${key}）`).toBe(stageTone(name, key));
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
