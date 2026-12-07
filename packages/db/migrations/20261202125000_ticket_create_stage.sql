-- 20261202125000 作る口の状態をマスタから選ぶ（K-1488・関門 C2・D-128.198・D-128.213）と、複製で写す子の優先度をマスタに合わせる（answer=7089daddfb52 の F2・answer=2f87b365b4b7）
--   作り直す関数は 2 つ（どちらも前の版の字のまま、★ の所だけ替えた）：
--   ① app.ticket_create（20261122101600 の版）：stage_id を受け、その段で作る。送らなければ会社の消していない段の先頭（position・id の順）
--     無い・別の会社・消した段は STAGE_GONE（404）・仕組みの段・完了・保留は STAGE_NOT_CREATABLE（409）。確かめの順は種別の次（担当者の前）
--   ② app.ticket_duplicate_apply（20261122100900 の版）：子の insert の priority・priority_reason だけを ticket_priorities（K-1422）に合わせる。子の状態は前のまま未着手
--   中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形

-- ---------------------------------------------------------------- ① 作る
create or replace function app.ticket_create(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id();
  v_scope uuid; v_kind uuid; v_assignee uuid; v_parent uuid; v_stage uuid; v_id uuid; v_number text;
  v_stage_in text := nullif(p->>'stage_id', ''); v_st ticket_stages%rowtype;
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
  -- ★ K-1488 が替えた所（ここから v_stage := の end if まで）：状態は会社の状態のマスタの段（stage_id）。送らなければ消していない段の先頭（position・id の順）。
  --   段の行は for share で押さえる（段を消す app.ticket_stage_delete は段の行を for update で押さえてから数えるので、作るが先なら消すは作る取引の確定を待って in_use、
  --   消すが先なら作るは消す取引の確定を待ち、読み直した行が消えていて STAGE_GONE になる・K1488-DB-002・003）。
  --   無い・別の会社・消した段・uuid の形でない字は 404 STAGE_GONE／仕組みの段・完了・保留は作るときに選べない 409 STAGE_NOT_CREATABLE（D-128.198・D-128.213）
  if v_stage_in is null then
    select id into v_stage from ticket_stages
     where tenant_id = v_tenant and deleted_at is null order by position, id limit 1 for share;
  else
    if v_stage_in !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return jsonb_build_object('ok', false, 'status', 404, 'code', 'STAGE_GONE', 'field', 'stage_id');
    end if;
    select * into v_st from ticket_stages
     where id = v_stage_in::uuid and tenant_id = v_tenant and deleted_at is null for share;
    if not found then
      return jsonb_build_object('ok', false, 'status', 404, 'code', 'STAGE_GONE', 'field', 'stage_id');
    end if;
    if v_st.is_fixed or v_st.key in ('done', 'hold') then
      return jsonb_build_object('ok', false, 'status', 409, 'code', 'STAGE_NOT_CREATABLE', 'field', 'stage_id');
    end if;
    v_stage := v_st.id;
  end if;
  if not app.ticket_member_ok(v_tenant, v_assignee) then
    return jsonb_build_object('ok', false, 'status', 404, 'code', 'ASSIGNEE_GONE', 'field', 'assignee_member_id');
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
                         start_on, due_on, priority, priority_reason, estimate_minutes, created_by, updated_by)
    values (v_tenant, v_scope, 'pending', v_kind, v_stage, p->>'title', v_assignee, v_parent,
            nullif(p->>'start_on', '')::date, (p->>'due_on')::date, coalesce(nullif(p->>'priority', ''), 'mid'),
            nullif(p->>'priority_reason', ''), nullif(p->>'estimate_minutes', '')::int, v_me, v_me)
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

