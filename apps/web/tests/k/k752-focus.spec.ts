// K-752「画面：承認待ちの『続けて裁く』（1 件ずつ全画面・次／前／承認／差し戻す／自分で直す／飛ばすのキー・終わりの面）」の画面の試験（実 Chrome・実装より先に積む）。
//   正のモック：/dev/mock/f5 の focus-card・focus-confirm・focus-done（代表 OK：2026-11-23・D-153.12）。
//   口は網の手前で差し替える（前からの土台 tests/features/F5/approve-complete.harness.ts の mockApi：承認待ちの一覧・詳細・承認・差し戻し）。
//   続けて裁くは AI の成果物だけを、一覧の並び（sort の今の値）で 1 件ずつ見る（K-748 の申し送り）。差し込み口は K-730 の QueueFocusSlot（先 fills/queue-focus.tsx）。
//   固定の待ちは使わない。name は { exact: true }。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  A_INLINE,
  A_NODUE,
  A_OPEN,
  MSG,
  QUEUE,
  TICKET_B,
  detailOf,
  mockApi,
  openQueue,
  qrow,
} from "../features/F5/approve-complete.harness";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import { WIDTHS_ALL, err, msg, overflowX } from "./room-mock";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";

const HANDOVER = qrow("0193c5a0-0000-7000-8000-0000000f0001", {
  kind: "handover",
  title: "問い合わせ（山田様）に一次返信する",
});
const focus = (p: Page) => p.getByRole("dialog", { name: "続けて裁く", exact: true });
const card = (p: Page) => focus(p).getByRole("region", { name: "いま決めるもの", exact: true });
const pos = (p: Page) => focus(p).locator(".k-more-focus-pos");
const headBtn = (p: Page) => p.locator("header.k-ap-head").getByRole("button", { name: /^続けて裁く（\d+ 件）$/ });

/** 承認待ち（AI の成果物 3・渡された 1）。kind=artifact の読みは AI の成果物だけを返す。読んだ問い合わせを控える */
async function setup(page: Page) {
  const m = await mockApi(page);
  const queries: Record<string, string>[] = [];
  const details: string[] = [];
  m.on.queue = (req) => {
    const q = Object.fromEntries(new URL(req.url()).searchParams.entries());
    queries.push(q);
    const rows = q["kind"] === "artifact" ? QUEUE() : [...QUEUE(), HANDOVER];
    return {
      status: 200,
      body: { data: rows, meta: { limit: 20, counts: { total: rows.length, artifact: 3, handover: 1 } } },
    };
  };
  m.on.detail = (req) => {
    const id = new URL(req.url()).pathname.split("/").at(-1)!;
    details.push(id);
    return { status: 200, body: { data: detailOf(id) } };
  };
  return { m, queries, details };
}
async function enter(page: Page, width = 1440) {
  await openQueue(page, width);
  await headBtn(page).click();
  await expect(focus(page)).toBeVisible();
  await expect(card(page)).toBeVisible();
}

test("K752-UI-001 入口：見出しの［続けて裁く（N 件）］が押せる形になり、押すと全画面の「続けて裁く」が開き、AI の成果物だけを一覧の並び（kind=artifact・今の sort）で読む。道に ?focus=1", async ({
  page,
}) => {
  const { queries } = await setup(page);
  await openQueue(page);
  await expect(headBtn(page)).not.toHaveAttribute("aria-disabled", "true");
  await headBtn(page).click();
  await expect(focus(page).getByRole("heading", { level: 1, name: "続けて裁く", exact: true })).toBeVisible();
  await expect.poll(() => queries.some((q) => q["kind"] === "artifact")).toBe(true);
  await expect(pos(page)).toHaveText("1 / 3 件");
  await expect(page).toHaveURL(/[?&]focus=1/);
});

test("K752-UI-002 1 件の面：見出しは「番号 題名」・中身（成果物のカード）・キーの説明「キー：次 J ・ 前 K ・ 承認 A ・ 差し戻す R ・ 自分で直す E ・ 飛ばす S」・下に［飛ばす］［止める］［差し戻す］［自分で直す］［承認して送る → 次へ］と次の 2 件", async ({
  page,
}) => {
  const { details } = await setup(page);
  await enter(page);
  await expect(card(page).getByRole("heading", { level: 2 })).toHaveText("EG-133 見積を出す");
  await expect.poll(() => details[0]).toBe(A_INLINE);
  await expect(card(page)).toContainText("株式会社サンプル 御中");
  await expect(focus(page).locator(".k-more-focus-keys")).toHaveText(
    "キー：次 J ・ 前 K ・ 承認 A ・ 差し戻す R ・ 自分で直す E ・ 飛ばす S",
  );
  for (const n of ["飛ばす", "止める", "差し戻す", "自分で直す"])
    await expect(
      focus(page)
        .locator(".k-more-focus-foot")
        .getByRole("button", { name: new RegExp(`^${n}`) }),
    ).toBeVisible();
  await expect(
    focus(page)
      .locator(".k-more-focus-foot")
      .getByRole("button", { name: /^承認して送る → 次へ/ }),
  ).toBeVisible();
  await expect(focus(page).locator(".k-more-focus-next")).toHaveText(
    "次：EG-133 11 月分の請求書を送る ・ EG-140 応募文を出す",
  );
});

