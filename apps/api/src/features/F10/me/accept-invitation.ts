// 自分に届いた招待を、一覧から合言葉なしで受ける口（K-1916）：acceptMyInvitation（D-192.11・関門 C2）。
//   入口（op.ts）が先に確かめる：ログイン（本人だけ）・上限・道の id の形・strict の体。
//   口は今のログインの印（部品のセッションの id と利用者の id）を入口と同じ `auth.api.getSession` で引く。解けなければ 401。
//   DB の関数 app.me_accept_invitation が、確かめ済みのメールと宛先が同じ時だけ app.join_invitation を呼ぶ（所属を作り、今の端末を招かれた会社へ付け替える・1 取引）。
//   無い・自分宛てでない・取り消し・使用済みは同じ 404。期限切れは 410・E-INV-003。もう入っているは 409・E-INV-007。DB の失敗は 503・E-PAGE-003
import type pg from "pg";
import type { Auth } from "@kaname/auth";
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookArgs, HookReply } from "../../../contract/deps.js";

export interface AcceptMyInvitationDeps {
  appPool: pg.Pool;
  auth: Auth;
}

type Answer = { tenant_id: string; joined: boolean } | { error: string };

const unauthenticated: HookReply = { status: 401, body: { error: "unauthenticated", code: "UNAUTHENTICATED" } };
const NOT_FOUND: HookReply = { status: 404, body: { error: "not_found", code: "NOT_FOUND" } };
const kindOf = (e: unknown): string => {
  const x = e as { code?: unknown; name?: unknown } | null;
  return typeof x?.code === "string" ? x.code : typeof x?.name === "string" ? x.name : "Error";
};

/** DB の関数の答えを口の答えにする（知らない言葉は 404 に倒す） */
export function replyOfAccept(v: Answer): HookReply {
  if (!("error" in v)) return { status: 200, body: { data: { tenant_id: v.tenant_id, joined: true } } };
  if (v.error === "expired") return { status: 410, body: kanameError("E-INV-003").toJSON() };
  if (v.error === "already_member") return { status: 409, body: kanameError("E-INV-007").toJSON() };
  if (v.error === "no_session") return unauthenticated;
  return NOT_FOUND;
}

export function createAcceptMyInvitation(d: AcceptMyInvitationDeps) {
  return async (a: HookArgs): Promise<HookReply> => {
    try {
      const s = await d.auth.api.getSession({ headers: a.c.req.raw.headers });
      const sid = s?.session.id ?? "";
      const userId = s?.user.id ?? "";
      if (!s || sid === "" || userId === "") return unauthenticated;
      const v = await withTenant(d.appPool, a.ctx, async (cl) => {
        const r = await cl.query<{ v: Answer }>("select app.me_accept_invitation($1::uuid, $2, $3) as v", [
          a.id,
          userId,
          sid,
        ]);
        return r.rows[0]!.v;
      });
      return replyOfAccept(v);
    } catch (e) {
      console.error(`[me-accept-invitation] 招待を受けられなかった（${kindOf(e)}）`);
      return { status: 503, body: kanameError("E-PAGE-003").toJSON() };
    }
  };
}
