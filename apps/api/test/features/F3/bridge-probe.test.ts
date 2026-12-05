// K-1510「Bridge の口：1 往復の確かめで『使える』・確かめ続けて切れを出す・版の比べ・Mac は Apple シリコン／Intel／Universal で選ぶ」の試験（口・本物の DB・本物の PC の印の解決）。
//   名前の頭の行 ID（K1510-API-…）は 11_tickets/K-1510.md の行の表に 1 対 1 で結ぶ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
//   時刻は眠らずに、DB の行の時刻（sessions.last_seen_at・sessions.probe_asked_at）を動かして進める（D-191.16：時間で待たない）
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeFixture, nextIp, type Fixture, type Person } from "../fixture.js";

type Row = Record<string, unknown>;
const CHALLENGE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
let f: Fixture;
let T1: { tenantId: string; rootScope: string };
let T2: { tenantId: string; rootScope: string };

const json = async (r: Response) => (await r.json()) as Row & { data?: Row };
const newPerson = (o: Parameters<Fixture["person"]>[2] = {}) => f.person(T1.tenantId, T1.rootScope, o);
const dev = (token: string) => ({ "x-bridge-session": token });
const connect = async (p: Person, label = "高本の MacBook") => {
  const c = await f.req("POST", "/bridge/pairing-codes", { body: {}, headers: p.auth });
  expect(c.status, await c.clone().text()).toBe(201);
  const code = ((await json(c)).data as { code: string }).code;
  const r = await f.req("POST", "/bridge/claim", { body: { code, device_label: label }, ip: nextIp() });
  expect(r.status, await r.clone().text()).toBe(201);
  return (await json(r)).data as { device_token: string; device_id: string };
};
const beat = (token: string, protocol: unknown = 6, version = "1.0.5") =>
  f.req("POST", "/bridge/heartbeat", { body: { health: [], protocol, version }, headers: dev(token) });
/** 生きている知らせを送り、答えの probe（{ id, challenge } か null）を返す */
const beatProbe = async (token: string, protocol: unknown = 6) => {
  const r = await beat(token, protocol);
  expect(r.status, await r.clone().text()).toBe(201);
  return ((await json(r)).data as { probe?: { id: string; challenge: string } | null }).probe ?? null;
};
const result = (token: string, probeId: string, body: unknown) =>
  f.req("POST", `/bridge/probes/${probeId}/result`, { body, headers: dev(token) });
const ask = (p: Person, deviceId: string, body: unknown = {}, headers = p.auth) =>
  f.req("POST", `/bridge/devices/${deviceId}/probe`, { body, headers });
const devices = async (p: Person) => {
  const r = await f.req("GET", "/bridge/devices", { headers: p.auth });
  expect(r.status, await r.clone().text()).toBe(200);
  return (await json(r)).data as unknown as Row[];
};
const rowOf = async (p: Person, id: string) => (await devices(p)).find((d) => d["id"] === id)!;
const sessionRow = async (id: string) =>
  (await f.admin.query<Row>("select * from sessions where id = $1", [id])).rows[0]!;
/** 最後に見えた時刻を sec 秒前に動かす（眠らない） */
const seenAgo = (id: string, sec: number) =>
  f.admin.query(`update sessions set last_seen_at = now() - make_interval(secs => $2) where id = $1`, [id, sec]);
/** 確かめを頼んだ時刻を sec 秒前に動かす（眠らない） */
const askedAgo = (id: string, sec: number) =>
  f.admin.query(`update sessions set probe_asked_at = now() - make_interval(secs => $2) where id = $1`, [id, sec]);
/** つないで最初の知らせ → 確かめに正しく答えて「使える」にする */
const ready = async (p: Person, label?: string) => {
  const d = await connect(p, label);
  const probe = (await beatProbe(d.device_token))!;
  const r = await result(d.device_token, probe.id, { ok: true, answer: probe.challenge });
  expect(r.status, await r.clone().text()).toBe(200);
  return { ...d, probe };
};

