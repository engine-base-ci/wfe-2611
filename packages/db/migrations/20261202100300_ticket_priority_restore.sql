-- 20261202100300 項目を戻す・AI に渡す項目の文を、会社の優先度のマスタで読む（K-1425・D-150.62・関門 C2・C3）
--   作り直す関数は 2 つ（create or replace・表と列は足さない）：
--   ① app.ticket_item_restore（口 restoreTicketItems・K-576）：優先度の所だけ変える。戻す先は区間の最初の優先度の変更の行の from_key
--      （前の形の行は「中」＝mid・「高」＝high）。段が無い・消した → 「その優先度は消されたので戻せません」。段が理由の必須なら、
--      点より前で最後にその段へ変えた行の理由で戻し、無ければ「優先度を<段の名前>に戻す理由が残っていないので戻せません」。
--      必須でない段へは理由なしで戻す。書くのは app.ticket_sort_set（K-1424）を通す。ほかの所は 20261122100700 の字のまま
--   ② app.ticket_brief_items（AI に渡す項目の文）：優先度の 1 行を「- 優先度: <段の名前>」（理由が在れば「（理由：…）」）に。
--      ほかの所は 20261128170000 の字のまま
--   security definer・search_path に pg_temp。revoke・grant は前と同じ。中に begin／commit を書かない

create or replace function app.ticket_item_restore(p_ticket uuid, p_from int, p_to int) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype; v_err text;
        v_ch jsonb; v_diff jsonb; e jsonb; f text; r jsonb; k text; v_has boolean;
        v_names jsonb := '{}'::jsonb;        -- 欄 → 名前
        v_why jsonb := '{}'::jsonb;          -- 欄 → 戻せなかった訳
        v_done text[] := '{}';               -- 戻した欄
        v_due jsonb := '{}'::jsonb;          -- 期限と開始日の戻す値（今と違う物だけ）
        v_prio text; v_prio_key text; v_prio_reason text; v_prio_name text; v_prio_must boolean; v_prio_gone timestamptz; v_est jsonb; v_est_go boolean := false;
        v_fields jsonb := '{}'::jsonb;       -- 会社の項目の id → 戻す生の値（今と違う物だけ）
        v_cur jsonb; v_restored jsonb := '[]'::jsonb; v_skipped jsonb := '[]'::jsonb;
        c_generic constant text := 'この項目は戻せません';
        c_prio_gone constant text := 'その優先度は消されたので戻せません';
        c_due_why constant jsonb := jsonb_build_object(
          'past', '期限は今日より前の日には戻せません',
          'order_state', '開始日が期限より後になるので戻せません',
          'over_parent', '親の期限より後になるので戻せません',
          'under_child', '子の期限より前になるので戻せません',
          'bad_date', 'この項目は戻せません');
        c_field_why constant jsonb := jsonb_build_object(
          'field_not_found', 'この項目は消されたので戻せません',
          'required_empty', '必須の項目は空に戻せません',
          'bad_type', '選択肢が無くなったので戻せません',
          'bad_option', '選択肢が無くなったので戻せません',
          'not_in_kind', '選択肢が無くなったので戻せません');
