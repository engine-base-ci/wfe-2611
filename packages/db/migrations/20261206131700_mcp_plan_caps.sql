-- 20261206131700 プランごとの MCP の道具の可否（v1.0.5 K-1517・契約の口 getOpsMcpPlanCaps・previewOpsMcpPlanCaps・updateOpsMcpPlanCaps・
--   D-191.7・D-191.5・answer=f2c71ff2f154・b92bf6ebcbad・ce184b1a0f0d・関門 C2）
--   ① 表 ops_mcp_plan_caps：運営の会社に 1 行。closed＝プランの鍵 → 閉じたまとまりの鍵の並び（12 の並びの順・空の並びは持たない）。
--      行が無い・鍵が無い＝全部開いている（既定は全プランで全部可）
--   ② 表 mcp_group_uses：運営の会社の行。その日（日本の暦）・その会社・その人・そのまとまりを Claude から使った回数（閉じると困る会社を数える元）
--   ③ app.mcp_group_keys()：12 のまとまりの鍵（D-191.7 の並び・TS の MCP_GROUPS と同じ＝K1517-GATE-007）
--   ④ app.mcp_plan_gate(group)：判定の 1 か所。会社の人の文脈で、今のプラン（app.tenant_plan_id・K-954）がそのまとまりを閉じていれば使えない。
--      開いていれば使った回数を 1 足す。毎回引く（覚えない）
--   ⑤ app.ops_mcp_plan_caps()・⑥ app.ops_mcp_plan_caps_impact(closed)・⑦ app.ops_mcp_plan_caps_set(closed, version, reason)：運営の関数（K-947 の型）
--   形の 2 層目・整え・違い・閉じると困る会社は下の手伝いの関数（運営の関数の中からだけ呼ぶ・誰にも渡さない）。
--   手伝いを呼ぶ手伝い（整え・影響）は security definer（呼び手の権限で動く本文から渡していない関数を呼ばない・K426-DB-005）
--   もう 1 度当てても壊れない（if not exists・create or replace・drop trigger if exists）。begin／commit は書かない。

-- ③ 12 のまとまり（並びは D-191.7：見る・作る・更新・話す・記録・渡す・実行・知識・会話・自分・設定の読み・設定の変更）
create or replace function app.mcp_group_keys() returns text[]
language sql immutable set search_path = public, app, pg_temp as $$
  select array['view', 'create', 'update', 'talk', 'record', 'handover', 'run', 'knowledge', 'conversation', 'self',
               'settings_read', 'settings_write']::text[]
$$;
revoke all on function app.mcp_group_keys() from public;
grant execute on function app.mcp_group_keys() to kaname_app;

-- ① 可否（運営の会社に 1 行）
create table if not exists ops_mcp_plan_caps (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) default app.ops_tenant_id(),
  closed jsonb not null default '{}'::jsonb,
  version integer not null default 1,
  updated_by uuid references members(id),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint ops_mcp_plan_caps_tenant_uq unique (tenant_id),
  constraint ops_mcp_plan_caps_closed_check check (jsonb_typeof(closed) = 'object')
);
insert into target_kinds (key, label) values ('ops_mcp_plan_caps', 'ops_mcp_plan_caps') on conflict do nothing;
grant select, insert, update, delete on ops_mcp_plan_caps to kaname_app;

-- ② 使った回数（運営の会社の行・日本の暦の日ごと）
create table if not exists mcp_group_uses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) default app.ops_tenant_id(),
  target_tenant_id uuid not null references tenants(id),
  member_id uuid not null references members(id),
  group_key text not null,
  used_on date not null,
  uses integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mcp_group_uses_day_uq unique (target_tenant_id, member_id, group_key, used_on),
  -- 鍵の並びは ③ と同じ 12（K1517-GATE-007 が同じ並びを見る）。制約は並びを直に書く（種の作り手 seed_generic が候補の先頭を読む）
  constraint mcp_group_uses_group_check check (group_key = any (array['view', 'create', 'update', 'talk', 'record', 'handover', 'run',
                                                                       'knowledge', 'conversation', 'self', 'settings_read',
                                                                       'settings_write']::text[])),
  constraint mcp_group_uses_uses_check check (uses >= 1)
);
create index if not exists mcp_group_uses_on_idx on mcp_group_uses (used_on, target_tenant_id);
drop trigger if exists mcp_group_uses_updated_at on mcp_group_uses;
create trigger mcp_group_uses_updated_at before update on mcp_group_uses
  for each row execute function app.set_updated_at();
