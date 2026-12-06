-- K-1466：チケットのリンクの足し外し（関連・派生元）とゲストへの共有の足し外しを、どの道でも更新の行と証跡に残す（関門 C2）。
--   リンク（ticket_links）と共有（ticket_guest_shares）はチケットとは別の表なので、チケットの列の引き金では見えない。
--   口ごとに行を写さず、この引き金 2 つで残す。書くのは K-1462 の口 app.ticket_change_log
--   （文脈が無ければ書かない・同じ取引で手で残した欄は外す・同じ取引にそのチケットの証跡が在れば証跡は足さない）。
--   受け箱（知らせ）は増やさない。ゲストのチャットは post だけなので kind change の行は出ない。
--   もう 1 度当てても壊れない（create or replace・drop trigger if exists）。begin／commit は書かない。

-- ① リンク：生きた／外したときだけ、from と to の両方のチケットに 1 行ずつ
--   生きた：insert で deleted_at が null／update で null でない → null（足し直し。ticket_link_put は from／to を入れ替えるので new で数える）
--   外した：update で null → null でない
--   時刻だけの書き換え（null でない → null でない）・消えたまま insert・null → null は何もしない
--   向き：related は両方 'related'。derived_from は from の側（元を持つ側）が 'derived_from'、to の側（元）が 'derived_to'
create or replace function app.ticket_links_change_row() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_alive boolean;
  v_from_no text;
  v_to_no text;
  v_note_from text;
  v_note_to text;
begin
  if tg_op = 'INSERT' then
    if new.deleted_at is not null then return null; end if;
    v_alive := true;
  elsif old.deleted_at is not null and new.deleted_at is null then
    v_alive := true;
  elsif old.deleted_at is null and new.deleted_at is not null then
    v_alive := false;
  else
    return null;
  end if;

  -- 番号は消したチケットも引く（tickets.deleted_at で絞らない）
  select t.number into v_from_no from tickets t where t.id = new.from_ticket_id;
  select t.number into v_to_no from tickets t where t.id = new.to_ticket_id;

  if new.kind = 'derived_from' then
    v_note_from := 'derived_from';
    v_note_to := 'derived_to';
  else
    v_note_from := new.kind;
    v_note_to := new.kind;
  end if;

  -- from の側：相手は to
  perform app.ticket_change_log(
    new.from_ticket_id,
    jsonb_build_array(jsonb_build_object(
      'field', 'link',
      'from', case when v_alive then null else v_to_no end,
      'to', case when v_alive then v_to_no else null end,
      'raw_from', case when v_alive then null else new.to_ticket_id end,
      'raw_to', case when v_alive then new.to_ticket_id else null end,
      'note', v_note_from)),
    null, 'ticket.change', true);
  -- to の側：相手は from
  perform app.ticket_change_log(
    new.to_ticket_id,
    jsonb_build_array(jsonb_build_object(
      'field', 'link',
      'from', case when v_alive then null else v_from_no end,
      'to', case when v_alive then v_from_no else null end,
      'raw_from', case when v_alive then null else new.from_ticket_id end,
      'raw_to', case when v_alive then new.from_ticket_id else null end,
      'note', v_note_to)),
    null, 'ticket.change', true);
  return null;
end
$$;
revoke all on function app.ticket_links_change_row() from public;

-- ② ゲストへの共有：生きた／外したときだけ、そのチケットに 1 行
--   見せる口のように同じ取引にそのチケットの証跡（ticket.guest_share_added／removed）が在れば ticket.change は足さない（K-1462 の控え）
create or replace function app.ticket_guest_shares_change_row() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_alive boolean;
  v_name text;
begin
  if tg_op = 'INSERT' then
    if new.deleted_at is not null then return null; end if;
    v_alive := true;
  elsif old.deleted_at is not null and new.deleted_at is null then
    v_alive := true;
  elsif old.deleted_at is null and new.deleted_at is not null then
    v_alive := false;
  else
    return null;
  end if;

  -- グループの名前は消したグループも引く（guest_groups.deleted_at で絞らない）
  select g.name into v_name from guest_groups g where g.id = new.guest_group_id;

  perform app.ticket_change_log(
    new.ticket_id,
    jsonb_build_array(jsonb_build_object(
      'field', 'guest_share',
      'from', case when v_alive then null else v_name end,
      'to', case when v_alive then v_name else null end,
      'raw_from', case when v_alive then null else new.guest_group_id end,
      'raw_to', case when v_alive then new.guest_group_id else null end)),
    null, 'ticket.change', true);
  return null;
end
$$;
revoke all on function app.ticket_guest_shares_change_row() from public;

-- 取引の終わりに走る（誰がは取引の終わりの kaname.actor・無ければ本人・無ければ system。K-1462）
drop trigger if exists ticket_links_change on ticket_links;
create constraint trigger ticket_links_change
  after insert or update of deleted_at on ticket_links
  deferrable initially deferred
  for each row execute function app.ticket_links_change_row();

drop trigger if exists ticket_guest_shares_change on ticket_guest_shares;
create constraint trigger ticket_guest_shares_change
  after insert or update of deleted_at on ticket_guest_shares
  deferrable initially deferred
  for each row execute function app.ticket_guest_shares_change_row();
