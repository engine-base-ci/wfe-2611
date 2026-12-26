-- K-1936 足したプラン（K-1935）を、運営のほかの口が受ける形にする（決める人 2026-12-26 承認・D-192.18）。新しい表・列は無い
--   ① app.ops_plan_keys_known(text[])：渡した鍵が全部、運営の会社に在る（消していない）プランの鍵か。
--      口の契約がプランの鍵を 3 つの列挙から「鍵の形」に変えた分、知らない鍵を口（listOpsWorkspaces・createOpsNotice・updateOpsNotice）が 422 で断るのに使う
--   ② app.ops_shell（20261128033000 の本体のまま）：workspaces.by_plan を 3 つの決め打ちから「在るプランの鍵ごとの数」に（free・team・business は前と同じ値）
--   ③ app.mcp_caps_impact（20261206131700 の本体のまま）：by_plan を同じく「在るプランの鍵ごとの数」に
--   ④ app.ops_plan_add_release（20261226002000 の引き金の関数）：新しいプランを出す時、元にするプランの「Claude から使う」の閉じたまとまりを写す
--      （使えるものは元にするプランと同じ・D-192.18）。写したら可否の版を 1 つ進める（開いている編集は取り合いになり、読み直してもらう）
--   どれも search_path に pg_temp。public から外し、アプリの接続（kaname_app）にだけ渡す。もう 1 度当てても壊れない

-- ① 鍵が在るか
create or replace function app.ops_plan_keys_known(p_keys text[]) returns boolean
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ops_require('any');
  return not exists (
    select 1 from unnest(coalesce(p_keys, '{}'::text[])) as k(key)
     where not exists (select 1 from plans pl
                        where pl.tenant_id = app.ops_tenant_id() and pl.deleted_at is null and pl.key = k.key));
end $$;
revoke all on function app.ops_plan_keys_known(text[]) from public;
grant execute on function app.ops_plan_keys_known(text[]) to kaname_app;

-- ② 外枠の数
create or replace function app.ops_shell() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_ops uuid;
  v_today date := (now() at time zone 'Asia/Tokyo')::date;
  v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo';
  v_prev timestamptz := (date_trunc('month', now() at time zone 'Asia/Tokyo') - interval '1 month') at time zone 'Asia/Tokyo';
  v_caps text[];
  v_inbox jsonb;
  v_invoices jsonb;
  v_ws jsonb;
  v_runs integer;
  v_runs_prev integer;
  v_pwned integer;
  v_counted uuid[];
