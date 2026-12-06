// K-1317「運営の画面の本人確認の取り直しを、決める所（StepUp・運営はいつもパスキー）に替える」の画面の試験（実 Chrome）。
//   v1.0.1 のバグ（2026-11-29 決める人が staging で踏んだ）：/ops/team で「運営の人を足す」→ 取り直しの小窓がパスワードの欄を出し、
//   パスキーで確かめるボタンが出ず先へ進めなかった。運営のセッションでは顧客の口 getMySecurity が 403 FORBIDDEN（入口の柵・K-1001）で、
//   画面がその「読めない」を黙ってパスワード扱いにしていた。前の試験は getMySecurity を 200 has_password:false の作り物で差し替えていたので拾えなかった。
//   ここでは本物と同じ 403 を返し、200 で反対の形を返しても運営は読まないことを見る。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1317.md の表と 1 対 1
import { expect, test, type Page, type Route } from "@playwright/test";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { count, mockTeam, TEAM_A, type TeamMock } from "./ops-team-mock";

const ME = TEAM_A[0]!;
const MODAL = "[role='dialog'], [role='alertdialog']";
const dialog = (page: Page, title: string) =>
  page.locator(MODAL).filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const btn = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const E_AUTH_021 = "本人か確かめられませんでした。もう一度確かめてください";

/** /api/v1/me/security の答えを差し替え、読んだ回数を数える（mockTeam の後に足すので、こちらが先に効く） */
async function security(page: Page, answer: { status: number; body: unknown }): Promise<() => number> {
  let reads = 0;
  await page.route(/\/api\/v1\/me\/security$/, async (route: Route) => {
    reads += 1;
    await route.fulfill({ status: answer.status, contentType: "application/json", body: JSON.stringify(answer.body) });
  });
  return () => reads;
}

async function open(page: Page, baseURL: string | undefined): Promise<TeamMock> {
  const ops = await mockOps(page);
  ops.on.shell = () => ({
    status: 200,
    body: { data: shellOf({ operator: { member_id: ME.member_id, caps: [...ME.caps] } }) },
  });
  const m = await mockTeam(page);
  await signInOps(page, local(baseURL), "/ops/team", 1440);
  return m;
}

/** 足す小窓を書いて送る（1 回目の口は 403 STEP_UP_REQUIRED） */
async function addNeedsStepUp(page: Page, m: TeamMock): Promise<void> {
  let n = 0;
  const base = m.on.add;
  m.on.add = (req) => (++n === 1 ? { status: 403, body: { error: "forbidden", code: "STEP_UP_REQUIRED" } } : base(req));
  await btn(page, "運営の人を足す").click();
  const d = dialog(page, "運営の人を足す");
  await d.getByLabel("メールアドレス", { exact: true }).fill("kato@kaname.example");
  await d.getByLabel("お金", { exact: true }).check();
  await d.getByRole("button", { name: "招待を送る", exact: true }).click();
}

test.describe("K-1317 運営の人の本人確認の取り直しはいつもパスキー", () => {
  test("K1317-UI-001 本物と同じ答え（getMySecurity は 403 FORBIDDEN）：足す → 「本人か確かめます」にパスワードの欄が無く［パスキーで確かめる］→ stepUp 1 回 → 同じ体で足し直し → 「… に招待を送りました」・getMySecurity は 0 回", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    const reads = await security(page, { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } });
    await addNeedsStepUp(page, m);
    const s = dialog(page, "本人か確かめます");
    await expect(s.getByRole("button", { name: "パスキーで確かめる", exact: true })).toBeVisible();
    await expect(s.getByLabel("パスワード", { exact: true })).toHaveCount(0);
    await expect(s.getByRole("button", { name: "確かめる", exact: true })).toHaveCount(0);
    await s.getByRole("button", { name: "パスキーで確かめる", exact: true }).click();
    await expect(page.getByRole("status")).toContainText("kato@kaname.example に招待を送りました");
    await expect
      .poll(() => m.bodies.add)
      .toEqual([
        { email: "kato@kaname.example", caps: ["inquiry", "money"] },
        { email: "kato@kaname.example", caps: ["inquiry", "money"] },
      ]);
    await expect.poll(() => count(m, "POST /api/v1/auth/step-up")).toBe(1);
    expect(reads()).toBe(0);
  });

  test("K1317-UI-002 getMySecurity が 200 でパスワードと 2 段階の形を返しても、運営は読まずにパスキー（6 けたの枠も無い）・読んだ回数 0", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    const reads = await security(page, {
      status: 200,
      body: {
        data: { passkeys: [], has_password: true, two_factor: true, two_factor_required: false, mfa_pending: false },
      },
    });
    await addNeedsStepUp(page, m);
    const s = dialog(page, "本人か確かめます");
    await expect(s.getByRole("button", { name: "パスキーで確かめる", exact: true })).toBeVisible();
    await expect(s.getByLabel("パスワード", { exact: true })).toHaveCount(0);
    await expect(s.getByText("認証アプリの 6 けた", { exact: true })).toHaveCount(0);
    expect(reads()).toBe(0);
  });

  test("K1317-UI-003 取り直しが通らない（stepUp が 401 STEP_UP_FAILED）：小窓は開いたまま E-AUTH-021 の字の alert・パスワードの欄は出ない・足し直しは送らない", async ({
    page,
    baseURL,
  }) => {
    const m = await open(page, baseURL);
    await security(page, { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } });
    let ups = 0;
    await page.route(/\/api\/v1\/auth\/step-up$/, async (route: Route) => {
      ups += 1;
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ error: "unauthenticated", code: "STEP_UP_FAILED", message: E_AUTH_021 }),
      });
    });
    await addNeedsStepUp(page, m);
    const s = dialog(page, "本人か確かめます");
    await s.getByRole("button", { name: "パスキーで確かめる", exact: true }).click();
    await expect(s.getByRole("alert")).toHaveText(E_AUTH_021);
    await expect(s).toHaveCount(1);
    await expect(s.getByLabel("パスワード", { exact: true })).toHaveCount(0);
    await expect.poll(() => ups).toBe(1);
    await expect.poll(() => m.bodies.add).toHaveLength(1);
  });
});
