// K-1486「人の色をチケットの詳細の担当者と引き継ぎの人の丸にも：personTone に寄せ、id を受け取らない部品に id を渡す」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   人の色は人の id から 6 色（components/k/tone.ts の personTone）。同じ人はどの画面でも同じ色（D-128.189・answer=0f402996b8ef）。
//   的：下絵 /dev/mock/f8/f8-people-colors（この葉が足す状態）と、本番の /tickets/<id>（口は list-mock の差し替えに、詳細の口の答えだけ上書き）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { personTone } from "../../components/k/tone";
import { idOf, mockList, ok } from "./list-mock";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SATO = "11111111-0000-4000-8000-000000000003";
const PERSON_TONES = ["teal", "indigo", "lavender", "amber", "coral", "sage"];
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const src = (f: string): string => strip(readFileSync(join(WEB, f), "utf8"));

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
      text: (el.textContent ?? "").trim(),
    };
  });

async function guard(page: Page): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "" }));
}

/** 本番の詳細を開く：list-mock の上に、詳細の口の答えの担当者だけを差し替える（後から足した route が先に当たる） */
async function openDetail(page: Page, assignee: Record<string, unknown> | null): Promise<void> {
  await mockList(page);
  const id = idOf(1);
  await page.route(new RegExp(`/api/v1/tickets/${id}$`), (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        ok({
          ticket: { id, number: "EG-101", title: "チケット 1", due_on: null, start_on: null, priority: "mid" },
          sections: [{ key: "purpose", label: "目的", body: { text: "目的の本文" }, version: 1 }],
          kind: { name: "タスク" },
          stage: { name: "未着手" },
          assignee,
        }).body,
      ),
    }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto(`/tickets/${id}`))?.status()).toBe(200);
}

// ---- ファイルの突き合わせ ----

test("K1486-ST-001 id を渡す所：detail-panel.tsx は assigneeId を受けて personTone、ticket-detail.tsx は口の d.assignee?.id を渡す。F8 handover の views.tsx は丸の部品に id を受けて personTone、assignee-action.tsx は口の担当者の id、pass-dialog.tsx は選んだ相手の id（toId）、distribute-dialog.tsx は人のときだけ toId を渡す", () => {
  const panel = src("features/F4/create-ticket/detail-panel.tsx");
  expect(panel).toMatch(/assigneeId/);
  expect(panel).toMatch(/personTone\(/);
  expect(src("features/F4/create-ticket/ticket-detail.tsx")).toMatch(/assigneeId=\{[^}]*d\.assignee\?\.id/);
  expect(src("features/F4/create-ticket/detail-types.ts")).toMatch(/assignee:\s*\{[^}]*\bid\?:\s*string/);
  const views = src("features/F8/handover/views.tsx");
  expect(views).toMatch(/import\s*\{[^}]*\bpersonTone\b[^}]*\}\s*from\s*"@\/components\/k\/tone"/);
  expect(views).toMatch(/toId\?:\s*string/);
  expect(src("features/F8/handover/assignee-action.tsx")).toMatch(/\bid=\{/);
  expect(src("features/F8/handover/pass-dialog.tsx")).toMatch(
    /toId=\{who\?\.id\}|toId:\s*who\.id|\.\.\.\(who\s*\?\s*\{\s*toId:\s*who\.id\s*\}/,
  );
  expect(src("features/F8/handover/distribute-dialog.tsx")).toMatch(
    /dest\.kind\s*===\s*"group"[\s\S]{0,120}toId|toId[\s\S]{0,120}dest\.kind/,
  );
});

test("K1486-ST-002 丸の色の規則：ticket-detail.css に .k-detail-avatar[data-f7-tone] が var(--k-f7-tone) を塗り、字は var(--k-on-primary)", () => {
  const css = src("features/F4/create-ticket/ticket-detail.css");
  expect(css).toMatch(
    /\.k-detail-avatar\[data-f7-tone\]\s*\{[^}]*background:\s*var\(--k-f7-tone\)[^}]*color:\s*var\(--k-on-primary\)/,
  );
});

// ---- 下絵 ----

test("K1486-UI-001 下絵 f8-people-colors（幅 1440・375）：詳細の担当者「高本 聖斗」の丸と、相手を選ぶ小窓の「高本 聖斗」の丸は同じ personTone(m1)。小窓の人の丸はどれも 6 色のどれかで塗りは --k-f7-tone・字は on-primary、同じ名前は同じ色", async ({
  page,
}) => {
  await guard(page);
  for (const w of [1440, 375]) {
    await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
    expect((await page.goto("/dev/mock/f8/f8-people-colors"))?.status()).toBe(200);
    await expect(page.locator('[data-mock="f8-people-colors"]')).toBeVisible();
    const items = page.locator(".k-hnd-pick-item");
    expect(await items.count()).toBeGreaterThanOrEqual(3);
    const byName = new Map<string, string | null>();
    for (const it of await items.all()) {
      const a = await look(it.locator(".k-detail-avatar"));
      const name = (await it.locator(".k-hnd-pick-name").textContent())?.replace(/（.*）$/, "") ?? "";
      expect(PERSON_TONES, `${w} ${name}`).toContain(a.tone);
      expect(a.bg).toBe(a.want);
      expect(a.fg).toBe(a.white);
      if (byName.has(name)) expect(a.tone).toBe(byName.get(name));
      byName.set(name, a.tone);
    }
    expect(byName.get("高本 聖斗")).toBe(personTone("m1"));
    if (w === 1440) {
      const panel = await look(page.locator(".k-detail-who .k-detail-avatar").first());
      expect([panel.text, panel.tone]).toEqual(["高", personTone("m1")]);
    }
  }
});

// ---- 本番 ----

test("K1486-UI-002 本番の詳細 /tickets/<id>（幅 1440）：口の担当者 { id: 佐藤の id, display_name: 佐藤 } の丸は、答えが映るのを待つと personTone(佐藤の id)・頭文字「佐」・塗りは --k-f7-tone", async ({
  page,
}) => {
  await openDetail(page, { id: SATO, display_name: "佐藤" });
  const av = page.locator(".k-detail-who .k-detail-avatar").first();
  await expect(av).toHaveAttribute("data-f7-tone", personTone(SATO));
  const a = await look(av);
  expect(a.text).toBe("佐");
  expect(a.bg).toBe(a.want);
  expect(a.fg).toBe(a.white);
});

test("K1486-UI-003 本番の詳細で口の担当者に id が無い（前の形の答え { display_name: 佐藤 }）：丸は頭文字「佐」を出し、data-f7-tone を持たない（人の色を当て推量しない）", async ({
  page,
}) => {
  await openDetail(page, { display_name: "佐藤" });
  const av = page.locator(".k-detail-who .k-detail-avatar").first();
  await expect(av).toHaveText("佐");
  await expect(av).not.toHaveAttribute("data-f7-tone", /.*/);
});
