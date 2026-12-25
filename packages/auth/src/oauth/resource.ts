// K-1514 MCP の口（K-1516）が鍵を引く関数と、401 の頭。鍵を引くのは DB の関数 kaname_auth.oauth_token_check を文 1 つで（last_used_at の更新と、
//   関係が切れた人のつなぎの閉じも同じ文）。DB が落ちたら投げる（null にしない＝呼ぶ側が 503 にできる）
import type pg from "pg";
import { isConfirmMode, type ConfirmMode } from "./confirm-mode.js";
import { sha256hex } from "./secrets.js";
import { oauthUrls, type OAuthUrls } from "./urls.js";

export type OAuthState = "ok" | "member_suspended" | "workspace_stopped" | "workspace_suspended";

export interface OAuthResolved {
  /** userId は members.id（そのワークスペースの人） */
  ctx: { tenantId: string; userId: string; role: "member"; stepUpAt: null };
  grantId: string;
  clientId: string;
  clientName: string;
  scope: string;
  termsPending: boolean;
  mfaPending: boolean;
  state: OAuthState;
  /** つなぎの確かめのしかた（K-1601・oauth_grants.confirm_mode）。知らない値は ask（止める側）に倒す */
  confirmMode: ConfirmMode;
}

const ACCESS = /^Bearer (kma_[A-Za-z0-9_-]{43})$/;

interface CheckRow {
  grant_id: string;
  tenant_id: string;
  member_id: string;
  client_id: string;
  client_name: string;
  scope: string;
  terms_pending: boolean;
  mfa_pending: boolean;
  state: OAuthState;
  confirm_mode: string | null;
}

export function createOAuthTokenCheck(o: {
  authPool: pg.Pool;
  baseURL: string;
}): (headers: Headers) => Promise<OAuthResolved | null> {
  const resource = oauthUrls(o.baseURL, o.baseURL).resource;
  return async (headers) => {
    const m = ACCESS.exec(headers.get("authorization") ?? "");
    if (!m) return null;
    const r = await o.authPool.query<CheckRow>("select * from kaname_auth.oauth_token_check($1, $2)", [
      sha256hex(m[1]!),
      resource,
    ]);
    const row = r.rows[0];
    if (!row) return null;
    return {
      ctx: { tenantId: row.tenant_id, userId: row.member_id, role: "member", stepUpAt: null },
      grantId: row.grant_id,
      clientId: row.client_id,
      clientName: row.client_name,
      scope: row.scope,
      termsPending: row.terms_pending,
      mfaPending: row.mfa_pending,
      state: row.state,
      confirmMode: isConfirmMode(row.confirm_mode) ? row.confirm_mode : "ask",
    };
  };
}

/** 401 の頭 WWW-Authenticate（RFC 9728 の resource_metadata）。error を渡すと invalid_token など */
export function wwwAuthenticate(urls: OAuthUrls, error?: string): string {
  const meta = `resource_metadata="${urls.resourceMetadata}"`;
  return error ? `Bearer error="${error}", ${meta}` : `Bearer ${meta}`;
}
