// K-1514 認可の側の文書（RFC 8414・鍵ちょうど 13）と保護する資源の文書（RFC 9728・鍵ちょうど 5）
import { OAUTH_SCOPE, type OAuthUrls } from "./urls.js";

export function authorizationServerMetadata(u: OAuthUrls): Record<string, unknown> {
  return {
    issuer: u.issuer,
    authorization_endpoint: u.authorize,
    token_endpoint: u.token,
    revocation_endpoint: u.revoke,
    registration_endpoint: u.register,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [OAUTH_SCOPE],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };
}

export function protectedResourceMetadata(u: OAuthUrls): Record<string, unknown> {
  return {
    resource: u.resource,
    authorization_servers: [u.issuer],
    scopes_supported: [OAUTH_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Kaname",
  };
}
