// K-1530「MCP の道具（M5・9 個）：確認項目と成果物」の試験（本物の Postgres・本物の口の入口・本物の /mcp の口）。
// テストの名前の頭の行 ID（K1530-API-…）は 11_tickets/K-1530.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//
// 会社・人・チケット・確認項目の行は確認項目の口の試験の土台（apps/api/test/features/F4/test-spec.harness.ts の setupSpecs・K-434・K-435）で DB に直に入れる：
//   会社・人（書く人・読むだけの人・見えない人）・チケット・確認項目の行。直に口を呼ぶ比べ（K1530-API-005）だけ土台の call（偽のログイン Bearer fake:…）を使う。
//   道具は口（API）を中で呼ぶだけで判定を別に持たない（mcp-tools.md の前提）ので、断り・状態・行の変わりは口の答えと同じ。
//
// /mcp の口は K-1516 の試験の土台 apps/api/test/mcp/mcp.harness.ts の mcpWorld 1 つ（PM14 の決め P1）：
//   mcpWorld(h.f, 会社 A, 人, { tools: 道具の並び, hooks: 確認項目の口の振る舞い, limits }) → { post（鍵は tokenOf(人)）・raw（鍵なし） }
//   本物の口の振る舞い（hooks の test-specs-create・test-specs-edit）を差す hooks は mcpWorld にまだ無い → 紙 .ticket-flow/out/v1.0.5/fix/harness-needs.md（K-1516 の直し手が足す）
//   中の呼び出しは withMcpCall が確かめた人で本物の入口（op.ts）を通す。鍵の確かめ（K-1514）とプランの可否（K-1517）は mcpWorld の偽（どのまとまりも開いている）。
//   501 の判定は本物の implementedBy(hooks, repo)（点検・成果物 4 は hooks に無い＝一覧に出ず、呼ぶと -32602）
//   tools/call の答え（toResult）：2xx は isError false・structuredContent ＝口の体／2xx でない は isError true・structuredContent { status, code }
//   入力の形の誤り（inputSchema の確かめ・checkInput）は isError true・本文「入力を直してください：…」・口は呼ばない。識別子の前後の空白は checkInput が外す（P5）
//   道具の定義は apps/api/src/mcp/tools/specs.ts の export const tools（K-1516 の型 McpTool の並び）。この試験が読む欄は
//   name・operationIds・readOnly・destructive・group・card
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import type { Hook } from "../../../src/contract/deps.js";
import type { HookDeps, HookModule } from "../../../src/hooks/registry.js";
import { setupSpecs, type Person, type World } from "../../features/F4/test-spec.harness.js";
import { mcpWorld, tokenOf, type Any, type World as McpWorld } from "../mcp.harness.js";

const h = setupSpecs(["test-specs-create", "test-specs-edit", "test-specs-order"]);

const HERE = dirname(fileURLToPath(import.meta.url));
/** 道具の置き場。準備で読まない（実装の前の smoke で、まだ無いファイルを準備で読んで準備ごと落とさない・answer=8f745003d023） */
const SRC = join(HERE, "..", "..", "..", "src", "mcp");
const HOOKS = join(HERE, "..", "..", "..", "src", "hooks");
/** この試験の MCP のアプリの 1 分あたりの上限（口の名前 → 数）。既定は試験が混ざらない大きさ */
const LIMITS: Record<string, number> = {
  listTestSpecs: 100_000,
  createTestSpec: 100_000,
  updateTestSpec: 100_000,
  deleteTestSpec: 100_000,
  reorderTestSpecs: 100_000,
};

let mcp: McpWorld | null = null;
let wiring: Promise<void> | null = null;
/** 確認項目の口の振る舞いと MCP の口を結んだアプリ（mcpWorld）を 1 回だけ作る（最初の要求の前に呼ぶ） */
const ready = (): Promise<void> =>
  (wiring ??= (async () => {
    const mine = (await import(join(SRC, "tools", "specs.ts"))) as Any;
    const hooks: Record<string, Hook> = {};
    for (const file of ["test-specs-create", "test-specs-edit", "test-specs-order"]) {
      const m = (await import(join(HOOKS, `${file}.ts`))) as { register: HookModule };
      Object.assign(hooks, m.register.make({ appPool: h.f.pool } as unknown as HookDeps));
    }
    mcp = await mcpWorld(h.f, w.tenantId, [w.writer, w.viewer, w.stranger, wb.writer], {
      tools: () => [...mine.tools],
      hooks,
      limits: LIMITS,
    } as Any);
  })());

