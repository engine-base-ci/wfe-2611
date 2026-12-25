// K-1450「v1.0.4 の部品：チケットの詳細を Notion の頁の作法にした下絵の部品（features/F4/doc/notion）と、下絵の置き場 /dev/mock/v104-notion（15 状態）と、
//   本文の見本（features/F4/doc の views.tsx・doc.css）を本線に入れ、部品の生の値を正本のトークンに足す」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/v104-notion。部品は口を呼ばない。開いた形（「/」の小窓・浮く帯・ホバー・属性を開いた）は置き場が props で渡す。
//   画面に出す字と並びは下絵が正（d/v104-detail-mock の写し .ticket-flow/out/v1.0.4/flow/shots/v104-notion-*）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const MOCK = join(WEB, "app/(dev)/dev/mock/v104-notion");
const NOTION = join(WEB, "features/F4/doc/notion");
const DOC = join(WEB, "features/F4/doc");
const BASE = "/dev/mock/v104-notion";
const WIDTHS = [375, 768, 1440] as const;
/** 状態と持ち主の葉（v1.0.4 の CS-E の切り方） */
const OWNER: Readonly<Record<string, string>> = {
  "v104-notion-page": "K-1454",
  "v104-notion-side": "K-1454",
  "v104-notion-center": "K-1454",
  "v104-notion-slash": "K-1452",
  "v104-notion-side-slash": "K-1452",
  "v104-notion-bubble": "K-1451",
  "v104-notion-center-bubble": "K-1451",
  "v104-notion-hover": "K-1453",
  "v104-notion-specs": "K-1459",
  "v104-notion-title-edit": "K-1458",
  "v104-notion-loading": "K-1482",
  "v104-notion-prop-stage": "K-1455",
  "v104-notion-prop-due": "K-1455",
  "v104-notion-create": "K-1460",
  "v104-notion-move-children": "K-1501",
};
const TITLE = "セイコー商事の 11 月分の請求書を送る";
const PROPS = ["状態", "担当者", "優先度", "種別", "期限", "開始日", "マイルストーン", "グループ", "PJコード"];
/** 「/」の小窓と浮く帯の道具は今の道具を全部残す（D-128.207・answer=05455cb71c77）。下絵は本物の並び（K-1452 の 12・K-1451 の 13）に合わせた */
const SLASH = [
  "見出し 1",
  "見出し 2",
  "見出し 3",
  "本文",
  "箇条書き",
  "番号つき",
  "チェック",
  "表",
  "引用",
  "コードの囲み",
  "区切りの線",
  "画像",
];
const BUBBLE = [
  "太字",
  "斜体",
  "下線",
  "取り消し線",
  "行の中のコード",
  "リンク",
  "文字の色",
  "背景の色",
  "上付き",
  "下付き",
  "寄せ",
  "戻す",
  "やり直す",
];
/** 正本に足すトークン（K-1450 の表） */
const TOKENS = [
  "--k-c-notion-caret-width",
  "--k-c-notion-caret-height",
  "--k-c-notion-caret-margin",
  "--k-c-notion-sel-shadow",
  "--k-c-notion-bubble-sep-width",
  "--k-c-notion-ink-width",
  "--k-c-notion-float-z",
];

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

async function openState(page: Page, id: string, width = 1440): Promise<void> {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(`${BASE}/${id}`);
  expect(res?.status(), `${id} を開けない`).toBe(200);
  await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const rectOf = (l: Locator) =>
  l.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
  });
const styleOf = (l: Locator, prop: string): Promise<string> =>
  l.evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);