beforeAll(async () => {
  f = await makeFixture();
  T1 = await f.company("K1510 の会社 1");
  T2 = await f.company("K1510 の会社 2");
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("K-1510 1 往復の確かめ（つないだ時・つなぎ直した時・押した時）", () => {
  it("K1510-API-001 つないで最初の生きている知らせ（protocol 6）：答えに確かめ（id・英数字 8 けたの challenge）が付き、一覧は usable checking・probe.state checking", async () => {
    const p = await newPerson();
    const d = await connect(p);
    const before = await rowOf(p, d.device_id);
    expect(before["usable"]).toBe("waiting");
    expect(before["probe"]).toBeNull();
    const probe = await beatProbe(d.device_token);
    expect(probe).not.toBeNull();
    expect(probe!.id).toMatch(UUID);
    expect(probe!.challenge).toMatch(CHALLENGE);
    const row = await rowOf(p, d.device_id);
    expect(row["state"]).toBe("live");
    expect(row["usable"]).toBe("checking");
    expect(row["verified_at"]).toBeNull();
    expect(row["protocol"]).toBe(6);
    expect(row["probe"]).toMatchObject({ state: "checking", code: null, done_at: null });
    // challenge は PC だけに渡す（一覧には出さない）
    expect(JSON.stringify(await devices(p))).not.toContain(probe!.challenge);
    // 確かめが返る前の知らせでは同じ確かめを返す（新しく作らない）
    const again = await beatProbe(d.device_token);
    expect(again).toEqual(probe);
  });

  it("K1510-API-002 確かめに正しい答え（ok true・answer＝challenge）：200 state ready・一覧は usable ready で verified_at が付く。生きている間の次の知らせは確かめを返さない。知らせ・証跡の行は増えない", async () => {
    const p = await newPerson();
    const d = await connect(p);
    const probe = (await beatProbe(d.device_token))!;
    const n0 = await f.admin.query("select 1 from notifications where member_id = $1", [p.id]);
    const a0 = await f.admin.query("select 1 from audit_events where actor_member_id = $1", [p.id]);
    const r = await result(d.device_token, probe.id, { ok: true, answer: probe.challenge });
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await json(r)).data).toEqual({ state: "ready" });
    const row = await rowOf(p, d.device_id);
    expect(row["usable"]).toBe("ready");
    expect(typeof row["verified_at"]).toBe("string");
    expect(row["probe"]).toMatchObject({ state: "ready", code: null });
    expect(typeof (row["probe"] as Row)["done_at"]).toBe("string");
    expect(await beatProbe(d.device_token)).toBeNull();
    expect((await rowOf(p, d.device_id))["usable"]).toBe("ready");
    expect((await f.admin.query("select 1 from notifications where member_id = $1", [p.id])).rowCount).toBe(
      n0.rowCount,
    );
    expect((await f.admin.query("select 1 from audit_events where actor_member_id = $1", [p.id])).rowCount).toBe(
      a0.rowCount,
    );
  });

  it("K1510-API-003 答えが challenge と違う（ok true のまま）：200 state failed・usable failed・probe.code E-CONN-021・verified_at は付かない", async () => {
    const p = await newPerson();
    const d = await connect(p);
    const probe = (await beatProbe(d.device_token))!;
    const wrong = probe.challenge === "ZZZZZZZZ" ? "YYYYYYYY" : "ZZZZZZZZ";
    const r = await result(d.device_token, probe.id, { ok: true, answer: wrong });
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await json(r)).data).toEqual({ state: "failed" });
    const row = await rowOf(p, d.device_id);
    expect(row["usable"]).toBe("failed");
    expect(row["verified_at"]).toBeNull();
    expect(row["probe"]).toMatchObject({ state: "failed", code: "E-CONN-021" });
    // 通らなかった確かめは知らせのたびに作り直さない（押し直しか、つなぎ直しで作る）
    expect(await beatProbe(d.device_token)).toBeNull();
  });

  it("K1510-API-004 AI が動かない（ok false）：目録に在る番号（E-CONN-010）と理由はそのまま残す・目録に無い番号は E-CONN-021 に・理由は 500 字で切る", async () => {
    const p = await newPerson();
    const d = await connect(p);
    const probe = (await beatProbe(d.device_token))!;
    const r = await result(d.device_token, probe.id, {
      ok: false,
      code: "E-CONN-010",
      detail: "Claude Code にログインしていない",
    });
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await json(r)).data).toEqual({ state: "failed" });
    expect((await rowOf(p, d.device_id))["probe"]).toMatchObject({
      state: "failed",
      code: "E-CONN-010",
      detail: "Claude Code にログインしていない",
    });
    // 押し直して、知らない番号と長い理由
    const a = await ask(p, d.device_id);
    expect(a.status, await a.clone().text()).toBe(200);
    const p2 = (await beatProbe(d.device_token))!;
    const r2 = await result(d.device_token, p2.id, { ok: false, code: "E-XXX-999", detail: "あ".repeat(600) });
    expect(r2.status, await r2.clone().text()).toBe(200);
    const pr = (await rowOf(p, d.device_id))["probe"] as Row;
    expect(pr["code"]).toBe("E-CONN-021");
    expect([...String(pr["detail"])]).toHaveLength(500);
  });

  it("K1510-API-005 時間の切れ目：頼んでから 179 秒は checking のまま・181 秒で usable failed（probe.code E-CONN-022）。切れた後の答えは 404 E-CONN-020 で状態は変わらない", async () => {
    const p = await newPerson();
    const d = await connect(p);
    const probe = (await beatProbe(d.device_token))!;
    await askedAgo(d.device_id, 179);
    expect((await rowOf(p, d.device_id))["usable"]).toBe("checking");
    await askedAgo(d.device_id, 181);
    const row = await rowOf(p, d.device_id);
    expect(row["usable"]).toBe("failed");
    expect(row["probe"]).toMatchObject({ state: "failed", code: "E-CONN-022" });
    const r = await result(d.device_token, probe.id, { ok: true, answer: probe.challenge });
    expect(r.status).toBe(404);
    const j = await json(r);
    expect(j["code"]).toBe("E-CONN-020");
    expect(j["details"]).toBeUndefined();
    expect((await rowOf(p, d.device_id))["usable"]).toBe("failed");
    expect((await sessionRow(d.device_id))["verified_at"]).toBeNull();
    // 切れた確かめは知らせのたびに作り直さない
    expect(await beatProbe(d.device_token)).toBeNull();
  });

  it("K1510-API-006 もう答えた確かめにもう一度答える・無い id・別の PC の確かめの id：どれも 404 E-CONN-020（同じ答え・欄も details も無い）。状態は 1 回目のまま", async () => {
    const p = await newPerson();
    const a = await ready(p, "PC A");
    const again = await result(a.device_token, a.probe.id, { ok: false, code: "E-CONN-010" });
    expect(again.status).toBe(404);
    expect((await json(again))["code"]).toBe("E-CONN-020");
    expect((await rowOf(p, a.device_id))["usable"]).toBe("ready");
    const none = await result(a.device_token, "00000000-0000-4000-8000-000000000000", { ok: true, answer: "AAAAAAAA" });
    expect(none.status).toBe(404);
    expect((await json(none))["code"]).toBe("E-CONN-020");
    const b = await connect(p, "PC B");
    const pb = (await beatProbe(b.device_token))!;
    const cross = await result(a.device_token, pb.id, { ok: true, answer: pb.challenge });
    expect(cross.status).toBe(404);
    const cj = await json(cross);
    expect(cj["code"]).toBe("E-CONN-020");
    expect(cj["details"]).toBeUndefined();
    expect((await rowOf(p, b.device_id))["usable"]).toBe("checking");
  });

  it("K1510-API-007 確かめ続ける：使える PC の最後の知らせが 74 秒前なら次の知らせは確かめを返さず ready のまま・76 秒前なら一覧は usable lost（state asleep）で、次の知らせは新しい確かめ（前と違う id）を返し checking", async () => {
    const p = await newPerson();
    const d = await ready(p);
    await seenAgo(d.device_id, 74);
    expect(await beatProbe(d.device_token)).toBeNull();
    expect((await rowOf(p, d.device_id))["usable"]).toBe("ready");
    await seenAgo(d.device_id, 76);
    const lost = await rowOf(p, d.device_id);
    expect(lost["state"]).toBe("asleep");
    expect(lost["usable"]).toBe("lost");
    const next = await beatProbe(d.device_token);
    expect(next).not.toBeNull();
    expect(next!.id).not.toBe(d.probe.id);
    const row = await rowOf(p, d.device_id);
    expect(row["usable"]).toBe("checking");
    // 前に使えた時刻は残す（画面の「◯時に確かめた」）
    expect(typeof row["verified_at"]).toBe("string");
    // 前の確かめの id にはもう答えられない
    const old = await result(d.device_token, d.probe.id, { ok: true, answer: d.probe.challenge });
    expect(old.status).toBe(404);
    expect((await json(old))["code"]).toBe("E-CONN-020");
  });

  it("K1510-API-008 押して確かめ直す（askDeviceProbe）：200 で probe_id・state checking・asked_at。次の知らせがその確かめを返す。返る前に押し重ねると同じ probe_id（asked_at も同じ）。181 秒たった後に押すと新しい id", async () => {
    const p = await newPerson();
    const d = await ready(p);
    const r = await ask(p, d.device_id);
    expect(r.status, await r.clone().text()).toBe(200);
    const a = (await json(r)).data as { probe_id: string; state: string; asked_at: string };
    expect(a.probe_id).toMatch(UUID);
    expect(a.state).toBe("checking");
    expect(Number.isNaN(Date.parse(a.asked_at))).toBe(false);
    expect((await rowOf(p, d.device_id))["usable"]).toBe("checking");
    const b = (await json(await ask(p, d.device_id))).data as typeof a;
    expect(b).toEqual(a);
    const got = await beatProbe(d.device_token);
    expect(got!.id).toBe(a.probe_id);
    await askedAgo(d.device_id, 181);
    const c = (await json(await ask(p, d.device_id))).data as typeof a;
    expect(c.probe_id).not.toBe(a.probe_id);
  });

  it("K1510-API-009 眠っている PC（最後の知らせが 76 秒前）・まだ知らせの無い PC に押す：409 E-CONN-018。確かめは作らない", async () => {
    const p = await newPerson();
    const d = await ready(p);
    await seenAgo(d.device_id, 76);
    const r = await ask(p, d.device_id);
    expect(r.status).toBe(409);
    expect((await json(r))["code"]).toBe("E-CONN-018");
    expect((await sessionRow(d.device_id))["probe_id"]).toBe(d.probe.id);
    const w = await connect(p, "まだの PC");
    const rw = await ask(p, w.device_id);
    expect(rw.status).toBe(409);
    expect((await json(rw))["code"]).toBe("E-CONN-018");
    expect((await sessionRow(w.device_id))["probe_id"]).toBeNull();
  });

  it("K1510-API-010 古い Bridge（protocol 5・数でない protocol）：知らせは 201 で確かめを返さず outdated は false のまま・一覧は usable old。押すと 409 E-CONN-019。protocol 7 は確かめを返す", async () => {
    const p = await newPerson();
    const d = await connect(p);
    const r = await beat(d.device_token, 5);
    expect(r.status).toBe(201);
    const data = (await json(r)).data!;
    expect(data["probe"]).toBeNull();
    expect(data["outdated"]).toBe(false);
    expect((await rowOf(p, d.device_id))["usable"]).toBe("old");
    expect((await rowOf(p, d.device_id))["protocol"]).toBe(5);
    const a = await ask(p, d.device_id);
    expect(a.status).toBe(409);
    expect((await json(a))["code"]).toBe("E-CONN-019");
    expect(await beatProbe(d.device_token, "abc")).toBeNull();
    expect((await rowOf(p, d.device_id))["usable"]).toBe("old");
    const n = await connect(p, "新しい PC");
    expect(await beatProbe(n.device_token, 7)).not.toBeNull();
  });

  it("K1510-API-011 押す人：他の人の PC・外した PC・無い PC は 404 NOT_FOUND（同じ答え）・同じアカウントの別の会社の画面からは押せる・取引先と運営の役・同意し直しが要るセッション（E-AUTH-010）は 403・ログインなしは 401", async () => {
    const p = await newPerson();
    const d = await ready(p);
    const other = await newPerson();
    const o = await ask(other, d.device_id);
    expect(o.status).toBe(404);
    expect((await json(o))["code"]).toBe("NOT_FOUND");
    const none = await ask(p, "00000000-0000-4000-8000-000000000000");
    expect(none.status).toBe(404);
    const there = await f.alsoIn(p, T2.tenantId, T2.rootScope);
    const t = await ask(there, d.device_id);
    expect(t.status, await t.clone().text()).toBe(200);
    for (const role of ["client", "ops"] as const) {
      expect((await ask(p, d.device_id, {}, f.as(p, role))).status).toBe(403);
    }
    expect((await f.req("POST", `/bridge/devices/${d.device_id}/probe`, { body: {} })).status).toBe(401);
    // 同意し直しが要るセッション（K-53 の印）：403・E-AUTH-010
    const pend = await ask(p, d.device_id, {}, f.pending(p));
    expect(pend.status).toBe(403);
    expect((await json(pend))["code"]).toBe("E-AUTH-010");
    // 外した PC（外す口そのものは K-375 の試験が見る。ここは外した後の行だけを作る）
    await f.admin.query("update sessions set revoked_at = now() where id = $1", [d.device_id]);
    const gone = await ask(p, d.device_id);
    expect(gone.status).toBe(404);
    expect((await json(gone))["code"]).toBe("NOT_FOUND");
  });

  it("K1510-API-012 答える PC：画面のログインの人は 403・PC の印なしと外した PC の印は 401。どれも確かめは checking のまま", async () => {
    const p = await newPerson();
    const d = await connect(p);
    const probe = (await beatProbe(d.device_token))!;
    const web = await f.req("POST", `/bridge/probes/${probe.id}/result`, {
      body: { ok: true, answer: probe.challenge },
      headers: p.auth,
    });
    expect(web.status).toBe(403);
    const anon = await f.req("POST", `/bridge/probes/${probe.id}/result`, {
      body: { ok: true, answer: probe.challenge },
    });
    expect(anon.status).toBe(401);
    expect((await rowOf(p, d.device_id))["usable"]).toBe("checking");
    await f.admin.query("update sessions set revoked_at = now() where id = $1", [d.device_id]);
    const revoked = await result(d.device_token, probe.id, { ok: true, answer: probe.challenge });
    expect(revoked.status).toBe(401);
    expect((await sessionRow(d.device_id))["probe_state"]).toBe("pending");
  });

  it("K1510-API-013 答えの形：ok が無い・真偽でない・answer が 41 字・code が 21 字・知らない欄・:id が uuid でない は 422。確かめは checking のまま", async () => {
    const p = await newPerson();
    const d = await connect(p);
    const probe = (await beatProbe(d.device_token))!;
    for (const body of [
      {},
      { ok: "true", answer: probe.challenge },
      { ok: true, answer: "A".repeat(41) },
      { ok: false, code: "E".repeat(21) },
      { ok: true, answer: probe.challenge, extra: 1 },
    ]) {
      const r = await result(d.device_token, probe.id, body);
      expect(r.status, JSON.stringify(body)).toBe(422);
    }
    expect((await result(d.device_token, "abc", { ok: true, answer: probe.challenge })).status).toBe(422);
    expect((await rowOf(p, d.device_id))["usable"]).toBe("checking");
  });

  it("K1510-API-014 押す口の形：知らない欄・:id が uuid でない は 422。確かめは作らない", async () => {
    const p = await newPerson();
    const d = await ready(p);
    expect((await ask(p, d.device_id, { prompt: "ほかの文" })).status).toBe(422);
    expect((await ask(p, "abc")).status).toBe(422);
    expect((await sessionRow(d.device_id))["probe_id"]).toBe(d.probe.id);
  });

  it("K1510-API-015 確かめは PC ごと：同じ人の 2 台目の知らせには 1 台目の確かめを返さず、自分の確かめを返す。1 台目が使えても 2 台目は checking", async () => {
    const p = await newPerson();
    const a = await ready(p, "PC A");
    const b = await connect(p, "PC B");
    const pb = await beatProbe(b.device_token);
    expect(pb!.id).not.toBe(a.probe.id);
    expect((await rowOf(p, a.device_id))["usable"]).toBe("ready");
    expect((await rowOf(p, b.device_id))["usable"]).toBe("checking");
  });

  it("K1510-API-016 失敗：確かめの結果を DB に書けない：503・E-PAGE-003（DB の文は答えにもログにも出さない）。確かめは checking のまま・verified_at は付かない", async () => {
    const p = await newPerson();
    const d = await connect(p);
    const probe = (await beatProbe(d.device_token))!;
    await f.admin.query(`create or replace function app.k1510_fail() returns trigger language plpgsql as $$ begin
      if new.id = '${d.device_id}' then raise exception 'k1510 試験の失敗'; end if; return new; end $$`);
    await f.admin.query(
      "create trigger k1510_fail before update on sessions for each row when (new.probe_state is distinct from old.probe_state) execute function app.k1510_fail()",
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const r = await result(d.device_token, probe.id, { ok: true, answer: probe.challenge });
      expect(r.status).toBe(503);
      const text = await r.text();
      expect(text).not.toContain("k1510 試験の失敗");
      expect((JSON.parse(text) as Row)["code"]).toBe("E-PAGE-003");
      const logs = spy.mock.calls.map((c) => c.map(String).join(" ")).join("\n");
      expect(logs).not.toContain("k1510 試験の失敗");
      expect(logs).not.toContain(d.device_token);
      expect(logs).not.toContain(probe.challenge);
    } finally {
      spy.mockRestore();
      await f.admin.query("drop trigger k1510_fail on sessions");
      await f.admin.query("drop function app.k1510_fail()");
    }
    const s = await sessionRow(d.device_id);
    expect(s["probe_state"]).toBe("pending");
    expect(s["verified_at"]).toBeNull();
  });

  it("K1510-API-017 押す口の上限：同じ人が 1 分に 11 回目は 429・retry_after_sec は 1〜60 の整数", async () => {
    const p = await newPerson();
    const d = await ready(p);
    for (let i = 0; i < 10; i += 1) {
      const r = await ask(p, d.device_id);
      expect(r.status, `${i + 1} 回目`).toBe(200);
    }
    const r = await ask(p, d.device_id);
    expect(r.status).toBe(429);
    const sec = (await json(r))["retry_after_sec"];
    expect(Number.isInteger(sec)).toBe(true);
    expect(sec as number).toBeGreaterThanOrEqual(1);
    expect(sec as number).toBeLessThanOrEqual(60);
  });

  it("K1510-API-018 一覧の形：前の欄（state live／asleep／waiting・version・health・browser）は前のまま、usable・verified_at・protocol・probe が足される。外した PC は出ない", async () => {
    const p = await newPerson();
    const d = await ready(p);
    const row = await rowOf(p, d.device_id);
    for (const k of [
      "id",
      "device_label",
      "state",
      "last_seen_at",
      "connected_at",
      "version",
      "health",
      "health_at",
      "browser",
      "revoke_reason",
      "usable",
      "verified_at",
      "protocol",
      "probe",
    ])
      expect(row, k).toHaveProperty(k);
    expect(Object.keys(row["probe"] as Row).sort()).toEqual(["asked_at", "code", "detail", "done_at", "state"]);
    expect(row["version"]).toBe("1.0.5");
    expect(row["state"]).toBe("live");
    expect(["waiting", "checking", "ready", "failed", "lost", "old"]).toContain(row["usable"]);
  });
});