/** 出す道具（口が在る 5 つ。並べ替えは K-1945 が足した） */
const SHOWN = ["create_test_spec", "delete_test_spec", "list_test_specs", "reorder_test_specs", "update_test_spec"];
/** 出さない道具（口が今 501 の 5 つ・D-191.5「中身の無い口の 7 つは口ができた版で出す」） */
const HIDDEN = [
  "get_artifact_version",
  "lint_test_specs",
  "list_ticket_artifacts",
  "restore_artifact_version",
  "update_artifact",
];

/** 道具の表（mcp-tools.md の M5 の 9 行）：口・読むだけ・戻せない・まとまり。カードはどれも無し。
 *  lint_test_specs は書かない点検だが口が POST なので readOnly にしない（K-1516 の buildRegistry は GET でない口の readOnly を止める） */
const TABLE: Record<string, { op: string; readOnly: boolean; destructive: boolean; group: string }> = {
  list_test_specs: { op: "listTestSpecs", readOnly: true, destructive: false, group: "view" },
  create_test_spec: { op: "createTestSpec", readOnly: false, destructive: false, group: "create" },
  update_test_spec: { op: "updateTestSpec", readOnly: false, destructive: false, group: "update" },
  delete_test_spec: { op: "deleteTestSpec", readOnly: false, destructive: true, group: "update" },
  reorder_test_specs: { op: "reorderTestSpecs", readOnly: false, destructive: false, group: "update" },
  lint_test_specs: { op: "lintTestSpecs", readOnly: false, destructive: false, group: "view" },
  list_ticket_artifacts: { op: "listTicketArtifacts", readOnly: true, destructive: false, group: "view" },
  get_artifact_version: { op: "getArtifactVersion", readOnly: true, destructive: false, group: "view" },
  update_artifact: { op: "updateArtifact", readOnly: false, destructive: false, group: "update" },
  restore_artifact_version: { op: "restoreArtifactVersion", readOnly: false, destructive: false, group: "update" },
};

/** 必須の欄（tools/list の inputSchema.required） */
const REQUIRED: Record<string, string[]> = {
  list_test_specs: ["ticket_id"],
  create_test_spec: ["ticket_id", "title"],
  update_test_spec: ["test_spec_id", "version"],
  delete_test_spec: ["test_spec_id"],
  reorder_test_specs: ["spec_ids", "ticket_id"],
};

interface RpcMsg {
  id?: number | string;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}
interface ToolOut {
  /** JSON-RPC の error（入力の形が道具の inputSchema から外れた・知らない道具 など） */
  rpcError: RpcMsg["error"] | undefined;
  isError: boolean;
  sc: Record<string, unknown>;
}
interface Item {
  id: string;
  title: string;
  checked: boolean;
  position: number;
  source: string;
  version: number;
  source_page: unknown;
}

let seq = 0;
/** /mcp に 1 通送る（鍵は人ごと・null は鍵なし）。HTTP の状態と JSON-RPC の答えを返す */
async function rpc(
  who: Person | null,
  method: string,
  params: unknown,
): Promise<{ status: number; msg: RpcMsg | null }> {
  await ready();
  const body = { jsonrpc: "2.0", id: ++seq, method, params };
  const r = who
    ? await mcp!.post(body, { authorization: `Bearer ${tokenOf(who)}` })
    : await mcp!.raw({
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify(body),
      });
  if (r.status !== 200) return { status: r.status, msg: null };
  return { status: r.status, msg: (await r.json()) as RpcMsg };
}

/** 道具を呼ぶ */
async function tool(who: Person, name: string, args: Record<string, unknown>): Promise<ToolOut> {
  const { status, msg } = await rpc(who, "tools/call", { name, arguments: args });
  expect(status, `${name} の HTTP の状態`).toBe(200);
  const res = msg?.result ?? {};
  return {
    rpcError: msg?.error,
    isError: res["isError"] === true,
    sc: (res["structuredContent"] as Record<string, unknown> | undefined) ?? {},
  };
}

/** 呼べなかった（JSON-RPC の error か isError のどちらか） */
const failed = (o: ToolOut): boolean => o.rpcError !== undefined || o.isError;

