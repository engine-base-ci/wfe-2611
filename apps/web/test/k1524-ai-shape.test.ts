// K-1524「つないだ AI の一覧と取り消し」と「記録の画面の scope self」の単体の試験（画面の外の、決まった形だけ）。
//   口の答え → 行の字（features/F10/ai/ai-shape.ts）・名前で探す字のそろえ・取り消しの確かめの字・記録の 1 行の「（Claude から）」（audit-shape.ts）・
//   安全の記録の字（sessions-shape.ts の EVENT_TEXT）。ブラウザ・口は使わない。行 ID は 11_tickets/K-1524.md の表。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）
import { describe, expect, it } from "vitest";
import {
  filterByName,
  lastUsedText,
  normName,
  revokeTexts,
  rowOf,
  type AiConnAnswer,
} from "../features/F10/ai/ai-shape";
import { toLogEntry, type AuditEntryAnswer, type AuditScope } from "../features/F10/ws/audit-shape";
import { EVENT_TEXT } from "../features/F10/account/sessions-shape";

// 2026-12-06 12:00（日本時間）
const NOW = new Date("2026-12-06T03:00:00Z");
const conn = (o: Partial<AiConnAnswer> = {}): AiConnAnswer => ({
  id: "0193c5a0-0000-7000-8000-00000000a001",
  client: { name: "Claude", host: "claude.ai", kind: "cimd" },
  workspace: { id: "0193c5a0-0000-7000-8000-00000000f001", name: "ENGINE BASE" },
  created_at: "2026-12-05T15:30:00Z",
  last_used_at: "2026-12-06T01:00:00Z",
  working: false,
  ...o,
});

