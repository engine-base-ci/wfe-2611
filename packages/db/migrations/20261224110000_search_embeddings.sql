-- 20261224110000 ベクトルの検索の土台（v1.0.7 K-1612・D-193.2・D-193.3・D-098.3〜D-098.6・関門 C2）
--   ① 表 embedding_models（運営のマスタ・ER 図 E-031）：ベクトルを作るモデル。使用中（active）は 1 つだけ。
--      モデルを足す＝migration で行と、そのモデルの索引（⑤ の形）を一緒に足す（次元はモデルごと・D-098.4）
--   ② 状態の守り：building → active → retired の向きだけ。key・dim は後から変えない（dim は索引の式と結び付く）
--   ③ 切り替え app.embedding_model_activate(key)：今の active を retired にし、building の 1 つを active にする（1 つの取引・D-098.5）。
--      呼んだ人の権限で動く（行の守りが運営だけに書かせる）。building でない・無い key は false。書けない人は誤り 42501（何も変わらない）
--   ④ 表 search_embeddings（ER 図 E-032・<scoped>）：元の行（今はチケット）の本文の切れ端ごとのベクトル。列は次元なしの vector。
--      見えるかは元の行で決まる（policies の search_embeddings_source_read・D-098.3）。アプリの役は読むだけ。
--      書く道は DB の関数（security definer・K-1613 の Bridge の口が足す）だけ
--   ⑤ モデルごとの式の HNSW 部分索引（(embedding::vector(dim)) ・ where model_id = …）。問い合わせも同じ式と model_id を書く
--   ⑥ 次元の守り：行のベクトルの次元がモデルの dim と違えば断る（次元の違うモデルのベクトルが混ざらない）
--   ⑦ チケットのグループを移したら、そのチケットのベクトルの行の scope_id も同じにする
--   ⑧ 最初の行：ruri-v3-310m・768 次元・int8（D-098.1・key に量子化を入れて別のモデルとして扱う）。
--      artifact_url は配布元の中のファイルの名前だけ（頭は設定）。名前と sha256 は配布物を置くチケット K-1613 が入れる（それまで null＝まだ配れない）
--   もう 1 度当てても壊れない（if not exists・create or replace・drop trigger if exists・on conflict）。begin／commit は書かない。

-- 前提の確かめ（K-1612 の読み直し）：pgvector が public に入っていて、HNSW の在る版（0.5.0 以上）であること。
--   拡張は 0001_foundation が入れる。下の関数と探す口の問い合わせは search_path = public, app で vector の型・演算子（<=>）・vector_dims を引くので、
--   別のスキーマ（例：extensions）に入っている DB では、当てた後に動かす時に初めて落ちる。ここで止めて、当てる前に分かるようにする
do $$
declare v_version text; v_schema text;
begin
  select e.extversion, n.nspname into v_version, v_schema
    from pg_extension e join pg_namespace n on n.oid = e.extnamespace
   where e.extname = 'vector';
  if v_version is null then
    raise exception 'pgvector（拡張 vector）が入っていない' using errcode = '0A000';
  end if;
  if v_schema <> 'public' then
    raise exception 'pgvector が public でなく % に入っている（関数と問い合わせが型と演算子を引けない）', v_schema using errcode = '0A000';
  end if;
  if (regexp_split_to_array(substring(v_version from '^[0-9]+(?:\.[0-9]+)*'), '\.'))::int[] < array[0, 5, 0] then
    raise exception 'pgvector の版 % は HNSW の索引が無い（0.5.0 以上が要る）', v_version using errcode = '0A000';
  end if;
end $$;

