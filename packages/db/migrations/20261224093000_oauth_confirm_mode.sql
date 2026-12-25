-- 20261224093000 つなぐ時の「全部許可」：つなぎごとに確かめのしかた confirm_mode を持つ（K-1601・関門 C2）
--   起きていたこと：MCP をつなぐ時に選べるのは ワークスペースと 許す／断る だけで、つなぎ（kaname_auth.oauth_grants）に確かめのしかたの列が無かった。
--     作る・直す・消す・渡すは毎回 Kaname の確かめのカードで止まり、切り替える所が無かった。
--   決まり（決める人 2026-12-24）：つなぎごとに confirm_mode（'ask' 毎回確かめる＝既定／'all' 全部許可）。許可の画面で本人が選ぶ。
--     運ぶ道：許す（app.oauth_consent_decide）→ コード（oauth_codes）→ つなぎ（oauth_grants・kaname_auth.oauth_code_redeem）
--            → 鍵を引く（kaname_auth.oauth_token_check の返す列）→ MCP の口（apps/api/src/mcp/server.ts の 1 か所で効かせる）。
--     つないだ AI の一覧（app.ai_connection_list）にも出す（見るだけ）。前からのつなぎとコードは 'ask'（今までどおり）。
--   関数の本体は 20261206100100_oauth_provider.sql の物に confirm_mode を足しただけ（ほかの行は同じ）。
-- 中に begin／commit を書かない（migrate.ts が 1 本を 1 つの取引で当てる）。もう一度当てても誤りにならない形にする。

-- ① 列（コードとつなぎ）
alter table kaname_auth.oauth_codes
  add column if not exists confirm_mode text not null default 'ask' check (confirm_mode in ('ask', 'all'));
alter table kaname_auth.oauth_grants
  add column if not exists confirm_mode text not null default 'ask' check (confirm_mode in ('ask', 'all'));

-- ② 許す・断る：引数 p_confirm_mode を足す（古い 4 引数の形は外す）。断るときは使わない。許すときは 'ask'／'all' だけ（null は 'ask'）
--   既定を null にする：migration を当ててから新しい API に替わるまでの間、前の API の 4 引数の呼び方もこの関数に当たる（'ask' で動く）
drop function if exists app.oauth_consent_decide(uuid, boolean, uuid, text);
create or replace function app.oauth_consent_decide(p_request uuid, p_allow boolean, p_tenant uuid, p_code_hash text,
                                                    p_confirm_mode text default null) returns jsonb
language plpgsql volatile security definer set search_path = kaname_auth, public, app, pg_temp as $$
declare
  v_me uuid := app.user_id();
  q kaname_auth.oauth_requests%rowtype;
  v_member uuid;
  v_mode text := coalesce(p_confirm_mode, 'ask');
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
    if v_mode not in ('ask', 'all') then
      raise exception '確かめのしかたは ask か all' using errcode = '22023';
    end if;
    insert into kaname_auth.oauth_codes (code_hash, request_id, client_id, redirect_uri, code_challenge, scope, resource,
                                         tenant_id, member_id, expires_at, confirm_mode)
    values (p_code_hash, q.id, q.client_id, q.redirect_uri, q.code_challenge, q.scope, q.resource,
            p_tenant, v_member, now() + interval '5 minutes', v_mode);
    update kaname_auth.oauth_requests set decided_at = now(), decided_by = v_member, outcome = 'allowed' where id = q.id;
  else
    update kaname_auth.oauth_requests set decided_at = now(), decided_by = v_me, outcome = 'denied' where id = q.id;
  end if;
  return jsonb_build_object('redirect_uri', q.redirect_uri, 'state', q.state);
end $$;
revoke all on function app.oauth_consent_decide(uuid, boolean, uuid, text, text) from public;
grant execute on function app.oauth_consent_decide(uuid, boolean, uuid, text, text) to kaname_app;

