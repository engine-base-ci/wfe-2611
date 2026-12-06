-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table ticket_milestones enable row level security;
alter table ticket_milestones force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'ticket_milestones' and policyname <> all (array['ticket_milestones_ops_read_with_grant', 'ticket_milestones_permission_write_delete', 'ticket_milestones_permission_write_insert', 'ticket_milestones_permission_write_update', 'ticket_milestones_tenant_read']::name[]) loop execute format('drop policy %I on ticket_milestones', r.policyname); end loop; end $$;
drop policy if exists ticket_milestones_tenant_read on ticket_milestones;
create policy ticket_milestones_tenant_read on ticket_milestones for select using (app.member_ok() AND (tenant_id = app.tenant_id()));
drop policy if exists ticket_milestones_permission_write_insert on ticket_milestones;
create policy ticket_milestones_permission_write_insert on ticket_milestones for insert with check (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'ticket_milestones', NULL, 'edit')));
drop policy if exists ticket_milestones_permission_write_update on ticket_milestones;
create policy ticket_milestones_permission_write_update on ticket_milestones for update using (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'ticket_milestones', NULL, 'edit'))) with check (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'ticket_milestones', NULL, 'edit')));
drop policy if exists ticket_milestones_permission_write_delete on ticket_milestones;
create policy ticket_milestones_permission_write_delete on ticket_milestones for delete using (app.member_ok() AND (tenant_id = app.tenant_id() AND has_permission(app.user_id(), 'ticket_milestones', NULL, 'edit')));
drop policy if exists ticket_milestones_ops_read_with_grant on ticket_milestones;
create policy ticket_milestones_ops_read_with_grant on ticket_milestones for select using (app.ops_grant_ok(ticket_milestones.tenant_id));
