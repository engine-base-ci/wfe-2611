-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table embedding_models enable row level security;
alter table embedding_models force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'embedding_models' and policyname <> all (array['embedding_models_all_read', 'embedding_models_ops_write_delete', 'embedding_models_ops_write_insert', 'embedding_models_ops_write_update']::name[]) loop execute format('drop policy %I on embedding_models', r.policyname); end loop; end $$;
drop policy if exists embedding_models_all_read on embedding_models;
create policy embedding_models_all_read on embedding_models for select using (coalesce(current_setting('app.user_id', true), '') <> '' AND (true));
drop policy if exists embedding_models_ops_write_insert on embedding_models;
create policy embedding_models_ops_write_insert on embedding_models for insert with check (current_setting('app.role', true) = 'ops');
drop policy if exists embedding_models_ops_write_update on embedding_models;
create policy embedding_models_ops_write_update on embedding_models for update using (current_setting('app.role', true) = 'ops') with check (current_setting('app.role', true) = 'ops');
drop policy if exists embedding_models_ops_write_delete on embedding_models;
create policy embedding_models_ops_write_delete on embedding_models for delete using (current_setting('app.role', true) = 'ops');

alter table search_embeddings enable row level security;
alter table search_embeddings force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'search_embeddings' and policyname <> all (array['search_embeddings_ops_read_with_grant', 'search_embeddings_source_read']::name[]) loop execute format('drop policy %I on search_embeddings', r.policyname); end loop; end $$;
drop policy if exists search_embeddings_source_read on search_embeddings;
create policy search_embeddings_source_read on search_embeddings for select using (app.member_ok() AND (tenant_id = app.tenant_id() AND target_type_id = 'tickets' AND app.ticket_visible(target_id)));
drop policy if exists search_embeddings_ops_read_with_grant on search_embeddings;
create policy search_embeddings_ops_read_with_grant on search_embeddings for select using (app.ops_grant_ok(search_embeddings.tenant_id));
