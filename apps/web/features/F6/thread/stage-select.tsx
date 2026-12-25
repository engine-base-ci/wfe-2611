"use client";
// 書く欄の「状態 ▾」（K-396）。選ぶ物は頭の状態と同じ色のタグ。色は会社の状態のマスタ（呼び手が colors で渡す・K-1623）
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/k";
import { InertButton } from "@/features/F4/create-ticket/detail-head";
import type { StageColors } from "@/features/F6/progress/use-stage-colors";
import { STAGES, StageTag, withColor, type StageView } from "@/features/F6/progress/views";
import "./thread.css";

export const STAGE_CHOICES = ["変えない", "未着手", "作業中", "保留…"] as const;
export type StageChoice = (typeof STAGE_CHOICES)[number];

const STAGE_OF: Record<Exclude<StageChoice, "変えない">, StageView> = {
  未着手: STAGES.todo,
  作業中: STAGES.doing,
  "保留…": STAGES.hold,
};

export function StageSelect({
  stage,
  locked,
  open,
  onPick,
  disabledChoices,
  busy,
  colors,
  onOpenChange,
}: {
  stage: StageChoice;
  locked?: boolean;
  open?: boolean;
  onPick?: (c: StageChoice) => void;
  /** 選べない項目（押せない形） */
  disabledChoices?: readonly StageChoice[];
  /** 送っている間（開く手を止める） */
  busy?: boolean;
  /** 段の色（鍵 → 会社の状態の色の鍵・K-1623）。無ければ灰 */
  colors?: StageColors;
  onOpenChange?: (open: boolean) => void;
}) {
  if (locked)
    return (
      <InertButton size="sm" label="状態 変えない（変えられません）">
        状態 変えない ▾
      </InertButton>
    );
  // 選ぶ物は頭の段の札と同じ色つきの札（代表の直し 2026-11-20）。「変えない」だけは字
  return (
    <Menu defaultOpen={open ?? false} {...(onOpenChange ? { onOpenChange } : {})}>
      <MenuTrigger className="k-talk-stage-btn" label={`状態 ${stage}`} disabled={busy ?? false}>
        状態 {stage === "変えない" ? <b>変えない</b> : <StageTag stage={withColor(STAGE_OF[stage], colors)} />} ▾
      </MenuTrigger>
      <MenuPopup align="start" className="k-talk-menu">
        {STAGE_CHOICES.map((c) => {
          const off = disabledChoices?.includes(c) ?? false;
          return (
            <MenuItem key={c} className="k-talk-stage-item" disabled={off} onSelect={() => onPick?.(c)}>
              {c === "変えない" ? "変えない" : <StageTag stage={withColor(STAGE_OF[c], colors)} />}
              {c === stage ? <span aria-label="選んでいる">✓</span> : null}
              {c === "保留…" && !off ? <span className="k-talk-sub">理由を書く</span> : null}
            </MenuItem>
          );
        })}
      </MenuPopup>
    </Menu>
  );
}
