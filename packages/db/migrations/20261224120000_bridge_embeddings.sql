-- 20261224120000 本人の PC（Bridge）で埋め込みを作る道（v1.0.7 K-1613・D-193.3・D-193.4・D-193.6・D-193.7・D-099.3・関門 C2）
--   K-1612 が作った表（embedding_models・search_embeddings）に、PC が読む・書く・検索語を受け取る関数を足す。表 search_embeddings の形は変えない。
--   PC の関数は今までの app.bridge_* と同じ形（p_session＝その PC の行 sessions.id）。外した PC・PC でない行は null（口は 401）。
--   ① 表 app.embedding_workers：検索語の取り口を待っている PC（PC ごとに 1 行・名乗ったモデルと最後に待った時刻）。
--   ② 表 app.embedding_queries：検索語のベクトルの待ち（聞いた人・モデル・検索語・状態・答えのベクトル）。今の仕事の列（bridge_jobs）とは別の道。
--      検索語は答えを受け取ったら行ごと消す。受け取られなかった行は 1 分で片づける（検索語を残さない）。
--      ①② は app スキーマ（public ではないので行の守り〔RLS〕の検査の外・前例 app.mail_outbox）。アプリの役には何も渡さず、道は下の関数だけ
--   ③ app.embedding_ticket_text：チケットの埋め込みの元の文（題名＋改行＋本文の text・20000 字まで）。中だけで使う
--   ④ app.bridge_embedding_model：使用中のモデルの key・次元・配布物の名前と指紋（名前と指紋は配布物を置くまで null）
--   ⑤ app.bridge_embedding_targets：その PC の人が見えるチケットで、今の中身のベクトルがまだ無い物（文と指紋つき）。
--      消した印（search_embeddings.deleted_at）の付いた行は「無い」と同じに扱う（探す口が外す行なので、作り直しに出す。⑥ が前の行ごと入れ直す）
--   ⑥ app.bridge_embedding_write：ベクトルを書く。行の守りは元の行に従う（その PC の人が見えるチケットだけ・D-098.3・D-193.7）。
--      作っている間に中身が変わっていたら stale で書かない。書くときは、そのチケットのそのモデルの前の行を消して入れ直す
--   ⑦ app.bridge_embedding_queries_take／⑧ app.bridge_embedding_query_done：PC が検索語を受け取り、ベクトルを返す
--   ⑨ app.embedding_query_ask／⑩ app.embedding_query_result：探す口（K-1614）が検索語を置き、答えを受け取る（呼んだ人の文脈で動く）
--   ⑪ 古い中身のベクトルを残さない：題名・本文が変わったら、その時に前の中身のベクトルを消す（PC がつながっていなくても古い中身で当たらない）。
--      消した後は ⑤ の渡す元に載り、PC が作り直す
--   ⑫ 退役したモデルのベクトルを残さない：モデルが retired になった時に、そのモデルのベクトルの行を消す（D-098.5 の ③「古いベクトルを消す」）
--   行の守りの柵：⑤⑥ は、その人を「社内の人」（app.member_ok＝取引先の人・ゲストでない）として見た時に見えるチケットだけ。
--      取引先の人・ゲストは担当者になっていても本文の全部は読めない（tickets_read と同じ柵）ので、その人の PC には渡さない・書かせない
--   どの関数も security definer・search_path に pg_temp・public から外す。中に begin／commit を書かない。もう 1 度当てても壊れない

-- ① 検索語の取り口を待っている PC
create table if not exists app.embedding_workers (
  session_id uuid primary key,
  model_id text not null,
  seen_at timestamptz not null default now()
);
revoke all on app.embedding_workers from public;
revoke all on app.embedding_workers from kaname_app;

