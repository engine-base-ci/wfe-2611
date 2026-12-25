// メンバーの 1 人を読む口（K-810）：getMember（GET /api/v1/members/:id）。読むだけ（メンバーの物は書き換えない）。写真のある人では、期限つきの url を作った証跡 object.sign が 1 行付く（自分の情報の口と同じ avatarOf）。
//   入口の権限（members の view・会社全体）は契約の入口（op.ts）が先に確かめる。中身は DB の関数 app.member_detail が
//   同じ権限をもう一度見て（守りは入口と関数の 2 層）、相手（同じ会社の人・消していない・外していない）を読む。取引は 1 つ・文は 1 つ。
//   答えの鍵はちょうど 6（member・groups・assigned・clone・login・recent_events）。人ごとの「できること」は返さない（D-154.10）
//   K-1702：担当と期限切れの数は、開いた人がチケットの一覧をその人で絞ったときと同じ数にする（一覧と同じ条件の式を同じ文の中で、行の守りのまま数える）。
//     見えないグループにある分があるときだけ assigned.hidden（件数だけ。どこの何かは返さない）、写真がある人だけ member.photo_url（期限つきの url）、会社そのもののグループがある会社だけ member.company_scope_id を足す
import { withTenant } from "@kaname/db/context";
import { kanameError } from "@kaname/errors";
import type { HookReply } from "../../../../contract/deps.js";
import { todayJst } from "../../../F4/create-ticket/input.js";
import { ASSIGNEE_COUNT_SQL } from "../../../F4/ticket-list/assignee-count.js";
import { avatarOf } from "../../me/member-shape.js";
import { readRefused } from "../gate.js";
import type { AdminOp } from "../op.js";
import { dataReply } from "../shape.js";

export const DETAIL_KEYS = ["member", "groups", "assigned", "clone", "login", "recent_events"] as const;

interface Detail {
  member: Record<string, unknown> & { name: string };
  assigned: Record<string, unknown>;
  [k: string]: unknown;
}
type Answer = { error: string; [k: string]: unknown } | { ok: true; detail: Detail; error?: undefined };
interface Row {
  v: Answer;
  /** 一覧に出る分の数 */
  shown: { tickets: number; overdue: number };
  /** app.member_detail_more の答え（見る権限が無い・相手が居ないときは null） */
  more: { open_all: number; avatar_ref: string | null; company_scope_id: string | null } | null;
}

const READ_SQL = `select app.member_detail($1::uuid) as v, app.member_detail_more($1::uuid) as more, ${ASSIGNEE_COUNT_SQL} as shown`;

const unavailable = (): HookReply => {
  const e = kanameError("E-PAGE-003").toJSON();
  return { status: 503, body: { error: "unavailable", code: "E-PAGE-003", message: e.message, action: e.action } };
};

const kindOf = (e: unknown): string => (e instanceof Error ? e.name : typeof e);

export const ready = true as boolean;

export const run: AdminOp = async ({ d, a }) => {
  let row: Row;
  try {
    row = await withTenant(d.appPool, a.ctx, async (c) => (await c.query<Row>(READ_SQL, [a.id, todayJst()])).rows[0]!);
  } catch (e) {
    // ログは場所と例外の種類だけ（名前・メールを出さない）
    console.error(`[members/get] メンバーを読む取引が落ちた（${kindOf(e)}）`);
    return unavailable();
  }
  const { v, shown, more } = row;
  if (typeof v.error === "string") return readRefused(v as { error: string });
  const { detail } = v as { detail: Detail };
  const hidden = more ? Math.max(0, more.open_all - shown.tickets) : 0;
  const photo =
    d.files && more?.avatar_ref
      ? await avatarOf(
          d.files.objects,
          a.ctx,
          { name: detail.member.name, call_name: null, avatar_ref: more.avatar_ref },
          d.files.baseUrl,
        )
      : null;
  return dataReply(
    200,
    {
      ...detail,
      member: {
        ...detail.member,
        ...(photo?.url ? { photo_url: photo.url } : {}),
        ...(more?.company_scope_id ? { company_scope_id: more.company_scope_id } : {}),
      },
      assigned: { ...detail.assigned, ...shown, ...(hidden > 0 ? { hidden } : {}) },
    },
    DETAIL_KEYS,
  );
};
