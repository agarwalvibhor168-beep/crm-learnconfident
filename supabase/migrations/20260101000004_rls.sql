-- Migration 4: grants + Row Level Security
-- Principle: deny by default. Inactive or role-less users match no policy.

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
-- Append-only / system-written tables
revoke insert, update, delete on lead_assignments, audit_logs from authenticated;
revoke update, delete on communication_consents from authenticated;
revoke insert, delete on notifications from authenticated;
revoke insert, delete on profiles from authenticated;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- profiles
create policy profiles_select on profiles for select using (auth_role() is not null);
create policy profiles_update on profiles for update
  using (is_admin() or id = auth.uid()) with check (is_admin() or id = auth.uid());

-- reference data
create policy lead_sources_select on lead_sources for select using (auth_role() is not null);
create policy lead_sources_write  on lead_sources for all using (is_admin()) with check (is_admin());
create policy services_select on services for select using (auth_role() is not null);
create policy services_write  on services for all using (is_admin()) with check (is_admin());

-- organizations
create policy orgs_select on organizations for select using (auth_role() is not null);
create policy orgs_insert on organizations for insert
  with check (has_any_role('super_admin','business_admin','partnership_manager','sales_manager'));
create policy orgs_update on organizations for update
  using (has_any_role('super_admin','business_admin','partnership_manager','sales_manager'))
  with check (has_any_role('super_admin','business_admin','partnership_manager','sales_manager'));
create policy orgs_delete on organizations for delete using (is_admin());

-- contacts
create policy contacts_select on contacts for select using (can_view_contact(id));
create policy contacts_insert on contacts for insert
  with check (created_by = auth.uid()
    and has_any_role('super_admin','business_admin','sales_manager','sales_executive',
                     'marketing_manager','marketing_executive','partnership_manager'));
create policy contacts_update on contacts for update
  using (can_view_contact(id) and has_any_role('super_admin','business_admin','sales_manager','sales_executive','partnership_manager'))
  with check (has_any_role('super_admin','business_admin','sales_manager','sales_executive','partnership_manager'));
create policy contacts_delete on contacts for delete using (is_admin());

-- leads
create policy leads_select on leads for select using (can_view_lead(id));
create policy leads_insert on leads for insert
  with check (created_by = auth.uid()
    and has_any_role('super_admin','business_admin','sales_manager','sales_executive','marketing_manager','marketing_executive'));
create policy leads_update on leads for update
  using (has_any_role('super_admin','business_admin','sales_manager')
         or (assigned_to = auth.uid() and has_any_role('sales_executive','career_consultant')))
  with check (has_any_role('super_admin','business_admin','sales_manager')
         or (assigned_to = auth.uid() and has_any_role('sales_executive','career_consultant')));
create policy leads_delete on leads for delete using (is_admin());

create policy lead_assignments_select on lead_assignments for select using (can_view_lead(lead_id));

-- deals (B2B)
create policy deals_select on deals for select using (can_view_deal(id));
create policy deals_insert on deals for insert
  with check (created_by = auth.uid() and has_any_role('super_admin','business_admin','partnership_manager','sales_manager'));
create policy deals_update on deals for update
  using (has_any_role('super_admin','business_admin','partnership_manager') or owner_id = auth.uid())
  with check (has_any_role('super_admin','business_admin','partnership_manager') or owner_id = auth.uid());
create policy deals_delete on deals for delete using (is_admin());

-- activities (timeline is immutable for non-admins)
create policy activities_select on activities for select using (
  is_admin() or performed_by = auth.uid()
  or (lead_id is not null and can_view_lead(lead_id))
  or (deal_id is not null and can_view_deal(deal_id)));
create policy activities_insert on activities for insert with check (
  performed_by = auth.uid() and auth_role() is not null
  and (lead_id is null or can_view_lead(lead_id))
  and (deal_id is null or can_view_deal(deal_id)));
create policy activities_delete on activities for delete using (is_admin());

-- tasks
create policy tasks_select on tasks for select using (
  assigned_to = auth.uid() or created_by = auth.uid()
  or has_any_role('super_admin','business_admin','sales_manager','partnership_manager','marketing_manager'));
