// K-1514 GET /oauth/authorize（ログイン不要）：頼みを預かり、許可の画面（<WEB>/oauth/consent?request=<id>）へ 302。
//   身元が確かめられない・戻り先が確かめられないときは戻り先へ飛ばさず、許可の画面に error を付けて返す。
//   その先の断りは戻り先へ error・state・iss を付けて返す（state が 1,024 字を超えたら state は付けない）
import { isCimdClientId, parseCimd } from "./cimd.js";
import type { OAuthEnv, OAuthReply } from "./handler.js";
import { VERIFIER_RE } from "./pkce.js";
import { redirectAllowed } from "./redirect.js";
import { OAUTH_SCOPE, TTL } from "./urls.js";

const STATE_MAX = 1024;

interface Client {
  redirectUris: string[];
}

const to = (location: string): OAuthReply => ({ status: 302, headers: { location } });

/** 身元を引く。DCR は登録の行、CIMD は 1 時間の写しか取り直した文書。確かめられなければ null（DB の失敗は投げる） */
async function resolveClient(env: OAuthEnv, clientId: string): Promise<Client | null> {
  const row = (
    await env.authPool.query<{ kind: string; redirect_uris: string[]; fresh: boolean }>(
      `select kind, redirect_uris, doc_fetched_at > now() - make_interval(secs => $2) as fresh
         from kaname_auth.oauth_clients where id = $1 and deleted_at is null`,
      [clientId, TTL.cimdCacheSec],
    )
  ).rows[0];
  if (clientId.startsWith("kac_")) return row?.kind === "dcr" ? { redirectUris: row.redirect_uris } : null;
  if (!isCimdClientId(clientId)) return null;
  if (row?.kind === "cimd" && row.fresh) return { redirectUris: row.redirect_uris };
  const got = await env.fetchCimd(clientId);
  if (!got || got.status !== 200) return null;
  const doc = parseCimd(clientId, got.body);
  if (!doc.ok) return null;
  // 手順 S2：身元の写し（次の頼みから 1 時間使う）
  await env.authPool.query(
    `insert into kaname_auth.oauth_clients (id, kind, name, uri, redirect_uris, doc_fetched_at)
     values ($1, 'cimd', $2, $3, $4, now())
     on conflict (id) do update
        set name = excluded.name, uri = excluded.uri, redirect_uris = excluded.redirect_uris,
            doc_fetched_at = now(), updated_at = now(), deleted_at = null
      where kaname_auth.oauth_clients.kind = 'cimd'`,
    [clientId, doc.name, doc.uri, doc.redirectUris],
  );
  return { redirectUris: doc.redirectUris };
}

function back(env: OAuthEnv, redirectUri: string, error: string, state: string | null): OAuthReply {
  const u = new URL(redirectUri);
  u.searchParams.set("error", error);
  if (state !== null) u.searchParams.set("state", state);
  u.searchParams.set("iss", env.urls.issuer);
  return to(u.toString());
}

/** 戻り先が正しい上での断りの理由（無ければ null） */
function refusal(env: OAuthEnv, q: URLSearchParams, stateTooLong: boolean): string | null {
  const responseType = q.get("response_type");
  if (!responseType) return "invalid_request";
  if (responseType !== "code") return "unsupported_response_type";
  const challenge = q.get("code_challenge") ?? "";
  if (!VERIFIER_RE.test(challenge) || q.get("code_challenge_method") !== "S256") return "invalid_request";
  const scope = q.get("scope");
  if (scope !== null && scope.split(/\s+/).some((s) => s !== "" && s !== OAUTH_SCOPE)) return "invalid_scope";
  const resource = q.get("resource");
  if (resource !== null && resource !== env.urls.resource) return "invalid_target";
  if (stateTooLong) return "invalid_request";
  return null;
}

export async function authorize(env: OAuthEnv, q: URLSearchParams): Promise<OAuthReply> {
  const consent = env.urls.consentPage;
  const clientId = q.get("client_id") ?? "";
  if (clientId === "") return to(`${consent}?error=invalid_client`);
  const client = await resolveClient(env, clientId);
  if (!client) return to(`${consent}?error=invalid_client`);
  const redirectUri = q.get("redirect_uri") ?? "";
  if (redirectUri === "" || !client.redirectUris.includes(redirectUri) || !redirectAllowed(redirectUri))
    return to(`${consent}?error=invalid_redirect_uri`);
  const rawState = q.get("state");
  const stateTooLong = rawState !== null && [...rawState].length > STATE_MAX;
  const state = rawState === null || rawState === "" || stateTooLong ? null : rawState;
  const why = refusal(env, q, stateTooLong);
  if (why) return back(env, redirectUri, why, state);
  // 手順 S3：頼みを足す（同じ文で、1 日より古い期限切れのコードと頼みを 100 行まで消す・G-16）
  const r = await env.authPool.query<{ id: string }>(
    `with old_codes as (
       delete from kaname_auth.oauth_codes
        where code_hash in (select code_hash from kaname_auth.oauth_codes
                             where expires_at < now() - interval '1 day' limit 100)
     ), old_requests as (
       delete from kaname_auth.oauth_requests q
        where q.id in (select r.id from kaname_auth.oauth_requests r
                        where r.expires_at < now() - interval '1 day'
                          and not exists (select 1 from kaname_auth.oauth_codes c where c.request_id = r.id)
                        limit 100)
     )
     insert into kaname_auth.oauth_requests (client_id, redirect_uri, state, code_challenge, scope, resource, expires_at)
     values ($1, $2, $3, $4, $5, $6, now() + make_interval(secs => $7))
     returning id`,
    [clientId, redirectUri, state, q.get("code_challenge"), OAUTH_SCOPE, env.urls.resource, TTL.requestSec],
  );
  return to(`${consent}?request=${r.rows[0]!.id}`);
}
