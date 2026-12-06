// 窓に出す状態の文（K-1511・D-191.1）。「つながっています」とは言わない：使えるのは Kaname が 1 往復の確かめを ready と返した後だけ。
//   順：つなぎ先の誤り → この PC の口の失敗 → つないでいない → Kaname と話せない → 確かめが通らない → 通った（つないだ後の物だけ）→ 確かめています
import type { LoopState } from "./loop";

export type StatusKind = "wait" | "ok" | "ng";
export interface Status {
  kind: StatusKind;
  text: string;
}
export interface StatusInput {
  connected: boolean;
  connectedAt: string | null;
  loop: LoopState;
  targetError: string | null;
  portError: string | null;
  port: number;
}

export const NOT_CONNECTED = "まだつないでいません。Kaname の画面の「PC をつなぐ」から接続コードを入れてください";
export const CHECKING = "使えるか確かめています（自分の AI で 1 往復）…";
export const READY = "使えます（自分の AI で 1 往復を確かめました）";
export const portBusy = (port: number): string =>
  `この PC の口 ${port} を別のアプリが使っています。Kaname の画面からこの Bridge が見えません`;

export function statusOf(x: StatusInput): Status {
  if (x.targetError) return { kind: "ng", text: x.targetError };
  if (x.portError) return { kind: "ng", text: portBusy(x.port) };
  if (!x.connected) return { kind: "wait", text: NOT_CONNECTED };
  if (x.loop.lastError) return { kind: "ng", text: x.loop.lastError };
  const v = x.loop.verify;
  if (v?.state === "failed") return { kind: "ng", text: `確かめが通りませんでした：${v.reason ?? ""}` };
  const fresh = v?.state === "ready" && (!x.connectedAt || Date.parse(v.at) >= Date.parse(x.connectedAt));
  return fresh ? { kind: "ok", text: READY } : { kind: "wait", text: CHECKING };
}
