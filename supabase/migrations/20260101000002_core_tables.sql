-- Migration 2: core tables

-- ───────── People & access ─────────
create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null,
  email       text not null,
  phone       text,
  role        app_role not null default 'sales_executive',
  manager_id  uuid references profiles(id) on delete set null,
  -- New sign-ups are INACTIVE until an admin activates them.
  is_active   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ───────── Organizations & contacts ─────────
create table organizations (
  id          uuid primary key default gen_random_uuid(),
  org_type    org_type not null,
  name        text not null,
  city        text,
  state       text,
  website     text,
  notes       text,
  created_by  uuid references profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index organizations_name_city_uq on organizations (lower(name), lower(coalesce(city,'')), org_type);

create table contacts (
  id               uuid primary key default gen_random_uuid(),
  contact_type     contact_type not null default 'student',
  full_name        text not null,
  email            text,
  phone            text,
  email_normalized text generated always as (nullif(lower(btrim(email)),'')) stored,
  phone_normalized text generated always as (normalize_phone(phone)) stored,
  city             text,
  state            text,
  organization_id  uuid references organizations(id) on delete set null,
  college_or_company text,           -- free text for students/professionals
  designation      text,
  department       text,
  qualification    text,
  graduation_year  int check (graduation_year between 1990 and 2100),
  created_by       uuid references profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint contacts_has_identifier check (email is not null or phone is not null)
);
-- Duplicate detection at the database level
create unique index contacts_email_uq on contacts (email_normalized) where email_normalized is not null;
create unique index contacts_phone_uq on contacts (phone_normalized) where phone_normalized is not null;
create index contacts_org_idx  on contacts (organization_id);
create index contacts_name_idx on contacts (lower(full_name));

-- ───────── Catalogue ─────────
create table lead_sources (
  id        uuid primary key default gen_random_uuid(),
  name      text not null unique,
  is_active boolean not null default true
);

create table services (
  id            uuid primary key default gen_random_uuid(),
  name          text not null unique,
  service_type  service_type not null,
  price         numeric(12,2) not null default 0 check (price >= 0),
  duration_text text,
  description   text,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

-- ───────── Marketing ─────────
create table campaigns (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  channel    text,
  status     campaign_status not null default 'draft',
  start_date date,
  end_date   date,
  budget     numeric(12,2) check (budget >= 0),
  owner_id   uuid references profiles(id) on delete set null,
  notes      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);

-- ───────── Leads (B2C) ─────────
create sequence lead_code_seq start 1;

create table leads (
  id                 uuid primary key default gen_random_uuid(),
  lead_code          text not null unique default ('LC-' || lpad(nextval('lead_code_seq')::text, 6, '0')),
  contact_id         uuid not null references contacts(id) on delete restrict,
  category           lead_category not null default 'student',
  service_id         uuid references services(id) on delete set null,
  source_id          uuid references lead_sources(id) on delete set null,
  campaign_id        uuid references campaigns(id) on delete set null,
  assigned_to        uuid references profiles(id) on delete set null,
  status             lead_status not null default 'new',
  priority           priority_level not null default 'medium',
  last_contacted_at  timestamptz,
  next_follow_up_at  timestamptz,
  notes              text,
  created_by         uuid references profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index leads_contact_idx   on leads (contact_id);
create index leads_assigned_idx  on leads (assigned_to, status);
create index leads_status_idx    on leads (status);
create index leads_followup_idx  on leads (next_follow_up_at) where next_follow_up_at is not null;
create index leads_source_idx    on leads (source_id);
create index leads_created_idx   on leads (created_at desc);

create table lead_assignments (
  id          bigint generated always as identity primary key,
  lead_id     uuid not null references leads(id) on delete cascade,
  assigned_to uuid references profiles(id) on delete set null,
  assigned_by uuid references profiles(id) on delete set null,
  assigned_at timestamptz not null default now()
);
create index lead_assignments_lead_idx on lead_assignments (lead_id, assigned_at desc);

-- ───────── Deals (B2B partnerships) ─────────
create table deals (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  deal_type       deal_type not null default 'workshop',
  organization_id uuid not null references organizations(id) on delete restrict,
  contact_id      uuid references contacts(id) on delete set null,
  owner_id        uuid references profiles(id) on delete set null,
  stage           b2b_stage not null default 'target_identified',
  value           numeric(12,2) check (value >= 0),
  expected_close  date,
  next_follow_up_at timestamptz,
  notes           text,
  created_by      uuid references profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index deals_org_idx   on deals (organization_id);
create index deals_owner_idx on deals (owner_id, stage);

-- ───────── Activities & tasks ─────────
create table activities (
  id            uuid primary key default gen_random_uuid(),
  activity_type activity_type not null,
  subject       text,
  body          text,
  outcome       text,
  lead_id       uuid references leads(id) on delete cascade,
  deal_id       uuid references deals(id) on delete cascade,
  contact_id    uuid references contacts(id) on delete cascade,
  performed_by  uuid references profiles(id) on delete set null,
  occurred_at   timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  constraint activities_has_subject_entity check (lead_id is not null or deal_id is not null or contact_id is not null)
);
create index activities_lead_idx on activities (lead_id, occurred_at desc);
create index activities_deal_idx on activities (deal_id, occurred_at desc);
create index activities_user_idx on activities (performed_by, occurred_at desc);

create table tasks (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  description  text,
  due_at       timestamptz,
  status       task_status not null default 'open',
  priority     priority_level not null default 'medium',
  assigned_to  uuid references profiles(id) on delete set null,
  lead_id      uuid references leads(id) on delete cascade,
  deal_id      uuid references deals(id) on delete cascade,
  completed_at timestamptz,
  created_by   uuid references profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index tasks_assignee_idx on tasks (assigned_to, status, due_at);

-- ───────── Webinars & consultations ─────────
create table webinars (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  scheduled_at timestamptz not null,
  duration_minutes int check (duration_minutes > 0),
  host_id     uuid references profiles(id) on delete set null,
  campaign_id uuid references campaigns(id) on delete set null,
  capacity    int check (capacity > 0),
  join_url    text,
  status      webinar_status not null default 'scheduled',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table webinar_registrations (
  id          uuid primary key default gen_random_uuid(),
  webinar_id  uuid not null references webinars(id) on delete cascade,
  contact_id  uuid not null references contacts(id) on delete cascade,
  lead_id     uuid references leads(id) on delete set null,
  status      reg_status not null default 'registered',
  registered_at timestamptz not null default now(),
  unique (webinar_id, contact_id)
);

create table consultations (
  id            uuid primary key default gen_random_uuid(),
  lead_id       uuid not null references leads(id) on delete cascade,
  consultant_id uuid references profiles(id) on delete set null,
  scheduled_at  timestamptz not null,
  duration_minutes int not null default 30 check (duration_minutes > 0),
  status        consult_status not null default 'scheduled',
  meeting_url   text,
  outcome_notes text,
  created_by    uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index consultations_consultant_idx on consultations (consultant_id, scheduled_at);
create index consultations_lead_idx on consultations (lead_id);

-- ───────── Enrollments & payments ─────────
create table enrollments (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid not null references leads(id) on delete restrict,
  contact_id  uuid not null references contacts(id) on delete restrict,
  service_id  uuid not null references services(id) on delete restrict,
  fee_agreed  numeric(12,2) not null check (fee_agreed >= 0),
  status      enroll_status not null default 'active',
  enrolled_at timestamptz not null default now(),
  created_by  uuid references profiles(id) on delete set null,
  updated_at  timestamptz not null default now()
);
create index enrollments_lead_idx on enrollments (lead_id);

create table payments (
  id            uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references enrollments(id) on delete restrict,
  amount        numeric(12,2) not null check (amount > 0),
  currency      char(3) not null default 'INR',
  status        payment_status not null default 'pending',
  method        text,
  reference     text,
  due_date      date,
  paid_at       timestamptz,
  recorded_by   uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (status <> 'paid' or paid_at is not null)
);
create index payments_enrollment_idx on payments (enrollment_id);
create index payments_status_due_idx on payments (status, due_date);

-- ───────── Notifications, consent, audit, imports ─────────
create table notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  type        text not null,
  title       text not null,
  body        text,
  entity_type text,
  entity_id   uuid,
  -- Idempotency: automations insert with a deterministic key; duplicates are rejected.
  dedupe_key  text unique,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on notifications (user_id, read_at, created_at desc);

create table communication_consents (
  id          uuid primary key default gen_random_uuid(),
  contact_id  uuid not null references contacts(id) on delete cascade,
  channel     consent_channel not null,
  status      consent_status not null,
  source      text,
  recorded_by uuid references profiles(id) on delete set null,
  recorded_at timestamptz not null default now()
);
create index consents_contact_idx on communication_consents (contact_id, channel, recorded_at desc);

create table audit_logs (
  id         bigint generated always as identity primary key,
  table_name text not null,
  record_id  text,
  action     text not null,
  old_data   jsonb,
  new_data   jsonb,
  actor_id   uuid,
  at         timestamptz not null default now()
);
create index audit_table_idx on audit_logs (table_name, record_id, at desc);

create table import_jobs (
  id            uuid primary key default gen_random_uuid(),
  file_name     text not null,
  target        text not null default 'leads',
  status        import_status not null default 'previewed',
  total_rows    int not null default 0,
  imported_rows int not null default 0,
  duplicate_rows int not null default 0,
  error_rows    int not null default 0,
  column_mapping jsonb,
  created_by    uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);

create table import_errors (
  id         bigint generated always as identity primary key,
  job_id     uuid not null references import_jobs(id) on delete cascade,
  row_number int not null,
  message    text not null,
  raw_row    jsonb
);

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['profiles','organizations','contacts','campaigns','leads','deals','tasks','webinars','consultations','enrollments','payments']
  loop
    execute format('create trigger trg_%1$s_updated before update on %1$s for each row execute function set_updated_at()', t);
  end loop;
end $$;
