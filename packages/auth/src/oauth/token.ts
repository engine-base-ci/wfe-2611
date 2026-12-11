// K-1514 POST /oauth/token（form の体）：authorization_code（PKCE S256）と refresh_token（更新の鍵は回す）。
//   中身は DB の関数 1 回（kaname_auth.oauth_code_redeem・kaname_auth.oauth_refresh・1 つの取引）。答えは鍵ちょうど 5・Pragma: no-cache
import type { OAuthEnv, OAuthReply } from "./handler.js";
import { VERIFIER_RE, s256 } from "./pkce.js";
import { newSecret, sha256hex } from "./secrets.js";
import { OAUTH_SCOPE, TTL } from "./urls.js";

const fail = (error: string, status = 400): OAuthReply => ({ status, body: { error } });

async function knownClient(env: OAuthEnv, clientId: string): Promise<boolean> {
  const r = await env.authPool.query("select 1 from kaname_auth.oauth_clients where id = $1 and deleted_at is null", [
    clientId,
  ]);
  return (r.rowCount ?? 0) > 0;
}

/** 新しい鍵の組を作り、関数に渡して、通れば答えにする */
async function issue(
  call: (accessHash: string, refreshHash: string) => Promise<{ grant_id?: string; error?: string }>,
): Promise<OAuthReply> {
  const access = newSecret("kma_");
  const refresh = newSecret("kmr_");
  const v = await call(sha256hex(access), sha256hex(refresh));
  if (v.error) return fail(v.error);
  return {
    status: 200,
    headers: { pragma: "no-cache" },
    body: {
      access_token: access,
      token_type: "Bearer",
      expires_in: TTL.accessSec,
      refresh_token: refresh,
      scope: OAUTH_SCOPE,
    },
  };
}

async function byCode(env: OAuthEnv, f: URLSearchParams): Promise<OAuthReply> {
  const code = f.get("code") ?? "";
  const redirectUri = f.get("redirect_uri") ?? "";
  const clientId = f.get("client_id") ?? "";
  const verifier = f.get("code_verifier") ?? "";
  if (!code || !redirectUri || !clientId || !VERIFIER_RE.test(verifier)) return fail("invalid_request");
  if (!(await knownClient(env, clientId))) return fail("invalid_client", 401);
  return issue(async (accessHash, refreshHash) => {
    const r = await env.authPool.query<{ v: { grant_id?: string; error?: string } }>(
      "select kaname_auth.oauth_code_redeem($1, $2, $3, $4, $5, $6, $7) as v",
      [sha256hex(code), clientId, redirectUri, s256(verifier), f.get("resource"), accessHash, refreshHash],
    );
    return r.rows[0]!.v;
  });
}

async function byRefresh(env: OAuthEnv, f: URLSearchParams): Promise<OAuthReply> {
  const refreshToken = f.get("refresh_token") ?? "";
  const clientId = f.get("client_id") ?? "";
  if (!refreshToken || !clientId) return fail("invalid_request");
  const scope = f.get("scope");
  if (scope !== null && scope.split(/\s+/).some((s) => s !== "" && s !== OAUTH_SCOPE)) return fail("invalid_scope");
  if (!(await knownClient(env, clientId))) return fail("invalid_client", 401);
  return issue(async (accessHash, refreshHash) => {
    const r = await env.authPool.query<{ v: { grant_id?: string; error?: string } }>(
      "select kaname_auth.oauth_refresh($1, $2, $3, $4) as v",
      [sha256hex(refreshToken), clientId, accessHash, refreshHash],
    );
    return r.rows[0]!.v;
  });
}

export async function token(env: OAuthEnv, f: URLSearchParams): Promise<OAuthReply> {
  const grantType = f.get("grant_type");
  if (!grantType) return fail("invalid_request");
  if (grantType === "authorization_code") return byCode(env, f);
  if (grantType === "refresh_token") return byRefresh(env, f);
  return fail("unsupported_grant_type");
}
