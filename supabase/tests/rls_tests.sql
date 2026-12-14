-- RLS / trigger test suite. Run after migrations + seed:  psql -v ON_ERROR_STOP=1 -f supabase/tests/rls_tests.sql
-- Every ASSERT failing aborts the run. Works on plain Postgres (with stub) or `supabase start`.
begin;
do $$
declare
  su  uuid := '00000000-0000-0000-0000-000000000001';
  sm  uuid := '00000000-0000-0000-0000-000000000003';
  s1  uuid := '00000000-0000-0000-0000-000000000004';
  s2  uuid := '00000000-0000-0000-0000-000000000005';
  mm  uuid := '00000000-0000-0000-0000-000000000006';
  me  uuid := '00000000-0000-0000-0000-000000000007';
  pm  uuid := '00000000-0000-0000-0000-000000000008';
  cc  uuid := '00000000-0000-0000-0000-000000000009';
  fin uuid := '00000000-0000-0000-0000-000000000010';
  n bigint; n2 bigint; expected bigint; lid uuid; lid2 uuid; ok boolean; st lead_status;
begin
  -- ── sanity on seed (as table owner)
  select count(*) into n from leads;               assert n = 40, 'seed: 40 leads, got ' || n;
  assert normalize_phone('+91 98765-43210') = '919876543210', 'phone norm +91';
  assert normalize_phone('09876543210')     = '919876543210', 'phone norm 0-prefix';
  assert normalize_phone('9876543210')      = '919876543210', 'phone norm 10 digit';
  raise notice 'PASS seed + phone normalisation';

  -- ── admin sees everything
  perform set_config('request.jwt.claims', json_build_object('sub', su)::text, true);
  set local role authenticated;
  select count(*) into n from leads; assert n = 40, 'super_admin sees all leads';
  select count(*) into n from audit_logs; assert n > 0, 'admin can read audit logs';
  reset role;
  raise notice 'PASS admin visibility';

  -- ── sales executive sees only own assigned leads
  select count(*) into expected from leads where assigned_to = s1;
  perform set_config('request.jwt.claims', json_build_object('sub', s1)::text, true);
  set local role authenticated;
  select count(*) into n from leads; assert n = expected and n > 0 and n < 40, 'sales1 sees only own leads: ' || n;
  select count(*) into n from leads where assigned_to = s2; assert n = 0, 'sales1 cannot see sales2 leads';
  select count(*) into n from audit_logs; assert n = 0, 'sales exec cannot read audit logs';
  -- cannot reassign own lead
  select id into lid from leads limit 1;
  begin update leads set assigned_to = s2 where id = lid; ok := false;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'sales exec must not reassign leads';
  -- cannot self-promote
  begin update profiles set role = 'super_admin' where id = s1; ok := false;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'sales exec must not change own role';
  -- cannot write payments
  begin insert into payments (enrollment_id, amount, recorded_by) select id, 100, s1 from enrollments limit 1; ok := false;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'sales exec must not insert payments';
  reset role;
  raise notice 'PASS sales executive scoping';

  -- ── logging a call stamps last_contacted_at and moves new → contacted
  select l.id into lid from leads l where l.assigned_to = s1 and l.status = 'new' limit 1;
  assert lid is not null, 'seed should have a new lead for sales1';
  perform set_config('request.jwt.claims', json_build_object('sub', s1)::text, true);
  set local role authenticated;
  insert into activities (activity_type, subject, lead_id, performed_by) values ('call','Intro call', lid, s1);
  select status into st from leads where id = lid; assert st = 'contacted', 'status should auto-move to contacted';
  select count(*) into n from leads where id = lid and last_contacted_at is not null; assert n = 1, 'last_contacted_at set';
  select count(*) into n from activities where lead_id = lid and activity_type = 'status_change'; assert n = 1, 'status change logged in timeline';
  reset role;
  raise notice 'PASS activity triggers';

  -- ── manager reassigns → assignment history + exactly one notification (idempotent key)
  perform set_config('request.jwt.claims', json_build_object('sub', sm)::text, true);
  set local role authenticated;
  update leads set assigned_to = s2 where id = lid;
  reset role;
  select count(*) into n from notifications where user_id = s2 and type = 'lead_assigned' and entity_id = lid; assert n = 1, 'one notification';
  select count(*) into n from lead_assignments where lead_id = lid and assigned_to = s2; assert n = 1, 'assignment history';
  begin insert into notifications (user_id, type, title, dedupe_key)
        select user_id, type, title, dedupe_key from notifications where entity_id = lid limit 1; ok := false;
  exception when unique_violation then ok := true; end;
  assert ok, 'duplicate notification key rejected';
  raise notice 'PASS assignment + notification dedupe';

  raise notice 'PASS first block';
