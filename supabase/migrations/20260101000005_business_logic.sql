-- Migration 5: settings, outbox, ingestion, lead lifecycle sync, dashboard/report functions

create table app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into app_settings values ('auto_assign_enabled', 'true');

-- Outbound messages are QUEUED here. No provider (email/WhatsApp/SMS) is connected yet,
-- so nothing is actually sent until a sender worker is added.
create table message_outbox (
  id            uuid primary key default gen_random_uuid(),
  contact_id    uuid not null references contacts(id) on delete cascade,
  channel       consent_channel not null,
  template      text not null,
  body          text,
  status        text not null default 'queued' check (status in ('queued','blocked_no_consent','sent','failed')),
  dedupe_key    text unique,
  scheduled_for timestamptz not null default now(),
  created_at    timestamptz not null default now()
);

alter table app_settings  enable row level security;
alter table message_outbox enable row level security;
create policy settings_select on app_settings for select using (auth_role() is not null);
create policy settings_write  on app_settings for all using (is_admin()) with check (is_admin());
create policy outbox_select on message_outbox for select using (has_any_role('super_admin','business_admin','sales_manager','marketing_manager'));
revoke insert, update, delete on message_outbox from authenticated;

-- ───────── helpers ─────────
create or replace function has_consent(p_contact uuid, p_channel consent_channel) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select status = 'granted' from communication_consents
                    where contact_id = p_contact and channel = p_channel
                    order by recorded_at desc limit 1), false)
$$;

create or replace function enqueue_message(p_contact uuid, p_channel consent_channel, p_template text,
                                           p_body text, p_key text, p_when timestamptz default now())
returns void language sql security definer set search_path = public as $$
  insert into message_outbox (contact_id, channel, template, body, status, dedupe_key, scheduled_for)
  values (p_contact, p_channel, p_template, p_body,
          case when has_consent(p_contact, p_channel) then 'queued' else 'blocked_no_consent' end, p_key, p_when)
  on conflict (dedupe_key) do nothing
$$;

create or replace function require_lead_writer() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  -- auth.uid() is NULL only for service_role / postgres (execute is revoked from anon)
  if auth.uid() is not null and not has_any_role('super_admin','business_admin','sales_manager','sales_executive','marketing_manager','marketing_executive') then
    raise exception 'Not allowed to create leads' using errcode = '42501';
  end if;
end $$;

