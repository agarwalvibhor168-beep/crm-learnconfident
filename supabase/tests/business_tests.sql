-- Business-logic tests (ingestion, lifecycle sync, automations, dashboard). Run after seed.
begin;
do $$
declare
  s1  uuid := '00000000-0000-0000-0000-000000000004';
  me  uuid := '00000000-0000-0000-0000-000000000007';
  fin uuid := '00000000-0000-0000-0000-000000000010';
  su  uuid := '00000000-0000-0000-0000-000000000001';
  res jsonb; n bigint; n_before bigint; n_after bigint; ok boolean; lid uuid; eid uuid; st lead_status; stats jsonb; exp bigint;
begin
  -- ── ingestion as trusted server (webhook path)
  res := ingest_leads('[{"full_name":"Test Lead","email":"Test.Lead@Example.test","phone":"+91 90000-11111","source":"Instagram","service":"Data Analytics Career Track","category":"fresher","consent":"yes"},
                       {"full_name":"Dup Person","phone":"09000011111"},
                       {"full_name":"Bad Email","email":"nope"},
                       {"full_name":"No Contact"},
                       {"full_name":"Odd Source","email":"odd@example.test","source":"Billboard"}]'::jsonb);
  assert (res->>'created')::int = 2 and (res->>'duplicates')::int = 1 and (res->>'errors')::int = 2, 'ingest counts: ' || res::text;
  select count(*) into n from leads l join contacts c on c.id = l.contact_id where c.email = 'odd@example.test' and l.notes like '%Source (unmatched): Billboard%';
  assert n = 1, 'unmatched source preserved in notes';
  select count(*) into n from communication_consents cc join contacts c on c.id = cc.contact_id where c.email = 'test.lead@example.test' and status = 'granted';
  assert n = 2, 'consent recorded for email+whatsapp';
  raise notice 'PASS ingestion (server)';

  -- ── ingestion as sales executive self-assigns; finance is refused; anon is refused
  perform set_config('request.jwt.claims', json_build_object('sub', s1)::text, true);
  set local role authenticated;
  res := ingest_leads('[{"full_name":"Own Lead","email":"own@example.test"}]'::jsonb);
  select count(*) into n from leads l join contacts c on c.id = l.contact_id where c.email = 'own@example.test' and l.assigned_to = s1;
  assert n = 1, 'sales exec lead self-assigned';
  res := check_duplicates('[{"email":"OWN@example.test"},{"email":"fresh@example.test"}]'::jsonb);
  assert jsonb_array_length(res) = 1, 'check_duplicates flags only the duplicate';
  begin perform run_automations(); ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'non-admin cannot run automations';
  reset role;

  perform set_config('request.jwt.claims', json_build_object('sub', fin)::text, true);
  set local role authenticated;
  begin perform ingest_leads('[{"full_name":"X","email":"x@example.test"}]'::jsonb); ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'finance cannot ingest leads';
  reset role;
  set local role anon;
  begin perform ingest_leads('[{"full_name":"X","email":"x@example.test"}]'::jsonb); ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon cannot call ingest_leads';
  reset role;
  raise notice 'PASS ingestion (roles)';

  perform set_config('request.jwt.claims', '', true);  -- back to trusted server context
  -- ── lifecycle: consultation, enrollment, payment
  select l.id into lid from leads l where l.status = 'qualified' limit 1;
  insert into consultations (lead_id, consultant_id, scheduled_at, created_by) values (lid, '00000000-0000-0000-0000-000000000009', now() + interval '3 hours', su);
  select status into st from leads where id = lid; assert st = 'consultation_scheduled', 'consultation moves lead';
  insert into enrollments (lead_id, contact_id, service_id, fee_agreed, created_by)
    select lid, contact_id, (select id from services limit 1), 1000, su from leads where id = lid returning id into eid;
  select status into st from leads where id = lid; assert st = 'payment_pending', 'enrollment → payment_pending';
  insert into payments (enrollment_id, amount, status, paid_at, recorded_by) values (eid, 400, 'paid', now(), su);
  select status into st from leads where id = lid; assert st = 'payment_pending', 'partial payment keeps pending';
  insert into payments (enrollment_id, amount, status, paid_at, recorded_by) values (eid, 600, 'paid', now(), su);
  select status into st from leads where id = lid; assert st = 'converted', 'full payment converts';
  raise notice 'PASS lifecycle sync';

  -- ── automations: idempotent
  insert into tasks (title, due_at, assigned_to, created_by) values ('Overdue thing', now() - interval '2 days', s1, su);
  insert into payments (enrollment_id, amount, status, due_date, recorded_by)
    select id, 50, 'pending', current_date - 1, fin from enrollments limit 1;
  res := run_automations();
  select count(*) into n_before from notifications;
  assert (res->>'task_overdue')::int >= 1, 'overdue task notified: ' || res::text;
  assert (res->>'payment_followups')::int >= 1, 'payment follow-up notified';
  assert (res->>'consultation_reminders')::int >= 1, 'consultation reminder notified';
  res := run_automations();
  select count(*) into n_after from notifications;
  assert n_after = n_before, 'second run creates no duplicate notifications (' || n_before || ' vs ' || n_after || ')';
  assert (res->>'auto_assigned')::int = 0, 'nothing left to auto-assign on second run';
  select count(*) into n from message_outbox where template = 'consultation_reminder'; n_before := n;
  perform run_automations();
  select count(*) into n from message_outbox where template = 'consultation_reminder';
  assert n = n_before, 'outbox deduped';
  raise notice 'PASS automations idempotent';

  -- auto-assign: unassigned marketing leads get an executive
  select count(*) into n from leads where assigned_to is null and status not in ('converted','lost');
  assert n = 0, 'no unassigned active leads after automation';

  -- ── webinar registration → outbox honours consent
  insert into webinar_registrations (webinar_id, contact_id)
    select (select id from webinars limit 1), c.id from contacts c where c.email = 'test.lead@example.test';
  insert into webinar_registrations (webinar_id, contact_id)
    select (select id from webinars limit 1), c.id from contacts c where c.email = 'odd@example.test';
  select count(*) into n from message_outbox where template = 'webinar_confirmation' and status = 'queued'; assert n = 1, 'consented contact queued';
  select count(*) into n from message_outbox where template = 'webinar_confirmation' and status = 'blocked_no_consent'; assert n = 1, 'no-consent contact blocked';
  raise notice 'PASS outbox consent';

  -- ── dashboard stats match RLS-scoped counts
  perform set_config('request.jwt.claims', json_build_object('sub', s1)::text, true);
  set local role authenticated;
  stats := dashboard_stats();
  select count(*) into exp from leads;
  assert (stats->>'total_leads')::bigint = exp and exp > 0, 'dashboard total matches visible leads';
  select count(*) into n from employee_performance(); assert n = 1, 'sales exec sees only own performance row';
  reset role;
  raise notice 'PASS dashboard scoping';
end $$;
rollback;
