-- 20261224121000 静かにする時間を曜日・時刻・祝日で自由に選ぶ形にする（K-1593・D-192.11・D-154.60 を改める・関門 C2）
--
-- 前の形：notification_settings.quiet_hours（0075）は { "preset": "weekdays_night_weekend" | "every_night" | "weekend_only" | "off" } だけ。
-- 新しい形：{ "night": { "start": "HH:MM", "end": "HH:MM" } | null, "off_days": ["mon".."sun"], "holidays": boolean }。
--   night は毎日の夜の枠（30 分きざみ・終わりが始まりより前は翌日まで）。off_days の曜日と（holidays が真なら）祝日は一日中。
--   形の確かめは口（apps/api/src/features/F10/me/notify.ts）。祝日の暦の出どころと、読んでメールを止める側（F7・K-67）はまだ決めていない。
--
-- ① app.quiet_hours_from_preset(p jsonb) returns jsonb：前の型 → 新しい形（口の QUIET_FROM_PRESET と同じ表）。
--      weekdays_night_weekend → 20:00〜08:00 と sat・sun ／ every_night → 20:00〜08:00 だけ ／ weekend_only → sat・sun だけ ／
--      off → 何も止めない。preset の無い値（{}）・知らない preset は既定（weekdays_night_weekend と同じ値）。新しい形の値（night の鍵を持つ）はそのまま
-- ② 今の行を ① で書き換える（preset を持つ行と空の {}）
-- ③ 列の既定と、me_notify_update（行を初めて作るとき）・me_notify_copy（写し元に行が無いとき）の既定を新しい形にする（本体は 20261126003700 と同じ）
--
-- 関数はどれも search_path に pg_temp。① は移しと試験が読むだけ（public から外す）

create or replace function app.quiet_hours_from_preset(p jsonb) returns jsonb
language sql immutable set search_path = public, app, pg_temp as $$
  select case
    when p ? 'night' then p
    when p ->> 'preset' = 'every_night'
      then '{"night": {"start": "20:00", "end": "08:00"}, "off_days": [], "holidays": false}'::jsonb
    when p ->> 'preset' = 'weekend_only'
      then '{"night": null, "off_days": ["sat", "sun"], "holidays": false}'::jsonb
    when p ->> 'preset' = 'off'
      then '{"night": null, "off_days": [], "holidays": false}'::jsonb
    else '{"night": {"start": "20:00", "end": "08:00"}, "off_days": ["sat", "sun"], "holidays": false}'::jsonb
  end
$$;
revoke all on function app.quiet_hours_from_preset(jsonb) from public;

update notification_settings
   set quiet_hours = app.quiet_hours_from_preset(quiet_hours)
 where not (quiet_hours ? 'night');

alter table notification_settings
  alter column quiet_hours set default '{"night": {"start": "20:00", "end": "08:00"}, "off_days": ["sat", "sun"], "holidays": false}'::jsonb;

