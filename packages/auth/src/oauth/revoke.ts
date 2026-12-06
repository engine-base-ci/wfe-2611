// K-1514 POST /oauth/revoke（RFC 7009・form の体）：その client の鍵（アクセスか更新の鍵）なら、つなぎごと閉じる（client_revoked・安全の記録 ai_disconnected）。
//   知らない鍵・ほかの client の鍵・もう閉じた鍵でも 200 {}（何も変えない）。token_type_hint は見ない
import type { OAuthEnv, OAuthReply } from "./handler.js";
import { sha256hex } from "./secrets.js";

export async function revoke(env: OAuthEnv, f: URLSearchParams): Promise<OAuthReply> {
  const tokenValue = f.get("token") ?? "";
  const clientId = f.get("client_id") ?? "";
  if (!tokenValue || !clientId) return { status: 400, body: { error: "invalid_request" } };
  const known = await env.authPool.query(
    "select 1 from kaname_auth.oauth_clients where id = $1 and deleted_at is null",
    [clientId],
  );
  if (!known.rowCount) return { status: 401, body: { error: "invalid_client" } };
  await env.authPool.query("select kaname_auth.oauth_revoke($1, $2)", [sha256hex(tokenValue), clientId]);
  return { status: 200, body: {} };
}
