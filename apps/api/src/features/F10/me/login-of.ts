// 今のログインの印（部品のセッションの id と利用者の id）で DB の関数を 1 つ呼ぶ共通の形（K-1916・K-1917 の 2 つの口が使う）。
//   印は入口と同じ `auth.api.getSession` で引く。解けない・どちらかが空なら 401。DB の失敗は 503・E-PAGE-003（中身は記録に種類だけ）
import type pg from "pg";
import type { Auth } from "@kaname/auth";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

export interface MeLoginDeps {
  appPool: pg.Pool;
  auth: Auth;
}

export interface Login {
  /** 部品のセッションの id（今の端末） */
  sid: string;
  /** 部品の利用者の id（同じログイン） */
  userId: string;
}

export const UNAUTHENTICATED: HookReply = { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };

const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};

export async function loginOf(auth: Auth, a: HookArgs): Promise<Login | null> {
  const s = await auth.api.getSession({ headers: a.c.req.raw.headers });
  const sid = s?.session.id ?? "";
  const userId = s?.user.id ?? "";
  return !s || sid === "" || userId === "" ? null : { sid, userId };
}

export interface LoginCall<V> {
  /** 記録に出す名前と文（例：["me-accept-invitation", "招待を受けられなかった"]） */
  log: readonly [string, string];
  /** jsonb を 1 つ返す DB の関数の呼び出し（列の名前は v） */
  sql: string;
  args: (who: Login) => unknown[];
  reply: (v: V) => HookReply;
}

/** ログインの印を引き、DB の関数を 1 回呼び、答えを口の答えにする */
export async function callAsLogin<V>(d: MeLoginDeps, a: HookArgs, o: LoginCall<V>): Promise<HookReply> {
  try {
    const who = await loginOf(d.auth, a);
    if (!who) return UNAUTHENTICATED;
    const v = await withTenant(d.appPool, a.ctx, async (cl) => {
      const r = await cl.query<{ v: V }>(o.sql, o.args(who));
      return r.rows[0]!.v;
    });
    return o.reply(v);
  } catch (e) {
    console.error(`[${o.log[0]}] ${o.log[1]}（${kindOf(e)}）`);
    return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
  }
}
