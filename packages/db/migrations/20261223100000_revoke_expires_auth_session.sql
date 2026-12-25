-- 失効の正は public.sessions（packages/auth/src/index.ts の頭）。ところが失効（権限の変更・退会・停止・パスワードの変更・招待の取り消し・
--   端末を外す・PC のつなぎ直し・放置・最長・国・端末の変化）は public.sessions の revoked_at だけを書き、認証の部品の記録（kaname_auth.session）は残っていた。
--   そのため部品の「入っているか」（/api/auth/get-session・画面の authClient.getSession／useSession）が「入っている」と答え、
--   ログインの画面が切れた人を中へ戻し、中では 401 でログインの画面へ戻す、を繰り返していた（K846-STG-02・2026-12-23）。
--   部品の口（2 段階・パスキー・パスワードの変更など）も、切れた印のまま通っていた。
-- 直し：public.sessions の行が失効した時（revoked_at が null から値へ）に、対の部品の記録の期限（"expiresAt"）を今にする。失効の書き手がどこでも、この 1 か所を通る。
--   部品は期限の切れた記録を「無い」と扱い（get-session は null・セッションの要る口は 401）、次に読んだ時に自分で消す。
--   部品自身も失効を「期限を今にする」で行う（better-auth の internal-adapter）ので、同じやり方に揃える。行は消さないので、失効の理由の行（public.sessions）との対は残る。
--   部品の表はこの後の auth の CLI が作るので、表の名前は走る時に引く（plpgsql は本文を走る時に解く）。表が無ければ何もしない。
create or replace function app.expire_auth_session_on_revoke() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.auth_session_id is not null and to_regclass('kaname_auth.session') is not null then
    update kaname_auth.session set "expiresAt" = least("expiresAt", now()) where id = new.auth_session_id;
  end if;
  return null;
end $$;
revoke all on function app.expire_auth_session_on_revoke() from public;

drop trigger if exists sessions_revoke_expires_auth on public.sessions;
create trigger sessions_revoke_expires_auth
  after update of revoked_at on public.sessions
  for each row when (old.revoked_at is null and new.revoked_at is not null)
  execute function app.expire_auth_session_on_revoke();
