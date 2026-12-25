-- RLS（機械生成：scripts/ci/gen_rls.py ← 07_functional/entities.json の access_control_policies。手で直さない）

drop policy if exists tenants_tenant_read on tenants;
create policy tenants_tenant_read on tenants for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists scopes_tenant_read on scopes;
create policy scopes_tenant_read on scopes for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists members_tenant_read on members;
create policy members_tenant_read on members for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists clones_tenant_read on clones;
create policy clones_tenant_read on clones for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists ai_employees_tenant_read on ai_employees;
create policy ai_employees_tenant_read on ai_employees for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists units_tenant_read on units;
create policy units_tenant_read on units for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists goals_tenant_read on goals;
create policy goals_tenant_read on goals for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists goal_allocations_tenant_read on goal_allocations;
create policy goal_allocations_tenant_read on goal_allocations for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists goal_contributions_tenant_read on goal_contributions;
create policy goal_contributions_tenant_read on goal_contributions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists goal_versions_tenant_read on goal_versions;
create policy goal_versions_tenant_read on goal_versions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists hypotheses_tenant_read on hypotheses;
create policy hypotheses_tenant_read on hypotheses for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists measures_tenant_read on measures;
create policy measures_tenant_read on measures for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists validations_tenant_read on validations;
create policy validations_tenant_read on validations for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists ledger_definitions_tenant_read on ledger_definitions;
create policy ledger_definitions_tenant_read on ledger_definitions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists ledger_fields_tenant_read on ledger_fields;
create policy ledger_fields_tenant_read on ledger_fields for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists ledger_stages_tenant_read on ledger_stages;
create policy ledger_stages_tenant_read on ledger_stages for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists ledger_views_tenant_read on ledger_views;
create policy ledger_views_tenant_read on ledger_views for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists ledger_records_tenant_read on ledger_records;
create policy ledger_records_tenant_read on ledger_records for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists duties_tenant_read on duties;
create policy duties_tenant_read on duties for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists duty_versions_tenant_read on duty_versions;
create policy duty_versions_tenant_read on duty_versions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists learned_procedures_tenant_read on learned_procedures;
create policy learned_procedures_tenant_read on learned_procedures for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists procedure_steps_tenant_read on procedure_steps;
create policy procedure_steps_tenant_read on procedure_steps for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists memories_self_read on memories;
create policy memories_self_read on memories for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND owner_member_id = app.user_id()));

drop policy if exists memory_digests_self_read on memory_digests;
create policy memory_digests_self_read on memory_digests for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));

drop policy if exists memory_proposals_tenant_read on memory_proposals;
create policy memory_proposals_tenant_read on memory_proposals for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists search_embeddings_source_read on search_embeddings;
create policy search_embeddings_source_read on search_embeddings for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND target_type_id = 'tickets' AND app.ticket_visible(target_id)));

drop policy if exists tasks_tenant_read on tasks;
create policy tasks_tenant_read on tasks for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists task_handovers_tenant_read on task_handovers;
create policy task_handovers_tenant_read on task_handovers for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists daily_plans_tenant_read on daily_plans;
create policy daily_plans_tenant_read on daily_plans for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists triggers_tenant_read on triggers;
create policy triggers_tenant_read on triggers for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists policies_tenant_read on policies;
create policy policies_tenant_read on policies for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists approvals_read on approvals;
create policy approvals_read on approvals for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (scope_id = ANY((select visible_scopes(app.user_id()))::uuid[]) OR approver_member_id = app.user_id() OR requested_by = app.user_id() OR (ticket_id IS NOT NULL AND (app.ticket_visible(ticket_id) OR app.ticket_assignee_is_me(ticket_id))))));

drop policy if exists action_runs_tenant_read on action_runs;
create policy action_runs_tenant_read on action_runs for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists service_registry_tenant_read on service_registry;
create policy service_registry_tenant_read on service_registry for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists credentials_read on credentials;
create policy credentials_read on credentials for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (layer = 'workspace' OR owner_member_id = app.user_id())));

drop policy if exists conversations_self_read on conversations;
create policy conversations_self_read on conversations for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (owner_member_id = app.user_id() OR app.user_id() = ANY(participant_member_ids))));

drop policy if exists bridge_jobs_self_read on bridge_jobs;
create policy bridge_jobs_self_read on bridge_jobs for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));

drop policy if exists bridge_job_events_self_read on bridge_job_events;
create policy bridge_job_events_self_read on bridge_job_events for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));

drop policy if exists permission_rules_self_read on permission_rules;
create policy permission_rules_self_read on permission_rules for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));

