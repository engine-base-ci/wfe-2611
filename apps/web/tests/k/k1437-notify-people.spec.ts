// K-1437「作ったことを知らせる人：候補と付けた札をその人の色に・候補を固定の格子に・四角は字の 1 行目の真ん中（R5・D-128.194）」の画面の試験（実 Chrome）。
//   決め：候補の四角と付けた札を、その人の色（D-128.189・components/k/tone.ts の personTone）の人の丸（Avatar）と淡い面（PersonTag）で出す。
//   候補は固定の格子（列の幅を名前の長さで動かさない）・同じ列の四角の左端がそろう・四角は字の 1 行目の真ん中（design-system §9・1px 以内）。
//   正の絵：/dev/mock/v104-controls/create-notify（D2 の下絵・写し .ticket-flow/out/v1.0.4/controls/shots/create-notify-1440-light.png・-375-light.png）。
//   v1.0.4 の下絵の置き場 7 つ（v104-controls・v104-detail・v104-fold・v104-loading・v104-notion・v104-notion-bands・v104-pages）の丸・四角はこの葉が測る（tests/_lib/choice-leaf.ts の MOCK_OWNERS と、notify-picker.tsx・notion-parts.tsx の受け持ち・CS-D の決めと PM の決め 2026-12-03）。
//   本番の画面の口は網の手前で差し替える（tests/k/create-mock.ts）。人の一覧の口だけ、下絵と同じ 7 人の答えに替える（後から足した route が先に当たる）。
//   固定の待ちは使わない。行 ID は 11_tickets/K-1437.md の表。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { expectArrived } from "../_lib/arrive";
import { choiceAlignLines, choiceAlignOf } from "../_lib/choice-align.mjs";
import {
  CHOICE_FILES,
  directIn,
  filesOf,
  LEAVES,
  markOf,
  measurePage,
  missingFiles,
  MOCK_OWNERS,
  pageName,
  pageReaches,
  pagesOf,
  ROOT,
  usesChoiceParts,
} from "../_lib/choice-leaf";
import { initialOf, personTone } from "../../components/k/tone";
import { BOSS, MATE, MEMBERS, fillRequired, loaded, mockCreate, openCreate, overflowX } from "./create-mock";
import { matchMock } from "./stage2-match";

const ME_LEAF = "K-1437" as const;
const PICKER = "apps/web/features/F4/create-ticket/notify-picker.tsx";
/** v1.0.4 の下絵の置き場（この葉が測る） */
const NOTION = "apps/web/features/F4/doc/notion/notion-parts.tsx";
const V104 = [
  "v104-controls",
  "v104-detail",
  "v104-fold",
  "v104-loading",
  "v104-notion",
  "v104-notion-bands",
  "v104-pages",
] as const;
const people = (page: Page) => page.getByRole("group", { name: "知らせる人の候補" });
const tags = (page: Page) => page.getByRole("list", { name: "知らせる人" });

/** 下絵（data.ts の PEOPLE）と同じ名前の 7 人。id は uuid（人の色は id から決まるので、下絵とは色が違ってよい） */
const SEVEN = ["高本 聖斗", "佐藤 美咲", "鈴木 一郎", "山田 花子", "田中 健", "伊藤 亮", "渡辺 さくら"].map(
  (name, i) => ({
    id: `11111111-0000-4000-8000-0000000014${String(i + 10)}`,
    display_name: name,
    kind_id: "human",
    deleted_at: null,
    suspended_at: null,
  }),
);
/** 名前の長さだけを替えた 7 人（列の幅が名前で動かないことを見る） */
const SEVEN_LONG = SEVEN.map((p, i) => ({
  ...p,
  display_name: i % 2 ? `${p.display_name}（経理と請求の窓口・長い名前）` : p.display_name,
}));

async function withPeople(page: Page, rows: typeof SEVEN) {
  await page.route(
    (u) => new URL(u).pathname === "/api/v1/members",
    (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ data: rows, meta: { limit: 200 } }),
      }),
  );
}
async function openWith(page: Page, rows: typeof SEVEN | null, width = 1440) {
  const m = await mockCreate(page);
  if (rows) await withPeople(page, rows);
  await openCreate(page, width);
  await loaded(page);
  await expect(people(page).getByRole("checkbox")).toHaveCount(rows ? rows.length : MEMBERS.length);
  return m;
}

