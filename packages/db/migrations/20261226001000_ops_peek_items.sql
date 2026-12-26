-- 20261226001000_ops_peek_items 運営が 1 社の中を見ている間に、その会社の物を見るだけで読む（K-1934・関門 C2・D-192.17・D-156.50・D-156.3・D-128.68・D-128.108）
--   契約の口 listOpsPeekItems（一覧）・getOpsPeekItem（1 件・本文まで）。読めるのは チケット・承認待ち・分身の実行の記録 の 3 つ。変える関数は作らない。
--   ① app.ops_peek_grant(会社)：呼んだ運営の人（ops_require('peek')）が、その会社にいま効いている許可（閉じていない・期限の前・取り消していない）の id。無ければ null
--   ② app.ops_peek_items(会社, 種類)：許可が無ければ {"error":"not_open"}（口が 409 E-OPS-002）。あれば新しい順に 50 件までの並び
--      1 行は { id, kind, ref, title, state, person, at }。運営の記録と会社の記録に peek.list（種類つき）
--   ③ app.ops_peek_item(物の id)：3 つの表から id で探し（無い・消した → P0002 → 404）、その会社の許可が無ければ {"error":"not_open"}。
--      答えは一覧の 7 欄に sections（チケットの本文の区画・並びの順。本文 1 枚の行 {doc, text} は文書の木 doc を返す・前の区画 {text} はそのまま）と note（承認のひとこと・実行の止まった訳）。運営の記録と会社の記録に peek.read
--      預けたログイン情報・AI の実行の中身（claude_events・claude_result）は返さない
--   ④ app.ops_audit_action_label：peek.list・peek.read の字を足す（ほかの字は 20261128015100 のまま）
--   どの関数も security definer・search_path に pg_temp・public から外し、アプリの接続（kaname_app）にだけ渡す（D-128.171）。時刻は UTC・ミリ秒まで・末尾 Z の字

create or replace function app.ops_peek_grant(p_tenant uuid) returns uuid
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_om uuid;
  v_grant uuid;
begin
  v_om := app.ops_require('peek');
  perform app.ops_target(p_tenant);
  select x.id into v_grant
    from support_access_grants x
   where x.tenant_id = p_tenant and x.ops_member_id = v_om and x.deleted_at is null
     and x.closed_at is null and x.revoked_at is null and x.expires_at > now()
   order by x.expires_at desc, x.id desc
   limit 1;
  return v_grant;
end $$;
revoke all on function app.ops_peek_grant(uuid) from public;

create or replace function app.ops_peek_time(p_at timestamptz) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;
revoke all on function app.ops_peek_time(timestamptz) from public;
-- 時刻を字にするだけ（表を読まない）。呼ぶ関数の文脈で動く行の関数から呼ぶので、kaname_app に渡す（K-426）
grant execute on function app.ops_peek_time(timestamptz) to kaname_app;

-- 1 行の 7 欄（一覧と 1 件で同じ形）。チケット
create or replace function app.ops_peek_ticket_rows(p_tenant uuid, p_item uuid, p_limit integer) returns jsonb
language sql stable set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(x.j order by x.at desc, x.id desc), '[]'::jsonb)
    from (
      select t.id, t.updated_at as at,
             jsonb_build_object('id', t.id, 'kind', 'tickets', 'ref', t.number, 'title', t.title, 'state', st.name,
                                'person', m.display_name, 'at', app.ops_peek_time(t.updated_at)) as j
        from tickets t
        left join ticket_stages st on st.id = t.stage_id
        left join members m on m.id = t.assignee_member_id
       where t.tenant_id = p_tenant and t.deleted_at is null and t.draft_import_id is null
         and (p_item is null or t.id = p_item)
       order by t.updated_at desc, t.id desc
       limit p_limit) x
$$;
revoke all on function app.ops_peek_ticket_rows(uuid, uuid, integer) from public;

