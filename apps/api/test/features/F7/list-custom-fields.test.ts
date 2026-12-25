// v1.0.7 K-1596「チケットの一覧で追加項目を絞り込みと列に出す」のうち、一覧の口 listTickets に足す cf・cf_fields の単体の試験（口と DB・本物の Postgres）。
// テストの名前の頭の行 ID（K1596-API-…）は 11_tickets/K-1596.md の表の行に 1 対 1 で結ぶ。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。土台は K-472 の list.harness.ts（K-1592 の list-ids.test.ts と同じ形）。
//
// 試験が決める形：
//   GET /api/v1/tickets?cf=<項目の id>:<選択肢の id>[:<選択肢の id>…][,<項目の id>:…]：会社の追加項目（選ぶ型）で絞る。
//     1 つの項目の中は どれか（OR）・項目どうしとほかの欄は AND。項目は 8 つまで・1 つの項目の選択肢は 8 つまで（届いた要素の数で数える）。
//     同じ項目を 2 回書く・uuid でない要素・選択肢が 1 つも無い項目は 422（欄 cf）。空の値（cf=）は指定なし。大文字小文字の違いと選択肢の重なりは 1 つにまとめる。
//     項目が無い・消した・別の会社・選ぶ型でない（文字・数・金額・日付・チェック）・選択肢がその項目に無いときは 422 にせず何にも当たらない（200・0 件・在るかを答えない）。
//     行の守り（見えるグループ）・消した値の行は前のまま当たらない。数の札（view=mine の 1 回目）は cf を見ない。
//   GET /api/v1/tickets?cf_fields=<項目の id>[,<項目の id>…]：行に custom = { "<項目の id>": 値 } を付ける（20 個まで・型は問わない・値が無い項目は鍵ごと無い）。
//     付けないときは custom の鍵そのものが無い。無い・消した・別の会社の id は 422 にせず何も付けない。uuid でない要素・21 個以上は 422（欄 cf_fields）
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  fieldsOf,
  ids,
  list,
  listOk,
  make as makeT,
  makeWorld,
  outsideGroup,
  readAll,
  setCols,
  setStage,
  setupList,
  type Fixture,
  type World,
} from "./list.harness.js";

let f: Fixture;
const world = (prefix = "EG") => makeWorld(f, prefix);
const make = (w: World, o: Parameters<typeof makeT>[2] = {}) => makeT(f, w, o);
const L = (w: World, query: string) => listOk(f, w.me, query);
const set = (s: string[]) => new Set(s);

interface Fld {
  id: string;
  options: { id: string; name: string; position: number }[];
}

/** 会社の追加項目を 1 つ置く（管理の接続）。options は選択肢の名前 */
async function fld(
  w: World,
  o: { name?: string; type?: string; options?: string[]; deleted?: boolean } = {},
): Promise<Fld> {
  const options = (o.options ?? []).map((name, i) => ({ id: randomUUID(), name, position: i + 1 }));
  const id = (
    await f.admin.query<{ id: string }>(
      `insert into custom_fields (tenant_id, name, field_type, required, options, deleted_at)
       values ($1, $2, $3, false, $4::jsonb, $5) returning id`,
      [
        w.tenantId,
        o.name ?? `項目 ${randomUUID().slice(0, 6)}`,
        o.type ?? "select",
        JSON.stringify(options),
        o.deleted ? new Date().toISOString() : null,
      ],
    )
  ).rows[0]!.id;
  return { id, options };
}

/** チケットに追加項目の値を 1 つ置く（管理の接続）。deleted＝消した値の行 */
async function val(w: World, ticketId: string, fieldId: string, value: unknown, deleted = false): Promise<void> {
  await f.admin.query(
    `insert into ticket_field_values (tenant_id, ticket_id, field_id, value, deleted_at)
     values ($1, $2, $3, $4::jsonb, $5)`,
    [w.tenantId, ticketId, fieldId, JSON.stringify(value), deleted ? new Date().toISOString() : null],
  );
}

const customOf = (p: Awaited<ReturnType<typeof L>>, id: string): unknown =>
  (p.data.find((x) => x.id === id) as unknown as Record<string, unknown>)["custom"];

async function expect422(w: World, query: string, field: string, label = query): Promise<void> {
  const r = await list(f, w.me, query);
  expect(r.status, label).toBe(422);
  expect(await fieldsOf(r), label).toContain(field);
}

beforeAll(async () => {
  f = await setupList();
}, 60_000);
afterAll(async () => {
  await f?.close();
});

