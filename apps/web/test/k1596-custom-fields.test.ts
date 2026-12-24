// v1.0.7 K-1596「チケットの一覧で追加項目を絞り込みと列に出す」の単体の試験（純粋な関数だけ・ブラウザ不要）。
//   features/F4/ticket-list/custom-fields.ts（マスタ・URL の cf ⇔ 帯の値・表に足す列・セルの字）と、
//   band-params.ts（帯の欄）・features/F7/saved/filter-params.ts（詳しくの行）・summary.ts（保存の小窓の条件の字）に足した分。
//   行 ID（K1596-UN-…）は 11_tickets/K-1596.md の表の行に 1 対 1 で結ぶ。テストはチケットを作る人が書き、実装する人は変えない
import { describe, expect, it } from "vitest";
import { BAND_KEYS, carryBand, cleanBand } from "../features/F4/ticket-list/band-params";
import {
  CF_FIELDS_KEY,
  CF_FIELD_MAX_NOTE,
  CF_KEY,
  CF_UNSHOWN_LABEL,
  CUSTOM_COLUMNS_STORAGE,
  CUSTOM_FIELDS_LABEL,
  MISSING_OPTION,
  cfFieldsParam,
  cleanCf,
  customCellOf,
  customColumnsKey,
  customColumnsOf,
  customValueOf,
  fieldsOfKinds,
  formatCf,
  isFilterable,
  keepKnownCf,
  keepKnownColumns,
  parseCf,
  parseCustomColumns,
  toggleCustomColumn,
  type CustomFieldDef,
} from "../features/F4/ticket-list/custom-fields";
import {
  COND_KEYS,
  FILTER_KEYS,
  cfFieldOf,
  condOpsOf,
  paramsOf,
  rowError,
  type CondRow,
} from "../features/F7/saved/filter-params";
import { summaryOf } from "../features/F7/saved/summary";

const WORK = "c0000000-0000-4000-8000-000000000001";
const TAGS = "c0000000-0000-4000-8000-000000000002";
const NOTE = "c0000000-0000-4000-8000-000000000003";
const FIX = "c1000000-0000-4000-8000-000000000001";
const SKILL = "c1000000-0000-4000-8000-000000000002";
const TAG_A = "c2000000-0000-4000-8000-000000000001";
const TAG_B = "c2000000-0000-4000-8000-000000000002";
const uuids = (n: number, head = "d0000000") =>
  Array.from({ length: n }, (_, i) => `${head}-0000-4000-8000-${String(i).padStart(12, "0")}`);

const DEFS: readonly CustomFieldDef[] = [
  {
    id: WORK,
    name: "作業の区分",
    type: "select",
    options: [
      { id: FIX, name: "バグ・改修・更新" },
      { id: SKILL, name: "スキルの更新" },
    ],
  },
  {
    id: TAGS,
    name: "札",
    type: "multi_select",
    options: [
      { id: TAG_A, name: "A" },
      { id: TAG_B, name: "B" },
    ],
  },
  { id: NOTE, name: "メモ", type: "short_text", options: [] },
];
const def = (id: string): CustomFieldDef => DEFS.find((d) => d.id === id)!;
const row = (o: Partial<CondRow>): CondRow => ({ id: 1, field: "", op: "", value: "", from: "", to: "", ...o });

describe("追加項目のマスタ（種別の口の答えから）", () => {
  it("K1596-UN-001 fieldsOfKinds：種別ごとの fields を重なりなく 1 つの並びに（position の順・同じなら出た順）・選択肢も position の順・id は小文字。8 つまでの一言と「追加項目：指定あり」の字。形の外（id や名前が無い・知らない型・fields が無い種別・並びでない答え）は捨てる。isFilterable は選ぶ型で選択肢が 1 つ以上だけ", () => {
    const work = {
      id: WORK.toUpperCase(),
      name: "作業の区分",
      field_type: "select",
      position: 2,
      options: [
        { id: SKILL, name: "スキルの更新", position: 2 },
        { id: FIX.toUpperCase(), name: "バグ・改修・更新", position: 1 },
        { id: 5, name: "形の外" },
      ],
    };
    const note = { id: NOTE, name: "メモ", field_type: "short_text", position: 1, options: [] };
    const tags = { id: TAGS, name: "札", field_type: "multi_select", position: 2, options: [] };
    const kinds = [
      {
        id: "k1",
        name: "タスク",
        fields: [work, note, { id: "x", field_type: "select" }, { id: NOTE, name: "型の外", field_type: "color" }],
      },
      { id: "k2", name: "QA", fields: [tags, work] },
      { id: "k3", name: "fields なし" },
      null,
    ];
    expect(fieldsOfKinds(kinds)).toEqual([
      { id: NOTE, name: "メモ", type: "short_text", options: [] },
      {
        id: WORK,
        name: "作業の区分",
        type: "select",
        options: [
          { id: FIX, name: "バグ・改修・更新" },
          { id: SKILL, name: "スキルの更新" },
        ],
      },
      { id: TAGS, name: "札", type: "multi_select", options: [] },
    ]);
    expect(fieldsOfKinds(undefined)).toEqual([]);
    expect(fieldsOfKinds({ data: [] })).toEqual([]);
    expect(fieldsOfKinds([{ id: "k", name: "タスク", sections: [] }])).toEqual([]);
    expect(DEFS.map(isFilterable)).toEqual([true, true, false]);
    expect(isFilterable({ id: TAGS, name: "札", type: "multi_select", options: [] })).toBe(false);
    expect(CUSTOM_FIELDS_LABEL).toBe("追加項目");
    expect(CF_FIELD_MAX_NOTE).toBe("追加項目で絞れるのは 8 つまでです");
    expect(CF_UNSHOWN_LABEL).toBe("追加項目：指定あり");
  });
});

