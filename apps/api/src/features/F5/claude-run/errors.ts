// Claude 自身がチケットの仕事をする口（K-1532）の DB の言葉 → 答え。文言はコードに書かず正本（errors.json）から引く。
//   ログに成果物・理由・進みの字を出さない（場所と例外の種類・言葉だけ）
import { kanameError } from "@kaname/errors";
import type { HookReply } from "../../../contract/deps.js";

/** DB の関数（app.claude_run_start・progress・finish）の答え */
export type RunWord = { ok: true; run_id?: string; ticket_id?: string } | { ok: false; code: string; run_id?: string };

/** 正本の文の体。明細（detail）は載せない（在るかを漏らさない・K1532-API-003） */
const fromCatalog = (code: string, status: number, extra: Record<string, unknown> = {}): HookReply => {
  const { detail: _detail, ...body } = kanameError(code).toJSON();
  void _detail;
  return { status, body: { ...body, ...extra } };
};
const invalid = (field: string): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field, message: "不正" }] },
});

/** 無い・消した・見えない・別の会社（体は正本の文だけ。欄・明細を付けない＝在るかを漏らさない） */
export const notFound = (): HookReply => fromCatalog("E-PAGE-001", 404);

/** 止める側に倒す（fail-closed・503・E-PAGE-003）。ログには場所と例外の名前だけ */
export const down = (where: string, e: unknown): HookReply => {
  console.error(`[claude-run] ${where}：止める側に倒した（${(e as Error)?.name ?? "Error"}）`);
  return fromCatalog("E-PAGE-003", 503);
};

/** 断りの言葉 → 答え。知らない言葉は止める側（503） */
export function replyOf(r: { code: string; run_id?: string }, where: string): HookReply {
  switch (r.code) {
    case "FORBIDDEN":
      return { status: 403, body: { error: "forbidden", code: "FORBIDDEN" } };
    case "NOT_FOUND":
      return notFound();
    case "RUNNING":
      return fromCatalog("E-CONF-013", 409, { run_id: r.run_id });
    case "NOT_STARTABLE":
      return fromCatalog("E-CONF-014", 409);
    case "NO_TODO":
      return fromCatalog("E-RUN-006", 409);
    case "NOT_CLAUDE":
      return fromCatalog("E-RUN-007", 409);
    case "ENDED":
      return fromCatalog("E-RUN-008", 409);
    case "TOO_MANY":
      return fromCatalog("E-RUN-009", 409);
    case "BAD_KIND":
      return invalid("kind");
    case "BAD_TEXT":
      return invalid("text");
    case "BAD_OUTCOME":
      return invalid("outcome");
    case "BAD_ARTIFACT":
      return invalid("artifact");
    case "BAD_CHECKS":
      return invalid("checks");
    case "BAD_REASON":
      return invalid("reason");
    default:
      return down(where, new Error(`word ${String(r.code)}`));
  }
}