insert into target_kinds (key, label) values ('mcp_group_uses', 'mcp_group_uses') on conflict do nothing;
grant select, insert, update, delete on mcp_group_uses to kaname_app;

-- 手伝い：閉じたまとまりの並びを 12 の並びの順に（無ければ []）
create or replace function app.mcp_caps_ordered(p jsonb) returns jsonb
language sql immutable set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(to_jsonb(k.g) order by k.o), '[]'::jsonb)
    from unnest(app.mcp_group_keys()) with ordinality as k(g, o)
   where jsonb_typeof(coalesce(p, '[]'::jsonb)) = 'array' and coalesce(p, '[]'::jsonb) ? k.g
$$;
revoke all on function app.mcp_caps_ordered(jsonb) from public;

-- 手伝い：形の 2 層目と整え。object・鍵は運営の会社の消していないプラン・値は 12 の鍵の並び・同じ物 2 つは無い（どれも違えば 22023）。
--   整え＝並びを 12 の順に・空の並びの鍵を落とす
create or replace function app.mcp_caps_norm(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_key text;
  v_val jsonb;
  v_out jsonb := '{}'::jsonb;
  v_arr jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception '閉じる物は object' using errcode = 'invalid_parameter_value';
  end if;
  for v_key, v_val in select e.key, e.value from jsonb_each(p) as e loop
    if not exists (select 1 from plans pl
                    where pl.tenant_id = app.ops_tenant_id() and pl.deleted_at is null and pl.key = v_key) then
      raise exception '知らないプラン' using errcode = 'invalid_parameter_value';
    end if;
    if jsonb_typeof(v_val) <> 'array' then
      raise exception 'まとまりは並び' using errcode = 'invalid_parameter_value';
    end if;
    if exists (select 1 from jsonb_array_elements(v_val) as x(v)
                where jsonb_typeof(x.v) <> 'string' or not ((x.v #>> '{}') = any(app.mcp_group_keys()))) then
      raise exception '知らないまとまり' using errcode = 'invalid_parameter_value';
    end if;
    if (select count(*) from jsonb_array_elements_text(v_val)) <>
       (select count(distinct x.v) from jsonb_array_elements_text(v_val) as x(v)) then
      raise exception '同じまとまりが 2 つ' using errcode = 'invalid_parameter_value';
    end if;
    v_arr := app.mcp_caps_ordered(v_val);
    if jsonb_array_length(v_arr) > 0 then
      v_out := v_out || jsonb_build_object(v_key, v_arr);
    end if;
  end loop;
  return v_out;
end $$;
revoke all on function app.mcp_caps_norm(jsonb) from public;

-- 手伝い：今（p_old）と新しい（p_new）の違い。プランの並び（値段の安い順）・まとまりの並びの順に { plan_key, plan_name, group, from, to }
create or replace function app.mcp_caps_changes(p_old jsonb, p_new jsonb) returns jsonb
language sql stable set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'plan_key', pl.key, 'plan_name', pl.name, 'group', k.g,
           'from', case when coalesce(p_old -> pl.key, '[]'::jsonb) ? k.g then 'closed' else 'open' end,
           'to', case when coalesce(p_new -> pl.key, '[]'::jsonb) ? k.g then 'closed' else 'open' end)
         order by coalesce(pl.price_monthly, 0), pl.key, k.o), '[]'::jsonb)
    from plans pl
   cross join unnest(app.mcp_group_keys()) with ordinality as k(g, o)
   where pl.tenant_id = app.ops_tenant_id() and pl.deleted_at is null
     and (coalesce(p_old -> pl.key, '[]'::jsonb) ? k.g) <> (coalesce(p_new -> pl.key, '[]'::jsonb) ? k.g)
$$;
revoke all on function app.mcp_caps_changes(jsonb, jsonb) from public;

-- 手伝い：新しく閉じる組（プラン × まとまり）を、そのプランの顧客の会社がこの 30 日（日本の暦）に使った会社。
--   groups＝使った閉じるまとまり（12 の並び）・uses＝その回数の和・people＝使った人の数・closing＝その会社のプランの新しく閉じたまとまり全部（鈴の payload）
create or replace function app.mcp_caps_hits(p_old jsonb, p_new jsonb)
returns table (hit_tenant uuid, hit_name text, hit_plan_key text, hit_plan_name text, hit_groups jsonb,
               hit_uses bigint, hit_people bigint, hit_closing jsonb)
language sql stable set search_path = public, app, pg_temp as $$
  with closing as (
    select pl.id as plan_id, pl.key as pkey, pl.name as pname, k.g, k.o
      from plans pl
     cross join unnest(app.mcp_group_keys()) with ordinality as k(g, o)
     where pl.tenant_id = app.ops_tenant_id() and pl.deleted_at is null
       and coalesce(p_new -> pl.key, '[]'::jsonb) ? k.g
       and not (coalesce(p_old -> pl.key, '[]'::jsonb) ? k.g)
  ), places as (
    select t.id as tid, t.name as tname, app.tenant_plan_id(t.id) as plan_id
      from tenants t
     where t.deleted_at is null and t.half_made_at is null and t.id <> app.ops_tenant_id()
       and exists (select 1 from closing)
       and exists (select 1 from mcp_group_uses u
                    where u.target_tenant_id = t.id
                      and u.used_on >= (now() at time zone 'Asia/Tokyo')::date - 29)
  ), used as (
    select p.tid, p.tname, c.pkey, c.pname, c.g, c.o, u.member_id, u.uses
      from places p
      join closing c on c.plan_id = p.plan_id
      join mcp_group_uses u on u.target_tenant_id = p.tid and u.group_key = c.g
                           and u.used_on >= (now() at time zone 'Asia/Tokyo')::date - 29
  ), per_group as (
    select x.tid, x.tname, x.pkey, x.pname, x.g, x.o, sum(x.uses) as n
      from used x
     group by x.tid, x.tname, x.pkey, x.pname, x.g, x.o
  )
  select pg.tid, pg.tname, pg.pkey, pg.pname,
         jsonb_agg(to_jsonb(pg.g) order by pg.o),
         sum(pg.n)::bigint,
         (select count(distinct u.member_id) from used u where u.tid = pg.tid)::bigint,
         (select jsonb_agg(to_jsonb(c.g) order by c.o) from closing c where c.pkey = pg.pkey)
    from per_group pg
   group by pg.tid, pg.tname, pg.pkey, pg.pname
$$;
revoke all on function app.mcp_caps_hits(jsonb, jsonb) from public;

-- 手伝い：閉じる影響 { changes, places, people, uses, by_plan, rows }。rows は回数の多い順・名前・id の順に 100 件（数は 100 で切らない）
create or replace function app.mcp_caps_impact(p_old jsonb, p_new jsonb) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  with h as (select * from app.mcp_caps_hits(p_old, p_new))
  select jsonb_build_object(
    'changes', app.mcp_caps_changes(p_old, p_new),
    'places', (select count(*)::integer from h),
    'people', (select coalesce(sum(h.hit_people), 0)::integer from h),
    'uses', (select coalesce(sum(h.hit_uses), 0)::integer from h),
    'by_plan', jsonb_build_object(
      'free', (select count(*)::integer from h where h.hit_plan_key = 'free'),
      'team', (select count(*)::integer from h where h.hit_plan_key = 'team'),
      'business', (select count(*)::integer from h where h.hit_plan_key = 'business')),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('tenant_id', r.hit_tenant, 'name', r.hit_name, 'plan_key', r.hit_plan_key,
                                          'plan_name', r.hit_plan_name, 'groups', r.hit_groups, 'uses', r.hit_uses)
                       order by r.hit_uses desc, r.hit_name, r.hit_tenant)
        from (select * from h order by h.hit_uses desc, h.hit_name, h.hit_tenant limit 100) as r), '[]'::jsonb))
