// 依頼の案待ちの輪（K-899・K-1671）：ms ごとに 1 回読み、案が入れば onGot、max 回読んでも入らなければ onLate で止める。
//   画面が隠れている間は読まない（回数にも数えない）。見えたらすぐ 1 回読み（この 1 回も数えない）、そこから ms ごとに続ける。
//   読んでいる最中は重ねて読まない。読みが落ちたら「まだ」と同じに扱う
import { onVisibility, pageHidden } from "@/features/F5/room/page-visible";

export interface DraftPoll {
  /** 読み直して、案が入ったかを返す */
  read: () => Promise<boolean>;
  ms: number;
  max: number;
  onGot: () => void;
  onLate: () => void;
}

/** 輪を始める。返り値は止める関数 */
export function startDraftPoll({ read, ms, max, onGot, onLate }: DraftPoll): () => void {
  let over = false;
  let reading = false;
  let n = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unwatch: () => void = () => undefined;
  const rest = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const stop = () => {
    over = true;
    rest();
    unwatch();
  };
  const next = () => {
    timer = setTimeout(() => void look(true), ms);
  };
  const look = async (counted: boolean) => {
    timer = undefined;
    if (counted) n += 1;
    reading = true;
    const got = await read().catch(() => false);
    reading = false;
    if (over) return;
    if (got) {
      stop();
      onGot();
    } else if (n >= max) {
      stop();
      onLate();
    } else if (!pageHidden()) next(); // 隠れていれば、見えた時に続ける
  };
  unwatch = onVisibility((hidden) => {
    if (hidden) rest();
    else if (!reading && timer === undefined) void look(false);
  });
  if (!pageHidden()) next();
  return stop;
}
