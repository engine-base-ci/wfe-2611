-- 20261225100000 マイルストーン・追加項目の選択肢・グループの色を、書く関数と読む関数に通す（K-1626・D-192.13）
--   色は 16 の鍵（app.color_keys・確かめは app.color_key_ok 1 つ・K-1620）。関数の中身は、色のほかは前の最後の定義と同じ（写し元はそれぞれの節に書いた）。
--   色を送らない直しは、今の色を変えない。1 つの取引の中で流れる（begin／commit は書かない）。もう一度流しても同じ

-- ---------------------------------------------------------------- ① マイルストーン（写し元 20261202130100）
-- 足す：4 つ目の引数 p_color_key（渡さない・null は既定の藍）。前からの 3 つの引数の呼び方もそのまま通る（既定つき）。
--   引数の数が違う 2 つの関数が並ぶと 3 つの呼び方がどちらか決まらないので、前の形を落としてから作る。証跡に入った色を残す
drop function if exists app.ticket_milestone_create(text, date, text);
create or replace function app.ticket_milestone_create(p_name text, p_due_on date, p_description text, p_color_key text default null) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_name text := app.ticket_milestone_clean_name(to_jsonb(p_name));
  v_desc_ok boolean;
  v_desc text;
  v_color text := coalesce(p_color_key, 'indigo');
  v_id uuid;
begin
  if not app.ticket_milestone_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  perform app.ticket_milestone_lock(v_tenant);
  select ok, val into v_desc_ok, v_desc from app.ticket_milestone_clean_description(to_jsonb(p_description));
  if v_name is null then return jsonb_build_object('error', 'invalid', 'field', 'name'); end if;
  if p_due_on is null then return jsonb_build_object('error', 'invalid', 'field', 'due_on'); end if;
  if not v_desc_ok then return jsonb_build_object('error', 'invalid', 'field', 'description'); end if;
  if not app.color_key_ok(v_color) then return jsonb_build_object('error', 'invalid', 'field', 'color_key'); end if;
  if exists (select 1 from ticket_milestones where tenant_id = v_tenant and deleted_at is null and name = v_name) then
    return jsonb_build_object('error', 'name_taken');
  end if;
  if (select count(*) from ticket_milestones where tenant_id = v_tenant and deleted_at is null) >= 200 then
    return jsonb_build_object('error', 'limit');
  end if;
  insert into ticket_milestones (tenant_id, name, due_on, description, color_key, position, created_by, updated_by)
    values (v_tenant, v_name, p_due_on, v_desc, v_color,
            coalesce((select max(position) from ticket_milestones where tenant_id = v_tenant and deleted_at is null), 0) + 10,
            app.user_id(), app.user_id())
    returning id into v_id;
  perform app.ticket_milestone_renumber(v_tenant);
  perform app.record_audit('ticket_milestone.create', 'ticket_milestones', v_id::text, 'C2',
    jsonb_build_object('milestone_id', v_id, 'color_key', v_color));
  return jsonb_build_object('data', app.ticket_milestone_json(v_id));
