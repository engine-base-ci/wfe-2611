// K-1316「本人確認の確かめ方を決める所を 1 つにする」の画面の試験（実 Chrome）：自分で安全の設定を読んでいる画面は、
//   取り直しの小窓に今の形を渡し（known）、小窓を開いても getMySecurity を読み直さない（二重の口にしない）。
//   代表は安全の設定の画面 /mfa-setup（features/F1/security/security-screen.tsx）でパスキーを外す。ログインと外枠は本物（signupViaApi）。
//   口は網の手前で差し替える（f10-ops-kit.ts の後に、端末の一覧とパスキーを外す口を足す）。固定の待ちは使わない。
//   入っている端末の区画（sessions-area.tsx）の同じ確かめは K842-UI-019 が受ける。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。行 ID は 11_tickets/K-1316.md の表と 1 対 1
import { expect, test, type Page, type Route } from "@playwright/test";
import { PW, signupViaApi } from "../_lib/api";
import { WS_NAME, openAt, stepDlg } from "./f10-kit";
import { err, mockOps, ok } from "./f10-ops-kit";

const PATH = "/mfa-setup";
const SEC = 'section[aria-labelledby="security-title"]';
const DIALOG = '[role="dialog"], [role="alertdialog"]';
const OCT30 = "2026-10-30T09:00:00.000Z";
const row = (page: Page, name: string) => page.locator(`${SEC} .k-set-row`, { hasText: name });

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});

test("K1316-UI-001 安全の設定の画面（known を渡す）：パスキーを外す → 403 STEP_UP_REQUIRED → 取り直しの小窓にパスワードの欄がすぐ出る・その時点で getMySecurity は頁を開いたときの 1 回のまま → パスワードで確かめると外す口をもう 1 回", async ({
  page,
}) => {
  const mk = await mockOps(page);
  mk.set("security", () =>
    ok({
      passkeys: [
        { id: "pk1", name: "MacBook Pro（Touch ID）", created_at: OCT30, last_used_at: OCT30, synced: false },
        { id: "pk2", name: "iPhone（Face ID）", created_at: OCT30, last_used_at: OCT30, synced: true },
      ],
      has_password: true,
      two_factor: false,
      backup_codes_left: null,
      two_factor_required: false,
      mfa_pending: false,
    }),
  );
  await page.route(/\/api\/v1\/me\/sessions/, async (route: Route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { sessions: [], events: [] } }),
    }),
  );
  const deletes: string[] = [];
  await page.route(/\/api\/v1\/me\/passkeys\/[^/]+$/, async (route: Route, req) => {
    if (req.method() !== "DELETE") return route.fallback();
    const id = new URL(req.url()).pathname.split("/").pop()!;
    deletes.push(id);
    const r = deletes.length === 1 ? err(403, "STEP_UP_REQUIRED") : ok({ id });
    await route.fulfill({ status: r.status, contentType: "application/json", body: JSON.stringify(r.body) });
  });
  await openAt(page, owner.token, PATH, 1440);
  await expect(row(page, "iPhone（Face ID）")).toBeVisible();
  await expect.poll(() => mk.count("security")).toBe(1);
  await row(page, "iPhone（Face ID）").getByRole("button", { name: "外す", exact: true }).click();
  await page.locator(DIALOG).getByRole("button", { name: "外す", exact: true }).click();
  await expect(stepDlg(page)).toContainText("パスキーを外す前に、本人か確かめます");
  await stepDlg(page).getByLabel("パスワード", { exact: true }).waitFor();
  await expect.poll(() => mk.count("security")).toBe(1);
  await expect(stepDlg(page)).not.toContainText("確かめ方を読んでいます");
  await stepDlg(page).getByLabel("パスワード", { exact: true }).fill(PW);
  await stepDlg(page).getByRole("button", { name: "確かめる", exact: true }).click();
  await expect(stepDlg(page)).toHaveCount(0);
  await expect.poll(() => deletes).toEqual(["pk2", "pk2"]);
  await expect.poll(() => mk.count("stepUp")).toBe(1);
});