begin
  v_ops := app.ops_require('any');
  select o.caps into v_caps from ops_members o where o.id = v_ops;

  select coalesce(array_agg(x.id), '{}'::uuid[]) into v_counted
    from tenants x
   where x.deleted_at is null and x.half_made_at is null and x.id <> app.ops_tenant_id();

  select jsonb_build_object(
           'unassigned', count(*) filter (where q.assignee_ops_member_id is null and q.state <> 'done'),
           'mine', count(*) filter (where q.assignee_ops_member_id = app.user_id() and q.state <> 'done'),
           'waiting', count(*) filter (where q.state = 'waiting'),
           'later', count(*) filter (where q.state = 'later'))
    into v_inbox
    from inquiries q
   where q.deleted_at is null and q.tenant_id = any(v_counted);

  if 'money' = any(coalesce(v_caps, '{}'::text[])) then
    select jsonb_build_object('overdue_count', count(*), 'overdue_amount', coalesce(sum(i.amount), 0)::bigint)
      into v_invoices
      from invoices i
     where i.issued_at is not null and i.deleted_at is null and i.status_id <> 'paid' and i.due_on < v_today
       and i.tenant_id = any(v_counted);
  end if;

  with f as (
    select app.workspace_facts(c.id) as j,
           (select p.key from plans p where p.id = app.tenant_plan_id(c.id)) as plan_key
      from unnest(v_counted) as c(id)
  )
  select jsonb_build_object(
           'total', count(*),
           'active', count(*) filter (where j->>'state' = 'active'),
           'stopped', count(*) filter (where j->>'state' = 'stopped'),
           'closing', count(*) filter (where j->>'state' = 'closing'),
           'attention', count(*) filter (where jsonb_array_length(j->'attention') > 0),
           'by_plan', (select coalesce(jsonb_object_agg(pl.key, (select count(*) from f f2 where f2.plan_key = pl.key)), '{}'::jsonb)
                         from plans pl where pl.tenant_id = app.ops_tenant_id() and pl.deleted_at is null))
    into v_ws
    from f;

  select count(*) filter (where r.created_at >= v_month)::integer,
         count(*) filter (where r.created_at >= v_prev and r.created_at < v_month)::integer
    into v_runs, v_runs_prev
    from action_runs r
   where r.phase is not null and r.status_id is not null and r.deleted_at is null
     and r.created_at >= v_prev and r.tenant_id = any(v_counted);

  -- 照合落ちの数（確かめていない会社の数＋確定前の 1 行・K-1110 の 1 か所の数え方）
  v_pwned := app.ops_pwned_unchecked();

  return jsonb_build_object(
    'operator', jsonb_build_object('member_id', app.user_id(), 'caps', to_jsonb(coalesce(v_caps, '{}'::text[]))),
    'inbox', v_inbox,
    'invoices', v_invoices,
    'workspaces', v_ws,
    'runs_month', jsonb_build_object(
      'count', v_runs,
      'prev_ratio', case when v_runs_prev = 0 then null else round(v_runs::numeric / v_runs_prev, 2) end),
    'pwned', jsonb_build_object('unchecked', v_pwned));
end $$;
revoke all on function app.ops_shell() from public;
grant execute on function app.ops_shell() to kaname_app;


-- ③ 閉じる影響
create or replace function app.mcp_caps_impact(p_old jsonb, p_new jsonb) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  with h as (select * from app.mcp_caps_hits(p_old, p_new))
  select jsonb_build_object(
    'changes', app.mcp_caps_changes(p_old, p_new),
    'places', (select count(*)::integer from h),
    'people', (select coalesce(sum(h.hit_people), 0)::integer from h),
    'uses', (select coalesce(sum(h.hit_uses), 0)::integer from h),
    'by_plan', (select coalesce(jsonb_object_agg(pl.key, (select count(*)::integer from h where h.hit_plan_key = pl.key)), '{}'::jsonb)
                  from plans pl where pl.tenant_id = app.ops_tenant_id() and pl.deleted_at is null),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('tenant_id', r.hit_tenant, 'name', r.hit_name, 'plan_key', r.hit_plan_key,
                                          'plan_name', r.hit_plan_name, 'groups', r.hit_groups, 'uses', r.hit_uses)
                       order by r.hit_uses desc, r.hit_name, r.hit_tenant)
        from (select * from h order by h.hit_uses desc, h.hit_name, h.hit_tenant limit 100) as r), '[]'::jsonb))
$$;
revoke all on function app.mcp_caps_impact(jsonb, jsonb) from public;

-- ④ 決めたら出す（元にするプランの閉じたまとまりを写す）
create or replace function app.ops_plan_add_release() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_key text;
  v_base text;
begin
  if new.state = 'decided' and old.state is distinct from 'decided' then
    update plans
       set deleted_at = null, limits = limits - 'pending_add'
     where id = new.plan_id and deleted_at is not null and coalesce(limits, '{}'::jsonb) ? 'pending_add'
    returning key, limits ->> 'base_key' into v_key, v_base;
    if v_key is not null and v_base is not null then
      update ops_mcp_plan_caps c
         set closed = c.closed || jsonb_build_object(v_key, c.closed -> v_base),
             version = c.version + 1, updated_at = now()
       where c.tenant_id = app.ops_tenant_id() and c.closed ? v_base;
    end if;
  end if;
  return new;
end $$;
revoke all on function app.ops_plan_add_release() from public;