describe("追加項目で絞る（cf）", () => {
  it("K1596-API-001 1 つ選ぶ型：選択肢を 1 つ書くとその値のチケットだけ・2 つ書くとどちらか（OR）。値の無いチケットと別の項目の値のチケットは出ない", async () => {
    const w = await world();
    const work = await fld(w, { name: "作業の区分", options: ["バグ・改修・更新", "スキルの更新", "調べ"] });
    const other = await fld(w, { name: "場所", options: ["東京"] });
    const [fix, skill, look] = work.options.map((o) => o.id) as [string, string, string];
    const a = await make(w);
    const b = await make(w);
    const c = await make(w);
    const none = await make(w);
    const elsewhere = await make(w);
    await val(w, a.id, work.id, fix);
    await val(w, b.id, work.id, skill);
    await val(w, c.id, work.id, look);
    await val(w, elsewhere.id, other.id, other.options[0]!.id);
    expect(ids(await L(w, `view=all&cf=${work.id}:${fix}`))).toEqual([a.id]);
    expect(set(ids(await L(w, `view=all&cf=${work.id}:${fix}:${skill}`)))).toEqual(set([a.id, b.id]));
    const all = set(ids(await L(w, "view=all")));
    expect(all.has(none.id) && all.has(elsewhere.id)).toBe(true);
  });

  it("K1596-API-002 いくつも選ぶ型：値の並びに書いた選択肢のどれかが入っていれば当たる（2 つ持つチケットは片方を書いても出る・どれも持たないチケットは出ない）", async () => {
    const w = await world();
    const tags = await fld(w, { type: "multi_select", options: ["A", "B", "C"] });
    const [a, b, c] = tags.options.map((o) => o.id) as [string, string, string];
    const ab = await make(w);
    const onlyC = await make(w);
    const empty = await make(w);
    await val(w, ab.id, tags.id, [a, b]);
    await val(w, onlyC.id, tags.id, [c]);
    await val(w, empty.id, tags.id, []);
    expect(ids(await L(w, `view=all&cf=${tags.id}:${a}`))).toEqual([ab.id]);
    expect(ids(await L(w, `view=all&cf=${tags.id}:${b}`))).toEqual([ab.id]);
    expect(set(ids(await L(w, `view=all&cf=${tags.id}:${b}:${c}`)))).toEqual(set([ab.id, onlyC.id]));
  });

  it("K1596-API-003 項目どうしとほかの欄は AND：2 つの項目を書くと両方に当たるチケットだけ・done=false を重ねると完了は出ない・q を重ねると題名が合う分だけ・view=mine なら自分に関わる分だけ。数の札は cf を見ない", async () => {
    const w = await world();
    const work = await fld(w, { options: ["改修", "更新"] });
    const place = await fld(w, { type: "multi_select", options: ["東京", "大阪"] });
    const fix = work.options[0]!.id;
    const tokyo = place.options[0]!.id;
    const both = await make(w, { title: "請求書の様式" });
    const onlyWork = await make(w, { title: "請求書の項目" });
    const done = await make(w, { title: "料金表の文言" });
    const mates = await make(w, { title: "料金表の見出し", assignee: w.mate });
    await val(w, both.id, work.id, fix);
    await val(w, both.id, place.id, [tokyo]);
    await val(w, onlyWork.id, work.id, fix);
    await val(w, done.id, work.id, fix);
    await val(w, mates.id, work.id, fix);
    await setStage(f, done.id, "done");
    const cf = `cf=${work.id}:${fix}`;
    expect(ids(await L(w, `view=all&${cf},${place.id}:${tokyo}`))).toEqual([both.id]);
    expect(set(ids(await L(w, `view=all&${cf}&done=false`)))).toEqual(set([both.id, onlyWork.id, mates.id]));
    expect(set(ids(await L(w, `view=all&${cf}&q=${encodeURIComponent("請求書")}`)))).toEqual(
      set([both.id, onlyWork.id]),
    );
    expect(set(ids(await L(w, `view=mine&${cf}&done=false`)))).toEqual(set([both.id, onlyWork.id]));
    const plain = (await L(w, "view=mine")).meta.counts;
    expect(plain).toBeTruthy();
    expect((await L(w, `view=mine&${cf}`)).meta.counts).toEqual(plain);
  });

  it("K1596-API-004 形：項目 9 つ・選択肢 9 つは 422（欄 cf）・8 つは 200。同じ項目を 2 回・uuid でない項目や選択肢・選択肢なし・空の要素は 422。空の値は指定なし。大文字と選択肢の重なりは 1 つにまとめる", async () => {
    const w = await world();
    const names = Array.from({ length: 9 }, (_, i) => `選択肢 ${i + 1}`);
    const fields = [] as Fld[];
    for (let i = 0; i < 9; i += 1) fields.push(await fld(w, { options: names }));
    const first = fields[0]!;
    const o1 = first.options[0]!.id;
    const t = await make(w);
    await val(w, t.id, first.id, o1);
    const group = (x: Fld, n = 1) =>
      `${x.id}:${x.options
        .slice(0, n)
        .map((o) => o.id)
        .join(":")}`;
    await expect422(w, `view=all&cf=${fields.map((x) => group(x)).join(",")}`, "cf", "項目 9 つ");
    await expect422(w, `view=all&cf=${group(first, 9)}`, "cf", "選択肢 9 つ");
    expect(ids(await L(w, `view=all&cf=${group(first, 8)}`)), "選択肢 8 つ").toEqual([t.id]);
    expect(
      (
        await list(
          f,
          w.me,
          `view=all&cf=${fields
            .slice(0, 8)
            .map((x) => group(x))
            .join(",")}`,
        )
      ).status,
    ).toBe(200);
    for (const bad of [
      `${group(first)},${group(first)}`,
      `${first.id}`,
      `${first.id}:`,
      `not-a-uuid:${o1}`,
      `${first.id}:not-a-uuid`,
      `${group(first)},`,
      `${first.id}=${o1}`,
    ])
      await expect422(w, `view=all&cf=${bad}`, "cf", `cf=${bad}`);
    expect(set(ids(await L(w, "view=all&cf="))).has(t.id), "空の値").toBe(true);
    expect(ids(await L(w, `view=all&cf=${first.id.toUpperCase()}:${o1.toUpperCase()}:${o1}`))).toEqual([t.id]);
  });

  it("K1596-API-005 マスタと合わない：無い項目・消した項目・別の会社の項目・選ぶ型でない項目（文字・長い文字・数・金額・日付・チェック。値が書いた字と同じでも）・その項目に無い選択肢（別の項目の選択肢）は 422 にせず 200・0 件。合う選択肢と無い選択肢を並べると合う分だけ", async () => {
    const w = await world();
    const o = await world("OT");
    const work = await fld(w, { options: ["改修"] });
    const place = await fld(w, { options: ["東京"] });
    const gone = await fld(w, { options: ["前の選択肢"], deleted: true });
    const theirs = await fld(o, { options: ["よその選択肢"] });
    const fix = work.options[0]!.id;
    const some = randomUUID();
    const t = await make(w);
    const far = await make(o);
    await val(w, t.id, work.id, fix);
    await val(w, t.id, gone.id, gone.options[0]!.id);
    await val(o, far.id, theirs.id, theirs.options[0]!.id);
    const none = async (cf: string, label: string) => expect(ids(await L(w, `view=all&cf=${cf}`)), label).toEqual([]);
    await none(`${randomUUID()}:${some}`, "無い項目");
    await none(`${gone.id}:${gone.options[0]!.id}`, "消した項目");
    await none(`${theirs.id}:${theirs.options[0]!.id}`, "別の会社の項目");
    for (const type of ["short_text", "long_text", "number", "money", "date", "check"]) {
      const x = await fld(w, { type });
      await val(
        w,
        t.id,
        x.id,
        type.endsWith("_text") ? some : type === "check" ? true : type === "date" ? "2026-11-30" : 1,
      );
      await none(`${x.id}:${some}`, type);
    }
    await none(`${work.id}:${place.options[0]!.id}`, "別の項目の選択肢");
    expect(ids(await L(w, `view=all&cf=${work.id}:${fix}:${some}`)), "合う選択肢と無い選択肢").toEqual([t.id]);
    // その会社の人からは自分の項目で引ける
    expect(ids(await listOk(f, o.me, `view=all&cf=${theirs.id}:${theirs.options[0]!.id}`))).toEqual([far.id]);
  });

  it("K1596-API-006 守り：見えないグループのチケットは値が合っても出ない（そのグループの人からは出る）・消した値の行は当たらない・消したチケットは値が合っても出ない", async () => {
    const w = await world();
    const work = await fld(w, { options: ["改修"] });
    const fix = work.options[0]!.id;
    const mine = await make(w);
    const cleared = await make(w);
    const gone = await make(w);
    const grp = await outsideGroup(f, w);
    const acct = await f.person(w.tenantId, grp, { name: "経理の人", ticketAbility: "edit" });
    const hidden = await make({ ...w, me: acct }, { scope: grp, assignee: acct, title: "見えないチケット" });
    await val(w, mine.id, work.id, fix);
    await val(w, cleared.id, work.id, fix, true);
    await val(w, gone.id, work.id, fix);
    await val(w, hidden.id, work.id, fix);
    await setCols(f, gone.id, { deleted_at: new Date() });
    const cf = `view=all&cf=${work.id}:${fix}`;
    expect(ids(await L(w, cf))).toEqual([mine.id]);
    expect(ids(await listOk(f, acct, cf))).toEqual([hidden.id]);
  });

  it("K1596-API-007 続きの鍵で読んでも同じ集まり：値の合う 5 件を limit=2 で最後まで読むと 5 件・重なりも抜けも無い（値の合わない 1 件は出ない）", async () => {
    const w = await world();
    const work = await fld(w, { options: ["改修", "更新"] });
    const [fix, upd] = work.options.map((o) => o.id) as [string, string];
    const want = [await make(w), await make(w), await make(w), await make(w), await make(w)];
    for (const t of want) await val(w, t.id, work.id, fix);
    const off = await make(w);
    await val(w, off.id, work.id, upd);
    const got = await readAll(f, w.me, `view=all&cf=${work.id}:${fix}`, 2);
    expect(got.length).toBe(5);
    expect(set(got)).toEqual(set(want.map((x) => x.id)));
  });
});

