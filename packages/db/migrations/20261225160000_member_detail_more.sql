-- 20261225160000 メンバーの 1 人の画面に足す物を読む（K-1702・口 getMember が app.member_detail と同じ文の中で呼ぶ）
--   新しい表・列は作らない。関数を 1 つ足す（読むだけ・書かない・証跡を増やさない）。
--
-- app.member_detail_more(p_member) returns jsonb：{ open_all, avatar_ref, company_scope_id }。見る権限（app.admin_can('members','view')）が無い・相手が居ない（app.admin_target が null）なら null。
--   open_all   その人が担当の、完了でないチケットの数。チケットの一覧（担当＝その人・完了を除く）と同じ条件で、見える範囲（行の守り）だけを掛けない。
--              口は、行の守りの中で数えた数との差を「見えないグループにある分」として返す（題名・番号・グループの名前は返さない）。
--              ほかの人が取り込み中の下書きは一覧と同じく数えない（app.ticket_draft_ok）
--   avatar_ref 人の写真の置き場の ref。口が期限つきの url に替える（ref は答えに出さない）
--   company_scope_id 会社そのもののグループ（会社を作るときにできる、親も短い名前も無いいちばん上の 1 行・app.create_company）。画面はこの所属を「会社」の行に出す。無い会社は null
--   security definer・search_path に pg_temp・public から外して kaname_app に渡す。

create or replace function app.member_detail_more(p_member uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
begin
  if v_tenant is null or not coalesce(app.admin_can('members', 'view'), false) or app.admin_target(p_member) is null then
    return null;
  end if;
  return jsonb_build_object(
    'open_all', (select count(*)
                   from tickets t
                   join ticket_stages s on s.id = t.stage_id
                  where t.tenant_id = v_tenant and t.assignee_member_id = p_member and t.deleted_at is null
                    and s.key is distinct from 'done'
                    and app.ticket_draft_ok(t.draft_import_id, app.user_id())),
    'avatar_ref', (select m.avatar_ref from members m where m.id = p_member and m.tenant_id = v_tenant),
    'company_scope_id', (select s.id from scopes s
                          where s.tenant_id = v_tenant and s.parent_id is null and s.ticket_prefix is null and s.deleted_at is null
                          order by s.created_at, s.id limit 1));
end $$;
revoke all on function app.member_detail_more(uuid) from public;
grant execute on function app.member_detail_more(uuid) to kaname_app;
