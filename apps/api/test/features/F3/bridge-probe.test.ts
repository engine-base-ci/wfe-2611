// K-1510「Bridge の口：1 往復の確かめで『使える』・確かめ続けて切れを出す・版の比べ・Mac は Apple シリコン／Intel／Universal で選ぶ」の試験（口・本物の DB・本物の PC の印の解決）。
//   名前の頭の行 ID（K1510-API-…）は 11_tickets/K-1510.md の行の表に 1 対 1 で結ぶ。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
//   時刻は眠らずに、DB の行の時刻（sessions.last_seen_at・sessions.probe_asked_at）を動かして進める（D-191.16：時間で待たない）
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { delegateHooks } from "../../../src/hooks/delegate.js";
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
  // 仕事を取る口（takeBridgeJob・K1510-API-025〜030）は K-62 の delegateHooks の物を、この葉が手前で 1 往復を見る（D-191.1 の 3 つ目・PM の決め P6・代表の答え A7 answer=736fd53b74d9）
  f = await makeFixture([delegateHooks]);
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
    // 答えも生きている知らせ：答えの前に最後に見えた時刻を 60 秒前にしておき、答えの後に今へ進むのを見る
    await seenAgo(d.device_id, 60);
    const n0 = await f.admin.query("select 1 from notifications where member_id = $1", [p.id]);
    const a0 = await f.admin.query("select 1 from audit_events where actor_member_id = $1", [p.id]);
    const r = await result(d.device_token, probe.id, { ok: true, answer: probe.challenge });
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await json(r)).data).toEqual({ state: "ready" });
    const seen = await f.admin.query<{ s: number }>(
      "select extract(epoch from now() - last_seen_at)::float8 as s from sessions where id = $1",
      [d.device_id],
    );
    expect(seen.rows[0]!.s).toBeLessThan(5);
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
    // 制御文字（\u0000・改行・タブ・\u007f・\u0085）は消してから残す
    const a3 = await ask(p, d.device_id);
    expect(a3.status, await a3.clone().text()).toBe(200);
    const p3 = (await beatProbe(d.device_token))!;
    const r3 = await result(d.device_token, p3.id, {
      ok: false,
      code: "E-CONN-010",
      detail: "Claude\u0000 Code\nに\tログイン\u007fして\u0085いない",
    });
    expect(r3.status, await r3.clone().text()).toBe(200);
    expect(((await rowOf(p, d.device_id))["probe"] as Row)["detail"]).toBe("Claude Codeにログインしていない");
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
    // 試験の誤りの直し（cutfix-b1）：alsoIn は元の人の auth_user_id を写すので、同じアカウントにするにはログインの印（auth_user_id）を持たせる
    const p = await newPerson({ authUserId: randomUUID() });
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
    // 目録の在るフォルダでは前の探し方（フォルダの .dmg を拾う）に落とさない：同じフォルダに arm64 の dmg が在っても渡さない（上の 404 がそれ）。
    // 目録が無い頃の置き方（目録なしのフォルダ）は前の探し方のまま。ただし ?arch=x64 には arm64 の dmg を渡さない
    const plain = mkdtempSync(join(tmpdir(), "k1510-legacy-"));
    writeFileSync(join(plain, "Kaname-Bridge-1.0.5-arm64.dmg"), "Kaname-Bridge-1.0.5-arm64.dmg");
    f.release.dir = plain;
    f.release.base = "";
    const lx = await got(p, "/bridge/releases/mac/file?arch=x64");
    expect(lx.status).toBe(404);
    expect((JSON.parse(lx.body) as Row)["code"]).toBe("E-CONN-014");
    expect((await got(p, "/bridge/releases/mac/file")).body).toBe("Kaname-Bridge-1.0.5-arm64.dmg");
    expect((await got(p, "/bridge/releases/mac/file?arch=arm64")).body).toBe("Kaname-Bridge-1.0.5-arm64.dmg");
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

