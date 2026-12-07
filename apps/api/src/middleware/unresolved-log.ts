// 401 の理由の 1 行（K-1545）。口が 401 を返し、要求が印（Authorization か Cookie）を持っていたとき、
//   セッションを解けなかった理由（解決が要求の頭に覚えた物・無ければ no_miss）を api.log に 1 行出す。
//   出すのは理由の種・時刻・メソッド・道の頭 3 つ・member と auth_user の伏せた形だけ（印・メール・IP・UA の字は出さない）。
//   答え（状態・体・頭）は読むだけで替えない。CI の台本 scripts/ci/web_session_evidence.py がこの形を読む
import type { MiddlewareHandler } from "hono";
import { sessionMissOf } from "@kaname/auth/resolver";

/** 道の頭 3 つ（問いの部分は c.req.path に無い）。`/api/v1/tickets/<id>` → `/api/v1/tickets`・`/` → `/` */
function routeHead(path: string): string {
  return (
    "/" +
    path
      .split("/")
      .filter((p) => p !== "")
      .slice(0, 3)
      .join("/")
  );
}

/** 印を持つ要求の 401 の 1 行。印（Authorization も Cookie も）が無ければ null */
export function unresolvedLine(h: Headers, method: string, path: string, at: Date): string | null {
  if (!h.get("authorization") && !h.get("cookie")) return null;
  const m = sessionMissOf(h);
  return (
    `[auth] 401 セッションを解けなかった reason=${m?.reason ?? "no_miss"} at=${at.toISOString()}` +
    ` method=${method} route=${routeHead(path)} member=${m?.member ?? "-"} auth_user=${m?.authUser ?? "-"}`
  );
}

/** 全部の道の頭に置く。next の後、答えが 401 なら 1 行出す */
export function logUnresolved401(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    if (c.res.status !== 401) return;
    const line = unresolvedLine(c.req.raw.headers, c.req.method, c.req.path, new Date());
    if (line !== null) console.warn(line);
  };
}
