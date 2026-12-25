// K-1730「メンバーを招く・外す・止める・戻す・名前を変えた後、頁を読み直さなくても、検索条件の帯の担当者の候補が新しい」の画面の試験（実 Chrome）。
//   一覧で候補を 1 回読む → 画面の中のリンクで移って操作 → リンクで一覧に戻る。page.goto は初めの 1 回だけ（読み直すと覚えが消えて、直す前でも緑になる）。
//   口は網の手前で差し替える（一覧＝f7-list-mock.ts・メンバー＝f10-kit.ts・自分の設定＝f10-ops-kit.ts）。名前の口 listMembers は people の今の中身を返し、読んだ数を数える。
//   固定の待ちは使わない
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectArrived } from "../_lib/arrive";
import { kList } from "../_lib/kselect";
import { field } from "./band-kit";
import { ID, detailBody, err, mockApi, ok, toast, type Api } from "./f10-kit";
import { me, mockOps } from "./f10-ops-kit";
import { ME, mockMine } from "./f7-list-mock";
import { open, rowsOf } from "./list-mock";

const YAMADA = "0193c5a0-0000-7000-8000-00000000a001";
const GUEST_GROUP = "0193c5a0-0000-7000-8000-00000000f001";
const SELF = "高本 聖斗";
const SUZUKI = "鈴木 一郎";

interface Name {
  id: string;
  display_name: string;
  kind_id: "human";
  suspended_at: string | null;
}
const name = (id: string, display_name: string): Name => ({ id, display_name, kind_id: "human", suspended_at: null });
interface World {
  people: Name[];
  reads: number;
  api: Api;
}

const json = (data: unknown) => ({
  status: 200,
  contentType: "application/json",
  body: JSON.stringify({ data, meta: { limit: 200 } }),
});

/** 一覧を開き、担当者の候補を 1 回読ませた所まで進める */
async function start(page: Page): Promise<World> {
  await mockMine(page);
  await mockOps(page, { me: me({ member: { id: ME } }) });
  const api = await mockApi(page);
  api.set("scopes", () => ok([]));
  const w: World = { people: [name(ME, SELF), name(ID.suzuki, SUZUKI)], reads: 0, api };
  await page.route(/\/api\/v1\/members(\?|$)/, async (route) => {
    w.reads += 1;
    await route.fulfill(json(w.people));
  });
  await page.route(/\/api\/v1\/guest-groups(\?|$)/, (route) =>
    route.fulfill(
      json({
        groups: [
          {
            id: GUEST_GROUP,
            name: "セイコー株式会社（ゲスト）",
            request_scope: { id: ID.EG, name: "営業" },
            guests: w.people
              .filter((p) => p.id === YAMADA)
              .map((p) => ({ id: p.id, name: p.display_name, email: "yamada@seiko.example", suspended: false })),
            invitations: [],
          },
        ],
      }),
    ),
  );
  await open(page, "/tickets?view=all");
  await expect(rowsOf(page)).toHaveCount(3);
  return w;
}

const nav = (page: Page): Locator => page.getByRole("navigation", { name: "メニュー", exact: true });
async function toMembers(page: Page): Promise<void> {
  await nav(page)
    .getByRole("link", { name: /ワークスペースの管理/ })
    .click();
  await expectArrived(page, /\/members$/);
}
async function toSuzuki(page: Page): Promise<void> {
  await toMembers(page);
  await page.locator(".k-f10m-row").getByRole("link", { name: SUZUKI, exact: true }).click();
  await expectArrived(page, new RegExp(`/members/${ID.suzuki}$`));
}
async function backToList(page: Page): Promise<void> {
  await nav(page)
    .getByRole("link", { name: /^チケット/ })
    .click();
  await expectArrived(page, /\/tickets$/);
  await page
    .getByRole("navigation", { name: "チケットの見え方" })
    .getByRole("link", { name: "一覧", exact: true })
    .click();
  await expectArrived(page, (u) => u.searchParams.get("view") === "all");
  await expect(rowsOf(page)).toHaveCount(3);
}
/** 担当者の候補を開き、出る名前と出ない名前を確かめて閉じる */
async function expectPeople(page: Page, shown: string[], hidden: string[] = []): Promise<void> {
  await field(page, "担当者").click();
  await expect(kList(page)).toBeVisible();
  for (const n of shown) await expect(kList(page).getByRole("option", { name: new RegExp(n) }), n).toHaveCount(1);
  for (const n of hidden) await expect(kList(page).getByRole("option", { name: new RegExp(n) }), n).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(kList(page)).toBeHidden();
}

