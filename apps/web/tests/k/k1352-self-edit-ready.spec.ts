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
import { DOWN, layer } from "./f5-more-kit";

const selfBtn = (page: Page) => bandOf(page).getByRole("button", { name: "自分で直す", exact: true });
const surface = (page: Page) => page.getByRole("region", { name: "成果物を直す", exact: true });

/** 承認の 1 件の答え（getApproval）を、返した関数を呼ぶまで止める。届いた問い合わせの数も数える */
async function holdDetail(page: Page, reply: "ok" | "down" = "ok") {
  const m = await mockApi(page, { stage: "awaiting_approval", approval: pending() });
  let open = () => {};
  const gate = new Promise<void>((r) => (open = r));
  let asked = 0;
  m.on.detail = async () => {
    asked++;
    await gate;
    return reply === "ok"
      ? { status: 200, body: { data: detailOf(A_OPEN, { artifact_version: { version: 1, text: ARTIFACT } }) } }
      : DOWN;
  };
  const w = await layer(page, () => null);
  return { release: () => open(), asked: () => asked, w };
}

test("K1352-UI-001 操作の揺れ：承認の 1 件の答えが届くまで、帯の［自分で直す］は押せない形（disabled）で、面は出ない。答えが届くと押せる形になり、押すと「成果物を直す」の面（見出し「成果物を直す（版 1 をもとに）」・字の欄に今の字）が開く", async ({
  page,
}) => {
  const d = await holdDetail(page);
  await openTicket(page);
  await expect.poll(() => d.asked()).toBeGreaterThan(0); // 答えを止めている間（届く前）を見ている
  await expect(selfBtn(page)).toBeVisible();
  await expect(selfBtn(page)).toBeDisabled();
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
  await expect(selfBtn(page)).toBeDisabled();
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
  await expect(selfBtn(page)).toBeDisabled();
  for (const n of ["承認して送る", "差し戻す"])
    await expect(bandOf(page).getByRole("button", { name: n, exact: true })).toBeEnabled();
  d.release();
});