/** 候補の格子：列の幅（px の並び）と、四角ごとの左端・その四角を包む行の左端 */
const grid = (page: Page) =>
  page.locator(".k-create-people").evaluate((g) => {
    const cs = getComputedStyle(g);
    return {
      display: cs.display,
      tracks: cs.gridTemplateColumns
        .split(/\s+/)
        .filter(Boolean)
        .map((v) => parseFloat(v)),
      boxes: [...g.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map((b) => {
        const row = (b.closest("label") ?? b).getBoundingClientRect();
        return { box: b.getBoundingClientRect().left, row: row.left, width: row.width };
      }),
    };
  });

test("K1437-UI-001 候補の人の丸（本番の作る画面・幅 1440）：候補の四角 3 つの行に人の丸（.k-person-avatar）が 1 つずつ在り、丸の色の段（data-f7-tone）はその人の id の personTone・丸の字は名前の頭文字。四角の名前（読み上げ）は名前のまま（丸の字を含まない）", async ({
  page,
}) => {
  await openWith(page, null);
  for (const p of MEMBERS) {
    const box = people(page).getByRole("checkbox", { name: p.display_name, exact: true });
    await expect(box).toHaveCount(1);
    const av = box.locator("xpath=ancestor::label[1]").locator(".k-person-avatar");
    await expect(av).toHaveCount(1);
    await expect(av).toHaveAttribute("data-f7-tone", personTone(p.id));
    await expect(av).toHaveText(initialOf(p.display_name));
    await expect(av).toHaveAttribute("aria-hidden", "true");
  }
});

test("K1437-UI-002 付けた札（本番・幅 1440）：佐藤の四角を入れると「知らせる人」の一覧に札（.k-person-tag）が 1 つ出て、札の色の段は佐藤の personTone・中に同じ色の人の丸・字「佐藤」・ボタン「佐藤 を外す」。札の地の色はその色の段の淡い面（--k-f7-tone-soft）。前の札（.k-create-chip）は無い", async ({
  page,
}) => {
  await openWith(page, null);
  await people(page).getByRole("checkbox", { name: "佐藤", exact: true }).check();
  const items = tags(page).getByRole("listitem");
  await expect(items).toHaveCount(1);
  const tag = items.locator(".k-person-tag");
  await expect(tag).toHaveAttribute("data-f7-tone", personTone(BOSS));
  await expect(tag.locator(".k-person-avatar")).toHaveAttribute("data-f7-tone", personTone(BOSS));
  await expect(tag).toContainText("佐藤");
  await expect(tag.getByRole("button", { name: "佐藤 を外す", exact: true })).toBeVisible();
  const bg = await tag.evaluate((el) => {
    const probe = document.createElement("span");
    probe.style.background = "var(--k-f7-tone-soft)";
    el.appendChild(probe);
    const want = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { got: getComputedStyle(el).backgroundColor, want };
  });
  expect(bg.want, "色の段の淡い面が無い").not.toBe("rgba(0, 0, 0, 0)");
  expect(bg.got).toBe(bg.want);
  await expect(page.locator(".k-create-chip")).toHaveCount(0);
});

test("K1437-UI-003 札の「外す」（本番）：佐藤と山田を入れて「佐藤 を外す」を押すと、札は山田の 1 つになり佐藤の四角は外れる。外すボタンの押せる箱は 24px 以上。作ると作る口の notify_member_ids は山田の id だけ", async ({
  page,
}) => {
  const m = await openWith(page, null);
  await fillRequired(page);
  await people(page).getByRole("checkbox", { name: "佐藤", exact: true }).check();
  await people(page).getByRole("checkbox", { name: "山田", exact: true }).check();
  await expect(tags(page).getByRole("listitem")).toHaveCount(2);
  const x = tags(page).getByRole("button", { name: "佐藤 を外す", exact: true });
  const box = await x.boundingBox();
  expect(box?.width ?? 0, "外すボタンの幅").toBeGreaterThanOrEqual(24);
  expect(box?.height ?? 0, "外すボタンの高さ").toBeGreaterThanOrEqual(24);
  await x.click();
  await expect(tags(page).getByRole("listitem")).toHaveCount(1);
  await expect(tags(page)).toContainText("山田");
  await expect(people(page).getByRole("checkbox", { name: "佐藤", exact: true })).not.toBeChecked();
  await page.getByRole("button", { name: "作る", exact: true }).click();
  await expectArrived(page, /\/tickets\/[0-9a-f-]+$/);
  await expect.poll(() => m.creates[0]?.["notify_member_ids"]).toEqual([MATE]);
});

for (const w of [375, 768, 1440] as const)
  test(`K1437-UI-004 固定の格子（本番・7 人・幅 ${w}）：候補の箱は display: grid で列が 2 つ以上・列の幅はどれも同じ（1px 以内）。四角は列ごとに左端がそろい（1px 以内）、使っている列の数は min(人の数, 列の数)。行は自分の列からはみ出さない`, async ({
    page,
  }) => {
    await openWith(page, SEVEN, w);
    const g = await grid(page);
    expect(g.display).toBe("grid");
    expect(g.tracks.length, "列の数").toBeGreaterThanOrEqual(2);
    const t0 = g.tracks[0]!;
    for (const t of g.tracks) expect(Math.abs(t - t0), `列の幅 ${g.tracks.join("・")}`).toBeLessThanOrEqual(1);
    const cols = new Map<number, number[]>();
    for (const b of g.boxes) {
      const key = [...cols.keys()].find((k) => Math.abs(k - b.row) <= 1) ?? b.row;
      cols.set(key, [...(cols.get(key) ?? []), b.box]);
      expect(b.width, "行が列の幅を超える").toBeLessThanOrEqual(t0 + 1);
    }
    expect(cols.size, "使っている列の数").toBe(Math.min(SEVEN.length, g.tracks.length));
    for (const [, lefts] of cols)
      expect(Math.max(...lefts) - Math.min(...lefts), "同じ列の四角の左端").toBeLessThanOrEqual(1);
    expect(await overflowX(page), "横のはみ出し").toBe(0);
  });

test("K1437-UI-005 列の幅は名前の長さで動かない（本番・幅 1440・375）：名前を長くした 7 人でも、列の幅の並び（grid-template-columns）が短い名前の 7 人と同じ（1px 以内）", async ({
  page,
}) => {
  for (const w of [1440, 375] as const) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await openWith(page, SEVEN, w);
    const short = (await grid(page)).tracks;
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await openWith(page, SEVEN_LONG, w);
    const long = (await grid(page)).tracks;
    expect(long.length, `幅 ${w}：列の数`).toBe(short.length);
    long.forEach((t, i) => expect(Math.abs(t - short[i]!), `幅 ${w}：列 ${i + 1}`).toBeLessThanOrEqual(1));
  }
});

