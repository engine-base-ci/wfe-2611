-- 20261202110100 チケットの段と旗の変更を、どの道でも取引の終わりの引き金が更新の行と証跡に残す（K-1463・関門 C2・answer=dfc2e6da006c・D-128.171）
--   ① 引き金 tickets_change_stage（after update of stage_id, delegated_to_clone, no_spec_reason・deferrable initially deferred・行ごと）：
--      変わった物だけを stage → delegated_to_clone → no_spec_reason の順に並べ、app.ticket_change_log(id, 並び, null, 'ticket.change', true)（K-1462）に渡す。
--      誰がは取引の終わりの kaname.actor（無ければ本人・無ければ system）。同じ取引で手で書いた欄と証跡は K-1462 の控えが外す。
--   ② AI と裏の処理の入口 9 つ：中身は写さず、名前を <名前>_inner に替えて包む。包みは頭で app.ticket_change_as で誰がを入れ、戻さない
--      （引き金は取引の終わりの値を読む）。bridge_finish_job → ai（仕事の人）・device_revoke → member（外す PC の持ち主）・ほか 7 つ → system。
--      読む口の app.ticket_execute_sweep_read（0104・security invoker）は包まない。
--   ③ 行を自分で書く関数（進む段・開き直す・書き込みと一緒の段）は変えない。列も表も足さない。もう 1 度当てても壊れない。

-- ① 段と旗の変更を取引の終わりに残す引き金
create or replace function app.ticket_change_stage_row() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_changes jsonb := '[]'::jsonb; v_from ticket_stages%rowtype; v_to ticket_stages%rowtype;
begin
  if old.stage_id is distinct from new.stage_id then
    select * into v_from from ticket_stages where id = old.stage_id;
    select * into v_to from ticket_stages where id = new.stage_id;
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'stage', 'from', v_from.name, 'to', v_to.name, 'raw_from', v_from.key, 'raw_to', v_to.key));
  end if;
  if old.delegated_to_clone is distinct from new.delegated_to_clone then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'delegated_to_clone', 'from', old.delegated_to_clone, 'to', new.delegated_to_clone));
  end if;
  if old.no_spec_reason is distinct from new.no_spec_reason then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'no_spec_reason', 'from', old.no_spec_reason, 'to', new.no_spec_reason));
  end if;
  if jsonb_array_length(v_changes) > 0 then
    perform app.ticket_change_log(new.id, v_changes, null, 'ticket.change', true);
  end if;
  return null;
end $$;
revoke all on function app.ticket_change_stage_row() from public;

drop trigger if exists tickets_change_stage on tickets;
create constraint trigger tickets_change_stage after update of stage_id, delegated_to_clone, no_spec_reason on tickets
  deferrable initially deferred for each row execute function app.ticket_change_stage_row();

-- ② 入口 9 つ：名前を替えた中身は口の接続に渡さない
do $$ begin
  if to_regprocedure('app.bridge_finish_job_inner(uuid, uuid, text, text, text, text)') is null then
    alter function app.bridge_finish_job(uuid, uuid, text, text, text, text) rename to bridge_finish_job_inner;
  end if;
  if to_regprocedure('app.bridge_take_job_inner(uuid, boolean)') is null then
    alter function app.bridge_take_job(uuid, boolean) rename to bridge_take_job_inner;
  end if;
  if to_regprocedure('app.bridge_sweep_orphans_inner(uuid)') is null then
    alter function app.bridge_sweep_orphans(uuid) rename to bridge_sweep_orphans_inner;
  end if;
  if to_regprocedure('app.ticket_execute_sweep_inner(uuid)') is null then
    alter function app.ticket_execute_sweep(uuid) rename to ticket_execute_sweep_inner;
  end if;
  if to_regprocedure('app.ticket_execute_sweep_mine_inner()') is null then
    alter function app.ticket_execute_sweep_mine() rename to ticket_execute_sweep_mine_inner;
  end if;
  if to_regprocedure('app.ticket_execute_expire_inner(uuid)') is null then
    alter function app.ticket_execute_expire(uuid) rename to ticket_execute_expire_inner;
  end if;
  if to_regprocedure('app.dry_run_expire_inner(uuid)') is null then
    alter function app.dry_run_expire(uuid) rename to dry_run_expire_inner;
  end if;
  if to_regprocedure('app.handover_overdue_sweep_inner()') is null then
    alter function app.handover_overdue_sweep() rename to handover_overdue_sweep_inner;
  end if;
  if to_regprocedure('app.device_revoke_inner(uuid, uuid)') is null then
    alter function app.device_revoke(uuid, uuid) rename to device_revoke_inner;
  end if;
