// K-1399「記録（/audit）の『ことばで探す』を打ちながら絞る（部品 useLiveQuery）」の画面の試験（実 Chrome）。
//   正の絵：/dev/mock/v104-loading/v104-audit-live。ログイン・外枠・役は本物（signupViaApi）、記録の口は f10-ops-kit が網の手前で差し替える。
//   時計は記録が出た後に止め、時間は runFor だけで進める。口の答えの描きは TanStack Query の知らせ（止めた時計の setTimeout 0）の上に出るので、
//   答えを待つ所は stepUntil（kit.ts）で時計を 16 ミリ秒ずつ進めて待つ。「呼ばない」「1 回だけ」は poll で読まない（要求は描き → 読み → 網と遅れて
//   記録され、最初の読みで通ってしまう）。settle で時計を止めたまま実の時間を待ち、「呼ばない」は 1 回で空（[]）と比べる。1 回だけの所は操作の前の数 b より後の q の並び全部を settle の後に
//   expect.poll で読む（K-1379 の類 ①：記録の中身を期待する文は poll。settle の後なので余計な 1 回も拾う）。行 ID は 11_tickets/K-1399.md の表と 1 対 1。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { WS_NAME, openAt } from "./f10-kit";
import { stepUntil } from "./kit";
import { ENTRIES, MORE, auditBody, mockOps, type OpApi } from "./f10-ops-kit";

const SEC = 'section[aria-labelledby="log-title"]';
const box = (page: Page) => page.getByLabel("記録をことばで探す", { exact: true });
const rows = (page: Page) => page.locator(`${SEC} .k-f10w-entry`);
const list = (page: Page) => page.locator(`${SEC} .k-f10w-entries`);
const WIDTHS = [375, 768, 1440] as const;
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** 時計は止めたまま実の時間で 300 ミリ秒待つ（待ちの setTimeout は進めない。もう始まった描きと口への要求だけを届かせる） */
const settle = (page: Page) => page.waitForTimeout(300);
/** 数 b より後に記録の口へ送った q の並び */
const qsSince = (mk: OpApi, b: number) =>
  mk
    .of("audit")
    .slice(b)
    .map((c) => c.query["q"]);
const found = (page: Page) => page.locator(SEC).getByText("件見つかりました", { exact: false });

/** ことばの記録の口の答えを、返す関数を呼ぶまで止める（ほかは作り物に渡す） */
async function holdWord(page: Page, word: string): Promise<() => void> {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route(/\/api\/v1\/audit_events/, async (route) => {
    if (new URL(route.request().url()).searchParams.get("q") === word) await gate;
    await route.fallback();
  });
  return release;
}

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
  await settle(page);
  expect(qsSince(mk, before), "300 ミリ秒の前には呼ばない").toEqual([]);
  expect(
    await page.evaluate(() => new URLSearchParams(location.search).has("q")),
    "300 ミリ秒の前は URL に q が無い",
  ).toBe(false);
  await page.clock.runFor(1);
  await expect.poll(() => mk.count("audit")).toBeGreaterThan(before);
  await settle(page);
  await expect.poll(() => qsSince(mk, before), "300 ミリ秒で 1 回だけ").toEqual(["鈴木"]);
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("鈴木");
});

