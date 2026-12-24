-- 20261224130100 色の鍵を、状態・グループ・マイルストーンを指す答えに足す（K-1621・D-192.12）
--   口が SQL の関数で作っている答えの中の参照に color_key を足す（ほかの口は口のコードで足す）。関数の中身は、足した鍵のほかは前と同じ：
--   ① app.ticket_link_json（20261122094100）：other.stage に color_key・other.scope に color_key（グループの色・無ければ null）
--   ② app.ticket_links_list（20261122094100）：children の stage・scope に同じ鍵
--   ③ app.ticket_milestone_json（20261202130100）：マイルストーンの答えの 1 つに color_key（鍵 7）
--   ⑦ app.ticket_field_settings（20261125014600）：設定のマスタの選択肢に color_key（行に在る値のまま・無ければ null。16 の鍵への直しは口の toOptions）
-- 1 つの取引の中で流れる（begin／commit は書かない）。もう一度流しても同じ

create or replace function app.ticket_link_json(p_link uuid, p_ticket uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object(
    'id', l.id,
    'kind', l.kind,
    'side', case when l.kind = 'derived_from' then (case when l.from_ticket_id = p_ticket then 'derived' else 'source' end) else null end,
    'other', case
      when app.ticket_visible(o.id) then jsonb_build_object(
        'id', o.id, 'number', o.number, 'title', o.title,
        'stage', jsonb_build_object('id', s.id, 'key', s.key, 'name', s.name, 'color_key', s.color_key),
        'scope', jsonb_build_object('id', g.id, 'name', g.name, 'color_key', g.color),
        'visible', true)
      else jsonb_build_object('id', null, 'number', o.number, 'title', null, 'stage', null, 'scope', null, 'visible', false)
    end,
    'can_remove', (app.ticket_visible(l.from_ticket_id) and app.ticket_writable(l.from_ticket_id))
               or (app.ticket_visible(l.to_ticket_id) and app.ticket_writable(l.to_ticket_id)),
    'created_at', l.created_at)
    from ticket_links l
    join tickets o on o.id = case when l.from_ticket_id = p_ticket then l.to_ticket_id else l.from_ticket_id end
    left join ticket_stages s on s.id = o.stage_id
    left join scopes g on g.id = o.scope_id
   where l.id = p_link
$$;
revoke all on function app.ticket_link_json(uuid, uuid) from public;

create or replace function app.ticket_links_list(p_ticket uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_items jsonb; v_children jsonb;
begin
  if v_tenant is null or not app.ticket_visible(p_ticket) then return null; end if;
  select coalesce(jsonb_agg(app.ticket_link_json(x.id, p_ticket) order by x.is_derived desc, x.created_at, x.id), '[]'::jsonb) into v_items
    from (select l.id, l.created_at, (l.kind = 'derived_from') as is_derived
            from ticket_links l
            join tickets o on o.id = case when l.from_ticket_id = p_ticket then l.to_ticket_id else l.from_ticket_id end
           where l.tenant_id = v_tenant and l.deleted_at is null
             and (l.from_ticket_id = p_ticket or l.to_ticket_id = p_ticket)
             and o.tenant_id = v_tenant and o.deleted_at is null
           order by (l.kind = 'derived_from') desc, l.created_at, l.id
           limit 200) x;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'number', c.number, 'title', c.title,
           'stage', jsonb_build_object('id', s.id, 'key', s.key, 'name', s.name, 'color_key', s.color_key),
           'scope', jsonb_build_object('id', g.id, 'name', g.name, 'color_key', g.color)) order by c.created_at, c.id), '[]'::jsonb) into v_children
    from (select t.* from tickets t
           where t.parent_ticket_id = p_ticket and t.tenant_id = v_tenant and t.deleted_at is null and app.ticket_visible(t.id)
           order by t.created_at, t.id
           limit 200) c
    left join ticket_stages s on s.id = c.stage_id
    left join scopes g on g.id = c.scope_id;
  return jsonb_build_object('items', v_items, 'children', v_children);
