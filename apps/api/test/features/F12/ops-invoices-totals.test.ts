// K-1676「運営の請求の件数と合計を、上限で切る前の全部の行から数えて返す（listOpsInvoices の meta.counts・meta.amounts）」の口の試験（本物の DB・本物の口）。
//   名前の頭の行 ID（K1676-API-…）は 11_tickets/K-1676.md の行の表と 1 対 1。土台は K-983 の試験と同じ（billing-ops.harness.ts）。
//   起きていたこと：画面が 100 件で切った行から件数と合計金額を計算していたので、101 件目からの分が数に入らなかった。
//   数は全社の行から出る。共用の DB のほかの試験の行を混ぜないため、ほかの試験が使わない大昔の月（2001・2002 年）で見て、終わったら消した印を付ける。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { startBillingOps, jstDay, type BillingOps, type Who } from "./billing-ops.harness.js";

let t: BillingOps;
let money: Who;
let made: string[] = [];

beforeAll(async () => {
  t = await startBillingOps("k1676", ["ops-invoices-list"]);
  money = await t.opsWho("佐野", ["money"]);
});
afterEach(async () => {
  // 大昔の期限を過ぎた行を残すと、ほかの試験の一覧の上に出る
  await t.f.admin.query("update invoices set deleted_at = now() where id = any($1::uuid[])", [made]);
  made = [];
});
afterAll(async () => {
  await t.close();
});

interface Answer {
  data: { id: string }[];
  meta: { counts: Record<string, number>; amounts: Record<string, number> };
}
const list = async (q: string): Promise<Answer> => {
  const r = await t.call(money, "GET", `/ops/invoices${q}`);
  const j = (await t.json(r)) as unknown as Answer;
  expect(r.status, JSON.stringify(j)).toBe(200);
  return j;
};
const add = async (name: string, month: string, amount: number, due: number, paid = 0): Promise<string> => {
  const w = await t.world(name, { plan: "team" });
  const id = await t.invoice(w.tenantId, { month, amount, dueOn: jstDay(due) });
  made = [...made, id];
  if (paid > 0) await t.pay(id, paid, jstDay());
  return id;
};

describe("K-1676 運営の請求の件数と合計", () => {
  it("K1676-API-004 limit=1 で行は 1 件でも、件数（全部・お支払い待ち・払われた・期限を過ぎた・その月）と合計（その月・期限を過ぎた）は全部の行から出る。前の月の期限を過ぎた分は、その月の数に入らず期限を過ぎたの数と合計に入る", async () => {
    await add("待ち 1", "2001-03", 16_500, 20);
    await add("待ち 2", "2001-03", 33_000, 20, 10_000); // 一部だけ入金：お支払い待ちのまま
    await add("払われた", "2001-03", 44_000, 20, 44_000);
    await add("過ぎた 今月", "2001-03", 5_500, -3);
    await add("過ぎた 前の月", "2001-01", 7_700, -40);
    await add("前の月の払われた", "2001-02", 9_900, -40, 9_900); // 前の月で期限を過ぎていない物は、行にも数にも出ない
    const want = {
      counts: { total: 5, unpaid: 2, paid: 1, overdue: 2, month: 4 },
      amounts: { month: 99_000, overdue: 13_200 },
    };
    const one = await list("?month=2001-03&limit=1");
    expect(one.data).toHaveLength(1);
    expect(one.meta).toEqual(want);
    const all = await list("?month=2001-03");
    expect(all.data).toHaveLength(5);
    expect(all.meta).toEqual(want);
  });

  it("K1676-API-005 状態で絞ると、数も合計もその状態の行だけから出る（今の画面の出し方のまま）。1 件も無い月は全部 0", async () => {
    await add("絞り 待ち", "2002-05", 16_500, 20);
    await add("絞り 待ち 2", "2002-05", 11_000, 20);
    await add("絞り 払われた", "2002-05", 44_000, 20, 44_000);
    await add("絞り 過ぎた", "2002-05", 5_500, -3);
    expect((await list("?month=2002-05&state=unpaid&limit=1")).meta).toEqual({
      counts: { total: 2, unpaid: 2, paid: 0, overdue: 0, month: 2 },
      amounts: { month: 27_500, overdue: 0 },
    });
    expect((await list("?month=2002-05&state=overdue")).meta).toEqual({
      counts: { total: 1, unpaid: 0, paid: 0, overdue: 1, month: 1 },
      amounts: { month: 5_500, overdue: 5_500 },
    });
    expect((await list("?month=2001-06&state=paid")).meta).toEqual({
      counts: { total: 0, unpaid: 0, paid: 0, overdue: 0, month: 0 },
      amounts: { month: 0, overdue: 0 },
    });
  });

  it("K1676-API-006 行の並びと形は前のまま：limit で切る順（期限を過ぎた物が上）と 1 行の形は変わらず、答えの鍵は data と meta だけ。下書き・消した請求書は数にも入らない", async () => {
    const late = await add("並び 過ぎた", "2002-08", 5_500, -3);
    await add("並び 待ち", "2002-08", 16_500, 20);
    const w = await t.world("下書き", { plan: "team" });
    made = [
      ...made,
      await t.invoice(w.tenantId, { month: "2002-08", amount: 70_000, dueOn: jstDay(20), issued: false }),
    ];
    const x = await t.world("消した", { plan: "team" });
    await t.invoice(x.tenantId, { month: "2002-08", amount: 80_000, dueOn: jstDay(20), deleted: true });
    const j = await list("?month=2002-08&limit=1");
    expect(Object.keys(j).sort()).toEqual(["data", "meta"]);
    expect(j.data.map((r) => r.id)).toEqual([late]);
    expect(j.meta).toEqual({
      counts: { total: 2, unpaid: 1, paid: 0, overdue: 1, month: 2 },
      amounts: { month: 22_000, overdue: 5_500 },
    });
  });
});