for (const w of [375, 768, 1440] as const)
  test(`K1437-UI-009 横の溢れを数で測る（本番・長い名前の 7 人・札 2 つ・幅 ${w}）：長い名前の 2 人の四角を入れて札を 2 つ出した形で、頁の document.documentElement.scrollWidth − clientWidth が 0`, async ({
    page,
  }) => {
    await openWith(page, SEVEN_LONG, w);
    const boxes = people(page).getByRole("checkbox");
    await boxes.nth(1).check();
    await boxes.nth(3).check();
    await expect(tags(page).getByRole("listitem")).toHaveCount(2);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `幅 ${w} の横の溢れ（px）`).toBe(0);
  });

test('K1437-UI-006 四角は字の 1 行目の真ん中（本番・長い名前の 7 人・幅 375 と 1440）：候補の四角（data-choice="f4-notify-picker"）だけを残して測り（ほかの四角は見えなくする）、印の縦の真ん中・同じ並びの左端・印と字の間の 1px 超えが 0。測った四角は 7 個（字が 2 行に折れた行も 1 行目にそろう）', async ({
  page,
}) => {
  for (const w of [375, 1440] as const) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await openWith(page, SEVEN_LONG, w);
    await page.evaluate(() => {
      const SEL = 'input[type="checkbox"], input[type="radio"], [role="checkbox"], [role="radio"], [role="switch"]';
      for (const el of document.querySelectorAll<HTMLElement>(SEL))
        if (el.closest("[data-choice]")?.getAttribute("data-choice") !== "f4-notify-picker")
          el.style.setProperty("visibility", "hidden", "important");
    });
    const r = await choiceAlignOf(page);
    expect(r.bad, choiceAlignLines(r, `作る画面@${w}`).join("\n")).toEqual([]);
    expect(r.measured, `幅 ${w}：測った四角の数`).toBe(SEVEN_LONG.length);
  }
});

