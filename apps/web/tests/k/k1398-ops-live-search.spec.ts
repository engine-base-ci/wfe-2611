// K-1398「探す欄は打ちながら絞る（部品 useLiveQuery）・運営のワークスペースの一覧（/ops）」の画面の試験（実 Chrome）。
//   正の絵：/dev/mock/v104-loading/v104-ops-live（打って新しい答えを待つ間・前の並びを薄く。部品先行・本番の部品 components/k/use-live-query）。
//   呼ぶ口：getOpsShell・listOpsWorkspaces（ops-mock.ts が網の手前で差し替える）。行 ID は 11_tickets/K-1398.md の表と 1 対 1。
//   時計は一覧が出た後に止め、時間は runFor だけで進める（打つのをやめた間 300 ミリ秒を数える）。口の答えの描きは TanStack Query の知らせ
//   （止めた時計の setTimeout 0）の上に出るので、答えを待つ所は stepUntil（kit.ts）で時計を 16 ミリ秒ずつ進めて待つ。
//   「呼ばない」「1 回だけ」は poll で読まない（要求は描き → 読み → 網と遅れて記録され、最初の読みで通ってしまう）。settle で時計を止めたまま
//   実の時間を待ち（待ちの setTimeout は進まず、もう始まった描き・要求だけが届く）、「呼ばない」はその後に 1 回で空（[]）と比べる。1 回だけの所は
//   その操作の前の数 b より後の q の並び全部を、settle の後に expect.poll で読む（K-1379 の類 ①：記録の中身を期待する文は poll。settle の後なので余計な 1 回も拾う）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { stepUntil } from "./kit";
import { local, mockOps, signInOps, WS_A, type OpsMock } from "./ops-mock";

const LIST = "/api/v1/ops/workspaces";
const listCalls = (m: OpsMock) => m.calls.filter((c) => c.startsWith(`GET ${LIST}`));
const box = (page: Page) => page.getByLabel(/^探す\*?$/);
const rows = (page: Page) => page.locator(".k-f12-rt-table tbody tr");
const table = (page: Page) => page.locator(".k-f12-rt-table");
const WIDTHS = [375, 768, 1440] as const;
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** 時計は止めたまま実の時間で 300 ミリ秒待つ（待ちの setTimeout は進めない。もう始まった描きと口への要求だけを届かせる） */
const settle = (page: Page) => page.waitForTimeout(300);
/** 数 b より後に一覧の口へ送った q の並び */
const qsSince = (m: OpsMock, b: number) => m.listQueries.slice(b).map((q) => q.get("q"));
const chip = (page: Page, name: string) => page.locator(".k-op-chip").filter({ hasText: new RegExp(`^${name}\\d*$`) });

/** 一覧が出るまで開き、そこで時計を止める（以後の時間は runFor だけ） */
async function open(page: Page, baseURL: string | undefined, next = "/ops"): Promise<OpsMock> {
  const m = await mockOps(page);
  await page.clock.install();
  await signInOps(page, local(baseURL), next);
  await expect(page.locator(".k-page-head h1")).toHaveText("ワークスペース");
  await expect(rows(page)).toHaveCount(8);
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  return m;
}

/** 問い合わせ q が条件に合う一覧の答えを、gate を開けるまで止める（ほかは ops-mock に渡す） */
async function hold(page: Page, when: (q: URLSearchParams) => boolean): Promise<() => void> {
  let open!: () => void;
  const gate = new Promise<void>((r) => (open = r));
  await page.route(/\/api\/v1\/ops\/workspaces/, async (route) => {
    if (when(new URL(route.request().url()).searchParams)) await gate;
    await route.fallback();
  });
  return open;
}

