// K-1690「右上の自分の丸の色・会社のロゴ・記録とつないだ AI の人の名前」の画面の試験（実 Chrome）。
//   ログイン・外枠・口・DB は本物（signupViaApi の管理者）。網の手前で足すのは 2 つだけ：外枠の答えのロゴの url（UI-012・013。口が返すことは
//   apps/api/test/features/F10/k1690-shell-logo.test.ts）と、つないだ AI の一覧（UI-015）。
//   行 ID は 11_tickets/K-1690.md の表と 1 対 1
import { expect, test, type Locator, type Page, type Route } from "@playwright/test";
import { personTone } from "../../components/k/tone";
import { signupViaApi } from "../_lib/api";
import { expectArrived } from "../_lib/arrive";
import { WS_NAME, openAt } from "./f10-kit";
import { DOT } from "./f10-ops-kit";

const SHELL_RE = /\/api\/v1\/shell$/;
const TABS = ["/members", "/workspace/ticket-settings", "/audit", "/workspace/ai", "/settings/company"] as const;
const face = (page: Page) => page.locator(".k-bar .k-me .k-avatar");
const headMark = (page: Page) => page.locator(".k-inv-ws-mark");
const navMark = (page: Page) => page.locator(".k-nav-top .k-ws-mark");

let owner: Awaited<ReturnType<typeof signupViaApi>>;
test.beforeEach(async () => {
  owner = await signupViaApi(WS_NAME);
});

/** 要素の上で解いた色（トークンか計算値） */
const colorOf = (l: Locator, css: string) =>
  l.evaluate((el, v) => {
    const s = document.createElement("span");
    s.style.color = v;
    el.appendChild(s);
    const c = getComputedStyle(s).color;
    s.remove();
    return c;
  }, css);

