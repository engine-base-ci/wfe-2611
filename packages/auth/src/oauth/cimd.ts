// K-1514 AI の身元（CIMD・Client ID Metadata Document）。client_id が https の URL なら、その URL の文書が身元。
//   外へ取りに行くのは関門 C1（apps/api の行為 oauth.cimd）だけ。この部品は fetch を持たず、CimdFetch を受けるだけ

/** 番地の字の種類（node:net の isIP と同じ 0・4・6）。関門 C1 の禁じ手 node:net を読まずに、字の形だけで決める。
 *  4：10 進の 4 つ組（先頭の 0 は不可）。6：「:」を含み、URL の読み手が IPv6 の番地として読める字（区域の %… は呼び手が外す） */
const V4_OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
const V4_TEXT = new RegExp(`^${V4_OCTET}(?:\\.${V4_OCTET}){3}$`);
function isIP(s: string): 0 | 4 | 6 {
  if (V4_TEXT.test(s)) return 4;
  if (!s.includes(":") || /[^0-9a-fA-F:.]/.test(s)) return 0;
  try {
    return new URL(`http://[${s}]/`).hostname.length > 2 ? 6 : 0;
  } catch {
    return 0;
  }
}

/** 取りに行った答え（null は外に出られなかった：時間切れ・内側の番地・関門が止めた） */
export type CimdFetch = (url: string) => Promise<{ status: number; contentType: string; body: string } | null>;

/** 体（Request・Response の body）を上限のバイトまで読む。無ければ ""・超えたら読むのを止めて null（口の体と CIMD の文書で共通） */
export async function readBodyCapped(body: ReadableStream<Uint8Array> | null, max: number): Promise<string | null> {
  if (!body) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** 文書の体の上限（バイト） */
export const CIMD_MAX_BYTES = 5120;

/** https・道あり（「/」だけは不可）・@ # ? 無し・ポートは既定だけ・名前が IP の字でない */
export function isCimdClientId(id: string): boolean {
  if (!id.startsWith("https://") || /[@#?\s]/.test(id)) return false;
  let u: URL;
  try {
    u = new URL(id);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.port !== "" || u.username !== "" || u.password !== "") return false;
  // 書いた字に「:ポート」があれば（既定の 443 でも）断る
  const authority = id.slice("https://".length).split("/")[0] ?? "";
  if (authority.includes(":")) return false;
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (host === "" || isIP(host) !== 0) return false;
  return u.pathname.length > 1;
}

const CONTROL = /\p{Cc}/gu; // U+0000–001F・U+007F–009F
const NAME_MAX = 100;

export type CimdParsed =
  { ok: true; name: string; uri: string | null; redirectUris: string[] } | { ok: false; reason: string };

/** 文書の決まり：JSON・client_id が URL と字のまま同じ・redirect_uris が 1〜5 個の字・token_endpoint_auth_method は無いか none。
 *  client_name は制御文字と前後の空白を落として 100 字（コードポイント）に切る。無い・空なら URL の名前（host） */
export function parseCimd(url: string, body: string): CimdParsed {
  let doc: unknown;
  try {
    doc = JSON.parse(body);
  } catch {
    return { ok: false, reason: "JSON でない" };
  }
  if (typeof doc !== "object" || doc === null || Array.isArray(doc)) return { ok: false, reason: "形が違う" };
  const d = doc as Record<string, unknown>;
  if (d["client_id"] !== url) return { ok: false, reason: "client_id が URL と違う" };
  const uris = d["redirect_uris"];
  if (
    !Array.isArray(uris) ||
    uris.length < 1 ||
    uris.length > 5 ||
    !uris.every((x) => typeof x === "string" && x !== "")
  )
    return { ok: false, reason: "redirect_uris の形が違う" };
  const method = d["token_endpoint_auth_method"];
  if (method !== undefined && method !== "none")
    return { ok: false, reason: "token_endpoint_auth_method が none でない" };
  const raw = typeof d["client_name"] === "string" ? d["client_name"] : "";
  const cleaned = [...raw.replace(CONTROL, "").trim()].slice(0, NAME_MAX).join("").trim();
  const name = cleaned || new URL(url).hostname;
  const uri = typeof d["client_uri"] === "string" && d["client_uri"] !== "" ? d["client_uri"] : null;
  return { ok: true, name, uri, redirectUris: uris as string[] };
}

// ---- 公開の番地か（SSRF の守り）。内側の番地を 1 つでも指せば取りに行かない ----
const V4_PRIVATE: readonly [number, number][] = [
  [0x0a000000, 8], // 10/8
  [0xac100000, 12], // 172.16/12
  [0xc0a80000, 16], // 192.168/16
  [0x7f000000, 8], // 127/8
  [0xa9fe0000, 16], // 169.254/16
  [0x00000000, 8], // 0/8
  [0x64400000, 10], // 100.64/10
];

function v4ToInt(ip: string): number {
  return ip.split(".").reduce((a, o) => a * 256 + Number(o), 0);
}

function v4Public(ip: string): boolean {
  const n = v4ToInt(ip);
  return !V4_PRIVATE.some(([net, bits]) => Math.floor(n / 2 ** (32 - bits)) === Math.floor(net / 2 ** (32 - bits)));
}

/** IPv6 の 16 バイト（:: を開き、末尾の IPv4 も読む）。読めなければ null */
function v6Bytes(ip: string): number[] | null {
  let s = ip.toLowerCase().split("%")[0] ?? "";
  const tail: number[] = [];
  // 末尾の IPv4 は最後の「:」の後ろ。外から来る字なので正規表現でなく切って読む（CodeQL js/polynomial-redos）
  const v4 = s.slice(s.lastIndexOf(":") + 1);
  if (v4.includes(".")) {
    if (isIP(v4) !== 4) return null;
    tail.push(...v4.split(".").map(Number));
    s = `${s.slice(0, s.length - v4.length)}0:0`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const part = (x: string) => (x === "" ? [] : x.split(":"));
  const head = part(halves[0] ?? "");
  const rest = halves.length === 2 ? part(halves[1] ?? "") : [];
  const fill = 8 - head.length - rest.length;
  if (fill < 0 || (halves.length === 1 && fill !== 0)) return null;
  const groups = [...head, ...Array<string>(fill).fill("0"), ...rest];
  const bytes = groups.flatMap((g) => {
    const v = parseInt(g, 16);
    return [(v >> 8) & 0xff, v & 0xff];
  });
  if (tail.length) bytes.splice(12, 4, ...tail);
  return bytes.length === 16 ? bytes : null;
}

export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip.split("%")[0] ?? "");
  if (kind === 4) return v4Public(ip);
  if (kind !== 6) return false;
  const b = v6Bytes(ip);
  if (!b) return false;
  if (b.every((x) => x === 0)) return false; // ::
  if (b.slice(0, 15).every((x) => x === 0) && b[15] === 1) return false; // ::1
  if ((b[0]! & 0xfe) === 0xfc) return false; // fc00::/7
  if (b[0] === 0xfe && (b[1]! & 0xc0) === 0x80) return false; // fe80::/10
  // IPv4 を包んだ形（::ffff:a.b.c.d・::a.b.c.d）は中の IPv4 で決める
  if (b.slice(0, 10).every((x) => x === 0) && ((b[10] === 0xff && b[11] === 0xff) || (b[10] === 0 && b[11] === 0)))
    return v4Public(b.slice(12).join("."));
  return true;
}
