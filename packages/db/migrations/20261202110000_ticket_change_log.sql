-- 20261202110000 チケットの更新の行と証跡を書く 1 つの口（K-1462・D-150.40・D-150.63・D-150.64・D-125.106・D-128.171・関門 C2）
--   ① ticket_messages.actor_kind（誰が：member・ai・system）と、入れる時に埋める引き金
--   ② app.ticket_change_as … 取引の中だけ誰が（kaname.actor）を入れる
--   ③ app.ticket_change_actor … 誰がを決める（kaname.actor ＞ 本人 ＞ 自動の処理）
--   ④ app.ticket_change_log … 更新の行（kind change）と証跡（audit_events）を同じ取引で書く
--   ⑤ 同じ取引の控え（kaname.logged・kaname.audited）と、控えに足す引き金 2 つ
--   ⑥ やり取りの 1 行（app.ticket_timeline_item）：AI・自動の処理の更新の行の actor
--   ⑦ 版の頁（app.ticket_item_rows・app.ticket_item_changes）：書き込み（post）の changes も数える・点に by_kind
--   ⑧ 項目の名前（app.ticket_item_name）に新しい欄
-- どの関数も security definer・search_path に pg_temp・public から外す。④⑤②③ は関門 C2 の中の物で kaname_app に渡さない。
-- 中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形にする。

-- ① 誰が（人・AI・自動の処理）
alter table ticket_messages add column if not exists actor_kind text;
comment on column ticket_messages.actor_kind is '誰が：member（人）・ai（AI・created_by に持ち主）・system（自動の処理）。書かなければ入れる時の引き金が埋める（K-1462）';

-- 前からの書き手（ナレッジの AI の行・確認項目の AI の行・仕組みの行）は列を書かない：kind change で author が null なら ai、ほかは member
create or replace function app.ticket_message_actor_kind() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.actor_kind is null then
    new.actor_kind := case when new.kind = 'change' and new.author_member_id is null then 'ai' else 'member' end;
  end if;
  return new;
end $$;
revoke all on function app.ticket_message_actor_kind() from public;
drop trigger if exists ticket_messages_actor_kind on ticket_messages;
create trigger ticket_messages_actor_kind before insert on ticket_messages
  for each row execute function app.ticket_message_actor_kind();

update ticket_messages
   set actor_kind = case when kind = 'change' and author_member_id is null then 'ai' else 'member' end
 where actor_kind is null;

-- 値の検査と null でない印は not valid で足して確かめてから付ける（K-882 と同じ・G58 Squawk）。もう一度当てても誤りにしない
do $$ begin
  alter table ticket_messages add constraint ticket_messages_actor_kind_ck
    check (actor_kind in ('member', 'ai', 'system')) not valid;
exception when duplicate_object then null;
end $$;
alter table ticket_messages validate constraint ticket_messages_actor_kind_ck;
do $$ begin
  alter table ticket_messages add constraint ticket_messages_actor_kind_nn check (actor_kind is not null) not valid;
exception when duplicate_object then null;
end $$;
alter table ticket_messages validate constraint ticket_messages_actor_kind_nn;
alter table ticket_messages alter column actor_kind set not null;

-- ② 取引の中だけ誰がを入れる。前の値（無ければ空の字）を返す。null で消す
create or replace function app.ticket_change_as(p_kind text, p_member uuid) returns text
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_prev text := coalesce(current_setting('kaname.actor', true), '');
  v text;
begin
  if p_kind is null then
    v := '';
  elsif p_kind = 'member' then
    if p_member is null then
      raise exception 'K-1462: member には人が要る' using errcode = '22023';
    end if;
    v := 'member:' || p_member::text;
  elsif p_kind = 'ai' then
    v := case when p_member is null then 'ai' else 'ai:' || p_member::text end;
  elsif p_kind = 'system' then
    v := 'system';
  else
    raise exception 'K-1462: 誰がは member・ai・system のどれか' using errcode = '22023';
  end if;
  perform set_config('kaname.actor', v, true);
  return v_prev;
end $$;
revoke all on function app.ticket_change_as(text, uuid) from public;

-- ③ 誰がを決める：kaname.actor（読める形）＞ app.user_id()（人）＞ 自動の処理
create or replace function app.ticket_change_actor() returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_raw text := coalesce(current_setting('kaname.actor', true), '');
  c_uuid constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  v_me uuid := app.user_id();