describe("K-1510 版の比べ（同じ／古い／新しい／壊れた）", () => {
  const manifest = (files: Row[], version = "1.4.0") => {
    const dir = mkdtempSync(join(tmpdir(), "k1510-release-"));
    writeFileSync(
      join(dir, "kaname-bridge.json"),
      JSON.stringify({ version, released_at: "2026-12-06T00:00:00Z", files }),
    );
    return dir;
  };
  const file = (platform: string, arch: string, kind: string, name: string, bytes = Buffer.from(name)) => ({
    platform,
    arch,
    kind,
    name,
    sha256: sha(bytes.toString()),
    size: bytes.length,
  });
  const put = (dir: string, name: string) => {
    writeFileSync(join(dir, name), Buffer.from(name));
  };
  const latest = async (p: Person, q: string) => {
    const r = await f.req("GET", `/bridge/releases/latest${q}`, { headers: p.auth });
    expect(r.status, await r.clone().text()).toBe(200);
    return (await json(r)).data!;
  };

  it("K1510-API-019 version を付けて新しい版を見る：同じ 1.4.0 は same・1.3.9 は old・1.10.0 は newer（数で比べる）・1.4.0-dev は old・1.4・abc・空でない 41 字は broken。version を付けなければ compare は無い", async () => {
    f.release.dir = manifest([file("mac", "arm64", "app", "Kaname-Bridge-1.4.0-arm64-mac.zip")]);
    f.release.base = "";
    const p = await newPerson();
    const cases: [string, string][] = [
      ["1.4.0", "same"],
      ["1.3.9", "old"],
      ["1.10.0", "newer"],
      ["1.4.0-dev", "old"],
      ["1.4", "broken"],
      ["abc", "broken"],
      ["1".repeat(41), "broken"],
    ];
    for (const [v, want] of cases)
      expect((await latest(p, `?version=${encodeURIComponent(v)}`))["compare"], v).toBe(want);
    const plain = await latest(p, "");
    expect(plain).not.toHaveProperty("compare");
    expect(plain).toMatchObject({ released: true, version: "1.4.0" });
  });

  it("K1510-API-020 まだ配っていない × version 付き：{ released: false, compare: unknown }。version 無しは前のまま { released: false } だけ", async () => {
    f.release.dir = "";
    f.release.base = "";
    const p = await newPerson();
    expect(await latest(p, "?version=1.0.5")).toEqual({ released: false, compare: "unknown" });
    expect(await latest(p, "")).toEqual({ released: false });
  });
});