const NOTIFY_PAIRS: FidelityPair[] = [
  {
    name: "people",
    role: "people",
    canvas: ".k-create-people",
    app: ".k-create-people",
    props: ["display", "row-gap", "column-gap", "margin-top"],
  },
  {
    name: "cand",
    role: "cand",
    canvas: ".k-create-people > :nth-child(2)",
    app: ".k-create-people > :nth-child(2)",
    props: ["width", "height", "font-size", "texts"],
  },
  {
    name: "avatar",
    role: "avatar",
    canvas: ".k-create-people > :nth-child(2) .k-person-avatar",
    app: ".k-create-people > :nth-child(2) .k-person-avatar",
    props: ["width", "height", "border-top-left-radius", "font-size", "color"],
  },
  {
    name: "tag",
    role: "tag",
    canvas: "[aria-label='知らせる人'] > li:first-child .k-person-tag",
    app: "[aria-label='知らせる人'] > li:first-child .k-person-tag",
    props: ["height", "border-top-left-radius", "font-size", "texts"],
  },
  {
    name: "chips",
    role: "chips",
    canvas: "[aria-label='知らせる人']",
    app: "[aria-label='知らせる人']",
    props: ["column-gap", "margin-top"],
  },
];
for (const w of [375, 1440] as const)
  test(`K1437-UI-007 下絵との突き合わせ（幅 ${w}）：候補の格子・2 人目の候補の行と人の丸・1 つ目の札の値が下絵 /dev/mock/v104-controls/create-notify と同じ（色は人の id で違うので比べない・写し create-notify-${w}-light.png）`, async ({
    browser,
  }) => {
    const { rows, bad } = await matchMock(
      browser,
      "create-notify",
      w,
      async (page) => {
        await openWith(page, SEVEN, w);
        for (const n of ["佐藤 美咲", "山田 花子", "伊藤 亮"])
          await people(page).getByRole("checkbox", { name: n, exact: true }).check();
        await expect(tags(page).getByRole("listitem")).toHaveCount(3);
      },
      { base: "/dev/mock/v104-controls", pairs: NOTIFY_PAIRS, blur: true },
    );
    expect(rows.length, `幅 ${w}：比べた値が 0 件`).toBeGreaterThan(0);
    expect(bad, bad.join("\n")).toEqual([]);
  });

// ---------------------------------------------------------------- 受け持ちの表（tests/_lib/choice-leaf.ts）と字の検査

