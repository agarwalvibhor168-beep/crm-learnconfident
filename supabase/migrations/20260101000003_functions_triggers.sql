-- Migration 3: access helpers, guards, activity/audit triggers

-- ───────── Access helpers (SECURITY DEFINER so policies never recurse) ─────────
create or replace function auth_role() returns app_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and is_active
$$;

create or replace function has_any_role(variadic roles app_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth_role() = any(roles), false)
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select has_any_role('super_admin','business_admin')
$$;

-- Roles that may read every lead
create or replace function has_global_lead_read() returns boolean
language sql stable security definer set search_path = public as $$
  select has_any_role('super_admin','business_admin','sales_manager','marketing_manager','finance_executive')
$$;

create or replace function can_view_lead(p_lead uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from leads l
    where l.id = p_lead
      and auth_role() is not null
      and (
        has_global_lead_read()
        or l.assigned_to = auth.uid()
        or l.created_by  = auth.uid()
        or (auth_role() = 'career_consultant' and exists (
              select 1 from consultations c where c.lead_id = l.id and c.consultant_id = auth.uid()))
      )
  )
$$;

create or replace function can_view_deal(p_deal uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from deals d
    where d.id = p_deal
      and auth_role() is not null
      and (has_any_role('super_admin','business_admin','partnership_manager','sales_manager')
           or d.owner_id = auth.uid() or d.created_by = auth.uid())
  )
$$;

create or replace function can_view_contact(p_contact uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from contacts c
    where c.id = p_contact
      and auth_role() is not null
      and (
        is_admin()
        or c.created_by = auth.uid()
        or (c.contact_type in ('placement_officer','faculty','hr','other')
            and has_any_role('partnership_manager','sales_manager','marketing_manager'))
        or exists (select 1 from leads l where l.contact_id = c.id and can_view_lead(l.id))
      )
  )
$$;

create or replace function can_view_enrollment(p_enrollment uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from enrollments e
    where e.id = p_enrollment
      and (has_any_role('super_admin','business_admin','finance_executive') or can_view_lead(e.lead_id))
  )
$$;

-- ───────── New auth user → inactive profile ─────────
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, email)
  values (new.id,
          coalesce(nullif(new.raw_user_meta_data->>'full_name',''), split_part(new.email,'@',1)),
          new.email)
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function handle_new_user();

-- ───────── Guards (skipped for trusted server contexts where auth.uid() is null) ─────────
create or replace function guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or is_admin() then return new; end if;
  if new.role is distinct from old.role
     or new.is_active is distinct from old.is_active
     or new.manager_id is distinct from old.manager_id
     or new.email is distinct from old.email then
    raise exception 'Only admins can change role, status, manager or email' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger trg_profiles_guard before update on profiles
  for each row execute function guard_profile_update();

create or replace function guard_lead_assignment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or has_any_role('super_admin','business_admin','sales_manager') then return new; end if;
  if tg_op = 'INSERT' then
    if new.assigned_to is not null and new.assigned_to <> auth.uid() then
      raise exception 'Only managers can assign leads to other employees' using errcode = '42501';
    end if;
  elsif new.assigned_to is distinct from old.assigned_to then
    raise exception 'Only managers can reassign leads' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger trg_leads_guard before insert or update on leads
  for each row execute function guard_lead_assignment();

create or replace function set_task_completed_at() returns trigger
language plpgsql as $$
begin
  if new.status = 'done' and old.status <> 'done' then new.completed_at = now();
  elsif new.status <> 'done' then new.completed_at = null; end if;
  return new;
end $$;
create trigger trg_tasks_completed before update on tasks
  for each row execute function set_task_completed_at();

-- ───────── Lead history: assignments, status changes, notifications ─────────
create or replace function log_lead_changes() returns trigger
language plpgsql security definer set search_path = public as $$
declare a_id bigint;
begin
  if tg_op = 'INSERT' then
    if new.assigned_to is not null then
      insert into lead_assignments (lead_id, assigned_to, assigned_by) values (new.id, new.assigned_to, auth.uid());
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into activities (activity_type, subject, body, lead_id, performed_by)
    values ('status_change', 'Status changed', old.status || ' → ' || new.status, new.id, auth.uid());
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    insert into lead_assignments (lead_id, assigned_to, assigned_by)
    values (new.id, new.assigned_to, auth.uid()) returning id into a_id;
    insert into activities (activity_type, subject, lead_id, performed_by)
    values ('assignment', 'Lead reassigned', new.id, auth.uid());
    if new.assigned_to is not null then
      insert into notifications (user_id, type, title, entity_type, entity_id, dedupe_key)
      values (new.assigned_to, 'lead_assigned', 'New lead assigned: ' || new.lead_code, 'lead', new.id, 'lead_assigned:' || a_id)
      on conflict (dedupe_key) do nothing;
    end if;
  end if;
  return new;
end $$;
create trigger trg_leads_history after insert or update on leads
  for each row execute function log_lead_changes();

-- Logging a call/email/WhatsApp/meeting stamps last_contacted_at and moves 'new' → 'contacted'
create or replace function touch_lead_on_contact() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.lead_id is not null and new.activity_type in ('call','email','whatsapp','meeting') then
    update leads
       set last_contacted_at = greatest(coalesce(last_contacted_at, '-infinity'::timestamptz), new.occurred_at),
           status = case when status = 'new' then 'contacted'::lead_status else status end
     where id = new.lead_id;
  end if;
  return new;
end $$;
create trigger trg_activities_touch_lead after insert on activities
  for each row execute function touch_lead_on_contact();

-- ───────── Audit log ─────────
create or replace function audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_logs (table_name, record_id, action, old_data, new_data, actor_id)
  values (tg_table_name,
          coalesce(to_jsonb(new)->>'id', to_jsonb(old)->>'id'),
          tg_op,
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end,
          auth.uid());
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','organizations','contacts','leads','deals','enrollments','payments','services','consultations']
  loop
    execute format('create trigger trg_%1$s_audit after insert or update or delete on %1$s for each row execute function audit_row()', t);
  end loop;
end $$;

-- ───────── Convenience view (RLS of underlying tables applies) ─────────
create view lead_details with (security_invoker = true) as
select l.id, l.lead_code, c.full_name, c.email, c.phone, c.city, c.state,
       c.college_or_company, c.qualification, c.graduation_year,
       l.category, s.name as service, src.name as source, camp.name as campaign,
       l.assigned_to, p.full_name as assigned_to_name,
       l.status, l.priority, l.last_contacted_at, l.next_follow_up_at, l.notes,
       l.created_at, l.contact_id, l.service_id, l.source_id
from leads l
join contacts c on c.id = l.contact_id
left join services s      on s.id = l.service_id
left join lead_sources src on src.id = l.source_id
left join campaigns camp   on camp.id = l.campaign_id
left join profiles p       on p.id = l.assigned_to;
