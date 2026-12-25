// K-1676「件数で切っているために数字や操作が間違う 3 か所の直し」の画面の試験（実 Chrome・実装より先に積む）。
//   見た目と文言は変えない（下絵の見比べは前からの試験 K-735・K-984・K-397 が持つ）。ここは口の呼び方と、口が数えた数が出ることだけを見る。
//   口は網の手前で差し替える。固定の待ちは使わない。行 ID は 11_tickets/K-1676.md の表と 1 対 1。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, test, type Page } from "@playwright/test";
import { ME, bandOf, mockApi, openTicket } from "../features/F5/approve-complete.harness";
import { TICKET, layer, runReplies, runRow } from "./f5-more-kit";
import { loaded, mockCreate, openCreate } from "./create-mock";
import { addBtn, addDialog, decisionsApi, openDetail } from "./decisions-mock";
import { local, mockOps, shellOf, signInOps } from "./ops-mock";
import { BILLS_A, NOW, mockBills, paidOf } from "./ops-bills-mock";

/** この頁が出した、人の一覧の口の問い合わせ（goto の前に呼ぶ） */
function watchMembers(page: Page): URLSearchParams[] {
  const seen: URLSearchParams[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname === "/api/v1/members") seen.push(u.searchParams);
  });
  return seen;
}
const plain = (q: URLSearchParams) => Object.fromEntries([...q.entries()].sort());

test.describe("K-1676 承認の取り下げ", () => {
  test("K1676-UI-001 決めた履歴の口には、開いているチケットの id を付けて聞く（decision=approve・ticket_id）。その id で聞いたときだけ行が返る作り物で［承認を取り下げる］が出る", async ({
    page,
  }) => {
    const asked: Record<string, string>[] = [];
    await mockApi(page, { stage: "running", run: { phase: "execute", status: "queued", pc: "live" } });
    const runs = runReplies(() =>
      runRow({ phase: "execute", status: "queued", pc: "live", by: { member_id: ME, display_name: "高本" } }),
    );
    await layer(page, (req, path) => {
      if (path !== "/api/v1/approvals/history") return runs(path);
      const q = plain(new URL(req.url()).searchParams);
      asked.push(q);
      const row = {
        id: "0193c5a0-0000-7000-8000-0000000a0d01",
        ticket_id: TICKET,
        ticket_number: "EG-133",
        title: "11 月分の請求書を送る",
        decision: "approve",
        decided_at: "2026-11-01T01:00:00.000Z",
        reason: null,
        next_actor: null,
        withdrawn_at: null,
        run_status: "queued",
        can_withdraw: true,
      };
      // 本物と同じ：絞らなければ新しい 20 件だけで、この古い承認は入っていない
      return { status: 200, body: { data: q["ticket_id"] === TICKET ? [row] : [], meta: { limit: 20, counts: {} } } };
    });
    await openTicket(page);
    await expect(bandOf(page).getByRole("button", { name: "承認を取り下げる", exact: true })).toBeEnabled();
    expect(asked[0]).toMatchObject({ decision: "approve", ticket_id: TICKET });
  });
});

test.describe("K-1676 運営の請求の数", () => {
  const META = {
    counts: { total: 130, unpaid: 60, paid: 65, overdue: 5, month: 128 },
    amounts: { month: 3_300_000, overdue: 82_500 },
  };
  const chip = (page: Page, name: string) => page.locator(".k-op-chip").filter({ hasText: name });

  test("K1676-UI-002 札と上の数は口が全部の行から数えた数（読んだ 5 行の数ではない）。入金を記録すると、一覧を読み直さずに、その行の分だけ数が動く", async ({
    page,
    baseURL,
  }) => {
    await page.clock.setFixedTime(NOW);
    const ops = await mockOps(page);
    ops.on.shell = () => ({ status: 200, body: { data: shellOf({ operator: { member_id: "op", caps: ["money"] } }) } });
    const m = await mockBills(page);
    m.on.list = () => ({ status: 200, body: { data: BILLS_A, meta: META } });
    m.on.pay = () => ({ status: 201, body: { data: paidOf(BILLS_A[0]!, 16_500) } });
    await signInOps(page, local(baseURL), "/ops/billing", 1440);
    await expect(chip(page, "すべて")).toHaveText("すべて130");
    await expect(chip(page, "お支払い待ち")).toHaveText("お支払い待ち60");
    await expect(chip(page, "払われた")).toHaveText("払われた65");
    await expect(chip(page, "期限を過ぎた（前の月の分）")).toHaveText("期限を過ぎた（前の月の分）5");
    const stats = page.locator(".k-op-stats");
    await expect(stats).toContainText("¥ 3,300,000");
    await expect(stats).toContainText("税込 ・ 128 件 ・ 無料は請求なし");
    await expect(stats).toContainText("¥ 82,500");
    await page.getByRole("button", { name: "北村デザイン事務所 の入金を記録", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "記録する", exact: true }).click();
    await expect(chip(page, "払われた")).toHaveText("払われた66");
    await expect(chip(page, "期限を過ぎた（前の月の分）")).toHaveText("期限を過ぎた（前の月の分）4");
    await expect(chip(page, "すべて")).toHaveText("すべて130");
    await expect(stats).toContainText("¥ 66,000");
    await expect.poll(() => m.listQueries.length).toBe(1);
  });
});

test.describe("K-1676 担当者の選び", () => {
  test("K1676-UI-003 チケットを作る面を開く：この頁が出す人の一覧の口は、どれも limit=200&usable=true で聞く", async ({
    page,
  }) => {
    const seen = watchMembers(page);
    await mockCreate(page);
    await openCreate(page);
    await loaded(page);
    await expect.poll(() => seen.length).toBeGreaterThan(0);
    for (const q of seen) expect(plain(q)).toEqual({ limit: "200", usable: "true" });
  });

  test("K1676-UI-004 決定を足す小窓の「決めた人」：人の一覧の口は limit=200&usable=true で 1 回聞く", async ({
    page,
  }) => {
    const seen = watchMembers(page);
    await decisionsApi(page);
    await openDetail(page);
    await addBtn(page).click();
    await expect(addDialog(page)).toBeVisible();
    await expect.poll(() => seen.map(plain)).toEqual([{ limit: "200", usable: "true" }]);
  });
});
