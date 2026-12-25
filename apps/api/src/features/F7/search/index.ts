// 探す（⌘K の探す欄・K-468）の口 search（GET /api/v1/search）。読むだけ。
//   上限（1 分 120 回）・認証・同意し直しの止め・社内の外枠だけ（取引先・預かりの許可なしの運営は 403）は契約の入口（op.ts）が先に確かめる。口は役で分けない。
//   種類ごとの探し方（kinds.ts の SEARCHERS）を、1 つの取引（withTenant・行の守りの上）の中で 種類の順に呼ぶ。答えは { data } だけ（総数・続きなし・P10）。
//   どれか 1 つの種類が落ちたら全体を 503・E-PAGE-003（部分の答えを出さない）。ログに出すのは場所と種類の名前だけ（題名・探す言葉・字を出さない）
//   K-1614（D-193.4・D-098.7）：種類にチケットが在る時だけ、検索語のベクトルを境界（embed-port.ts）から受け取る。待つのは取引の外
//   （待つ間に DB の接続を握らない・G-16）。受け取れ、形が合い、使用中のモデルの時だけベクトルも使う。答えの meta.mode は
//   hybrid（言葉とベクトルの両方で探した）か lexical（言葉だけで探した）。受け取れない時もエラーにしない。探す言葉が空の答えは { data: [] } のまま
import type pg from "pg";
import { withTenant } from "@kaname/db/context";
import { KanameError, kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";
import { EMBED_WAIT_MS, embedWithin, type EmbedQuery, type QueryEmbedding } from "./embed-port.js";
import { SEARCHERS, type Kind, type SearchHit } from "./kinds.js";
import { parseSearchQuery } from "./query.js";
import { activeVector } from "./vector.js";

/** 答えの meta.mode（契約の値） */
export type SearchMode = "hybrid" | "lexical";
export interface SearchOptions {
  /** 検索語のベクトルを作る境界。無ければいつも言葉の一致だけ */
  embedQuery?: EmbedQuery | undefined;
  /** 境界を待つ長さ（試験だけが替える。既定は EMBED_WAIT_MS） */
  embedWaitMs?: number | undefined;
}

function invalid(
  code: "VALIDATION_ERROR" | "E-SRC-001" | "E-SRC-002",
  details: { field: string; message: string }[],
): HookReply {
  if (code === "VALIDATION_ERROR") return { status: 422, body: { error: "validation_failed", code, details } };
  const e = new KanameError(code);
  const field = details[0]?.field ?? "body";
  return {
    status: e.status,
    body: { ...e.toJSON(), field, details: details.map((d) => ({ field: d.field, message: e.entry.message })) },
  };
}

/** 検索語のベクトルを受け取る（種類にチケットが在り、会社と人が決まっている時だけ）。受け取れなければ null */
function askEmbedding(a: HookArgs, kinds: readonly Kind[], o: SearchOptions): Promise<QueryEmbedding | null> {
  const { tenantId, userId } = a.ctx;
  const text = (a.c.req.query()["q"] ?? "").trim();
  if (!kinds.includes("ticket") || !tenantId || !userId || text === "") return Promise.resolve(null);
  return embedWithin(o.embedQuery, { text, tenantId, memberId: userId }, o.embedWaitMs ?? EMBED_WAIT_MS);
}

export function createSearch(appPool: pg.Pool, o: SearchOptions = {}): (a: HookArgs) => Promise<HookReply> {
  return async (a) => {
    const parsed = parseSearchQuery(a.c.req.query());
    if (!parsed.ok) return invalid(parsed.code, parsed.details);
    const { kinds, input } = parsed.value;
    if (!input) return { status: 200, body: { data: [] } };
    const embedding = await askEmbedding(a, kinds, o);
    let current: Kind | "接続" = "接続";
    try {
      const found = await withTenant(appPool, a.ctx, async (cl) => {
        const vector = await activeVector(cl, embedding);
        const mode: SearchMode = vector ? "hybrid" : "lexical";
        const out: SearchHit[] = [];
        for (const kind of kinds) {
          current = kind;
          out.push(...(await SEARCHERS[kind](cl, { ...input, vector })));
        }
        return { data: out, mode };
      });
      return { status: 200, body: { data: found.data, meta: { mode: found.mode } } };
    } catch {
      console.error("[search] 探せなかった", current);
      return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
    }
  };
}
