-- 20261206100200_mcp_run Claude 自身がチケットの仕事をする実行（K-1532・MCP の道具 M7・関門 C2・D-191.9・D-191.18・D-191.19・D-191.21）
--   実行は action_runs の 1 行（agent = 'claude'・phase make・bridge_job_id なし）。状態の言葉は前からの running・asking・done・stopped だけ。
--   ① 列 6 つ（agent・last_report_at・asking・stop_kind・claude_events・claude_result）と check 3 つ
--   ② 関数 5 本：片付け app.claude_run_sweep・読む app.claude_run_view・始める app.claude_run_start・進み app.claude_run_progress・結果 app.claude_run_finish
--   ③ 止める app.run_stop を作り直す（最新の 20261127235900 の版の写しに、Claude の実行の分かれ道を 1 つ足す。PC の行の道は変えない）
--   どの関数も security definer・search_path に pg_temp・public から外し kaname_app に渡す。もう 1 度当てても壊れない。
--   知らせ・メール・PC・金庫は呼ばない。10 分の決まりは口が呼ばれたときに片付ける（時計で起こす仕組みは作らない）

-- ---------------------------------------------------------------- ① 列
alter table action_runs add column if not exists agent text not null default 'pc';
alter table action_runs add column if not exists last_report_at timestamptz;
alter table action_runs add column if not exists asking text;
alter table action_runs add column if not exists stop_kind text;
alter table action_runs add column if not exists claude_events jsonb not null default '[]'::jsonb;
alter table action_runs add column if not exists claude_result jsonb;

-- squawk-ignore ban-drop-constraint
alter table action_runs drop constraint if exists action_runs_agent_check;
alter table action_runs add constraint action_runs_agent_check check (agent in ('pc', 'claude')) not valid;
alter table action_runs validate constraint action_runs_agent_check;
-- squawk-ignore ban-drop-constraint
alter table action_runs drop constraint if exists action_runs_stop_kind_check;
alter table action_runs add constraint action_runs_stop_kind_check
  check (stop_kind is null or stop_kind in ('person', 'timeout', 'claude')) not valid;
alter table action_runs validate constraint action_runs_stop_kind_check;
-- squawk-ignore ban-drop-constraint
alter table action_runs drop constraint if exists action_runs_claude_events_check;
--   記録の上限は 301 件：進み（start・note・read・wrote・ask）は 300 件まで（TOO_MANY）、終わりの 1 件（result・failed・stop・timeout）は
--   1 実行に 1 回だけで、進みが 300 件でも必ず入る（PM14 P54）
alter table action_runs add constraint action_runs_claude_events_check
  check (jsonb_array_length(claude_events) <= 301) not valid;
alter table action_runs validate constraint action_runs_claude_events_check;

-- ---------------------------------------------------------------- ② 片付け：最後の記録から 600 秒を超えた Claude の実行を止まった（timeout）にする
--   呼んだ人の会社のそのチケットの行だけ。止めた数を返す。読む口は同じ取引で sweep → view の順に呼ぶ（kaname_app に渡す）
--   錠は skip locked：ほかの取引が錠を持つ行はその取引（進み・結果・止める）が自分で片付けるので待たない。
--   始めるはチケット → 実行、進み・結果・止めるは実行 → チケットの順に錠を取るため、待つと互いに待ち合う（deadlock）
create or replace function app.claude_run_sweep(p_ticket uuid) returns int
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); r action_runs%rowtype; v_n int := 0;
        v_why constant text := '10 分 Kaname に記録が届いていないので、止まったとみなしました';
begin
  if v_tenant is null then return 0; end if;
  for r in select * from action_runs
            where ticket_id = p_ticket and tenant_id = v_tenant and agent = 'claude' and deleted_at is null
              and status_id in ('running', 'asking') and last_report_at < now() - interval '600 seconds'
            order by created_at
            for update skip locked loop
    update action_runs
       set status_id = 'stopped', stop_kind = 'timeout', error_summary = v_why, finished_at = now(), asking = null,
           claude_events = claude_events || jsonb_build_array(jsonb_build_object('at', now(), 'kind', 'timeout', 'text', v_why))
     where id = r.id;
    perform app.ticket_system_line(p_ticket, r.created_by, app.member_name(r.created_by) || 'の Claude が止まりました（' || v_why || '）');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function app.claude_run_sweep(uuid) from public;
