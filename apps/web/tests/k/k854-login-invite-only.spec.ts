// K-854「招待だけのログインの後の行き先」の試験（実 Chrome・本物の口と DB）。的：/login（LoginForm・K-316 の部品）。
//   口のログインの答えの invite_only（K-852）が真のとき：next が招待の画面（/invite/<token>）ならそこへ移る（印を持って・招待の画面が「今のアカウントで参加する」を出す）。
//   next が無い・招待の画面でないときは、印を捨ててログインの画面に「ログインできません」の形で「招待のメールのリンクから開いて、参加してください」（仮）を出す（D-154.82）。
//   外した印は K-849 の app.member_erase と同じ形を DB に直に置く（外す口の通しは K-845 の中間テスト）。招待の行は DB に直に入れる（K-336 の試験と同じ道）。
//   口の答えは作らない（page.route は本人の Bridge の口 38617 を閉じるのと、届く頭 x-forwarded-for を足すだけ）。固定の待ちは置かない。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { PW, admin, enableTotpViaApi, sha256, signupViaApi, totp } from "../_lib/api";
import { ownIp } from "../_lib/newcomer";

type Owner = Awaited<ReturnType<typeof signupViaApi>>;

const MSG = {
  title: "ログインできません",
  inviteOnly: "招待のメールのリンクから開いて、参加してください", // 仮（下絵に字が無い・D-154.82）
} as const;

async function guard(page: Page): Promise<void> {
  await page.route(/127\.0\.0\.1:38617/, (route) => route.fulfill({ status: 404, body: "" }));
  await ownIp(page.context(), 54);
}
/** その会社しか持たない人を外す（K-849 の外した印と同じ形） */
async function removed(u: Owner): Promise<void> {
  await admin("update members set deleted_at = now() where id = $1", [u.memberId]);
  await admin("update tenant_memberships set status = 'left' where member_id = $1", [u.memberId]);
  await admin(
    "update scope_memberships set deleted_at = (select deleted_at from members where id = $1) where member_id = $1 and deleted_at is null",
    [u.memberId],
  );
  await admin("update sessions set revoked_at = now() where member_id = $1 and revoked_at is null", [u.memberId]);
}
async function invite(host: Owner, email: string): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  await admin(
    `insert into invitations (tenant_id, email, scope_id, role_id, token_hash, expires_at, created_by)
     values ($1, $2, $3, 'member', $4, now() + interval '7 days', $5)`,
    [host.tenantId, email, host.scopeId, sha256(token), host.memberId],
  );
  return token;
}
async function fillLogin(page: Page, email: string): Promise<void> {
  await page.getByLabel("メールアドレス", { exact: true }).fill(email);
  await page.getByLabel("パスワード", { exact: true }).fill(PW);
  await page.getByRole("button", { name: "次へ", exact: true }).click();
}
const tokenOf = (page: Page) => page.evaluate(() => window.localStorage.getItem("kaname.token"));
const authSessions = async (u: Owner) =>
  (await admin<{ n: number }>('select count(*)::int as n from kaname_auth.session where "userId" = $1', [u.userId]))[0]!
    .n;

let host: Owner;
test.beforeAll(async () => {
  host = await signupViaApi("株式会社招き直す側");
});

test("K854-UI-001 招待だけのログイン × next が招待の画面：パスワードで入ると /invite/<token> に移り、印を持ち、招待の画面が「今のアカウントで参加する」を出す", async ({
  page,
}) => {
  await guard(page);
  const me = await signupViaApi("株式会社外された側");
  await removed(me);
  const t = await invite(host, me.email);
  await page.goto(`/login?next=${encodeURIComponent(`/invite/${t}`)}`);
  await fillLogin(page, me.email);
  await page.waitForURL((u) => u.pathname === `/invite/${t}`);
  expect(await tokenOf(page), "招待の画面へは印を持って移る").toBeTruthy();
  await expect(page.getByRole("button", { name: "今のアカウントで参加する", exact: true })).toBeVisible();
});

