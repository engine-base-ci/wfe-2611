"use client";
// v1.0.5 の下絵の索引：Claude を Kaname につなぐ許可の画面（T6）・つないだ AI の一覧と取り消し（T15）。1 つの id ＝ 1 つの状態。
//   描き分けは consent.tsx（許可の画面）・connections.tsx（つないだ AI）・sub-nav.tsx（第 2 ナビに 1 項目を足した見本）。
//   ticket は設計図で番号が決まるまで仮の K-0（canvas_field_gate.py は 11_tickets に無い持ち主を見ない）。番号が決まったら書き手が置き換える。
//   状態の並びは { id, screen, label, ticket, leaf } の順と引用符を崩さない（機械 scripts/ci/canvas_field_gate.py が読む）
import type { ReactNode } from "react";
import { LoginBlocked, LoginMain } from "@/features/F1/login/views";
import type { Theme } from "@/lib/theme";
import { MeAi, WsAi } from "./connections";
import { Consent, ConsentBad, ConsentChecking, ConsentDone } from "./consent";
import { OFF_PLAN, OFF_VIEWER, WS_KS } from "./data";

export interface MockEntry {
  id: string;
  screen: "connect-ai" | "ai-connections";
  label: string;
  ticket: string;
  leaf: string;
}

// prettier-ignore
export const MOCKS: readonly MockEntry[] = [
  { id: "c-checking", screen: "connect-ai", label: "許可：つなぐ頼みとログインを確かめている間（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-login", screen: "connect-ai", label: "許可：ログインしていない → いつものログイン（入ると許可の画面に戻る）（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-normal", screen: "connect-ai", label: "許可：普通（管理者・チームプラン・全部できる）（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-pick-ws", screen: "connect-ai", label: "許可：2 つのワークスペースに入っている（どれで使うかを選ぶ）（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-viewer", screen: "connect-ai", label: "許可：閲覧のみの役割（見る以外は灰と鍵と訳）（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-plan-off", screen: "connect-ai", label: "許可：運営がプランで閉じた物がある（灰と鍵と訳）（T6・T8）", ticket: "K-0", leaf: "T6" },
  { id: "c-again", screen: "connect-ai", label: "許可：前にも同じ AI を許している（置き換わる知らせ）（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-busy", screen: "connect-ai", label: "許可：許すを押して答えを待つ間（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-failed", screen: "connect-ai", label: "許可：許すが失敗した（もう一度押せる）（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-allowed", screen: "connect-ai", label: "許可：許した後（Claude に戻る）（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-denied", screen: "connect-ai", label: "許可：断った後（Claude に戻る・何も渡さない）（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-bad", screen: "connect-ai", label: "許可：使えない頼み（知らない AI・戻り先が違う。戻らない）（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-expired", screen: "connect-ai", label: "許可：頼みの時間が過ぎた（T6）", ticket: "K-0", leaf: "T6" },
  { id: "c-blocked", screen: "connect-ai", label: "許可：止められた人・ワークスペース（今のログインの止めと同じ）（T6）", ticket: "K-0", leaf: "T6" },
  { id: "me-list", screen: "ai-connections", label: "自分の設定 › つないだ AI：普通（2 件・仕事中の札）（T15）", ticket: "K-0", leaf: "T15" },
  { id: "me-empty", screen: "ai-connections", label: "自分の設定 › つないだ AI：まだ無い（つなぎ方）（T15）", ticket: "K-0", leaf: "T15" },
  { id: "me-loading", screen: "ai-connections", label: "自分の設定 › つないだ AI：読み込み中（T15）", ticket: "K-0", leaf: "T15" },
  { id: "me-error", screen: "ai-connections", label: "自分の設定 › つないだ AI：読めなかった（T15）", ticket: "K-0", leaf: "T15" },
  { id: "me-revoke", screen: "ai-connections", label: "自分の設定 › つないだ AI：取り消しの確かめ（仕事中は止まる注意）（T15）", ticket: "K-0", leaf: "T15" },
  { id: "me-revoked", screen: "ai-connections", label: "自分の設定 › つないだ AI：取り消した後（行が消え、知らせ）（T15）", ticket: "K-0", leaf: "T15" },
  { id: "me-revoke-failed", screen: "ai-connections", label: "自分の設定 › つないだ AI：取り消せなかった（T15）", ticket: "K-0", leaf: "T15" },
  { id: "ws-list", screen: "ai-connections", label: "ワークスペースの管理 › つないだ AI：会社の全員（管理者）（T15）", ticket: "K-0", leaf: "T15" },
  { id: "ws-filtered", screen: "ai-connections", label: "ワークスペースの管理 › つないだ AI：名前で絞った（T15）", ticket: "K-0", leaf: "T15" },
  { id: "ws-revoke", screen: "ai-connections", label: "ワークスペースの管理 › つないだ AI：ほかの人の分を取り消す確かめ（本人に知らせる）（T15）", ticket: "K-0", leaf: "T15" },
  { id: "ws-empty", screen: "ai-connections", label: "ワークスペースの管理 › つないだ AI：まだ誰もつないでいない（T15）", ticket: "K-0", leaf: "T15" },
  { id: "ws-no-access", screen: "ai-connections", label: "ワークスペースの管理 › つないだ AI：管理者でない人が道を開いた（T15）", ticket: "K-0", leaf: "T15" },
];

