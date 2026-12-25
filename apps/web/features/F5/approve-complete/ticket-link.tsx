"use client";
// 承認待ち・完了の小窓からチケットへ移るリンク（K-1671）：頁を丸ごと読み直さずに移る。
//   押して移る時に、そのチケットの前の答え（dropTicket）・完了の流れの前の状態・まとめて承認の選んだ印を片付ける（丸ごと読み直していた時と同じ始まりにする）。
//   別の窓で開く（⌘・中のボタン）は Link がブラウザに任せるので、片付けない
import { useQueryClient } from "@tanstack/react-query";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { clearBulk } from "@/features/F5/more/bulk/use-bulk";
import { dropTicket } from "./settle";
import { forgetComplete } from "./use-complete";

interface Props {
  /** /tickets/<id> */
  href: string;
  /** この行の承認の id（在れば、その 1 件の前の答えも捨てる） */
  approvalId?: string;
  /** 移る時に続けてすること（小窓を閉じる など） */
  onLeave?: () => void;
  className?: string;
  children: ReactNode;
}

export function TicketLink({ href, approvalId, onLeave, ...rest }: Props) {
  const qc = useQueryClient();
  // 選んだ印は、移って画面が替わった時に空にする（押した瞬間に消すと、替わるまでの間に印が外れて見える）
  const leaving = useRef(false);
  useEffect(
    () => () => {
      if (leaving.current) clearBulk();
    },
    [],
  );
  const leave = () => {
    leaving.current = true;
    const id = href.split("/").at(-1) ?? "";
    dropTicket(qc, id, ...(approvalId ? [approvalId] : []));
    forgetComplete(id);
    onLeave?.();
  };
  return <Link {...rest} href={href as Route} prefetch={false} onNavigate={leave} />;
}
