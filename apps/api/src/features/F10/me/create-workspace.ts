// ログイン中の人が、名前だけで新しいワークスペースを作る口（K-1917）：createMyWorkspace（D-192.12・D-125.150）。
//   入口（op.ts）が先に確かめる：ログイン（本人だけ）・上限・strict の体（name は必須・空白だけでない・120 字まで）。
//   DB の関数 app.me_create_workspace が、会社・根のグループ・人（管理者）・権限・所属・分身を作り、今の端末を新しい会社へ付け替える（1 取引）。
//   数の上限は付けない。DB の失敗は 503・E-PAGE-003（何も作られない）
import type pg from "pg";
import type { Auth } from "@kaname/auth";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

export interface CreateMyWorkspaceDeps {
  appPool: pg.Pool;
  auth: Auth;
}

type Answer = { tenant_id: string } | { error: string };

export const WORKSPACE_NAME_MAX = 120;
const unauthenticated: HookReply = { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
const invalid: HookReply = { status: 422, body: { error: "validation", code: "VALIDATION_ERROR" } };
const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};

/** 体の名前を整える（前後の空白を落とす）。空・長すぎは null */
export function workspaceNameOf(body: unknown): string | null {
  const raw = (body as { name?: unknown } | null)?.name;
  if (typeof raw !== "string") return null;
  const name = raw.trim();
  return name === "" || [...name].length > WORKSPACE_NAME_MAX ? null : name;
}

export function createCreateMyWorkspace(d: CreateMyWorkspaceDeps) {
  return async (a: HookArgs): Promise<HookReply> => {
    const name = workspaceNameOf(a.input);
    if (name === null) return invalid;
    try {
      const s = await d.auth.api.getSession({ headers: a.c.req.raw.headers });
      const sid = s?.session.id ?? "";
      const userId = s?.user.id ?? "";
      if (!s || sid === "" || userId === "") return unauthenticated;
      const v = await withTenant(d.appPool, a.ctx, async (cl) => {
        const r = await cl.query<{ v: Answer }>("select app.me_create_workspace($1, $2, $3) as v", [name, userId, sid]);
        return r.rows[0]!.v;
      });
      if ("error" in v) return v.error === "invalid" ? invalid : unauthenticated;
      return { status: 201, body: { data: { tenant_id: v.tenant_id } } };
    } catch (e) {
      console.error(`[me-create-workspace] ワークスペースを作れなかった（${kindOf(e)}）`);
      return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
    }
  };
}
