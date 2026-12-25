// K-1435「共通の選ぶ欄 KSelect（components/k/kselect.tsx・kselect.css）」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   的：開発用の見本 /dev/k/kselect（この葉が運ぶ・口は呼ばない）。下絵 /dev/mock/v104-controls の状態はほかの葉が持つので開かない。
//   役は Base UI の Select／Combobox と同じ（引き金 combobox・一覧 listbox・項目 option・aria-selected・押せない欄はネイティブの disabled）。
//   ほかの葉（K-1426〜K-1428・K-1441〜K-1448）が使う名前（size="row"・labelHidden・onChange・disabled・defaultOpen・options の look）を変えない。
//   固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { kList } from "../_lib/kselect";
import { expectDisabled } from "../_lib/hydrated";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = (p: string) => readFileSync(join(WEB, p), "utf8");
const PATH = "/dev/k/kselect";
/** 重なる箱と画面の端の間（正本 spacing md） */
const EDGE = 16;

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

async function open(page: Page, width = 1440): Promise<string[]> {
  const calls = await guard(page);
  await page.setViewportSize({ width, height: 900 });
  expect((await page.goto(PATH))?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "選ぶ欄（K-1435）" })).toBeVisible();
  return calls;
}

const box = (page: Page, name: string): Locator => page.getByRole("combobox", { name, exact: true });
const out = (page: Page, name: string): Locator => page.locator(`[data-value="${name}"]`);
const rect = (l: Locator) =>
  l.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  });

test("K1435-MK-001 部品のファイル：kselect.tsx は口を呼ばない（call(・fetch(・useQuery( が無い）。kselect.css に #色・rgb(・生の px が無く、正本の部品の名前（--k-c-kselect-height・--k-c-kselect-bar-height・--k-c-kselect-popup-border・--k-c-kselect-popup-size-width・--k-c-kselect-popup-size-height・--k-c-kselect-item-height・--k-c-kselect-foot-border-top）を使う", () => {
  const tsx = SRC("components/k/kselect.tsx");
  for (const bad of ["call(", "fetch(", "useQuery("]) expect(tsx, bad).not.toContain(bad);
  const css = SRC("components/k/kselect.css").replace(/\/\*[\s\S]*?\*\//g, "");
  expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  expect(css).not.toMatch(/rgba?\(/);
  expect(css.match(/(?<![\w-])\d+(\.\d+)?px\b/g) ?? []).toEqual([]);
  for (const t of [
    "--k-c-kselect-height",
    "--k-c-kselect-bar-height",
    "--k-c-kselect-popup-border",
    "--k-c-kselect-popup-size-width",
    "--k-c-kselect-popup-size-height",
    "--k-c-kselect-item-height",
    "--k-c-kselect-foot-border-top",
  ])
    expect(css, t).toContain(`var(${t})`);
});

test("K1435-MK-002 入口と正本：components/k/index.ts が KSelect・KOption・KSelectProps を出し、正本 DESIGN-kaname.md の components に kselect・kselect-bar・kselect-popup・kselect-popup-size・kselect-item・kselect-foot が在る", () => {
  const idx = SRC("components/k/index.ts");
  expect(idx).toMatch(
    /export \{[^}]*\bKSelect\b[^}]*\btype KOption\b[^}]*\btype KSelectProps\b[^}]*\} from "\.\/kselect"/,
  );
  const md = readFileSync(join(WEB, "../../04_design/DESIGN-kaname.md"), "utf8");
  for (const part of ["kselect", "kselect-bar", "kselect-popup", "kselect-popup-size", "kselect-item", "kselect-foot"])
    expect(md, part).toMatch(new RegExp(`\\n  ${part}:`));
});

test("K1435-UI-001 幅 375・768・1440：見本は 200 で描け、横溢れ 0、口は 0 回。押せる的（引き金）の高さは 24px 以上", async ({
  page,
}) => {
  for (const w of [375, 768, 1440]) {
    const calls = await open(page, w);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    ).toBeLessThanOrEqual(0);
    for (const h of await page
      .locator(".k-kselect-trigger")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height)))
      expect(h).toBeGreaterThanOrEqual(24);
    expect(calls).toEqual([]);
  }
});

test("K1435-UI-002 役：「状態」は combobox（名前は項目名）。押すと listbox が開き、option が 5 つ（未着手・作業中・確認中・完了・保留）・どれも aria-selected は true でない・保留は aria-disabled=true", async ({
  page,
}) => {
  await open(page);
  const b = box(page, "状態");
  await expect(b).toHaveText(/選ぶ/);
  await b.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  const opts = kList(page).getByRole("option");
  await expect(opts).toHaveText(["未着手", "作業中", "確認中", "完了", "保留"]);
  for (const o of await opts.all()) await expect(o).not.toHaveAttribute("aria-selected", "true");
  await expect(kList(page).getByRole("option", { name: "保留", exact: true })).toHaveAttribute("aria-disabled", "true");
});

