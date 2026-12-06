-- 20261202120200 子・孫も一緒に移す（K-1499・関門 C2・D-128.214・D-128.205・D-128.115）
--   app.ticket_kind_scope_set（K-1457・20261202120100）を作り直し、p に with_children（真偽）を足す。列・表は足さない。
--   with_children が真で、グループが変わるときだけ、子・孫（parent_ticket_id を辿る・消した子は辿らずその下も見ない）を同じ取引で同じグループへ移す。
--   確かめの順（親の確かめの後）：子・孫を for no key update で読む → 押した人が直せない・見えない物が 1 件でもあれば children_forbidden（件数・名前を返さない）
--     → 待っている渡しがあれば handover_waiting と渡しの相手の名前 → 親の update と同じ取引で、移す先に無い子・孫を 1 つの update で移す。
--   答えの children_moved は列を書いた子・孫の数（with_children が真のときだけ載せる・グループが変わらなければ 0）。
--   子・孫の種別・番号・段・親子のつながり・会社の項目の値・本文は変えない。段は見ない（D-128.205 ⑥）。
--   種別とグループは app.ticket_kind_scope_set が人の変更として書く。更新の行と証跡は取引の終わりに引き金 tickets_change_people（K-1464）がチケットごとに書く。
--   口 updateTicket の組 ticketKindScope（apps/api/src/features/F4/ticket-kind-scope/）が呼ぶ。知らせは出さない。答えの message_id はいつも null。
--   番号はそのまま（D-128.115・引き金 ticket_number_fixed も変えさせない）。ticket_field_values・ticket_sections は触らない（D-128.205 ③④）。
--   p_member を受けず、呼んだ人を app.user_id() で引く。security definer・search_path に pg_temp・public から外し、kaname_app にだけ渡す。
--   中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形にする

