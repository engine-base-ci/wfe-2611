// K-1441「前の選ぶ部品 Select（components/k/select.tsx）を、共通の選ぶ欄 KSelect（K-1435）の見た目と動きにそろえる」の試験
//   （実 Chrome と、ファイルを読む試験・実装より先に積む）。props の名前は前のまま（value・defaultValue・onValueChange・description …）で、
//   中で KSelect（look は plain）を使う。呼び手（約 30 ファイル）は変えずに、見た目が一度に KSelect になる（D-128.191・要望 R3）。
//   的：開発用の見本 /dev/k/kselect の [data-sample="select"]（K-1435 が運ぶ）・部品の見本 /dev/k・小窓の中の /dev/mock/f3/cred-add-login。口は呼ばない。
//   固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { kList } from "../_lib/kselect";
import { expectDisabled } from "../_lib/hydrated";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = (p: string) => readFileSync(join(WEB, p), "utf8");
/** 前の Select の props（名前は変えない）。呼び手はこれと key・{...} の広げだけを書く */
const PROPS = [
  "label",
  "name",
  "options",
  "value",
  "defaultValue",
  "onValueChange",
  "placeholder",
  "description",
  "error",
  "required",
  "disabled",
] as const;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === "node_modules" || n.startsWith(".")) return [];
    return statSync(p).isDirectory() ? walk(p) : /\.tsx$/.test(n) ? [p] : [];
  });
}

