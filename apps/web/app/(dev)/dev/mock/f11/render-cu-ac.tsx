"use client";
// 検収を頼む（チケットの詳細の側）の下絵の描き手。描き手 B が書く。値は features/F11/review/ の部品へ渡すだけ
import type { ReactNode } from "react";
import { TicketFrame, type FrameProps } from "@/features/F11/review/frame";
import {
  CancelAskConfirm,
  RemindConfirm,
  ReviewBand,
  ReviewDialog,
  VisiblePanel,
  type AskPhase,
  type WaitKind,
} from "@/features/F11/review/views";
import type { Theme } from "@/lib/theme";

const OK_LINE = "先方の OK（山田 花子 様）";

export function renderAc(id: string, theme: Theme): ReactNode | null {
  const T = (p: Partial<Omit<FrameProps, "theme" | "ps">> & { ps?: "PS0" | "PS2" } = {}) => {
    const { ps = "PS2", ...rest } = p;
    return <TicketFrame theme={theme} ps={ps} {...rest} />;
  };
  const ask = (phase: AskPhase, ps: "PS0" | "PS2" = "PS2") => T({ ps, dialog: <ReviewDialog phase={phase} ps={ps} /> });
  const wait = (kind: WaitKind, extra: Partial<Omit<FrameProps, "theme" | "ps">> = {}) =>
    T({ band: <ReviewBand kind={kind} />, ask: "done", doneLine: OK_LINE, ...extra });
  switch (id) {
    case "ac-ticket":
      return T();
    case "ac-ask":
      return ask("input");
    case "ac-ask-bad":
      return ask("bad");
    case "ac-ask-failed":
      return ask("failed");
    case "ac-ask-noperson":
      return ask("noperson");
    case "ac-ask-loading":
      return ask("loading");
    case "ac-ask-ps0":
      return ask("input", "PS0");
    case "ac-waiting":
      return wait("waiting");
    case "ac-remind":
      return wait("waiting", { dialog: <RemindConfirm /> });
    case "ac-reminded":
      return wait("reminded");
    case "ac-cancel":
      return wait("waiting", { dialog: <CancelAskConfirm /> });
    case "ac-ok":
      return wait("ok");
    case "ac-fix":
      return wait("fix");
    case "ac-expired":
      return wait("expired");
    case "ac-visible":
      return T({ panelExtra: <VisiblePanel /> });
    case "ac-readonly":
      return T({ ask: "locked", panelExtra: <VisiblePanel canChange={false} /> });
    default:
      return null;
  }
}
