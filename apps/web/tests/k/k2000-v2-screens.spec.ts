// K-2000「まだ無い画面 36 個の下絵の土台」と K-2001〜K-2012（画面 3 つずつ）の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/v2（索引）と /dev/mock/v2/v2-<画面>（?state=<状態>）。下絵は本番と同じ部品（components/k・features/V2/<画面>/views.tsx）に
//   仮の値を渡したもの（別の HTML でなく本物と同じ React・決める人 2026-12-26 0:53）。本人の OK が出た画面から、同じ views を本物の道につなぐ。
//   見ること：36 個が全部描ける・幅 375／768／1440 で横のはみ出し 0・部品は見た目だけ（口を呼ばない・生の値を書かない）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { isBuilt } from "../../lib/built-routes";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
const WEB = join(HERE, "../..");
const V2 = join(WEB, "features/V2");

/** 葉と、その葉が作る画面（11_tickets/K-2001.md〜K-2012.md の screens:） */
const LEAVES: Record<string, readonly string[]> = {
  "K-2001": ["today", "tasks", "my-progress"],
  "K-2002": ["review", "hypotheses", "goals"],
  "K-2003": ["goal-allocation", "goal-edit", "company-model"],
  "K-2004": ["records", "record-detail", "ledger-def"],
  "K-2005": ["import", "export", "account-close"],
  "K-2006": ["ai-staff", "ai-staff-detail", "clone-thread"],
  "K-2007": ["automation-repair", "duties", "policies"],
  "K-2008": ["rules", "work-types", "layers"],
  "K-2009": ["services", "llm-routes", "app-setup"],
  "K-2010": ["security-brief", "disclosure", "billing-setup"],
  "K-2011": ["ops-audit", "ops-catalog", "ops-review"],
  "K-2012": ["ops-services", "ops-disclosure", "ops-llm"],
};
const ALL = Object.values(LEAVES).flat();

interface Entry {
  id: string;
  screen: string;
  ticket: string;
  route: string;
}
function mockEntries(): Entry[] {
  const src = readFileSync(join(WEB, "app/(dev)/dev/mock/v2/mocks.tsx"), "utf8");
  return [
    ...src.matchAll(/\bid: "(v2-[a-z0-9-]+)", screen: "([a-z0-9-]+)",[^}]*?\bticket: "(K-\d+)", route: "([^"]+)"/g),
  ].map((m) => ({ id: m[1]!, screen: m[2]!, ticket: m[3]!, route: m[4]! }));
}
/** まだ無い画面：画面の定義（flow.json の screens）のうち、app の下に page が無い道（下絵の道 /dev は数えない） */
function unbuilt(): string[] {
  const flow = JSON.parse(readFileSync(join(ROOT, "05_flow/flow.json"), "utf8")) as {
    screens: { id: string; route: string }[];
  };
  return flow.screens.filter((s) => !isBuilt(s.route)).map((s) => s.id);
}
const walk = (dir: string, ext: string[]): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p, ext) : ext.some((e) => n.endsWith(e)) ? [p] : [];
  });

async function guard(page: Page) {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "モックは口を呼ばない" }));
}
const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** 索引から、その画面の全部の状態の道（最初の状態と ?state= の道）を読む */
async function statePaths(page: Page, screen: string): Promise<string[]> {
  await page.goto("/dev/mock/v2");
  const row = page.locator(`li[data-screen="${screen}"]`);
  await expect(row, `索引に ${screen} の行が無い`).toHaveCount(1);
  const hrefs = await row.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
  expect(hrefs[0], `${screen} の入口`).toBe(`/dev/mock/v2/v2-${screen}`);
  return hrefs;
}

// ---- ファイルの突き合わせ（ブラウザ不要） ----