-- ---------------------------------------------------------------- ② 複製で写す（子の優先度）
create or replace function app.ticket_duplicate_apply(p_new uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id();
  v_src uuid := nullif(p->>'source', '')::uuid; v_copy jsonb := coalesce(p->'copy', '[]'::jsonb);
  n tickets%rowtype; k tickets%rowtype; v_stage uuid; v_res jsonb; v_other uuid; c record;
  v_cid uuid; v_cnum text; v_assignee uuid; v_due date; v_start date; v_b jsonb; v_sid uuid; v_count integer := 0;
  v_req boolean; v_prio text; v_reason text;
begin
  if v_tenant is null or v_me is null or not app.member_ok() then
    raise exception 'app.ticket_duplicate_apply: 会社の人でない';
  end if;
  select * into n from tickets t where t.id = p_new and t.tenant_id = v_tenant and t.deleted_at is null;
  if n.id is null or v_src is null or jsonb_typeof(v_copy) <> 'array' then
    raise exception 'app.ticket_duplicate_apply: 写す先か元が無い';
  end if;
  -- 確認項目：元の消していない行を作った順に。文・種類・出どころは元のまま、チェックは外し、版 1・作った人は呼んだ人
  if v_copy ? 'specs' then
    insert into test_specs (tenant_id, ticket_id, check_kind, title, judge_type, params, source, source_ref_id, version,
                            created_by, updated_by, created_at)
      select v_tenant, p_new, s.check_kind, s.title, s.judge_type, s.params, s.source, s.source_ref_id, 1, v_me, v_me,
             now() + (row_number() over (order by s.created_at, s.id) * interval '1 microsecond')
        from test_specs s
       where s.ticket_id = v_src and s.tenant_id = v_tenant and s.deleted_at is null;
  end if;
  -- つながり：元の関連（向きは問わない）のうち、相手が消えていなくて呼んだ人に見える物だけ。派生元の線は写さない
  if v_copy ? 'links' then
    for c in select case when l.from_ticket_id = v_src then l.to_ticket_id else l.from_ticket_id end as other
               from ticket_links l
              where l.tenant_id = v_tenant and l.deleted_at is null and l.kind = 'related'
                and (l.from_ticket_id = v_src or l.to_ticket_id = v_src)
              order by l.created_at, l.id loop
      v_other := c.other;
      continue when not app.ticket_visible(v_other);
      v_res := app.ticket_link_put(p_new, v_other, 'related');
      continue when v_res->>'error' = 'gone';   -- 読んだ後に相手が消えた（写さない）
      if v_res ? 'error' then
        raise exception 'app.ticket_duplicate_apply: 関連を張れない（%）', v_res->>'error';
      end if;
    end loop;
  end if;
  -- 元へのつながり（派生元）は copy に関わらず 1 本（D-150.27。tickets.derived_from_ticket_id は使わない）
  v_res := app.ticket_link_derive(p_new, v_src);
  if v_res ? 'error' then
    raise exception 'app.ticket_duplicate_apply: 派生元を張れない（%）', v_res->>'error';
  end if;
  -- 子：口が ① の材料から本文を組んで渡した子ごとに、新しい子の行を直に書く（確認項目・項目の値・つながり・孫・業務の型は付けない）
  select id into v_stage from ticket_stages where tenant_id = v_tenant and key = 'todo' and deleted_at is null;
  for c in select x.value as v from jsonb_array_elements(coalesce(p->'children', '[]'::jsonb)) with ordinality as x(value, i) order by x.i loop
    select * into k from tickets t where t.id = nullif(c.v->>'id', '')::uuid and t.tenant_id = v_tenant and t.deleted_at is null;
    if k.id is null then
      raise exception 'app.ticket_duplicate_apply: 写す子が無い';
    end if;
    v_assignee := case when k.assignee_member_id is not null and app.ticket_member_ok(v_tenant, k.assignee_member_id)
                       then k.assignee_member_id else v_me end;
    v_due := case when k.due_on is null then n.due_on when n.due_on is null then k.due_on else least(k.due_on, n.due_on) end;
    v_start := case when k.start_on is not null and v_due is not null and k.start_on > v_due then null else k.start_on end;
    -- ★ K-1488 が替えた所（ここから v_reason の end if まで）：子の優先度と理由を会社の優先度のマスタ（ticket_priorities・K-1422）に合わせる
    --   （決める人の答え answer=7089daddfb52 の F2・answer=2f87b365b4b7）。段が理由の必須で子の理由が空なら既定の中（mid・理由 null）・
    --   必須でない段なら理由を写さない・段が引けなければ中。複製は止めない（tickets_priority_guard に当てない・K1488-API-010）
    select pr.reason_required into v_req from ticket_priorities pr
     where pr.tenant_id = v_tenant and pr.key = k.priority and pr.deleted_at is null;
    if not found then
      v_prio := 'mid'; v_reason := null;
    elsif v_req then
      if coalesce(btrim(k.priority_reason, E' \t\r\n　'), '') = '' then
        v_prio := 'mid'; v_reason := null;
      else
        v_prio := k.priority; v_reason := k.priority_reason;
      end if;
    else
      v_prio := k.priority; v_reason := null;
    end if;
    insert into tickets (tenant_id, scope_id, number, kind_id, stage_id, title, assignee_member_id, parent_ticket_id,
                         start_on, due_on, priority, priority_reason, estimate_minutes, created_by, updated_by)
      values (v_tenant, n.scope_id, 'pending', k.kind_id, v_stage, k.title, v_assignee, p_new,
              v_start, v_due, v_prio, v_reason, k.estimate_minutes, v_me, v_me)
      returning id, number into v_cid, v_cnum;
    v_b := c.v->'body';
    if v_b is not null and jsonb_typeof(v_b) <> 'null' then
      v_b := jsonb_build_object('doc', v_b->'doc', 'text', v_b->'text');
      if not app.ticket_body_valid(v_b) then
        raise exception 'app.ticket_duplicate_apply: 子の本文の形が違う';
      end if;
      insert into ticket_sections (tenant_id, ticket_id, section_key, position, body, version, created_by, updated_by)
        values (v_tenant, v_cid, 'body', 0, v_b, 1, v_me, v_me) returning id into v_sid;
      insert into ticket_section_versions (tenant_id, ticket_id, section_id, version, body, edited_by, created_by)
        values (v_tenant, v_cid, v_sid, 1, v_b, v_me, v_me);
    end if;
    v_res := app.ticket_link_derive(v_cid, k.id);
    if v_res ? 'error' then
      raise exception 'app.ticket_duplicate_apply: 子の派生元を張れない（%）', v_res->>'error';
    end if;
    -- 子の担当者への知らせ（画面の中の受け箱だけ・メールは出さない・D-125.130）。本文は番号と題名だけ
    if v_assignee <> v_me then
      insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key, created_by)
        values (v_tenant, v_assignee, 'inapp', 'ticket.assigned',
                jsonb_build_object('ticket_id', v_cid, 'number', v_cnum, 'title', k.title),
                'ticket.assigned:' || v_cid, v_me);
    end if;
    v_count := v_count + 1;
  end loop;
  -- 証跡（題名・本文・項目の値は書かない）
  insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload, created_by)
    values (v_tenant, v_me, 'member', 'ticket.duplicate', 'tickets', p_new::text, 'C2',
            jsonb_build_object('source_ticket_id', v_src, 'copy', v_copy, 'children', v_count), v_me);
  return jsonb_build_object('children', v_count);
end $$;
revoke all on function app.ticket_duplicate_apply(uuid, jsonb) from public;
grant execute on function app.ticket_duplicate_apply(uuid, jsonb) to kaname_app;
