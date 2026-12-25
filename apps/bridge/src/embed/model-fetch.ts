// 検索のモデルを受け取る道（K-1613・D-193.6）。Bridge の本体の受け取り（update.ts）と違い、モデルは大きい（約 317 MB）ので、
// 途中で切れたら受け取った分（<名前>.part）を残し、次は続き（Range: bytes=<受け取った分>-）から取り直す。
//   1. Kaname の口 GET /api/v1/bridge/embedding-model に聞く。artifact が null＝まだ配っていない → 何もしない（誤りにしない・記録は残す）
//   2. artifact（目録の JSON）を受け取り、指紋がモデルの行の sha256 と合うかを確かめる。目録は中のファイルの名前・置く道・指紋・大きさ
//   3. 中のファイルごとに、受け取る直前に口（?file=<名前>）へ受け取り先を聞き（期限つきの URL が切れないように）、受け取って指紋と大きさを確かめる
//   4. 全部そろったら、目録の指紋を印（.manifest）に書く。次からは印と大きさだけを見て、受け取り直さない
//   5. もう受け取ってある PC は、聞く時に手元の印の指紋を頭 x-bridge-model-sha256 に載せる（印が在り、ファイルが全部その大きさで在る物だけ）。
//      Kaname は指紋が今のモデルと同じなら置き場（GitHub）を引かず、受け取り先なし（artifact.url が null）で答える
// 中身の誤り（指紋・大きさ・目録の形）は受け取った物を消して投げる（中途半端な物を使わない）。網が切れただけなら .part を残して投げる。
// 置く道は目録の path（英数字と . _ - の名前を / でつないだもの）だけ。道の外へ出る path は目録ごと捨てる
import { createHash } from "node:crypto";
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statfsSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { BRIDGE_UA } from "../ua";

/** 1 つのファイルの受け取りの上限（60 分。切れたら続きから） */
const FILE_TIMEOUT_MS = 60 * 60_000;
const ASK_TIMEOUT_MS = 15_000;
/** 目録の大きさの上限 */
const MANIFEST_MAX = 256 * 1024;
/** 目録に載せられるファイルの数と、1 つの大きさの上限（4 GiB） */
const FILES_MAX = 32;
const FILE_SIZE_MAX = 4 * 1024 ** 3;
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
const SHA = /^[0-9a-f]{64}$/;
const KEY = /^[a-z0-9][a-z0-9._-]{0,62}$/;
const DTYPE = /^[a-z0-9_]{1,16}$/;
const MARK = ".manifest";
/** もう受け取ってある目録の指紋を Kaname に名乗る頭（口の側は apps/api の embedding/shape.ts の HELD_HEADER と同じ名前・同じ上限） */
const HELD_HEADER = "x-bridge-model-sha256";
const HELD_MAX = 8;
export const MODEL_NONE_TEXT = "検索のモデルはまだ配られていません";

/** 中身の誤り（指紋・大きさ・目録の形）。網が切れたのとは分ける */
export class ModelContentError extends Error {
  override name = "ModelContentError";
}

export interface ModelArtifact {
  name: string;
  /** 目録の受け取り先。もう受け取ってある（名乗った指紋と同じ）時だけ null */
  url: string | null;
  sha256: string;
}
export interface ModelInfo {
  key: string;
  dim: number;
  artifact: ModelArtifact | null;
}
export interface ManifestFile {
  /** 置き場の中の名前 */
  name: string;
  /** モデルのフォルダの中の置く道（例 onnx/model_quantized.onnx） */
  path: string;
  sha256: string;
  size: number;
}
export interface Manifest {
  key: string;
  dtype: string;
  files: ManifestFile[];
}
export type Ensured = { state: "none" } | { state: "ready"; key: string; dim: number; dir: string; dtype: string };

const headers = (token: string): Record<string, string> => ({ "x-bridge-session": token, "user-agent": BRIDGE_UA });
const within = (signal: AbortSignal | undefined, ms: number): AbortSignal =>
  signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);
const okPath = (p: unknown): p is string =>
  typeof p === "string" && p.length <= 400 && p.split("/").every((seg) => NAME.test(seg) && !seg.includes(".."));

/** 置く場所の空きが足りない（受け取りを始めない・D-099.4） */
export class ModelSpaceError extends Error {
  override name = "ModelSpaceError";
}
/** 受け取る大きさに足す余白（64 MiB） */
const SPACE_MARGIN = 64 * 1024 ** 2;
export const MODEL_SPACE_TEXT = "検索のモデルを置く空きが足りません";
const freeBytesOf = (dir: string): number => {
  const s = statfsSync(dir);
  return s.bavail * s.bsize;
};

