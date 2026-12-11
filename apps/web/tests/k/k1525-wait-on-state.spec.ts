// K-1525「時間でなく画面の状態の印で待つ」共通の道具（apps/web/tests/k/kit.ts の BUSY_MARKS・settledOn・throughBusy・gate・quietFor）の試験（実 Chrome）。
//   正の絵は持たない（試験の道具の葉）。頁は網の手前で作り物を返す（http://k1525.test/・サーバーに頼らない）。
//   門の印（data-k-gate・data-hydrated）は K-1356 の形を頁に直に書き、手当ての前後を属性で作る。
//   この試験も時間で待たない（時間を使うのは「上限で赤になる」ことを見る timeout と、quietFor そのものの行だけ）。
//   行 ID は 11_tickets/K-1525.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { expect, test, type Page } from "@playwright/test";
import { BUSY_MARKS, gate, overflowX, quietFor, settledOn, throughBusy } from "./kit";

const ORIGIN = "http://k1525.test";
/** 上限で赤になることを見る行の上限（既定の 15 秒を待たない） */
const SHORT = { timeout: 1_000 };

/** 頁：門（手当て済みか前か）の中に #list（中に .row）と押すボタン。ボタンの動きは頁の中の関数で決める */
const html = (opts: { hydrated?: boolean; body?: string } = {}) => `<!doctype html><html><body>
<div data-k-gate="" ${opts.hydrated === false ? 'aria-disabled="true"' : "data-hydrated"}>
  <section id="list"><div class="row">一</div></section>
  <section id="other"></section>
  <div id="out"></div>
  <button id="busy">印を付ける</button>
  <button id="flash">印を付けてすぐ外す</button>
  <button id="noop">何もしない</button>
  <button id="load">読む</button>
  ${opts.body ?? ""}
</div>
<script>
  const list = document.getElementById("list");
  document.getElementById("busy").onclick = () => list.setAttribute("aria-busy", "true");
  document.getElementById("flash").onclick = () => { list.setAttribute("aria-busy", "true"); list.removeAttribute("aria-busy"); };
  document.getElementById("noop").onclick = () => undefined;
  document.getElementById("load").onclick = async () => {
    const out = document.getElementById("out");
    out.setAttribute("aria-busy", "true");
    const r = await fetch("/api/x");
    out.textContent = (await r.json()).v;
    out.removeAttribute("aria-busy");
  };
</script></body></html>`;

async function open(page: Page, opts: { hydrated?: boolean; body?: string } = {}): Promise<void> {
  await page.route(`${ORIGIN}/`, (r) => r.fulfill({ contentType: "text/html", body: html(opts) }));
  await page.goto(`${ORIGIN}/`);
}
const failure = (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: unknown) => String(e),
  );
const setAttr = (page: Page, sel: string, name: string, value: string | null) =>
  page.evaluate(
    ([s, n, v]) => {
      const el = document.querySelector(s!)!;
      if (v === null) el.removeAttribute(n!);
      else el.setAttribute(n!, v);
    },
    [sel, name, value] as const,
  );

test('K1525-UI-001 BUSY_MARKS は aria-busy="true"・data-stale・data-state="loading" の 3 つに当たり、aria-busy="false" と data-state="ready" には当たらない。試験の頁は幅 320・1440 で横に溢れない（scrollWidth − clientWidth が 0）', async ({
  page,
}) => {
  await open(page, {
    body: '<i id="m1" aria-busy="true"></i><i id="m2" data-stale=""></i><i id="m3" data-state="loading"></i><i id="n1" aria-busy="false"></i><i id="n2" data-state="ready"></i>',
  });
  await expect(page.locator(BUSY_MARKS)).toHaveCount(3);
  await expect(page.locator(BUSY_MARKS).and(page.locator("#m1, #m2, #m3"))).toHaveCount(3);
  await expect(page.locator(BUSY_MARKS).and(page.locator("#n1, #n2"))).toHaveCount(0);
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await overflowX(page), `試験の頁の横の溢れ（幅 ${width}）`).toBe(0);
  }
});

test("K1525-UI-002 settledOn(範囲)：範囲の中に待ちの印がある間は通らず（上限で赤・文に「待ちの印」）、印が外れたら通る", async ({
  page,
}) => {
  await open(page);
  await setAttr(page, "#list .row", "aria-busy", "true");
  const err = await failure(settledOn(page.locator("#list"), SHORT));
  expect(err, "印がある間は通らない").toMatch(/待ちの印/);
  const waiting = settledOn(page.locator("#list"));
  await setAttr(page, "#list .row", "aria-busy", null);
  await waiting;
  await expect(page.locator("#list .row")).not.toHaveAttribute("aria-busy");
});