begin
  if v_raw ~* ('^member:' || c_uuid || '$') then
    return jsonb_build_object('kind', 'member', 'member', substr(v_raw, 8)::uuid);
  elsif v_raw ~* ('^ai:' || c_uuid || '$') then
    return jsonb_build_object('kind', 'ai', 'member', substr(v_raw, 4)::uuid);
  elsif v_raw = 'ai' then
    return jsonb_build_object('kind', 'ai', 'member', null::uuid);
  elsif v_raw = 'system' then
    return jsonb_build_object('kind', 'system', 'member', null::uuid);
  elsif v_me is not null then
    return jsonb_build_object('kind', 'member', 'member', v_me);
  end if;
  return jsonb_build_object('kind', 'system', 'member', null::uuid);
end $$;
revoke all on function app.ticket_change_actor() from public;

-- ⑤ 同じ取引の控え（取引の中だけの字・`;<チケット>|<欄>;` と `;<チケット>;` の並び。savepoint を戻すと一緒に戻る）
create or replace function app.ticket_change_logged(p_ticket uuid, p_field text) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(position(';' || p_ticket::text || '|' || p_field || ';' in coalesce(current_setting('kaname.logged', true), '')) > 0, false)
$$;
revoke all on function app.ticket_change_logged(uuid, text) from public;

create or replace function app.ticket_change_audited(p_ticket uuid) returns boolean
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(position(';' || p_ticket::text || ';' in coalesce(current_setting('kaname.audited', true), '')) > 0, false)
$$;
revoke all on function app.ticket_change_audited(uuid) from public;

-- 控えに足す：changes が並びの行（kind change・post）の欄。自動（kaname.change_auto = '1'）の間は足さない
create or replace function app.ticket_change_note_message() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_add text;
begin
  if coalesce(current_setting('kaname.change_auto', true), '') = '1' then
    return null;
  end if;
  if new.kind in ('change', 'post') and jsonb_typeof(new.changes) = 'array' then
    select string_agg(';' || new.ticket_id::text || '|' || (x ->> 'field') || ';', '')
      into v_add
      from jsonb_array_elements(new.changes) x
     where jsonb_typeof(x) = 'object' and jsonb_typeof(x -> 'field') = 'string';
    if v_add is not null then
      perform set_config('kaname.logged', coalesce(current_setting('kaname.logged', true), '') || v_add, true);
    end if;
  end if;
  return null;
end $$;
revoke all on function app.ticket_change_note_message() from public;
drop trigger if exists ticket_messages_change_note on ticket_messages;
create trigger ticket_messages_change_note after insert on ticket_messages
  for each row execute function app.ticket_change_note_message();

-- 控えに足す：チケットを的にした証跡。自動の間は足さない
create or replace function app.ticket_change_note_audit() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if coalesce(current_setting('kaname.change_auto', true), '') = '1' or new.target_id is null then
    return null;
  end if;
  perform set_config('kaname.audited',
    coalesce(current_setting('kaname.audited', true), '') || ';' || new.target_id || ';', true);
  return null;
end $$;
revoke all on function app.ticket_change_note_audit() from public;
drop trigger if exists audit_events_ticket_change_note on audit_events;
create trigger audit_events_ticket_change_note after insert on audit_events
  for each row when (new.target_type = 'tickets') execute function app.ticket_change_note_audit();

-- ④ 更新の行と証跡を書く 1 つの口。書かなければ null・書けば更新の行の id
create or replace function app.ticket_change_log(
  p_ticket uuid, p_changes jsonb, p_body text default null, p_action text default 'ticket.change', p_auto boolean default false
) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  c_uuid constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  v_ctx uuid := app.tenant_id();
  v_raw text := coalesce(current_setting('kaname.actor', true), '');
  v_explicit boolean;
  v_actor jsonb;
  v_kind text;
  v_member uuid;
  t record;
  e jsonb;
  v_changes jsonb;
  v_fields jsonb;
  v_names text;
  v_who text;
  v_id uuid;
  v_prev text;
