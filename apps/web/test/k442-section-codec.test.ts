// K-442「作る面の区画の入力の形」のうち、区画の本文（1 つの文字）と形の値の読み書き（features/F4/sections/section-codec.ts）の単体試験。
//   行 ID は 11_tickets/K-442.md の行の表（K442-UI-001〜005）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
//   書き方の決め（K-432 の「本文の持ち方」に合わせた）：箇条書きは「- 」の行・チェックリストは「- 」と済みの「- [x] 」の行（「- [ ] 」は書かない）・
//     表は 1 行目が見出しの「| 項目 | 数量 | 単価 |」・日付は YYYY-MM-DD。完了の口（0100 の app.ticket_complete）が読む「- 」「- [x]」の行の形を壊さない。
//   実装はまだ無いので、読み込みは試験の中（動的 import）で行う（まだ無い道具を import の時点で読んで準備を落とさない）
import { describe, expect, it } from "vitest";

const PATH = "../features/F4/sections/section-codec";
type Codec = {
  shapeOf: (contentType: string | null | undefined) => string;
  parseSection: (shape: string, text: string) => Record<string, unknown>;
  serializeSection: (v: Record<string, unknown>) => string;
  DEFAULT_TABLE_COLUMNS: readonly string[];
};
const codec = async (): Promise<Codec> => (await import(/* @vite-ignore */ PATH)) as Codec;

describe("区画の形の読み書き（K-442）", () => {
  it("K442-UI-001 形の名前：text・bullets・checklist・table・date はその形。無い・知らない名前は文章", async () => {
    const { shapeOf } = await codec();
    expect(shapeOf("text")).toBe("text");
    expect(shapeOf("bullets")).toBe("bullets");
    expect(shapeOf("checklist")).toBe("checklist");
    expect(shapeOf("table")).toBe("table");
    expect(shapeOf("date")).toBe("date");
    expect(shapeOf(undefined)).toBe("text");
    expect(shapeOf(null)).toBe("text");
    expect(shapeOf("markdown")).toBe("text");
  });

  it("K442-UI-002 箇条書き：読むと空の行・「- 」だけの行は落ち「- 」の無い行も 1 項目。書くと「- 」の行・全部空なら空の文字", async () => {
    const { parseSection, serializeSection } = await codec();
    expect(parseSection("bullets", "- a\n- b\n\n-  \n説明の行")).toEqual({
      shape: "bullets",
      items: ["a", "b", "説明の行"],
    });
    expect(serializeSection({ shape: "bullets", items: ["a", "", "b", "説明の行"] })).toBe("- a\n- b\n- 説明の行");
    expect(serializeSection({ shape: "bullets", items: ["", "  "] })).toBe("");
    expect(serializeSection({ shape: "bullets", items: [] })).toBe("");
    // 書いて読むと同じ（空の行を除いて）
    const v = parseSection("bullets", serializeSection({ shape: "bullets", items: ["支払は月末締め", "PDF で送る"] }));
    expect(v).toEqual({ shape: "bullets", items: ["支払は月末締め", "PDF で送る"] });
  });

  it("K442-UI-003 チェックリスト：「- [x] 」は済み・「- 」「- [ ] 」「無印」はまだ。書くと済みは「- [x] 」・まだは「- 」・空の行は落ちる", async () => {
    const { parseSection, serializeSection } = await codec();
    expect(parseSection("checklist", "- [x] a\n- b\n- [ ] c\nd")).toEqual({
      shape: "checklist",
      items: [
        { text: "a", done: true },
        { text: "b", done: false },
        { text: "c", done: false },
        { text: "d", done: false },
      ],
    });
    // まだの行を「- [ ] 」と書かない（完了の口は「- 」で始まる行を項目として読む）
    expect(
      serializeSection({
        shape: "checklist",
        items: [
          { text: "a", done: true },
          { text: "b", done: false },
          { text: "", done: true }, // 済みの印だけの空の行は落ちる
        ],
      }),
    ).toBe("- [x] a\n- b");
    expect(serializeSection({ shape: "checklist", items: [{ text: " ", done: true }] })).toBe("");
    // 書いて読むと同じ
    const text = "- [x] 見積を確かめる\n- 請求書を作る";
    expect(serializeSection(parseSection("checklist", text))).toBe(text);
  });

  it("K442-UI-004 表：1 行目が見出し・セルの「|」は戻る・空の行は落ち全部空なら空の文字・空の文字の列は項目と内容・セルの数がそろう", async () => {
    const { parseSection, serializeSection, DEFAULT_TABLE_COLUMNS } = await codec();
    const text = "| 項目 | 数量 |\n| a | 1 |\n| b\\|c | 2 |";
    expect(parseSection("table", text)).toEqual({
      shape: "table",
      columns: ["項目", "数量"],
      rows: [
        ["a", "1"],
        ["b|c", "2"],
      ],
    });
    // 書くと同じ形（セルの「|」は「\|」・各行は「| 」と「 |」で囲む）
    expect(
      serializeSection({
        shape: "table",
        columns: ["項目", "数量"],
        rows: [
          ["a", "1"],
          ["b|c", "2"],
        ],
      }),
    ).toBe(text);
    // 空の行は落ちる
    expect(
      serializeSection({
        shape: "table",
        columns: ["項目", "数量"],
        rows: [
          ["a", "1"],
          ["", ""],
        ],
      }),
    ).toBe("| 項目 | 数量 |\n| a | 1 |");
    // 本文の行が全部空なら、見出しだけでも空の文字
    expect(serializeSection({ shape: "table", columns: ["項目", "数量"], rows: [["", ""]] })).toBe("");
    expect(serializeSection({ shape: "table", columns: ["項目", "数量"], rows: [] })).toBe("");
    // 空の文字を読む：既定の列（項目・内容）・行は 0
    expect(DEFAULT_TABLE_COLUMNS).toEqual(["項目", "内容"]);
    expect(parseSection("table", "")).toEqual({ shape: "table", columns: ["項目", "内容"], rows: [] });
    // 3 列でも同じ。セルが足りない行は空で埋まり、多い行は落ちる
    const three = "| 項目 | 数量 | 単価 |\n| 月額 | 1 |\n| 追加 | 2 | 15,000 | 余り |";
    expect(parseSection("table", three)).toEqual({
      shape: "table",
      columns: ["項目", "数量", "単価"],
      rows: [
        ["月額", "1", ""],
        ["追加", "2", "15,000"],
      ],
    });
  });

  it("K442-UI-005 日付：YYYY-MM-DD だけが日付・ほかと空は決めていない。どの形でも空の値は空の文字", async () => {
    const { parseSection, serializeSection } = await codec();
    expect(parseSection("date", "2026-12-31")).toEqual({ shape: "date", date: "2026-12-31" });
    expect(parseSection("date", "12/31")).toEqual({ shape: "date", date: null });
    expect(parseSection("date", "")).toEqual({ shape: "date", date: null });
    expect(serializeSection({ shape: "date", date: "2026-12-31" })).toBe("2026-12-31");
    expect(serializeSection({ shape: "date", date: null })).toBe("");
    // 文章：そのまま・前後の空白だけは空
    expect(serializeSection({ shape: "text", text: "書いた\n2 行目" })).toBe("書いた\n2 行目");
    expect(serializeSection({ shape: "text", text: " \n " })).toBe("");
    expect(parseSection("text", "そのまま")).toEqual({ shape: "text", text: "そのまま" });
  });
});
