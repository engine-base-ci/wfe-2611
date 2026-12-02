// K-1487「人の色を自分の設定の顔・招く画面の人の行・運営の人の丸にも：personTone に寄せ、id を受け取らない部品に id を渡す」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   人の色は人の id から 6 色（components/k/tone.ts の personTone）。同じ人はどの画面でも同じ色（D-128.189・answer=0f402996b8ef）。id が無ければ色を付けない。
//   的：下絵 /dev/mock/v104-controls/people-account（自分の設定）・/dev/mock/f8/inv-members（招く画面の人の行）・/dev/mock/f12-ops/op-team（運営の人）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { personTone } from "../../components/k/tone";
import { ID } from "./f10-kit";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "../..");
const PERSON_TONES = ["teal", "indigo", "lavender", "amber", "coral", "sage"];
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
const src = (f: string): string => strip(readFileSync(join(WEB, f), "utf8"));
const TONE_IMPORT = /import\s*\{[^}]*\bpersonTone\b[^}]*\}\s*from\s*"@\/components\/k\/tone"/;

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

async function open(page: Page, path: string, mock: string, width = 1440): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\//, (route) => route.fulfill({ status: 599, body: "" }));
  await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
  expect((await page.goto(path))?.status()).toBe(200);
  await expect(page.locator(`[data-mock="${mock}"]`)).toBeVisible();
}

// ---- ファイルの突き合わせ ----

test("K1487-ST-001 id を渡す所：自分の設定（me-menu-shape.ts の whoOf が member.id・menu.tsx の顔・me-shape.ts の toProfileState が memberId・profile.tsx の顔 2 つ）、招く画面の人の行（invite/views.tsx）、運営（components/k/ops-shell.tsx の operator.id?・ops-frame.tsx がログインの人の id・ops-parts.tsx の Person の id?・tenant-tabs.tsx と views-team.tsx が行の id）が personTone を読む", () => {
  expect(src("features/F10/account/me-menu-shape.ts")).toMatch(/\bid:\s*m\.id\b/);
  expect(src("features/F10/account/me-shape.ts")).toMatch(/memberId:\s*a\.member\.id\b/);
  for (const f of [
    "features/F10/account/menu.tsx",
    "features/F10/account/profile.tsx",
    "features/F10/invite/views.tsx",
    "components/k/ops-shell.tsx",
    "features/F12/ops/ops-parts.tsx",
  ]) {
    const c = src(f);
    expect(c, f).toMatch(TONE_IMPORT);
    expect(c, f).toMatch(/personTone\(/);
  }
  expect(src("components/k/ops-shell.tsx")).toMatch(/operator:\s*\{[^}]*\bid\?:\s*string/);
  expect(src("features/F12/ops/ops-frame.tsx")).toMatch(/session\?\.user\.id/);
  expect(src("features/F12/ops/ops-parts.tsx")).toMatch(/\bid\?:\s*string/);
  expect(src("features/F12/ops/tenant-tabs.tsx")).toMatch(/<Person[^>]*\bid=/);
  expect(src("features/F12/ops/views-team.tsx")).toMatch(/<Person[^>]*\bid=/);
});

test("K1487-ST-002 丸の色の規則：account.css の .k-f10a-avatar[data-f7-tone]・invite.css の .k-inv-avatar[data-f7-tone]・ops.css の .k-op-avatar[data-f7-tone] が var(--k-f7-tone) を塗り、字は var(--k-on-primary)", () => {
  for (const [f, sel] of [
    ["features/F10/account/account.css", "k-f10a-avatar"],
    ["features/F10/invite/invite.css", "k-inv-avatar"],
    ["features/F12/ops/ops.css", "k-op-avatar"],
  ] as const)
    expect(src(f), f).toMatch(
      new RegExp(
        `\\.${sel}\\[data-f7-tone\\]\\s*\\{[^}]*background:\\s*var\\(--k-f7-tone\\)[^}]*color:\\s*var\\(--k-on-primary\\)`,
      ),
    );
});

// ---- 下絵 ----

test("K1487-UI-001 下絵 people-account（自分の設定 › プロフィール・幅 1440・375）：顔の丸（文字のとき）は personTone(高本の見本の id＝f10-kit の ID.takamoto・本番の試験の me() と同じ)・頭文字「高」・塗りは --k-f7-tone・字は on-primary", async ({
  page,
}) => {
  for (const w of [1440, 375]) {
    await open(page, "/dev/mock/v104-controls/people-account", "people-account", w);
    const a = await look(page.locator(".k-f10a-face .k-f10a-avatar").first());
    expect([a.text, a.tone], `幅 ${w}`).toEqual(["高", personTone(ID.takamoto)]);
    expect(a.bg).toBe(a.want);
    expect(a.fg).toBe(a.white);
  }
});

test("K1487-UI-002 下絵 inv-members（招く画面の人の行・幅 1440）：招待中でない行の丸はどれも 6 色のどれかで塗りは --k-f7-tone、同じメールの行は同じ色。招待中の行の丸は「？」で色を持たない", async ({
  page,
}) => {
  await open(page, "/dev/mock/f8/inv-members", "inv-members");
  const rows = page.locator(".k-inv-row");
  expect(await rows.count()).toBeGreaterThanOrEqual(3);
  const byMail = new Map<string, string | null>();
  let people = 0;
  for (const r of await rows.all()) {
    const a = await look(r.locator(".k-inv-avatar"));
    if (a.text === "？") {
      expect(a.tone).toBeNull();
      continue;
    }
    people += 1;
    expect(PERSON_TONES).toContain(a.tone);
    expect(a.bg).toBe(a.want);
    const mail = ((await r.locator(".k-inv-sub").first().textContent()) ?? "").trim();
    if (byMail.has(mail)) expect(a.tone, mail).toBe(byMail.get(mail));
    byMail.set(mail, a.tone);
  }
  expect(people).toBeGreaterThanOrEqual(3);
});

test("K1487-UI-003 下絵 op-team（運営の人・見本は id を持たない）：人の丸 .k-op-avatar は頭文字を出し、data-f7-tone を持たない（id が無ければ人の色を当て推量しない）。外枠の運営の丸 .k-avatar も id が無いので data-f7-tone を持たない", async ({
  page,
}) => {
  await open(page, "/dev/mock/f12-ops/op-team", "op-team");
  const avs = page.locator(".k-op-avatar");
  expect(await avs.count()).toBeGreaterThanOrEqual(2);
  for (const l of await avs.all()) {
    await expect(l).not.toHaveText("");
    await expect(l).not.toHaveAttribute("data-f7-tone", /.*/);
  }
  await expect(page.locator(".k-avatar").first()).not.toHaveAttribute("data-f7-tone", /.*/);
});
