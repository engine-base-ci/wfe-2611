// 本文の道具の並びと名前（1 か所）。
//   BAR_GROUPS：前の段の下絵の固定の帯 DocBar（views.tsx）だけが読む並び。本物の部品は読まない（固定の帯は K-1451・D-128.201 で外した）。
//   BUBBLE_GROUPS：本物の浮く帯（editor/doc-bar-live.tsx・字を選んだときに浮く『選んだ字の道具』）の字の道具の並び（K-1451・D-128.207：今の道具を全部残す 13 個）。
//     表の中にカーソルが在るときだけ、最後に TABLE_GROUP（『表』）を足す。印は下絵の部品（notion-parts.tsx の BubbleBar・lucide の印・文字の色は「A」）と同じ。
//   部品の道具（見出し・並び・引用・コードの囲み・区切りの線・表を入れる・画像）は行の頭の「/」の小窓（K-1452）。
//   pop の付く道具は押すと開く物：メニュー（寄せ・表）か小さな画面（文字の色・背景の色）。画像は押せない形（ファイルを付ける仕組みが入るまで）
import type { ReactNode } from "react";
import {
  Bold,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  Strikethrough,
  Subscript,
  Superscript,
  Table,
  TextAlignStart,
  Underline,
  Undo2,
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

/** 浮く帯の印の大きさ（下絵 BubbleBar と同じ） */
const ICON = 15;
const icon = (I: typeof Bold): ReactNode => <I size={ICON} aria-hidden="true" />;

/** 浮く帯の字の道具（表の外）：［字の飾り・リンク］［文字の色・背景の色］［上付き・下付き・寄せ］［戻す・やり直す］ */
export const BUBBLE_GROUPS: readonly (readonly BarTool[])[] = [
  [
    { name: "太字", label: icon(Bold) },
    { name: "斜体", label: icon(Italic) },
    { name: "下線", label: icon(Underline) },
    { name: "取り消し線", label: icon(Strikethrough) },
    { name: "行の中のコード", label: icon(Code) },
    { name: "リンク", label: icon(LinkIcon) },
  ],
  [
    {
      name: "文字の色",
      label: (
        <span className="k-bubble-a" aria-hidden="true">
          A
        </span>
      ),
      pop: "dialog",
    },
    { name: "背景の色", label: icon(Highlighter), pop: "dialog" },
  ],
  [
    { name: "上付き", label: icon(Superscript) },
    { name: "下付き", label: icon(Subscript) },
    { name: "寄せ", label: icon(TextAlignStart), pop: "menu" },
  ],
  [
    { name: "戻す", label: icon(Undo2) },
    { name: "やり直す", label: icon(Redo2) },
  ],
];
/** 表の中にカーソルが在るときだけ浮く帯の最後に足す組 */
export const TABLE_GROUP: readonly BarTool[] = [{ name: "表", label: icon(Table), pop: "menu" }];

/** 『寄せ』のメニューの項目（名前と寄せ方） */
export const ALIGN_ITEMS = [
  { name: "左寄せ", align: "left" },
  { name: "中央", align: "center" },
  { name: "右寄せ", align: "right" },
  { name: "両端", align: "justify" },
] as const;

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