/** PC の印が通らなかった（401・403）。呼び手は静かに止まって聞き直す */
export class ModelGoneError extends Error {
  override name = "ModelGoneError";
}

/** Kaname に使用中のモデルと配る先を聞く。使用中のモデルが無ければ null。
 *  held＝もう受け取ってある目録の指紋（名乗ると、同じ指紋の時は受け取り先なし〔url が null〕で返る） */
export async function askModel(
  apiBase: string,
  token: string,
  signal?: AbortSignal,
  held: readonly string[] = [],
): Promise<ModelInfo | null> {
  const r = await fetch(`${apiBase}/api/v1/bridge/embedding-model`, {
    headers: { ...headers(token), ...(held.length ? { [HELD_HEADER]: held.join(",") } : {}) },
    signal: within(signal, ASK_TIMEOUT_MS),
  });
  if (r.status === 401 || r.status === 403) throw new ModelGoneError("PC の印が通りません");
  if (!r.ok) throw new Error(`Kaname が ${r.status}`);
  const d = ((await r.json()) as { data?: Record<string, unknown> }).data ?? {};
  const key = d["key"];
  const dim = d["dim"];
  if (key === null || key === undefined) return null;
  if (typeof key !== "string" || !KEY.test(key) || typeof dim !== "number" || !Number.isInteger(dim) || dim < 1)
    throw new ModelContentError("モデルの知らせの形が違います");
  const a = d["artifact"] as Record<string, unknown> | null | undefined;
  if (!a) return { key, dim, artifact: null };
  const { name, url, sha256 } = a;
  if (typeof name !== "string" || !NAME.test(name) || typeof sha256 !== "string" || !SHA.test(sha256))
    throw new ModelContentError("モデルの配る先の形が違います");
  // 受け取り先なしは、名乗った指紋と同じ時だけ（名乗っていない指紋で受け取り先が無いのは形の誤り）
  if (url === null && held.includes(sha256)) return { key, dim, artifact: { name, url: null, sha256 } };
  if (typeof url !== "string") throw new ModelContentError("モデルの配る先の形が違います");
  return { key, dim, artifact: { name, url: new URL(url, `${apiBase}/`).toString(), sha256 } };
}

/** 中の 1 ファイルの受け取り先を聞く（受け取る直前に呼ぶ） */
async function askFileUrl(apiBase: string, token: string, name: string, signal?: AbortSignal): Promise<string> {
  const r = await fetch(`${apiBase}/api/v1/bridge/embedding-model?file=${encodeURIComponent(name)}`, {
    headers: headers(token),
    signal: within(signal, ASK_TIMEOUT_MS),
  });
  if (r.status === 401 || r.status === 403) throw new ModelGoneError("PC の印が通りません");
  if (!r.ok) throw new Error(`Kaname が ${r.status}`);
  const f = ((await r.json()) as { data?: { file?: { url?: unknown } | null } }).data?.file;
  if (!f || typeof f.url !== "string") throw new ModelContentError("受け取り先の形が違います");
  return new URL(f.url, `${apiBase}/`).toString();
}

/** 目録の字を確かめて読む。形が違えば投げる（中のファイルを 1 つも取りに行かない） */
export function parseManifest(raw: string, key: string): Manifest {
  let j: unknown;
  try {
    j = JSON.parse(raw);
  } catch {
    throw new ModelContentError("目録を読めません");
  }
  if (!j || typeof j !== "object" || Array.isArray(j)) throw new ModelContentError("目録の形が違います");
  const o = j as Record<string, unknown>;
  if (o["key"] !== key) throw new ModelContentError("目録のモデルが使用中のモデルと違います");
  const dtype = o["dtype"] ?? "q8";
  if (typeof dtype !== "string" || !DTYPE.test(dtype)) throw new ModelContentError("目録の形が違います");
  const fs = o["files"];
  if (!Array.isArray(fs) || fs.length < 1 || fs.length > FILES_MAX) throw new ModelContentError("目録の形が違います");
  const files = fs.map((x): ManifestFile => {
    const f = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const { name, path, sha256, size } = f;
    if (typeof name !== "string" || !NAME.test(name) || name.includes("..") || !okPath(path))
      throw new ModelContentError("目録のファイルの名前が違います");
    if (typeof sha256 !== "string" || !SHA.test(sha256)) throw new ModelContentError("目録の指紋の形が違います");
    if (typeof size !== "number" || !Number.isInteger(size) || size < 1 || size > FILE_SIZE_MAX)
      throw new ModelContentError("目録の大きさの形が違います");
    return { name, path, sha256, size };
  });
  if (
    new Set(files.map((f) => f.name)).size !== files.length ||
    new Set(files.map((f) => f.path)).size !== files.length
  )
    throw new ModelContentError("目録に同じファイルが 2 つあります");
  return { key, dtype, files };
}