test("K2000-MK-001 状態の並びは 36 行で、まだ無い画面 36 個の id とちょうど同じ・持ち主は K-2001〜K-2012 に 3 つずつ・画面ごとに features/V2/<画面>/mock.tsx が在る", () => {
  const es = mockEntries();
  expect(es.length).toBe(36);
  expect(es.map((e) => e.id)).toEqual(es.map((e) => `v2-${e.screen}`));
  expect([...es.map((e) => e.screen)].sort()).toEqual([...ALL].sort());
  expect([...es.map((e) => e.screen)].sort(), "まだ無い画面（flow.json に在り page が無い道）と合わない").toEqual(
    [...unbuilt()].sort(),
  );
  const bad = es.filter((e) => !(LEAVES[e.ticket] ?? []).includes(e.screen)).map((e) => `${e.id}：持ち主 ${e.ticket}`);
  expect(bad, bad.join("\n")).toEqual([]);
  for (const ids of Object.values(LEAVES)) expect(ids.length).toBe(3);
  const missing = ALL.filter((s) => !existsSync(join(V2, s, "mock.tsx")) || !existsSync(join(V2, s, "views.tsx")));
  expect(missing, `features/V2 に中身が無い画面：${missing.join("・")}`).toEqual([]);
});

test("K2000-MK-003 道の一覧：/dev/mock/v2 と /dev/mock/v2/v2-today が作った道で、36 個の本物の道はまだ無い", () => {
  expect(isBuilt("/dev/mock/v2")).toBe(true);
  expect(isBuilt("/dev/mock/v2/v2-today")).toBe(true);
  const built = mockEntries()
    .filter((e) => isBuilt(e.route))
    .map((e) => e.route);
  expect(built, `本物の道に置いた画面：${built.join("・")}`).toEqual([]);
});

test("K2000-MK-004 部品は見た目だけ：features/V2 の .tsx は口を呼ばない（fetch・lib/api・useRouter・lib/auth・useQuery）・生の色や大きさを書かない（style=・#色・px）", () => {
  const files = walk(V2, [".tsx", ".ts"]);
  expect(files.length, "部品のファイルが 108 に満たない（36 画面 × views・sample・mock）").toBeGreaterThanOrEqual(108);
  const bad: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/\((?:max|min)-width: \d+px\)/g, ""); // 幅の区切り（@media と同じ・正本の決まりの外）は生の値に数えない
    if (/\bfetch\(|lib\/api|useRouter|from "@\/lib\/auth|useQuery|useMutation/.test(src)) bad.push(`${f}：口を呼ぶ`);
    if (/style=\{|#[0-9a-fA-F]{3,6}\b|\b\d+px\b/.test(src)) bad.push(`${f}：生の値`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

// ---- 実 Chrome ----

test("K2000-MK-002 索引 /dev/mock/v2 に 36 個の画面の入口（最初の状態）が全部出る", async ({ page }) => {
  await guard(page);
  await page.goto("/dev/mock/v2");
  await expect(page.locator("a[data-entry]")).toHaveCount(36);
  const hrefs = await page.locator("a[data-entry]").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
  expect([...hrefs].sort()).toEqual(ALL.map((s) => `/dev/mock/v2/v2-${s}`).sort());
});

for (const [leaf, screens] of Object.entries(LEAVES)) {
  const no = leaf.replace("-", "");

  test(`${no}-MK-001 ${screens.join("・")} の全部の状態が開ける（200・画面の見出し h1 が 1 つ見える・ブラウザの誤りが 0）`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await guard(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const screen of screens) {
      for (const path of await statePaths(page, screen)) {
        const res = await page.goto(path);
        expect(res?.status(), `${path} を開けない`).toBe(200);
        await expect(page.locator(`[data-mock="v2-${screen}"]`), path).toBeVisible();
        await expect(page.locator("h1:visible"), `${path} の見出し`).toHaveCount(1);
        expect(errors, `${path}：${errors.join(" ／ ")}`).toEqual([]);
      }
    }
  });

  test(`${no}-MK-002 ${screens.join("・")} の最初の状態は、幅 375／768／1440 で横のはみ出しが 0`, async ({ page }) => {
    test.setTimeout(180_000);
    await guard(page);
    for (const screen of screens) {
      for (const width of [375, 768, 1440]) {
        await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
        const res = await page.goto(`/dev/mock/v2/v2-${screen}`);
        expect(res?.status(), `${screen} を開けない`).toBe(200);
        await expect(page.locator(`[data-mock="v2-${screen}"]`)).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        expect(await overflowX(page), `${screen} 幅 ${width} の横のはみ出し`).toBeLessThanOrEqual(0);
      }
    }
  });
}
