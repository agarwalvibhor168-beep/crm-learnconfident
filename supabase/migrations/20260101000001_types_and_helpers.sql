-- LearnConfident CRM · Migration 1: extensions, enums, generic helpers
create extension if not exists pgcrypto;

create type app_role as enum (
  'super_admin','business_admin','sales_manager','sales_executive',
  'marketing_manager','marketing_executive','partnership_manager',
  'career_consultant','finance_executive'
);

create type contact_type     as enum ('student','professional','placement_officer','faculty','hr','other');
create type org_type         as enum ('college','corporate');
create type lead_category    as enum ('fresher','student','working_professional','other');
-- B2C pipeline stages (leads.status is the single source of truth for the B2C Kanban)
create type lead_status      as enum ('new','contacted','qualified','interested','consultation_scheduled','payment_pending','converted','lost','nurture');
-- B2B pipeline stages (deals.stage drives the B2B Kanban)
create type b2b_stage        as enum ('target_identified','contact_identified','outreach_initiated','meeting_scheduled','proposal_shared','negotiation','partnership_won','lost','on_hold');
create type priority_level   as enum ('low','medium','high','urgent');
create type activity_type    as enum ('call','email','whatsapp','meeting','note','status_change','assignment','system');
create type task_status      as enum ('open','done','cancelled');
create type service_type     as enum ('course','consultation','workshop','training','webinar','other');
create type campaign_status  as enum ('draft','active','paused','completed');
create type webinar_status   as enum ('scheduled','completed','cancelled');
create type reg_status       as enum ('registered','attended','no_show','cancelled');
create type consult_status   as enum ('scheduled','completed','cancelled','no_show','rescheduled');
create type enroll_status    as enum ('active','completed','dropped','refunded');
create type payment_status   as enum ('pending','paid','failed','refunded');
create type consent_channel  as enum ('email','sms','whatsapp','call');
create type consent_status   as enum ('granted','revoked');
create type deal_type        as enum ('workshop','training_program','placement_partnership','curriculum_partnership','corporate_training','other');
create type import_status    as enum ('previewed','processing','completed','failed');

-- Phone normalisation (India-first): digits only, canonical form 91XXXXXXXXXX
create or replace function normalize_phone(p text) returns text
language sql immutable as $$
  select case
    when p is null or btrim(p) = '' then null
    else (
      with d as (select regexp_replace(p, '\D', '', 'g') as v)
      select case
        when length(v) = 10 then '91' || v
        when length(v) = 11 and left(v,1) = '0' then '91' || substr(v,2)
        else nullif(v,'')
      end from d
    )
  end
$$;

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
