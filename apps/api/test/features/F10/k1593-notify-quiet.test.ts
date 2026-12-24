// K-1593「静かにする時間（夜と休みの日）を曜日・時刻・祝日で自由に選べるようにする」の口と DB の試験（本物の DB・偽の画面のログイン。土台 me.harness.ts）。
//   行 ID（K1593-API-…）は 11_tickets/K-1593.md の表と 1 対 1。決定 D-192.11（D-154.60 の「4 つの型」を改める）。
//   quiet_hours = { night: { start: "HH:MM", end: "HH:MM" } | null, off_days: ["mon".."sun"], holidays: boolean }
//   30 分きざみ・始まりと終わりが同じは 422・終わりが前は翌日まで（正しい値）・曜日は重ならない。祝日の暦と、読んでメールを止める側（K-67）は作らない。
// テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { setupMe, type P } from "./me.harness.js";

// 土台に渡すのは口の振る舞いの hooks のファイル（apps/api/src/hooks/me-notify.ts・K-837 と同じ 3 つの口）
const h = setupMe("me-notify.ts");
const DEFAULT = { night: { start: "20:00", end: "08:00" }, off_days: ["sat", "sun"], holidays: false };
const get = (p: P, ws?: string) => h.call(p, "GET", `/me/notification-settings${ws ? `?workspace_id=${ws}` : ""}`);
const patch = (p: P, body: unknown) => h.call(p, "PATCH", "/me/notification-settings", { body });
const data = async (r: Response) => (await h.json(r)).data as Record<string, unknown>;
const stored = async (p: P) =>
  (
    await h.one<{ quiet_hours: unknown } | undefined>(
      "select quiet_hours from notification_settings where member_id = $1",
      [p.id],
    )
  )?.quiet_hours;
/** 422 と、最初の誤りの欄の名前 */
async function refused(p: P, quiet: unknown): Promise<string> {
  const r = await patch(p, { quiet_hours: quiet });
  expect(r.status, JSON.stringify(quiet)).toBe(422);
  return String((await h.json(r)).details?.[0]?.field ?? "");
}

