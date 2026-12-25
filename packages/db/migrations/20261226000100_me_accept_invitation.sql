-- 20261226000100 自分に届いた招待を、一覧から合言葉なしで受ける（K-1916・契約の口 acceptMyInvitation・D-192.11・関門 C2）
--
-- app.me_accept_invitation(招待の id, 部品の利用者の id, 部品のセッションの id) → jsonb
--   受けられるのは、呼んだ人の同じログインの、確かめ済みのメールと招待の宛先が同じ時だけ（app.me_invitations と同じ引き方）。
--   確かめと所属の作り方・今の端末の付け替えは app.join_invitation に任せる（1 か所のまま）。この関数は id から招待の印（ハッシュ）を引くだけ。
--   答え：{ tenant_id, joined: true }／{ error: 'not_found' | 'expired' | 'already_member' | 'no_session' }
--     無い・自分宛てでない・メールが確かめ済みでない・取り消された・もう使われた は同じ not_found（在るかを漏らさない）
--   表・列は足さない。security definer・public から外し kaname_app に渡す
create or replace function app.me_accept_invitation(p_invitation_id uuid, p_auth_user_id text, p_auth_session_id text) returns jsonb
language plpgsql security definer set search_path = public, app, kaname_auth, pg_temp as $$
declare
  v_email text;
  v_ok boolean;
  v_hash text;
  v_tenant uuid;
  v_hint text;
begin
  if app.user_id() is null or p_invitation_id is null or p_auth_session_id is null or p_auth_session_id = '' then
    return jsonb_build_object('error', 'no_session');
  end if;
  -- 呼んだ人の同じログインの id だけ（ほかのログインのメールの招待を受けられないように）
  if p_auth_user_id is null or p_auth_user_id = '' or not exists (
       select 1 from tenant_memberships tm
        where tm.member_id = app.user_id() and tm.auth_user_id = p_auth_user_id and tm.deleted_at is null) then
    return jsonb_build_object('error', 'not_found');
  end if;
  select u.email, u."emailVerified" into v_email, v_ok from kaname_auth."user" u where u.id = p_auth_user_id;
  if v_email is null or btrim(v_email) = '' or v_ok is not true then
    return jsonb_build_object('error', 'not_found');
  end if;
  select i.token_hash into v_hash
    from invitations i
   where i.id = p_invitation_id and lower(btrim(i.email)) = lower(btrim(v_email));
  if v_hash is null then
    return jsonb_build_object('error', 'not_found');
  end if;
  begin
    select j.tenant_id into v_tenant from app.join_invitation(v_hash, p_auth_user_id, p_auth_session_id) j;
  exception
    when insufficient_privilege then
      get stacked diagnostics v_hint = pg_exception_hint;
      return jsonb_build_object('error', case v_hint when 'expired' then 'expired' when 'already_member' then 'already_member' else 'not_found' end);
    when no_data_found then
      return jsonb_build_object('error', 'no_session');
  end;
  return jsonb_build_object('tenant_id', v_tenant, 'joined', true);
end $$;
revoke all on function app.me_accept_invitation(uuid, text, text) from public;
grant execute on function app.me_accept_invitation(uuid, text, text) to kaname_app;