test("K752-UI-003 キー J・K と［飛ばす］（S）：J で次・K で前の 1 件に移り「2 / 3 件」「1 / 3 件」。S は飛ばして次へ（口は呼ばない）", async ({
  page,
}) => {
  const { m } = await setup(page);
  await enter(page);
  await page.keyboard.press("j");
  await expect(pos(page)).toHaveText("2 / 3 件");
  await page.keyboard.press("k");
  await expect(pos(page)).toHaveText("1 / 3 件");
  await page.keyboard.press("s");
  await expect(pos(page)).toHaveText("2 / 3 件");
  expect(m.approves.length + m.returns.length).toBe(0);
});

test("K752-UI-004 承認（A）：確かめの小窓を通り、主ボタンで承認の口に 1 回・承認したら次の 1 件へ。小窓の［やめる］では口を呼ばない", async ({
  page,
}) => {
  const { m } = await setup(page);
  await enter(page);
  await page.keyboard.press("a");
  const dlg = page.getByRole("dialog", { name: /承認/ });
  await expect(dlg).toBeVisible();
  await dlg.getByRole("button", { name: "やめる", exact: true }).click();
  expect(m.approves.length).toBe(0);
  await page.keyboard.press("a");
  await page.getByRole("dialog", { name: /承認/ }).getByRole("button", { name: /^承認/ }).click();
  await expect.poll(() => m.approves.map((a) => a.id)).toEqual([A_INLINE]);
  await expect(pos(page)).toHaveText("2 / 3 件");
});

test("K752-UI-005 差し戻す（R）：差し戻す小窓を通り、理由を書いて差し戻すと差し戻しの口に 1 回・次の 1 件へ", async ({
  page,
}) => {
  const { m } = await setup(page);
  await enter(page);
  await page.keyboard.press("r");
  const dlg = page.getByRole("dialog", { name: /差し戻/ });
  await dlg.getByRole("textbox", { name: "差し戻す理由", exact: true }).fill("宛名が違う");
  await dlg.getByRole("button", { name: /^差し戻す/ }).click();
  await expect.poll(() => m.returns.map((r) => r.id)).toEqual([A_INLINE]);
  await expect(pos(page)).toHaveText("2 / 3 件");
});

test("K752-UI-006 自分で直す（E）：そのチケットの詳細（承認の帯の［自分で直す］がある所）へ移り、続けて裁くを閉じる", async ({
  page,
}) => {
  await setup(page);
  await enter(page);
  await page.keyboard.press("e");
  await expect(page).toHaveURL(new RegExp(`/tickets/${TICKET_B}`));
  await expect(focus(page)).toHaveCount(0);
});

test("K752-UI-007 終わりの面：最後の 1 件を決めると「決め終わりました」と 承認 N 件・差し戻し N 件・飛ばした N 件・「飛ばした N 件は、承認待ちに残っています」・［承認待ちに戻る］で閉じて一覧を読み直す", async ({
  page,
}) => {
  const { m } = await setup(page);
  await enter(page);
  await page.keyboard.press("a");
  await page.getByRole("dialog", { name: /承認/ }).getByRole("button", { name: /^承認/ }).click();
  await expect(pos(page)).toHaveText("2 / 3 件");
  await page.keyboard.press("s");
  await page.keyboard.press("s");
  await expect(focus(page).getByRole("heading", { level: 2, name: "決め終わりました", exact: true })).toBeVisible();
  await expect(focus(page).getByRole("list", { name: "結果", exact: true }).getByRole("listitem")).toHaveText([
    "承認 1 件",
    "差し戻し 0 件",
    "飛ばした 2 件",
  ]);
  await expect(focus(page)).toContainText("飛ばした 2 件は、承認待ちに残っています");
  await expect(focus(page)).toContainText("決めた物は、承認待ちの［決めた履歴］で見られます");
  const reads = m.queueReads;
  await focus(page).getByRole("button", { name: "承認待ちに戻る", exact: true }).click();
  await expect(focus(page)).toHaveCount(0);
  await expect.poll(() => m.queueReads).toBeGreaterThan(reads);
  await expect(page).not.toHaveURL(/focus=1/);
});

