-- 20261226002000 配るもの › プランを足す（K-1935・契約の口 proposeOpsPlanAdd・関門 C2・D-192.18・D-128.72・D-156.21）
--   決める人の答え（2026-12-26 answer=940c382a8f24）：新しいプランは案として出し、別の運営の人が決めると増える。使えるものは元にするプランと同じ。
--   新しい表は作らない。今ある「値段の案」（ops_plan_proposals・決める・差し戻す・記録）にそのまま乗せる：
--   ① app.ops_plan_add_propose(p)：p は { name, price_monthly, member_limit, trial_days, base_plan_key, reason }。
--      プランの行を「まだ出ていない形」（deleted_at を入れた行・limits.pending_add）で 1 行作り、その行を指す案を「決める人を待っている」で 1 行作る。
--      案は from_version が null・to_version が 1（今ある案は from_version がいつも入る＝新しいプランの案の見分け）。
--      プランの行は消した形なので、決めるまで運営のプランの一覧にも顧客の「プランを変える」にも出ない（どの読む関数も deleted_at is null で読む）。
--      limits は { members, facts, summary, base_key, pending_add }：facts・summary は元にするプランの今の値を写す（使えるものは同じ）。
--      鍵は p と 8 桁（運営は鍵を見ない・決めない）。同じ名前の生きているプラン・待っている新しいプランの案があれば { error: name_taken }
--   ② 引き金 ops_plan_proposals_add_release：案が「決めた」になったとき、指すプランが「まだ出ていない形」なら出す（deleted_at を空に・pending_add を外す）。
--      版の行・記録・答えは今ある app.ops_plan_decide がそのまま書く（顧客が居ないのでお知らせは出ない）。差し戻した案のプランは出ないまま残る
--   ③ app.ops_plan_proposal_row（K-1104 の版の本体）：新しいプランの案（changes に base_plan_key）だけ、changes に name・base_plan_key・base_plan_name を足す。
--      新しいプランの案は直せない（can_edit は false。差し戻されたら出し直す）。ほかの案の答えは前のまま
--   ④ app.ops_plan_history（K-987 の本体）：絞り込みのプランの鍵を 3 つの決め打ちから「運営の会社に在るプランの鍵」に（新しいプランの記録も絞れる）
--   どれも search_path に pg_temp。public から外し、アプリの接続（kaname_app）にだけ渡す（D-128.171）。もう 1 度当てても壊れない

