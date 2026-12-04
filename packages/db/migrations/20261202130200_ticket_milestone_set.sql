-- 20261202130200 チケットの節目を選ぶ・替える・外す（K-1492・関門 C2・D-128.211・D-128.210・D-128.152・answer=64c4dc682019）
--   列・表は足さない（表 ticket_milestones・列 tickets.milestone_id・守りの引き金 tickets_milestone_guard・更新の行の引き金
--   tickets_change_milestone は K-1490 の 20261202130000）。足す関数は 2 つ、作り直す関数は 2 つ：
--     ① app.ticket_milestone_set：人がチケットの節目を選ぶ・替える・外す。口 updateTicket の組 ticketMilestone が呼ぶ（K-387 の表に 1 組足す）。
--        列を書くだけ。更新の行と証跡は取引の終わりに K-1490 の引き金が K-1462 の app.ticket_change_log で書く（だから答えの message_id は null）。知らせは出さない
--     ② app.ticket_milestone_of：詳細（getTicket）に出す今の節目 { id, name, due_on }（見えない・無いは null）
--     ③ app.ticket_create：K-1488 の版（20261202125000_ticket_create_stage.sql・段の所）の中身のまま、節目の確かめと insert の列だけを足す。
--        後で別の葉が app.ticket_create を作り直すときは、この版から始める
--     ④ app.ticket_duplicate_read：20261122100900 の版の中身のまま、答えの src に milestone_id を足す（複製で項目と一緒に節目を写す）
--   節目は app.ticket_milestone_set だけが人の変更として書く。更新の行は引き金 tickets_change_milestone（K-1490）。
--   どの関数も呼んだ人を app.user_id() で引く。security definer・search_path に pg_temp・public から外し kaname_app に渡す（② は security invoker）。
--   中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形（create or replace）