--   p の鍵：kind_id（uuid の字）・scope_id（uuid の字）・with_children（真偽・K-1499）。真偽でなければ bad_input（field with_children）。
--   見る順：①今のメンバーか（not_member）②チケット（無い・消した・見えない not_found／書けない not_writable。判定の例外は guard_failed）
--     ③種別：uuid でない bad_input（field kind_id）／今と同じなら確かめない／同じ会社の消していない種別でない kind_not_found
--     ④グループ：uuid でない bad_input（field scope_id）／今と同じなら確かめない（移す先・渡しを見ない）／
--       同じ会社の消していない・自分に見えるグループでない scope_not_found／移す先に書けない scope_forbidden（D-128.205 ①）／
--       待っている渡しがある handover_waiting と渡しの相手の名前（D-128.205 ⑦）
--     ⑤with_children が真でグループが変わる：子・孫を待ち合わせて読み、直せない・見えない物 children_forbidden／待っている渡し handover_waiting（K-1499）
--     ⑥変わる欄が無い → changed false（何も書かない）⑦送った欄だけを 1 つの update で書き、子・孫は 1 つの update でグループだけ書く → changed true
create or replace function app.ticket_kind_scope_set(p_ticket uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid := app.tenant_id(); v_me uuid := app.user_id(); t tickets%rowtype;
        v_p jsonb := coalesce(p, '{}'::jsonb); v_err text; v_name text;
        v_kind uuid; v_scope uuid; v_set_kind boolean := false; v_set_scope boolean := false;
        v_with boolean := false; v_kids uuid[] := '{}'; v_moved integer := 0; v_extra jsonb := '{}'::jsonb;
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

  -- 子・孫も一緒に移すか（K-1499）：真偽だけ受ける（入口の契約と同じ決まりの二重の層）
  if v_p ? 'with_children' then
    if jsonb_typeof(v_p -> 'with_children') <> 'boolean' then
      return jsonb_build_object('error', 'bad_input', 'field', 'with_children');
    end if;
    v_with := (v_p ->> 'with_children')::boolean;
    if v_with then v_extra := jsonb_build_object('children_moved', 0); end if;
  end if;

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
      if v_with then
        -- 子・孫（消した子は辿らずその下も見ない）を待ち合わせて読む（同時に 2 人が移しても木が分かれない）
        with recursive d as (
          select c.id, 1 as lv from tickets c
           where c.parent_ticket_id = t.id and c.tenant_id = t.tenant_id and c.deleted_at is null
          union all
          select c.id, d.lv + 1 from tickets c join d on c.parent_ticket_id = d.id
           where d.lv < 10 and c.tenant_id = t.tenant_id and c.deleted_at is null
        )
        select coalesce(array_agg(d.id), '{}') into v_kids from d;
        perform 1 from tickets c where c.id = any(v_kids) for no key update;
        -- 押した人が今は直せない・見えない子・孫が 1 件でもあれば何も移さない（件数・名前は返さない・D-128.214）
        begin
          if exists (select 1 from unnest(v_kids) k(id) where not app.ticket_visible(k.id) or not app.ticket_writable(k.id)) then
            v_err := 'children_forbidden';
          end if;
        exception when others then
          return jsonb_build_object('error', 'guard_failed');
        end;
        if v_err is not null then return jsonb_build_object('error', v_err); end if;
        -- 子・孫に待っている渡しがあれば移せない（受けたときの切り替えが移した後のグループを上書きする・D-128.205 ⑦）
        select coalesce(m.display_name, s.name) into v_name from ticket_handovers x
          left join members m on m.id = x.to_member_id left join scopes s on s.id = x.to_scope_id
         where x.ticket_id = any(v_kids) and x.tenant_id = t.tenant_id and x.state = 'waiting' and x.deleted_at is null
         order by x.created_at desc limit 1;
        if found then return jsonb_build_object('error', 'handover_waiting', '名前', coalesce(v_name, '')); end if;
      end if;
    end if;
  end if;

  -- 何も変わらない（同じ種別・同じグループ・二度押し）：何も書かない
  if not v_set_kind and not v_set_scope then
    return jsonb_build_object('ticket',
             jsonb_build_object('id', t.id, 'number', t.number, 'updated_at', t.updated_at)
             || case when v_p ? 'kind_id' then jsonb_build_object('kind_id', t.kind_id) else '{}'::jsonb end
             || case when v_p ? 'scope_id' then jsonb_build_object('scope_id', t.scope_id) else '{}'::jsonb end,
           'changed', false, 'message_id', null) || v_extra;
  end if;

  -- 書く（1 つの update・送って変わる欄だけ）。更新の行と証跡は取引の終わりに引き金 tickets_change_people（K-1464）が書く
  update tickets
     set kind_id = case when v_set_kind then v_kind else kind_id end,
         scope_id = case when v_set_scope then v_scope else scope_id end,
         updated_by = v_me
   where id = t.id
  returning * into t;
  -- 子・孫はグループだけを 1 つの update で書く（もう移す先に在る物は書かない）。更新の行と証跡はチケットごとに引き金が書く
  if v_with and v_set_scope and cardinality(v_kids) > 0 then
    update tickets set scope_id = v_scope, updated_by = v_me
     where id = any(v_kids) and tenant_id = t.tenant_id and scope_id <> v_scope;
    get diagnostics v_moved = row_count;
    v_extra := jsonb_build_object('children_moved', v_moved);
  end if;
  return jsonb_build_object('ticket',
           jsonb_build_object('id', t.id, 'number', t.number, 'updated_at', t.updated_at)
           || case when v_p ? 'kind_id' then jsonb_build_object('kind_id', t.kind_id) else '{}'::jsonb end
           || case when v_p ? 'scope_id' then jsonb_build_object('scope_id', t.scope_id) else '{}'::jsonb end,
         'changed', true, 'message_id', null) || v_extra;
end $$;
revoke all on function app.ticket_kind_scope_set(uuid, jsonb) from public;
grant execute on function app.ticket_kind_scope_set(uuid, jsonb) to kaname_app;