/** tools/list の道具の並び */
async function listTools(who: Person): Promise<Record<string, unknown>[]> {
  const { status, msg } = await rpc(who, "tools/list", {});
  expect(status).toBe(200);
  return ((msg?.result?.["tools"] as Record<string, unknown>[] | undefined) ?? []).filter((t) =>
    [...SHOWN, ...HIDDEN].includes(t["name"] as string),
  );
}

const dataOf = (o: ToolOut) => o.sc["data"] as Item;
const listOf = (o: ToolOut) => o.sc["data"] as Item[];
const audits = (op: "create" | "update" | "delete", id?: string) => h.audits(w.tenantId, `test_spec.${op}`, id);

let w: World; // 会社 A
let wb: World; // 会社 B（別の会社）

beforeAll(async () => {
  w = await h.world("K1530 会社 A");
  wb = await h.world("K1530 会社 B");
}, 60_000);

describe("K-1530 道具の定義と見せ方", () => {
  it("K1530-API-001 道具の表：specs.ts の tools は 10（K-1945 が並べ替えを足した）・名前ごとに口（operationId）・読むだけ・戻せない・まとまりが表のとおり・カードはどれも無し", async () => {
    const mod = (await import(join(SRC, "tools", "specs.ts"))) as { tools: Record<string, unknown>[] };
    const got = Object.fromEntries(
      mod.tools.map((t) => [
        t["name"] as string,
        {
          ops: t["operationIds"],
          readOnly: t["readOnly"],
          destructive: t["destructive"],
          group: t["group"],
          card: t["card"] ?? null,
        },
      ]),
    );
    expect(Object.keys(got).sort()).toEqual(Object.keys(TABLE).sort());
    for (const [name, want] of Object.entries(TABLE)) {
      const { op, ...rest } = want;
      expect(got[name], name).toEqual({ ops: [op], ...rest, card: null });
    }
    // 識別子の欄は checkInput に任せる印として description に「uuid」（PM14 の決め P13 の足し）・9 つ全部
    const IDS = ["ticket_id", "test_spec_id", "artifact_id", "artifact_version_id"];
    for (const t of mod.tools) {
      const props =
        (t["inputSchema"] as { properties?: Record<string, { description?: string }> } | undefined)?.properties ?? {};
      const ids = Object.keys(props).filter((k) => IDS.includes(k));
      expect(ids.length, `${String(t["name"])} の識別子`).toBe(1);
      for (const k of ids) expect(props[k]!.description ?? "", `${String(t["name"])}.${k}`).toMatch(/uuid/i);
    }
  });

  it("K1530-API-002 tools/list：出すのは口が在る 5 つだけ・501 の 5 つは出ない・title が在り readOnlyHint と destructiveHint が表のとおり・カードの _meta.ui は無い", async () => {
    const list = await listTools(w.writer);
    expect(list.map((t) => t["name"]).sort()).toEqual(SHOWN);
    for (const t of list) {
      const name = t["name"] as string;
      const ann = (t["annotations"] ?? {}) as Record<string, unknown>;
      expect(String(t["title"] ?? ann["title"] ?? "").length, `${name} の title`).toBeGreaterThan(0);
      expect(ann["readOnlyHint"] === true, `${name} の readOnlyHint`).toBe(TABLE[name]!.readOnly);
      expect(ann["destructiveHint"] === true, `${name} の destructiveHint`).toBe(TABLE[name]!.destructive);
      const meta = (t["_meta"] ?? {}) as Record<string, unknown>;
      expect(meta["ui"], `${name} にカードは無い`).toBeUndefined();
    }
    // 読むだけの人にも同じ 4 つが出る（出す出さないは口の在る無しで決まり、役割では変わらない・断りは呼んだ時に口が返す）
    expect((await listTools(w.viewer)).map((t) => t["name"]).sort()).toEqual(SHOWN);
  });

  it("K1530-API-003 tools/list の inputSchema：必須の欄が表のとおり・知らない欄を受けない（additionalProperties が false）", async () => {
    for (const t of await listTools(w.writer)) {
      const name = t["name"] as string;
      const s = t["inputSchema"] as { type: string; required?: string[]; additionalProperties?: unknown };
      expect(s.type, name).toBe("object");
      expect([...(s.required ?? [])].sort(), name).toEqual(REQUIRED[name]);
      expect(s.additionalProperties, name).toBe(false);
    }
  });

  it("K1530-API-004 出さない 5 つを名前で呼ぶ：どれも呼べない（JSON-RPC の error か isError）・確認項目の行もやり取りも変わらない", async () => {
    const t = await h.ticket(w);
    const s = await h.seed(t.id, { title: "残る行" });
    const id = randomUUID();
    const args: Record<string, Record<string, unknown>> = {
      lint_test_specs: { ticket_id: t.id },
      list_ticket_artifacts: { ticket_id: t.id },
      get_artifact_version: { artifact_version_id: id },
      update_artifact: { artifact_id: id, fields: { title: "x" } },
      restore_artifact_version: { artifact_version_id: id },
    };
    for (const name of HIDDEN) {
      const o = await tool(w.writer, name, args[name]!);
      expect(failed(o), name).toBe(true);
    }
    expect((await h.rows(t.id)).map((r) => [r.id, r.version, r.deleted_at])).toEqual([[s.id, s.version, null]]);
    expect((await h.messages(t.id)).length).toBe(0);
  });
});