begin
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' or jsonb_array_length(p_changes) = 0 then
    return null;
  end if;
  for e in select x from jsonb_array_elements(p_changes) x loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'field') is distinct from 'string' or e ->> 'field' = '' then
      raise exception 'K-1462: 更新の行の要素は field（空でない字）を持つ物' using errcode = '22023';
    end if;
  end loop;

  -- 文脈が無い（会社の文脈も読める kaname.actor も無い）書き込みは残さない
  v_explicit := v_raw ~* ('^(member:' || c_uuid || '|ai(:' || c_uuid || ')?|system)$');
  if v_ctx is null and not v_explicit then
    return null;
  end if;
  select k.id, k.tenant_id, k.number into t from tickets k where k.id = p_ticket;   -- 消したチケットにも書く（削除の行）
  if not found then
    return null;
  end if;

  v_actor := app.ticket_change_actor();
  v_kind := v_actor ->> 'kind';
  v_member := (v_actor ->> 'member')::uuid;
  if v_kind = 'member' and v_explicit then
    -- 人の寄せ：その人か、同じログインの人のうちチケットの会社の人（PC を外す口が別の会社の文脈で呼ぶ道）
    select m.id into v_member
      from members m
     where m.tenant_id = t.tenant_id and m.deleted_at is null
       and m.id in (select a from app.account_members(v_member) a)
     order by (m.id = v_member) desc, m.id
     limit 1;
    if v_member is null then
      return null;
    end if;
  elsif v_ctx is not null and v_ctx <> t.tenant_id then
    return null;
  end if;

  -- 自動：同じ取引で別の書き手が残した欄は外す
  if p_auto then
    select coalesce(jsonb_agg(x order by o), '[]'::jsonb) into v_changes
      from jsonb_array_elements(p_changes) with ordinality a(x, o)
     where not app.ticket_change_logged(t.id, x ->> 'field');
    if jsonb_array_length(v_changes) = 0 then
      return null;
    end if;
  else
    v_changes := p_changes;
  end if;

  select string_agg(app.ticket_item_name(x ->> 'field'), '・' order by o), jsonb_agg(x ->> 'field' order by o)
    into v_names, v_fields
    from jsonb_array_elements(v_changes) with ordinality a(x, o);
  v_who := case v_kind
             when 'member' then coalesce(app.member_name(v_member), '自分')
             when 'ai' then case when v_member is null then 'AI' else coalesce(app.member_name(v_member), '自分') || 'のAI' end
             else '自動の処理'
           end;

  if p_auto then
    v_prev := coalesce(current_setting('kaname.change_auto', true), '');
    perform set_config('kaname.change_auto', '1', true);
  end if;
  insert into ticket_messages (tenant_id, ticket_id, author_member_id, kind, body, changes, actor_kind,
                               created_by, updated_by, guest_visible, created_at, updated_at)
    values (t.tenant_id, t.id, case when v_kind = 'member' then v_member end, 'change',
            coalesce(p_body, v_who || ' が' || v_names || 'を変えた'), v_changes, v_kind,
            v_member, v_member, false, clock_timestamp(), clock_timestamp())
    returning id into v_id;
  if not (p_auto and app.ticket_change_audited(t.id)) then
    insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload, created_by)
      values (t.tenant_id, v_member,
              case v_kind when 'member' then 'member' when 'ai' then 'bridge' else 'system' end,
              coalesce(p_action, 'ticket.change'), 'tickets', t.id::text, 'C2',
              jsonb_build_object('number', t.number, 'fields', v_fields, 'by', v_kind), v_member);
  end if;
  if p_auto then
    perform set_config('kaname.change_auto', v_prev, true);
  end if;
  return v_id;
end $$;
revoke all on function app.ticket_change_log(uuid, jsonb, text, text, boolean) from public;

-- ⑧ 項目の名前（20261122093300 の物に新しい欄を足す）。戻せる印（ticket_item_restorable）は else の「この項目は戻せません」のまま
create or replace function app.ticket_item_name(p_field text) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select case p_field
    when 'due_on' then '期限'
    when 'start_on' then '開始日'
    when 'priority' then '優先度'
    when 'assignee' then '担当者'
    when 'stage' then '状態'
    when 'parent' then '親'
    when 'estimate_minutes' then '予定時間'
    when 'actual_minutes' then '実績時間'
    when 'hold_reason' then '保留の理由'
    when 'resume_condition' then '再開の条件'
    when 'scope' then 'グループ'
    when 'title' then '題名'
    when 'kind' then '種別'
    when 'created' then '作成'
    when 'deleted' then '削除'
    when 'link' then 'リンク'
    when 'guest_share' then 'ゲストへの共有'
    when 'delegated_to_clone' then 'AI に任せる印'
    when 'no_spec_reason' then '仕様を書かない訳'
    else coalesce(
      case when p_field ~* '^field:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           then (select c.name from custom_fields c where c.id = substr(p_field, 7)::uuid and c.tenant_id = app.tenant_id())
      end, p_field)
  end
$$;
revoke all on function app.ticket_item_name(text) from public;
grant execute on function app.ticket_item_name(text) to kaname_app;

