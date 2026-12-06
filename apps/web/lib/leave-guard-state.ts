// 離れる前の確かめの置き場（K-1471・D-128.181）。効いている確かめ（書きかけの作る面）を 1 つだけ持つ。
//   外枠の移り（ログアウト・探す欄の候補・ワークスペースの切り替え・障害の帯）は requestLeave で包み、効いている物があれば確かめてから移る。
//   ログイン切れ・同意し直しの門・2 段階の確認の門は利用者が選んで離れるのではないので、移す前に releaseLeaveGuards で外す（聞かない）。
//   ここは components を import しない（lib の道具・window にも触らない＝node の試験でも読める）

/** 効いている確かめ（components/k/leave-guard.tsx の useLeaveGuard が置く） */
export interface LeaveHandle {
  /** 確かめてから go（［移る］で外してから go・［戻って書き続ける］なら呼ばない） */
  confirmLeave: (go: () => void) => void;
  /** 見張り（リンクの押下・戻る・beforeunload）を外す。聞かない。積んだ履歴には触らない */
  detach: () => void;
}

let active: LeaveHandle | null = null;

/** 効いている確かめを置く（外れたら null） */
export function setActiveLeave(h: LeaveHandle | null): void {
  active = h;
}

/** 今効いている確かめ（無ければ null） */
export function activeLeave(): LeaveHandle | null {
  return active;
}

/** 移る前に確かめる：効いている物が無ければすぐ go、あれば確かめの小窓 */
export function requestLeave(go: () => void): void {
  if (active) active.confirmLeave(go);
  else go();
}

/** 効いている確かめを外す（聞かない）。見張りを外すだけで、積んだ履歴には触らない
 *  （history.back() を呼ぶと、すぐ後の router.replace・location.replace と競って作る面に戻るため） */
export function releaseLeaveGuards(): void {
  const h = active;
  active = null;
  h?.detach();
}