-- 承認待ち（決めていない・取り下げていない）。題は付いたチケット（無ければ null）・人は頼んだ人
create or replace function app.ops_peek_approval_rows(p_tenant uuid, p_item uuid, p_limit integer) returns jsonb
language sql stable set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(x.j order by x.at desc, x.id desc), '[]'::jsonb)
    from (
      select a.id, a.created_at as at,
             jsonb_build_object('id', a.id, 'kind', 'approvals', 'ref', t.number, 'title', t.title, 'state', 'waiting',
                                'person', m.display_name, 'at', app.ops_peek_time(a.created_at)) as j
        from approvals a
        left join tickets t on t.id = a.ticket_id
        left join members m on m.id = a.requested_by
       where a.tenant_id = p_tenant and a.deleted_at is null and a.decided_at is null and a.withdrawn_at is null
         and (p_item is null or a.id = p_item)
       order by a.created_at desc, a.id desc
       limit p_limit) x
$$;
revoke all on function app.ops_peek_approval_rows(uuid, uuid, integer) from public;

-- 分身の実行の記録。状態は status_id の鍵のまま（字は画面が決める）・人は実行を始めた人
create or replace function app.ops_peek_run_rows(p_tenant uuid, p_item uuid, p_limit integer) returns jsonb
language sql stable set search_path = public, app, pg_temp as $$
  select coalesce(jsonb_agg(x.j order by x.at desc, x.id desc), '[]'::jsonb)
    from (
      select r.id, coalesce(r.started_at, r.created_at) as at,
             jsonb_build_object('id', r.id, 'kind', 'runs', 'ref', t.number, 'title', t.title, 'state', r.status_id,
                                'person', m.display_name, 'at', app.ops_peek_time(coalesce(r.started_at, r.created_at))) as j
        from action_runs r
        left join tickets t on t.id = r.ticket_id
        left join members m on m.id = r.created_by
       where r.tenant_id = p_tenant and r.deleted_at is null
         and (p_item is null or r.id = p_item)
       order by coalesce(r.started_at, r.created_at) desc, r.id desc
       limit p_limit) x
$$;
revoke all on function app.ops_peek_run_rows(uuid, uuid, integer) from public;

create or replace function app.ops_peek_items(p_tenant uuid, p_kind text) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_grant uuid;
  v_name text;
  v_rows jsonb;
begin
  perform app.ops_require('peek');
  if p_kind is null or p_kind not in ('tickets', 'approvals', 'runs') then
    raise exception '種類は tickets・approvals・runs' using errcode = 'invalid_parameter_value';
  end if;
  v_grant := app.ops_peek_grant(p_tenant);
  if v_grant is null then
    return jsonb_build_object('error', 'not_open');
  end if;
  v_rows := case p_kind
    when 'tickets' then app.ops_peek_ticket_rows(p_tenant, null, 50)
    when 'approvals' then app.ops_peek_approval_rows(p_tenant, null, 50)
    else app.ops_peek_run_rows(p_tenant, null, 50)
  end;
  select t.name into v_name from tenants t where t.id = p_tenant;
  perform app.record_ops_audit(p_tenant, 'peek.list', 'support_access_grants', v_grant::text, v_grant,
                               jsonb_build_object('target_label', v_name, 'kind', p_kind));
  return jsonb_build_object('data', v_rows);
end $$;
revoke all on function app.ops_peek_items(uuid, text) from public;
grant execute on function app.ops_peek_items(uuid, text) to kaname_app;

