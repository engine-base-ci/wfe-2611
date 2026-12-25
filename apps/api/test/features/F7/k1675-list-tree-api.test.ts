// K-1675「チケットの木の一覧を、API が木の並びで少しずつ返す」の口の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1675-API-…）は 11_tickets/K-1675.md の表の行に 1 対 1 で結ぶ。土台は K-472 の list.harness.ts。
//
// 試験が決める形：
//   GET /api/v1/tickets?tree=true：行を「全部開いた木の並び」で返す。行に tree = { depth, parent_id, child_count, context }、meta に tree = { total, context_total } が付く。
//     depth は木の段（一番上が 0）・parent_id は木の上の親（無ければ null）・child_count は出ている直の子の数・context は絞り込みの外の親か。
//     total は絞り込みに合う全部の件数・context_total は絞り込みの外の親の件数（どちらもまだ返していない分も）。続きは cursor（ほかの一覧と同じ）
//   付けない・tree=false・空の値は前と同じ答え（tree の鍵は行にも meta にも無い）
// 正しい答えは、今の画面の読み方（全部を続けて読む → 答えに無い親を ids で読む → treeOf・K-1594）で同じ DB から作って比べる。
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { treeOf } from "../../../../web/features/F4/ticket-list/list-tree.js";
import {
  addApproval,
  expectUnreadableCursor,
  fieldsOf,
  ids,
  jst,
  list,
  listOk,
  make as makeT,
  makeWorld,
  outsideGroup,
  setCols,
  setStage,
  setupList,
  type Fixture,
  type Item,
  type Page,
  type Person,
  type World,
} from "./list.harness.js";

type WebItem = Parameters<typeof treeOf>[0][number];
interface RowTree {
  depth: number;
  parent_id: string | null;
  child_count: number;
  context: boolean;
}
interface TreePage extends Page {
  meta: Page["meta"] & { tree?: { total: number; context_total: number } };
}

