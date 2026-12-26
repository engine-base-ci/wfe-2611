// K-1960「PC と使った量の 5 時間の枠をパーセントで出す」の単体の試験（K1960-UT-001〜005）。
//   読むのは決まりの関数 apps/web/features/F3/connect-pc/usage-text.ts と use-usage.ts の failedCodeOf（React を描かない）。
//   日時は日本時間（UTC 05:10 → 14:10）。テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { meterOf, usageViewOf } from "@/features/F3/connect-pc/usage-text";
import { failedCodeOf } from "@/features/F3/connect-pc/use-usage";

const NOW = "2026-12-06T03:00:00Z"; // 日本時間 12/06 12:00

describe("K-1960 使った量の箱の字と帯", () => {
  it("K1960-UT-001 今日のうちに戻る窓：「いま 32% ・ 14:10 にまた満ちる」・帯は 32", () => {
    expect(meterOf({ percent: 32, resets_at: "2026-12-06T05:10:00Z", observed_at: NOW }, NOW)).toEqual({
      percent: 32,
      bar: 32,
      line: "いま 32% ・ 14:10 にまた満ちる",
    });
  });

  it("K1960-UT-002 別の日に戻る窓は日付つき・日本時間で日をまたぐ時刻（UTC 15:30 → 翌日 00:30）も日付つき", () => {
    expect(meterOf({ percent: 41, resets_at: "2026-12-09T05:10:00Z" }, NOW)?.line).toBe(
      "いま 41% ・ 12/09 14:10 にまた満ちる",
    );
    expect(meterOf({ percent: 5, resets_at: "2026-12-06T15:30:00Z" }, NOW)?.line).toBe(
      "いま 5% ・ 12/07 00:30 にまた満ちる",
    );
  });

  it("K1960-UT-003 戻る時刻が無い（枠が戻った後の 0%）は「いま 0%」だけ・枠を超えた 120% は字は 120・帯は 100 まで", () => {
    expect(meterOf({ percent: 0, resets_at: null, observed_at: NOW }, NOW)).toEqual({
      percent: 0,
      bar: 0,
      line: "いま 0%",
    });
    expect(meterOf({ percent: 120, resets_at: "2026-12-06T05:10:00Z" }, NOW)).toEqual({
      percent: 120,
      bar: 100,
      line: "いま 120% ・ 14:10 にまた満ちる",
    });
  });

  it("K1960-UT-004 値が無い・読めない窓は null（箱は空のまま）。答えの 5 時間の枠と今月だけを箱にする（週の枠は箱にしない）", () => {
    for (const raw of [
      null,
      undefined,
      "x",
      {},
      { percent: null },
      { percent: "32" },
      { percent: -1 },
      { percent: NaN },
    ])
      expect(meterOf(raw, NOW)).toBeNull();
    const v = usageViewOf(
      {
        five_hour: { percent: 32, resets_at: "2026-12-06T05:10:00Z", observed_at: NOW },
        week: { percent: 41, resets_at: "2026-12-09T05:10:00Z", observed_at: NOW },
        month: { percent: null, resets_at: null, observed_at: null },
        by_workspace: [],
      },
      NOW,
    );
    expect(v.five_hour?.percent).toBe(32);
    expect(v.month).toBeNull();
    expect(Object.keys(v).sort()).toEqual(["five_hour", "month"]);
    expect(usageViewOf(null, NOW)).toEqual({ five_hour: null, month: null });
  });

  it("K1960-UT-005 読めなかった時に箱に出す番号：ログイン切れ・口が無い（404・501）・見られないは出さない。正本に在る番号はそのまま・無い番号は E-PAGE-007", () => {
    for (const kind of ["unauthenticated", "not_found", "forbidden", "not_built"] as const)
      expect(failedCodeOf({ kind, code: "E-PAGE-003" })).toBeNull();
    expect(failedCodeOf({ kind: "failed", code: "E-PAGE-003" })).toBe("E-PAGE-003");
    expect(failedCodeOf({ kind: "failed", code: "INTERNAL" })).toBe("E-PAGE-007");
    expect(failedCodeOf({ kind: "rate_limited", code: "RATE_LIMITED" })).toBe("E-PAGE-007");
  });
});
