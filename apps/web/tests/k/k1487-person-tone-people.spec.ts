// K-1487「人の色を自分の設定の顔・招く画面の人の行・運営の人の丸にも：personTone に寄せ、id を受け取らない部品に id を渡す」の試験（実 Chrome と、ファイルを読む試験・実装より先に積む）。
//   人の色は人の id から 6 色（components/k/tone.ts の personTone）。同じ人はどの画面でも同じ色（D-128.189・answer=0f402996b8ef）。id が無ければ色を付けない。
//   的：下絵 /dev/mock/v104-controls/people-account（自分の設定）・/dev/mock/f8/inv-members（招く画面の人の行）・/dev/mock/f12-ops/op-team（運営の人）と、
//   本番の /account・自分のメニュー（口は f10-ops-kit の差し替え）・/ops/team・/ops/tenants/<id>?tab=members（口は ops-mock の差し替え）。
//   見本の人の id は置き場全部で 1 人 1 つ（高本 taka・佐藤 sato・鈴木 suzuki・田中 tanaka・CS-D の決め 2026-12-02）
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { personTone } from "../../components/k/tone";
import { ID, WS_NAME, openAt } from "./f10-kit";
import { mockOps as mockMe } from "./f10-ops-kit";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { mockTeam, TEAM_A } from "./ops-team-mock";
import { mockWs } from "./ops-ws-mock";
import { WS_ID, WS_MEMBERS } from "./ops-ws-answers";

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

