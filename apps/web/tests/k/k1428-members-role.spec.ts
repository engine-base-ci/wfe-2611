// v1.0.4 K-1428（R12）「ワークスペースの管理 › メンバーの役割を、役割の色の札にする（自分の行は札＋鍵の印＋「自分では変えられません」・ほかの行は共通の選ぶ欄）」の画面の試験
//   （実 Chrome・実装より先に積む）。正のモック：/dev/mock/v104-controls/members-roles・members-role-open（写し .ticket-flow/out/v1.0.4/controls/shots/members-role*）。
//   前は自分の行を押せない ▾（aria-disabled）で描いていて、globals.css の薄さ 0.55 と灰の字が重なり、紺の札が灰に褪せて押せない物に見えた（代表の指摘）。
//   ログイン・外枠・役は本物。メンバーの口は f10-kit.ts の mockApi で網の手前で差し替える。選ぶ欄（KSelect）と札（Face・roleTone）は K-1435・K-1434 の物。
//   固定の待ちは使わない。テストはチケットを作る人が書き、実装する人は変えない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { F10_PAIRS, WS_NAME, mockApi, openAt, overflowX } from "./f10-kit";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

const PATH = "/members";
const group = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const row = (page: Page, g: string, who: string) => group(page, g).locator(".k-f10m-row").filter({ hasText: who });
const roleSel = (page: Page, g: string, who: string) =>
  row(page, g, who).getByRole("combobox", { name: new RegExp(`^${who}の役割`) });
const TONE: Record<string, string> = {
  管理者: "indigo",
  マネージャー: "teal",
  メンバー: "lavender",
  閲覧のみ: "neutral",
};
/** 札そのもの（.k-face・役割は .k-chip）から祖先までの不透明度の積（札・札の包み・行のどこに薄さを掛けても 1 未満になる） */
const opacity = (face: Locator) =>
  face
    .first()
    .evaluate((el) => {
      let o = 1;
      for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
      return o;
    });

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});
async function openList(page: Page, width = 1440): Promise<void> {
  await mockApi(page);
  await openAt(page, owner.token, PATH, width);
  await expect(page.locator(".k-f10m-group")).toHaveCount(3);
}
async function openGroup(page: Page, name: string): Promise<void> {
  const t = group(page, name).locator(".k-f10m-toggle");
  if ((await t.getAttribute("aria-expanded")) !== "true") await t.click();
  await expect(t).toHaveAttribute("aria-expanded", "true");
}

