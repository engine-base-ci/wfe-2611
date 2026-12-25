// K-1613「本人の PC の Bridge で埋め込みを作る」のうち、モデルを受け取る道（apps/bridge/src/embed/model-fetch.ts）の試験。
//   行 ID（K1613-BRG-0xx）は 11_tickets/K-1613.md の表の行と 1 対 1。置き場と Kaname は手元の偽のサーバー（k1613-fakes.ts）。
//   本物のモデル（約 317 MB）は受け取らない。中身は数十 KB の乱数。実装の前に流して赤を確かめない（D-128.143）。
import { randomBytes } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync as writeFile,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ModelContentError,
  askModel,
  ensureModel,
  fetchResumable,
  heldModels,
  parseManifest,
} from "../src/embed/model-fetch";
import { MODEL_KEY, DIM, putManifest, sha, startFakeHost, type FakeHost } from "./k1613-fakes";

const TOKEN = "kpc_k1613fetch_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
let h: FakeHost;
let dir: string;
let notes: string[];
const onnx = randomBytes(200_000);
const tok = Buffer.from('{"k1613":"tokenizer"}', "utf8");
const twoFiles = () => [
  { name: "model_int8.onnx", path: "onnx/model_quantized.onnx", body: onnx },
  { name: "tokenizer.json", path: "tokenizer.json", body: tok },
];
const ensure = () => ensureModel({ apiBase: h.base, token: TOKEN, dir, onNote: (t) => notes.push(t) });
const modelDir = () => join(dir, MODEL_KEY);
const allFiles = (d: string): string[] =>
  existsSync(d)
    ? readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? allFiles(join(d, e.name)) : [join(d, e.name)],
      )
    : [];