test("K1730-UI-001 外す：鈴木を外して一覧に戻ると、頁を読み直さなくても担当者の候補から鈴木が消える。名前の口は、メンバーの画面にいる間は呼ばず、一覧に戻って 1 回だけ読む", async ({
  page,
}) => {
  const w = await start(page);
  await expectPeople(page, [SELF, SUZUKI]);
  w.api.set("preview", () =>
    ok({
      member: { id: ID.suzuki, name: SUZUKI },
      blocked_by: null,
      tickets: [],
      handovers_cancelled: [],
      approvals_reassigned: [],
      sole_approver: [],
      deleted: [],
      kept: [],
      restorable_until: "2026-12-23T09:00:00Z",
    }),
  );
  w.api.set("remove", (c) => {
    w.people = w.people.filter((p) => p.id !== c.id);
    return ok({ member_id: c.id, tickets_moved: 0, handovers_cancelled: 0, restorable_until: "2026-12-23T09:00:00Z" });
  });
  await toSuzuki(page);
  await page.getByRole("button", { name: "ワークスペースから外す", exact: true }).click();
  await page
    .getByRole("dialog", { name: `${SUZUKI} さんをワークスペースから外す`, exact: true })
    .getByRole("button", { name: "本人確認して外す", exact: true })
    .click();
  await expectArrived(page, /\/members$/);
  await expect.poll(() => w.reads).toBe(1);
  await backToList(page);
  await expectPeople(page, [SELF], [SUZUKI]);
  await expect.poll(() => w.reads).toBe(2);
});

test("K1730-UI-002 止める・戻す：止めると候補から消え、戻すとまた出る（どちらも頁を読み直さない）", async ({
  page,
}) => {
  const w = await start(page);
  await expectPeople(page, [SELF, SUZUKI]);
  const suzuki = () => w.people.find((p) => p.id === ID.suzuki)!;
  const setStopped = (at: string | null) => {
    w.people = w.people.map((p) => (p.id === ID.suzuki ? { ...p, suspended_at: at } : p));
    return ok({ member_id: ID.suzuki, suspended: at !== null, suspended_at: at });
  };
  const detail = detailBody().data;
  w.api.set("getMember", () => {
    const at = suzuki().suspended_at;
    return ok({ ...detail, member: { ...detail.member, suspended: at !== null, suspended_at: at } });
  });
  w.api.set("suspend", () => setStopped("2026-11-23T09:00:00Z"));
  w.api.set("resume", () => setStopped(null));

  await toSuzuki(page);
  await page.getByRole("button", { name: "一時的に止める", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "本人確認して止める", exact: true }).click();
  await expect(toast(page).filter({ hasText: "一時的に止めました" })).toBeVisible();
  await backToList(page);
  await expectPeople(page, [SELF], [SUZUKI]);

  await toSuzuki(page);
  await page.getByRole("button", { name: "戻す", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "本人確認して戻す", exact: true }).click();
  await expect(toast(page).filter({ hasText: "戻しました" })).toBeVisible();
  await backToList(page);
  await expectPeople(page, [SELF, SUZUKI]);
});

test("K1730-UI-003 招く：招いた人が入った後に一覧に戻ると、頁を読み直さなくても担当者の候補に出る", async ({
  page,
}) => {
  const w = await start(page);
  await expectPeople(page, [SELF, SUZUKI], ["中村 次郎"]);
  w.api.set("invite", () =>
    ok(
      {
        invitations: [
          { id: "n0", email: "nakamura@engine-base.example", expires_at: "2026-11-27T09:00:00Z", mail: "sent" },
        ],
      },
      201,
    ),
  );
  await toMembers(page);
  await page.getByRole("button", { name: "＋ 招く", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "招く", exact: true });
  await dialog.getByLabel("メール").fill("nakamura@engine-base.example");
  await dialog.getByRole("button", { name: "足す", exact: true }).click();
  await dialog.getByRole("button", { name: /^(\d+ 人を)?招く$/ }).click();
  await expect(dialog).toBeHidden();
  // 招かれた人が、自分の画面で参加した
  w.people = [...w.people, name(ID.kimura, "中村 次郎")];
  await backToList(page);
  await expectPeople(page, [SELF, SUZUKI, "中村 次郎"]);
});

