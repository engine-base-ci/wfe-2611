"use client";
// 分身の部屋の「ようす」からアプリの中へ移るリンク（K-1671）：頁を丸ごと読み直さずに移る。
//   部屋の読みは自分では読み直さない（staleTime Infinity）ので、移る時に古い印を付け、戻った時に新しく読む（丸ごと読み直していた時と同じ）。
//   チケットへ移る時は、そのチケットの前の答えも捨てる
import { useQueryClient } from "@tanstack/react-query";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ROOM_KEY, dropTicket } from "@/features/F5/approve-complete/settle";

interface Props {
  href: string;
  className?: string;
  children: ReactNode;
}

export function RoomLink({ href, ...rest }: Props) {
  const qc = useQueryClient();
  const leave = () => {
    void qc.invalidateQueries({ queryKey: ROOM_KEY, refetchType: "none" });
    const ticket = /^\/tickets\/([^/?#]+)$/.exec(href)?.[1];
    if (ticket) dropTicket(qc, ticket);
  };
  return <Link {...rest} href={href as Route} prefetch={false} onNavigate={leave} />;
}