grant execute on function app.claude_run_sweep(uuid) to kaname_app;

-- ---------------------------------------------------------------- ② 読む：チケット・実施事項・確認項目・今の Claude の実行・走っている実行・できること（ClaudeRunView）
--   今のメンバーでない・チケットが無い・消した・見えない → null。書かない（片付けは口が先に sweep を呼ぶ）
create or replace function app.claude_run_view(p_ticket uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype; r action_runs%rowtype;
        v_stage text; v_text text; v_todo jsonb; v_checks jsonb; v_run jsonb := null; v_busy jsonb := null;
        b action_runs%rowtype; v_writable boolean; v_why text := null; v_status text; v_total int;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then return null; end if;
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant and deleted_at is null;
  if t.id is null or not app.ticket_visible(t.id) then return null; end if;
  select s.key into v_stage from ticket_stages s where s.id = t.stage_id;
  -- 実施事項：todo の区画の本文の「- 」で始まる行（0 から数える・「- [x]」は済み・0100 と同じ読み）
  select s.body->>'text' into v_text from ticket_sections s
   where s.ticket_id = t.id and s.section_key = 'todo' and s.deleted_at is null;
  select coalesce(jsonb_agg(jsonb_build_object('index', x.i - 1, 'text', x.txt, 'done', x.done) order by x.i), '[]'::jsonb)
    into v_todo
    from (select row_number() over (order by l.n) as i,
                 l.line ~ '^\s*- \[[xX]\](\s|$)' as done,
                 rtrim(regexp_replace(l.line, '^\s*- (\[[ xX]?\](\s+|$))?', ''), E'\r') as txt
            from regexp_split_to_table(coalesce(v_text, ''), E'\n') with ordinality as l(line, n)
           where l.line ~ '^\s*- ') x;
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title) order by c.created_at, c.id), '[]'::jsonb)
    into v_checks
    from test_specs c where c.ticket_id = t.id and c.tenant_id = v_tenant and c.deleted_at is null;
  -- 今の Claude の実行（一番新しい行）
  select * into r from action_runs
   where ticket_id = t.id and tenant_id = v_tenant and agent = 'claude' and deleted_at is null
   order by created_at desc, id desc limit 1;
  if r.id is not null then
    v_status := case when r.status_id = 'stopped' and r.stop_kind in ('timeout', 'claude') then 'failed' else r.status_id end;
    v_total := jsonb_array_length(r.claude_events);
    v_run := jsonb_build_object(
      'id', r.id, 'status', v_status, 'step', case when r.status_id = 'done' then 3 else 1 end,
      'by', jsonb_build_object('id', r.created_by, 'name', app.member_name(r.created_by)),
      'started_at', r.started_at, 'last_report_at', r.last_report_at, 'finished_at', r.finished_at,
      'stopped_reason', case when r.status_id = 'stopped' then r.error_summary end,
      'asking', r.asking, 'events_total', v_total,
      'events', (select coalesce(jsonb_agg(e.ev order by e.n), '[]'::jsonb)
                   from jsonb_array_elements(r.claude_events) with ordinality as e(ev, n)
                  where e.n > greatest(v_total - 50, 0)),
      'result', case when r.status_id = 'done' and r.claude_result is not null
                     then jsonb_build_object('checks_ok', (r.claude_result->>'checks_ok')::int,
                                             'checks_total', (r.claude_result->>'checks_total')::int) end);
  end if;
  -- 走っている実行（PC の待っている・動いている・確認待ち、か Claude の動いている・聞いている）
  select * into b from action_runs
   where ticket_id = t.id and tenant_id = v_tenant and deleted_at is null and status_id in ('queued', 'running', 'asking')
   order by created_at desc, id desc limit 1;
  if b.id is not null then
    v_busy := jsonb_build_object('run_id', b.id, 'agent', b.agent,
                                 'by', jsonb_build_object('id', b.created_by, 'name', app.member_name(b.created_by)));
  end if;
  -- 頼めない訳（順に role → stage → busy → empty）
  v_writable := app.ticket_writable(t.id);
  if not v_writable then v_why := 'role';
  elsif coalesce(v_stage, '') not in ('todo', 'doing', 'hold') then v_why := 'stage';
  elsif b.id is not null then v_why := 'busy';
  elsif jsonb_array_length(v_todo) = 0 then v_why := 'empty';
  end if;
  return jsonb_build_object(
    'ticket', jsonb_build_object(
      'id', t.id, 'number', t.number, 'title', t.title, 'stage', v_stage,
      'assignee', case when t.assignee_member_id is not null
                       then jsonb_build_object('id', t.assignee_member_id, 'name', app.member_name(t.assignee_member_id)) end),
    'todo', jsonb_build_object(
      'total', jsonb_array_length(v_todo),
      'open', (select count(*) from jsonb_array_elements(v_todo) as i(v) where not (i.v->>'done')::boolean),
      'items', v_todo),
    'checks', jsonb_build_object('total', jsonb_array_length(v_checks), 'items', v_checks),
    'run', v_run,
    'busy', v_busy,
    'can', jsonb_build_object(
      'start', v_why is null,
      'why', v_why,
      'stop', r.id is not null and r.status_id in ('running', 'asking') and (r.created_by = v_me or app.is_admin(v_me))));
