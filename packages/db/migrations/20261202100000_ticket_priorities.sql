-- 20261202100000 優先度のマスタ（v1.0.4 K-1422・代表の答え answer=08ef99a9aba9・D-150.62・関門 C2）
--   ① 表 ticket_priorities（会社ごと・key・名前・色・印・理由の必須・並び）。行は直に消さず key も変えない（deleted_at だけ）
--   ② 既定の 3 段（高・中・低）を入れる app.ticket_priority_basics と、会社ができたときの引き金・今の会社へ入れる
--   ③ tickets の priority の check 2 つ（mid・high だけ／高は理由）を外し、守りの引き金 tickets_priority_guard に替える
--   ④ app.ticket_priority_counts()：段ごとの消していないチケットの数（edit を持つ人にだけ・行の守りの外で数える）
--   ⑤ 権限の種類 target_kinds と管理者の束（0080 の決まり）
--   もう 1 度当てても壊れない（if not exists・create or replace・drop trigger if exists）。begin／commit は書かない。

-- ① 表
create table if not exists ticket_priorities (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  key text not null check (key ~ '^[a-z0-9-]{1,40}$'),
  name text not null check (length(btrim(name, E' \t\r\n　')) between 1 and 20),
  color_key text not null check (color_key in ('danger', 'neutral', 'indigo', 'teal', 'amber', 'coral', 'sage', 'plum', 'lavender', 'teal-light')),
  dir text not null check (dir in ('up2', 'up', 'flat', 'down')),
  reason_required boolean not null default false,
  position int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  check (not (key = 'mid' and reason_required)),          -- 既定の段は理由を必須にできない（D-150.62）
  check (not (key = 'mid' and deleted_at is not null))    -- 既定の段は消せない（作る関数の coalesce(…, 'mid') が落ちない）
);
create unique index if not exists ticket_priorities_key_uq on ticket_priorities (tenant_id, key);
create unique index if not exists ticket_priorities_name_uq on ticket_priorities (tenant_id, name) where deleted_at is null;
create index if not exists ticket_priorities_position_idx on ticket_priorities (tenant_id, position);

drop trigger if exists ticket_priorities_updated_at on ticket_priorities;
create trigger ticket_priorities_updated_at before update on ticket_priorities
  for each row execute function app.set_updated_at();

-- 行は直に消さず key も変えない（チケットが指す key を無くさない・変えない。外部キーの代わり）
create or replace function app.ticket_priority_no_delete() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if tg_op = 'DELETE' or new.key is distinct from old.key then
    raise exception '優先度の段の行は消せず key も変えられない（消した印を付ける）' using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function app.ticket_priority_no_delete() from public;
drop trigger if exists ticket_priorities_no_delete on ticket_priorities;
create trigger ticket_priorities_no_delete before delete or update of key on ticket_priorities
  for each row execute function app.ticket_priority_no_delete();

-- ② 既定の 3 段（何度流しても増えない：key が在れば入れない）
create or replace function app.ticket_priority_basics(t uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  insert into ticket_priorities (tenant_id, key, name, color_key, dir, reason_required, position)
  values (t, 'high', '高', 'danger', 'up', true, 10),
         (t, 'mid', '中', 'amber', 'flat', false, 20),
         (t, 'low', '低', 'neutral', 'down', false, 30)
  on conflict (tenant_id, key) do nothing;
end
$$;
revoke all on function app.ticket_priority_basics(uuid) from public;

create or replace function app.ticket_priority_basics_on_tenant() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_priority_basics(new.id);
  return new;
end
$$;
revoke all on function app.ticket_priority_basics_on_tenant() from public;
drop trigger if exists tenants_priority_basics on tenants;
create trigger tenants_priority_basics after insert on tenants
  for each row execute function app.ticket_priority_basics_on_tenant();

do $$ declare r record; begin
  for r in select id from tenants loop
    perform app.ticket_priority_basics(r.id);
  end loop;
end $$;

-- ③ tickets の守り：前の check（名前の無い自動の名前）を定義の字で探して落とす
do $$ declare r record; begin
  for r in select conname from pg_constraint
            where conrelid = 'public.tickets'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%priority%' loop
    execute format('alter table tickets drop constraint %I', r.conname);
  end loop;
end $$;
create index if not exists tickets_priority_idx on tickets (tenant_id, priority);

-- 優先度か理由を書いたときだけ見る（題名など別の列だけの更新は通る＝後で段を理由の必須にしても今のチケットは残る）。
--   段の行を for share で読み、段を消す取引が終わるまで待つ（消した段の key のチケットが移しから漏れない）
create or replace function app.ticket_priority_guard() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_required boolean;
begin
  select p.reason_required into v_required
    from ticket_priorities p
   where p.tenant_id = new.tenant_id and p.key = new.priority and p.deleted_at is null
     for share;
  if not found then
    raise exception '優先度の段が無い' using errcode = '23503';
  end if;
  if v_required and coalesce(length(btrim(new.priority_reason, E' \t\r\n　')), 0) = 0 then
    raise exception '優先度の理由が要る（理由を必須にする段）' using errcode = '23514';
  end if;
  return new;
end
$$;
revoke all on function app.ticket_priority_guard() from public;
drop trigger if exists tickets_priority_guard on tickets;
create trigger tickets_priority_guard before insert or update of priority, priority_reason on tickets
  for each row execute function app.ticket_priority_guard();

-- ④ 段の key ごとの消していないチケットの数（今の会社・行の守りの外）。edit を持たない人には 1 行も返さない
create or replace function app.ticket_priority_counts() returns table (priority text, ticket_count bigint)
language sql stable security definer set search_path = public, app, pg_temp as $$
  select t.priority, count(*)
    from tickets t
   where t.tenant_id = app.tenant_id()
     and t.deleted_at is null
     and has_permission(app.user_id(), 'ticket_priorities', null, 'edit')
   group by t.priority
$$;
revoke all on function app.ticket_priority_counts() from public;
grant execute on function app.ticket_priority_counts() to kaname_app;

-- ⑤ 権限の種類と管理者の束（0080 の決まり）
insert into target_kinds (key, label) values ('ticket_priorities', 'ticket_priorities') on conflict do nothing;
select app.refresh_role_bundle_defaults();
do $$ declare r record; begin
  for r in select tenant_id, member_id from tenant_memberships where deleted_at is null loop
    perform app.apply_role_bundles(r.tenant_id, r.member_id);
  end loop;
end $$;