beforeEach(async () => {
  h = await startFakeHost();
  dir = mkdtempSync(join(tmpdir(), "k1613-model-"));
  notes = [];
});
afterEach(async () => {
  await h.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("K-1613 モデルを受け取る（Bridge）", () => {
  it("K1613-BRG-001 配る先がまだ無い（artifact が null）：何も受け取らず、誤りにもせず none を返す。記録は 1 行残す", async () => {
    const r = await ensure();
    expect(r).toEqual({ state: "none" });
    expect(h.dl()).toEqual([]);
    expect(h.api("embedding-model")).toHaveLength(1);
    expect(h.api("embedding-model")[0]!.sid).toBe(TOKEN);
    expect(allFiles(dir)).toEqual([]);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("まだ");
  });

  it("K1613-BRG-002 目録と中のファイルを受け取り、指紋を確かめて置く。2 回目は受け取り直さない", async () => {
    putManifest(h, twoFiles());
    const r = await ensure();
    expect(r).toEqual({ state: "ready", key: MODEL_KEY, dim: DIM, dir: modelDir(), dtype: "q8" });
    expect(readFileSync(join(modelDir(), "onnx", "model_quantized.onnx")).equals(onnx)).toBe(true);
    expect(readFileSync(join(modelDir(), "tokenizer.json")).equals(tok)).toBe(true);
    expect(allFiles(dir).filter((x) => x.endsWith(".part"))).toEqual([]);
    // ファイルごとに、受け取る直前に口へ受け取り先を聞く（期限つきの URL が切れないように）
    expect(h.hits.filter((x) => x.path.includes("?file=")).map((x) => x.path)).toEqual([
      "/api/v1/bridge/embedding-model?file=model_int8.onnx",
      "/api/v1/bridge/embedding-model?file=tokenizer.json",
    ]);
    const before = h.dl().length;
    expect(await ensure()).toEqual(r);
    expect(h.dl().length).toBe(before);
  });

  it("K1613-BRG-003 受け取りが途中で切れた：受け取った分（.part）を残して誤りにし、次は続き（Range: bytes=<受け取った分>-）から取り直して指紋が合う", async () => {
    putManifest(h, twoFiles());
    h.cut.set("model_int8.onnx", 70_000);
    await expect(ensure()).rejects.toThrow();
    const part = join(modelDir(), "onnx", "model_quantized.onnx.part");
    expect(existsSync(part)).toBe(true);
    const got = statSync(part).size;
    expect(got).toBeGreaterThan(0);
    expect(got).toBeLessThan(onnx.length);
    expect(existsSync(join(modelDir(), "onnx", "model_quantized.onnx"))).toBe(false);
    const r = await ensure();
    expect(r.state).toBe("ready");
    const again = h.dl().filter((x) => x.path === "/dl/model_int8.onnx");
    expect(again).toHaveLength(2);
    expect(again[0]!.range).toBeNull();
    expect(again[1]!.range).toBe(`bytes=${got}-`);
    expect(sha(readFileSync(join(modelDir(), "onnx", "model_quantized.onnx")))).toBe(sha(onnx));
    expect(existsSync(part)).toBe(false);
  });

  it("K1613-BRG-004 置き場が Range を無視して頭から返した（200）：続きに足さず、頭から書き直して指紋が合う", async () => {
    putManifest(h, twoFiles());
    h.cut.set("model_int8.onnx", 50_000);
    await expect(ensure()).rejects.toThrow();
    h.ignoreRange = true;
    expect((await ensure()).state).toBe("ready");
    expect(readFileSync(join(modelDir(), "onnx", "model_quantized.onnx")).equals(onnx)).toBe(true);
  });

  it("K1613-BRG-005 中のファイルの指紋が目録と違う：誤りにして、受け取った物を残さない（使える印も付けない）", async () => {
    putManifest(h, [{ ...twoFiles()[0]!, sha256: sha("別物") }, twoFiles()[1]!]);
    await expect(ensure()).rejects.toThrow(/指紋/);
    expect(allFiles(modelDir()).filter((x) => x.includes("model_quantized"))).toEqual([]);
    // 次も「使える」にはならない（同じ誤り）
    await expect(ensure()).rejects.toThrow(/指紋/);
  });

  it("K1613-BRG-006 目録の指紋がモデルの行の sha256 と違う：誤りにして、中のファイルを 1 つも取りに行かない", async () => {
    putManifest(h, twoFiles());
    h.model.artifact = { name: h.model.artifact!.name, sha256: sha("すり替えた目録") };
    await expect(ensure()).rejects.toThrow(/指紋/);
    expect(h.hits.filter((x) => x.path.includes("?file="))).toEqual([]);
    expect(allFiles(modelDir()).filter((x) => !x.endsWith(".part"))).toEqual([]);
  });

  it("K1613-BRG-007 大きさが目録と違う（多い・少ない）：誤りにして、受け取った物を残さない", async () => {
    putManifest(h, [{ ...twoFiles()[0]!, size: 1_000 }, twoFiles()[1]!]);
    await expect(ensure()).rejects.toThrow(/大きさ/);
    expect(allFiles(modelDir()).filter((x) => x.includes("model_quantized"))).toEqual([]);
    putManifest(h, [{ ...twoFiles()[0]!, size: onnx.length + 5 }, twoFiles()[1]!]);
    await expect(ensure()).rejects.toThrow(/大きさ/);
    expect(allFiles(modelDir()).filter((x) => x.includes("model_quantized"))).toEqual([]);
  });

  it("K1613-BRG-008 目録の形を確かめる：道の外へ出る path・区切りつきの name・指紋が 16 進 64 字でない・大きさが正の整数でない・key が違う・files が空は誤り", () => {
    const ok = { name: "a.onnx", path: "onnx/a.onnx", sha256: sha("a"), size: 3 };
    const man = (files: unknown, key = MODEL_KEY) => JSON.stringify({ key, dtype: "q8", files });
    expect(parseManifest(man([ok]), MODEL_KEY)).toEqual({ key: MODEL_KEY, dtype: "q8", files: [ok] });
    for (const bad of [
      man([{ ...ok, path: "../a.onnx" }]),
      man([{ ...ok, path: "/etc/a.onnx" }]),
      man([{ ...ok, path: "onnx\\a.onnx" }]),
      man([{ ...ok, name: "x/a.onnx" }]),
      man([{ ...ok, sha256: "abc" }]),
      man([{ ...ok, size: 0 }]),
      man([{ ...ok, size: 1.5 }]),
      man([ok, ok]),
      man([]),
      man([ok], "other-model"),
      "{",
      "[]",
    ])
      expect(() => parseManifest(bad, MODEL_KEY), bad).toThrow();
  });

  it("K1613-BRG-009 モデルの行の目録が替わった：中身が同じファイルは受け取り直さず、替わったファイルだけ受け取る", async () => {
    putManifest(h, twoFiles());
    await ensure();
    const tok2 = Buffer.from('{"k1613":"tokenizer v2"}', "utf8");
    putManifest(h, [twoFiles()[0]!, { name: "tokenizer.json", path: "tokenizer.json", body: tok2 }]);
    const before = h.dl().length;
    expect((await ensure()).state).toBe("ready");
    const after = h
      .dl()
      .slice(before)
      .map((x) => x.path);
    expect(after).toContain("/dl/tokenizer.json");
    expect(after).not.toContain("/dl/model_int8.onnx");
    expect(readFileSync(join(modelDir(), "tokenizer.json")).equals(tok2)).toBe(true);
  });

  it("K1613-BRG-010 fetchResumable：もう在る正しいファイルは取りに行かない。.part が目録より大きい時は捨てて頭から", async () => {
    h.blobs.set("x.bin", onnx);
    const dest = join(dir, "x.bin");
    const o = { url: `${h.base}/dl/x.bin`, dest, sha256: sha(onnx), size: onnx.length };
    await fetchResumable(o);
    await fetchResumable(o);
    expect(h.dl()).toHaveLength(1);
    rmSync(dest);
    const { writeFileSync } = await import("node:fs");
    writeFileSync(`${dest}.part`, Buffer.alloc(onnx.length + 10, 1));
    await fetchResumable(o);
    expect(h.dl()[1]!.range).toBeNull();
    expect(readFileSync(dest).equals(onnx)).toBe(true);
  });

  it("K1613-BRG-011 置く場所の空きが足りない：受け取りを始めずに誤りにする（中のファイルを 1 つも取りに行かない）。空きが足りれば受け取る", async () => {
    putManifest(h, twoFiles());
    const tight = () =>
      ensureModel({ apiBase: h.base, token: TOKEN, dir, freeBytes: () => onnx.length + tok.length - 1 });
    await expect(tight()).rejects.toThrow(/空き/);
    expect(h.hits.filter((x) => x.path.includes("?file="))).toEqual([]);
    expect(allFiles(modelDir())).toEqual([]);
    const roomy = await ensureModel({ apiBase: h.base, token: TOKEN, dir, freeBytes: () => 1024 ** 3 });
    expect(roomy.state).toBe("ready");
  });
  it("K1613-BRG-012 もう受け取ってある PC は、聞く時に手元の目録の指紋を頭（x-bridge-model-sha256）で名乗る：初めは名乗らない。受け取った後は名乗り、受け取り先なし（url が null）の答えで使える状態になる（目録もファイルも取りに行かない・?file= も聞かない）", async () => {
    const raw = putManifest(h, twoFiles());
    const r = await ensure();
    expect(h.api("embedding-model")[0]!.held).toBeNull();
    expect(heldModels(dir)).toEqual([sha(raw)]);
    const dl = h.dl().length;
    const asks = h.api("embedding-model").length;
    expect(await ensure()).toEqual(r);
    const again = h.api("embedding-model").slice(asks);
    expect(again.map((x) => [x.path, x.held])).toEqual([["/api/v1/bridge/embedding-model", sha(raw)]]);
    expect(h.dl().length).toBe(dl);
    // 名乗っていない指紋で受け取り先が無い答えは、形の誤り（受け取り先なしを信じるのは名乗った指紋の時だけ）
    h.model.artifact = { name: "ruri-v3-310m-int8.json", sha256: sha("other") };
    await expect(askModel(h.base, TOKEN, undefined, [sha("other")])).resolves.toMatchObject({
      artifact: { url: null, sha256: sha("other") },
    });
    h.noUrl = true;
    await expect(askModel(h.base, TOKEN)).rejects.toThrow(ModelContentError);
    await expect(askModel(h.base, TOKEN, undefined, [sha("y")])).rejects.toThrow(ModelContentError);
  });

  it("K1613-BRG-013 名乗れるのは、印が在り、ファイルが全部その大きさで在る物だけ：ファイルが欠けた・大きさが違う・印が無い・印が読めないフォルダは名乗らず、今までどおり受け取り先つきで聞いて欠けた分を受け取り直す。モデルが替わった時（指紋が違う）も受け取り先つきで返り、新しい目録を受け取る", async () => {
    expect(heldModels(dir)).toEqual([]);
    expect(heldModels(join(dir, "none"))).toEqual([]);
    const raw = putManifest(h, twoFiles());
    await ensure();
    // ファイルが欠けた：名乗らない → 受け取り先つきで返り、欠けた 1 つだけ受け取り直す
    rmSync(join(modelDir(), "tokenizer.json"));
    expect(heldModels(dir)).toEqual([]);
    let asks = h.api("embedding-model").length;
    let dl = h.dl().length;
    expect((await ensure()).state).toBe("ready");
    expect(h.api("embedding-model")[asks]!.held).toBeNull();
    expect(
      h
        .dl()
        .slice(dl)
        .map((x) => x.path),
    ).toEqual(["/dl/ruri-v3-310m-int8.json", "/dl/tokenizer.json"]);
    expect(heldModels(dir)).toEqual([sha(raw)]);
    // 大きさが違う・印が読めない・印が無い：名乗らない
    writeFile(join(modelDir(), "tokenizer.json"), Buffer.concat([tok, Buffer.from("x")]));
    expect(heldModels(dir)).toEqual([]);
    writeFile(join(modelDir(), "tokenizer.json"), tok);
    expect(heldModels(dir)).toEqual([sha(raw)]);
    const mark = readFileSync(join(modelDir(), ".manifest"), "utf8");
    writeFile(join(modelDir(), ".manifest"), "{");
    expect(heldModels(dir)).toEqual([]);
    rmSync(join(modelDir(), ".manifest"));
    expect(heldModels(dir)).toEqual([]);
    writeFile(join(modelDir(), ".manifest"), mark);
    // モデルの行の目録が替わった：名乗った指紋は古いので、受け取り先つきで返る → 新しい目録を受け取る
    const tok2 = Buffer.from(JSON.stringify({ version: "2.0" }));
    const raw2 = putManifest(h, [twoFiles()[0]!, { name: "tokenizer.json", path: "tokenizer.json", body: tok2 }]);
    asks = h.api("embedding-model").length;
    dl = h.dl().length;
    expect((await ensure()).state).toBe("ready");
    expect(h.api("embedding-model")[asks]!.held).toBe(sha(raw));
    expect(
      h
        .dl()
        .slice(dl)
        .map((x) => x.path),
    ).toEqual(["/dl/ruri-v3-310m-int8.json", "/dl/tokenizer.json"]);
    expect(heldModels(dir)).toEqual([sha(raw2)]);
    // 名乗った指紋の印が別のフォルダの物で、今のモデルのフォルダはそろっていない：受け取り先なしの答えを使わず、名乗らずに聞き直して受け取る
    cpSync(modelDir(), join(dir, "k1613-copy"), { recursive: true });
    rmSync(join(modelDir(), "tokenizer.json"));
    expect(heldModels(dir)).toEqual([sha(raw2)]);
    asks = h.api("embedding-model").length;
    dl = h.dl().length;
    expect((await ensure()).state).toBe("ready");
    expect(
      h
        .api("embedding-model")
        .slice(asks, asks + 2)
        .map((x) => x.held),
    ).toEqual([sha(raw2), null]);
    expect(
      h
        .dl()
        .slice(dl)
        .map((x) => x.path),
    ).toEqual(["/dl/ruri-v3-310m-int8.json", "/dl/tokenizer.json"]);
    expect(readFileSync(join(modelDir(), "tokenizer.json")).equals(tok2)).toBe(true);
  });
});
