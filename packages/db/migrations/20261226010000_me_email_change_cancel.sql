-- 20261226010000 メールの変更をやめる（K-1941・契約の口 cancelEmailChange・D-154.12・関門 C2）
--
-- app.me_email_change_cancel() returns jsonb：今のログインの人の、待っている変更（使っていない・取り消していない）を全部取り消す。
--   答えは { cancelled: 取り消した物が在ったか }／{ error: 'forbidden' }（止めた人・抜けた人）。もう待っていなければ cancelled false（何度押しても同じ）
--   取り消した行のリンクは app.me_email_change_verify が invalid（在るかを漏らさない 409）にする（前からの形）
-- 表・列は足さない。中に begin／commit を書かない。もう一度当てても誤りにならない形
create or replace function app.me_email_change_cancel() returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_auth text := app.me_auth_user_id();
  v_n int;
begin
  if v_auth is null then return jsonb_build_object('error', 'forbidden'); end if;
  update app.member_email_changes
     set revoked_at = now(), updated_by = app.user_id()
   where auth_user_id = v_auth and used_at is null and revoked_at is null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('cancelled', v_n > 0);
end $$;
revoke all on function app.me_email_change_cancel() from public;
grant execute on function app.me_email_change_cancel() to kaname_app;