drop policy if exists agent_usage_snapshots_self_read on agent_usage_snapshots;
create policy agent_usage_snapshots_self_read on agent_usage_snapshots for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));

drop policy if exists messages_conversation_read on messages;
create policy messages_conversation_read on messages for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.conversation_visible(conversation_id) AND visibility <> 'ops_only'));

drop policy if exists artifacts_tenant_read on artifacts;
create policy artifacts_tenant_read on artifacts for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists artifact_versions_tenant_read on artifact_versions;
create policy artifact_versions_tenant_read on artifact_versions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists audit_events_tenant_read on audit_events;
create policy audit_events_tenant_read on audit_events for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists layers_tenant_read on layers;
create policy layers_tenant_read on layers for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists permissions_tenant_read on permissions;
create policy permissions_tenant_read on permissions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists account_events_tenant_read on account_events;
create policy account_events_tenant_read on account_events for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists account_event_items_tenant_read on account_event_items;
create policy account_event_items_tenant_read on account_event_items for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists sessions_tenant_read on sessions;
create policy sessions_tenant_read on sessions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists support_access_grants_tenant_view on support_access_grants;
create policy support_access_grants_tenant_view on support_access_grants for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (select has_permission(app.user_id(), 'support_access_grants', NULL, 'view'))));

drop policy if exists retention_holds_tenant_read on retention_holds;
create policy retention_holds_tenant_read on retention_holds for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists erasure_certificates_tenant_read on erasure_certificates;
create policy erasure_certificates_tenant_read on erasure_certificates for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists tenant_distributions_tenant_read on tenant_distributions;
create policy tenant_distributions_tenant_read on tenant_distributions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists service_requests_tenant_read on service_requests;
create policy service_requests_tenant_read on service_requests for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists review_requests_tenant_read on review_requests;
create policy review_requests_tenant_read on review_requests for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists security_events_tenant_read on security_events;
create policy security_events_tenant_read on security_events for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists inquiries_self_read on inquiries;
create policy inquiries_self_read on inquiries for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND opened_by_member_id = app.user_id()));

drop policy if exists notice_deliveries_tenant_read on notice_deliveries;
create policy notice_deliveries_tenant_read on notice_deliveries for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists notification_preferences_tenant_read on notification_preferences;
create policy notification_preferences_tenant_read on notification_preferences for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists notifications_self_read on notifications;
create policy notifications_self_read on notifications for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));

drop policy if exists subscriptions_tenant_read on subscriptions;
create policy subscriptions_tenant_read on subscriptions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists plan_change_requests_tenant_read on plan_change_requests;
create policy plan_change_requests_tenant_read on plan_change_requests for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists usage_meters_tenant_read on usage_meters;
create policy usage_meters_tenant_read on usage_meters for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists invoices_tenant_read on invoices;
create policy invoices_tenant_read on invoices for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists payments_tenant_read on payments;
create policy payments_tenant_read on payments for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists error_events_tenant_read on error_events;
create policy error_events_tenant_read on error_events for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists imports_tenant_read on imports;
create policy imports_tenant_read on imports for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists integrations_tenant_read on integrations;
create policy integrations_tenant_read on integrations for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists invitations_tenant_read on invitations;
create policy invitations_tenant_read on invitations for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists export_jobs_tenant_read on export_jobs;
create policy export_jobs_tenant_read on export_jobs for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists attachments_tenant_read on attachments;
create policy attachments_tenant_read on attachments for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])));

drop policy if exists skill_attachments_tenant_read on skill_attachments;
create policy skill_attachments_tenant_read on skill_attachments for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists payment_methods_tenant_read on payment_methods;
create policy payment_methods_tenant_read on payment_methods for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists billing_events_tenant_read on billing_events;
create policy billing_events_tenant_read on billing_events for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists llm_routes_tenant_read on llm_routes;
create policy llm_routes_tenant_read on llm_routes for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists push_devices_tenant_read on push_devices;
create policy push_devices_tenant_read on push_devices for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists tickets_read on tickets;
create policy tickets_read on tickets for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND deleted_at IS NULL AND app.ticket_draft_ok(draft_import_id, app.user_id()) AND (scope_id = ANY((select visible_scopes(app.user_id()))::uuid[]) OR assignee_member_id = app.user_id() OR app.ticket_involved(id, app.user_id()))));
drop policy if exists tickets_client_read on tickets;
create policy tickets_client_read on tickets for select using ((select app.client_ok()) AND (tenant_id = app.tenant_id() AND client_id = (select app.my_client()) AND deleted_at IS NULL AND draft_import_id IS NULL AND client_share <> '{}'::jsonb));
drop policy if exists tickets_guest_read on tickets;
create policy tickets_guest_read on tickets for select using ((select app.client_ok()) AND (tenant_id = app.tenant_id() AND app.guest_sees_ticket(id)));

