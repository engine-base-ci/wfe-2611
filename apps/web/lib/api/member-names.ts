// メンバーの名前の並び（口 listMembers の答え）を覚えている問い合わせの鍵と、メンバーが替わった後の読み直し（K-1730）。鍵の字はここ 1 か所。
//   覚えは画面の中の移動では消えない（staleTime: Infinity）ので、顔ぶれか名前を変える操作が通ったら rereadMemberNames で全部を古い印にする：
//     ・いま出ている並びはその場で読み直す
//     ・出ていない並びは印だけ（口は呼ばない）。その並びを次に使うときに 1 回読み直す
//   招いた人が後から参加した・ほかの管理者が別の PC で変えた、は、この画面からは分からない。覚えの長さに上限（MEMBER_NAMES_FRESH_MS）を付け、
//     過ぎた覚えは次に使うときに読み直す（読み直しの間と、読み直せないときは前の名前のまま）
//   listMembers を覚える問い合わせを足したら、鍵をここに置いて MEMBER_NAME_KEYS に足す（K1730-UT-003 が見る）
import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** 一覧・カレンダー・ガントの検索条件の帯、保存の小窓 */
export const LIST_MEMBER_NAMES_KEY = ["list-names", "members"] as const;
/** 届いた依頼から「チケットを作る」小窓の担当 */
export const REQUEST_MEMBER_NAMES_KEY = ["k930", "members"] as const;
/** 決定を足す小窓の「決めた人」 */
export const DECISION_MEMBER_NAMES_KEY = ["f6", "decision-members"] as const;
/** AI との会話の入力欄の @ の候補 */
export const MENTION_MEMBER_NAMES_KEY = ["mention", "members"] as const;

export const MEMBER_NAME_KEYS: readonly QueryKey[] = [
  LIST_MEMBER_NAMES_KEY,
  REQUEST_MEMBER_NAMES_KEY,
  DECISION_MEMBER_NAMES_KEY,
  MENTION_MEMBER_NAMES_KEY,
];

/** 名前の並びを新しいと見なす長さ（1 分）。useQuery の staleTime に渡す */
export const MEMBER_NAMES_FRESH_MS = 60_000;

/** メンバーを招いた・外した・止めた・戻した・名前を変えた後に呼ぶ */
export async function rereadMemberNames(qc: QueryClient): Promise<void> {
  await Promise.all(MEMBER_NAME_KEYS.map((queryKey) => qc.invalidateQueries({ queryKey })));
}
