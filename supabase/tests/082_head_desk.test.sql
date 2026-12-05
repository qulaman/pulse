-- The head's desk (20261204100000_head_desk.sql, D-245): «Неделя отдела» (branch_rating), «без
-- уведомлений» in the branch (branch_push_reach), «Лента дня» of the branch (branch_day_events).
-- Each answers a manager who heads a department, about his branch by the structure, and nobody else.
-- Own fixtures: company A — director DA, secretary SC; «Продажи» D1 (head M1: E1, E4) with the group
-- «Опт» D2 under it (head M2: E2); «Склад» D3 (head M3: E3); X without a department; M0 a manager who
-- heads nothing. Company B — director DB, «Отдел B» (head MB: EB). Dev data never leans in.
begin;
select plan(48);

set local request.jwt.claims = '{}';

insert into companies (id, name, settings) values
  ('08200000-0000-0000-0000-000000000a00', 'pgtap-082 A',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "points_enabled": true}'::jsonb),
  ('08200000-0000-0000-0000-000000000b00', 'pgtap-082 B',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "points_enabled": true}'::jsonb);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-082-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '08200000-0000-0000-0000-0000000000a1', '08200000-0000-0000-0000-0000000000a2', '08200000-0000-0000-0000-0000000000a3',
    '08200000-0000-0000-0000-0000000000a4', '08200000-0000-0000-0000-0000000000a5', '08200000-0000-0000-0000-0000000000a6',
    '08200000-0000-0000-0000-0000000000a7', '08200000-0000-0000-0000-0000000000a8', '08200000-0000-0000-0000-0000000000a9',
    '08200000-0000-0000-0000-0000000000aa', '08200000-0000-0000-0000-0000000000ab',
    '08200000-0000-0000-0000-0000000000b1', '08200000-0000-0000-0000-0000000000b2', '08200000-0000-0000-0000-0000000000b3'
  ]::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('08200000-0000-0000-0000-0000000000a1', '08200000-0000-0000-0000-000000000a00', 'Директор pgtap-082', 'director', true, 'active', now() - interval '1 hour'),
  ('08200000-0000-0000-0000-0000000000a2', '08200000-0000-0000-0000-000000000a00', 'Секретарь pgtap-082', 'secretary', true, 'active', now()),
  ('08200000-0000-0000-0000-0000000000a3', '08200000-0000-0000-0000-000000000a00', 'Марат pgtap-082', 'manager', true, 'active', now()),
  ('08200000-0000-0000-0000-0000000000a4', '08200000-0000-0000-0000-000000000a00', 'Ерлан pgtap-082', 'manager', true, 'active', now()),
  ('08200000-0000-0000-0000-0000000000a5', '08200000-0000-0000-0000-000000000a00', 'Сауле pgtap-082', 'manager', true, 'active', now()),
  ('08200000-0000-0000-0000-0000000000a6', '08200000-0000-0000-0000-000000000a00', 'Айгуль pgtap-082', 'employee', true, 'active', now()),
  ('08200000-0000-0000-0000-0000000000a7', '08200000-0000-0000-0000-000000000a00', 'Стас pgtap-082', 'employee', true, 'active', now()),
  ('08200000-0000-0000-0000-0000000000a8', '08200000-0000-0000-0000-000000000a00', 'Жанна pgtap-082', 'employee', true, 'active', now()),
  ('08200000-0000-0000-0000-0000000000a9', '08200000-0000-0000-0000-000000000a00', 'Икс pgtap-082', 'employee', true, 'active', now()),
  ('08200000-0000-0000-0000-0000000000aa', '08200000-0000-0000-0000-000000000a00', 'Данияр pgtap-082', 'employee', true, 'active', now()),
  ('08200000-0000-0000-0000-0000000000ab', '08200000-0000-0000-0000-000000000a00', 'Нурлан pgtap-082', 'manager', true, 'active', now()),
  ('08200000-0000-0000-0000-0000000000b1', '08200000-0000-0000-0000-000000000b00', 'Директор B pgtap-082', 'director', true, 'active', now() - interval '1 hour'),
  ('08200000-0000-0000-0000-0000000000b2', '08200000-0000-0000-0000-000000000b00', 'Мади B pgtap-082', 'manager', true, 'active', now()),
  ('08200000-0000-0000-0000-0000000000b3', '08200000-0000-0000-0000-000000000b00', 'Ботагоз B pgtap-082', 'employee', true, 'active', now());

