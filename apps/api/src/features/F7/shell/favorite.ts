// グループを自分のお気に入りに入れる・外す口（K-1918）：setScopeFavorite・unsetScopeFavorite（D-192.13）。
//   入口（op.ts）が先に確かめる：ログイン・上限・道の id の形・strict の体。
//   DB の関数 app.scope_favorite_set が、見えるグループだけに自分の印を付ける・外す（何度押しても同じ答え）。見えないグループは 404。
//   DB の失敗は 503・E-PAGE-003
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

export interface ScopeFavoriteDeps {
  appPool: pg.Pool;
}

type Answer = { favorite: boolean } | { error: string };

const NOT_FOUND: HookReply = { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};

export function createScopeFavorite(d: ScopeFavoriteDeps, on: boolean) {
  return async (a: HookArgs): Promise<HookReply> => {
    try {
      const v = await withTenant(d.appPool, a.ctx, async (cl) => {
        const r = await cl.query<{ v: Answer }>("select app.scope_favorite_set($1::uuid, $2) as v", [a.id, on]);
        return r.rows[0]!.v;
      });
      if ("error" in v) return NOT_FOUND;
      return { status: 200, body: { data: { favorite: v.favorite } } };
    } catch (e) {
      console.error(`[scope-favorite] お気に入りを変えられなかった（${kindOf(e)}）`);
      return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
    }
  };
}
