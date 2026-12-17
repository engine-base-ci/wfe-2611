// Bridge の配布物の目録（D-109）。置き場（Kaname のサーバー）に「いまの版・ファイル・指紋（sha256）・大きさ」を 1 つ書く。
//   配るのは目録に載ったファイルだけ（名前で置き場の外を指させない）。Bridge は指紋が合うときだけ入れ替える
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { publicReleaseBase } from "@kaname/config";

export const MANIFEST = "kaname-bridge.json";

export type BridgeOs = "mac" | "win";
/** universal は mac だけ（Apple シリコンと Intel の両方で動く 1 本・D-191.4） */
export type BridgeArch = "arm64" | "x64" | "universal";
/** PC の CPU（目録の universal は CPU ではない） */
export type BridgeCpu = "arm64" | "x64";
export interface ReleaseFile {
  platform: BridgeOs;
  arch: BridgeArch;
  /** app＝自分で入れ替える中身（mac は .app の zip・win はインストーラ）／installer＝人が受け取るもの（.dmg / .exe） */
  kind: "app" | "installer";
  name: string;
  sha256: string;
  size: number;
}
export interface ReleaseManifest {
  version: string;
  released_at: string;
  files: ReleaseFile[];
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,200}$/;
const VERSION = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;

/** 目録として読めるものだけ通す（壊れた目録・置き場の外を指す名前は無いものとして扱う） */
export function parseManifest(raw: unknown): ReleaseManifest | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r["version"] !== "string" || !VERSION.test(r["version"]) || !Array.isArray(r["files"])) return null;
  const files: ReleaseFile[] = [];
  for (const f of r["files"] as unknown[]) {
    const x = (f ?? {}) as Record<string, unknown>;
    const ok =
      (x["platform"] === "mac" || x["platform"] === "win") &&
      (x["arch"] === "arm64" || x["arch"] === "x64" || (x["arch"] === "universal" && x["platform"] === "mac")) &&
      (x["kind"] === "app" || x["kind"] === "installer") &&
      typeof x["name"] === "string" &&
      NAME.test(x["name"]) &&
      !x["name"].includes("..") &&
      typeof x["sha256"] === "string" &&
      /^[0-9a-f]{64}$/.test(x["sha256"]) &&
      Number.isInteger(x["size"]) &&
      (x["size"] as number) > 0;
    if (!ok) return null;
    files.push({
      platform: x["platform"],
      arch: x["arch"],
      kind: x["kind"],
      name: x["name"],
      sha256: x["sha256"],
      size: x["size"],
    } as ReleaseFile);
  }
  return { version: r["version"], released_at: typeof r["released_at"] === "string" ? r["released_at"] : "", files };
}

let cached: { base: string; at: number; m: ReleaseManifest | null } | null = null;
const CACHE_MS = 60_000;

/** 目録を読む。手元のフォルダ（開発）が先、無ければ置き場の URL（staging／本番・1 分だけ覚える） */
export async function readManifest(cfg: {
  dir?: string;
  base?: string;
}): Promise<{ m: ReleaseManifest; from: "dir" | "base" } | null> {
  if (cfg.dir) {
    try {
      const m = parseManifest(JSON.parse(readFileSync(join(cfg.dir, MANIFEST), "utf8")));
      if (m) return { m, from: "dir" };
    } catch {
      /* 目録がまだ無い＝配布していない */
    }
  }
  const base = (cfg.base ?? "").replace(/\/$/, "");
  if (!base) return null;
  if (!cached || cached.base !== base || Date.now() - cached.at > CACHE_MS) {
    let m: ReleaseManifest | null = null;
    try {
      const r = await fetch(`${base}/${MANIFEST}`, { signal: AbortSignal.timeout(5_000) });
      if (r.ok) m = parseManifest(await r.json());
    } catch {
      m = null;
    }
    cached = { base, at: Date.now(), m };
  }
  return cached.m ? { m: cached.m, from: "base" } : null;
}

/** 目録の状態（K-57）。置き場に届かない・遅い（unreachable）と、配っていない（none）を混ぜない。
 *  届かないときは覚えない（次の要求でもう一度見に行く）。壊れた目録・形が違う目録は配っていない扱い */
export type ReleaseState =
  { state: "ok"; m: ReleaseManifest; from: "dir" | "base" } | { state: "none" } | { state: "unreachable" };