for (const [id, drive] of [
  ["members-roles", async (_p: Page) => undefined],
  ["members-role-open", async (p: Page) => roleSel(p, "営業", "鈴木 一郎").click()],
] as const) {
  for (const w of MATCH_WIDTHS) {
    test(`K1428-UI-001 ${id} 幅 ${w}：人の行の役割の札（色・字・位置・大きさ）・自分の行の鍵の印と訳・役割の選ぶ欄と開いた一覧がモックと同じ（matchMock の bad が 0）`, async ({
      browser,
    }) => {
      const { bad } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await openList(page, w);
          await openGroup(page, "受託開発");
          await openGroup(page, "経理");
          await page.evaluate(() => window.scrollTo(0, 0));
          await drive(page);
        },
        { pairs: F10_PAIRS, base: "/dev/mock/v104-controls", blur: true, skip: ["acts:opacity", "acts:color"] },
      );
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

test("K1428-UI-002 ほかの人の行の役割は共通の選ぶ欄で、顔は役割の色の札（管理者＝indigo・マネージャー＝teal・メンバー＝lavender・閲覧のみ＝neutral）・薄くならない（祖先まで掛けた不透明度 1）", async ({
  page,
}) => {
  await openList(page);
  await openGroup(page, "受託開発");
  for (const [g, who, role] of [
    ["営業", "佐藤 花子", "マネージャー"],
    ["営業", "鈴木 一郎", "メンバー"],
    ["受託開発", "山口 健", "閲覧のみ"],
  ] as const) {
    const face = roleSel(page, g, who).locator(".k-face, .k-chip").first();
    await expect(face, who).toContainText(role);
    await expect(face, who).toHaveAttribute("data-f7-tone", TONE[role]!);
  }
  expect(await opacity(roleSel(page, "営業", "佐藤 花子").locator(".k-face, .k-chip"))).toBe(1);
});

test("K1428-UI-003 自分の行：選ぶ欄は出さず、役割の色の札「管理者」（indigo）＋鍵の印＋「自分では変えられません」（title に「ほかの管理者が変えられます」）・不透明度 1・押しても何も開かない", async ({
  page,
}) => {
  await openList(page);
  const self = row(page, "営業", "高本 聖斗");
  await expect(self.getByRole("combobox")).toHaveCount(0);
  await expect(self.getByRole("button", { name: /役割/ })).toHaveCount(0);
  const face = self.locator(".k-f10m-role-fixed").locator(".k-face, .k-chip").first();
  await expect(face).toHaveText("管理者");
  await expect(face).toHaveAttribute("data-f7-tone", "indigo");
  await expect(self.locator(".k-f10m-role-why svg")).toHaveCount(1);
  await expect(self.locator(".k-f10m-role-why")).toContainText("自分では変えられません");
  await expect(self.locator(".k-f10m-role-why")).toHaveAttribute(
    "title",
    "自分の役割は、自分では変えられません（ほかの管理者が変えられます）",
  );
  expect(await opacity(face)).toBe(1);
  await face.click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
});

test("K1428-UI-004 選ぶ欄を開くと 管理者・マネージャー・メンバー・閲覧のみ の 4 行が役割の色の札で並び、今の役割（メンバー）が選ばれている", async ({
  page,
}) => {
  await openList(page);
  await roleSel(page, "営業", "鈴木 一郎").click();
  const opts = page.getByRole("option");
  await expect(opts).toHaveText(["管理者", "マネージャー", "メンバー", "閲覧のみ"]);
  for (const role of Object.keys(TONE))
    await expect(page.getByRole("option", { name: role }).locator(".k-face, .k-chip").first()).toHaveAttribute(
      "data-f7-tone",
      TONE[role]!,
    );
  await expect(page.getByRole("option", { name: "メンバー" })).toHaveAttribute("aria-selected", "true");
});

test("K1428-UI-005 幅 1440：同じグループの中で役割の札の左端がそろう（行ごとのずれ 1px 以内・自分の行の札も含む）・メールは 1 行（折り返さず、長ければ末を省く）", async ({
  page,
}) => {
  await openList(page);
  // 列の箱でなく札そのものの左端（選ぶ欄の引き金の内の余白で札がずれる形も拾う。下絵 members-roles の幅 1440 では 4 行とも同じ x）
  const xs = await group(page, "営業")
    .locator(".k-inv-role-cell")
    .evaluateAll((els) =>
      els.map((e) => {
        const face = e.querySelector(".k-face, .k-chip");
        return face ? Math.round(face.getBoundingClientRect().x) : Number.NaN;
      }),
    );
  expect(xs.length).toBeGreaterThan(2);
  expect(xs.filter((x) => Number.isNaN(x)), "札の無い役割の列").toEqual([]);
  expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(1);
  const sub = row(page, "営業", "鈴木 一郎").locator(".k-inv-sub");
  expect(await sub.evaluate((e) => getComputedStyle(e).whiteSpace)).toBe("nowrap");
  expect(await sub.evaluate((e) => getComputedStyle(e).textOverflow)).toBe("ellipsis");
});

test("K1428-UI-006 幅 375：自分の行は鍵の印だけが見え、「自分では変えられません」の字は読み上げに残る（見えない）・役割は名前とメールの下の行", async ({
  page,
}) => {
  await openList(page, 375);
  const why = row(page, "営業", "高本 聖斗").locator(".k-f10m-role-why-text");
  await expect(why).toHaveText("自分では変えられません");
  const box = await why.boundingBox();
  expect((box?.width ?? 0) <= 1 && (box?.height ?? 0) <= 1).toBe(true);
  const r = row(page, "営業", "鈴木 一郎");
  const role = await r.locator(".k-inv-role-cell").boundingBox();
  const mail = await r.locator(".k-inv-sub").boundingBox();
  expect(role!.y).toBeGreaterThan(mail!.y);
});

for (const w of [320, 375, 768, 1024, 1440] as const) {
  test(`K1428-UI-007 幅 ${w}：横のはみ出し 0（数値）・役割の選ぶ欄を開いても 0`, async ({ page }) => {
    await openList(page, w);
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
    await roleSel(page, "営業", "鈴木 一郎").click();
    expect(await overflowX(page)).toBeLessThanOrEqual(0);
  });
}