test("K854-UI-002 招待だけのログイン × next が無い：ログインの画面のまま「ログインできません」と「招待のメールのリンクから開いて、参加してください」。印を持たず、部品のセッションも閉じる（ログアウトの口 1 回）", async ({
  page,
}) => {
  await guard(page);
  const me = await signupViaApi("株式会社外された側二");
  await removed(me);
  await invite(host, me.email);
  const before = await authSessions(me);
  const outs: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname === "/api/v1/auth/sign-out") outs.push(r.url());
  });
  await page.goto("/login");
  await fillLogin(page, me.email);
  const box = page.locator('[data-auth="blocked"]');
  await expect(box.getByRole("heading", { level: 1, name: MSG.title, exact: true })).toBeVisible();
  await expect(box).toContainText(MSG.inviteOnly);
  expect(new URL(page.url()).pathname).toBe("/login");
  expect(await tokenOf(page), "印を持たない").toBeFalsy();
  await expect.poll(() => authSessions(me), "入れた部品のセッションは閉じる").toBe(before);
  expect(outs, "ログアウトの口を 1 回").toHaveLength(1);
});

test("K854-UI-003 招待だけのログイン × next が招待の画面でない（/tickets）：K854-UI-002 と同じ文で止まり、/tickets へ移らない", async ({
  page,
}) => {
  await guard(page);
  const me = await signupViaApi("株式会社外された側三");
  await removed(me);
  await invite(host, me.email);
  await page.goto(`/login?next=${encodeURIComponent("/tickets")}`);
  await fillLogin(page, me.email);
  await expect(page.locator('[data-auth="blocked"]')).toContainText(MSG.inviteOnly);
  expect(new URL(page.url()).pathname).toBe("/login");
  expect(await tokenOf(page)).toBeFalsy();
});

test("K854-UI-004 2 段階を付けた人：6 けたの段の答えが invite_only なら、next が招待の画面ならそこへ、無ければ K854-UI-002 と同じ文で止まる", async ({
  page,
}) => {
  await guard(page);
  const me = await signupViaApi("株式会社外された側四");
  const tf = await enableTotpViaApi(me.token);
  await removed(me);
  const t = await invite(host, me.email);
  const digit1 = page.getByRole("textbox", { name: "確認のコード 1 けた目", exact: true });
  const code = async (at = Date.now()) => {
    await expect(digit1).toBeVisible();
    await digit1.focus();
    await page.keyboard.type(totp(tf.secret, at)); // 6 つそろうと自動で進む（K-316）
  };
  await page.goto(`/login?next=${encodeURIComponent(`/invite/${t}`)}`);
  await fillLogin(page, me.email);
  await code();
  await page.waitForURL((u) => u.pathname === `/invite/${t}`);
  await expect(page.getByRole("button", { name: "今のアカウントで参加する", exact: true })).toBeVisible();
  // 同じ人が next 無しで入り直す（30 秒の窓をまたいで同じ 6 けたを使わない・次の窓の値）
  await page.evaluate(() => window.localStorage.removeItem("kaname.token"));
  await page.goto("/login");
  await fillLogin(page, me.email);
  await code(Date.now() + 30_000);
  await expect(page.locator('[data-auth="blocked"]')).toContainText(MSG.inviteOnly);
  expect(await tokenOf(page)).toBeFalsy();
});

test("K854-UI-005 会社の人がいるふつうの人（invite_only 偽）：今までどおり next の道へ移る（行き先の判定を変えない）", async ({
  page,
}) => {
  await guard(page);
  const me = await signupViaApi("株式会社ふつう");
  await page.goto(`/login?next=${encodeURIComponent("/tickets")}`);
  await fillLogin(page, me.email);
  await expect.poll(() => tokenOf(page), "印を持つ").toBeTruthy();
  await expect(page.locator('[data-auth="blocked"]')).toHaveCount(0);
});