insert into departments (id, company_id, name, head_id, parent_id) values
  ('08200000-0000-0000-0000-0000000000d1', '08200000-0000-0000-0000-000000000a00', 'Продажи pgtap-082', '08200000-0000-0000-0000-0000000000a3', null),
  ('08200000-0000-0000-0000-0000000000d2', '08200000-0000-0000-0000-000000000a00', 'Опт pgtap-082', '08200000-0000-0000-0000-0000000000a4', '08200000-0000-0000-0000-0000000000d1'),
  ('08200000-0000-0000-0000-0000000000d3', '08200000-0000-0000-0000-000000000a00', 'Склад pgtap-082', '08200000-0000-0000-0000-0000000000a5', null),
  ('08200000-0000-0000-0000-0000000000db', '08200000-0000-0000-0000-000000000b00', 'Отдел B pgtap-082', '08200000-0000-0000-0000-0000000000b2', null);

update profiles p set department_id = x.dep
  from (values ('08200000-0000-0000-0000-0000000000a3'::uuid, '08200000-0000-0000-0000-0000000000d1'::uuid),
               ('08200000-0000-0000-0000-0000000000a6'::uuid, '08200000-0000-0000-0000-0000000000d1'::uuid),
               ('08200000-0000-0000-0000-0000000000aa'::uuid, '08200000-0000-0000-0000-0000000000d1'::uuid),
               ('08200000-0000-0000-0000-0000000000a4'::uuid, '08200000-0000-0000-0000-0000000000d2'::uuid),
               ('08200000-0000-0000-0000-0000000000a7'::uuid, '08200000-0000-0000-0000-0000000000d2'::uuid),
               ('08200000-0000-0000-0000-0000000000a5'::uuid, '08200000-0000-0000-0000-0000000000d3'::uuid),
               ('08200000-0000-0000-0000-0000000000a8'::uuid, '08200000-0000-0000-0000-0000000000d3'::uuid),
               ('08200000-0000-0000-0000-0000000000b2'::uuid, '08200000-0000-0000-0000-0000000000db'::uuid),
               ('08200000-0000-0000-0000-0000000000b3'::uuid, '08200000-0000-0000-0000-0000000000db'::uuid)) x(id, dep)
 where p.id = x.id;

create temp table r082 (k text primary key, r jsonb);
grant all on r082 to public;

-- DA = a1, SC = a2, M1 = a3, M2 = a4, M3 = a5, E1 = a6, E2 = a7, E3 = a8, X = a9, E4 = aa, M0 = ab;
-- DB = b1, MB = b2, EB = b3

-- ---------------------------------------------------------------------------
-- 1. «Неделя отдела»: branch_rating()
-- ---------------------------------------------------------------------------
-- the week's points: E1 10 (and 4 the week before, 100 a month ago), E2 5, M1 3, E3 7 (another
-- branch), EB 9 (another company); work accepted this week: E1 in time, E2 late
insert into point_transactions (company_id, user_id, amount, reason, source, created_at) values
  ('08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a6', 10, 'pgtap-082', 'manual', now() - interval '1 day'),
  ('08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a6', 4, 'pgtap-082', 'manual', now() - interval '9 days'),
  ('08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a6', 100, 'pgtap-082', 'manual', now() - interval '30 days'),
  ('08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a7', 5, 'pgtap-082', 'manual', now() - interval '2 days'),
  ('08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a3', 3, 'pgtap-082', 'manual', now() - interval '2 days'),
  ('08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a8', 7, 'pgtap-082', 'manual', now() - interval '2 days'),
  ('08200000-0000-0000-0000-000000000b00', '08200000-0000-0000-0000-0000000000b3', 9, 'pgtap-082', 'manual', now() - interval '2 days');
insert into tasks (company_id, author_id, assignee_id, department_id, title, status, deadline, completed_at, closed_at) values
  ('08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a3', '08200000-0000-0000-0000-0000000000a6', '08200000-0000-0000-0000-0000000000d1',
   'В срок pgtap-082', 'done', now() - interval '1 day', now() - interval '2 days', now() - interval '1 day'),
  ('08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a4', '08200000-0000-0000-0000-0000000000a7', '08200000-0000-0000-0000-0000000000d2',
   'Поздно pgtap-082', 'done', now() - interval '3 days', now() - interval '2 days', now() - interval '1 day');