test("K1437-SRC-001 受け持ちの表：LEAVES に K-1437 が在り、v1.0.4 の下絵の置き場 7 つ（v104-controls・v104-detail・v104-fold・v104-loading・v104-notion・v104-notion-bands・v104-pages）の受け持ちは K-1437 で、どれもフォルダ（page.tsx）が在る。K-1437 のファイルは notify-picker.tsx（mark f4-notify-picker・数える頁は /dev/mock/v104-controls）と notion-parts.tsx（mark notion-check・数える頁は /dev/mock/v104-notion）の 2 つ", () => {
  expect(LEAVES).toContain(ME_LEAF);
  for (const flow of V104) {
    expect(MOCK_OWNERS[flow], flow).toBe(ME_LEAF);
    expect(existsSync(join(ROOT, `apps/web/app/(dev)/dev/mock/${flow}/page.tsx`)), flow).toBe(true);
  }
  expect(
    Object.keys(MOCK_OWNERS)
      .filter((f) => f.startsWith("v104-"))
      .sort(),
    "v104 の置き場はこの 7 つだけ",
  ).toEqual([...V104].sort());
  expect(filesOf(ME_LEAF)).toEqual([NOTION, PICKER].sort());
  const e = CHOICE_FILES[PICKER]!;
  expect(e.leaf).toBe(ME_LEAF);
  expect(markOf(PICKER)).toBe("f4-notify-picker");
  expect(e.pages[0]).toEqual({ kind: "mock", flow: "v104-controls" });
  expect(existsSync(join(ROOT, "apps/web/app/(dev)/dev/mock/v104-controls/page.tsx"))).toBe(true);
  const n = CHOICE_FILES[NOTION]!;
  expect(n.leaf).toBe(ME_LEAF);
  expect(markOf(NOTION)).toBe("notion-check");
  expect(n.pages[0]).toEqual({ kind: "mock", flow: "v104-notion" });
  expect(readFileSync(join(ROOT, NOTION), "utf8")).toMatch(/data-choice=["']notion-check["']/);
  expect(pageReaches({ kind: "mock", flow: "v104-notion" }, NOTION)).toBe(true);
});

test('K1437-SRC-002 notify-picker.tsx：丸・四角の直書きが 0 か所・共通の部品 Checkbox で描き data-choice="f4-notify-picker" を持つ。人の丸と札は @/components/k の部品（Avatar か Face、PersonTag）を import して使い、色の段（data-f7-tone）と色の名前（teal・indigo など）を自分で書かない。前の札の class k-create-chip を使わない。測る頁 /dev/mock/v104-controls からこのファイルに届く', () => {
  expect(directIn([PICKER])).toEqual([]);
  expect(usesChoiceParts(PICKER)).toBe(true);
  const src = readFileSync(join(ROOT, PICKER), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
  expect(src).toMatch(/data-choice=["']f4-notify-picker["']/);
  expect(src).toMatch(/import\s*\{[^}]*\bPersonTag\b[^}]*\}\s*from\s*["']@\/components\/k["']/);
  expect(src).toMatch(/import\s*\{[^}]*\b(Avatar|Face)\b[^}]*\}\s*from\s*["']@\/components\/k["']/);
  expect(src).not.toMatch(/data-f7-tone|personTone|["'](teal|indigo|lavender|amber|coral|sage)["']/);
  expect(src).not.toMatch(/k-create-chip\b(?!s)/);
  expect(pageReaches({ kind: "mock", flow: "v104-controls" }, PICKER)).toBe(true);
});

test("K1437-SRC-003 create-ticket.css の .k-create-people は固定の格子：display: grid と grid-template-columns の repeat(auto-fill, minmax(…, 1fr))。最小の幅は正本のトークン（var(--k-…)）だけで書き、生の px を書かない。flex-wrap を持たない", () => {
  const css = readFileSync(join(ROOT, "apps/web/features/F4/create-ticket/create-ticket.css"), "utf8").replace(
    /\/\*[\s\S]*?\*\//g,
    "",
  );
  const body = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)]
    .filter((m) => m[1]!.split(",").some((s) => s.trim() === ".k-create-people"))
    .map((m) => m[2]!)
    .join(";");
  expect(body).toMatch(/display:\s*grid/);
  const cols = /grid-template-columns:\s*([^;]+);/.exec(body)?.[1] ?? "";
  expect(cols).toMatch(/^repeat\(auto-fill,\s*minmax\(.+,\s*1fr\)\)$/);
  expect(cols).not.toMatch(/\d+px/);
  expect(cols).toMatch(/var\(--k-/);
  expect(body).not.toMatch(/flex-wrap/);
});

for (const { page: cp, files, why } of pagesOf(ME_LEAF))
  test(`K1437-UI-008 ${pageName(cp)}（${why}）：${cp.kind === "mock" ? "索引のリンクの先の全部の状態を" : "頁を"}幅 1440 と 375 で、この葉の印（v104 の置き場 7 つの mark の無い印と、知らせる人の四角・Notion の本文の確認項目の四角）だけを測り、印の縦の真ん中・同じ並びの左端・印と字の間の 1px 超えが 0。数えるファイルの印（data-choice の mark）が幅 1440 で 1 個以上`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    const r = await measurePage(page, cp, ME_LEAF);
    test.info().annotations.push({ type: "測った印", description: `${r.pages} 状態・${JSON.stringify(r.seen)}` });
    expect(r.bad, r.bad.join("\n")).toEqual([]);
    const miss = missingFiles(files, r.seen);
    expect(miss, `${pageName(cp)} に印が 1 個も出ないファイル：\n${miss.join("\n")}`).toEqual([]);
  });
