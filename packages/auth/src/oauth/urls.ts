// K-1514 OAuth の認可の側の名前（issuer は API の出どころ・D-191.6）と期限。末尾の「/」は落とす
export const OAUTH_SCOPE = "kaname";

/** 期限（秒）：頼み 10 分・コード 5 分・アクセス 1 時間・更新の鍵 30 日・CIMD の写し 1 時間 */
export const TTL = {
  requestSec: 600,
  codeSec: 300,
  accessSec: 3600,
  refreshSec: 2_592_000,
  cimdCacheSec: 3600,
} as const;

export interface OAuthUrls {
  issuer: string;
  authorize: string;
  token: string;
  revoke: string;
  register: string;
  /** 保護する資源（MCP の口）。ちょうど <API>/mcp */
  resource: string;
  resourceMetadata: string;
  /** 許可の画面（K-1515） */
  consentPage: string;
}

/** 末尾の「/」を落とす。外から来る字なので正規表現でなく後ろから数える（CodeQL js/polynomial-redos） */
const trim = (u: string): string => {
  let end = u.length;
  while (end > 0 && u.charCodeAt(end - 1) === 0x2f) end -= 1;
  return u.slice(0, end);
};

export function oauthUrls(baseURL: string, webBaseURL: string): OAuthUrls {
  const api = trim(baseURL);
  const web = trim(webBaseURL);
  return {
    issuer: api,
    authorize: `${api}/oauth/authorize`,
    token: `${api}/oauth/token`,
    revoke: `${api}/oauth/revoke`,
    register: `${api}/oauth/register`,
    resource: `${api}/mcp`,
    resourceMetadata: `${api}/.well-known/oauth-protected-resource/mcp`,
    consentPage: `${web}/oauth/consent`,
  };
}