describe("URL の cf と帯の値", () => {
  it("K1596-UN-002 parseCf・formatCf：`項目:選択肢[:選択肢]` をコンマで。小文字にして選択肢の重なりを 1 つに・同じ項目は先の組・形の外の組（uuid でない・選択肢なし・選択肢に uuid でない物）は組ごと捨てる・項目 8 つと選択肢 8 つまで。formatCf は選択肢が空の項目を外し、全部空なら null", () => {
    expect(parseCf(`${WORK}:${FIX}:${SKILL},${TAGS}:${TAG_A}`)).toEqual({ [WORK]: [FIX, SKILL], [TAGS]: [TAG_A] });
    expect(parseCf(`${WORK.toUpperCase()}:${FIX.toUpperCase()}:${FIX}`)).toEqual({ [WORK]: [FIX] });
    expect(parseCf(`${WORK}:${FIX},${WORK}:${SKILL}`)).toEqual({ [WORK]: [FIX] });
    expect(parseCf(`${WORK},x:${FIX},${TAGS}:nope,${TAGS}:${TAG_A}:nope,,${NOTE}:`)).toEqual({});
    expect(parseCf(undefined)).toEqual({});
    expect(parseCf("")).toEqual({});
    const nineFields = uuids(9)
      .map((f) => `${f}:${FIX}`)
      .join(",");
    expect(Object.keys(parseCf(nineFields))).toEqual(uuids(8));
    expect(parseCf(`${WORK}:${uuids(9, "e0000000").join(":")}`)[WORK]).toEqual(uuids(8, "e0000000"));
    expect(formatCf({ [WORK]: [FIX, SKILL], [TAGS]: [], [NOTE]: [TAG_A] })).toBe(
      `${WORK}:${FIX}:${SKILL},${NOTE}:${TAG_A}`,
    );
    expect(formatCf({ [WORK]: [] })).toBeNull();
    expect(formatCf({})).toBeNull();
    expect(formatCf({ [WORK]: [FIX, FIX] })).toBe(`${WORK}:${FIX}`);
    expect(cleanCf(`${WORK.toUpperCase()}:${FIX},bad`)).toBe(`${WORK}:${FIX}`);
    expect(cleanCf("bad")).toBeNull();
    expect(CF_KEY).toBe("cf");
    expect(CF_FIELDS_KEY).toBe("cf_fields");
  });

  it("K1596-UN-003 keepKnownCf：マスタに無い項目・絞り込めない型の項目・その項目に無い選択肢を外す（口は無い物に何も当てない＝0 件になる）。全部外れたら null・マスタが空なら null", () => {
    const other = uuids(1)[0]!;
    expect(keepKnownCf(`${WORK}:${FIX}:${other},${other}:${FIX},${NOTE}:${FIX},${TAGS}:${TAG_B}`, DEFS)).toBe(
      `${WORK}:${FIX},${TAGS}:${TAG_B}`,
    );
    expect(keepKnownCf(`${WORK}:${other}`, DEFS)).toBeNull();
    expect(keepKnownCf(`${WORK}:${FIX}`, [])).toBeNull();
    expect(keepKnownCf(undefined, DEFS)).toBeNull();
  });

  it("K1596-UN-004 帯の欄：BAND_KEYS・FILTER_KEYS・COND_KEYS に cf が 1 つずつ（cf_fields は入れない＝URL と保存に出さない）。cleanBand は cf の形の外を落とし、1 つも残らなければ欄ごと外す。carryBand は見え方を替えても cf を運ぶ", () => {
    for (const keys of [BAND_KEYS, FILTER_KEYS, COND_KEYS] as readonly (readonly string[])[]) {
      expect(keys.filter((k) => k === "cf")).toHaveLength(1);
      expect(keys).not.toContain("cf_fields");
    }
    expect(cleanBand({ cf: `${WORK.toUpperCase()}:${FIX},bad`, done: "false" })).toEqual({
      cf: `${WORK}:${FIX}`,
      done: "false",
    });
    expect(cleanBand({ cf: "bad", done: "false" })).toEqual({ done: "false" });
    const carried = carryBand(
      new URLSearchParams("view=calendar"),
      new URLSearchParams(`view=all&cf=${WORK}:${FIX}&cf_fields=${WORK}&q=abc`),
    );
    expect(carried.get("cf")).toBe(`${WORK}:${FIX}`);
    expect(carried.get("view")).toBe("calendar");
    expect(carried.has("cf_fields")).toBe(false);
    expect(carried.has("q")).toBe(false);
  });
});

