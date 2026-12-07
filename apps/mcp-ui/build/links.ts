// K-1519 Kaname の画面の道。元は道具の答えの _meta["kaname/web"]（K-1516 が道具の答え全部に付ける・決め P32）。
//   http(s) で始まる字だけを使い、末尾の / を外す。無い・形違い（javascript: など）は null＝「Kaname で開く」は押せない形
import type { ToolResultLike } from "./outcome";

export const WEB_META_KEY = "kaname/web";

const WEB_RX = /^https?:\/\//;

/** 道具の答えから Kaname の画面の元を取る（無い・形違いは null） */
export function webBaseOf(r: ToolResultLike | null): string | null {
  const v = r?._meta?.[WEB_META_KEY];
  if (typeof v !== "string" || !WEB_RX.test(v)) return null;
  return v.replace(/\/+$/, "");
}

/** 元と道と問いの組から道を作る。値が undefined・空の組は出さない・並びのまま・URLSearchParams で符号化 */
export function kanameUrl(
  base: string,
  path: string,
  query?: readonly (readonly [string, string | undefined])[],
): string {
  const params = new URLSearchParams();
  for (const [k, v] of query ?? []) if (v !== undefined && v !== "") params.append(k, v);
  const qs = params.toString();
  return `${base}${path}${qs ? `?${qs}` : ""}`;
}
