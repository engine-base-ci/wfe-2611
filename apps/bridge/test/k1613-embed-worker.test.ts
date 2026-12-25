// K-1613 のうち、Bridge の 2 つの仕事（apps/bridge/src/embed/worker.ts）の試験：
//   (a) チケットの埋め込みを作って書く（POST /bridge/embeddings/take → POST /bridge/embeddings）
//   (b) 検索語の専用の取り口（POST /bridge/embedding-queries/take。答えは次の問い合わせの results に載せる。今の仕事の列とは別の道）
//   行 ID（K1613-BRG-04x）は 11_tickets/K-1613.md の表の行と 1 対 1。Kaname と置き場は偽のサーバー（k1613-fakes.ts）、実行の部品は作り物。
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UNSUPPORTED_TEXT, type Engine } from "../src/embed/engine";
import { CHUNK_CHARS, DOC_PREFIX, QUERY_PREFIX } from "../src/embed/text";
import { startEmbedWorker, type EmbedWorker } from "../src/embed/worker";
import { DIM, MODEL_KEY, putManifest, sha, startFakeHost, waitFor, type FakeHost } from "./k1613-fakes";

const TOKEN = "kpc_k1613worker_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const TID = "00000000-0000-4000-8000-000000161301";
const QID = "00000000-0000-4000-8000-000000161302";
let h: FakeHost;
let dir: string;
let w: EmbedWorker | null;
let seenTexts: string[];
let engines: number;
const unit = (i: number): number[] => Array.from({ length: DIM }, (_, k) => (k === i % DIM ? 1 : 0));
/** 作り物の実行の部品。works が false なら「この PC では動かせない」 */
const makeEngine = (works: boolean) => (): Engine => {
  engines += 1;
  let state: ReturnType<Engine["state"]> = { state: "idle" };
  return {
    embed: async (texts) => {
      seenTexts.push(...texts);
      state = works ? { state: "ready", backend: "native" } : { state: "unsupported", reason: UNSUPPORTED_TEXT };
      return works ? texts.map((_, i) => unit(i)) : null;
    },
    state: () => state,
  };
};
const start = (o: { works?: boolean; token?: () => string | null } = {}) =>
  (w = startEmbedWorker({
    apiBase: h.base,
    token: o.token ?? (() => TOKEN),
    dir,
    makeEngine: makeEngine(o.works ?? true),
    queryWaitSec: 0,
    minWaitMs: 20,
    modelRetryMs: 60,
  }));
const ready = () => putManifest(h, [{ name: "tokenizer.json", path: "tokenizer.json", body: Buffer.from("{}") }]);