describe("詳しく（条件の行）と保存の小窓の字", () => {
  it("K1596-UN-005 追加項目の行：項目は `cf:<項目の id>`・言い方は「が」だけ・値は選択肢の id。paramsOf は追加項目の行を 1 つの欄 cf にまとめる（ほかの行とは別の欄・同じ追加項目を 2 行が書けば後の行）。値を選んでいない行は誤り", () => {
    expect(cfFieldOf(`cf:${WORK}`)).toBe(WORK);
    expect(cfFieldOf("assignee")).toBeNull();
    expect(condOpsOf(`cf:${WORK}`)).toEqual(["が"]);
    expect(condOpsOf("")).toEqual([]);
    expect(condOpsOf("stage").length).toBeGreaterThan(0);
    const rows = [
      row({ id: 1, field: "stage", op: "でない", value: "done" }),
      row({ id: 2, field: `cf:${WORK}`, op: "が", value: FIX }),
      row({ id: 3, field: `cf:${TAGS}`, op: "が", value: TAG_B }),
      row({ id: 4, field: `cf:${WORK}`, op: "が", value: SKILL }),
    ];
    expect(paramsOf(rows, "2026-12-24")).toEqual({ done: "false", cf: `${WORK}:${SKILL},${TAGS}:${TAG_B}` });
    expect(paramsOf([row({ field: "kind", op: "が", value: "k1" })], "2026-12-24")).toEqual({ kind_id: "k1" });
    expect(rowError(row({ field: `cf:${WORK}`, op: "が", value: "" }))).not.toBeNull();
    expect(rowError(row({ field: `cf:${WORK}`, op: "が", value: FIX }))).toBeNull();
  });

  it("K1596-UN-006 summaryOf：cf は「<項目の名前>：<選択肢の名前>・…」を項目ごとに 1 行（親子の後ろ・AI の前）。マスタに無い項目は「追加項目：指定あり」・無い選択肢は「（見つからない選択肢）」。cf が無ければ行を足さない", () => {
    const base = { q: "", people: [], kinds: [], stages: null, columns: ["title"], density: "normal" as const };
    const other = uuids(1)[0]!;
    const lines = summaryOf({
      ...base,
      extra: { parent: "none", delegated: "true", cf: `${WORK}:${FIX}:${SKILL},${TAGS}:${other},${other}:${FIX}` },
      customFields: DEFS,
    });
    expect(lines).toEqual([
      "親子：親だけ",
      "作業の区分：バグ・改修・更新・スキルの更新",
      `札：${MISSING_OPTION}`,
      "追加項目：指定あり",
      "AI に任せている",
      "列：1",
    ]);
    expect(summaryOf({ ...base, extra: { cf: `${WORK}:${FIX}` } })).toEqual(["追加項目：指定あり", "列：1"]);
    expect(summaryOf({ ...base, extra: {}, customFields: DEFS })).toEqual(["列：1"]);
  });
});

