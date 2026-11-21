// K-567「本文の道具の部品（核）」のうち、画面を使わない道具の単体試験：編集の部品の木 ⇔ 文書の木（K-561 の Doc）の変換・貼り付け HTML の掃除・リンクの許し方。
//   行 ID は 11_tickets/K-567.md の行の表（K567-UN-001〜005）。テストはチケットを作る人が書き、実装する人は変えない（D-128.125）。
//   実装はまだ無いので、読み込みは試験の中（動的 import）で行う（まだ無い道具を import の時点で読んで準備を落とさない）。
//   掃除（sanitize-html）は DOMParser を使う。ここは字の並びの変換だけを見る（実ブラウザでの貼り付けは k567-doc-editor.spec.ts の K567-UI-010・011）
import { describe, expect, it } from "vitest";

const CONVERT = "../features/F4/doc/editor/convert";
const SANITIZE = "../features/F4/doc/editor/sanitize-html";
const LINK = "../features/F4/doc/editor/link-policy";
const CONTRACTS = "@kaname/contracts";

type Json = Record<string, unknown>;
type Convert = { fromEditorJson: (j: unknown) => Json; toEditorContent: (d: Json) => Json };
type Contracts = { validateDoc: (d: unknown) => { ok: boolean }; docToText: (d: Json) => string };
const convert = async (): Promise<Convert> => (await import(/* @vite-ignore */ CONVERT)) as Convert;
const contracts = async (): Promise<Contracts> => (await import(/* @vite-ignore */ CONTRACTS)) as Contracts;

const p = (text: string, marks?: Json[]): Json => ({ type: "paragraph", content: [{ type: "text", text, ...(marks ? { marks } : {}) }] });
/** 表・色・画像・チェック・引用・コード・リンク・薄い字を全部含む、K-561 の形の文書 */
const FULL = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "目的" }] },
    { type: "heading", attrs: { level: 3, ghost: true }, content: [{ type: "text", text: "薄い見出し" }] },
    p("支払期日は 12/15", [{ type: "bold" }, { type: "color", attrs: { color: "red" } }]),
    { type: "paragraph", attrs: { ghost: true }, content: [{ type: "text", text: "薄い説明" }] },
    { type: "bulletList", content: [{ type: "listItem", content: [p("明細を集める")] }] },
    { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p("送った")] }, { type: "taskItem", attrs: { checked: false }, content: [p("控える")] }] },
    {
      type: "table",
      content: [
        { type: "tableRow", content: [{ type: "tableHeader", content: [p("項目")] }, { type: "tableHeader", content: [p("数量")] }] },
        { type: "tableRow", content: [{ type: "tableCell", content: [p("保守")] }, { type: "tableCell", content: [p("1")] }] },
      ],
    },
    { type: "blockquote", content: [p("先月と同じ書式で")] },
    { type: "codeBlock", content: [{ type: "text", text: "a = 1\nb = 2" }] },
    { type: "paragraph", content: [{ type: "text", text: "資料", marks: [{ type: "link", attrs: { href: "https://example.com/a" } }] }, { type: "hardBreak" }, { type: "text", text: "次の行" }] },
    { type: "image", attrs: { caption: "先月の請求書の見本.png", attachment_id: null } },
  ],
};