set local role authenticated;
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select string_agg(r.display_name || ':' || r.points || ':' || r.delta_vs_prev || ':' || coalesce(r.on_time_pct::text, '-') || ':' || r.rank || ':' || r.is_me, ', '
                             order by r.rank, r.display_name)
             from branch_rating() r),
          'Айгуль pgtap-082:10:6:100:1:false, Стас pgtap-082:5:5:0:2:false, Марат pgtap-082:3:3:-:3:true, '
            || 'Данияр pgtap-082:0:0:-:4:false, Ерлан pgtap-082:0:0:-:5:false',
          'M1: himself and his whole branch, the group below included — the week''s points, the change, «в срок», the place; nobody else');
select is((select count(*)::int from branch_rating() r where r.points > 50), 0,
          'the week only: the hundred of a month ago (the balance) is nowhere');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select string_agg(r.display_name || ':' || r.is_me, ', ' order by r.display_name) from branch_rating() r),
          'Ерлан pgtap-082:true, Стас pgtap-082:false',
          'the head of the group: his group only, not the department above');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select is((select string_agg(r.display_name, ', ' order by r.display_name) from branch_rating() r),
          'Жанна pgtap-082, Сауле pgtap-082', 'the head of a neighbour branch: his own, none of M1''s');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select string_agg(r.display_name || ':' || r.points, ', ' order by r.display_name) from branch_rating() r),
          'Ботагоз B pgtap-082:9, Мади B pgtap-082:0', 'a head of another company: his own company only');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ select * from branch_rating() $$, 'P0001', 'forbidden', 'the director has fn_rating');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ select * from branch_rating() $$, 'P0001', 'forbidden', 'the secretary — no');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok($$ select * from branch_rating() $$, 'P0001', 'forbidden', 'an employee — no');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000ab","role":"authenticated"}';
select throws_ok($$ select * from branch_rating() $$, 'P0001', 'forbidden', 'a manager who heads nothing — no');
reset role;
set local request.jwt.claims = '{}';

-- ---------------------------------------------------------------------------
-- 2. «Без уведомлений»: branch_push_reach()
-- ---------------------------------------------------------------------------
-- E1: a device that works; E4: the last push failed after the last good one; M2: his only device
-- switched off; E2: no device; E3 (another branch): no device
insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth, enabled, last_ok_at, last_error, last_error_at) values
  ('08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a6', 'https://fcm.googleapis.com/fcm/send/pgtap-082-1', 'k', 'a', true, now() - interval '1 hour', null, null),
  ('08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000aa', 'https://fcm.googleapis.com/fcm/send/pgtap-082-2', 'k', 'a', true, now() - interval '2 days', 'gone', now() - interval '1 hour'),
  ('08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a4', 'https://fcm.googleapis.com/fcm/send/pgtap-082-3', 'k', 'a', false, now() - interval '1 hour', null, null);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select string_agg(p.full_name || ':' || r.unreachable, ', ' order by p.full_name)
             from branch_push_reach() r join profiles p on p.id = r.user_id),
          'Айгуль pgtap-082:false, Данияр pgtap-082:true, Ерлан pgtap-082:true, Стас pgtap-082:true',
          'M1: each person of his branch — reached or not; not himself, nobody of another branch');
select is((select count(*)::int from push_subscriptions where company_id = '08200000-0000-0000-0000-000000000a00'), 0,
          'the subscriptions themselves stay closed to him');
select is((select pg_get_function_result('branch_push_reach()'::regprocedure)),
          'TABLE(user_id uuid, unreachable boolean)',
          'the verdict only: the person and whether pushes reach him — no devices, errors or times');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select string_agg(p.full_name || ':' || r.unreachable, ', ' order by p.full_name)
             from branch_push_reach() r join profiles p on p.id = r.user_id),
          'Стас pgtap-082:true', 'the head of the group: his group only');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select is((select string_agg(r.user_id::text, ', ') from branch_push_reach() r),
          '08200000-0000-0000-0000-0000000000a8', 'the head of a neighbour branch: his own');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select string_agg(r.user_id::text, ', ') from branch_push_reach() r),
          '08200000-0000-0000-0000-0000000000b3', 'a head of another company: his own');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ select * from branch_push_reach() $$, 'P0001', 'forbidden', 'the director has push_health');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ select * from branch_push_reach() $$, 'P0001', 'forbidden', 'the secretary has push_health');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok($$ select * from branch_push_reach() $$, 'P0001', 'forbidden', 'an employee — no');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000ab","role":"authenticated"}';
