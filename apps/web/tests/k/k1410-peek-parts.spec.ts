// K-1410「v1.0.4 の部品：チケットの 3 段の窓（features/F4/ticket-peek）と概要のグループを選ぶ札（features/F7/overview/pick-group）と、
//   下絵の置き場 /dev/mock/v104-detail（12 状態）を本線に入れる」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/v104-detail。部品は口を呼ばない。動き（次の段へ・閉じる）は部品の中に 1 つだけで、置き場は行き先だけを渡す。
//   画面に出す字と並びは下絵が正（d/v104-detail-mock の写し .ticket-flow/out/v1.0.4/flow/shots/v104-*）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import {
  closeBtn,
  expandBtn,
  expectClosed,
  expectPeek,
  head,
  moreBtn,
  moveLink,
  overflowX,
  peek,
  rectOf,
  scrollInside,
} from "./peek-kit";
import { expectArrived } from "../_lib/arrive";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const MOCK = join(WEB, "app/(dev)/dev/mock/v104-detail");
const BASE = "/dev/mock/v104-detail";
const WIDTHS = [375, 768, 1440] as const;
/** 状態と持ち主の葉（v1.0.4 の CS-B の切り方）。読み込み中の状態（R9・R13）は別の置き場 v104-loading（CS-A の葉）にあり、ここには無い */
const OWNER: Readonly<Record<string, string>> = {
  "v104-peek-mine": "K-1411",
  "v104-peek-all": "K-1415",
  "v104-peek-calendar": "K-1412",
  "v104-peek-gantt": "K-1412",
  "v104-peek-center": "K-1411",
  "v104-page": "K-1410",
  "v104-list": "K-1411",
  "v104-hover-list": "K-1413",
  "v104-hover-peek": "K-1413",
  "v104-hover-center": "K-1413",
  "v104-overview-empty": "K-1414",
  "v104-overview-none": "K-1414",
};
const SIDE = ["v104-peek-mine", "v104-peek-all", "v104-peek-calendar", "v104-peek-gantt"] as const;
const TITLE = "セイコー商事の 11 月分の請求書を送る";

const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** 口を呼ばない：網の手前で口を 599・本人の Bridge（127.0.0.1:38617）は 404。呼ばれた口を数えて返す */
async function guard(page: Page): Promise<string[]> {
  const calls: string[] = [];
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => {
    calls.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return route.fulfill({ status: 599, body: "" });
  });
  return calls;
}

async function openState(page: Page, id: string, width = 1440, height?: number): Promise<void> {
  await page.setViewportSize({ width, height: height ?? (width === 375 ? 812 : 900) });
  const res = await page.goto(`${BASE}/${id}`);
  expect(res?.status(), `${id} を開けない`).toBe(200);
  await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

// ---- ファイルの突き合わせ（ブラウザ不要） ----

test("K1410-MK-001 状態の並びは 12 件で、持ち主は v1.0.4 の CS-B の葉（ticket と leaf は同じ K-番号・重なり 0）。読み込み中の状態（v104-page-loading・v104-loading-*）はこの置き場に無い", () => {
  const src = readFileSync(join(MOCK, "mocks.tsx"), "utf8");
  const arr = /export const MOCKS[^=]*=\s*\[([\s\S]*?)\n\];/.exec(src)?.[1] ?? "";
  const rows = [
    ...arr.matchAll(
      /\{\s*id:\s*"([^"]+)",\s*screen:\s*"([^"]+)",\s*label:\s*"([^"]*)",\s*ticket:\s*"([^"]*)",\s*leaf:\s*"([^"]*)",?\s*\}/g,
    ),
  ].map((m) => ({ id: m[1]!, screen: m[2]!, ticket: m[4]!, leaf: m[5]! }));
  const ids = rows.map((r) => r.id);
  expect(new Set(ids).size, "同じ id が 2 つある").toBe(ids.length);
  expect([...ids].sort()).toEqual(Object.keys(OWNER).sort());
  for (const r of rows) {
    expect(r.ticket, `${r.id} の持ち主`).toBe(OWNER[r.id]);
    expect(r.leaf, `${r.id} の leaf は ticket と同じ`).toBe(r.ticket);
    expect(r.screen).toBe("tickets");
  }
  expect(src).not.toMatch(/v104-(page-loading|loading-)/);
});