test("K1435-UI-003 押して選ぶ：作業中を押すと一覧が閉じ、引き金に「作業中」の札・出力は doing。開き直すと作業中だけ aria-selected=true で ✓ が見える", async ({
  page,
}) => {
  await open(page);
  const b = box(page, "状態");
  await b.click();
  await kList(page).getByRole("option", { name: "作業中", exact: true }).click();
  await expect(kList(page)).toBeHidden();
  await expect(b.locator(".k-color-tag")).toHaveText("作業中");
  await expect(out(page, "stage")).toHaveText("doing");
  await b.click();
  const sel = kList(page).getByRole("option", { name: "作業中", exact: true });
  await expect(sel).toHaveAttribute("aria-selected", "true");
  await expect(sel.locator(".k-kselect-check")).toBeVisible();
  await expect(kList(page).locator('[role="option"][aria-selected="true"]')).toHaveCount(1);
});

test("K1435-UI-004 キーボード：焦点を当てて Enter で開く → ↓ で 確認中 に合わせて Enter → 出力 review・一覧は閉じ焦点は引き金に戻る。もう一度 Enter で開いて ↑ → Esc は値を変えずに閉じる", async ({
  page,
}) => {
  await open(page);
  const b = box(page, "状態");
  await b.focus();
  await page.keyboard.press("Enter");
  await expect(kList(page)).toBeVisible();
  const hi = kList(page).locator('[role="option"][data-highlighted]');
  for (let i = 0; i < 6 && (await hi.textContent())?.trim() !== "確認中"; i++) await page.keyboard.press("ArrowDown");
  await expect(hi).toHaveText("確認中");
  await page.keyboard.press("Enter");
  await expect(kList(page)).toBeHidden();
  await expect(out(page, "stage")).toHaveText("review");
  await expect(b).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(kList(page)).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
  await expect(out(page, "stage")).toHaveText("review");
});

