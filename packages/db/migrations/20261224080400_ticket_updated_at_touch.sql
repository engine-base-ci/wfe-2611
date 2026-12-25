-- 20261224080400 チケットの更新時刻を 1 つの決まりで動かす（K-1604・関門 C2）
--   起きていたこと：tickets.updated_at を動かすのは tickets の行の update の引き金（app.set_updated_at・0071）だけだった。
--     状態・担当・期限・題名などは tickets の行を書くので変わる。本文（ticket_sections・app.ticket_body_set）と
--     書き込み（ticket_messages・app.ticket_message_post／_edit）は別の表だけを書くので変わらなかった（MCP も画面も同じ口・同じ関数）。
--     会社の項目の値だけは関数（app.ticket_fields_set）が tickets を空で書いて（updated_by）動かしていた（口ごとの継ぎ足し）。
--   決まり（この 1 か所・持ち主の決め 2026-12-24：本文の更新・書き込み・状態や担当や期限の変更で変わる。見ただけ・☆ では変わらない）：
--     チケットの更新時刻は、チケットの行が書かれたとき（今のまま）と、
--     人の書き込み（ticket_messages の kind post）か区画（ticket_sections）に書いたときに今になる。
--     書き込みの行（kind post）：足した・本文か @ を直した・消した。☆（reactions だけの直し）は入れない（書き込みの直した時刻も変えない・K-386）。
--     区画の行：足した・中身（body）か消した印（deleted_at）が変わった。
--     読む・開く（最後に開いた時刻は app.ticket_thread_seen に書く）・一覧は、どの表にも書かないので変わらない。
--   動かさない物（前からの試験が見ている）：
--     更新の行・仕組みの行（kind change・system）：ほかの変更の写しなので、その行だけでは動かさない。状態・担当・期限は tickets の行、本文は区画の行で動く。
--       複製・リンクは相手のチケットにも更新の行を書く（K-1466）が、相手のチケットの行は変えない（K438-API-003「元のチケットは変わらない」）。
--     文脈の無い書き込み（会社の文脈 app.tenant_id も誰が kaname.actor も無い＝migration・管理者の接続の素の書き込み）：
--       K-1462 の更新の行と同じ線引き。区画を本文に移す app.ticket_body_move は tickets を書かない（K575-DB-009「tickets の行が 1 字も変わらず」）。
--   引き金の関数は security definer（閲覧のみの人も書き込みはできる＝tickets を直す権限の無い人の書き込みでも動かす）。
--     updated_at だけを書くので、列を指した引き金（update of stage_id・assignee_member_id … の更新の行）は動かない（行は増えない）。
--     同じ取引の 2 回目からは書かない（もう今なら触らない）。
-- 中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形にする。
create or replace function app.ticket_touch_updated_at() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if app.tenant_id() is null and coalesce(current_setting('kaname.actor', true), '') = '' then
    return null;
  end if;
  update tickets set updated_at = now()
    where id = new.ticket_id and tenant_id = new.tenant_id and updated_at < now();
  return null;
end $$;
revoke all on function app.ticket_touch_updated_at() from public;

-- 書き込み（kind post）：足した
drop trigger if exists ticket_messages_touch_ticket on ticket_messages;
create trigger ticket_messages_touch_ticket after insert on ticket_messages
  for each row when (new.kind = 'post') execute function app.ticket_touch_updated_at();
-- 書き込み（kind post）：本文・@ を直した・消した（☆ だけの直しは入れない）
drop trigger if exists ticket_messages_touch_ticket_edit on ticket_messages;
create trigger ticket_messages_touch_ticket_edit after update on ticket_messages
  for each row
  when (new.kind = 'post'
        and (old.body is distinct from new.body
             or old.mentions is distinct from new.mentions
             or old.deleted_at is distinct from new.deleted_at))
  execute function app.ticket_touch_updated_at();

-- 区画（本文ほか）：足した
drop trigger if exists ticket_sections_touch_ticket on ticket_sections;
create trigger ticket_sections_touch_ticket after insert on ticket_sections
  for each row execute function app.ticket_touch_updated_at();
-- 区画：中身・消した印が変わった
drop trigger if exists ticket_sections_touch_ticket_edit on ticket_sections;
create trigger ticket_sections_touch_ticket_edit after update on ticket_sections
  for each row
  when (old.body is distinct from new.body or old.deleted_at is distinct from new.deleted_at)
  execute function app.ticket_touch_updated_at();