-- ---------------------------------------------------------------- ① 人が節目を選ぶ・替える・外す（1 つの処理）
--   答え：{ ticket: {id, number, updated_at, milestone_id}, changed, message_id: null } か
--         { error: not_member | not_found | not_writable | milestone_gone | bad_milestone | guard_failed, field? }
create or replace function app.ticket_milestone_set(p_ticket uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype;
        v_p jsonb := coalesce(p, '{}'::jsonb); v_err text; v_new uuid;
        c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
begin
  if v_tenant is null or v_me is null then return jsonb_build_object('error', 'not_member'); end if;
  -- 守りの判定（今のメンバーか）の所で例外になったら、外に投げずに guard_failed を返して何も書かない（fail-closed・D-136.1）
  begin
    if not app.approval_member_now() then v_err := 'not_member'; end if;
  exception when others then
    return jsonb_build_object('error', 'guard_failed');
  end;
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  -- 同じチケットの同時の 2 本は 1 本ずつにする（チケットの行で待ち合わせる。後の 1 本は前の 1 本が書いた後の行を見る）
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant for no key update;
  if t.id is null or t.deleted_at is not null then return jsonb_build_object('error', 'not_found'); end if;
  begin
    if not app.ticket_visible(t.id) then v_err := 'not_found';
    elsif not app.ticket_writable(t.id) then v_err := 'not_writable';
    end if;
  exception when others then
    return jsonb_build_object('error', 'guard_failed');
  end;
  if v_err is not null then return jsonb_build_object('error', v_err); end if;

  -- 値：uuid の字か null（数・真偽・並び・uuid でない字・鍵なしは bad_milestone）
  if jsonb_typeof(v_p -> 'milestone_id') = 'null' then
    v_new := null;
  elsif jsonb_typeof(v_p -> 'milestone_id') = 'string' and (v_p ->> 'milestone_id') ~ c_uuid then
    v_new := (v_p ->> 'milestone_id')::uuid;
  else
    return jsonb_build_object('error', 'bad_milestone', 'field', 'milestone_id');
  end if;
  -- 選べる節目：チケットの会社の消していない節目（期日を過ぎた節目も選べる・D-128.210）。行を for share で押さえる
  --   （K-1491 の消す関数は節目の行を for update で先に押さえる。消す取引の途中なら確定を待ち、読み直すと deleted_at が在って milestone_gone）
  if v_new is not null then
    perform 1 from ticket_milestones ms
      where ms.id = v_new and ms.tenant_id = t.tenant_id and ms.deleted_at is null for share;
    if not found then return jsonb_build_object('error', 'milestone_gone'); end if;
  end if;

  -- 何も変わらない（同じ節目・もともと無いのを外す・二度押し）：何も書かない
  if v_new is not distinct from t.milestone_id then
    return jsonb_build_object('ticket', jsonb_build_object('id', t.id, 'number', t.number, 'updated_at', t.updated_at, 'milestone_id', t.milestone_id),
                              'changed', false, 'message_id', null);
  end if;

  -- 書く：列だけ（更新の行・証跡は取引の終わりに K-1490 の引き金 tickets_change_milestone）
  update tickets set milestone_id = v_new, updated_by = v_me where id = t.id returning * into t;
  return jsonb_build_object('ticket', jsonb_build_object('id', t.id, 'number', t.number, 'updated_at', t.updated_at, 'milestone_id', t.milestone_id),
                            'changed', true, 'message_id', null);
end $$;
revoke all on function app.ticket_milestone_set(uuid, jsonb) from public;
grant execute on function app.ticket_milestone_set(uuid, jsonb) to kaname_app;

-- ---------------------------------------------------------------- ② 詳細に出す今の節目（名前と期日はいつも今の値）
--   行の守りの中で読む（security invoker）。見えない・無い・節目なしは null
create or replace function app.ticket_milestone_of(p_ticket uuid) returns jsonb
language sql stable security invoker set search_path = public, app, pg_temp as $$
  select jsonb_build_object('id', ms.id, 'name', ms.name, 'due_on', to_char(ms.due_on, 'YYYY-MM-DD'))
    from tickets t
    join ticket_milestones ms on ms.id = t.milestone_id and ms.tenant_id = t.tenant_id
   where t.id = p_ticket and t.deleted_at is null and app.ticket_visible(t.id)
$$;
revoke all on function app.ticket_milestone_of(uuid) from public;
grant execute on function app.ticket_milestone_of(uuid) to kaname_app;

-- ---------------------------------------------------------------- ③ 作る（K-1488 の版に節目を足す）
create or replace function app.ticket_create(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id();
  v_scope uuid; v_kind uuid; v_assignee uuid; v_parent uuid; v_stage uuid; v_id uuid; v_number text;
  v_stage_row record; v_milestone uuid;
  v_sid uuid; v_body_in jsonb; nm uuid; v_notify uuid[];
  v_specs jsonb := coalesce(p->'specs', '[]'::jsonb); v_spec record; v_spec_err text; v_fields jsonb;
  v_links jsonb := coalesce(p->'links', '[]'::jsonb); v_link record; v_link_res jsonb; v_link_err text;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then
    return jsonb_build_object('ok', false, 'status', 403, 'code', 'FORBIDDEN');
  end if;
  v_scope := nullif(p->>'scope_id', '')::uuid; v_kind := nullif(p->>'kind_id', '')::uuid;
  v_assignee := nullif(p->>'assignee_member_id', '')::uuid; v_parent := nullif(p->>'parent_ticket_id', '')::uuid;
  if not exists (select 1 from scopes s where s.id = v_scope and s.tenant_id = v_tenant and s.deleted_at is null)
     or not has_permission(v_me, 'tickets', v_scope, 'edit') then
    return jsonb_build_object('ok', false, 'status', 403, 'code', 'FORBIDDEN', 'field', 'scope_id');
  end if;
  if not exists (select 1 from ticket_kinds k where k.id = v_kind and k.tenant_id = v_tenant and k.deleted_at is null) then
    return jsonb_build_object('ok', false, 'status', 404, 'code', 'KIND_GONE', 'field', 'kind_id');
  end if;
  -- 段（K-1488）：stage_id が無ければ会社の消していない段の先頭（position・id の順）。在れば段の行を for share で押さえ
  --   （段を消す app.ticket_stage_delete は段の行を for update で押さえてから数えるので、どちらの順でも消した段にチケットができない）、
  --   無い・別の会社・消した段は STAGE_GONE（404）、仕組みの段・完了・保留は STAGE_NOT_CREATABLE（409）
  if nullif(p->>'stage_id', '') is null then
    select s.id into v_stage from ticket_stages s
      where s.tenant_id = v_tenant and s.deleted_at is null order by s.position, s.id limit 1;
  else
    select s.id, s.key, s.is_fixed into v_stage_row from ticket_stages s
      where s.id = (p->>'stage_id')::uuid and s.tenant_id = v_tenant and s.deleted_at is null for share;
    if not found then
      return jsonb_build_object('ok', false, 'status', 404, 'code', 'STAGE_GONE', 'field', 'stage_id');
    end if;
    if v_stage_row.is_fixed or v_stage_row.key in ('done', 'hold') then
      return jsonb_build_object('ok', false, 'status', 409, 'code', 'STAGE_NOT_CREATABLE', 'field', 'stage_id');
    end if;
    v_stage := v_stage_row.id;
  end if;
  if not app.ticket_member_ok(v_tenant, v_assignee) then
    return jsonb_build_object('ok', false, 'status', 404, 'code', 'ASSIGNEE_GONE', 'field', 'assignee_member_id');
  end if;
  -- 節目（K-1492）：同じ会社の消していない節目だけ。行を for share で押さえる（K-1491 の消す関数は節目の行を for update で先に押さえてから移すので、
  --   消す取引の途中なら確定を待ち、読み直すと deleted_at が在って MILESTONE_GONE。選ぶ側が先なら消す側が待ち、その後の移しがこのチケットも移す）
  v_milestone := nullif(p->>'milestone_id', '')::uuid;
  if v_milestone is not null then
    perform 1 from ticket_milestones ms
      where ms.id = v_milestone and ms.tenant_id = v_tenant and ms.deleted_at is null for share;
    if not found then
      return jsonb_build_object('ok', false, 'status', 404, 'code', 'MILESTONE_GONE', 'field', 'milestone_id');
    end if;
  end if;
  if v_parent is not null and not exists (
       select 1 from tickets t where t.id = v_parent and t.tenant_id = v_tenant and t.deleted_at is null and app.ticket_visible(t.id)) then
    return jsonb_build_object('ok', false, 'status', 404, 'code', 'PARENT_NOT_FOUND', 'field', 'parent_ticket_id');
  end if;
  select coalesce(array_agg(distinct x::uuid), '{}') into v_notify from jsonb_array_elements_text(coalesce(p->'notify_member_ids', '[]'::jsonb)) x;
  foreach nm in array v_notify loop
    if not app.ticket_member_ok(v_tenant, nm) then
      return jsonb_build_object('ok', false, 'status', 404, 'code', 'NOTIFY_GONE', 'field', 'notify_member_ids');
    end if;
  end loop;
  -- 本文 1 枚（body）：doc と text の 2 つだけを取り、形と上限を確かめる（口が先に確かめるので、ここは最後の砦）。
  --   無い・null なら空の本文（版 1）。区画の入力は読まない（知らない鍵として捨てる・K-578）
  if p->'body' is not null and jsonb_typeof(p->'body') <> 'null' then
    v_body_in := jsonb_build_object('doc', p->'body'->'doc', 'text', p->'body'->'text');
  else
    v_body_in := jsonb_build_object('doc', jsonb_build_object('type', 'doc', 'content', '[]'::jsonb), 'text', '');
  end if;
  if not app.ticket_body_valid(v_body_in) then
    return jsonb_build_object('ok', false, 'status', 422, 'code', 'BODY_INVALID', 'field', 'body');
  end if;
  -- 確認項目の文（K-437）：1 件ずつ K-434 の app.test_spec_title_check で確かめる（前後の空白を落として 1〜200 字・長さは生の字）。外れは 422・欄 specs.<番号>
  if jsonb_typeof(v_specs) <> 'array' then
    return jsonb_build_object('ok', false, 'status', 422, 'code', 'SPEC_INVALID', 'field', 'specs');
  end if;
  for v_spec in select e.value, e.n from jsonb_array_elements(v_specs) with ordinality as e(value, n) loop
    v_spec_err := app.test_spec_title_check(v_spec.value);
    if v_spec_err is not null then
      return jsonb_build_object('ok', false, 'status', 422, 'code', 'SPEC_INVALID', 'field', 'specs.' || (v_spec.n - 1));
    end if;
  end loop;
  begin   -- 断り（会社の項目）でこの塊を丸ごと戻すための入れ子（下の exception when sqlstate 'KF437'）
  begin
    insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, parent_ticket_id,
                         start_on, due_on, priority, priority_reason, estimate_minutes, milestone_id, created_by, updated_by)
    values (v_tenant, v_scope, 'pending', v_kind, v_stage, p->>'title', v_assignee, v_parent,
            nullif(p->>'start_on', '')::date, (p->>'due_on')::date, coalesce(nullif(p->>'priority', ''), 'mid'),
            nullif(p->>'priority_reason', ''), nullif(p->>'estimate_minutes', '')::int, v_milestone, v_me, v_me)
    returning id, number into v_id, v_number;
  exception when sqlstate '22023' then
    if sqlerrm like '%3 段%' then return jsonb_build_object('ok', false, 'status', 409, 'code', 'PARENT_DEPTH', 'field', 'parent_ticket_id'); end if;
    raise;
  end;
  insert into ticket_sections (tenant_id, ticket_id, section_key, position, body, version, created_by, updated_by)
    values (v_tenant, v_id, 'body', 0, v_body_in, 1, v_me, v_me) returning id into v_sid;
  insert into ticket_section_versions (tenant_id, ticket_id, section_id, version, body, edited_by, created_by)
    values (v_tenant, v_id, v_sid, 1, v_body_in, v_me, v_me);
  -- 会社の項目の値（K-437・K-564）：確かめと書き込みは app.ticket_fields_set 1 つだけ（作るとき＝p_create true：値の行だけを書く・必須の項目は送らなくても見る）。
  --   断り（field_not_found＝404・not_in_kind・bad_option・bad_type・required_empty＝409）はこの塊ごと戻して言葉を返す
  v_fields := app.ticket_fields_set(v_id, coalesce(p->'fields', '{}'::jsonb), true);
  if v_fields ? 'error' then
    raise exception using errcode = 'KF437', message = v_fields->>'error';
  end if;
  -- 確認項目（K-437）：文だけの行（チェック無し・出どころ manual・版 1）を渡した順に 1 文で入れる。やり取りの行は足さない（作った時は更新でない）
  insert into test_specs (tenant_id, ticket_id, check_kind, title, params, created_by, updated_by, created_at)
    select v_tenant, v_id, null, btrim(e.value #>> '{}', E' \t\r\n\f\v　'), '{}'::jsonb, v_me, v_me,
           now() + (e.n * interval '1 microsecond')
      from jsonb_array_elements(v_specs) with ordinality as e(value, n);
  -- つながり（K-581）：links を並びの順に 1 件ずつ K-441 の app.ticket_link_add で張る（確かめと証跡はその関数の 1 か所）。
  --   断り（相手が無い・消した・見えない・別の会社＝404／相手に書けない＝403）はこの塊ごと戻して言葉を返す。起きないはずの言葉は例外（取引ごと戻す）
  if jsonb_typeof(v_links) <> 'array' then
    raise exception 'app.ticket_create: links は並びで渡す';
  end if;
  for v_link in select e.value from jsonb_array_elements(v_links) with ordinality as e(value, n) order by e.n loop
    v_link_res := app.ticket_link_add(v_id, jsonb_build_object('other_ticket_id', v_link.value->>'other_ticket_id',
                                                               'kind', v_link.value->>'kind'));
    if (v_link_res->>'ok') = 'true' then
      continue;
    end if;
    v_link_err := v_link_res->>'error';
    if v_link_err in ('not_found', 'gone') then
      raise exception using errcode = 'KL581', message = 'LINK_GONE';
    elsif v_link_err in ('not_writable', 'not_member') then
      raise exception using errcode = 'KL581', message = 'LINK_FORBIDDEN';
    end if;
    raise exception 'app.ticket_create: つなぐ所の知らない答え（%）', coalesce(v_link_err, 'null');
  end loop;
  if v_assignee <> v_me then
    insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key, created_by)
      values (v_tenant, v_assignee, 'inapp', 'ticket.assigned', jsonb_build_object('ticket_id', v_id, 'number', v_number, 'title', p->>'title'),
              'ticket_assigned:' || v_id || ':' || v_assignee, v_me);
  end if;
  foreach nm in array v_notify loop
    if nm <> v_me and nm <> v_assignee then
      insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key, created_by)
        values (v_tenant, nm, 'inapp', 'ticket.created', jsonb_build_object('ticket_id', v_id, 'number', v_number, 'title', p->>'title'),
                'ticket_created:' || v_id || ':' || nm, v_me);
    end if;
  end loop;
  for nm in select (x)::uuid from unnest(array[nullif(p->>'draft_id', ''), nullif(p->>'source_draft_id', '')]) as x where x is not null loop
    delete from app.ticket_drafts where tenant_id = v_tenant and member_id = v_me and draft_id = nm;
    insert into app.ticket_drafts_used (tenant_id, member_id, draft_id) values (v_tenant, v_me, nm)
      on conflict (tenant_id, member_id, draft_id) do update set used_at = now();
  end loop;
  delete from app.ticket_drafts_used where tenant_id = v_tenant and member_id = v_me and used_at < now() - interval '30 days';
  exception when sqlstate 'KF437' then
    return jsonb_build_object('ok', false, 'status', case when sqlerrm = 'field_not_found' then 404 else 409 end,
                              'code', 'FIELD', 'field', 'fields', 'detail', sqlerrm);
    when sqlstate 'KL581' then
      return jsonb_build_object('ok', false, 'status', case when sqlerrm = 'LINK_GONE' then 404 else 403 end, 'code', sqlerrm);
  end;
  return jsonb_build_object('ok', true, 'id', v_id, 'number', v_number);
