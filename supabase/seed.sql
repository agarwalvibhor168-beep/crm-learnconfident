-- DEVELOPMENT SEED DATA — entirely fictional. NEVER run against production.
-- All dev users share the password: Dev@12345

do $$
declare
  pw text := crypt('Dev@12345', gen_salt('bf'));
  u record;
begin
  for u in select * from (values
    ('00000000-0000-0000-0000-000000000001'::uuid,'superadmin@learnconfident.test','Aarav Admin','super_admin'::app_role),
    ('00000000-0000-0000-0000-000000000002','bizadmin@learnconfident.test','Bhavna Business','business_admin'),
    ('00000000-0000-0000-0000-000000000003','salesmgr@learnconfident.test','Chetan Sales','sales_manager'),
    ('00000000-0000-0000-0000-000000000004','sales1@learnconfident.test','Divya Seller','sales_executive'),
    ('00000000-0000-0000-0000-000000000005','sales2@learnconfident.test','Esha Seller','sales_executive'),
    ('00000000-0000-0000-0000-000000000006','mktmgr@learnconfident.test','Farhan Marketing','marketing_manager'),
    ('00000000-0000-0000-0000-000000000007','mkt1@learnconfident.test','Gauri Marketing','marketing_executive'),
    ('00000000-0000-0000-0000-000000000008','partner@learnconfident.test','Harsh Partnerships','partnership_manager'),
    ('00000000-0000-0000-0000-000000000009','consultant@learnconfident.test','Isha Consultant','career_consultant'),
    ('00000000-0000-0000-0000-000000000010','finance@learnconfident.test','Jatin Finance','finance_executive')
  ) as t(id,email,name,role)
  loop
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change, email_change_token_new)
    values (u.id, '00000000-0000-0000-0000-000000000000','authenticated','authenticated', u.email, pw, now(),
            '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.name), now(), now(), '', '', '', '')
    on conflict (id) do nothing;

    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text, 'email',
            jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now())
    on conflict do nothing;

    update profiles set role = u.role, is_active = true, full_name = u.name where id = u.id;
  end loop;
  update profiles set manager_id = '00000000-0000-0000-0000-000000000003'
   where id in ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000005');
end $$;

insert into lead_sources (name) values
 ('Instagram'),('LinkedIn'),('Google Form'),('Webinar'),('Referral'),('College Event'),('Website'),('WhatsApp');

insert into services (name, service_type, price, duration_text) values
 ('Data Analytics Career Track','course',24999,'4 months'),
 ('Full-Stack Placement Program','course',34999,'6 months'),
 ('Resume & LinkedIn Makeover','other',1999,'1 week'),
 ('One-to-One Career Consultation','consultation',999,'45 min'),
 ('Campus Placement Readiness Workshop','workshop',60000,'2 days'),
 ('Corporate Upskilling Program','training',150000,'8 weeks');

insert into campaigns (name, channel, status, start_date, budget, owner_id) values
 ('Placement Season Instagram Push','Instagram','active', current_date - 30, 40000,'00000000-0000-0000-0000-000000000007'),
 ('Fresher Webinar Series','Webinar','active', current_date - 14, 15000,'00000000-0000-0000-0000-000000000006');

insert into webinars (title, scheduled_at, duration_minutes, host_id, campaign_id, capacity)
select 'Breaking into Data Analytics', now() + interval '5 days', 60,'00000000-0000-0000-0000-000000000009', id, 200
from campaigns where name = 'Fresher Webinar Series';

insert into organizations (org_type, name, city, state, created_by) values
 ('college','Riverdale Institute of Technology','Pune','Maharashtra','00000000-0000-0000-0000-000000000008'),
 ('college','Lakeview Engineering College','Jaipur','Rajasthan','00000000-0000-0000-0000-000000000008'),
 ('corporate','Northwind Infotech Pvt Ltd','Bengaluru','Karnataka','00000000-0000-0000-0000-000000000008');

-- B2B contacts and deals
insert into contacts (contact_type, full_name, email, phone, organization_id, designation, created_by)
select 'placement_officer','Prof. Meera Kulkarni','tpo@riverdale.test','9000000001', id,'Training & Placement Officer','00000000-0000-0000-0000-000000000008'
from organizations where name like 'Riverdale%';
insert into contacts (contact_type, full_name, email, phone, organization_id, designation, created_by)
select 'hr','Rohan Nair','rohan.nair@northwind.test','9000000002', id,'HR Manager','00000000-0000-0000-0000-000000000008'
from organizations where name like 'Northwind%';

