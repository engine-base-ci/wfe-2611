-- 20261202130000 節目のマスタ（v1.0.4 K-1490・決める人の答え answer=64c4dc682019・D-128.210・D-128.211・D-125.169・関門 C2）
--   ① 表 ticket_milestones（会社ごと・名前・期日・説明・並び）。会社ができても行は入れない（0 件から始まる）。行は直に消さない（deleted_at だけ）
--   ② 列 tickets.milestone_id（null 可・外部キー）と守りの引き金 tickets_milestone_guard（同じ会社の消していない節目だけ）
--   ③ 取引の終わりの引き金 tickets_change_milestone：節目を変えたら K-1462 の app.ticket_change_log が更新の行（欄 milestone）と証跡を残す
--   ④ 項目の名前 app.ticket_item_name に milestone＝節目 を足して作り直す（K-1462 の版〔20261202110000 の ⑧〕の行は落とさない）
--   ⑤ app.ticket_milestone_counts()：節目ごとの消していないチケットの数（edit を持つ人にだけ・行の守りの外で数える）
--   ⑥ 権限の種類 target_kinds と管理者の束（0080 の決まり）
--   もう 1 度当てても壊れない（if not exists・create or replace・drop trigger if exists）。begin／commit は書かない。

-- ① 表
create table if not exists ticket_milestones (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  name text not null check (length(btrim(name, E' \t\r\n　')) between 1 and 40),
  due_on date not null,
  description text check (description is null or char_length(description) <= 500),
  position int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz
);
create unique index if not exists ticket_milestones_name_uq on ticket_milestones (tenant_id, name) where deleted_at is null;
create index if not exists ticket_milestones_position_idx on ticket_milestones (tenant_id, position);

drop trigger if exists ticket_milestones_updated_at on ticket_milestones;
create trigger ticket_milestones_updated_at before update on ticket_milestones
  for each row execute function app.set_updated_at();

-- 行は直に消さない（消した印 deleted_at だけ。チケットが指す節目を無くさない）
create or replace function app.ticket_milestone_no_delete() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  raise exception '節目の行は消せない（消した印を付ける）' using errcode = '22023';
end
$$;
revoke all on function app.ticket_milestone_no_delete() from public;
drop trigger if exists ticket_milestones_no_delete on ticket_milestones;
create trigger ticket_milestones_no_delete before delete on ticket_milestones
  for each row execute function app.ticket_milestone_no_delete();

-- ② tickets の列・索引・守り
alter table tickets add column if not exists milestone_id uuid references ticket_milestones(id);
create index if not exists tickets_milestone_idx on tickets (tenant_id, milestone_id) where milestone_id is not null;

-- 同じ会社の消していない節目でなければ断る（別の会社・消した・無い id は同じ答え。無い id も外部キーより先にここで断る）。
--   節目の列を書いたときだけ見る（題名など別の列だけの更新は通る＝後で節目を消しても今のチケットは残る）
create or replace function app.ticket_milestone_guard() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.milestone_id is not null and not exists (
    select 1 from ticket_milestones m
     where m.id = new.milestone_id and m.tenant_id = new.tenant_id and m.deleted_at is null
  ) then
    raise exception '節目が無い' using errcode = '23503';
  end if;
  return new;
end
$$;
revoke all on function app.ticket_milestone_guard() from public;
drop trigger if exists tickets_milestone_guard on tickets;
create trigger tickets_milestone_guard before insert or update of milestone_id on tickets
  for each row execute function app.ticket_milestone_guard();

-- ③ 節目を変えたら更新の行（K-1464 の引き金の作り）。名前は消した節目も引く（deleted_at で絞らない）・null は null
create or replace function app.ticket_change_milestone_row() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if old.milestone_id is not distinct from new.milestone_id or new.deleted_at is not null then
    return null;
  end if;
  perform app.ticket_change_log(
    new.id,
    jsonb_build_array(jsonb_build_object(
      'field', 'milestone',
      'from', (select m.name from ticket_milestones m where m.id = old.milestone_id),
      'to', (select m.name from ticket_milestones m where m.id = new.milestone_id),
      'raw_from', old.milestone_id,
      'raw_to', new.milestone_id)),
    null, 'ticket.change', true);
  return null;
end
$$;
revoke all on function app.ticket_change_milestone_row() from public;

-- 取引の終わりに走る（誰がは取引の終わりの kaname.actor・無ければ本人・無ければ system。K-1462）
drop trigger if exists tickets_change_milestone on tickets;
create constraint trigger tickets_change_milestone
  after update of milestone_id on tickets
  deferrable initially deferred
  for each row execute function app.ticket_change_milestone_row();

-- ④ 項目の名前（K-1462 の版に milestone＝節目 を足す）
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
    when 'milestone' then '節目'
    else coalesce(
      case when p_field ~* '^field:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           then (select c.name from custom_fields c where c.id = substr(p_field, 7)::uuid and c.tenant_id = app.tenant_id())
      end, p_field)
  end
$$;
revoke all on function app.ticket_item_name(text) from public;
grant execute on function app.ticket_item_name(text) to kaname_app;

-- ⑤ 節目ごとの消していないチケットの数（今の会社・行の守りの外）。edit を持たない人には 1 行も返さない
create or replace function app.ticket_milestone_counts() returns table (milestone_id uuid, ticket_count bigint)
language sql stable security definer set search_path = public, app, pg_temp as $$
  select t.milestone_id, count(*)
    from tickets t
   where t.tenant_id = app.tenant_id()
     and t.deleted_at is null
     and t.milestone_id is not null
     and has_permission(app.user_id(), 'ticket_milestones', null, 'edit')
   group by t.milestone_id
$$;
revoke all on function app.ticket_milestone_counts() from public;
grant execute on function app.ticket_milestone_counts() to kaname_app;

-- ⑥ 権限の種類と管理者の束（0080 の決まり）
insert into target_kinds (key, label) values ('ticket_milestones', 'ticket_milestones') on conflict do nothing;
select app.refresh_role_bundle_defaults();
do $$ declare r record; begin
  for r in select tenant_id, member_id from tenant_memberships where deleted_at is null loop
    perform app.apply_role_bundles(r.tenant_id, r.member_id);
  end loop;
end $$;
