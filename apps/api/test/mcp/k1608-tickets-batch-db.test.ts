// K-1608「まとめて作る・直す道具（create_tickets・update_tickets）」の試験 2（本物の Postgres・本物の口）。
//   行 ID（K1608-API-…）は 11_tickets/K-1608.md の表と 1 対 1。偽の api の行（001〜007・010〜012・015〜017）は ./k1608-tickets-batch.test.ts。土台は ./k1526.kit.ts。
//   道具・hooks は試験の本体（it の中）の ready() と動的 import で読む（answer=8f745003d023）。
//   テストはチケットと一緒に先に書き、実装中は変えない。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import { todayJst } from "../../src/features/F4/create-ticket/input.js";
import { mkTicket, world, type World } from "../features/F4/change-log.harness.js";
import {
  countTitle,
  createInput,
  draftOf,
  fx,
  nextDay,
  ready,
  run,
  sc,
  setDue,
  setupKit,
  tokenOf,
  tool,
  type Json,
  type Result,
  type Tool,
} from "./k1526.kit.js";

setupKit();

/** 何件かの道具（1 本の道具と同じ土台で走らせる） */
async function batch(name: "create_tickets" | "update_tickets"): Promise<Tool> {
  await ready();
  const { tools } = (await import("../../src/mcp/tools/tickets_batch.js")) as unknown as { tools: readonly Tool[] };
  const t = tools.find((x) => x.name === name);
  if (!t) throw new Error(`道具が無い：${name}`);
  return t;
}
const dataOf = (r: Result): { updated: Json[]; skipped: Json[] } =>
  sc(r)["data"] as { updated: Json[]; skipped: Json[] };
const col = async (id: unknown, column: "start_on" | "due_on" | "title"): Promise<string | null> =>
  (await fx().admin.query<{ v: string | null }>(`select ${column}::text as v from tickets where id = $1`, [id])).rows[0]
    ?.v ?? null;
const scopeName = async (id: string): Promise<string> =>
  (await fx().admin.query<{ name: string }>("select name from scopes where id = $1", [id])).rows[0]!.name;
const items3 = (w: World, label: string): Json[] => [1, 2, 3].map((n) => createInput(w, `${label} ${n}`));

describe("K-1608 create_tickets（本物の口）", () => {
  it("K1608-API-005 下書きの input に合言葉を添えて押すと行の数だけできる。同じ合言葉でもう一度押しても増えない（冪等の鍵は「合言葉:行の番号」）", async () => {
    const t = await batch("create_tickets");
    const w = await world(fx(), "K1608-005");
    const seen: string[] = [];
    const d = await run(t, w.boss, { items: items3(w, "まとめて作るチケット") }, seen);
    expect(d.isError ?? false).toBe(false);
    expect(seen).toEqual(["listScopes", "listMembers"]);
    expect(draftOf(d)["can_apply"]).toBe(true);
    for (const n of [1, 2, 3]) expect(await countTitle(w.tenantId, `まとめて作るチケット ${n}`)).toBe(0);
    const pressed = { ...(draftOf(d)["input"] as Json), direct: true, draft_token: tokenOf(d) };
    const first = await run(t, w.boss, pressed);
    expect(first.isError ?? false).toBe(false);
    expect(dataOf(first).skipped).toEqual([]);
    expect(dataOf(first).updated.map((u) => [u["row"], u["title"]])).toEqual(
      [1, 2, 3].map((n) => [n, `まとめて作るチケット ${n}`]),
    );
    const again = await run(t, w.boss, pressed);
    expect(again.isError ?? false).toBe(false);
    expect(dataOf(again).updated.map((u) => u["id"])).toEqual(dataOf(first).updated.map((u) => u["id"]));
    for (const n of [1, 2, 3]) expect(await countTitle(w.tenantId, `まとめて作るチケット ${n}`)).toBe(1);
  });

  it("K1608-API-008 開始日を送らない行は登録日（日本の暦の今日）になり、送った行はその日のまま（K-1605・口が決める）", async () => {
    const t = await batch("create_tickets");
    const w = await world(fx(), "K1608-008");
    const before = todayJst();
    const r = await run(t, w.boss, {
      items: [
        createInput(w, "開始日なしの行"),
        { ...createInput(w, "開始日ありの行"), start_on: nextDay(2), due_on: nextDay(12) },
      ],
      direct: true,
    });
    const after = todayJst();
    expect(r.isError ?? false).toBe(false);
    const [none, given] = dataOf(r).updated;
    expect([before, after]).toContain(await col(none!["id"], "start_on"));
    expect(await col(given!["id"], "start_on")).toBe(nextDay(2));
  });

  it("K1608-API-013 名前の表（本物の一覧）：1 本の道具と何件かの道具の下書きの labels に、担当者の名前とグループの名前が入る", async () => {
    const t = await batch("create_tickets");
    const w = await world(fx(), "K1608-013");
    const want = { [w.boss.id]: "高本", [w.root]: await scopeName(w.root) };
    const one = await run(tool("create_ticket"), w.boss, createInput(w, "名前の出る 1 本"));
    expect(draftOf(one)["labels"]).toEqual(want);
    const many = await run(t, w.boss, {
      items: [createInput(w, "名前の出る行 1"), { ...createInput(w, "名前の出る行 2"), assignee_member_id: w.sato.id }],
    });
    expect(draftOf(many)["labels"]).toEqual({ ...want, [w.sato.id]: "佐藤" });
  });
});