test('K1525-UI-003 settledOn(範囲)：範囲そのものの aria-busy="true"・中の data-stale・中の data-state="loading" のどれでも上限で赤。aria-busy="false" なら通る', async ({
  page,
}) => {
  await open(page);
  const list = page.locator("#list");
  for (const [sel, name, value] of [
    ["#list", "aria-busy", "true"],
    ["#list .row", "data-stale", ""],
    ["#list .row", "data-state", "loading"],
  ] as const) {
    await setAttr(page, sel, name, value);
    expect(await failure(settledOn(list, SHORT)), `${sel} の ${name}="${value}"`).toMatch(/待ちの印/);
    await setAttr(page, sel, name, null);
  }
  await setAttr(page, "#list", "aria-busy", "false");
  await settledOn(list, SHORT);
});

test("K1525-UI-004 settledOn：範囲の外の待ちの印は範囲の待ちを止めない。頁（Page）を渡すと頁のどこかの印で上限まで赤", async ({
  page,
}) => {
  await open(page);
  await setAttr(page, "#other", "aria-busy", "true");
  await settledOn(page.locator("#list"), SHORT);
  expect(await failure(settledOn(page, SHORT)), "頁の待ちは頁の全部の印を見る").toMatch(/待ちの印/);
});

test("K1525-UI-005 settledOn：手当ての前（門に data-hydrated が無い）と、範囲が頁に無い時は通らない（何も無い所を落ち着いたと読まない）", async ({
  page,
}) => {
  await open(page, { hydrated: false });
  expect(await failure(settledOn(page.locator("#list"), SHORT)), "手当ての前").not.toBeNull();
  expect(await failure(settledOn(page, SHORT)), "手当ての前（頁）").not.toBeNull();
  await setAttr(page, "[data-k-gate]", "aria-disabled", null);
  await setAttr(page, "[data-k-gate]", "data-hydrated", "");
  await settledOn(page, SHORT);
  expect(await failure(settledOn(page.locator("#none"), SHORT)), "範囲が無い").not.toBeNull();
});

test("K1525-UI-006 throughBusy：操作で範囲に待ちの印が付き、外れた後に通る。印が付いている間は通らない", async ({
  page,
}) => {
  await open(page);
  const list = page.locator("#list");
  let done = false;
  const through = throughBusy(list, () => page.locator("#busy").click()).then(() => {
    done = true;
  });
  await expect(list).toHaveAttribute("aria-busy", "true");
  expect(done, "印が付いている間に通った").toBe(false);
  await setAttr(page, "#list", "aria-busy", null);
  await through;
  expect(done).toBe(true);
});

test("K1525-UI-007 throughBusy：同じ操作の中で付いてすぐ外れた印も「付いた」と数えて通る。印が一度も付かない操作は上限で赤（文に「待ちの印が付かない」）", async ({
  page,
}) => {
  await open(page);
  const list = page.locator("#list");
  await throughBusy(list, () => page.locator("#flash").click(), SHORT);
  await expect(list).not.toHaveAttribute("aria-busy");
  const err = await failure(throughBusy(list, () => page.locator("#noop").click(), SHORT));
  expect(err, "印が付かない操作").toMatch(/待ちの印が付かない/);
});

test("K1525-UI-008 throughBusy：操作の前から範囲に印があれば、操作をせずに上限で赤（前の待ちの終わりを今の操作の終わりと読まない）", async ({
  page,
}) => {
  await open(page);
  await setAttr(page, "#list", "aria-busy", "true");
  let acted = false;
  const err = await failure(
    throughBusy(
      page.locator("#list"),
      async () => {
        acted = true;
      },
      SHORT,
    ),
  );
  expect(err, "前からの印").toMatch(/待ちの印/);
  expect(acted, "操作をした").toBe(false);
});

test("K1525-UI-009 gate：open() するまで口の答えを止め（画面は待ちの印のまま・字は空）、open() の後に答えが画面に入る", async ({
  page,
}) => {
  const g = gate();
  let asked = 0;
  await page.route(`${ORIGIN}/api/x`, async (r) => {
    asked++;
    await g.wait;
    await r.fulfill({ json: { v: "届いた" } });
  });
  await open(page);
  const out = page.locator("#out");
  await page.locator("#load").click();
  await expect.poll(() => asked, { message: "頼みが口に着いた" }).toBe(1);
  await expect(out).toHaveAttribute("aria-busy", "true");
  await expect(out).toHaveText("");
  g.open();
  await settledOn(out);
  await expect(out).toHaveText("届いた");
});

test("K1525-UI-010 quietFor：1〜1000 ミリ秒だけ受け、0・負・1001 以上・数でない値は文に「1〜1000」を持つ誤りで止める。範囲の中は通る", async ({
  page,
}) => {
  await open(page);
  for (const ms of [0, -1, 1001, Number.NaN]) {
    expect(await failure(quietFor(page, ms)), `ms=${ms}`).toMatch(/1〜1000/);
  }
  await quietFor(page, 50);
  await expect(page.locator(BUSY_MARKS)).toHaveCount(0);
});
