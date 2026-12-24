// K-1601 つなぎ（kaname_auth.oauth_grants）ごとの確かめのしかた。許可の画面で本人が選び、MCP の口（apps/api/src/mcp/server.ts）が効かせる。
//   ask＝毎回確かめる（既定・確かめのカードで本人が押す）・all＝全部許可（確かめのカードで止めない）。値の正本は migration の check と同じ 2 つ
export const CONFIRM_MODES = ["ask", "all"] as const;
export type ConfirmMode = (typeof CONFIRM_MODES)[number];
export const isConfirmMode = (v: unknown): v is ConfirmMode =>
  typeof v === "string" && (CONFIRM_MODES as readonly string[]).includes(v);
