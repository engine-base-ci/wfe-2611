// K-1702「メンバーの 1 人の画面の作り直し（T-67）」の画面の試験（実 Chrome）。
//   正のモック：/dev/mock/f10 の md-edit・md-out・md-out-main・md-company（下絵 OK 2026-12-25）。ログイン・外枠・役は本物、メンバーの口だけを網の手前で差し替える（f10-kit.ts）。
//   前からの字・止める・外す・兼ねるは k819〜k822 が見る。ここは、所属をその場で直す・グループから外す・役割を変える・件数と一覧への道・写真を見る
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { expectDisabled } from "../_lib/hydrated";
import {
  F10_PAIRS,
  ID,
  MOCK_BASE,
  WS_NAME,
  detailBody,
  err,
  mockApi,
  ok,
  openAt,
  overflowX,
  passStepUp,
  toast,
  type Api,
} from "./f10-kit";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";

const PATH = `/members/${ID.suzuki}`;
const TOP = "0193c5a0-0000-7000-8000-00000000e000";
type G = { id: string; name: string; code: string | null; primary: boolean; role: string | null };
const g = (id: string, name: string, code: string | null, primary: boolean, role: string | null = "member"): G => ({
  id,
  name,
  code,
  primary,
  role,
});
const EG = g(ID.EG, "営業", "EG", true, "manager");
const JD = g(ID.JD, "受託開発", "JD", false);
const DUAL = { groups: [EG, JD] };
const member = (o: Record<string, unknown>) => ({ ...detailBody().data.member, ...o });

const card = (page: Page) => page.getByRole("region", { name: "所属しているグループ", exact: true });
const rows = (page: Page) => card(page).locator(".k-set-row");
const work = (page: Page) => page.getByRole("region", { name: "担当しているチケット", exact: true });
const btn = (at: Page | Locator, name: string) => at.getByRole("button", { name, exact: true });
const form = (page: Page, group: string) => page.getByRole("group", { name: `${group}の所属を編集`, exact: true });
const roleSel = (page: Page, of: string) => page.getByRole("combobox", { name: `鈴木 一郎の${of}`, exact: true });
async function pick(page: Page, sel: Locator, label: string): Promise<void> {
  await sel.click();
  await page.getByRole("option", { name: label, exact: true }).click();
}
/** 書いた後の答え：変える口の答えと、開き直したときの詳細の両方を新しい所属にする */
function saved(mk: Api, op: "groups" | "role", groups: G[], role = "member"): void {
  mk.set(op, (c) => {
    mk.set("getMember", () => ({ status: 200, body: detailBody({ groups, member: member({ role }) }) }));
    return ok({ member_id: c.id, company_role: role, groups });
  });
}

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});
async function openDetail(page: Page, detail: Record<string, unknown> = {}, width = 1440): Promise<Api> {
  const mk = await mockApi(page, { detail });
  await openAt(page, owner.token, PATH, width);
  await expect(page.getByRole("heading", { level: 1, name: "鈴木 一郎", exact: true })).toBeVisible();
  return mk;
}