create policy tasks_insert on tasks for insert with check (created_by = auth.uid() and auth_role() is not null);
create policy tasks_update on tasks for update
  using (assigned_to = auth.uid() or created_by = auth.uid()
         or has_any_role('super_admin','business_admin','sales_manager','partnership_manager'))
  with check (auth_role() is not null);
create policy tasks_delete on tasks for delete using (created_by = auth.uid() or is_admin());

-- marketing
create policy campaigns_select on campaigns for select using (auth_role() is not null);
create policy campaigns_write on campaigns for all
  using (has_any_role('super_admin','business_admin','marketing_manager') or (owner_id = auth.uid() and auth_role() = 'marketing_executive'))
  with check (has_any_role('super_admin','business_admin','marketing_manager') or (owner_id = auth.uid() and auth_role() = 'marketing_executive'));

create policy webinars_select on webinars for select using (auth_role() is not null);
create policy webinars_write on webinars for all
  using (has_any_role('super_admin','business_admin','marketing_manager','marketing_executive'))
  with check (has_any_role('super_admin','business_admin','marketing_manager','marketing_executive'));

create policy webreg_select on webinar_registrations for select using (
  has_any_role('super_admin','business_admin','marketing_manager','marketing_executive','sales_manager')
  or can_view_contact(contact_id));
create policy webreg_write on webinar_registrations for all
  using (has_any_role('super_admin','business_admin','marketing_manager','marketing_executive','sales_manager','sales_executive'))
  with check (has_any_role('super_admin','business_admin','marketing_manager','marketing_executive','sales_manager','sales_executive'));

-- consultations
create policy consult_select on consultations for select using (can_view_lead(lead_id) or consultant_id = auth.uid());
create policy consult_insert on consultations for insert
  with check (created_by = auth.uid() and can_view_lead(lead_id)
              and has_any_role('super_admin','business_admin','sales_manager','sales_executive'));
create policy consult_update on consultations for update
  using (consultant_id = auth.uid() or has_any_role('super_admin','business_admin','sales_manager')
         or (created_by = auth.uid() and has_any_role('sales_executive')))
  with check (auth_role() is not null);
create policy consult_delete on consultations for delete using (is_admin());

-- enrollments & payments
create policy enroll_select on enrollments for select using (can_view_enrollment(id));
create policy enroll_insert on enrollments for insert
  with check (created_by = auth.uid() and can_view_lead(lead_id)
              and has_any_role('super_admin','business_admin','sales_manager','sales_executive','finance_executive'));
create policy enroll_update on enrollments for update
  using (has_any_role('super_admin','business_admin','sales_manager','finance_executive'))
  with check (has_any_role('super_admin','business_admin','sales_manager','finance_executive'));
create policy enroll_delete on enrollments for delete using (is_admin());

create policy payments_select on payments for select using (can_view_enrollment(enrollment_id));
create policy payments_insert on payments for insert
  with check (recorded_by = auth.uid() and has_any_role('super_admin','business_admin','finance_executive'));
create policy payments_update on payments for update
  using (has_any_role('super_admin','business_admin','finance_executive'))
  with check (has_any_role('super_admin','business_admin','finance_executive'));
create policy payments_delete on payments for delete using (is_admin());

-- notifications (inserted only by triggers / server)
create policy notif_select on notifications for select using (user_id = auth.uid());
create policy notif_update on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- consent log (append-only)
create policy consent_select on communication_consents for select using (can_view_contact(contact_id));
create policy consent_insert on communication_consents for insert
  with check (recorded_by = auth.uid() and can_view_contact(contact_id)
              and has_any_role('super_admin','business_admin','sales_manager','sales_executive','marketing_manager','marketing_executive'));

-- audit logs: admins read only
create policy audit_select on audit_logs for select using (is_admin());

-- imports
create policy import_jobs_select on import_jobs for select using (created_by = auth.uid() or is_admin());
create policy import_jobs_insert on import_jobs for insert
  with check (created_by = auth.uid()
    and has_any_role('super_admin','business_admin','sales_manager','marketing_manager','marketing_executive'));
create policy import_jobs_update on import_jobs for update using (created_by = auth.uid() or is_admin()) with check (created_by = auth.uid() or is_admin());
create policy import_errors_select on import_errors for select using (exists (select 1 from import_jobs j where j.id = job_id));
