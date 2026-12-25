// 選ぶ物の顔と人の丸（v1.0.4・K-1434・D-128.190）。状態・種別・優先度・マイルストーンは色のタグ（color-tag.tsx の ColorFace・K-1623・D-192.13）、
//   人は丸、役割は色の札 Chip（正本の色の段 data-f7-tone）、ほかは字だけ。字を必ず持ち、色だけで伝えない。
//   設定の画面（F9 の優先度・マイルストーンの一覧）はまだ前の見え方（SettingsLook）で描く。K-1625・K-1626 が ColorLook に替えたら消す
//   大きさ・余白は正本の部品 chip・chip-dot・avatar・avatar-sm・person-tag・person-tag-x（chip.css）。口を呼ばない
import { ArrowDown, ArrowUp, ChevronsUp, Flag, Minus } from "lucide-react";
import type { ReactNode } from "react";
import "@/features/F7/overview/tones.css";
import "./chip.css";
import type { ColorKey } from "./color-of";
import { ColorFace, type ColorLook, type ColorTagDir } from "./color-tag";
import { initialOf, personTone, roleTone, type Tone } from "./tone";

/** 色の札（淡い面＋濃い字・左に濃い色の小さな丸） */
export function Chip({ tone, children, dot = true }: { tone: Tone; children: ReactNode; dot?: boolean }) {
  return (
    <span className="k-chip" data-f7-tone={tone}>
      {dot ? <span className="k-chip-dot" aria-hidden="true" /> : null}
      <span className="k-chip-text">{children}</span>
    </span>
  );
}

/**
 * 人の丸（頭文字・人の色の塗り・白い字）。
 * inPick：選ぶ欄の一覧の行の中。頭文字を字の中身（textContent）に入れず、chip.css の ::before（data-initial）で描く。
 *   行の字が名前だけになり（K1435-UI-009・018）、見た目の丸と頭文字は同じ。ほかの所では今までどおり字で持つ
 */
export function Avatar({
  id,
  name,
  size = "md",
  inPick = false,
}: {
  id: string;
  name: string;
  size?: "sm" | "md";
  inPick?: boolean;
}) {
  const initial = initialOf(name);
  return (
    <span
      className="k-person-avatar"
      data-size={size}
      data-f7-tone={personTone(id)}
      data-initial={inPick ? initial : undefined}
      aria-hidden="true"
    >
      {inPick ? null : initial}
    </span>
  );
}

/** 設定の画面だけの前の見え方（色の段）。K-1625（優先度）・K-1626（マイルストーン）が ColorLook に替えたら消す */
export type SettingsLook =
  | { kind: "priority"; key: string; name: string; tone: Tone; dir: PriorityDir }
  | { kind: "milestone"; name: string; due?: string };

/** 選ぶ物の見え方。色を持つ物（ColorLook）は color＝colorOf(参照) が要る */
export type Look =
  | ColorLook
  /** マイルストーンの期日つき（名前の右に添える字「MM/DD」） */
  | (Extract<ColorLook, { kind: "milestone" }> & { due?: string })
  | { kind: "person"; id: string; name: string; sub?: string }
  | { kind: "role"; name: string }
  | { kind: "plain"; name: string; sub?: string }
  | SettingsLook;

export type PriorityDir = ColorTagDir;
const ARROW = { up2: ChevronsUp, up: ArrowUp, flat: Minus, down: ArrowDown } as const;

/** 色を持つ物の顔：色のタグ。マイルストーンの期日はタグの右に添える（選ぶ欄の行の中では読み上げない・K-1442） */
function Colored({ look, inPick }: { look: Extract<Look, { color: ColorKey }>; inPick: boolean }) {
  const due = "due" in look ? look.due : undefined;
  if (!due) return <ColorFace look={look} />;
  return (
    <span className="k-face">
      <ColorFace look={look} />
      <span className="k-face-sub" aria-hidden={inPick ? "true" : undefined}>
        {due}
      </span>
    </span>
  );
}

/**
 * 選ぶ物 1 つの顔（選ぶ欄の行・選んだ形・札で同じ物を使う）。
 * inPick：選ぶ欄の一覧の行の中（KSelect の Row が渡す）。マイルストーンの期日・人の添え字（「自分」）・plain の添え字（グループの接頭辞）を目に見せるだけにし、
 *   項目の読み上げの名前をマイルストーン・人・グループの名前だけにする（KOption.label＝読み上げの名前・K-1442「顔の字だけの名前」）。人の丸の頭文字は行の字に入れない（Avatar の inPick）。
 *   ほかの所（マスタの表 K-1493・選んだ形ほか）では今までどおり
 */
export function Face({ look, inPick = false }: { look: Look; inPick?: boolean }) {
  if ("color" in look) return <Colored look={look} inPick={inPick} />;
  switch (look.kind) {
    case "role":
      return <Chip tone={roleTone(look.name)}>{look.name}</Chip>;
    case "priority": {
      const Icon = ARROW[look.dir];
      return (
        <span className="k-face" data-f7-tone={look.tone}>
          <Icon className="k-face-icon" size={14} aria-hidden="true" />
          <span className="k-face-text">{look.name}</span>
        </span>
      );
    }
    case "milestone":
      // 期日を読み上げから外すのは選ぶ欄の行の中だけ（inPick）。ほかでは今までどおり読み上げる
      return (
        <span className="k-face" data-f7-tone="indigo">
          <Flag className="k-face-icon" size={14} aria-hidden="true" />
          <span className="k-face-text">{look.name}</span>
          {look.due ? (
            <span className="k-face-sub" aria-hidden={inPick ? "true" : undefined}>
              {look.due}
            </span>
          ) : null}
        </span>
      );
    case "person":
      return (
        <span className="k-face">
          <Avatar id={look.id} name={look.name} size="sm" inPick={inPick} />
          <span className="k-face-text">{look.name}</span>
          {look.sub ? (
            <span className="k-face-sub" aria-hidden={inPick ? "true" : undefined}>
              {look.sub}
            </span>
          ) : null}
        </span>
      );
    default:
      return (
        <span className="k-face">
          <span className="k-face-text">{look.name}</span>
          {look.sub ? (
            <span className="k-face-sub" aria-hidden={inPick ? "true" : undefined}>
              {look.sub}
            </span>
          ) : null}
        </span>
      );
  }
}

/** 人の札（選んだ人・外す「×」つき。地は人の色の淡い面） */
export function PersonTag({ id, name, onRemove }: { id: string; name: string; onRemove?: () => void }) {
  return (
    <span className="k-person-tag" data-f7-tone={personTone(id)}>
      <Avatar id={id} name={name} size="sm" />
      <span className="k-face-text">{name}</span>
      {onRemove ? (
        <button type="button" className="k-person-tag-x" aria-label={`${name} を外す`} onClick={onRemove}>
          <span aria-hidden="true">×</span>
        </button>
      ) : null}
    </span>
  );
}
