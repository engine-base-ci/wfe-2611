// K-1613 の試験の道具：「Kaname の代わり」と「モデルの置き場の代わり」を 1 つの手元のサーバー（node:http・127.0.0.1）で立てる。
//   口：GET /api/v1/bridge/embedding-model（?file= つきも。頭 x-bridge-model-sha256 で名乗った指紋が今のモデルと同じなら受け取り先なし）・POST /api/v1/bridge/embeddings/take・POST /api/v1/bridge/embeddings・
//       POST /api/v1/bridge/embedding-queries/take。置き場：GET /dl/<名前>（Range に 206 で答える。cut で途中で切る・ignoreRange で Range を無視する）。
//   呼ばれた道すじ・頭（Range・PC の印）・体を全部貯める。本物の網にもモデルにも触らない。
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";

export const sha = (b: Buffer | string): string => createHash("sha256").update(b).digest("hex");
export const MODEL_KEY = "ruri-v3-310m-int8";
export const DIM = 8;

export interface Hit {
  method: string;
  path: string;
  range: string | null;
  sid: string | null;
  /** 「もう受け取ってある」と名乗った目録の指紋の頭（x-bridge-model-sha256）。無ければ null */
  held: string | null;
  body: Record<string, unknown> | null;
}
export interface Target {
  ticket_id: string;
  content_hash: string;
  text: string;
}
export interface FakeHost {
  base: string;
  hits: Hit[];
  /** 置き場のファイル（名前 → 中身） */
  blobs: Map<string, Buffer>;
  /** 使用中のモデルの行。artifact が null＝まだ配っていない */
  model: { key: string; dim: number; artifact: { name: string; sha256: string } | null };
  /** この名前は、この数のバイトを送った所で 1 回だけ切る */
  cut: Map<string, number>;
  /** 置き場が Range を無視して頭から 200 で返す */
  ignoreRange: boolean;
  /** 受け取る元（呼ばれるたびに 1 組取り出す。空なら []） */
  targets: Target[][];
  /** 検索語（呼ばれるたびに 1 組取り出す。空なら []） */
  queries: { id: string; text: string }[][];
  modelOk: boolean;
  /** ベクトルを書く口の答えの state */
  writeState: string;
  /** PC の印が通らない（どの口も 401） */
  gone: boolean;
  /** 名乗りに関わらず、目録の受け取り先なし（url が null）で答える（形の誤りの試験） */
  noUrl: boolean;
  dl: () => Hit[];
  api: (path: string) => Hit[];
  close: () => Promise<void>;
}

/** 目録（JSON の字）を作って置き場に置き、モデルの行の artifact をそれに向ける */
export function putManifest(
  h: FakeHost,
  files: { name: string; path: string; body: Buffer; sha256?: string; size?: number }[],
  o: { name?: string; key?: string; dtype?: string } = {},
): string {
  const name = o.name ?? "ruri-v3-310m-int8.json";
  for (const f of files) h.blobs.set(f.name, f.body);
  const raw = JSON.stringify({
    key: o.key ?? MODEL_KEY,
    dtype: o.dtype ?? "q8",
    files: files.map((f) => ({
      name: f.name,
      path: f.path,
      sha256: f.sha256 ?? sha(f.body),
      size: f.size ?? f.body.length,
    })),
  });
  h.blobs.set(name, Buffer.from(raw, "utf8"));
  h.model.artifact = { name, sha256: sha(raw) };
  return raw;
}