test("K1399-UI-002 新しい字の答えを待つ間：前の並びと前の答えの件数の字は出したまま印（aria-busy=true と data-stale）の中で薄い（前の答えに件数の字が無ければ出さない）・欄の字は残る。答えが来たら新しい数の字と並び・印は属性ごと消える", async ({
  page,
}) => {
  const mk = await open(page);
  const release = await holdWord(page, "鈴木");
  mk.set("audit", (c) => ({ status: 200, body: auditBody(c.query["q"] === "鈴木" ? ENTRIES : MORE) }));
  await box(page).pressSequentially("鈴木", { delay: 0 });
  await page.clock.runFor(300);
  await stepUntil(page, async () => (await list(page).getAttribute("aria-busy")) === "true");
  await expect(list(page)).toHaveAttribute("data-stale", "");
  await expect(rows(page)).toHaveCount(MORE.length);
  await expect(box(page)).toHaveValue("鈴木");
  await expect(found(page), "① 前の答え（絞っていない）に件数の字は無いので、待つ間も出さない").toHaveCount(0);
  const op = await list(page).evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(op, "待つ間は薄い").toBeLessThan(1);
  release();
  await stepUntil(page, async () => (await rows(page).count()) === ENTRIES.length);
  await expect(page.locator(SEC).getByText("2 件見つかりました", { exact: true })).toBeVisible();
  await expect(list(page)).not.toHaveAttribute("aria-busy");
  await expect(list(page)).not.toHaveAttribute("data-stale");
  await expect.poll(() => list(page).evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);

  // ② 前の答え「鈴木」2 件から「鈴」に直す：待つ間は前の答えの件数の字を出したまま印の中で薄く、新しい数は答えが来てから
  const release2 = await holdWord(page, "鈴");
  await box(page).fill("鈴");
  await page.clock.runFor(300);
  await stepUntil(page, async () => (await list(page).getAttribute("aria-busy")) === "true");
  // 印は件数の字の要素そのものか、それを包む要素に付く（どちらでも「印の中」）
  const staleCount = page.locator(`${SEC} [data-stale][aria-busy="true"]`, { hasText: "2 件見つかりました" }).first();
  await expect(staleCount, "前の答えの件数の字は印の中に出したまま").toBeVisible();
  await expect(
    page.locator(SEC).getByText("4 件見つかりました", { exact: true }),
    "新しい数は答えの前に出さない",
  ).toHaveCount(0);
  await expect(rows(page)).toHaveCount(ENTRIES.length);
  await expect(box(page)).toHaveValue("鈴");
  const opCount = await staleCount.evaluate((el) => {
    let o = 1;
    for (let n: Element | null = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return o;
  });
  expect(opCount, "件数の字も待つ間は薄い").toBeLessThan(1);
  release2();
  await stepUntil(page, async () => (await rows(page).count()) === MORE.length);
  await expect(page.locator(SEC).getByText("4 件見つかりました", { exact: true })).toBeVisible();
  await expect(page.locator(SEC).getByText("2 件見つかりました", { exact: true })).toHaveCount(0);
  await expect(page.locator(`${SEC} [data-stale]`)).toHaveCount(0);
  await expect(page.locator(`${SEC} [aria-busy="true"]`)).toHaveCount(0);
});

test("K1399-UI-003 日本語の変換中は呼ばない。確定してから 300 ミリ秒で 1 回", async ({ page }) => {
  const mk = await open(page);
  const before = mk.count("audit");
  await box(page).focus();
  await box(page).evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
  await box(page).pressSequentially("すずき", { delay: 0 });
  await page.clock.runFor(1_000);
  await settle(page);
  expect(qsSince(mk, before), "変換中は呼ばない").toEqual([]);
  await box(page).fill("鈴木");
  await box(page).evaluate((el) =>
    el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "鈴木" })),
  );
  await page.clock.runFor(300);
  await expect.poll(() => mk.count("audit")).toBeGreaterThan(before);
  await settle(page);
  await expect.poll(() => qsSince(mk, before), "確定した字で 1 回だけ（変換中の字で呼ばない）").toEqual(["鈴木"]);
});

