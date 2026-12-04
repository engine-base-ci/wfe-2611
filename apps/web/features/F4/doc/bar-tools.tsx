// 本文の道具の帯の道具の並びと名前（下絵 DocBar と本物の帯 editor/doc-bar-live.tsx が同じ物を読む・1 か所）。
//   出来合いの編集の部品（Tiptap の UI の部品）が持つ道具を絞らずに並べる（代表 2026-11-22）。並びは Simple Editor のひな形を土台に、名前は日本語。
//   pop の付く道具は押すと開く物：メニュー（見出し・並び・表）か小さな画面（文字の色・背景の色）。画像は押せない形（ファイルを付ける仕組みが入るまで）
import type { ReactNode } from "react";
import {
  Code,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Table,
  type LucideIcon,
} from "lucide-react";

export interface BarTool {
  name: string;
  label: ReactNode;
  /** 押すと開く物：メニュー（見出し・並び・表）か小さな画面（色） */
  pop?: "menu" | "dialog";
  off?: boolean;
}
export const BAR_GROUPS: readonly (readonly BarTool[])[] = [
  [
    { name: "戻す", label: "戻す" },
    { name: "やり直す", label: "やり直す" },
  ],
  [
    { name: "見出し", label: "見出し", pop: "menu" },
    { name: "並び", label: "並び", pop: "menu" },
    { name: "引用", label: "引用" },
    { name: "コードの囲み", label: "{ }" },
  ],
  [
    { name: "太字", label: <b>B</b> },
    { name: "斜体", label: <i>I</i> },
    { name: "下線", label: <u>U</u> },
    { name: "取り消し線", label: <s>S</s> },
    { name: "行の中のコード", label: "</>" },
  ],
  [
    {
      name: "文字の色",
      label: (
        <span>
          A<span className="k-f4d-swatch" aria-hidden="true" />
        </span>
      ),
      pop: "dialog",
    },
    { name: "背景の色", label: <span className="k-f4d-bgmark">背景</span>, pop: "dialog" },
    { name: "リンク", label: "リンク" },
  ],
  [
    { name: "上付き", label: "x²" },
    { name: "下付き", label: "x₂" },
  ],
  [
    { name: "左寄せ", label: "左" },
    { name: "中央", label: "中央" },
    { name: "右寄せ", label: "右" },
    { name: "両端", label: "両端" },
  ],
  [
    { name: "表", label: "表", pop: "menu" },
    { name: "区切りの線", label: "―" },
    { name: "画像", label: "画像", off: true },
  ],
];
export const TOOL_NAMES: readonly string[] = BAR_GROUPS.flat().map((t) => t.name);

/** 行の頭の「/」の小窓で入れる部品の種類（K-1452・D-128.201） */
export type SlashKind =
  | "heading2"
  | "heading3"
  | "heading4"
  | "paragraph"
  | "bulletList"
  | "orderedList"
  | "taskList"
  | "table"
  | "blockquote"
  | "codeBlock"
  | "horizontalRule"
  | "image";
export interface SlashItem {
  kind: SlashKind;
  name: string;
  /** 名前の下の説明（打った字で絞るときは名前と説明の両方を見る） */
  hint: string;
  icon: LucideIcon;
  /** 押せない形（画像：ファイルを付ける仕組みが入るまで・D-145.9） */
  off?: boolean;
}
/** 「/」の小窓の項目の並びと名前（前の帯の名前のまま 12 個・D-128.207・answer=05455cb71c77。下絵 notion-parts.tsx の SlashMenu と同じ） */
export const SLASH_ITEMS: readonly SlashItem[] = [
  { kind: "heading2", name: "見出し 1", hint: "大きな見出し", icon: Heading1 },
  { kind: "heading3", name: "見出し 2", hint: "中くらいの見出し", icon: Heading2 },
  { kind: "heading4", name: "見出し 3", hint: "小さな見出し", icon: Heading3 },
  { kind: "paragraph", name: "本文", hint: "普通の段落に戻す", icon: Pilcrow },
  { kind: "bulletList", name: "箇条書き", hint: "点の並び", icon: List },
  { kind: "orderedList", name: "番号つき", hint: "番号の並び", icon: ListOrdered },
  { kind: "taskList", name: "チェック", hint: "確認項目・やること", icon: ListChecks },
  { kind: "table", name: "表", hint: "行と列・3 行 × 3 列", icon: Table },
  { kind: "blockquote", name: "引用", hint: "人の言葉・メール", icon: Quote },
  { kind: "codeBlock", name: "コードの囲み", hint: "等幅の囲み", icon: Code },
  { kind: "horizontalRule", name: "区切りの線", hint: "横の線", icon: Minus },
  { kind: "image", name: "画像", hint: "まだ使えません", icon: ImageIcon, off: true },
];