beforeEach(async () => {
  h = await startFakeHost();
  dir = mkdtempSync(join(tmpdir(), "k1613-worker-"));
  w = null;
  seenTexts = [];
  engines = 0;
});
afterEach(async () => {
  w?.stop();
  await new Promise((r) => setTimeout(r, 80));
  await h.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("K-1613 Bridge の 2 つの仕事", () => {
  it("K1613-BRG-040 モデルがまだ配られていない：受け取る元も検索語も取りに行かない・実行の部品を作らない・自己診断は赤にしない", async () => {
    start();
    expect(await waitFor(() => h.api("embedding-model").length >= 2)).toBe(true);
    expect(h.api("embeddings/take")).toEqual([]);
    expect(h.api("embedding-queries/take")).toEqual([]);
    expect(engines).toBe(0);
    const c = w!.health();
    expect(c.name).toBe("検索のモデル");
    expect(c.ok).toBe(true);
    expect(c.detail).toContain("まだ");
  });

  it("K1613-BRG-041 まだつないでいない（PC の印が無い）：Kaname に 1 回も聞かない", async () => {
    ready();
    start({ token: () => null });
    await new Promise((r) => setTimeout(r, 200));
    expect(h.hits).toEqual([]);
  });

  it("K1613-BRG-042 チケットの埋め込み：受け取った文を切り、文書の頭を付けて作り、切れ端の数だけのベクトルを指紋と一緒に書く", async () => {
    ready();
    const text = `K1613 見積を出す\n${"本文".repeat(CHUNK_CHARS)}`; // 2000 字あまり → 3 つに切れる
    h.targets.push([{ ticket_id: TID, content_hash: sha(text), text }]);
    start();
    expect(await waitFor(() => h.api("embeddings").length >= 1)).toBe(true);
    const put = h.api("embeddings")[0]!;
    expect(put.method).toBe("POST");
    expect(put.sid).toBe(TOKEN);
    expect(put.body).toMatchObject({ ticket_id: TID, model_key: MODEL_KEY, content_hash: sha(text) });
    const vectors = put.body!["vectors"] as number[][];
    expect(vectors).toHaveLength(3);
    expect(vectors.every((v) => v.length === DIM)).toBe(true);
    expect(Object.keys(put.body!).sort()).toEqual(["content_hash", "model_key", "ticket_id", "vectors"]);
    const docs = seenTexts.filter((t) => t.startsWith(DOC_PREFIX));
    expect(docs).toHaveLength(3);
    expect(docs.map((t) => t.slice(DOC_PREFIX.length)).join("")).toBe(text);
    expect(h.api("embeddings/take")[0]!.body).toMatchObject({ model_key: MODEL_KEY });
    expect(w!.health()).toMatchObject({ name: "検索のモデル", ok: true });
  });

  it("K1613-BRG-043 検索語の取り口：受け取った検索語に検索語の頭を付けて作り、次の問い合わせの results に id とベクトルを載せて返す", async () => {
    ready();
    h.queries.push([{ id: QID, text: "去年揉めた取引先" }]);
    start();
    const withResult = () =>
      h.api("embedding-queries/take").find((x) => Array.isArray(x.body?.["results"]) && x.body!["results"].length > 0);
    expect(await waitFor(() => withResult() !== undefined)).toBe(true);
    const results = withResult()!.body!["results"] as { id: string; vector: number[] | null }[];
    expect(results).toHaveLength(1);
    expect(results[0]!.id).toBe(QID);
    expect(results[0]!.vector).toHaveLength(DIM);
    expect(seenTexts).toContain(`${QUERY_PREFIX}去年揉めた取引先`);
    expect(h.api("embedding-queries/take")[0]!.body).toMatchObject({ model_key: MODEL_KEY });
    // 同じ答えを 2 度は送らない
    await new Promise((r) => setTimeout(r, 150));
    expect(
      h.api("embedding-queries/take").filter((x) => ((x.body?.["results"] as unknown[]) ?? []).length > 0),
    ).toHaveLength(1);
  });

  it("K1613-BRG-044 この PC では動かせない：受け取った検索語には「作れなかった」（vector null）を返し、以後は取りに行かない。ベクトルは書かない。自己診断に出す", async () => {
    ready();
    h.queries.push([{ id: QID, text: "作れない問い" }]);
    const text = "K1613 作れないチケット";
    h.targets.push([{ ticket_id: TID, content_hash: sha(text), text }]);
    start({ works: false });
    const nulls = () =>
      h
        .api("embedding-queries/take")
        .flatMap((x) => (x.body?.["results"] as { id: string; vector: unknown }[] | undefined) ?? []);
    expect(await waitFor(() => nulls().length >= 1)).toBe(true);
    expect(nulls()).toEqual([{ id: QID, vector: null }]);
    expect(await waitFor(() => w!.health().ok === false)).toBe(true);
    expect(w!.health().detail).toBe(UNSUPPORTED_TEXT);
    await new Promise((r) => setTimeout(r, 150));
    const q = h.api("embedding-queries/take").length;
    const t = h.api("embeddings/take").length;
    await new Promise((r) => setTimeout(r, 250));
    expect(h.api("embedding-queries/take").length).toBe(q);
    expect(h.api("embeddings/take").length).toBe(t);
    expect(h.api("embeddings")).toEqual([]);
  });

  it("K1613-BRG-045 Kaname の使用中のモデルが替わった（model_ok が false）：作るのをやめて、モデルを聞き直す", async () => {
    ready();
    h.modelOk = false;
    start();
    expect(await waitFor(() => h.api("embedding-model").filter((x) => !x.path.includes("?file=")).length >= 2)).toBe(
      true,
    );
    expect(h.api("embeddings")).toEqual([]);
  });

  it("K1613-BRG-046 書こうとしたら中身が変わっていた（state stale）・書く口が落ちた：誤りにせず次へ進む（同じ回でやり直さない）", async () => {
    ready();
    h.writeState = "stale";
    const a = "K1613 一つ目";
    const b = "K1613 二つ目";
    h.targets.push([
      { ticket_id: TID, content_hash: sha(a), text: a },
      { ticket_id: QID, content_hash: sha(b), text: b },
    ]);
    start();
    expect(await waitFor(() => h.api("embeddings").length >= 2)).toBe(true);
    expect(h.api("embeddings").map((x) => x.body!["ticket_id"])).toEqual([TID, QID]);
    expect(w!.health().ok).toBe(true);
  });

  it("K1613-BRG-047 PC の印が通らなくなった（401）：静かに止まり、間を置いて聞き直すだけ（作らない・書かない）", async () => {
    ready();
    h.gone = true;
    start();
    expect(await waitFor(() => h.api("embedding-model").length >= 2)).toBe(true);
    expect(h.api("embeddings/take")).toEqual([]);
    expect(h.api("embedding-queries/take")).toEqual([]);
  });

  it("K1613-BRG-048 止めた後は Kaname に聞かない", async () => {
    ready();
    start();
    expect(await waitFor(() => h.api("embeddings/take").length >= 1)).toBe(true);
    w!.stop();
    await new Promise((r) => setTimeout(r, 120));
    const n = h.hits.length;
    await new Promise((r) => setTimeout(r, 200));
    expect(h.hits.length).toBe(n);
  });
});