const STATES: Record<string, { detail: Record<string, unknown>; drive: (page: Page) => Promise<void> }> = {
  "md-edit": {
    detail: { groups: [{ ...EG, role: "member" }, JD] },
    drive: async (page) => {
      await btn(page, "受託開発の所属を編集").click();
      await expect(form(page, "受託開発").getByRole("combobox", { name: "グループ", exact: true })).toBeEnabled();
    },
  },
  "md-out": {
    detail: { groups: [{ ...EG, role: "member" }, JD] },
    drive: async (page) => btn(page, "受託開発の所属を外す").click(),
  },
  "md-out-main": {
    detail: { groups: [{ ...EG, role: "member" }, JD] },
    drive: async (page) => btn(page, "営業の所属を外す").click(),
  },
  "md-company": {
    detail: {
      member: member({ company_scope_id: TOP }),
      groups: [g(TOP, "会社", null, true, "viewer")],
      assigned: { tickets: 3, overdue: 1, stuck: 0, handing: 1, hidden: 2 },
    },
    drive: async () => {},
  },
};
for (const [id, st] of Object.entries(STATES)) {
  for (const w of MATCH_WIDTHS) {
    test(`K1702-UI-001 ${id} 幅 ${w}：区画・行・編集の欄・小窓の字と位置と大きさがモックと同じ`, async ({
      browser,
    }) => {
      const { bad, rows: read } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await openDetail(page, st.detail, w);
          await st.drive(page);
        },
        { pairs: F10_PAIRS, base: MOCK_BASE, blur: true },
      );
      expect(read.length, "比べた役が 1 つも無い").toBeGreaterThan(1);
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

test("K1702-UI-002 主でないグループを外す：確かめの小窓 → 体は { remove_scope_ids: [受託開発] } だけ → 行が消えて知らせ。開き直しても外れたまま。やめると口 0 回", async ({
  page,
}) => {
  const mk = await openDetail(page, DUAL);
  saved(mk, "groups", [EG]);
  const dlg = page.getByRole("alertdialog", { name: "鈴木 一郎 さんを 受託開発 から外しますか", exact: true });
  await btn(page, "受託開発の所属を外す").click();
  await btn(dlg, "やめる").click();
  await expect(dlg).toHaveCount(0);
  expect(mk.count("groups")).toBe(0);
  await btn(page, "受託開発の所属を外す").click();
  await btn(dlg, "本人確認して外す").click();
  await expect(toast(page)).toContainText("鈴木 一郎 を 受託開発 から外しました");
  await expect.poll(() => mk.of("groups").map((c) => c.body)).toEqual([{ remove_scope_ids: [ID.JD] }]);
  await expect(rows(page)).toHaveCount(2);
  await page.reload();
  await expect(rows(page)).toHaveCount(2);
  await expect(card(page)).not.toContainText("受託開発");
});

test("K1702-UI-003 主のグループを外す：次の主を選ぶ小窓 → 体は { primary_scope_id: 次の主 } だけ。本人確認を求められたら確かめた後に同じ体で 1 回だけやり直す。断られたら小窓の赤い箱が出て閉じない", async ({
  page,
}) => {
  const KR = g(ID.KR, "経理", "KR", false);
  const mk = await openDetail(page, { groups: [EG, JD, KR] });
  saved(mk, "groups", [{ ...KR, primary: true }, JD]);
  mk.queue("groups", err(503, "E-PAGE-003"), err(403, "STEP_UP_REQUIRED"));
  const dlg = page.getByRole("dialog", { name: "営業 から外す", exact: true });
  await btn(page, "営業の所属を外す").click();
  await pick(page, dlg.getByRole("combobox", { name: "次の主のグループ", exact: true }), "経理");
  await btn(dlg, "本人確認して外す").click();
  await expect(dlg.getByRole("alert")).toBeVisible();
  await btn(dlg, "本人確認して外す").click();
  await passStepUp(page);
  await expect(toast(page)).toContainText("鈴木 一郎 を 営業 から外しました");
  const body = { primary_scope_id: ID.KR };
  await expect.poll(() => mk.of("groups").map((c) => c.body)).toEqual([body, body, body]);
  await expect(rows(page).nth(1)).toContainText("経理");
  await expect(rows(page).nth(1)).toContainText("主のグループ");
});

test("K1702-UI-004 所属が 1 つだけの人は外せない（押せない形と訳・押しても小窓も口も出ない）", async ({ page }) => {
  const mk = await openDetail(page);
  const out = btn(page, "営業の所属を外す");
  await expect(out).toHaveAttribute("aria-disabled", "true");
  await expect(out).toHaveAttribute("title", "所属が 1 つだけなので外せません。先にほかのグループを足してください");
  await out.click({ force: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(mk.count("groups")).toBe(0);
});

test("K1702-UI-005 主でないグループの編集で送る体：主にするだけ → 前の主を残す／別のグループに替える → 足す・外す・今の役割／両方 → 主と前の主と外すと役割。主のグループの編集には「主のグループにする」が無い", async ({
  page,
}) => {
  const viewer = { ...JD, role: "viewer" };
  const mk = await openDetail(page, { groups: [EG, viewer] });
  mk.set("groups", (c) => ok({ member_id: c.id, company_role: "member", groups: [EG, viewer] }));
  await btn(page, "営業の所属を編集").click();
  await expect(form(page, "営業").getByRole("checkbox")).toHaveCount(0);
  await btn(page, "営業の所属を編集").click();
  const f = form(page, "受託開発");
  const group = f.getByRole("combobox", { name: "グループ", exact: true });
  const main = f.getByRole("checkbox", { name: /主のグループにする/ });
  const cases: { to?: string; main?: boolean; body: Record<string, unknown> }[] = [
    { main: true, body: { primary_scope_id: ID.JD, add_scope_ids: [ID.EG] } },
    { to: "経理", body: { add_scope_ids: [ID.KR], remove_scope_ids: [ID.JD], role_key: "viewer" } },
    {
      to: "経理",
      main: true,
      body: { primary_scope_id: ID.KR, add_scope_ids: [ID.EG], remove_scope_ids: [ID.JD], role_key: "viewer" },
    },
  ];
  for (const [i, c] of cases.entries()) {
    await btn(page, "受託開発の所属を編集").click();
    await expectDisabled(btn(f, "本人確認して保存する"));
    if (c.to) await pick(page, group, c.to);
    if (c.main) await main.check();
    await btn(f, "本人確認して保存する").click();
    await expect(f).toHaveCount(0);
    await expect.poll(() => mk.count("groups")).toBe(i + 1);
    await expect.poll(() => mk.last("groups")?.body).toEqual(c.body);
  }
});

test("K1702-UI-006 グループの役割を変える：体は { role_key, scope_id }・知らせが出て、開き直しても新しい役割のまま。本人確認をはさんでも同じ体で 1 回だけやり直す", async ({
  page,
}) => {
  const mk = await openDetail(page, DUAL);
  saved(mk, "role", [EG, { ...JD, role: "viewer" }]);
  mk.queue("role", err(403, "STEP_UP_REQUIRED"));
  await pick(page, roleSel(page, "受託開発での役割"), "閲覧のみ");
  await passStepUp(page);
  await expect(toast(page)).toContainText("鈴木 一郎の役割を 閲覧のみ にしました");
  const body = { role_key: "viewer", scope_id: ID.JD };
  await expect.poll(() => mk.of("role").map((c) => c.body)).toEqual([body, body]);
  await expect(roleSel(page, "受託開発での役割")).toContainText("閲覧のみ");
  await page.reload();
  await expect(roleSel(page, "受託開発での役割")).toContainText("閲覧のみ");
  await expect(roleSel(page, "営業での役割")).toContainText("マネージャー");
});

test("K1702-UI-007 会社の役割：「グループごと」から管理者へ（体は { role_key: admin } だけ）→ グループの役割は鍵の印になる → 「グループごと」に戻すと主のグループの役割で下げる。最後の管理者は断られて赤い箱・役割は管理者のまま", async ({
  page,
}) => {
  const mk = await openDetail(page, DUAL);
  saved(mk, "role", [EG, JD], "admin");
  const company = roleSel(page, "会社全体の役割");
  await expect(company).toContainText("グループごと");
  await pick(page, company, "管理者");
  await expect(toast(page)).toContainText("鈴木 一郎の役割を 管理者 にしました");
  await expect.poll(() => mk.last("role")?.body).toEqual({ role_key: "admin" });
  await expect(company).toContainText("管理者");
  await expect(roleSel(page, "営業での役割")).toHaveCount(0);
  await expect(rows(page).nth(1).locator("[data-fixed]")).toContainText("管理者");
  mk.queue("role", err(409, "E-MEM-004"));
  await pick(page, company, "グループごと");
  await expect(page.locator(".k-callout")).toContainText("いまの管理者の最後の 1 人です");
  await expect(company).toContainText("管理者");
  saved(mk, "role", [EG, JD]);
  await pick(page, company, "グループごと");
  await expect.poll(() => mk.last("role")?.body).toEqual({ role_key: "manager", scope_id: ID.EG });
  await expect(company).toContainText("グループごと");
  await expect(page.locator(".k-callout")).toHaveCount(0);
});

test("K1702-UI-008 会社そのものに所属する人：会社の行は会社の名前（「会社」という内部の名前は出ない）で、役割は 4 つから・編集と外すがある。ほかの人の会社の行には編集も外すも無い", async ({
  page,
}) => {
  const mk = await openDetail(page, {
    member: member({ company_scope_id: TOP }),
    groups: [g(TOP, "会社", null, true, "viewer"), JD],
  });
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).first().locator(".k-set-name")).toHaveText(new RegExp(`^${WS_NAME}\\s*主のグループ$`));
  await expect(btn(page, `${WS_NAME}の所属を編集`)).toBeVisible();
  await expect(btn(page, `${WS_NAME}の所属を外す`)).toBeVisible();
  await roleSel(page, "会社全体の役割").click();
  await expect(page.getByRole("option")).toHaveText([/管理者$/, /マネージャー$/, /メンバー$/, /閲覧のみ$/]);
  await page.keyboard.press("Escape");
  mk.set("getMember", () => ({ status: 200, body: detailBody(DUAL) }));
  await page.reload();
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first().getByRole("button")).toHaveCount(0);
});

test("K1702-UI-009 件数と一覧への道：「鈴木さんのチケット一覧を見る」と「期限切れ」は、その人で絞った一覧へ。渡し中と担当の数は押せない。見えないグループの分の 1 行は、あるときだけ", async ({
  page,
}) => {
  const base = `/tickets?view=all&assignee_ids=${ID.suzuki}&done=false`;
  const mk = await openDetail(page, { assigned: { tickets: 6, overdue: 2, stuck: 0, handing: 1, hidden: 3 } });
  await expect(work(page)).toContainText("ほかに、あなたに見えないグループに 3 件");
  await expect(work(page).getByRole("link")).toHaveCount(2);
  const list = work(page).getByRole("link", { name: "鈴木さんのチケット一覧を見る", exact: true });
  const late = work(page).getByRole("link", { name: /期限切れ/ });
  await expect(list).toHaveAttribute("href", base);
  await expect(late).toHaveAttribute("href", `${base}&overdue=true`);
  mk.set("getMember", () => ({ status: 200, body: detailBody() }));
  await page.reload();
  await expect(work(page)).toContainText("担当");
  await expect(work(page)).not.toContainText("見えないグループ");
  await list.click();
  await expectArrived(page, (u) => u.pathname === "/tickets" && u.searchParams.get("assignee_ids") === ID.suzuki);
});

test("K1702-UI-010 頭の印：写真があれば写真・読めない写真なら名前の 1 字に戻る。グループの札は番号の頭", async ({
  page,
}) => {
  const PNG =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const mk = await openDetail(page, { ...DUAL, member: member({ photo_url: PNG }) });
  const face = page.locator(".k-f10n-face");
  await expect(face.locator("img")).toBeVisible();
  mk.set("getMember", () => ({
    status: 200,
    body: detailBody({ member: member({ photo_url: "data:image/png;base64,AAAA" }) }),
  }));
  await page.reload();
  await expect(face).toHaveText("鈴");
  await expect(face.locator("img")).toHaveCount(0);
  await expect(rows(page).nth(1).locator(".k-inv-code")).toHaveText("EG");
});

test("K1900-UI-012 頭のいちばん上に「メンバーの一覧へ戻る」があり、押すと /members へ移る（名前より上）", async ({
  page,
}) => {
  await openDetail(page, DUAL);
  const back = page.getByRole("link", { name: "メンバーの一覧へ戻る", exact: true });
  await expect(back).toBeVisible();
  const [b, h] = [
    (await back.boundingBox())!,
    (await page.getByRole("heading", { level: 1, name: "鈴木 一郎", exact: true }).boundingBox())!,
  ];
  expect(b.y + b.height).toBeLessThanOrEqual(h.y + 1);
  await back.click();
  await page.waitForURL(/\/members$/);
});

test("K1702-UI-011 幅 320・375・768・1024・1440：長い名前の人・グループ、編集の欄を開いた形でも、横のはみ出し 0", async ({
  page,
}) => {
  const long = "とても長い名前のグループを入れたときの折り返しの確かめ";
  for (const w of [320, 375, 768, 1024, 1440]) {
    await openDetail(
      page,
      {
        member: member({ email: "a-very-long-mail-address-for-overflow-check@engine-base.example", is_owner: true }),
        groups: [EG, { ...JD, name: long }],
        assigned: { tickets: 1234, overdue: 123, stuck: 0, handing: 12, hidden: 345 },
      },
      w,
    );
    await btn(page, `${long}の所属を編集`).click();
    await expect(form(page, long)).toBeVisible();
    expect(await overflowX(page), `幅 ${w}`).toBeLessThanOrEqual(0);
  }
});

/** 会社そのもののグループ（内部の名前は「会社」） */
const COMPANY = g(TOP, "会社", null, false);
const IN_COMPANY = member({ company_scope_id: TOP });

test("K1702-UI-012 編集の欄を開いたまま同じ行の役割を下げてから別のグループに替える：role_key は変えた後の役割。読み直しが終わるまでは保存できない", async ({
  page,
}) => {
  const mk = await openDetail(page, DUAL);
  saved(mk, "role", [EG, { ...JD, role: "viewer" }]);
  mk.set("groups", (c) => ok({ member_id: c.id, company_role: "member", groups: [EG] }));
  const f = form(page, "受託開発");
  await btn(page, "受託開発の所属を編集").click();
  await pick(page, f.getByRole("combobox", { name: "グループ", exact: true }), "経理");
  const release = mk.hold("getMember");
  await pick(page, roleSel(page, "受託開発での役割"), "閲覧のみ");
  await expect(toast(page)).toContainText("鈴木 一郎の役割を 閲覧のみ にしました");
  await expectDisabled(btn(f, "本人確認して保存する"));
  expect(mk.count("groups")).toBe(0);
  release();
  await expect(roleSel(page, "受託開発での役割")).toContainText("閲覧のみ");
  await btn(f, "本人確認して保存する").click();
  await expect
    .poll(() => mk.last("groups")?.body)
    .toEqual({ add_scope_ids: [ID.KR], remove_scope_ids: [ID.JD], role_key: "viewer" });
});

test("K1702-UI-013 外す小窓の「見える範囲」：会社の所属が残る人は「引き続き見られます」（主でない・主の両方）、会社の所属を外すときは残るグループの分だけ見られる", async ({
  page,
}) => {
  const mk = await openDetail(page, { member: IN_COMPANY, groups: [EG, COMPANY, JD] });
  const plain = page.getByRole("alertdialog");
  await btn(page, "受託開発の所属を外す").click();
  await expect(plain).toContainText("受託開発のチケットは、会社全体の所属で引き続き見られます");
  await expect(plain).not.toContainText("見えなくな");
  await btn(plain, "やめる").click();
  await btn(page, `${WS_NAME}の所属を外す`).click();
  await expect(plain).toContainText("会社全体のチケットは見えなくなり、残るグループのチケットだけ見られます");
  await btn(plain, "やめる").click();
  const main = page.getByRole("dialog", { name: "営業 から外す", exact: true });
  await btn(page, "営業の所属を外す").click();
  await expect(main).toContainText("営業のチケットは、会社全体の所属で引き続き見られます");
  await expect(main).not.toContainText("見えなくな");
  expect(mk.count("groups")).toBe(0);
});

test("K1702-UI-014 会社そのもののグループは、所属していない人の編集の選び肢と知らせ・兼ねる小窓の並びと選び肢でも会社の名前で出る（内部の名前「会社」は出ない）", async ({
  page,
}) => {
  const mk = await openDetail(page, { ...DUAL, member: IN_COMPANY });
  mk.w.groups.push({ id: TOP, code: "", name: "会社", members: [] });
  mk.set("groups", (c) => ok({ member_id: c.id, company_role: "member", groups: [EG, COMPANY] }));
  const names = () => page.getByRole("option").allInnerTexts();
  await btn(page, "＋ 兼ねるグループを足す").click();
  const also = page.getByRole("dialog", { name: "兼ねるグループを足す・外す", exact: true });
  await also.getByRole("combobox", { name: "足すグループ", exact: true }).click();
  await expect(page.getByRole("option", { name: WS_NAME, exact: true })).toBeVisible();
  expect((await names()).map((x) => x.trim())).not.toContain("会社");
  await page.keyboard.press("Escape");
  await btn(also, "やめる").click();
  const f = form(page, "受託開発");
  await btn(page, "受託開発の所属を編集").click();
  await pick(page, f.getByRole("combobox", { name: "グループ", exact: true }), WS_NAME);
  await btn(f, "本人確認して保存する").click();
  await expect(toast(page)).toContainText(`鈴木 一郎 を ${WS_NAME} に移しました`);
  await btn(page, "＋ 兼ねるグループを足す").click();
  await expect(btn(also, `${WS_NAME}を外す`)).toBeVisible();
  await expect(btn(also, "会社を外す")).toHaveCount(0);
});