describe("編集の部品の木 ⇔ 文書の木（K-567）", () => {
  it("K567-UN-001 編集の部品が出す余りの鍵（表のセルの colspan・コードの language・リンクの target と rel と class・null の ghost）は落とされ、validateDoc を通る", async () => {
    const { fromEditorJson } = await convert();
    const { validateDoc } = await contracts();
    const raw = {
      type: "doc",
      content: [
        { type: "paragraph", attrs: { ghost: null } },
        {
          type: "table",
          content: [{ type: "tableRow", content: [{ type: "tableHeader", attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [{ type: "paragraph" }] }] }],
        },
        { type: "codeBlock", attrs: { language: null }, content: [{ type: "text", text: "x" }] },
        {
          type: "paragraph",
          content: [{ type: "text", text: "a", marks: [{ type: "link", attrs: { href: "https://example.com", target: "_blank", rel: "noopener", class: null } }] }],
        },
      ],
    };
    const doc = fromEditorJson(raw);
    expect(JSON.stringify(doc)).not.toMatch(/colspan|rowspan|colwidth|language|target|rel|class|"ghost":null/);
    expect(validateDoc(doc).ok).toBe(true);
  });

  it("K567-UN-002 空の段落だけ（編集の部品が空の本文に持つ形）は content が空の文書になり、素の文字は空", async () => {
    const { fromEditorJson } = await convert();
    const { docToText } = await contracts();
    const doc = fromEditorJson({ type: "doc", content: [{ type: "paragraph" }] });
    expect(doc).toEqual({ type: "doc", content: [] });
    expect(docToText(doc)).toBe("");
    expect(fromEditorJson({ type: "doc" })).toEqual({ type: "doc", content: [] });
  });

  it("K567-UN-003 文書の木 → 編集の部品の木 → 文書の木で、表・色・画像・チェック・引用・コード・リンク・薄い字を含む文書がそのまま戻り、素の文字も同じ", async () => {
    const { fromEditorJson, toEditorContent } = await convert();
    const { validateDoc, docToText } = await contracts();
    const back = fromEditorJson(toEditorContent(FULL as Json));
    expect(back).toEqual(FULL);
    expect(validateDoc(back).ok).toBe(true);
    expect(docToText(back)).toBe(docToText(FULL as Json));
  });

  it("K567-UN-004 貼り付け HTML の掃除：script・style・iframe・object・embed・form は中身ごと消え、on* の属性・style の属性・javascript:／data:／vbscript: のリンクは落ち、見出し・段落・箇条書き・太字・表・普通のリンクは残る", async () => {
    const { sanitizePastedHtml } = (await import(/* @vite-ignore */ SANITIZE)) as { sanitizePastedHtml: (h: string) => string };
    const dirty =
      '<h2 onclick="x()">見出し</h2><script>window.__pwned=1</script><style>p{display:none}</style>' +
      '<iframe src="https://evil.example"></iframe><object data="a"></object><embed src="b"><form action="c"><input></form>' +
      '<p style="color:red"><strong>太字</strong> <a href="javascript:alert(1)">悪いリンク</a> <a href=" JaVaScRiPt:alert(2)">空白つき</a> ' +
      '<a href="data:text/html,x">データ</a> <a href="vbscript:x">vb</a> <a href="https://example.com/ok" onmouseover="y()">良いリンク</a></p>' +
      '<img src="x" onerror="window.__pwned=2"><ul><li>項目</li></ul><table><tr><td>セル</td></tr></table>';
    const out = sanitizePastedHtml(dirty);
    expect(out).not.toMatch(/<script|<style|<iframe|<object|<embed|<form|<input|onclick|onerror|onmouseover|style=|javascript:|vbscript:|data:text|__pwned/i);
    for (const keep of ["見出し", "<strong>太字</strong>", "悪いリンク", "空白つき", "データ", "https://example.com/ok", "<li>項目</li>", "<td>セル</td>"]) expect(out).toContain(keep);
  });

  it("K567-UN-005 リンクの許し方：http・https・mailto だけ。大文字・前後の空白は許す。javascript:・data:・vbscript:・空白や制御文字を挟んだ javascript:・//で始まる物・相対・空・NUL・2049 字以上は許さない", async () => {
    const { isAllowedHref } = (await import(/* @vite-ignore */ LINK)) as { isAllowedHref: (h: string) => boolean };
    for (const ok of ["https://example.com", "http://example.com/a?b=1#c", "mailto:a@example.com", "HTTPS://EXAMPLE.COM", "  https://example.com  "]) expect(isAllowedHref(ok), ok).toBe(true);
    const long = "https://example.com/" + "a".repeat(2048);
    const bad = [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "java\tscript:alert(1)",
      "java\nscript:alert(1)",
      "\u0000javascript:alert(1)",
      " javascript:alert(1)",
      "data:text/html,x",
      "vbscript:x",
      "//evil.example",
      "/relative/path",
      "example.com",
      "",
      "https://example.com/\u0000",
      long,
    ];
    for (const b of bad) expect(isAllowedHref(b), JSON.stringify(b)).toBe(false);
  });
});
