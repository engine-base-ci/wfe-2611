// K-1677「ガントの棒に、親・子・孫ともチケットの名前を出す・左の表の担当を丸いアイコンつきにする」の画面の試験（実 Chrome）。
//   下絵：T-69 の「2. ガント」（本人の OK 済み）。行 ID（K1677-UI-…）は 11_tickets/K-1677.md の行の表と 1 対 1。
//   口は一覧の listTickets だけ（f7-list-mock.ts の mockMine・網の手前で差し替え）。時計は 2026-11-02 月曜 10:00 日本時間に止める。固定の待ちは「来ないことを見る」所だけ（quietFor）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { personTone } from "../../components/k/tone";
import { ME, SALES, SUZUKI, idOf, item, mockMine, ok } from "./f7-list-mock";
import { cssOf, quietFor } from "./kit";
import { open } from "./list-mock";
import { expectPeek, peek, rectOf } from "./peek-kit";
import { mockPriorities } from "./priorities-mock";

test.use({ timezoneId: "Asia/Tokyo" });

const NOW = "2026-11-02T10:00:00+09:00";
const PATH = `/tickets?view=gantt&scope=${SALES}`;
const DAY = 32;

type Row = ReturnType<typeof item>;
type Who = { id: string; display_name: string } | null;
const TAKAMOTO: Who = { id: ME, display_name: "高本 聖斗" };
const SUZUKI_P: Who = { id: SUZUKI, display_name: "鈴木 花" };
const t = (i: number, title: string, start: string, due: string, o: { parent?: number; who?: Who } = {}): Row =>
  item(i, {
    number: `EG-${i}`,
    title,
    start_on: start,
    due_on: due,
    parent_ticket_id: o.parent ? idOf(o.parent) : null,
    depth: o.parent ? 2 : 1,
    assignee: o.who === undefined ? TAKAMOTO : o.who,
  });
const LONG = "期間の終わりに近い所にある題名のとても長いチケットなので右の横には入り切らない";
/** 親 301 → 子 302（下に孫 303 を持つ親）→ 孫 303。304 は期間の終わりに近い短い棒・305 は担当なし */
const ROWS: Row[] = [
  t(303, "比較表のデザインを作る", "2026-11-04", "2026-11-05", { parent: 302, who: SUZUKI_P }),
  t(302, "料金ページの改修と確認", "2026-11-03", "2026-11-18", { parent: 301, who: SUZUKI_P }),
  t(305, "担当の無いチケット", "2026-11-09", "2026-11-20", { who: null }),
  t(301, "新料金プランの公開", "2026-11-02", "2026-11-27"),
  t(304, LONG, "2026-11-27", "2026-11-28"),
];
/** 棒に出るはずの字（「番号 題名」） */
const NAME = new Map(ROWS.map((r) => [r.number, `${r.number} ${r.title}`] as const));

async function setup(page: Page, o: { rows?: Row[]; parents?: Row[] } = {}) {
  await mockMine(page, {
    reply: (q) => {
      const ids = q.get("ids");
      if (ids !== null) {
        const want = new Set(ids.split(","));
        return ok(
          (o.parents ?? ROWS).filter((r) => want.has(r.id)),
          { next_cursor: null },
        );
      }
      if (q.get("due") === "none" || q.get("sort") === "due_on_desc") return ok([], { next_cursor: null });
      return ok(o.rows ?? ROWS, { next_cursor: null });
    },
  });
  await mockPriorities(page);
  await page.clock.setFixedTime(new Date(NOW));
}
async function openGantt(page: Page, path = PATH) {
  await open(page, path, 1440);
  await expect(page.locator(".k-f7-gantt-frame[data-placed]")).toBeAttached();
}
const bar = (p: Page, i: number): Locator => p.locator(".wx-bar").filter({ hasText: `EG-${i} ` });
const nameOf = (p: Page, i: number): Locator => bar(p, i).locator(".k-f7-gantt-name");
const gridRow = (p: Page, text: string): Locator => p.locator(".wx-grid .wx-row").filter({ hasText: text }).first();
const scaleBtn = (p: Page, name: "日" | "週" | "月") =>
  p
    .getByRole("group", { name: "ガントの道具", exact: true })
    .getByRole("group", { name: "目盛り", exact: true })
    .getByRole("button", { name, exact: true });
/** 名前を切っている箱（overflow が visible でない祖先のうち、名前がはみ出ている物）の class。棒の本体（.wx-bars）まで見る。
 *  位置と字だけでは、箱に切られて見えない名前を見つけられない */
const cutBy = (l: Locator): Promise<string[]> =>
  l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const out: string[] = [];
    for (let p = el.parentElement; p; p = p.parentElement) {
      const b = p.getBoundingClientRect();
      const over = r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5;
      if (over && getComputedStyle(p).overflow !== "visible") out.push(p.className);
      if (p.classList.contains("wx-bars")) break;
    }
    return out;
  });