end $$;
revoke all on function app.bridge_finish_job_inner(uuid, uuid, text, text, text, text) from public, kaname_app;
revoke all on function app.bridge_take_job_inner(uuid, boolean) from public, kaname_app;
revoke all on function app.bridge_sweep_orphans_inner(uuid) from public, kaname_app;
revoke all on function app.ticket_execute_sweep_inner(uuid) from public, kaname_app;
revoke all on function app.ticket_execute_sweep_mine_inner() from public, kaname_app;
revoke all on function app.ticket_execute_expire_inner(uuid) from public, kaname_app;
revoke all on function app.dry_run_expire_inner(uuid) from public, kaname_app;
revoke all on function app.handover_overdue_sweep_inner() from public, kaname_app;
revoke all on function app.device_revoke_inner(uuid, uuid) from public, kaname_app;

-- AI が実行を終える（PC の口）：誰がは仕事の人の AI
create or replace function app.bridge_finish_job(p_session uuid, p_job uuid, p_state text, p_result text, p_reason text, p_agent_session text)
returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_change_as('ai', (select member_id from bridge_jobs where id = p_job));
  return app.bridge_finish_job_inner(p_session, p_job, p_state, p_result, p_reason, p_agent_session);
end $$;
revoke all on function app.bridge_finish_job(uuid, uuid, text, text, text, text) from public;
grant execute on function app.bridge_finish_job(uuid, uuid, text, text, text, text) to kaname_app;

-- PC が仕事を受け取る（期限切れの片付けを中で流す）
create or replace function app.bridge_take_job(p_session uuid, p_hold_execute boolean default false)
returns table (job_id uuid, prompt text, agent_session_id text, conversation_id uuid,
               permission_mode text, model text, effort text, tools text[], allowed_tools text[], attachments jsonb,
               kind text, credential_id uuid, ticket_id uuid, phase text)
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_change_as('system', null);
  return query select * from app.bridge_take_job_inner(p_session, p_hold_execute);
end $$;
revoke all on function app.bridge_take_job(uuid, boolean) from public;
grant execute on function app.bridge_take_job(uuid, boolean) to kaname_app;

-- PC がつながり直した時の取り残しの片付け
create or replace function app.bridge_sweep_orphans(p_session uuid) returns integer
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_change_as('system', null);
  return app.bridge_sweep_orphans_inner(p_session);
end $$;
revoke all on function app.bridge_sweep_orphans(uuid) from public;
grant execute on function app.bridge_sweep_orphans(uuid) to kaname_app;

-- 承認の後の実行の 24 時間の片付け（1 件・自分の分）
create or replace function app.ticket_execute_sweep(p_ticket uuid) returns integer
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_change_as('system', null);
  return app.ticket_execute_sweep_inner(p_ticket);
end $$;
revoke all on function app.ticket_execute_sweep(uuid) from public;
grant execute on function app.ticket_execute_sweep(uuid) to kaname_app;

create or replace function app.ticket_execute_sweep_mine() returns integer
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_change_as('system', null);
  return app.ticket_execute_sweep_mine_inner();
end $$;
revoke all on function app.ticket_execute_sweep_mine() from public;
grant execute on function app.ticket_execute_sweep_mine() to kaname_app;

-- 仕事の期限切れ・空回しの期限切れ・渡しの期限切れ
create or replace function app.ticket_execute_expire(p_session uuid) returns integer
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_change_as('system', null);
  return app.ticket_execute_expire_inner(p_session);
end $$;
revoke all on function app.ticket_execute_expire(uuid) from public;
grant execute on function app.ticket_execute_expire(uuid) to kaname_app;

create or replace function app.dry_run_expire(p_session uuid) returns integer
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_change_as('system', null);
  return app.dry_run_expire_inner(p_session);
end $$;
revoke all on function app.dry_run_expire(uuid) from public;
grant execute on function app.dry_run_expire(uuid) to kaname_app;

create or replace function app.handover_overdue_sweep() returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
begin
  perform app.ticket_change_as('system', null);
  return app.handover_overdue_sweep_inner();
end $$;
revoke all on function app.handover_overdue_sweep() from public;
grant execute on function app.handover_overdue_sweep() to kaname_app;

-- PC を外す：誰がは外す PC の持ち主（別の会社の文脈から切っても、K-1462 の人の寄せでチケットの会社の人になる）。
--   PC の行が無ければ誰がを入れずに中身だけ（答えは今と同じ null）
create or replace function app.device_revoke(p_member uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_owner uuid;
begin
  select member_id into v_owner from sessions where id = p_session;
  if v_owner is not null then
    perform app.ticket_change_as('member', v_owner);
  end if;
  return app.device_revoke_inner(p_member, p_session);
end $$;
revoke all on function app.device_revoke(uuid, uuid) from public;
grant execute on function app.device_revoke(uuid, uuid) to kaname_app;
