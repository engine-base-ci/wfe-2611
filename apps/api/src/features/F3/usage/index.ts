// K-1960 自分の AI の使った量を読む（契約の口 getMyUsage・GET /api/v1/me/usage・D-104.16・D-128.55）。
//   入口（op.ts）が先に確かめる：上限（1 分に 120 回・人ごと）・ログイン・同意し直しの止め。本人だけの口で役を見ない。
//   元は Bridge が届ける窓（five_hour・week）のいちばん新しい値（DB の関数 app.my_usage・アカウント全体）。
//   percent は 0 以上の整数（utilization × 100 を丸める。枠を超えた報告は 100 を超えてよい）。
//   戻る時刻（resets_at）を過ぎた窓は、枠が戻っているので percent 0・resets_at null で返す（古い値を「いま」と言わない）。
//   month（今月）と by_workspace（ワークスペースごとの内訳）は元の値がまだ無い：percent null・空の並びで返す（作った数を返さない）。
//   notify_at_percent・on_exhausted は今の決まった動き（80% で会話に案内・使い切ったら戻るまで待つ）をそのまま返す。変える口はまだ無い。
//   DB の失敗は 503・E-PAGE-003
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

export interface MyUsageDeps {
  appPool: pg.Pool;
  /** 今の時刻（試験が差し替える）。無ければ Date.now */
  now?: () => number;
}
export interface UsageWindow {
  percent: number | null;
  resets_at: string | null;
  observed_at: string | null;
}
export interface MyUsage {
  five_hour: UsageWindow;
  week: UsageWindow;
  month: UsageWindow;
  by_workspace: never[];
  notify_at_percent: number;
  on_exhausted: "wait";
}

/** 会話の案内（components/ai/work.tsx の USAGE_NEAR）と同じ：80% で知らせる */
export const NOTIFY_AT_PERCENT = 80;
const EMPTY: UsageWindow = Object.freeze({ percent: null, resets_at: null, observed_at: null });

const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};
const isoOf = (v: unknown): string | null => {
  if (typeof v !== "string" && !(v instanceof Date)) return null;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};

/** DB の 1 つの窓（{ utilization, resets_at, observed_at }）→ 口の形。読めない値は空の窓 */
export function windowOf(raw: unknown, nowMs: number): UsageWindow {
  if (raw === null || typeof raw !== "object") return EMPTY;
  const r = raw as Record<string, unknown>;
  const u = typeof r["utilization"] === "number" ? r["utilization"] : Number(r["utilization"]);
  if (!Number.isFinite(u) || u < 0) return EMPTY;
  const resets = isoOf(r["resets_at"]);
  const observed = isoOf(r["observed_at"]);
  // 戻る時刻を過ぎた：枠は戻っている
  if (resets !== null && Date.parse(resets) <= nowMs) return { percent: 0, resets_at: null, observed_at: observed };
  return { percent: Math.round(u * 100), resets_at: resets, observed_at: observed };
}

export function myUsageFeature(d: MyUsageDeps) {
  const read = async (a: HookArgs): Promise<HookReply> => {
    try {
      const v = await withTenant(d.appPool, a.ctx, async (cl) => {
        const r = await cl.query<{ v: Record<string, unknown> | null }>("select app.my_usage() as v");
        return r.rows[0]?.v ?? {};
      });
      const nowMs = (d.now ?? Date.now)();
      const data: MyUsage = {
        five_hour: windowOf(v["five_hour"], nowMs),
        week: windowOf(v["week"], nowMs),
        month: EMPTY,
        by_workspace: [],
        notify_at_percent: NOTIFY_AT_PERCENT,
        on_exhausted: "wait",
      };
      return { status: 200, body: { data } };
    } catch (e) {
      console.error(`[usage] 使った量を読めなかった（${kindOf(e)}）`);
      return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
    }
  };
  return { read };
}