describe("K-1510 仕事を渡す前の 1 往復（D-191.1 の 3 つ目・PM の決め P6・代表の答え A7）", () => {
  /** 会話の仕事を 1 件、その人に積む（K-189 の bridge-take-guard.test.ts の chatJob と同じ形） */
  const chatJob = async (p: Person) => {
    const conv = (
      await f.admin.query<{ id: string }>(
        "insert into conversations (tenant_id, scope_id, owner_member_id, title) values ($1, $2, $3, 'K1510 の会話') returning id",
        [T1.tenantId, T1.rootScope, p.id],
      )
    ).rows[0]!.id;
    return (
      await f.admin.query<{ id: string }>(
        "insert into bridge_jobs (tenant_id, scope_id, member_id, conversation_id, state_id, prompt, kind, permission_mode) values ($1, $2, $3, $4, 'queued', 'K1510 の仕事', 'chat', 'manual') returning id",
        [T1.tenantId, T1.rootScope, p.id, conv],
      )
    ).rows[0]!.id;
  };
  /** PC が仕事を取りに来る（待たない）。答えの data（job と、渡す前の 1 往復が要る時だけ probe） */
  const takeRaw = async (token: string, protocol = 6) => {
    const r = await f.req("POST", "/bridge/jobs/take", {
      body: { protocol, idle: false, wait_sec: 0 },
      headers: dev(token),
    });
    expect(r.status, await r.clone().text()).toBe(201);
    return (await json(r)).data as { job: Row | null; probe?: { id: string; challenge: string } };
  };
  /** 渡った仕事の id か null */
  const take = async (token: string, protocol = 6) => {
    const job = (await takeRaw(token, protocol)).job;
    return job ? String(job["job_id"]) : null;
  };
  const jobState = async (id: string) =>
    (await f.admin.query<{ s: string }>("select state_id as s from bridge_jobs where id = $1", [id])).rows[0]!.s;
  /** 最後に通った確かめ（verified_at）を sec 秒前に動かす（眠らない） */
  const verifiedAgo = (id: string, sec: number) =>
    f.admin.query(`update sessions set verified_at = now() - make_interval(secs => $2) where id = $1`, [id, sec]);
  const wrongOf = (c: string) => (c === "ZZZZZZZZ" ? "YYYYYYYY" : "ZZZZZZZZ");

  it("K1510-API-025 答えて通らなかった PC には渡さない（10 分の内に通っていても）：job null・probe の鍵なし・確かめを作らない・仕事は待ったまま。押し直して通ると同じ仕事が渡る", async () => {
    // 答えて通らなかった → 渡さない（確かめも付けない）→ 押し直して通る → 同じ仕事が渡る
    const pf = await newPerson();
    const df = await connect(pf, "通らない PC");
    const bad = (await beatProbe(df.device_token))!;
    expect((await result(df.device_token, bad.id, { ok: true, answer: wrongOf(bad.challenge) })).status).toBe(200);
    expect((await rowOf(pf, df.device_id))["usable"]).toBe("failed");
    const held = await chatJob(pf);
    const t1 = await takeRaw(df.device_token);
    expect(t1.job).toBeNull();
    expect("probe" in t1).toBe(false);
    expect((await sessionRow(df.device_id))["probe_id"]).toBe(bad.id);
    expect(await jobState(held)).toBe("queued");
    const a = await ask(pf, df.device_id);
    expect(a.status, await a.clone().text()).toBe(200);
    const again = (await beatProbe(df.device_token))!;
    expect((await result(df.device_token, again.id, { ok: true, answer: again.challenge })).status).toBe(200);
    expect(await take(df.device_token)).toBe(held);
    expect(await jobState(held)).toBe("running");

    // 通った直後（verified_at が今）に押し直して違う答え → 10 分の内でも渡さない
    const pr = await newPerson();
    const dr = await ready(pr, "通った後に通らない PC");
    const a2 = await ask(pr, dr.device_id);
    expect(a2.status, await a2.clone().text()).toBe(200);
    const p2 = (await beatProbe(dr.device_token))!;
    expect(
      (await result(dr.device_token, p2.id, { ok: false, answer: "", code: "E-CONN-021", detail: "x" })).status,
    ).toBe(200);
    expect((await sessionRow(dr.device_id))["verified_at"]).not.toBeNull();
    const j = await chatJob(pr);
    const t2 = await takeRaw(dr.device_token);
    expect(t2.job).toBeNull();
    expect("probe" in t2).toBe(false);
    expect(await jobState(j)).toBe("queued");
  });

  it("K1510-API-026 時間（最後に通ってから 10 分の境）：599 秒前はすぐ渡す（probe の鍵なし）。ちょうど 600 秒前は渡さずに新しい確かめを付けて返し、正しく答えると次の取りで渡る。待っている仕事が無ければ確かめを作らない", async () => {
    // 599 秒：10 分の内 → すぐ渡す
    const p1 = await newPerson();
    const d1 = await ready(p1, "9 分 59 秒の PC");
    await verifiedAgo(d1.device_id, 599);
    const j1 = await chatJob(p1);
    const t1 = await takeRaw(d1.device_token);
    expect(t1.job ? String(t1.job["job_id"]) : null).toBe(j1);
    expect("probe" in t1).toBe(false);
    expect(await jobState(j1)).toBe("running");

    // ちょうど 600 秒：10 分の内に入れない → 1 往復してから渡す
    const p2 = await newPerson();
    const d2 = await ready(p2, "10 分ちょうどの PC");
    await verifiedAgo(d2.device_id, 600);
    const j2 = await chatJob(p2);
    const t2 = await takeRaw(d2.device_token);
    expect(t2.job).toBeNull();
    expect(t2.probe).toBeDefined();
    expect(t2.probe!.id).toMatch(UUID);
    expect(t2.probe!.id).not.toBe(d2.probe.id);
    expect(t2.probe!.challenge).toMatch(CHALLENGE);
    expect((await rowOf(p2, d2.device_id))["usable"]).toBe("checking");
    expect(await jobState(j2)).toBe("queued");
    expect((await result(d2.device_token, t2.probe!.id, { ok: true, answer: t2.probe!.challenge })).status).toBe(200);
    expect(await take(d2.device_token)).toBe(j2);
    expect(await jobState(j2)).toBe("running");

    // 待っている仕事が無い（700 秒）：確かめを作らない（何もしていない PC で AI を動かさない）
    const p3 = await newPerson();
    const d3 = await ready(p3, "暇な PC");
    await verifiedAgo(d3.device_id, 700);
    const t3 = await takeRaw(d3.device_token);
    expect(t3.job).toBeNull();
    expect("probe" in t3).toBe(false);
    const s3 = await sessionRow(d3.device_id);
    expect(s3["probe_state"]).toBe("ok");
    expect(s3["probe_id"]).toBe(d3.probe.id);
  });

  it("K1510-API-027 確かめ中に仕事が来た（知らせで受け取った確かめにまだ答えていない・通ったことが無い）：取る口は job null と同じ確かめ（id・challenge とも）を返し、作り直さない。答えて通ると次の取りで渡る", async () => {
    const p = await newPerson();
    const d = await connect(p, "確かめ中の PC");
    const probe = (await beatProbe(d.device_token))!;
    expect((await rowOf(p, d.device_id))["usable"]).toBe("checking");
    const j = await chatJob(p);
    const t1 = await takeRaw(d.device_token);
    expect(t1.job).toBeNull();
    expect(t1.probe).toEqual(probe);
    const t2 = await takeRaw(d.device_token);
    expect(t2.job).toBeNull();
    expect(t2.probe).toEqual(probe);
    expect((await sessionRow(d.device_id))["probe_id"]).toBe(probe.id);
    expect(await jobState(j)).toBe("queued");
    expect((await result(d.device_token, probe.id, { ok: true, answer: probe.challenge })).status).toBe(200);
    expect(await take(d.device_token)).toBe(j);
    expect(await jobState(j)).toBe("running");

    // 前提の 3 は 5 より先：最後に通ったのが 10 分の内（599 秒前）なら、押して答えを待っている確かめが在ってもすぐ渡す（同じ確かめを返さない）
    const pv = await newPerson();
    const dv = await ready(pv, "通った後に押した PC");
    const av = await ask(pv, dv.device_id);
    expect(av.status, await av.clone().text()).toBe(200);
    expect((await sessionRow(dv.device_id))["probe_state"]).toBe("pending");
    await verifiedAgo(dv.device_id, 599);
    const jv = await chatJob(pv);
    const tv = await takeRaw(dv.device_token);
    expect(tv.job ? String(tv.job["job_id"]) : null).toBe(jv);
    expect("probe" in tv).toBe(false);
    expect(await jobState(jv)).toBe("running");
  });

  it("K1510-API-028 渡す前の確かめが時間切れ：答えが来ないまま 181 秒の後の取りは新しい確かめ（前の id は 404）・仕事は待ったまま。Bridge の 2 分の時間切れ（ok false）は通らなかった PC として渡さない。押し直して通ると渡る", async () => {
    const p = await newPerson();
    const d = await ready(p, "答えが来ない PC");
    await verifiedAgo(d.device_id, 700);
    const j = await chatJob(p);
    const first = (await takeRaw(d.device_token)).probe!;
    expect(first).toBeDefined();
    await askedAgo(d.device_id, 181);
    expect((await rowOf(p, d.device_id))["usable"]).toBe("failed");
    const t2 = await takeRaw(d.device_token);
    expect(t2.job).toBeNull();
    expect(t2.probe).toBeDefined();
    expect(t2.probe!.id).not.toBe(first.id);
    expect(await jobState(j)).toBe("queued");
    const late = await result(d.device_token, first.id, { ok: true, answer: first.challenge });
    expect(late.status).toBe(404);
    expect((await json(late))["code"]).toBe("E-CONN-020");
    // Bridge の 2 分の時間切れ：ok false で返る → 通らなかった PC
    const timeout = await result(d.device_token, t2.probe!.id, {
      ok: false,
      answer: "",
      code: "E-CONN-021",
      detail: "確かめが 2 分で終わりませんでした",
    });
    expect(timeout.status).toBe(200);
    expect((await rowOf(p, d.device_id))["usable"]).toBe("failed");
    const t3 = await takeRaw(d.device_token);
    expect(t3.job).toBeNull();
    expect("probe" in t3).toBe(false);
    expect(await jobState(j)).toBe("queued");
    const a = await ask(p, d.device_id);
    expect(a.status, await a.clone().text()).toBe(200);
    const again = (await beatProbe(d.device_token))!;
    expect((await result(d.device_token, again.id, { ok: true, answer: again.challenge })).status).toBe(200);
    expect(await take(d.device_token)).toBe(j);
  });

  it("K1510-API-029 確かめに答えられない PC（知らせを送っていない・protocol 5＝答えない試験の PC も）：通ったことが無くても確かめずに今のまま渡る（probe の鍵なし・確かめを作らない）", async () => {
    // 知らせを送っていない PC（protocol 空）
    const pn = await newPerson();
    const dn = await connect(pn, "知らせ無しの PC");
    const jn = await chatJob(pn);
    const tn = await takeRaw(dn.device_token);
    expect(tn.job ? String(tn.job["job_id"]) : null).toBe(jn);
    expect("probe" in tn).toBe(false);
    expect((await sessionRow(dn.device_id))["probe_id"]).toBeNull();

    // 古い Bridge（protocol 5・確かめに答えられない）
    const po = await newPerson();
    const dold = await connect(po, "古い PC");
    expect(await beatProbe(dold.device_token, 5)).toBeNull();
    expect((await rowOf(po, dold.device_id))["usable"]).toBe("old");
    const jo = await chatJob(po);
    const to = await takeRaw(dold.device_token, 5);
    expect(to.job ? String(to.job["job_id"]) : null).toBe(jo);
    expect("probe" in to).toBe(false);
    expect((await sessionRow(dold.device_id))["probe_id"]).toBeNull();
  });

  it("K1510-API-030 待ち受けの輪の中でも門を見直す（P40）：最後に通ったのが 700 秒前・仕事が無い PC が wait_sec 付きで取りに来て、その待ちの間に仕事が積まれる → job null・新しい確かめが付く・仕事は queued", async () => {
    const p = await newPerson();
    const d = await ready(p, "待ち受ける PC");
    await verifiedAgo(d.device_id, 700);
    // 待ち受けるのは 5 分の内に仕事が在った PC（app.bridge_poll・D-097）。終わった仕事を 1 件置き、待っている仕事は無い（前提の 4 で門は通す）
    const done = await chatJob(p);
    await f.admin.query("update bridge_jobs set state_id = 'done', finished_at = now() where id = $1", [done]);
    const waiting = f.req("POST", "/bridge/jobs/take", {
      body: { protocol: 6, idle: false, wait_sec: 20 },
      headers: dev(d.device_token),
    });
    await new Promise((r) => setTimeout(r, 1_500));
    const j = await chatJob(p);
    const r = await waiting;
    expect(r.status, await r.clone().text()).toBe(201);
    const t = (await json(r)).data as { job: Row | null; probe?: { id: string; challenge: string } };
    expect(t.job).toBeNull();
    expect(t.probe).toBeDefined();
    expect(t.probe!.id).toMatch(UUID);
    expect(t.probe!.id).not.toBe(d.probe.id);
    expect(t.probe!.challenge).toMatch(CHALLENGE);
    expect(await jobState(j)).toBe("queued");
    expect((await sessionRow(d.device_id))["probe_state"]).toBe("pending");
    // 答えて通ると次の取りで渡る
    expect((await result(d.device_token, t.probe!.id, { ok: true, answer: t.probe!.challenge })).status).toBe(200);
    expect(await take(d.device_token)).toBe(j);
    expect(await jobState(j)).toBe("running");
  }, 30_000);
});
