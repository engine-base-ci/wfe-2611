// K-1352「承認の帯の［自分で直す］は、承認の 1 件の答え（成果物）が届くまで押せない形にする」の画面の試験（実 Chrome）。
//   元：段 PM-sync の全部の CI 46242513123（web pull-7）で K743-UI-009 が揺れた。押した時点（trace の写し）では承認の 1 件の答えがまだ画面に入っておらず
//   （帯の要約の 1 行と成果物のカードが無い）、押せる形の［自分で直す］を押しても open() が成果物の無い形で何もせずに戻った（面が開かない・人が押しても同じ）。
//   答えは試験の側で止めて開ける（時点の競り合いを決まって起こす）。固定の待ちは使わない。name は exact。
//   土台は approve-complete.harness.ts の mockApi。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import {
  A_OPEN,
  ARTIFACT,
  bandOf,
  detailOf,
  mockApi,
  openTicket,
  pending,
} from "../features/F5/approve-complete.harness";
import { DOWN, TICKET, layer } from "./f5-more-kit";
import { expectDisabled } from "../_lib/hydrated";

const selfBtn = (page: Page) => bandOf(page).getByRole("button", { name: "自分で直す", exact: true });
const surface = (page: Page) => page.getByRole("region", { name: "成果物を直す", exact: true });

const EDIT = /^\/api\/v1\/approvals\/[^/]+\/edit$/;

/** 承認の 1 件の答え（getApproval）を止める・開ける。最初から止める（held）か、開けておいて hold() で次から止める。届いた問い合わせの数も数える。
 *  直す口（editApproval）は 201 で答える（UI-004 の保存の後の読み直しを起こす） */
async function holdDetail(page: Page, reply: "ok" | "down" = "ok", held = true) {
  const m = await mockApi(page, { stage: "awaiting_approval", approval: pending() });
  let open = () => {};
  let gate: Promise<void> = Promise.resolve();
  const hold = () => {
    gate = new Promise<void>((r) => (open = r));
  };
  if (held) hold();
  let version = 1;
  let asked = 0;
  m.on.detail = async () => {
    asked++;
    await gate;
    return reply === "ok"
      ? { status: 200, body: { data: detailOf(A_OPEN, { artifact_version: { version, text: ARTIFACT } }) } }
      : DOWN;
  };
  const w = await layer(page, (req, path) => {
    if (req.method() !== "POST" || !EDIT.test(path)) return null;
    version += 1;
    return {
      status: 201,
      body: { data: { id: A_OPEN, ticket_id: TICKET, version, edited_at: new Date().toISOString() } },
    };
  });
  return { hold, release: () => open(), asked: () => asked, w };
}

test("K1352-UI-001 操作の揺れ：承認の 1 件の答えが届くまで、帯の［自分で直す］は押せない形（disabled）で、面は出ない。答えが届くと押せる形になり、押すと「成果物を直す」の面（見出し「成果物を直す（版 1 をもとに）」・字の欄に今の字）が開く", async ({
  page,
}) => {
  const d = await holdDetail(page);
  await openTicket(page);
  await expect.poll(() => d.asked()).toBeGreaterThan(0); // 答えを止めている間（届く前）を見ている
  await expect(selfBtn(page)).toBeVisible();
  await expectDisabled(selfBtn(page));
  await expect(surface(page)).toHaveCount(0);
  d.release();
  await expect(selfBtn(page)).toBeEnabled();
  await selfBtn(page).click();
  await expect(surface(page)).toBeVisible();
  await expect(
    surface(page).getByRole("heading", { name: "成果物を直す（版 1 をもとに）", exact: true }),
  ).toBeVisible();
  await expect(surface(page).getByRole("textbox", { name: "成果物の字", exact: true })).toHaveValue(ARTIFACT);
  expect(d.w.all).toEqual([]);
});

test("K1352-UI-002 失敗：承認の 1 件の答えが 503 なら、［自分で直す］は押せない形のまま固まらず押せる形に戻る。押しても成果物が無いので面は開かず、書く口も呼ばない（今の K743-UI-011 と同じ振る舞い）", async ({
  page,
}) => {
  const d = await holdDetail(page, "down");
  await openTicket(page);
  await expect.poll(() => d.asked()).toBeGreaterThan(0);
  await expectDisabled(selfBtn(page));
  d.release();
  await expect(selfBtn(page)).toBeEnabled();
  await selfBtn(page).click();
  await expect(surface(page)).toHaveCount(0);
  expect(d.w.all).toEqual([]);
});

test("K1352-UI-003 守り（変えない範囲）：承認の 1 件の答えを止めている間も、帯の「承認して送る」「差し戻す」は押せる形のまま（待つのは成果物を使う［自分で直す］だけ）", async ({
  page,
}) => {
  const d = await holdDetail(page);
  await openTicket(page);
  await expect.poll(() => d.asked()).toBeGreaterThan(0);
  await expectDisabled(selfBtn(page));
  for (const n of ["承認して送る", "差し戻す"])
    await expect(bandOf(page).getByRole("button", { name: n, exact: true })).toBeEnabled();
  d.release();
  await expect(selfBtn(page)).toBeEnabled(); // 開けた答えが画面に入るまで見てから終える（頁の片付けと競り合わない）
});

test("K1352-UI-004 対象の状態：答えが一度届いた後の読み直し（保存の後の問い合わせ）を止めている間は、［自分で直す］は押せる形のまま（押せない形にするのは最初の答えの前だけ）", async ({
  page,
}) => {
  const d = await holdDetail(page, "ok", false);
  await openTicket(page);
  await expect(selfBtn(page)).toBeEnabled();
  await selfBtn(page).click();
  await expect(surface(page)).toBeVisible();
  await surface(page).getByRole("textbox", { name: "成果物の字", exact: true }).fill(`${ARTIFACT}。`);
  const before = d.asked();
  d.hold();
  await surface(page).getByRole("button", { name: "直して保存する", exact: true }).click();
  await expect.poll(() => d.w.of(EDIT).length).toBe(1);
  await expect.poll(() => d.asked()).toBeGreaterThan(before); // 読み直しの問い合わせが届き、答えを止めている間
  await expect(surface(page)).toHaveCount(0);
  await expect(selfBtn(page)).toBeEnabled();
  d.release();
  await expect(page.getByRole("region", { name: "成果物", exact: true })).toContainText("成果物の版 2"); // 開けた答えが画面に入るまで見てから終える
});
