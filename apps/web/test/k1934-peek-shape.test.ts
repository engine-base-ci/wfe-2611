// K-1934「運営の 1 社の画面：中を見ている間の［開く（見るだけ）］」の単体の試験（画面の外の、決まった形だけ）：
//   口の答え（listOpsPeekItems・getOpsPeekItem）→ 一覧の行と 1 件の字（features/F12/ops/peek-shape.ts）。
//   日は日本の暦。ブラウザ・口は使わない。行 ID は 11_tickets/K-1934.md の表
import { describe, expect, it } from "vitest";
import {
  docText,
  isPeekKind,
  PEEK_KINDS,
  peekDay,
  peekItemView,
  peekRowView,
  peekStateLabel,
  type PeekItem,
  type PeekItemRow,
} from "../features/F12/ops/peek-shape";

const row = (o: Partial<PeekItemRow> = {}): PeekItemRow => ({
  id: "i1",
  kind: "tickets",
  ref: "MN-41",
  title: "請求書の送付先を変えて送る",
  state: "作業中",
  person: "湊 さくら",
  at: "2026-11-01T15:30:00Z", // 日本の 11/02 00:30
  ...o,
});
const para = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });

describe("K-1934 見るだけの一覧と 1 件の形", () => {
  it("K1934-UN-001 種類は tickets・approvals・runs の 3 つだけ。ほかの字・字でない物は種類でない", () => {
    expect([...PEEK_KINDS]).toEqual(["tickets", "approvals", "runs"]);
    expect(PEEK_KINDS.every(isPeekKind)).toBe(true);
    expect([isPeekKind("credentials"), isPeekKind(""), isPeekKind(null), isPeekKind(1)]).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it("K1934-UN-002 一覧の 1 行：題は「番号 題名」、下の字は「状態 ・ 人 ・ 月/日（日本の暦）」。無い欄は飛ばす", () => {
    expect(peekRowView(row())).toEqual({
      id: "i1",
      title: "MN-41 請求書の送付先を変えて送る",
      sub: "作業中 ・ 湊 さくら ・ 11/02",
    });
    expect(peekRowView(row({ state: null, person: null })).sub).toBe("11/02");
    expect(peekDay("読めない")).toBe("");
  });

  it("K1934-UN-003 状態の字：チケットは会社が付けた名前のまま・承認待ちはいつも「承認待ち」・実行は鍵を字に（知らない鍵はそのまま）", () => {
    expect(peekStateLabel({ kind: "tickets", state: "レビュー中" })).toBe("レビュー中");
    expect(peekStateLabel({ kind: "approvals", state: null })).toBe("承認待ち");
    expect(peekStateLabel({ kind: "runs", state: "stopped" })).toBe("止まった");
    expect(peekStateLabel({ kind: "runs", state: "new_state" })).toBe("new_state");
    expect(peekStateLabel({ kind: "runs", state: null })).toBeNull();
  });

  it("K1934-UN-004 チケットに付かない承認・実行の題は種類の字。題の無いチケットは「（題なし）」", () => {
    expect(peekRowView(row({ kind: "runs", ref: null, title: null })).title).toBe("チケットに付かない実行");
    expect(peekRowView(row({ kind: "approvals", ref: null, title: "" })).title).toBe("チケットに付かない承認");
    expect(peekRowView(row({ ref: null, title: null })).title).toBe("（題なし）");
  });

  it("K1934-UN-005 本文の木から字だけを取り出す：段・見出しごとに行を分け、空行は 1 つまで。木でなければ空", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", content: [{ type: "text", text: "目的" }] },
        para("送付先を"),
        { type: "paragraph" },
        { type: "paragraph" },
        { type: "paragraph" },
        {
          type: "bulletList",
          content: [{ type: "listItem", content: [para("メールを確かめる")] }],
        },
      ],
    };
    expect(docText(doc)).toBe("目的\n送付先を\n\nメールを確かめる");
    expect([docText(null), docText("字"), docText([1, 2])]).toEqual(["", "", ""]);
  });

  it("K1934-UN-006 1 件：本文は区画の字を空行でつなぎ、最後にひとこと（note）。どちらも無ければ null", () => {
    const item: PeekItem = {
      ...row(),
      workspace_id: "w1",
      sections: [
        { key: "body", body: { type: "doc", content: [para("一つ目")] } },
        { key: "empty", body: { type: "doc", content: [] } },
        { key: "more", body: { type: "doc", content: [para("二つ目")] } },
      ],
      note: " 止まった訳 ",
    };
    expect(peekItemView(item)).toEqual({
      title: "MN-41 請求書の送付先を変えて送る",
      sub: "作業中 ・ 湊 さくら ・ 11/02",
      body: "一つ目\n\n二つ目\n\n止まった訳",
    });
    expect(peekItemView({ ...item, sections: [], note: null }).body).toBeNull();
  });
});