-- ⑦ 版の頁の点にする欄か（rows と changes の両方がここを読む）
create or replace function app.ticket_item_point_field(p_field text) returns boolean
language sql immutable security definer set search_path = public, app, pg_temp as $$
  select p_field is not null and p_field not in (
    'body', 'test_spec', 'item_restore', 'created', 'deleted', 'link', 'guest_share', 'delegated_to_clone', 'no_spec_reason')
$$;
revoke all on function app.ticket_item_point_field(text) from public;

-- ⑦ 項目の更新の行（kind change と、書き込み post の changes。post は消した書き込みも数える）を作った日時・id の順に 1 から数える。
--   返す列が変わる（by_kind を足す）ので消してから作る。呼ぶ側（ticket_item_changes・ticket_item_restore）は plpgsql の中で名前で呼ぶ
-- squawk-ignore ban-drop-function
drop function if exists app.ticket_item_rows(uuid);
create function app.ticket_item_rows(p_ticket uuid)
returns table (k int, made_at timestamptz, who uuid, changes jsonb, by_kind text)
language sql stable security definer set search_path = public, app, pg_temp as $$
  select (row_number() over (order by m.created_at, m.id))::int, m.created_at,
         case m.actor_kind when 'member' then m.author_member_id when 'ai' then m.created_by end,
         m.changes, m.actor_kind
    from ticket_messages m
   where m.ticket_id = p_ticket and m.tenant_id = app.tenant_id()
     and ((m.kind = 'change' and m.deleted_at is null) or m.kind = 'post')
     and jsonb_typeof(m.changes) = 'array'
     and exists (select 1 from jsonb_array_elements(m.changes) c where app.ticket_item_point_field(c ->> 'field'))
$$;
revoke all on function app.ticket_item_rows(uuid) from public;

-- ⑦ 項目の変更の点（20261122093300 の物に by_kind を足し、by_ai は ai のときだけ・AI の点の by は持ち主）
create or replace function app.ticket_item_changes(p_ticket uuid, p_from int, p_to int) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  t tickets%rowtype;
  v_max int;
  v_to int;
  v_from int;
  v_pts jsonb;
  v_trunc boolean;
  v_diff jsonb := '[]'::jsonb;
begin
  if v_tenant is null or app.user_id() is null or not app.member_ok() then
    return jsonb_build_object('error', 'forbidden');
  end if;
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant and deleted_at is null;
  if not found or not app.ticket_visible(t.id) then
    return jsonb_build_object('error', 'not_found');
  end if;
  select count(*)::int + 1 into v_max from app.ticket_item_rows(t.id);
  v_to := coalesce(p_to, v_max);
  v_from := coalesce(p_from, case when v_to > 1 then v_to - 1 end);
  if v_to < 1 or v_to > v_max or (v_from is not null and (v_from < 1 or v_from > v_max)) then
    return jsonb_build_object('error', 'not_found');
  end if;
  with pts as (
    -- 作成の点 1：作った人が在れば人・無ければ AI（今までの出し方のまま）
    select 1 as n, t.created_at as at_, t.created_by as who,
           case when t.created_by is null then 'ai' else 'member' end as by_kind, '作成'::text as summary
    union all
    select r.k + 1, r.made_at, r.who, r.by_kind,
           (select string_agg(app.ticket_item_name(e.c ->> 'field'), '・' order by e.ord) || 'を変えた'
              from jsonb_array_elements(r.changes) with ordinality as e(c, ord)
             where app.ticket_item_point_field(e.c ->> 'field'))
      from app.ticket_item_rows(t.id) r
  ), top as (
    select p.*, row_number() over (order by p.n desc) as rn from pts p order by p.n desc limit 201
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'n', top.n,
           'at', top.at_,
           'by', case when top.who is null then null
                      else jsonb_build_object('id', top.who, 'name', coalesce(app.member_name(top.who), '自分')) end,
           'by_ai', top.by_kind = 'ai',
           'by_kind', top.by_kind,
           'summary', top.summary) order by top.n desc) filter (where top.rn <= 200), '[]'::jsonb),
         coalesce(bool_or(top.rn > 200), false)
    into v_pts, v_trunc
    from top;
  if v_from is not null then
    with el as (
      select r.k, e.ord, e.c ->> 'field' as field,
             coalesce(e.c -> 'from', 'null'::jsonb) as f, coalesce(e.c -> 'to', 'null'::jsonb) as t_,
             e.c -> 'raw_from' as rf, e.c -> 'raw_to' as rt
        from app.ticket_item_rows(t.id) r, jsonb_array_elements(r.changes) with ordinality as e(c, ord)
       where r.k >= least(v_from, v_to) and r.k <= greatest(v_from, v_to) - 1
         and app.ticket_item_point_field(e.c ->> 'field')
    ), g as (
      select field,
             (array_agg(f order by k, ord))[1] as first_from,
             (array_agg(t_ order by k desc, ord desc))[1] as last_to,
             (array_agg(rf order by k, ord))[1] as first_rf,
             (array_agg(rt order by k desc, ord desc))[1] as last_rt,
             min(k * 100000 + ord) as pos
        from el group by field
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'field', g.field,
             'name', app.ticket_item_name(g.field),
             'from', case when v_from <= v_to then g.first_from else g.last_to end,
             'to', case when v_from <= v_to then g.last_to else g.first_from end,
             'raw_from', case when v_from <= v_to then g.first_rf else g.last_rt end,
             'raw_to', case when v_from <= v_to then g.last_rt else g.first_rf end,
             'restorable', app.ticket_item_restorable(g.field) is null,
             'why', app.ticket_item_restorable(g.field)) order by g.pos), '[]'::jsonb)
      into v_diff
      from g
     where g.first_from is distinct from g.last_to;
  end if;
  return jsonb_build_object('points', v_pts, 'from', v_from, 'to', v_to, 'diff', v_diff, 'truncated', v_trunc);
