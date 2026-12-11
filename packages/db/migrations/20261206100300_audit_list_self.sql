-- 20261206100300 記録の範囲をメンバー・閲覧のみに広げる（K-1529・D-191.12・D-154.2 を広げる）
--   新しい表・列は作らない。読む関数 2 つ（app.audit_scope_kind・app.audit_list）を作り直す（引数・返す列・security definer・search_path・grant は前のまま）。
--   書く関数 app.record_audit・記録の表 audit_events・札 app.audit_kind・グループ app.audit_scopes は変えない（20261126002300_audit_list.sql のまま）。
--
-- ① app.audit_scope_kind()：'all'＝管理者・'groups'＝管理するグループがある人（前のまま）・
--      'self'＝会社の人（app.member_ok() が真）で依頼する側でない（app.is_guest_member() が偽）人・それ以外（運営の文脈・依頼する側・会社の外）は null
-- ② app.audit_list(...)：管理者・マネージャーは前のまま（all・groups の範囲）。どちらでもなく self の人は 42501 にせず、
--      (a) 自分が起こした行 (b) 対象がチケットで、そのチケットが今見える（app.ticket_visible）行 だけを返す。
--      消したチケット（ticket_visible が偽）の行は自分が起こした物だけ。self でもなければ前のまま 42501（口が 403）。
--      絞り（札・人・チケット・期間・続き）は範囲の中にだけ効く（範囲の外の行は絞りで指しても出ない・前のまま）

create or replace function app.audit_scope_kind() returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case
    when app.tenant_id() is null then null
    when app.is_admin(app.user_id()) then 'all'
    when exists (select 1 from app.audit_scopes()) then 'groups'
    when app.member_ok() and not app.is_guest_member() then 'self'
    else null
  end
$$;
revoke all on function app.audit_scope_kind() from public;
grant execute on function app.audit_scope_kind() to kaname_app;

create or replace function app.audit_list(
  p_kind text, p_member uuid, p_ticket uuid, p_from timestamptz, p_to timestamptz,
  p_after_at timestamptz, p_after_id uuid, p_limit int
) returns table (
  id uuid, occurred_at timestamptz, action text, kind text, actor_id uuid, actor_name text,
  target_type text, target_id text, target_label text, payload jsonb
)
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
#variable_conflict use_column
declare
  v_tenant uuid := app.tenant_id();
  v_me uuid := app.user_id();
  v_all boolean;
  v_self boolean := false;
  v_scopes uuid[] := '{}'::uuid[];
begin
  if v_tenant is null then
    raise exception '記録を読む権限がありません' using errcode = '42501';
  end if;
  v_all := app.is_admin(v_me);
  if not v_all then
    select coalesce(array_agg(s), '{}'::uuid[]) into v_scopes from app.audit_scopes() s;
    if cardinality(v_scopes) = 0 then
      v_self := app.member_ok() and not app.is_guest_member();
      if not v_self then
        raise exception '記録を読む権限がありません' using errcode = '42501';
      end if;
    end if;
  end if;
  if p_kind = 'ops' then
    return; -- 運営の記録は会社の記録に出さない（常に 0 件）
  end if;
  return query
    select e.id, e.occurred_at, e.action, app.audit_kind(e.action), e.actor_member_id, am.display_name,
           e.target_type, e.target_id,
           case e.target_type
             when 'tickets' then (select t.number from tickets t where t.tenant_id = v_tenant and t.id::text = e.target_id)
             when 'members' then (select m.display_name from members m where m.tenant_id = v_tenant and m.id::text = e.target_id)
             when 'scopes' then (select sc.name from scopes sc where sc.tenant_id = v_tenant and sc.id::text = e.target_id)
             when 'layers' then (select l.label from layers l where l.tenant_id = v_tenant and l.id::text = e.target_id)
             else null
           end,
           e.payload
      from audit_events e
      left join members am on am.id = e.actor_member_id and am.tenant_id = v_tenant
     where e.tenant_id = v_tenant
       and (p_kind is null or app.audit_kind(e.action) = p_kind)
       and (p_member is null or e.actor_member_id = p_member)
       and (p_ticket is null or (e.target_type = 'tickets' and e.target_id = p_ticket::text))
       and (p_from is null or e.occurred_at >= p_from)
       and (p_to is null or e.occurred_at < p_to)
       and (p_after_at is null or (e.occurred_at, e.id) < (p_after_at, p_after_id))
       and (
         v_all
         or (v_self and (
               e.actor_member_id = v_me
               or (e.target_type = 'tickets' and exists (
                     select 1 from tickets t
                      where t.tenant_id = v_tenant and t.id::text = e.target_id and app.ticket_visible(t.id)))))
         or (not v_self and e.target_type = 'tickets' and exists (
               select 1 from tickets t
                where t.tenant_id = v_tenant and t.id::text = e.target_id and t.scope_id = any (v_scopes)))
         or (not v_self and exists (
               select 1 from scope_memberships sm
                where sm.tenant_id = v_tenant and sm.member_id = e.actor_member_id and sm.deleted_at is null
                  and sm.scope_id = any (v_scopes)))
         or (not v_self and exists (
               select 1 from members mm
                where mm.tenant_id = v_tenant and mm.id = e.actor_member_id and mm.scope_id = any (v_scopes)))
       )
     order by e.occurred_at desc, e.id desc
     limit greatest(p_limit, 0) + 1;
end $$;
revoke all on function app.audit_list(text, uuid, uuid, timestamptz, timestamptz, timestamptz, uuid, int) from public;
grant execute on function app.audit_list(text, uuid, uuid, timestamptz, timestamptz, timestamptz, uuid, int) to kaname_app;