end $$;
revoke all on function app.ticket_links_list(uuid) from public;
grant execute on function app.ticket_links_list(uuid) to kaname_app;

create or replace function app.ticket_milestone_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  select jsonb_build_object('id', m.id, 'name', m.name, 'due_on', to_char(m.due_on, 'YYYY-MM-DD'), 'description', m.description,
    'position', m.position, 'color_key', m.color_key,
    'ticket_count', (select count(*)::int from tickets t where t.milestone_id = m.id and t.deleted_at is null))
  from ticket_milestones m where m.id = p_id
$$;
revoke all on function app.ticket_milestone_json(uuid) from public;

-- ---------------------------------------------------------------- K-1621 のレビューの直し（足りなかった参照）
--   ④ app.ticket_milestone_of（20261202130200）：詳細の milestone に color_key
--   ⑤ app.ticket_progress_set（20261120130500）：進める口・やり直す（開き直す）口の答えの stage に color_key（2 か所。やり取りの行に残す字の stage は前のまま）
--   ⑥ app.ticket_read_adds（20261122101000）：詳細の親（parent.stage）に color_key
--   どれも、足した鍵のほかは前の移しの本体と 1 字も違わない（渡し方 grant・revoke は前のまま：create or replace は権限を変えない）

create or replace function app.ticket_milestone_of(p_ticket uuid) returns jsonb
language sql stable security invoker set search_path = public, app, pg_temp as $$
  select jsonb_build_object('id', ms.id, 'name', ms.name, 'due_on', to_char(ms.due_on, 'YYYY-MM-DD'), 'color_key', ms.color_key)
    from tickets t
    join ticket_milestones ms on ms.id = t.milestone_id and ms.tenant_id = t.tenant_id
   where t.id = p_ticket and t.deleted_at is null and app.ticket_visible(t.id)
$$;

create or replace function app.ticket_progress_set(p_ticket uuid, p jsonb, p_line boolean default true) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype;
        cur ticket_stages%rowtype; nxt ticket_stages%rowtype;
        v_p jsonb := coalesce(p, '{}'::jsonb); v_err text; v_field text; v_raw text;
        v_moved boolean; v_hold boolean; v_was_hold boolean; v_reopen boolean;   -- ★ K-388：完了 → 作業中（開き直す）
        v_old_reason text; v_old_resume text; v_reason text; v_resume text;
        v_missing text[] := '{}'; v_extra text[] := '{}';
        v_set_minutes boolean := false; v_minutes integer; v_num numeric;
        v_changes jsonb := '[]'::jsonb; v_fields text[] := '{}'; v_parts text[] := '{}';
        v_body text; v_msg uuid; v_notify uuid;
        c_ctrl constant text := E'[\\x01-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]';   -- 制御文字（タブ・改行・復帰は残す）
        c_space constant text := E' \t\n\x0B\f\r\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF';   -- 空かどうかを見るときに前後から落とす空白（入口の JavaScript の \s と同じ字・契約の pattern と合わせる）
        c_uuid constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
        c_minutes_max constant integer := 100000;   -- 作る口の見込みと同じ値域（0〜100000）
