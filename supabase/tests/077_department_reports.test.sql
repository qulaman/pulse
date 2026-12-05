-- The briefs and the reports after the departments (20261201120000_department_reports, D-191, D-223,
-- D-224, D-226, D-230).
-- 1. The morning brief: a head hears «отдел: N ждут решения» — what waits for him as the nearest
--    head (task_owner): a group's work is the group head's, a department without a head is nobody's
--    brief, another company's row is never counted; a task his person does through a subtask is not
--    his work of the day, the person's subtask is counted to the person; an employee and a company
--    without departments hear what they heard before. The words in every new form; the seven
--    arguments of before give the same words.
-- 2. The reports: the work handed up from a subtask is its person's — «принял», «сдал», «закрыто»,
--    «в срок» and the day's tasks of the holder leave it out, down a chain of two departments too;
--    the head's own work stays his; a hand-in crossed by the person's (20261201110000) is read as the
--    rating reads it; the day and the period give one answer, and the inline rule equals task_echo on
--    work handed in. Only the director reads them; another company's people are in nobody's report.
-- 3. The wall's feed: one order — one «Новая задача»: a subtask writes none, born sent, published in
--    the morning or sent again after «Не могу»; a department's own task still does.
-- 4. The word given at night — «Делегировать», a head's pass, the director's «Передать» — rides in
--    the morning push; by day once; a task given without a word and another company's are untouched.
-- 5. The ticks live through every company of the database.
-- Own fixtures: company A (window 08:00–21:00) — director DA, kiosk TA, D1 (head M1: E1) with D2
-- under it (head M2: E2), D3 without a head (E4), E3 without a department; company B — director DB,
-- DB1 (head MB: EB), two headless departments in a circle; company C (no departments) — DC, EC;
-- company R (window all day) — director DR, RD1 (head MR: ER) with RD2 under it (head GR: FR);
-- company N (now is night for it) — director DN, ND1 (head MN: EN), PN without a department.
begin;
select plan(87);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
create temp table d077 as
select (now() at time zone 'Asia/Aqtobe')::date as today,
       (((now() at time zone 'Asia/Aqtobe')::date + time '08:30') at time zone 'Asia/Aqtobe') as at;
grant select on d077 to public;

insert into companies (id, name, settings)
select x.id, x.name, x.settings
  from (values
    ('07700000-0000-0000-0000-000000000a00'::uuid, 'pgtap-077 Компания A',
     '{"delivery_window": {"from": "08:00", "to": "21:00"}, "daily_report": {"workdays": [1, 2, 3, 4, 5, 6, 7]}}'::jsonb),
    ('07700000-0000-0000-0000-000000000b00'::uuid, 'pgtap-077 Компания B',
     '{"delivery_window": {"from": "08:00", "to": "21:00"}, "daily_report": {"workdays": [1, 2, 3, 4, 5, 6, 7]}}'::jsonb),
    ('07700000-0000-0000-0000-000000000c00'::uuid, 'pgtap-077 Компания C',
     '{"delivery_window": {"from": "08:00", "to": "21:00"}, "daily_report": {"workdays": [1, 2, 3, 4, 5, 6, 7]}}'::jsonb),
    ('07700000-0000-0000-0000-000000000e00'::uuid, 'pgtap-077 Компания R',
     '{"delivery_window": {"from": "00:00", "to": "23:59"}, "daily_report": {"workdays": [1, 2, 3, 4, 5, 6, 7]}}'::jsonb),
    ('07700000-0000-0000-0000-000000000f00'::uuid, 'pgtap-077 Компания N',
     jsonb_build_object('delivery_window', jsonb_build_object(
       'from', to_char((now() at time zone 'Asia/Aqtobe') + interval '2 hours', 'HH24:MI'),
       'to',   to_char((now() at time zone 'Asia/Aqtobe') + interval '3 hours', 'HH24:MI'))))
  ) x(id, name, settings);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-077-' || u.tag || '@demo.local', now(), now(),
       '', '', '', '', '', '', '', ''
  from (values ('07700000-0000-0000-0000-0000000000a1'::uuid, 'da'), ('07700000-0000-0000-0000-0000000000a2'::uuid, 'm1'),
               ('07700000-0000-0000-0000-0000000000a3'::uuid, 'm2'), ('07700000-0000-0000-0000-0000000000a4'::uuid, 'e1'),
               ('07700000-0000-0000-0000-0000000000a5'::uuid, 'e2'), ('07700000-0000-0000-0000-0000000000a6'::uuid, 'e3'),
               ('07700000-0000-0000-0000-0000000000a7'::uuid, 'e4'), ('07700000-0000-0000-0000-0000000000a9'::uuid, 'ta'),
               ('07700000-0000-0000-0000-0000000000b1'::uuid, 'db'), ('07700000-0000-0000-0000-0000000000b2'::uuid, 'mb'),
               ('07700000-0000-0000-0000-0000000000b3'::uuid, 'eb'),
               ('07700000-0000-0000-0000-0000000000c1'::uuid, 'dc'), ('07700000-0000-0000-0000-0000000000c2'::uuid, 'ec'),
               ('07700000-0000-0000-0000-0000000000e1'::uuid, 'dr'), ('07700000-0000-0000-0000-0000000000e2'::uuid, 'mr'),
               ('07700000-0000-0000-0000-0000000000e3'::uuid, 'er'), ('07700000-0000-0000-0000-0000000000e4'::uuid, 'gr'),
               ('07700000-0000-0000-0000-0000000000e5'::uuid, 'fr'),
               ('07700000-0000-0000-0000-0000000000f1'::uuid, 'dn'), ('07700000-0000-0000-0000-0000000000f2'::uuid, 'mn'),
               ('07700000-0000-0000-0000-0000000000f3'::uuid, 'en'), ('07700000-0000-0000-0000-0000000000f4'::uuid, 'pn')) u(id, tag);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at)