-- ───────── Lead ingestion (manual form, CSV/Excel import, Google Forms webhook) ─────────
create or replace function check_duplicates(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; i int := 0; out jsonb := '[]'; v_email text; v_phone text; v_code text;
begin
  perform require_lead_writer();
  for r in select value from jsonb_array_elements(p_rows) loop
    i := i + 1;
    v_email := nullif(lower(btrim(r->>'email')), '');
    v_phone := normalize_phone(r->>'phone');
    select (select l.lead_code from leads l where l.contact_id = c.id order by l.created_at desc limit 1) into v_code
      from contacts c
     where (v_email is not null and c.email_normalized = v_email) or (v_phone is not null and c.phone_normalized = v_phone)
     limit 1;
    if found then out := out || jsonb_build_object('row', i, 'lead_code', coalesce(v_code, 'existing contact')); end if;
  end loop;
  return out;
end $$;

create or replace function ingest_leads(p_rows jsonb, p_job uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; i int := 0; out jsonb := '[]'; n_created int := 0; n_dup int := 0; n_err int := 0;
  v_email text; v_phone text; v_cat lead_category; v_cid uuid; v_lid uuid; v_code text;
  v_src uuid; v_svc uuid; v_asg uuid; v_notes text; v_prio priority_level; v_status lead_status;
  v_year int; v_follow timestamptz; v_srcname text;
begin
  perform require_lead_writer();
  for r in select value from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      if nullif(btrim(r->>'full_name'), '') is null then raise exception 'Full name is required'; end if;
      v_email := nullif(lower(btrim(r->>'email')), '');
      v_phone := normalize_phone(r->>'phone');
      if v_email is null and v_phone is null then raise exception 'Email or phone is required'; end if;
      if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Invalid email: %', v_email; end if;
      if v_phone is not null and length(v_phone) not between 10 and 15 then raise exception 'Invalid phone: %', r->>'phone'; end if;

      -- duplicate?
      select c.id into v_cid from contacts c
       where (v_email is not null and c.email_normalized = v_email) or (v_phone is not null and c.phone_normalized = v_phone) limit 1;
      if v_cid is not null then
        select l.lead_code, l.id into v_code, v_lid from leads l where l.contact_id = v_cid order by l.created_at desc limit 1;
        n_dup := n_dup + 1;
        out := out || jsonb_build_object('row', i, 'status', 'duplicate', 'lead_code', v_code, 'contact_id', v_cid, 'lead_id', v_lid);
        continue;
      end if;

      v_cat := case
        when lower(coalesce(r->>'category','')) like '%work%' or lower(coalesce(r->>'category','')) like '%professional%' then 'working_professional'
        when lower(coalesce(r->>'category','')) like '%fresher%' then 'fresher'
        when lower(coalesce(r->>'category','')) = 'other' then 'other'
        else 'student' end;
      v_prio   := coalesce((select e from unnest(enum_range(null::priority_level)) e where e::text = lower(btrim(coalesce(r->>'priority','')))), 'medium');
      v_status := coalesce((select e from unnest(enum_range(null::lead_status)) e where e::text = lower(replace(btrim(coalesce(r->>'status','')), ' ', '_'))), 'new');
      v_year   := case when (r->>'graduation_year') ~ '^\d{4}$' then (r->>'graduation_year')::int end;
      v_follow := case when nullif(r->>'next_follow_up_at','') is not null then (r->>'next_follow_up_at')::timestamptz end;

      v_srcname := nullif(btrim(r->>'source'), '');
      select id into v_src from lead_sources where lower(name) = lower(v_srcname);
      select id into v_svc from services where lower(name) = lower(btrim(coalesce(r->>'service','')));
      v_notes := nullif(btrim(coalesce(r->>'notes','')), '');
      if v_srcname is not null and v_src is null then
        v_notes := concat_ws(E'\n', v_notes, 'Source (unmatched): ' || v_srcname);
      end if;

      v_asg := null;
      if nullif(r->>'assigned_to','') is not null then v_asg := (r->>'assigned_to')::uuid;
      elsif nullif(btrim(coalesce(r->>'assigned_to_email','')), '') is not null then
        select id into v_asg from profiles where lower(email) = lower(btrim(r->>'assigned_to_email')) and is_active;
        if v_asg is null then raise exception 'Unknown assignee: %', r->>'assigned_to_email'; end if;
      elsif auth_role() = 'sales_executive' then v_asg := auth.uid();
      end if;

      insert into contacts (contact_type, full_name, email, phone, city, state, college_or_company, qualification, graduation_year, created_by)
      values ((case when v_cat = 'working_professional' then 'professional' else 'student' end)::contact_type,
              btrim(r->>'full_name'), v_email, nullif(btrim(coalesce(r->>'phone','')), ''),
              nullif(btrim(coalesce(r->>'city','')), ''), nullif(btrim(coalesce(r->>'state','')), ''),
              nullif(btrim(coalesce(r->>'college_or_company','')), ''), nullif(btrim(coalesce(r->>'qualification','')), ''),
              v_year, auth.uid())
      returning id into v_cid;

      insert into leads (contact_id, category, service_id, source_id, assigned_to, status, priority, next_follow_up_at, notes, created_by)
      values (v_cid, v_cat, v_svc, v_src, v_asg, v_status, v_prio, v_follow, v_notes, auth.uid())
      returning id, lead_code into v_lid, v_code;

      if lower(coalesce(r->>'consent','')) in ('true','yes','y','1') then
        insert into communication_consents (contact_id, channel, status, source, recorded_by)
        select v_cid, ch, 'granted', coalesce(nullif(r->>'consent_source',''), 'lead capture'), auth.uid()
          from unnest(array['email','whatsapp']::consent_channel[]) ch;
      end if;

      n_created := n_created + 1;
      out := out || jsonb_build_object('row', i, 'status', 'created', 'lead_code', v_code, 'contact_id', v_cid, 'lead_id', v_lid);
    exception when others then
      n_err := n_err + 1;
      out := out || jsonb_build_object('row', i, 'status', 'error', 'message', sqlerrm);
      if p_job is not null then
        insert into import_errors (job_id, row_number, message, raw_row)
        values (p_job, coalesce((r->>'_row')::int, i), sqlerrm, r - '_row');
      end if;
    end;
  end loop;

  if p_job is not null then
    update import_jobs set imported_rows = imported_rows + n_created, duplicate_rows = duplicate_rows + n_dup,
                           error_rows = error_rows + n_err, status = 'processing'
     where id = p_job;
  end if;
  return jsonb_build_object('results', out, 'created', n_created, 'duplicates', n_dup, 'errors', n_err);
end $$;

revoke execute on function ingest_leads(jsonb, uuid), check_duplicates(jsonb) from public, anon;
grant  execute on function ingest_leads(jsonb, uuid), check_duplicates(jsonb) to authenticated, service_role;
revoke execute on function enqueue_message(uuid, consent_channel, text, text, text, timestamptz) from public, anon, authenticated;

-- ───────── Lead lifecycle sync ─────────
create or replace function sync_on_enrollment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update leads set status = 'payment_pending' where id = new.lead_id and status <> 'converted';
  return new;
end $$;
create trigger trg_enrollment_sync after insert on enrollments for each row execute function sync_on_enrollment();

create or replace function sync_on_payment() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_fee numeric; v_paid numeric; v_lead uuid;
begin
  select e.fee_agreed, e.lead_id into v_fee, v_lead from enrollments e where e.id = new.enrollment_id;
  select coalesce(sum(amount), 0) into v_paid from payments where enrollment_id = new.enrollment_id and status = 'paid';
  if v_paid >= v_fee then
    update leads set status = 'converted' where id = v_lead and status <> 'converted';
  end if;
  if tg_op = 'INSERT' and new.status = 'paid' or (tg_op = 'UPDATE' and new.status = 'paid' and old.status <> 'paid') then
    insert into activities (activity_type, subject, body, lead_id, performed_by)
    values ('system', 'Payment received', 'INR ' || new.amount, v_lead, auth.uid());
  end if;
  return new;
end $$;
create trigger trg_payment_sync after insert or update on payments for each row execute function sync_on_payment();

create or replace function sync_on_consultation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update leads set status = 'consultation_scheduled'
   where id = new.lead_id and status in ('new','contacted','qualified','interested');
  return new;
end $$;
create trigger trg_consultation_sync after insert on consultations for each row execute function sync_on_consultation();

create or replace function on_webinar_registration() returns trigger
language plpgsql security definer set search_path = public as $$
declare w webinars; c contacts;
begin
  select * into w from webinars where id = new.webinar_id;
  select * into c from contacts where id = new.contact_id;
  if c.email is not null then
    perform enqueue_message(c.id, 'email', 'webinar_confirmation',
      'Hi ' || c.full_name || ', you are registered for "' || w.title || '" on ' ||
      to_char(w.scheduled_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM') || ' IST.',
      'webinar_confirm:' || new.id);
  end if;
  return new;
end $$;
create trigger trg_webreg_confirm after insert on webinar_registrations for each row execute function on_webinar_registration();

-- ───────── Views ─────────
create view enrollment_summary with (security_invoker = true) as
select e.id, e.lead_id, l.lead_code, c.full_name, c.email, c.phone, s.name as service, e.fee_agreed,
       coalesce(sum(p.amount) filter (where p.status = 'paid'), 0)    as paid,
       coalesce(sum(p.amount) filter (where p.status = 'pending'), 0) as pending,
       e.fee_agreed - coalesce(sum(p.amount) filter (where p.status = 'paid'), 0) as balance,
       e.status, e.enrolled_at
from enrollments e
join leads l on l.id = e.lead_id
join contacts c on c.id = e.contact_id
join services s on s.id = e.service_id
left join payments p on p.enrollment_id = e.id
group by e.id, l.lead_code, c.full_name, c.email, c.phone, s.name;

create view campaign_stats with (security_invoker = true) as
select cp.id, cp.name, cp.channel, cp.status, cp.start_date, cp.end_date, cp.budget, cp.owner_id,
       count(l.id) as leads, count(l.id) filter (where l.status = 'converted') as converted
from campaigns cp left join leads l on l.campaign_id = cp.id
group by cp.id;

-- ───────── Dashboard & reports (SECURITY INVOKER: every role sees only what RLS allows) ─────────
create or replace function dashboard_stats() returns jsonb
language sql stable as $$
  with t as (select date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' as day_start)
  select jsonb_build_object(
    'total_leads',      (select count(*) from leads),
    'new_today',        (select count(*) from leads, t where created_at >= t.day_start),
    'contacted',        (select count(*) from leads where last_contacted_at is not null),
    'qualified',        (select count(*) from leads where status in ('qualified','interested','consultation_scheduled','payment_pending','converted')),
    'converted',        (select count(*) from leads where status = 'converted'),
    'lost',             (select count(*) from leads where status = 'lost'),
    'conversion_rate',  (select round(100.0 * count(*) filter (where status = 'converted') / nullif(count(*), 0), 1) from leads),
    'followups_today',  (select count(*) from leads, t where status not in ('converted','lost') and next_follow_up_at >= t.day_start and next_follow_up_at < t.day_start + interval '1 day'),
    'followups_overdue',(select count(*) from leads, t where status not in ('converted','lost') and next_follow_up_at < t.day_start),
    'upcoming_webinars',(select count(*) from webinars where status = 'scheduled' and scheduled_at between now() and now() + interval '30 days'),
    'consultations_upcoming', (select count(*) from consultations where status = 'scheduled' and scheduled_at >= now()),
    'revenue_collected',(select coalesce(sum(amount), 0) from payments where status = 'paid'),
    'outstanding',      (select coalesce(sum(amount), 0) from payments where status = 'pending')
  )
$$;

create or replace function lead_source_performance()
returns table (source text, leads bigint, converted bigint, conversion_rate numeric)
language sql stable as $$
  select coalesce(s.name, 'Unknown'), count(l.id), count(l.id) filter (where l.status = 'converted'),
         round(100.0 * count(l.id) filter (where l.status = 'converted') / nullif(count(l.id), 0), 1)
  from leads l left join lead_sources s on s.id = l.source_id
  group by 1 order by 2 desc
$$;

create or replace function employee_performance()
returns table (user_id uuid, full_name text, role app_role, assigned_leads bigint, converted bigint, conversion_rate numeric,
               calls bigint, tasks_completed bigint, tasks_pending bigint, revenue numeric)
language sql stable as $$
  select p.id, p.full_name, p.role,
    (select count(*) from leads l where l.assigned_to = p.id),
    (select count(*) from leads l where l.assigned_to = p.id and l.status = 'converted'),
    (select round(100.0 * count(*) filter (where l.status = 'converted') / nullif(count(*), 0), 1) from leads l where l.assigned_to = p.id),
    (select count(*) from activities a where a.performed_by = p.id and a.activity_type in ('call','whatsapp','email','meeting')),
    (select count(*) from tasks t where t.assigned_to = p.id and t.status = 'done'),
    (select count(*) from tasks t where t.assigned_to = p.id and t.status = 'open'),
    (select coalesce(sum(pay.amount), 0) from payments pay join enrollments e on e.id = pay.enrollment_id
       join leads l on l.id = e.lead_id where l.assigned_to = p.id and pay.status = 'paid')
  from profiles p
  where p.is_active
    and (has_any_role('super_admin','business_admin','sales_manager','marketing_manager') or p.id = auth.uid())
    and p.role in ('sales_manager','sales_executive','career_consultant','marketing_manager','marketing_executive','partnership_manager')
  order by 10 desc, 4 desc
$$;

create or replace function report_data(p_from date, p_to date) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'monthly', (select coalesce(jsonb_agg(row_to_json(m) order by m.month), '[]') from (
        select to_char(date_trunc('month', created_at), 'YYYY-MM') as month, count(*) as leads,
               count(*) filter (where status = 'converted') as converted
        from leads where created_at::date between p_from and p_to group by 1) m),
    'revenue_monthly', (select coalesce(jsonb_agg(row_to_json(m) order by m.month), '[]') from (
        select to_char(date_trunc('month', paid_at), 'YYYY-MM') as month, sum(amount) as revenue
        from payments where status = 'paid' and paid_at::date between p_from and p_to group by 1) m),
    'by_status', (select coalesce(jsonb_agg(row_to_json(m)), '[]') from (
        select status::text as name, count(*) as value from leads where created_at::date between p_from and p_to group by 1) m),
    'by_category', (select coalesce(jsonb_agg(row_to_json(m)), '[]') from (
        select category::text as name, count(*) as value from leads where created_at::date between p_from and p_to group by 1) m),
    'b2b_by_stage', (select coalesce(jsonb_agg(row_to_json(m)), '[]') from (
        select stage::text as name, count(*) as deals, coalesce(sum(value), 0) as value from deals group by 1) m)
  )
$$;

-- ───────── Automations (idempotent: every notification carries a deterministic dedupe_key) ─────────
create or replace function auto_assign_leads() returns int
language plpgsql security definer set search_path = public as $$
declare r record; target uuid; n int := 0;
begin
  if not coalesce((select value = 'true'::jsonb from app_settings where key = 'auto_assign_enabled'), false) then return 0; end if;
  for r in select id from leads where assigned_to is null and status not in ('converted','lost') order by created_at loop
    select p.id into target from profiles p where p.is_active and p.role = 'sales_executive'
     order by (select count(*) from leads l where l.assigned_to = p.id and l.status not in ('converted','lost','nurture')), p.created_at
     limit 1;
    exit when target is null;
    update leads set assigned_to = target where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function auto_assign_leads() from public, anon, authenticated;

create or replace function run_automations() returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_assign int; n_follow int; n_fover int; n_task int; n_cons int; n_pay int; n_perf int := 0; n_msg int;
begin
  if auth.uid() is not null and not is_admin() then
    raise exception 'Only admins can run automations manually' using errcode = '42501';
  end if;

  n_assign := auto_assign_leads();

  insert into notifications (user_id, type, title, body, entity_type, entity_id, dedupe_key)
  select l.assigned_to, 'followup_due', 'Follow-up due: ' || l.lead_code, c.full_name, 'lead', l.id,
         'followup:' || l.id || ':' || extract(epoch from l.next_follow_up_at)::bigint
  from leads l join contacts c on c.id = l.contact_id
  where l.assigned_to is not null and l.status not in ('converted','lost')
    and l.next_follow_up_at <= now() + interval '1 hour' and l.next_follow_up_at > now() - interval '24 hours'
  on conflict (dedupe_key) do nothing;
  get diagnostics n_follow = row_count;

  insert into notifications (user_id, type, title, body, entity_type, entity_id, dedupe_key)
  select l.assigned_to, 'followup_overdue', 'Overdue follow-up: ' || l.lead_code, c.full_name, 'lead', l.id,
         'followup_overdue:' || l.id || ':' || extract(epoch from l.next_follow_up_at)::bigint
  from leads l join contacts c on c.id = l.contact_id
  where l.assigned_to is not null and l.status not in ('converted','lost') and l.next_follow_up_at <= now() - interval '24 hours'
  on conflict (dedupe_key) do nothing;
  get diagnostics n_fover = row_count;

  insert into notifications (user_id, type, title, body, entity_type, entity_id, dedupe_key)
  select t.assigned_to, 'task_overdue', 'Overdue task: ' || t.title, null, 'task', t.id,
         'task_overdue:' || t.id || ':' || extract(epoch from t.due_at)::bigint
  from tasks t where t.status = 'open' and t.assigned_to is not null and t.due_at < now()
  on conflict (dedupe_key) do nothing;
  get diagnostics n_task = row_count;

  insert into notifications (user_id, type, title, body, entity_type, entity_id, dedupe_key)
  select u.uid, 'consultation_reminder', 'Consultation within 24h: ' || l.lead_code, c.full_name, 'consultation', co.id,
         'consult_reminder:' || co.id || ':' || extract(epoch from co.scheduled_at)::bigint || ':' || u.uid
  from consultations co join leads l on l.id = co.lead_id join contacts c on c.id = l.contact_id
  cross join lateral (values (co.consultant_id), (l.assigned_to)) as u(uid)
  where co.status = 'scheduled' and co.scheduled_at between now() and now() + interval '24 hours' and u.uid is not null
  on conflict (dedupe_key) do nothing;
  get diagnostics n_cons = row_count;

  perform enqueue_message(c.id, 'email', 'consultation_reminder',
      'Hi ' || c.full_name || ', your career consultation is on ' ||
      to_char(co.scheduled_at at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM') || ' IST.',
      'consult_msg:' || co.id || ':' || extract(epoch from co.scheduled_at)::bigint)
  from consultations co join leads l on l.id = co.lead_id join contacts c on c.id = l.contact_id
  where co.status = 'scheduled' and co.scheduled_at between now() and now() + interval '24 hours' and c.email is not null;
  get diagnostics n_msg = row_count;

  insert into notifications (user_id, type, title, body, entity_type, entity_id, dedupe_key)
  select u.uid, 'payment_followup', 'Payment due: INR ' || p.amount || ' from ' || c.full_name, 'Due ' || p.due_date, 'payment', p.id,
         'pay_followup:' || p.id || ':' || p.due_date || ':' || u.uid
  from payments p join enrollments e on e.id = p.enrollment_id join leads l on l.id = e.lead_id join contacts c on c.id = l.contact_id
  cross join lateral (
    select l.assigned_to as uid where l.assigned_to is not null
    union select pr.id from profiles pr where pr.is_active and pr.role = 'finance_executive'
  ) u
  where p.status = 'pending' and p.due_date <= (now() at time zone 'Asia/Kolkata')::date
  on conflict (dedupe_key) do nothing;
  get diagnostics n_pay = row_count;

  -- Weekly summary to managers/admins (Mondays, IST); one per user per ISO week
  if extract(isodow from now() at time zone 'Asia/Kolkata') = 1 then
    insert into notifications (user_id, type, title, body, dedupe_key)
    select p.id, 'performance_summary', 'Weekly summary',
           (select count(*) from leads where created_at >= now() - interval '7 days') || ' new leads, ' ||
           (select count(*) from leads where status = 'converted' and updated_at >= now() - interval '7 days') || ' conversions, INR ' ||
           (select coalesce(sum(amount), 0) from payments where status = 'paid' and paid_at >= now() - interval '7 days') || ' collected',
           'perf_summary:' || p.id || ':' || to_char(now() at time zone 'Asia/Kolkata', 'IYYY-IW')
    from profiles p where p.is_active and p.role in ('super_admin','business_admin','sales_manager','marketing_manager')
    on conflict (dedupe_key) do nothing;
    get diagnostics n_perf = row_count;
  end if;

  return jsonb_build_object('auto_assigned', n_assign, 'followup_reminders', n_follow, 'followup_overdue', n_fover,
                            'task_overdue', n_task, 'consultation_reminders', n_cons, 'consultation_messages_queued', n_msg,
                            'payment_followups', n_pay, 'performance_summaries', n_perf);
end $$;
revoke execute on function run_automations() from public, anon;
grant  execute on function run_automations() to authenticated, service_role;

-- Schedule every 15 minutes if pg_cron is enabled (Supabase: Database → Extensions → pg_cron)
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('lc-automations', '*/15 * * * *', 'select public.run_automations()');
exception when others then
  raise notice 'pg_cron not available (%). Enable it, then run: select cron.schedule(''lc-automations'', ''*/15 * * * *'', ''select public.run_automations()'');', sqlerrm;
end $$;

grant select, insert, update, delete on app_settings to authenticated;
grant select on message_outbox to authenticated;

-- ───────── Final privilege hardening ─────────
-- Supabase's default privileges grant new tables/functions to anon; close that explicitly.
grant select on enrollment_summary, campaign_stats to authenticated;
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;
grant  execute on all functions in schema public to authenticated, service_role;
-- Internal-only functions: never callable through the API
revoke execute on function enqueue_message(uuid, consent_channel, text, text, text, timestamptz), auto_assign_leads() from authenticated;
