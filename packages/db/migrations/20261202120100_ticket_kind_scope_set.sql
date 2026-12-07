-- 20261202120100 人がチケットの種別とグループを変える（K-1457・関門 C2・D-128.200・D-128.205・D-128.214・D-128.115）
--   種別とグループは app.ticket_kind_scope_set が人の変更として書く。更新の行は引き金 tickets_change_people（K-1464）。会社の項目の値と本文は残す（D-128.205）。
--   列・表は足さない。口 updateTicket の組 ticketKindScope（apps/api/src/features/F4/ticket-kind-scope/）が呼ぶ（K-387 の表に 1 組足す）。
--   関数は列を update するだけ（更新の行・証跡は取引の終わりに K-1464 の引き金が書く・知らせは出さない）。答えの message_id はいつも null。
--   番号はそのまま（D-128.115・引き金 ticket_number_fixed も変えさせない）。ticket_field_values・ticket_sections は触らない（D-128.205 ③④）。
--   段は見ない（D-128.205 ⑥）。子は一緒に移さない（このチケットだけ移す・子も一緒に移すのは K-1499・D-128.214）。
--   p_member を受けず、呼んだ人を app.user_id() で引く。security definer・search_path に pg_temp・public から外し、kaname_app にだけ渡す。
--   中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形にする

--   p の鍵：kind_id（uuid の字）・scope_id（uuid の字）。どちらか片方か両方。
--   見る順：①今のメンバーか（not_member）②チケット（無い・消した・見えない not_found／書けない not_writable。判定の例外は guard_failed）
--     ③種別：uuid でない bad_input（field kind_id）／今と同じなら確かめない／同じ会社の消していない種別でない kind_not_found
--     ④グループ：uuid でない bad_input（field scope_id）／今と同じなら確かめない（移す先・渡しを見ない）／
--       同じ会社の消していない・自分に見えるグループでない scope_not_found／移す先に書けない scope_forbidden（D-128.205 ①）／
--       待っている渡しがある handover_waiting と渡しの相手の名前（D-128.205 ⑦）
--     ⑤変わる欄が無い → changed false（何も書かない）⑥送った欄だけを 1 つの update で書く → changed true
create or replace function app.ticket_kind_scope_set(p_ticket uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype;
        v_p jsonb := coalesce(p, '{}'::jsonb); v_err text; v_name text;
        v_kind uuid; v_scope uuid; v_set_kind boolean := false; v_set_scope boolean := false;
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

  -- 種別：同じ会社の・消していない種別だけ（作る口の KIND_GONE と同じ）。今と同じなら確かめない
  if v_p ? 'kind_id' then
    if jsonb_typeof(v_p -> 'kind_id') <> 'string' or (v_p ->> 'kind_id') !~ c_uuid then
      return jsonb_build_object('error', 'bad_input', 'field', 'kind_id');
    end if;
    v_kind := (v_p ->> 'kind_id')::uuid;
    if v_kind <> t.kind_id then
      if not exists (select 1 from ticket_kinds k where k.id = v_kind and k.tenant_id = t.tenant_id and k.deleted_at is null) then
        return jsonb_build_object('error', 'kind_not_found');
      end if;
      v_set_kind := true;
    end if;
  end if;

  -- グループ：同じ会社の・消していない・自分に見えるグループで、移す先でも書ける人だけ。今と同じなら確かめない（移す先・渡しを見ない）
  if v_p ? 'scope_id' then
    if jsonb_typeof(v_p -> 'scope_id') <> 'string' or (v_p ->> 'scope_id') !~ c_uuid then
      return jsonb_build_object('error', 'bad_input', 'field', 'scope_id');
    end if;
    v_scope := (v_p ->> 'scope_id')::uuid;
    if v_scope <> t.scope_id then
      begin
        if not exists (select 1 from scopes s where s.id = v_scope and s.tenant_id = t.tenant_id and s.deleted_at is null
                          and s.id = any(visible_scopes(v_me))) then
          v_err := 'scope_not_found';
        elsif not has_permission(v_me, 'tickets', v_scope, 'edit') then
          v_err := 'scope_forbidden';
        end if;
      exception when others then
        return jsonb_build_object('error', 'guard_failed');
      end;
      if v_err is not null then return jsonb_build_object('error', v_err); end if;
      -- 待っている渡しがある間はグループを移せない（渡しの種類と答えられる人は今のグループで決まる・D-128.205 ⑦）。名前は渡しの相手の人かグループ
      select coalesce(m.display_name, s.name) into v_name from ticket_handovers x
        left join members m on m.id = x.to_member_id left join scopes s on s.id = x.to_scope_id
       where x.ticket_id = t.id and x.tenant_id = t.tenant_id and x.state = 'waiting' and x.deleted_at is null
       order by x.created_at desc limit 1;
      if found then return jsonb_build_object('error', 'handover_waiting', '名前', coalesce(v_name, '')); end if;
      v_set_scope := true;
    end if;
  end if;

  -- 何も変わらない（同じ種別・同じグループ・二度押し）：何も書かない
  if not v_set_kind and not v_set_scope then
    return jsonb_build_object('ticket',
             jsonb_build_object('id', t.id, 'number', t.number, 'updated_at', t.updated_at)
             || case when v_p ? 'kind_id' then jsonb_build_object('kind_id', t.kind_id) else '{}'::jsonb end
             || case when v_p ? 'scope_id' then jsonb_build_object('scope_id', t.scope_id) else '{}'::jsonb end,
           'changed', false, 'message_id', null);
  end if;

  -- 書く（1 つの update・送って変わる欄だけ）。更新の行と証跡は取引の終わりに引き金 tickets_change_people（K-1464）が書く
  update tickets
     set kind_id = case when v_set_kind then v_kind else kind_id end,
         scope_id = case when v_set_scope then v_scope else scope_id end,
         updated_by = v_me
   where id = t.id
  returning * into t;
  return jsonb_build_object('ticket',
           jsonb_build_object('id', t.id, 'number', t.number, 'updated_at', t.updated_at)
           || case when v_p ? 'kind_id' then jsonb_build_object('kind_id', t.kind_id) else '{}'::jsonb end
           || case when v_p ? 'scope_id' then jsonb_build_object('scope_id', t.scope_id) else '{}'::jsonb end,
         'changed', true, 'message_id', null);
end $$;
revoke all on function app.ticket_kind_scope_set(uuid, jsonb) from public;
grant execute on function app.ticket_kind_scope_set(uuid, jsonb) to kaname_app;