insert into deals (title, deal_type, organization_id, contact_id, owner_id, stage, value, created_by)
select 'Placement Readiness Workshop – Riverdale','workshop', o.id, c.id,'00000000-0000-0000-0000-000000000008','meeting_scheduled',60000,'00000000-0000-0000-0000-000000000008'
from organizations o join contacts c on c.organization_id=o.id where o.name like 'Riverdale%';
insert into deals (title, deal_type, organization_id, contact_id, owner_id, stage, value, created_by)
select 'Upskilling Program – Northwind','corporate_training', o.id, c.id,'00000000-0000-0000-0000-000000000008','proposal_shared',150000,'00000000-0000-0000-0000-000000000008'
from organizations o join contacts c on c.organization_id=o.id where o.name like 'Northwind%';

-- 40 fictional B2C leads
with firsts as (select array['Ananya','Rahul','Priya','Karan','Sneha','Vikram','Neha','Arjun','Pooja','Rohit'] a),
     lasts  as (select array['Sharma','Verma','Iyer','Reddy','Gupta','Mehta','Das','Khan','Joshi','Patel'] a),
     cities as (select array['Pune','Jaipur','Bengaluru','Delhi','Lucknow','Hyderabad'] a)
insert into contacts (contact_type, full_name, email, phone, city, college_or_company, qualification, graduation_year, created_by)
select case when n % 5 = 0 then 'professional'::contact_type else 'student'::contact_type end,
       f.a[1 + n % 10] || ' ' || l.a[1 + (n/3) % 10],
       'student' || n || '@example.test',
       '98' || lpad((10000000 + n * 7919)::text, 8, '0'),
       c.a[1 + n % 6],
       case when n % 5 = 0 then 'Fictional Corp ' || n else 'Fictional College ' || (n % 4) end,
       case when n % 2 = 0 then 'B.Tech CSE' else 'BBA' end,
       2024 + n % 3,
       '00000000-0000-0000-0000-000000000007'
from generate_series(1,40) n, firsts f, lasts l, cities c;

insert into leads (contact_id, category, service_id, source_id, campaign_id, assigned_to, status, priority, next_follow_up_at, created_by, created_at)
select c.id,
       case when c.contact_type='professional' then 'working_professional'::lead_category else 'student'::lead_category end,
       (select id from services order by name offset (rn % 4) limit 1),
       (select id from lead_sources order by name offset (rn % 8) limit 1),
       (select id from campaigns order by name offset (rn % 2) limit 1),
       case when rn % 3 = 0 then '00000000-0000-0000-0000-000000000004'::uuid
            when rn % 3 = 1 then '00000000-0000-0000-0000-000000000005'::uuid end,
       (array['new','contacted','qualified','interested','consultation_scheduled','payment_pending','converted','lost','nurture'])[1 + rn % 9]::lead_status,
       (array['low','medium','high','urgent'])[1 + rn % 4]::priority_level,
       now() + ((rn % 7) - 2) * interval '1 day',
       '00000000-0000-0000-0000-000000000007',
       now() - (rn % 20) * interval '1 day'
from (select c.*, row_number() over (order by c.created_at, c.email) rn
      from contacts c where c.email like 'student%@example.test') c;

-- Consultations, enrollments, payments for converted / payment-pending leads
insert into consultations (lead_id, consultant_id, scheduled_at, status, created_by)
select id,'00000000-0000-0000-0000-000000000009', now() + interval '2 days','scheduled','00000000-0000-0000-0000-000000000003'
from leads where status = 'consultation_scheduled';

insert into enrollments (lead_id, contact_id, service_id, fee_agreed, created_by)
select l.id, l.contact_id, l.service_id, s.price,'00000000-0000-0000-0000-000000000003'
from leads l join services s on s.id = l.service_id where l.status in ('converted','payment_pending');

insert into payments (enrollment_id, amount, status, method, paid_at, due_date, recorded_by)
select e.id, e.fee_agreed, case when l.status='converted' then 'paid'::payment_status else 'pending' end,
       'UPI', case when l.status='converted' then now() end, current_date + 3,'00000000-0000-0000-0000-000000000010'
from enrollments e join leads l on l.id = e.lead_id;

insert into tasks (title, due_at, assigned_to, lead_id, created_by)
select 'Follow up with ' || c.full_name, l.next_follow_up_at, l.assigned_to, l.id,'00000000-0000-0000-0000-000000000003'
from leads l join contacts c on c.id=l.contact_id where l.assigned_to is not null and l.status in ('contacted','qualified','interested');
