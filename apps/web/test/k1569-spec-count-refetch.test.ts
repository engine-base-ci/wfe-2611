// K-1569「確認項目を足した直後に『AI に任せる』を押すと、チケットの spec_count を読み直していないので 0 件の小窓を出す」の直しの試験（ブラウザなし）。
//   行 ID（K1569-UN-…・K1569-SH-…）は 11_tickets/K-1569.md の行の表に 1 対 1 で結ぶ。
//   UN：確認項目の口の道具（features/F4/specs/use-test-specs.ts の createSpec・deleteSpec・refreshTicket）と、任せる流れ（features/F5/delegate/use-delegate.ts の
//     delegateFlow.start）を、本物の QueryClient と差し替えた口（call）で試す。決め：確認項目を足した・外した後はチケットの問い合わせ ticketKey(id) を
//     先に「古い」にしてから getTicket で読み直す。任せるの押しは、その問い合わせが古い・読み直しの途中なら読み直しを待ってから、新しい spec_count で決める。
//     確認項目が本当に 0 件なら今までどおり口を呼ばずに小窓（K-573）。
//   SH：画面の道具が詳細と同じ問い合わせの鍵（approve-complete/band の ticketKey）を使い、詳細の欄（useTestSpecs）と足す小窓だけの形（SpecAddOnly）が足す・外すを QueryClient つきで呼ぶ（字を読むだけ）。
//   band（approve-complete/band.tsx）は部品の木が重いので、鍵と読み方だけを同じ形で差し替える（鍵の字 ["k63","ticket",id] は本物と同じ）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import type * as ReactModule from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (args: unknown) => Promise<unknown>;
const handlers = new Map<string, Handler>();
const calls: { op: string; args: unknown }[] = [];
vi.mock("@/lib/api/call", () => ({
  call: (op: string, args: unknown) => {
    calls.push({ op, args });
    const h = handlers.get(op);
    if (!h) throw new Error(`口 ${op} の答えを用意していない`);
    return h(args);
  },
}));
vi.mock("@/components/k", () => ({ useNotify: () => () => undefined }));
// 画面を描かない試験：フック useDelegateState を React の外で読むため、useSyncExternalStore は getSnapshot の値を、useCallback は関数をそのまま返す
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof ReactModule>()),
  useSyncExternalStore: (_sub: unknown, get: () => unknown) => get(),
  useCallback: (f: unknown) => f,
}));
type Reply = { ok: boolean; data?: unknown; code?: string };
vi.mock("@/features/F5/approve-complete/band", async () => {
  const { call } = await import("@/lib/api/call");
  return {
    ticketKey: (ticketId: string) => ["k63", "ticket", ticketId] as const,
    readTicket: async (ticketId: string) => {
      const args = { params: { id: ticketId }, screenId: "tickets" };
      const r = (await call("getTicket" as never, args as never)) as Reply;
      if (!r.ok) throw Object.assign(new Error(r.code ?? "E"), { result: r });
      return r.data;
    },
  };
});

const { createSpec, deleteSpec, refreshTicket } = await import("@/features/F4/specs/use-test-specs");
const { delegateFlow, useDelegateState } = await import("@/features/F5/delegate/use-delegate");

const TID = "0193c5a0-0000-7000-8000-00000000f569";
const SPEC = "0193c5a0-0000-7000-8000-00000000a569";
const RUN = "0193c5a0-0000-7000-8000-00000000b569";
const key = (id: string = TID) => ["k63", "ticket", id] as const;
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) await new Promise((r) => setTimeout(r, 0));
};
const ok = (data: unknown, status = 200) => ({ ok: true, status, data, meta: {} });
const err = (status: number, kind: string, code: string, fields: Record<string, string> = {}) => ({
  ok: false,
  status,
  kind,
  code,
  message: null,
  fields,
  retryAfterSec: null,
  body: {},
});
const detail = (specCount: number | null) => ({
  ticket: { id: TID, number: "EG-1", title: "請求書" },
  spec_count: specCount,
});
const specRow = { id: SPEC, title: "金額が合う", checked: false, position: 1, source: "manual", version: 1 };
/** 手で答えを出す口（呼ばれた順に 1 つずつ） */
function gate() {
  const waits: ((v: unknown) => void)[] = [];
  const fn: Handler = () => new Promise((resolve) => waits.push(resolve));
  return { fn, waits };
}
const count = (op: string): number => calls.filter((c) => c.op === op).length;
const bodyOf = (op: string): unknown => (calls.find((c) => c.op === op)?.args as { body?: unknown } | undefined)?.body;
const cachedCount = (qc: QueryClient, id: string = TID): unknown =>
  (qc.getQueryData(key(id)) as { spec_count?: unknown } | undefined)?.spec_count;