/** 頁を開いた時から、描くたびに右上の丸の地の色を全部ためる */
const recordFace = (page: Page) =>
  page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { k1690Seen: seen });
    const look = () => {
      const el = document.querySelector(".k-bar .k-me .k-avatar");
      const c = el ? getComputedStyle(el).backgroundColor : null;
      if (c && !seen.includes(c)) seen.push(c);
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
const seenFace = (page: Page) => page.evaluate(() => (window as unknown as { k1690Seen: string[] }).k1690Seen);

/** 外枠の答えにロゴの url を足す */
const withLogo = (page: Page, url: string) =>
  page.route(SHELL_RE, async (route: Route) => {
    const r = await route.fetch();
    const body = (await r.json()) as { data: { workspace: Record<string, unknown> } };
    body.data.workspace["logo_url"] = url;
    await route.fulfill({ response: r, json: body });
  });

test("K1690-UI-010 右上の自分の丸：初めて開く・開き直す・タブを移るのどれでも、出る色は「だれか分かる前の灰」と「本人の色」だけ（紫などの別の色が一瞬も出ない）", async ({
  page,
}) => {
  await recordFace(page);
  await openAt(page, owner.token, TABS[0]);
  const mine = personTone(owner.memberId);
  await expect(face(page)).toHaveAttribute("data-f7-tone", mine);
  const allowed = [
    await colorOf(face(page), "var(--k-surface-variant)"),
    await colorOf(face(page), "var(--k-f7-tone)"),
  ];
  for (const c of await seenFace(page)) expect(allowed, "初めて開く").toContain(c);
  await page.reload();
  await expect(face(page)).toHaveAttribute("data-f7-tone", mine);
  await page.locator('a.k-me-sub-i[href="/audit"]').click();
  await expectArrived(page, (u) => u.pathname === "/audit", { message: "記録へ移る" });
  await expect(face(page)).toHaveAttribute("data-f7-tone", mine);
  for (const c of await seenFace(page)) expect(allowed, "開き直す・タブを移る").toContain(c);
});

test("K1690-UI-011 開き直して外枠の答えを待つ間も、右上の丸はもう本人の色。押して開くメニューの丸も同じ色", async ({
  page,
}) => {
  await openAt(page, owner.token, TABS[0]);
  const mine = personTone(owner.memberId);
  await expect(face(page)).toHaveAttribute("data-f7-tone", mine);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route(SHELL_RE, async (route) => {
    await gate;
    await route.continue();
  });
  await page.reload();
  await expect(face(page)).toHaveAttribute("data-f7-tone", mine);
  await page.getByRole("button", { name: "自分のメニュー" }).first().click();
  await expect(page.locator(".k-f10a-who .k-f10a-avatar")).toHaveAttribute("data-f7-tone", mine);
  release();
  await expect(face(page)).toHaveAttribute("data-f7-tone", mine);
});

test("K1690-UI-012 ロゴの画像がある会社：5 つのタブの会社の帯と左上のどちらも画像で、字は出ない", async ({ page }) => {
  await withLogo(page, DOT);
  await openAt(page, owner.token, TABS[0]);
  for (const path of TABS) {
    await page.locator(`a.k-me-sub-i[href="${path}"]`).click();
    await expectArrived(page, (u) => u.pathname === path, { message: `${path} へ移る` });
    await expect(headMark(page).locator("img"), path).toHaveAttribute("src", DOT);
    await expect(headMark(page), path).toHaveText("");
    await expect(navMark(page).locator("img"), path).toHaveAttribute("src", DOT);
  }
});

test("K1690-UI-013 ロゴの画像を読めないとき（url の期限切れ）：壊れた絵を出さず、会社名の最初の 1 字「株」に戻る", async ({
  page,
}) => {
  await withLogo(page, "data:image/png;base64,AAAA");
  await openAt(page, owner.token, TABS[0]);
  await expect(headMark(page)).toHaveText("株");
  await expect(navMark(page)).toHaveText("株");
  await expect(headMark(page).locator("img")).toHaveCount(0);
});

/** 人の名前：その人の色の段・字の色が段の濃い字の色 */
async function expectName(l: Locator, id: string, name: string): Promise<void> {
  await expect(l).toHaveText(name);
  await expect(l).toHaveAttribute("data-f7-tone", personTone(id));
  await expect
    .poll(async () => (await colorOf(l, "currentColor")) === (await colorOf(l, "var(--k-f7-tone-ink)")))
    .toBe(true);
}

test("K1690-UI-014 記録：起こした人の名前に人の丸と人の色（右上の自分の丸と同じ段）。文の字は今までどおり「<名前> が …」", async ({
  page,
}) => {
  await openAt(page, owner.token, TABS[4]);
  const box = page.getByLabel("名前", { exact: true });
  await expect(box).toHaveValue(WS_NAME);
  await box.fill("エンジンベース株式会社");
  await box.press("Enter");
  await expect(page.locator(".k-inv-ws-name")).toHaveText("エンジンベース株式会社");
  await page.locator('a.k-me-sub-i[href="/audit"]').click();
  await expectArrived(page, (u) => u.pathname === "/audit", { message: "記録へ移る" });
  const line = page.locator(".k-f10w-line").first();
  const who = line.locator(".k-person-name");
  const name = (await who.innerText()).trim();
  expect(name).not.toBe("");
  await expectName(who, owner.memberId, name);
  await expect(who.locator(".k-person-avatar")).toHaveAttribute("data-f7-tone", personTone(owner.memberId));
  await expect(line).toHaveText(new RegExp(`^${name} が `));
  await expect(face(page)).toHaveAttribute("data-f7-tone", personTone(owner.memberId));
});

test("K1690-UI-015 つないだ AI（管理者）：行の人の名前がその人の色・左に人の丸。後ろの「 ・ Claude（claude.ai）」は今までの字の色", async ({
  page,
}) => {
  const people = [
    { id: owner.memberId, name: "高本 聖斗", mine: true },
    { id: "0193c5a0-0000-7000-8000-000000000a02", name: "佐藤 花子", mine: false },
  ];
  await page.route(/\/api\/v1\/ai-connections(\?.*)?$/, (route) =>
    route.fulfill({
      json: {
        data: {
          connections: people.map((member, i) => ({
            id: `0193c5a0-0000-7000-8000-0000000a100${i + 1}`,
            client: { name: "Claude", host: "claude.ai", kind: "cimd" },
            workspace: { id: owner.tenantId, name: WS_NAME },
            created_at: "2026-12-01T01:00:00Z",
            last_used_at: null,
            working: false,
            member,
          })),
        },
      },
    }),
  );
  await openAt(page, owner.token, TABS[3]);
  const names = page.locator(".k-set-name").filter({ has: page.locator(".k-person-name") });
  await expect(names).toHaveText(people.map((p) => `${p.name} ・ Claude（claude.ai）`));
  for (const [i, p] of people.entries()) {
    await expectName(names.nth(i).locator(".k-person-name"), p.id, p.name);
    const row = page.locator(".k-set-row").filter({ hasText: p.name });
    await expect(row.locator(".k-set-icon .k-person-avatar")).toHaveAttribute("data-f7-tone", personTone(p.id));
  }
});
