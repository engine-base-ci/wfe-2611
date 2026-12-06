// Kaname に名乗る印と、窓の印（K-1511・D-128.120・D-128.121）。字を組むのはこのファイルだけ（K1511-BRG-015）。
//   口に名乗る印 Kaname-Bridge/<版> (<OS>)：Kaname（packages/auth の deviceOf）はこれで Bridge の端末と読む。
//   窓の印 KanameBridge/<版>：画面が「アプリの中」と分かるための印。口の印と同じ綴りにすると、窓の中で入った画面のセッションまで
//   Bridge の端末と読まれて時間で切れなくなる。役目が違うので綴りを 1 つにはしない
import { version as VERSION } from "../package.json";

/** OS ごとの口に名乗る印。版が上がっても「Bridge／OS」は変わらない */
export function bridgeUaFor(platform: NodeJS.Platform): string {
  const os = platform === "darwin" ? "Macintosh; Mac OS X" : platform === "win32" ? "Windows NT 10.0" : platform;
  return `Kaname-Bridge/${VERSION} (${os})`;
}

/** この PC の口に名乗る印 */
export const BRIDGE_UA = bridgeUaFor(process.platform);

const WINDOW_MARK = `KanameBridge/${VERSION}`;
/** 窓の UA に印を 1 回だけ足す（もう付いていればそのまま） */
export function windowUa(base: string): string {
  return base.includes(WINDOW_MARK) ? base : `${base} ${WINDOW_MARK}`;
}
