-- 20261226000200 ログイン中の人が、名前だけで新しいワークスペースを作る（K-1917・契約の口 createMyWorkspace・D-192.12・D-125.150）
--
-- app.me_create_workspace(名前, 部品の利用者の id, 部品のセッションの id) → jsonb
--   app.create_company（登録の時）と同じ行を作る：tenants・根のグループ「会社」・人（役 owner）・全部の対象の view／edit の権限・所属（admin・active）・分身・安全の記録 company_created。
--   違いは 2 つ：① members.auth_user_id は空（一意なので 2 つ目の会社の人には入れられない。本人へは tenant_memberships.auth_user_id で結ぶ＝app.join_invitation と同じ）
--                ② 今の端末の sessions の行を新しい会社へ付け替える（ほかのブラウザと PC は元のまま）
--   数の上限は付けない。プランは登録の時と同じ（無料から・契約の行は作らない）。名前は前後の空白を落として 1〜120 字（口が先に確かめる・ここが最後の砦）
--   答え：{ tenant_id }／{ error: 'no_session' | 'invalid' }。1 取引（途中で落ちれば何も残らない）
create or replace function app.me_create_workspace(p_name text, p_auth_user_id text, p_auth_session_id text) returns jsonb
language plpgsql security definer set search_path = public, app, kaname_auth, pg_temp as $$
declare
  v_self uuid := app.user_id();
  v_name text := btrim(coalesce(p_name, ''));
  v_display text;
  v_tenant uuid;
  v_scope uuid;
  v_member uuid;
  n int;
begin
  if v_self is null or p_auth_session_id is null or p_auth_session_id = '' or p_auth_user_id is null or p_auth_user_id = '' then
    return jsonb_build_object('error', 'no_session');
  end if;
  -- 呼んだ人の同じログインで、今の会社で止められていない人だけ
  if not exists (
       select 1 from tenant_memberships tm join members m on m.id = tm.member_id
        where tm.member_id = v_self and tm.auth_user_id = p_auth_user_id and tm.status = 'active' and tm.deleted_at is null
          and m.deleted_at is null and m.suspended_at is null) then
    return jsonb_build_object('error', 'no_session');
  end if;
  if v_name = '' or char_length(v_name) > 120 then
    return jsonb_build_object('error', 'invalid');
  end if;
  select m.display_name into v_display from members m where m.id = v_self;
  insert into tenants (id, tenant_id, name) select u, u, v_name from gen_random_uuid() u returning id into v_tenant;
  insert into scopes (tenant_id, name) values (v_tenant, '会社') returning id into v_scope;
  insert into members (tenant_id, scope_id, kind_id, display_name, auth_user_id, role_id)
    values (v_tenant, v_scope, 'human', left(v_display, 80), null, 'owner') returning id into v_member;
  update members set created_by = v_member where id = v_member;
  insert into permissions (tenant_id, grantee_member_id, target_kind_id, ability_id, granted_by)
    select v_tenant, v_member, tk.key, a.key, v_member from target_kinds tk cross join (values ('view'), ('edit')) as a(key);
  insert into tenant_memberships (tenant_id, member_id, auth_user_id, role, status, joined_at, created_by)
    values (v_tenant, v_member, p_auth_user_id, 'admin', 'active', now(), v_member);
  insert into clones (tenant_id, owner_member_id, persona, created_by) values (v_tenant, v_member, null, v_member);
  perform app.record_security_event(v_tenant, 'company_created', v_member, null, jsonb_build_object('auth_user_id', p_auth_user_id));
  -- 今の端末だけを新しい会社へ（app.join_invitation の ⑥ と同じ）
  update sessions x set tenant_id = v_tenant, member_id = v_member
   where x.auth_session_id = p_auth_session_id and x.revoked_at is null and x.kind_id <> 'bridge'
     and exists (select 1 from kaname_auth.session a where a.id = p_auth_session_id and a."userId" = p_auth_user_id);
  get diagnostics n = row_count;
  if n <> 1 then
    raise exception '切り替えるセッションが無い' using errcode = 'no_data_found';
  end if;
  return jsonb_build_object('tenant_id', v_tenant);
end $$;
revoke all on function app.me_create_workspace(text, text, text) from public;
grant execute on function app.me_create_workspace(text, text, text) to kaname_app;