test("K1410-MK-002 部品は口を呼ばず値はトークンだけ：ticket-peek.tsx・pick-group.tsx は call(・fetch(・useQuery を持たない。ticket-peek.css・pick-group.css は色の生の値（#・rgb(）と color-mix の % を持たない（被せの色は正本の peek-scrim・peek-scrim-side）", () => {
  const parts = [
    join(WEB, "features/F4/ticket-peek/ticket-peek.tsx"),
    join(WEB, "features/F7/overview/pick-group.tsx"),
  ];
  for (const f of parts) expect(strip(readFileSync(f, "utf8")), f).not.toMatch(/\bcall\(|\bfetch\(|useQuery\(/);
  const css = [join(WEB, "features/F4/ticket-peek/ticket-peek.css"), join(WEB, "features/F7/overview/pick-group.css")];
  for (const f of css) {
    const c = strip(readFileSync(f, "utf8"));
    expect(c, f).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(|color-mix\(/);
  }
  const peekCss = strip(readFileSync(css[0]!, "utf8"));
  expect(peekCss).toContain("var(--k-peek-scrim)");
  expect(peekCss).toContain("var(--k-peek-scrim-side)");
  expect(peekCss).toContain("var(--k-c-peek-side-width)");
  expect(peekCss).toContain("var(--k-c-peek-center-max-width)");
  expect(peekCss).toContain("var(--k-c-peek-head-border)");
});

// ---- 描ける・はみ出さない ----

test("K1410-UI-001 12 状態を幅 375・768・1440 で開く：どれも描け、横溢れ 0、口は 0 回", async ({ page }) => {
  test.setTimeout(150_000);
  const calls = await guard(page);
  const bad: string[] = [];
  for (const id of Object.keys(OWNER))
    for (const w of WIDTHS) {
      await openState(page, id, w);
      const o = await overflowX(page);
      if (o > 0) bad.push(`${id} 幅 ${w}：${o}px`);
    }
  expect(bad, bad.join("\n")).toEqual([]);
  expect(calls).toEqual([]);
});

// ---- ① 右の窓 ----

for (const id of SIDE)
  test(`K1410-UI-002 ${id}：① 右の窓は画面の右端に上から下まで（1440 は幅 672・375 は全幅）。頭は左に「中央で開く」、右に「ほかの操作」（押せる・詳細の頁と同じ「…」）と「閉じる」、下に 1px の線。窓の名前は番号と題名。開いた時の焦点は窓そのもの`, async ({
    page,
  }) => {
    await guard(page);
    for (const w of [1440, 375] as const) {
      await openState(page, id, w);
      await expectPeek(page, "side");
      const r = await rectOf(peek(page));
      expect(Math.round(r.right)).toBe(w);
      expect(Math.round(r.y)).toBe(0);
      expect(Math.round(r.bottom)).toBe(w === 375 ? 812 : 900);
      expect(Math.round(r.w)).toBe(w === 375 ? 375 : 672);
      await expect(expandBtn(page)).toBeVisible();
      await expect(moreBtn(page)).not.toHaveAttribute("aria-disabled", "true");
      await expect(closeBtn(page)).toBeVisible();
      await expect(moveLink(page)).toHaveCount(0);
      await expect(peek(page)).toHaveAttribute("aria-label", `EG-128 ${TITLE}`);
      await expect.poll(() => peek(page).evaluate((e) => e === document.activeElement)).toBe(true);
      await expect(peek(page).getByRole("heading", { level: 2, name: TITLE })).toBeVisible();
      // 頭の下の線（正本の peek-head・トークンが無いと var が空になり線が黙って消える）
      const line = await head(page).evaluate((e) => {
        const c = getComputedStyle(e);
        return `${c.borderBottomWidth} ${c.borderBottomStyle}`;
      });
      expect(line).toBe("1px solid");
    }
  });

test("K1410-UI-003 窓の中だけがスクロールする：背の頁が画面より長い高さ（1440×500）で、本文の上で下へ回すと .k-peek-body が動き、頁（document）は 0 のまま、頭の位置は変わらない（① と ②）", async ({
  page,
}) => {
  await guard(page);
  for (const id of ["v104-peek-all", "v104-peek-center"]) {
    await openState(page, id, 1440, 500);
    // 前提：背の頁が画面より長い（短ければ頁は回りようがなく、0 のままは何も確かめない）
    expect(
      // 流れるのは頁全体か、本文の中の箱（K-1730）
      await page.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll("main.k-main, main.k-main .k-fixed-scroll, main.k-main .k-table-wrap"),
        ].some((e) => e.scrollHeight > e.clientHeight),
      ),
      `${id} の背が画面より長い`,
    ).toBe(true);
    const s = await scrollInside(page);
    expect(s.inner, id).toBeGreaterThan(0);
    expect(s.doc, id).toBe(0);
    expect(Math.round(s.headY1), id).toBe(Math.round(s.headY0));
  }
});

test("K1410-UI-004 ① の「ほかの操作」（…）を押す：詳細の頁と同じ並びの箱が窓より上に開く（複製する・版と差分を見る・消す ほか）。Esc で箱だけが閉じ、窓は開いたまま・URL は同じ", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "v104-peek-all");
  const before = page.url();
  await moreBtn(page).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  for (const name of ["複製する", "版と差分を見る", "消す"])
    await expect(menu.getByRole("menuitem", { name: new RegExp(name) })).toBeVisible();
  // 箱の項目の真ん中でいちばん上は箱（窓の裏に隠れない）
  const item = menu.getByRole("menuitem", { name: /複製する/ });
  const r = await rectOf(item);
  expect(
    await page.evaluate(
      ([x, y]) => !!document.elementFromPoint(x!, y!)?.closest('[role="menu"]'),
      [r.x + r.w / 2, r.y + r.h / 2],
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expectPeek(page, "side");
  expect(page.url()).toBe(before);
});

test("K1410-UI-012 ① は modal でない：背の頁は読み上げから隠れず（aria-hidden が付かない）、被せは押しを通す（pointer-events: none）。② は modal（背に aria-hidden・被せは押しを受ける）", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "v104-peek-all");
  await expectPeek(page, "side");
  expect(await page.locator('[aria-hidden="true"] table.k-list-table').count()).toBe(0);
  expect(await page.locator(".k-peek-backdrop").evaluate((e) => getComputedStyle(e).pointerEvents)).toBe("none");
  await openState(page, "v104-peek-center");
  await expectPeek(page, "center");
  await expect.poll(() => page.locator('[aria-hidden="true"] table.k-list-table').count()).toBeGreaterThan(0);
  expect(await page.locator(".k-peek-backdrop").evaluate((e) => getComputedStyle(e).pointerEvents)).not.toBe("none");
});

