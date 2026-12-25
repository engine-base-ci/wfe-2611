// K-1438「人の色を personTone 1 つに：外枠の自分の丸・一覧の担当者の丸・概要の更新の丸・お知らせの丸」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   人の色は人の id から 6 色を自動で決め、どの画面でも同じ人は同じ色（D-128.189・answer=0f402996b8ef）。決めは components/k/tone.ts の personTone だけ。
//   的：下絵の置き場 /dev/mock/v104-controls/people-colors（K-1434 が運ぶ）と、本番の /tickets?view=all（口は list-mock の差し替え）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { personTone } from "../../components/k/tone";
import { ME, item, mockList, ok, open, rowsOf } from "./list-mock";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SATO = "11111111-0000-4000-8000-000000000003";
const PERSON_TONES = ["teal", "indigo", "lavender", "amber", "coral", "sage"];

const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return walk(p);
    return /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

/** 丸の data-f7-tone・塗り・字の色と、同じ要素の上で解いた --k-f7-tone・--k-on-primary */
const look = (l: Locator) =>
  l.evaluate((el) => {
    const probe = (v: string) => {
      const s = document.createElement("span");
      s.style.color = `var(${v})`;
      el.appendChild(s);
      const c = getComputedStyle(s).color;
      s.remove();
      return c;
    };
    const cs = getComputedStyle(el);
    return {
      tone: el.getAttribute("data-f7-tone"),
      bg: cs.backgroundColor,
      fg: cs.color,
      want: probe("--k-f7-tone"),
      white: probe("--k-on-primary"),
      text: el.textContent,
    };
  });

async function guard(page: Page): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "" }));
}

// ---- ファイルの突き合わせ ----

test("K1438-ST-001 人の色の別の決め（PERSON_TONES・PEOPLE_TONES・toneOfPerson）が components/k/tone.ts の外の features・components・app に 0 件", () => {
  const bad: string[] = [];
  for (const root of ["features", "components", "app"])
    for (const f of walk(join(WEB, root))) {
      const rel = relative(WEB, f);
      if (rel === "components/k/tone.ts") continue;
      if (/\b(PERSON_TONES|PEOPLE_TONES|toneOfPerson)\b/.test(strip(readFileSync(f, "utf8")))) bad.push(rel);
    }
  expect(bad).toEqual([]);
});

test("K1438-ST-002 概要の更新（F7 overview-data.ts）・お知らせ（F7 notice-text.ts）・外枠（components/k/shell.tsx）・一覧（F4 list-table.tsx）は personTone を tone.ts から読む", () => {
  for (const f of [
    "features/F7/overview/overview-data.ts",
    "features/F7/notice/notice-text.ts",
    "components/k/shell.tsx",
    // 一覧は人の丸の部品 Avatar を使い、色はその部品（chip.tsx）が決める（K-1675）
    "components/k/chip.tsx",
  ]) {
    const src = strip(readFileSync(join(WEB, f), "utf8"));
    expect(src, f).toMatch(/import\s*\{[^}]*\bpersonTone\b[^}]*\}\s*from\s*"(@\/components\/k\/tone|\.\/tone)"/);
    expect(src, f).toMatch(/personTone\(/);
  }
  const list = strip(readFileSync(join(WEB, "features/F4/ticket-list/list-table.tsx"), "utf8"));
  expect(list).toMatch(/import\s*\{[^}]*\bAvatar\b[^}]*\}\s*from\s*"@\/components\/k"/);
  expect(list).toMatch(/<Avatar\s+id=/);
});

test("K1438-ST-003 本番の外枠（features/F4/create-ticket/ticket-shell.tsx）は口 getShell の member.id を Shell の member に渡す", () => {
  const src = strip(readFileSync(join(WEB, "features/F4/create-ticket/ticket-shell.tsx"), "utf8"));
  expect(src).toMatch(/member=\{\{[\s\S]*?\bid:\s*data\.member\.id\b[\s\S]*?\}\}/);
  expect(src).toMatch(/member\.id/);
});

// ---- 下絵 ----

test("K1438-UI-001 下絵 people-colors（幅 1440・375）：外枠の自分の丸は personTone(taka)・一覧の担当者の丸「高」は personTone(taka)・「佐」は personTone(sato)。どの丸も塗りは --k-f7-tone で字は on-primary", async ({
  page,
}) => {
  await guard(page);
  for (const w of [1440, 375]) {
    await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
    expect((await page.goto("/dev/mock/v104-controls/people-colors"))?.status()).toBe(200);
    await expect(page.locator('[data-mock="people-colors"]')).toBeVisible();
    const me = await look(page.locator(".k-bar .k-me .k-avatar").first());
    expect(me.tone, `幅 ${w} 外枠`).toBe(personTone("taka"));
    expect(me.bg).toBe(me.want);
    expect(me.fg).toBe(me.white);
    if (w === 375) continue;
    const avs = page.locator(".k-list-who .k-person-avatar");
    expect(await avs.count()).toBeGreaterThanOrEqual(2);
    for (const l of await avs.all()) {
      const a = await look(l);
      expect(PERSON_TONES).toContain(a.tone);
      expect(a.bg).toBe(a.want);
      expect(a.fg).toBe(a.white);
      if (a.text === "高") expect(a.tone).toBe(personTone("taka"));
      if (a.text === "佐") expect(a.tone).toBe(personTone("sato"));
    }
  }
});