create or replace function app.me_notify_update(p_tenant uuid, p_patch jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := coalesce(p_tenant, app.tenant_id());
  v_member uuid;
  v_ev jsonb;
  v_ch text;
begin
  if app.tenant_id() is null or app.user_id() is null then
    raise exception 'ワークスペースの文脈が無い' using errcode = 'insufficient_privilege';
  end if;
  if not app.me_notify_usable() then
    return jsonb_build_object('error', 'forbidden');
  end if;
  v_member := app.me_notify_member(v_tenant);
  if v_member is null then
    return null;
  end if;
  if p_patch ?| array['email_digest', 'quiet_hours', 'paused_until', 'urgent_override'] then
    insert into notification_settings as s (tenant_id, member_id, email_digest, quiet_hours, paused_until, urgent_override, created_by, updated_by)
    values (v_tenant, v_member,
            coalesce((p_patch ->> 'email_digest')::boolean, true),
            coalesce(p_patch -> 'quiet_hours', '{"night": {"start": "20:00", "end": "08:00"}, "off_days": ["sat", "sun"], "holidays": false}'::jsonb),
            (p_patch ->> 'paused_until')::timestamptz,
            coalesce(p_patch -> 'urgent_override', '["approval_due_today", "clone_stopped"]'::jsonb),
            v_member, v_member)
    on conflict (tenant_id, member_id) do update set
      email_digest = case when p_patch ? 'email_digest' then excluded.email_digest else s.email_digest end,
      quiet_hours = case when p_patch ? 'quiet_hours' then excluded.quiet_hours else s.quiet_hours end,
      paused_until = case when p_patch ? 'paused_until' then excluded.paused_until else s.paused_until end,
      urgent_override = case when p_patch ? 'urgent_override' then excluded.urgent_override else s.urgent_override end,
      deleted_at = null,
      updated_at = now(),
      updated_by = v_member;
  end if;
  for v_ev in select e from jsonb_array_elements(coalesce(p_patch -> 'events', '[]'::jsonb)) e loop
    foreach v_ch in array array['bell', 'mail'] loop
      if v_ev ? v_ch then
        insert into notification_preferences as p (tenant_id, member_id, event_kind_id, channel_id, enabled, created_by, updated_by)
        values (v_tenant, v_member, v_ev ->> 'key', v_ch, (v_ev ->> v_ch)::boolean, v_member, v_member)
        on conflict (tenant_id, member_id, event_kind_id, channel_id) where deleted_at is null and member_id is not null
        do update set enabled = excluded.enabled, updated_at = now(), updated_by = v_member;
      end if;
    end loop;
  end loop;
  return app.me_notify_read(v_tenant);
end $$;
revoke all on function app.me_notify_update(uuid, jsonb) from public;
grant execute on function app.me_notify_update(uuid, jsonb) to kaname_app;

create or replace function app.me_notify_copy(p_from uuid, p_to uuid[]) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_from uuid;
  v_to uuid;
  v_target uuid;
  v_src notification_settings%rowtype;
begin
  if app.tenant_id() is null or app.user_id() is null then
    raise exception 'ワークスペースの文脈が無い' using errcode = 'insufficient_privilege';
  end if;
  if not app.me_notify_usable() then
    return jsonb_build_object('error', 'forbidden');
  end if;
  if p_from = any(p_to) then
    return jsonb_build_object('error', 'same');
  end if;
  v_from := app.me_notify_member(p_from);
  if v_from is null or exists (select 1 from unnest(p_to) t(id) where app.me_notify_member(t.id) is null) then
    return jsonb_build_object('error', 'not_found');
  end if;
  select * into v_src from notification_settings s
   where s.tenant_id = p_from and s.member_id = v_from and s.deleted_at is null;
  foreach v_to in array p_to loop
    v_target := app.me_notify_member(v_to);
    insert into notification_settings as s (tenant_id, member_id, email_digest, quiet_hours, urgent_override, created_by, updated_by)
    values (v_to, v_target,
            coalesce(v_src.email_digest, true),
            coalesce(v_src.quiet_hours, '{"night": {"start": "20:00", "end": "08:00"}, "off_days": ["sat", "sun"], "holidays": false}'::jsonb),
            coalesce(v_src.urgent_override, '["approval_due_today", "clone_stopped"]'::jsonb),
            v_target, v_target)
    on conflict (tenant_id, member_id) do update set
      email_digest = excluded.email_digest,
      quiet_hours = excluded.quiet_hours,
      urgent_override = excluded.urgent_override,
      deleted_at = null,
      updated_at = now(),
      updated_by = v_target;
    update notification_preferences p set deleted_at = now(), updated_by = v_target
     where p.tenant_id = v_to and p.member_id = v_target and p.deleted_at is null;
    insert into notification_preferences (tenant_id, member_id, event_kind_id, channel_id, enabled, created_by, updated_by)
    select v_to, v_target, p.event_kind_id, p.channel_id, p.enabled, v_target, v_target
      from notification_preferences p
     where p.tenant_id = p_from and p.member_id = v_from and p.deleted_at is null;
  end loop;
  return jsonb_build_object('ok', true, 'copied_to', to_jsonb(p_to));
end $$;
revoke all on function app.me_notify_copy(uuid, uuid[]) from public;
grant execute on function app.me_notify_copy(uuid, uuid[]) to kaname_app;
