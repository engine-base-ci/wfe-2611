-- 20261226000300 グループのお気に入り（K-1918・契約の口 setScopeFavorite・unsetScopeFavorite・D-192.13）
--
-- app.scope_favorites：人ごと・グループごとの印（自分だけの物・ほかの人には見えない）。アプリの役は直に触れない（前例 app.ticket_thread_seen）
-- 関数（security definer・public から外し kaname_app に渡す）：
--   app.scope_favorite_set(グループ, 入れる／外す) → jsonb { favorite }／{ error: 'not_found' }
--     見えないグループ（無い・消した・ほかの会社・visible_scopes の外）は not_found。もう入っている・もう外れている は同じ答え（何度押しても同じ）
--   app.scope_favorite_ids() → 自分がお気に入りに入れたグループの id（外枠 getShell が印と並びに使う）
create table if not exists app.scope_favorites (
  tenant_id uuid not null references tenants(id),
  member_id uuid not null references members(id) on delete cascade,
  scope_id uuid not null references scopes(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (member_id, scope_id)
);
revoke all on app.scope_favorites from kaname_app;

create or replace function app.scope_favorite_set(p_scope uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  v_self uuid := app.user_id();
  v_tenant uuid := app.tenant_id();
begin
  if v_self is null or v_tenant is null or p_scope is null or not exists (
       select 1 from scopes s
        where s.id = p_scope and s.tenant_id = v_tenant and s.deleted_at is null
          and s.id = any(visible_scopes(v_self))) then
    return jsonb_build_object('error', 'not_found');
  end if;
  if p_on then
    insert into app.scope_favorites (tenant_id, member_id, scope_id) values (v_tenant, v_self, p_scope)
    on conflict (member_id, scope_id) do nothing;
  else
    delete from app.scope_favorites f where f.member_id = v_self and f.scope_id = p_scope;
  end if;
  return jsonb_build_object('favorite', p_on);
end $$;
revoke all on function app.scope_favorite_set(uuid, boolean) from public;
grant execute on function app.scope_favorite_set(uuid, boolean) to kaname_app;

create or replace function app.scope_favorite_ids() returns uuid[]
language sql stable security definer set search_path = public, app, pg_temp as $$
  select coalesce(array_agg(f.scope_id), '{}'::uuid[])
    from app.scope_favorites f
   where f.member_id = app.user_id() and f.tenant_id = app.tenant_id()
$$;
revoke all on function app.scope_favorite_ids() from public;
grant execute on function app.scope_favorite_ids() to kaname_app;
