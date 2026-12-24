// K-1514 許可の画面（K-1515）が呼ぶ口の中身：getOAuthConsent（読む）・decideOAuthConsent（許す・断る）。
//   どちらも呼んだ人の文脈（withTenant・app.user_id() が呼んだ人）で DB の関数を 1 回呼ぶ。DB の失敗は投げる（口が 503 E-PAGE-003 にする）
import type pg from "pg";
import { withTenant, type TenantContext } from "@kaname/db/context";
import type { ConfirmMode } from "./confirm-mode.js";
import { newSecret, sha256hex } from "./secrets.js";
import type { OAuthUrls } from "./urls.js";

export type ConsentRead = { ok: true; data: Record<string, unknown> } | { ok: false; error: "not_found" };

export async function readConsent(appPool: pg.Pool, ctx: TenantContext, requestId: string): Promise<ConsentRead> {
  const v = await withTenant(appPool, ctx, async (cl) => {
    const r = await cl.query<{ v: Record<string, unknown> }>("select app.oauth_consent_read($1::uuid) as v", [
      requestId,
    ]);
    return r.rows[0]!.v;
  });
  if ("error" in v) return { ok: false, error: "not_found" };
  return { ok: true, data: v };
}

export interface ConsentInput {
  request: string;
  allow: boolean;
  /** allow のときだけ（選んだワークスペース） */
  workspaceId: string | null;
  /** allow のときだけ（選んだ確かめのしかた・K-1601）。省くと ask */
  confirmMode?: ConfirmMode;
}

export type ConsentDecided = { ok: true; redirectTo: string } | { ok: false; error: "not_found" | "forbidden" };

type DecideAnswer = { redirect_uri: string; state: string | null } | { error: "not_found" | "forbidden" };

export async function decideConsent(
  appPool: pg.Pool,
  ctx: TenantContext,
  input: ConsentInput,
  urls: OAuthUrls,
): Promise<ConsentDecided> {
  const code = input.allow ? newSecret("kmc_") : null;
  const v = await withTenant(appPool, ctx, async (cl) => {
    const r = await cl.query<{ v: DecideAnswer }>(
      "select app.oauth_consent_decide($1::uuid, $2, $3::uuid, $4, $5) as v",
      [
        input.request,
        input.allow,
        input.allow ? input.workspaceId : null,
        code === null ? null : sha256hex(code),
        input.allow ? (input.confirmMode ?? "ask") : null,
      ],
    );
    return r.rows[0]!.v;
  });
  if ("error" in v) return { ok: false, error: v.error };
  const to = new URL(v.redirect_uri);
  if (code === null) to.searchParams.set("error", "access_denied");
  else to.searchParams.set("code", code);
  if (v.state !== null) to.searchParams.set("state", v.state);
  to.searchParams.set("iss", urls.issuer);
  return { ok: true, redirectTo: to.toString() };
}