describe("K-1530 list_test_specs（確認項目を読む）", () => {
  it("K1530-API-005 書ける人：口と同じ答え（作った順・position 1 から・鍵 7・消した行と別のチケットの行は出ない）・meta の count と can_edit true", async () => {
    const t = await h.ticket(w);
    const other = await h.ticket(w);
    const a = await h.seed(t.id, { title: "最初" });
    const b = await h.seed(t.id, { title: "チェック済み", checked: "member" });
    await h.seed(t.id, { title: "消した行", deleted: true });
    await h.seed(other.id, { title: "別のチケットの行" });
    const o = await tool(w.writer, "list_test_specs", { ticket_id: t.id });
    expect(failed(o)).toBe(false);
    const data = listOf(o);
    expect(data.map((x) => x.id)).toEqual([a.id, b.id]);
    expect(data.map((x) => x.position)).toEqual([1, 2]);
    expect(data.map((x) => x.checked)).toEqual([false, true]);
    expect(Object.keys(data[0]!).sort()).toEqual([
      "checked",
      "id",
      "position",
      "source",
      "source_page",
      "title",
      "version",
    ]);
    expect(o.sc["meta"]).toMatchObject({ count: 2, can_edit: true });
    // 口を直に呼んだ答えと同じ
    const api = (await h.json(await h.call(w.writer, "GET", `/tickets/${t.id}/test-specs`))) as Record<string, unknown>;
    expect(o.sc["data"]).toEqual(api["data"]);
  });

  it("K1530-API-006 読むだけの人と完了した後：読めて can_edit は false", async () => {
    const t = await h.ticket(w);
    await h.seed(t.id, { title: "読むだけでも見える" });
    const v = await tool(w.viewer, "list_test_specs", { ticket_id: t.id });
    expect(failed(v)).toBe(false);
    expect(listOf(v).map((x) => x.title)).toEqual(["読むだけでも見える"]);
    expect(v.sc["meta"]).toMatchObject({ can_edit: false });
    await h.finish(t.id);
    const done = await tool(w.writer, "list_test_specs", { ticket_id: t.id });
    expect(failed(done)).toBe(false);
    expect(done.sc["meta"]).toMatchObject({ count: 1, can_edit: false });
  });

  it("K1530-API-007 読めない：見えない人・別の会社の人・無い id・消されたチケットは isError・status 404・data は無い。uuid でない値は呼べない", async () => {
    const t = await h.ticket(w);
    await h.seed(t.id, { title: "漏れてはいけない題名" });
    const gone = await h.ticket(w);
    await h.removeTicket(gone.id);
    const cases: [Person, string, string][] = [
      [w.stranger, t.id, "見えない人"],
      [wb.writer, t.id, "別の会社"],
      [w.writer, randomUUID(), "無い id"],
      [w.writer, gone.id, "消されたチケット"],
    ];
    for (const [who, id, label] of cases) {
      const o = await tool(who, "list_test_specs", { ticket_id: id });
      expect(o.isError, label).toBe(true);
      expect(o.sc["status"], label).toBe(404);
      expect(o.sc["data"], label).toBeUndefined();
      expect(JSON.stringify(o.sc), label).not.toContain("漏れてはいけない題名");
    }
    expect(failed(await tool(w.writer, "list_test_specs", { ticket_id: "not-a-uuid" }))).toBe(true);
  });
});