begin
  if v_tenant is null or v_me is null then return jsonb_build_object('error', 'not_member'); end if;
  begin
    if not app.approval_member_now() then v_err := 'not_member'; end if;
  exception when others then
    return jsonb_build_object('error', 'guard_failed');
  end;
  if v_err is not null then return jsonb_build_object('error', v_err); end if;
  -- 同じチケットの同時の 2 本は 1 本ずつ（後の 1 本は前の 1 本が書いた後の点を見て stale になる）。組の関数と同じ no key update
  select * into t from tickets where id = p_ticket and tenant_id = v_tenant for no key update;
  -- 入口は :id の行を読まない（row_rules.mjs の ROW_EXEMPT_FIELDS・PM の決め 2026-11-28）。無い・別の会社・見えないは missing（入口と同じ NOT_FOUND）、
  --   消したチケット（同じ会社の行）は not_found（E-PAGE-001・K576-API-013）
  if t.id is null then return jsonb_build_object('error', 'missing'); end if;
  if t.deleted_at is not null then return jsonb_build_object('error', 'not_found'); end if;
  begin
    if not app.ticket_visible(t.id) then v_err := 'missing';
    elsif not app.ticket_writable(t.id) then v_err := 'not_writable';
    end if;
  exception when others then
    return jsonb_build_object('error', 'guard_failed');
  end;
  if v_err is not null then return jsonb_build_object('error', v_err); end if;

  v_ch := app.ticket_item_changes(t.id, p_from, p_to);
  if v_ch ? 'error' then
    return jsonb_build_object('error', case v_ch ->> 'error' when 'forbidden' then 'not_member' else 'not_found' end);
  end if;
  if t.completed_at is not null or exists (select 1 from ticket_stages st where st.id = t.stage_id and st.key = 'done') then
    return jsonb_build_object('error', 'done');
  end if;
  if p_from >= p_to then return jsonb_build_object('error', 'nothing'); end if;
  if p_to is distinct from (v_ch -> 'points' -> 0 ->> 'n')::int then return jsonb_build_object('error', 'stale'); end if;
  v_diff := coalesce(v_ch -> 'diff', '[]'::jsonb);
  if jsonb_array_length(v_diff) = 0 then return jsonb_build_object('error', 'nothing'); end if;

  -- 戻す値を決める（正味の変わりの行ごと）。今と同じ値の項目は、戻した扱いにも戻せなかった扱いにもしない
  for e in select x from jsonb_array_elements(v_diff) x loop
    f := e ->> 'field';
    v_names := v_names || jsonb_build_object(f, e ->> 'name');
    if not coalesce((e ->> 'restorable')::boolean, false) then
      v_why := v_why || jsonb_build_object(f, coalesce(e ->> 'why', c_generic));
      continue;
    end if;
    if f in ('due_on', 'start_on') then
      if (e ->> 'from') is distinct from (case f when 'due_on' then t.due_on::text else t.start_on::text end) then
        v_due := v_due || jsonb_build_object(f, e -> 'from');
      end if;
    elsif f = 'priority' then
      -- 戻す先の段の key：区間の最初の優先度の変更の行の from_key。無い前の形の行は from の字「中」＝mid・「高」＝high（D-150.62）
      select coalesce(c.c ->> 'from_key', case c.c ->> 'from' when '中' then 'mid' when '高' then 'high' end) into v_prio_key
        from app.ticket_item_rows(t.id) ir, jsonb_array_elements(ir.changes) with ordinality as c(c, ord)
       where ir.k >= p_from and ir.k <= p_to - 1 and c.c ->> 'field' = 'priority'
       order by ir.k, c.ord limit 1;
      if v_prio_key is null then
        v_why := v_why || jsonb_build_object(f, c_generic);
        continue;
      end if;
      v_prio_name := null; v_prio_must := null; v_prio_gone := null;
      select p.name, p.reason_required, p.deleted_at into v_prio_name, v_prio_must, v_prio_gone
        from ticket_priorities p where p.tenant_id = t.tenant_id and p.key = v_prio_key;
      if v_prio_name is null or v_prio_gone is not null then
        -- 段が会社に無い・消した：戻さない
        v_why := v_why || jsonb_build_object(f, c_prio_gone);
      elsif t.priority is distinct from v_prio_key then
        if v_prio_must then
          -- 理由の必須な段へ戻す理由：点 p_from より前（k <= p_from - 1）で最後にその段へ変えた行の理由（前の形の行は to の字で読む）
          select c.c ->> 'note' into v_prio_reason
            from app.ticket_item_rows(t.id) ir, jsonb_array_elements(ir.changes) with ordinality as c(c, ord)
           where ir.k <= p_from - 1 and c.c ->> 'field' = 'priority'
             and coalesce(c.c ->> 'to_key', case c.c ->> 'to' when '中' then 'mid' when '高' then 'high' end) = v_prio_key
           order by ir.k desc, c.ord desc limit 1;
          if nullif(btrim(coalesce(v_prio_reason, '')), '') is null then
            v_why := v_why || jsonb_build_object(f, '優先度を' || v_prio_name || 'に戻す理由が残っていないので戻せません');
          else
            v_prio := v_prio_key;
          end if;
        else
          v_prio := v_prio_key;
          v_prio_reason := null;
        end if;
      end if;
    else
      -- 予定時間・会社の項目は生の値 raw_from から戻す。区間の最初の行に raw_from が無ければ戻せない
      select c.c ? 'raw_from' into v_has
        from app.ticket_item_rows(t.id) ir, jsonb_array_elements(ir.changes) with ordinality as c(c, ord)
       where ir.k >= p_from and ir.k <= p_to - 1 and c.c ->> 'field' = f
       order by ir.k, c.ord limit 1;
      if not coalesce(v_has, false) then
        v_why := v_why || jsonb_build_object(f, case when f = 'estimate_minutes' then '予定時間は戻せません' else c_generic end);
        continue;
      end if;
      if f = 'estimate_minutes' then
        v_est := coalesce(e -> 'raw_from', 'null'::jsonb);
        if v_est is distinct from coalesce(to_jsonb(t.estimate_minutes), 'null'::jsonb) then v_est_go := true; end if;
      else
        k := substr(f, 7);
        select fv.value into v_cur from ticket_field_values fv
         where fv.ticket_id = t.id and fv.field_id::text = k and fv.deleted_at is null;
        if coalesce(e -> 'raw_from', 'null'::jsonb) is distinct from coalesce(v_cur, 'null'::jsonb) then
          v_fields := v_fields || jsonb_build_object(k, coalesce(e -> 'raw_from', 'null'::jsonb));
        end if;
      end if;
    end if;
  end loop;

  -- ① 期限と開始日（1 回。断られたら別々に試す）。理由は決まった文
  if v_due <> '{}'::jsonb then
    r := app.ticket_due_set(t.id, v_due || case when v_due ? 'due_on'
           then jsonb_build_object('due_reason', '版 ' || p_from || ' に戻した') else '{}'::jsonb end);
    if r ? 'error' and (select count(*) from jsonb_object_keys(v_due)) > 1 then
      foreach f in array array['due_on', 'start_on'] loop
        r := app.ticket_due_set(t.id, jsonb_build_object(f, v_due -> f) || case when f = 'due_on'
               then jsonb_build_object('due_reason', '版 ' || p_from || ' に戻した') else '{}'::jsonb end);
        if r ? 'error' then
          if not c_due_why ? (r ->> 'error') then perform app.ticket_item_restore_stop(r ->> 'error'); end if;
          v_why := v_why || jsonb_build_object(f, c_due_why ->> (r ->> 'error'));
        elsif (r ->> 'changed')::boolean then
          v_done := v_done || f;
        end if;
      end loop;
    elsif r ? 'error' then
      if not c_due_why ? (r ->> 'error') then perform app.ticket_item_restore_stop(r ->> 'error'); end if;
      for f in select kk from jsonb_object_keys(v_due) kk loop
        v_why := v_why || jsonb_build_object(f, c_due_why ->> (r ->> 'error'));
      end loop;
    elsif (r ->> 'changed')::boolean then
      v_done := v_done || array(select kk from jsonb_object_keys(v_due) kk);
    end if;
  end if;

  -- ② 優先度（段の在る・理由の必須は app.ticket_sort_set〔K-1424〕が表で確かめる。決まりを 2 つ持たない・L-002）
  if v_prio is not null then
    r := app.ticket_sort_set(t.id, case when v_prio_must
           then jsonb_build_object('priority', v_prio, 'priority_reason', v_prio_reason)
           else jsonb_build_object('priority', v_prio) end);
    if r ? 'error' then
      if (r ->> 'error') <> 'reason_required' then perform app.ticket_item_restore_stop(r ->> 'error'); end if;
      v_why := v_why || jsonb_build_object('priority', '優先度を' || v_prio_name || 'に戻す理由が残っていないので戻せません');
    elsif (r ->> 'changed')::boolean then
      v_done := v_done || 'priority'::text;
    end if;
  end if;

  -- ③ 予定時間
  if v_est_go then
    r := app.ticket_estimate_set(t.id, jsonb_build_object('estimate_minutes', v_est));
    if r ? 'error' then
      if (r ->> 'error') <> 'bad_minutes' then perform app.ticket_item_restore_stop(r ->> 'error'); end if;
      v_why := v_why || jsonb_build_object('estimate_minutes', '予定時間は戻せません');
    elsif (r ->> 'changed')::boolean then
      v_done := v_done || 'estimate_minutes'::text;
    end if;
  end if;

  -- ④ 会社の項目（まず全部を 1 回で。断られたら項目ごとに 1 つずつ試す。組の関数は断るとき何も書かない）
  if v_fields <> '{}'::jsonb then
    r := app.ticket_fields_set(t.id, v_fields, false);
    if r ? 'error' then
      if not c_field_why ? (r ->> 'error') then perform app.ticket_item_restore_stop(r ->> 'error'); end if;
      for k in select kk from jsonb_object_keys(v_fields) kk order by lower(kk), kk loop
        r := app.ticket_fields_set(t.id, jsonb_build_object(k, v_fields -> k), false);
        if r ? 'error' then
          if not c_field_why ? (r ->> 'error') then perform app.ticket_item_restore_stop(r ->> 'error'); end if;
          v_why := v_why || jsonb_build_object('field:' || k, c_field_why ->> (r ->> 'error'));
        elsif (r ->> 'changed')::boolean then
          v_done := v_done || ('field:' || k);
        end if;
      end loop;
    elsif (r ->> 'changed')::boolean then
      v_done := v_done || array(select 'field:' || kk from jsonb_object_keys(v_fields) kk);
    end if;
  end if;

  -- 答えの並びは正味の変わりの並び
  for e in select x from jsonb_array_elements(v_diff) x loop
    f := e ->> 'field';
    if f = any (v_done) then
      v_restored := v_restored || jsonb_build_array(jsonb_build_object('field', f, 'name', v_names ->> f));
    elsif v_why ? f then
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('field', f, 'name', v_names ->> f, 'why', v_why ->> f));
    end if;
  end loop;
  if jsonb_array_length(v_restored) = 0 then
    return jsonb_build_object('changed', false, 'restored', v_restored, 'skipped', v_skipped);
  end if;

  -- まとめの行（項目の変更の点には数えない・K-433 の除外の表）と証跡（関門 C2・欄の名前だけ・値の字を残さない）
  insert into ticket_messages (tenant_id, ticket_id, author_member_id, kind, body, changes, created_by)
    values (t.tenant_id, t.id, v_me, 'change',
            coalesce(app.member_name(v_me), '') || 'が項目を点 ' || p_from || ' の形に戻しました',
            jsonb_build_array(jsonb_build_object('field', 'item_restore', 'from', p_from::text, 'to', p_to::text,
                                                 'note', '点 ' || p_from || ' の形に戻した')),
            v_me);
  insert into audit_events (tenant_id, actor_member_id, actor_role, action, target_type, target_id, choke_point_id, payload, created_by)
    values (t.tenant_id, v_me, 'member', 'ticket.item_restore', 'tickets', t.id::text, 'C2',
            jsonb_build_object('from', p_from, 'to', p_to,
                               'restored', (select coalesce(jsonb_agg(x ->> 'field'), '[]'::jsonb) from jsonb_array_elements(v_restored) x),
                               'skipped', (select coalesce(jsonb_agg(x ->> 'field'), '[]'::jsonb) from jsonb_array_elements(v_skipped) x)),
            v_me);
  return jsonb_build_object('changed', true, 'restored', v_restored, 'skipped', v_skipped);
