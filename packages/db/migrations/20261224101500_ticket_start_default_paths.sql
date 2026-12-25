-- 20261224101500 チケットができる残りの道でも「開始日が空なら登録日」（K-1631・K-1605 の続き・関門 C2・D-128.130）
--   起きていたこと：作る口 createTicket は口の checkCreate が開始日の既定（日本の暦の今日）を入れる（K-1605）が、次の 2 つの道は通らなかった。
--     ・依頼を受けてチケットにする app.client_request_accept：app.ticket_create に渡す鍵を決め打ちしていて start_on が無かった（開始日なしで作る）
--     ・複製で一緒に写す子 app.ticket_duplicate_apply：元の子の開始日を写すだけで、元が空なら空のままだった
--   決まり（持ち主 2026-12-24）：期限と担当は必須のまま。開始日が空なら登録日を入れる。
--     「今日」は口の todayJst()（日本の暦）の 1 つだけ。DB では今日を作らず、口が体に入れて渡した日を使う（now() から日を作らない）。
--   作り直す関数は 2 つ（どちらも前の版の字のまま、★ の所だけ替えた）：
--   ① app.client_request_accept（20261127095400 の版）：体の start_on を app.ticket_create にそのまま渡す（無ければ null）
--   ② app.ticket_duplicate_apply（20261202125000 の版）：体の today を受け、元の子の開始日が空ならその日を入れる。在ればそのまま写す。
--      期限より後になる時は前のまま空（表の check start_on <= due_on）。today が無ければ前の動きのまま
--   中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形（create or replace）

-- ---------------------------------------------------------------- ① 依頼を受ける
create or replace function app.client_request_accept(p_req uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
  v_r client_requests%rowtype;
  v_title text;
  v_text text;
  v_kind uuid;
  v_body jsonb;
  v_made jsonb;
  v_ticket uuid;
  v_groups uuid[];
begin
  if v_me is null or v_tenant is null or not app.member_ok() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  -- ① 依頼の行を取る（同時の 2 本は待ってから、決まった状態を見る）
  select * into v_r from client_requests
    where id = p_req and tenant_id = v_tenant and deleted_at is null and guest_group_id is not null
    for update;
  if not found or not app.client_request_visible(p_req) then
    raise exception 'client request not found' using errcode = '42501', hint = 'E-GST-100';
  end if;
  if not app.client_request_actable(p_req) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_r.state not in ('new', 'asking') then
    raise exception 'client request already decided' using errcode = '22023', hint = 'E-GST-120';
  end if;
  -- ② 題・本文・種別
  v_title := coalesce(nullif(btrim(p->>'title'), ''), v_r.title);
  v_text := coalesce(p->>'body', v_r.body, '');
  v_body := jsonb_build_object(
    'doc', jsonb_build_object('type', 'doc', 'content',
      case when v_text = '' then '[]'::jsonb
           else jsonb_build_array(jsonb_build_object('type', 'paragraph', 'content',
                  jsonb_build_array(jsonb_build_object('type', 'text', 'text', v_text)))) end),
    'text', v_text);
  v_kind := nullif(p->>'kind_id', '')::uuid;
  if v_kind is null then
    select k.id into v_kind from ticket_kinds k
      where k.tenant_id = v_tenant and k.name = 'タスク' and k.deleted_at is null
      order by k.position, k.id limit 1;
  end if;
  -- ③ 普通のチケットを作る（種別・段・番号・担当への知らせも普通のチケットと同じ）
  -- ★ K-1631 が替えた所：開始日 start_on を口から受けて、作る関数にそのまま渡す（無ければ null＝空・DB は今日を作らない）
  v_made := app.ticket_create(jsonb_build_object(
    'scope_id', p->>'scope_id', 'kind_id', v_kind, 'title', v_title,
    'assignee_member_id', p->>'assignee_member_id', 'due_on', p->>'due_on', 'start_on', p->>'start_on',
    'body', v_body));
  if (v_made->>'ok')::boolean is distinct from true then
    return v_made;
  end if;
  v_ticket := (v_made->>'id')::uuid;
  -- ④ チャットの頭（元の書いた人と時刻のまま・ゲストに見える・依頼から来た）
  insert into ticket_messages (tenant_id, ticket_id, author_member_id, kind, body, guest_visible, from_request,
                               created_at, updated_at, created_by, updated_by)
  select v_tenant, v_ticket, x.author, 'post', x.body, true, true, x.at, x.at, v_me, v_me
    from (
      select v_r.created_by as author, v_r.body as body, v_r.created_at as at, null::uuid as id, 0 as ord
       where v_r.created_by is not null and length(btrim(coalesce(v_r.body, ''))) > 0
      union all
      select m.author_member_id, m.body, m.created_at, m.id, 1
        from client_request_messages m
       where m.client_request_id = p_req and m.tenant_id = v_tenant and m.kind = 'message' and m.deleted_at is null
    ) x
   order by x.at, x.ord, x.id;
  -- ⑤ 見せる相手（依頼を出したグループはいつも入る）
  select coalesce(array_agg(distinct g), '{}') into v_groups
    from (
      select v_r.guest_group_id as g
      union
      select (e)::uuid from jsonb_array_elements_text(coalesce(p->'guest_group_ids', '[]'::jsonb)) e
    ) s;
  perform app.ticket_guest_shares_update(v_ticket, v_groups, '{}'::uuid[]);
  -- ⑥ 依頼はチケットになった（やり取りはチケットに 1 つにまとまる）
  update client_requests set state = 'ticketed', ticket_id = v_ticket, updated_by = v_me
   where id = p_req;
  -- ⑦ 証跡
  perform app.record_audit('client_request.accepted', 'client_requests', p_req::text, 'C2',
    jsonb_build_object('request_id', p_req, 'ticket_id', v_ticket));
  return jsonb_build_object('ok', true, 'ticket_id', v_ticket, 'number', v_made->>'number');
end $$;
revoke all on function app.client_request_accept(uuid, jsonb) from public;
grant execute on function app.client_request_accept(uuid, jsonb) to kaname_app;

-- ---------------------------------------------------------------- ② 複製で写す（子の開始日）
create or replace function app.ticket_duplicate_apply(p_new uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id();
  v_src uuid := nullif(p->>'source', '')::uuid; v_copy jsonb := coalesce(p->'copy', '[]'::jsonb);
  n tickets%rowtype; k tickets%rowtype; v_stage uuid; v_res jsonb; v_other uuid; c record;
  v_cid uuid; v_cnum text; v_assignee uuid; v_due date; v_start date; v_b jsonb; v_sid uuid; v_count integer := 0;
  v_req boolean; v_prio text; v_reason text;
  v_today date := nullif(p->>'today', '')::date;   -- ★ K-1631：口が決めた日本の暦の今日（無ければ null＝前のまま）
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
    -- ★ K-1631 が替えた所（次の 2 行）：元の子の開始日が空なら複製した日（口が渡した today）。在ればそのまま写す。
    --   期限より後になる時は前からの決めのまま空にする（K438-API-013・表の check start_on <= due_on に当てない）
    v_start := coalesce(k.start_on, v_today);
    v_start := case when v_start is not null and v_due is not null and v_start > v_due then null else v_start end;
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
