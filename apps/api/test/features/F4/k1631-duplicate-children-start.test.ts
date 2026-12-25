// K-1631「複製で一緒に写す子でも、開始日が空なら登録日（複製した日）」の試験（口・本物の DB）。土台は K-438 の ticket-duplicate.harness.ts を共有する。
// 名前の頭の行 ID（K1631-API-004・005）は 11_tickets/K-1631.md の表のマスに 1 対 1 で結ぶ。依頼を受ける道の行（001〜003・DB-001）は apps/api/test/features/F11/k1631-accept-start.test.ts。
// テストはチケットを切る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）。
//   「今日」は口が受けた時の todayJst()（D-128.130・K-1605 と同じ）。0 時をまたいでも落ちないよう、口を呼ぶ前と後の todayJst() のどちらかに合えばよい。
//   子は作る口で作るので開始日が入る（K-1605）。「元の開始日が空」の子は、作った後に行を直に空へ戻して作る
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayJst } from "../../../src/features/F4/create-ticket/input.js";
import {
  addChild,
  childrenOf,
  closeDup,
  create,
  f,
  json,
  jst,
  makeSource,
  newBody,
  setupDup,
  writer,
  type Row,
} from "./ticket-duplicate.harness.js";

beforeAll(setupDup, 60_000);
afterAll(closeDup);

/** 子の開始日と期限を直に書く（元の形を作るだけ・人の変更の口は通さない） */
const setDates = (id: unknown, start: string | null, due: string) =>
  f.admin.query("update tickets set start_on = $2::date, due_on = $3::date where id = $1", [id, start, due]);
/** 開始日を字で読む（pg の date を Date にしない） */
const startOf = async (id: unknown) =>
  (await f.admin.query<{ s: string | null }>("select start_on::text as s from tickets where id = $1", [id])).rows[0]!.s;
/** 複製の口を呼び、呼ぶ前と後の日本の暦の今日を一緒に返す */
async function duplicateAround(body: unknown): Promise<{ t: Row; days: string[] }> {
  const before = todayJst();
  const r = await create(writer, body);
  const after = todayJst();
  expect(r.status, await r.clone().text()).toBe(201);
  return { t: (await json(r)).data as Row, days: [before, after] };
}

describe("K-1631 複製で写す子の開始日（口・本物の DB）", () => {
  it("K1631-API-004 元の開始日が空の子は複製した日・元に開始日が在る子はその日のまま。複製の本体に別の開始日を送っても、子は複製した日", async () => {
    const src = await makeSource();
    const empty = await addChild(src["id"], "開始日が空の子", { due_on: jst(20) });
    await setDates(empty["id"], null, jst(20));
    await addChild(src["id"], "開始日が在る子", { due_on: jst(20), start_on: jst(1) });
    const { t, days } = await duplicateAround(
      newBody({ duplicate_of: src["id"], copy: ["children"], due_on: jst(5), start_on: jst(2) }),
    );
    expect(await startOf(t["id"]), "本体は送った開始日").toBe(jst(2));
    const kids = Object.fromEntries((await childrenOf(t["id"])).map((k) => [k.title, k]));
    expect(days, "空の子は複製した日").toContain(kids["開始日が空の子"]!.start_on);
    expect(kids["開始日が空の子"]!.due_on).toBe(jst(5));
    expect(kids["開始日が在る子"]).toMatchObject({ start_on: jst(1), due_on: jst(5) });
    // 元の子は変わらない（空のまま）
    expect(await startOf(empty["id"])).toBeNull();
  });

  it("K1631-API-005 写した期限が今日より前の子は 201 のまま・開始日は空（期限より後にしない）・期限は元のまま", async () => {
    const src = await makeSource();
    const late = await addChild(src["id"], "期限が過ぎた子", { due_on: jst(20) });
    // 2 日前：試験の途中で日本の 0 時をまたいでも、必ず今日より前
    await setDates(late["id"], null, jst(-2));
    const { t } = await duplicateAround(newBody({ duplicate_of: src["id"], copy: ["children"], due_on: jst(5) }));
    const kids = await childrenOf(t["id"]);
    expect(kids.map((k) => k.title)).toEqual(["期限が過ぎた子"]);
    expect(kids[0]).toMatchObject({ start_on: null, due_on: jst(-2) });
  });
});
