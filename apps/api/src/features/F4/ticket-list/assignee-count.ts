// 1 人の担当の件数（K-1702）：チケットの一覧を「担当＝その人・完了を除く」（と「期限切れ」）で絞ったときと同じ数を数える 1 つの式。
//   条件は一覧の絞り込みの表（FILTERS）と炎の式（IS_FIRE）をそのまま使う。条件を写さないので、一覧の決めが変わっても数がずれない。
//   見える範囲は行の守り（RLS）が掛けるので、security definer の関数の中では使わない（kaname_app の接続の文に入れる）。
//   段の条件は文の頭の stage_rows を読む（K-1673）ので、一覧と同じ LOOKUP_CTES を式の中に置く。
//   値の番号：$1＝その人の id・$2＝日本時間の今日（todayJst・IS_FIRE の決まり）
import { FILTERS, IS_FIRE, LOOKUP_CTES } from "./query.js";

const filterSql = (name: string, value: unknown): string => {
  const sql = FILTERS.find((f) => f.name === name)?.sql(value, () => "$1");
  if (!sql) throw new Error(`一覧の絞り込みに ${name} が無い`);
  return sql;
};

/** { tickets, overdue } の jsonb を返す式（文の中の 1 つの列に置く） */
export const ASSIGNEE_COUNT_SQL = `(
  with ${LOOKUP_CTES} cnt as (
  select jsonb_build_object('tickets', count(*), 'overdue', count(*) filter (where ${IS_FIRE})) as v
    from tickets t
   where t.tenant_id = app.tenant_id()
     and t.deleted_at is null
     and app.ticket_draft_ok(t.draft_import_id, app.user_id())
     and ${filterSql("assignee_id", null)}
     and ${filterSql("done", false)}
  ) select v from cnt
)`;