describe("K-1510 Mac の配布物を選ぶ（Universal・Apple シリコン・Intel）", () => {
  const dirWith = (files: { platform: string; arch: string; kind: string; name: string }[]) => {
    const dir = mkdtempSync(join(tmpdir(), "k1510-mac-"));
    const listed = files.map((x) => {
      const bytes = Buffer.from(x.name);
      writeFileSync(join(dir, x.name), bytes);
      return { ...x, sha256: sha(bytes.toString()), size: bytes.length };
    });
    writeFileSync(
      join(dir, "kaname-bridge.json"),
      JSON.stringify({ version: "1.0.5", released_at: "2026-12-06T00:00:00Z", files: listed }),
    );
    f.release.dir = dir;
    f.release.base = "";
  };
  const got = async (p: Person, path: string) => {
    const r = await f.req("GET", path, { headers: p.auth });
    return {
      status: r.status,
      body: r.status === 200 ? Buffer.from(await r.arrayBuffer()).toString() : await r.text(),
    };
  };

  it("K1510-API-021 Universal の目録：Mac のインストーラは arch を付けても付けなくても Universal の 1 本・新しい版は arm64 にも x64 にも Universal の中身", async () => {
    dirWith([
      { platform: "mac", arch: "universal", kind: "installer", name: "Kaname-Bridge-1.0.5-universal.dmg" },
      { platform: "mac", arch: "universal", kind: "app", name: "Kaname-Bridge-1.0.5-universal-mac.zip" },
      { platform: "win", arch: "x64", kind: "installer", name: "Kaname-Bridge-Setup-1.0.5.exe" },
    ]);
    const p = await newPerson();
    for (const q of ["", "?arch=arm64", "?arch=x64"])
      expect((await got(p, `/bridge/releases/mac/file${q}`)).body, q).toBe("Kaname-Bridge-1.0.5-universal.dmg");
    for (const arch of ["arm64", "x64"]) {
      const r = await f.req("GET", `/bridge/releases/latest?os=mac&arch=${arch}`, { headers: p.auth });
      expect(((await json(r)).data!["update"] as Row)["name"], arch).toBe("Kaname-Bridge-1.0.5-universal-mac.zip");
    }
  });

  it("K1510-API-022 CPU ごとの目録：?arch=x64 は Intel の dmg・?arch=arm64 と arch 無しは Apple シリコンの dmg。新しい版も CPU どおり", async () => {
    dirWith([
      { platform: "mac", arch: "arm64", kind: "installer", name: "Kaname-Bridge-1.0.5-arm64.dmg" },
      { platform: "mac", arch: "x64", kind: "installer", name: "Kaname-Bridge-1.0.5-x64.dmg" },
      { platform: "mac", arch: "arm64", kind: "app", name: "Kaname-Bridge-1.0.5-arm64-mac.zip" },
      { platform: "mac", arch: "x64", kind: "app", name: "Kaname-Bridge-1.0.5-x64-mac.zip" },
    ]);
    const p = await newPerson();
    expect((await got(p, "/bridge/releases/mac/file?arch=x64")).body).toBe("Kaname-Bridge-1.0.5-x64.dmg");
    expect((await got(p, "/bridge/releases/mac/file?arch=arm64")).body).toBe("Kaname-Bridge-1.0.5-arm64.dmg");
    expect((await got(p, "/bridge/releases/mac/file")).body).toBe("Kaname-Bridge-1.0.5-arm64.dmg");
    const r = await f.req("GET", "/bridge/releases/latest?os=mac&arch=x64", { headers: p.auth });
    expect(((await json(r)).data!["update"] as Row)["name"]).toBe("Kaname-Bridge-1.0.5-x64-mac.zip");
  });

  it("K1510-API-023 Intel の Mac に Apple シリコンの物を渡さない：arm64 だけの目録で ?arch=x64 は 404 E-CONN-014・新しい版の update は null", async () => {
    dirWith([
      { platform: "mac", arch: "arm64", kind: "installer", name: "Kaname-Bridge-1.0.5-arm64.dmg" },
      { platform: "mac", arch: "arm64", kind: "app", name: "Kaname-Bridge-1.0.5-arm64-mac.zip" },
    ]);
    const p = await newPerson();
    const r = await got(p, "/bridge/releases/mac/file?arch=x64");
    expect(r.status).toBe(404);
    expect((JSON.parse(r.body) as Row)["code"]).toBe("E-CONN-014");
    const l = await f.req("GET", "/bridge/releases/latest?os=mac&arch=x64", { headers: p.auth });
    expect((await json(l)).data!["update"]).toBeNull();
  });

  it("K1510-API-024 入力と目録の形：?arch=riscv は 422 欄 arch・Windows の Universal を含む目録は配っていない扱い（released false・win は E-CONN-014）", async () => {
    dirWith([{ platform: "mac", arch: "universal", kind: "installer", name: "Kaname-Bridge-1.0.5-universal.dmg" }]);
    const p = await newPerson();
    const bad = await f.req("GET", "/bridge/releases/mac/file?arch=riscv", { headers: p.auth });
    expect(bad.status).toBe(422);
    const fields = (((await json(bad))["details"] as { field: string }[] | undefined) ?? []).map((d) => d.field);
    expect(fields).toContain("arch");
    dirWith([{ platform: "win", arch: "universal", kind: "installer", name: "Kaname-Bridge-Setup-1.0.5.exe" }]);
    const l = await f.req("GET", "/bridge/releases/latest", { headers: p.auth });
    expect((await json(l)).data).toEqual({ released: false });
    const w = await got(p, "/bridge/releases/win/file");
    expect(w.status).toBe(404);
    expect((JSON.parse(w.body) as Row)["code"]).toBe("E-CONN-014");
  });
});
