// 一覧の口が tree=true のときに返す答え（K-1675）の作り物。k1594-list-tree*.spec.ts・k1675-list-paging.spec.ts が使う。
//   行は木の並び（親 → 子 → 孫。兄弟は答えの順・親は自分と出ている子孫の中で一番先に来る所）で、行に tree = { depth, parent_id, child_count, context }、
//   meta に tree = { total, context_total }・next_cursor。絞り込みの外の親は visible（見える行）から 4 つ上まで。子の数と件数は、まだ返していない分も数える。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { expect, type Page, type Route } from "@playwright/test";
import { PLAIN } from "./delete-mock";
import { idOf, ok, rowsOf, type Reply, type item } from "./list-mock";
import { expectClosed, expectPeek, moreBtn } from "./peek-kit";

export type Row = ReturnType<typeof item>;
export type TreeRowAnswer = Row & {
  tree: { depth: number; parent_id: string | null; child_count: number; context: boolean };
};
export interface Tree {
  rows: TreeRowAnswer[];
  counts: { total: number; context_total: number };
}

const parentOf = (r: Row | undefined): string | null => (r?.parent_ticket_id as string | null | undefined) ?? null;

/** 絞り込みに合う行（hits・平らな並びの順）と、見える行（visible）から木を作る */
export function treeFor(hits: readonly Row[], visible: readonly Row[] = hits): Tree {
  const own = new Map(hits.map((r) => [r.id, r]));
  const seen = new Map(visible.map((r) => [r.id, r]));
  const shown = new Map(own);
  for (const r of hits) {
    let p = parentOf(r);
    for (let up = 0; p !== null && up < 4; up += 1) {
      const row = own.get(p) ?? seen.get(p);
      if (!row) break;
      shown.set(p, row);
      p = parentOf(row);
    }
  }
  const above = (r: Row): string | null => {
    const p = parentOf(r);
    return p !== null && shown.has(p) ? p : null;
  };
  const kids = new Map<string | null, Row[]>();
  for (const r of shown.values()) kids.set(above(r), [...(kids.get(above(r)) ?? []), r]);
  const rank = new Map(hits.map((r, i) => [r.id, i]));
  const best = new Map<string, number>();
  const bestOf = (id: string): number => {
    const known = best.get(id);
    if (known !== undefined) return known;
    const v = Math.min(rank.get(id) ?? Infinity, ...(kids.get(id) ?? []).map((k) => bestOf(k.id)));
    best.set(id, v);
    return v;
  };
  const rows: TreeRowAnswer[] = [];
  const walk = (parent: string | null, depth: number): void => {
    for (const r of [...(kids.get(parent) ?? [])].sort((a, b) => bestOf(a.id) - bestOf(b.id))) {
      const tree = { depth, parent_id: parent, child_count: kids.get(r.id)?.length ?? 0, context: !own.has(r.id) };
      rows.push({ ...r, tree });
      walk(r.id, depth + 1);
    }
  };
  walk(null, 0);
  return { rows, counts: { total: hits.length, context_total: shown.size - own.size } };
}

/** 木の全部の行を 1 回で返す。next を渡すと続きがある形 */
export function treeWhole(hits: readonly Row[], visible: readonly Row[] = hits, next: string | null = null): Reply {
  const t = treeFor(hits, visible);
  return ok(t.rows, { next_cursor: next, tree: t.counts });
}

/** 口と同じに、limit の行数ずつ返す（続きの鍵は「何行目から」。本物の鍵の形は画面は読まない） */
export function treePage(q: URLSearchParams, t: Tree): Reply {
  const from = Number((q.get("cursor") ?? "t0").slice(1));
  const to = from + Number(q.get("limit") ?? "50");
  return ok(t.rows.slice(from, to), { next_cursor: to < t.rows.length ? `t${to}` : null, tree: t.counts });
}

/** 問い合わせに合わせて答える：tree=true なら木を頁で、付いていなければ平らな並びを全部 */
export function listReply(q: URLSearchParams, hits: readonly Row[], visible: readonly Row[] = hits): Reply {
  return q.get("tree") === "true" ? treePage(q, treeFor(hits, visible)) : ok(hits, { next_cursor: null });
}

/** 窓から消す口（消す前の下見・DELETE）と元に戻す口（POST restore）を i の行に差し替える（k1415-peek-more.spec.ts と同じ形） */
export async function routeDelete(
  page: Page,
  i: number,
  on: { deleted: () => void; restored: () => void },
): Promise<void> {
  const json = (status: number, data: unknown) => ({
    status,
    contentType: "application/json",
    body: JSON.stringify({ data, meta: {} }),
  });
  await page.route(new RegExp(`/api/v1/tickets/${idOf(i)}/delete-preview$`), (route: Route) =>
    route.fulfill(json(200, PLAIN)),
  );
  await page.route(new RegExp(`/api/v1/tickets/${idOf(i)}/restore$`), (route: Route) => {
    if (route.request().method() !== "POST") return route.fallback();
    on.restored();
    return route.fulfill(json(201, { id: idOf(i), restored_count: 1 }));
  });
  await page.route(new RegExp(`/api/v1/tickets/${idOf(i)}(\\?.*)?$`), (route: Route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    on.deleted();
    return route.fulfill(
      json(200, {
        id: idOf(i),
        deleted_count: 1,
        withdrawn_approvals: 0,
        stopped_runs: 0,
        restorable_until: "2026-12-31T00:00:00Z",
      }),
    );
  });
}

/** 題名を押して窓で開き、窓の「…」から消す（窓が閉じるまで） */
export async function deleteInPeek(page: Page, number: string): Promise<void> {
  await rowsOf(page)
    .filter({ has: page.locator(".k-list-number", { hasText: new RegExp(`^${number}$`) }) })
    .locator(".k-list-title-cell .k-list-link")
    .click();
  await expectPeek(page, "side");
  await moreBtn(page).click();
  await page.getByRole("menuitem", { name: "消す", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "このチケットを消しますか", exact: true });
  await expect(dlg).toBeVisible();
  await dlg.getByRole("button", { name: "消す", exact: true }).click();
  await expectClosed(page);
  await expect(page.getByText(`${number} を消しました`)).toBeVisible();
}