describe("K-1530 create_test_spec（確認項目を足す）", () => {
  it("K1530-API-008 書ける人：足せる（カードを挟まず直に作る）・答えはチェック無し・manual・版 1・DB の行 1（作った人は本人）・やり取りに 1 行・証跡 test_spec.create 1", async () => {
    const t = await h.ticket(w);
    const o = await tool(w.writer, "create_test_spec", { ticket_id: t.id, title: "  請求書の宛名を確かめる　" });
    expect(failed(o), JSON.stringify(o.sc)).toBe(false);
    const d = dataOf(o);
    expect(d).toMatchObject({
      title: "請求書の宛名を確かめる",
      checked: false,
      source: "manual",
      version: 1,
      position: 1,
    });
    const rows = await h.rows(t.id);
    expect(rows.map((r) => [r.id, r.title, r.created_by, r.checked_at])).toEqual([
      [d.id, "請求書の宛名を確かめる", w.writer.id, null],
    ]);
    expect((await h.messages(t.id)).map((m) => m.author_member_id)).toEqual([w.writer.id]);
    expect(await audits("create", d.id)).toBe(1);
  });

  it("K1530-API-009 入力の形：200 字ちょうどは足せる・空・空白だけ・201 字・題名の欠け・知らない欄（checked・source）は呼べず行は増えない", async () => {
    const t = await h.ticket(w);
    const ok = await tool(w.writer, "create_test_spec", { ticket_id: t.id, title: "あ".repeat(200) });
    expect(failed(ok)).toBe(false);
    const bad: [Record<string, unknown>, string][] = [
      [{ ticket_id: t.id, title: "" }, "空"],
      [{ ticket_id: t.id, title: "　 \t" }, "空白だけ"],
      [{ ticket_id: t.id, title: "あ".repeat(201) }, "201 字"],
      [{ ticket_id: t.id }, "題名の欠け"],
      [{ ticket_id: t.id, title: "付けた形で足す", checked: true }, "知らない欄 checked"],
      [{ ticket_id: t.id, title: "出どころを偽る", source: "knowledge" }, "知らない欄 source"],
    ];
    for (const [args, label] of bad) {
      expect(failed(await tool(w.writer, "create_test_spec", args)), label).toBe(true);
    }
    expect((await h.rows(t.id)).length, "200 字の 1 行だけ").toBe(1);
  });

  it("K1530-API-010 足せない人と状態：読むだけ 403・見えない 404・別の会社 404・完了した後 409 E-SPEC-001。行もやり取りも証跡も増えない", async () => {
    const t = await h.ticket(w);
    const done = await h.ticket(w);
    await h.finish(done.id);
    const before = await audits("create");
    const cases: [Person, string, number, string | null][] = [
      [w.viewer, t.id, 403, null],
      [w.stranger, t.id, 404, null],
      [wb.writer, t.id, 404, null],
      [w.writer, done.id, 409, "E-SPEC-001"],
    ];
    for (const [who, id, status, code] of cases) {
      const o = await tool(who, "create_test_spec", { ticket_id: id, title: "足せないはず" });
      expect(o.isError, `${status}`).toBe(true);
      expect(o.sc["status"]).toBe(status);
      if (code) expect(o.sc["code"]).toBe(code);
    }
    expect((await h.rows(t.id)).length).toBe(0);
    expect((await h.rows(done.id)).length).toBe(0);
    expect((await h.messages(t.id)).length).toBe(0);
    expect(await audits("create"), "証跡も増えない").toBe(before);
  });
});