end $$;
-- 直す：送った欄に color_key を足す（送らなければ今の色のまま・null と 16 の外は断る）。証跡は色を送ったときだけ、変えた後の色を残す
create or replace function app.ticket_milestone_update(p_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_name text;
  v_due date;
  v_desc_ok boolean;
  v_desc text;
  v_color text;
  m ticket_milestones%rowtype;
begin
  if not app.ticket_milestone_can_edit() then return jsonb_build_object('error', 'forbidden'); end if;
  perform app.ticket_milestone_lock(v_tenant);
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or
     not (p_patch ? 'name' or p_patch ? 'due_on' or p_patch ? 'description' or p_patch ? 'color_key') then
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
  if p_patch ? 'color_key' then
    v_color := case when jsonb_typeof(p_patch->'color_key') = 'string' then p_patch->>'color_key' end;
    if not app.color_key_ok(v_color) then return jsonb_build_object('error', 'invalid', 'field', 'color_key'); end if;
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
    color_key = coalesce(v_color, color_key),
    updated_by = app.user_id()
  where id = m.id;
  perform app.record_audit('ticket_milestone.update', 'ticket_milestones', m.id::text, 'C2',
    jsonb_build_object('milestone_id', m.id) || case when v_color is null then '{}'::jsonb else jsonb_build_object('color_key', v_color) end);
  return jsonb_build_object('data', app.ticket_milestone_json(m.id));
end $$;
revoke all on function app.ticket_milestone_create(text, date, text, text), app.ticket_milestone_update(uuid, jsonb) from public;
grant execute on function app.ticket_milestone_create(text, date, text, text), app.ticket_milestone_update(uuid, jsonb) to kaname_app;

-- ---------------------------------------------------------------- ② 追加項目の選択肢
-- 選択肢を作る（写し元 20261125014600）：color_key を受けて残す。送らなければ、id の在る選択肢は今の色・新しい選択肢は灰。null と 16 の外は断る
create or replace function app.ticket_field_options_build(p_current jsonb, p_new jsonb) returns jsonb
language plpgsql volatile set search_path = public, app, pg_temp as $$
declare
  o jsonb; i int := 0; nm text; v_id text; out jsonb := '[]'::jsonb; names text[] := '{}'; v_color text;
begin
  if p_new is null or jsonb_typeof(p_new) <> 'array' then return jsonb_build_object('error', 'invalid', 'field', 'options'); end if;
  for o in select value from jsonb_array_elements(p_new) loop
    i := i + 1;
    if jsonb_typeof(o) <> 'object' or jsonb_typeof(o->'name') <> 'string' then
      return jsonb_build_object('error', 'invalid', 'field', 'options');
    end if;
    nm := app.ticket_field_clean_name(o->>'name');
    if nm is null then return jsonb_build_object('error', 'invalid', 'field', 'options'); end if;
    if nm = any(names) then return jsonb_build_object('error', 'dup_option'); end if;
    names := names || nm;
    if o ? 'id' and o->'id' <> 'null'::jsonb then
      v_id := o->>'id';
      if not exists (select 1 from jsonb_array_elements(coalesce(p_current, '[]'::jsonb)) c where c->>'id' = v_id) then
        return jsonb_build_object('error', 'option_not_found');
      end if;
    else
      v_id := gen_random_uuid()::text;
    end if;
    if o ? 'color_key' then
      v_color := case when jsonb_typeof(o->'color_key') = 'string' then o->>'color_key' end;
      if not app.color_key_ok(v_color) then return jsonb_build_object('error', 'invalid', 'field', 'options'); end if;
    else
      v_color := coalesce((select c->>'color_key' from jsonb_array_elements(coalesce(p_current, '[]'::jsonb)) c where c->>'id' = v_id limit 1), 'gray');
    end if;
    out := out || jsonb_build_array(jsonb_build_object('id', v_id, 'name', nm, 'position', i, 'color_key', v_color));
  end loop;
  return jsonb_build_object('data', out);
end $$;
-- 読む（詳細の追加項目と、種別ごとの追加項目・写し元 20261122101000）：選択肢に color_key を足す（色の無い行は灰）
create or replace function app.ticket_field_options(p_type text, p_options jsonb) returns jsonb
language sql immutable set search_path = public, app, pg_temp as $$
  select case when p_type in ('select', 'multi_select') and jsonb_typeof(p_options) = 'array' then coalesce((
    select jsonb_agg(jsonb_build_object('id', o.v->>'id', 'name', o.v->>'name', 'position', o.pos,
                                        'color_key', coalesce(o.v->>'color_key', 'gray')) order by o.pos, o.n)
      from (select e.v, e.n,
                   case when jsonb_typeof(e.v->'position') = 'number' then e.v->'position' else '0'::jsonb end as pos
              from jsonb_array_elements(p_options) with ordinality as e(v, n)
             where jsonb_typeof(e.v) = 'object' and jsonb_typeof(e.v->'id') = 'string' and jsonb_typeof(e.v->'name') = 'string') o
  ), '[]'::jsonb) else '[]'::jsonb end
$$;
-- ひな形の更新を受ける（写し元 20261128013300）：ひな形の選択肢は名前だけを持つので、今の行に同じ名前の選択肢が在れば、その色を引き継ぐ（選んだ色を消さない）。
--   新しい選択肢は灰
create or replace function app.template_apply_one(p_tenant uuid, p_part text, p_diff jsonb) returns void
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  it jsonb := p_diff->'_item';
  v_row uuid := nullif(p_diff->>'_row', '')::uuid;
  v_id uuid;
  v_end int;
  v_opts jsonb;
  v_now jsonb := '[]'::jsonb;
  v_me uuid := app.user_id();
begin
  if p_part = 'kind' then
    if v_row is not null then
      update ticket_kinds set name = it->>'name', color_key = it->>'color_key',
             body_template = nullif(it->'body_template', 'null'::jsonb), updated_by = v_me, updated_at = now()
       where id = v_row returning id into v_id;
    else
      insert into ticket_kinds (tenant_id, name, color_key, body_template, position, is_builtin, template_key, created_by, updated_by)
      values (p_tenant, it->>'name', it->>'color_key', nullif(it->'body_template', 'null'::jsonb),
              coalesce((select max(position) from ticket_kinds where tenant_id = p_tenant and deleted_at is null), -10) + 10,
              false, it->>'key', v_me, v_me)
      returning id into v_id;
    end if;
    update ticket_kinds set template_key = it->>'key', template_hash = app.template_item_hash('kind', app.template_item_of('kind', v_id))
     where id = v_id;

  elsif p_part = 'state' then
    if v_row is not null then
      update ticket_stages s set name = case when s.is_fixed then s.name else coalesce(it->>'name', s.name) end,
             color_key = coalesce(it->>'color_key', s.color_key), updated_by = v_me, updated_at = now()
       where s.id = v_row returning s.id into v_id;
    else
      select position into v_end from ticket_stages where tenant_id = p_tenant and deleted_at is null and key = 'done';
      insert into ticket_stages (tenant_id, key, name, color_key, position, is_fixed, template_key, created_by, updated_by)
      values (p_tenant, it->>'key', it->>'name', it->>'color_key', coalesce(v_end, 1000) - 1, false, it->>'key', v_me, v_me)
      returning id into v_id;
    end if;
    update ticket_stages set template_key = it->>'key', template_hash = app.template_item_hash('state', app.template_item_of('state', v_id))
     where id = v_id;

  elsif p_part = 'field' then
    if v_row is not null then
      select case when jsonb_typeof(f.options) = 'array' then f.options else '[]'::jsonb end into v_now from custom_fields f where f.id = v_row;
      v_now := coalesce(v_now, '[]'::jsonb);
    end if;
    v_opts := case when it->>'field_type' in ('select', 'multi_select') then coalesce((
                select jsonb_agg(jsonb_build_object('id', gen_random_uuid()::text, 'name', y.nm, 'position', y.n,
                                                   'color_key', coalesce((select c->>'color_key' from jsonb_array_elements(v_now) c
                                                                           where c->>'name' = y.nm limit 1), 'gray')) order by y.n)
                  from (select case when jsonb_typeof(x.o) = 'object' then x.o->>'name' else x.o #>> '{}' end as nm, x.n
                          from jsonb_array_elements(case when jsonb_typeof(it->'options') = 'array' then it->'options' else '[]'::jsonb end)
                               with ordinality as x(o, n)) y), '[]'::jsonb)
              else '[]'::jsonb end;
    if v_row is not null then
      update custom_fields set name = it->>'name', field_type = it->>'field_type',
             required = coalesce((it->>'required')::boolean, false),
             description = nullif(btrim(coalesce(it->>'description', '')), ''), options = v_opts,
             updated_by = v_me, updated_at = now()
       where id = v_row returning id into v_id;
    else
      insert into custom_fields (tenant_id, name, field_type, required, description, options, position, template_key, created_by, updated_by)
      values (p_tenant, it->>'name', it->>'field_type', coalesce((it->>'required')::boolean, false),
              nullif(btrim(coalesce(it->>'description', '')), ''), v_opts,
              coalesce((select max(position) from custom_fields where tenant_id = p_tenant and deleted_at is null), 0) + 1,
              it->>'key', v_me, v_me)
      returning id into v_id;
    end if;
    insert into custom_field_kinds (tenant_id, field_id, kind_id)
    select p_tenant, v_id, k.id
      from ticket_kinds k
     where k.tenant_id = p_tenant and k.deleted_at is null and k.template_key is not null
       and jsonb_typeof(it->'kind_keys') = 'array' and (it->'kind_keys') ? k.template_key
       and not exists (select 1 from custom_field_kinds c where c.field_id = v_id and c.kind_id = k.id and c.deleted_at is null);
    update custom_fields set template_key = it->>'key', template_hash = app.template_item_hash('field', app.template_item_of('field', v_id))
     where id = v_id;
  end if;
end $$;
-- ---------------------------------------------------------------- ③ グループ
-- 足す（写し元 20261126000200）：色の候補を 16 に（渡さない・null は前と同じ teal）
create or replace function app.scope_create(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_self uuid := app.user_id();
  v_name text := p->>'name';
  v_prefix text := p->>'ticket_prefix';
  v_color text := coalesce(p->>'color', 'teal');
  v_parent uuid := nullif(p->>'parent_id', '')::uuid;
  v_layer uuid := nullif(p->>'layer_id', '')::uuid;
  v_managers uuid[];
  v_members uuid[];
  v_people uuid[];
  v_id uuid;
  v_bad record;
begin
  if v_tenant is null then
    raise exception 'ワークスペースの文脈が無い' using errcode = 'insufficient_privilege';
  end if;
  -- 口が整えて渡す。ここは最後の砦（合わなければ例外＝口は 503）
  if v_name is null or btrim(v_name) = '' or char_length(v_name) > 100
     or v_prefix is null or v_prefix !~ '^[A-Z][A-Z0-9]{0,7}$' or v_prefix = 'T'
     or not app.color_key_ok(v_color)
     or jsonb_array_length(coalesce(p->'manager_member_ids', '[]'::jsonb)) > 10
     or jsonb_array_length(coalesce(p->'member_ids', '[]'::jsonb)) > 50 then
    raise exception 'グループの入力の形が違う' using errcode = '22023';
  end if;
  select coalesce(array_agg(x.v order by x.o), '{}') into v_managers
    from (select e::uuid as v, min(o) as o
            from jsonb_array_elements_text(coalesce(p->'manager_member_ids', '[]'::jsonb)) with ordinality t(e, o)
           group by e::uuid) x;
  select coalesce(array_agg(x.v order by x.o), '{}') into v_members
    from (select e::uuid as v, min(o) as o
            from jsonb_array_elements_text(coalesce(p->'member_ids', '[]'::jsonb)) with ordinality t(e, o)
           group by e::uuid) x
   where not (x.v = any (v_managers));
  v_people := v_managers || v_members;

  -- ① 錠 ② 権限
  perform app.admin_lock();
  if not app.admin_can('scopes', 'edit') then
    return jsonb_build_object('error', 'forbidden');
  end if;
  -- ③ 上のグループ（無ければ会社のいちばん上）
  if v_parent is null then
    select s.id into v_parent from scopes s
     where s.tenant_id = v_tenant and s.parent_id is null and s.deleted_at is null
     order by s.created_at, s.id limit 1;
  end if;
  if v_parent is null or not exists (
       select 1 from scopes s where s.id = v_parent and s.tenant_id = v_tenant and s.deleted_at is null) then
    return jsonb_build_object('error', 'parent_gone');
  end if;
  -- ④ 層
  if v_layer is not null then
    if not exists (select 1 from layers l where l.id = v_layer and l.tenant_id = v_tenant and l.deleted_at is null) then
      return jsonb_build_object('error', 'layer_missing');
    end if;
  else
    v_layer := app.scope_layer_for(v_parent);
  end if;
  -- ⑤ 上限（消していないグループが 200 まで）
  if (select count(*) from scopes s where s.tenant_id = v_tenant and s.deleted_at is null) >= 200 then
    return jsonb_build_object('error', 'limit_groups');
  end if;
  -- ⑥ 短い名前（消したグループの頭も含めて・大文字小文字・全角半角は同じ）
  if exists (select 1 from scopes s
              where s.tenant_id = v_tenant and s.ticket_prefix is not null
                and upper(normalize(s.ticket_prefix, NFKC)) = upper(normalize(v_prefix, NFKC))) then
    return jsonb_build_object('error', 'group_prefix');
  end if;
  -- ⑦ 名前（同じ上のグループの下の消していない兄弟）
  if exists (select 1 from scopes s
              where s.tenant_id = v_tenant and s.parent_id = v_parent and s.deleted_at is null
                and lower(normalize(s.name, NFKC)) = lower(normalize(v_name, NFKC))) then
    return jsonb_build_object('error', 'group_name');
  end if;
  -- ⑧ 人：見つからない → 止まっている・招待中 → 閲覧のみをマネージャーに、の順
  if exists (
       select 1 from unnest(v_people) u(id)
        left join members m on m.id = u.id and m.tenant_id = v_tenant
        where m.id is null or m.kind_id is distinct from 'human' or app.handover_member_state(u.id) = 'gone') then
    return jsonb_build_object('error', 'person_missing');
  end if;
  select m.display_name as name, app.handover_member_state(u.id) as st into v_bad
    from unnest(v_people) with ordinality u(id, o) join members m on m.id = u.id
   where app.handover_member_state(u.id) in ('suspended', 'invited')
   order by u.o limit 1;
  if found then
    return jsonb_build_object('error', 'person_state', 'name', v_bad.name, 'reason', v_bad.st);
  end if;
  select m.display_name as name into v_bad
    from unnest(v_managers) with ordinality u(id, o) join members m on m.id = u.id
   where (exists (select 1 from tenant_memberships tm
                      where tm.tenant_id = v_tenant and tm.member_id = u.id and tm.deleted_at is null
                        and tm.role in ('viewer', 'requester'))
              or exists (select 1 from scope_memberships sm
                          where sm.member_id = u.id and sm.is_primary and sm.deleted_at is null and sm.role = 'viewer'))
   order by u.o limit 1;
  if found then
    return jsonb_build_object('error', 'person_viewer', 'name', v_bad.name);
  end if;

  -- ⑨ グループの行
  insert into scopes (tenant_id, parent_id, layer_id, name, ticket_prefix, color, position, created_by, updated_by)
  values (v_tenant, v_parent, v_layer, v_name, v_prefix, v_color,
          coalesce((select max(s.position) from scopes s
                     where s.tenant_id = v_tenant and s.parent_id = v_parent and s.deleted_at is null), 0) + 1,
          v_self, v_self)
  returning id into v_id;
  -- ⑩ 所属の行（兼務・主の所属 members.scope_id は変えない）
  insert into scope_memberships (tenant_id, member_id, scope_id, is_primary, role, changed_by, created_by, updated_by)
  select v_tenant, u.id, v_id, false,
         case when u.id = any (v_managers) then 'manager'
              when (exists (select 1 from tenant_memberships tm
                      where tm.tenant_id = v_tenant and tm.member_id = u.id and tm.deleted_at is null
                        and tm.role in ('viewer', 'requester'))
              or exists (select 1 from scope_memberships sm
                          where sm.member_id = u.id and sm.is_primary and sm.deleted_at is null and sm.role = 'viewer')) then 'viewer'
              else 'member' end,
         v_self, v_self, v_self
    from unnest(v_people) u(id);
  -- ⑪ 証跡（名前は入れない）
  perform app.record_audit('scope.create', 'scopes', v_id::text, 'C2',
    jsonb_build_object('parent_id', v_parent, 'ticket_prefix', v_prefix,
                       'manager_count', cardinality(v_managers), 'member_count', cardinality(v_people)));
  return jsonb_build_object('ok', true, 'scope', app.scope_json(v_id));
end $$;
-- 直す（写し元 20261126000400）：色の候補を 16 に・color: null で「色なし」に戻せる（送らなければ今の色のまま）
create or replace function app.scope_update(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_self uuid := app.user_id();
  v_name text := p->>'name';
  v_color text := p->>'color';
  v_pos int;
  v_has_managers boolean := p ? 'manager_member_ids';
  v_managers uuid[] := '{}';
  v_parent uuid;
  v_count int;
  v_fields text[] := '{}';
  v_bad record;
begin
  if v_tenant is null then
    raise exception 'ワークスペースの文脈が無い' using errcode = 'insufficient_privilege';
  end if;
  -- 口が整えて渡す。ここは最後の砦（合わなければ例外＝口は 503）
  if not (p ? 'name' or p ? 'color' or p ? 'position' or v_has_managers)
     or (p ? 'name' and (v_name is null or btrim(v_name) = '' or char_length(v_name) > 100))
     or (p ? 'color' and p->'color' <> 'null'::jsonb and (jsonb_typeof(p->'color') <> 'string' or not app.color_key_ok(v_color)))
     or (p ? 'position' and (jsonb_typeof(p->'position') <> 'number' or (p->>'position')::numeric < 1
                              or (p->>'position')::numeric <> trunc((p->>'position')::numeric)))
     or (v_has_managers and (jsonb_typeof(p->'manager_member_ids') <> 'array'
                              or jsonb_array_length(p->'manager_member_ids') > 10)) then
    raise exception 'グループの入力の形が違う' using errcode = '22023';
  end if;
  if p ? 'position' then
    v_pos := least((p->>'position')::numeric, 2147483647)::int;
  end if;
  if v_has_managers then
    select coalesce(array_agg(x.v order by x.o), '{}') into v_managers
      from (select e::uuid as v, min(o) as o
              from jsonb_array_elements_text(p->'manager_member_ids') with ordinality t(e, o)
             group by e::uuid) x;
  end if;

  -- ① 錠 ② 権限
  perform app.admin_lock();
  if not app.admin_can('scopes', 'edit') then
    return jsonb_build_object('error', 'forbidden');
  end if;
  -- ③ 直す先（同じ会社の消していないグループ）
  select s.parent_id into v_parent from scopes s
   where s.id = p_id and s.tenant_id = v_tenant and s.deleted_at is null
   for update;
  if not found then
    return jsonb_build_object('error', 'group_gone');
  end if;
  -- ④ 名前（同じ上のグループの下の、自分を除く消していない兄弟・大文字小文字・全角半角は同じ）
  if v_name is not null and exists (
       select 1 from scopes s
        where s.tenant_id = v_tenant and s.parent_id is not distinct from v_parent and s.deleted_at is null and s.id <> p_id
          and lower(normalize(s.name, NFKC)) = lower(normalize(v_name, NFKC))) then
    return jsonb_build_object('error', 'group_name');
  end if;
  -- ⑤ 人：見つからない → 止まっている・招待中 → 閲覧のみ、の順（K-802 の ⑧ と同じ）
  if exists (
       select 1 from unnest(v_managers) u(id)
        left join members m on m.id = u.id and m.tenant_id = v_tenant
        where m.id is null or m.kind_id is distinct from 'human' or app.handover_member_state(u.id) = 'gone') then
    return jsonb_build_object('error', 'person_missing');
  end if;
  select m.display_name as name, app.handover_member_state(u.id) as st into v_bad
    from unnest(v_managers) with ordinality u(id, o) join members m on m.id = u.id
   where app.handover_member_state(u.id) in ('suspended', 'invited')
   order by u.o limit 1;
  if found then
    return jsonb_build_object('error', 'person_state', 'name', v_bad.name, 'reason', v_bad.st);
  end if;
  select m.display_name as name into v_bad
    from unnest(v_managers) with ordinality u(id, o) join members m on m.id = u.id
   where exists (select 1 from tenant_memberships tm
                  where tm.tenant_id = v_tenant and tm.member_id = u.id and tm.deleted_at is null
                    and tm.role in ('viewer', 'requester'))
      or exists (select 1 from scope_memberships sm
                  where sm.member_id = u.id and sm.is_primary and sm.deleted_at is null and sm.role = 'viewer')
   order by u.o limit 1;
  if found then
    return jsonb_build_object('error', 'person_viewer', 'name', v_bad.name);
  end if;

  -- ⑥ グループの行（名前・色）
  if v_name is not null then v_fields := v_fields || 'name'::text; end if;
  if p ? 'color' then v_fields := v_fields || 'color'::text; end if;
  if v_name is not null or p ? 'color' then
    update scopes s set name = coalesce(v_name, s.name), color = case when p ? 'color' then v_color else s.color end,
                        updated_at = now(), updated_by = v_self
     where s.id = p_id;
  end if;
  -- ⑦ マネージャーの入れ替え（指した人を manager に・外れた manager を member に・所属は残す）
  if v_has_managers then
    v_fields := v_fields || 'manager_member_ids'::text;
    update scope_memberships sm set role = 'member', changed_by = v_self, updated_at = now(), updated_by = v_self
     where sm.scope_id = p_id and sm.tenant_id = v_tenant and sm.deleted_at is null and sm.role = 'manager'
       and not (sm.member_id = any (v_managers));
    update scope_memberships sm set role = 'manager', deleted_at = null, changed_by = v_self, updated_at = now(), updated_by = v_self
     where sm.scope_id = p_id and sm.tenant_id = v_tenant and sm.member_id = any (v_managers)
       and (sm.role <> 'manager' or sm.deleted_at is not null);
    insert into scope_memberships (tenant_id, member_id, scope_id, is_primary, role, changed_by, created_by, updated_by)
    select v_tenant, u.id, p_id,
           (m.scope_id = p_id and not exists (select 1 from scope_memberships x
                                               where x.member_id = u.id and x.is_primary and x.deleted_at is null)),
           'manager', v_self, v_self, v_self
      from unnest(v_managers) u(id) join members m on m.id = u.id
     where not exists (select 1 from scope_memberships sm where sm.member_id = u.id and sm.scope_id = p_id);
  end if;
  -- ⑧ 並び（兄弟の中で位置を指す・範囲を超えた値は最後・ほかの兄弟を詰めて 1 から振り直す）
  if v_pos is not null then
    v_fields := v_fields || 'position'::text;
    select count(*) into v_count from scopes s
     where s.tenant_id = v_tenant and s.parent_id is not distinct from v_parent and s.deleted_at is null and s.id <> p_id;
    v_pos := least(v_pos, v_count + 1);
    update scopes s set position = case when o.rn < v_pos then o.rn else o.rn + 1 end
      from (select x.id, row_number() over (order by x.position, x.created_at, x.id)::int as rn
              from scopes x
             where x.tenant_id = v_tenant and x.parent_id is not distinct from v_parent and x.deleted_at is null
               and x.id <> p_id) o
     where s.id = o.id and s.position is distinct from (case when o.rn < v_pos then o.rn else o.rn + 1 end);
    update scopes s set position = v_pos, updated_at = now(), updated_by = v_self where s.id = p_id;
    perform app.scope_renumber(v_parent);
  end if;
  -- ⑨ 証跡（変えた欄の名前だけ・名前の値は入れない）
  perform app.record_audit('scope.update', 'scopes', p_id::text, 'C2', jsonb_build_object('fields', to_jsonb(v_fields)));
  return jsonb_build_object('ok', true, 'scope', app.scope_json(p_id));
end $$;
-- メンバーの一覧（写し元 20261127093600）：グループに color_key（色を選んでいなければ null）
create or replace function app.workspace_members() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  v_self uuid := app.user_id();
  v_out jsonb;
begin
  if v_tenant is null then
    raise exception 'ワークスペースの文脈が無い' using errcode = 'insufficient_privilege';
  end if;
  with recursive tree as (
    select s.id, s.name, s.ticket_prefix, s.color, s.created_at, 0 as depth
      from scopes s
     where s.tenant_id = v_tenant and s.deleted_at is null
       and (s.parent_id is null
            or not exists (select 1 from scopes p where p.id = s.parent_id and p.deleted_at is null))
    union all
    select c.id, c.name, c.ticket_prefix, c.color, c.created_at, t.depth + 1
      from scopes c join tree t on c.parent_id = t.id
     where c.tenant_id = v_tenant and c.deleted_at is null
  ),
  people as (
    select m.id, m.display_name, m.scope_id as primary_scope, u.email::text as email,
           coalesce(tm.role, case when m.role_id = 'owner' then 'admin' else 'member' end) as role,
           coalesce(tm.status = 'suspended' or m.suspended_at is not null, false) as suspended
      from members m
      left join tenant_memberships tm on tm.tenant_id = m.tenant_id and tm.member_id = m.id
      left join kaname_auth."user" u on u.id = coalesce(m.auth_user_id, tm.auth_user_id)
     where m.tenant_id = v_tenant and m.deleted_at is null and m.kind_id = 'human'
       and (tm.id is null or (tm.status in ('active', 'suspended') and tm.deleted_at is null))
       and coalesce(tm.role, case when m.role_id = 'owner' then 'admin' else 'member' end) <> 'requester'   -- ゲストは出さない（K-876・D-155.39・D-155.49）
  ),
  seat as (
    select p.id as member_id, p.primary_scope as scope_id, true as is_primary from people p
    union all
    select sm.member_id, sm.scope_id, false
      from scope_memberships sm join people p on p.id = sm.member_id
     where sm.tenant_id = v_tenant and sm.deleted_at is null and sm.scope_id <> p.primary_scope
  ),
  seats as (
    select st.scope_id, p.id as member_id, p.display_name, p.email, p.role, p.suspended, st.is_primary,
           (select sm.role from scope_memberships sm
             where sm.member_id = p.id and sm.scope_id = st.scope_id and sm.deleted_at is null) as group_role,
           case when st.is_primary then
             coalesce((select jsonb_agg(s2.name order by s2.created_at, s2.id)
                         from scope_memberships sm2 join scopes s2 on s2.id = sm2.scope_id and s2.deleted_at is null
                        where sm2.member_id = p.id and sm2.deleted_at is null and sm2.scope_id <> p.primary_scope),
                      '[]'::jsonb)
           else '[]'::jsonb end as other_groups,
           ps.seen, lu.used
      from seat st
      join people p on p.id = st.member_id
      join tree g on g.id = st.scope_id
      left join lateral (
        select max(s.last_seen_at) as seen from sessions s
         where s.member_id = p.id and s.kind_id = 'bridge' and s.deleted_at is null
      ) ps on true
      left join lateral (
        select max(s.last_seen_at) as used from sessions s
         where s.member_id = p.id and s.kind_id = 'web' and s.deleted_at is null
      ) lu on true
  ),
  inv as (
    select i.id, i.email, i.scope_id, i.role_id as role, i.expires_at,
           ceil(extract(epoch from (i.expires_at - now())) / 86400)::int as left_days, i.created_at
      from invitations i
     where i.tenant_id = v_tenant and i.deleted_at is null and i.revoked_at is null
       and i.accepted_member_id is null and i.expires_at > now() and i.email is not null
       and i.role_id is distinct from 'requester'   -- ゲストの招待は listGuestGroups で読む（K-876）
  )
  select jsonb_build_object(
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'code', g.ticket_prefix, 'name', g.name, 'color_key', g.color,
        'members', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', r.member_id, 'name', r.display_name, 'email', r.email, 'role', r.role,
            'group_role', r.group_role, 'primary', r.is_primary, 'other_groups', r.other_groups,
            'self', r.member_id = v_self, 'suspended', r.suspended,
            'pc', case when r.role in ('viewer', 'requester') then 'none'
                       when r.seen is null then 'never'
                       when r.seen > now() - interval '1 day' then 'ok'
                       else 'away' end,
            'pc_days_away', case when r.role not in ('viewer', 'requester') and r.seen is not null
                                      and r.seen <= now() - interval '1 day'
                                 then floor(extract(epoch from (now() - r.seen)) / 86400)::int end,
            'last_used_at', r.used,
            'last_used_days', case when r.used is null then null
                                   else floor(extract(epoch from (now() - r.used)) / 86400)::int end
          ) order by r.display_name, r.member_id)
          from seats r where r.scope_id = g.id), '[]'::jsonb)
      ) order by g.depth, g.created_at, g.id)
      from tree g), '[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'email', v.email, 'scope_id', v.scope_id, 'role', v.role,
        'expires_at', v.expires_at, 'left_days', v.left_days) order by v.created_at, v.id)
      from inv v), '[]'::jsonb),
    'alerts', '[]'::jsonb,
    'count', (select count(distinct r.member_id) from seats r) + (select count(*) from inv)
  ) into v_out;
  return v_out;
end $$;