describe("K-1593 静かにする時間を自由に選ぶ（updateNotificationSettings・getNotificationSettings・移し）", () => {
  it("K1593-API-001 まだ保存が無い：quiet_hours は既定 { night 20:00〜08:00・off_days sat・sun・holidays 偽 }（前の既定の型と同じ値）・鍵は night・off_days・holidays の 3 つだけ・preset は無い", async () => {
    await h.ready();
    const w = await h.world();
    const q = (await data(await get(w.member)))["quiet_hours"] as Record<string, unknown>;
    expect(q).toEqual(DEFAULT);
    expect(Object.keys(q).sort()).toEqual(["holidays", "night", "off_days"]);
  });

  it("K1593-API-002 自由な値を保存して読み直す：毎日 22:00〜翌 07:00 と日曜と祝日 → 200 で同じ形・読み直しも同じ・DB の列にも同じ値（preset の鍵は無い）", async () => {
    await h.ready();
    const w = await h.world();
    const q = { night: { start: "22:00", end: "07:00" }, off_days: ["sun"], holidays: true };
    const r = await patch(w.member, { quiet_hours: q });
    expect(r.status, await r.clone().text()).toBe(200);
    expect((await data(r))["quiet_hours"]).toEqual(q);
    expect((await data(await get(w.member)))["quiet_hours"]).toEqual(q);
    expect(await stored(w.member)).toEqual(q);
  });

  it("K1593-API-003 曜日の並び：送った順（sun・mon・wed）に依らず、答えと DB は週の順（mon・wed・sun）・7 つ全部も通る", async () => {
    await h.ready();
    const w = await h.world();
    const r = await patch(w.member, { quiet_hours: { night: null, off_days: ["sun", "mon", "wed"], holidays: false } });
    expect(r.status, await r.clone().text()).toBe(200);
    expect(((await data(r))["quiet_hours"] as Record<string, unknown>)["off_days"]).toEqual(["mon", "wed", "sun"]);
    expect((await stored(w.member)) as Record<string, unknown>).toMatchObject({ off_days: ["mon", "wed", "sun"] });
    const all = ["sat", "fri", "thu", "wed", "tue", "mon", "sun"];
    const r2 = await patch(w.member, { quiet_hours: { night: null, off_days: all, holidays: true } });
    expect(r2.status).toBe(200);
    expect(((await data(r2))["quiet_hours"] as Record<string, unknown>)["off_days"]).toEqual([
      "mon",
      "tue",
      "wed",
      "thu",
      "fri",
      "sat",
      "sun",
    ]);
  });

  it("K1593-API-004 夜の枠：終わりが始まりより前（20:00〜08:00・23:30〜00:00）は翌日までとして通る・始まりより後（09:00〜18:00）も通る・night null（時刻で止めない）も通る", async () => {
    await h.ready();
    const w = await h.world();
    for (const night of [
      { start: "20:00", end: "08:00" },
      { start: "23:30", end: "00:00" },
      { start: "09:00", end: "18:00" },
      { start: "00:00", end: "23:30" },
      null,
    ]) {
      const q = { night, off_days: [], holidays: false };
      const r = await patch(w.member, { quiet_hours: q });
      expect(r.status, JSON.stringify(night)).toBe(200);
      expect((await data(r))["quiet_hours"], JSON.stringify(night)).toEqual(q);
    }
  });

  it("K1593-API-005 始まりと終わりが同じ時刻（08:00〜08:00・00:00〜00:00・21:30〜21:30）は 422・欄 quiet_hours.night.end・何も保存されない（前の値のまま）", async () => {
    await h.ready();
    const w = await h.world();
    for (const t of ["08:00", "00:00", "21:30"])
      expect(await refused(w.member, { night: { start: t, end: t }, off_days: [], holidays: false })).toBe(
        "quiet_hours.night.end",
      );
    expect(await stored(w.member)).toBeUndefined();
    const before = { night: { start: "22:00", end: "06:00" }, off_days: ["sat"], holidays: false };
    expect((await patch(w.member, { quiet_hours: before })).status).toBe(200);
    await refused(w.member, { night: { start: "22:00", end: "22:00" }, off_days: ["sun"], holidays: true });
    expect((await data(await get(w.member)))["quiet_hours"]).toEqual(before);
  });

  it("K1593-API-006 30 分きざみの HH:MM でない時刻は 422（欄 quiet_hours.night.start／end）：22:15・22:45・7:00（頭の 0 が無い）・24:00・22:00:00・２２:００（全角）・空・数・null", async () => {
    await h.ready();
    const w = await h.world();
    for (const bad of ["22:15", "22:45", "7:00", "24:00", "22:00:00", "２２:００", "", 2200, null]) {
      expect(await refused(w.member, { night: { start: bad, end: "08:00" }, off_days: [], holidays: false })).toBe(
        "quiet_hours.night.start",
      );
      expect(await refused(w.member, { night: { start: "20:00", end: bad }, off_days: [], holidays: false })).toBe(
        "quiet_hours.night.end",
      );
    }
    expect(await stored(w.member)).toBeUndefined();
  });

  it("K1593-API-007 曜日の誤りは 422（欄 quiet_hours.off_days）：知らない曜日（SAT・saturday・sat2・空・数）・重なる曜日（sat・sat）・8 つ・並びでない（字）", async () => {
    await h.ready();
    const w = await h.world();
    for (const off_days of [
      ["SAT"],
      ["saturday"],
      ["sat2"],
      [""],
      [6],
      ["sat", "sat"],
      ["mon", "tue", "wed", "thu", "fri", "sat", "sun", "mon"],
      "sat",
      null,
    ])
      expect(await refused(w.member, { night: null, off_days, holidays: false }), JSON.stringify(off_days)).toBe(
        "quiet_hours.off_days",
      );
    expect(await stored(w.member)).toBeUndefined();
  });

  it("K1593-API-008 形の誤りは 422（欄の名前は quiet_hours…）：前の型 { preset }・鍵が足りない（holidays が無い・night が無い）・知らない鍵・holidays が真偽でない・night が字・night に知らない鍵", async () => {
    await h.ready();
    const w = await h.world();
    const cases: [unknown, string][] = [
      [{ preset: "weekdays_night_weekend" }, "quiet_hours"],
      [{ night: null, off_days: [] }, "quiet_hours.holidays"],
      [{ off_days: [], holidays: false }, "quiet_hours.night"],
      [{ night: null, off_days: [], holidays: false, preset: "off" }, "quiet_hours"],
      [{ night: null, off_days: [], holidays: "yes" }, "quiet_hours.holidays"],
      [{ night: "20:00-08:00", off_days: [], holidays: false }, "quiet_hours.night"],
      [{ night: { start: "20:00", end: "08:00", tz: "UTC" }, off_days: [], holidays: false }, "quiet_hours.night"],
    ];
    for (const [q, field] of cases) expect(await refused(w.member, q), JSON.stringify(q)).toBe(field);
    expect(await stored(w.member)).toBeUndefined();
  });

  it("K1593-API-009 移し：app.quiet_hours_from_preset が前の 4 つの型を同じ意味の値にする（weekdays_night_weekend → 20:00〜08:00＋土日・every_night → 20:00〜08:00 だけ・weekend_only → 土日だけ・off → 何も止めない）・空 {}・知らない型は既定・新しい形はそのまま", async () => {
    await h.ready();
    const map = async (v: unknown) =>
      (await h.f.admin.query<{ q: unknown }>("select app.quiet_hours_from_preset($1::jsonb) as q", [JSON.stringify(v)]))
        .rows[0]?.q;
    expect(await map({ preset: "weekdays_night_weekend" })).toEqual(DEFAULT);
    expect(await map({ preset: "every_night" })).toEqual({
      night: { start: "20:00", end: "08:00" },
      off_days: [],
      holidays: false,
    });
    expect(await map({ preset: "weekend_only" })).toEqual({ night: null, off_days: ["sat", "sun"], holidays: false });
    expect(await map({ preset: "off" })).toEqual({ night: null, off_days: [], holidays: false });
    expect(await map({})).toEqual(DEFAULT);
    expect(await map({ preset: "always" })).toEqual(DEFAULT);
    const free = { night: { start: "23:00", end: "06:30" }, off_days: ["sun"], holidays: true };
    expect(await map(free)).toEqual(free);
  });

  it("K1593-API-010 DB の既定：列 quiet_hours の既定と、静かにする時間を送らずに行を作ったとき（メールのまとめだけ保存）の値は新しい形の既定・前の形の行が残っていても読む答えは同じ意味の新しい形", async () => {
    await h.ready();
    const w = await h.world();
    const col = await h.one<{ d: string }>(
      "select column_default as d from information_schema.columns where table_name = 'notification_settings' and column_name = 'quiet_hours'",
    );
    expect(col.d).not.toContain("preset");
    expect(col.d).toContain("night");
    expect((await patch(w.member, { email_digest: false })).status).toBe(200);
    expect(await stored(w.member)).toEqual(DEFAULT);
    // 前の形の行（移しの前に書かれた値）を直に置いても、読む答えは同じ意味の新しい形
    await h.f.admin.query("update notification_settings set quiet_hours = $2::jsonb where member_id = $1", [
      w.member.id,
      JSON.stringify({ preset: "weekend_only" }),
    ]);
    expect((await data(await get(w.member)))["quiet_hours"]).toEqual({
      night: null,
      off_days: ["sat", "sun"],
      holidays: false,
    });
  });

  it("K1593-API-011 ほかのワークスペースに写す：自由に選んだ静かにする時間がそのまま写し先に写る", async () => {
    await h.ready();
    const w = await h.world();
    const co = await h.f.company(`写し先-${randomUUID().slice(0, 4)}`, "ZZ");
    await h.f.alsoIn(w.member, co.tenantId, co.rootScope);
    const q = { night: { start: "21:00", end: "06:00" }, off_days: ["wed", "sun"], holidays: true };
    expect((await patch(w.member, { quiet_hours: q })).status).toBe(200);
    const r = await h.call(w.member, "POST", "/me/notification-settings/copy", {
      body: { from_workspace_id: w.tenantId, to_workspace_ids: [co.tenantId] },
    });
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await data(await get(w.member, co.tenantId)))["quiet_hours"]).toEqual(q);
  });

  it("K1593-API-012 ほかのワークスペースに写す（写し元に行が無い）：写し元でまだ 1 回も保存していなければ、写し先に自由に選んだ値があっても既定の新しい形に置き換わる（DB の列も既定・preset の鍵は無い）・写し元に行は増えない", async () => {
    await h.ready();
    const w = await h.world();
    const co = await h.f.company(`写し先-${randomUUID().slice(0, 4)}`, "ZZ");
    const there = await h.f.alsoIn(w.member, co.tenantId, co.rootScope);
    const q = { night: { start: "21:00", end: "06:00" }, off_days: ["wed", "sun"], holidays: true };
    expect((await patch(w.member, { workspace_id: co.tenantId, quiet_hours: q })).status).toBe(200);
    expect(await stored(w.member)).toBeUndefined();
    expect(await stored(there)).toEqual(q);
    const r = await h.call(w.member, "POST", "/me/notification-settings/copy", {
      body: { from_workspace_id: w.tenantId, to_workspace_ids: [co.tenantId] },
    });
    expect(r.status, await r.clone().text()).toBe(201);
    expect((await data(await get(w.member, co.tenantId)))["quiet_hours"]).toEqual(DEFAULT);
    expect(await stored(there)).toEqual(DEFAULT);
    expect(await stored(w.member)).toBeUndefined();
  });
});