end $$;
revoke all on function app.ticket_item_restore(uuid, int, int) from public;
grant execute on function app.ticket_item_restore(uuid, int, int) to kaname_app;

create or replace function app.ticket_brief_items(p_ticket uuid) returns text
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare t tickets%rowtype; v_kind text; v_prio text; v_lines text[]; f record; v_val text;
begin
  select * into t from tickets where id = p_ticket;
  if t.id is null then return ''; end if;
  select k.name into v_kind from ticket_kinds k where k.id = t.kind_id;
  -- 段の名前は自分の会社の優先度のマスタから（消した段も行は残るので引ける・引けなければ key の字）
  select p.name into v_prio from ticket_priorities p where p.tenant_id = t.tenant_id and p.key = t.priority;
  v_lines := array[
    '- 題名: ' || t.title,
    '- 種別: ' || coalesce(v_kind, ''),
    '- 期限: ' || coalesce(to_char(t.due_on, 'YYYY-MM-DD'), 'なし'),
    '- 優先度: ' || coalesce(v_prio, t.priority, '')
      || case when nullif(btrim(coalesce(t.priority_reason, '')), '') is not null then '（理由：' || t.priority_reason || '）' else '' end];
  for f in
    select cf.id, cf.name, cf.field_type, cf.options, v.value
      from custom_fields cf join ticket_field_values v on v.field_id = cf.id and v.ticket_id = t.id and v.deleted_at is null
     where cf.tenant_id = t.tenant_id and cf.deleted_at is null
       and (not exists (select 1 from custom_field_kinds ck where ck.field_id = cf.id and ck.deleted_at is null)
            or exists (select 1 from custom_field_kinds ck where ck.field_id = cf.id and ck.kind_id = t.kind_id and ck.deleted_at is null))
     order by cf.position, cf.created_at, cf.id
  loop
    v_val := case f.field_type
      when 'check' then case when f.value = 'true'::jsonb then 'はい' when f.value = 'false'::jsonb then 'いいえ' end
      when 'money' then case when jsonb_typeof(f.value) = 'number' then to_char((f.value #>> '{}')::numeric, 'FM999,999,999,999,999,990') || ' 円' end
      when 'select' then (select o->>'name' from jsonb_array_elements(f.options) o where o->>'id' = f.value #>> '{}' limit 1)
      when 'multi_select' then (select string_agg(o->>'name', '、' order by (o->>'position')::numeric, o->>'id')
                                  from jsonb_array_elements(f.options) o
                                 where jsonb_typeof(f.value) = 'array' and f.value @> to_jsonb(o->>'id'))
      else case when jsonb_typeof(f.value) in ('string', 'number') then f.value #>> '{}' end
    end;
    if coalesce(btrim(v_val), '') = '' then continue; end if;
    v_lines := v_lines || ('- ' || f.name || ': ' || v_val);
  end loop;
  return array_to_string(v_lines, E'\n');
end $$;
revoke all on function app.ticket_brief_items(uuid) from public;