-- ② 検索語のベクトルの待ち
create table if not exists app.embedding_queries (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null,
  model_id text not null,
  query_text text not null check (char_length(query_text) between 1 and 500),
  -- 候補の並びは waiting が先（置いた時は waiting）
  state text not null default 'waiting' check (state in ('waiting', 'taken', 'done', 'failed')),
  taken_by uuid,
  embedding vector,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists embedding_queries_waiting_idx on app.embedding_queries (model_id, created_at) where state = 'waiting';
create index if not exists embedding_queries_member_idx on app.embedding_queries (member_id, created_at);
revoke all on app.embedding_queries from public;
revoke all on app.embedding_queries from kaname_app;

-- ③ 埋め込みの元の文：題名、本文が在れば改行して本文（本文は ticket_sections の鍵 body の text・K-1610 の言葉の検索と同じ元）
create or replace function app.embedding_ticket_text(p_ticket uuid) returns text
language sql stable security definer set search_path = public, app, pg_temp as $$
  select left(case when coalesce(b.body->>'text', '') = '' then t.title
                   else t.title || E'\n' || (b.body->>'text') end, 20000)
    from tickets t
    left join ticket_sections b on b.ticket_id = t.id and b.section_key = 'body' and b.deleted_at is null
   where t.id = p_ticket
$$;
revoke all on function app.embedding_ticket_text(uuid) from public;

-- その PC の行（外していない・消していない Bridge の行）。中だけで使う
create or replace function app.bridge_embedding_session(p_session uuid) returns sessions
language sql stable security definer set search_path = public, app, pg_temp as $$
  select s from sessions s
   where s.id = p_session and s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null
$$;
revoke all on function app.bridge_embedding_session(uuid) from public;

-- ④ 使用中のモデル。PC の行が無ければ null。使用中のモデルが無ければ { model: null }
create or replace function app.bridge_embedding_model(p_session uuid) returns jsonb
language plpgsql stable security definer set search_path = public, app, pg_temp as $$
declare s sessions%rowtype; v jsonb;
begin
  s := app.bridge_embedding_session(p_session);
  if s.id is null then return null; end if;
  select jsonb_build_object('key', m.key, 'dim', m.dim, 'artifact_url', m.artifact_url, 'sha256', m.sha256)
    into v from embedding_models m where m.state_id = 'active';
  return jsonb_build_object('model', v);
end $$;
revoke all on function app.bridge_embedding_model(uuid) from public;
grant execute on function app.bridge_embedding_model(uuid) to kaname_app;

-- ⑤ 埋め込みを作る元。その PC の人（同じアカウントの、抜けていない・止められていない・社内の人）が見えるチケットだけ（app.ticket_visible を、その人の文脈で引く）。
--   使用中でないモデルを名乗った PC には空の並び（モデルを取り直させる）。件数は 1〜20 に丸める。更新の新しい順
create or replace function app.bridge_embedding_targets(p_session uuid, p_model text, p_limit int) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  s sessions%rowtype;
  r record;
  v_limit int := least(greatest(coalesce(p_limit, 1), 1), 20);
  v_out jsonb := '[]'::jsonb;
  v_part jsonb;
  v_prev_tenant text := current_setting('app.tenant_id', true);
  v_prev_user text := current_setting('app.user_id', true);
  v_prev_role text := current_setting('app.role', true);
begin
  s := app.bridge_embedding_session(p_session);
  if s.id is null then return null; end if;
  if not exists (select 1 from embedding_models m where m.key = p_model and m.state_id = 'active') then
    return v_out;
  end if;
  for r in
    select m.id, m.tenant_id from members m
     where m.id in (select app.account_members(s.member_id)) and m.kind_id = 'human'
       and app.ticket_member_ok(m.tenant_id, m.id)
     order by (m.id = s.member_id) desc, m.id
  loop
    exit when jsonb_array_length(v_out) >= v_limit;
    perform set_config('app.tenant_id', r.tenant_id::text, true);
    perform set_config('app.user_id', r.id::text, true);
    perform set_config('app.role', 'member', true);
    -- 社内の人でない（取引先の人・ゲスト）は飛ばす：tickets_read と同じ柵（文脈は輪の後で戻す）
    continue when not app.member_ok();
    select coalesce(jsonb_agg(jsonb_build_object('ticket_id', x.id, 'content_hash', x.h, 'text', x.txt) order by x.updated_at desc, x.id), '[]'::jsonb)
      into v_part
      from (
        select t.id, t.updated_at, c.txt, encode(sha256(convert_to(c.txt, 'UTF8')), 'hex') as h
          from tickets t
          cross join lateral (select app.embedding_ticket_text(t.id) as txt) c
         where t.tenant_id = r.tenant_id and t.deleted_at is null and app.ticket_visible(t.id)
           and btrim(coalesce(c.txt, '')) <> ''
           and not exists (
             select 1 from search_embeddings e
              where e.model_id = p_model and e.target_type_id = 'tickets' and e.target_id = t.id
                and e.content_hash = encode(sha256(convert_to(c.txt, 'UTF8')), 'hex')
                -- 消した印の付いた行は「在る」に数えない（探す口は deleted_at is null の行だけで当てる。数えると作り直しに出ず、当たらないままになる）
                and e.deleted_at is null)
         order by t.updated_at desc, t.id
         limit v_limit - jsonb_array_length(v_out)
      ) x;
    v_out := v_out || v_part;
  end loop;
  perform set_config('app.tenant_id', coalesce(v_prev_tenant, ''), true);
  perform set_config('app.user_id', coalesce(v_prev_user, ''), true);
  perform set_config('app.role', coalesce(v_prev_role, ''), true);
  return v_out;
end $$;
revoke all on function app.bridge_embedding_targets(uuid, text, int) from public;
grant execute on function app.bridge_embedding_targets(uuid, text, int) to kaname_app;

-- ⑥ ベクトルを書く。答え：written（書いた）／stale（中身が変わっていたので書かない）／model（使用中でないモデル）／
--   null（PC の行が無い・そのチケットが無い・消した・その PC の人に見えない・その人が社内の人でない＝口は 404）。
--   ベクトルの並びが 1〜64 個でない・並びでないは 22023。次元がモデルと違えば K-1612 の引き金が 22023（何も書かない）
create or replace function app.bridge_embedding_write(p_session uuid, p_ticket uuid, p_model text, p_content_hash text, p_vectors jsonb)
returns text
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare
  s sessions%rowtype;
  t tickets%rowtype;
  v_member uuid;
  v_ok boolean;
  v_txt text;
  v_prev_tenant text := current_setting('app.tenant_id', true);
  v_prev_user text := current_setting('app.user_id', true);
  v_prev_role text := current_setting('app.role', true);
begin
  s := app.bridge_embedding_session(p_session);
  if s.id is null then return null; end if;
  if p_vectors is null or jsonb_typeof(p_vectors) <> 'array'
     or jsonb_array_length(p_vectors) not between 1 and 64 then
    raise exception 'ベクトルの並びは 1〜64 個' using errcode = '22023';
  end if;
  select * into t from tickets where id = p_ticket and deleted_at is null for share;
  if not found then return null; end if;
  select m.id into v_member from members m
   where m.tenant_id = t.tenant_id and m.kind_id = 'human'
     and m.id in (select app.account_members(s.member_id))
     and app.ticket_member_ok(m.tenant_id, m.id)
   order by (m.id = s.member_id) desc, m.id limit 1;
  if v_member is null then return null; end if;
  perform set_config('app.tenant_id', t.tenant_id::text, true);
  perform set_config('app.user_id', v_member::text, true);
  perform set_config('app.role', 'member', true);
  -- 社内の人として見える時だけ（取引先の人・ゲストの PC には書かせない・tickets_read と同じ柵）
  v_ok := app.member_ok() and app.ticket_visible(t.id);
  perform set_config('app.tenant_id', coalesce(v_prev_tenant, ''), true);
  perform set_config('app.user_id', coalesce(v_prev_user, ''), true);
  perform set_config('app.role', coalesce(v_prev_role, ''), true);
  if not v_ok then return null; end if;
  if not exists (select 1 from embedding_models m where m.key = p_model and m.state_id = 'active') then
    return 'model';
  end if;
  v_txt := app.embedding_ticket_text(t.id);
  if p_content_hash is distinct from encode(sha256(convert_to(coalesce(v_txt, ''), 'UTF8')), 'hex') then
    return 'stale';
  end if;
  delete from search_embeddings e
   where e.model_id = p_model and e.target_type_id = 'tickets' and e.target_id = t.id;
  insert into search_embeddings (tenant_id, scope_id, target_type_id, target_id, model_id, chunk_no, content_hash, embedding, created_by, updated_by)
  select t.tenant_id, t.scope_id, 'tickets', t.id, p_model, (v.ord - 1)::int, p_content_hash, (v.value::text)::vector, v_member, v_member
    from jsonb_array_elements(p_vectors) with ordinality as v(value, ord);
  return 'written';
end $$;
revoke all on function app.bridge_embedding_write(uuid, uuid, text, text, jsonb) from public;
grant execute on function app.bridge_embedding_write(uuid, uuid, text, text, jsonb) to kaname_app;

-- ⑦ PC が検索語を受け取る。待ち始めた事（名乗ったモデル・時刻）を残し、その人（同じアカウント）の待っている検索語を古い順に渡す。
--   渡すのは置いてから 10 秒の内の物だけ（探す口は 2 秒で言葉だけに倒れているので、古い問いにベクトルを作らせない）。件数は 1〜8 に丸める
create or replace function app.bridge_embedding_queries_take(p_session uuid, p_model text, p_limit int) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare s sessions%rowtype; v jsonb;
begin
  s := app.bridge_embedding_session(p_session);
  if s.id is null then return null; end if;
  insert into app.embedding_workers (session_id, model_id, seen_at) values (p_session, p_model, now())
  on conflict (session_id) do update set model_id = excluded.model_id, seen_at = excluded.seen_at;
  with picked as (
    select q.id from app.embedding_queries q
     where q.state = 'waiting' and q.model_id = p_model and q.created_at > now() - interval '10 seconds'
       and q.member_id in (select app.account_members(s.member_id))
     order by q.created_at, q.id
     limit least(greatest(coalesce(p_limit, 1), 1), 8)
     for update skip locked
  ), taken as (
    update app.embedding_queries q set state = 'taken', taken_by = p_session
      from picked where q.id = picked.id
    returning q.id, q.query_text, q.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'text', query_text) order by created_at, id), '[]'::jsonb)
    into v from taken;
  return v;
