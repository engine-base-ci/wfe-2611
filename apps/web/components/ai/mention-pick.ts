// AI と話す欄（composer.tsx）の @ の候補を絞る（K-1408・ブラウザなしで試せる形）。
//   比べ方は探す字のそろえの部品 1 つ（matchesSearch：全角半角・大小・空白・ハイフンの種類・長音・NFD）。空の @ は並びの頭から。数は 8 件まで
import { matchesSearch } from "@/lib/fold-for-search";

/** @ の候補の数の上限 */
const MAX_MENTIONS = 8;

/** 並び all のうち、名前が探す字 q に当たる物を並びの順に 8 件まで（q が空なら頭から 8 件） */
export function mentionCandidates<T extends { name: string }>(all: readonly T[], q: string): T[] {
  return all.filter((m) => matchesSearch([m.name], q)).slice(0, MAX_MENTIONS);
}
