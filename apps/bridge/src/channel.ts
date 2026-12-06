// 開発用と本番の Bridge を分ける（K-1511・D-191.3）：つなぎ先・この PC の口・保存場所・名前。
//   本番＝配布物（isPackaged）。環境変数で入れ替えない。本番はこの PC の中（127.0.0.1・localhost）にはつながない。
//   本番のつなぎ先は 環境変数（staging で人が確かめるとき）→ 組み込み（package.json の kaname の欄・配る道が書く）の順。
//   どちらも無い・https でない・この PC の中を指すときは、開発用に黙って倒さず ok false と理由を返す
import type { BridgeEnvKey } from "./env";

export type Channel = "prod" | "dev";
export const PROD_PORT = 38617;
export const DEV_PORT = 38618;

export interface Target {
  channel: Channel;
  apiBase: string;
  webBase: string;
  webOrigins: string[];
  port: number;
  appName: string;
  dataDirName: string;
}
export type TargetResult = { ok: true; target: Target } | { ok: false; reason: string };
type Env = (k: BridgeEnvKey) => string | undefined;

export const TARGET_MISSING = "本番の Bridge のつなぎ先が組み込まれていません。Kaname の画面から入れ直してください";
export const TARGET_LOOPBACK = "本番の Bridge は、この PC の中（127.0.0.1・localhost）にはつなぎません";
export const TARGET_NOT_HTTPS = "本番の Bridge のつなぎ先は https で始まる必要があります";
export const TARGET_BAD = "本番の Bridge のつなぎ先が URL の形ではありません";

const DEV = {
  apiBase: "http://127.0.0.1:3011",
  webBase: "http://127.0.0.1:3124",
  webOrigins: ["http://127.0.0.1:3124", "http://localhost:3124", "http://127.0.0.1:3123"],
  appName: "Kaname Bridge（開発用）",
  dataDirName: "Kaname Bridge Dev",
} as const;
const PROD_NAME = "Kaname Bridge";

export function channelOf(isPackaged: boolean): Channel {
  return isPackaged ? "prod" : "dev";
}

const trimSlash = (s: string): string => s.trim().replace(/\/+$/, "");
const splitOrigins = (s: string): string[] =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

/** この PC の中を指す名前（127.0.0.0/8・localhost・*.localhost・::1） */
function isLoopback(host: string): boolean {
  const h = host.toLowerCase();
  return h === "localhost" || h.endsWith(".localhost") || h === "[::1]" || h === "::1" || /^127(\.\d{1,3}){3}$/.test(h);
}

type Checked = { ok: true; url: URL } | { ok: false; reason: string };
/** 本番のつなぎ先を 1 つ読む（この順：無い→読めない→この PC の中→https でない） */
function checkProd(raw: string | undefined): Checked {
  const v = raw?.trim();
  if (!v) return { ok: false, reason: TARGET_MISSING };
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return { ok: false, reason: TARGET_BAD };
  }
  if (isLoopback(url.hostname)) return { ok: false, reason: TARGET_LOOPBACK };
  if (url.protocol !== "https:") return { ok: false, reason: TARGET_NOT_HTTPS };
  return { ok: true, url };
}
const valueOf = (u: URL): string => trimSlash(`${u.origin}${u.pathname}`);
const isRecord = (m: unknown): m is Record<string, unknown> => typeof m === "object" && m !== null && !Array.isArray(m);
const strOf = (m: Record<string, unknown>, k: string): string | undefined =>
  typeof m[k] === "string" ? (m[k] as string) : undefined;

/** 本番で受ける画面の出どころ：https でこの PC の中でない字だけ */
function prodOrigins(list: unknown[]): string[] {
  return list
    .filter((x): x is string => typeof x === "string")
    .map((x) => checkProd(x))
    .filter((c): c is { ok: true; url: URL } => c.ok)
    .map((c) => c.url.origin);
}

function devTarget(env: Env): Target {
  const origins = env("KANAME_WEB_ORIGINS");
  return {
    channel: "dev",
    apiBase: trimSlash(env("KANAME_API_BASE") ?? DEV.apiBase),
    webBase: trimSlash(env("KANAME_WEB_BASE") ?? DEV.webBase),
    webOrigins: origins !== undefined ? splitOrigins(origins) : [...DEV.webOrigins],
    port: DEV_PORT,
    appName: DEV.appName,
    dataDirName: DEV.dataDirName,
  };
}

function prodTarget(meta: unknown, env: Env): TargetResult {
  const m = isRecord(meta) ? meta : {};
  const api = checkProd(env("KANAME_API_BASE") ?? strOf(m, "api_base"));
  if (!api.ok) return api;
  const web = checkProd(env("KANAME_WEB_BASE") ?? strOf(m, "web_base"));
  if (!web.ok) return web;
  const envOrigins = env("KANAME_WEB_ORIGINS");
  const listed: unknown[] =
    envOrigins !== undefined ? splitOrigins(envOrigins) : Array.isArray(m["web_origins"]) ? m["web_origins"] : [];
  const origins = prodOrigins(listed);
  return {
    ok: true,
    target: {
      channel: "prod",
      apiBase: valueOf(api.url),
      webBase: valueOf(web.url),
      webOrigins: origins.length ? origins : [web.url.origin],
      port: PROD_PORT,
      appName: PROD_NAME,
      dataDirName: PROD_NAME,
    },
  };
}

/** つなぎ先・口・保存場所・名前を決める。meta は package.json の kaname の欄（外から来た値として読む） */
export function targetOf(channel: Channel, meta: unknown, env: Env): TargetResult {
  return channel === "dev" ? { ok: true, target: devTarget(env) } : prodTarget(meta, env);
}