select x.id, x.company, x.name, x.role::user_role, true, 'active', now() - interval '30 days'
  from (values
    ('07700000-0000-0000-0000-0000000000a1'::uuid, '07700000-0000-0000-0000-000000000a00'::uuid, 'pgtap-077 Директор A', 'director'),
    ('07700000-0000-0000-0000-0000000000a2', '07700000-0000-0000-0000-000000000a00', 'pgtap-077 M1', 'manager'),
    ('07700000-0000-0000-0000-0000000000a3', '07700000-0000-0000-0000-000000000a00', 'pgtap-077 M2', 'manager'),
    ('07700000-0000-0000-0000-0000000000a4', '07700000-0000-0000-0000-000000000a00', 'pgtap-077 E1', 'employee'),
    ('07700000-0000-0000-0000-0000000000a5', '07700000-0000-0000-0000-000000000a00', 'pgtap-077 E2', 'employee'),
    ('07700000-0000-0000-0000-0000000000a6', '07700000-0000-0000-0000-000000000a00', 'pgtap-077 E3', 'employee'),
    ('07700000-0000-0000-0000-0000000000a7', '07700000-0000-0000-0000-000000000a00', 'pgtap-077 E4', 'employee'),
    ('07700000-0000-0000-0000-0000000000a9', '07700000-0000-0000-0000-000000000a00', 'pgtap-077 Стена A', 'tv'),
    ('07700000-0000-0000-0000-0000000000b1', '07700000-0000-0000-0000-000000000b00', 'pgtap-077 Директор B', 'director'),
    ('07700000-0000-0000-0000-0000000000b2', '07700000-0000-0000-0000-000000000b00', 'pgtap-077 MB', 'manager'),
    ('07700000-0000-0000-0000-0000000000b3', '07700000-0000-0000-0000-000000000b00', 'pgtap-077 EB', 'employee'),
    ('07700000-0000-0000-0000-0000000000c1', '07700000-0000-0000-0000-000000000c00', 'pgtap-077 Директор C', 'director'),
    ('07700000-0000-0000-0000-0000000000c2', '07700000-0000-0000-0000-000000000c00', 'pgtap-077 EC', 'employee'),
    ('07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-000000000e00', 'pgtap-077 Директор R', 'director'),
    ('07700000-0000-0000-0000-0000000000e2', '07700000-0000-0000-0000-000000000e00', 'Марат pgtap-077 MR', 'manager'),
    ('07700000-0000-0000-0000-0000000000e3', '07700000-0000-0000-0000-000000000e00', 'Айгуль pgtap-077 ER', 'employee'),
    ('07700000-0000-0000-0000-0000000000e4', '07700000-0000-0000-0000-000000000e00', 'Ерлан pgtap-077 GR', 'manager'),
    ('07700000-0000-0000-0000-0000000000e5', '07700000-0000-0000-0000-000000000e00', 'Данияр pgtap-077 FR', 'employee'),
    ('07700000-0000-0000-0000-0000000000f1', '07700000-0000-0000-0000-000000000f00', 'pgtap-077 Директор N', 'director'),
    ('07700000-0000-0000-0000-0000000000f2', '07700000-0000-0000-0000-000000000f00', 'Марат pgtap-077 MN', 'manager'),
    ('07700000-0000-0000-0000-0000000000f3', '07700000-0000-0000-0000-000000000f00', 'Стас pgtap-077 EN', 'employee'),
    ('07700000-0000-0000-0000-0000000000f4', '07700000-0000-0000-0000-000000000f00', 'Жанна pgtap-077 PN', 'employee')
  ) x(id, company, name, role);

insert into departments (id, company_id, name, head_id, parent_id) values
  ('07700000-0000-0000-0000-0000000000d1', '07700000-0000-0000-0000-000000000a00', 'Продажи pgtap-077', '07700000-0000-0000-0000-0000000000a2', null),
  ('07700000-0000-0000-0000-0000000000d2', '07700000-0000-0000-0000-000000000a00', 'Опт pgtap-077', '07700000-0000-0000-0000-0000000000a3', '07700000-0000-0000-0000-0000000000d1'),
  ('07700000-0000-0000-0000-0000000000d3', '07700000-0000-0000-0000-000000000a00', 'Склад pgtap-077', null, null),
  ('07700000-0000-0000-0000-0000000000db', '07700000-0000-0000-0000-000000000b00', 'Продажи B pgtap-077', '07700000-0000-0000-0000-0000000000b2', null),
  ('07700000-0000-0000-0000-0000000000d8', '07700000-0000-0000-0000-000000000b00', 'Круг X pgtap-077', null, null),
  ('07700000-0000-0000-0000-0000000000d9', '07700000-0000-0000-0000-000000000b00', 'Круг Y pgtap-077', null, '07700000-0000-0000-0000-0000000000d8'),
  ('07700000-0000-0000-0000-0000000000e6', '07700000-0000-0000-0000-000000000e00', 'Продажи R pgtap-077', '07700000-0000-0000-0000-0000000000e2', null),
  ('07700000-0000-0000-0000-0000000000e7', '07700000-0000-0000-0000-000000000e00', 'Опт R pgtap-077', '07700000-0000-0000-0000-0000000000e4', '07700000-0000-0000-0000-0000000000e6'),
  ('07700000-0000-0000-0000-0000000000f6', '07700000-0000-0000-0000-000000000f00', 'Продажи N pgtap-077', '07700000-0000-0000-0000-0000000000f2', null);
-- a circle of headless departments: no screen makes one, a tick must still live through it
update departments set parent_id = '07700000-0000-0000-0000-0000000000d9' where id = '07700000-0000-0000-0000-0000000000d8';

update profiles p set department_id = x.dep
  from (values ('07700000-0000-0000-0000-0000000000a2'::uuid, '07700000-0000-0000-0000-0000000000d1'::uuid),
               ('07700000-0000-0000-0000-0000000000a4'::uuid, '07700000-0000-0000-0000-0000000000d1'::uuid),
               ('07700000-0000-0000-0000-0000000000a3'::uuid, '07700000-0000-0000-0000-0000000000d2'::uuid),
               ('07700000-0000-0000-0000-0000000000a5'::uuid, '07700000-0000-0000-0000-0000000000d2'::uuid),
               ('07700000-0000-0000-0000-0000000000a7'::uuid, '07700000-0000-0000-0000-0000000000d3'::uuid),
               ('07700000-0000-0000-0000-0000000000b2'::uuid, '07700000-0000-0000-0000-0000000000db'::uuid),
               ('07700000-0000-0000-0000-0000000000b3'::uuid, '07700000-0000-0000-0000-0000000000db'::uuid),
               ('07700000-0000-0000-0000-0000000000e2'::uuid, '07700000-0000-0000-0000-0000000000e6'::uuid),
               ('07700000-0000-0000-0000-0000000000e3'::uuid, '07700000-0000-0000-0000-0000000000e6'::uuid),
               ('07700000-0000-0000-0000-0000000000e4'::uuid, '07700000-0000-0000-0000-0000000000e7'::uuid),
               ('07700000-0000-0000-0000-0000000000e5'::uuid, '07700000-0000-0000-0000-0000000000e7'::uuid),
               ('07700000-0000-0000-0000-0000000000f2'::uuid, '07700000-0000-0000-0000-0000000000f6'::uuid),
               ('07700000-0000-0000-0000-0000000000f3'::uuid, '07700000-0000-0000-0000-0000000000f6'::uuid)) x(id, dep)
 where p.id = x.id;

-- the brief needs a switched-on phone: everybody of A, B and C has one
insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth, enabled)
select p.company_id, p.id, 'https://fcm.googleapis.com/fcm/send/pgtap-077-' || p.id, 'k', 'a', true
  from profiles p
 where p.company_id in ('07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-000000000b00', '07700000-0000-0000-0000-000000000c00');

