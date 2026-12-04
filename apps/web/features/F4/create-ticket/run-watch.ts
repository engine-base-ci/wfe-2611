// K-1377 チケットの詳細の実行の見張り（いつチケットを読み直すか）の決め。純粋な関数で、画面（ticket-detail.tsx）が呼ぶ。
//   読み直すのは、今の実行が終わった（動いていない）形で、① 同じ実行を前に動いている形で見ていた（K62-UI-029・030）か、
//   ② 前に見た実行と違う実行が終わった形で初めて見えた（動いている形を一度も見ないうちに PC が終えた）とき。
//   最初に分かった形（前が無い）は読み直さない（開いた時にチケットは読んだばかり）。

/** 見張りが覚える今の実行（実行の id と状態の字。実行が無ければどちらも null） */
export interface RunSeen {
  id: string | null;
  status: string | null;
}

export function watchRun(
  prev: RunSeen | null,
  now: RunSeen,
  active: (status: string) => boolean,
): { next: RunSeen; reload: boolean } {
  const next: RunSeen = { id: now.id, status: now.status };
  if (prev === null || now.status === null || active(now.status)) return { next, reload: false };
  if (prev.id !== now.id) return { next, reload: true };
  return { next, reload: prev.status !== null && active(prev.status) };
}