/** 目録を署名つきで読むための口（K-133）。URL を返す＝その URL で読む／null＝その頭に署名を作れない（開発・置き場の外の URL）ので署名なしで読む／
 *  例外＝署名を作るのが失敗した（届かない側に倒す） */
export type ManifestSigner = (name: string, ttlSeconds: number) => Promise<string | null>;
const MANIFEST_TTL_SEC = 60;
/** publicStore：頭が公開の置き場（GitHub の Releases・D-192.10）。署名なしで読み、ok でも 404 でもない答えは「読めない」（覚えない・K-1572） */
export async function releaseState(cfg: {
  dir?: string;
  base?: string;
  sign?: ManifestSigner;
  publicStore?: boolean;
}): Promise<ReleaseState> {
  if (cfg.dir) {
    try {
      const m = parseManifest(JSON.parse(readFileSync(join(cfg.dir, MANIFEST), "utf8")));
      if (m) return { state: "ok", m, from: "dir" };
    } catch {
      /* 目録がまだ無い・壊れている＝配っていない（置き場の URL も見る） */
    }
  }
  const base = (cfg.base ?? "").replace(/\/$/, "");
  if (!base) return { state: "none" };
  if (cached && cached.base === base && Date.now() - cached.at <= CACHE_MS)
    return cached.m ? { state: "ok", m: cached.m, from: "base" } : { state: "none" };
  try {
    const signed = cfg.sign ? await cfg.sign(MANIFEST, MANIFEST_TTL_SEC) : null;
    const r = await fetch(signed ?? `${base}/${MANIFEST}`, { signal: AbortSignal.timeout(5_000) });
    if (r.status >= 500) return { state: "unreachable" };
    // 署名つきの読みが断られた（鍵の誤り・期限切れ）は「読めない」。「配っていない」に化けない（D-138.1・覚えない）。
    //   公開の置き場の 403・429（上限）も同じ（K-1572）
    if ((signed || cfg.publicStore) && !r.ok && r.status !== 404) return { state: "unreachable" };
    const m = r.ok ? parseManifest(await r.json().catch(() => null)) : null;
    cached = { base, at: Date.now(), m };
    return m ? { state: "ok", m, from: "base" } : { state: "none" };
  } catch {
    return { state: "unreachable" };
  }
}

/** 公開の置き場のファイルの受け取り先（K-1572・D-192.10）：ok＝GitHub が出す期限つきの URL／missing＝その札に無い／unreachable＝読めない */
export type PublicAsset =
  { state: "ok"; url: string; expiresAt: Date } | { state: "missing" } | { state: "unreachable" };
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const PUBLIC_ASSET_TTL_MS = 60_000;
const SE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/;
const AMZ_DATE = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/;
const utc = (m: RegExpExecArray): number => Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!);

/** 302 の先の期限：X-Amz-Date＋X-Amz-Expires、無ければ se、どちらも無ければ呼んだ時刻＋60 秒 */
function assetExpiry(q: URLSearchParams, now: number): number {
  const d = AMZ_DATE.exec(q.get("X-Amz-Date") ?? "");
  const sec = Number(q.get("X-Amz-Expires"));
  if (d && Number.isInteger(sec) && sec > 0) return utc(d) + sec * 1000;
  const se = SE.exec(q.get("se") ?? "");
  if (se) return utc(se);
  return now + PUBLIC_ASSET_TTL_MS;
}

/** 公開の置き場の {頭}/{名前} を 1 回引き（302 を追わない・頭は付けない・上限 5 秒）、302 の先（GitHub の期限つきの URL）を返す。
 *  302 の先は https・*.githubusercontent.com・人の名前なし・問い合わせの字ありのときだけ使う。答えの体は読まない */
