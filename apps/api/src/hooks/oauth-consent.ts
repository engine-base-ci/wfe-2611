// K-1514 Claude を Kaname につなぐ許可の画面（K-1515）が呼ぶ口：getOAuthConsent・decideOAuthConsent（本人 self・D-191.6）。
//   中身は packages/auth/src/oauth/consent.ts（呼んだ人の文脈で DB の関数を 1 回）。DB の失敗は 503 E-PAGE-003（ログは場所と例外の種類だけ）。
//   許すときだけ本人確認の取り直しかログインから 15 分の内（D-125.139）。答えに 1 回きりのコードが入るので冪等の器に残さない
import { decideConsent, isConfirmMode, oauthUrls, readConsent, type ConfirmMode } from "@kaname/auth";
import { isUuid } from "@kaname/contracts";
import { kanameError } from "@kaname/errors";
import type { Hook, HookArgs, HookReply } from "../contract/deps.js";
import { defineHooks, type HookDeps } from "./registry.js";

/** 無い・期限切れ・決めた頼み（E-AUTH-024）：差し込む値は無いので detail・欄・details を付けない（K1514-API-009・014・031）。
 *  答えの体は 1 行で組む（口ごとの中身を `    口: {` の行で分ける契約の形の検査が、ここの体を口と読まないように・SHAPE_010） */
const gone = (): HookReply => {
  const { error, code, message, action, undo, support_code } = kanameError("E-AUTH-024").toJSON();
  return { status: 404, body: { error, code, message, action, undo, support_code } };
};
const unavailable = (): HookReply => ({ status: 503, body: kanameError("E-PAGE-003").toJSON() });
const invalid = (field: string, message = "必須"): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field, message }] },
});
/** 確かめのしかた（K-1601）：体に無ければ ask（毎回確かめる）。ask／all でない値は null（422 欄 confirm_mode） */
const confirmModeOf = (v: unknown): ConfirmMode | null => (v === undefined ? "ask" : isConfirmMode(v) ? v : null);
const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};

export function oauthConsentHooks(d: HookDeps): Record<string, Hook> {
  const urls = () => oauthUrls(d.config.baseUrl, d.config.webBaseUrl ?? d.config.baseUrl);
  return {
    getOAuthConsent: {
      contractAtEntry: true,
      before: async (a: HookArgs): Promise<HookReply> => {
        const raw = a.c.req.query("request");
        // 問い合わせ request が無い＝頼みが無い（404 E-AUTH-024）。契約は request を必須にできない（問い合わせは全部任意）ので 422 にしない（ST202）
        if (raw === undefined) return gone();
        const request = raw;
        if (!isUuid(request)) return invalid("request");
        try {
          const r = await readConsent(d.appPool, a.ctx, request);
          return r.ok ? { status: 200, body: { data: r.data } } : gone();
        } catch (e) {
          console.error(`[oauth-consent] 許可の頼みを読めなかった（${kindOf(e)}）`);
          return unavailable();
        }
      },
    },
    decideOAuthConsent: {
      contractAtEntry: true,
      noIdempotency: true,
      before: async (a: HookArgs): Promise<HookReply> => {
        const request = typeof a.input["request"] === "string" ? a.input["request"] : "";
        const decision = a.input["decision"];
        const ws = typeof a.input["workspace_id"] === "string" ? a.input["workspace_id"] : null;
        if (!isUuid(request)) return invalid("request");
        if (decision !== "allow" && decision !== "deny") return invalid("decision");
        const allow = decision === "allow";
        // 確かめのしかた（K-1601）は許すときだけ使う（断るときは使わない）。ask／all でない値は、入口の契約の形（contractAtEntry）が許す・断るのどちらでも先に 422 にする
        const mode = allow ? confirmModeOf(a.input["confirm_mode"]) : "ask";
        if (allow) {
          const badField = ws === null || !isUuid(ws) ? "workspace_id" : mode === null ? "confirm_mode" : null;
          if (badField) {
            // 契約の形は workspace_id を任意にしている（allow のときだけ要る）。頼みが無い・切れた・決めたなら先に 404（ST202）。生きた頼みなら 422 欄 workspace_id（K1514-API-012）。欄 confirm_mode は入口が先に断るので、ここは入口を通らない呼び方への備え
            try {
              if (!(await readConsent(d.appPool, a.ctx, request)).ok) return gone();
            } catch (e) {
              console.error(`[oauth-consent] 許可の頼みを読めなかった（${kindOf(e)}）`);
              return unavailable();
            }
            return badField === "workspace_id" ? invalid(badField) : invalid(badField, "ask か all");
          }
          const stale = a.requireStepUpOrFreshLogin?.();
          if (stale) return stale;
        }
        try {
          const r = await decideConsent(
            d.appPool,
            a.ctx,
            { request, allow, workspaceId: ws, confirmMode: mode ?? "ask" },
            urls(),
          );
          if (r.ok) return { status: 200, body: { data: { redirect_to: r.redirectTo } } };
          return r.error === "forbidden" ? { status: 403, body: kanameError("E-AUTH-025").toJSON() } : gone();
        } catch (e) {
          console.error(`[oauth-consent] 許可を決められなかった（${kindOf(e)}）`);
          return unavailable();
        }
      },
    },
  };
}

export const register = defineHooks({ name: "oauthConsentHooks", make: (d) => oauthConsentHooks(d), fuzz: "same" });
