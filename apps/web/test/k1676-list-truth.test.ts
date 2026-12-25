// K-1676「件数で切っているために数字や操作が間違う 3 か所の直し」の画面の外の試験（純粋な関数と、口の呼び方の字）。
//   行 ID（K1676-UN-…）は 11_tickets/K-1676.md の表と 1 対 1。請求の見本は K-984 と同じ（tests/k/ops-bills-mock.ts）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BILLS_PAGE_MAX, statsView, swapTotals, totalsOf, totalsOfAnswer } from "../features/F12/ops2/bills-shape";
import { USABLE_MEMBERS_QUERY, usablePeople } from "../lib/api/usable-members";
import { BILLS_A, paidOf } from "../tests/k/ops-bills-mock";

const WEB = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const MONTH = "2026-10";
/** 口の meta（101 件目からの分も入った数） */
const META = {
  counts: { total: 130, unpaid: 60, paid: 65, overdue: 5, month: 128 },
  amounts: { month: 3_300_000, overdue: 82_500 },
};

describe("K-1676 請求の件数と合計", () => {
  it("K1676-UN-001 口が数えた件数と合計を、札 4 つと上の数 3 つに出す（読んだ行の数ではない）。札と合計の字・並び・しるしは前のまま", () => {
    const totals = totalsOfAnswer(META, BILLS_A, MONTH);
    const s = statsView(BILLS_A, MONTH, totals!);
    expect(s.chips).toEqual([
      { key: "all", label: "すべて", count: 130 },
      { key: "unpaid", label: "お支払い待ち", count: 60 },
      { key: "paid", label: "払われた", count: 65 },
      { key: "overdue", label: "期限を過ぎた（前の月の分）", count: 5 },
    ]);
    expect(s.stats).toEqual([
      { label: "10 月分", value: "¥ 3,300,000", sub: "税込 ・ 128 件 ・ 無料は請求なし" },
      { label: "お支払い待ち", value: "60 件", sub: "期限 11/30 ・ 払われた 65 件" },
      { label: "期限を過ぎた", value: "¥ 82,500", sub: "5 件 ・ 前の月の分", tone: "danger" },
    ]);
  });

  it("K1676-UN-002 数の無い答え（前の API との並び）：行が上限より少なければ全部そろっているので行から数える。上限いっぱいなら切れているかもしれないので読めない扱い（null・間違った数を出さない）。形の違う meta も同じ", () => {
    expect(totalsOfAnswer({}, BILLS_A, MONTH)).toEqual(totalsOf(BILLS_A, MONTH));
    const full = Array.from({ length: BILLS_PAGE_MAX }, (_, i) => ({ ...BILLS_A[2]!, id: `r${i}` }));
    expect(totalsOfAnswer({}, full, MONTH)).toBeNull();
    expect(totalsOfAnswer({ ...META, amounts: { month: "3300000", overdue: 0 } }, full, MONTH)).toBeNull();
    expect(totalsOfAnswer(undefined, full, MONTH)).toBeNull();
    expect(totalsOfAnswer(META, full, MONTH)?.all).toBe(130);
  });

  it("K1676-UN-003 入金の後に 1 行を置き換えたとき、その行の差だけを数に当てる：期限を過ぎた → 払われた で、過ぎた 5→4・払われた 65→66・過ぎた額は 1 行分減り、全部の件数とその月の合計は変わらない。元の値は書き換えない", () => {
    const totals = totalsOfAnswer(META, BILLS_A, MONTH)!;
    const before = BILLS_A[0]!; // 9 月分・期限を過ぎた・16,500
    const after = paidOf(before, 16_500);
    const got = swapTotals(totals, before, after, MONTH);
    expect(got).toEqual({ ...totals, overdue: 4, paid: 66, overdueAmount: 66_000 });
    expect(totals.overdue).toBe(5);
    // 行が全部そろっているときは、置き換えた行から数え直した値と同じ
    const rows = BILLS_A.map((r) => (r.id === before.id ? after : r));
    expect(swapTotals(totalsOf(BILLS_A, MONTH), before, after, MONTH)).toEqual(totalsOf(rows, MONTH));
  });
});

describe("K-1676 担当者の選び", () => {
  it("K1676-UN-004 担当者を選ぶ 4 か所は、共通の問い合わせ（limit 200・usable=true）と共通の外し方を使う。自分で limit だけの読みを書かない", () => {
    expect(USABLE_MEMBERS_QUERY).toEqual({ limit: 200, usable: "true" });
    for (const file of [
      "features/F4/create-ticket/tickets-page.tsx",
      "features/F7/saved/use-list-names.ts",
      "features/F6/decisions/use-decisions.ts",
      "features/F11/requests/use-create-choices.ts",
    ]) {
      const src = readFileSync(join(WEB, file), "utf8");
      const calls = src.match(/call\("listMembers",[^)]*\)/g) ?? [];
      expect(calls, file).toHaveLength(1);
      expect(calls[0], file).toContain("query: USABLE_MEMBERS_QUERY");
      expect(src, file).toContain("usablePeople(");
    }
  });

  it("K1676-UN-005 画面の側でも外す（前の API との並び）：消した人・止めた人・人以外・ゲストは出さない。並びは口の答えのまま", () => {
    const row = (id: string, o: Record<string, unknown> = {}) => ({ id, display_name: id, kind_id: "human", ...o });
    const got = usablePeople([
      row("a"),
      row("deleted", { deleted_at: "2026-11-01T00:00:00Z" }),
      row("stopped", { suspended_at: "2026-11-01T00:00:00Z" }),
      row("ai", { kind_id: "ai_employee" }),
      row("guest", { role_id: "requester" }),
      row("b", { deleted_at: null, suspended_at: null, role_id: "member" }),
      { id: "c", display_name: "c" },
    ]);
    expect(got.map((m) => m.id)).toEqual(["a", "b", "c"]);
    expect(usablePeople(null)).toEqual([]);
  });
});
