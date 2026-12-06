-- 20261206100100 Kaname を OAuth 2.1 の認可の側にする（K-1514・D-191.5・D-191.6・関門 C2）。
--   表は schema kaname_auth（会社のデータでなく認証の部品の物・pending_signup と同じ・RLS の対象外。kaname_app には直に渡さない）。
--   鍵・コードの字そのものは置かない（sha256 の 16 進だけ）。人とワークスペースの状態は鍵を引くたびに今の物から見る（G-14・A6）：
--     直せる状態（同意し直し・2 段階・止め・止まった会社）は鍵を残して返し、関係が切れた人（抜けた・requester・会社が消えた）のつなぎは閉じる（member_left）。
--   ops_mcp_plan_caps（K-1517）は app.oauth_consent_read の本文（plpgsql）が動くときに引く。
--   中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形にする。

-- ① 表
create table if not exists kaname_auth.oauth_clients (
  id             text primary key,
  kind           text not null check (kind in ('cimd', 'dcr')),
  name           text not null check (char_length(name) between 1 and 100),
  uri            text,
  redirect_uris  text[] not null check (cardinality(redirect_uris) between 1 and 5),
  doc_fetched_at timestamptz,
  registered_ip  text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz
);

create table if not exists kaname_auth.oauth_requests (
  id             uuid primary key default gen_random_uuid(),
  client_id      text not null references kaname_auth.oauth_clients(id),
  redirect_uri   text not null,
  state          text check (state is null or char_length(state) <= 1024),
  code_challenge text not null,
  scope          text not null,
  resource       text not null,
  created_at     timestamptz not null default now(),
  expires_at     timestamptz not null,
  decided_at     timestamptz,
  decided_by     uuid,
  outcome        text check (outcome in ('allowed', 'denied'))
);
create index if not exists oauth_requests_expires_idx on kaname_auth.oauth_requests (expires_at);

create table if not exists kaname_auth.oauth_codes (
  code_hash      text primary key,
  request_id     uuid not null references kaname_auth.oauth_requests(id),
  client_id      text not null,
  redirect_uri   text not null,
  code_challenge text not null,
  scope          text not null,
  resource       text not null,
  tenant_id      uuid not null,
  member_id      uuid not null,
  expires_at     timestamptz not null,
  used_at        timestamptz,
  grant_id       uuid
);
create index if not exists oauth_codes_request_idx on kaname_auth.oauth_codes (request_id);
create index if not exists oauth_codes_expires_idx on kaname_auth.oauth_codes (expires_at);

create table if not exists kaname_auth.oauth_grants (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  member_id     uuid not null,
  client_id     text not null,
  client_name   text not null,
  scope         text not null,
  resource      text not null,
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz,
  revoked_at    timestamptz,
  revoke_reason text check (revoke_reason in ('client_revoked', 'self_revoked', 'admin_revoked', 'code_reuse', 'refresh_reuse', 'member_left'))
);
create index if not exists oauth_grants_member_live_idx on kaname_auth.oauth_grants (member_id) where revoked_at is null;
create index if not exists oauth_grants_tenant_live_idx on kaname_auth.oauth_grants (tenant_id) where revoked_at is null;