drop policy if exists ticket_sections_ticket_read on ticket_sections;
create policy ticket_sections_ticket_read on ticket_sections for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(ticket_id)));

drop policy if exists ticket_section_versions_ticket_read on ticket_section_versions;
create policy ticket_section_versions_ticket_read on ticket_section_versions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(ticket_id)));

drop policy if exists ticket_kinds_tenant_read on ticket_kinds;
create policy ticket_kinds_tenant_read on ticket_kinds for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists kind_sections_tenant_read on kind_sections;
create policy kind_sections_tenant_read on kind_sections for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists ticket_stages_tenant_read on ticket_stages;
create policy ticket_stages_tenant_read on ticket_stages for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists ticket_priorities_tenant_read on ticket_priorities;
create policy ticket_priorities_tenant_read on ticket_priorities for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists ticket_milestones_tenant_read on ticket_milestones;
create policy ticket_milestones_tenant_read on ticket_milestones for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists class_axes_tenant_read on class_axes;
create policy class_axes_tenant_read on class_axes for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists class_values_tenant_read on class_values;
create policy class_values_tenant_read on class_values for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists ticket_class_values_ticket_read on ticket_class_values;
create policy ticket_class_values_ticket_read on ticket_class_values for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(ticket_id)));

drop policy if exists custom_fields_tenant_read on custom_fields;
create policy custom_fields_tenant_read on custom_fields for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists custom_field_kinds_tenant_read on custom_field_kinds;
create policy custom_field_kinds_tenant_read on custom_field_kinds for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists ticket_field_values_ticket_read on ticket_field_values;
create policy ticket_field_values_ticket_read on ticket_field_values for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(ticket_id)));

drop policy if exists handover_rules_tenant_read on handover_rules;
create policy handover_rules_tenant_read on handover_rules for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id()));

drop policy if exists test_specs_ticket_read on test_specs;
create policy test_specs_ticket_read on test_specs for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(ticket_id)));

drop policy if exists checks_ticket_read on checks;
create policy checks_ticket_read on checks for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(ticket_id)));

drop policy if exists ticket_decisions_ticket_read on ticket_decisions;
create policy ticket_decisions_ticket_read on ticket_decisions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(ticket_id)));

drop policy if exists ticket_messages_ticket_read on ticket_messages;
create policy ticket_messages_ticket_read on ticket_messages for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(ticket_id)));

drop policy if exists reference_logs_ticket_read on reference_logs;
create policy reference_logs_ticket_read on reference_logs for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(ticket_id)));

drop policy if exists knowledge_pages_read on knowledge_pages;
create policy knowledge_pages_read on knowledge_pages for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND deleted_at IS NULL AND (CASE WHEN state = 'draft' THEN owner_member_id = app.user_id() ELSE (app.kn_shelf_readable(scope_id, is_personal, owner_member_id) OR app.kn_shared_visible(id)) END)));

drop policy if exists knowledge_page_versions_read on knowledge_page_versions;
create policy knowledge_page_versions_read on knowledge_page_versions for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND ((kind = 'published' AND app.kpage_visible(page_id)) OR (kind = 'draft' AND author_member_id = app.user_id()))));

drop policy if exists knowledge_links_read on knowledge_links;
create policy knowledge_links_read on knowledge_links for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.kpage_visible(from_page_id)));

drop policy if exists knowledge_folders_read on knowledge_folders;
create policy knowledge_folders_read on knowledge_folders for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (app.kn_shelf_readable(scope_id, is_personal, owner_member_id) OR app.kn_shared_folder_visible(id))));

drop policy if exists clients_read on clients;
create policy clients_read on clients for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (visibility = 'all' OR owner_member_id = app.user_id() OR app.client_in_my_groups(id) OR (select has_permission(app.user_id(), 'clients', NULL, 'edit')))));
drop policy if exists clients_own_read on clients;
create policy clients_own_read on clients for select using ((select app.client_ok()) AND (tenant_id = app.tenant_id() AND id = (select app.my_client())));

drop policy if exists client_groups_read on client_groups;
create policy client_groups_read on client_groups for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.client_visible(client_id)));

drop policy if exists client_contacts_read on client_contacts;
create policy client_contacts_read on client_contacts for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.client_visible(client_id)));
drop policy if exists client_contacts_same_client_read on client_contacts;
create policy client_contacts_same_client_read on client_contacts for select using ((select app.client_ok()) AND (tenant_id = app.tenant_id() AND client_id = (select app.my_client())));