test("K1438-UI-005 下絵の外枠 f9・f10（幅 1440）：見る人の id は PERSON_ID の表（suzu→suzuki・taka→taka）で、外枠の自分の丸は personTone(その id) で塗りは --k-f7-tone。メンバーの頁（f10 mb-list）の同じ人の行の丸と同じ色", async ({
  page,
}) => {
  await guard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  const meOf = async (path: string) => {
    expect((await page.goto(path))?.status(), path).toBe(200);
    const m = await look(page.locator(".k-bar .k-me .k-avatar").first());
    expect(m.bg, `${path} 外枠の塗り`).toBe(m.want);
    return m;
  };
  // 鈴木さんが見る形（f9 は自分の棚・f10 は権限の無い頁）：suzu ではなくメンバーの行の id suzuki の色
  for (const path of ["/dev/mock/f9/kn-raise-waiting", "/dev/mock/f10/mb-no-access"]) {
    const m = await meOf(path);
    expect([m.tone, m.text], path).toEqual([personTone("suzuki"), "鈴"]);
  }
  // 高本さんが見るメンバーの頁：外枠の丸と、行の丸（高本・鈴木）が同じ id の色
  const taka = await meOf("/dev/mock/f10/mb-list");
  expect(taka.tone).toBe(personTone("taka"));
  const rowTone = (name: string) =>
    page.locator(".k-f10m-row").filter({ hasText: name }).first().locator(".k-inv-avatar").getAttribute("data-f7-tone");
  expect(await rowTone("高本 聖斗")).toBe(taka.tone);
  expect(await rowTone("鈴木 一郎")).toBe(personTone("suzuki"));
});

// ---- 本番 ----

test("K1438-UI-002 本番の一覧 /tickets?view=all（幅 1440）：外枠の自分の丸は personTone(getShell の member.id)、担当者が自分の行の丸も同じ色、佐藤の行の丸は personTone(佐藤の id)。担当者の無い行は丸を出さない", async ({
  page,
}) => {
  await mockList(page, {
    list: () =>
      ok([item(1), item(2, { assignee: { id: SATO, display_name: "佐藤" } }), item(3, { assignee: null })], {
        next_cursor: null,
      }),
  });
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  // 外枠の丸の id は一覧とは別の口 getShell の答えから来るので、答えが丸に映るのを待ってから読む
  await expect(page.locator(".k-bar .k-me .k-avatar").first()).toHaveAttribute("data-f7-tone", personTone(ME));
  const me = await look(page.locator(".k-bar .k-me .k-avatar").first());
  expect(me.tone).toBe(personTone(ME));
  expect(me.bg).toBe(me.want);
  const row1 = await look(rowsOf(page).nth(0).locator(".k-list-who .k-person-avatar"));
  expect([row1.tone, row1.text]).toEqual([personTone(ME), "高"]);
  expect(row1.bg).toBe(me.bg);
  // 担当は丸（24）と普通の字の名前。名前は色つきの札に入れない（札は種別と状態だけ・K-1675・T-69）
  const who = rowsOf(page).nth(1).locator(".k-list-who");
  await expect(who).toHaveText("佐佐藤");
  await expect(who.locator(".k-person-tag")).toHaveCount(0);
  expect(await who.locator(".k-person-avatar").boundingBox()).toMatchObject({ width: 24, height: 24 });
  const row2 = await look(rowsOf(page).nth(1).locator(".k-list-who .k-person-avatar"));
  expect([row2.tone, row2.text]).toEqual([personTone(SATO), "佐"]);
  expect(row2.bg).toBe(row2.want);
  await expect(rowsOf(page).nth(2).locator(".k-list-who .k-person-avatar")).toHaveCount(0);
});

test("K1438-UI-003 外枠の member に id が無い（下絵・getShell が id を返さない）：自分の丸は data-f7-tone を持たず（人の色を当て推量しない）、頭文字「高」を出す", async ({
  page,
}) => {
  await guard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/k/shell"))?.status()).toBe(200);
  const av = page.locator(".k-bar .k-me .k-avatar").first();
  await expect(av).toHaveText("高");
  await expect(av).not.toHaveAttribute("data-f7-tone", /.*/);
});

for (const w of [375, 768, 1440] as const)
  test(`K1438-UI-004 横の溢れを数で測る（本番の一覧 /tickets?view=all・人の丸つきの 3 行・幅 ${w}）：外枠の自分の丸が人の色になった後で、頁の document.documentElement.scrollWidth − clientWidth が 0`, async ({
    page,
  }) => {
    await mockList(page, {
      list: () =>
        ok([item(1), item(2, { assignee: { id: SATO, display_name: "佐藤" } }), item(3, { assignee: null })], {
          next_cursor: null,
        }),
    });
    await open(page, "/tickets?view=all", w);
    await expect(rowsOf(page)).toHaveCount(3);
    await expect(page.locator(".k-bar .k-me .k-avatar").first()).toHaveAttribute("data-f7-tone", personTone(ME));
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `幅 ${w} の横の溢れ（px）`).toBe(0);
  });