create table if not exists kaname_auth.oauth_tokens (
  token_hash text primary key,
  grant_id   uuid not null references kaname_auth.oauth_grants(id),
  kind       text not null check (kind in ('access', 'refresh')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at    timestamptz
);
create index if not exists oauth_tokens_grant_idx on kaname_auth.oauth_tokens (grant_id);

-- ② 権限：認証の接続（kaname_auth）だけが表を触る。kaname_app には渡さない（0059 と同じ境界 B2）
revoke all on kaname_auth.oauth_clients, kaname_auth.oauth_requests, kaname_auth.oauth_codes,
              kaname_auth.oauth_grants, kaname_auth.oauth_tokens from kaname_app;
grant select, insert, update, delete on kaname_auth.oauth_clients, kaname_auth.oauth_requests, kaname_auth.oauth_codes,
              kaname_auth.oauth_grants, kaname_auth.oauth_tokens to kaname_auth;
-- 認証の接続が下の app.oauth_* の関数（渡した物だけ）を呼べるように。app の関数は PUBLIC に渡らない（20261120160000）ので、渡していない関数は呼べない
grant usage on schema app to kaname_auth;

-- ③ 中で使う関数（誰にも渡さない）
-- つなげる人か：所属が active・役割が requester でない・人が止まっていない・抜けていない・会社が消えていない・会社が止まっていない（運営の会社は外す）
create or replace function app.oauth_member_ok(p_member uuid) returns boolean
language sql stable security definer set search_path = kaname_auth, public, app, pg_temp as $$
  select exists (
    select 1
      from members m
      join tenant_memberships tm on tm.tenant_id = m.tenant_id and tm.member_id = m.id
      join tenants t on t.id = m.tenant_id
     where m.id = p_member
       and m.deleted_at is null and m.suspended_at is null
       and tm.deleted_at is null and tm.status = 'active' and tm.role <> 'requester'
       and t.deleted_at is null and t.id <> app.ops_tenant_id()
       and not app.tenant_stopped(t.id))
$$;
revoke all on function app.oauth_member_ok(uuid) from public;

-- つないだ人の今の状態：gone（関係が切れた＝つなぎを閉じる）／member_suspended／workspace_stopped／workspace_suspended／ok（重なればこの順の前）
create or replace function app.oauth_member_state(p_member uuid) returns text
language sql stable security definer set search_path = kaname_auth, public, app, pg_temp as $$
  select coalesce((
    select case
             when m.deleted_at is not null or tm.id is null or tm.deleted_at is not null
                  or tm.status not in ('active', 'suspended') or tm.role = 'requester' or t.deleted_at is not null then 'gone'
             when m.suspended_at is not null or tm.status = 'suspended' then 'member_suspended'
             when app.tenant_stopped(m.tenant_id) then 'workspace_stopped'
             when exists (select 1 from subscriptions s
                           where s.tenant_id = m.tenant_id and s.suspended_at is not null and s.deleted_at is null) then 'workspace_suspended'
             else 'ok'
           end
      from members m
      left join tenant_memberships tm on tm.tenant_id = m.tenant_id and tm.member_id = m.id
      left join tenants t on t.id = m.tenant_id
     where m.id = p_member), 'gone')
$$;
revoke all on function app.oauth_member_state(uuid) from public;

-- つなぎとその鍵を全部止める。止めたら安全の記録（使い回しは ai_token_reuse・ほかは ai_disconnected）。K-1524 が本人と管理者の口から呼ぶ
create or replace function app.oauth_grant_close(p_grant uuid, p_reason text) returns boolean
language plpgsql volatile security definer set search_path = kaname_auth, public, app, pg_temp as $$
declare g kaname_auth.oauth_grants%rowtype;
begin
  update kaname_auth.oauth_grants
     set revoked_at = now(), revoke_reason = p_reason
   where id = p_grant and revoked_at is null
  returning * into g;
  if g.id is null then return false; end if;
  update kaname_auth.oauth_tokens set expires_at = now() where grant_id = p_grant and expires_at > now();
  insert into security_events (tenant_id, kind_id, member_id, detail)
  values (g.tenant_id,
          case when p_reason in ('code_reuse', 'refresh_reuse') then 'ai_token_reuse' else 'ai_disconnected' end,
          g.member_id,
          jsonb_build_object('grant_id', g.id, 'client_id', g.client_id, 'client_name', g.client_name, 'reason', p_reason));
  return true;
end $$;
revoke all on function app.oauth_grant_close(uuid, text) from public;

-- ④ 許可の画面が呼ぶ関数（kaname_app・呼んだ人は app.user_id()）
create or replace function app.oauth_consent_read(p_request uuid) returns jsonb
language plpgsql stable security definer set search_path = kaname_auth, public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  r record;
  v_caps jsonb;
  v_ws jsonb;
begin
  if v_me is null then raise exception '本人の文脈が要る' using errcode = '42501'; end if;
  select q.id, q.client_id, q.redirect_uri, q.scope, q.expires_at, q.decided_at, c.name, c.uri, c.kind
    into r
    from kaname_auth.oauth_requests q join kaname_auth.oauth_clients c on c.id = q.client_id
   where q.id = p_request;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if r.decided_at is not null or r.expires_at <= now() then return jsonb_build_object('error', 'not_found'); end if;
  -- 運営の 1 行（K-1517）：プランの鍵 → 閉じたまとまりの並び（保存の時に 12 の並びの順にそろえてある）。回数は数えない
  select x.closed into v_caps from ops_mcp_plan_caps x where x.tenant_id = app.ops_tenant_id() limit 1;
  select coalesce(jsonb_agg(w.v order by w.name, w.id), '[]'::jsonb) into v_ws
    from (
      select t.id, t.name,
             jsonb_build_object(
               'id', t.id,
               'name', t.name,
               'current', t.id is not distinct from app.tenant_id(),
               'role', tm.role,
               'plan_name', p.name,
               'closed_groups', case when p.key is not null and jsonb_typeof(v_caps -> p.key) = 'array'
                                     then v_caps -> p.key else '[]'::jsonb end,
               'connected', exists (select 1 from kaname_auth.oauth_grants g
                                     where g.member_id = m.id and g.tenant_id = t.id
                                       and g.client_id = r.client_id and g.revoked_at is null)) as v
        from (select distinct x.mid from app.account_members(v_me) as x(mid)) a
        join members m on m.id = a.mid
        join tenant_memberships tm on tm.tenant_id = m.tenant_id and tm.member_id = m.id
        join tenants t on t.id = m.tenant_id
        left join plans p on p.id = app.tenant_plan_id(t.id)
       where app.oauth_member_ok(m.id)
    ) w;
  return jsonb_build_object(
    'request_id', r.id,
    'client', jsonb_build_object(
      'id', r.client_id,
      'name', r.name,
      'uri', r.uri,
      'kind', r.kind,
      'redirect_host', substring(r.redirect_uri from '^[A-Za-z][A-Za-z0-9+.-]*://([^/?#]+)')),
    'scope', r.scope,
    'expires_at', r.expires_at,
    'workspaces', v_ws);
end $$;
revoke all on function app.oauth_consent_read(uuid) from public;
grant execute on function app.oauth_consent_read(uuid) to kaname_app;

create or replace function app.oauth_consent_decide(p_request uuid, p_allow boolean, p_tenant uuid, p_code_hash text) returns jsonb
language plpgsql volatile security definer set search_path = kaname_auth, public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  q kaname_auth.oauth_requests%rowtype;
  v_member uuid;
begin
  if v_me is null then raise exception '本人の文脈が要る' using errcode = '42501'; end if;
  select * into q from kaname_auth.oauth_requests where id = p_request for update;
  if q.id is null or q.decided_at is not null or q.expires_at <= now() then
    return jsonb_build_object('error', 'not_found');
  end if;
  if p_allow then
    select m.id into v_member
      from (select distinct x.mid from app.account_members(v_me) as x(mid)) a
      join members m on m.id = a.mid
     where m.tenant_id = p_tenant and app.oauth_member_ok(m.id)
     limit 1;
    if v_member is null then return jsonb_build_object('error', 'forbidden'); end if;
    if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'コードはハッシュで渡す' using errcode = '22023';
    end if;
    insert into kaname_auth.oauth_codes (code_hash, request_id, client_id, redirect_uri, code_challenge, scope, resource,
                                         tenant_id, member_id, expires_at)
    values (p_code_hash, q.id, q.client_id, q.redirect_uri, q.code_challenge, q.scope, q.resource,
            p_tenant, v_member, now() + interval '5 minutes');
    update kaname_auth.oauth_requests set decided_at = now(), decided_by = v_member, outcome = 'allowed' where id = q.id;
  else
    update kaname_auth.oauth_requests set decided_at = now(), decided_by = v_me, outcome = 'denied' where id = q.id;
  end if;
  return jsonb_build_object('redirect_uri', q.redirect_uri, 'state', q.state);
end $$;
revoke all on function app.oauth_consent_decide(uuid, boolean, uuid, text) from public;
grant execute on function app.oauth_consent_decide(uuid, boolean, uuid, text) to kaname_app;

-- ⑤ 鍵の口が呼ぶ関数（kaname_auth）
-- コードを鍵の組に取り替える（1 つの取引：つなぎ・鍵 2 つ・コードの used_at・安全の記録 ai_connected）。使ったコードをもう一度なら、そのつなぎを閉じる（code_reuse）
create or replace function app.oauth_code_redeem(p_code_hash text, p_client text, p_redirect text, p_challenge text, p_resource text,
                                                 p_access_hash text, p_refresh_hash text) returns jsonb
language plpgsql volatile security definer set search_path = kaname_auth, public, app, pg_temp as $$
declare
  c kaname_auth.oauth_codes%rowtype;
  v_name text;
  v_grant uuid;
begin
  select * into c from kaname_auth.oauth_codes where code_hash = p_code_hash for update;
  if c.code_hash is null then return jsonb_build_object('error', 'invalid_grant'); end if;
  if c.used_at is not null then
    if c.grant_id is not null then perform app.oauth_grant_close(c.grant_id, 'code_reuse'); end if;
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  if c.expires_at <= now() or c.client_id <> p_client or c.redirect_uri <> p_redirect then
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  if p_resource is not null and p_resource <> c.resource then return jsonb_build_object('error', 'invalid_target'); end if;
  if c.code_challenge <> p_challenge then return jsonb_build_object('error', 'invalid_grant'); end if;
  select name into v_name from kaname_auth.oauth_clients where id = c.client_id;
  if v_name is null then return jsonb_build_object('error', 'invalid_grant'); end if;
  insert into kaname_auth.oauth_grants (tenant_id, member_id, client_id, client_name, scope, resource)
  values (c.tenant_id, c.member_id, c.client_id, v_name, c.scope, c.resource)
  returning id into v_grant;
  insert into kaname_auth.oauth_tokens (token_hash, grant_id, kind, expires_at)
  values (p_access_hash, v_grant, 'access', now() + interval '1 hour'),
         (p_refresh_hash, v_grant, 'refresh', now() + interval '30 days');
  update kaname_auth.oauth_codes set used_at = now(), grant_id = v_grant where code_hash = p_code_hash;
  insert into security_events (tenant_id, kind_id, member_id, detail)
  values (c.tenant_id, 'ai_connected', c.member_id,
          jsonb_build_object('grant_id', v_grant, 'client_id', c.client_id, 'client_name', v_name));
  return jsonb_build_object('grant_id', v_grant);
end $$;
revoke all on function app.oauth_code_redeem(text, text, text, text, text, text, text) from public;
grant execute on function app.oauth_code_redeem(text, text, text, text, text, text, text) to kaname_auth;

-- 更新の鍵を回す。回した後の古い鍵をもう一度ならつなぎを閉じる（refresh_reuse）。関係が切れた人のつなぎも閉じる（member_left）。
--   同意し直し・2 段階・止め・止まった会社は通す（A6）
create or replace function app.oauth_refresh(p_refresh_hash text, p_client text, p_access_hash text, p_new_refresh_hash text) returns jsonb
language plpgsql volatile security definer set search_path = kaname_auth, public, app, pg_temp as $$
declare
  t kaname_auth.oauth_tokens%rowtype;
  g kaname_auth.oauth_grants%rowtype;
begin
  select * into t from kaname_auth.oauth_tokens where token_hash = p_refresh_hash and kind = 'refresh' for update;
  if t.token_hash is null then return jsonb_build_object('error', 'invalid_grant'); end if;
  select * into g from kaname_auth.oauth_grants where id = t.grant_id for update;
  if g.revoked_at is not null or g.client_id <> p_client then return jsonb_build_object('error', 'invalid_grant'); end if;
  if t.used_at is not null then
    perform app.oauth_grant_close(g.id, 'refresh_reuse');
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  if t.expires_at <= now() then return jsonb_build_object('error', 'invalid_grant'); end if;
  if app.oauth_member_state(g.member_id) = 'gone' then
    perform app.oauth_grant_close(g.id, 'member_left');
    return jsonb_build_object('error', 'invalid_grant');
  end if;
  update kaname_auth.oauth_tokens set used_at = now() where token_hash = p_refresh_hash;
  insert into kaname_auth.oauth_tokens (token_hash, grant_id, kind, expires_at)
  values (p_access_hash, g.id, 'access', now() + interval '1 hour'),
         (p_new_refresh_hash, g.id, 'refresh', now() + interval '30 days');
  return jsonb_build_object('grant_id', g.id);
end $$;
revoke all on function app.oauth_refresh(text, text, text, text) from public;
grant execute on function app.oauth_refresh(text, text, text, text) to kaname_auth;

-- 取り消す（RFC 7009）：その client の鍵ならつなぎごと閉じる（client_revoked）。知らない・ほかの client の・もう閉じた鍵は何もしない
create or replace function app.oauth_revoke(p_token_hash text, p_client text) returns jsonb
language plpgsql volatile security definer set search_path = kaname_auth, public, app, pg_temp as $$
declare v_grant uuid;
begin
  select g.id into v_grant
    from kaname_auth.oauth_tokens t join kaname_auth.oauth_grants g on g.id = t.grant_id
   where t.token_hash = p_token_hash and g.client_id = p_client and g.revoked_at is null;
  if v_grant is null then return jsonb_build_object('revoked', false); end if;
  return jsonb_build_object('revoked', app.oauth_grant_close(v_grant, 'client_revoked'));
end $$;
revoke all on function app.oauth_revoke(text, text) from public;
grant execute on function app.oauth_revoke(text, text) to kaname_auth;

-- 鍵を引く（MCP の口・文 1 つ）：形・期限・取り消し・資源の名前を見て、人の今の状態を返す。関係が切れた人のつなぎは同じ文の中で閉じる（member_left）。
--   last_used_at は 60 秒に 1 回だけ進める
create or replace function app.oauth_token_check(p_access_hash text, p_resource text)
returns table (grant_id uuid, tenant_id uuid, member_id uuid, client_id text, client_name text, scope text,
               terms_pending boolean, mfa_pending boolean, state text)
language plpgsql volatile security definer set search_path = kaname_auth, public, app, pg_temp as $$
#variable_conflict use_column
declare
  g kaname_auth.oauth_grants%rowtype;
  v_state text;
  v_login text;
begin
  select gr.* into g
    from kaname_auth.oauth_tokens t join kaname_auth.oauth_grants gr on gr.id = t.grant_id
   where t.token_hash = p_access_hash and t.kind = 'access' and t.expires_at > now()
     and gr.revoked_at is null and gr.resource = p_resource;
  if g.id is null then return; end if;
  v_state := app.oauth_member_state(g.member_id);
  if v_state = 'gone' then
    perform app.oauth_grant_close(g.id, 'member_left');
    return;
  end if;
  update kaname_auth.oauth_grants set last_used_at = now()
   where id = g.id and (last_used_at is null or last_used_at < now() - interval '60 seconds');
  select coalesce(tm.auth_user_id, m.auth_user_id) into v_login
    from members m left join tenant_memberships tm on tm.tenant_id = m.tenant_id and tm.member_id = m.id
   where m.id = g.member_id;
  return query select g.id, g.tenant_id, g.member_id, g.client_id, g.client_name, g.scope,
                      v_login is not null and exists (select 1 from app.terms_pending(v_login)),
                      v_login is not null and app.mfa_missing(v_login),
                      v_state;
end $$;
revoke all on function app.oauth_token_check(text, text) from public;
grant execute on function app.oauth_token_check(text, text) to kaname_auth, kaname_app;