describe("表に足す追加項目の列とセルの字", () => {
  it("K1596-UN-007 列の覚え：鍵は会社ごと（kaname.ticket-list.custom-columns.<会社の id>・小文字・会社が分からない間は null＝読まない書かない）。parseCustomColumns は壊れた字・並びでない値を無しに、uuid だけ・小文字・重なりなく 20 個まで。toggleCustomColumn は新しい並びを返す（元を変えない・20 個を超えて入れない）。keepKnownColumns はマスタに無い id を外す（変わらなければ同じ並び）。cfFieldsParam は覚えた並びのまま・無ければ null。customColumnsOf はマスタの並びで選んだ物だけ", () => {
    expect(CUSTOM_COLUMNS_STORAGE).toBe("kaname.ticket-list.custom-columns");
    const tenant = "aaaaaaaa-0000-4000-8000-000000000001";
    expect(customColumnsKey(tenant.toUpperCase())).toBe(`kaname.ticket-list.custom-columns.${tenant}`);
    expect(customColumnsKey("aaaaaaaa-0000-4000-8000-000000000002")).not.toBe(customColumnsKey(tenant));
    for (const none of [null, undefined, "", "not-a-uuid"]) expect(customColumnsKey(none)).toBeNull();
    expect(parseCustomColumns(null)).toEqual([]);
    expect(parseCustomColumns("{")).toEqual([]);
    expect(parseCustomColumns('{"a":1}')).toEqual([]);
    expect(parseCustomColumns(JSON.stringify([TAGS.toUpperCase(), "x", 3, TAGS, WORK]))).toEqual([TAGS, WORK]);
    expect(parseCustomColumns(JSON.stringify(uuids(21)))).toEqual(uuids(20));
    const before = [WORK] as const;
    expect(toggleCustomColumn(before, TAGS, true)).toEqual([WORK, TAGS]);
    expect(toggleCustomColumn(before, WORK, true)).toEqual([WORK]);
    expect(toggleCustomColumn(before, WORK, false)).toEqual([]);
    expect(before).toEqual([WORK]);
    expect(toggleCustomColumn(uuids(20), WORK, true)).toEqual(uuids(20));
    const all = [NOTE, WORK];
    expect(keepKnownColumns(all, DEFS)).toBe(all);
    expect(keepKnownColumns([NOTE, uuids(1)[0]!, WORK], DEFS)).toEqual([NOTE, WORK]);
    expect(keepKnownColumns([WORK], [])).toEqual([]);
    expect(cfFieldsParam([])).toBeNull();
    expect(cfFieldsParam([TAGS, WORK])).toBe(`${TAGS},${WORK}`);
    expect(customColumnsOf([NOTE, WORK, uuids(1)[0]!], DEFS)).toEqual([def(WORK), def(NOTE)]);
    expect(customColumnsOf([], DEFS)).toEqual([]);
  });

  it("K1596-UN-008 customCellOf・customValueOf：選ぶ型は選択肢の名前の並び（無い選択肢は「（見つからない選択肢）」）・チェックは「チェックあり／チェックなし」・金額は「30,000 円」・数はそのまま・日付は YYYY/MM/DD・文字はそのまま。値が無い・空・型に合わない値は null。行に custom が無ければ null", () => {
    const of = (type: CustomFieldDef["type"]): CustomFieldDef => ({ id: NOTE, name: "x", type, options: [] });
    expect(customCellOf(def(WORK), FIX)).toEqual({ kind: "options", names: ["バグ・改修・更新"] });
    expect(customCellOf(def(WORK), FIX.toUpperCase())).toEqual({ kind: "options", names: ["バグ・改修・更新"] });
    expect(customCellOf(def(WORK), uuids(1)[0])).toEqual({ kind: "options", names: [MISSING_OPTION] });
    expect(customCellOf(def(TAGS), [TAG_B, TAG_A])).toEqual({ kind: "options", names: ["B", "A"] });
    expect(customCellOf(def(TAGS), [])).toBeNull();
    expect(customCellOf(def(TAGS), TAG_A)).toBeNull();
    expect(customCellOf(def(WORK), [FIX])).toBeNull();
    expect(customCellOf(of("check"), true)).toEqual({ kind: "text", text: "チェックあり" });
    expect(customCellOf(of("check"), false)).toEqual({ kind: "text", text: "チェックなし" });
    expect(customCellOf(of("money"), 30000)).toEqual({ kind: "text", text: "30,000 円" });
    expect(customCellOf(of("number"), 12.5)).toEqual({ kind: "text", text: "12.5" });
    expect(customCellOf(of("number"), "12")).toBeNull();
    expect(customCellOf(of("date"), "2026-11-30")).toEqual({ kind: "text", text: "2026/11/30" });
    expect(customCellOf(of("short_text"), "短い")).toEqual({ kind: "text", text: "短い" });
    expect(customCellOf(of("long_text"), "")).toBeNull();
    expect(customCellOf(of("short_text"), null)).toBeNull();
    expect(customCellOf(of("short_text"), undefined)).toBeNull();
    expect(customValueOf({ id: "t", custom: { [WORK]: FIX } }, WORK)).toBe(FIX);
    expect(customValueOf({ id: "t", custom: {} }, WORK)).toBeNull();
    expect(customValueOf({ id: "t" }, WORK)).toBeNull();
    expect(customValueOf(null, WORK)).toBeNull();
  });
});
