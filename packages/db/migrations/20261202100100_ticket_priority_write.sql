-- 20261202100100 優先度の段を書く関数（K-1423・D-150.62・answer=202d095f085f・関門 C2）
--   表 ticket_priorities・既定の 3 段・tickets の守りの引き金は K-1422（20261202100000）。ここは書く関数 4 本と並びの振り直し
--   どれも 権限（ticket_priorities の edit）→ 形・状態の確かめ → 書く → 証跡（同じ取引）。断りは例外にせず { "error": "<言葉>" }（何も書かない）
--   既定の段（key mid）は消せず理由の必須にもできない。使っている段を消すときは移す先へチケット（消したチケットも）を移し、
--   消していないチケットにやり取りの変更の 1 行を残す（受け箱には知らせない）

-- ---------------------------------------------------------------- 並びの振り直し（消していない段を position・id の順に 10 刻み）
create or replace function app.ticket_priority_renumber(p_tenant uuid) returns void
language sql security definer set search_path = public, app, pg_temp as $$
  update ticket_priorities p set position = r.n * 10
  from (select id, row_number() over (order by position, id) as n
        from ticket_priorities where tenant_id = p_tenant and deleted_at is null) r
  where r.id = p.id and p.position is distinct from r.n * 10
$$;

-- 答えの 1 行（鍵 9・K-1422 の TicketPrioritySetting と同じ）。書く人は edit を持つので ticket_count は消していないチケットの数
create or replace function app.ticket_priority_row(p ticket_priorities) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('id', p.id, 'key', p.key, 'name', p.name, 'color_key', p.color_key, 'dir', p.dir,
    'reason_required', p.reason_required, 'is_default', p.key = 'mid', 'position', p.position,
    'ticket_count', (select count(*)::int from tickets t
                     where t.tenant_id = p.tenant_id and t.priority = p.key and t.deleted_at is null))
$$;

