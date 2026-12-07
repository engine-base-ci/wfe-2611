-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table ticket_priorities enable row level security;
alter table ticket_priorities force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'ticket_priorities' and policyname <> all (array['ticket_priorities_ops_read_with_grant', 'ticket_priorities_permission_write_delete', 'ticket_priorities_permission_write_insert', 'ticket_priorities_permission_write_update', 'ticket_priorities_tenant_read']::name[]) loop execute format('drop policy %I on ticket_priorities', r.policyname); end loop; end $$;
drop policy if exists ticket_priorities_tenant_read on ticket_priorities;
create policy ticket_priorities_tenant_read on ticket_priorities for select using (app.member_ok() AND (tenant_id = app.tenant_id()));
drop policy if exists ticket_priorities_permission_write_insert on ticket_priorities;
create policy ticket_priorities_permission_write_insert on ticket_priorities for insert with check (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'ticket_priorities', NULL, 'edit')));
drop policy if exists ticket_priorities_permission_write_update on ticket_priorities;
create policy ticket_priorities_permission_write_update on ticket_priorities for update using (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'ticket_priorities', NULL, 'edit'))) with check (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'ticket_priorities', NULL, 'edit')));
drop policy if exists ticket_priorities_permission_write_delete on ticket_priorities;
create policy ticket_priorities_permission_write_delete on ticket_priorities for delete using (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'ticket_priorities', NULL, 'edit')));
drop policy if exists ticket_priorities_ops_read_with_grant on ticket_priorities;
create policy ticket_priorities_ops_read_with_grant on ticket_priorities for select using (app.ops_grant_ok(ticket_priorities.tenant_id));
