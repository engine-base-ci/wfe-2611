// K-1514 Kaname を OAuth 2.1 の認可の側にする部品（D-191.6）。口（handler）・許可の画面の口の中身（consent）・MCP の口が鍵を引く関数（resource）
export { OAUTH_SCOPE, TTL, oauthUrls, type OAuthUrls } from "./urls.js";
export { authorizationServerMetadata, protectedResourceMetadata } from "./metadata.js";
export { VERIFIER_RE, s256 } from "./pkce.js";
export { newSecret, sha256hex, type SecretPrefix } from "./secrets.js";
export { redirectAllowed } from "./redirect.js";
export {
  CIMD_MAX_BYTES,
  isCimdClientId,
  isPublicAddress,
  parseCimd,
  readBodyCapped,
  type CimdFetch,
  type CimdParsed,
} from "./cimd.js";
export { createWindowLimiter, type WindowLimiter } from "./limit.js";
export { createOAuthHandler, type OAuthHandlerOptions } from "./handler.js";
export { CONFIRM_MODES, isConfirmMode, type ConfirmMode } from "./confirm-mode.js";
export { decideConsent, readConsent, type ConsentDecided, type ConsentInput, type ConsentRead } from "./consent.js";
export { createOAuthTokenCheck, wwwAuthenticate, type OAuthResolved, type OAuthState } from "./resource.js";