begin
  if v_tenant is null or v_me is null then return jsonb_build_object('error', 'not_member'); end if;
  -- 同じチケットの同時の 2 本は 1 本ずつにする（チケットの行で待ち合わせる。後の 1 本は前の 1 本が書いた後の行を見る）
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant for update;
  if t.id is null or t.deleted_at is not null then return jsonb_build_object('error', 'not_found'); end if;
  -- 守りの判定（今のメンバーか・書けるか）の所で例外になったら、外に投げずに guard_failed を返して何も書かない（fail-closed・D-136.1）
  begin
    if not app.approval_member_now() then v_err := 'not_member';
    elsif not app.ticket_writable(t.id) then v_err := 'not_writable';
    end if;
  exception when others then
    return jsonb_build_object('error', 'guard_failed');
  end;
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  select * into cur from ticket_stages where id = t.stage_id;
  v_was_hold := coalesce(cur.key, '') = 'hold';

  -- 行き先の段：同じ会社・消していない・仕組みの段でない・完了でない（鍵が空の会社が足した段も選べる・D-125.68・D-128.95）
  if v_p ? 'stage_id' and v_p ? 'stage_key' then return jsonb_build_object('error', 'stage_both'); end if;
  nxt := cur;
  if v_p ? 'stage_id' or v_p ? 'stage_key' then
    v_field := case when v_p ? 'stage_id' then 'stage_id' else 'stage_key' end;
    v_raw := v_p ->> v_field;
    if v_field = 'stage_id' then
      if coalesce(v_raw, '') !~ c_uuid then return jsonb_build_object('error', 'stage_missing', 'fields', jsonb_build_array(v_field)); end if;
      select * into nxt from ticket_stages s where s.id = v_raw::uuid and s.tenant_id = v_tenant and s.deleted_at is null;
    else
      select * into nxt from ticket_stages s where s.key = v_raw and s.tenant_id = v_tenant and s.deleted_at is null;
    end if;
    -- 断る番号は役割で分ける（代表の答え answer=f0f290e785a9）：指した段が無い・別の会社・消した → stage_missing（口は 404）、
    --   仕組みの段・完了の段（段の口では移せない）→ stage_fixed（口は 409）
    if nxt.id is null then return jsonb_build_object('error', 'stage_missing', 'fields', jsonb_build_array(v_field)); end if;
    if nxt.is_fixed or coalesce(nxt.key, '') = 'done' then
      return jsonb_build_object('error', 'stage_fixed', 'fields', jsonb_build_array(v_field));
    end if;
  end if;
  v_moved := nxt.id is distinct from cur.id;
  -- ★ K-388：今が完了で行き先が作業中（鍵 doing）のときだけ開き直せる。ほかの行き先は今までどおり done（409）
  v_reopen := v_moved and coalesce(cur.key, '') = 'done' and coalesce(nxt.key, '') = 'doing';
  -- 段が変わるとき：今が仕組みの段か、走っている実行・決まっていない承認待ちがある間は変えられない（完了の口の can_complete と同じ条件）。
  --   今が完了なら開き直してから（作業中への開き直しだけ K-388 が通す）。実績と保留の理由だけなら、この間も変えられる
  if v_moved then
    if coalesce(cur.is_fixed, false)
       or exists (select 1 from action_runs r
                   where r.ticket_id = t.id and r.status_id in ('queued', 'running', 'asking') and r.deleted_at is null)
       or exists (select 1 from approvals a
                   where a.ticket_id = t.id and a.decision is null and a.withdrawn_at is null and a.deleted_at is null) then
      return jsonb_build_object('error', 'busy');
    end if;
    if coalesce(cur.key, '') = 'done' and not v_reopen then return jsonb_build_object('error', 'done'); end if;   -- ★ K-388：作業中への開き直しは通す
  end if;

  -- 保留の理由と再開の条件（D-125.33）：結果の段が保留なら両方が要る。制御文字を除き、前後の空白（全角も）を落として空なら足りない。
  --   字数の上限は置かない・切らない（D-130.1・D-130.4）。保留でない行き先に付けたら断る。保留から出たら列は空にする（記録は 1 行に残る）
  v_hold := coalesce(nxt.key, '') = 'hold';
  v_old_reason := case when v_was_hold then t.hold_reason end;
  v_old_resume := case when v_was_hold then t.resume_condition end;
  if v_hold then
    v_reason := case when v_p ? 'hold_reason' then nullif(btrim(regexp_replace(v_p ->> 'hold_reason', c_ctrl, '', 'g'), c_space), '')
                     when v_field is not null then null else v_old_reason end;   -- 段を送って保留にするなら、理由と条件も体に要る（契約の決まりと同じ）
    v_resume := case when v_p ? 'resume_condition' then nullif(btrim(regexp_replace(v_p ->> 'resume_condition', c_ctrl, '', 'g'), c_space), '')
                     when v_field is not null then null else v_old_resume end;   -- 段を送って保留にするなら、理由と条件も体に要る（契約の決まりと同じ）
    if v_reason is null then v_missing := array_append(v_missing, 'hold_reason'); end if;
    if v_resume is null then v_missing := array_append(v_missing, 'resume_condition'); end if;
    if cardinality(v_missing) > 0 then return jsonb_build_object('error', 'hold_required', 'fields', to_jsonb(v_missing)); end if;
  else
    if coalesce(jsonb_typeof(v_p -> 'hold_reason'), 'null') <> 'null' then v_extra := array_append(v_extra, 'hold_reason'); end if;
    if coalesce(jsonb_typeof(v_p -> 'resume_condition'), 'null') <> 'null' then v_extra := array_append(v_extra, 'resume_condition'); end if;
    if cardinality(v_extra) > 0 then return jsonb_build_object('error', 'hold_not_allowed', 'fields', to_jsonb(v_extra)); end if;
  end if;

  -- 実績（人の分の合計・整数 0〜100000 か null）。入口の値域と、ここの 2 重
  if v_p ? 'actual_minutes' then
    v_set_minutes := true;
    if jsonb_typeof(v_p -> 'actual_minutes') = 'null' then
      v_minutes := null;
    elsif jsonb_typeof(v_p -> 'actual_minutes') = 'number' then
      v_num := (v_p ->> 'actual_minutes')::numeric;
      if v_num <> trunc(v_num) or v_num < 0 or v_num > c_minutes_max then return jsonb_build_object('error', 'bad_minutes'); end if;
      v_minutes := v_num::integer;
    else
      return jsonb_build_object('error', 'bad_minutes');
    end if;
  end if;

  -- 変えた物（並びは段・保留の理由・再開の条件・実績）と、変更の 1 行の文
  if v_moved then
    v_changes := v_changes || case when v_reopen then jsonb_build_object('field', 'stage', 'from', cur.name, 'to', nxt.name, 'note', '開き直した')   -- ★ K-388
                                   else jsonb_build_object('field', 'stage', 'from', cur.name, 'to', nxt.name) end;
    v_fields := array_append(v_fields, 'stage');
  end if;
  if v_hold and v_reason is distinct from v_old_reason then
    v_changes := v_changes || jsonb_build_object('field', 'hold_reason', 'from', v_old_reason, 'to', v_reason);
    v_fields := array_append(v_fields, 'hold_reason');
  end if;
  if v_hold and v_resume is distinct from v_old_resume then
    v_changes := v_changes || jsonb_build_object('field', 'resume_condition', 'from', v_old_resume, 'to', v_resume);
    v_fields := array_append(v_fields, 'resume_condition');
  end if;
  if v_set_minutes and v_minutes is distinct from t.actual_minutes then
    v_changes := v_changes || jsonb_build_object('field', 'actual_minutes', 'from', app.ticket_minutes_text(t.actual_minutes),
                                                 'to', app.ticket_minutes_text(v_minutes));
    v_fields := array_append(v_fields, 'actual_minutes');
  end if;
  -- 何も変わらない（同じ段・同じ値・二度押し）：1 行も知らせも証跡も書かない
  if cardinality(v_fields) = 0 then
    return jsonb_build_object('ticket', app.ticket_progress_row(t), 'stage', jsonb_build_object('id', cur.id, 'key', cur.key, 'name', cur.name, 'color_key', cur.color_key),
                              'changed', false, 'message_id', null, 'changes', '[]'::jsonb, 'notify_assignee', null);
  end if;
  if v_moved and v_hold then
    v_parts := v_parts || ('保留にした（理由：' || v_reason || '・再開の条件：' || v_resume || '）');
  elsif v_reopen then
    v_parts := array_append(v_parts, '開き直した'::text);   -- ★ K-388
  elsif v_moved then
    v_parts := v_parts || ('状態を ' || cur.name || ' → ' || nxt.name || ' に変えた');
  elsif 'hold_reason' = any(v_fields) or 'resume_condition' = any(v_fields) then
    v_parts := v_parts || ('保留の理由を直した（理由：' || v_reason || '・再開の条件：' || v_resume || '）');
  end if;
  if 'actual_minutes' = any(v_fields) then
    v_parts := v_parts || case when v_minutes is null then '実績を空にした'
                               else '実績を ' || app.ticket_minutes_text(v_minutes) || ' に変えた' end;
  end if;
  v_body := app.member_name(v_me) || ' が' || array_to_string(v_parts, '・');

  -- 書く（1 つの処理）：段・保留の列（保留でなければ空）・実績・書いた人
  update tickets
     set stage_id = nxt.id,
         hold_reason = case when v_hold then v_reason end,
         resume_condition = case when v_hold then v_resume end,
         actual_minutes = case when v_set_minutes then v_minutes else actual_minutes end,
         completed_at = case when v_reopen then null else completed_at end,   -- ★ K-388：開き直したら完了の時刻と押した人を消す
         completed_by = case when v_reopen then null else completed_by end,
         updated_by = v_me
   where id = t.id
  returning * into t;
  -- 担当者でない人が段を変えたときだけ、担当者（今のメンバー：抜けた・止められた人は除く・D-131.12）に知らせる。実績・保留の理由だけなら知らせない
  if v_moved and t.assignee_member_id is not null and t.assignee_member_id <> v_me then
    select m.id into v_notify from members m
     where m.id = t.assignee_member_id and m.tenant_id = t.tenant_id and m.deleted_at is null and m.suspended_at is null;
  end if;
  if coalesce(p_line, true) then
    insert into ticket_messages (tenant_id, ticket_id, author_member_id, kind, body, changes, created_by)
      values (t.tenant_id, t.id, v_me, 'change', v_body, v_changes, v_me)
    returning id into v_msg;
    -- 受け箱（画面の中だけ・D-125.130）。本文はチケットの id・番号・リンク・変更の 1 行の id・行き先の段だけ（理由の字は入れない）
    if v_notify is not null then
      insert into notifications (tenant_id, member_id, channel_id, event_kind_id, payload, dedupe_key, sent_at, created_by)
        values (t.tenant_id, v_notify, 'inapp', 'ticket.stage_changed',
                jsonb_build_object('ticket_id', t.id, 'number', t.number, 'url', '/tickets/' || t.id::text, 'message_id', v_msg,
                                   'stage', jsonb_build_object('key', nxt.key, 'name', nxt.name)),
                'ticket.stage_changed:' || v_msg::text, now(), v_me);
    end if;
  end if;
  -- 証跡（関門 C2）。中身は変えた欄の名前だけ（理由の字を残さない）
  insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload, created_by)
    values (t.tenant_id, v_me, 'member', 'ticket.progress', 'tickets', t.id::text, 'C2',
            jsonb_build_object('number', t.number, 'fields', to_jsonb(v_fields)), v_me);
  return jsonb_build_object('ticket', app.ticket_progress_row(t), 'stage', jsonb_build_object('id', nxt.id, 'key', nxt.key, 'name', nxt.name, 'color_key', nxt.color_key),
                            'changed', true, 'message_id', v_msg, 'changes', v_changes,
                            'notify_assignee', case when coalesce(p_line, true) then null else v_notify end);