/** 正本の色の名前（CSS 変数）を、描いた色で読む */
const tokenColor = (p: Page, name: string) =>
  p.evaluate((n) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${n})`;
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, name);

test("K1677-UI-001 親・子・孫の棒の全部に「番号 題名」が 1 つずつ出る（【親】の頭は付かない）。左の表の親の件名は今のまま【親】つき", async ({
  page,
}) => {
  await setup(page);
  await openGantt(page);
  for (const i of [301, 302, 303, 305]) await expect(nameOf(page, i), `EG-${i}`).toHaveText([NAME.get(`EG-${i}`)!]);
  await expect(page.locator(".k-f7-gantt-name")).toHaveCount(ROWS.length);
  await expect(page.locator(".wx-bar").filter({ hasText: "【親】" })).toHaveCount(0);
  await expect(gridRow(page, "新料金プランの公開")).toContainText("【親】新料金プランの公開");
});

test("K1677-UI-002 全部入る棒は中に白い字（--k-on-primary）・入らない短い棒は右横に普通の字の色（--k-on-surface）で全部。棒の箱からはみ出さない／棒と重ならない", async ({
  page,
}) => {
  await setup(page);
  await openGantt(page);
  for (const i of [301, 302, 305]) {
    await expect(nameOf(page, i), `EG-${i}`).toHaveAttribute("data-side", "in");
    const [b, n] = [await rectOf(bar(page, i)), await rectOf(nameOf(page, i))];
    expect(n.x, `EG-${i} 左`).toBeGreaterThanOrEqual(b.x - 0.5);
    expect(n.right, `EG-${i} 右`).toBeLessThanOrEqual(b.right + 0.5);
    expect(await cssOf(nameOf(page, i), "color")).toBe(await tokenColor(page, "--k-on-primary"));
  }
  await expect(nameOf(page, 303)).toHaveAttribute("data-side", "end");
  const [b, n] = [await rectOf(bar(page, 303)), await rectOf(nameOf(page, 303))];
  expect(n.x).toBeGreaterThanOrEqual(b.right);
  expect(n.x - b.right).toBeLessThanOrEqual(12);
  expect(n.y).toBeGreaterThanOrEqual(b.y - 0.5);
  expect(n.bottom).toBeLessThanOrEqual(b.bottom + 0.5);
  for (const i of [301, 302, 303, 305]) expect(await cutBy(nameOf(page, i)), `EG-${i} を切る箱`).toEqual([]);
  expect(await cssOf(nameOf(page, 303), "color")).toBe(await tokenColor(page, "--k-on-surface"));
});

test("K1677-UI-003 目盛りを替えると置き場も替わる：日では中の EG-302 が、月では右横（棒と重ならない）。日に戻すと中", async ({
  page,
}) => {
  // 期間が本体の幅より短いと、svar は列を本体いっぱいまで広げる（3 か月分だけなら月でも名前が中に入る）。広げない長さの期間にして見る
  await setup(page, { rows: [...ROWS, t(306, "1 年続くチケット", "2026-03-10", "2027-03-20")] });
  await openGantt(page);
  await expect(nameOf(page, 302)).toHaveAttribute("data-side", "in");
  await scaleBtn(page, "月").click();
  await expect(nameOf(page, 302)).toHaveAttribute("data-side", "end");
  await expect(nameOf(page, 302)).toHaveText(NAME.get("EG-302")!);
  expect((await rectOf(nameOf(page, 302))).x).toBeGreaterThanOrEqual((await rectOf(bar(page, 302))).right);
  await scaleBtn(page, "日").click();
  await expect(nameOf(page, 302)).toHaveAttribute("data-side", "in");
});

test("K1677-UI-004 棒を動かした時も替わる：右横に名前のある EG-303 の右の端をつかんで 7 日のばすと、離す前に名前が棒の中へ入る。離して［やめる（元に戻す）］で右横へ戻る", async ({
  page,
}) => {
  await setup(page);
  await openGantt(page);
  await expect(nameOf(page, 303)).toHaveAttribute("data-side", "end");
  const b = await rectOf(bar(page, 303));
  const y = b.y + b.h / 2;
  await page.mouse.move(b.right - 3, y);
  await page.mouse.down();
  await page.mouse.move(b.right - 3 + 4 * DAY, y, { steps: 5 });
  await page.mouse.move(b.right - 3 + 7 * DAY, y, { steps: 5 });
  await expect(nameOf(page, 303)).toHaveAttribute("data-side", "in");
  await page.mouse.up();
  const dlg = page.getByRole("dialog", { name: "期限を動かしますか", exact: true });
  await expect(dlg).toBeVisible();
  await dlg.getByRole("button", { name: "やめる（元に戻す）", exact: true }).click();
  await expect(dlg).toHaveCount(0);
  await expect(nameOf(page, 303)).toHaveAttribute("data-side", "end");
});

test("K1677-UI-005 期間の右の端で切れる棒は左横に全部を出す：期間の終わりに近い EG-304 の長い名前は棒の左にあり、本体の左右の端の中", async ({
  page,
}) => {
  await setup(page);
  await openGantt(page);
  // 期間の終わりの行も、縦の並びでは見えている（5 行だけ）
  await expect(nameOf(page, 304)).toHaveText(NAME.get("EG-304")!);
  await expect(nameOf(page, 304)).toHaveAttribute("data-side", "start");
  const [b, n] = [await rectOf(bar(page, 304)), await rectOf(nameOf(page, 304))];
  const all = await rectOf(page.locator(".k-f7-gantt-body .wx-bars"));
  expect(n.right).toBeLessThanOrEqual(b.x);
  expect(n.x).toBeGreaterThanOrEqual(all.x - 0.5);
  expect(await cutBy(nameOf(page, 304))).toEqual([]);
});

test("K1677-UI-006 右横の字は押せない（押しても窓が開かない）。棒を押すと今までどおり窓が開く", async ({ page }) => {
  await setup(page);
  await openGantt(page);
  await expect(nameOf(page, 303)).toHaveAttribute("data-side", "end");
  expect(await cssOf(nameOf(page, 303), "pointer-events")).toBe("none");
  const n = await rectOf(nameOf(page, 303));
  await page.mouse.click(n.x + n.w / 2, n.y + n.h / 2);
  await quietFor(page, 300);
  await expect(peek(page)).toHaveCount(0);
  await bar(page, 303).click();
  await expectPeek(page, "side");
  await expect.poll(() => new URL(page.url()).searchParams.get("open")).toBe("EG-303");
});

test("K1677-UI-007 絞り込みの外の親の点線の棒にも同じ字：長い棒は中に今の字の色（--k-on-surface-variant）・期間の右の端で切った短い棒は点線の帯の左横。見える字は読み上げず（aria-hidden）、名前は title の 1 回だけ", async ({
  page,
}) => {
  // 答えは子の 2 件だけ。親 401（11/2〜12/18）・親 402（期間の最後の日 11/22〜1/29）は ids で読む
  const kids = [
    t(403, "請求書の項目を決める", "2026-11-05", "2026-11-12", { parent: 401 }),
    t(404, "準備の下調べ", "2026-11-09", "2026-11-11", { parent: 402 }),
  ];
  const parents = [
    t(401, "請求書の様式", "2026-11-02", "2026-12-18"),
    t(402, "来期の準備", "2026-11-22", "2027-01-29"),
  ];
  await setup(page, { rows: kids, parents });
  await openGantt(page);
  const band = (i: number) => bar(page, i).locator(".k-f7-gantt-bar[data-ctx]");
  await expect(nameOf(page, 401)).toHaveText("EG-401 請求書の様式");
  await expect(nameOf(page, 401)).toHaveAttribute("data-side", "in");
  expect(await cssOf(nameOf(page, 401), "color")).toBe(await tokenColor(page, "--k-on-surface-variant"));
  await expect(nameOf(page, 402)).toHaveText("EG-402 来期の準備");
  await expect(nameOf(page, 402)).toHaveAttribute("data-side", "start");
  expect((await rectOf(nameOf(page, 402))).right).toBeLessThanOrEqual((await rectOf(band(402))).x);
  expect(await cutBy(nameOf(page, 402))).toEqual([]);
  for (const i of [401, 402]) {
    await expect(nameOf(page, i)).toHaveAttribute("aria-hidden", "true");
    await expect(band(i)).toHaveAttribute("title", new RegExp(`^絞り込みの外の親：EG-${i} `));
  }
  // 普通の棒は title を持たず、見える字をそのまま読み上げる
  await expect(bar(page, 403).locator("[title]")).toHaveCount(0);
  await expect(nameOf(page, 403)).not.toHaveAttribute("aria-hidden", "true");
});

test("K1677-UI-008 左の表の担当は丸いアイコン（頭文字・担当の id の色・読み上げない）＋普通の字の名前で、名前が切れない。担当の無い行は空", async ({
  page,
}) => {
  await setup(page);
  await openGantt(page);
  for (const [text, id, name, initial] of [
    ["新料金プランの公開", ME, "高本 聖斗", "高"],
    ["比較表のデザインを作る", SUZUKI, "鈴木 花", "鈴"],
  ] as const) {
    const face = gridRow(page, text).locator(".k-face");
    await expect(face.locator(".k-face-text")).toHaveText(name);
    const icon = face.locator(".k-person-avatar");
    await expect(icon).toHaveText(initial);
    await expect(icon).toHaveAttribute("data-f7-tone", personTone(id));
    await expect(icon).toHaveAttribute("aria-hidden", "true");
    expect(await face.locator(".k-face-text").evaluate((e) => e.scrollWidth - e.clientWidth), name).toBe(0);
    expect(await cssOf(face.locator(".k-face-text"), "color")).toBe(await tokenColor(page, "--k-on-surface"));
  }
  await expect(gridRow(page, "担当の無いチケット")).toBeVisible();
  await expect(gridRow(page, "担当の無いチケット").locator(".k-face")).toHaveCount(0);
});
