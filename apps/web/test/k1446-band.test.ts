// v1.0.4 K-1446「検索条件の帯」の単体の試験（純粋な関数だけ・ブラウザ不要）。
//   features/F4/ticket-list/band-params.ts（URL の組 ⇔ 帯の値）と features/F7/saved/summary.ts（保存の小窓の条件の字）。
//   行 ID（K1446-UN-…）は 11_tickets/K-1446.md の表の行に 1 対 1 で結ぶ。テストはチケットを作る人が書き、実装する人は変えない
import { describe, expect, it } from "vitest";
import { BAND_KEYS, carryBand, cleanBand, listOf, withList } from "../features/F4/ticket-list/band-params";
import { summaryOf } from "../features/F7/saved/summary";

const A = "44444444-0000-4000-8000-000000000001";
const B = "66666666-0000-4000-8000-000000000001";
const ids = (n: number) =>
  Array.from({ length: n }, (_, i) => `33333333-0000-4000-8000-${String(i).padStart(12, "0")}`);

describe("URL の組と帯の値（band-params.ts）", () => {
  it("K1446-UN-001 帯の欄は 10（stage_id・done・kind_ids・kind_id・assignee_ids・assignee_id・priority・delegated・milestone_id は K-1495・cf は K-1596）。listOf は並びと前の 1 個の欄を重なりなく並べ、withList は並びに寄せて前の 1 個の欄を外す（空なら欄ごと外す）", () => {
    expect([...BAND_KEYS].sort()).toEqual(
      [
        "assignee_id",
        "assignee_ids",
        "cf",
        "delegated",
        "done",
        "kind_id",
        "kind_ids",
        "milestone_id",
        "priority",
        "stage_id",
      ].sort(),
    );
    expect(listOf({ kind_ids: `${A},${B}`, kind_id: A }, "kind_ids", "kind_id")).toEqual([A, B]);
    expect(listOf({ kind_id: B }, "kind_ids", "kind_id")).toEqual([B]);
    expect(listOf({}, "kind_ids", "kind_id")).toEqual([]);
    expect(withList({ kind_id: A, done: "false" }, "kind_ids", "kind_id", [A, B])).toEqual({
      kind_ids: `${A},${B}`,
      done: "false",
    });
    expect(withList({ kind_ids: A, kind_id: B }, "kind_ids", "kind_id", [])).toEqual({});
  });

  it("K1446-UN-002 cleanBand：手で打った URL の形の外を口に送る前に落とす。kind_ids・assignee_ids は uuid でない要素と重なりを落として前から 8 つまで・kind_id・assignee_id は uuid でなければ欄ごと外す（uuid の確かめは入口と同じ isUuid・版の桁が 0 の値も落とす）・priority は key の形（^[a-z0-9-]{1,40}$）でない要素を落として 8 つまで・delegated と done は true／false でなければ外す・ほかの欄はそのまま", () => {
    const nine = ids(9);
    expect(
      cleanBand({
        kind_ids: `not-a-uuid,${A},,${A}`,
        assignee_ids: nine.join(","),
        kind_id: "x",
        assignee_id: B,
        priority: "high,HIGH,low,a b",
        delegated: "yes",
        done: "false",
        sort: "due_on",
      }),
    ).toEqual({
      kind_ids: A,
      assignee_ids: nine.slice(0, 8).join(","),
      assignee_id: B,
      priority: "high,low",
      done: "false",
      sort: "due_on",
    });
    expect(cleanBand({ kind_ids: "not-a-uuid" })).toEqual({});
    // uuid の確かめは入口と同じ isUuid（@kaname/contracts）：版の桁が 0 の値は uuid とみなさない
    const v0 = "3fa85f64-5717-0562-b3fc-2c963f66afa6";
    expect(cleanBand({ kind_ids: `${v0},${A}` })).toEqual({ kind_ids: A });
    expect(cleanBand({ assignee_id: v0, done: "true" })).toEqual({ done: "true" });
  });

  it("K1446-UN-003 carryBand：見え方を切り替えるときに、今の URL の帯の欄だけを行き先の問い合わせに足す（view・scope は行き先のまま・sort・parent・open・q は足さない）", () => {
    const now = new URLSearchParams(
      `view=all&scope=${A}&stage_id=${B}&kind_ids=${A},${B}&assignee_id=${A}&priority=high&delegated=false&sort=due_on&parent=none&open=EG-1`,
    );
    const to = carryBand(new URLSearchParams(`view=calendar&scope=${A}`), now);
    expect(Object.fromEntries(to.entries())).toEqual({
      view: "calendar",
      scope: A,
      stage_id: B,
      kind_ids: `${A},${B}`,
      assignee_id: A,
      priority: "high",
      delegated: "false",
    });
  });
});

describe("保存の小窓の条件の字（summary.ts）", () => {
  const base = {
    q: "",
    people: [
      { id: A, name: "高本" },
      { id: B, name: "鈴木" },
    ],
    kinds: [
      { id: A, name: "タスク" },
      { id: B, name: "QA" },
    ],
    stages: null,
    columns: ["kind", "number"],
    density: "normal" as const,
    priorities: [
      { key: "high", name: "高" },
      { key: "low", name: "低" },
    ],
  };
  it("K1446-UN-004 複数の担当者・種別は名前を「・」でつなぐ（前の 1 個の欄も並びに入れる）・優先度は名前・任せていないは「AI に任せていない」・名前が引けない id と key は「指定あり」。並びは 担当者・期限・状態・種別・優先度・親子・AI・言葉・列", () => {
    expect(
      summaryOf({
        ...base,
        extra: { assignee_ids: `${A},${B}`, kind_id: B, kind_ids: A, priority: "high,low", delegated: "false" },
      }),
    ).toEqual(["担当者：高本・鈴木", "種別：タスク・QA", "優先度：高・低", "AI に任せていない", "列：2"]);
    expect(summaryOf({ ...base, extra: { assignee_ids: ids(1)[0]!, priority: "gone" } })).toEqual([
      "担当者：指定あり",
      "優先度：指定あり",
      "列：2",
    ]);
    expect(summaryOf({ ...base, extra: { assignee_id: B, delegated: "true" } })).toEqual([
      "担当者：鈴木",
      "AI に任せている",
      "列：2",
    ]);
  });
});