describe("行に追加項目の値を付ける（cf_fields）", () => {
  it("K1596-API-008 頼んだ項目の値だけ行に付く：全部の型（文字・長い文字・数・金額・日付・1 つ選ぶ・いくつも選ぶ・チェック）の値がそのまま・値の無い項目は鍵ごと無い・頼んでいない項目は付かない・値の無いチケットは空の {}。cf_fields なしなら custom の鍵が無い", async () => {
    const w = await world();
    const short = await fld(w, { type: "short_text" });
    const long = await fld(w, { type: "long_text" });
    const num = await fld(w, { type: "number" });
    const money = await fld(w, { type: "money" });
    const day = await fld(w, { type: "date" });
    const one = await fld(w, { type: "select", options: ["営業", "開発"] });
    const many = await fld(w, { type: "multi_select", options: ["A", "B", "C"] });
    const chk = await fld(w, { type: "check" });
    const unasked = await fld(w, { type: "short_text" });
    const blank = await fld(w, { type: "short_text" });
    const t = await make(w);
    const bare = await make(w);
    const want: Record<string, unknown> = {
      [short.id]: "短い",
      [long.id]: "一行目\n二行目",
      [num.id]: 12.5,
      [money.id]: 30000,
      [day.id]: "2026-11-30",
      [one.id]: one.options[1]!.id,
      [many.id]: [many.options[2]!.id, many.options[0]!.id],
      [chk.id]: false,
    };
    for (const [id, v] of Object.entries(want)) await val(w, t.id, id, v);
    await val(w, t.id, unasked.id, "頼んでいない");
    const asked = [...Object.keys(want), blank.id].join(",");
    const p = await L(w, `view=all&cf_fields=${asked}`);
    expect(customOf(p, t.id)).toEqual(want);
    expect(customOf(p, bare.id)).toEqual({});
    const plain = await L(w, "view=all");
    expect("custom" in (plain.data[0] as unknown as Record<string, unknown>)).toBe(false);
    const emptyParam = await L(w, "view=all&cf_fields=");
    expect("custom" in (emptyParam.data[0] as unknown as Record<string, unknown>)).toBe(false);
  });

  it("K1596-API-009 守りと形：無い id・消した項目・別の会社の項目は 422 にせず何も付けない・消した値の行は付かない・cf と一緒に使える。21 個・uuid でない要素・空の要素は 422（欄 cf_fields）・20 個と重なりは 200", async () => {
    const w = await world();
    const o = await world("OT");
    const work = await fld(w, { options: ["改修"] });
    const gone = await fld(w, { type: "short_text", deleted: true });
    const cleared = await fld(w, { type: "short_text" });
    const theirs = await fld(o, { type: "short_text" });
    const fix = work.options[0]!.id;
    const t = await make(w);
    await val(w, t.id, work.id, fix);
    await val(w, t.id, gone.id, "消した項目の値");
    await val(w, t.id, cleared.id, "消した値", true);
    const asked = [work.id, gone.id, cleared.id, theirs.id, randomUUID()].join(",");
    const p = await L(w, `view=all&cf_fields=${asked}&cf=${work.id}:${fix}`);
    expect(ids(p)).toEqual([t.id]);
    expect(customOf(p, t.id)).toEqual({ [work.id]: fix });
    const many = (n: number) => [work.id, ...Array.from({ length: n - 1 }, () => randomUUID())].join(",");
    await expect422(w, `view=all&cf_fields=${many(21)}`, "cf_fields", "21 個");
    expect(customOf(await L(w, `view=all&cf_fields=${many(20)}`), t.id), "20 個").toEqual({ [work.id]: fix });
    expect(customOf(await L(w, `view=all&cf_fields=${work.id},${work.id.toUpperCase()}`), t.id)).toEqual({
      [work.id]: fix,
    });
    for (const bad of ["not-a-uuid", `${work.id},`, `${work.id},EG-1`])
      await expect422(w, `view=all&cf_fields=${bad}`, "cf_fields", `cf_fields=${bad}`);
  });

  it("K1596-API-010 view=mine でも付く・続きの頁の行にも付く（limit=1 で 2 頁目の行にも custom）", async () => {
    const w = await world();
    const work = await fld(w, { options: ["改修", "更新"] });
    const [fix, upd] = work.options.map((o) => o.id) as [string, string];
    const a = await make(w);
    const b = await make(w);
    await val(w, a.id, work.id, fix);
    await val(w, b.id, work.id, upd);
    const q = `view=mine&cf_fields=${work.id}&limit=1`;
    const p1 = await L(w, q);
    expect(p1.meta.next_cursor).toBeTruthy();
    const p2 = await L(w, `${q}&cursor=${encodeURIComponent(p1.meta.next_cursor!)}`);
    const got = Object.fromEntries(
      [...p1.data, ...p2.data].map((x) => [x.id, (x as unknown as Record<string, unknown>)["custom"]]),
    );
    expect(got).toEqual({ [a.id]: { [work.id]: fix }, [b.id]: { [work.id]: upd } });
  });

  it("K1596-API-015 view=mine の 1 回目で 0 件 × cf_fields：当たるチケットが無くても 200・data は空・数の札 counts は付く（数の行に custom を付けようとして落ちない）", async () => {
    const w = await world();
    const work = await fld(w, { options: ["改修", "更新"] });
    const [fix, upd] = work.options.map((o) => o.id) as [string, string];
    const t = await make(w);
    await val(w, t.id, work.id, fix);
    const p = await L(w, `view=mine&cf=${work.id}:${upd}&cf_fields=${work.id}`);
    expect(p.data).toEqual([]);
    expect(p.meta.next_cursor).toBeNull();
    expect(p.meta.counts).toBeTruthy();
    expect(p.meta.counts).toEqual((await L(w, "view=mine")).meta.counts);
  });
});

