// Kaname の印（積み石・K-1336）。前の放射の線の印を、ロゴの部品 KanameSymbol を描く形に替えた（使う所の名前と className はそのまま）。
//   大きさは呼ぶ側の className（size-5 など）が決め、色は部品の CSS が正本のトークンで塗る
import { KanameSymbol } from "@/components/k/brand";

export function KanameMark({ className }: { className?: string }) {
  return <KanameSymbol className={className} />;
}