end $$;
revoke all on function app.bridge_embedding_queries_take(uuid, text, int) from public;
grant execute on function app.bridge_embedding_queries_take(uuid, text, int) to kaname_app;

-- ⑧ PC が検索語のベクトルを返す。その PC が受け取った、まだ答えていない問いだけ（ほかは false）。
--   null（作れなかった）・並びでない・次元がモデルと違う・数でない物は failed にする（探す口は言葉だけで答える）
create or replace function app.bridge_embedding_query_done(p_session uuid, p_query uuid, p_vector jsonb) returns boolean
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare s sessions%rowtype; q app.embedding_queries%rowtype; v_dim int; v_vec vector;
begin
  s := app.bridge_embedding_session(p_session);
  if s.id is null then return false; end if;
  select * into q from app.embedding_queries
   where id = p_query and taken_by = p_session and state = 'taken' for update;
  if not found then return false; end if;
  select m.dim into v_dim from embedding_models m where m.key = q.model_id;
  if p_vector is not null and jsonb_typeof(p_vector) = 'array' and jsonb_array_length(p_vector) = v_dim then
    begin
      v_vec := (p_vector::text)::vector;
    exception when others then
      v_vec := null;
    end;
  end if;
  update app.embedding_queries
     set state = case when v_vec is null then 'failed' else 'done' end, embedding = v_vec, done_at = now()
   where id = p_query;
  return true;