describe("K-1530 update_test_spec（確認項目を直す・チェックする）", () => {
  it("K1530-API-011 チェックを付ける・外す・文を直す：版を送ると 200 の形で返り、版が 1 つずつ上がる・やり取りに 1 行ずつ・付けた人は本人", async () => {
    const t = await h.ticket(w);
    const s = await h.seed(t.id, { title: "前の文" });
    const on = await tool(w.writer, "update_test_spec", { test_spec_id: s.id, version: s.version, checked: true });
    expect(failed(on), JSON.stringify(on.sc)).toBe(false);
    expect(dataOf(on)).toMatchObject({ id: s.id, checked: true, version: s.version + 1 });
    expect((await h.row(s.id))!.checked_by_member_id).toBe(w.writer.id);
    const off = await tool(w.writer, "update_test_spec", {
      test_spec_id: s.id,
      version: s.version + 1,
      checked: false,
    });
    expect(dataOf(off)).toMatchObject({ checked: false, version: s.version + 2 });
    const re = await tool(w.writer, "update_test_spec", {
      test_spec_id: s.id,
      version: s.version + 2,
      title: "直した文",
    });
    expect(dataOf(re)).toMatchObject({ title: "直した文", version: s.version + 3 });
    const row = (await h.row(s.id))!;
    expect([row.title, row.version, row.checked_at, row.updated_by]).toEqual([
      "直した文",
      s.version + 3,
      null,
      w.writer.id,
    ]);
    expect((await h.messages(t.id)).length).toBe(3);
  });

  it("K1530-API-012 直せない形：古い版 409 E-SPEC-020・チェック中の文 409 E-SPEC-021・ナレッジから来た行の文 409 E-SPEC-022・版の欠け・checked と title の両方は呼べない。行も版も変わらない", async () => {
    const t = await h.ticket(w);
    const s = await h.seed(t.id, { title: "版の行" });
    const checked = await h.seed(t.id, { title: "チェック中", checked: "member" });
    const know = await h.seed(t.id, { title: "必ず守る", source: "knowledge", source_ref_id: randomUUID() });
    const cases: [Record<string, unknown>, string][] = [
      [{ test_spec_id: s.id, version: s.version + 5, checked: true }, "E-SPEC-020"],
      [{ test_spec_id: checked.id, version: checked.version, title: "直したい" }, "E-SPEC-021"],
      [{ test_spec_id: know.id, version: know.version, title: "直したい" }, "E-SPEC-022"],
    ];
    for (const [args, code] of cases) {
      const o = await tool(w.writer, "update_test_spec", args);
      expect(o.isError, code).toBe(true);
      expect(o.sc["status"], code).toBe(409);
      expect(o.sc["code"]).toBe(code);
    }
    expect(failed(await tool(w.writer, "update_test_spec", { test_spec_id: s.id, checked: true })), "版の欠け").toBe(
      true,
    );
    expect(
      failed(
        await tool(w.writer, "update_test_spec", {
          test_spec_id: s.id,
          version: s.version,
          checked: true,
          title: "両方",
        }),
      ),
      "checked と title の両方",
    ).toBe(true);
    for (const x of [s, checked, know]) {
      const row = (await h.row(x.id))!;
      expect([row.title, row.version], x.title).toEqual([x.title, x.version]);
    }
    expect((await h.messages(t.id)).length).toBe(0);
  });

  it("K1530-API-013 直せない人と状態：読むだけ 403・見えない 404・別の会社 404・完了した後 409 E-SPEC-001。行は変わらない", async () => {
    const t = await h.ticket(w);
    const s = await h.seed(t.id, { title: "変わらない行" });
    const done = await h.ticket(w);
    const d = await h.seed(done.id, { title: "完了の行" });
    await h.finish(done.id);
    const cases: [Person, string, number, number, string | null][] = [
      [w.viewer, s.id, s.version, 403, null],
      [w.stranger, s.id, s.version, 404, null],
      [wb.writer, s.id, s.version, 404, null],
      [w.writer, d.id, d.version, 409, "E-SPEC-001"],
    ];
    for (const [who, id, version, status, code] of cases) {
      const o = await tool(who, "update_test_spec", { test_spec_id: id, version, checked: true });
      expect(o.isError, `${status}`).toBe(true);
      expect(o.sc["status"]).toBe(status);
      if (code) expect(o.sc["code"]).toBe(code);
    }
    expect((await h.row(s.id))!.checked_at).toBeNull();
    expect((await h.row(d.id))!.checked_at).toBeNull();
    expect(await audits("update", s.id)).toBe(0);
  });

  it("K1530-API-014 同じ版から 2 本同時に直す：1 本は成り、もう 1 本は 409 E-SPEC-020・版は +1 だけ・やり取りは 1 行", async () => {
    const t = await h.ticket(w);
    const s = await h.seed(t.id, { title: "同時の行" });
    const both = await Promise.all([
      tool(w.writer, "update_test_spec", { test_spec_id: s.id, version: s.version, title: "A の文" }),
      tool(w.writer, "update_test_spec", { test_spec_id: s.id, version: s.version, title: "B の文" }),
    ]);
    const won = both.filter((o) => !failed(o));
    const lost = both.filter((o) => failed(o));
    expect(won.length).toBe(1);
    expect(lost.length).toBe(1);
    expect(lost[0]!.sc["code"]).toBe("E-SPEC-020");
    const row = (await h.row(s.id))!;
    expect(row.version).toBe(s.version + 1);
    expect(row.title).toBe(dataOf(won[0]!).title);
    expect((await h.messages(t.id)).length).toBe(1);
  });
});

