// MCP のチケットの本文の形（K-1600）。作る道具 create_ticket の body と、本文を書く道具 update_ticket_body の doc は、ここの 1 つの関数で直し、ここの 1 つの説明を使う。
//   決まった形は @kaname/contracts の文書の木（doc.ts・ProseMirror の JSON・validateDoc）。画面の本文の部品と作る口・本文の口が同じ木を読み書きする。
//   直すのは形が分かる物だけ：木・{ doc: 木 }・{ text: 字 }・{ doc: 字 }。
//   字は画面に貼り付けた時と同じ変換（K-1609）：Markdown らしい字（looksLikeMarkdown）は markdownToDoc の木、
//     そうでない普通の文章は 1 行＝1 段落（画面で 1 行ずつ打った時と同じ木）。変換の関数は画面と同じ 1 つ（@kaname/contracts/markdown）。
//   形が分からない値は直さない（null を返し、呼ぶ側は元のまま口に渡す＝口の 422 をそのまま返す・飲み込まない）。木の中身の確かめは口の validateDoc が持つ。
//   どの関数も新しい物を返し、渡した物を変えない。
import type { Doc } from "@kaname/contracts";
import { looksLikeMarkdown, markdownToDoc } from "@kaname/contracts/markdown";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** 普通の文章 → 段落の木（1 行＝1 段落・空の行は中身の無い段落・\r\n は \n にそろえる） */
function linesToDoc(text: string): Doc {
  const content = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) =>
      line === ""
        ? { type: "paragraph" as const }
        : { type: "paragraph" as const, content: [{ type: "text" as const, text: line }] },
    );
  return { type: "doc", content };
}

/**
 * 本文の字 → 文書の木。画面の貼り付けと同じ見分け：Markdown らしい字は markdownToDoc の木・普通の文章は 1 行＝1 段落。
 * 変換が上限（深さ・大きさ）で断った時は 1 行＝1 段落にして返す（字は落とさない。大きすぎる物は口の確かめが断る）
 */
export function textToDoc(text: string): Doc {
  if (!looksLikeMarkdown(text)) return linesToDoc(text);
  const md = markdownToDoc(text);
  return md.ok ? md.doc : linesToDoc(text);
}

/** 木か字か { text: 字 } を木にする（入れ子の { doc } は受けない） */
function leafDoc(v: unknown): Obj | null {
  if (typeof v === "string") return textToDoc(v) as unknown as Obj;
  if (!isObj(v)) return null;
  if (v["type"] === "doc") return v;
  const keys = Object.keys(v);
  return keys.length === 1 && typeof v["text"] === "string" ? (textToDoc(v["text"]) as unknown as Obj) : null;
}

/**
 * 道具が受けた本文 → 文書の木。木・{ doc: 木 }・{ text: 字 }・{ doc: 字 } を受ける。
 * { doc, text } は木だけを使う（素の文字 text は口が木から作る物）。形が分からなければ null
 */
export function bodyDocOf(v: unknown): Obj | null {
  if (isObj(v) && "doc" in v && v["type"] !== "doc") {
    const inner = v["doc"];
    const extra = Object.keys(v).some((k) => k !== "doc" && k !== "text");
    if (extra || (isObj(inner) && "doc" in inner)) return null;
    return leafDoc(inner);
  }
  return leafDoc(v);
}

/** create_ticket の入力：body を { doc: 木 } に直した新しい入力（body が無い・形が分からない時は元のまま） */
export function withCreateBody(input: Obj): Obj {
  const doc = input["body"] === undefined ? null : bodyDocOf(input["body"]);
  return doc ? { ...input, body: { doc } } : input;
}

/** update_ticket_body の入力：doc を木に直した新しい入力（doc が無い・形が分からない時は元のまま） */
export function withBodyDoc(input: Obj): Obj {
  const doc = input["doc"] === undefined ? null : bodyDocOf(input["doc"]);
  return doc ? { ...input, doc } : input;
}

/** 見本（製品のひな形の見出し：目的・完了の条件・実施事項の一部。validateDoc を通る） */
export const BODY_SAMPLE: Doc = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "目的" }] },
    { type: "paragraph", content: [{ type: "text", text: "請求書を月末までに送る" }] },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "完了の条件" }] },
    { type: "paragraph", content: [{ type: "text", text: "先方が受け取ったと返事をくれた" }] },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "実施事項" }] },
    {
      type: "taskList",
      content: [
        {
          type: "taskItem",
          attrs: { checked: false },
          content: [{ type: "paragraph", content: [{ type: "text", text: "金額を確かめる" }] }],
        },
      ],
    },
  ],
};

/** 本文の形の説明（create_ticket の body・update_ticket_body の doc と、両方の道具の説明が同じ字を使う） */
export const BODY_HELP =
  '本文の形：文書の木（ProseMirror の JSON）{"type":"doc","content":[節…]}。' +
  "節は paragraph（段落）・heading（見出し・attrs.level は 2・3・4）・bulletList／orderedList（中は listItem → paragraph）・" +
  "taskList（中は taskItem・attrs.checked → paragraph）・blockquote・codeBlock・horizontalRule。" +
  '字は {"type":"text","text":"…"}（空の字は置けない・空の段落は {"type":"paragraph"}）。' +
  '木そのもの・{"doc": 木} のどちらで送ってもよい。普通の文章や Markdown は {"text":"…"} で渡してよい：' +
  "Markdown（# 見出し・- 箇条書き・- [ ] チェック・1. 番号つき・表・**太字** など）は Kaname の画面に貼り付けた時と同じ変換で木に直し、" +
  "Markdown の記号が無い文章は 1 行を 1 段落の木に直して保存する" +
  "（素の文字は口が木から作るので、木と一緒に text を送っても使わない）。" +
  `見本：${JSON.stringify(BODY_SAMPLE)}`;