const hashFile = (file: string): Promise<string> =>
  new Promise((res, rej) => {
    const h = createHash("sha256");
    createReadStream(file)
      .on("data", (c) => h.update(c))
      .on("error", rej)
      .on("end", () => res(h.digest("hex")));
  });
const sizeOf = (file: string): number => (existsSync(file) ? statSync(file).size : -1);

export interface FetchOne {
  url: string;
  dest: string;
  sha256: string;
  size: number;
  signal?: AbortSignal;
  timeoutMs?: number;
}
/**
 * 1 つのファイルを受け取って dest に置く。もう在って指紋が合えば何もしない。
 * dest.part が在れば続きから（Range）。置き場が Range を聞かずに頭から返した（200）なら頭から書き直す。
 * 指紋・大きさが合わなければ受け取った物を消して ModelContentError。網が切れたら .part を残して投げる
 */
export async function fetchResumable(o: FetchOne): Promise<string> {
  if (sizeOf(o.dest) === o.size && (await hashFile(o.dest)) === o.sha256) return o.dest;
  mkdirSync(dirname(o.dest), { recursive: true });
  rmSync(o.dest, { force: true });
  const part = `${o.dest}.part`;
  let have = sizeOf(part);
  if (have > o.size || have <= 0) {
    rmSync(part, { force: true });
    have = 0;
  }
  if (have < o.size) {
    const r = await fetch(o.url, {
      headers: have > 0 ? { range: `bytes=${have}-` } : {},
      signal: within(o.signal, o.timeoutMs ?? FILE_TIMEOUT_MS),
    });
    if (r.status === 416) {
      rmSync(part, { force: true }); // 置き場の中身が替わった。次は頭から
      throw new ModelContentError("大きさが目録と合いません");
    }
    if (!r.ok || !r.body) throw new Error(`受け取れませんでした（${r.status}）`);
    // 206 で、言った所から始まる時だけ続きに足す。ほかは頭から書き直す
    const resumed = have > 0 && r.status === 206 && (r.headers.get("content-range") ?? "").startsWith(`bytes ${have}-`);
    let size = resumed ? have : 0;
    const out = createWriteStream(part, { flags: resumed ? "a" : "w" });
    const close = (): Promise<void> => new Promise((res) => out.end(() => res()));
    try {
      for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
        size += chunk.length;
        if (size > o.size) throw new ModelContentError("大きさが目録と合いません");
        if (!out.write(chunk)) await new Promise<void>((res) => out.once("drain", () => res()));
      }
    } catch (e) {
      await close(); // 受け取った分は書き切る（次は続きから）
      if (e instanceof ModelContentError) rmSync(part, { force: true });
      throw e;
    }
    await close();
    if (size !== o.size) {
      rmSync(part, { force: true });
      throw new ModelContentError("大きさが目録と合いません");
    }
  }
  if ((await hashFile(part)) !== o.sha256) {
    rmSync(part, { force: true });
    throw new ModelContentError("指紋が目録と合いません");
  }
  renameSync(part, o.dest);
  return o.dest;
}

/** 目録を受け取り、指紋をモデルの行の sha256 と比べる */
async function fetchManifest(
  m: ModelInfo & { artifact: ModelArtifact & { url: string } },
  signal?: AbortSignal,
): Promise<Manifest> {
  const r = await fetch(m.artifact.url, { signal: within(signal, ASK_TIMEOUT_MS) });
  if (!r.ok) throw new Error(`目録を受け取れませんでした（${r.status}）`);
  const raw = Buffer.from(await r.arrayBuffer());
  if (raw.length > MANIFEST_MAX) throw new ModelContentError("目録の大きさが違います");
  if (createHash("sha256").update(raw).digest("hex") !== m.artifact.sha256)
    throw new ModelContentError("目録の指紋がモデルの知らせと合いません");
  return parseManifest(raw.toString("utf8"), m.key);
}