describe("K-1530 delete_test_spec（確認項目を消す・戻せない）", () => {
  it("K1530-API-015 外す：外す前の姿を返す・行は deleted_at が入って残る・一覧から消える・証跡 test_spec.delete 1。もう一度外すと 404", async () => {
    const t = await h.ticket(w);
    const keep = await h.seed(t.id, { title: "残す行" });
    const s = await h.seed(t.id, { title: "外す行" });
    const o = await tool(w.writer, "delete_test_spec", { test_spec_id: s.id });
    expect(failed(o), JSON.stringify(o.sc)).toBe(false);
    expect(dataOf(o)).toMatchObject({ id: s.id, title: "外す行", position: 2 });
    expect((await h.row(s.id))!.deleted_at).not.toBeNull();
    const list = await tool(w.writer, "list_test_specs", { ticket_id: t.id });
    expect(listOf(list).map((x) => x.id)).toEqual([keep.id]);
    expect(await audits("delete", s.id)).toBe(1);
    const again = await tool(w.writer, "delete_test_spec", { test_spec_id: s.id });
    expect(again.isError).toBe(true);
    expect(again.sc["status"]).toBe(404);
    expect(await audits("delete", s.id), "2 回目は証跡を増やさない").toBe(1);
  });

  it("K1530-API-016 外せない：ナレッジから来た行 409 E-SPEC-022・読むだけ 403・見えない 404・完了した後 409 E-SPEC-001。行は残る", async () => {
    const t = await h.ticket(w);
    const know = await h.seed(t.id, { title: "必ず守る", source: "knowledge", source_ref_id: randomUUID() });
    const s = await h.seed(t.id, { title: "外されない行" });
    const done = await h.ticket(w);
    const d = await h.seed(done.id, { title: "完了の行" });
    await h.finish(done.id);
    const cases: [Person, string, number, string | null][] = [
      [w.writer, know.id, 409, "E-SPEC-022"],
      [w.viewer, s.id, 403, null],
      [w.stranger, s.id, 404, null],
      [w.writer, d.id, 409, "E-SPEC-001"],
    ];
    for (const [who, id, status, code] of cases) {
      const o = await tool(who, "delete_test_spec", { test_spec_id: id });
      expect(o.isError, `${status}`).toBe(true);
      expect(o.sc["status"]).toBe(status);
      if (code) expect(o.sc["code"]).toBe(code);
    }
    for (const x of [know, s, d]) expect((await h.row(x.id))!.deleted_at, x.title).toBeNull();
  });
});

describe("K-1945 reorder_test_specs（確認項目を並べ替える）", () => {
  it("K1945-API-010 並べ替える：渡した順の並びを返す・list_test_specs も同じ並び・証跡 test_spec.reorder 1（相手はチケット）。足りない並びは 409 E-SPEC-020・読むだけ 403・見えない 404・完了した後 409 E-SPEC-001 で並びは変わらない", async () => {
    const t = await h.ticket(w);
    const a = await h.seed(t.id, { title: "A の行" });
    const b = await h.seed(t.id, { title: "B の行" });
    const c = await h.seed(t.id, { title: "C の行" });
    const o = await tool(w.writer, "reorder_test_specs", { ticket_id: t.id, spec_ids: [c.id, a.id, b.id] });
    expect(failed(o), JSON.stringify(o.sc)).toBe(false);
    expect(listOf(o).map((x) => [x.id, x.position])).toEqual([
      [c.id, 1],
      [a.id, 2],
      [b.id, 3],
    ]);
    const now = async () => listOf(await tool(w.writer, "list_test_specs", { ticket_id: t.id })).map((x) => x.id);
    expect(await now()).toEqual([c.id, a.id, b.id]);
    expect(await h.audits(w.tenantId, "test_spec.reorder", t.id)).toBe(1);
    const short = await tool(w.writer, "reorder_test_specs", { ticket_id: t.id, spec_ids: [a.id, b.id] });
    expect(short.isError).toBe(true);
    expect([short.sc["status"], short.sc["code"]]).toEqual([409, "E-SPEC-020"]);
    for (const [who, status] of [
      [w.viewer, 403],
      [w.stranger, 404],
    ] as const) {
      const r = await tool(who, "reorder_test_specs", { ticket_id: t.id, spec_ids: [a.id, b.id, c.id] });
      expect(r.isError).toBe(true);
      expect(r.sc["status"]).toBe(status);
    }
    await h.finish(t.id);
    const done = await tool(w.writer, "reorder_test_specs", { ticket_id: t.id, spec_ids: [a.id, b.id, c.id] });
    expect([done.sc["status"], done.sc["code"]]).toEqual([409, "E-SPEC-001"]);
    expect(await now()).toEqual([c.id, a.id, b.id]);
    expect(await h.audits(w.tenantId, "test_spec.reorder", t.id)).toBe(1);
  });
});

