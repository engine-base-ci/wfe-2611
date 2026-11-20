// K-460「段 8 の部品とモック（/dev/mock/f7 の 45 の状態）・正本に足す値・カレンダーの部品の決め・知らせに押せるボタン（useNotify の action）・決定ログ §151 を本線に入れる」の試験
//   （実 Chrome と、ファイル・検査の道具を読む試験・実装より先に積む）。
//   的：開発用の置き場 /dev/mock/f7（索引）と /dev/mock/f7/<状態>。モックは本番と同じ部品（features/F7/<区画>/views.tsx・components/k・前からの features/F4・F5）を
//   決めた値で並べたもの。後ろの画面の葉（K-466・K-467・K-471・K-478〜K-482・K-484・K-486・K-590）が、このモックを正の絵にして本物の値と動きをつなぐ。
//   見ること：45 の状態が全部描ける・幅 375／768／1440 で横のはみ出し 0・状態の持ち主は画面の葉・部品は見た目だけ・
//   下絵が借りていた値を正本の名前にした（値は見た目が変わらない）・決定ログ §151・カレンダーの部品の決め・知らせの「元に戻す」ボタン。
//   差し込み口（外枠・一覧・詳細）は K-599 が持つので、ここでは見ない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { isBuilt } from "../../lib/built-routes";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../../..");
const WEB = join(HERE, "../..");
const STATES = join(WEB, "app/(dev)/dev/mock/f7/states");
const F7 = join(WEB, "features/F7");
const DESIGN = join(ROOT, "04_design/DESIGN-kaname.md");
const TOKENS = join(WEB, "styles/k-tokens.css");
const GATE = join(ROOT, "design-gate.json");
const LOG = join(ROOT, "01_hearing/決定ログ_進行中.md");
const DOC = join(ROOT, "07_functional/段8-F7");

/** 画面の葉と、その葉が本物にするモックの状態（11_tickets/K-460.md の MK-001・切り方.md 2 章。口の葉・試験の葉は持たない） */
const LEAVES: Record<string, readonly string[]> = {
  "K-466": ["f7-shell-badges"],
  "K-467": ["f7-bell-open", "f7-bell-past", "f7-bell-filter", "f7-bell-empty", "f7-bell-failed", "f7-bell-mobile"],
  "K-471": ["f7-search-start", "f7-search-results", "f7-search-empty", "f7-search-wait", "f7-search-mobile"],
  "K-478": [
    "f7-mine",
    "f7-mine-mobile",
    "f7-filter-advanced",
    "f7-view-settings",
    "f7-mine-settings",
    "f7-tidy-marks",
    "f7-tidy-numbers",
    "f7-tidy-stuck-up",
  ],
  "K-479": ["f7-save-dialog", "f7-save-error", "f7-saved-menu"],
  "K-480": ["f7-overview"],
  "K-481": ["f7-calendar", "f7-calendar-day", "f7-view-empty"],
  "K-482": ["f7-gantt", "f7-gantt-move", "f7-gantt-nodate", "f7-hold-view"],
  "K-484": ["f7-tidy-due", "f7-tidy-due-error"],
  "K-486": [
    "f7-stop-pc-closed",
    "f7-stop-ask-again",
    "f7-stop-broken",
    "f7-stop-retry",
    "f7-stop-takeover",
    "f7-stop-denied",
  ],
  "K-590": [
    "f7-delete-menu",
    "f7-delete-confirm",
    "f7-delete-children",
    "f7-delete-denied",
    "f7-delete-undo",
    "f7-delete-archive",
  ],
};
const ALL = Object.values(LEAVES).flat();
const OWNER = new Map(Object.entries(LEAVES).flatMap(([k, ids]) => ids.map((id) => [id, k] as const)));