$$;
revoke all on function app.mcp_caps_impact(jsonb, jsonb) from public;

-- ④ 判定の 1 か所（会社の人の文脈・MCP の口 K-1516 が道具を動かす前に同じ取引で呼ぶ）
create or replace function app.mcp_plan_gate(p_group text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_user uuid := app.user_id();
  v_plan uuid;
  v_key text;
  v_name text;
  v_closed jsonb;
begin
  if coalesce(app.role(), '') <> 'member' or v_tenant is null or v_user is null then
    raise exception 'MCP の判定は会社の人の文脈でだけ' using errcode = 'insufficient_privilege';
  end if;
  if p_group is null or not (p_group = any(app.mcp_group_keys())) then
    raise exception '知らないまとまり' using errcode = 'invalid_parameter_value';
  end if;
  v_plan := app.tenant_plan_id(v_tenant);
  select p.key, p.name into v_key, v_name from plans p where p.id = v_plan;
  if v_key is not null then
    select c.closed -> v_key into v_closed from ops_mcp_plan_caps c where c.tenant_id = app.ops_tenant_id();
    if coalesce(v_closed, '[]'::jsonb) ? p_group then
      return jsonb_build_object('allowed', false, 'plan_key', v_key, 'plan_name', v_name);
    end if;
  end if;
  insert into mcp_group_uses (tenant_id, target_tenant_id, member_id, group_key, used_on)
  values (app.ops_tenant_id(), v_tenant, v_user, p_group, (now() at time zone 'Asia/Tokyo')::date)
  on conflict (target_tenant_id, member_id, group_key, used_on) do update set uses = mcp_group_uses.uses + 1;
  return jsonb_build_object('allowed', true, 'plan_key', v_key, 'plan_name', v_name);
end $$;
revoke all on function app.mcp_plan_gate(text) from public;
grant execute on function app.mcp_plan_gate(text) to kaname_app;

-- ⑤ 読む（運営の人なら誰でも）{ plans, version, can_edit, updated_at, updated_by_name, history }（groups は口が TS の定数から足す）
create or replace function app.ops_mcp_plan_caps() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid;
  v_row ops_mcp_plan_caps%rowtype;
  v_closed jsonb := '{}'::jsonb;
  v_since date := (now() at time zone 'Asia/Tokyo')::date - 29;
begin
  v_me := app.ops_require('any');
  select * into v_row from ops_mcp_plan_caps c where c.tenant_id = app.ops_tenant_id();
  if found then
    v_closed := v_row.closed;
  end if;
  return jsonb_build_object(
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object(
               'plan_key', p.key,
               'name', p.name,
               'places', (select count(*)::integer from tenants t
                           where t.deleted_at is null and t.half_made_at is null and t.id <> app.ops_tenant_id()
                             and app.tenant_plan_id(t.id) = p.id),
               'active_places', (select count(*)::integer from tenants t
                                  where t.deleted_at is null and t.half_made_at is null and t.id <> app.ops_tenant_id()
                                    and exists (select 1 from mcp_group_uses u
                                                 where u.target_tenant_id = t.id and u.used_on >= v_since)
                                    and app.tenant_plan_id(t.id) = p.id),
               'closed', app.mcp_caps_ordered(v_closed -> p.key))
             order by coalesce(p.price_monthly, 0), p.key)
        from plans p
       where p.tenant_id = app.ops_tenant_id() and p.deleted_at is null), '[]'::jsonb),
    'version', coalesce(v_row.version, 0),
    'can_edit', exists (select 1 from ops_members o where o.id = v_me and 'distribute' = any(o.caps)),
    'updated_at', v_row.updated_at,
    'updated_by_name', (select m.display_name from members m where m.id = v_row.updated_by),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('id', h.id, 'at', h.occurred_at, 'actor_name', h.actor_name,
                                          'reason', h.reason, 'changes', h.changes)
                       order by h.occurred_at desc, h.id desc)
        from (select e.id, e.occurred_at, m.display_name as actor_name, e.payload ->> 'reason' as reason,
                     coalesce(e.payload -> 'changes', '[]'::jsonb) as changes
                from ops_audit_events e
                left join members m on m.id = e.ops_member_id
               where e.tenant_id = app.ops_tenant_id() and e.action = 'mcp.plan_caps'
               order by e.occurred_at desc, e.id desc
               limit 20) as h), '[]'::jsonb));