-- ① 新しいプランの案を出す
create or replace function app.ops_plan_add_propose(p jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid;
  v_base plans%rowtype;
  v_name text := btrim(coalesce(p ->> 'name', ''));
  v_reason text := btrim(coalesce(p ->> 'reason', ''));
  v_price integer := (p ->> 'price_monthly')::integer;
  v_members integer := (p ->> 'member_limit')::integer;
  v_trial integer := coalesce((p ->> 'trial_days')::integer, 0);
  v_plan uuid;
  v_key text;
  v_id uuid;
begin
  v_me := app.ops_require('plan_propose');
  if v_name = '' or char_length(v_name) > 40 or v_reason = '' or char_length(v_reason) > 1000
     or v_price is null or v_price < 0 or v_price > 10000000
     or v_members is null or v_members < 1 or v_members > 10000
     or v_trial < 0 or v_trial > 365 then
    raise exception '値の決まりの外' using errcode = 'invalid_parameter_value';
  end if;
  select * into v_base from plans
   where tenant_id = app.ops_tenant_id() and key = p ->> 'base_plan_key' and deleted_at is null;
  if not found then
    raise exception '元にするプランが無い' using errcode = 'no_data_found';
  end if;
  -- 同じ名前：生きているプラン・待っている新しいプランの案（同時に 2 つ出した後の方もここで断る＝プランの表を先に掴む）
  perform 1 from plans where tenant_id = app.ops_tenant_id() and deleted_at is null for update;
  if exists (select 1 from plans pl where pl.tenant_id = app.ops_tenant_id() and pl.deleted_at is null and pl.name = v_name)
     or exists (select 1 from ops_plan_proposals q join plans pl on pl.id = q.plan_id
                 where q.tenant_id = app.ops_tenant_id() and q.deleted_at is null and q.state = 'waiting'
                   and q.from_version is null and pl.name = v_name) then
    return jsonb_build_object('error', 'name_taken');
  end if;

  v_plan := gen_random_uuid();
  v_key := 'p' || substr(replace(v_plan::text, '-', ''), 1, 8);
  insert into plans (id, tenant_id, key, name, price_monthly, limits, current_version, created_by, updated_by, deleted_at)
  values (v_plan, app.ops_tenant_id(), v_key, v_name, v_price,
          jsonb_build_object('members', v_members,
                             'facts', coalesce(v_base.limits -> 'facts', '[]'::jsonb),
                             'summary', v_base.limits -> 'summary',
                             'base_key', v_base.key,
                             'pending_add', true),
          null, app.user_id(), app.user_id(), now());

  insert into ops_plan_proposals (plan_id, from_version, to_version, changes, existing_policy, notice_days, new_from,
                                  reason, proposed_by, state, submitted_at, created_by, updated_by)
  values (v_plan, null, 1,
          jsonb_build_object('price_monthly', v_price, 'member_limit', v_members, 'trial_days', v_trial,
                             'name', v_name, 'base_plan_key', v_base.key),
          'keep', null, null, v_reason, v_me, 'waiting', now(), app.user_id(), app.user_id())
  returning id into v_id;

  perform app.record_ops_audit(app.ops_tenant_id(), 'plan.add', 'ops_plan_proposals', v_id::text, null,
    jsonb_build_object('reason', v_reason,
                       'price', jsonb_build_object('from', null, 'to', v_price),
                       'members', jsonb_build_object('from', null, 'to', v_members),
                       'plan_key', v_key, 'base_plan_key', v_base.key));
  return jsonb_build_object('data', app.ops_plan_proposal_row(v_id));
end $$;
revoke all on function app.ops_plan_add_propose(jsonb) from public;
grant execute on function app.ops_plan_add_propose(jsonb) to kaname_app;

-- ② 決めたら出す（まだ出ていない形のプランだけ。今あるプランの値段の案では何もしない）
create or replace function app.ops_plan_add_release() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.state = 'decided' and old.state is distinct from 'decided' then
    update plans
       set deleted_at = null, limits = limits - 'pending_add'
     where id = new.plan_id and deleted_at is not null and coalesce(limits, '{}'::jsonb) ? 'pending_add';
  end if;
  return new;
end $$;
revoke all on function app.ops_plan_add_release() from public;
drop trigger if exists ops_plan_proposals_add_release on ops_plan_proposals;
create trigger ops_plan_proposals_add_release after update of state on ops_plan_proposals
  for each row execute function app.ops_plan_add_release();

-- ③ 案の 1 行（K-1104 の版の本体に、新しいプランの案の 3 欄と can_edit の決めを足す）
create or replace function app.ops_plan_proposal_row(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid;
  v_decide boolean;
  v_alone boolean;
  v jsonb;
begin
  v_me := app.ops_require('any');
  select 'plan_decide' = any(m.caps) into v_decide from ops_members m where m.id = v_me;
  select count(*) = 1 into v_alone
    from ops_members m
   where m.tenant_id = app.ops_tenant_id() and m.revoked_at is null and m.deleted_at is null
     and 'plan_decide' = any(m.caps);

  select jsonb_build_object(
           'id', q.id,
           'plan_key', p.key,
           'plan_name', p.name,
           'from_version', q.from_version,
           'to_version', q.to_version,
           'before', jsonb_build_object('price_monthly', pv.snapshot->'price_monthly',
                                        'member_limit', pv.snapshot->'member_limit')
                     || case when q.changes ? 'trial_days' and not (q.changes ? 'base_plan_key')
                             then jsonb_build_object('trial_days', coalesce(pv.trial_days, 0)) else '{}'::jsonb end,
           'changes', jsonb_build_object('price_monthly', q.changes->'price_monthly',
                                         'member_limit', q.changes->'member_limit')
                      || case when q.changes ? 'trial_days'
                              then jsonb_build_object('trial_days', q.changes->'trial_days') else '{}'::jsonb end
                      || case when q.changes ? 'base_plan_key'
                              then jsonb_build_object('name', q.changes->'name',
                                                      'base_plan_key', q.changes->'base_plan_key',
                                                      'base_plan_name', (select b.name from plans b
                                                                          where b.tenant_id = app.ops_tenant_id()
                                                                            and b.key = q.changes->>'base_plan_key'
                                                                          order by b.deleted_at nulls first limit 1))
                              else '{}'::jsonb end,
           'existing_policy', q.existing_policy,
           'notice_days', q.notice_days,
           'new_from', q.new_from,
           'reason', q.reason,
           'state', q.state,
           'proposer', jsonb_build_object('member_id', po.member_id, 'name', pm.display_name),
           'decider', case when q.decided_by is null then null
                           else jsonb_build_object('member_id', dop.member_id, 'name', dm.display_name) end,
           'return_reason', q.return_reason,
           'created_at', q.created_at,
           'submitted_at', q.submitted_at,
           'decided_at', q.decided_at,
           'can_edit', q.proposed_by = v_me and q.state in ('draft', 'returned') and not (q.changes ? 'base_plan_key'),
           'can_decide', q.state = 'waiting' and coalesce(v_decide, false)
                         and (q.proposed_by <> v_me or coalesce(v_alone, false)))
    into v
    from ops_plan_proposals q
    join plans p on p.id = q.plan_id
    left join plan_versions pv on pv.plan_id = q.plan_id and pv.version = q.from_version
    left join ops_members po on po.id = q.proposed_by
    left join members pm on pm.id = po.member_id
    left join ops_members dop on dop.id = q.decided_by
    left join members dm on dm.id = dop.member_id
   where q.id = p_id and q.tenant_id = app.ops_tenant_id() and q.deleted_at is null;
  if v is null then
    raise exception '案が無い' using errcode = 'no_data_found';
  end if;
  return v;
end $$;

-- ④ 値段の記録（K-987 の本体。絞り込みの鍵の確かめだけを「在るプランの鍵」に置き換える）
create or replace function app.ops_plan_history(p_plan_key text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_limit integer := coalesce(p_limit, 101);
begin
  perform app.ops_require('any');
  perform app.ops_plan_caps_ok();
  if p_plan_key is not null and not exists (select 1 from plans pl
                                             where pl.tenant_id = app.ops_tenant_id() and pl.key = p_plan_key
                                               and pl.deleted_at is null) then
    raise exception '知らないプラン' using errcode = 'invalid_parameter_value';
  end if;
  if v_limit < 1 or v_limit > 101 then
    raise exception 'limit は 1〜101' using errcode = 'invalid_parameter_value';
  end if;
  return coalesce((
    select jsonb_agg(c.j order by c.at desc, c.id desc)
      from (
        select e.occurred_at as at, e.id,
               jsonb_build_object(
                 'id', e.id,
                 'at', e.occurred_at,
                 'actor_name', m.display_name,
                 'action', e.action,
                 'plan_name', p.name,
                 'to_version', q.to_version,
                 'reason', e.payload->>'reason',
                 'price', case when jsonb_typeof(e.payload->'price') = 'object'
                               then jsonb_build_object('from', e.payload->'price'->'from', 'to', e.payload->'price'->'to') end,
                 'members', case when jsonb_typeof(e.payload->'members') = 'object'
                                 then jsonb_build_object('from', e.payload->'members'->'from', 'to', e.payload->'members'->'to') end) as j
          from ops_audit_events e
          left join ops_plan_proposals q on q.id::text = e.target_id
          left join plans p on p.id = q.plan_id
          left join members m on m.id = e.ops_member_id
         where e.tenant_id = app.ops_tenant_id() and e.deleted_at is null
           and e.target_type = 'ops_plan_proposals' and e.action like 'plan.%'
           and (p_plan_key is null or p.key = p_plan_key)
         order by e.occurred_at desc, e.id desc
         limit v_limit
      ) c), '[]'::jsonb);
end $$;

revoke all on function app.ops_plan_proposal_row(uuid), app.ops_plan_history(text, integer) from public;
grant execute on function app.ops_plan_proposal_row(uuid), app.ops_plan_history(text, integer) to kaname_app;

insert into app.schema_migrations (name) values ('20261226002000_ops_plan_add.sql') on conflict do nothing;
