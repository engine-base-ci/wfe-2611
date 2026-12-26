// K-1961「カレンダーの日の小窓の『この日が期限のチケットを作る』を押せるようにする」の単体の試験（K1961-UT-001〜004）。
//   読むのは決まりの関数 features/F7/calendar/day-create.ts と features/F4/create-ticket/seed-due.ts（React を描かない）。
//   テストはチケットを切る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import { seedDue } from "@/features/F4/create-ticket/seed-due";
import { dayCreateOff, dayCreatePath } from "@/features/F7/calendar/day-create";

const TODAY = "2026-11-02";
const HERE = "https://app.example/tickets?view=calendar&scope=22222222-0000-4000-8000-000000000001";

describe("K-1961 日の小窓から作る面へ", () => {
  it("K1961-UT-001 道：いまの道に new・title・due を足し、view と scope は残す", () => {
    const u = new URL(dayCreatePath(HERE, "2026-11-05", "見積を送る"), "https://app.example");
    expect(u.pathname).toBe("/tickets");
    expect(Object.fromEntries(u.searchParams.entries())).toEqual({
      view: "calendar",
      scope: "22222222-0000-4000-8000-000000000001",
      new: "1",
      title: "見積を送る",
      due: "2026-11-05",
    });
  });

  it("K1961-UT-002 入力：題名は前後の空白を落として全角英数を半角に。空なら title を付けない・前の title と draft は外す", () => {
    const fixed = new URL(dayCreatePath(HERE, "2026-11-05", "  ＡＢＣ　１２３  "), "https://app.example");
    expect(fixed.searchParams.get("title")).toBe("ABC 123");
    const empty = new URL(
      dayCreatePath(`${HERE}&title=前の題名&draft=0193c5a0-0000-7000-8000-00000000d453`, "2026-11-05", "   "),
      "https://app.example",
    );
    expect(empty.searchParams.has("title")).toBe(false);
    expect(empty.searchParams.has("draft")).toBe(false);
    expect(empty.searchParams.get("due")).toBe("2026-11-05");
  });

  it("K1961-UT-003 時間：今日と先の日は押せる（訳なし）・過ぎた日は押せない訳が出る", () => {
    expect(dayCreateOff("2026-11-02", TODAY)).toBeUndefined();
    expect(dayCreateOff("2026-11-30", TODAY)).toBeUndefined();
    expect(dayCreateOff("2026-11-01", TODAY)).toBe("過ぎた日は期限にできません");
  });

  it("K1961-UT-004 守り：道の印 due は、形が合い・暦に在り・今日以降の 1 つだけ受ける", () => {
    expect(seedDue(["2026-11-02"], TODAY)).toBe("2026-11-02");
    expect(seedDue(["2026-12-31"], TODAY)).toBe("2026-12-31");
    expect(seedDue(["2026-11-01"], TODAY)).toBeUndefined();
    expect(seedDue(["2026-02-30"], "2026-01-01")).toBeUndefined();
    expect(seedDue(["2026-13-01"], TODAY)).toBeUndefined();
    expect(seedDue(["2026-11-5"], TODAY)).toBeUndefined();
    expect(seedDue(["2026-11-05T00:00"], TODAY)).toBeUndefined();
    expect(seedDue(["<script>"], TODAY)).toBeUndefined();
    expect(seedDue([], TODAY)).toBeUndefined();
    expect(seedDue(["2026-11-05", "2026-11-06"], TODAY)).toBeUndefined();
  });
});
