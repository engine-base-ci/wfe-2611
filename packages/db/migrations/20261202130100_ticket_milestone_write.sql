-- 20261202130100 節目を書く関数（K-1491・D-128.210・関門 C2）。表 ticket_milestones・列 tickets.milestone_id・引き金は K-1490（20261202130000）
--   振り直し app.ticket_milestone_renumber と、書く関数 4 本 app.ticket_milestone_create / update / delete / reorder
--   どれも 権限（ticket_milestones の edit）→ 会社ごとの錠 → 形・状態の確かめ → 書く → 証跡（同じ取引）。断りは例外にせず { "error": "<言葉>" }（何も書かない）
--   錠 pg_advisory_xact_lock(hashtextextended('ticket_milestones:' || 会社, 0))：名前の重なり・200 の上限・並びの確かめ・移す先の確かめは全部この後に読む
--   消すの移し・外しの更新の行は関数で書かない（K-1490 の取引の終わりの引き金 tickets_change_milestone が消していないチケットに 1 枚 1 行残す）。受け箱の知らせは出さない

create or replace function app.ticket_milestone_renumber(p_tenant uuid) returns void
language sql security definer set search_path = public, app, pg_temp as $$
  update ticket_milestones m set position = r.n * 10
  from (select id, row_number() over (order by position, id) as n from ticket_milestones where tenant_id = p_tenant and deleted_at is null) r
  where r.id = m.id and m.position is distinct from r.n * 10
$$;

-- 答えの 1 つ（鍵 6・K-1490 の TicketMilestoneSetting と同じ）。ticket_count は消していないチケットの数（edit を持つ人だけが呼ぶ）
create or replace function app.ticket_milestone_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('id', m.id, 'name', m.name, 'due_on', to_char(m.due_on, 'YYYY-MM-DD'), 'description', m.description,
    'position', m.position,
    'ticket_count', (select count(*)::int from tickets t where t.milestone_id = m.id and t.deleted_at is null))
  from ticket_milestones m where m.id = p_id
$$;

