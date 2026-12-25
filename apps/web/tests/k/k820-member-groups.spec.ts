// K-820「メンバーの 1 人の画面のグループを移す・兼ねるグループを足す外す を口につなぐ」の画面の試験（実 Chrome）。
//   K-1702（T-67・下絵 OK 2026-12-25）で、「グループを移す」の小窓は所属の行のその場の編集に替わった。見ること（送る体・取り直し・失敗・二度押し・自分・やめる）は変えず、入口と字だけを替えた。
//   正のモック：/dev/mock/f10 の md-also（本番と同じ部品 features/F10/member/dialogs-group.tsx・代表 OK 2026-11-22）。人ごとの「できること」は作らない（D-154.10）。
//   ログイン・外枠・役は本物。メンバーの 1 人（getMember・K-810）・グループの一覧（getWorkspaceMembers）・移す・兼ねる（updateMemberGroups・K-812）・
//   本人確認の取り直し（getMySecurity・stepUp）だけを網の手前で差し替える（f10-kit.ts）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signupViaApi } from "../_lib/api";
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
  stepDlg,
  toast,
  type Api,
} from "./f10-kit";
import { MATCH_WIDTHS, matchMock } from "./stage2-match";
import { expectDisabled } from "../_lib/hydrated";
import { expectArrived } from "../_lib/arrive";
// ▾ は部品 components/k の Select（Base UI）。素の <select> は無いので、▾ を押して開いた portal の role=option を押す・数える
async function pick(page: Page, sel: Locator, label: string): Promise<void> {
  await sel.click();
  await page.getByRole("option", { name: label, exact: true }).click();
}

const PATH = `/members/${ID.suzuki}`;
const g = (id: string, name: string, code: string, primary: boolean, role = "member") => ({
  id,
  name,
  code,
  primary,
  role,
});
/** 主のグループ（営業）の行のその場の編集（K-1702） */
const editForm = (page: Page) => page.getByRole("group", { name: "営業の所属を編集", exact: true });
const groupSel = (page: Page) => editForm(page).getByRole("combobox", { name: "グループ", exact: true });
const saveBtn = (page: Page) => editForm(page).getByRole("button", { name: "本人確認して保存する", exact: true });
const alsoDlg = (page: Page) => page.getByRole("dialog", { name: "兼ねるグループを足す・外す", exact: true });
const editBtn = (page: Page) => page.getByRole("button", { name: "営業の所属を編集", exact: true });
const alsoBtn = (page: Page) => page.getByRole("button", { name: "＋ 兼ねるグループを足す", exact: true });
const groupsCard = (page: Page) => page.getByRole("region", { name: "所属しているグループ", exact: true });
const changed = (mk: Api, groups: ReturnType<typeof g>[]) =>
  mk.set("groups", (c) => ok({ member_id: c.id, company_role: "member", groups }, 200));

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeAll(async () => {
  owner = await signupViaApi(WS_NAME);
});
async function openDetail(
  page: Page,
  o: { detail?: Record<string, unknown>; path?: string; width?: number } = {},
): Promise<Api> {
  const mk = await mockApi(page, o.detail ? { detail: o.detail } : {});
  await openAt(page, owner.token, o.path ?? PATH, o.width ?? 1440);
  await expect(page.getByRole("heading", { level: 1, name: "鈴木 一郎", exact: true })).toBeVisible();
  return mk;
}

// ---------------------------------------------------------------- モックと本番の突き合わせ
const STATES: Record<string, { detail?: Record<string, unknown>; drive: (page: Page) => Promise<void> }> = {
  "md-also": {
    detail: { groups: [g(ID.EG, "営業", "EG", true), g(ID.JD, "受託開発", "JD", false)] },
    drive: async (page) => {
      await alsoBtn(page).click();
      await pick(page, alsoDlg(page).getByRole("combobox", { name: "足すグループ", exact: true }), "経理");
    },
  },
};
for (const [id, st] of Object.entries(STATES)) {
  for (const w of MATCH_WIDTHS) {
    test(`K820-UI-001 ${id} 幅 ${w}：小窓の題・副題・欄・兼ねているグループの行・足のボタンの字と位置と大きさがモックと同じ`, async ({
      browser,
    }) => {
      const { bad, rows } = await matchMock(
        browser,
        id,
        w,
        async (page) => {
          await openDetail(page, { ...(st.detail ? { detail: st.detail } : {}), width: w });
          await st.drive(page);
        },
        // 頭の「一時的に止める」「ワークスペースから外す」は、小窓の登録（K-821・K-822）が無い間は本番で押せない形
        //   （aria-disabled・不透明度 0.55）、下絵は押せる形なので、頭のボタンの濃さと色は比べない（数・大きさ・字は比べる）
        { pairs: F10_PAIRS, base: MOCK_BASE, blur: true, skip: ["acts:opacity", "acts:color"] },
      );
      expect(new Set(rows.map((r) => r.part)), "小窓の役で比べた").toContain("dialog");
      expect(bad, bad.join("\n")).toEqual([]);
    });
  }
}