-- the brief's tasks, by the clock of «today 08:30», written as the service writes them. DA = a1,
-- M1 = a2, M2 = a3, E1 = a4, E2 = a5, E3 = a6, E4 = a7; MB = b2, EB = b3; EC = c2
insert into tasks (id, company_id, author_id, assignee_id, department_id, delegated_from, title, status, deadline, scheduled_send_at)
select x.id, x.company, x.author, x.assignee, x.dep, x.parent, 'pgtap-077 ' || x.title, x.status::task_status,
       case when x.due is null then null else ((today + x.due) at time zone 'Asia/Aqtobe') end,
       case when x.status = 'scheduled' then at + interval '2 hours' end
  from d077,
       (values
         -- T1: the director's order to M1, done by E1 in S1 (due today 18:00)
         ('07700000-0000-0000-0000-000000000101'::uuid, '07700000-0000-0000-0000-000000000a00'::uuid, '07700000-0000-0000-0000-0000000000a1'::uuid, '07700000-0000-0000-0000-0000000000a2'::uuid, null::uuid, null::uuid, 'T1', 'accepted', interval '18 hours'),
         ('07700000-0000-0000-0000-000000000102', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a2', '07700000-0000-0000-0000-0000000000a4', '07700000-0000-0000-0000-0000000000d1', '07700000-0000-0000-0000-000000000101', 'S1', 'accepted', interval '18 hours'),
         -- T2: returned to M1, his own
         ('07700000-0000-0000-0000-000000000103', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a1', '07700000-0000-0000-0000-0000000000a2', null, null, 'T2', 'rework', null),
         -- T3: late, M1 → M2 (S3) → E2 (SS3): only E2's link is a day's work
         ('07700000-0000-0000-0000-000000000104', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a1', '07700000-0000-0000-0000-0000000000a2', null, null, 'T3', 'accepted', interval '-12 hours'),
         ('07700000-0000-0000-0000-000000000105', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a2', '07700000-0000-0000-0000-0000000000a3', '07700000-0000-0000-0000-0000000000d1', '07700000-0000-0000-0000-000000000104', 'S3', 'accepted', interval '-12 hours'),
         ('07700000-0000-0000-0000-000000000106', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a3', '07700000-0000-0000-0000-0000000000a5', '07700000-0000-0000-0000-0000000000d2', '07700000-0000-0000-0000-000000000105', 'SS3', 'sent', interval '-12 hours'),
         -- T4: due today 17:00, delegated at night — S4 still held for E1
         ('07700000-0000-0000-0000-000000000107', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a1', '07700000-0000-0000-0000-0000000000a2', null, null, 'T4', 'accepted', interval '17 hours'),
         ('07700000-0000-0000-0000-000000000108', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a2', '07700000-0000-0000-0000-0000000000a4', '07700000-0000-0000-0000-0000000000d1', '07700000-0000-0000-0000-000000000107', 'S4', 'scheduled', interval '17 hours'),
         -- T5: late, its subtask S5 refused by E1 — back in M1's hands, and S5 waits for his decision
         ('07700000-0000-0000-0000-000000000109', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a1', '07700000-0000-0000-0000-0000000000a2', null, null, 'T5', 'accepted', interval '-12 hours'),
         ('07700000-0000-0000-0000-000000000110', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a2', '07700000-0000-0000-0000-0000000000a4', '07700000-0000-0000-0000-0000000000d1', '07700000-0000-0000-0000-000000000109', 'S5', 'declined', interval '-12 hours'),
         -- T6: the director's order to E3, no department
         ('07700000-0000-0000-0000-000000000111', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a1', '07700000-0000-0000-0000-0000000000a6', null, null, 'T6', 'sent', null),
         -- what waits for M1: K1 handed in, K2 refused, K6 his group head's own work in D1, K7 the
         -- group head's own work in his own group (it goes past him to M1)
         ('07700000-0000-0000-0000-000000000121', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a2', '07700000-0000-0000-0000-0000000000a4', '07700000-0000-0000-0000-0000000000d1', null, 'K1', 'pending_review', null),
         ('07700000-0000-0000-0000-000000000122', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a2', '07700000-0000-0000-0000-0000000000a4', '07700000-0000-0000-0000-0000000000d1', null, 'K2', 'declined', null),
         ('07700000-0000-0000-0000-000000000126', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a2', '07700000-0000-0000-0000-0000000000a3', '07700000-0000-0000-0000-0000000000d1', null, 'K6', 'pending_review', null),
         ('07700000-0000-0000-0000-000000000127', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a2', '07700000-0000-0000-0000-0000000000a3', '07700000-0000-0000-0000-0000000000d2', null, 'K7', 'pending_review', null),
         -- what waits for M2: K3, handed in by E2 in his group; K8 — E2's new task
         ('07700000-0000-0000-0000-000000000123', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a3', '07700000-0000-0000-0000-0000000000a5', '07700000-0000-0000-0000-0000000000d2', null, 'K3', 'pending_review', null),
         ('07700000-0000-0000-0000-000000000128', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a3', '07700000-0000-0000-0000-0000000000a5', '07700000-0000-0000-0000-0000000000d2', null, 'K8', 'sent', null),
         -- the department without a head: its work answers to the director (no brief); E4's new task
         ('07700000-0000-0000-0000-000000000124', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a1', '07700000-0000-0000-0000-0000000000a7', '07700000-0000-0000-0000-0000000000d3', null, 'K4', 'pending_review', null),
         ('07700000-0000-0000-0000-000000000129', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a1', '07700000-0000-0000-0000-0000000000a7', '07700000-0000-0000-0000-0000000000d3', null, 'K9', 'sent', null),
         -- a stray row of company A pointing at B's department — never B's head's decision
         ('07700000-0000-0000-0000-00000000012a', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a1', '07700000-0000-0000-0000-0000000000a6', '07700000-0000-0000-0000-0000000000db', null, 'KX', 'pending_review', null),
         -- company B: EB handed in, EB's new task, and the circle's work handed in
         ('07700000-0000-0000-0000-000000000131', '07700000-0000-0000-0000-000000000b00', '07700000-0000-0000-0000-0000000000b2', '07700000-0000-0000-0000-0000000000b3', '07700000-0000-0000-0000-0000000000db', null, 'KB1', 'pending_review', null),
         ('07700000-0000-0000-0000-000000000132', '07700000-0000-0000-0000-000000000b00', '07700000-0000-0000-0000-0000000000b2', '07700000-0000-0000-0000-0000000000b3', '07700000-0000-0000-0000-0000000000db', null, 'KB2', 'sent', null),
         ('07700000-0000-0000-0000-000000000133', '07700000-0000-0000-0000-000000000b00', '07700000-0000-0000-0000-0000000000b1', '07700000-0000-0000-0000-0000000000b3', '07700000-0000-0000-0000-0000000000d8', null, 'KBX', 'pending_review', null),
         -- company C, no departments at all
         ('07700000-0000-0000-0000-000000000141', '07700000-0000-0000-0000-000000000c00', '07700000-0000-0000-0000-0000000000c1', '07700000-0000-0000-0000-0000000000c2', null, null, 'KC1', 'sent', null)
       ) x(id, company, author, assignee, dep, parent, title, status, due);

-- E3 goes to a meeting at 15:00 today
insert into events (id, company_id, author_id, title, starts_at)
select '07700000-0000-0000-0000-0000000000ee', '07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000a1',
       'pgtap-077 планёрка', (today + time '15:00') at time zone 'Asia/Aqtobe'
  from d077;
insert into event_participants (event_id, user_id, status)
values ('07700000-0000-0000-0000-0000000000ee', '07700000-0000-0000-0000-0000000000a6', 'going')
on conflict do nothing;

create temp view brief077 as
select d.*, p.full_name as who
  from notification_deliveries d
  join profiles p on p.id = d.user_id
 where d.event_kind = 'morning_brief' and p.full_name like 'pgtap-077 %';
grant select on brief077 to public;

-- what the wall's feed says about a task: «kind kind …» in order of kind
create function pg_temp.lines(p_task uuid) returns text
language sql stable as $$
  select coalesce(string_agg(e.kind, ' ' order by e.kind), '')
    from tv_events e where e.task_id = p_task
$$;
-- the newest subtask of a parent
create function pg_temp.child(p_parent uuid) returns uuid
language sql stable as $$
  select c.id from tasks c where c.delegated_from = p_parent order by c.created_at desc, c.id desc limit 1
$$;

-- ---------------------------------------------------------------------------
-- 1. The morning brief
-- ---------------------------------------------------------------------------
select lives_ok($$ select employee_morning_briefs_due((select at from d077)) $$,
                'the tick at 08:30 lives through every company of the database: none, nested, headless and circled departments');

select is((select meta ->> 'body' from brief077 where who = 'pgtap-077 M1'),
          '2 дела на сегодня, 1 просрочено, 1 на доработке · отдел: 5 ждут решения',
          'M1: T2 back for rework and the late T5 (its subtask refused) are his; T1, T3, T4 are his people''s work; five wait for his decision — K1, K2, K6, K7 and S5');
select is((select meta ->> 'body' from brief077 where who = 'pgtap-077 M2'), 'Отдел: 1 ждёт решения',
          'M2: S3 is done by E2 — no day''s work of his; K3 of his group waits for him; K6 and K7, his own work, wait for M1');
select is((select meta ->> 'body' from brief077 where who = 'pgtap-077 E1'), 'Задача на сегодня, срок в 18:00',
          'E1: the subtask S1 is his day''s work; the held S4, the refused S5, the handed-in K1 and the refused K2 are not — as before');
select is((select meta ->> 'body' from brief077 where who = 'pgtap-077 E2'), '2 дела на сегодня, 1 просрочено, 1 новое',
          'E2: the last link of the chain is late, K8 is new — as before');
select is((select meta ->> 'body' from brief077 where who = 'pgtap-077 E3'), 'Новая задача · встреча в 15:00',
          'E3 without a department: as before');
select is((select meta ->> 'body' from brief077 where who = 'pgtap-077 E4'), 'Новая задача',
          'E4 of the department without a head: as before; the work handed in there is the director''s, nobody''s brief');
select is((select meta ->> 'body' from brief077 where who = 'pgtap-077 MB'), 'Отдел: 1 ждёт решения',
          'company B''s head: his department''s KB1 — not company A''s stray row in his department, not the circle''s work');
select is((select meta ->> 'body' from brief077 where who = 'pgtap-077 EB'), 'Новая задача', 'company B''s employee: as before');
select is((select meta ->> 'body' from brief077 where who = 'pgtap-077 EC'), 'Новая задача', 'a company without departments: as before');
select is((select count(*)::int from brief077 where who in ('pgtap-077 Директор A', 'pgtap-077 Директор B', 'pgtap-077 Директор C', 'pgtap-077 Стена A')), 0,
          'never the director nor the kiosk — a headless department''s work does not make one');
select is((select count(*)::int from brief077), 9, 'nine people, one row each');
select results_eq(
  $$select meta ->> 'title', meta ->> 'url', task_id is null, company_id::text from brief077 where who = 'pgtap-077 M1'$$,
  $$values ('Доброе утро', '/feed', true, '07700000-0000-0000-0000-000000000a00')$$,
  'the head''s brief is the same push: «Доброе утро», opens Лента, no task, his company'
);
select ok((select task_echo(t) from tasks t where t.id = '07700000-0000-0000-0000-000000000107')
          and not (select task_echo(t) from tasks t where t.id = '07700000-0000-0000-0000-000000000109'),
          'the rule it reads: T4 with its held subtask is an echo, T5 with its refused one is not (task_echo)');

-- the words
select is(morning_brief_body(0, 0, 0, 0, null, 0, null, 1), 'Отдел: 1 ждёт решения', 'one decision alone');
select is(morning_brief_body(0, 0, 0, 0, null, 0, null, 2), 'Отдел: 2 ждут решения', 'two');
select is(morning_brief_body(0, 0, 0, 0, null, 0, null, 5), 'Отдел: 5 ждут решения', 'five');
select is(morning_brief_body(0, 0, 0, 0, null, 0, null, 11), 'Отдел: 11 ждут решения', 'eleven');
select is(morning_brief_body(0, 0, 0, 0, null, 0, null, 21), 'Отдел: 21 ждёт решения', 'twenty-one');
select is(
  morning_brief_body(0, 1, 0, 0, null, 1, (select (today + time '15:00') at time zone 'Asia/Aqtobe' from d077), 3),
  'Задача на доработке · отдел: 3 ждут решения · встреча в 15:00', 'own work first, then the department, then the meeting'
);
select is(
  morning_brief_body(0, 0, 0, 0, null, 2, (select (today + time '11:30') at time zone 'Asia/Aqtobe' from d077), 1),
  'Отдел: 1 ждёт решения · 2 встречи, первая в 11:30', 'the department before the meetings'
);
select is(morning_brief_body(0, 0, 0, 0, null, 0, null, 0), null, 'nothing — no words');
select is(morning_brief_body(0, 0, 0, 0, null, 0, null, null), null, 'no count — no words');
select is(morning_brief_body(1, 0, 1, 0, null, 0, null), '2 дела на сегодня, 1 просрочено, 1 новое', 'the seven arguments of before: the same words');
select is(
  morning_brief_body(0, 0, 0, 0, null, 1, (select (today + time '15:00') at time zone 'Asia/Aqtobe' from d077)),
  'Встреча в 15:00', 'a meeting alone still starts with a capital'
);
select results_eq(
  $$select has_function_privilege('authenticated', 'morning_brief_body(int, int, int, int, timestamptz, int, timestamptz, int)', 'execute'),
           has_function_privilege('anon', 'morning_brief_body(int, int, int, int, timestamptz, int, timestamptz, int)', 'execute'),
           has_function_privilege('service_role', 'morning_brief_body(int, int, int, int, timestamptz, int, timestamptz, int)', 'execute'),
           to_regprocedure('morning_brief_body(int, int, int, int, timestamptz, int, timestamptz)') is null$$,
  $$values (false, false, true, true)$$,
  'the words are the tick''s inner piece; the old argument list is gone'
);

-- ---------------------------------------------------------------------------
-- 2. The reports — company R, everything today. DR = e1, MR = e2, ER = e3, GR = e4, FR = e5
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{}';
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline, accepted_at) values
  ('07700000-0000-0000-0000-000000000201', '07700000-0000-0000-0000-000000000e00', '07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-0000000000e2',
   'RT1 pgtap-077', 'sent', now() + interval '1 day', null),
  ('07700000-0000-0000-0000-000000000202', '07700000-0000-0000-0000-000000000e00', '07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-0000000000e2',
   'RT2 pgtap-077', 'sent', now() + interval '1 day', null),
  -- RT3: MR pressed «Принял» a minute ago, then passes it on
  ('07700000-0000-0000-0000-000000000203', '07700000-0000-0000-0000-000000000e00', '07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-0000000000e2',
   'RT3 pgtap-077', 'accepted', now() + interval '1 day', now() - interval '1 minute'),
  ('07700000-0000-0000-0000-000000000204', '07700000-0000-0000-0000-000000000e00', '07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-0000000000e2',
   'RT4 pgtap-077', 'sent', now() + interval '1 day', null),
  ('07700000-0000-0000-0000-000000000205', '07700000-0000-0000-0000-000000000e00', '07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-0000000000e2',
   'RT5 pgtap-077', 'sent', now() + interval '1 day', null);
-- a department's own task MR gives ER (no subtask): an order of its own on the wall
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status) values
  ('07700000-0000-0000-0000-000000000206', '07700000-0000-0000-0000-000000000e00', '07700000-0000-0000-0000-0000000000e2', '07700000-0000-0000-0000-0000000000e3',
   '07700000-0000-0000-0000-0000000000e6', 'RK1 pgtap-077', 'sent');

set local role authenticated;
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000e2","role":"authenticated"}';
select lives_ok($$ select delegate_task('07700000-0000-0000-0000-000000000201', '07700000-0000-0000-0000-0000000000e3', 'Сделайте к обеду') $$,
                'MR delegates RT1 to ER with a word');
select lives_ok($$ select transition_task('07700000-0000-0000-0000-000000000202', 'accepted') $$, 'MR takes RT2 himself');
select lives_ok($$ select transition_task('07700000-0000-0000-0000-000000000202', 'pending_review', '{"report": {"text": "Сам"}}') $$, 'and hands it in');
select lives_ok($$ select delegate_task('07700000-0000-0000-0000-000000000203', '07700000-0000-0000-0000-0000000000e3') $$, 'MR delegates RT3, taken earlier');
select lives_ok($$ select delegate_task('07700000-0000-0000-0000-000000000204', '07700000-0000-0000-0000-0000000000e4') $$, 'MR delegates RT4 to GR, head of the group');
select lives_ok($$ select delegate_task('07700000-0000-0000-0000-000000000205', '07700000-0000-0000-0000-0000000000e3') $$, 'MR delegates RT5 to ER');
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000e4","role":"authenticated"}';
select lives_ok($$ select delegate_task((select c.id from tasks c where c.delegated_from = '07700000-0000-0000-0000-000000000204'),
                                        '07700000-0000-0000-0000-0000000000e5') $$,
                'GR delegates it on to FR');
reset role;

-- the people do the work; the heads accept it; it goes up
create function pg_temp.act(p_user uuid, p_task uuid, p_to task_status, p_payload jsonb default '{}') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform transition_task(p_task, p_to, p_payload);
  execute 'reset role';
end;
$$;
select pg_temp.act('07700000-0000-0000-0000-0000000000e3', pg_temp.child('07700000-0000-0000-0000-000000000201'), 'accepted');
select pg_temp.act('07700000-0000-0000-0000-0000000000e3', pg_temp.child('07700000-0000-0000-0000-000000000201'), 'pending_review', '{"report": {"text": "Готово"}}');
select pg_temp.act('07700000-0000-0000-0000-0000000000e3', pg_temp.child('07700000-0000-0000-0000-000000000205'), 'accepted');
select pg_temp.act('07700000-0000-0000-0000-0000000000e3', pg_temp.child('07700000-0000-0000-0000-000000000205'), 'pending_review', '{"report": {"text": "Готово"}}');
select pg_temp.act('07700000-0000-0000-0000-0000000000e5', pg_temp.child(pg_temp.child('07700000-0000-0000-0000-000000000204')), 'accepted');
select pg_temp.act('07700000-0000-0000-0000-0000000000e5', pg_temp.child(pg_temp.child('07700000-0000-0000-0000-000000000204')), 'pending_review', '{"report": {"text": "Сделано"}}');
select pg_temp.act('07700000-0000-0000-0000-0000000000e4', pg_temp.child(pg_temp.child('07700000-0000-0000-0000-000000000204')), 'done');
select pg_temp.act('07700000-0000-0000-0000-0000000000e2', pg_temp.child('07700000-0000-0000-0000-000000000201'), 'done');
select pg_temp.act('07700000-0000-0000-0000-0000000000e2', pg_temp.child('07700000-0000-0000-0000-000000000204'), 'done');
select pg_temp.act('07700000-0000-0000-0000-0000000000e2', pg_temp.child('07700000-0000-0000-0000-000000000205'), 'done');
select pg_temp.act('07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-000000000201', 'done');
select pg_temp.act('07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-000000000202', 'done');
select pg_temp.act('07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-000000000204', 'done');
-- RT5 handed up and returned by the director: the hand-in stays the person's below
select pg_temp.act('07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-000000000205', 'rework', '{"comment": "Ещё раз"}');
-- ER refuses RS3; MR insists — the subtask is sent again
select pg_temp.act('07700000-0000-0000-0000-0000000000e3', pg_temp.child('07700000-0000-0000-0000-000000000203'), 'declined', '{"reason": "Нет времени"}');
select pg_temp.act('07700000-0000-0000-0000-0000000000e2', pg_temp.child('07700000-0000-0000-0000-000000000203'), 'sent');
set local request.jwt.claims = '{}';

select results_eq(
  $$select string_agg(t.title || ':' || t.status, ' ' order by t.title || ':' || t.status) from tasks t
     where t.company_id = '07700000-0000-0000-0000-000000000e00' and t.title like 'R%'$$,
  $$values ('RK1 pgtap-077:sent RT1 pgtap-077:done RT1 pgtap-077:done RT2 pgtap-077:done RT3 pgtap-077:accepted RT3 pgtap-077:sent RT4 pgtap-077:done RT4 pgtap-077:done RT4 pgtap-077:done RT5 pgtap-077:done RT5 pgtap-077:rework')$$,
  'setup: RT1, RT4 (two levels) and RT5 went up from their subtasks; RT2 by MR himself; RS3 sent again; RT5 returned'
);

create temp table r077 (k text primary key, r jsonb);
grant all on r077 to public;
set local role authenticated;
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000e1","role":"authenticated"}';
insert into r077 values ('day', team_daily_report_day(null)),
                        ('period', team_daily_report_period((select today from d077), (select today from d077)));
reset role;
set local request.jwt.claims = '{}';

create function pg_temp.day_row(p_user uuid) returns jsonb
language sql stable as $$
  select x from r077, jsonb_array_elements(r -> 'rows') x where k = 'day' and (x ->> 'user_id')::uuid = p_user
$$;
create function pg_temp.period_row(p_user uuid) returns jsonb
language sql stable as $$
  select x from r077, jsonb_array_elements(r -> 'rows') x where k = 'period' and (x ->> 'user_id')::uuid = p_user
$$;

select is((select (pg_temp.day_row('07700000-0000-0000-0000-0000000000e2') -> 'activity') - 'messages'),
          '{"accepted": 2, "handed_over": 1, "closed": 1}'::jsonb,
          'MR''s day: «принял» RT2 and RT3 (his own «Принял»), not what «Делегировать» moved; «сдал» and «закрыто» — RT2 only');
select is((select (pg_temp.day_row('07700000-0000-0000-0000-0000000000e3') -> 'activity') - 'messages'),
          '{"accepted": 2, "handed_over": 2, "closed": 2}'::jsonb, 'ER''s day: RS1 and RS5 — her work');
select is((select (pg_temp.day_row('07700000-0000-0000-0000-0000000000e4') -> 'activity') - 'messages'),
          '{"accepted": 0, "handed_over": 0, "closed": 0}'::jsonb, 'GR''s day: the middle link only carried FR''s work');
select is((select (pg_temp.day_row('07700000-0000-0000-0000-0000000000e5') -> 'activity') - 'messages'),
          '{"accepted": 1, "handed_over": 1, "closed": 1}'::jsonb, 'FR''s day: the last link of the chain');
select is((select r -> 'totals' -> 'handed_over' from r077 where k = 'day'), '4'::jsonb, 'the team''s «сдано» of the day: four pieces of work, not eight');
select is((select r -> 'totals' -> 'closed' from r077 where k = 'day'), '4'::jsonb, 'the team''s «закрыто»: four, not seven');

select is((select string_agg(x ->> 'title', ',' order by x ->> 'title') from jsonb_array_elements(pg_temp.day_row('07700000-0000-0000-0000-0000000000e2') -> 'tasks') x),
          'RT2 pgtap-077', 'the day''s tasks in MR''s report: RT2 only — RT1 and RT4 are his people''s');
select is((select string_agg(x ->> 'title', ',' order by x ->> 'title') from jsonb_array_elements(pg_temp.day_row('07700000-0000-0000-0000-0000000000e3') -> 'tasks') x),
          'RT1 pgtap-077,RT5 pgtap-077', 'in ER''s: her two subtasks');
select is((select jsonb_array_length(pg_temp.day_row('07700000-0000-0000-0000-0000000000e4') -> 'tasks')), 0, 'in GR''s: none');
select is((select string_agg(x ->> 'id', ',') from jsonb_array_elements(pg_temp.day_row('07700000-0000-0000-0000-0000000000e5') -> 'tasks') x),
          pg_temp.child(pg_temp.child('07700000-0000-0000-0000-000000000204'))::text, 'in FR''s: the last link');

select is((select jsonb_build_object('handed_over', x -> 'handed_over', 'closed', x -> 'closed', 'on_time', x -> 'on_time', 'late', x -> 'late')
             from pg_temp.period_row('07700000-0000-0000-0000-0000000000e2') x),
          '{"handed_over": 1, "closed": 1, "on_time": 1, "late": 0}'::jsonb, 'MR''s period: RT2 — «сдал», «закрыто», «в срок» of his own work only');
select is((select jsonb_build_object('handed_over', x -> 'handed_over', 'closed', x -> 'closed', 'on_time', x -> 'on_time')
             from pg_temp.period_row('07700000-0000-0000-0000-0000000000e4') x),
          '{"handed_over": 0, "closed": 0, "on_time": 0}'::jsonb, 'GR''s period: nothing');
select is((select jsonb_build_object('handed_over', x -> 'handed_over', 'closed', x -> 'closed', 'on_time', x -> 'on_time')
             from pg_temp.period_row('07700000-0000-0000-0000-0000000000e3') x),
          '{"handed_over": 2, "closed": 2, "on_time": 2}'::jsonb, 'ER''s period: her two');
select is((select jsonb_build_object('handed_over', r -> 'totals' -> 'handed_over', 'closed', r -> 'totals' -> 'closed',
                                     'day_handed', r -> 'days' -> 0 -> 'handed_over', 'day_closed', r -> 'days' -> 0 -> 'closed')
             from r077 where k = 'period'),
          '{"handed_over": 4, "closed": 4, "day_handed": 4, "day_closed": 4}'::jsonb, 'the period''s totals and its line of days: four and four');
select is(
  (select count(*)::int
     from r077 d, jsonb_array_elements(d.r -> 'rows') dx, r077 p, jsonb_array_elements(p.r -> 'rows') px
    where d.k = 'day' and p.k = 'period' and dx ->> 'user_id' = px ->> 'user_id'
      and (dx -> 'activity' -> 'handed_over' is distinct from px -> 'handed_over'
           or dx -> 'activity' -> 'closed' is distinct from px -> 'closed')),
  0, 'the day and the period give one answer for every person');

-- the head's own report: his people's work is no «day with tasks»
set local role authenticated;
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000e4","role":"authenticated"}';
select throws_ok($$ select submit_daily_report(null, null, '', null, null) $$, 'P0001', 'summary_required',
                 'GR''s day holds only FR''s work: the report asks for his words');
select is((select jsonb_array_length(my_daily_report(null) -> 'tasks')), 0, 'and his report screen lists none of it');
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000e2","role":"authenticated"}';
select lives_ok($$ select submit_daily_report(null, null, '', null, null) $$, 'MR''s day has his own RT2: no words needed, as before');
select is((select r -> 'report' -> 'tasks' -> 0 ->> 'title' from (select my_daily_report(null) as r) s), 'RT2 pgtap-077',
          'the report''s snapshot holds RT2 only');
-- an employee does not read the team's reports (a head reads his branch's — 080); another
-- company's people are in nobody's
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000e5","role":"authenticated"}';
select throws_ok($$ select team_daily_report_day(null) $$, 'P0001', 'forbidden', 'an employee does not read the team''s day');
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000e3","role":"authenticated"}';
select throws_ok($$ select team_daily_report_period(current_date, current_date) $$, 'P0001', 'forbidden', 'an employee does not read the period');
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select count(*)::int from jsonb_array_elements(team_daily_report_day(null) -> 'rows') x
            where x ->> 'user_id' like '07700000-0000-0000-0000-0000000000e%'), 0,
          'company A''s director reads none of company R''s people');
reset role;
set local request.jwt.claims = '{}';
select is(daily_report_tasks('07700000-0000-0000-0000-000000000a00', '07700000-0000-0000-0000-0000000000e3', (select today from d077)), '[]'::jsonb,
          'R''s work is no task of company A''s day');

-- ---------------------------------------------------------------------------
-- 3. The wall's feed: one order — one «Новая задача»
-- ---------------------------------------------------------------------------
select is(pg_temp.lines('07700000-0000-0000-0000-000000000201'), 'task_sent', 'RT1: «Новая задача» of the order, nothing of its echo');
select is(pg_temp.lines(pg_temp.child('07700000-0000-0000-0000-000000000201')), 'task_accepted task_done task_review',
          'RS1: ER''s «В работе», «На проверке», «Готово» — no second «Новая задача»');
select is(pg_temp.lines(pg_temp.child('07700000-0000-0000-0000-000000000204')), '',
          'RS4, the middle link: neither «Новая задача» nor its echo');
select is(pg_temp.lines(pg_temp.child(pg_temp.child('07700000-0000-0000-0000-000000000204'))), 'task_accepted task_done task_review',
          'RSS4: the last link''s work, no «Новая задача»');
select is(pg_temp.lines(pg_temp.child('07700000-0000-0000-0000-000000000203')), '',
          'RS3, refused and sent again: no «Новая задача» either time');
select is(pg_temp.lines('07700000-0000-0000-0000-000000000206'), 'task_sent', 'a department''s own task is an order: «Новая задача»');
select is((select count(*)::int from tv_events e where e.company_id = '07700000-0000-0000-0000-000000000e00' and e.kind = 'task_sent'), 5,
          'five «Новая задача» for the five orders sent (RT1, RT2, RT4, RT5, RK1; RT3 was written taken) — none for the five subtasks');

-- the two crossed (20261201110000_department_numbers: task_echo, task_crossed): MR hands RT6 in
-- himself while ER works on RS6, ER hands RS6 in after him, DR accepts RT6 and RS6 is recalled with
-- it — the report reads it as the rating does: RT6 is no hand-in of MR's, RS6 is ER's. All in one
-- transaction, one now(): only the order of the status lines tells the two apart
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline) values
  ('07700000-0000-0000-0000-000000000207', '07700000-0000-0000-0000-000000000e00', '07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-0000000000e2',
   'RT6 pgtap-077', 'sent', now() + interval '1 day');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000e2","role":"authenticated"}';
select delegate_task('07700000-0000-0000-0000-000000000207', '07700000-0000-0000-0000-0000000000e3');
reset role;
select pg_temp.act('07700000-0000-0000-0000-0000000000e3', pg_temp.child('07700000-0000-0000-0000-000000000207'), 'accepted');
select pg_temp.act('07700000-0000-0000-0000-0000000000e2', '07700000-0000-0000-0000-000000000207', 'pending_review', '{"report": {"text": "Сам"}}');
set local request.jwt.claims = '{}';
select pg_temp.act('07700000-0000-0000-0000-0000000000e3', pg_temp.child('07700000-0000-0000-0000-000000000207'), 'pending_review', '{"report": {"text": "Готово"}}');
select pg_temp.act('07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-000000000207', 'done');
set local request.jwt.claims = '{}';
select results_eq(
  $$select p.status::text, c.status::text, c.closed_at = p.closed_at, task_crossed(c.id, p.id), task_echo(p),
           c.completed_at > p.completed_at
      from tasks p join tasks c on c.delegated_from = p.id where p.id = '07700000-0000-0000-0000-000000000207'$$,
  $$values ('done', 'revoked', true, true, true, false)$$,
  'setup: RT6 accepted, RS6 recalled in the same moment after its hand-in — crossed by the lines'' order, though the clock is one'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000e1","role":"authenticated"}';
insert into r077 values ('crossed', team_daily_report_day(null));
reset role;
set local request.jwt.claims = '{}';
select is((select jsonb_build_object('mr', mr -> 'activity' -> 'handed_over', 'mr_closed', mr -> 'activity' -> 'closed',
                                     'er', er -> 'activity' -> 'handed_over', 'er_closed', er -> 'activity' -> 'closed')
             from (select (select x from jsonb_array_elements(r -> 'rows') x where x ->> 'user_id' = '07700000-0000-0000-0000-0000000000e2') as mr,
                          (select x from jsonb_array_elements(r -> 'rows') x where x ->> 'user_id' = '07700000-0000-0000-0000-0000000000e3') as er
                     from r077 where k = 'crossed') s),
          '{"mr": 1, "mr_closed": 1, "er": 3, "er_closed": 2}'::jsonb,
          'crossed: MR still RT2 alone; ER''s hand-in of RS6 counts as hers, recalled — not closed');
select is(
  (select count(*)::int from tasks t
    where t.company_id = '07700000-0000-0000-0000-000000000e00' and t.status in ('pending_review', 'done')
      and task_echo(t) is distinct from exists (
            select 1 from tasks c
             where c.delegated_from = t.id
               and (c.status in ('done', 'pending_review')
                    or (c.status = 'revoked' and c.closed_at = t.closed_at and task_crossed(c.id, t.id))))),
  0, 'the reports'' inline rule is task_echo on work handed in, the crossed RT6 included');
select is(
  (select count(*)::int
     from r077, jsonb_array_elements(r -> 'rows') x
    where k = 'crossed'
      and (x -> 'activity' ->> 'closed')::int is distinct from (
            select count(*)::int from tasks t
             where t.company_id = '07700000-0000-0000-0000-000000000e00' and t.assignee_id = (x ->> 'user_id')::uuid
               and t.status = 'done' and (t.closed_at at time zone 'Asia/Aqtobe')::date = (select today from d077)
               and not task_echo(t))),
  0, 'the day''s «закрыто» of every person is what task_echo leaves him — the crossed RT6 included');

-- ---------------------------------------------------------------------------
-- 4. «Делегировать» at night: the head's word in the morning push. DN = f1, MN = f2, EN = f3, PN = f4
-- ---------------------------------------------------------------------------
select ok(next_delivery_slot('07700000-0000-0000-0000-000000000f00', now()) is not null,
          'setup: now is outside company N''s delivery window (night)');
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('07700000-0000-0000-0000-000000000301', '07700000-0000-0000-0000-000000000f00', '07700000-0000-0000-0000-0000000000f1', '07700000-0000-0000-0000-0000000000f2',
   'NT1 pgtap-077', 'sent'),
  ('07700000-0000-0000-0000-000000000302', '07700000-0000-0000-0000-000000000f00', '07700000-0000-0000-0000-0000000000f1', '07700000-0000-0000-0000-0000000000f2',
   'NT2 pgtap-077', 'sent'),
  ('07700000-0000-0000-0000-000000000303', '07700000-0000-0000-0000-000000000f00', '07700000-0000-0000-0000-0000000000f1', '07700000-0000-0000-0000-0000000000f2',
   'NT3 pgtap-077', 'sent');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000f2","role":"authenticated"}';
select lives_ok($$ select delegate_task('07700000-0000-0000-0000-000000000301', '07700000-0000-0000-0000-0000000000f3', 'Срочно, клиент ждёт') $$,
                'MN delegates NT1 at night with a word');
select lives_ok($$ select delegate_task('07700000-0000-0000-0000-000000000302', '07700000-0000-0000-0000-0000000000f3') $$,
                'and NT2 without one');
select lives_ok($$ select pass_task('07700000-0000-0000-0000-000000000303', '07700000-0000-0000-0000-0000000000f4', 'Возьмите, пожалуйста') $$,
                'and passes NT3 to PN with a word');
reset role;
set local request.jwt.claims = '{}';
select is((select count(*)::int from notification_deliveries d
            where d.task_id in (pg_temp.child('07700000-0000-0000-0000-000000000301'), pg_temp.child('07700000-0000-0000-0000-000000000302'))
              and d.event_kind = 'task_sent'), 0,
          'setup: the subtasks wait for the morning, no push yet');
-- the morning: the publish tick's move for these three held tasks
update tasks t set status = 'sent'
 where t.status = 'scheduled'
   and t.id in (pg_temp.child('07700000-0000-0000-0000-000000000301'), pg_temp.child('07700000-0000-0000-0000-000000000302'),
                (select c.id from tasks c where c.parent_task_id = '07700000-0000-0000-0000-000000000303'));
select results_eq(
  $$select d.meta ->> 'title', d.meta ->> 'body' from notification_deliveries d
     where d.task_id = pg_temp.child('07700000-0000-0000-0000-000000000301') and d.event_kind = 'task_sent'$$,
  $$values ('Новая задача · Марат', 'NT1 pgtap-077 · Срочно, клиент ждёт')$$,
  'the delegated subtask''s morning push carries the head''s word');
select is((select d.meta ->> 'body' from notification_deliveries d
            where d.task_id = pg_temp.child('07700000-0000-0000-0000-000000000302') and d.event_kind = 'task_sent'),
          'NT2 pgtap-077', 'no word — the push says the task alone');
select is((select d.meta ->> 'body' from notification_deliveries d
            join tasks c on c.id = d.task_id
           where c.parent_task_id = '07700000-0000-0000-0000-000000000303' and d.event_kind = 'task_sent'),
          'NT3 pgtap-077 · передал Марат · Возьмите, пожалуйста', 'a pass copy: as before');
select is(pg_temp.lines(pg_temp.child('07700000-0000-0000-0000-000000000301')), '',
          'the subtask going out in the morning writes no «Новая задача» on the wall');
select is((select d.meta ->> 'body' from notification_deliveries d
            where d.task_id = pg_temp.child('07700000-0000-0000-0000-000000000201') and d.event_kind = 'task_sent'),
          (select 'RT1 pgtap-077 · срок ' || push_when(now() + interval '1 day') || ' · Сделайте к обеду'),
          'by day the word rides in the push once, as before');

-- the director's lane: «Передать» at night with a word and without one (task_handover's copy waits
-- for the morning); by day in company R; a held task of company C goes out in the same moment
insert into tasks (id, company_id, author_id, assignee_id, title, status, scheduled_send_at) values
  ('07700000-0000-0000-0000-000000000304', '07700000-0000-0000-0000-000000000f00', '07700000-0000-0000-0000-0000000000f1', '07700000-0000-0000-0000-0000000000f3',
   'NT4 pgtap-077', 'sent', null),
  ('07700000-0000-0000-0000-000000000305', '07700000-0000-0000-0000-000000000f00', '07700000-0000-0000-0000-0000000000f1', '07700000-0000-0000-0000-0000000000f3',
   'NT5 pgtap-077', 'sent', null),
  ('07700000-0000-0000-0000-000000000208', '07700000-0000-0000-0000-000000000e00', '07700000-0000-0000-0000-0000000000e1', '07700000-0000-0000-0000-0000000000e3',
   'RT7 pgtap-077', 'sent', null),
  ('07700000-0000-0000-0000-000000000142', '07700000-0000-0000-0000-000000000c00', '07700000-0000-0000-0000-0000000000c1', '07700000-0000-0000-0000-0000000000c2',
   'KC2 pgtap-077', 'scheduled', now() + interval '1 hour');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000f1","role":"authenticated"}';
select lives_ok($$ select reassign_task('07700000-0000-0000-0000-000000000304', '07700000-0000-0000-0000-0000000000f4', null, null, false, 'Помогите Стасу') $$,
                'DN passes NT4 to PN at night with a word');
select lives_ok($$ select reassign_task('07700000-0000-0000-0000-000000000305', '07700000-0000-0000-0000-0000000000f4') $$,
                'and NT5 without one');
set local request.jwt.claims = '{"sub":"07700000-0000-0000-0000-0000000000e1","role":"authenticated"}';
select lives_ok($$ select reassign_task('07700000-0000-0000-0000-000000000208', '07700000-0000-0000-0000-0000000000e5', null, null, false, 'Срочно') $$,
                'DR passes RT7 by day with a word');
reset role;
set local request.jwt.claims = '{}';
-- the morning: the publish tick's move
update tasks t set status = 'sent'
 where t.status = 'scheduled'
   and (t.parent_task_id in ('07700000-0000-0000-0000-000000000304', '07700000-0000-0000-0000-000000000305')
        or t.id = '07700000-0000-0000-0000-000000000142');
select is((select d.meta ->> 'body' from notification_deliveries d join tasks c on c.id = d.task_id
            where c.parent_task_id = '07700000-0000-0000-0000-000000000304' and d.event_kind = 'task_sent'),
          'NT4 pgtap-077 · Помогите Стасу', 'the director''s «Передать» at night: the morning push carries his word');
select is((select d.meta ->> 'body' from notification_deliveries d join tasks c on c.id = d.task_id
            where c.parent_task_id = '07700000-0000-0000-0000-000000000305' and d.event_kind = 'task_sent'),
          'NT5 pgtap-077', 'given without a word — none appears');
select is((select d.meta ->> 'body' from notification_deliveries d join tasks c on c.id = d.task_id
            where c.parent_task_id = '07700000-0000-0000-0000-000000000208' and d.event_kind = 'task_sent'),
          'RT7 pgtap-077 · Срочно', 'by day the director''s word rides once');
select is((select string_agg(d.meta ->> 'body', ',') from notification_deliveries d
            where d.company_id = '07700000-0000-0000-0000-000000000c00' and d.event_kind = 'task_sent'
              and d.task_id = '07700000-0000-0000-0000-000000000142'),
          'KC2 pgtap-077', 'a held task of another company going out in the same moment: its own words, nobody else''s');

-- ---------------------------------------------------------------------------
-- 5. The ticks live through every company of the database
-- ---------------------------------------------------------------------------
select lives_ok($$ select employee_morning_briefs_due(now()) $$, 'the brief tick, now, over every company');
select lives_ok($$ select employee_morning_briefs_due((select at + interval '10 hours' from d077)) $$, 'and at 18:30');

select * from finish();
rollback;