test.describe("K-1398 打ちながら絞る（/ops）", () => {
  test("K1398-UI-001 Enter を押さずに打つ：打ち終わって 300 ミリ秒で一覧の口を 1 回（q＝打った字）・URL に ?q=", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    const before = listCalls(m).length;
    const b = m.listQueries.length;
    await box(page).pressSequentially("ミナト", { delay: 0 });
    await page.clock.runFor(299);
    await settle(page);
    expect(listCalls(m).slice(before), "300 ミリ秒の前には呼ばない").toEqual([]);
    expect(
      await page.evaluate(() => new URLSearchParams(location.search).has("q")),
      "300 ミリ秒の前は URL に q が無い",
    ).toBe(false);
    await page.clock.runFor(1);
    await expect.poll(() => listCalls(m).length).toBeGreaterThan(before);
    await settle(page);
    await expect.poll(() => qsSince(m, b), "300 ミリ秒で 1 回だけ").toEqual(["ミナト"]);
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("ミナト");
  });

  test("K1398-UI-002 続けて打つ（間が 300 ミリ秒より短い）：打つたびには呼ばず、最後の字で 1 回だけ", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    const before = listCalls(m).length;
    const b = m.listQueries.length;
    for (const ch of ["ミ", "ナ", "ト"]) {
      await box(page).press("End");
      await box(page).pressSequentially(ch, { delay: 0 });
      await page.clock.runFor(200);
    }
    await settle(page);
    expect(listCalls(m).slice(before), "打つたびには呼ばない").toEqual([]);
    await page.clock.runFor(100);
    await expect.poll(() => listCalls(m).length).toBeGreaterThan(before);
    await settle(page);
    await expect.poll(() => qsSince(m, b), "最後の字で 1 回だけ").toEqual(["ミナト"]);
  });

  test("K1398-UI-003 新しい字の答えを待つ間：前の 8 行は出したまま・表は aria-busy=true で薄く・見出しも欄も消えない。答えが来たら行が替わり aria-busy が消える", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    const release = await hold(page, (q) => q.get("q") === "ハル");
    m.on.list = (q) => ({ status: 200, body: { data: q.get("q") === "ハル" ? WS_A.slice(0, 2) : WS_A } });
    await box(page).pressSequentially("ハル", { delay: 0 });
    await page.clock.runFor(300);
    await stepUntil(page, async () => (await table(page).getAttribute("aria-busy")) === "true");
    await expect(table(page)).toHaveAttribute("data-stale", "");
    await expect(rows(page)).toHaveCount(8);
    await expect(page.locator(".k-page-head h1")).toHaveText("ワークスペース");
    await expect(box(page)).toHaveValue("ハル");
    const op = await table(page).evaluate((el) => Number(getComputedStyle(el).opacity));
    expect(op, "待つ間は薄い").toBeLessThan(1);
    release();
    await stepUntil(
      page,
      async () => (await rows(page).count()) === 2 && (await table(page).getAttribute("aria-busy")) === null,
    );
    await expect(table(page)).not.toHaveAttribute("aria-busy");
    await expect(table(page)).not.toHaveAttribute("data-stale");
    await expect.poll(() => table(page).evaluate((el) => Number(getComputedStyle(el).opacity))).toBe(1);
  });

  test("K1398-UI-004 日本語の変換中は口を呼ばない。変換を確定したら 300 ミリ秒で 1 回（確定した字で）", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    const before = listCalls(m).length;
    const b = m.listQueries.length;
    await box(page).focus();
    await box(page).evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
    await box(page).pressSequentially("すずき", { delay: 0 });
    await page.clock.runFor(1_000);
    await settle(page);
    expect(listCalls(m).slice(before), "変換中は呼ばない").toEqual([]);
    await box(page).fill("鈴木");
    await box(page).evaluate((el) =>
      el.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "鈴木" })),
    );
    await page.clock.runFor(300);
    await expect.poll(() => listCalls(m).length).toBeGreaterThan(before);
    await settle(page);
    await expect.poll(() => qsSince(m, b), "確定した字で 1 回だけ（変換中の字で呼ばない）").toEqual(["鈴木"]);
  });

  test("K1398-UI-005 欄を空にする：待たずにすぐ q なしで呼び、URL から q が消える", async ({ page, baseURL }) => {
    const m = await open(page, baseURL, `/ops?q=${encodeURIComponent("ハル")}`);
    await expect(box(page)).toHaveValue("ハル");
    await box(page).fill("");
    await expect.poll(() => listCalls(m).at(-1)).toBe(`GET ${LIST}`);
    await expect.poll(() => new URL(page.url()).searchParams.has("q")).toBe(false);
  });

  test("K1398-UI-006 Enter：待ちを飛ばしてすぐ呼ぶ（runFor を進めずに 1 回）。同じ字でもう一度 Enter しても呼び直さない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    const before = listCalls(m).length;
    const b = m.listQueries.length;
    await box(page).pressSequentially("ミナト", { delay: 0 });
    await box(page).press("Enter");
    await expect.poll(() => listCalls(m).length).toBeGreaterThan(before);
    await box(page).press("Enter");
    await page.clock.runFor(1_000);
    await settle(page);
    await expect.poll(() => qsSince(m, b), "Enter ですぐ 1 回・同じ字の Enter では呼び直さない").toEqual(["ミナト"]);
  });

  test("K1398-UI-007 URL が替わっても欄は作り直さない：焦点は欄に残り、続けて打てる（ミナ → 300ms → ト で「ミナト」）", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await box(page).pressSequentially("ミナ", { delay: 0 });
    await page.clock.runFor(300);
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("ミナ");
    await expect(box(page)).toBeFocused();
    await page.keyboard.type("ト");
    await page.clock.runFor(300);
    await expect(box(page)).toHaveValue("ミナト");
    await expect.poll(() => m.listQueries.at(-1)?.get("q")).toBe("ミナト");
  });

  test("K1398-UI-008 前後の空白を落とし、101 字目からは欄に入らない（口の q は 100 字）", async ({ page, baseURL }) => {
    const m = await open(page, baseURL);
    await box(page).fill(`  ${"あ".repeat(120)}`);
    await page.clock.runFor(300);
    await expect(box(page)).toHaveValue(`  ${"あ".repeat(98)}`);
    await expect.poll(() => m.listQueries.at(-1)?.get("q")).toBe("あ".repeat(98));
  });

  test("K1398-UI-009 0 件の［探す欄を空にする］を押す：欄の字も空になり、q なしで呼び直して 8 行", async ({
    page,
    baseURL,
  }) => {
    const m = await mockOps(page);
    m.on.list = (q) => ({ status: 200, body: { data: q.get("q") ? [] : WS_A } });
    await signInOps(page, local(baseURL), `/ops?q=${encodeURIComponent("ほしの")}`);
    await expect(box(page)).toHaveValue("ほしの");
    await page.getByRole("button", { name: "探す欄を空にする", exact: true }).click();
    await expect(box(page)).toHaveValue("");
    await expect(rows(page)).toHaveCount(8);
    await expect.poll(() => listCalls(m).at(-1)).toBe(`GET ${LIST}`);
  });

  test("K1398-UI-010 打って絞っても「戻る」の履歴は増えない（URL は置き換え）", async ({ page, baseURL }) => {
    await open(page, baseURL);
    const len = await page.evaluate(() => history.length);
    await box(page).pressSequentially("ミナ", { delay: 0 });
    await page.clock.runFor(300);
    await box(page).pressSequentially("ト", { delay: 0 });
    await page.clock.runFor(300);
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("ミナト");
    expect(await page.evaluate(() => history.length)).toBe(len);
  });

  test("K1398-UI-011 初めて開いて一覧の答えを待つ間：見出し「ワークスペース」と読み込み中の棒（aria-busy）が出る。まっさらにしない", async ({
    page,
    baseURL,
  }) => {
    const m = await mockOps(page);
    const release = await hold(page, () => true);
    await signInOps(page, local(baseURL), "/ops");
    await expect(page.locator(".k-page-head h1")).toHaveText("ワークスペース");
    await expect(page.locator(".k-page-loading-body[aria-busy='true']")).toBeVisible();
    await expect(page.getByRole("status")).toContainText("読み込んでいます…");
    release();
    await expect(rows(page)).toHaveCount(8);
    await expect(page.locator(".k-page-loading-body")).toHaveCount(0);
    await expect.poll(() => listCalls(m).length).toBe(1);
  });

  test("K1398-UI-012 新しい字の口が 500：読めなかった旨と［もう一度］。押して読めたら欄の字と URL の q はそのまま", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    let fail = true;
    m.on.list = (q) =>
      q.get("q") === "ハル" && fail
        ? { status: 500, body: { code: "E-COMMON-001" } }
        : { status: 200, body: { data: WS_A } };
    await box(page).pressSequentially("ハル", { delay: 0 });
    await page.clock.runFor(300);
    const failed = page.locator('[data-code="E-PAGE-007"]');
    await stepUntil(page, async () => (await failed.count()) === 1);
    await expect(failed).toBeVisible();
    const retry = page.getByRole("button", { name: "もう一度", exact: true });
    await expect(retry).toBeVisible();
    fail = false;
    await retry.click();
    await stepUntil(page, async () => (await rows(page).count()) === 8);
    await expect(box(page)).toHaveValue("ハル");
    expect(new URL(page.url()).searchParams.get("q")).toBe("ハル");
  });

  test("K1398-UI-013 打って 300 ミリ秒たつ前に札「気にかける」を押す：待ちが終わると URL は view=attention&q=ミナト・札は押した印のまま・最後の一覧の口は view=attention と q=ミナト", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await box(page).pressSequentially("ミナト", { delay: 0 });
    await page.clock.runFor(100);
    await chip(page, "気にかける").click();
    await expect.poll(() => new URL(page.url()).searchParams.get("view")).toBe("attention");
    await page.clock.runFor(200);
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe("ミナト");
    expect(new URL(page.url()).searchParams.get("view"), "札の絞りを消さない").toBe("attention");
    await stepUntil(page, async () => (await chip(page, "気にかける").getAttribute("aria-pressed")) === "true");
    await expect(chip(page, "気にかける")).toHaveAttribute("aria-pressed", "true");
    await expect(box(page)).toHaveValue("ミナト");
    await expect.poll(() => m.listQueries.at(-1)?.get("q")).toBe("ミナト");
    await expect.poll(() => m.listQueries.at(-1)?.get("view")).toBe("attention");
  });

  test("K1398-UI-014 変換中の Enter（isComposing）では渡さない：時計を進めずに呼ばず、1 秒たっても呼ばない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    const before = listCalls(m).length;
    await box(page).focus();
    await box(page).evaluate((el) => el.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true })));
    await box(page).pressSequentially("すずき", { delay: 0 });
    await box(page).evaluate((el) =>
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })),
    );
    await settle(page);
    expect(listCalls(m).slice(before), "変換中の Enter で渡さない").toEqual([]);
    await page.clock.runFor(1_000);
    await settle(page);
    expect(listCalls(m).slice(before), "変換中は待ちも始めない").toEqual([]);
    expect(new URL(page.url()).searchParams.has("q")).toBe(false);
  });

  test("K1398-UI-015 待つ間（前の並びを薄く）も答えの後も、幅 375・768・1440 で横に溢れない（scrollWidth − clientWidth が 0）", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    const release = await hold(page, (q) => q.get("q") === "ハル");
    m.on.list = (q) => ({ status: 200, body: { data: q.get("q") === "ハル" ? WS_A.slice(0, 2) : WS_A } });
    await box(page).pressSequentially("ハル", { delay: 0 });
    await page.clock.runFor(300);
    await stepUntil(page, async () => (await table(page).getAttribute("aria-busy")) === "true");
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => overflow(page), { message: `待つ間・幅 ${width}` }).toBe(0);
      if (width < 1024) {
        // 幅 1024 未満は表が消えて組（カード）が出る（resp-table.css の stack="wide"）。見えている組が全部、印を持って薄い
        const marks = await page.locator(".k-f12-rt-card").evaluateAll((els) =>
          els
            .filter((e) => e.getClientRects().length > 0)
            .map((e) => ({
              stale: e.getAttribute("data-stale"),
              busy: e.getAttribute("aria-busy"),
              faded: Number(getComputedStyle(e).opacity) < 1,
            })),
        );
        expect(marks.length, `待つ間・幅 ${width} で組が見える`).toBeGreaterThan(0);
        expect(marks, `待つ間・幅 ${width} の組の印と薄さ`).toEqual(
          marks.map(() => ({ stale: "", busy: "true", faded: true })),
        );
      }
    }
    release();
    await stepUntil(
      page,
      async () => (await rows(page).count()) === 2 && (await table(page).getAttribute("aria-busy")) === null,
    );
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await expect.poll(() => overflow(page), { message: `答えの後・幅 ${width}` }).toBe(0);
    }
    await expect(page.locator(".k-f12-rt-cards [data-stale]"), "答えの後は組に印を残さない").toHaveCount(0);
    await expect(page.locator(".k-f12-rt-cards [aria-busy]"), "答えの後は組に印を残さない").toHaveCount(0);
  });

  test("K1398-UI-016 前の答えが 0 件（?q=ほしの）のときに「ミナト」と打つ：待つ間は 0 件の箱を包む要素が data-stale と aria-busy=true で薄く、文は前の字（ほしの）のまま。答えで 2 行・印は残らない", async ({
    page,
    baseURL,
  }) => {
    const m = await mockOps(page);
    m.on.list = (q) => ({
      status: 200,
      body: { data: q.get("q") === "ミナト" ? WS_A.slice(0, 2) : q.get("q") ? [] : WS_A },
    });
    await page.clock.install();
    await signInOps(page, local(baseURL), `/ops?q=${encodeURIComponent("ほしの")}`);
    const before = page.getByText("「ほしの」に合うワークスペースはありません", { exact: true });
    await expect(before).toBeVisible();
    await page.clock.pauseAt(new Date(Date.now() + 60_000));
    const release = await hold(page, (q) => q.get("q") === "ミナト");
    await box(page).fill("ミナト");
    await page.clock.runFor(300);
    const waiting = page.locator('[data-stale][aria-busy="true"]:has([data-state="empty"])');
    await stepUntil(page, async () => (await waiting.count()) === 1);
    await expect(waiting).toHaveAttribute("data-stale", "");
    await expect(waiting.locator('[data-state="empty"]'), "0 件の箱は出したまま").toBeVisible();
    await expect(
      waiting.getByText("「ほしの」に合うワークスペースはありません", { exact: true }),
      "文は出している答えの字のまま",
    ).toBeVisible();
    await expect(
      page.getByText("「ミナト」に合うワークスペースはありません", { exact: true }),
      "答えの無い新しい字の文は出さない",
    ).toHaveCount(0);
    await expect(box(page)).toHaveValue("ミナト");
    const op = await waiting.evaluate((el) => Number(getComputedStyle(el).opacity));
    expect(op, "待つ間は薄い").toBeLessThan(1);
    release();
    await stepUntil(page, async () => (await rows(page).count()) === 2);
    await expect(page.locator("[data-stale]")).toHaveCount(0);
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  });
});
