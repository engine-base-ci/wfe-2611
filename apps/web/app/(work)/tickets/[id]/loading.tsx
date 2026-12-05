// 頁の道（/tickets/[id]）を移る間の形（K-1403）。外枠は根の layout の ShellHost が描き、中身の所は詳細と同じ並びの棒
import { DetailSkeleton } from "@/features/F4/create-ticket/detail-skeleton";

export default function Loading() {
  return <DetailSkeleton />;
}
