-- K-1464：チケットの担当・グループ・題名・種別の変更を、どの道でも更新の行と証跡に残す（関門 C2）。
--   引き継ぎ（申し出・引き継いでもらう・配る・グループから引き取る・受けたときの子・リンク先・グループの切り替え）と
--   メンバーを外したときの一括の移しは、関数ごとに行を写さず、この引き金 1 つで残す。
--   書くのは K-1462 の口 app.ticket_change_log（文脈が無ければ書かない・同じ取引で手で残した欄は外す・証跡の二重を避ける）。
--   もう 1 度当てても壊れない（create or replace・drop trigger if exists）。begin／commit は書かない。

-- 引き金の中身：変わった物だけを assignee → scope → title → kind の順に並べ、空なら何もしない
create or replace function app.ticket_change_people_row() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_changes jsonb := '[]'::jsonb;
begin
  if new.assignee_member_id is distinct from old.assignee_member_id then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'assignee',
      -- 名前は前後の空白を落として空なら null（app.ticket_timeline_who と同じ決め）。抜けた人・止めた人も絞らない（D-128.96）
      'from', (select nullif(btrim(m.display_name), '') from members m where m.id = old.assignee_member_id),
      'to', (select nullif(btrim(m.display_name), '') from members m where m.id = new.assignee_member_id),
      'raw_from', old.assignee_member_id,
      'raw_to', new.assignee_member_id));
  end if;
  if new.scope_id is distinct from old.scope_id then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'scope',
      'from', (select s.name from scopes s where s.id = old.scope_id),
      'to', (select s.name from scopes s where s.id = new.scope_id),
      'raw_from', old.scope_id,
      'raw_to', new.scope_id));
  end if;
  if new.title is distinct from old.title then
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'title', 'from', old.title, 'to', new.title));
  end if;
  if new.kind_id is distinct from old.kind_id then
    -- 消した種別も名前を引く（ticket_kinds.deleted_at で絞らない）
    v_changes := v_changes || jsonb_build_array(jsonb_build_object(
      'field', 'kind',
      'from', (select k.name from ticket_kinds k where k.id = old.kind_id),
      'to', (select k.name from ticket_kinds k where k.id = new.kind_id),
      'raw_from', old.kind_id,
      'raw_to', new.kind_id));
  end if;
  if jsonb_array_length(v_changes) > 0 then
    perform app.ticket_change_log(new.id, v_changes, null, 'ticket.change', true);
  end if;
  return null;
end
$$;
revoke all on function app.ticket_change_people_row() from public;

-- 取引の終わりに走る（誰がは取引の終わりの kaname.actor・無ければ本人・無ければ system。K-1462）
drop trigger if exists tickets_change_people on tickets;
create constraint trigger tickets_change_people
  after update of assignee_member_id, scope_id, title, kind_id on tickets
  deferrable initially deferred
  for each row execute function app.ticket_change_people_row();