test("K1435-UI-005 押せない項目：保留を押しても選ばれず、出力は（なし）のまま", async ({ page }) => {
  await open(page);
  await box(page, "状態").click();
  await kList(page).getByRole("option", { name: "保留", exact: true }).click({ force: true });
  await expect(out(page, "stage")).toHaveText("（なし）");
  await expect(kList(page).getByRole("option", { name: "保留", exact: true })).not.toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("K1435-UI-006 押せない欄：「節目」の引き金はネイティブの disabled を持ち（toBeDisabled）、押しても一覧は開かない。選んだ札「12 月の締め」は見える", async ({
  page,
}) => {
  await open(page);
  const b = box(page, "マイルストーン");
  await expectDisabled(b);
  expect(await b.evaluate((e) => e.hasAttribute("disabled"))).toBe(true);
  await expect(b).toContainText("12 月の締め");
  await b.click({ force: true });
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("K1435-UI-007 いくつも選ぶ（種別）：3 つ選んだ形は 札 2 つ（タスク・QA）と「＋1」。会議を足すと「＋2」・出力 task,qa,issue,meeting。一覧は選んでも閉じない", async ({
  page,
}) => {
  await open(page);
  const b = box(page, "種別");
  await expect(b.locator(".k-color-tag")).toHaveText(["タスク", "QA"]);
  await expect(b.locator(".k-kselect-more")).toHaveText("＋1");
  await b.click();
  await kList(page).getByRole("option", { name: "会議", exact: true }).click();
  await expect(kList(page)).toBeVisible();
  await expect(kList(page).locator('[role="option"][aria-selected="true"]')).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(b.locator(".k-kselect-more")).toHaveText("＋2");
  await expect(out(page, "kind")).toHaveText("task,qa,issue,meeting");
});

test("K1435-UI-008 人をいくつも選ぶ（担当者）：2 人の形は 人の丸 2 つを重ねて「2 人」。鈴木 一郎を外すと 1 人の顔（丸と「佐藤 花子」）で「人」の字は出ない・出力 u-sato", async ({
  page,
}) => {
  await open(page);
  const b = box(page, "担当者");
  await expect(b.locator(".k-kselect-stack .k-person-avatar")).toHaveCount(2);
  await expect(b).toContainText("2 人");
  await b.click();
  await kList(page).getByRole("option", { name: "鈴木 一郎", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
  await expect(b.locator(".k-face-text")).toHaveText("佐藤 花子");
  await expect(b).not.toContainText("人");
  await expect(out(page, "assignee")).toHaveText("u-sato");
});

test("K1435-UI-009 打ちながら絞る（依頼する人）：一覧の上の探す欄に「kaname」で Ｋａｎａｍｅ 太郎 だけ・「佐藤花子」で 佐藤 花子・「ai bot」と「ＡＩ　ＢＯＴ」で AI Bot（全角半角・空白・大小を同じとみなす）", async ({
  page,
}) => {
  await open(page);
  await box(page, "依頼する人").click();
  const q = kList(page).locator(".k-kselect-search-input");
  await expect(q).toBeVisible();
  const opts = kList(page).getByRole("option");
  const cases: [string, string[]][] = [
    ["kaname", ["Ｋａｎａｍｅ 太郎"]],
    ["佐藤花子", ["佐藤 花子"]],
    ["ai bot", ["AI Bot"]],
    ["ＡＩ　ＢＯＴ", ["AI Bot"]],
  ];
  for (const [text, names] of cases) {
    await q.fill(text);
    await expect(opts).toHaveText(names);
  }
});

test("K1435-UI-017 打ちながら絞る（合う物が 0）：探す欄に「山田」で option 0 と「合う物がありません」", async ({
  page,
}) => {
  await open(page);
  await box(page, "依頼する人").click();
  const q = kList(page).locator(".k-kselect-search-input");
  await expect(q).toBeVisible();
  await q.fill("山田");
  await expect(kList(page).getByRole("option")).toHaveCount(0);
  await expect(kList(page).locator(".k-kselect-empty")).toHaveText("合う物がありません");
});

test("K1435-UI-018 絞った物を押す：探す欄に「kaname」で絞った Ｋａｎａｍｅ 太郎 を押すと一覧が閉じ、出力 u-kaname", async ({
  page,
}) => {
  await open(page);
  await box(page, "依頼する人").click();
  const q = kList(page).locator(".k-kselect-search-input");
  await expect(q).toBeVisible();
  await q.fill("kaname");
  const opts = kList(page).getByRole("option");
  await expect(opts).toHaveText(["Ｋａｎａｍｅ 太郎"]);
  await opts.first().click();
  await expect(kList(page)).toBeHidden();
  await expect(out(page, "requester")).toHaveText("u-kaname");
});

test("K1435-UI-010 画面の端から 16px：右端の欄（幅 375・1440）と担当者（幅 375）の一覧の箱は、左右とも画面の端から 16px 以上離れる", async ({
  page,
}) => {
  for (const [w, name] of [
    [375, "右端"],
    [1440, "右端"],
    [375, "担当者"],
  ] as const) {
    await open(page, w);
    await box(page, name).click();
    await expect(kList(page)).toBeVisible();
    const r = await rect(kList(page));
    const vw = await page.evaluate(() => document.documentElement.clientWidth);
    expect(r.left, `${w} ${name} 左`).toBeGreaterThanOrEqual(EDGE - 0.5);
    expect(vw - r.right, `${w} ${name} 右`).toBeGreaterThanOrEqual(EDGE - 0.5);
    await page.keyboard.press("Escape");
  }
});

test("K1435-UI-011 大きさ（幅 1440・下絵の写しの実測が正）：引き金の高さは、札の無い形が 作る面（状態・選ぶ前）35・帯（AI に任せている・どちらも）32。色のタグ（20）が入っても同じ（状態で作業中を選んだ後 35・帯の種別 32）、役割の札が入った表の行は 36。一覧の箱の幅は 240 以上で引き金の幅以上・高さは 336 以下・項目の高さ 42", async ({
  page,
}) => {
  await open(page);
  expect((await rect(box(page, "状態"))).height).toBeCloseTo(35, 0);
  expect((await rect(box(page, "AI に任せている"))).height).toBeCloseTo(32, 0);
  expect((await rect(box(page, "種別"))).height).toBeCloseTo(32, 0);
  expect((await rect(box(page, "佐藤 花子の役割"))).height).toBeCloseTo(36, 0);
  await box(page, "状態").click();
  await kList(page).getByRole("option", { name: "作業中", exact: true }).click();
  await expect(kList(page)).toBeHidden();
  expect((await rect(box(page, "状態"))).height).toBeCloseTo(35, 0);
  const b = box(page, "担当者");
  const tw = (await rect(b)).width;
  await b.click();
  const p = await rect(kList(page));
  expect(p.width).toBeGreaterThanOrEqual(240 - 0.5);
  expect(p.width).toBeGreaterThanOrEqual(tw - 0.5);
  expect(p.height).toBeLessThanOrEqual(336 + 0.5);
  expect((await rect(kList(page).getByRole("option").first())).height).toBeCloseTo(42, 0);
});

test("K1435-UI-012 表の行の中（size=row・labelHidden）：名前「佐藤 花子の役割」の combobox・項目名の字は見えない（幅 1px 以下）・縁は透明。マネージャーを押すと出力 マネージャー で、引き金にマネージャーの札", async ({
  page,
}) => {
  await open(page);
  const b = box(page, "佐藤 花子の役割");
  await expect(b).toBeVisible();
  const label = page.locator('[data-sample="states"] .k-kselect-sr', { hasText: "佐藤 花子の役割" });
  expect((await rect(label)).width).toBeLessThanOrEqual(1);
  expect(await b.evaluate((e) => getComputedStyle(e).borderTopColor)).toBe("rgba(0, 0, 0, 0)");
  await b.click();
  await kList(page).getByRole("option", { name: "マネージャー", exact: true }).click();
  await expect(out(page, "role")).toHaveText("マネージャー");
  await expect(b.locator(".k-chip")).toHaveText("マネージャー");
});

test("K1435-UI-013 誤りと必須（優先度）：項目名に「*」、欄の下に「優先度を選んでください」（.k-err）が見え、欄は data-invalid。高を押すと誤りの字は消える", async ({
  page,
}) => {
  await open(page);
  const field = page.locator(".k-kselect", { has: box(page, "優先度") });
  await expect(field.locator(".k-req")).toHaveText("*");
  await expect(field.locator(".k-err")).toHaveText("優先度を選んでください");
  await expect(field).toHaveAttribute("data-invalid", "");
  await box(page, "優先度").click();
  await kList(page).getByRole("option", { name: "高", exact: true }).click();
  await expect(field.locator(".k-err")).toHaveCount(0);
});

test("K1435-UI-014 焦点（R2・D-128.193）：Tab で来た引き金は縁の色が焦点の前と同じで、地は --k-select・内側の下線（box-shadow inset）が付く", async ({
  page,
}) => {
  await open(page);
  const b = box(page, "状態");
  const before = await b.evaluate((e) => getComputedStyle(e).borderTopColor);
  const sel = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--k-select").trim(),
  );
  await page.getByRole("heading", { level: 1 }).click();
  await b.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(b).toBeFocused();
  const st = await b.evaluate((e) => {
    const s = getComputedStyle(e);
    return { border: s.borderTopColor, bg: s.backgroundColor, shadow: s.boxShadow };
  });
  expect(st.border).toBe(before);
  expect(st.shadow).toContain("inset");
  const want = await page.evaluate((c) => {
    const d = document.createElement("div");
    d.style.background = c;
    document.body.append(d);
    const v = getComputedStyle(d).backgroundColor;
    d.remove();
    return v;
  }, sel);
  expect(st.bg).toBe(want);
});

test("K1435-UI-015 置き場：開いた一覧の箱は body の下の .k-popup-layer の中（選ぶ欄の置き場 .k-select-field を持つ）で、項目の真ん中でいちばん上は箱の中", async ({
  page,
}) => {
  await open(page);
  await box(page, "状態").click();
  const opt = kList(page).getByRole("option").first();
  await expect(opt).toBeVisible();
  const r = await opt.evaluate((e) => {
    const b = e.getBoundingClientRect();
    const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    const layer = e.closest(".k-popup-layer");
    return {
      inLayer: Boolean(layer),
      field: Boolean(e.closest(".k-select-field")),
      topInside: Boolean(top && e.contains(top)) || top === e,
    };
  });
  expect(r).toEqual({ inLayer: true, field: true, topInside: true });
});

test("K1435-UI-016 選べる物が 0 の欄（empty あり・K-1442 の節目が 0 件の会社）：「空の節目」を開くと一覧に option は 0 で、一覧の頭に「まだ節目がありません」（.k-kselect-empty）が見える。選べる物が 0 で empty の無い「空の欄」と、選べる物があって empty を渡した「在る節目」は、一覧に .k-kselect-empty を出さない", async ({
  page,
}) => {
  await open(page);
  await box(page, "空のマイルストーン").click();
  await expect(kList(page).locator(".k-kselect-empty")).toHaveText("まだマイルストーンがありません");
  await expect(kList(page).getByRole("option")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(kList(page)).toHaveCount(0);
  await box(page, "空の欄").click();
  await expect(kList(page)).toHaveCount(1);
  await expect(kList(page).getByRole("option")).toHaveCount(0);
  await expect(kList(page).locator(".k-kselect-empty")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(kList(page)).toHaveCount(0);
  await box(page, "在るマイルストーン").click();
  await expect(kList(page).getByRole("option").first()).toBeVisible();
  await expect(kList(page).locator(".k-kselect-empty")).toHaveCount(0);
});
