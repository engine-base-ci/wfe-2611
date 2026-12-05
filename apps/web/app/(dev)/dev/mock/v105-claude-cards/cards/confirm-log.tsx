"use client";
// v1.0.5 下絵 v105-claude-cards（係 cd2）：カード「作る・更新・渡すの確かめ」と「記録」の入口。
//   cd1 の mocks.tsx が ./confirm-log.mocks.ts の CONFIRM_LOG_MOCKS と、ここの ConfirmLogMockView を集める。
//   本番の部品（@/components/k の Badge・Callout と、frame の Button・SkelBar）で組み、色・字・角は Claude の CSS 変数だけ。
import { Frame } from "../frame";
import { CONFIRM_LOG_MOCKS } from "./confirm-log.mocks";
import { ConfirmCard, type ConfirmState } from "./confirm-log-confirm";
import { LogCard, type LogState } from "./confirm-log-log";

/** cd1 の mocks.tsx から呼ぶ：会話の枠（Frame）に利用者の文・Claude の返事・カードを入れる */
export function ConfirmLogMockView({ id }: { id: string }) {
  const m = CONFIRM_LOG_MOCKS.find((x) => x.id === id);
  if (!m) return <p>この状態はありません：{id}</p>;
  return (
    <Frame user={m.user} reply={m.reply} tool={m.tool} mode={m.mode} title="Kaname の記録">
      {m.card === "confirm" ? <ConfirmCard state={m.id as ConfirmState} /> : <LogCard state={m.id as LogState} />}
    </Frame>
  );
}