-- ① モデルのマスタ
create table if not exists embedding_models (
  key text primary key check (key ~ '^[a-z0-9][a-z0-9._-]{0,62}$'),
  label text not null check (length(btrim(label)) between 1 and 80),
  dim int not null check (dim between 1 and 2000),
  -- 候補の並びは building が先（足すときは building で足す・D-098.5）
  state_id text not null default 'building' check (state_id in ('building', 'active', 'retired')),
  artifact_url text check (artifact_url is null or artifact_url ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$'),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists embedding_models_one_active_uq on embedding_models ((true)) where state_id = 'active';

drop trigger if exists embedding_models_updated_at on embedding_models;
create trigger embedding_models_updated_at before update on embedding_models
  for each row execute function app.set_updated_at();

-- ② 状態の向きと、変えない列
create or replace function app.embedding_model_guard() returns trigger
language plpgsql set search_path = public, app, pg_temp as $$
begin
  if new.key is distinct from old.key or new.dim is distinct from old.dim then
    raise exception 'モデルの key と dim は変えられない（別の key で足す）' using errcode = '22023';
  end if;
  if new.state_id is distinct from old.state_id
     and not ((old.state_id = 'building' and new.state_id in ('active', 'retired'))
           or (old.state_id = 'active' and new.state_id = 'retired')) then
    raise exception 'モデルの状態は building → active → retired の向きだけ（% → % は不可）', old.state_id, new.state_id
      using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function app.embedding_model_guard() from public;
drop trigger if exists embedding_models_guard on embedding_models;
create trigger embedding_models_guard before update on embedding_models
  for each row execute function app.embedding_model_guard();

-- ③ 切り替え（呼んだ人の権限で動く）。building でない・無い key は false。書けない人は誤り 42501（どちらも何も変えない）
create or replace function app.embedding_model_activate(p_key text) returns boolean
language plpgsql set search_path = public, app, pg_temp as $$
declare v_n int;
begin
  if not exists (select 1 from embedding_models m where m.key = p_key and m.state_id = 'building') then
    return false;
  end if;
  update embedding_models set state_id = 'retired' where state_id = 'active';
  update embedding_models set state_id = 'active' where key = p_key and state_id = 'building';
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception 'モデルを切り替えられない（書く権限が無い）' using errcode = '42501';
  end if;
  return true;
end
$$;
revoke all on function app.embedding_model_activate(text) from public;
grant execute on function app.embedding_model_activate(text) to kaname_app;

-- ④ ベクトルの行
create table if not exists search_embeddings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id),
  scope_id uuid not null references scopes(id),
  -- 候補の並びは tickets が先（今、書く口が作るのはチケットだけ・D-193.3）
  target_type_id text not null check (target_type_id in ('tickets', 'memories', 'ledger_records', 'audit_events')),
  target_id uuid not null,
  model_id text not null references embedding_models(key),
  chunk_no int not null check (chunk_no >= 0),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  embedding vector not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  deleted_at timestamptz,
  unique (model_id, target_type_id, target_id, chunk_no)
);
create index if not exists search_embeddings_tenant_idx on search_embeddings (tenant_id);
create index if not exists search_embeddings_scope_idx on search_embeddings (tenant_id, scope_id);
create index if not exists search_embeddings_target_idx on search_embeddings (tenant_id, target_type_id, target_id);

drop trigger if exists search_embeddings_updated_at on search_embeddings;
create trigger search_embeddings_updated_at before update on search_embeddings
  for each row execute function app.set_updated_at();

-- アプリの役は読むだけ（既定の権限〔0002 の alter default privileges〕で付いた書く権限を外す）。書く道は DB の関数だけ
grant select on search_embeddings to kaname_app;
revoke insert, update, delete, truncate on search_embeddings from kaname_app;

-- ⑥ 次元の守り（行の守りの外でモデルの行を引く）
create or replace function app.search_embedding_dim_guard() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
declare v_dim int;
begin
  select m.dim into v_dim from embedding_models m where m.key = new.model_id;
  if v_dim is null then
    raise exception 'モデルが無い' using errcode = '23503';
  end if;
  if vector_dims(new.embedding) <> v_dim then
    raise exception 'ベクトルの次元がモデルと違う（モデル % は % 次元・来たのは % 次元）', new.model_id, v_dim, vector_dims(new.embedding)
      using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function app.search_embedding_dim_guard() from public;
drop trigger if exists search_embeddings_dim_guard on search_embeddings;
create trigger search_embeddings_dim_guard before insert or update of embedding, model_id on search_embeddings
  for each row execute function app.search_embedding_dim_guard();

-- ⑦ チケットのグループを移したら、ベクトルの行の scope_id もそろえる
create or replace function app.search_embedding_follow_ticket_scope() returns trigger
language plpgsql security definer set search_path = public, app, pg_temp as $$
begin
  if new.scope_id is distinct from old.scope_id then
    update search_embeddings e set scope_id = new.scope_id
     where e.tenant_id = new.tenant_id and e.target_type_id = 'tickets' and e.target_id = new.id;
  end if;
  return null;
end
$$;
revoke all on function app.search_embedding_follow_ticket_scope() from public;
drop trigger if exists tickets_search_embedding_scope on tickets;
create trigger tickets_search_embedding_scope after update of scope_id on tickets
  for each row execute function app.search_embedding_follow_ticket_scope();

-- ⑧ 最初の行（使用中）。権限の種類には足さない（人の権限で書く表ではない）
insert into embedding_models (key, label, dim, state_id)
values ('ruri-v3-310m-int8', 'Ruri v3 310m（int8）', 768, 'active')
on conflict (key) do nothing;

-- ⑤ モデルごとの式の HNSW 部分索引（コサイン）
create index if not exists search_embeddings_ruri_v3_310m_int8_hnsw
  on search_embeddings using hnsw ((embedding::vector(768)) vector_cosine_ops)
  where model_id = 'ruri-v3-310m-int8';