select throws_ok($$ select * from branch_push_reach() $$, 'P0001', 'forbidden', 'a manager who heads nothing — no');
reset role;
set local request.jwt.claims = '{}';

-- ---------------------------------------------------------------------------
-- 3. «Лента дня»: branch_day_events(p_from)
-- ---------------------------------------------------------------------------
-- tasks given now: f1 of «Продажи» to E1, f2 the director's to E2 (of the group), f3 of «Склад»,
-- f4 the director's to M1, f5 the director's to X; and a points line and an announcement
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status) values
  ('08200000-0000-0000-0000-000000000301', '08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a3', '08200000-0000-0000-0000-0000000000a6', '08200000-0000-0000-0000-0000000000d1', 'Отдела pgtap-082', 'sent'),
  ('08200000-0000-0000-0000-000000000302', '08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a1', '08200000-0000-0000-0000-0000000000a7', null, 'Директор Стасу pgtap-082', 'sent'),
  ('08200000-0000-0000-0000-000000000303', '08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a5', '08200000-0000-0000-0000-0000000000a8', '08200000-0000-0000-0000-0000000000d3', 'Склада pgtap-082', 'sent'),
  ('08200000-0000-0000-0000-000000000304', '08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a1', '08200000-0000-0000-0000-0000000000a3', null, 'Директор Марату pgtap-082', 'sent'),
  ('08200000-0000-0000-0000-000000000305', '08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a1', '08200000-0000-0000-0000-0000000000a9', null, 'Директор Иксу pgtap-082', 'sent'),
  ('08200000-0000-0000-0000-000000000306', '08200000-0000-0000-0000-000000000b00', '08200000-0000-0000-0000-0000000000b2', '08200000-0000-0000-0000-0000000000b3', '08200000-0000-0000-0000-0000000000db', 'Чужая pgtap-082', 'sent');
update tasks set status = 'accepted' where id = '08200000-0000-0000-0000-000000000301';
insert into tv_events (company_id, kind, actor_id, task_id, payload) values
  ('08200000-0000-0000-0000-000000000a00', 'points', '08200000-0000-0000-0000-0000000000a6', null, '{"name": "Айгуль pgtap-082", "amount": 10}'),
  ('08200000-0000-0000-0000-000000000a00', 'announcement', '08200000-0000-0000-0000-0000000000a1', null, '{"name": "Директор pgtap-082", "title": "Объявление pgtap-082"}');
select is((select count(*)::int from tv_events where company_id = '08200000-0000-0000-0000-000000000a00' and task_id::text like '08200000-0000-0000-0000-0000000003%'),
          6, 'setup: the wall wrote the day of the six tasks of A (one taken)');

set local role authenticated;
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select string_agg(right(e.task_id::text, 3) || ':' || e.kind, ', ' order by e.task_id, e.kind)
             from branch_day_events(now() - interval '1 hour') e),
          '301:task_accepted, 301:task_sent, 302:task_sent, 304:task_sent',
          'M1: his department''s task, the director''s to his group''s person and to himself — not another branch''s, not a stranger''s, no points, no announcement');
select is((select e.payload ->> 'name' from branch_day_events(now() - interval '1 hour') e
            where e.task_id = '08200000-0000-0000-0000-000000000302'),
          'Стас pgtap-082', 'in the shape the director''s day reads (the wall''s line: the person, the title)');
select is((select count(*)::int from branch_day_events(now() + interval '1 hour') e), 0, 'nothing before p_from');
select is((select count(*)::int from branch_day_events(now() - interval '1 hour', 2) e), 2, 'no more than asked');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select string_agg(right(e.task_id::text, 3) || ':' || e.kind, ', ' order by e.task_id)
             from branch_day_events(now() - interval '1 hour') e),
          '302:task_sent', 'the head of the group: his person''s, nothing of the department above');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select is((select string_agg(right(e.task_id::text, 3), ', ') from branch_day_events(now() - interval '1 hour') e),
          '303', 'the head of a neighbour branch: his own');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select string_agg(right(e.task_id::text, 3), ', ') from branch_day_events(now() - interval '1 hour') e),
          '306', 'a head of another company: his own company''s');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ select * from branch_day_events(now() - interval '1 hour') $$, 'P0001', 'forbidden', 'the director reads the wall''s events');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ select * from branch_day_events(now() - interval '1 hour') $$, 'P0001', 'forbidden', 'the secretary — no');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok($$ select * from branch_day_events(now() - interval '1 hour') $$, 'P0001', 'forbidden', 'an employee — no');