describe("K-1608 update_tickets（本物の口）", () => {
  it("K1608-API-014 下書き（行ごとの前 → 後と読んだ印）→ 押すと全部の行が変わる。その後に別の人が期限を変えてから同じ物を押すと、読んだ印が合わない行は 409 E-DUE-008 でできなかった行になり、書かない", async () => {
    const t = await batch("update_tickets");
    const w = await world(fx(), "K1608-014");
    const a = await mkTicket(fx(), w, { title: "まとめて直すチケット A" });
    const b = await mkTicket(fx(), w, { title: "まとめて直すチケット B" });
    await setDue(a.id, nextDay(3));
    const seen: string[] = [];
    const d = await run(
      t,
      w.boss,
      {
        items: [
          { ticket_id: a.id, due_on: nextDay(7), due_reason: "先方の都合" },
          { ticket_id: b.id, title: "直した題名 B" },
        ],
      },
      seen,
    );
    expect(d.isError ?? false).toBe(false);
    expect(seen).toEqual(["getTicket", "getTicket"]);
    const rows = draftOf(d)["rows"] as Json[];
    expect(rows.map((r) => [r["row"], r["ticket_id"], r["number"], r["title"], r["can_apply"]])).toEqual([
      [1, a.id, a.number, "まとめて直すチケット A", true],
      [2, b.id, b.number, "まとめて直すチケット B", true],
    ]);
    expect(rows[0]!["changes"]).toEqual([{ field: "due_on", before: nextDay(3), after: nextDay(7) }]);
    expect((draftOf(d)["input"] as { items: Json[] }).items[0]).toMatchObject({ row: 1, expected_due_on: nextDay(3) });
    expect(await col(a.id, "due_on")).toBe(nextDay(3));
    const pressed = { ...(draftOf(d)["input"] as Json), direct: true, draft_token: tokenOf(d) };
    const wrote: string[] = [];
    const r = await run(t, w.boss, pressed, wrote);
    expect(r.isError ?? false).toBe(false);
    expect(wrote).toEqual(["updateTicket", "updateTicket"]);
    expect(dataOf(r).updated.map((u) => [u["row"], u["id"]])).toEqual([
      [1, a.id],
      [2, b.id],
    ]);
    expect(dataOf(r).skipped).toEqual([]);
    expect(await col(a.id, "due_on")).toBe(nextDay(7));
    expect(await col(b.id, "title")).toBe("直した題名 B");
    // 別の人が期限を変えた後に同じ物を押す：期限の行は読んだ印（下書きの時の期限）が今の値と合わず 409（K-1526 の 043 と同じ守り）
    await setDue(a.id, nextDay(5));
    const again = await run(t, w.boss, pressed);
    const late = dataOf(again).skipped.find((s) => s["row"] === 1);
    expect(late).toMatchObject({ row: 1, status: 409, code: "E-DUE-008" });
    expect(await col(a.id, "due_on")).toBe(nextDay(5));
  });
});