describe("K-1524 つないだ AI の字", () => {
  it("K1524-UNIT-001 行の字：名前「Claude（claude.ai）」・下の字「ENGINE BASE ・ 12/06 につないだ ・ 最後に使った 2 時間前」（日本時間）。管理者の行は「佐藤 花子 ・ Claude（claude.ai）」で下の字は同じ（会社名つき）", () => {
    expect(rowOf(conn(), NOW)).toEqual({
      id: conn().id,
      name: "Claude（claude.ai）",
      detail: "ENGINE BASE ・ 12/06 につないだ ・ 最後に使った 2 時間前",
      working: false,
    });
    const admin = rowOf(conn({ member: { id: "m1", name: "佐藤 花子", mine: false }, working: true }), NOW);
    expect(admin.name).toBe("佐藤 花子 ・ Claude（claude.ai）");
    expect(admin.detail).toBe("ENGINE BASE ・ 12/06 につないだ ・ 最後に使った 2 時間前");
    expect(admin.working).toBe(true);
    expect(admin.member).toEqual({ id: "m1", name: "佐藤 花子", mine: false });
  });

  it("K1524-UNIT-002 最後に使った時刻の字（日の境は日本時間）：null は「まだ使っていない」・1 分の内「今」・59 分「59 分前」・同じ日の 2 時間「2 時間前」・日本時間の同じ日の 0:30 は「11 時間前」・前の日「昨日」・それより前「11/30」・読めない字は「まだ使っていない」", () => {
    expect(lastUsedText(null, NOW)).toBe("まだ使っていない");
    expect(lastUsedText("2026-12-06T02:59:30Z", NOW)).toBe("今");
    expect(lastUsedText("2026-12-06T02:01:00Z", NOW)).toBe("59 分前");
    expect(lastUsedText("2026-12-06T01:00:00Z", NOW)).toBe("2 時間前");
    expect(lastUsedText("2026-12-05T10:00:00Z", NOW)).toBe("昨日");
    // 日の境は日本時間：12-06 00:30（JST）は同じ日の「11 時間前」（UTC の日付なら前の日）・12-05 23:59（JST）は「昨日」
    expect(lastUsedText("2026-12-05T15:30:00Z", NOW)).toBe("11 時間前");
    expect(lastUsedText("2026-12-05T14:59:00Z", NOW)).toBe("昨日");
    expect(lastUsedText("2026-11-30T05:00:00Z", NOW)).toBe("11/30");
    expect(lastUsedText("きのう", NOW)).toBe("まだ使っていない");
  });

  it("K1524-UNIT-003 名前で探す：NFKC・前後と中の空白を除く・大小をそろえる。「佐藤」「佐藤　花子」「佐藤花子」「 佐藤 」は佐藤 花子に・「ＳＡＴＯ」は Sato Ken に当たる。空白だけは全部・当たらない字は 0 件", () => {
    expect(normName("  佐藤　花子 ")).toBe("佐藤花子");
    expect(normName("ＡＢＣ ｄｅｆ")).toBe("abcdef");
    const rows = [
      rowOf(conn({ id: "a", member: { id: "1", name: "佐藤 花子", mine: false } }), NOW),
      rowOf(conn({ id: "b", member: { id: "2", name: "鈴木 一郎", mine: false } }), NOW),
      rowOf(conn({ id: "c", member: { id: "3", name: "Sato Ken", mine: false } }), NOW),
    ];
    for (const q of ["佐藤", "佐藤　花子", "佐藤花子", " 佐藤 "])
      expect(filterByName(rows, q).map((r) => r.id)).toEqual(["a"]);
    expect(filterByName(rows, "ＳＡＴＯ").map((r) => r.id)).toEqual(["c"]);
    expect(filterByName(rows, "   ").map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(filterByName(rows, "田中")).toEqual([]);
  });

  it("K1524-UNIT-004 取り消しの確かめの字：本人の分／管理者がほかの人の分（その人に知らせる）／仕事中は注意 1 行・知らせの字", () => {
    const mine = rowOf(conn({ working: true }), NOW);
    expect(revokeTexts(mine, true)).toEqual({
      title: "Claude（claude.ai）のつなぎを取り消します",
      description:
        "取り消すと、この AI は Kaname を見る・書くことができなくなります。また使うときは、Claude からつなぎ直します。これまでの記録は残ります",
      caution: ["この AI が今している仕事は、途中で止まります"],
      done: "Claude（claude.ai）のつなぎを取り消しました",
    });
    const other = rowOf(conn({ member: { id: "2", name: "佐藤 花子", mine: false } }), NOW);
    expect(revokeTexts(other, false)).toEqual({
      title: "佐藤 花子 さんの Claude（claude.ai）のつなぎを取り消します",
      description:
        "取り消すと、佐藤 花子 さんのこの AI は Kaname を使えなくなります。佐藤 花子 さんにお知らせで伝えます。これまでの記録は残ります",
      caution: undefined,
      done: "佐藤 花子 さんの Claude（claude.ai）のつなぎを取り消しました",
    });
    const own = rowOf(conn({ member: { id: "1", name: "高本 聖斗", mine: true } }), NOW);
    expect(revokeTexts(own, false).title).toBe("Claude（claude.ai）のつなぎを取り消します");
  });

  it("K1524-UNIT-005 記録の 1 行：via が claude なら「高本 聖斗（Claude から）」・null は名前のまま・起こした人が無い行は「Kaname」のまま。scope は self を持つ", () => {
    const base: AuditEntryAnswer = {
      id: "e1",
      occurred_at: "2026-12-06T00:58:00Z",
      kind: null,
      action: "tickets.delete",
      actor: { id: "m1", name: "高本 聖斗" },
      target: null,
      text: "チケット EG-87 を消した",
      reason: null,
      device: null,
      step_up: false,
      deleted: false,
      via: "claude",
    };
    expect(toLogEntry(base).who).toBe("高本 聖斗（Claude から）");
    expect(toLogEntry({ ...base, via: null }).who).toBe("高本 聖斗");
    expect(toLogEntry({ ...base, actor: null, via: null }).who).toBe("Kaname");
    const scopes: AuditScope[] = ["all", "groups", "self"];
    expect(scopes).toHaveLength(3);
  });

  it("K1524-UNIT-006 安全の記録の字：ai_connected「AI をつないだ」・ai_disconnected「つないだ AI を取り消した」・ai_token_reuse「つないだ AI の鍵が使い回されたので、つなぎを切った」", () => {
    expect(EVENT_TEXT["ai_connected"]).toBe("AI をつないだ");
    expect(EVENT_TEXT["ai_disconnected"]).toBe("つないだ AI を取り消した");
    expect(EVENT_TEXT["ai_token_reuse"]).toBe("つないだ AI の鍵が使い回されたので、つなぎを切った");
  });
});
