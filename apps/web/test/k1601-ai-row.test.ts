// K-1601「つなぐ時の全部許可」の単体の試験：つないだ AI の口の答え → 行（features/F10/ai/ai-shape.ts の rowOf）。
//   全部許可のつなぎ（confirm_mode all）だけ allowAll が真（札「全部許可」を出す印）。毎回確かめる（ask）と欄の無い答えには allowAll を足さない
//   （K1524-UNIT-001 の行の形はそのまま）。ブラウザ・口は使わない。行 ID は 11_tickets/K-1601.md の表。
import { describe, expect, it } from "vitest";
import { rowOf, type AiConnAnswer } from "../features/F10/ai/ai-shape";

const NOW = new Date("2026-12-06T03:00:00Z");
const conn = (o: Partial<AiConnAnswer> = {}): AiConnAnswer => ({
  id: "0193c5a0-0000-7000-8000-00000000a601",
  client: { name: "Claude", host: "claude.ai", kind: "cimd" },
  workspace: { id: "0193c5a0-0000-7000-8000-00000000f601", name: "ENGINE BASE" },
  created_at: "2026-12-05T15:30:00Z",
  last_used_at: "2026-12-06T01:00:00Z",
  working: false,
  ...o,
});

describe("K-1601 つないだ AI の行の「全部許可」", () => {
  it("K1601-UN-001 confirm_mode all の行だけ allowAll が真・ask と欄の無い答えと知らない値には allowAll の欄が無い（ほかの字は同じ）", () => {
    const all = rowOf(conn({ confirm_mode: "all" }), NOW);
    expect(all.allowAll).toBe(true);
    const plain = rowOf(conn(), NOW);
    for (const c of [conn({ confirm_mode: "ask" }), conn(), conn({ confirm_mode: "ALL" })]) {
      const row = rowOf(c, NOW);
      expect(row).not.toHaveProperty("allowAll");
      expect(row).toEqual(plain);
    }
    expect({ ...all, allowAll: undefined }).toEqual({ ...plain, allowAll: undefined });
    // 管理者の行（人つき）・仕事中でも同じ印
    const admin = rowOf(
      conn({ confirm_mode: "all", working: true, member: { id: "m1", name: "佐藤 花子", mine: false } }),
      NOW,
    );
    expect([admin.allowAll, admin.working, admin.member?.name]).toEqual([true, true, "佐藤 花子"]);
  });
});
