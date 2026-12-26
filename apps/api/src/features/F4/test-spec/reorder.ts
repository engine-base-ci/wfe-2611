// 確認項目を並べ替える口（K-1945・契約の口 reorderTestSpecs・POST /api/v1/tickets/:id/test-specs/order）。
//   体 { spec_ids: 今の消していない行の全部の id を新しい順に }。DB の関数 app.test_spec_reorder が、チケットの共有ロック・見える・書ける・完了・
//   今の行と同じ集まりかを確かめ、並びの番号（test_specs.sort_no）と証跡 test_spec.reorder を 1 つの取引で書く（関門 C2）。文・チェック・版は変えない。やり取りに行を足さない。
//   答え：ok → 200 { data: SpecItem[]（並びの順） }／not_found → 404／forbidden → 403／done → 409・E-SPEC-001／
//         mismatch（先にほかの人が足した・外した）→ 409・E-SPEC-020／例外 → 503・E-PAGE-003（並びは前のまま）。ログに題名を出さない
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { conflictDone, conflictVersion, forbidden, invalid, kindOf, notFound, unavailable } from "./reply.js";
import { toSpecItem, type SpecItem } from "./shape.js";

const REORDER_SQL = "select app.test_spec_reorder($1, $2::uuid[]) as v";
/** 1 回に渡せる行の数（契約 spec_ids の maxItems・05_flow/screen_api.d/K-1945.py） */
const MAX_IDS = 500;

type Outcome = { ok: true; rows: SpecItem[] } | { error: "not_found" | "forbidden" | "done" | "mismatch" };

export function createReorderTestSpecs(appPool: pg.Pool): (a: HookArgs) => Promise<HookReply> {
  return async (a: HookArgs): Promise<HookReply> => {
    const id = a.id!;
    const ids = a.input["spec_ids"];
    if (!Array.isArray(ids) || ids.length === 0)
      return invalid("spec_ids", "今の全部の確認項目の id を新しい順に渡してください");
    if (ids.length > MAX_IDS) return invalid("spec_ids", `一度に並べ替えられるのは ${MAX_IDS} 個までです`);
    let v: Outcome | undefined;
    try {
      v = await withTenant(
        appPool,
        a.ctx,
        async (cl) => (await cl.query<{ v: Outcome }>(REORDER_SQL, [id, ids])).rows[0]?.v,
      );
    } catch (e) {
      console.error(`[test-spec] 並べ替えられなかった（${id}・${kindOf(e)}）`);
      return unavailable();
    }
    if (!v) return unavailable();
    if ("ok" in v) return { status: 200, body: { data: v.rows.map(toSpecItem) } };
    if (v.error === "forbidden") return forbidden();
    if (v.error === "done") return conflictDone();
    if (v.error === "mismatch") return conflictVersion();
    return notFound();
  };
}
