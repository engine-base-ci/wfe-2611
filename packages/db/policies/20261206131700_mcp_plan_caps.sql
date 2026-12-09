-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

alter table ops_mcp_plan_caps enable row level security;
alter table ops_mcp_plan_caps force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'ops_mcp_plan_caps' and policyname <> all (array['ops_mcp_plan_caps_ops_all']::name[]) loop execute format('drop policy %I on ops_mcp_plan_caps', r.policyname); end loop; end $$;
drop policy if exists ops_mcp_plan_caps_ops_all on ops_mcp_plan_caps;
create policy ops_mcp_plan_caps_ops_all on ops_mcp_plan_caps for all using (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops') with check (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops');

alter table mcp_group_uses enable row level security;
alter table mcp_group_uses force row level security;
do $$ declare r record; begin for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'mcp_group_uses' and policyname <> all (array['mcp_group_uses_ops_all']::name[]) loop execute format('drop policy %I on mcp_group_uses', r.policyname); end loop; end $$;
drop policy if exists mcp_group_uses_ops_all on mcp_group_uses;
create policy mcp_group_uses_ops_all on mcp_group_uses for all using (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops') with check (tenant_id = app.ops_tenant_id() AND current_setting('app.role', true) = 'ops');
