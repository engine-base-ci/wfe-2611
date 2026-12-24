// v1.0.7 K-1596「チケットの一覧で追加項目を絞り込みと列に出す」のうち、保存した見方の口（createSavedView・updateSavedView・listSavedViews）で
// 追加項目の絞り込み cf を保存・開けることの単体の試験（口・本物の DB）。名前の頭の行 ID（K1596-API-…）は 11_tickets/K-1596.md の表の行と 1 対 1。
// テストはチケットを作る人が書き、実装する人は変えない。実装の前に流して赤を確かめない。土台は K-475 の saved-views.harness.ts。
//
// 試験が決める形：
//   条件（filters）の欄 cf（params の中・外側のどちらでも）だけは、値の上限が一覧の口の cf と同じ 2663 字で、形も一覧の口と同じ
//     （`<追加項目の id>:<選択肢の id>[:…]` をコンマで・追加項目 8 つ・選択肢 8 つまで・同じ追加項目を 2 回書かない）。外れたら 422 E-VWS-007（欄 filters）。
//   cf のほかの欄の値は前のまま 500 字まで（501 字は 422 E-VWS-007）。
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  TEXT,
  VWS_BAD_SHAPE,
  createView,
  fields,
  freshPerson,
  json,
  listViews,
  patchView,
  rowOf,
  rowsOf,
  setupSavedViews,
  viewRow,
  viewsOf,
} from "./saved-views.harness.js";

setupSavedViews(["saved-views", "saved-views-edit"]);

const group = (options: number) => [randomUUID(), ...Array.from({ length: options }, () => randomUUID())].join(":");
const cfOf = (fieldsN: number, options: number) => Array.from({ length: fieldsN }, () => group(options)).join(",");
const filtersOf = (cf: string) => ({ v: 1, view: "all", params: { cf, done: "false" } });

async function expectBadShape(r: Response, label: string): Promise<void> {
  expect(r.status, label).toBe(422);
  const j = await json(r);
  expect([j["code"], j["message"]], label).toEqual([VWS_BAD_SHAPE, TEXT[VWS_BAD_SHAPE]]);
  expect(fields(j), label).toEqual(["filters"]);
}

describe("保存した見方に追加項目の絞り込み cf を入れる", () => {
  it("K1596-API-011 500 字を超える cf が保存でき、開ける：追加項目 7 つ × 選択肢 1 つ（517 字）と、上限の 8 つ × 8 つ（2663 字）は 201・答えと DB と一覧の口の filters.params.cf が送った字のまま", async () => {
    const p = await freshPerson("追加項目で絞る人");
    const seven = cfOf(7, 1);
    const full = cfOf(8, 8);
    expect(seven.length).toBe(517);
    expect(full.length).toBe(2663);
    for (const [name, cf] of [
      ["7 つ", seven],
      ["8 つ × 8 つ", full],
    ] as const) {
      const r = await createView(p, { name, filters: filtersOf(cf) });
      expect(r.status, await r.clone().text()).toBe(201);
      const row = rowOf(await json(r));
      expect((row["filters"] as { params: { cf: string } }).params.cf, name).toBe(cf);
      const db = await viewRow(String(row["id"]));
      expect((db["filters"] as { params: { cf: string } }).params.cf, name).toBe(cf);
    }
    const listed = rowsOf(await json(await listViews(p)));
    expect(listed.map((x) => (x["filters"] as { params: { cf: string } }).params.cf).sort()).toEqual(
      [seven, full].sort(),
    );
  });

  it("K1596-API-012 直す口でも同じ：500 字までの条件で作った見方を、517 字の cf に直せる（200・DB も同じ字）。形の外の cf に直そうとすると 422 E-VWS-007 で前の値のまま", async () => {
    const p = await freshPerson("追加項目で直す人");
    const made = await createView(p, { name: "直す前", filters: filtersOf(cfOf(1, 1)) });
    expect(made.status).toBe(201);
    const id = String(rowOf(await json(made))["id"]);
    const seven = cfOf(7, 1);
    const ok = await patchView(p, id, { filters: filtersOf(seven) });
    expect(ok.status, await ok.clone().text()).toBe(200);
    expect(((await viewRow(id))["filters"] as { params: { cf: string } }).params.cf).toBe(seven);
    await expectBadShape(await patchView(p, id, { filters: filtersOf("not-a-cf") }), "形の外に直す");
    expect(((await viewRow(id))["filters"] as { params: { cf: string } }).params.cf).toBe(seven);
  });

  it("K1596-API-013 cf の形は一覧の口と同じ：2664 字以上・追加項目 9 つ・選択肢 9 つ・同じ追加項目を 2 回・uuid でない・選択肢なし・文字でない値（数・真偽・入れ物）は 422 E-VWS-007（欄 filters・params の中でも外側でも）で何も保存されない。空の字は通る", async () => {
    const p = await freshPerson("追加項目の形を間違える人");
    const dup = group(1);
    const bad: [unknown, string][] = [
      [`${cfOf(8, 8)},`, "2664 字"],
      [cfOf(9, 1), "追加項目 9 つ"],
      [group(9), "選択肢 9 つ"],
      [`${dup},${dup}`, "同じ追加項目を 2 回"],
      ["x".repeat(600), "uuid でない 600 字"],
      [`not-a-uuid:${randomUUID()}`, "追加項目が uuid でない"],
      [randomUUID(), "選択肢なし"],
      [1, "数"],
      [true, "真偽"],
      [{ a: "b" }, "入れ物"],
    ];
    for (const [cf, label] of bad) {
      await expectBadShape(
        await createView(p, { name: `形 ${randomUUID().slice(0, 8)}`, filters: { v: 1, view: "all", params: { cf } } }),
        `params.cf：${label}`,
      );
      await expectBadShape(
        await createView(p, { name: `形 ${randomUUID().slice(0, 8)}`, filters: { cf } }),
        `外側の cf：${label}`,
      );
    }
    expect(await viewsOf(p)).toBe(0);
    const empty = await createView(p, { name: "空の cf", filters: { v: 1, view: "all", params: { cf: "" } } });
    expect(empty.status, await empty.clone().text()).toBe(201);
  });

  it("K1596-API-014 cf のほかの欄は前のまま 500 字まで：cf が 517 字でも、隣の欄の 501 字（params の中・外側）は 422 E-VWS-007。500 字ちょうどは 201", async () => {
    const p = await freshPerson("ほかの欄を長くする人");
    const cf = cfOf(7, 1);
    await expectBadShape(
      await createView(p, { name: "中が長い", filters: { v: 1, view: "all", params: { cf, memo: "x".repeat(501) } } }),
      "params の中の 501 字",
    );
    await expectBadShape(
      await createView(p, { name: "外が長い", filters: { v: 1, view: "all", q: "x".repeat(501), params: { cf } } }),
      "外側の 501 字",
    );
    // cf に似た名前の欄（cf_fields・cf2）は cf の決まりを受けない（500 字まで）
    await expectBadShape(
      await createView(p, { name: "似た名前", filters: { v: 1, view: "all", params: { cf_fields: cfOf(7, 1) } } }),
      "cf_fields の 517 字",
    );
    expect(await viewsOf(p)).toBe(0);
    const edge = await createView(p, {
      name: "境目",
      filters: { v: 1, view: "all", q: "x".repeat(500), params: { cf, memo: "y".repeat(500) } },
    });
    expect(edge.status, await edge.clone().text()).toBe(201);
  });
});
