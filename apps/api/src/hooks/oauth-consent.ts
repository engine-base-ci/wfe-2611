// K-1514 Claude を Kaname につなぐ許可の画面（K-1515）が呼ぶ口：getOAuthConsent・decideOAuthConsent（本人 self・D-191.6）。
//   中身は packages/auth/src/oauth/consent.ts（呼んだ人の文脈で DB の関数を 1 回）。DB の失敗は 503 E-PAGE-003（ログは場所と例外の種類だけ）。
//   許すときだけ本人確認の取り直しかログインから 15 分の内（D-125.139）。答えに 1 回きりのコードが入るので冪等の器に残さない
import { decideConsent, oauthUrls, readConsent } from "@kaname/auth";
import { kanameError } from "@kaname/errors";
import type { Hook, HookArgs, HookReply } from "../contract/deps.js";
import { defineHooks, type HookDeps } from "./registry.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 無い・期限切れ・決めた頼み（E-AUTH-024）：差し込む値は無いので detail・欄・details を付けない（K1514-API-009・014・031） */
const gone = (): HookReply => {
  const e = kanameError("E-AUTH-024").toJSON();
  return {
    status: 404,
    body: {
      error: e.error,
      code: e.code,
      message: e.message,
      action: e.action,
      undo: e.undo,
      support_code: e.support_code,
    },
  };
};
const unavailable = (): HookReply => ({ status: 503, body: kanameError("E-PAGE-003").toJSON() });
const invalid = (field: string): HookReply => ({
  status: 422,
  body: { error: "validation_failed", code: "VALIDATION_ERROR", details: [{ field, message: "必須" }] },
});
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
        if (!UUID.test(request)) return invalid("request");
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
        if (!UUID.test(request)) return invalid("request");
        if (decision !== "allow" && decision !== "deny") return invalid("decision");
        const allow = decision === "allow";
        if (allow) {
          if (ws === null || !UUID.test(ws)) {
            // 契約の形は workspace_id を任意にしている（allow のときだけ要る）。頼みが無い・切れた・決めたなら先に 404（ST202）。生きた頼みなら 422 欄 workspace_id（K1514-API-012）
            try {
              if (!(await readConsent(d.appPool, a.ctx, request)).ok) return gone();
            } catch (e) {
              console.error(`[oauth-consent] 許可の頼みを読めなかった（${kindOf(e)}）`);
              return unavailable();
            }
            return invalid("workspace_id");
          }
          const stale = a.requireStepUpOrFreshLogin?.();
          if (stale) return stale;
        }
        try {
          const r = await decideConsent(d.appPool, a.ctx, { request, allow, workspaceId: ws }, urls());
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