// ---------------------------------------------------------------- 開く
test("K820-UI-002 入口：営業の行の「編集」で行の下に編集の欄・「＋ 兼ねるグループを足す」で小窓／直に ?do=also で開く（開いたら URL から do が消え、読み直しても開き直さない）。無くなった ?do=move は何も開かず URL から消える。開くとき、グループの一覧を getWorkspaceMembers で 1 回読む", async ({
  page,
}) => {
  const mk = await openDetail(page);
  await editBtn(page).click();
  await expect(editForm(page)).toBeVisible();
  await expect(editBtn(page)).toHaveAttribute("aria-expanded", "true");
  await expect.poll(() => mk.count("members")).toBe(1);
  await editBtn(page).click();
  await expect(editForm(page)).toHaveCount(0);
  await alsoBtn(page).click();
  await expect(alsoDlg(page)).toBeVisible();
  await page.keyboard.press("Escape");
  // 直に ?do= で開く：開く → URL から do が消える → 消えた後も開いたまま、の順に待つ（消す動きと競って見えた一瞬だけで通さない・K-1375）
  await page.goto(`${PATH}?do=also`);
  await expect(alsoDlg(page)).toBeVisible();
  await expectArrived(page, new RegExp(`${PATH}$`));
  await expect(alsoDlg(page)).toBeVisible();
  // 読み直しても開き直さない：読み直した頁が 1 人の口に答えを受け、中身を描いた後に数える（描く前の 0 で通さない・次の goto と競らせない）
  const read = mk.count("getMember");
  await page.reload();
  await expect.poll(() => mk.count("getMember")).toBeGreaterThan(read);
  await expect(page.locator("h1", { hasText: "鈴木 一郎" })).toBeVisible();
  await expect(groupsCard(page)).toBeVisible();
  await expect(alsoDlg(page)).toHaveCount(0);
  await page.goto(`${PATH}?do=move`);
  await expectArrived(page, new RegExp(`${PATH}$`));
  await expect(groupsCard(page)).toBeVisible();
  await expect(editForm(page)).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("K820-UI-003 移す先の選び：いまのグループ（営業）が選ばれていて、入っていない受託開発・経理が並ぶ。選び直すまで保存は押せない。グループが 1 つしか無い会社は営業だけで、保存は押せないまま", async ({
  page,
}) => {
  const mk = await openDetail(page);
  await editBtn(page).click();
  await expect(groupSel(page)).toContainText("営業");
  await expectDisabled(saveBtn(page));
  await groupSel(page).click();
  await expect(page.getByRole("option")).toHaveText([/営業$/, /受託開発$/, /経理$/]);
  await page.keyboard.press("Escape");
  mk.w.groups = [mk.w.groups[0]!];
  await page.reload();
  await editBtn(page).click();
  await expect.poll(() => mk.count("members")).toBe(2);
  await groupSel(page).click();
  await expect(page.getByRole("option")).toHaveText([/営業$/]);
  await page.keyboard.press("Escape");
  await expectDisabled(saveBtn(page));
});

// ---------------------------------------------------------------- 移す
test("K820-UI-004 移す：受託開発を選んで「本人確認して保存する」→ updateMemberGroups の体は { primary_scope_id: 受託開発, role_key: 今の役割 }（add・remove は送らない）・編集の欄が閉じ・所属しているグループの区画が答えの groups で差し替わり「受託開発」が主・知らせ「鈴木 一郎 を 受託開発 に移しました」・メンバーの並びの読み直しの印を付ける", async ({
  page,
}) => {
  const mk = await openDetail(page);
  changed(mk, [g(ID.JD, "受託開発", "JD", true)]);
  await editBtn(page).click();
  await pick(page, groupSel(page), "受託開発");
  await saveBtn(page).click();
  await expect(toast(page)).toContainText("鈴木 一郎 を 受託開発 に移しました");
  await expect(editForm(page)).toHaveCount(0);
  await expect.poll(() => mk.of("groups")).toHaveLength(1);
  await expect.poll(() => mk.last("groups")?.id).toBe(ID.suzuki);
  await expect.poll(() => mk.last("groups")?.body).toEqual({ primary_scope_id: ID.JD, role_key: "member" });
  await expect(groupsCard(page)).toContainText("受託開発");
  await expect(groupsCard(page)).not.toContainText("営業");
});

test("K820-UI-005 本人確認の取り直し：403 STEP_UP_REQUIRED で取り直しの小窓（「所属しているグループを変える前に、本人か確かめます」）→ パスワードで確かめると stepUp 1 回 → 同じ体でもう 1 回だけ updateMemberGroups。やめると何も送らず、編集の欄は選んだまま残る", async ({
  page,
}) => {
  const mk = await openDetail(page);
  changed(mk, [g(ID.JD, "受託開発", "JD", true)]);
  // 取り直しが要るのは 1 回目だけ（やめた後の押し直しは送らない・取り直した後の 1 回は通る。口は 2 回・PM の決め 2026-11-28）
  mk.queue("groups", err(403, "STEP_UP_REQUIRED"));
  await editBtn(page).click();
  await pick(page, groupSel(page), "受託開発");
  await saveBtn(page).click();
  await expect(stepDlg(page)).toContainText("所属しているグループを変える前に、本人か確かめます");
  // 取り直しの小窓は開いてから確かめ方を読む（K-1316：決める所は StepUp の中）。読み終わるのを待って数える
  await expect.poll(() => mk.count("security")).toBe(1);
  await stepDlg(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(groupSel(page)).toContainText("受託開発");
  await expect.poll(() => mk.count("stepUp")).toBe(0);
  await expect.poll(() => mk.count("groups")).toBe(1);
  await saveBtn(page).click();
  await passStepUp(page);
  await expect(toast(page)).toBeVisible();
  await expect.poll(() => mk.count("stepUp")).toBe(1);
  await expect
    .poll(() => mk.of("groups").map((c) => c.body))
    .toEqual([
      { primary_scope_id: ID.JD, role_key: "member" },
      { primary_scope_id: ID.JD, role_key: "member" },
    ]);
});

// ---------------------------------------------------------------- 兼ねる
test("K820-UI-006 兼ねる小窓：兼ねているグループの行（受託開発・「外す」）・足すグループの選び（営業は主・受託開発は兼ねているので出ない＝経理だけ）・変えていないとき足のボタンは押せない。兼ねていない人は「兼ねているグループはありません」", async ({
  page,
}) => {
  const mk = await openDetail(page, {
    detail: { groups: [g(ID.EG, "営業", "EG", true), g(ID.JD, "受託開発", "JD", false)] },
  });
  await alsoBtn(page).click();
  const d = alsoDlg(page);
  await expect(d.getByRole("button", { name: "受託開発を外す", exact: true })).toBeVisible();
  await d.getByRole("combobox", { name: "足すグループ", exact: true }).click();
  await expect(page.getByRole("option")).toHaveText([/経理$/]);
  await page.keyboard.press("Escape");
  await expectDisabled(d.getByRole("button", { name: "本人確認して保存する", exact: true }));
  await page.keyboard.press("Escape");
  mk.set("getMember", () => ({ status: 200, body: detailBody() }));
  await page.reload();
  await alsoBtn(page).click();
  await expect(alsoDlg(page)).toContainText("兼ねているグループはありません");
});

test("K820-UI-007 足す・外す：経理を足して保存 → 体は { add_scope_ids: [経理] }（role_key は送らない・メンバーで入る）／受託開発を外して保存 → { remove_scope_ids: [受託開発] }／足して外す → 1 つの体に 2 つ。答えで区画が差し替わり、小窓が閉じ、知らせ「鈴木 一郎 の兼ねるグループを直しました」", async ({
  page,
}) => {
  const mk = await openDetail(page, {
    detail: { groups: [g(ID.EG, "営業", "EG", true), g(ID.JD, "受託開発", "JD", false)] },
  });
  changed(mk, [g(ID.EG, "営業", "EG", true), g(ID.KR, "経理", "KR", false)]);
  await alsoBtn(page).click();
  let d = alsoDlg(page);
  await pick(page, d.getByRole("combobox", { name: "足すグループ", exact: true }), "経理");
  await d.getByRole("button", { name: "本人確認して保存する", exact: true }).click();
  await expect(toast(page)).toContainText("鈴木 一郎 の兼ねるグループを直しました");
  await expect.poll(() => mk.last("groups")?.body).toEqual({ add_scope_ids: [ID.KR] });
  await expect(groupsCard(page)).toContainText("経理");
  await alsoBtn(page).click();
  d = alsoDlg(page);
  await d.getByRole("button", { name: "経理を外す", exact: true }).click();
  await d.getByRole("button", { name: "本人確認して保存する", exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect.poll(() => mk.last("groups")?.body).toEqual({ remove_scope_ids: [ID.KR] });
  await alsoBtn(page).click();
  await pick(page, d.getByRole("combobox", { name: "足すグループ", exact: true }), "受託開発");
  await d.getByRole("button", { name: "本人確認して保存する", exact: true }).click();
  await expect.poll(() => mk.count("groups")).toBe(3);
});

test("K820-UI-008 兼務（D-154.15）：営業の主＋受託開発のマネージャーを兼ねる人に、経理（別の部署）を作業員として足しても、受託開発の行と主のグループは変わらず営業・受託開発・経理の行が並ぶ。1 人が 3 つのグループに入れる（上限なし）・この小窓に主を外す操作は出ない", async ({
  page,
}) => {
  const mk = await openDetail(page, {
    detail: { groups: [g(ID.EG, "営業", "EG", true), g(ID.JD, "受託開発", "JD", false, "manager")] },
  });
  changed(mk, [
    g(ID.EG, "営業", "EG", true),
    g(ID.JD, "受託開発", "JD", false, "manager"),
    g(ID.KR, "経理", "KR", false),
  ]);
  await alsoBtn(page).click();
  await expect(alsoDlg(page).getByRole("button", { name: "営業を外す", exact: true })).toHaveCount(0);
  await pick(page, alsoDlg(page).getByRole("combobox", { name: "足すグループ", exact: true }), "経理");
  await alsoDlg(page).getByRole("button", { name: "本人確認して保存する", exact: true }).click();
  await expect(groupsCard(page).locator(".k-set-row")).toContainText([WS_NAME, "営業", "受託開発", "経理"]);
  await expect(groupsCard(page).locator(".k-set-row").nth(1)).toContainText("主のグループ");
  await expect(groupsCard(page).locator(".k-set-row").nth(2)).toContainText("マネージャー");
});

// ---------------------------------------------------------------- 失敗・揺れ
test("K820-UI-009 もう居ない（404 E-MEM-002）：編集の欄を閉じて詳細の読み直し → 「見つかりません」の画面。グループが変わっている（404 E-MEM-006・409 E-MEM-007）：編集の欄の赤い箱・グループの一覧を読み直して選びが新しくなる・欄は閉じない", async ({
  page,
}) => {
  const mk = await openDetail(page);
  await editBtn(page).click();
  await pick(page, groupSel(page), "受託開発");
  mk.queue("groups", err(404, "E-MEM-006"), err(409, "E-MEM-007"));
  const go = saveBtn(page);
  await go.click();
  await expect(editForm(page).getByRole("alert")).toBeVisible();
  await go.click();
  await expect(editForm(page).getByRole("alert")).toBeVisible();
  await expect.poll(() => mk.count("members")).toBe(3);
  mk.queue("groups", err(404, "E-MEM-002"));
  mk.set("getMember", () => err(404, "E-MEM-002"));
  await go.click();
  await expect(editForm(page)).toHaveCount(0);
  await expect(page.getByText("PAGE-001", { exact: false })).toBeVisible();
});

test("K820-UI-010 503・権限が無い（403・権限を外された直後）・自分の変更（409 E-MEM-003）：編集の欄の赤い箱・中身は残る・押し直すと通る。区画は前のまま", async ({
  page,
}) => {
  const mk = await openDetail(page);
  mk.queue("groups", err(503, "E-PAGE-003"), err(403, "FORBIDDEN"), err(409, "E-MEM-003"));
  await editBtn(page).click();
  await pick(page, groupSel(page), "受託開発");
  const go = saveBtn(page);
  for (let i = 0; i < 3; i++) {
    await go.click();
    await expect(editForm(page).getByRole("alert")).toBeVisible();
  }
  await expect(groupSel(page)).toContainText("受託開発");
  await expect(groupsCard(page).locator(".k-set-row").nth(1)).toContainText("営業");
  changed(mk, [g(ID.JD, "受託開発", "JD", true)]);
  await go.click();
  await expect(toast(page)).toBeVisible();
  await expect.poll(() => mk.count("groups")).toBe(4);
});

test("K820-UI-011 二度押し：答えを待つ間、保存のボタンは押せない・口は 1 回", async ({ page }) => {
  const mk = await openDetail(page);
  changed(mk, [g(ID.JD, "受託開発", "JD", true)]);
  const release = mk.hold("groups");
  await editBtn(page).click();
  await pick(page, groupSel(page), "受託開発");
  const go = saveBtn(page);
  await go.click();
  await expectDisabled(go);
  await go.click({ force: true });
  release();
  await expect(editForm(page)).toHaveCount(0);
  await expect.poll(() => mk.count("groups")).toBe(1);
});

test("K820-UI-012 自分を開いたとき：行の「編集」と「＋ 兼ねるグループを足す」は aria-disabled（title「自分のグループは、自分では変えられません」）・押しても編集の欄も小窓も開かない・?do=also でも開かない・口 0 回", async ({
  page,
}) => {
  const mk = await mockApi(page, {
    detail: { member: { ...detailBody().data.member, id: ID.takamoto, name: "高本 聖斗", self: true } },
  });
  await openAt(page, owner.token, `/members/${ID.takamoto}?do=also`);
  await expect(page.getByRole("heading", { level: 1, name: "高本 聖斗", exact: true })).toBeVisible();
  await expect(alsoDlg(page)).toHaveCount(0);
  for (const b of [editBtn(page), alsoBtn(page)]) {
    await expect(b).toHaveAttribute("aria-disabled", "true");
    await expect(b).toHaveAttribute("title", "自分のグループは、自分では変えられません");
    await b.click({ force: true });
  }
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(editForm(page)).toHaveCount(0);
  expect(mk.count("groups")).toBe(0);
});

test("K820-UI-013 幅 320・375・768・1024・1440：編集の欄と兼ねる小窓を開いても横のはみ出し 0（数値）・足のボタンが画面の中に収まる", async ({
  page,
}) => {
  for (const w of [320, 375, 768, 1024, 1440]) {
    await openDetail(page, {
      width: w,
      detail: { groups: [g(ID.EG, "営業", "EG", true), g(ID.JD, "受託開発", "JD", false)] },
    });
    await editBtn(page).click();
    await expect(saveBtn(page)).toBeVisible();
    expect(await overflowX(page), `編集 幅 ${w}`).toBeLessThanOrEqual(0);
    await editBtn(page).click();
    await alsoBtn(page).click();
    expect(await overflowX(page), `兼ねる 幅 ${w}`).toBeLessThanOrEqual(0);
    const r = (await alsoDlg(page).getByRole("button", { name: "本人確認して保存する", exact: true }).boundingBox())!;
    expect(r.x + r.width, `幅 ${w}`).toBeLessThanOrEqual(w);
    await page.keyboard.press("Escape");
  }
});

test("K820-UI-014 やめる：口 0 回・焦点は開いたボタンに戻る・開き直すと選びは初めの値（書きかけが残らない）", async ({
  page,
}) => {
  const mk = await openDetail(page);
  await editBtn(page).click();
  await pick(page, groupSel(page), "経理");
  await editForm(page).getByRole("button", { name: "やめる", exact: true }).click();
  await expect(editForm(page)).toHaveCount(0);
  await expect(editBtn(page)).toBeFocused();
  await editBtn(page).click();
  await expect(groupSel(page)).toContainText("営業");
  await alsoBtn(page).click();
  await page.keyboard.press("Escape");
  await expect(alsoBtn(page)).toBeFocused();
  expect(mk.count("groups")).toBe(0);
});