test("K1487-ST-001 id を渡す所：自分の設定（me-menu-shape.ts の whoOf が member.id・menu.tsx の顔・me-shape.ts の toProfileState が memberId・profile.tsx の顔 2 つ）、招く画面の人の行（invite/views.tsx）、運営（components/k/ops-shell.tsx の operator.id?・ops-frame.tsx が外枠の口の operator.member_id・ops-parts.tsx の Person の id?・tenant-tabs.tsx と views-team.tsx が行の id）が personTone を読む", () => {
  expect(src("features/F10/account/me-menu-shape.ts")).toMatch(/\bid:\s*m\.id\b/);
  expect(src("features/F10/account/me-shape.ts")).toMatch(/memberId:\s*(a\.member|m)\.id\b/);
  expect(src("features/F10/invite/views.tsx")).toMatch(/personTone\(r\.id\)/);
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
  const frame = src("features/F12/ops/ops-frame.tsx");
  expect(frame).toMatch(/\boperator\b[\s\S]{0,80}\bmember_id\b/);
  expect(frame).not.toMatch(/\bid:\s*session\?\.user\.id/);
  expect(src("features/F12/ops/ops-parts.tsx")).toMatch(/\bid\?:\s*string/);
  expect(src("features/F12/ops/tenant-tabs.tsx")).toMatch(/<Person[^>]*(\bid=|\{\s*id:\s*m\.id)/);
  expect(src("features/F12/ops/views-team.tsx")).toMatch(/<Person[^>]*(\bid=|\{\s*id:\s*t\.id)/);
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

test("K1487-UI-001 下絵 people-account（自分の設定 › プロフィール・幅 1440・375）：顔の丸（文字のとき）は personTone(taka)（高本の見本の id）・頭文字「高」・塗りは --k-f7-tone・字は on-primary", async ({
  page,
}) => {
  for (const w of [1440, 375]) {
    await open(page, "/dev/mock/v104-controls/people-account", "people-account", w);
    const a = await look(page.locator(".k-f10a-face .k-f10a-avatar").first());
    expect([a.text, a.tone], `幅 ${w}`).toEqual(["高", personTone("taka")]);
    expect(a.bg).toBe(a.want);
    expect(a.fg).toBe(a.white);
  }
});

test("K1487-UI-002 下絵 inv-members（招く画面の人の行・幅 1440）：招待中でない行の丸はその行の人の見本の id（メールの頭・takamoto は taka）の personTone で塗りは --k-f7-tone、同じメールの行は同じ色（営業と受託開発の両方にいる佐藤・田中も）。招待中の行の丸は「？」で色を持たない", async ({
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
    const head = mail.split("@")[0] ?? "";
    expect(a.tone, mail).toBe(personTone(head === "takamoto" ? "taka" : head));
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

test("K1487-UI-008 横の溢れ：下絵 people-account・inv-members・op-team を幅 375・768・1440 で開くと、document.documentElement の scrollWidth − clientWidth が 0", async ({
  page,
}) => {
  const screens: Array<[string, string]> = [
    ["/dev/mock/v104-controls/people-account", "people-account"],
    ["/dev/mock/f8/inv-members", "inv-members"],
    ["/dev/mock/f12-ops/op-team", "op-team"],
  ];
  for (const [path, mock] of screens) {
    for (const w of [375, 768, 1440]) {
      await open(page, path, mock, w);
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, `${mock} 幅 ${w}`).toBe(0);
    }
  }
});

// ---- 本番 ----

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.describe("本番の自分の設定", () => {
  test.beforeAll(async () => {
    owner = await signupViaApi(WS_NAME);
  });

  test("K1487-UI-004 本番の /account（幅 1440）：getMe の member.id（ID.takamoto）の答えが映るのを待つと、プロフィールの顔の丸は personTone(ID.takamoto)・「高」・塗りは --k-f7-tone・字は on-primary", async ({
    page,
  }) => {
    await mockMe(page);
    await openAt(page, owner.token, "/account");
    const av = page.locator(".k-f10a-face .k-f10a-avatar").first();
    await expect(av).toHaveAttribute("data-f7-tone", personTone(ID.takamoto));
    const a = await look(av);
    expect(a.text).toBe("高");
    expect(a.bg).toBe(a.want);
    expect(a.fg).toBe(a.white);
  });

  test("K1487-UI-005 本番の自分のメニュー（/tickets・幅 1440）：メニューを開いて getMe の答えが映るのを待つと、頭の顔の丸は personTone(ID.takamoto)・「高」・塗りは --k-f7-tone", async ({
    page,
  }) => {
    await mockMe(page);
    await openAt(page, owner.token, "/tickets");
    await page.getByRole("button", { name: "自分のメニュー", exact: true }).first().click();
    const av = page.getByRole("menu", { name: "自分のメニュー", exact: true }).locator(".k-f10a-who .k-f10a-avatar");
    await expect(av).toHaveAttribute("data-f7-tone", personTone(ID.takamoto));
    const a = await look(av);
    expect(a.text).toBe("高");
    expect(a.bg).toBe(a.want);
  });
});

test("K1487-UI-006 本番の運営の人 /ops/team（幅 1440）：外枠の運営の丸は外枠の口の operator.member_id（＝運営の人の 1 行目 TEAM_A[0] の member_id）の personTone、運営の人の 1 行目の丸も personTone(その行の member_id) で、同じ人なので両方の data-f7-tone が等しい（ログインの id u-k965 ではない）。どちらも答えが映るのを待ち、塗りは --k-f7-tone・字は on-primary", async ({
  page,
  baseURL,
}) => {
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: TEAM_A[0]!.member_id, caps: [...TEAM_A[0]!.caps] } }) },
  });
  await mockTeam(page);
  await signInOps(page, local(baseURL), "/ops/team");
  const op = page.locator(".k-avatar").first();
  await expect(op).toHaveAttribute("data-f7-tone", personTone(TEAM_A[0]!.member_id));
  const o = await look(op);
  expect(o.bg).toBe(o.want);
  expect(o.fg).toBe(o.white);
  const row = page.locator(".k-op-avatar").first();
  await expect(row).toHaveAttribute("data-f7-tone", personTone(TEAM_A[0]!.member_id));
  const r = await look(row);
  expect(r.bg).toBe(r.want);
  expect(r.fg).toBe(r.white);
  expect(o.tone).toBe(r.tone);
});

test("K1487-UI-007 本番のワークスペースの人 /ops/tenants/<id>?tab=members（幅 1440）：1 行目の人の丸は答えが映るのを待つと personTone(その行の member_id)・塗りは --k-f7-tone", async ({
  page,
  baseURL,
}) => {
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: "op", caps: ["inquiry", "money", "peek", "stop", "notice"] } }) },
  });
  await mockWs(page);
  await signInOps(page, local(baseURL), `/ops/tenants/${WS_ID}?tab=members`);
  const row = page.locator(".k-op-avatar").first();
  await expect(row).toHaveAttribute("data-f7-tone", personTone(WS_MEMBERS[0]!.member_id));
  const r = await look(row);
  expect(r.bg).toBe(r.want);
});
