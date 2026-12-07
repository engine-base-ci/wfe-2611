// K-1519 道具の答えの読み分け（K-1516 の toResult の形）。状態の数（structuredContent.status）と code だけで読み、字（content の text）では読み分けない。
//   全部のカード（K-1519〜K-1523）が使う共通の物

/** 道具の答え（MCP の CallToolResult のうちカードが読む所） */
export type ToolResultLike = {
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content?: unknown[];
  _meta?: Record<string, unknown>;
};

/** ok＝成功・auth＝ログインが切れた（401）・plan＝プランで閉じた・forbidden＝権限なし（403）・notfound＝無い（404）・error＝ほか */
export type Outcome = "ok" | "auth" | "plan" | "forbidden" | "notfound" | "error";

/** プランで閉じた時の code（K-1516 の gate・決め P15・P32） */
export const PLAN_CLOSED_CODE = "MCP_PLAN_CLOSED";

/** 答えを読み分ける。状態の数が先（401 は code が何でも auth）・structuredContent の無い断りは error */
export function outcomeOf(r: ToolResultLike): Outcome {
  if (r.isError !== true) return "ok";
  const sc = r.structuredContent;
  if (sc === undefined || sc === null || typeof sc !== "object") return "error";
  const status = sc["status"];
  if (status === 401) return "auth";
  if (sc["code"] === PLAN_CLOSED_CODE) return "plan";
  if (status === 403) return "forbidden";
  if (status === 404) return "notfound";
  return "error";
}
