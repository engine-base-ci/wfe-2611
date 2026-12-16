// K-1565「下絵と本番を比べる共通の道具（matchMock と同じ形の 3 つ）が、本番の中身が出るのを待たずに 1 回だけ測る」の試験（実 Chrome と字を読む試験）。
//   直しの向き（決める人 answer=41fdb1f577dc）：本番の値を読んで下絵と比べ、違いが残る間は上限（SETTLE_LIMIT_MS）まで読み直し、合えばそこで返す。
//   上限まで合わなければ最後に読んだ値で今までどおりの違いの文を返す（本当の違いを緑にしない）。読み直しの輪は共通の関数 match-settle.ts の
//   settleMatch に 1 つだけ置き、4 つの道具（stage2-match.ts の matchMock・f9-match.ts の matchF9・f9-ws-match.ts の matchWs・
//   f12-user-match.ts の matchUser）は readSettled を通す（写しを作らない）。
//   試験の頁はほかのチケットの見本や口の差し替えに頼らない：下絵の側は、道具が開く /dev/mock/<置き場>/<状態> をこの試験の頁に網の手前で差し替える
//   （道具が newPage で開く頁ごとに差し替えるため、browser を包む）。本番の側は data: の頁で、中身を頁の中の作り物の遅れで後から出す。
//   読み込んだ書体の行は、この試験の頁が書体を読まないので skip で外す（見るのは読み直しの動きだけ）。
//   行 ID は 11_tickets/K-1565.md の表と 1 対 1。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Browser, type Page } from "@playwright/test";
import type { FidelityPair } from "../../../../scripts/ci/fidelity_compare.mjs";
import { matchF9 } from "./f9-match";
import { matchWs } from "./f9-ws-match";
import { matchUser } from "./f12-user-match";
import { SETTLE_LIMIT_MS, settleMatch } from "./match-settle";
import { matchMock } from "./stage2-match";

const HERE = dirname(fileURLToPath(import.meta.url));
const ID = "k1565-late";
const W = 768;
const FONT = "読み込んだ書体:document.fonts";
/** 上限で止まったかの許し（expect.poll の最後の間隔の切り上げ分） */
const SLACK_MS = 1_000;
/** 中身が出るまでの作り物の遅れ（道具が最初に読むより後・上限より前） */
const LATE_MS = 1_500;
/** 最初から合っている頁が、後から違う形に替わるまでの遅れ（読み直していれば違いを読む） */
const TURN_MS = 3_000;

const pair = (name: string, sel: string, props: string[]): FidelityPair => ({
  name,
  role: name,
  canvas: sel,
  app: sel,
  props,
});
const PAIRS: FidelityPair[] = [pair("row", ".t-row", ["texts"]), pair("card", ".t-card", ["height", "texts"])];

const content = (cardPx: number) =>
  `<ul style="margin:0;padding:0;list-style:none"><li class="t-row" style="height:40px">一つ目</li><li class="t-row" style="height:40px">二つ目</li></ul>` +
  `<div class="t-card" style="box-sizing:border-box;width:300px;height:${cardPx}px">カード</div>`;

/** 下絵：4 つの道具が待つ印（h1・.k-f9-main・.k-me-page・[data-mock]）を全部持つ。カードの高さ 288px */
const MOCK_HTML =
  `<!doctype html><html><body style="margin:0"><div data-mock="${ID}"><main class="k-f9-main k-me-page"><h1>見出し</h1>` +
  `${content(288)}</main></div></body></html>`;

