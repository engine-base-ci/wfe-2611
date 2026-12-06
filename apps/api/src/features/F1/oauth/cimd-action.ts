// K-1514 CIMD の文書を取りに行く行為 oauth.cimd（関門 C1 の executeAction だけが外へ出る）。運営のテナントの文脈で呼び、証跡は関門が残す。
//   宛先は client_id の URL だけ・行き先の名前を引いた IP が 1 つでも公開の番地でなければ取りに行かない（SSRF の守り）・
//   関門の 5 秒で切る・転送（3xx）は追わない・体は 5,120 バイトまで（超えたら status 413 として返す）・書かない
import { lookup as dnsLookupAll } from "node:dns/promises";
import type { ActionGateway } from "@kaname/actions";
import { CIMD_MAX_BYTES, isCimdClientId, isPublicAddress, type CimdFetch } from "@kaname/auth";
import type { TenantContext } from "@kaname/db/context";
import { OPS_TENANT_ID } from "@kaname/db/id";

export const CIMD_ACTION = "oauth.cimd";
const OPS_CTX: TenantContext = { tenantId: OPS_TENANT_ID, userId: null, role: "anonymous" };

/** 名前 → IP の並び（試験の差し込み口・既定は node:dns の lookup(host, { all: true })） */
export type DnsLookup = (host: string) => Promise<string[]>;
export const defaultDnsLookup: DnsLookup = async (host) =>
  (await dnsLookupAll(host, { all: true })).map((a) => a.address);

interface CimdAnswer {
  status: number;
  contentType: string;
  body: string;
}

/** 体を上限まで読む。超えたら null */
async function readCapped(res: Response, max: number): Promise<string | null> {
  if (!res.body) return "";
  const reader = res.body.getReader();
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

/** 行為を関門 C1 に登録する（1 回だけ） */
export function registerCimd(gateway: ActionGateway, lookup: DnsLookup): void {
  gateway.register<CimdAnswer>(CIMD_ACTION, async (input, tools) => {
    const url = String(input["url"] ?? "");
    if (!isCimdClientId(url)) throw new Error("身元の URL の形が違う");
    const ips = await lookup(new URL(url).hostname);
    if (!ips.length || !ips.every(isPublicAddress)) throw new Error("行き先が公開の番地でない");
    const res = await tools.fetch(url, {
      method: "GET",
      headers: { accept: "application/json" },
      redirect: "manual",
      signal: tools.signal,
    });
    const contentType = res.headers.get("content-type") ?? "";
    const body = await readCapped(res, CIMD_MAX_BYTES);
    if (body === null) return { status: 413, contentType, body: "" };
    return { status: res.status, contentType, body };
  });
}

/** packages/auth の口に渡す取りに行き。関門が done でなければ null（外に出られなかった） */
export function cimdFetcher(gateway: ActionGateway): CimdFetch {
  return async (url) => {
    let host: string;
    try {
      host = new URL(url).hostname;
    } catch {
      return null;
    }
    const out = await gateway.executeAction<CimdAnswer>(
      { actionRef: CIMD_ACTION, input: { url }, destination: host },
      OPS_CTX,
    );
    return out.status === "done" && out.output ? out.output : null;
  };
}