-- 名前の確かめ：前後の空白（半角・全角・タブ・改行）を落として 1〜20 字。外れは null
create or replace function app.ticket_priority_clean_name(p jsonb) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case when jsonb_typeof(p) = 'string'
              and char_length(btrim(p #>> '{}', E' \t\r\n\f\v　')) between 1 and 20
         then btrim(p #>> '{}', E' \t\r\n\f\v　') end
$$;

create or replace function app.ticket_priority_valid_color(p jsonb) returns boolean
language sql immutable set search_path = public, app, pg_temp as $$
  select jsonb_typeof(p) = 'string' and (p #>> '{}') in
    ('danger', 'neutral', 'indigo', 'teal', 'amber', 'coral', 'sage', 'plum', 'lavender', 'teal-light')
$$;

create or replace function app.ticket_priority_valid_dir(p jsonb) returns boolean
language sql immutable set search_path = public, app, pg_temp as $$
  select jsonb_typeof(p) = 'string' and (p #>> '{}') in ('up2', 'up', 'flat', 'down')
$$;

create or replace function app.ticket_priority_can_edit() returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(has_permission(app.user_id(), 'ticket_priorities', null, 'edit'), false)
$$;

-- ---------------------------------------------------------------- 足す
create or replace function app.ticket_priority_create(p_name text, p_color_key text, p_dir text, p_reason_required boolean)
returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_name text := app.ticket_priority_clean_name(to_jsonb(p_name));
  v_key text;
  v_end int;
  p ticket_priorities%rowtype;
begin
  if not app.ticket_priority_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  if v_name is null then return jsonb_build_object('error', 'invalid', 'field', 'name'); end if;
  if not app.ticket_priority_valid_color(to_jsonb(p_color_key)) then
    return jsonb_build_object('error', 'invalid', 'field', 'color_key');
  end if;
  if not app.ticket_priority_valid_dir(to_jsonb(p_dir)) then return jsonb_build_object('error', 'invalid', 'field', 'dir'); end if;
  -- 会社の消していない段を全部取ってから確かめる（同時の 2 つ目は 1 つ目が終わってから数と名前を見る）
  perform 1 from ticket_priorities where tenant_id = v_tenant and deleted_at is null for update;
  if exists (select 1 from ticket_priorities where tenant_id = v_tenant and deleted_at is null and name = v_name) then
    return jsonb_build_object('error', 'name_taken');
  end if;
  if (select count(*) from ticket_priorities where tenant_id = v_tenant and deleted_at is null) >= 8 then
    return jsonb_build_object('error', 'limit');
  end if;
  -- key はサーバーが決める（会社の中で一意・消した段の key も使わない・high・mid・low とは形が違うので重ならない）
  loop
    v_key := 'p-' || substr(md5(gen_random_uuid()::text), 1, 10);
    exit when not exists (select 1 from ticket_priorities where tenant_id = v_tenant and key = v_key);
  end loop;
  select coalesce(max(position), 0) into v_end from ticket_priorities where tenant_id = v_tenant and deleted_at is null;
  insert into ticket_priorities (tenant_id, key, name, color_key, dir, reason_required, position, created_by, updated_by)
    values (v_tenant, v_key, v_name, p_color_key, p_dir, coalesce(p_reason_required, false), v_end + 10, app.user_id(), app.user_id())
    returning * into p;
  perform app.ticket_priority_renumber(v_tenant);
  select * into p from ticket_priorities where id = p.id;
  perform app.record_audit('ticket_priority.create', 'ticket_priorities', p.id::text, 'C2', jsonb_build_object('priority_id', p.id));
  return jsonb_build_object('data', app.ticket_priority_row(p));
end $$;

-- ---------------------------------------------------------------- 直す（送った欄だけ。key・並び・既定は変えない）
create or replace function app.ticket_priority_update(p_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_name text;
  p ticket_priorities%rowtype;
begin
  if not app.ticket_priority_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or not (p_patch ? 'name' or p_patch ? 'color_key' or p_patch ? 'dir' or p_patch ? 'reason_required') then
    return jsonb_build_object('error', 'invalid', 'field', 'body');
  end if;
  if p_patch ? 'name' then
    v_name := app.ticket_priority_clean_name(p_patch->'name');
    if v_name is null then return jsonb_build_object('error', 'invalid', 'field', 'name'); end if;
  end if;
  if p_patch ? 'color_key' and not app.ticket_priority_valid_color(p_patch->'color_key') then
    return jsonb_build_object('error', 'invalid', 'field', 'color_key');
  end if;
  if p_patch ? 'dir' and not app.ticket_priority_valid_dir(p_patch->'dir') then
    return jsonb_build_object('error', 'invalid', 'field', 'dir');
  end if;
  if p_patch ? 'reason_required' and jsonb_typeof(p_patch->'reason_required') <> 'boolean' then
    return jsonb_build_object('error', 'invalid', 'field', 'reason_required');
  end if;
  if v_name is not null then
    -- 名前を変えるときは会社の消していない段を全部取ってから比べる（同時でも同じ名前は 409）
    perform 1 from ticket_priorities where tenant_id = v_tenant and deleted_at is null for update;
  end if;
  select * into p from ticket_priorities where id = p_id and tenant_id = v_tenant and deleted_at is null for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if p.key = 'mid' and (p_patch->>'reason_required')::boolean is true then
    return jsonb_build_object('error', 'default_reason');
  end if;
  if v_name is not null and v_name <> p.name
     and exists (select 1 from ticket_priorities where tenant_id = v_tenant and deleted_at is null and name = v_name and id <> p.id) then
    return jsonb_build_object('error', 'name_taken');
  end if;
  update ticket_priorities set
    name = coalesce(v_name, name),
    color_key = coalesce(p_patch->>'color_key', color_key),
    dir = coalesce(p_patch->>'dir', dir),
    reason_required = coalesce((p_patch->>'reason_required')::boolean, reason_required),
    updated_by = app.user_id()
  where id = p.id returning * into p;
  perform app.record_audit('ticket_priority.update', 'ticket_priorities', p.id::text, 'C2', jsonb_build_object('priority_id', p.id));
  return jsonb_build_object('data', app.ticket_priority_row(p));
end $$;

-- ---------------------------------------------------------------- 消す（使っていればチケットを移してから）
create or replace function app.ticket_priority_delete(p_id uuid, p_move_to uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_me uuid := app.user_id();
  v_all int;
  v_live int;
  p ticket_priorities%rowtype;
  d ticket_priorities%rowtype;
begin
  if not app.ticket_priority_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  -- 最初に消す段の行を取る（同じ key でチケットを書く取引は守りの引き金が for share で待ち、消した後は 23503）
  select * into p from ticket_priorities where id = p_id and tenant_id = v_tenant and deleted_at is null for update;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if p.key = 'mid' then return jsonb_build_object('error', 'default_delete'); end if;
  if p_move_to is not null then
    select * into d from ticket_priorities
      where id = p_move_to and tenant_id = v_tenant and deleted_at is null and id <> p.id for share;
    if not found then return jsonb_build_object('error', 'bad_move_to'); end if;
  end if;
  select count(*), count(*) filter (where deleted_at is null) into v_all, v_live
    from tickets where tenant_id = v_tenant and priority = p.key;
  if v_all > 0 and p_move_to is null then
    return jsonb_build_object('error', 'in_use', 'ticket_count', v_live);
  end if;
  if v_all > 0 then
    -- ② の変更の行は移す前の印で選ぶ（消していないチケットに 1 枚 1 行・1 文）
    insert into ticket_messages (tenant_id, ticket_id, author_member_id, kind, body, changes, created_by, updated_by)
      select v_tenant, t.id, v_me, 'change',
             app.member_name(v_me) || ' が優先度を ' || p.name || ' → ' || d.name || ' に変えた（「' || p.name || '」を消したため）',
             jsonb_build_array(jsonb_build_object('field', 'priority', 'from', p.name, 'to', d.name, 'from_key', p.key, 'to_key', d.key)),
             v_me, v_me
      from tickets t where t.tenant_id = v_tenant and t.priority = p.key and t.deleted_at is null;
    -- ① チケット（消したチケットも）を移す先へ（1 文）
    update tickets t set
      priority = d.key,
      priority_reason = case
        when not d.reason_required then null
        when t.priority_reason is null or btrim(t.priority_reason, E' \t\r\n\f\v　') = '' then '「' || p.name || '」を消したため移した'
        else t.priority_reason end,
      updated_by = v_me,
      updated_at = now()
    where t.tenant_id = v_tenant and t.priority = p.key;
  end if;
  -- ③ 消した印と並びの振り直し
  update ticket_priorities set deleted_at = now(), updated_by = v_me where id = p.id;
  perform app.ticket_priority_renumber(v_tenant);
  -- ④ 証跡
  perform app.record_audit('ticket_priority.delete', 'ticket_priorities', p.id::text, 'C2',
                           jsonb_build_object('priority_id', p.id, 'moved', v_live, 'move_to', p_move_to));
  return jsonb_build_object('data', jsonb_build_object('id', p.id, 'moved', v_live));
end $$;

-- ---------------------------------------------------------------- 並べる（今の生きている段の全部と過不足なく一致するときだけ）
create or replace function app.ticket_priority_reorder(p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_live uuid[];
  v_n int := coalesce(array_length(p_ids, 1), 0);
begin
  if not app.ticket_priority_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  if v_n = 0 or array_position(p_ids, null) is not null then
    return jsonb_build_object('error', 'invalid', 'field', 'priority_ids');
  end if;
  select array_agg(id order by position, id) into v_live from (
    select id, position from ticket_priorities where tenant_id = v_tenant and deleted_at is null for update) x;
  if v_n <> coalesce(array_length(v_live, 1), 0)
     or (select count(distinct x) from unnest(p_ids) x) <> v_n
     or exists (select 1 from unnest(p_ids) x where x <> all (v_live)) then
    return jsonb_build_object('error', 'order_mismatch');
  end if;
  update ticket_priorities p set position = o.n * 10, updated_by = app.user_id()
  from unnest(p_ids) with ordinality as o(id, n)
  where p.id = o.id and p.position is distinct from o.n * 10;
  perform app.record_audit('ticket_priority.reorder', 'ticket_priorities', v_tenant::text, 'C2',
                           jsonb_build_object('priority_ids', to_jsonb(p_ids)));
  return jsonb_build_object('data', (
    select coalesce(jsonb_agg(app.ticket_priority_row(p) order by p.position, p.id), '[]'::jsonb)
    from ticket_priorities p where p.tenant_id = v_tenant and p.deleted_at is null));
end $$;

revoke all on function app.ticket_priority_renumber(uuid), app.ticket_priority_row(ticket_priorities), app.ticket_priority_can_edit(),
  app.ticket_priority_create(text, text, text, boolean), app.ticket_priority_update(uuid, jsonb),
  app.ticket_priority_delete(uuid, uuid), app.ticket_priority_reorder(uuid[])
  from public;
grant execute on function app.ticket_priority_row(ticket_priorities), app.ticket_priority_clean_name(jsonb),
  app.ticket_priority_valid_color(jsonb), app.ticket_priority_valid_dir(jsonb), app.ticket_priority_can_edit(),
  app.ticket_priority_create(text, text, text, boolean), app.ticket_priority_update(uuid, jsonb),
  app.ticket_priority_delete(uuid, uuid), app.ticket_priority_reorder(uuid[])
  to kaname_app;

insert into app.schema_migrations (name) values ('20261202100100_ticket_priority_write.sql') on conflict do nothing;