create or replace function app.ops_peek_item(p_item uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid;
  v_kind text;
  v_grant uuid;
  v_name text;
  v_row jsonb;
  v_sections jsonb := '[]'::jsonb;
  v_note text;
begin
  -- 運営の人でなければ、物が在るかを見る前に断る（在るかを漏らさない）
  perform app.ops_require('peek');
  select x.tenant_id, x.kind into v_tenant, v_kind
    from (
      select t.tenant_id, 'tickets'::text as kind from tickets t
       where t.id = p_item and t.deleted_at is null and t.draft_import_id is null
      union all
      select a.tenant_id, 'approvals' from approvals a where a.id = p_item and a.deleted_at is null
      union all
      select r.tenant_id, 'runs' from action_runs r where r.id = p_item and r.deleted_at is null
    ) x
   limit 1;
  if v_tenant is null then
    raise exception '物が無い' using errcode = 'no_data_found';
  end if;
  v_grant := app.ops_peek_grant(v_tenant);
  if v_grant is null then
    return jsonb_build_object('error', 'not_open');
  end if;
  if v_kind = 'tickets' then
    v_row := app.ops_peek_ticket_rows(v_tenant, p_item, 1) -> 0;
    select coalesce(jsonb_agg(jsonb_build_object('key', s.section_key, 'body', coalesce(s.body -> 'doc', s.body)) order by s.position, s.section_key), '[]'::jsonb)
      into v_sections
      from ticket_sections s
     where s.ticket_id = p_item and s.tenant_id = v_tenant and s.deleted_at is null;
  elsif v_kind = 'approvals' then
    v_row := app.ops_peek_approval_rows(v_tenant, p_item, 1) -> 0;
    select nullif(btrim(coalesce(a.note, '')), '') into v_note from approvals a where a.id = p_item;
  else
    v_row := app.ops_peek_run_rows(v_tenant, p_item, 1) -> 0;
    select nullif(btrim(coalesce(r.error_summary, '')), '') into v_note from action_runs r where r.id = p_item;
  end if;
  if v_row is null then
    -- 決めた・取り下げた承認など、一覧に出ない物は無い物と同じ
    raise exception '物が無い' using errcode = 'no_data_found';
  end if;
  select t.name into v_name from tenants t where t.id = v_tenant;
  perform app.record_ops_audit(v_tenant, 'peek.read',
                               case v_kind when 'tickets' then 'tickets' when 'approvals' then 'approvals' else 'action_runs' end,
                               p_item::text, v_grant,
                               jsonb_build_object('target_label', v_name, 'kind', v_kind));
  return jsonb_build_object('data', v_row || jsonb_build_object('workspace_id', v_tenant, 'sections', v_sections, 'note', v_note));
end $$;
revoke all on function app.ops_peek_item(uuid) from public;
grant execute on function app.ops_peek_item(uuid) to kaname_app;

-- ④ 運営の記録の字（peek.list・peek.read を足す。ほかは 20261128015100_ops_workspace_log.sql と同じ）
create or replace function app.ops_audit_action_label(p_action text) returns text
language sql immutable set search_path = public, app, pg_temp as $$
  select case p_action
    when 'peek.open' then '中を見た'
    when 'peek.close' then '中を見るのを閉じた'
    when 'peek.list' then '中の一覧を見た'
    when 'peek.read' then '中の 1 件を開いた'
    when 'workspace.stop_scheduled' then '止める日を決めた'
    when 'workspace.stop' then '止めた'
    when 'workspace.resume' then '再開した'
    when 'verification.resend' then '本人確認のメールを送り直した'
    when 'plan.change' then '代わりにプランを変えた'
    when 'invoice.issue' then '請求書を出した'
    when 'payment.record' then '入金を記録した'
    when 'notice.send' then 'お知らせを送った'
    when 'inquiry.take' then '問い合わせの担当を取った'
    when 'inquiry.release' then '問い合わせの担当を外した'
    when 'inquiry.done' then '問い合わせを済みにした'
    when 'inquiry.reopen' then '問い合わせを開き直した'
    when 'inquiry.later' then '問い合わせを後でにした'
    when 'inquiry.reply' then '問い合わせに返した'
    when 'inquiry.note' then '社内メモを書いた'
    when 'invoice.overdue_notice' then '期限を過ぎた知らせを出した'
    when 'pwned.acknowledge' then '照合が使えなかった登録を確かめた'
    else '運営の操作'
  end
$$;
revoke all on function app.ops_audit_action_label(text) from public;