// ---- ② 中央の窓・閉じる ----

test("K1410-UI-005 「中央で開く」を押す：② 中央の窓（上下左右に 48 空け・幅の上限 960・角丸あり）に替わる。頭は「このチケットに移動する」（行き先は ③ の状態）と「閉じる」だけで、「中央で開く」「ほかの操作」は無い", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "v104-peek-all");
  await expandBtn(page).click();
  await expectArrived(page, new RegExp(`${BASE}/v104-peek-center$`));
  await expectPeek(page, "center");
  const r = await rectOf(peek(page));
  expect(Math.round(r.y)).toBe(48);
  expect(Math.round(r.w)).toBe(960);
  expect(Math.round(r.x)).toBe(240);
  expect(await peek(page).evaluate((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius))).toBeGreaterThan(0);
  await expect(moveLink(page)).toHaveAttribute("href", `${BASE}/v104-page`);
  await expect(expandBtn(page)).toHaveCount(0);
  await expect(moreBtn(page)).toHaveCount(0);
  await moveLink(page).click();
  await expectArrived(page, new RegExp(`${BASE}/v104-page$`));
  await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();
  await expectClosed(page);
});

for (const how of ["×", "Esc", "外"] as const)
  test(`K1410-UI-006 ${how} で閉じる：${how === "外" ? "② は閉じて置き場が渡した行き先（一覧 v104-list）へ。① は窓の外（背の空いた所）を押しても閉じない（modal でない）" : "① も ② も閉じて置き場が渡した行き先（一覧 v104-list）へ。窓と被せは消える"}`, async ({
    page,
  }) => {
    await guard(page);
    for (const id of ["v104-peek-all", "v104-peek-center"]) {
      await openState(page, id);
      const at = page.url();
      if (how === "×") await closeBtn(page).click();
      else if (how === "Esc") await page.keyboard.press("Escape");
      else await page.mouse.click(700, 880);
      if (how === "外" && id === "v104-peek-all") {
        // 押した後に落ち着くのを待ってから、まだ同じ道で窓が開いたままかを見る
        await expectArrived(page, (u) => u.href === at);
        await expectPeek(page, "side");
        continue;
      }
      await expectArrived(page, new RegExp(`${BASE}/v104-list$`));
      await expectClosed(page);
    }
  });