select is((select count(*)::int from tv_events), 0, 'and the wall''s events stay closed to her');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select count(*)::int from tv_events), 0, 'as to the head: he reads them only through his function');
reset role;
set local request.jwt.claims = '{}';

-- ---------------------------------------------------------------------------
-- 4. The branch is the structure: a head on leave keeps it, the one standing in has his own
-- ---------------------------------------------------------------------------
update profiles set availability = 'vacation' where id = '08200000-0000-0000-0000-0000000000a4';
set local role authenticated;
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select string_agg(r.display_name, ', ' order by r.display_name) from branch_rating() r),
          'Ерлан pgtap-082, Стас pgtap-082', 'the head of the group on leave reads his group as before');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select count(*)::int from branch_rating()), 5, 'M1, standing in for him, reads the same branch as before');
select is((select count(*)::int from branch_push_reach()), 4, '…and the same people''s pushes');
reset role;
set local request.jwt.claims = '{}';

-- ---------------------------------------------------------------------------
-- 4b. A removed group's people go to the department above, whoever removes it; a top department's
--     people stay without one. «Передал Марат» on a copy passed on
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-082-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['08200000-0000-0000-0000-0000000000c1', '08200000-0000-0000-0000-0000000000c2', '08200000-0000-0000-0000-0000000000c3',
                    '08200000-0000-0000-0000-0000000000c4', '08200000-0000-0000-0000-0000000000c5']::uuid[]) u(id);
insert into profiles (id, company_id, full_name, role, is_active, availability) values
  ('08200000-0000-0000-0000-0000000000c1', '08200000-0000-0000-0000-000000000a00', 'Гульнара pgtap-082', 'manager', true, 'active'),
  ('08200000-0000-0000-0000-0000000000c2', '08200000-0000-0000-0000-000000000a00', 'Тимур pgtap-082', 'employee', true, 'active'),
  ('08200000-0000-0000-0000-0000000000c3', '08200000-0000-0000-0000-000000000a00', 'Ушедший pgtap-082', 'employee', false, 'active'),
  ('08200000-0000-0000-0000-0000000000c4', '08200000-0000-0000-0000-000000000a00', 'Камила pgtap-082', 'employee', true, 'active'),
  ('08200000-0000-0000-0000-0000000000c5', '08200000-0000-0000-0000-000000000a00', 'Кассир pgtap-082', 'employee', true, 'active');
insert into departments (id, company_id, name, head_id, parent_id) values
  ('08200000-0000-0000-0000-0000000000e1', '08200000-0000-0000-0000-000000000a00', 'Розница pgtap-082', '08200000-0000-0000-0000-0000000000c1', '08200000-0000-0000-0000-0000000000d1'),
  ('08200000-0000-0000-0000-0000000000e2', '08200000-0000-0000-0000-000000000a00', 'Ночная смена pgtap-082', null, '08200000-0000-0000-0000-0000000000d3'),
  ('08200000-0000-0000-0000-0000000000e5', '08200000-0000-0000-0000-000000000a00', 'Касса pgtap-082', null, null);
update profiles p set department_id = x.dep
  from (values ('08200000-0000-0000-0000-0000000000c1'::uuid, '08200000-0000-0000-0000-0000000000e1'::uuid),
               ('08200000-0000-0000-0000-0000000000c2'::uuid, '08200000-0000-0000-0000-0000000000e1'::uuid),
               ('08200000-0000-0000-0000-0000000000c3'::uuid, '08200000-0000-0000-0000-0000000000e1'::uuid),
               ('08200000-0000-0000-0000-0000000000c4'::uuid, '08200000-0000-0000-0000-0000000000e2'::uuid),
               ('08200000-0000-0000-0000-0000000000c5'::uuid, '08200000-0000-0000-0000-0000000000e5'::uuid)) x(id, dep)
 where p.id = x.id;

set local role authenticated;
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select delete_department('08200000-0000-0000-0000-0000000000e1') - 'department_id'),
          '{"people": 3, "children": 0, "duplicate": false}'::jsonb,
          'the director removes the group «Розница» under «Продажи»: three people in it');