test("K752-UI-008 ‹ 一覧に戻る・Esc：途中でいつでも閉じられ、一覧を読み直す（決めた物は一覧から消える）", async ({
  page,
}) => {
  const { m } = await setup(page);
  await enter(page);
  const reads = m.queueReads;
  await focus(page).getByRole("button", { name: "‹ 一覧に戻る", exact: true }).click();
  await expect(focus(page)).toHaveCount(0);
  await expect.poll(() => m.queueReads).toBeGreaterThan(reads);
  await headBtn(page).click();
  await page.keyboard.press("Escape");
  await expect(focus(page)).toHaveCount(0);
});

test("K752-UI-009 承認の口の断り：409（先に決まっていた）なら正本の文を面の上に出して次の 1 件へ（承認の数に入れない）。503 は同じ 1 件のまま文を出し、押し直せる", async ({
  page,
}) => {
  const { m } = await setup(page);
  m.on.approve = () => ({ status: 409, body: { error: "conflict", code: "E-CONF-003", message: MSG.decided } });
  await enter(page);
  await page.keyboard.press("a");
  await page.getByRole("dialog", { name: /承認/ }).getByRole("button", { name: /^承認/ }).click();
  await expect(focus(page)).toContainText(MSG.decided);
  await expect(pos(page)).toHaveText("2 / 3 件");
  m.on.approve = () => err(503, "E-PAGE-003");
  await page.keyboard.press("a");
  await page.getByRole("dialog", { name: /承認/ }).getByRole("button", { name: /^承認/ }).click();
  await expect(focus(page)).toContainText(msg("E-PAGE-003").split("。")[0]!);
  await expect(pos(page)).toHaveText("2 / 3 件");
});

test("K752-UI-010 中身が読めない：1 件の詳細が 503 ならその面に読めない箱と［もう一度］・J で次へは進める", async ({
  page,
}) => {
  const { m } = await setup(page);
  m.on.detail = () => err(503, "E-PAGE-003");
  await openQueue(page);
  await headBtn(page).click();
  await expect(focus(page)).toBeVisible();
  await expect(focus(page).locator(".k-state")).toBeVisible();
  m.on.detail = (req) => ({ status: 200, body: { data: detailOf(new URL(req.url()).pathname.split("/").at(-1)!) } });
  await focus(page).getByRole("button", { name: "もう一度", exact: true }).click();
  await expect(card(page)).toContainText("株式会社サンプル 御中");
  await page.keyboard.press("j");
  await expect(pos(page)).toHaveText("2 / 3 件");
});

test("K752-UI-011 決めるものが無い：AI の成果物が 0 件なら［続けて裁く］は押せない形（title「1 件ずつ決めるものがありません」）", async ({
  page,
}) => {
  const m = await mockApi(page);
  m.on.queue = () => ({
    status: 200,
    body: { data: [HANDOVER], meta: { limit: 20, counts: { total: 1, artifact: 0, handover: 1 } } },
  });
  await openQueue(page);
  await expect(headBtn(page)).toHaveAttribute("aria-disabled", "true");
  await expect(headBtn(page)).toHaveAttribute("title", "1 件ずつ決めるものがありません");
});

test("K752-UI-012 操作の揺れ：小窓・入力欄に焦点があるときはキーで動かない（差し戻す理由に「j」と書いても次へ行かない）・承認の二度押しでも口は 1 回", async ({
  page,
}) => {
  const { m } = await setup(page);
  await enter(page);
  await page.keyboard.press("r");
  const box = page.getByRole("dialog", { name: /差し戻/ }).getByRole("textbox", { name: "差し戻す理由", exact: true });
  await box.pressSequentially("jks");
  await expect(box).toHaveValue("jks");
  await page.keyboard.press("Escape");
  await expect(pos(page)).toHaveText("1 / 3 件");
  const open = m.hold();
  await page.keyboard.press("a");
  const ok = page.getByRole("dialog", { name: /承認/ }).getByRole("button", { name: /^承認/ });
  await ok.click();
  await ok.click({ force: true });
  open();
  await expect.poll(() => m.approves.length).toBe(1);
});