export async function resolvePublicAsset(
  base: string,
  name: string,
  o: { fetchImpl?: typeof fetch; timeoutMs?: number; now?: () => number } = {},
): Promise<PublicAsset> {
  if (publicReleaseBase(base) === null) return { state: "unreachable" };
  if (!NAME.test(name) || name.includes("..")) return { state: "missing" };
  const at = (o.now ?? Date.now)();
  let r: Response;
  try {
    r = await (o.fetchImpl ?? globalThis.fetch)(`${base.replace(/\/$/, "")}/${encodeURIComponent(name)}`, {
      redirect: "manual",
      signal: AbortSignal.timeout(o.timeoutMs ?? 5_000),
    });
  } catch {
    return { state: "unreachable" };
  }
  // 答えの体は読まない（302 の先だけを使う）。閉じるのが失敗しても受け取りの答えは替わらないので、失敗はここで捨てる
  void r.body?.cancel().catch(() => {
    /* 体を閉じられなかった：答え（状態と 302 の先）は替わらないので扱わない */
  });
  if (r.status === 404) return { state: "missing" };
  if (!REDIRECTS.has(r.status)) return { state: "unreachable" };
  const loc = r.headers.get("location");
  if (!loc) return { state: "unreachable" };
  let u: URL;
  try {
    u = new URL(loc);
  } catch {
    return { state: "unreachable" };
  }
  const usable =
    u.protocol === "https:" &&
    u.hostname.endsWith(".githubusercontent.com") &&
    !u.username &&
    !u.password &&
    u.search.length >= 2;
  if (!usable) return { state: "unreachable" };
  const exp = assetExpiry(u.searchParams, at);
  if (exp <= at) return { state: "unreachable" };
  return { state: "ok", url: loc, expiresAt: new Date(exp) };
}

/** 自分で入れ替える中身（その OS と CPU のもの。無ければ mac は Universal・同じ OS の別の CPU は渡さない） */
export function pickUpdate(m: ReleaseManifest, os: BridgeOs, arch: BridgeCpu): ReleaseFile | null {
  const apps = m.files.filter((f) => f.platform === os && f.kind === "app");
  return (
    apps.find((f) => f.arch === arch) ?? (os === "mac" ? apps.find((f) => f.arch === "universal") : undefined) ?? null
  );
}

/** 人が受け取るインストーラ。mac は Universal → 指定の CPU → 指定が無い時だけ Apple のチップ → 先頭。
 *  指定が x64（Intel）なら arm64 は渡さない（D-191.4） */
export function pickInstaller(m: ReleaseManifest, os: BridgeOs, arch?: BridgeCpu): ReleaseFile | null {
  const xs = m.files.filter((f) => f.platform === os && f.kind === "installer");
  if (os === "mac") {
    const universal = xs.find((f) => f.arch === "universal");
    if (universal) return universal;
    if (arch) return xs.find((f) => f.arch === arch) ?? null;
  }
  return xs.find((f) => f.arch === "arm64") ?? xs[0] ?? null;
}

export function isListed(m: ReleaseManifest, name: string): ReleaseFile | null {
  return m.files.find((f) => f.name === name) ?? null;
}

/** 手元のフォルダのファイルを大きさ付きで流す。無ければ null */
export function releaseFileResponse(dir: string, name: string): Response | null {
  if (!dir || !NAME.test(name) || name.includes("..")) return null;
  try {
    const fp = join(dir, name);
    const size = statSync(fp).size;
    return new Response(createReadStream(fp) as unknown as ReadableStream, {
      headers: {
        "content-type": "application/octet-stream",
        "content-length": String(size),
        "content-disposition": `attachment; filename="${encodeURIComponent(name)}"`,
      },
    });
  } catch {
    return null;
  }
}

/** 目録が無い頃の置き方（フォルダに .dmg / .exe を置いただけ）から、配るインストーラを選ぶ。
 *  arch が x64（Intel の Mac）なら arm64 の dmg を除く。無い時は今のまま arm64 の dmg を先に */
/** 前の探し方（legacyInstaller）に落としてよい手元のフォルダ：目録のファイルが無い時だけ。在れば読めても読めなくても ""（落とさない） */
export function legacyDirOf(dir: string | undefined): string {
  return dir && !existsSync(join(dir, MANIFEST)) ? dir : "";
}

export function legacyInstaller(dir: string, os: BridgeOs, arch?: BridgeCpu): string | null {
  if (!dir) return null;
  const want = os === "mac" ? /(arm64)?\.dmg$/ : /\.exe$/;
  let files: string[];
  try {
    files = readdirSync(dir).filter((f) => want.test(f));
  } catch {
    return null;
  }
  if (os === "mac" && arch === "x64") return files.find((f) => !/arm64\.dmg$/.test(f)) ?? null;
  return files.find((f) => /arm64\.dmg$/.test(f)) ?? files[0] ?? null;
}