test("K1399-UI-004 ?q=鈴木 で開いて欄を空にする：待たずにすぐ q なしで呼び、URL から q が消え、答えが来たら「件見つかりました」も印も消える", async ({
  page,
}) => {
  const mk = await open(page, `/audit?q=${encodeURIComponent("鈴木")}`);
  await expect(box(page)).toHaveValue("鈴木");
  await box(page).fill("");
  await expect.poll(() => mk.last("audit")?.query["q"]).toBeUndefined();
  await expect.poll(() => new URL(page.url()).searchParams.has("q")).toBe(false);
  await stepUntil(page, async () => (await found(page).count()) === 0);
  await expect(page.locator(`${SEC} [data-stale]`)).toHaveCount(0);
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
  await expect.poll(() => mk.count("audit")).toBeGreaterThan(before);
  await settle(page);
  await expect.poll(() => qsSince(mk, before), "Enter ですぐ 1 回だけ・前後の空白は落とす").toEqual(["鈴木"]);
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

test("K1399-UI-008 ことばで絞っても頁を読み直さない：打って 2 回絞る間に /audit の文書の要求も画面の読み直し（?_rsc=）も 0 件", async ({
  page,
}) => {
  const mk = await open(page);
  const reloads: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname === "/audit" && (u.searchParams.has("_rsc") || r.resourceType() === "document"))
      reloads.push(r.url());
  });
  await box(page).pressSequentially("鈴", { delay: 0 });
  await page.clock.runFor(300);
  await expect.poll(() => mk.last("audit")?.query["q"]).toBe("鈴");
  await page.keyboard.type("木");
  await page.clock.runFor(300);
  await expect.poll(() => mk.last("audit")?.query["q"]).toBe("鈴木");
  await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("鈴木");
  expect(reloads, "頁の読み直し（サーバーへの往復）が無い").toEqual([]);
});

test("K1399-UI-009 前の答えが 0 件のときに打つ：待つ間は「見つかりませんでした」を出したまま、それを包む箱に aria-busy=true と data-stale（薄い）。答えで 2 件の並び・印は消える", async ({
  page,
}) => {
  const mk = await mockOps(page, { entries: MORE });
  mk.set("audit", (c) => ({ status: 200, body: auditBody(c.query["q"] === "鈴木" ? ENTRIES : []) }));
  await page.clock.install();
  await openAt(page, owner.token, `/audit?q=${encodeURIComponent("ほしの")}`);
  const empty = page.locator(`${SEC} [data-state="empty"]`);
  await expect(empty).toBeVisible();
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  const release = await holdWord(page, "鈴木");
  await box(page).fill("鈴木");
  await page.clock.runFor(300);
  const waiting = page.locator(`${SEC} [data-stale][aria-busy="true"]`);
  await stepUntil(page, async () => (await waiting.count()) === 1);
  await expect(waiting).toHaveAttribute("data-stale", "");
  await expect(waiting.locator('[data-state="empty"]'), "0 件の旨は出したまま").toBeVisible();
  const op = await waiting.evaluate((el) => Number(getComputedStyle(el).opacity));
  expect(op, "待つ間は薄い").toBeLessThan(1);
  release();
  await stepUntil(page, async () => (await rows(page).count()) === ENTRIES.length);
  await expect(page.locator(`${SEC} [data-stale]`)).toHaveCount(0);
  await expect(page.locator(`${SEC} [aria-busy="true"]`)).toHaveCount(0);
});

test("K1399-UI-010 待つ間（前の記録を薄く）も答えの後も、幅 375・768・1440 で横に溢れない（scrollWidth − clientWidth が 0）", async ({
  page,
}) => {
  const mk = await open(page);
  const release = await holdWord(page, "鈴木");
  mk.set("audit", (c) => ({ status: 200, body: auditBody(c.query["q"] === "鈴木" ? ENTRIES : MORE) }));
  await box(page).pressSequentially("鈴木", { delay: 0 });
  await page.clock.runFor(300);
  await stepUntil(page, async () => (await list(page).getAttribute("aria-busy")) === "true");
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => overflow(page), { message: `待つ間・幅 ${width}` }).toBe(0);
  }
  release();
  await stepUntil(page, async () => (await rows(page).count()) === ENTRIES.length);
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => overflow(page), { message: `答えの後・幅 ${width}` }).toBe(0);
  }
});