end $$;
revoke all on function app.ticket_create(jsonb) from public;
grant execute on function app.ticket_create(jsonb) to kaname_app;

-- ---------------------------------------------------------------- ④ 複製の材料（20261122100900 の版に src.milestone_id を足す）
--   答え：{error: not_member|gone|depth} か
--   {ok, src:{assignee_member_id, priority, priority_reason, estimate_minutes, milestone_id}, body:{doc}|null, fields:{<項目の id>: 値}, children:[{id, body:{doc}|null}]}
create or replace function app.ticket_duplicate_read(p_src uuid, p_copy text[], p_kind uuid, p_parent uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); v_copy text[] := coalesce(p_copy, '{}');
  s tickets%rowtype; v_kids uuid[] := '{}'; v_depth integer := 1; v_cur uuid := p_parent; v_next uuid;
  v_body jsonb := null; v_fields jsonb := '{}'::jsonb; v_children jsonb := '[]'::jsonb; fv record; v_norm jsonb; k record;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then
    return jsonb_build_object('error', 'not_member');
  end if;
  if p_src is null or not app.ticket_visible(p_src) then
    return jsonb_build_object('error', 'gone');
  end if;
  perform 1 from tickets t
    where t.tenant_id = v_tenant
      and (t.id = p_src or ('children' = any (v_copy) and t.parent_ticket_id = p_src and t.deleted_at is null))
    order by t.id for update;
  -- 止めた後に読み直す（待っている間に消された元は見えない）
  select * into s from tickets t where t.id = p_src and t.tenant_id = v_tenant and t.deleted_at is null;
  if s.id is null or not app.ticket_visible(p_src) then
    return jsonb_build_object('error', 'gone');
  end if;
  -- 写す子：直接の子のうち、消していない・呼んだ人に見える・種別が消えていない物（孫は写さない）
  if 'children' = any (v_copy) then
    select coalesce(array_agg(t.id order by t.created_at, t.id), '{}') into v_kids
      from tickets t
      join ticket_kinds tk on tk.id = t.kind_id and tk.tenant_id = v_tenant and tk.deleted_at is null
     where t.parent_ticket_id = p_src and t.tenant_id = v_tenant and t.deleted_at is null and app.ticket_visible(t.id);
    if array_length(v_kids, 1) > 0 then
      -- 新しいチケットの段（親の鎖を数えて +1）に子 1 段を足して 3 を超えるなら断る（D-125.51）。無い親は数えない（② が 404 にする）
      while v_cur is not null and v_depth < 10 loop
        select t.parent_ticket_id into v_next from tickets t where t.id = v_cur and t.tenant_id = v_tenant;
        exit when not found;
        v_depth := v_depth + 1;
        v_cur := v_next;
      end loop;
      if v_depth + 1 > 3 then
        return jsonb_build_object('error', 'depth');
      end if;
    end if;
  end if;
  -- 本文：元に本文の行（鍵 body・消していない）があり text が空でないときだけ（前の形の区画は読まない）
  if 'body' = any (v_copy) then
    select jsonb_build_object('doc', ts.body->'doc') into v_body
      from ticket_sections ts
     where ts.ticket_id = p_src and ts.tenant_id = v_tenant and ts.section_key = 'body' and ts.deleted_at is null
       and coalesce(btrim(ts.body->>'text'), '') <> ''
     limit 1;
  end if;
  -- 会社の項目の値：項目が消えていない・新しい種別に出る・今の決まり（型・選択肢）に合う物だけ（合わない物は黙って写さない）
  if 'fields' = any (v_copy) then
    for fv in select v.field_id, v.value
                from ticket_field_values v
                join custom_fields cf on cf.id = v.field_id and cf.tenant_id = v_tenant and cf.deleted_at is null
               where v.ticket_id = p_src and v.tenant_id = v_tenant and v.deleted_at is null
                 and (not exists (select 1 from custom_field_kinds ck where ck.field_id = cf.id and ck.tenant_id = v_tenant)
                      or exists (select 1 from custom_field_kinds ck where ck.field_id = cf.id and ck.tenant_id = v_tenant
                                    and ck.kind_id = p_kind and ck.deleted_at is null))
               order by v.field_id loop
      v_norm := app.custom_field_normalize(fv.field_id, fv.value);
      if (v_norm->>'ok') = 'true' and jsonb_typeof(v_norm->'value') is distinct from 'null' and v_norm->'value' is not null then
        v_fields := v_fields || jsonb_build_object(fv.field_id::text, v_norm->'value');
      end if;
    end loop;
  end if;
  for k in select t.id from tickets t where t.id = any (v_kids) order by t.created_at, t.id loop
    v_children := v_children || jsonb_build_array(jsonb_build_object(
      'id', k.id,
      'body', (select jsonb_build_object('doc', ts.body->'doc') from ticket_sections ts
                where ts.ticket_id = k.id and ts.tenant_id = v_tenant and ts.section_key = 'body' and ts.deleted_at is null limit 1)));
  end loop;
  return jsonb_build_object(
    'ok', true,
    'src', jsonb_build_object('assignee_member_id', s.assignee_member_id, 'priority', s.priority,
                              'priority_reason', s.priority_reason, 'estimate_minutes', s.estimate_minutes,
                              'milestone_id', s.milestone_id),
    'body', v_body,
    'fields', v_fields,
    'children', v_children);
end $$;
revoke all on function app.ticket_duplicate_read(uuid, text[], uuid, uuid) from public;
grant execute on function app.ticket_duplicate_read(uuid, text[], uuid, uuid) to kaname_app;
