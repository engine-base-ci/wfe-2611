// K-1514 OAuth の部品の関数（DB なし）。行 ID（K1514-UNIT-…）は 11_tickets/K-1514.md の表と 1 対 1。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { describe, expect, it } from "vitest";
import {
  VERIFIER_RE,
  authorizationServerMetadata,
  createWindowLimiter,
  isCimdClientId,
  isPublicAddress,
  newSecret,
  oauthUrls,
  parseCimd,
  protectedResourceMetadata,
  redirectAllowed,
  s256,
  sha256hex,
  wwwAuthenticate,
} from "../src/oauth/index.js";

const urls = oauthUrls("https://api.x/", "https://w.x");
const CB = "https://claude.ai/api/mcp/auth_callback";

describe("K-1514 文書", () => {
  it("K1514-UNIT-001 認可の側の文書：鍵ちょうど 13・issuer の末尾の / が落ちる", () => {
    const m = authorizationServerMetadata(urls);
    expect(Object.keys(m).length).toBe(13);
    expect(m).toEqual({
      issuer: "https://api.x",
      authorization_endpoint: "https://api.x/oauth/authorize",
      token_endpoint: "https://api.x/oauth/token",
      revocation_endpoint: "https://api.x/oauth/revoke",
      registration_endpoint: "https://api.x/oauth/register",
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      revocation_endpoint_auth_methods_supported: ["none"],
      scopes_supported: ["kaname"],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
    expect(urls.consentPage).toBe("https://w.x/oauth/consent");
  });

  it("K1514-UNIT-002 保護する資源の文書：鍵ちょうど 5・resource は <API>/mcp", () => {
    expect(protectedResourceMetadata(urls)).toEqual({
      resource: "https://api.x/mcp",
      authorization_servers: ["https://api.x"],
      scopes_supported: ["kaname"],
      bearer_methods_supported: ["header"],
      resource_name: "Kaname",
    });
  });
});

describe("K-1514 PKCE と鍵", () => {
  it("K1514-UNIT-003 s256 は RFC 7636 の例と同じ", () => {
    expect(s256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("K1514-UNIT-004 verifier の形：43〜128 字の [A-Za-z0-9-._~]", () => {
    expect(
      ["a".repeat(42), "a".repeat(43), "a".repeat(128), "a".repeat(129), `${"a".repeat(42)}+`].map((v) =>
        VERIFIER_RE.test(v),
      ),
    ).toEqual([false, true, true, false, false]);
    expect(VERIFIER_RE.test(`${"a".repeat(40)}-._~`)).toBe(true);
  });

  it("K1514-UNIT-009 newSecret と sha256hex", () => {
    const a = newSecret("kma_");
    const b = newSecret("kma_");
    expect(a).toMatch(/^kma_[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
    expect(sha256hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("K1514-UNIT-010 wwwAuthenticate", () => {
    const meta = "https://api.x/.well-known/oauth-protected-resource/mcp";
    expect(urls.resourceMetadata).toBe(meta);
    expect(wwwAuthenticate(urls)).toBe(`Bearer resource_metadata="${meta}"`);
    expect(wwwAuthenticate(urls, "invalid_token")).toBe(`Bearer error="invalid_token", resource_metadata="${meta}"`);
  });
});

describe("K-1514 身元と戻り先", () => {
  it("K1514-UNIT-005 redirectAllowed：Claude の 2 つと localhost・127.0.0.1 だけ", () => {
    const ok = [
      CB,
      "https://claude.com/api/mcp/auth_callback",
      "http://localhost:6274/oauth/callback",
      "http://127.0.0.1:1/x",
    ];
    const ng = [
      `${CB}/`,
      "http://claude.ai/api/mcp/auth_callback",
      "https://evil.example/api/mcp/auth_callback",
      "http://localhost.evil.com/x",
      "http://localhost@evil.com/x",
      "http://[::1]:3/x",
      "http://localhost:6274/cb#frag",
    ];
    expect(ok.map(redirectAllowed)).toEqual([true, true, true, true]);
    expect(ng.map(redirectAllowed)).toEqual(ng.map(() => false));
  });

  it("K1514-UNIT-006 isCimdClientId：https・道あり・@ # ? 無し・IP でない・既定のポートだけ", () => {
    expect(isCimdClientId("https://claude.ai/oauth/claude.json")).toBe(true);
    for (const id of [
      "https://claude.ai",
      "https://claude.ai/",
      "http://claude.ai/x",
      "https://u@claude.ai/x",
      "https://claude.ai/x#f",
      "https://claude.ai/x?q=1",
      "https://1.2.3.4/x",
      "https://claude.ai:8443/x",
    ])
      expect(isCimdClientId(id), id).toBe(false);
  });

  it("K1514-UNIT-007 parseCimd：正しい文書・6 つの失敗・名前の既定と整え", () => {
    const url = "https://claude.ai/oauth/claude.json";
    const doc = (o: Record<string, unknown> = {}) =>
      JSON.stringify({ client_id: url, client_name: "Claude", redirect_uris: [CB], ...o });
    expect(parseCimd(url, doc())).toEqual({ ok: true, name: "Claude", uri: null, redirectUris: [CB] });
    for (const bad of [
      doc({ client_id: "https://claude.ai/oauth/other.json" }),
      doc({ redirect_uris: undefined }),
      doc({ redirect_uris: [] }),
      doc({ redirect_uris: Array.from({ length: 6 }, (_, i) => `http://localhost:${i + 1}/c`) }),
      doc({ redirect_uris: [5] }),
      doc({ token_endpoint_auth_method: "private_key_jwt" }),
    ]) {
      const r = parseCimd(url, bad);
      expect(r.ok, bad).toBe(false);
      expect(r).toHaveProperty("reason");
    }
    const noName = parseCimd(url, doc({ client_name: undefined }));
    expect(noName).toMatchObject({ ok: true, name: "claude.ai" });
    const long = parseCimd(url, doc({ client_name: `  \u0007Cl\u0000aude${"あ".repeat(120)}  ` }));
    expect(long.ok).toBe(true);
    if (long.ok) {
      expect([...long.name].length).toBe(100);
      expect(long.name.startsWith("Claude")).toBe(true);
    }
    expect(parseCimd(url, doc({ client_uri: "https://claude.ai" }))).toMatchObject({ uri: "https://claude.ai" });
    expect(parseCimd(url, "not json").ok).toBe(false);
  });

  it("K1514-UNIT-008 isPublicAddress：内側の番地は false・公開は true", () => {
    for (const ip of [
      "10.0.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "127.0.0.1",
      "169.254.169.254",
      "0.0.0.0",
      "100.64.0.1",
      "::1",
      "fd00::1",
      "fe80::1",
      "::ffff:127.0.0.1",
    ])
      expect(isPublicAddress(ip), ip).toBe(false);
    for (const ip of ["160.79.104.10", "172.32.0.1", "2606:4700::1"]) expect(isPublicAddress(ip), ip).toBe(true);
  });
});

describe("K-1514 上限", () => {
  it("K1514-UNIT-011 createWindowLimiter：窓の中は max まで・窓を過ぎると戻る・鍵ごと・表は 10,000 鍵まで", () => {
    let t = 1_000_000;
    const now = () => t;
    const l = createWindowLimiter(2, 60_000, now);
    expect([l.take("a"), l.take("a"), l.take("a")]).toEqual([true, true, false]);
    expect(l.take("b")).toBe(true);
    t += 60_001;
    expect(l.take("a")).toBe(true);
    for (let i = 0; i < 10_001; i++) l.take(`k${i}`);
    expect(l.size()).toBeLessThanOrEqual(10_000);
  });
});
