-- K-1465：チケットの作成（複製を含む）・削除・復元と、削除で子の親が変わることを、どの道でも更新の行と証跡に残す（関門 C2）。
--   作る口・依頼から作る・複製・消す（子は外す・移す・一緒に）・戻すのどれも、関数ごとに行を写さず、この引き金 2 つで残す。
--   書くのは K-1462 の口 app.ticket_change_log（文脈が無ければ書かない・同じ取引で手で残した欄は外す・証跡の二重を避ける）。
--   もう 1 度当てても壊れない（create or replace・drop trigger if exists）。begin／commit は書かない。

-- ① 作成：[{ field: 'created', from: null, to: 番号 }]。複製（そのチケットを的にした証跡 ticket.duplicate と生きている派生元のリンク）なら note を足す
create or replace function app.ticket_change_created_row() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_entry jsonb := jsonb_build_object('field', 'created', 'from', null, 'to', new.number);
  v_src text;
begin
  -- 取引の終わりに走るので、複製の口が同じ取引で書いた証跡とリンクが見える。
  -- 派生元のリンクだけ（作る口の links）は複製と言わない。複製で一緒に写した子は証跡の的でないので付けない
  if exists (
    select 1 from audit_events a
     where a.tenant_id = new.tenant_id and a.target_type = 'tickets' and a.target_id = new.id::text
       and a.action = 'ticket.duplicate'
  ) then
    -- 元の番号は消した元も引く（tickets.deleted_at で絞らない）
    select s.number into v_src
      from ticket_links l join tickets s on s.id = l.to_ticket_id
     where l.from_ticket_id = new.id and l.kind = 'derived_from' and l.deleted_at is null
     order by l.created_at, l.id
     limit 1;
    if v_src is not null then
      v_entry := v_entry || jsonb_build_object('note', v_src || ' を複製して作った');
    end if;
  end if;
  perform app.ticket_change_log(new.id, jsonb_build_array(v_entry), null, 'ticket.change', true);
  return null;
end
$$;
revoke all on function app.ticket_change_created_row() from public;

-- ② 削除・復元と親の変更：変わった物だけを deleted → parent の順に並べ、空なら何もしない
create or replace function app.ticket_change_life_row() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_changes jsonb := '[]'::jsonb;
begin
  -- 消えている／いないが変わった時だけ（消したチケットの時刻だけの書き換えは数えない）
  if (old.deleted_at is not null) is distinct from (new.deleted_at is not null) then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'deleted', 'from', old.deleted_at is not null, 'to', new.deleted_at is not null));
  end if;
  if new.parent_ticket_id is distinct from old.parent_ticket_id then
    -- 消した親の番号も引く（tickets.deleted_at で絞らない）
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'parent',
      'from', (select p.number from tickets p where p.id = old.parent_ticket_id),
      'to', (select p.number from tickets p where p.id = new.parent_ticket_id),
      'raw_from', old.parent_ticket_id,
      'raw_to', new.parent_ticket_id));
  end if;
  if jsonb_array_length(v_changes) > 0 then
    perform app.ticket_change_log(new.id, v_changes, null, 'ticket.change', true);
  end if;
  return null;
end
$$;
revoke all on function app.ticket_change_life_row() from public;

-- 取引の終わりに走る（誰がは取引の終わりの kaname.actor・無ければ本人・無ければ system。K-1462）
drop trigger if exists tickets_change_created on tickets;
create constraint trigger tickets_change_created
  after insert on tickets
  deferrable initially deferred
  for each row execute function app.ticket_change_created_row();

drop trigger if exists tickets_change_life on tickets;
create constraint trigger tickets_change_life
  after update of deleted_at, parent_ticket_id on tickets
  deferrable initially deferred
  for each row execute function app.ticket_change_life_row();