test("K1410-UI-007 被せの色：② は ① より濃く、暗い見た目では明るい見た目と違う色（地の色を被せる・字の色の白い膜にしない）", async ({
  page,
  context,
  baseURL,
}) => {
  await guard(page);
  const alpha = async () => page.locator(".k-peek-backdrop").evaluate((e) => getComputedStyle(e).backgroundColor);
  /** rgba の 4 番目（不透明度）。rgb なら 1 */
  const opacity = (c: string): number => {
    const v = (c.match(/[\d.]+/g) ?? []).map(Number);
    return v.length >= 4 ? v[3]! : 1;
  };
  await openState(page, "v104-peek-all");
  const lightSide = await alpha();
  await openState(page, "v104-peek-center");
  const lightCenter = await alpha();
  expect(opacity(lightCenter), `② ${lightCenter} は ① ${lightSide} より濃い`).toBeGreaterThan(opacity(lightSide));
  expect(opacity(lightSide), "① の被せは透けている").toBeLessThan(1);
  await context.addCookies([{ name: "k-theme", value: "dark", url: String(baseURL) }]);
  await openState(page, "v104-peek-center");
  const darkCenter = await alpha();
  expect(darkCenter).not.toBe(lightCenter);
  const [r, g, b] = (darkCenter.match(/[\d.]+/g) ?? []).map(Number);
  expect((r ?? 255) + (g ?? 255) + (b ?? 255), `暗い見た目の被せ ${darkCenter} は暗い色`).toBeLessThan(150);
});

// ---- 概要のグループを選ぶ札 ----

test("K1410-UI-008 概要でグループを選んでいない（v104-overview-empty）：見出し「グループを選んでください」・札 3 つ（営業・受託開発・経理と件数）は /tickets?view=overview&scope=<id> へのリンク・札の下に「グループを作る」（/members?add=group）", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "v104-overview-empty");
  await expect(page.getByRole("heading", { name: "グループを選んでください" })).toBeVisible();
  const cards = page.getByRole("list", { name: "グループ" }).getByRole("link");
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(0)).toHaveAttribute("href", "/tickets?view=overview&scope=eg");
  await expect(cards.nth(0)).toContainText("営業");
  await expect(cards.nth(0)).toContainText("18 件");
  await expect(page.getByRole("link", { name: "グループを作る" })).toHaveAttribute("href", "/members?add=group");
});

test("K1410-UI-009 会社にグループが無い（v104-overview-none）：見出し「グループがまだありません」・札の並びは無い・「グループを作る」は出る", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "v104-overview-none");
  await expect(page.getByRole("heading", { name: "グループがまだありません" })).toBeVisible();
  await expect(page.getByRole("list", { name: "グループ" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "グループを作る" })).toHaveAttribute("href", "/members?add=group");
});

test("K1410-UI-010 押せる物の大きさ：窓の頭のボタン・リンクと札・「グループを作る」は幅 375・1440 で高さ 24px 以上", async ({
  page,
}) => {
  await guard(page);
  const bad: string[] = [];
  for (const w of [375, 1440] as const) {
    for (const id of ["v104-peek-all", "v104-peek-center"]) {
      await openState(page, id, w);
      for (const el of await head(page).locator("button, a").all()) {
        const r = await rectOf(el);
        if (r.h < 24) bad.push(`${id} 幅 ${w}：頭の押せる物 ${r.h}px`);
      }
    }
    await openState(page, "v104-overview-empty", w);
    for (const el of await page.locator(".k-pick-group a, .k-pick-group-create").all()) {
      const r = await rectOf(el);
      if (r.h < 24) bad.push(`札 幅 ${w}：${r.h}px`);
    }
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K1410-UI-011 窓の中で開くメニュー・選ぶ欄の置き場（.k-popup-layer）は窓より上：窓が在る間は z-index が窓（81）より大きく（正本の popup-layer-peek）、窓が無い頁では前の値（正本の popup-layer）のまま", async ({
  page,
}) => {
  await guard(page);
  const zOfLayer = () =>
    page.evaluate(() => {
      const d = document.createElement("div");
      d.className = "k-popup-layer";
      document.body.appendChild(d);
      const z = Number(getComputedStyle(d).zIndex);
      d.remove();
      return z;
    });
  await openState(page, "v104-list");
  const before = await zOfLayer();
  // 窓が無い頁は正本の popup-layer の値（小窓の幕 80 より下）。:has を付けずに全部の頁へ 83 を当てる誤りをここで止める
  const base = Number(
    await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--k-c-popup-layer-z").trim(),
    ),
  );
  expect(before).toBe(base);
  expect(before).toBeLessThan(80);
  for (const id of ["v104-peek-all", "v104-peek-center"]) {
    await openState(page, id);
    const peekZ = Number(await peek(page).evaluate((e) => getComputedStyle(e).zIndex));
    expect(await zOfLayer(), id).toBeGreaterThan(peekZ);
  }
  await openState(page, "v104-list");
  expect(await zOfLayer()).toBe(base);
});