drop policy if exists client_requests_read on client_requests;
create policy client_requests_read on client_requests for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.client_visible(client_id)));
drop policy if exists client_requests_same_client_read on client_requests;
create policy client_requests_same_client_read on client_requests for select using ((select app.client_ok()) AND (tenant_id = app.tenant_id() AND client_id = (select app.my_client())));
drop policy if exists client_requests_staff_guest_read on client_requests;
create policy client_requests_staff_guest_read on client_requests for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND guest_group_id IS NOT NULL AND app.client_request_visible(id)));
drop policy if exists client_requests_guest_read on client_requests;
create policy client_requests_guest_read on client_requests for select using ((select app.client_ok()) AND (tenant_id = app.tenant_id() AND guest_group_id = (select app.my_guest_group())));

drop policy if exists client_request_messages_staff_read on client_request_messages;
create policy client_request_messages_staff_read on client_request_messages for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.client_request_visible(client_request_id)));

drop policy if exists acceptances_ticket_read on acceptances;
create policy acceptances_ticket_read on acceptances for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(ticket_id)));
drop policy if exists acceptances_client_read on acceptances;
create policy acceptances_client_read on acceptances for select using ((select app.client_ok()) AND (tenant_id = app.tenant_id() AND EXISTS (SELECT 1 FROM client_contacts k WHERE k.id = contact_id AND k.client_id = (select app.my_client()))));

drop policy if exists tenant_memberships_read on tenant_memberships;
create policy tenant_memberships_read on tenant_memberships for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (member_id = app.user_id() OR (select has_permission(app.user_id(), 'members', NULL, 'edit')))));

drop policy if exists terms_consents_self_read on terms_consents;
create policy terms_consents_self_read on terms_consents for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));

drop policy if exists ticket_links_both_read on ticket_links;
create policy ticket_links_both_read on ticket_links for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(from_ticket_id) AND app.ticket_visible(to_ticket_id)));

drop policy if exists guest_groups_members_read on guest_groups;
create policy guest_groups_members_read on guest_groups for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND ((select has_permission(app.user_id(), 'members', NULL, 'view')) OR (select has_permission(app.user_id(), 'members', NULL, 'invite')))));
drop policy if exists guest_groups_guest_read on guest_groups;
create policy guest_groups_guest_read on guest_groups for select using ((select app.client_ok()) AND (tenant_id = app.tenant_id() AND id = (select app.my_guest_group())));

drop policy if exists guest_group_members_members_read on guest_group_members;
create policy guest_group_members_members_read on guest_group_members for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND ((select has_permission(app.user_id(), 'members', NULL, 'view')) OR (select has_permission(app.user_id(), 'members', NULL, 'invite')))));

drop policy if exists ticket_guest_shares_ticket_read on ticket_guest_shares;
create policy ticket_guest_shares_ticket_read on ticket_guest_shares for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND app.ticket_visible(ticket_id)));

drop policy if exists ticket_handovers_read on ticket_handovers;
create policy ticket_handovers_read on ticket_handovers for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (app.ticket_visible(ticket_id) OR from_member_id = app.user_id() OR to_member_id = app.user_id() OR has_permission(app.user_id(), 'ticket_handovers', to_scope_id, 'edit'))));

drop policy if exists saved_views_read on saved_views;
create policy saved_views_read on saved_views for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (member_id = app.user_id() OR (share = 'group' AND scope_id = ANY((select visible_scopes(app.user_id()))::uuid[])))));

drop policy if exists ticket_imports_read on ticket_imports;
create policy ticket_imports_read on ticket_imports for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (uploaded_by = app.user_id() OR (select has_permission(app.user_id(), 'ticket_imports', NULL, 'view')))));

drop policy if exists learning_candidates_read on learning_candidates;
create policy learning_candidates_read on learning_candidates for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (owner_member_id = app.user_id() OR ((state = 'needs_ok' OR decided_by = app.user_id()) AND (select has_permission(app.user_id(), 'learning_candidates', NULL, 'edit'))))));

drop policy if exists bridge_pairing_codes_self_select on bridge_pairing_codes;
create policy bridge_pairing_codes_self_select on bridge_pairing_codes for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));

drop policy if exists notification_settings_self_select on notification_settings;
create policy notification_settings_self_select on notification_settings for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND member_id = app.user_id()));

drop policy if exists scope_memberships_read on scope_memberships;
create policy scope_memberships_read on scope_memberships for select using ((select app.member_ok()) AND (tenant_id = app.tenant_id() AND (member_id = app.user_id() OR scope_id = ANY((select visible_scopes(app.user_id()))::uuid[]))));