end $$;
revoke all on function app.claude_run_view(uuid) from public;
grant execute on function app.claude_run_view(uuid) to kaname_app;

-- ---------------------------------------------------------------- ② 始める：書ける人・段は todo／doing／hold・実施事項 1 つ以上・1 チケット 1 実行（チケットの行の錠）
--   段と「任せている」の旗は変えない。答えの形は口が claude_run_view で読む
create or replace function app.claude_run_start(p_ticket uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype; v_stage text; v_run uuid; v_text text;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant and deleted_at is null for update;
  if t.id is null or not app.ticket_visible(t.id) then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  if not app.ticket_writable(t.id) then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  perform app.claude_run_sweep(t.id);
  select r.id into v_run from action_runs r
   where r.ticket_id = t.id and r.status_id in ('queued', 'running', 'asking') and r.deleted_at is null
   order by r.created_at desc limit 1;
  if v_run is not null then return jsonb_build_object('ok', false, 'code', 'RUNNING', 'run_id', v_run); end if;
  select s.key into v_stage from ticket_stages s where s.id = t.stage_id;
  if coalesce(v_stage, '') not in ('todo', 'doing', 'hold') then return jsonb_build_object('ok', false, 'code', 'NOT_STARTABLE'); end if;
  select s.body->>'text' into v_text from ticket_sections s
   where s.ticket_id = t.id and s.section_key = 'todo' and s.deleted_at is null;
  if not exists (select 1 from regexp_split_to_table(coalesce(v_text, ''), E'\n') as l(line) where l.line ~ '^\s*- ') then
    return jsonb_build_object('ok', false, 'code', 'NO_TODO');
  end if;
  insert into action_runs (tenant_id, scope_id, ticket_id, phase, status_id, agent, started_at, last_report_at, claude_events,
                           created_by, updated_by)
    values (t.tenant_id, t.scope_id, t.id, 'make', 'running', 'claude', now(), now(),
            jsonb_build_array(jsonb_build_object('at', now(), 'kind', 'start', 'text', '仕事を始めました')), v_me, v_me)
    returning id into v_run;
  perform app.ticket_system_line(t.id, v_me, app.member_name(v_me) || 'が Claude で仕事を始めました');
  perform app.record_audit('action_runs.claude_start', 'action_runs', v_run::text, 'C2', jsonb_build_object('ticket_id', t.id));
  return jsonb_build_object('ok', true, 'run_id', v_run);
end $$;
revoke all on function app.claude_run_start(uuid) from public;
grant execute on function app.claude_run_start(uuid) to kaname_app;

-- ---------------------------------------------------------------- ② 進み：始めた人で、今もチケットに書ける人だけ。記録を足し、最後の記録の時刻を進める
create or replace function app.claude_run_progress(p_run uuid, p_kind text, p_text text) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); r action_runs%rowtype; t tickets%rowtype; v_text text;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  select * into r from action_runs
   where id = p_run and tenant_id = v_tenant and ticket_id is not null and deleted_at is null for update;
  if r.id is null then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  select * into t from tickets where id = r.ticket_id and tenant_id = v_tenant and deleted_at is null;
  if t.id is null or not app.ticket_visible(t.id) then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  if r.agent is distinct from 'claude' then return jsonb_build_object('ok', false, 'code', 'NOT_CLAUDE'); end if;
  if r.created_by is distinct from v_me or not app.ticket_writable(t.id) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  perform app.claude_run_sweep(t.id);
  select * into r from action_runs where id = r.id;
  if r.status_id not in ('running', 'asking') then return jsonb_build_object('ok', false, 'code', 'ENDED'); end if;
  if p_kind is null or p_kind not in ('note', 'read', 'wrote', 'ask') then
    return jsonb_build_object('ok', false, 'code', 'BAD_KIND');
  end if;
  v_text := btrim(coalesce(p_text, ''), E' \t\r\n　');
  if v_text = '' or length(v_text) > 500 then return jsonb_build_object('ok', false, 'code', 'BAD_TEXT'); end if;
  if jsonb_array_length(r.claude_events) >= 300 then return jsonb_build_object('ok', false, 'code', 'TOO_MANY'); end if;
  update action_runs
     set claude_events = claude_events || jsonb_build_array(jsonb_build_object('at', now(), 'kind', p_kind, 'text', v_text)),
         last_report_at = now(),
         status_id = case when p_kind = 'ask' then 'asking' else 'running' end,
         asking = case when p_kind = 'ask' then v_text end,
         updated_by = v_me
   where id = r.id;
  return jsonb_build_object('ok', true, 'ticket_id', t.id);