/** トークンの色を、その場で実際の色（rgb）に開く */
const colorOf = (page: Page, token: string): Promise<string> =>
  page.evaluate((t) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${t})`;
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, token);

const props = (page: Page): Locator => page.getByRole("region", { name: "属性" }).first();
const handleOf = (row: Locator): Locator => row.locator(":scope > .k-nblock-handle");

// ---- ファイルの突き合わせ（ブラウザ不要） ----

test("K1450-MK-001 状態の並びは 15 件で、持ち主は v1.0.4 の CS-E の葉（ticket と leaf は同じ K-番号・重なり 0・screen は tickets）", () => {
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
});

test("K1450-MK-002 部品は口を呼ばず値はトークンだけ：notion-parts.tsx・notion-skeleton.tsx は call(・fetch(・useQuery を持たない。notion.css・doc.css の宣言に 0・100% のほかの生の長さと生の z-index が無く、足したトークンを読む。K-1411 が消す --k-c-list-detail-side-* は読まず、区切りの線 3 か所は --k-c-detail-rule-border", () => {
  for (const f of ["notion-parts.tsx", "notion-skeleton.tsx"])
    expect(strip(readFileSync(join(NOTION, f), "utf8")), f).not.toMatch(/\bcall\(|\bfetch\(|useQuery\(/);
  const LEN = /(?<![\w#.-])(\d+\.?\d*|\.\d+)(px|em|rem|%|vw|vh)(?![\w-])/g;
  for (const f of [join(NOTION, "notion.css"), join(DOC, "doc.css")]) {
    const decls = strip(readFileSync(f, "utf8"))
      .split("\n")
      .filter((l) => /^\s*[a-z-]+\s*:/.test(l) && !/^\s*@/.test(l));
    const raw = decls.flatMap((l) =>
      [...l.matchAll(LEN)]
        .map((m) => m[0])
        .filter((v) => v !== "100%")
        .map((v) => `${v} ← ${l.trim()}`),
    );
    expect(raw, `${f} の生の長さ`).toEqual([]);
    const z = decls.filter((l) => /^\s*z-index\s*:\s*\d/.test(l));
    expect(z, `${f} の生の z-index`).toEqual([]);
  }
  const css = strip(readFileSync(join(NOTION, "notion.css"), "utf8"));
  for (const t of TOKENS) expect(css, t).toContain(`var(${t})`);
  expect(strip(readFileSync(join(DOC, "doc.css"), "utf8"))).toContain("var(--k-c-f4d-mark-band-top)");
  // K-1411 が消す前の横の詳細のトークンは読まない。区切りの線は詳細の線 detail-rule（同じ 1px solid line）
  expect(css).not.toContain("--k-c-list-detail-side-");
  expect(css.split("var(--k-c-detail-rule-border)").length - 1, "detail-rule-border を読む所").toBe(3);
});

test("K1450-MK-003 本文の見本の画像は請求書の写し：views.tsx の InvoiceThumb の fill は var(--k-…) だけ（#色・rgb( が無い）で、画像の箱に字「画像」は無い", () => {
  const src = strip(readFileSync(join(DOC, "views.tsx"), "utf8"));
  const thumb = /function InvoiceThumb\(\)[\s\S]*?\n}\n/.exec(src)?.[0] ?? "";
  expect(thumb, "InvoiceThumb が無い").not.toBe("");
  const fills = [...thumb.matchAll(/fill="([^"]+)"/g)].map((m) => m[1]!);
  expect(fills.length).toBeGreaterThan(0);
  for (const f of fills) expect(f, `fill ${f}`).toMatch(/^var\(--k-[\w-]+\)$/);
  expect(thumb).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  const img = /export function Img\([\s\S]*?\n}\n/.exec(src)?.[0] ?? "";
  expect(img).toContain("<InvoiceThumb />");
  expect(img).not.toMatch(/>\s*画像\s*</);
});

// ---- 描ける・はみ出さない ----

test("K1450-UI-001 15 状態を幅 375・768・1440 で開く：どれも描け、横溢れ 0、口は 0 回", async ({ page }) => {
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

// ---- 詳細の頁・窓・作る画面の並び ----

test("K1450-UI-002 詳細の頁：1440 は本文の列とパネルが横に並び、パネルのタブは「やり取り」「高本のAI」の 2 つだけ（「項目」は無い）。1023 は 1 列でパネルが本文の下", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "v104-notion-page", 1440);
  const main = page.getByRole("region", { name: "チケットの本文" });
  const panel = page.getByRole("complementary", { name: "チケットのパネル" });
  const m = await rectOf(main);
  const p = await rectOf(panel);
  expect(p.x, "パネルは本文の右").toBeGreaterThanOrEqual(m.right - 1);
  const tabs = panel.getByRole("navigation", { name: "パネルのタブ" }).getByRole("button");
  await expect(tabs).toHaveText(["やり取り", "高本のAI"]);
  await expect(panel.getByRole("button", { name: "項目", exact: true })).toHaveCount(0);
  await openState(page, "v104-notion-page", 1023);
  const m2 = await rectOf(main);
  const p2 = await rectOf(panel);
  expect(p2.y, "1023 はパネルが本文の下").toBeGreaterThanOrEqual(m2.bottom - 1);
});

test("K1450-UI-003 詳細の頁の列の並び（1440）：番号 EG-128 → 題名の h1（20px・中に textbox「題名」）→ 属性の並び（9 行の名前の順・節目は選ぶ欄で「12月 締め」）→ 本文の見出し「目的」。本文の上に固定の道具の帯（toolbar）は無い", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "v104-notion-page", 1440);
  const main = page.getByRole("region", { name: "チケットの本文" });
  const num = main.getByText("EG-128", { exact: true });
  const h1 = main.getByRole("heading", { level: 1 });
  await expect(h1).toHaveText(TITLE);
  // 題名の欄は見出しの中の textbox（K-1458 の形）
  await expect(h1.getByRole("textbox", { name: "題名", exact: true })).toHaveText(TITLE);
  expect(await styleOf(h1, "font-size")).toBe("20px");
  await expect(props(page).locator(".k-prop-name")).toHaveText(PROPS);
  // 節目は選べる形（D-128.204 を書き替えた・answer=64c4dc682019）：値は「12月 締め」の選ぶ欄
  const ms = props(page).locator(".k-prop-row", { has: page.locator(".k-prop-name", { hasText: "マイルストーン" }) });
  await expect(ms.locator(".k-prop-value")).toContainText("12月 締め");
  await expect(ms.getByRole("button", { name: "マイルストーンを選ぶ", exact: true })).toHaveCount(0);
  const goal = main.getByRole("heading", { level: 2, name: "目的" });
  const ys = [await rectOf(num), await rectOf(h1), await rectOf(props(page)), await rectOf(goal)].map((r) => r.y);
  expect(
    [...ys].sort((a, b) => a - b),
    `上からの順 ${ys.join(",")}`,
  ).toEqual(ys);
  await expect(main.getByRole("toolbar")).toHaveCount(0);
});

for (const id of ["v104-notion-side", "v104-notion-center"] as const)
  test(`K1450-UI-004 ${id}：窓の中は 題名の h2（.k-ntitle）→ 属性 → 本文 → region「やり取り」の 1 列。窓の中の h1 は 0 件。「複製」「完了にする」は窓の中に無い`, async ({
    page,
  }) => {
    await guard(page);
    await openState(page, id, 1440);
    const win = page.locator('[role="dialog"].k-peek');
    await expect(win).toBeVisible();
    // 頁の h1 は一覧の 1 つ。窓の題名は h2（K-1411 の窓の h2・K-1454 の h2.k-ntitle と同じ・2026-12-03 PM の決め）
    const h2 = win.locator("h2.k-ntitle");
    await expect(h2).toHaveCount(1);
    await expect(h2).toHaveText(TITLE);
    await expect(win.getByRole("heading", { level: 1 })).toHaveCount(0);
    const pr = win.getByRole("region", { name: "属性" });
    const goal = win.getByRole("heading", { level: 2, name: "目的" });
    // やり取りの区画は K-1454 の本番の窓と同じ region「やり取り」
    const act = win.getByRole("region", { name: "やり取り", exact: true });
    const ys = [await rectOf(h2), await rectOf(pr), await rectOf(goal), await rectOf(act)].map((r) => r.y);
    expect(
      [...ys].sort((a, b) => a - b),
      `上からの順 ${ys.join(",")}`,
    ).toEqual(ys);
    await expect(win.getByRole("button", { name: "複製", exact: true })).toHaveCount(0);
    await expect(win.getByRole("button", { name: "完了にする", exact: true })).toHaveCount(0);
  });

test("K1450-UI-005 作る画面（v104-notion-create）：番号の行・やり取り・パネルが無く、題名は空で案内「題名」（欄の ::before・h1 は見出しのまま 1 つ）、本文は空の行の案内、足に「下書きのまま閉じる」「作る」", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "v104-notion-create", 1440);
  await expect(page.locator(".k-ntop")).toHaveCount(0);
  const title = page.getByRole("textbox", { name: "題名" });
  await expect(title).toHaveText("");
  await expect(title).toHaveAttribute("data-placeholder", "題名");
  // 案内の字は欄（span role="textbox"）の ::before に出る（h1 は見出しのまま）
  expect(await title.evaluate((e) => getComputedStyle(e, "::before").content)).toBe('"題名"');
  await expect(page.locator("article.k-nticket").getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "やり取り・更新の記録" })).toHaveCount(0);
  await expect(page.getByRole("complementary", { name: "チケットのパネル" })).toHaveCount(0);
  await expect(
    page.getByText("「/」で見出し・チェック・表などを入れる。そのまま書いてもよい", { exact: true }),
  ).toBeVisible();
  const foot = page.locator(".k-ncreate-foot").getByRole("button");
  await expect(foot).toHaveText(["下書きのまま閉じる", "作る"]);
});

// ---- 開いた形（「/」の小窓・浮く帯・ホバー・属性） ----

for (const id of ["v104-notion-slash", "v104-notion-side-slash"] as const)
  test(`K1450-UI-006 ${id}：「部品を入れる」の小窓に 12 の部品がこの順・1 つ目だけ選ばれている・小窓は「/」の行の下`, async ({
    page,
  }) => {
    await guard(page);
    await openState(page, id, 1440);
    const menu = page.getByRole("listbox", { name: "部品を入れる" });
    await expect(menu).toBeVisible();
    const opts = menu.getByRole("option");
    await expect(opts.locator("b")).toHaveText(SLASH);
    await expect(opts.nth(0)).toHaveAttribute("aria-selected", "true");
    for (let i = 1; i < SLASH.length; i += 1) await expect(opts.nth(i)).toHaveAttribute("aria-selected", "false");
    const row = page.locator(".k-nblock", { has: page.locator(".k-ncaret") });
    expect((await rectOf(menu)).y).toBeGreaterThanOrEqual((await rectOf(row)).y);
  });

for (const id of ["v104-notion-bubble", "v104-notion-center-bubble"] as const)
  test(`K1450-UI-007 ${id}：「選んだ字の道具」の帯に 13 個（太字は押された形）・帯は選んだ字の上に浮く・選んだ字に輪がある`, async ({
    page,
  }) => {
    await guard(page);
    await openState(page, id, 1440);
    const bar = page.getByRole("toolbar", { name: "選んだ字の道具" });
    await expect(bar).toBeVisible();
    const names = await bar.getByRole("button").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")));
    expect(names).toEqual(BUBBLE);
    await expect(bar.getByRole("button", { name: "太字", exact: true })).toHaveAttribute("aria-pressed", "true");
    const sel = page.locator(".k-nsel");
    expect((await rectOf(bar)).bottom).toBeLessThanOrEqual((await rectOf(sel)).y + 1);
    expect(await styleOf(sel, "box-shadow")).not.toBe("none");
  });

test("K1450-UI-008 行のホバー（v104-notion-hover）：確認項目「支払期日が 12/15 になっている」の行の印が見え、面の地は --k-select。1440 は「＋」と「⋮⋮」、375 は「⋮⋮」だけ。ほかの行の印は見えない", async ({
  page,
}) => {
  await guard(page);
  for (const w of [1440, 375] as const) {
    await openState(page, "v104-notion-hover", w);
    const row = page.locator(".k-nblock[data-hover]", { hasText: "支払期日が 12/15 になっている" });
    await expect(row).toHaveCount(1);
    expect(await styleOf(handleOf(row), "opacity")).toBe("1");
    expect(await styleOf(row.locator(":scope > .k-nblock-body"), "background-color")).toBe(
      await colorOf(page, "--k-select"),
    );
    // 狭い幅では display none（読み上げの木からも外れる）なので、隠れた物も探す
    const add = row.getByRole("button", { name: "下に部品を足す", exact: true, includeHidden: true });
    const grip = row.getByRole("button", { name: "動かす・ほかの操作", exact: true });
    await expect(grip).toBeVisible();
    if (w === 1440) await expect(add).toBeVisible();
    else expect(await styleOf(add, "display")).toBe("none");
    const other = page.locator(".k-nblock:not([data-hover])", { hasText: "送る前に PDF を目で見る" });
    expect(await styleOf(handleOf(other), "opacity")).toBe("0");
  }
});

test("K1450-UI-009 属性を開いた形：v104-notion-prop-stage は「状態」の欄だけ、v104-notion-prop-due は「期限」の欄だけが aria-expanded=true", async ({
  page,
}) => {
  await guard(page);
  for (const [id, name] of [
    ["v104-notion-prop-stage", "状態"],
    ["v104-notion-prop-due", "期限"],
  ] as const) {
    await openState(page, id, 1440);
    const open = props(page).locator('[aria-expanded="true"]');
    await expect(open).toHaveCount(1);
    const row = props(page).locator(".k-prop-row", { has: page.locator('[aria-expanded="true"]') });
    await expect(row.locator(".k-prop-name")).toHaveText(name);
  }
});

// ---- 正本のトークン ----

test("K1450-UI-010 足したトークンが明・暗の両方で値を持つ：入力の印は幅 1px で高さが字の高さ、帯の区切りは 1px、A の下線は 2px、選んだ字の輪は none でなく、暗い見た目の輪の色は明るい見た目と違う", async ({
  page,
  context,
  baseURL,
}) => {
  await guard(page);
  const shadows: string[] = [];
  for (const theme of ["light", "dark"] as const) {
    await context.addCookies([{ name: "k-theme", value: theme, url: String(baseURL) }]);
    await openState(page, "v104-notion-slash", 1440);
    const caret = page.locator(".k-ncaret");
    expect(await styleOf(caret, "width"), `${theme} 入力の印の幅`).toBe("1px");
    expect(parseFloat(await styleOf(caret, "height")), `${theme} 入力の印の高さ`).toBeGreaterThan(0);
    await openState(page, "v104-notion-bubble", 1440);
    expect(await styleOf(page.locator(".k-bubble-sep").first(), "width"), `${theme} 帯の区切り`).toBe("1px");
    expect(await styleOf(page.locator(".k-bubble-a"), "text-decoration-thickness"), `${theme} A の下線`).toBe("2px");
    const sh = await styleOf(page.locator(".k-nsel"), "box-shadow");
    expect(sh, `${theme} 選んだ字の輪`).not.toBe("none");
    shadows.push(sh);
  }
  expect(shadows[1], "暗い見た目の輪の色は明るい見た目と違う").not.toBe(shadows[0]);
});

test("K1450-UI-011 「/」の小窓と浮く帯の重なりは正本の notion-float（20）", async ({ page }) => {
  await guard(page);
  await openState(page, "v104-notion-slash", 1440);
  expect(await styleOf(page.locator(".k-slash"), "z-index")).toBe("20");
  await openState(page, "v104-notion-bubble", 1440);
  expect(await styleOf(page.locator(".k-bubble"), "z-index")).toBe("20");
});

test("K1450-UI-012 押せる物の大きさ（幅 375・1440）：行の印・帯のボタン・「/」の小窓の行の高さが 24px 以上", async ({
  page,
}) => {
  await guard(page);
  const small: string[] = [];
  for (const w of [375, 1440] as const)
    for (const [id, sel] of [
      ["v104-notion-hover", ".k-nblock[data-hover] .k-nblock-btn"],
      ["v104-notion-bubble", ".k-bubble-btn"],
      ["v104-notion-slash", ".k-slash-item"],
    ] as const) {
      await openState(page, id, w);
      const hs = await page
        .locator(sel)
        .evaluateAll((es) =>
          es.filter((e) => getComputedStyle(e).display !== "none").map((e) => e.getBoundingClientRect().height),
        );
      expect(hs.length, `${id} ${sel}`).toBeGreaterThan(0);
      for (const h of hs) if (h < 24) small.push(`${id} 幅 ${w} ${sel}：${h}px`);
    }
  expect(small, small.join("\n")).toEqual([]);
});

test("K1450-UI-014 描き分け：v104-notion-title-edit は題名の欄が直している最中（data-editing・中に入力の印）で、属性の「種別」の欄だけが aria-expanded=true。v104-notion-specs は確認項目の終わりに足した直後の行「宛先のメールアドレスを確かめる」（ホバーで印が見える）と「＋ 確認項目を足す」がある。どちらも v104-notion-page には無い", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "v104-notion-title-edit", 1440);
  const title = page.getByRole("textbox", { name: "題名", exact: true });
  await expect(title).toHaveAttribute("data-editing", "");
  await expect(title.locator(".k-ncaret")).toHaveCount(1);
  const open = props(page).locator('[aria-expanded="true"]');
  await expect(open).toHaveCount(1);
  await expect(
    props(page)
      .locator(".k-prop-row", { has: page.locator('[aria-expanded="true"]') })
      .locator(".k-prop-name"),
  ).toHaveText("種別");
  await openState(page, "v104-notion-specs", 1440);
  const added = page.locator(".k-nblock[data-hover]", { hasText: "宛先のメールアドレスを確かめる" });
  await expect(added).toHaveCount(1);
  expect(await styleOf(handleOf(added), "opacity")).toBe("1");
  await expect(page.getByRole("button", { name: "＋ 確認項目を足す", exact: true })).toBeVisible();
  await openState(page, "v104-notion-page", 1440);
  await expect(page.locator("[data-editing]")).toHaveCount(0);
  await expect(page.getByText("宛先のメールアドレスを確かめる", { exact: true })).toHaveCount(0);
  await expect(props(page).locator('[aria-expanded="true"]')).toHaveCount(0);
});