/** 任せる流れの依存（d.specCount は画面が持つ詳細の値＝古いままのことがある） */
function deps(qc: QueryClient, specCount: number | null | undefined, id: string = TID) {
  const onRun = vi.fn<(runId: string) => Promise<undefined>>(async () => undefined);
  const onChanged = vi.fn(async () => undefined);
  return { d: { ticketId: id, specCount, qc, onRun, onChanged }, onRun, onChanged };
}

let hide: (() => void) | null = null;
let seq = 0;
/** 帯が画面に出ている形にする（出ていないと小窓の状態は持たない・use-delegate の OFF_SCREEN） */
function showBand(id: string): void {
  hide = delegateFlow.show(id);
}
const tid = (): string => `0193c5a0-0000-7000-8000-${String(900000000000 + (seq += 1))}`;

/** store の今の形。useDelegateState を React の外で呼ぶ（上の react の差し替えで getSnapshot をそのまま返す） */
function snapshot(id: string): { busy: boolean; dialog: boolean } {
  return useDelegateState(id);
}

beforeEach(() => {
  handlers.clear();
  calls.length = 0;
});
afterEach(() => {
  hide?.();
  hide = null;
});

describe("K-1569 確認項目を足した・外した後にチケットの問い合わせを読み直す（use-test-specs.ts）", () => {
  it("K1569-UN-001 足す 201：返った時には器 ticketKey(id) が古い印になり、getTicket を 1 回読み、器と見張り（enabled false）の spec_count が 1 になる", async () => {
    const qc = client();
    qc.setQueryData(key(), detail(0));
    const seen: unknown[] = [];
    const obs = new QueryObserver(qc, { queryKey: key(), enabled: false });
    const off = obs.subscribe((r) => seen.push((r.data as { spec_count?: unknown } | undefined)?.spec_count));
    handlers.set("createTestSpec", async () => ok(specRow, 201));
    const g = gate();
    handlers.set("getTicket", g.fn);
    const res = await createSpec(TID, "金額が合う", qc);
    expect(res).toEqual({ ok: true, row: expect.objectContaining({ id: SPEC, title: "金額が合う" }) });
    expect(qc.getQueryState(key())?.isInvalidated).toBe(true);
    await flush();
    expect(count("getTicket")).toBe(1);
    expect((calls.find((c) => c.op === "getTicket")?.args as { params?: unknown }).params).toEqual({ id: TID });
    g.waits[0]!(ok(detail(1)));
    await flush();
    expect(cachedCount(qc)).toBe(1);
    expect(qc.getQueryState(key())?.isInvalidated).toBe(false);
    expect(seen.at(-1)).toBe(1);
    off();
  });

  it("K1569-UN-002 足すが断られる（422・403・409・503）：getTicket を呼ばず、器は古い印にならず spec_count は 0 のまま", async () => {
    for (const r of [
      err(422, "invalid", "VALIDATION_ERROR", { title: "確かめることを書いてください" }),
      err(403, "forbidden", "FORBIDDEN"),
      err(409, "conflict", "E-SPEC-001"),
      err(503, "failed", "E-PAGE-003"),
    ]) {
      calls.length = 0;
      const qc = client();
      qc.setQueryData(key(), detail(0));
      handlers.set("createTestSpec", async () => r);
      handlers.set("getTicket", async () => ok(detail(9)));
      const res = await createSpec(TID, "金額が合う", qc);
      await flush();
      expect(res.ok).toBe(false);
      expect(count("getTicket")).toBe(0);
      expect(qc.getQueryState(key())?.isInvalidated).toBe(false);
      expect(cachedCount(qc)).toBe(0);
    }
  });

  it("K1569-UN-003 外す 200：答えをそのまま返し、getTicket を 1 回読み、器の spec_count が 0 になる", async () => {
    const qc = client();
    qc.setQueryData(key(), detail(1));
    handlers.set("deleteTestSpec", async () => ok({ id: SPEC }));
    handlers.set("getTicket", async () => ok(detail(0)));
    const r = await deleteSpec(TID, SPEC, qc);
    expect(r.ok).toBe(true);
    expect((calls.find((c) => c.op === "deleteTestSpec")?.args as { params?: unknown }).params).toEqual({ id: SPEC });
    await flush();
    expect(count("getTicket")).toBe(1);
    expect(cachedCount(qc)).toBe(0);
  });

  it("K1569-UN-004 外すが 404 NOT_FOUND・409 E-SPEC-022（行が変わった・消えた）：数が変わりうるので getTicket を 1 回読む。409 E-SPEC-001（完了したチケット）・403・503 は読まない", async () => {
    const cases: [ReturnType<typeof err>, number][] = [
      [err(404, "not_found", "NOT_FOUND"), 1],
      [err(409, "conflict", "E-SPEC-022"), 1],
      [err(409, "conflict", "E-SPEC-001"), 0],
      [err(403, "forbidden", "FORBIDDEN"), 0],
      [err(503, "failed", "E-PAGE-003"), 0],
    ];
    for (const [r, n] of cases) {
      calls.length = 0;
      const qc = client();
      qc.setQueryData(key(), detail(1));
      handlers.set("deleteTestSpec", async () => r);
      handlers.set("getTicket", async () => ok(detail(0)));
      const got = await deleteSpec(TID, SPEC, qc);
      await flush();
      expect(got).toEqual(r);
      expect(count("getTicket")).toBe(n);
    }
  });

  it("K1569-UN-005 読み直しの getTicket が 503：足すは { ok: true } のまま返り、投げない。器は古い印のまま・spec_count は前の 0 のまま", async () => {
    const qc = client();
    qc.setQueryData(key(), detail(0));
    handlers.set("createTestSpec", async () => ok(specRow, 201));
    handlers.set("getTicket", async () => err(503, "failed", "E-PAGE-003"));
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const res = await createSpec(TID, "金額が合う", qc);
      await flush();
      expect(res.ok).toBe(true);
      expect(count("getTicket")).toBe(1);
      expect(qc.getQueryState(key())?.isInvalidated).toBe(true);
      expect(cachedCount(qc)).toBe(0);
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("K1569-UN-006 続けて 2 回足す（1 回目の読み直しの答えが後から来る）：器の spec_count は後の読み直しの答えの 2。古い答え 1 で上書きしない", async () => {
    const qc = client();
    qc.setQueryData(key(), detail(0));
    handlers.set("createTestSpec", async () => ok(specRow, 201));
    const g = gate();
    handlers.set("getTicket", g.fn);
    await createSpec(TID, "金額が合う", qc);
    await flush();
    await createSpec(TID, "宛先が合う", qc);
    await flush();
    expect(g.waits.length).toBe(2);
    g.waits[1]!(ok(detail(2)));
    await flush();
    g.waits[0]!(ok(detail(1)));
    await flush();
    expect(cachedCount(qc)).toBe(2);
  });

  it("K1569-UN-007 refreshTicket だけを呼ぶ：返る前に器が古い印になり、読み直しが終わると古い印が消える。器に鍵が無くても getTicket を 1 回読んで器に入れる", async () => {
    const qc = client();
    qc.setQueryData(key(), detail(0));
    handlers.set("getTicket", async () => ok(detail(3)));
    const p = refreshTicket(qc, TID);
    expect(qc.getQueryState(key())?.isInvalidated).toBe(true);
    await p;
    expect(qc.getQueryState(key())?.isInvalidated).toBe(false);
    expect(cachedCount(qc)).toBe(3);
    const other = tid();
    const qc2 = client();
    await refreshTicket(qc2, other);
    expect(cachedCount(qc2, other)).toBe(3);
  });
});

describe("K-1569 任せるの押しは新しい確認項目の数で決める（use-delegate.ts の delegateFlow.start）", () => {
  it("K1569-UN-008 確認項目が本当に 0 件（器も詳細も 0・読み直しの途中でない）：口を呼ばずに小窓を開く（K-573 のまま）。getTicket も呼ばない", async () => {
    const id = tid();
    showBand(id);
    const qc = client();
    qc.setQueryData(key(id), detail(0));
    handlers.set("delegateTicket", async () => ok({ run_id: RUN }, 201));
    handlers.set("getTicket", async () => ok(detail(0)));
    const { d, onRun } = deps(qc, 0, id);
    await delegateFlow.start(d);
    expect(count("delegateTicket")).toBe(0);
    expect(count("getTicket")).toBe(0);
    expect(onRun).not.toHaveBeenCalled();
    expect(snapshot(id).dialog).toBe(true);
  });

  it("K1569-UN-009 足して読み直しが済んだ後（詳細の値は 0 のまま・器は 1）：小窓を出さず、任せる口を空の体 {} で 1 回呼び、201 の run_id で実行へ移る", async () => {
    const id = tid();
    showBand(id);
    const qc = client();
    qc.setQueryData(key(id), detail(0));
    handlers.set("createTestSpec", async () => ok(specRow, 201));
    handlers.set("getTicket", async () => ok(detail(1)));
    handlers.set("delegateTicket", async () => ok({ run_id: RUN }, 201));
    await createSpec(id, "金額が合う", qc);
    await flush();
    calls.length = 0;
    const { d, onRun } = deps(qc, 0, id);
    await delegateFlow.start(d);
    expect(count("delegateTicket")).toBe(1);
    expect(bodyOf("delegateTicket")).toEqual({});
    expect(count("getTicket")).toBe(0);
    expect(onRun).toHaveBeenCalledWith(RUN);
    expect(snapshot(id).dialog).toBe(false);
  });

  it("K1569-UN-010 足した直後・読み直しの答えの前に押す（操作の揺れ）：待つ間は busy で口を呼ばず、2 回目の押しは何もしない。答えの spec_count 1 で任せる口を {} で 1 回だけ呼ぶ", async () => {
    const id = tid();
    showBand(id);
    const qc = client();
    qc.setQueryData(key(id), detail(0));
    handlers.set("createTestSpec", async () => ok(specRow, 201));
    const g = gate();
    handlers.set("getTicket", g.fn);
    handlers.set("delegateTicket", async () => ok({ run_id: RUN }, 201));
    await createSpec(id, "金額が合う", qc);
    const { d, onRun } = deps(qc, 0, id);
    const first = delegateFlow.start(d);
    await flush();
    expect(snapshot(id).busy).toBe(true);
    expect(snapshot(id).dialog).toBe(false);
    expect(count("delegateTicket")).toBe(0);
    await delegateFlow.start(d);
    await flush();
    expect(count("delegateTicket")).toBe(0);
    for (const w of g.waits) w(ok(detail(1)));
    await first;
    await flush();
    expect(count("delegateTicket")).toBe(1);
    expect(bodyOf("delegateTicket")).toEqual({});
    expect(onRun).toHaveBeenCalledWith(RUN);
    const s = snapshot(id);
    expect(s.dialog).toBe(false);
    expect(s.busy).toBe(false);
  });

  it("K1569-UN-011 読み直しの途中に押し、答えが 0 件（ほかの人が外した）：任せる口を呼ばずに小窓を開き、busy は下りる", async () => {
    const id = tid();
    showBand(id);
    const qc = client();
    qc.setQueryData(key(id), detail(0));
    const g = gate();
    handlers.set("getTicket", g.fn);
    handlers.set("delegateTicket", async () => ok({ run_id: RUN }, 201));
    void refreshTicket(qc, id);
    const { d } = deps(qc, 0, id);
    const p = delegateFlow.start(d);
    await flush();
    for (const w of g.waits) w(ok(detail(0)));
    await p;
    await flush();
    expect(count("delegateTicket")).toBe(0);
    const s = snapshot(id);
    expect(s.dialog).toBe(true);
    expect(s.busy).toBe(false);
  });

  it("K1569-UN-012 読み直しが 503 で失敗した後に押す：器が古い印のままなので押した時に getTicket をもう 1 回読み、その答え（1 件）で任せる口を {} で呼ぶ", async () => {
    const id = tid();
    showBand(id);
    const qc = client();
    qc.setQueryData(key(id), detail(0));
    handlers.set("createTestSpec", async () => ok(specRow, 201));
    handlers.set("getTicket", async () => err(503, "failed", "E-PAGE-003"));
    handlers.set("delegateTicket", async () => ok({ run_id: RUN }, 201));
    await createSpec(id, "金額が合う", qc);
    await flush();
    calls.length = 0;
    handlers.set("getTicket", async () => ok(detail(1)));
    const { d, onRun } = deps(qc, 0, id);
    await delegateFlow.start(d);
    expect(count("getTicket")).toBe(1);
    expect(count("delegateTicket")).toBe(1);
    expect(bodyOf("delegateTicket")).toEqual({});
    expect(onRun).toHaveBeenCalledWith(RUN);
  });

  it("K1569-UN-013 押した時の読み直しも失敗（503）：数が分からないので任せる口を {} で呼び、口が 409 E-CONF-020 なら小窓を開いて onChanged を 1 回呼ぶ", async () => {
    const id = tid();
    showBand(id);
    const qc = client();
    qc.setQueryData(key(id), detail(0));
    void qc.invalidateQueries({ queryKey: key(id), exact: true, refetchType: "none" });
    handlers.set("getTicket", async () => err(503, "failed", "E-PAGE-003"));
    handlers.set("delegateTicket", async () => err(409, "conflict", "E-CONF-020"));
    const { d, onChanged } = deps(qc, 0, id);
    await delegateFlow.start(d);
    expect(count("getTicket")).toBe(1);
    expect(count("delegateTicket")).toBe(1);
    expect(bodyOf("delegateTicket")).toEqual({});
    expect(onChanged).toHaveBeenCalledTimes(1);
    const s = snapshot(id);
    expect(s.dialog).toBe(true);
    expect(s.busy).toBe(false);
  });

  it("K1569-UN-014 最後の 1 件を外して読み直しが済んだ後（詳細の値は 1 のまま・器は 0）：任せる口を呼ばずに小窓を開く", async () => {
    const id = tid();
    showBand(id);
    const qc = client();
    qc.setQueryData(key(id), detail(1));
    handlers.set("deleteTestSpec", async () => ok({ id: SPEC }));
    handlers.set("getTicket", async () => ok(detail(0)));
    handlers.set("delegateTicket", async () => ok({ run_id: RUN }, 201));
    await deleteSpec(id, SPEC, qc);
    await flush();
    const { d } = deps(qc, 1, id);
    await delegateFlow.start(d);
    expect(count("delegateTicket")).toBe(0);
    expect(snapshot(id).dialog).toBe(true);
  });

  it("K1569-UN-015 器にそのチケットの鍵が無い：詳細の値で決める（0 は小窓・2 は {} で任せる）。器の spec_count が null（前の口）なら {} で任せる", async () => {
    const a = tid();
    showBand(a);
    handlers.set("delegateTicket", async () => ok({ run_id: RUN }, 201));
    handlers.set("getTicket", async () => ok(detail(5)));
    await delegateFlow.start(deps(client(), 0, a).d);
    expect(count("delegateTicket")).toBe(0);
    expect(count("getTicket")).toBe(0);
    expect(snapshot(a).dialog).toBe(true);
    hide?.();
    const b = tid();
    showBand(b);
    await delegateFlow.start(deps(client(), 2, b).d);
    expect(count("delegateTicket")).toBe(1);
    hide?.();
    const c = tid();
    showBand(c);
    const qc = client();
    qc.setQueryData(key(c), detail(null));
    await delegateFlow.start(deps(qc, 0, c).d);
    expect(count("delegateTicket")).toBe(2);
    expect(count("getTicket")).toBe(0);
  });

  it("K1569-UN-016 送っている間・429 の待つ間・小窓が開いている間の押し：getTicket も任せる口も呼ばない", async () => {
    const id = tid();
    showBand(id);
    const qc = client();
    qc.setQueryData(key(id), detail(0));
    handlers.set("getTicket", async () => ok(detail(0)));
    handlers.set("delegateTicket", async () => ok({ run_id: RUN }, 201));
    await delegateFlow.start(deps(qc, 0, id).d);
    expect(snapshot(id).dialog).toBe(true);
    void qc.invalidateQueries({ queryKey: key(id), exact: true, refetchType: "none" });
    calls.length = 0;
    await delegateFlow.start(deps(qc, 0, id).d);
    expect(calls.length).toBe(0);
    delegateFlow.close(id);
    const r = tid();
    showBand(r);
    const qr = client();
    qr.setQueryData(key(r), detail(1));
    handlers.set("delegateTicket", async () => ({ ...err(429, "rate_limited", "RATE_LIMITED"), retryAfterSec: 30 }));
    await delegateFlow.start(deps(qr, 1, r).d);
    void qr.invalidateQueries({ queryKey: key(r), exact: true, refetchType: "none" });
    calls.length = 0;
    await delegateFlow.start(deps(qr, 0, r).d);
    expect(calls.length).toBe(0);
  });
});

describe("K-1569 字の検査（詳細と同じ問い合わせの鍵・欄が QueryClient つきで呼ぶ）", () => {
  const root = join(__dirname, "..");
  const specs = readFileSync(join(root, "features/F4/specs/use-test-specs.ts"), "utf8");
  const flow = readFileSync(join(root, "features/F5/delegate/use-delegate.ts"), "utf8");
  const addOnly = readFileSync(join(root, "features/F4/specs/spec-add-only.tsx"), "utf8");
  const BAND_IMPORT = /import\s*\{[^}]*\bticketKey\b[^}]*\}\s*from\s*"@\/features\/F5\/approve-complete\/band"/;

  it('K1569-SH-001 use-test-specs.ts と use-delegate.ts は ticketKey を approve-complete/band から import し、鍵の字 "k63" を自分で書かない。読み直しは fetchLatest を使う', () => {
    for (const src of [specs, flow]) {
      expect(src).toMatch(BAND_IMPORT);
      expect(src).not.toMatch(/"k63"/);
      expect(src).toMatch(/import\s*\{[^}]*\bfetchLatest\b[^}]*\}\s*from\s*"@\/lib\/api\/fetch-latest"/);
    }
  });

  it("K1569-SH-002 詳細の欄（useTestSpecs）は useQueryClient の qc を渡して createSpec(ticketId, title, qc) と deleteSpec(ticketId, row.id, qc) を呼ぶ。足す・外すの口を呼ぶのは createSpec と deleteSpec の中の 1 か所ずつだけ", () => {
    const hook = specs.slice(specs.indexOf("export function useTestSpecs"));
    expect(hook).toMatch(/useQueryClient\(\)/);
    expect(hook).toMatch(/createSpec\(\s*ticketId\s*,\s*title\s*,\s*qc\s*\)/);
    expect(hook).toMatch(/deleteSpec\(\s*ticketId\s*,\s*row\.id\s*,\s*qc\s*\)/);
    expect(hook).not.toMatch(/call\("createTestSpec"|call\("deleteTestSpec"/);
    expect(specs.match(/call\("createTestSpec"/g) ?? []).toHaveLength(1);
    expect(specs.match(/call\("deleteTestSpec"/g) ?? []).toHaveLength(1);
  });

  it("K1569-SH-003 足す小窓だけの形（spec-add-only.tsx）も useQueryClient の qc を渡して createSpec(ticketId, title, qc) を呼ぶ。qc の無い呼び方と口の直呼びは無い", () => {
    expect(addOnly).toMatch(/import\s*\{[^}]*\buseQueryClient\b[^}]*\}\s*from\s*"@tanstack\/react-query"/);
    expect(addOnly).toMatch(/useQueryClient\(\)/);
    expect(addOnly).toMatch(/createSpec\(\s*ticketId\s*,\s*title\s*,\s*qc\s*\)/);
    expect(addOnly).not.toMatch(/createSpec\(\s*ticketId\s*,\s*title\s*\)/);
    expect(addOnly).not.toMatch(/call\("createTestSpec"/);
  });
});
