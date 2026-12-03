// K-1439「状態・種別の色の決めを components/k/tone.ts 1 か所に」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   何にどの色の段を使うかは tone.ts の stageTone(name, key)・kindTone(name, color) だけ（D-128.190）。画面ごとの表（STAGE_TONE・KIND_TONE・色の値の表）を持たない。
//   的：下絵の置き場 /dev/mock/v104-controls/tone-tags と /dev/mock/v104-detail/v104-page（下絵）、本番の /tickets?view=all（口は list-mock の差し替え）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { kindTone, stageTone } from "../../components/k/tone";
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

test("K1439-ST-001 状態・種別の段の表（const STAGE_TONE・const KIND_TONE・種別の色の値 #RRGGBB → 段の表）が components/k/tone.ts の外の features・components・app に 0 件（お知らせの種類の表 features/F12/help/views.tsx の KIND_TONE は種別でないので除く）", () => {
  const bad: string[] = [];
  for (const root of ["features", "components", "app"])
    for (const f of walk(join(WEB, root))) {
      const rel = relative(WEB, f);
      if (rel === "components/k/tone.ts" || rel === "features/F12/help/views.tsx") continue;
      const c = strip(readFileSync(f, "utf8"));
      if (/\bconst (STAGE_TONE|KIND_TONE)\b/.test(c)) bad.push(`${rel}：表`);
      if (
        /"#[0-9A-Fa-f]{6}":\s*"(teal|warning|lavender|primary|indigo|amber|coral|sage|plum|teal-light|tertiary)"/.test(
          c,
        )
      )
        bad.push(`${rel}：色の値の表`);
    }
  expect(bad).toEqual([]);
});

test("K1439-ST-002 読む所：F7 overview/head.tsx は STAGE_TONE・KIND_TONE・Tone を tone.ts から書き出し直すだけ。一覧（list-table.tsx）は stageTone(…name, …key) と kindTone(…name)、詳細の頭（detail-head.tsx）は kindTone(kind.name, kind.color)、カレンダー（calendar-view.tsx）は kindTone・stageTone を呼び、既定の teal に倒さない", () => {
  const head = src("features/F7/overview/head.tsx");
  expect(head).toMatch(/export\s*\{[^}]*\bSTAGE_TONE\b[^}]*\}\s*from\s*"@\/components\/k\/tone"/);
  expect(head).toMatch(/export\s*\{[^}]*\bKIND_TONE\b[^}]*\}\s*from\s*"@\/components\/k\/tone"/);
  expect(head).not.toMatch(/export type Tone\s*=/);
  const list = src("features/F4/ticket-list/list-table.tsx");
  expect(list).toMatch(/stageTone\(\s*row\.stage\.name\s*,\s*row\.stage\.key\s*\)/);
  expect(list).toMatch(/kindTone\(\s*row\.kind\.name\s*\)/);
  expect(list).not.toMatch(/data-tone=/);
  const detail = src("features/F4/create-ticket/detail-head.tsx");
  expect(detail).toMatch(/kindTone\(\s*kind\.name\s*,\s*kind\.color\s*\)/);
  expect(detail).not.toMatch(/toneOf\(/);
  const cal = src("features/F7/calendar/calendar-view.tsx");
  expect(cal).toMatch(/kindTone\(/);
  expect(cal).toMatch(/stageTone\(/);
  expect(cal).not.toMatch(/\?\?\s*"teal"/);
});

test("K1439-ST-003 札の CSS：ticket-list.css に .k-list-tag[data-tone=…] の規則が 0 で .k-list-tag[data-f7-tone] が var(--k-f7-tone) を塗る。ticket-detail.css に .k-detail-kind[data-tone=…] が 0 で .k-detail-kind[data-f7-tone] が var(--k-f7-tone) を塗る", () => {
  const list = src("features/F4/ticket-list/ticket-list.css");
  expect(list).not.toMatch(/\.k-list-tag\[data-tone=/);
  expect(list).toMatch(/\.k-list-tag\[data-f7-tone\]\s*\{[^}]*background:\s*var\(--k-f7-tone\)/);
  const det = src("features/F4/create-ticket/ticket-detail.css");
  expect(det).not.toMatch(/\.k-detail-kind\[data-tone=/);
  expect(det).toMatch(/\.k-detail-kind\[data-f7-tone\]\s*\{[^}]*background:\s*var\(--k-f7-tone\)/);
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