const dataUrl = (body: string) =>
  `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><html><body style="margin:0">${body}</body></html>`)}`;

/** 本番の側：見出しはすぐ出る。中身は late ミリ秒後に cardPx の高さで出る（late が負なら出ない） */
const latePage = (late: number, cardPx: number) =>
  dataUrl(
    `<main><h1>見出し</h1><div id="slot"></div></main>` +
      (late < 0
        ? ""
        : `<script>setTimeout(() => { document.getElementById("slot").outerHTML = ${JSON.stringify(content(cardPx))}; }, ${late});</script>`),
  );

/** 本番の側：一覧の行 2 個とカード 1 個は最初から出ている（当たった数は最初から同じ）。カードの高さだけ 60px で、grow ミリ秒後に 288px に替わる */
const growPage = (grow: number) =>
  dataUrl(
    `<main><h1>見出し</h1>${content(60)}</main>` +
      `<script>setTimeout(() => { document.querySelector(".t-card").style.height = "288px"; }, ${grow});</script>`,
  );

/** 本番の側：最初から下絵と同じ。turn ミリ秒後にカードの高さが 60px に替わる */
const turningPage = (turn: number) =>
  dataUrl(
    `<main><h1>見出し</h1>${content(288)}</main>` +
      `<script>setTimeout(() => { document.querySelector(".t-card").style.height = "60px"; }, ${turn});</script>`,
  );

/** 道具が newPage で開く頁ごとに、/dev/mock/ の下の要求をこの試験の下絵に差し替える */
const viaMock = (b: Browser, status = 200): Browser =>
  ({
    newPage: async (opts: Parameters<Browser["newPage"]>[0]) => {
      const p = await b.newPage(opts);
      await p.route(/\/dev\/mock\//, (route) =>
        route.fulfill({ status, contentType: "text/html; charset=utf-8", body: MOCK_HTML }),
      );
      return p;
    },
  }) as unknown as Browser;

/** 本番の側の手順：見出し（h1）までしか待たない（束の CI で落ちた drive と同じ形） */
const driveTo = (url: string) => async (app: Page) => {
  await app.goto(url);
  await expect(app.locator("h1")).toBeVisible();
};

type Opts = { pairs: FidelityPair[]; skip: readonly string[] };
type Tool = (
  browser: Browser,
  id: string,
  width: number,
  drive: (page: Page) => Promise<void>,
  opts: Opts,
) => Promise<{ rows: { part: string; prop: string; canvas: unknown; app: unknown; ok: boolean }[]; bad: string[] }>;

const TOOLS: Record<"matchMock" | "matchF9" | "matchWs" | "matchUser", Tool> = {
  matchMock: (b, i, w, d, o) => matchMock(b, i, w, d, o),
  matchF9: (b, i, w, d, o) => matchF9(b, i, w, d, o),
  matchWs: (b, i, w, d, o) => matchWs(b, i, w, d, o),
  matchUser: (b, i, w, d, o) => matchUser(b, i, w, d, o),
};
const OPTS: Opts = { pairs: PAIRS, skip: [FONT] };

// ── 共通の関数 settleMatch（ブラウザなし・読む関数を作り物にして数える） ──

test("K1565-UT-001 違いが 2 回続いた後に合う：3 回目で合った答えを返す（reads 3・bad は空）", async () => {
  let n = 0;
  const out = await settleMatch(async () => {
    n += 1;
    return { seq: n, bad: n < 3 ? [`違い ${n}`] : [] };
  }, 5_000);
  expect(out).toEqual({ result: { seq: 3, bad: [] }, reads: 3 });
});

test("K1565-UT-002 上限（1500 ミリ秒）まで合わない：最後に読んだ答え（違いの文のまま）を返し、上限まで読み直す", async () => {
  let n = 0;
  const t0 = Date.now();
  const out = await settleMatch(async () => {
    n += 1;
    return { seq: n, bad: [`違い ${n}`] };
  }, 1_500);
  const spent = Date.now() - t0;
  expect(out.reads).toBeGreaterThanOrEqual(2);
  expect(out.result).toEqual({ seq: out.reads, bad: [`違い ${out.reads}`] });
  expect(spent).toBeGreaterThanOrEqual(1_500 - SLACK_MS);
  expect(spent).toBeLessThan(1_500 + 3_000);
});

test("K1565-UT-003 最初から合っている：読むのは 1 回だけで、待たずに返す", async () => {
  let n = 0;
  const t0 = Date.now();
  const out = await settleMatch(async () => {
    n += 1;
    return { seq: n, bad: [] as string[] };
  }, 5_000);
  const spent = Date.now() - t0;
  expect(out).toEqual({ result: { seq: 1, bad: [] }, reads: 1 });
  expect(spent).toBeLessThan(1_000);
});

test("K1565-UT-004 読む関数が投げる（1 回目）：同じ Error で投げ、上限まで待たない", async () => {
  const boom = new Error("k1565 読めない");
  let n = 0;
  const t0 = Date.now();
  const err = await settleMatch(async () => {
    n += 1;
    throw boom;
  }, 5_000).catch((e: unknown) => e);
  const spent = Date.now() - t0;
  expect(err).toBe(boom);
  expect(n).toBe(1);
  expect(spent).toBeLessThan(2_000);
});

test("K1565-UT-005 読む関数が 2 回目で投げる（1 回目は違い）：1 回目の答えを返さず、その Error で投げる", async () => {
  const boom = new Error("k1565 2 回目で読めない");
  let n = 0;
  const err = await settleMatch(async () => {
    n += 1;
    if (n === 2) throw boom;
    return { seq: n, bad: [`違い ${n}`] };
  }, 5_000).catch((e: unknown) => e);
  expect(err).toBe(boom);
  expect(n).toBe(2);
});

test("K1565-UT-006 上限の既定は 10 秒（SETTLE_LIMIT_MS = 10000）", () => {
  expect(SETTLE_LIMIT_MS).toBe(10_000);
});

// ── 4 つの道具（実 Chrome）：中身が遅れて出る頁・上限まで違う頁・最初から合っている頁 ──

/** ① 中身が見出しの LATE_MS 後に出て下絵と同じ → bad は空（出る前の「当たった数 0」で落ちない） */
async function lateSame(run: Tool, browser: Browser) {
  test.setTimeout(SETTLE_LIMIT_MS + 45_000);
  const out = await run(viaMock(browser), ID, W, driveTo(latePage(LATE_MS, 288)), OPTS);
  expect(out.bad, out.bad.join("\n")).toEqual([]);
  expect(out.rows).toContainEqual({ part: "row", prop: "当たった数", canvas: 2, app: 2, ok: true });
  expect(out.rows).toContainEqual({ part: "card", prop: "height", canvas: "288px", app: "288px", ok: true });
}

/** ② 中身は遅れて出るがカードの高さが 60px のまま → 上限まで読み直した後、最後に読んだ値の違いの文 1 行 */
async function lateDiffer(run: Tool, browser: Browser) {
  test.setTimeout(SETTLE_LIMIT_MS + 45_000);
  const t0 = Date.now();
  const out = await run(viaMock(browser), ID, W, driveTo(latePage(LATE_MS, 60)), OPTS);
  const spent = Date.now() - t0;
  expect(out.bad).toEqual([`${ID} 幅 ${W}・card・height：モック 288px ／ 本番 60px`]);
  expect(spent).toBeGreaterThanOrEqual(SETTLE_LIMIT_MS - SLACK_MS);
}

/** ④ 数は最初から同じで、カードの高さだけ 60px から LATE_MS 後に 288px に替わる → bad は空（数が合った後も値を読み直す・K452-UI-024 の形） */
async function growSame(run: Tool, browser: Browser) {
  test.setTimeout(SETTLE_LIMIT_MS + 45_000);
  const out = await run(viaMock(browser), ID, W, driveTo(growPage(LATE_MS)), OPTS);
  expect(out.bad, out.bad.join("\n")).toEqual([]);
  expect(out.rows).toContainEqual({ part: "card", prop: "height", canvas: "288px", app: "288px", ok: true });
}

/** ③ 最初から下絵と同じ頁 → 1 回読んで返す（TURN_MS 後に替わる高さ 60px を読まない） */
async function sameFirst(run: Tool, browser: Browser) {
  test.setTimeout(45_000);
  const out = await run(viaMock(browser), ID, W, driveTo(turningPage(TURN_MS)), OPTS);
  expect(out.bad, out.bad.join("\n")).toEqual([]);
}

test("K1565-BR-001 matchMock：本番の中身が見出しの 1500 ミリ秒後に出て下絵と同じ → bad は空", async ({ browser }) => {
  await lateSame(TOOLS.matchMock, browser);
});
test("K1565-BR-002 matchF9：本番の中身が見出しの 1500 ミリ秒後に出て下絵と同じ → bad は空", async ({ browser }) => {
  await lateSame(TOOLS.matchF9, browser);
});
test("K1565-BR-003 matchWs：本番の中身が見出しの 1500 ミリ秒後に出て下絵と同じ → bad は空", async ({ browser }) => {
  await lateSame(TOOLS.matchWs, browser);
});
test("K1565-BR-004 matchUser：本番の中身が見出しの 1500 ミリ秒後に出て下絵と同じ → bad は空", async ({ browser }) => {
  await lateSame(TOOLS.matchUser, browser);
});

test("K1565-BR-005 matchMock：カードの高さが 60px のまま → 上限まで読み直し、違いの文 1 行で返す", async ({
  browser,
}) => {
  await lateDiffer(TOOLS.matchMock, browser);
});
test("K1565-BR-006 matchF9：カードの高さが 60px のまま → 上限まで読み直し、違いの文 1 行で返す", async ({
  browser,
}) => {
  await lateDiffer(TOOLS.matchF9, browser);
});
test("K1565-BR-007 matchWs：カードの高さが 60px のまま → 上限まで読み直し、違いの文 1 行で返す", async ({
  browser,
}) => {
  await lateDiffer(TOOLS.matchWs, browser);
});
test("K1565-BR-008 matchUser：カードの高さが 60px のまま → 上限まで読み直し、違いの文 1 行で返す", async ({
  browser,
}) => {
  await lateDiffer(TOOLS.matchUser, browser);
});

test("K1565-BR-009 matchMock：最初から下絵と同じ頁 → 1 回読んで返す（3000 ミリ秒後の 60px を読まない）", async ({
  browser,
}) => {
  await sameFirst(TOOLS.matchMock, browser);
});
test("K1565-BR-010 matchF9：最初から下絵と同じ頁 → 1 回読んで返す（3000 ミリ秒後の 60px を読まない）", async ({
  browser,
}) => {
  await sameFirst(TOOLS.matchF9, browser);
});
test("K1565-BR-011 matchWs：最初から下絵と同じ頁 → 1 回読んで返す（3000 ミリ秒後の 60px を読まない）", async ({
  browser,
}) => {
  await sameFirst(TOOLS.matchWs, browser);
});
test("K1565-BR-012 matchUser：最初から下絵と同じ頁 → 1 回読んで返す（3000 ミリ秒後の 60px を読まない）", async ({
  browser,
}) => {
  await sameFirst(TOOLS.matchUser, browser);
});

test("K1565-BR-013 matchMock：中身が最後まで出ない頁 → 上限まで読み直し、当たった数の違いの文（今と同じ形）を 2 行返す", async ({
  browser,
}) => {
  test.setTimeout(SETTLE_LIMIT_MS + 45_000);
  const t0 = Date.now();
  const out = await matchMock(viaMock(browser), ID, W, driveTo(latePage(-1, 288)), OPTS);
  const spent = Date.now() - t0;
  expect(out.bad).toEqual([
    `${ID} 幅 ${W}・row・当たった数：モック 2 ／ 本番 0`,
    `${ID} 幅 ${W}・card・当たった数：モック 1 ／ 本番 0`,
  ]);
  expect(spent).toBeGreaterThanOrEqual(SETTLE_LIMIT_MS - SLACK_MS);
});

test("K1565-BR-014 matchMock：skip に載せた違い（card:height）だけが残る頁 → 待たずに返し、bad は空・rows に card の height の行が無い", async ({
  browser,
}) => {
  test.setTimeout(45_000);
  const t0 = Date.now();
  const out = await matchMock(viaMock(browser), ID, W, driveTo(latePage(0, 60)), {
    pairs: PAIRS,
    skip: [FONT, "card:height"],
  });
  const spent = Date.now() - t0;
  expect(out.bad, out.bad.join("\n")).toEqual([]);
  expect(out.rows.some((r) => r.part === "card" && r.prop === "height")).toBe(false);
  expect(spent).toBeLessThan(SETTLE_LIMIT_MS - SLACK_MS);
});

test("K1565-BR-015 matchMock：下絵の頁が 500 を返す → 「モック k1565-late」の確かめで投げ、本番の側を開かない（読み直しに入らない）", async ({
  browser,
}) => {
  test.setTimeout(45_000);
  let opened = false;
  const err = await matchMock(
    viaMock(browser, 500),
    ID,
    W,
    async (app) => {
      opened = true;
      await driveTo(latePage(0, 288))(app);
    },
    OPTS,
  ).catch((e: unknown) => e);
  expect(String(err)).toContain(`モック ${ID}`);
  expect(opened).toBe(false);
});

test("K1565-BR-016 matchMock：数は最初から同じで、カードの高さが 60px から 1500 ミリ秒後に 288px に替わる → bad は空", async ({
  browser,
}) => {
  await growSame(TOOLS.matchMock, browser);
});
test("K1565-BR-017 matchF9：数は最初から同じで、カードの高さが 60px から 1500 ミリ秒後に 288px に替わる → bad は空", async ({
  browser,
}) => {
  await growSame(TOOLS.matchF9, browser);
});
test("K1565-BR-018 matchWs：数は最初から同じで、カードの高さが 60px から 1500 ミリ秒後に 288px に替わる → bad は空", async ({
  browser,
}) => {
  await growSame(TOOLS.matchWs, browser);
});
test("K1565-BR-019 matchUser：数は最初から同じで、カードの高さが 60px から 1500 ミリ秒後に 288px に替わる → bad は空", async ({
  browser,
}) => {
  await growSame(TOOLS.matchUser, browser);
});

// ── 4 つの道具が同じ共通の関数を通る（字を読む） ──

const src = (name: string) => readFileSync(join(HERE, name), "utf8");
const count = (text: string, word: string) => text.split(word).length - 1;

test("K1565-ST-001 4 つの道具はどれも match-settle の readSettled を 1 回だけ呼び、自分では本番の側を読まず比べない（readVals( は下絵の側の 1 回・compareRows( と compareFonts( は 0）", () => {
  for (const f of ["stage2-match.ts", "f9-match.ts", "f9-ws-match.ts", "f12-user-match.ts"]) {
    const s = src(f);
    expect(s, `${f} が ./match-settle を import する`).toMatch(/from "\.\/match-settle"/);
    expect(count(s, "readSettled("), `${f} の readSettled(`).toBe(1);
    expect(count(s, "readVals("), `${f} の readVals(`).toBe(1);
    expect(count(s, '"app")'), `${f} の本番の側の読み`).toBe(0);
    expect(count(s, "compareRows("), `${f} の compareRows(`).toBe(0);
    expect(count(s, "compareFonts("), `${f} の compareFonts(`).toBe(0);
  }
});

test("K1565-ST-002 共通の関数 match-settle.ts：settleMatch・readSettled・compareMatch・SETTLE_LIMIT_MS を出し、読み直しは expect.poll（setTimeout・setInterval・waitForTimeout を使わない）", () => {
  const s = src("match-settle.ts");
  for (const name of ["settleMatch", "readSettled", "compareMatch"])
    expect(s, `export function ${name}`).toMatch(new RegExp(`export (async )?function ${name}\\b`));
  expect(s).toMatch(/export const SETTLE_LIMIT_MS\b/);
  expect(count(s, "expect.poll(")).toBe(1);
  for (const w of ["setTimeout(", "setInterval(", "waitForTimeout("]) expect(count(s, w), w).toBe(0);
});