test("K752-UI-013 道に残す：?focus=1 で開き直すと続けて裁くが開いた形で始まる（1 件目から）", async ({ page }) => {
  await setup(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/approvals?focus=1");
  await expect(focus(page)).toBeVisible();
  await expect(pos(page)).toHaveText("1 / 3 件");
});

test("K752-UI-014 スマホ（375）：下の［続けて裁く（N 件・1 件ずつ）］から開け、幅 320〜1440 で横溢れ 0・下のボタンが画面の中", async ({
  page,
}) => {
  await setup(page);
  await openQueue(page, 375);
  await page.getByRole("button", { name: /^続けて裁く（\d+ 件・1 件ずつ）$/ }).click();
  await expect(focus(page)).toBeVisible();
  for (const w of WIDTHS_ALL) {
    await page.setViewportSize({ width: w, height: 900 });
    expect(await overflowX(page), `幅 ${w}`).toBeLessThanOrEqual(0);
    const b = (await focus(page).locator(".k-more-focus-main-act").boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(w);
  }
});

test("K752-UI-015 守り：開くだけでは書く口 0・1 件の詳細は今の 1 件と次の 1 件まで（先読み）しか読まない・本人の Bridge に飛ばない", async ({
  page,
}) => {
  const { details } = await setup(page);
  let bridge = 0;
  await page.route(/127\.0\.0\.1:38617/, (r) => {
    bridge++;
    return r.fulfill({ status: 404, body: "" });
  });
  await enter(page);
  await expect.poll(() => details.length).toBeGreaterThanOrEqual(1);
  expect(new Set(details).size).toBeLessThanOrEqual(2);
  expect(details.every((d) => [A_INLINE, A_OPEN].includes(d))).toBe(true);
  expect(details).not.toContain(A_NODUE);
  expect(bridge).toBe(0);
});

const BOX = ["width", "height", "x", "y", "background-color", "border-top-color", "border-top-left-radius"];
const TEXT = ["font-size", "font-weight", "color", "line-height", "texts"];
const CTRL = [
  "width",
  "height",
  "x",
  "y",
  "font-size",
  "color",
  "background-color",
  "border-top-color",
  "opacity",
  "texts",
];
const p = (role: string, sel: string, props: string[]): FidelityPair => ({
  name: role,
  role,
  canvas: sel,
  app: sel,
  props,
});
const FOCUS_PAIRS: FidelityPair[] = [
  p("focus", ".k-more-focus", ["x", "y", "width", "height", "background-color"]),
  p("head", ".k-more-focus-head", ["x", "y", "width", "height"]),
  p("h1", ".k-more-focus-head h1", ["x", "y", ...TEXT]),
  p("pos", ".k-more-focus-pos", ["x", "y", "font-size", "color"]),
  p("exit", ".k-more-focus-exit", CTRL),
  p("card", ".k-more-focus-card", BOX),
  p("h2", ".k-more-focus-card h2, .k-more-focus-done h2", ["x", "y", "font-size", "font-weight", "color"]),
  p("meta", ".k-more-focus-meta", ["x", "y", "font-size", "color"]),
  p("keys", ".k-more-focus-keys", ["x", "y", ...TEXT]),
  p("foot", ".k-more-focus-foot", ["x", "y", "width", "height", "background-color"]),
  p("main-act", ".k-more-focus-main-act", CTRL),
  p("skip", ".k-more-f-skip", CTRL),
  p("return", ".k-more-f-return", CTRL),
  p("next", ".k-more-focus-next", ["x", "y", "font-size", "color"]),
  p("tally", ".k-more-tally", ["x", "y", "width", "texts"]),
  p("dialog", '[role="dialog"]:not(.k-more-focus) .k-dialog, [role="alertdialog"]', ["width", "x", "y"]),
];
// 注：下絵の 1 件の字（EG-128 セイコー様…・2 / 9 件・期限と承認の後の動き・次の 2 件）は下絵の固定の値で、試験の承認待ちの土台（EG-133 見積を出す・3 件）と違う。
//   字（h2・pos・meta・next・tally の texts）は比べず、箱・字の大きさ・色・位置を比べる。確認の表は K-740 の物（入る前は出ない）なので比べない
const SKIP = ["tally:texts"];
async function match(browser: Browser, id: string, drive: (pg: Page, w: number) => Promise<void>) {
  const bad: string[] = [];
  for (const w of MATCH_WIDTHS) {
    const r = await matchMock(browser, id, w, (pg) => drive(pg, w), {
      pairs: FOCUS_PAIRS,
      base: "/dev/mock/f5",
      skip: SKIP,
    });
    bad.push(...r.bad);
  }
  expect(bad, bad.join("\n")).toEqual([]);
}

test("K752-UI-016 下絵との突き合わせ：focus-card（幅 375・768・1440）", async ({ browser }) => {
  await match(browser, "focus-card", async (pg, w) => {
    await setup(pg);
    await enter(pg, w);
    await pg.keyboard.press("j");
  });
});
test("K752-UI-017 下絵との突き合わせ：focus-confirm（A で確かめの小窓）", async ({ browser }) => {
  await match(browser, "focus-confirm", async (pg, w) => {
    await setup(pg);
    await enter(pg, w);
    await pg.keyboard.press("a");
  });
});
test("K752-UI-018 下絵との突き合わせ：focus-done（終わりの面）", async ({ browser }) => {
  await match(browser, "focus-done", async (pg, w) => {
    await setup(pg);
    await enter(pg, w);
    for (let i = 0; i < 3; i++) await pg.keyboard.press("s");
  });
});