/** 状態のファイルから、状態の id と持ち主（id の後ろ 700 字の中で最初の "K-数"。消すの状態は deleted(…) が "K-590" を渡す）を拾う */
function mockEntries(): { id: string; ticket: string }[] {
  const out: { id: string; ticket: string }[] = [];
  for (const f of readdirSync(STATES).filter((n) => n.endsWith(".tsx"))) {
    const src = readFileSync(join(STATES, f), "utf8");
    for (const m of src.matchAll(/(?:\bid: |\bentry\(\s*|\bdeleted\(\s*)"(f7-[a-z0-9-]+)"/g)) {
      const id = m[1]!;
      const near = src.slice(m.index!, m.index! + 700).match(/"(K-\d+)"/)?.[1];
      out.push({ id, ticket: id.startsWith("f7-delete-") ? "K-590" : (near ?? "") });
    }
  }
  return out;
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
async function openState(page: Page, id: string, width: number) {
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  const res = await page.goto(`/dev/mock/f7/${id}`);
  expect(res?.status(), `${id} を開けない`).toBe(200);
  await expect(page.locator(`[data-mock="${id}"]`)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}
const overflowX = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const runPy = (args: string[]) =>
  execFileSync("python3", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 300_000 });

// ---- ファイルの突き合わせ（ブラウザ不要） ----

test("K460-MK-001 モックの状態は 45 個で、画面の葉 11 本（K-466 1・K-467 6・K-471 5・K-478 8・K-479 3・K-480 1・K-481 3・K-482 4・K-484 2・K-486 6・K-590 6）が持つ状態の和とちょうど同じ（余りも欠けも重なりも 0）", () => {
  const ids = mockEntries().map((e) => e.id);
  expect(ids.length).toBe(45);
  expect(new Set(ids).size, "同じ id が 2 つある").toBe(ids.length);
  expect([...ids].sort()).toEqual([...ALL].sort());
  expect(ALL.length).toBe(45);
});

test("K460-MK-002 各状態の持ち主は画面の葉（口の葉・試験の葉を指さない）・leaf の欄と ticket の欄が同じ字・screen は shell か tickets", () => {
  const bad = mockEntries()
    .filter((e) => OWNER.get(e.id) !== e.ticket)
    .map((e) => `${e.id}：${e.ticket || "持ち主なし"}（正は ${OWNER.get(e.id) ?? "無い"}）`);
  expect(bad, bad.join("\n")).toEqual([]);
  const types = readFileSync(join(WEB, "app/(dev)/dev/mock/f7/types.ts"), "utf8");
  expect(types).toMatch(/screen: "shell" \| "tickets"/);
  expect(types).toMatch(/\bticket: string/);
  const mocks = readFileSync(join(WEB, "app/(dev)/dev/mock/f7/mocks.tsx"), "utf8");
  for (const area of ["notice", "overview", "saved", "stopped"]) expect(mocks, area).toContain(`./states/${area}`);
  expect(mocks).not.toMatch(/\bK-0\b/);
});

test("K460-MK-003 部品は見た目だけ：features/F7 の .tsx は口を呼ばない（fetch・lib/api・useRouter・lib/auth・useQuery）・生の色や大きさを書かない（style=・#色・px）", () => {
  const files = walk(F7, [".tsx"]).filter((f) => !/-slot\.tsx$/.test(f));
  expect(files.length, "部品のファイルが 30 に満たない").toBeGreaterThanOrEqual(30);
  const bad: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    if (/\bfetch\(|lib\/api|useRouter|from "@\/lib\/auth|useQuery|useMutation/.test(src)) bad.push(`${f}：口を呼ぶ`);
    if (/style=\{|#[0-9a-fA-F]{3,6}\b|\b\d+px\b/.test(src)) bad.push(`${f}：生の値`);
  }
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K460-MK-004 道の一覧：/dev/mock/f7 と /dev/mock/f7/f7-bell-open が作った道", () => {
  expect(isBuilt("/dev/mock/f7")).toBe(true);
  expect(isBuilt("/dev/mock/f7/f7-bell-open")).toBe(true);
});

test("K460-MK-005 ガントの数の値（行の高さ・目盛りの高さ・セルの幅）は正本の名前から読む：gantt-inner.tsx に cellHeight・scaleHeight・cellWidth の数字の直書き（36・28・32・72・96）が無い", () => {
  const src = readFileSync(join(F7, "gantt/gantt-inner.tsx"), "utf8").replace(/^\s*\/\/.*$/gm, "");
  expect(src).not.toMatch(/cellHeight=\{\s*\d/);
  expect(src).not.toMatch(/scaleHeight=\{\s*\d/);
  expect(src).not.toMatch(/\{\s*day:\s*32\b|week:\s*72\b|month:\s*96\b/);
  expect(src).toMatch(/--k-c-gantt-(row|scale|cell)/);
});

// ---- 正本の値 ----

/** 下絵が借りていた値を、そのままの値で正本の名前にしたもの（名前 → 欄 → 値）。11_tickets/K-460.md の「足す値」の表 */
const ADDED: Record<string, Record<string, string>> = {
  "notice-panel": { width: "420px" },
  "search-panel": { width: "580px", top: "144px" },
  "notice-avatar": { width: "22px", height: "22px" },
  "more-menu-min": { width: "220px" },
  "calendar-day": { height: "112px" },
  "calendar-day-compact": { height: "56px" },
  "f7-dot": { width: "6px", height: "6px" },
  "gantt-body": { height: "624px" },
  "gantt-row": { height: "36px" },
  "gantt-scale": { height: "28px" },
  "gantt-cell-day": { width: "32px" },
  "gantt-cell-week": { width: "72px" },
  "gantt-cell-month": { width: "96px" },
};
const TONES = [
  "neutral",
  "indigo",
  "tertiary",
  "warning",
  "progress",
  "amber",
  "success",
  "danger",
  "hold",
  "teal",
  "teal-light",
  "lavender",
  "plum",
  "coral",
  "sage",
];

test("K460-DS-001 正本（DESIGN-kaname.md の components）と生成物（k-tokens.css）に、足す値 13 の部品・14 の欄が入っている（値は下絵が借りていた値のまま）", () => {
  const design = readFileSync(DESIGN, "utf8");
  const tokens = readFileSync(TOKENS, "utf8");
  const bad: string[] = [];
  let count = 0;
  for (const [part, props] of Object.entries(ADDED)) {
    const at = design.search(new RegExp(`^  ${part}:`, "m"));
    if (at < 0) {
      bad.push(`DESIGN に ${part} が無い`);
      continue;
    }
    const block = design.slice(at).split(/\n {2}[a-z0-9-]+:|\n[^ \n]/)[0]!;
    for (const [prop, value] of Object.entries(props)) {
      count++;
      if (!new RegExp(`\\b${prop}: "${value}"`).test(block)) bad.push(`DESIGN の ${part}.${prop} が ${value} でない`);
      const css = `--k-c-${part}-${prop}: ${value};`;
      if (!tokens.includes(css)) bad.push(`k-tokens.css に ${css} が無い`);
    }
  }
  expect(count).toBe(14);
  expect(bad, bad.join("\n")).toEqual([]);
});

test("K460-DS-002 下絵が借りていた値の置き換えを CSS に反映した：notice.css・search.css・calendar.css・gantt.css・delete.css が新しい名前を読み、前の借り物（--k-c-dialog-form-width・--k-c-dialog-connect-width・--k-c-detail-avatar-*・--k-c-pc-menu-min-width・--k-s-xl を掛ける式）が無い", () => {
  const css = (a: string, f: string) => readFileSync(join(F7, a, f), "utf8");
  const notice = css("notice", "notice.css");
  expect(notice).toContain("var(--k-c-notice-panel-width)");
  expect(notice).toContain("var(--k-c-notice-avatar-width)");
  expect(notice).not.toMatch(/dialog-form-width|detail-avatar/);
  const search = css("search", "search.css");
  expect(search).toContain("var(--k-c-search-panel-width)");
  expect(search).toContain("var(--k-c-search-panel-top)");
  expect(search).not.toMatch(/dialog-connect-width|--k-s-2xl/);
  const cal = css("calendar", "calendar.css");
  expect(cal).toContain("var(--k-c-calendar-day-height)");
  expect(cal).toContain("var(--k-c-calendar-day-compact-height)");
  expect(cal).toContain("var(--k-c-f7-dot-width)");
  expect(cal).not.toMatch(/calc\(var\(--k-s-xl\)|--k-s-xs\) \* 1\.5/);
  const gantt = css("gantt", "gantt.css");
  expect(gantt).toContain("var(--k-c-gantt-body-height)");
  expect(gantt).not.toMatch(/--k-s-xl\) \* 13/);
  expect(css("delete", "delete.css")).toContain("var(--k-c-more-menu-min-width)");
  expect(css("delete", "delete.css")).not.toContain("pc-menu-min");
});

test("K460-DS-003 見え方の色の段：DESIGN-kaname.md に「見え方の色の段」の節があり 15 の段の名前を持つ。tones.css は同じ 15 の段で、新しい色の値（#・rgb）を足していない", () => {
  const design = readFileSync(DESIGN, "utf8");
  const at = design.indexOf("見え方の色の段");
  expect(at, "DESIGN に「見え方の色の段」の節が無い").toBeGreaterThan(-1);
  const section = design.slice(at, at + 6000);
  for (const t of TONES) expect(section, `段 ${t}`).toContain(`\`${t}\``);
  const tones = readFileSync(join(F7, "overview/tones.css"), "utf8");
  const defined = [...tones.matchAll(/\[data-f7-tone="([a-z-]+)"\]/g)].map((m) => m[1]);
  expect([...defined].sort()).toEqual([...TONES].sort());
  expect(tones).not.toMatch(/#[0-9a-fA-F]{3,6}\b|rgba?\(/);
});

test("K460-DS-004 正本の値の検査（design_gate の D1〜D8）に FAIL が無い（新しい部品は対応する規則か訳つきの除外のどちらか）", () => {
  const base = [
    "scripts/ci/design_gate.py",
    "--design",
    "04_design/DESIGN-kaname.md",
    "--mocks",
    "apps/web/components/k",
    "apps/web/features",
    "--css",
    "apps/web/styles/k-tokens.css",
  ];
  expect(runPy([...base, "--part", "--scales", "--usage", "apps/web", "apps/bridge/src"])).not.toMatch(/\bFAIL\b/);
  expect(runPy([...base, "--part", "--no-components", "--raw-lengths"])).not.toMatch(/\bFAIL\b/);
  const gate = JSON.parse(readFileSync(GATE, "utf8")) as { component_exempt?: { part: string; reason: string }[] };
  for (const r of gate.component_exempt ?? []) expect(r.reason.trim().length, r.part).toBeGreaterThan(0);
});

// ---- 決定ログ・カレンダー・知らせのボタン ----

test("K460-DC-001 決定ログに §151（題に「段 8」）がちょうど 1 つ。confirmed の decision の印を持ち、表に D-151.1〜D-151.20 が順に抜けなく（n 行目が D-151.n）並ぶ。『決定ログに足す行.md』の行の ID と同じ集まり", () => {
  const text = readFileSync(LOG, "utf8");
  const heads = [...text.matchAll(/^## 151\.[^\n]*$/gm)];
  expect(heads.length).toBe(1);
  expect(heads[0]![0]).toContain("段 8");
  const body = text.slice(heads[0]!.index!).split(/\n## \d+\./)[0]!;
  expect(body).toMatch(/<!-- decision: D-151\s+status: confirmed/);
  const ids = [...body.matchAll(/^\|\s*(D-151\.\d+)\s*\|/gm)].map((m) => m[1]);
  expect(ids.length).toBeGreaterThanOrEqual(20);
  expect(ids).toEqual(ids.map((_, i) => `D-151.${i + 1}`));
  const doc = readFileSync(join(DOC, "決定ログに足す行.md"), "utf8");
  const docIds = [...doc.matchAll(/^\|\s*(D-151\.\d+)\s*\|/gm)].map((m) => m[1]);
  expect(docIds).toEqual(ids);
});

test("K460-DC-002 決定の検査（trace_gate）が 0 で終わり、D-151 の赤が無い。この葉の decisions: に D-151.1〜D-151.20 が全部ある", () => {
  // 赤なら runPy が stdout・stderr つきの例外を投げる（trace_gate の終わり方が 0 でない）
  const out = runPy(["scripts/ci/trace_gate.py"]);
  expect(out).not.toMatch(/\bT[0-9]\b[^\n]*D-151\.\d+/);
  const head = readFileSync(join(ROOT, "11_tickets/K-460.md"), "utf8").split("---")[1]!;
  const dec = (/^decisions:\s*\[(.*)\]$/m.exec(head)?.[1] ?? "").split(",").map((x) => x.trim());
  const missing = Array.from({ length: 20 }, (_, i) => `D-151.${i + 1}`).filter((d) => !dec.includes(d));
  expect(missing).toEqual([]);
});

test("K460-CAL-001 カレンダーの部品：外の部品（FullCalendar・schedule-x・react-big-calendar）は入れない。決めを 07_functional/段8-F7/カレンダーの部品.md に書き（理由 3 つ以上・K-481 に残す決め）、selected-stack.json の calendar が「未定」のままでない", () => {
  const pkg = readFileSync(join(WEB, "package.json"), "utf8");
  expect(pkg).not.toMatch(/fullcalendar|schedule-x|react-big-calendar/i);
  const doc = join(DOC, "カレンダーの部品.md");
  expect(existsSync(doc), "カレンダーの部品.md が無い").toBe(true);
  const md = readFileSync(doc, "utf8");
  expect(md).toContain("外の部品は入れない");
  expect((md.match(/^\s*[-・]\s*理由/gm) ?? []).length).toBeGreaterThanOrEqual(3);
  expect(md).toContain("K-481");
  const stack = JSON.parse(readFileSync(join(ROOT, "02_tech_stack/selected-stack.json"), "utf8")) as {
    stack: { frontend: { task_views: { calendar: string } } };
  };
  const cal = stack.stack.frontend.task_views.calendar;
  expect(cal).not.toContain("未定");
  expect(cal).toContain("features/F7/calendar");
});

test("K460-NT-001 知らせに押せるボタン：useNotify は action（{ label, onClick }）を受ける。UndoToast は sonner を直に読まず useNotify を使う。k.css に .k-toast-action があり正本のトークンだけを読む", () => {
  const notice = readFileSync(join(WEB, "components/k/notice.tsx"), "utf8");
  expect(notice).toMatch(/action\?:\s*\{\s*label:\s*string;\s*onClick:/);
  expect(notice).toMatch(/actionButton:\s*"k-toast-action"/);
  const undo = readFileSync(join(F7, "delete/undo-toast.tsx"), "utf8");
  expect(undo).not.toMatch(/from "sonner"/);
  expect(undo).toMatch(/useNotify/);
  const css = readFileSync(join(WEB, "components/k/k.css"), "utf8");
  const rule = /\.k-toast-action\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  expect(rule.length, ".k-toast-action の規則が無い").toBeGreaterThan(0);
  expect(rule).not.toMatch(/#[0-9a-fA-F]{3,6}\b|\b\d+px\b/);
});

// ---- モックの置き場（実 Chrome） ----

test("K460-UI-001 索引 /dev/mock/f7 に 45 のリンク（/dev/mock/f7/<状態>）。「この状態はありません」が無い", async ({
  page,
}) => {
  await guard(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  expect((await page.goto("/dev/mock/f7"))?.status()).toBe(200);
  const links = page.locator('a[href^="/dev/mock/f7/"]');
  await expect(links).toHaveCount(45);
  const hrefs = await links.evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect([...hrefs].sort()).toEqual(ALL.map((id) => `/dev/mock/f7/${id}`).sort());
});

for (const width of [375, 768, 1440] as const) {
  test(`K460-UI-00${width === 375 ? 2 : width === 768 ? 3 : 4} 幅 ${width}：45 の状態が 200 で開き、「この状態はありません」が無く、横のはみ出し 0`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await guard(page);
    const bad: string[] = [];
    for (const id of ALL) {
      await openState(page, id, width);
      await expect(page.getByText("この状態はありません")).toHaveCount(0);
      const over = await overflowX(page);
      if (over > 0) bad.push(`${id}：横に ${over}px はみ出す`);
    }
    expect(bad, bad.join("\n")).toEqual([]);
  });
}

test("K460-UI-005 描き直し：45 の状態で pageerror と hydration の知らせが 0", async ({ page }) => {
  test.setTimeout(240_000);
  await guard(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /hydrat/i.test(m.text())) errors.push(m.text());
  });
  for (const id of ALL) {
    await openState(page, id, 1440);
    await page.waitForLoadState("networkidle");
  }
  expect(errors, errors.join("\n")).toEqual([]);
});

test("K460-UI-006 知らせの「元に戻す」：f7-delete-undo に、知らせの置き場（名前「知らせ」）の中で「元に戻す」のボタンが見え、位置が画面の中", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "f7-delete-undo", 1440);
  const region = page.getByRole("region", { name: "知らせ" });
  const btn = region.getByRole("button", { name: "元に戻す", exact: true });
  await expect(btn).toBeVisible();
  const box = (await btn.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  expect(box.width).toBeGreaterThanOrEqual(24);
  expect(box.height).toBeGreaterThanOrEqual(24);
});

test("K460-UI-007 値を置き換えても見た目が変わらない：知らせの箱の幅 420・探す箱の幅 580・探す箱の上端は帯の下 96（幅 1440）・カレンダーの日の高さ 112（幅 1440）・56（幅 375）", async ({
  page,
}) => {
  await guard(page);
  await openState(page, "f7-bell-open", 1440);
  const notice = page.getByRole("region", { name: "知らせ", exact: true }).first();
  expect(Math.round((await notice.boundingBox())!.width)).toBe(420);
  await openState(page, "f7-search-results", 1440);
  const search = page.locator(".k-f7-search");
  const sb = (await search.boundingBox())!;
  expect(Math.round(sb.width)).toBe(580);
  expect(Math.round(sb.y)).toBe(144);
  await openState(page, "f7-calendar", 1440);
  expect(Math.round((await page.locator(".k-f7-calendar-cell").first().boundingBox())!.height)).toBe(112);
  await openState(page, "f7-calendar", 375);
  expect(Math.round((await page.locator(".k-f7-calendar-cell").first().boundingBox())!.height)).toBe(56);
});