export interface EnsureDeps {
  apiBase: string;
  /** つないだ PC の印 */
  token: string;
  /** モデルを置く場所（userData の下の models）。中にモデルの key ごとのフォルダを作る */
  dir: string;
  onNote?: (text: string) => void;
  signal?: AbortSignal;
  /** 置く場所の空きのバイト数（既定は OS に聞く。試験で差す） */
  freeBytes?: (dir: string) => number;
}
/** 印（目録の指紋と dtype）が今の目録と同じで、ファイルが全部その大きさで在るか */
function markedReady(dir: string, sha256: string): { dtype: string; files: ManifestFile[] } | null {
  try {
    const m = JSON.parse(readFileSync(join(dir, MARK), "utf8")) as {
      sha256?: string;
      dtype?: string;
      files?: ManifestFile[];
    };
    if (m.sha256 !== sha256 || typeof m.dtype !== "string" || !Array.isArray(m.files)) return null;
    return m.files.every((f) => okPath(f.path) && sizeOf(join(dir, f.path)) === f.size)
      ? { dtype: m.dtype, files: m.files }
      : null;
  } catch {
    return null; // 印が無い・読めない＝まだそろっていない（受け取りに進む）
  }
}

/** 手元にもうそろっている目録の指紋（モデルのフォルダごとの印。印が在り、ファイルが全部その大きさで在る物だけ・HELD_MAX 個まで）。
 *  置く場所がまだ無い・読めない時は空（名乗らないだけ。受け取りは今までどおり進む） */
export function heldModels(root: string): string[] {
  let names: string[];
  try {
    names = readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && KEY.test(e.name))
      .map((e) => e.name)
      .sort();
  } catch {
    return []; // 置く場所がまだ無い＝1 つも受け取っていない
  }
  const held: string[] = [];
  for (const name of names) {
    const dir = join(root, name);
    try {
      const sha256 = (JSON.parse(readFileSync(join(dir, MARK), "utf8")) as { sha256?: unknown }).sha256;
      if (typeof sha256 === "string" && SHA.test(sha256) && markedReady(dir, sha256) && !held.includes(sha256))
        held.push(sha256);
    } catch {
      continue; // 印が無い・読めないフォルダ＝そろっていない（名乗らない）
    }
    if (held.length >= HELD_MAX) break;
  }
  return held;
}

/** モデルを使える状態にする。まだ配っていなければ none（誤りにしない）。受け取れなければ投げる */
export async function ensureModel(d: EnsureDeps): Promise<Ensured> {
  const first = await askModel(d.apiBase, d.token, d.signal, heldModels(d.dir));
  // 受け取り先なしで返ったのに、そのモデルが手元にそろっていない（聞いた後にファイルが消えた・印が別の key のフォルダの物だった）：
  // 名乗らずに聞き直す（受け取り先つきで返る）
  const stale =
    first !== null &&
    first.artifact !== null &&
    first.artifact.url === null &&
    markedReady(join(d.dir, first.key), first.artifact.sha256) === null;
  const m = stale ? await askModel(d.apiBase, d.token, d.signal) : first;
  if (!m || !m.artifact) {
    d.onNote?.(MODEL_NONE_TEXT);
    return { state: "none" };
  }
  const dir = join(d.dir, m.key);
  const marked = markedReady(dir, m.artifact.sha256);
  if (marked) return { state: "ready", key: m.key, dim: m.dim, dir, dtype: marked.dtype };
  const url = m.artifact.url;
  if (url === null) throw new ModelContentError("モデルの配る先の形が違います");
  const manifest = await fetchManifest({ ...m, artifact: { ...m.artifact, url } }, d.signal);
  mkdirSync(dir, { recursive: true });
  rmSync(join(dir, MARK), { force: true });
  // もう在って中身が合う物は受け取らない。残りの大きさ（受け取りかけの分を引く）が空きに収まるかを、始める前に確かめる（D-099.4）
  const todo: ManifestFile[] = [];
  for (const f of manifest.files) {
    const dest = join(dir, f.path);
    if (sizeOf(dest) === f.size && (await hashFile(dest)) === f.sha256) continue;
    todo.push(f);
  }
  const need = todo.reduce(
    (n, f) => n + f.size - Math.min(Math.max(sizeOf(`${join(dir, f.path)}.part`), 0), f.size),
    0,
  );
  if (need > 0 && (d.freeBytes ?? freeBytesOf)(dir) < need + SPACE_MARGIN) throw new ModelSpaceError(MODEL_SPACE_TEXT);
  for (const f of todo) {
    const dest = join(dir, f.path);
    const url = await askFileUrl(d.apiBase, d.token, f.name, d.signal);
    await fetchResumable({ url, dest, sha256: f.sha256, size: f.size, ...(d.signal ? { signal: d.signal } : {}) });
  }
  writeFileSync(
    join(dir, MARK),
    JSON.stringify({ sha256: m.artifact.sha256, dtype: manifest.dtype, files: manifest.files }),
  );
  d.onNote?.("検索のモデルを受け取りました");
  return { state: "ready", key: m.key, dim: m.dim, dir, dtype: manifest.dtype };
}