end $$;
revoke all on function app.ticket_item_changes(uuid, int, int) from public;
grant execute on function app.ticket_item_changes(uuid, int, int) to kaname_app;

-- ⑥ やり取りの 1 行（20261127094200 の物に、AI・自動の処理の更新の行の actor の決め方だけを足す。人の行の鍵は今のまま）
create or replace function app.ticket_timeline_item(p_message uuid, p_seen timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  r ticket_messages%rowtype; v_me uuid := app.user_id(); v_scope uuid; v_kind text; v_stars jsonb; v_msg jsonb := null;
begin
  select * into r from ticket_messages where id = p_message and tenant_id = app.tenant_id();
  if r.id is null then return null; end if;
  v_kind := case when r.kind = 'post' and r.deleted_at is not null then 'deleted' else r.kind end;
  if v_kind in ('post', 'system') then
    select t.scope_id into v_scope from tickets t where t.id = r.ticket_id;
    v_stars := case when jsonb_typeof(r.reactions->'star') = 'array' then r.reactions->'star' else '[]'::jsonb end;
    v_msg := jsonb_build_object(
      'body', r.body,
      'mentions', app.ticket_timeline_whos(r.mentions),
      'notified', app.ticket_timeline_whos(r.notify_member_ids),
      'quote', case when r.quote_of_id is not null or r.quote_text is not null
                    then jsonb_build_object('id', r.quote_of_id, 'excerpt', r.quote_text) end,
      'edited_at', r.edited_at,
      'stars', jsonb_array_length(v_stars),
      'starred', v_me is not null and v_stars ? v_me::text,
      'is_new', r.kind = 'post' and r.author_member_id is distinct from v_me and (p_seen is null or r.created_at > p_seen),
      'decided', app.ticket_message_decided(r.id),
      'can_edit', r.kind = 'post' and r.author_member_id = v_me,
      'can_delete', r.kind = 'post' and (r.author_member_id = v_me or app.manages_scope(v_scope)))
      -- K-882：依頼から来た書き込み（K-894 が入れる）にだけ鍵 from_request を足す（ほかの行の鍵は今のまま）
      || case when r.from_request then jsonb_build_object('from_request', true) else '{}'::jsonb end;
  end if;
  return jsonb_build_object(
    'id', r.id,
    'kind', v_kind,
    'at', r.created_at,
    -- K-1462：AI の更新の行は持ち主に by ai（持ち主が無ければ null）・自動の処理の行は { by: system }
    'actor', case
               when r.kind = 'change' and r.actor_kind = 'ai'
                 then app.ticket_timeline_who(r.created_by) || jsonb_build_object('by', 'ai')
               when r.kind = 'change' and r.actor_kind = 'system'
                 then jsonb_build_object('by', 'system')
               else app.ticket_timeline_who(case when r.kind = 'system' then r.created_by else r.author_member_id end)
             end,
    'message', v_msg,
    'changes', r.changes,
    'run', null,
    'deleted', case when v_kind = 'deleted' then jsonb_build_object(
                 'by', app.ticket_timeline_who(r.deleted_by),
                 'author', app.ticket_timeline_who(r.author_member_id),
                 'by_manager', r.deleted_by is distinct from r.author_member_id) end);
end $$;
revoke all on function app.ticket_timeline_item(uuid, timestamptz) from public;