select lives_ok($$ select delete_department('08200000-0000-0000-0000-0000000000e5') $$, 'and the top department «Касса»');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select delete_department('08200000-0000-0000-0000-0000000000e2') $$, 'the secretary removes the group «Ночная смена» under «Склад»');
reset role;
set local request.jwt.claims = '{}';
select is((select string_agg(p.full_name || ':' || p.role::text || ':' || coalesce(d.name, '-'), ', ' order by p.full_name)
             from profiles p left join departments d on d.id = p.department_id
            where p.id in ('08200000-0000-0000-0000-0000000000c1', '08200000-0000-0000-0000-0000000000c2', '08200000-0000-0000-0000-0000000000c3',
                           '08200000-0000-0000-0000-0000000000c4', '08200000-0000-0000-0000-0000000000c5')),
          'Гульнара pgtap-082:employee:Продажи pgtap-082, Камила pgtap-082:employee:Склад pgtap-082, Кассир pgtap-082:employee:-, '
            || 'Тимур pgtap-082:employee:Продажи pgtap-082, Ушедший pgtap-082:employee:Продажи pgtap-082',
          'a group''s people go one level up — its head, leading nothing now, an employee there, and who left with them; a top department''s stay without one');
set local role authenticated;
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select ok((select count(*) from branch_rating() r where r.user_id in ('08200000-0000-0000-0000-0000000000c1', '08200000-0000-0000-0000-0000000000c2')) = 2,
          'and the head of «Продажи» has them in his branch now');
reset role;
set local request.jwt.claims = '{}';

-- the copy of a task passed on names who passed it, with no case to decline
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('08200000-0000-0000-0000-000000000401', '08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a1', '08200000-0000-0000-0000-0000000000a3', 'Передаст pgtap-082', 'accepted'),
  ('08200000-0000-0000-0000-000000000402', '08200000-0000-0000-0000-000000000a00', '08200000-0000-0000-0000-0000000000a1', '08200000-0000-0000-0000-0000000000a9', 'Переназначит pgtap-082', 'sent');
set local role authenticated;
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ insert into r082 select 'pass', pass_task('08200000-0000-0000-0000-000000000401', '08200000-0000-0000-0000-0000000000a9') $$,
                'M1 passes the director''s task to X («Передать»)');
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r082 select 'reassign', reassign_task('08200000-0000-0000-0000-000000000402', '08200000-0000-0000-0000-0000000000a6') $$,
                'the director gives X''s task to E1 instead («Передать» of the director)');
reset role;
set local request.jwt.claims = '{}';
select is((select string_agg(m.content, ' | ' order by m.content)
             from task_messages m
            where m.type = 'system'
              and m.task_id in ((select (r->>'new_task_id')::uuid from r082 where k = 'pass'),
                                (select (r->>'new_task_id')::uuid from r082 where k = 'reassign'))),
          'Передал Директор | Передал Марат',
          'the new person reads «Передал Марат», not «Передана от Марат»');

-- ---------------------------------------------------------------------------
-- 5. Grants
-- ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', 'branch_rating()', 'execute')
          and has_function_privilege('authenticated', 'branch_push_reach()', 'execute')
          and has_function_privilege('authenticated', 'branch_day_events(timestamptz, int)', 'execute'),
          'the three are for signed-in people (their bodies decide who)');
select ok(not has_function_privilege('anon', 'branch_rating()', 'execute')
          and not has_function_privilege('anon', 'branch_push_reach()', 'execute')
          and not has_function_privilege('anon', 'branch_day_events(timestamptz, int)', 'execute'),
          'none for anonymous');
select ok(not has_function_privilege('authenticated', 'head_desk_branch_head()', 'execute')
          and not has_function_privilege('anon', 'head_desk_branch_head()', 'execute'),
          'the helper is internal');
set local role authenticated;
set local request.jwt.claims = '{"sub":"08200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok($$ select head_desk_branch_head() $$, '42501', null, 'a call of the helper straight is refused');
reset role;
set local request.jwt.claims = '{}';
select ok((select bool_and(p.prosecdef and p.proconfig @> array['search_path=public'])
             from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname in ('branch_rating', 'branch_push_reach', 'branch_day_events', 'head_desk_branch_head')),
          'every one runs as its owner with search_path = public');

select * from finish();
rollback;