test("K1730-UI-004 名前を変える：自分の設定で名前を直して一覧に戻ると、担当者の候補が新しい名前になる", async ({
  page,
}) => {
  const w = await start(page);
  await expectPeople(page, [SELF, SUZUKI]);
  await page.getByRole("button", { name: "自分のメニュー", exact: true }).first().click();
  await page
    .getByRole("menu", { name: "自分のメニュー", exact: true })
    .getByRole("menuitem", { name: /^自分の設定/ })
    .click();
  await expectArrived(page, /\/account$/);
  const box = page.getByLabel("名前", { exact: true });
  await expect(box).toHaveValue(SELF);
  w.people = w.people.map((p) => (p.id === ME ? { ...p, display_name: "高本 新太" } : p));
  await box.fill("高本 新太");
  await box.press("Enter");
  await expect(page.getByText("保存しました", { exact: false })).toBeVisible();
  await backToList(page);
  await expectPeople(page, ["高本 新太", SUZUKI], [SELF]);
});

test("K1730-UI-005 ゲストを外す：ゲストのタブで外して一覧に戻ると、担当者の候補から消える", async ({ page }) => {
  const w = await start(page);
  w.people = [...w.people, name(YAMADA, "山田 花子")];
  await page.reload();
  await expect(rowsOf(page)).toHaveCount(3);
  await expectPeople(page, [SELF, "山田 花子"]);
  w.api.set("remove", (c) => {
    w.people = w.people.filter((p) => p.id !== c.id);
    return ok({ member_id: c.id, tickets_moved: 0, handovers_cancelled: 0, restorable_until: "2026-12-23T09:00:00Z" });
  });
  await toMembers(page);
  await page.locator('a[href="/members?tab=guests"]').click();
  await page.getByRole("button", { name: "山田 花子のほかの操作", exact: true }).click();
  await page.getByRole("menuitem", { name: "外す", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "本人確認して外す", exact: true }).click();
  await expect(toast(page).filter({ hasText: "山田 花子 さんを外しました" })).toBeVisible();
  await backToList(page);
  await expectPeople(page, [SELF, SUZUKI], ["山田 花子"]);
});

test("K1730-UI-006 失敗したら読み直さない：止める口が 503 なら、一覧に戻っても名前の口を呼ばず、候補はそのまま", async ({
  page,
}) => {
  const w = await start(page);
  await expectPeople(page, [SELF, SUZUKI]);
  w.api.set("suspend", () => err(503, "E-PAGE-003"));
  await toSuzuki(page);
  await page.getByRole("button", { name: "一時的に止める", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "本人確認して止める", exact: true }).click();
  await expect(page.locator(".k-callout").first()).toBeVisible();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await backToList(page);
  await expectPeople(page, [SELF, SUZUKI]);
  await expect.poll(() => w.reads).toBe(1);
});

test("K1730-UI-007 後から参加した人：候補を読んだ後に参加した人は、1 分たって別の画面から一覧に戻ると、頁を読み直さなくても候補に出る。1 分のあいだは読み直さない", async ({
  page,
}) => {
  await page.clock.install();
  const w = await start(page);
  await expectPeople(page, [SELF, SUZUKI], ["中村 次郎"]);
  // この画面では何も操作しない。別の PC で参加した
  w.people = [...w.people, name(ID.kimura, "中村 次郎")];
  await toMembers(page);
  await page.clock.fastForward(61_000);
  await backToList(page);
  await expectPeople(page, [SELF, SUZUKI, "中村 次郎"]);
  await expect.poll(() => w.reads).toBe(2);
});