export async function startFakeHost(): Promise<FakeHost> {
  const hits: Hit[] = [];
  let base = "";
  const h: FakeHost = {
    base: "",
    hits,
    blobs: new Map(),
    model: { key: MODEL_KEY, dim: DIM, artifact: null },
    cut: new Map(),
    ignoreRange: false,
    targets: [],
    queries: [],
    modelOk: true,
    writeState: "written",
    gone: false,
    noUrl: false,
    dl: () => hits.filter((x) => x.path.startsWith("/dl/")),
    api: (path) => hits.filter((x) => x.path.split("?")[0] === `/api/v1/bridge/${path}`),
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", base);
      const hit: Hit = {
        method: req.method ?? "",
        path: req.url ?? "",
        range: typeof req.headers["range"] === "string" ? req.headers["range"] : null,
        sid: typeof req.headers["x-bridge-session"] === "string" ? req.headers["x-bridge-session"] : null,
        held: typeof req.headers["x-bridge-model-sha256"] === "string" ? req.headers["x-bridge-model-sha256"] : null,
        body: raw ? (JSON.parse(raw) as Record<string, unknown>) : null,
      };
      hits.push(hit);
      const send = (data: unknown, status = 200) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(status >= 400 ? data : { data }));
      };
      if (url.pathname.startsWith("/dl/")) {
        const name = decodeURIComponent(url.pathname.slice(4));
        const blob = h.blobs.get(name);
        if (!blob) return send({ error: "not_found" }, 404);
        const m = !h.ignoreRange && hit.range ? /^bytes=(\d+)-$/.exec(hit.range) : null;
        const from = m ? Number(m[1]) : 0;
        if (m && from >= blob.length) {
          res.writeHead(416, { "content-range": `bytes */${blob.length}` });
          return res.end();
        }
        const rest = blob.subarray(from);
        res.writeHead(m ? 206 : 200, {
          "content-length": String(rest.length),
          ...(m ? { "content-range": `bytes ${from}-${blob.length - 1}/${blob.length}` } : {}),
        });
        const cutAt = h.cut.get(name);
        if (cutAt !== undefined && cutAt < rest.length) {
          h.cut.delete(name);
          res.write(rest.subarray(0, cutAt));
          setTimeout(() => res.destroy(), 60);
          return;
        }
        return res.end(rest);
      }
      if (h.gone) return send({ error: "unauthenticated", code: "UNAUTHENTICATED" }, 401);
      if (url.pathname === "/api/v1/bridge/embedding-model") {
        const file = url.searchParams.get("file");
        const a = h.model.artifact;
        if (file !== null) {
          if (!a) return send({ error: "not_found", code: "NOT_FOUND" }, 404);
          return send({
            key: h.model.key,
            dim: h.model.dim,
            artifact: null,
            file: { name: file, url: `${base}/dl/${encodeURIComponent(file)}` },
          });
        }
        return send({
          key: h.model.key,
          dim: h.model.dim,
          // 本物の口と同じ：名乗った指紋が今のモデルと同じなら、受け取り先なし（url が null）で答える
          artifact: a
            ? {
                name: a.name,
                url:
                  h.noUrl || (hit.held ?? "").split(",").includes(a.sha256)
                    ? null
                    : `${base}/dl/${encodeURIComponent(a.name)}`,
                sha256: a.sha256,
              }
            : null,
          file: null,
        });
      }
      if (url.pathname === "/api/v1/bridge/embeddings/take")
        return send({ targets: h.modelOk ? (h.targets.shift() ?? []) : [], model_ok: h.modelOk, next_ms: 20 }, 201);
      if (url.pathname === "/api/v1/bridge/embeddings") return send({ state: h.writeState }, 201);
      if (url.pathname === "/api/v1/bridge/embedding-queries/take")
        return send({ queries: h.modelOk ? (h.queries.shift() ?? []) : [], model_ok: h.modelOk, next_ms: 0 }, 201);
      return send({ error: "not_found" }, 404);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const a = server.address();
  base = `http://127.0.0.1:${typeof a === "object" && a ? a.port : 0}`;
  h.base = base;
  return h;
}

/** cond が真になるまで待つ（最大 ms）。なったかを返す */
export async function waitFor(cond: () => boolean, ms = 4000): Promise<boolean> {
  const t0 = Date.now();
  while (!cond() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 20));
  return cond();
}