end $$;
rollback;

begin;
do $$
declare
  su  uuid := '00000000-0000-0000-0000-000000000001';
  s1  uuid := '00000000-0000-0000-0000-000000000004';
  me  uuid := '00000000-0000-0000-0000-000000000007';
  mm  uuid := '00000000-0000-0000-0000-000000000006';
  pm  uuid := '00000000-0000-0000-0000-000000000008';
  cc  uuid := '00000000-0000-0000-0000-000000000009';
  fin uuid := '00000000-0000-0000-0000-000000000010';
  n bigint; ok boolean; ph text; em text;
begin
  -- duplicate detection
  select phone, email into ph, em from contacts where email = 'student1@example.test';
  perform set_config('request.jwt.claims', json_build_object('sub', me)::text, true);
  set local role authenticated;
  begin insert into contacts (full_name, phone, created_by) values ('Dup Phone', '+91 ' || substr(ph,1,5) || '-' || substr(ph,6), me); ok := false;
  exception when unique_violation then ok := true; end;
  assert ok, 'duplicate phone (different format) rejected';
  begin insert into contacts (full_name, email, created_by) values ('Dup Email', upper(em), me); ok := false;
  exception when unique_violation then ok := true; end;
  assert ok, 'duplicate email (different case) rejected';
  -- marketing exec cannot edit leads
  begin update leads set priority = 'urgent'; get diagnostics n = row_count; ok := (n = 0);
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'marketing exec must not update leads';
  reset role;
  raise notice 'PASS duplicate detection + marketing limits';

  -- partnership manager: no leads, sees B2B
  perform set_config('request.jwt.claims', json_build_object('sub', pm)::text, true);
  set local role authenticated;
  select count(*) into n from leads;  assert n = 0, 'partnership manager sees no B2C leads';
  select count(*) into n from deals;  assert n = 2, 'partnership manager sees deals';
  select count(*) into n from contacts where contact_type in ('placement_officer','hr'); assert n = 2, 'sees B2B contacts';
  select count(*) into n from contacts where contact_type = 'student'; assert n = 0, 'no student contacts';
  reset role;
  raise notice 'PASS partnership manager scoping';

  -- career consultant: only leads with their consultations
  perform set_config('request.jwt.claims', json_build_object('sub', cc)::text, true);
  set local role authenticated;
  select count(*) into n from leads; assert n = (select count(*) from consultations) and n > 0, 'consultant sees only consulted leads';
  select count(*) into n from payments; assert n = 0, 'consultant sees no payments';
  reset role;
  raise notice 'PASS consultant scoping';

  -- finance: reads leads, records payments, cannot edit leads
  perform set_config('request.jwt.claims', json_build_object('sub', fin)::text, true);
  set local role authenticated;
  select count(*) into n from leads; assert n = 40, 'finance reads leads';
  select count(*) into n from payments; assert n > 0, 'finance sees payments';
  begin update leads set priority = 'low'; get diagnostics n = row_count; ok := (n = 0);
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'finance must not update leads';
  insert into payments (enrollment_id, amount, recorded_by) select id, 500, fin from enrollments limit 1;
  reset role;
  raise notice 'PASS finance scoping';

  -- inactive user sees nothing
  perform set_config('request.jwt.claims', '', true);  -- trusted server context
  update profiles set is_active = false where id = s1;
  perform set_config('request.jwt.claims', json_build_object('sub', s1)::text, true);
  set local role authenticated;
  select count(*) into n from leads;    assert n = 0, 'inactive user sees no leads';
  select count(*) into n from profiles; assert n = 0, 'inactive user sees no profiles';
  reset role;
  raise notice 'PASS inactive user locked out';

  -- anon has no table access
  set local role anon;
  begin perform 1 from leads; ok := false; exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon denied';
  reset role;
  raise notice 'PASS anon denied';
end $$;
rollback;
