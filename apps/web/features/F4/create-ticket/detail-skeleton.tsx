"use client";
// 詳細の頁を読み込んでいる間の形（K-1403 の棒・K-1482 で Notion の作法の並びにそろえた・PM の決め answer=995d11b3a16a）。
//   読み終えた詳細（K-1454）と同じ箱（上の行・題名・属性の並び・本文、広い画面は右のパネル）に棒を置き、読み終えたときに跳ねない。
//   棒の中身は NotionDetailSkeleton の 1 つだけ（棒を 2 つ持たない・写さない）。ほかの頁から移っても横並びが付くよう並べ方の CSS を読む（K-1403）
import { NotionDetailSkeleton } from "@/features/F4/doc/notion/notion-skeleton";
import "./ticket-detail.css";

export function DetailSkeleton() {
  return <NotionDetailSkeleton />;
}
