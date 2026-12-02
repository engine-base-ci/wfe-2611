// K-1399「記録（/audit）の『ことばで探す』を打ちながら絞る（部品 useLiveQuery）」の画面の試験（実 Chrome）。
//   正の絵：/dev/mock/v104-loading/v104-audit-live。ログイン・外枠・役は本物（signupViaApi）、記録の口は f10-ops-kit が網の手前で差し替える。
//   時計は記録が出た後に止め、時間は runFor だけで進める。行 ID は 11_tickets/K-1399.md の表と 1 対 1。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { WS_NAME, openAt } from "./f10-kit";
import { ENTRIES, MORE, auditBody, mockOps, type OpApi } from "./f10-ops-kit";

const SEC = 'section[aria-labelledby="log-title"]';
const box = (page: Page) => page.getByLabel("記録をことばで探す", { exact: true });
const rows = (page: Page) => page.locator(`${SEC} .k-f10w-entry`);
const list = (page: Page) => page.locator(`${SEC} .k-f10w-entries`);

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

async function open(page: Page, path = "/audit"): Promise<OpApi> {
  const mk = await mockOps(page, { entries: MORE });
  await page.clock.install();
  await openAt(page, owner.token, path);
  await expect(rows(page)).toHaveCount(MORE.length);
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  return mk;
}

test("K1399-UI-001 Enter を押さずに打つ：299 ミリ秒では呼ばず、300 ミリ秒で記録の口を 1 回（q＝打った字）・URL に q", async ({
  page,
}) => {
  const mk = await open(page);
  const before = mk.count("audit");
  await box(page).pressSequentially("鈴木", { delay: 0 });
  await page.clock.runFor(299);
  await expect.poll(() => mk.count("audit"), { message: "300 ミリ秒の前には呼ばない" }).toBe(before);
  await page.clock.runFor(1);
  await expect.poll(() => mk.count("audit")).toBe(before + 1);
  await expect.poll(() => mk.last("audit")?.query["q"]).toBe("鈴木");
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("鈴木");
});

test("K1399-UI-002 新しい字の答えを待つ間：前の 4 件は出したまま・並びは aria-busy=true と data-stale で薄い・欄の字は残る。答えが来たら 2 件と「2 件見つかりました」", async ({
  page,
}) => {
  const mk = await open(page);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route(/\/api\/v1\/audit_events/, async (route) => {
    if (new URL(route.request().url()).searchParams.get("q") === "鈴木") await gate;
    await route.fallback();
  });
  mk.set("audit", (c) => ({ status: 200, body: auditBody(c.query["q"] === "鈴木" ? ENTRIES : MORE) }));
  await box(page).pressSequentially("鈴木", { delay: 0 });
  await page.clock.runFor(300);
  await expect(list(page)).toHaveAttribute("aria-busy", "true");
  await expect(list(page)).toHaveAttribute("data-stale", "");
  await expect(rows(page)).toHaveCount(MORE.length);
  await expect(box(page)).toHaveValue("鈴木");
  const op = await list(page).evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(op, "待つ間は薄い").toBeLessThan(1);
  release();
  await expect(rows(page)).toHaveCount(ENTRIES.length);
  await expect(page.getByText("2 件見つかりました", { exact: true })).toBeVisible();
  await expect(list(page)).not.toHaveAttribute("aria-busy", "true");
});

test("K1399-UI-003 日本語の変換中は呼ばない。確定してから 300 ミリ秒で 1 回", async ({ page }) => {
  const mk = await open(page);
  const before = mk.count("audit");
  await box(page).focus();
  await box(page).evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
  await box(page).pressSequentially("すずき", { delay: 0 });
  await page.clock.runFor(1_000);
  await expect.poll(() => mk.count("audit"), { message: "変換中は呼ばない" }).toBe(before);
  await box(page).fill("鈴木");
  await box(page).evaluate((el) =>
    el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "鈴木" })),
  );
  await page.clock.runFor(300);
  await expect.poll(() => mk.count("audit")).toBe(before + 1);
  await expect.poll(() => mk.last("audit")?.query["q"]).toBe("鈴木");
});

test("K1399-UI-004 ?q=鈴木 で開いて欄を空にする：待たずにすぐ q なしで呼び、URL から q が消え「件見つかりました」も消える", async ({
  page,
}) => {
  const mk = await open(page, `/audit?q=${encodeURIComponent("鈴木")}`);
  await expect(box(page)).toHaveValue("鈴木");
  await box(page).fill("");
  await expect.poll(() => mk.last("audit")?.query["q"]).toBeUndefined();
  await expect.poll(() => new URL(page.url()).searchParams.has("q")).toBe(false);
  await expect(page.getByText("件見つかりました", { exact: false })).toHaveCount(0);
});

test("K1399-UI-005 打って絞っても「戻る」の履歴は増えない（ことばは置き換え）。焦点は欄に残り続けて打てる", async ({
  page,
}) => {
  const mk = await open(page);
  const len = await page.evaluate(() => history.length);
  await box(page).pressSequentially("鈴", { delay: 0 });
  await page.clock.runFor(300);
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("鈴");
  await expect(box(page)).toBeFocused();
  await page.keyboard.type("木");
  await page.clock.runFor(300);
  await expect.poll(() => mk.last("audit")?.query["q"]).toBe("鈴木");
  expect(await page.evaluate(() => history.length)).toBe(len);
});

test("K1399-UI-006 Enter は待ちを飛ばしてすぐ 1 回。前後の空白は落とし、欄は 100 字まで", async ({ page }) => {
  const mk = await open(page);
  const before = mk.count("audit");
  await box(page).pressSequentially("  鈴木 ", { delay: 0 });
  await box(page).press("Enter");
  await expect.poll(() => mk.count("audit")).toBe(before + 1);
  await expect.poll(() => mk.last("audit")?.query["q"]).toBe("鈴木");
  await expect(box(page)).toHaveAttribute("maxlength", "100");
});

test("K1399-UI-007 札と組み合わせる：札「権限が変わった」を押した後に打つと、q と kind を一緒に送る（札は今のまま push・ことばは置き換え）", async ({
  page,
}) => {
  const mk = await open(page);
  await page.getByRole("button", { name: "権限が変わった", exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("kind")).toBe("perm");
  const len = await page.evaluate(() => history.length);
  await box(page).pressSequentially("鈴木", { delay: 0 });
  await page.clock.runFor(300);
  await expect.poll(() => mk.last("audit")?.query).toMatchObject({ kind: "perm", q: "鈴木" });
  expect(await page.evaluate(() => history.length)).toBe(len);
});