describe("K-1530 識別子の表記ゆらぎ（CR-07・PM14 の決め P5）", () => {
  it("K1530-API-020 大文字・前後の空白の ticket_id／test_spec_id：空白は checkInput が外し大文字を小文字にそろえて（P5・P13）、そろえた時と同じ答え・足すと行は 1 つだけ増える", async () => {
    const t = await h.ticket(w);
    const s = await h.seed(t.id, { title: "揺れの行" });
    const loose = (id: string) => `  ${id.toUpperCase()} `;
    const plain = await tool(w.writer, "list_test_specs", { ticket_id: t.id });
    const shaky = await tool(w.writer, "list_test_specs", { ticket_id: loose(t.id) });
    expect(failed(shaky), JSON.stringify(shaky.sc)).toBe(false);
    expect(shaky.sc["data"]).toEqual(plain.sc["data"]);
    const add = await tool(w.writer, "create_test_spec", { ticket_id: loose(t.id), title: "揺れから足す" });
    expect(failed(add), JSON.stringify(add.sc)).toBe(false);
    expect((await h.rows(t.id)).map((r) => r.title)).toEqual(["揺れの行", "揺れから足す"]);
    const up = await tool(w.writer, "update_test_spec", {
      test_spec_id: loose(s.id),
      version: s.version,
      checked: true,
    });
    expect(failed(up), JSON.stringify(up.sc)).toBe(false);
    expect(dataOf(up)).toMatchObject({ id: s.id, checked: true, version: s.version + 1 });
  });
});

describe("K-1530 失敗・上限・ログイン", () => {
  it("K1530-API-017 足す途中で DB が落ちる（証跡を書く所）：isError・status 503・E-PAGE-003・行もやり取りも証跡も残らない", async () => {
    const t = await h.ticket(w);
    const before = await audits("create");
    const undo = await h.breakAudit(w.tenantId, "test_spec.create");
    try {
      const o = await tool(w.writer, "create_test_spec", { ticket_id: t.id, title: "残らない行" });
      expect(o.isError).toBe(true);
      expect(o.sc["status"]).toBe(503);
      expect(o.sc["code"]).toBe("E-PAGE-003");
    } finally {
      await undo();
    }
    expect((await h.rows(t.id)).length).toBe(0);
    expect((await h.messages(t.id)).length).toBe(0);
    expect(await audits("create")).toBe(before);
  });

  it("K1530-API-018 1 分あたりの上限を超えた「足す」：isError・status 429・RATE_LIMITED・行は上限の分だけ", async () => {
    const t = await h.ticket(w);
    LIMITS["createTestSpec"] = 1;
    try {
      const first = await tool(w.writer, "create_test_spec", { ticket_id: t.id, title: "1 つ目" });
      expect(failed(first)).toBe(false);
      const second = await tool(w.writer, "create_test_spec", { ticket_id: t.id, title: "2 つ目" });
      expect(second.isError).toBe(true);
      expect(second.sc["status"]).toBe(429);
      expect(second.sc["code"]).toBe("RATE_LIMITED");
    } finally {
      LIMITS["createTestSpec"] = 100_000;
    }
    expect((await h.rows(t.id)).map((r) => r.title)).toEqual(["1 つ目"]);
  });

  it("K1530-API-019 ログインなし：/mcp は 401 で道具の一覧も呼び出しも返さない・行は増えない", async () => {
    const t = await h.ticket(w);
    expect((await rpc(null, "tools/list", {})).status).toBe(401);
    expect(
      (await rpc(null, "tools/call", { name: "create_test_spec", arguments: { ticket_id: t.id, title: "x" } })).status,
    ).toBe(401);
    expect((await h.rows(t.id)).length).toBe(0);
  });
});
