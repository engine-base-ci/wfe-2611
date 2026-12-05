// K-1486「人の色をチケットの詳細の担当者と引き継ぎの人の丸にも：personTone に寄せ、id を受け取らない部品に id を渡す」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   人の色は人の id から 6 色（components/k/tone.ts の personTone）。同じ人はどの画面でも同じ色（D-128.189・answer=0f402996b8ef）。
//   的：下絵 /dev/mock/v104-controls/people-handover（K-1434 の置き場・下絵 f8-pick を描く）と、本番の /tickets/<id>（口は list-mock の差し替えに、詳細の口の答えだけ上書き）。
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

test("K1486-ST-001 id を渡す所：本番の詳細の担当者の丸は F8 の AssigneeSlot が描く AssigneeAction → AssigneeValue の丸。views.tsx は丸の部品に id を受けて personTone、assignee-action.tsx は getTicket の担当者の id を渡す、pass-dialog.tsx は選んだ相手の id（toId）、distribute-dialog.tsx は人（member）のときだけ toId を渡しグループのときは渡さない", () => {
  const views = src("features/F8/handover/views.tsx");
  expect(views).toMatch(/import\s*\{[^}]*\bpersonTone\b[^}]*\}\s*from\s*"@\/components\/k\/tone"/);
  expect(views).toMatch(/personTone\(/);
  expect(views).toMatch(/toId\?:\s*string/);
  expect(src("features/F8/handover/assignee-action.tsx")).toMatch(/\bid=\{|\{\s*id\b|\bid:\s*/);
  expect(src("features/F8/handover/pass-dialog.tsx")).toMatch(
    /toId=\{who\?\.id\}|toId:\s*who\.id|\.\.\.\(who\s*\?\s*\{\s*toId:\s*who\.id\s*\}/,
  );
  expect(src("features/F8/handover/distribute-dialog.tsx")).toMatch(
    /dest\.kind\s*===\s*"group"\s*\?\s*\{\s*\}\s*:\s*\{\s*toId:\s*dest\.id|dest\.kind\s*!==\s*"group"\s*\?\s*\{\s*toId:\s*dest\.id|dest\.kind\s*===\s*"member"\s*\?\s*\{\s*toId:\s*dest\.id/,
  );
});

test("K1486-ST-002 丸の色の規則：ticket-detail.css に .k-detail-avatar[data-f7-tone] が var(--k-f7-tone) を塗り、字は var(--k-on-primary)", () => {
  const css = src("features/F4/create-ticket/ticket-detail.css");
  expect(css).toMatch(
    /\.k-detail-avatar\[data-f7-tone\]\s*\{[^}]*background:\s*var\(--k-f7-tone\)[^}]*color:\s*var\(--k-on-primary\)/,
  );
});

// ---- 下絵 ----

test("K1486-UI-001 下絵 people-handover（幅 1440・375）：詳細の担当者「高本 聖斗」の丸と、相手を選ぶ小窓の「高本 聖斗」の丸は同じ personTone(taka)（見本の人の id は置き場全部で 1 人 1 つ）。小窓の人の丸はどれも 6 色のどれかで塗りは --k-f7-tone・字は on-primary、同じ名前は同じ色", async ({
  page,
}) => {
  await guard(page);
  for (const w of [1440, 375]) {
    await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
    expect((await page.goto("/dev/mock/v104-controls/people-handover"))?.status()).toBe(200);
    await expect(page.locator('[data-mock="people-handover"]')).toBeVisible();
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
    expect(byName.get("高本 聖斗")).toBe(personTone("taka"));
    expect(byName.get("佐藤 花子")).toBe(personTone("sato"));
    if (w === 1440) {
      const panel = await look(page.locator(".k-detail-who .k-detail-avatar").first());
      expect([panel.text, panel.tone]).toEqual(["高", personTone("taka")]);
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

// ---- 横の溢れ（幅 375・768・1440） ----

const overflowX = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("K1486-UI-004 下絵 people-handover と本番の詳細 /tickets/<id>（担当者 { id: 佐藤の id }）を幅 375・768・1440 で開くと、どちらも横の溢れ（scrollWidth − clientWidth）が 0（下絵は小窓の丸が見え、本番は幅 1440 で担当者の丸が personTone(佐藤の id)）", async ({
  page,
}) => {
  await guard(page);
  for (const w of [375, 768, 1440]) {
    await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
    expect((await page.goto("/dev/mock/v104-controls/people-handover"))?.status()).toBe(200);
    await expect(page.locator(".k-hnd-pick-item .k-detail-avatar").first()).toBeVisible();
    await expect.poll(() => overflowX(page), `下絵 幅 ${w} の横溢れ`).toBe(0);
  }
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await openDetail(page, { id: SATO, display_name: "佐藤" });
  const id = idOf(1);
  for (const w of [375, 768, 1440]) {
    await page.setViewportSize({ width: w, height: w === 375 ? 812 : 900 });
    expect((await page.goto(`/tickets/${id}`))?.status()).toBe(200);
    if (w === 1440) {
      await expect(page.locator(".k-detail-who .k-detail-avatar").first()).toHaveAttribute(
        "data-f7-tone",
        personTone(SATO),
      );
    }
    await expect.poll(() => overflowX(page), `本番の詳細 幅 ${w} の横溢れ`).toBe(0);
  }
});