end $$;
revoke all on function app.bridge_embedding_query_done(uuid, uuid, jsonb) from public;
grant execute on function app.bridge_embedding_query_done(uuid, uuid, jsonb) to kaname_app;

-- ⑨ 探す口が検索語を置く（呼んだ人＝app.user_id()）。置けたら id、置かなければ null（探す口は言葉だけで答える）。
--   置かない時：呼んだ人が居ない・空の検索語・使用中のモデルが無い・本人の PC（同じアカウントの、外していない PC）が
--   使用中のモデルで 45 秒の内に取り口を待っていない・その人の問いが 1 分に 60 個を超えた。
--   1 分を過ぎた行はここで片づける（受け取られなかった検索語を残さない）
create or replace function app.embedding_query_ask(p_text text) returns uuid
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_member uuid := app.user_id(); v_model text; v_text text := left(btrim(coalesce(p_text, '')), 500); v_id uuid;
begin
  delete from app.embedding_queries where created_at < now() - interval '1 minute';
  if v_member is null or v_text = '' then return null; end if;
  select m.key into v_model from embedding_models m where m.state_id = 'active';
  if v_model is null then return null; end if;
  if not exists (
    select 1 from app.embedding_workers w
      join sessions s on s.id = w.session_id
     where w.model_id = v_model and w.seen_at > now() - interval '45 seconds'
       and s.kind_id = 'bridge' and s.revoked_at is null and s.deleted_at is null
       and s.member_id in (select app.account_members(v_member))
  ) then
    return null;
  end if;
  if (select count(*) from app.embedding_queries q where q.member_id = v_member) >= 60 then return null; end if;
  insert into app.embedding_queries (member_id, model_id, query_text) values (v_member, v_model, v_text)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function app.embedding_query_ask(text) from public;
grant execute on function app.embedding_query_ask(text) to kaname_app;