end $$;

create or replace function app.ticket_read_adds(p_ticket uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare
  v_tenant uuid := app.tenant_id();
  t record;
  v_body jsonb;
  v_fields jsonb;
  v_parent jsonb := null;
  v_results jsonb := '{}'::jsonb;
  v_art jsonb;
  v_dec jsonb;
  v_hand jsonb;
  v_spec_count int;
  v_spec_unchecked int;
  v_child_count int;
  v_link_count int;
begin
  if v_tenant is null or not app.member_ok() then return null; end if;
  select x.id, x.kind_id, x.parent_ticket_id, x.no_spec_reason into t
    from tickets x where x.id = p_ticket and x.tenant_id = v_tenant and x.deleted_at is null;
  if not found or not app.ticket_visible(p_ticket) then return null; end if;

  -- 本文：鍵 body の消していない行。無ければ空の本文（版 0）
  select jsonb_build_object('doc', s.body->'doc', 'text', coalesce(s.body->>'text', ''), 'version', s.version) into v_body
    from ticket_sections s
   where s.ticket_id = p_ticket and s.tenant_id = v_tenant and s.section_key = 'body' and s.deleted_at is null;
  v_body := coalesce(v_body, jsonb_build_object('doc', jsonb_build_object('type', 'doc', 'content', '[]'::jsonb), 'text', '', 'version', 0));

  -- 会社の項目：マスタ（並びと鍵 7）に消していない値を付ける（無ければ null）
  select coalesce(jsonb_agg(m.f || jsonb_build_object('value', v.value) order by m.n), '[]'::jsonb) into v_fields
    from jsonb_array_elements(app.ticket_field_master(t.kind_id)) with ordinality as m(f, n)
    left join ticket_field_values v
      on v.ticket_id = p_ticket and v.tenant_id = v_tenant and v.field_id = (m.f->>'id')::uuid and v.deleted_at is null;

  -- 確認項目の数（消した物を数えない・件数だけ）
  select count(*)::int, count(*) filter (where ts.checked_at is null)::int into v_spec_count, v_spec_unchecked
    from test_specs ts where ts.ticket_id = p_ticket and ts.tenant_id = v_tenant and ts.deleted_at is null;

  -- 親：見えれば鍵 6・同じ会社で見えなければ番号だけ・無い／消したは null（祖父母は入れ子にしない）
  if t.parent_ticket_id is not null then
    select case when app.ticket_visible(pt.id) then
             jsonb_build_object('id', pt.id, 'number', pt.number, 'title', pt.title, 'due_on', pt.due_on,
                                'stage', case when st.id is null then null
                                              else jsonb_build_object('id', st.id, 'key', st.key, 'name', st.name, 'color_key', st.color_key) end,
                                'visible', true)
           else jsonb_build_object('id', null, 'number', pt.number, 'title', null, 'due_on', null, 'stage', null, 'visible', false) end
      into v_parent
      from tickets pt left join ticket_stages st on st.id = pt.stage_id
     where pt.id = t.parent_ticket_id and pt.tenant_id = v_tenant and pt.deleted_at is null;
  end if;

  -- 直接の子で、消していなくて見える物（見えない物の数を推し量らせない）
  select count(*)::int into v_child_count
    from tickets c
   where c.parent_ticket_id = p_ticket and c.tenant_id = v_tenant and c.deleted_at is null and app.ticket_visible(c.id);

  -- つながり：外していなくて相手を消していない物（向きは問わない・見えない相手も数だけ）
  select count(*)::int into v_link_count
    from ticket_links l
    join tickets o on o.id = case when l.from_ticket_id = p_ticket then l.to_ticket_id else l.from_ticket_id end
   where l.tenant_id = v_tenant and l.deleted_at is null and o.deleted_at is null
     and (l.from_ticket_id = p_ticket or l.to_ticket_id = p_ticket);

  -- 結果の場所（在るものだけ鍵を出す・D-150.41）
  select jsonb_build_object('text', s.body->>'text', 'version', s.version, 'updated_at', s.updated_at) into v_art
    from ticket_sections s
   where s.ticket_id = p_ticket and s.tenant_id = v_tenant and s.section_key = 'artifacts' and s.deleted_at is null
     and coalesce(btrim(s.body->>'text'), '') <> '';
  if v_art is not null then v_results := v_results || jsonb_build_object('artifacts', v_art); end if;

  select jsonb_agg(jsonb_build_object('id', d.id, 'text', d.text, 'reason', d.reason, 'decided_at', d.decided_at,
                                      'decided_by_name', m.display_name) order by d.decided_at, d.id) into v_dec
    from ticket_decisions d left join members m on m.id = d.decided_by
   where d.ticket_id = p_ticket and d.tenant_id = v_tenant and d.deleted_at is null and d.superseded_by_id is null;
  if v_dec is not null then v_results := v_results || jsonb_build_object('decisions', v_dec); end if;

  select jsonb_build_object('text', coalesce(nullif(btrim(h.reason), ''), h.ask), 'by_name', m.display_name, 'at', h.created_at) into v_hand
    from ticket_handovers h left join members m on m.id = h.from_member_id
   where h.ticket_id = p_ticket and h.tenant_id = v_tenant and h.deleted_at is null
     and (coalesce(btrim(h.reason), '') <> '' or coalesce(btrim(h.ask), '') <> '')
   order by h.created_at desc, h.id desc limit 1;
  if v_hand is not null then v_results := v_results || jsonb_build_object('handoff', v_hand); end if;

  return jsonb_build_object(
    'body', v_body, 'fields', v_fields, 'spec_count', v_spec_count, 'spec_unchecked', v_spec_unchecked,
    'no_spec_reason', t.no_spec_reason, 'parent', v_parent, 'child_count', v_child_count,
    'link_count', v_link_count, 'results', v_results);
end $$;

-- ⑦ 追加項目の設定のマスタ：選択肢の color_key を落とさない（足した鍵のほかは 20261125014600 と同じ。権限は前のまま残る）
create or replace function app.ticket_field_settings(p_only uuid default null) returns jsonb
language sql stable security definer set search_path = public, app, pg_temp as $$
  with live_kinds as (
    select id from ticket_kinds where tenant_id = app.tenant_id() and deleted_at is null
  ), f as (
    select cf.* from custom_fields cf
    where cf.tenant_id = app.tenant_id() and cf.deleted_at is null and (p_only is null or cf.id = p_only)
      and app.ticket_field_can_edit()   -- マスタ（種別の行・値の数）は custom_fields の edit を持つ人だけ
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', f.id, 'name', f.name, 'field_type', f.field_type, 'required', f.required, 'description', f.description,
      'options', case when f.field_type in ('select', 'multi_select') then coalesce(
                   (select jsonb_agg(jsonb_build_object('id', o->>'id', 'name', o->>'name', 'position', (o->>'position')::int,
                                                        'color_key', o->'color_key')
                                     order by (o->>'position')::int, n)
                    from jsonb_array_elements(f.options) with ordinality as x(o, n)), '[]'::jsonb)
                 else '[]'::jsonb end,
      'position', f.position,
      'kind_ids', case when not exists (select 1 from custom_field_kinds k where k.field_id = f.id)
                   then coalesce((select jsonb_agg(lk.id order by lk.id) from live_kinds lk), '[]'::jsonb)
                   else coalesce((select jsonb_agg(k.kind_id order by k.kind_id) from custom_field_kinds k
                                  where k.field_id = f.id and k.deleted_at is null and k.kind_id in (select id from live_kinds)), '[]'::jsonb) end,
      'all_kinds', not exists (select 1 from custom_field_kinds k where k.field_id = f.id),
      'value_count', (select count(*) from ticket_field_values v where v.field_id = f.id and v.deleted_at is null)
    ) order by f.position, f.created_at, f.id), '[]'::jsonb)
  from f
$$;
