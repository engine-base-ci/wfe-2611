// 「PC と使った量」の使った量の箱の決まりの関数（K-1960）。React を読まない（単体の試験が DOM なしで読む）。
//   口 getMyUsage の答え（five_hour・week・month＝{ percent, resets_at, observed_at }）を、箱の 1 行と帯の長さにする。
//   字はキャンバス MePC どおり：「いま 32% ・ 14:10 にまた満ちる」。戻る時刻が今日（日本時間）でなければ日付も付ける（12/01 14:10）。
//   値が無い（percent が null）窓は null を返す（箱は今までどおり空・数も帯も出さない・D-145.9）
import { jstStamp } from "./usable";

export interface UsageMeter {
  /** 0 以上の整数（枠を超えた報告は 100 を超える） */
  percent: number;
  /** 帯の長さ（0〜100） */
  bar: number;
  /** 箱の 1 行 */
  line: string;
}
export interface UsageView {
  five_hour: UsageMeter | null;
  month: UsageMeter | null;
}

const BAR_MAX = 100;

/** 1 つの窓 → 箱の値。読めない・値が無いなら null */
export function meterOf(raw: unknown, now: string | Date = new Date()): UsageMeter | null {
  if (raw === null || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const p = r["percent"];
  if (typeof p !== "number" || !Number.isFinite(p) || p < 0) return null;
  const percent = Math.round(p);
  const resets = typeof r["resets_at"] === "string" ? r["resets_at"] : null;
  const at = resets ? jstStamp(resets, true) : null;
  const today = jstStamp(typeof now === "string" ? now : now.toISOString());
  // 同じ日なら時刻だけ・違う日なら日付つき
  const when = at === null ? null : at.split(" ")[0] === today ? (at.split(" ")[1] ?? at) : at;
  return {
    percent,
    bar: Math.min(BAR_MAX, percent),
    line: when ? `いま ${percent}% ・ ${when} にまた満ちる` : `いま ${percent}%`,
  };
}

/** 口の答え（data）→ 箱 2 つの値。枠の呼び方は決定ログ D-128.55 の「5 時間の枠・今月」のまま（今月は元の値が来たら出る） */
export function usageViewOf(data: unknown, now: string | Date = new Date()): UsageView {
  const d = data !== null && typeof data === "object" ? (data as Record<string, unknown>) : {};
  return { five_hour: meterOf(d["five_hour"], now), month: meterOf(d["month"], now) };
}