let f: Fixture;
beforeAll(async () => {
  f = await setupList();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

const SORTS = ["due_on", "start_on", "updated_at", "created_at"] as const;
const treeOfRow = (r: Item): RowTree => r["tree"] as RowTree;
const page = (who: Person, q: string): Promise<TreePage> => listOk(f, who, q);
const more = (q: string, cursor: string | null) => (cursor ? `${q}&cursor=${encodeURIComponent(cursor)}` : q);

/** 木の並びを最後まで読む（どの頁の meta も同じ件数か見る） */
async function readTree(who: Person, q: string, limit: number) {
  const rows: Item[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 200; i += 1) {
    const p = await page(who, more(`${q}&tree=true&limit=${limit}`, cursor));
    expect(p.meta.tree).toBeTruthy();
    if (i > 0) expect(p.data.length, "続きの頁が空").toBeGreaterThan(0);
    rows.push(...p.data);
    cursor = p.meta.next_cursor;
    if (!cursor)
      return {
        rows: rows.map((r) => ({ id: r.id, ...treeOfRow(r) })),
        total: p.meta.tree!.total,
        contextTotal: p.meta.tree!.context_total,
      };
  }
  throw new Error("次の分が終わらない");
}
/** 今の画面の読み方で作った木：全部を続けて読み、答えに無い親を ids で 4 段まで読んで treeOf */
async function screenTree(who: Person, q: string) {
  const items: Item[] = [];
  let cursor: string | null = null;
  do {
    const p = await page(who, more(`${q}&limit=100`, cursor));
    items.push(...p.data);
    cursor = p.meta.next_cursor;
  } while (cursor);
  const have = new Set(items.map((r) => r.id));
  const parents: Item[] = [];
  const missing = (rows: Item[]) => [
    ...new Set(rows.flatMap((r) => (r.parent_ticket_id && !have.has(r.parent_ticket_id) ? [r.parent_ticket_id] : []))),
  ];
  let want = missing(items);
  for (let n = 1; want.length > 0 && n < 5; n += 1) {
    const found = (await page(who, `view=all&limit=100&ids=${want.join(",")}`)).data;
    for (const id of [...want, ...found.map((r) => r.id)]) have.add(id);
    parents.push(...found);
    want = missing(found);
  }
  const t = treeOf(items as unknown as WebItem[], parents as unknown as WebItem[]);
  return {
    rows: t.rows.map((r) => ({
      id: r.id,
      depth: r.depth,
      parent_id: r.parentId,
      child_count: r.kids.length,
      context: r.ctx,
    })),
    total: t.hits,
    contextTotal: t.ctx,
  };
}
async function same(who: Person, q: string, limit: number): Promise<Awaited<ReturnType<typeof readTree>>> {
  const got = await readTree(who, q, limit);
  expect(got, `${q}・${limit} 行ずつ`).toEqual(await screenTree(who, q));
  return got;
}

/** チケットを 1 件作り、列を管理の接続で直す（start_on は期限より後にならないように空から始める） */
async function put(w: World, o: Parameters<typeof makeT>[2] = {}, cols: Record<string, unknown> = {}): Promise<string> {
  const t = await makeT(f, w, o);
  await setCols(f, t.id, { start_on: null, ...cols });
  return t.id;
}
const at = (n: number) => new Date(Date.UTC(2026, 10, 1, 0, n)).toISOString();

/** 親 A（子 3・孫 2）・親 B（完了・子 2）・親子の無い 3 件・見えないグループの親の子 1 件。値は家族の中と外で入り混ぜ、同じ値と日の無い物も置く */
async function forest() {
  const w = await makeWorld(f, "TR");
  const outside = await outsideGroup(f, w);
  const acct = await f.person(w.tenantId, outside, { name: "経理の人", ticketAbility: "edit" });
  const put1 = (o: Parameters<typeof makeT>[2], due: number | null, start: number | null, n: number) =>
    put(w, o, {
      due_on: due === null ? null : jst(due),
      start_on: start === null ? null : jst(start),
      updated_at: at(n),
      created_at: at(100 - n),
    });
  const a = await put1({ title: "公開の準備" }, 9, 1, 5);
  const a1 = await put1({ title: "料金の表", parent: a }, 2, null, 1);
  const a2 = await put1({ title: "公開の案内", parent: a, assignee: w.mate }, null, 0, 8);
  const a3 = await put1({ title: "料金の案内", parent: a }, 2, 2, 3);
  const a11 = await put1({ title: "料金の確かめ", parent: a1 }, 6, 1, 9);
  const a12 = await put1({ title: "見出し", parent: a1 }, 2, 1, 2);
  const b = await put1({ title: "請求の直し" }, 4, 3, 4);
  const b1 = await put1({ title: "料金の請求", parent: b }, 5, 1, 7);
  const b2 = await put1({ title: "様式", parent: b }, 1, null, 6);
  const c = await put1({ title: "料金だけ" }, 2, 2, 3);
  const d = await put1({ title: "単独" }, null, null, 10);
  const e = await put1({ title: "単独 2" }, 3, 1, 3);
  await setStage(f, b, "done");
  const hidden = await makeT(f, { ...w, me: acct }, { scope: outside, assignee: acct, title: "見えない親" });
  const orphan = await put1({ title: "見えない親の子" }, 3, 0, 0);
  await setCols(f, orphan, { parent_ticket_id: hidden.id });
  return { w, a, a1, a2, a3, a11, a12, b, b1, b2, c, d, e, orphan, hidden: hidden.id, acct, outside };
}

describe("K-1675 木の並び（tree=true）", () => {
  it("K1675-API-001 並び 4 種 × 絞り込みなし／あり（言葉・完了を除く・担当・期限の範囲・自分に関わるもの）で、1・2・3・50 行ずつ最後まで読んだ並び・段・親・子の数・件数が、今の画面の木と同じ", async () => {
    const x = await forest();
    const q = encodeURIComponent("料金");
    const bands = ["view=all", `view=all&q=${q}`, "view=all&done=false", `view=all&assignee_id=${x.w.mate.id}`];
    for (const band of [...bands, `view=all&due_from=${jst(2)}&due_to=${jst(5)}`, "view=mine"])
      for (const sort of SORTS)
        for (const limit of sort === "due_on" ? [1, 2, 3, 50] : [2, 50])
          await same(x.w.me, `${band}&sort=${sort}`, limit);
    const all = await same(x.w.me, "view=all", 50); // 並びを付けない（更新の新しい順）
    expect([all.total, all.contextTotal]).toEqual([13, 0]);
    const words = await same(x.w.me, `view=all&q=${q}&sort=due_on`, 50);
    expect(words.total).toBe(5);
    expect(words.rows.filter((r) => r.context).map((r) => r.id)).toEqual(expect.arrayContaining([x.a, x.b]));
    expect(words.contextTotal).toBe(2);
  }, 120_000);

  it("K1675-API-002 見えない親：たどらず子を一番上の段に（parent_id は null・絞り込みの外の親にも数えない）。見えるグループの人からは親の下。消した親の子も一番上", async () => {
    const x = await forest();
    const mine = await same(x.w.me, "view=all&sort=due_on", 3);
    expect(mine.rows.map((r) => r.id)).not.toContain(x.hidden);
    expect(mine.rows.find((r) => r.id === x.orphan)).toMatchObject({ depth: 0, parent_id: null, context: false });
    await setCols(f, x.b, { deleted_at: new Date().toISOString() });
    const after = await same(x.w.me, "view=all&sort=due_on", 3);
    expect(after.rows.find((r) => r.id === x.b1)).toMatchObject({ depth: 0, parent_id: null });
  });

  it("K1675-API-003 一部だけ見える人・担当だけの人・別の会社の人：見える行だけの木と件数（見えない分は件数にも子の数にも入らない）", async () => {
    const x = await forest();
    const other = await makeWorld(f, "TO");
    await put(other);
    await setCols(f, x.a3, { scope_id: x.outside, assignee_member_id: x.acct.id });
    const acct = await same(x.acct, "view=all&sort=due_on", 2);
    expect(new Set(acct.rows.map((r) => r.id))).toEqual(new Set([x.hidden, x.a3]));
    expect(acct.total).toBe(2);
    const me = await same(x.w.me, "view=all&sort=due_on", 2);
    expect(me.rows.find((r) => r.id === x.a)!.child_count).toBe(2);
    await setCols(f, x.a12, { assignee_member_id: x.acct.id });
    const more1 = await same(x.acct, "view=all&sort=due_on", 2);
    expect(more1.rows.find((r) => r.id === x.a12)).toMatchObject({ depth: 0, parent_id: null });
    expect((await same(other.me, "view=all", 2)).total).toBe(1);
  });

  it("K1675-API-004 輪（A の親が B・B の親が A）と深い段（6 段）：止まらずに答え、今の画面の木と同じ。言葉で一番下だけを当てると親は 4 つ上まで", async () => {
    const w = await makeWorld(f, "TL");
    const a = await put(w, {}, { due_on: jst(4) });
    const b = await put(w, {}, { due_on: jst(2), parent_ticket_id: a });
    await setCols(f, a, { parent_ticket_id: b });
    let parent: string | null = null;
    const deep: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      parent = await put(w, { title: i === 5 ? "一番下" : "途中" }, { due_on: jst(9 - i), parent_ticket_id: parent });
      deep.push(parent);
    }
    const all = await same(w.me, "view=all&sort=due_on", 2);
    expect(all.rows.find((r) => r.id === b)!.depth).toBe(0);
    expect(deep.map((id) => all.rows.find((r) => r.id === id)!.depth)).toEqual([0, 1, 2, 3, 4, 5]);
    const low = await same(w.me, `view=all&sort=due_on&q=${encodeURIComponent("一番下")}`, 2);
    expect(low.rows.map((r) => r.id)).toEqual(deep.slice(1));
    expect([low.total, low.contextTotal]).toEqual([1, 4]);
  });

  it("K1675-API-005 50 行の境目が家族の途中：60 人の子の 1 頁目は親と子 49・続きは残りの子から。親の子の数と件数は 1 頁目から全部の数", async () => {
    const w = await makeWorld(f, "TP");
    const top = await put(w, {}, { updated_at: at(90) });
    const kids: string[] = [];
    for (let i = 0; i < 60; i += 1) kids.push(await put(w, { parent: top }, { updated_at: at(80 - i) }));
    const last = await put(w, {}, { updated_at: at(1) });
    const first = await page(w.me, "view=all&tree=true");
    expect(ids(first)).toEqual([top, ...kids.slice(0, 49)]);
    expect(treeOfRow(first.data[0]!)).toEqual({ depth: 0, parent_id: null, child_count: 60, context: false });
    expect(first.meta.tree).toEqual({ total: 62, context_total: 0 });
    const second = await page(w.me, more("view=all&tree=true", first.meta.next_cursor));
    expect(ids(second)).toEqual([...kids.slice(49), last]);
    expect(treeOfRow(second.data[0]!)).toEqual({ depth: 1, parent_id: top, child_count: 0, context: false });
    expect(second.meta.tree).toEqual({ total: 62, context_total: 0 });
    expect(second.meta.next_cursor).toBeNull();
  }, 60_000);

  it("K1675-API-006 付けない・tree=false・空の値：行にも meta にも tree の鍵が無く、並び・行・続きの鍵まで付けない時と同じ。tree=true の行は、tree の鍵を除くと一覧の行と同じ（見せる欄も）", async () => {
    const x = await forest();
    const q = "view=all&sort=due_on&fields=start_on,priority&limit=4";
    const plain = await page(x.w.me, q);
    expect(Object.keys(plain.meta)).toEqual(["next_cursor"]);
    for (const r of plain.data) expect(Object.keys(r)).not.toContain("tree");
    for (const off of ["&tree=false", "&tree="]) expect(await page(x.w.me, q + off), off).toEqual(plain);
    const flat = await page(x.w.me, "view=all&fields=start_on,priority&limit=100");
    const tree = await page(x.w.me, "view=all&fields=start_on,priority&limit=100&tree=true");
    const byId = new Map(flat.data.map((r) => [r.id, r]));
    expect(tree.data.length).toBe(flat.data.length);
    for (const row of tree.data)
      expect(Object.fromEntries(Object.entries(row).filter(([k]) => k !== "tree"))).toEqual(byId.get(row.id));
  });

  it("K1675-API-007 0 件：data は空・件数は 0 と 0・続きの鍵は null。自分に関わるものの 1 回目は数の札も付く（前と同じ数）・続きには付かない", async () => {
    const x = await forest();
    const none = await page(x.w.me, `view=all&tree=true&q=${encodeURIComponent("どこにも無い言葉")}`);
    expect(none).toEqual({ data: [], meta: { next_cursor: null, tree: { total: 0, context_total: 0 } } });
    await addApproval(f, x.w, x.hidden, x.w.me, x.outside, x.acct);
    const counts = (await page(x.w.me, "view=mine")).meta.counts;
    expect(counts).toBeTruthy();
    const first = await page(x.w.me, "view=mine&tree=true&limit=2");
    expect(first.meta.counts).toEqual(counts);
    expect((await page(x.w.me, more("view=mine&tree=true&limit=2", first.meta.next_cursor))).meta).not.toHaveProperty(
      "counts",
    );
    const empty = await page(x.w.me, `view=mine&tree=true&q=${encodeURIComponent("どこにも無い言葉")}`);
    expect(empty.data).toEqual([]);
    expect(empty.meta.counts).toEqual(counts);
  });

  it("K1675-API-008 形と鍵：tree が true・false 以外は 422（欄 tree）。読めない鍵・別の並びの鍵・平らな一覧の鍵を木に・木の鍵を平らな一覧に付けると 409・E-LST-001", async () => {
    const x = await forest();
    for (const bad of ["1", "yes", "TRUE"]) {
      const r = await list(f, x.w.me, `view=all&tree=${bad}`);
      expect(r.status, bad).toBe(422);
      expect(await fieldsOf(r), bad).toContain("tree");
    }
    const treeKey = (await page(x.w.me, "view=all&tree=true&limit=2")).meta.next_cursor!;
    const flatKey = (await page(x.w.me, "view=all&limit=2")).meta.next_cursor!;
    expect(treeKey).toMatch(/^[A-Za-z0-9_-]{1,200}$/);
    for (const [label, q] of [
      ["読めない鍵", "view=all&tree=true&cursor=abc"],
      ["別の並び", `view=all&tree=true&sort=due_on&cursor=${treeKey}`],
      ["別の view", `view=mine&sort=updated_at&tree=true&cursor=${treeKey}`],
      ["平らな鍵を木に", `view=all&tree=true&cursor=${flatKey}`],
      ["木の鍵を平らに", `view=all&cursor=${treeKey}`],
    ] as const)
      await expectUnreadableCursor(await list(f, x.w.me, q), label);
  });

  it("K1675-API-009 途中で足された・動いた・消えた：1 頁目の後に、読み終えた行の更新・新しい行・最後に返した行の削除があっても、続きに同じ行は 2 回出ず、触っていない行は全部出る", async () => {
    const x = await forest();
    const untouched = (await readTree(x.w.me, "view=all&sort=due_on", 50)).rows.map((r) => r.id);
    const first = await page(x.w.me, "view=all&sort=due_on&tree=true&limit=5");
    const seen = ids(first);
    const last = seen[seen.length - 1]!;
    await setCols(f, last, { deleted_at: new Date().toISOString() });
    await setCols(f, seen[1]!, { updated_at: at(500) });
    const added = await put(x.w, { title: "後から" }, { due_on: jst(30) });
    const rest: string[] = [];
    let cursor = first.meta.next_cursor;
    while (cursor) {
      const p = await page(x.w.me, more("view=all&sort=due_on&tree=true&limit=3", cursor));
      rest.push(...ids(p));
      cursor = p.meta.next_cursor;
    }
    expect(rest.filter((id) => seen.includes(id))).toEqual([]);
    expect(new Set([...seen, ...rest])).toEqual(new Set([...untouched, added]));
    expect(rest.length).toBe(new Set(rest).size);
  });

  it("K1675-API-010 ゲスト（取引先の人）・運営の人は tree=true でも 403・ログインなしは 401。ほかの人の下書きは木にも件数にも出ない", async () => {
    const w = await makeWorld(f, "TG");
    const top = await put(w);
    const draft = (
      await f.admin.query<{ id: string }>(
        "insert into ticket_imports (tenant_id, uploaded_by, scope_id, source) values ($1, $2, $3, 'generic') returning id",
        [w.tenantId, w.mate.id, w.root],
      )
    ).rows[0]!.id;
    const kid = await put(w, { parent: top }, { draft_import_id: draft });
    for (const role of ["client", "ops"] as const) {
      const r = await f.req("GET", "/tickets?view=all&tree=true", { headers: f.as(w.me, role) });
      expect(r.status, role).toBe(403);
    }
    expect((await f.req("GET", "/tickets?view=all&tree=true")).status).toBe(401);
    const mine = await same(w.me, "view=all", 50);
    expect(mine.rows).toEqual([{ id: top, depth: 0, parent_id: null, child_count: 0, context: false }]);
    const mates = await same(w.mate, "view=all", 50);
    expect(mates.rows.map((r) => r.id)).toEqual([top, kid]);
  });
});
