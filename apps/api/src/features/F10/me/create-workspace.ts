// ログイン中の人が、名前だけで新しいワークスペースを作る口（K-1917）：createMyWorkspace（D-192.15・D-125.150）。
//   入口（op.ts）が先に確かめる：ログイン（本人だけ）・上限・strict の体（name は必須・空白だけでない・120 字まで）。
//   DB の関数 app.me_create_workspace が、会社・根のグループ・人（管理者）・権限・所属・分身を作り、今の端末を新しい会社へ付け替える（1 取引）。
//   数の上限は付けない。DB の失敗は 503・E-PAGE-003（何も作られない）
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { UNAUTHENTICATED, callAsLogin, type MeLoginDeps } from "./login-of.js";

export type CreateMyWorkspaceDeps = MeLoginDeps;

type Answer = { tenant_id: string } | { error: string };

export const WORKSPACE_NAME_MAX = 120;
const invalid: HookReply = { status: 422, body: { error: "validation", code: "VALIDATION_ERROR" } };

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
    return callAsLogin<Answer>(d, a, {
      log: ["me-create-workspace", "ワークスペースを作れなかった"],
      sql: "select app.me_create_workspace($1, $2, $3) as v",
      args: (who) => [name, who.userId, who.sid],
      reply: (v) =>
        "error" in v
          ? v.error === "invalid"
            ? invalid
            : UNAUTHENTICATED
          : { status: 201, body: { data: { tenant_id: v.tenant_id } } },
    });
  };
}