end $$;
revoke all on function app.ops_mcp_plan_caps() from public;
grant execute on function app.ops_mcp_plan_caps() to kaname_app;

-- ⑥ 閉じる影響を見る（配るものを持つ人・何も書かない）
create or replace function app.ops_mcp_plan_caps_impact(p_closed jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  perform app.ops_require('distribute');
  v_new := app.mcp_caps_norm(p_closed);
  select c.closed into v_old from ops_mcp_plan_caps c where c.tenant_id = app.ops_tenant_id();
  return app.mcp_caps_impact(coalesce(v_old, '{}'::jsonb), v_new);
end $$;
revoke all on function app.ops_mcp_plan_caps_impact(jsonb) from public;
grant execute on function app.ops_mcp_plan_caps_impact(jsonb) to kaname_app;

-- ⑦ 保存（配るものを持つ人が 1 人で・版で取り合いを止める・閉じたら使っていた会社の生きている管理者に鈴・運営の記録・1 取引）
--   答え：{ data: ⑤, meta: { notified_places, notified_people } } か { error: 'changed', by_name, at }
create or replace function app.ops_mcp_plan_caps_set(p_closed jsonb, p_version integer, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_ops uuid := app.ops_tenant_id();
  v_row ops_mcp_plan_caps%rowtype;
  v_found boolean;
  v_old jsonb := '{}'::jsonb;
  v_version integer := 0;
  v_new jsonb;
  v_reason text;
  v_changes jsonb;
  v_id uuid;
  v_places integer := 0;
  v_people integer := 0;
begin
  perform app.ops_require('distribute');
  perform pg_advisory_xact_lock(hashtext('ops_mcp_plan_caps'));
  select * into v_row from ops_mcp_plan_caps c where c.tenant_id = v_ops for update;
  v_found := found;
  if v_found then
    v_old := v_row.closed;
    v_version := v_row.version;
  end if;

  v_new := app.mcp_caps_norm(p_closed);
  -- 理由は前後の空白（半角・全角・タブ・改行）を落とす。中の空白は残す
  v_reason := btrim(coalesce(p_reason, ''), E' \t\r\n　');
  if v_reason = '' or char_length(v_reason) > 500 then
    raise exception '理由が要る' using errcode = 'invalid_parameter_value';
  end if;

  if v_new = v_old then
    return jsonb_build_object('data', app.ops_mcp_plan_caps(),
                              'meta', jsonb_build_object('notified_places', 0, 'notified_people', 0));
  end if;
  if p_version is null or p_version <> v_version then
    return jsonb_build_object('error', 'changed',
                              'by_name', (select m.display_name from members m where m.id = v_row.updated_by),
                              'at', v_row.updated_at);
  end if;

  v_changes := app.mcp_caps_changes(v_old, v_new);
  if v_found then
    update ops_mcp_plan_caps
       set closed = v_new, version = version + 1, updated_by = app.user_id(), updated_at = now()
     where id = v_row.id
    returning id into v_id;
  else
    insert into ops_mcp_plan_caps (tenant_id, closed, version, updated_by)
    values (v_ops, v_new, 1, app.user_id())
    on conflict (tenant_id) do nothing
    returning id into v_id;
    if v_id is null then
      return jsonb_build_object('error', 'changed', 'by_name', null, 'at', null);
    end if;
  end if;

  with h as (select * from app.mcp_caps_hits(v_old, v_new)),
  ins as (
    insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, created_by)
    select tm.tenant_id, m.id, 'inapp', 'mcp.plan_closed',
           jsonb_build_object('plan_key', h.hit_plan_key, 'groups', h.hit_closing),
           app.user_id()
      from h
      join tenant_memberships tm on tm.tenant_id = h.hit_tenant
      join members m on m.id = tm.member_id
     where tm.role = 'admin' and tm.status = 'active' and tm.deleted_at is null and m.deleted_at is null
    returning tenant_id
  )
  select count(distinct ins.tenant_id)::integer, count(*)::integer into v_places, v_people from ins;

  perform app.record_ops_audit(v_ops, 'mcp.plan_caps', 'ops_mcp_plan_caps', v_id::text, null,
                               jsonb_build_object('reason', v_reason, 'changes', v_changes, 'notified_places', v_places));

  return jsonb_build_object('data', app.ops_mcp_plan_caps(),
                            'meta', jsonb_build_object('notified_places', v_places, 'notified_people', v_people));
end $$;
revoke all on function app.ops_mcp_plan_caps_set(jsonb, integer, text) from public;
grant execute on function app.ops_mcp_plan_caps_set(jsonb, integer, text) to kaname_app;