-- ⑩ 探す口が答えを受け取る（聞いた本人だけ）。まだなら { state: waiting }。答えが来ていれば { state: done|failed, model, embedding }
--   を返して行を消す（1 回だけ受け取れる）。無い・ほかの人の問いは null。embedding は pgvector の字の形（'[…]'）。
--   まだの間は行に鍵を掛けずに読む：探す側は短い間（0.1 秒）ごとにここを呼ぶ。読むたびに鍵（for update）を掛けると、その一瞬に来た PC の
--   取り口（⑦ の for update skip locked）がこの問いを「ほかの PC が取っている」と見て飛ばし、問いが PC に届くのが次の回まで遅れる
--   （待ち受けない呼び方では受け取れない）。答えが来た行（done・failed）はもう変わらないので、消せた 1 人だけに返す
create or replace function app.embedding_query_result(p_query uuid) returns jsonb
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare q app.embedding_queries%rowtype;
begin
  select * into q from app.embedding_queries where id = p_query and member_id = app.user_id();
  if not found then return null; end if;
  if q.state in ('waiting', 'taken') then
    return jsonb_build_object('state', 'waiting', 'model', q.model_id, 'embedding', null);
  end if;
  delete from app.embedding_queries where id = p_query and member_id = app.user_id() and state in ('done', 'failed');
  if not found then return null; end if;
  return jsonb_build_object('state', q.state, 'model', q.model_id, 'embedding', q.embedding::text);
end $$;
revoke all on function app.embedding_query_result(uuid) from public;
grant execute on function app.embedding_query_result(uuid) to kaname_app;

-- ⑪ 古い中身のベクトルを残さない。題名・本文（ticket_sections の鍵 body）が変わった時に、今の中身の指紋と違うベクトルの行を消す。
--   ベクトルの行が 1 つも無いチケットでは指紋を計算しない（本文を保存するたびの重さを足さない）。
--   消した後は ⑤ の渡す元に載る（今の中身のベクトルが無い）ので、PC がつながった時に作り直す
create or replace function app.search_embedding_drop_stale(p_ticket uuid) returns void
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_tenant uuid; v_hash text;
begin
  select t.tenant_id into v_tenant from tickets t where t.id = p_ticket;
  -- 会社を付けて引く（索引 search_embeddings_target_idx の頭は tenant_id）
  if v_tenant is null or not exists (
    select 1 from search_embeddings e
     where e.tenant_id = v_tenant and e.target_type_id = 'tickets' and e.target_id = p_ticket
  ) then
    return;
  end if;
  v_hash := encode(sha256(convert_to(coalesce(app.embedding_ticket_text(p_ticket), ''), 'UTF8')), 'hex');
  delete from search_embeddings e
   where e.tenant_id = v_tenant and e.target_type_id = 'tickets' and e.target_id = p_ticket
     and e.content_hash is distinct from v_hash;
end $$;
revoke all on function app.search_embedding_drop_stale(uuid) from public;

create or replace function app.search_embedding_ticket_changed() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.title is distinct from old.title then
    perform app.search_embedding_drop_stale(new.id);
  end if;
  return null;
end $$;
revoke all on function app.search_embedding_ticket_changed() from public;
drop trigger if exists tickets_search_embedding_stale on tickets;
create trigger tickets_search_embedding_stale after update of title on tickets
  for each row execute function app.search_embedding_ticket_changed();

create or replace function app.search_embedding_section_changed() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if tg_op <> 'INSERT' and old.section_key = 'body' then
    perform app.search_embedding_drop_stale(old.ticket_id);
  end if;
  if tg_op <> 'DELETE' and new.section_key = 'body'
     and (tg_op = 'INSERT' or new.ticket_id is distinct from old.ticket_id or old.section_key <> 'body') then
    perform app.search_embedding_drop_stale(new.ticket_id);
  end if;
  return null;
end $$;
revoke all on function app.search_embedding_section_changed() from public;
drop trigger if exists ticket_sections_search_embedding_stale on ticket_sections;
create trigger ticket_sections_search_embedding_stale
  after insert or delete or update of body, deleted_at, section_key, ticket_id on ticket_sections
  for each row execute function app.search_embedding_section_changed();

-- ⑫ 退役したモデルのベクトルを残さない（D-098.5 の ③：切り替えたら古いモデルを退役にして古いベクトルを消す）。
--   モデルの行が retired になった時（app.embedding_model_activate の切り替え・building のまま退役のどちらも）に、そのモデルの行を全部消す。
--   退役からは戻せない（K-1612 の ②）ので、消した行が要る場面は無い。探す口は使用中のモデルの行だけを読む（消す前から当たらない）。
--   表はアプリの役から書けない（K-1612 の ④）ので、security definer で消す。同じ取引の中で動く（切り替えが戻れば消した行も戻る）
create or replace function app.search_embedding_model_retired() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.state_id = 'retired' and old.state_id is distinct from 'retired' then
    delete from search_embeddings e where e.model_id = new.key;
  end if;
  return null;
end $$;
revoke all on function app.search_embedding_model_retired() from public;
drop trigger if exists embedding_models_search_embedding_retired on embedding_models;
create trigger embedding_models_search_embedding_retired after update of state_id on embedding_models
  for each row execute function app.search_embedding_model_retired();
