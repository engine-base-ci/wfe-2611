// 画面（別の出どころ）から口を呼ぶときの許可（CORS）。本体（app.ts）と、関数の入口の先答え（vercel.ts・K-1670）が同じ 1 つを使う
import type { MiddlewareHandler } from "hono";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { CHALLENGE_HEADER } from "./auth/passkey-challenge.js";
import { INVITATION_HEADER } from "@kaname/auth";

/** 契約の口・認証の口の許可。origin は "," 区切りで複数書ける（本番・staging・プレビュー） */
export function corsOf(origin: string): MiddlewareHandler {
  return cors({
    // 画面の出どころは 1 つとは限らない（本番・staging・プレビュー）。WEB_BASE_URL は "," 区切りで複数書ける
    origin: origin
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    allowHeaders: [
      "authorization",
      "content-type",
      "idempotency-key",
      "x-screen-id",
      "x-tenant-id",
      "x-signup-token",
      CHALLENGE_HEADER,
      INVITATION_HEADER,
    ], // x-signup-token：登録の申し込みの印（K-51）。x-passkey-challenge：パスキーのチャレンジ（K-304）。x-kaname-invitation：招待の印（K-852）
    exposeHeaders: ["set-auth-token", "content-disposition"], // 成果物を落とすときのファイル名（D-106.7）
    credentials: true,
    maxAge: 600,
  });
}

/** 許可の問い合わせ（/api/* への OPTIONS）だけに答える小さな口（K-1670）。答えは本体の口と同じ（許可の設定も、貯めさせない頭も）。
 *  中身も DB も見ないので、API の組み立て（起動の確かめ）を待たずに答えられる。OPTIONS でない・/api/* でない・出どころの設定が無いときは null */
export function preflightOf(origins: readonly string[]): (req: Request) => Promise<Response> | null {
  if (origins.length === 0) return () => null;
  const app = new Hono();
  app.use("/api/*", async (c, next) => {
    await next();
    c.res.headers.set("Cache-Control", "private, no-store");
  });
  app.use("/api/*", corsOf(origins.join(",")));
  return (req) =>
    req.method === "OPTIONS" && new URL(req.url).pathname.startsWith("/api/") ? Promise.resolve(app.fetch(req)) : null;
}