-- ③ コードを鍵の組に取り替える：コードの confirm_mode をつなぎに写し、安全の記録 ai_connected の detail にも書く
create or replace function kaname_auth.oauth_code_redeem(p_code_hash text, p_client text, p_redirect text, p_challenge text, p_resource text,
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
  insert into kaname_auth.oauth_grants (tenant_id, member_id, client_id, client_name, scope, resource, confirm_mode)
  values (c.tenant_id, c.member_id, c.client_id, v_name, c.scope, c.resource, c.confirm_mode)
  returning id into v_grant;
  insert into kaname_auth.oauth_tokens (token_hash, grant_id, kind, expires_at)
  values (p_access_hash, v_grant, 'access', now() + interval '1 hour'),
         (p_refresh_hash, v_grant, 'refresh', now() + interval '30 days');
  update kaname_auth.oauth_codes set used_at = now(), grant_id = v_grant where code_hash = p_code_hash;
  insert into security_events (tenant_id, kind_id, member_id, detail)
  values (c.tenant_id, 'ai_connected', c.member_id,
          jsonb_build_object('grant_id', v_grant, 'client_id', c.client_id, 'client_name', v_name,
                             'confirm_mode', c.confirm_mode));
  return jsonb_build_object('grant_id', v_grant);
end $$;
revoke all on function kaname_auth.oauth_code_redeem(text, text, text, text, text, text, text) from public;
grant execute on function kaname_auth.oauth_code_redeem(text, text, text, text, text, text, text) to kaname_auth;

-- ④ 鍵を引く：返す列に confirm_mode を足す（返す型が変わるので外してから作る）
drop function if exists kaname_auth.oauth_token_check(text, text);
create function kaname_auth.oauth_token_check(p_access_hash text, p_resource text)
returns table (grant_id uuid, tenant_id uuid, member_id uuid, client_id text, client_name text, scope text,
               terms_pending boolean, mfa_pending boolean, state text, confirm_mode text)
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
                      v_state,
                      g.confirm_mode;
end $$;
revoke all on function kaname_auth.oauth_token_check(text, text) from public;
-- kaname_app は kaname_auth のスキーマの usage を持たない（0059）ので渡さない。MCP の口（createOAuthTokenCheck）は authPool だけで呼ぶ
grant execute on function kaname_auth.oauth_token_check(text, text) to kaname_auth;

-- ⑤ つないだ AI の一覧：1 つのつなぎに confirm_mode を足す（本人の一覧・管理者の一覧はこの関数の答えをそのまま使う）
create or replace function app.ai_connection_list(p_tenant uuid, p_members uuid[], p_limit int) returns setof jsonb
language plpgsql stable security definer set search_path = kaname_auth, public, app, pg_temp as $$
begin
  return query
  with live as (
    select g.id, g.tenant_id, g.member_id, g.client_id, g.client_name, g.created_at, g.last_used_at, g.confirm_mode,
           row_number() over (partition by g.member_id
                              order by g.last_used_at desc nulls last, g.created_at desc, g.id) as rn
      from kaname_auth.oauth_grants g
     where g.revoked_at is null
       and (p_tenant is null or g.tenant_id = p_tenant)
       and (p_members is null or g.member_id = any (p_members))
  ), busy as (
    select distinct r.tenant_id, r.created_by as member_id
      from action_runs r
     where r.agent = 'claude' and r.status_id in ('running', 'asking')
       and r.last_report_at > now() - interval '600 seconds'
       and r.created_by in (select l.member_id from live l)
  )
  select jsonb_build_object(
           'id', l.id,
           'client', jsonb_build_object(
             'name', coalesce(c.name, l.client_name),
             'host', coalesce(substring(c.redirect_uris[1] from '^[A-Za-z][A-Za-z0-9+.-]*://([^/?#]+)'), ''),
             'kind', c.kind),
           'workspace', jsonb_build_object('id', t.id, 'name', t.name),
           'created_at', to_char(l.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           'last_used_at', to_char(l.last_used_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
           'working', l.rn = 1 and exists (select 1 from busy b where b.tenant_id = l.tenant_id and b.member_id = l.member_id),
           'confirm_mode', l.confirm_mode,
           'member', jsonb_build_object('id', m.id, 'name', app.member_name(m.id), 'mine', m.id is not distinct from app.user_id()))
    from live l
    join tenants t on t.id = l.tenant_id
    join members m on m.id = l.member_id
    left join kaname_auth.oauth_clients c on c.id = l.client_id
   order by l.last_used_at desc nulls last, l.created_at desc, l.id
   limit p_limit;
end $$;
revoke all on function app.ai_connection_list(uuid, uuid[], int) from public;
