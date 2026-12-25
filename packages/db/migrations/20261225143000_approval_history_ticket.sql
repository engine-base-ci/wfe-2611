-- 20261225143000_approval_history_ticket 決めた履歴をチケットの id で絞る（K-1676・契約の口 listApprovalHistory の ticket_id・読むだけ）
--   起きていたこと：承認の取り下げのボタンは、自分の承認の新しい 20 件の中だけを探していた。承認がそれより古くなると、取り下げられるのにボタンが出なかった。
--   直し：引数 p_ticket（既定 null＝絞らない）を後ろに足す。数（counts）も、期間と同じくチケットで絞った数。
--   見える範囲は同じ（自分が決めた物・app.ticket_visible）。ほかの行は 20261125023000_approval_history.sql のまま。
--   引数の数が変わるので、前の 6 引数の形を外してから作る（2 つ残すと 6 引数の呼び方がどちらか決まらない）。
--   p_ticket に既定があるので、migration を当ててから新しい API に替わるまでの前の API の 6 引数の呼び方も、この関数に当たる。
--   中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形にする。

-- squawk-ignore ban-drop-function
drop function if exists app.approval_history(text, date, date, integer, timestamptz, uuid);
create or replace function app.approval_history(p_decision text, p_from date, p_to date, p_limit integer,
                                                p_after_at timestamptz, p_after_id uuid,
                                                p_ticket uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_rows jsonb; v_counts jsonb;
begin
  if p_decision is not null and p_decision not in ('approve', 'return', 'stop') then
    return jsonb_build_object('error', 'bad_query');
  end if;
  with mine as (
    select a.id, a.decision, a.decided_at, a.return_reason, a.next_actor, a.withdrawn_at, t.id as ticket_id, t.number, t.title
      from approvals a join tickets t on t.id = a.ticket_id
     where app.member_ok()
       and a.tenant_id = app.tenant_id() and t.tenant_id = app.tenant_id()
       and a.approver_member_id = app.user_id()
       and a.kind = 'artifact' and a.decision in ('approve', 'return', 'stop') and a.decided_at is not null
       and a.deleted_at is null and t.deleted_at is null
       and (p_ticket is null or t.id = p_ticket)
       and app.ticket_visible(t.id)
       and (p_from is null or (a.decided_at at time zone 'Asia/Tokyo')::date >= p_from)
       and (p_to is null or (a.decided_at at time zone 'Asia/Tokyo')::date <= p_to)
  ),
  page as (
    select m.* from mine m
     where (p_decision is null or m.decision = p_decision)
       and (p_after_at is null or (m.decided_at, m.id) < (p_after_at, p_after_id))
     order by m.decided_at desc, m.id desc
     limit greatest(1, least(coalesce(p_limit, 20), 201))
  ),
  shaped as (
    select p.*, run.status_id as run_status,
           (p.decision = 'approve' and p.withdrawn_at is null and run.status_id = 'queued'
            and coalesce(j.state_id = 'queued', false)) as can_withdraw
      from page p
      left join lateral (select ar.status_id, ar.bridge_job_id from action_runs ar
                          where ar.approval_id = p.id and ar.phase = 'execute'
                          order by ar.created_at desc limit 1) run on true
      left join bridge_jobs j on j.id = run.bridge_job_id
  )
  select coalesce((select jsonb_agg(jsonb_build_object(
           'id', s.id, 'ticket_id', s.ticket_id, 'ticket_number', s.number, 'title', s.title,
           'decision', s.decision, 'decided_at', s.decided_at,
           'reason', case when s.decision = 'return' then s.return_reason end,
           'next_actor', s.next_actor, 'withdrawn_at', s.withdrawn_at,
           'run_status', s.run_status, 'can_withdraw', coalesce(s.can_withdraw, false))
         order by s.decided_at desc, s.id desc) from shaped s), '[]'::jsonb),
         (select jsonb_build_object('total', count(*)::integer,
                                    'approve', (count(*) filter (where m.decision = 'approve'))::integer,
                                    'return', (count(*) filter (where m.decision = 'return'))::integer,
                                    'stop', (count(*) filter (where m.decision = 'stop'))::integer) from mine m)
    into v_rows, v_counts;
  return jsonb_build_object('rows', v_rows, 'counts', v_counts);
end $$;
revoke all on function app.approval_history(text, date, date, integer, timestamptz, uuid, uuid) from public;
grant execute on function app.approval_history(text, date, date, integer, timestamptz, uuid, uuid) to kaname_app;