/** 見るときの手順（索引にだけ出す） */
export const HOW: Readonly<Record<string, string>> = {
  "c-login":
    "今のログインの画面のまま。【部品の候補】上に「Claude につなぐためにログインします」の札を出す口を LoginMain に足す（下絵では足せないので無い形）",
  "me-list": "行の「取り消す」を押すと確かめの小窓が開く",
  "ws-list": "行の「取り消す」を押すと、その人の名前つきの確かめの小窓が開く",
};

const RENDER: Readonly<Record<string, (theme: Theme) => ReactNode>> = {
  "c-checking": () => <ConsentChecking />,
  "c-login": () => <LoginMain />,
  "c-normal": () => <Consent />,
  "c-pick-ws": () => <Consent pick />,
  "c-viewer": () => <Consent ws={WS_KS} off={OFF_VIEWER} />,
  "c-plan-off": () => <Consent off={OFF_PLAN} />,
  "c-again": () => <Consent again />,
  "c-busy": () => <Consent busy />,
  "c-failed": () => <Consent failed />,
  "c-allowed": () => <ConsentDone allowed />,
  "c-denied": () => <ConsentDone allowed={false} />,
  "c-bad": () => <ConsentBad expired={false} />,
  "c-expired": () => <ConsentBad expired />,
  "c-blocked": () => <LoginBlocked msg="このアカウントは止められています。ワークスペースの管理者に聞いてください" />,
  "me-list": (t) => <MeAi theme={t} />,
  "me-empty": (t) => <MeAi theme={t} state="empty" />,
  "me-loading": (t) => <MeAi theme={t} state="loading" />,
  "me-error": (t) => <MeAi theme={t} state="error" />,
  "me-revoke": (t) => <MeAi theme={t} state="revoke" />,
  "me-revoked": (t) => <MeAi theme={t} state="revoked" />,
  "me-revoke-failed": (t) => <MeAi theme={t} state="revoke-failed" />,
  "ws-list": (t) => <WsAi theme={t} />,
  "ws-filtered": (t) => <WsAi theme={t} state="filtered" />,
  "ws-revoke": (t) => <WsAi theme={t} state="revoke" />,
  "ws-empty": (t) => <WsAi theme={t} state="empty" />,
  "ws-no-access": (t) => <WsAi theme={t} state="no-access" />,
};

export function MockView({ id, theme }: { id: string; theme: Theme }) {
  const render = RENDER[id];
  if (!render) return <p>この状態はまだありません：{id}</p>;
  return render(theme);
}