-- 名前の確かめ：前後の空白（半角・全角・タブ・改行）を落とし 1〜40 字。外れ（字でない・空・長い）は null（NUL は jsonb・text に入らず入口が 422）
create or replace function app.ticket_milestone_clean_name(p jsonb) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case when jsonb_typeof(p) = 'string'
              and char_length(btrim(p #>> '{}', E' \t\r\n\f\v　')) between 1 and 40
         then btrim(p #>> '{}', E' \t\r\n\f\v　') end
$$;

-- 説明の確かめ：null か字。前後の空白を落として空なら null。500 字を超える・字でないは外れ（ok = false）
create or replace function app.ticket_milestone_clean_description(p jsonb, out ok boolean, out val text)
language sql immutable set search_path = public, app, pg_temp as $$
  select case when p is null or jsonb_typeof(p) = 'null' then true
              when jsonb_typeof(p) = 'string' then char_length(p #>> '{}') <= 500
              else false end,
         case when jsonb_typeof(p) = 'string' then nullif(btrim(p #>> '{}', E' \t\r\n\f\v　'), '') end
$$;

-- 期日の確かめ：YYYY-MM-DD の実在の日付。外れは null
create or replace function app.ticket_milestone_clean_due(p jsonb) returns date
language plpgsql stable set search_path = public, app, pg_temp as $$
begin
  if jsonb_typeof(p) is distinct from 'string' or (p #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  if to_char(to_date(p #>> '{}', 'YYYY-MM-DD'), 'YYYY-MM-DD') <> (p #>> '{}') then return null; end if;   -- 2026-02-30 は 03-02 になるので外れ
  return to_date(p #>> '{}', 'YYYY-MM-DD');
exception when others then
  return null;
end $$;

create or replace function app.ticket_milestone_can_edit() returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(has_permission(app.user_id(), 'ticket_milestones', null, 'edit'), false)
$$;

-- 会社ごとの錠（4 本とも書く前に取る。同じ会社の書く口は 1 本ずつ通る）
create or replace function app.ticket_milestone_lock(p_tenant uuid) returns void
language sql security definer set search_path = public, app, pg_temp as $$
  select pg_advisory_xact_lock(hashtextextended('ticket_milestones:' || p_tenant::text, 0))
$$;

create or replace function app.ticket_milestone_create(p_name text, p_due_on date, p_description text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_name text := app.ticket_milestone_clean_name(to_jsonb(p_name));
  v_desc_ok boolean;
  v_desc text;
  v_id uuid;
begin
  if not app.ticket_milestone_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  perform app.ticket_milestone_lock(v_tenant);
  select ok, val into v_desc_ok, v_desc from app.ticket_milestone_clean_description(to_jsonb(p_description));
  if v_name is null then return jsonb_build_object('error', 'invalid', 'field', 'name'); end if;
  if p_due_on is null then return jsonb_build_object('error', 'invalid', 'field', 'due_on'); end if;
  if not v_desc_ok then return jsonb_build_object('error', 'invalid', 'field', 'description'); end if;
  if exists (select 1 from ticket_milestones where tenant_id = v_tenant and deleted_at is null and name = v_name) then
    return jsonb_build_object('error', 'name_taken');
  end if;
  if (select count(*) from ticket_milestones where tenant_id = v_tenant and deleted_at is null) >= 200 then
    return jsonb_build_object('error', 'limit');
  end if;
  insert into ticket_milestones (tenant_id, name, due_on, description, position, created_by, updated_by)
    values (v_tenant, v_name, p_due_on, v_desc,
            coalesce((select max(position) from ticket_milestones where tenant_id = v_tenant and deleted_at is null), 0) + 10,
            app.user_id(), app.user_id())
    returning id into v_id;
  perform app.ticket_milestone_renumber(v_tenant);
  perform app.record_audit('ticket_milestone.create', 'ticket_milestones', v_id::text, 'C2', jsonb_build_object('milestone_id', v_id));
  return jsonb_build_object('data', app.ticket_milestone_json(v_id));
end $$;

create or replace function app.ticket_milestone_update(p_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_name text;
  v_due date;
  v_desc_ok boolean;
  v_desc text;
  m ticket_milestones%rowtype;
begin
  if not app.ticket_milestone_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  perform app.ticket_milestone_lock(v_tenant);
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or not (p_patch ? 'name' or p_patch ? 'due_on' or p_patch ? 'description') then
    return jsonb_build_object('error', 'invalid', 'field', 'body');
  end if;
  if p_patch ? 'name' then
    v_name := app.ticket_milestone_clean_name(p_patch->'name');
    if v_name is null then return jsonb_build_object('error', 'invalid', 'field', 'name'); end if;
  end if;
  if p_patch ? 'due_on' then
    v_due := app.ticket_milestone_clean_due(p_patch->'due_on');
    if v_due is null then return jsonb_build_object('error', 'invalid', 'field', 'due_on'); end if;
  end if;
  if p_patch ? 'description' then
    select ok, val into v_desc_ok, v_desc from app.ticket_milestone_clean_description(p_patch->'description');
    if not v_desc_ok then return jsonb_build_object('error', 'invalid', 'field', 'description'); end if;
  end if;
  select * into m from ticket_milestones where id = p_id and tenant_id = v_tenant and deleted_at is null for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if v_name is not null and v_name <> m.name
     and exists (select 1 from ticket_milestones where tenant_id = v_tenant and deleted_at is null and name = v_name and id <> m.id) then
    return jsonb_build_object('error', 'name_taken');
  end if;
  update ticket_milestones set
    name = coalesce(v_name, name),
    due_on = coalesce(v_due, due_on),
    description = case when p_patch ? 'description' then v_desc else description end,
    updated_by = app.user_id()
  where id = m.id;
  perform app.record_audit('ticket_milestone.update', 'ticket_milestones', m.id::text, 'C2', jsonb_build_object('milestone_id', m.id));
  return jsonb_build_object('data', app.ticket_milestone_json(m.id));
end $$;

-- 消す：錠 → 消す節目の行を for update（K-1492 の作る・変える口の for share と競らせる）→ 移す先の確かめ → 使っているチケットの確かめ
--   → ① チケット（消したチケットも）の milestone_id を移す先か null に ② 節目に deleted_at・並びの振り直し ③ 証跡
create or replace function app.ticket_milestone_delete(p_id uuid, p_move_to uuid, p_clear boolean) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_clear boolean := coalesce(p_clear, false);
  v_all int;
  v_live int;
  m ticket_milestones%rowtype;
begin
  if not app.ticket_milestone_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  perform app.ticket_milestone_lock(v_tenant);
  if p_move_to is not null and v_clear then return jsonb_build_object('error', 'invalid', 'field', 'move_to'); end if;
  select * into m from ticket_milestones where id = p_id and tenant_id = v_tenant and deleted_at is null for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if p_move_to is not null and not exists (
       select 1 from ticket_milestones where id = p_move_to and tenant_id = v_tenant and deleted_at is null and id <> m.id) then
    return jsonb_build_object('error', 'bad_move_to');
  end if;
  select count(*), count(*) filter (where deleted_at is null) into v_all, v_live
    from tickets where tenant_id = v_tenant and milestone_id = m.id;
  if v_all > 0 and p_move_to is null and not v_clear then
    return jsonb_build_object('error', 'in_use', 'ticket_count', v_live);
  end if;
  if v_all > 0 then
    update tickets set milestone_id = p_move_to, updated_by = app.user_id()
      where tenant_id = v_tenant and milestone_id = m.id;
  end if;
  update ticket_milestones set deleted_at = now(), updated_by = app.user_id() where id = m.id;
  perform app.ticket_milestone_renumber(v_tenant);
  perform app.record_audit('ticket_milestone.delete', 'ticket_milestones', m.id::text, 'C2',
    jsonb_build_object('milestone_id', m.id, 'moved', v_live, 'move_to', p_move_to, 'clear', v_clear));
  return jsonb_build_object('data', jsonb_build_object('id', m.id, 'moved', v_live));
end $$;

create or replace function app.ticket_milestone_reorder(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_live uuid[];
  v_n int := coalesce(array_length(p_ids, 1), 0);
begin
  if not app.ticket_milestone_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  perform app.ticket_milestone_lock(v_tenant);
  if v_n = 0 or array_position(p_ids, null) is not null then return jsonb_build_object('error', 'invalid', 'field', 'milestone_ids'); end if;
  select array_agg(id order by position, id) into v_live from (
    select id, position from ticket_milestones where tenant_id = v_tenant and deleted_at is null for update) x;
  if v_n <> coalesce(array_length(v_live, 1), 0)
     or (select count(distinct x) from unnest(p_ids) x) <> v_n
     or exists (select 1 from unnest(p_ids) x where x <> all (v_live)) then
    return jsonb_build_object('error', 'order_mismatch');
  end if;
  update ticket_milestones m set position = o.n * 10, updated_by = app.user_id()
  from unnest(p_ids) with ordinality as o(id, n)
  where m.id = o.id and m.position is distinct from o.n * 10;
  perform app.record_audit('ticket_milestone.reorder', 'ticket_milestones', v_tenant::text, 'C2', jsonb_build_object('milestone_ids', to_jsonb(p_ids)));
  return jsonb_build_object('data', (
    select coalesce(jsonb_agg(app.ticket_milestone_json(m.id) order by m.position, m.id), '[]'::jsonb)
    from ticket_milestones m where m.tenant_id = v_tenant and m.deleted_at is null));
end $$;

revoke all on function app.ticket_milestone_renumber(uuid), app.ticket_milestone_json(uuid), app.ticket_milestone_can_edit(),
  app.ticket_milestone_lock(uuid),
  app.ticket_milestone_create(text, date, text), app.ticket_milestone_update(uuid, jsonb),
  app.ticket_milestone_delete(uuid, uuid, boolean), app.ticket_milestone_reorder(uuid[])
  from public;
grant execute on function app.ticket_milestone_clean_name(jsonb), app.ticket_milestone_clean_description(jsonb),
  app.ticket_milestone_clean_due(jsonb), app.ticket_milestone_can_edit(),
  app.ticket_milestone_create(text, date, text), app.ticket_milestone_update(uuid, jsonb),
  app.ticket_milestone_delete(uuid, uuid, boolean), app.ticket_milestone_reorder(uuid[])
  to kaname_app;

insert into app.schema_migrations (name) values ('20261202130100_ticket_milestone_write.sql') on conflict do nothing;
