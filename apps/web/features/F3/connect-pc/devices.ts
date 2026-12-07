// つないでいる PC を見続ける（K-57）。listMyDevices を 5 秒ごとに読み、画面に渡す。止めると読み続けない
import { call, type CallErr } from "@/lib/api/call";
import type { AgentBrowser } from "./pc-row-parts";

export interface Device {
  id: string;
  device_label: string | null;
  /** waiting＝記録はあるがまだ知らせが無い／live＝生きている／asleep＝最後の知らせから 75 秒より前 */
  state: "waiting" | "live" | "asleep";
  last_seen_at: string | null;
  version: string | null;
  /** その PC の Bridge の自己診断（K-360）。並びでなければ無いのと同じ（claude-code.tsx の claudeFixOf が読む） */
  health?: unknown;
  /** 自己診断の報告の時刻（K-360）。眠っている PC の古い報告に添える */
  health_at?: string | null;
  /** AI が使うブラウザ（K-364）。chrome・dedicated・off 以外・無いは、今の値が分からない（browser-row.tsx の browserOf） */
  browser?: AgentBrowser;
  /** 以下は K-1510 の一覧が足す（D-191.1）。読むのは usable.ts の関数だけ（形が違えば無いのと同じ・古い口は返さない） */
  usable?: unknown;
  verified_at?: string | null;
  protocol?: number | null;
  probe?: unknown;
  /** つないだ日（契約 BridgeDevice） */
  connected_at?: string | null;
}
export const POLL_MS = 5_000;

/** onError：入り直す・権限が無いとき（読み続けない）。onFail：ほかの失敗（読み続ける・まだ一覧が無ければ画面が「読めませんでした」を出す） */
export function pollDevices(
  onData: (d: Device[]) => void,
  onError: (r: CallErr) => void,
  every = POLL_MS,
  onFail?: (r: CallErr) => void,
): () => void {
  let alive = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = async () => {
    const r = await call("listMyDevices", { screenId: "bridge-setup" });
    if (!alive) return;
    if (r.ok) onData(r.data as unknown as Device[]);
    else if (r.kind === "unauthenticated" || r.kind === "forbidden") {
      onError(r);
      return; // 入り直す・権限が無いときは読み続けない
    } else onFail?.(r);
    timer = setTimeout(() => void look(), every);
  };
  void look();
  return () => {
    alive = false;
    if (timer) clearTimeout(timer);
  };
}