end $$;
revoke all on function app.claude_run_progress(uuid, text, text) from public;
grant execute on function app.claude_run_progress(uuid, text, text) to kaname_app;

-- ---------------------------------------------------------------- ② 結果：done は成果物の新しい版・承認待ちの行・段を承認待ちに（app.bridge_finish_job の done の道と同じ書き方）。
--   failed は理由を残して止まり（stop_kind claude）・承認も版も段も触らない。確認項目の答えは行の claude_result に残すだけ（済みの印は付けない）
create or replace function app.claude_run_finish(p_run uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); r action_runs%rowtype; t tickets%rowtype;
        v_outcome text; v_art text; v_reason text; v_checks jsonb := '[]'::jsonb; c jsonb; v_ids uuid[] := '{}';
        v_id uuid; v_ok int := 0; v_total int; v_body jsonb; v_sec uuid; v_ver int; v_pos int; v_name text;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  -- 錠は実行 → チケットの順（進み・app.run_stop と同じ順）
  select * into r from action_runs
   where id = p_run and tenant_id = v_tenant and ticket_id is not null and deleted_at is null for update;
  if r.id is null then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  select * into t from tickets where id = r.ticket_id and tenant_id = v_tenant and deleted_at is null for update;
  if t.id is null or not app.ticket_visible(t.id) then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  if r.agent is distinct from 'claude' then return jsonb_build_object('ok', false, 'code', 'NOT_CLAUDE'); end if;
  if r.created_by is distinct from v_me or not app.ticket_writable(t.id) then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  perform app.claude_run_sweep(t.id);
  select * into r from action_runs where id = r.id;
  if r.status_id not in ('running', 'asking') then return jsonb_build_object('ok', false, 'code', 'ENDED'); end if;
  -- 2 層目の形
  if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(p->'outcome') is distinct from 'string'
     or p->>'outcome' not in ('done', 'failed') then
    return jsonb_build_object('ok', false, 'code', 'BAD_OUTCOME');
  end if;
  v_outcome := p->>'outcome';
  if v_outcome = 'done' then
    if jsonb_typeof(p->'artifact') is distinct from 'string' then return jsonb_build_object('ok', false, 'code', 'BAD_ARTIFACT'); end if;
    v_art := p->>'artifact';   -- 送った字のまま（NFKC も前後の空白の落としも当てない）
    if btrim(v_art, E' \t\r\n\f\v　') = '' or length(v_art) > 20000 then
      return jsonb_build_object('ok', false, 'code', 'BAD_ARTIFACT');
    end if;
  end if;
  if p ? 'checks' and jsonb_typeof(p->'checks') is distinct from 'null' then
    if jsonb_typeof(p->'checks') <> 'array' or jsonb_array_length(p->'checks') > 100 then
      return jsonb_build_object('ok', false, 'code', 'BAD_CHECKS');
    end if;
    for c in select e from jsonb_array_elements(p->'checks') as x(e) loop
      if jsonb_typeof(c) <> 'object' or jsonb_typeof(c->'id') is distinct from 'string'
         or (c->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         or jsonb_typeof(c->'ok') is distinct from 'boolean'
         or (c ? 'note' and jsonb_typeof(c->'note') is distinct from 'null'
             and (jsonb_typeof(c->'note') <> 'string' or length(c->>'note') > 500)) then
        return jsonb_build_object('ok', false, 'code', 'BAD_CHECKS');
      end if;
      v_id := (c->>'id')::uuid;
      if v_id = any(v_ids) or not exists (select 1 from test_specs s
                                            where s.id = v_id and s.ticket_id = t.id and s.tenant_id = v_tenant and s.deleted_at is null) then
        return jsonb_build_object('ok', false, 'code', 'BAD_CHECKS');
      end if;
      v_ids := v_ids || v_id;
      if (c->>'ok')::boolean then v_ok := v_ok + 1; end if;
      v_checks := v_checks || jsonb_build_array(jsonb_build_object(
        'id', v_id, 'ok', (c->>'ok')::boolean,
        'note', case when jsonb_typeof(c->'note') = 'string' then c->>'note' end));
    end loop;
  end if;
  if v_outcome = 'failed' then
    v_reason := btrim(coalesce(case when jsonb_typeof(p->'reason') = 'string' then p->>'reason' end, ''), E' \t\r\n　');
    if v_reason = '' or length(v_reason) > 500 then return jsonb_build_object('ok', false, 'code', 'BAD_REASON'); end if;
  end if;
  v_name := app.member_name(v_me);
  if v_outcome = 'done' then
    -- 成果物の区画（無ければ作る）に新しい版。編集した人は頼んだ人・AI が書いた印（D-128.138）
    v_body := jsonb_build_object('text', v_art);
    select s.id, s.version into v_sec, v_ver from ticket_sections s where s.ticket_id = t.id and s.section_key = 'artifacts' for update;
    if v_sec is null then
      select ks.position into v_pos from kind_sections ks where ks.kind_id = t.kind_id and ks.section_key = 'artifacts' and ks.deleted_at is null;
      insert into ticket_sections (tenant_id, ticket_id, section_key, position, body, version, created_by, updated_by)
        values (t.tenant_id, t.id, 'artifacts', coalesce(v_pos, 70), v_body, 1, v_me, v_me) returning id, version into v_sec, v_ver;
    else
      v_ver := v_ver + 1;
      update ticket_sections set body = v_body, version = v_ver, deleted_at = null, updated_by = v_me where id = v_sec;
    end if;
    insert into ticket_section_versions (tenant_id, ticket_id, section_id, version, body, edited_by, edited_by_clone, created_by)
      values (t.tenant_id, t.id, v_sec, v_ver, v_body, v_me, true, v_me);
    -- 承認待ち（承認するのは結果が届いた時点の担当者・D-128.25）。AI の成果物の承認は取り消せない扱い（D-128.177）
    insert into approvals (tenant_id, scope_id, ticket_id, kind, action_run_id, requested_by, approver_member_id, status_id,
                           subject_type, subject_id, irreversible, created_by)
      values (t.tenant_id, t.scope_id, t.id, 'artifact', r.id, v_me, t.assignee_member_id, 'pending',
              'ticket_section', v_sec, true, v_me);
    select count(*) into v_total from test_specs s where s.ticket_id = t.id and s.tenant_id = v_tenant and s.deleted_at is null;
    update action_runs
       set status_id = 'done', finished_at = now(), asking = null, updated_by = v_me,
           claude_result = jsonb_build_object('checks', v_checks, 'checks_ok', v_ok, 'checks_total', v_total),
           claude_events = claude_events || jsonb_build_array(jsonb_build_object('at', now(), 'kind', 'result', 'text', '結果を残しました。承認待ちです'))
     where id = r.id;
    perform app.ticket_stage_to(t.id, 'awaiting_approval', v_me);
    perform app.ticket_system_line(t.id, v_me, v_name || 'の Claude が作り終えました。承認待ちです');
  else
    update action_runs
       set status_id = 'stopped', stop_kind = 'claude', error_summary = v_reason, finished_at = now(), asking = null, updated_by = v_me,
           claude_events = claude_events || jsonb_build_array(jsonb_build_object('at', now(), 'kind', 'failed', 'text', v_reason))
     where id = r.id;
    perform app.ticket_system_line(t.id, v_me, v_name || 'の Claude が止まりました（' || v_reason || '）');
  end if;
  perform app.record_audit('action_runs.claude_finish', 'action_runs', r.id::text, 'C2',
                           jsonb_build_object('ticket_id', t.id, 'outcome', v_outcome));
  return jsonb_build_object('ok', true, 'ticket_id', t.id);
end $$;
revoke all on function app.claude_run_finish(uuid, jsonb) from public;
grant execute on function app.claude_run_finish(uuid, jsonb) to kaname_app;

-- ---------------------------------------------------------------- ③ 止める（20261127235900 の ② の本体の写し）
--   足すのは 1 か所だけ：実行を引いてチケットを見た直後、Claude の実行（agent claude）なら別の道
--   （止められるのは頼んだ人とワークスペースの管理者・段と旗に触らない・D-191.19・D-191.21）。PC の実行の道は前の版のまま
create or replace function app.run_stop(p_run uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); r action_runs%rowtype; t tickets%rowtype; j bridge_jobs%rowtype;
        v_stage text; v_job uuid; v_was text; v_why text;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then
    return jsonb_build_object('ok', false, 'code', 'FORBIDDEN');
  end if;
  -- 錠を取る前に、仕事の id だけを読む（id は変わらない）
  select x.bridge_job_id into v_job from action_runs x where x.id = p_run and x.tenant_id = v_tenant;
  if v_job is not null then
    select * into j from bridge_jobs where id = v_job for update;
  end if;
  select * into r from action_runs
   where id = p_run and tenant_id = v_tenant and ticket_id is not null and deleted_at is null for update;
  if r.id is null then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  select * into t from tickets where id = r.ticket_id and tenant_id = v_tenant and deleted_at is null for update;
  if t.id is null or not app.ticket_visible(t.id) then return jsonb_build_object('ok', false, 'code', 'NOT_FOUND'); end if;
  -- K-1532 Claude の実行：頼んだ人とワークスペースの管理者が止める。段と旗に触らない。以後の進み・結果は E-RUN-008
  if r.agent = 'claude' then
    perform app.claude_run_sweep(t.id);
    select * into r from action_runs where id = r.id;
    if r.created_by is distinct from v_me and not app.is_admin(v_me) then
      return jsonb_build_object('ok', false, 'code', 'FORBIDDEN_CLAUDE');
    end if;
    if r.status_id not in ('running', 'asking') then return jsonb_build_object('ok', false, 'code', 'DECIDED'); end if;
    v_was := r.status_id;
    v_why := app.member_name(v_me) || 'が止めました';
    update action_runs
       set status_id = 'stopped', stop_kind = 'person', error_summary = v_why, finished_at = now(), asking = null, updated_by = v_me,
           claude_events = claude_events || jsonb_build_array(jsonb_build_object('at', now(), 'kind', 'stop', 'text', v_why))
     where id = r.id returning * into r;
    perform app.ticket_system_line(t.id, v_me, app.member_name(v_me) || 'が Claude の仕事を止めました');
    perform app.record_audit('action_runs.stop', 'action_runs', r.id::text, 'C2',
                             jsonb_build_object('ticket_id', t.id, 'was', v_was, 'phase', r.phase));
    return jsonb_build_object('ok', true, 'run', jsonb_build_object(
             'id', r.id, 'ticket_id', r.ticket_id, 'phase', r.phase, 'status', r.status_id,
             'stopped_reason', r.error_summary, 'stopped_at', r.finished_at));
  end if;
  -- 担当者だけ（任せた人・マネージャーではない）。担当者がいないチケットは誰も止められない
  if t.assignee_member_id is distinct from v_me then return jsonb_build_object('ok', false, 'code', 'FORBIDDEN'); end if;
  if r.status_id not in ('queued', 'running', 'asking') then return jsonb_build_object('ok', false, 'code', 'DECIDED'); end if;
  select s.key into v_stage from ticket_stages s where s.id = t.stage_id;
  v_was := r.status_id;
  -- K-1191 片付けに失敗した印のある、待っている承認の後の実行を止めるときだけ理由の文を替える（D-190.3）
  if r.phase = 'execute' and j.id is not null and j.state_id = 'queued' and j.sweep_failed_at is not null then
    v_why := '片付けに失敗していたので、' || app.member_name(v_me) || 'が止めました';
  else
    v_why := app.member_name(v_me) || 'が止めました';
  end if;
  -- 実行を先に止まりにする（PC が遅れて返した結果は app.bridge_finish_job が使わない）
  update action_runs set status_id = 'stopped', error_summary = v_why, finished_at = now(), updated_by = v_me
   where id = r.id returning * into r;
  -- 待っている仕事はその場で止める（PC が取りに来ても渡らない）。動いている仕事は止める合図だけ（PC が読んで返すまで動いたまま）
  if j.id is not null and j.state_id = 'queued' then
    update bridge_jobs set state_id = 'stopped', finished_at = now(), partial = null, stopped_reason = v_why,
           stop_requested_at = now(), sweep_failed_at = null, sweep_error_code = null
     where id = j.id;
  elsif j.id is not null and j.state_id in ('running', 'asking') then
    update bridge_jobs set stop_requested_at = coalesce(stop_requested_at, now()) where id = j.id;
  end if;
  -- 試し打ち（phase dry_run）の実行を止めるときは段と旗に触らない（承認待ちのまま・K-746）
  if r.phase is distinct from 'dry_run' then
    if v_stage = 'running' then perform app.ticket_stage_to(t.id, 'doing', v_me); end if;
    update tickets set delegated_to_clone = false where id = t.id;
  end if;
  perform app.ticket_system_line(t.id, v_me, app.member_name(v_me) || 'が AI を止めました');
  perform app.record_audit('action_runs.stop', 'action_runs', r.id::text, 'C2',
                           jsonb_build_object('ticket_id', t.id, 'was', v_was, 'phase', r.phase));
  return jsonb_build_object('ok', true, 'run', jsonb_build_object(
           'id', r.id, 'ticket_id', r.ticket_id, 'phase', r.phase, 'status', r.status_id,
           'stopped_reason', r.error_summary, 'stopped_at', r.finished_at));
end $$;
revoke all on function app.run_stop(uuid) from public;
grant execute on function app.run_stop(uuid) to kaname_app;
