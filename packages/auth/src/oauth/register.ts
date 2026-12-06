// K-1514 POST /oauth/register（RFC 7591・DCR は予備）：kac_ ＋ 乱数の client_id を渡す（秘密は出さない・public client）。
//   client_name は 1〜100 字（必須）・redirect_uris は 1〜5 個で、どれも許す先（redirect.ts）・token_endpoint_auth_method は無いか none
import type { OAuthEnv, OAuthReply } from "./handler.js";
import { redirectAllowed } from "./redirect.js";
import { newSecret } from "./secrets.js";

const CONTROL = /\p{Cc}/gu; // U+0000–001F・U+007F–009F
const fail = (error: string): OAuthReply => ({ status: 400, body: { error } });

export async function register(env: OAuthEnv, text: string | null, ip: string | null): Promise<OAuthReply> {
  let doc: unknown;
  try {
    doc = text === null ? null : JSON.parse(text);
  } catch {
    return fail("invalid_client_metadata");
  }
  if (typeof doc !== "object" || doc === null || Array.isArray(doc)) return fail("invalid_client_metadata");
  const d = doc as Record<string, unknown>;
  const method = d["token_endpoint_auth_method"];
  if (method !== undefined && method !== "none") return fail("invalid_client_metadata");
  const name = typeof d["client_name"] === "string" ? d["client_name"].replace(CONTROL, "").trim() : "";
  const nameLen = [...name].length;
  if (nameLen < 1 || nameLen > 100) return fail("invalid_client_metadata");
  const uris = d["redirect_uris"];
  if (
    !Array.isArray(uris) ||
    uris.length < 1 ||
    uris.length > 5 ||
    !uris.every((u) => typeof u === "string" && redirectAllowed(u))
  )
    return fail("invalid_redirect_uri");
  const clientId = newSecret("kac_");
  const r = await env.authPool.query<{ at: number }>(
    `insert into kaname_auth.oauth_clients (id, kind, name, redirect_uris, registered_ip)
     values ($1, 'dcr', $2, $3, $4)
     returning extract(epoch from created_at)::bigint as at`,
    [clientId, name, uris, ip],
  );
  return {
    status: 201,
    body: {
      client_id: clientId,
      client_id_issued_at: Number(r.rows[0]!.at),
      client_name: name,
      redirect_uris: uris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
  };
}