describe("マスタから外した選択肢", () => {
  it("K1596-API-016 マスタから外した選択肢の id が値に残っているチケットは、その id を書いても当たらない（0 件・1 つ選ぶ型もいくつも選ぶ型も）。残っている選択肢と並べると、残っている方の値のチケットだけ。選択肢を戻すと当たる", async () => {
    const w = await world();
    const one = await fld(w, { type: "select", options: ["残す", "外す"] });
    const many = await fld(w, { type: "multi_select", options: ["残す", "外す"] });
    const [keep1, drop1] = one.options.map((o) => o.id) as [string, string];
    const [keep2, drop2] = many.options.map((o) => o.id) as [string, string];
    const a = await make(w);
    const b = await make(w);
    await val(w, a.id, one.id, drop1);
    await val(w, a.id, many.id, [drop2]);
    await val(w, b.id, one.id, keep1);
    await val(w, b.id, many.id, [keep2, drop2]);
    const setOptions = (x: Fld, options: Fld["options"]) =>
      f.admin.query("update custom_fields set options = $2::jsonb where id = $1", [x.id, JSON.stringify(options)]);
    await setOptions(one, [one.options[0]!]);
    await setOptions(many, [many.options[0]!]);
    expect(ids(await L(w, `view=all&cf=${one.id}:${drop1}`)), "1 つ選ぶ型").toEqual([]);
    expect(ids(await L(w, `view=all&cf=${many.id}:${drop2}`)), "いくつも選ぶ型").toEqual([]);
    expect(ids(await L(w, `view=all&cf=${one.id}:${keep1}:${drop1}`))).toEqual([b.id]);
    expect(ids(await L(w, `view=all&cf=${many.id}:${keep2}:${drop2}`))).toEqual([b.id]);
    await setOptions(one, one.options);
    expect(ids(await L(w, `view=all&cf=${one.id}:${drop1}`)), "戻した後").toEqual([a.id]);
  });
});