/** <Select の後ろから、{…} と "…" の中を除いた頭の字（> まで）を返す（=> や入れ子の {} で止まらない） */
function headOf(s: string, from: number): string {
  let depth = 0;
  let quote = "";
  let out = "";
  for (let i = from; i < s.length; i++) {
    const c = s[i]!;
    if (quote) {
      if (c === quote) quote = "";
      continue;
    }
    if (depth === 0 && (c === '"' || c === "'")) {
      quote = c;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (depth === 0 && c === ">") return out;
    else if (depth === 0) out += c;
  }
  return out;
}

async function guard(page: Page): Promise<string[]> {
  const calls: string[] = [];
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => {
    calls.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`);
    return route.fulfill({ status: 599, body: "" });
  });
  return calls;
}

async function open(page: Page, path = "/dev/k/kselect"): Promise<string[]> {
  const calls = await guard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto(path))?.status()).toBe(200);
  return calls;
}

const sample = (page: Page): Locator => page.locator('[data-sample="select"]');
const box = (scope: Locator | Page, name: string): Locator => scope.getByRole("combobox", { name, exact: true });
const height = (l: Locator) => l.evaluate((e) => e.getBoundingClientRect().height);

test("K1441-MK-001 select.tsx：KSelect（./kselect）を使い、Base UI の Select を自分で持たない（@base-ui/react/select の読み込み・Positioner・k-select-trigger が無い）。出す名前 Select・SelectOption・SelectProps と props の名前は前のまま", () => {
  const s = SRC("components/k/select.tsx");
  expect(s).toMatch(/from "\.\/kselect"/);
  expect(s).toContain("<KSelect");
  expect(s).not.toContain("@base-ui/react/select");
  expect(s).not.toMatch(/\.Positioner\b/);
  expect(s).not.toContain("k-select-trigger");
  expect(s).toMatch(/export function Select\b/);
  expect(s).toMatch(/export interface SelectOption\b/);
  expect(s).toMatch(/export interface SelectProps\b/);
  const props = s.match(/export interface SelectProps\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  for (const p of PROPS) expect(props, p).toMatch(new RegExp(`\\b${p}\\??:`));
});

test("K1441-MK-002 呼び手：apps/web の <Select …> を描くファイルは 30 以上で、どれも前の props の名前（label・name・options・value・defaultValue・onValueChange・placeholder・description・error・required・disabled）と key・{...} だけを渡す（呼び手は変えない）", () => {
  const files = ["components", "features", "app"].flatMap((d) => walk(join(WEB, d)));
  const callers: string[] = [];
  const bad: string[] = [];
  for (const f of files) {
    const s = readFileSync(f, "utf8");
    const tags = [...s.matchAll(/<Select(?=[\s>/])/g)];
    if (tags.length === 0) continue;
    callers.push(relative(WEB, f));
    for (const t of tags) {
      const head = headOf(s, t.index! + "<Select".length).replace(/\/$/, "");
      const attrs = [...head.matchAll(/([A-Za-z]\w*)\s*=/g), ...head.matchAll(/(?:^|\s)([A-Za-z]\w*)(?=\s|$)/g)].map(
        (m) => m[1]!,
      );
      for (const a of attrs)
        if (a !== "key" && !(PROPS as readonly string[]).includes(a)) bad.push(`${relative(WEB, f)}：${a}`);
    }
  }
  expect(callers.length, callers.join("\n")).toBeGreaterThanOrEqual(30);
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K1441-UI-001 見た目は KSelect：「並べ方」の引き金は .k-kselect-trigger（.k-select-trigger ではない）で高さ 35・右に ▼ の印（.k-kselect-caret）。開いた箱は .k-kselect-popup・項目は .k-kselect-item で高さ 42。口は 0 回", async ({
  page,
}) => {
  const calls = await open(page);
  const b = box(sample(page), "並べ方");
  await expect(b).toHaveClass(/\bk-kselect-trigger\b/);
  await expect(b).not.toHaveClass(/\bk-select-trigger\b/);
  expect(await height(b)).toBeCloseTo(35, 0);
  await expect(b.locator(".k-kselect-caret")).toBeVisible();
  await b.click();
  await expect(kList(page)).toBeVisible();
  const items = kList(page).locator(".k-kselect-item");
  await expect(items).toHaveCount(4);
  expect(await height(items.first())).toBeCloseTo(42, 0);
  expect(calls).toEqual([]);
});

test("K1441-UI-002 役と選ぶ：combobox「並べ方」は「更新が新しい順」。開くと listbox に option 4 つ・更新が新しい順だけ aria-selected=true で ✓・前の並べ方は aria-disabled=true。期限の近い順を押すと閉じ、引き金は「期限の近い順」・出力 due", async ({
  page,
}) => {
  await open(page);
  const b = box(sample(page), "並べ方");
  await expect(b).toHaveText("更新が新しい順");
  await b.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  const opts = kList(page).getByRole("option");
  await expect(opts).toHaveText(["更新が新しい順", "期限の近い順", "作った順", "前の並べ方"]);
  const cur = kList(page).getByRole("option", { name: "更新が新しい順", exact: true });
  await expect(cur).toHaveAttribute("aria-selected", "true");
  await expect(cur.locator(".k-kselect-check")).toBeVisible();
  await expect(kList(page).getByRole("option", { name: "前の並べ方", exact: true })).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await kList(page).getByRole("option", { name: "期限の近い順", exact: true }).click();
  await expect(kList(page)).toBeHidden();
  await expect(b).toHaveText("期限の近い順");
  await expect(page.locator('[data-value="sort"]')).toHaveText("due");
});

test("K1441-UI-003 キーボード：焦点を当てて Enter で開く → ↓ で 作った順 に合わせて Enter → 出力 made・焦点は引き金に戻る。もう一度開いて Esc は値を変えずに閉じる", async ({
  page,
}) => {
  await open(page);
  const b = box(sample(page), "並べ方");
  await b.focus();
  await page.keyboard.press("Enter");
  await expect(kList(page)).toBeVisible();
  const hi = kList(page).locator('[role="option"][data-highlighted]');
  for (let i = 0; i < 5 && (await hi.textContent())?.trim() !== "作った順"; i++) await page.keyboard.press("ArrowDown");
  await expect(hi).toHaveText("作った順");
  await page.keyboard.press("Enter");
  await expect(kList(page)).toBeHidden();
  await expect(page.locator('[data-value="sort"]')).toHaveText("made");
  await expect(b).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(kList(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
  await expect(page.locator('[data-value="sort"]')).toHaveText("made");
});

test("K1441-UI-004 値を外で持たない形（defaultValue）：「種類」ははじめ「課題」。QA を押すと引き金は「QA」で、送る欄 input[name=old-kind] の値は qa", async ({
  page,
}) => {
  await open(page);
  const b = box(sample(page), "種類");
  await expect(b).toHaveText("課題");
  await b.click();
  await kList(page).getByRole("option", { name: "QA", exact: true }).click();
  await expect(kList(page)).toBeHidden();
  await expect(b).toHaveText("QA");
  await expect(page.locator('input[name="old-kind"]')).toHaveValue("qa");
});

test("K1441-UI-005 説明（description）：「種類」の欄の下に「あとで直せます」（.k-desc）が見える", async ({ page }) => {
  await open(page);
  const field = sample(page).locator(".k-field", { has: page.getByRole("combobox", { name: "種類", exact: true }) });
  await expect(field.locator(".k-desc")).toHaveText("あとで直せます");
  await expect(field.locator(".k-desc")).toBeVisible();
});

test("K1441-UI-006 押せない（disabled）：「押せない種類」の引き金はネイティブの disabled（toBeDisabled）で「タスク」を見せ、押しても一覧は開かない", async ({
  page,
}) => {
  await open(page);
  const b = box(sample(page), "押せない種類");
  await expectDisabled(b);
  expect(await b.evaluate((e) => e.hasAttribute("disabled"))).toBe(true);
  await expect(b).toHaveText("タスク");
  await b.click({ force: true });
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("K1441-UI-007 誤り（error）：「誤りのある種類」の欄は data-invalid で、下に「種類を選んでください」（.k-err）・引き金はまだ「選ぶ」", async ({
  page,
}) => {
  await open(page);
  const b = box(sample(page), "誤りのある種類");
  const field = sample(page).locator(".k-field", {
    has: page.getByRole("combobox", { name: "誤りのある種類", exact: true }),
  });
  await expect(field).toHaveAttribute("data-invalid", "");
  await expect(field.locator(".k-err")).toHaveText("種類を選んでください");
  await expect(b).toHaveText("選ぶ");
});

test("K1441-UI-008 呼び手の画面がそのまま KSelect になる：部品の見本 /dev/k の「種類」と、小窓の中の /dev/mock/f3/cred-add-login の「種類」の引き金は .k-kselect-trigger。小窓の中で開いた箱の項目の真ん中でいちばん上は箱の中（小窓の裏に隠れない）", async ({
  page,
}) => {
  await open(page, "/dev/k");
  await expect(box(page, "種類")).toHaveClass(/\bk-kselect-trigger\b/);
  await open(page, "/dev/mock/f3/cred-add-login");
  const dialog = page.getByRole("dialog");
  const b = box(dialog, "種類");
  await expect(b).toHaveClass(/\bk-kselect-trigger\b/);
  await b.click();
  const opt = kList(page).getByRole("option").first();
  await expect(opt).toBeVisible();
  expect(
    await opt.evaluate((e) => {
      const r = e.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return Boolean(top && (top === e || e.contains(top)));
    }),
  ).toBe(true);
});
