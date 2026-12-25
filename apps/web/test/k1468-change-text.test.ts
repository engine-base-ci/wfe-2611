// K-1468「やり取りの更新の行の文（K-1462〜K-1466 が足した欄）」の純粋な部分の試験。行 ID は 11_tickets/K-1468.md の行の表（K1468-UN-001〜006）。
//   文は「〈名前〉が」の後ろだけを返す（名前と「が」は段 7 の流れの部品 features/F6/thread/to-items.ts が付ける）。規則の表は features/F4/thread-lines/rules.ts（K-574 の表に足す）。
//   テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。実装の前に流して赤を確かめない（D-128.143）
import { describe, expect, it } from "vitest";
import { stage5ChangeText, type ChangeCtx, type ChangeEntry } from "@/features/F4/thread-lines/change-text";

const ctx: ChangeCtx = { fieldName: () => null };
const t = (c: ChangeEntry) => stage5ChangeText(c, ctx);

describe("K-1468 足した欄の更新の行の文", () => {
  it("K1468-UN-001 作成：「チケットを作りました」。複製の note（「〈元〉 を複製して作った」）なら「〈元〉 を複製して作りました」", () => {
    expect(t({ field: "created", from: null, to: "EG-128" })).toBe("チケットを作りました");
    expect(t({ field: "created", from: null, to: "EG-129", note: "EG-128 を複製して作った" })).toBe(
      "EG-128 を複製して作りました",
    );
    expect(t({ field: "created", from: null, to: "EG-129", note: "形の違う字" })).toBe("チケットを作りました");
  });

  it("K1468-UN-002 削除と復元：to が true（字の true も）なら「チケットを削除しました」・false なら「チケットを元に戻しました」。どちらでもなければ規則に当たらない（null）", () => {
    expect(t({ field: "deleted", from: false, to: true })).toBe("チケットを削除しました");
    expect(t({ field: "deleted", from: "false", to: "true" })).toBe("チケットを削除しました");
    expect(t({ field: "deleted", from: true, to: false })).toBe("チケットを元に戻しました");
    expect(t({ field: "deleted", from: null, to: "x" })).toBeNull();
  });

  it("K1468-UN-003 グループ・題名・種別・節目（K-1490 の milestone）：担当者と同じ形「〈名前〉を a → b に変えました」・空は（空）・40 字で切る", () => {
    expect(t({ field: "scope", from: "営業", to: "受託開発" })).toBe("グループを 営業 → 受託開発 に変えました");
    expect(t({ field: "title", from: "前の題名", to: "後の題名" })).toBe("題名を 前の題名 → 後の題名 に変えました");
    expect(t({ field: "kind", from: "タスク", to: "課題" })).toBe("種別を タスク → 課題 に変えました");
    expect(t({ field: "milestone", from: null, to: "12月 締め" })).toBe(
      "マイルストーンを （空） → 12月 締め に変えました",
    );
    expect(t({ field: "title", from: null, to: "あ".repeat(41) })).toBe(
      `題名を （空） → ${"あ".repeat(40)}… に変えました`,
    );
  });

  it("K1468-UN-004 リンク：足した（関連）「〈相手〉 とリンクしました」・派生元を持つ側「派生元を 〈相手〉 にしました」・元の側「〈相手〉 の派生元になりました」・外した「〈相手〉 とのリンクを外しました」", () => {
    expect(t({ field: "link", from: null, to: "EG-130", note: "related" })).toBe("EG-130 とリンクしました");
    expect(t({ field: "link", from: null, to: "EG-128", note: "derived_from" })).toBe("派生元を EG-128 にしました");
    expect(t({ field: "link", from: null, to: "EG-129", note: "derived_to" })).toBe("EG-129 の派生元になりました");
    expect(t({ field: "link", from: "EG-130", to: null, note: "related" })).toBe("EG-130 とのリンクを外しました");
    expect(t({ field: "link", from: "EG-128", to: null, note: "derived_from" })).toBe("EG-128 とのリンクを外しました");
  });

  it("K1468-UN-005 ゲストへの共有：足した「ゲストの「〈グループ〉」に見せました」・外した「ゲストの「〈グループ〉」に見せるのをやめました」", () => {
    expect(t({ field: "guest_share", from: null, to: "サンプル商事の窓口" })).toBe(
      "ゲストの「サンプル商事の窓口」に見せました",
    );
    expect(t({ field: "guest_share", from: "サンプル商事の窓口", to: null })).toBe(
      "ゲストの「サンプル商事の窓口」に見せるのをやめました",
    );
  });

  it("K1468-UN-006 旗：AI に任せる印を付けた・外した／仕様を書かない訳を「…」にした・消した（訳は 40 字で切る）", () => {
    expect(t({ field: "delegated_to_clone", from: false, to: true })).toBe("AI に任せる印を付けました");
    expect(t({ field: "delegated_to_clone", from: true, to: false })).toBe("AI に任せる印を外しました");
    expect(t({ field: "no_spec_reason", from: null, to: "確かめる物が無い" })).toBe(
      "仕様を書かない訳を「確かめる物が無い」にしました",
    );
    expect(t({ field: "no_spec_reason", from: "確かめる物が無い", to: null })).toBe("仕様を書かない訳を消しました");
    expect(t({ field: "no_spec_reason", from: null, to: "い".repeat(50) })).toBe(
      `仕様を書かない訳を「${"い".repeat(40)}…」にしました`,
    );
  });
});
