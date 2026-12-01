-- A department is the work of its people (D-241: departments_overview's direct_* figures) and a
-- subtask is due no later than its order (D-242), 20261203100000_department_people_work.sql.
-- Company A (window all day): director DA; D1 «Продажи» (M1) with D2 «Опт» (M2) under it; D3 «Склад»
-- (M3) at the top; E1, E2 in D1; E3 in D2; E4 in D3; E5 in no department; secretary SC.
-- Company B: director DB, EB in its department.
begin;
select plan(60);

insert into companies (id, name, settings) values
  ('08100000-0000-0000-0000-000000000a00', 'pgtap-081 Компания', '{"delivery_window": {"from": "00:00", "to": "24:00"}}'),
  ('08100000-0000-0000-0000-000000000b00', 'pgtap-081 Чужая', '{"delivery_window": {"from": "00:00", "to": "24:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-081-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a3',
    '08100000-0000-0000-0000-0000000000a4', '08100000-0000-0000-0000-0000000000a5', '08100000-0000-0000-0000-0000000000a6',
    '08100000-0000-0000-0000-0000000000a7', '08100000-0000-0000-0000-0000000000a8', '08100000-0000-0000-0000-0000000000a9',
    '08100000-0000-0000-0000-0000000000aa',
    '08100000-0000-0000-0000-0000000000b1', '08100000-0000-0000-0000-0000000000b2']::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-000000000a00', 'Директор pgtap-081', 'director', true, 'active', now() - interval '1 hour'),
  ('08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-000000000a00', 'Марат pgtap-081', 'manager', true, 'active', now()),
  ('08100000-0000-0000-0000-0000000000a3', '08100000-0000-0000-0000-000000000a00', 'Ерлан pgtap-081', 'manager', true, 'active', now()),
  ('08100000-0000-0000-0000-0000000000a4', '08100000-0000-0000-0000-000000000a00', 'Сауле pgtap-081', 'manager', true, 'active', now()),
  ('08100000-0000-0000-0000-0000000000a5', '08100000-0000-0000-0000-000000000a00', 'Айгуль pgtap-081', 'employee', true, 'active', now()),
  ('08100000-0000-0000-0000-0000000000a6', '08100000-0000-0000-0000-000000000a00', 'Данияр pgtap-081', 'employee', true, 'active', now()),
  ('08100000-0000-0000-0000-0000000000a7', '08100000-0000-0000-0000-000000000a00', 'Стас pgtap-081', 'employee', true, 'active', now()),
  ('08100000-0000-0000-0000-0000000000a8', '08100000-0000-0000-0000-000000000a00', 'Жанна pgtap-081', 'employee', true, 'active', now()),
  ('08100000-0000-0000-0000-0000000000a9', '08100000-0000-0000-0000-000000000a00', 'Бекзат pgtap-081', 'employee', true, 'active', now()),
  ('08100000-0000-0000-0000-0000000000aa', '08100000-0000-0000-0000-000000000a00', 'Секретарь pgtap-081', 'secretary', true, 'active', now()),
  ('08100000-0000-0000-0000-0000000000b1', '08100000-0000-0000-0000-000000000b00', 'Директор B pgtap-081', 'director', true, 'active', now()),
  ('08100000-0000-0000-0000-0000000000b2', '08100000-0000-0000-0000-000000000b00', 'Сотрудник B pgtap-081', 'employee', true, 'active', now());

insert into departments (id, company_id, name, head_id, parent_id) values
  ('08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000a00', 'Продажи pgtap-081', '08100000-0000-0000-0000-0000000000a2', null),
  ('08100000-0000-0000-0000-0000000000d2', '08100000-0000-0000-0000-000000000a00', 'Опт pgtap-081', '08100000-0000-0000-0000-0000000000a3', '08100000-0000-0000-0000-0000000000d1'),
  ('08100000-0000-0000-0000-0000000000d3', '08100000-0000-0000-0000-000000000a00', 'Склад pgtap-081', '08100000-0000-0000-0000-0000000000a4', null),
  ('08100000-0000-0000-0000-0000000000db', '08100000-0000-0000-0000-000000000b00', 'Отдел B pgtap-081', null, null);

update profiles p set department_id = x.dep
  from (values ('08100000-0000-0000-0000-0000000000a2'::uuid, '08100000-0000-0000-0000-0000000000d1'::uuid),
               ('08100000-0000-0000-0000-0000000000a5'::uuid, '08100000-0000-0000-0000-0000000000d1'::uuid),
               ('08100000-0000-0000-0000-0000000000a6'::uuid, '08100000-0000-0000-0000-0000000000d1'::uuid),
               ('08100000-0000-0000-0000-0000000000a3'::uuid, '08100000-0000-0000-0000-0000000000d2'::uuid),
               ('08100000-0000-0000-0000-0000000000a7'::uuid, '08100000-0000-0000-0000-0000000000d2'::uuid),
               ('08100000-0000-0000-0000-0000000000a4'::uuid, '08100000-0000-0000-0000-0000000000d3'::uuid),
               ('08100000-0000-0000-0000-0000000000a8'::uuid, '08100000-0000-0000-0000-0000000000d3'::uuid),
               ('08100000-0000-0000-0000-0000000000b2'::uuid, '08100000-0000-0000-0000-0000000000db'::uuid)) x(id, dep)
 where p.id = x.id;

-- the work, written as the service
insert into tasks (id, company_id, author_id, assignee_id, department_id, delegated_from, title, status, deadline, scheduled_send_at) values
  -- the director's own tasks to people of the departments
  ('08100000-0000-0000-0000-000000000101', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a5', null, null, 'T1 pgtap-081', 'accepted', null, null),
  ('08100000-0000-0000-0000-000000000102', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a5', null, null, 'T2 pgtap-081', 'pending_review', null, null),
  ('08100000-0000-0000-0000-000000000103', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a7', null, null, 'T3 pgtap-081', 'sent', null, null),
  ('08100000-0000-0000-0000-000000000104', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a9', null, null, 'T4 pgtap-081', 'sent', null, null),
  ('08100000-0000-0000-0000-000000000105', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'T5 pgtap-081', 'accepted', null, null),
  ('08100000-0000-0000-0000-000000000106', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a3', null, null, 'T6 pgtap-081', 'accepted', null, null),
  ('08100000-0000-0000-0000-000000000108', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a5', null, null, 'T8 pgtap-081', 'done', null, null),
  ('08100000-0000-0000-0000-000000000109', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a8', null, null, 'T9 pgtap-081', 'sent', null, null),
  ('08100000-0000-0000-0000-000000000110', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a5', null, null, 'T10 pgtap-081', 'scheduled', null, now() + interval '10 hour'),
  -- a department's own task, and the subtasks of T5 and T6
  ('08100000-0000-0000-0000-000000000107', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a6', '08100000-0000-0000-0000-0000000000d1', null, 'T7 pgtap-081', 'accepted', null, null),
  ('08100000-0000-0000-0000-000000000115', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a6', '08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000105', 'T5 pgtap-081', 'sent', null, null),
  ('08100000-0000-0000-0000-000000000116', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a3', '08100000-0000-0000-0000-0000000000a7', '08100000-0000-0000-0000-0000000000d2', '08100000-0000-0000-0000-000000000106', 'T6 pgtap-081', 'sent', null, null),
  -- company B
  ('08100000-0000-0000-0000-0000000001b1', '08100000-0000-0000-0000-000000000b00', '08100000-0000-0000-0000-0000000000b1', '08100000-0000-0000-0000-0000000000b2', null, null, 'B pgtap-081', 'sent', null, null),
  -- P2: the orders to the heads
  ('08100000-0000-0000-0000-000000000120', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P20 pgtap-081', 'sent', now() + interval '5 day', null),
  ('08100000-0000-0000-0000-000000000121', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P21 pgtap-081', 'sent', now() + interval '5 day', null),
  ('08100000-0000-0000-0000-000000000123', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P23 pgtap-081', 'sent', now() + interval '5 day', null),
  ('08100000-0000-0000-0000-000000000124', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P24 pgtap-081', 'sent', null, null);

create temp table r081 (k text primary key, r jsonb);
grant all on r081 to public;

-- one department's figures as one line: «open/in_work/waiting | direct_open/direct_in_work/direct_waiting»
create function pg_temp.figures(p_dep uuid) returns text
language sql stable as $$
  select coalesce((select o.open || '/' || o.in_work || '/' || o.waiting || ' | '
                          || o.direct_open || '/' || o.direct_in_work || '/' || o.direct_waiting
                     from departments_overview() o where o.department_id = p_dep), '-')
$$;
grant execute on function pg_temp.figures(uuid) to public;

-- ===========================================================================
-- P1. departments_overview: the director's own tasks to the people of a department
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(pg_temp.figures('08100000-0000-0000-0000-0000000000d1'), '1/1/0 | 7/2/1',
          'P1 (director): D1 — the head''s own task T7 above; below T1, T2, the order T5 passed down to its head (its subtask not twice) and P20–P24 to the head');
select is(pg_temp.figures('08100000-0000-0000-0000-0000000000d2'), '0/0/0 | 2/1/0',
          'P1 (director): D2 — its own people: T3 and the order T6 its head passed down');
select is(pg_temp.figures('08100000-0000-0000-0000-0000000000d3'), '0/0/0 | 1/0/0', 'P1 (director): D3 — T9');
select is((select sum(o.direct_open)::int from departments_overview() o), 10,
          'P1: a person in no department is in none (T4); done and held tasks are no open work (T8, T10)');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000aa","role":"authenticated"}';
select is(pg_temp.figures('08100000-0000-0000-0000-0000000000d1') || ' ; ' || pg_temp.figures('08100000-0000-0000-0000-0000000000d2'),
          '1/1/0 | 7/2/1 ; 0/0/0 | 2/1/0', 'P1: the secretary sees what the director sees');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is(pg_temp.figures('08100000-0000-0000-0000-0000000000d1') || ' ; ' || pg_temp.figures('08100000-0000-0000-0000-0000000000d2')
          || ' ; ' || pg_temp.figures('08100000-0000-0000-0000-0000000000d3'),
          '2/1/0 | 2/1/1 ; 1/0/0 | 1/0/0 ; -',
          'P1 (head): his branch only; he runs the subtasks (above), so the orders passed down and his own task are not counted below again');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is(pg_temp.figures('08100000-0000-0000-0000-0000000000d3') || ' ; ' || pg_temp.figures('08100000-0000-0000-0000-0000000000d1'),
          '0/0/0 | 1/0/0 ; -', 'P1: the head of another branch sees his own department only');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select is((select count(*)::int from departments_overview()), 0, 'P1: an employee gets nothing');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select string_agg(right(o.department_id::text, 2) || ':' || o.direct_open, ',') from departments_overview() o), 'db:1',
          'P1: another company''s director sees his own department and its own work, none of A''s');
reset role;
select ok(has_function_privilege('authenticated', 'departments_overview(timestamptz)', 'execute')
          and has_function_privilege('service_role', 'departments_overview(timestamptz)', 'execute')
          and not has_function_privilege('anon', 'departments_overview(timestamptz)', 'execute'),
          'P1: given again after the new shape — signed-in people and the service, not anon');
select is((select array_agg(p.proconfig::text) from pg_proc p where p.proname = 'departments_overview'), array['{search_path=public}'],
          'P1: and its search_path');

-- ===========================================================================
-- P2. A subtask is due no later than its order
-- ===========================================================================
select ok(has_function_privilege('authenticated', 'delegate_task(uuid, uuid, text, uuid, timestamptz)', 'execute')
          and has_function_privilege('service_role', 'delegate_task(uuid, uuid, text, uuid, timestamptz)', 'execute')
          and not has_function_privilege('anon', 'delegate_task(uuid, uuid, text, uuid, timestamptz)', 'execute')
          and to_regprocedure('delegate_task(uuid, uuid, text, uuid)') is null,
          'P2: delegate_task has one signature, given to signed-in people and the service, not anon');

set local role authenticated;
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r081 select 'd20', delegate_task('08100000-0000-0000-0000-000000000120', '08100000-0000-0000-0000-0000000000a5') $$,
                'P2: M1 delegates P20 as it is');
select throws_ok($$ select delegate_task('08100000-0000-0000-0000-000000000121', '08100000-0000-0000-0000-0000000000a6', null,
                                         '08100000-0000-0000-0000-0000000c0021', now() + interval '7 day') $$,
                 'P0001', 'deadline_past_parent', 'P2: «Делегировать» with a deadline past the order''s is refused');
select throws_ok($$ select delegate_task('08100000-0000-0000-0000-000000000121', '08100000-0000-0000-0000-0000000000a6', null,
                                         '08100000-0000-0000-0000-0000000c0021', now() - interval '1 hour') $$,
                 'P0001', 'deadline_in_past', 'P2: and one already gone');
select lives_ok($$ insert into r081 select 'd21', delegate_task('08100000-0000-0000-0000-000000000121', '08100000-0000-0000-0000-0000000000a6', null,
                                                                 '08100000-0000-0000-0000-0000000c0021', now() + interval '3 day') $$,
                'P2: an earlier one is taken — with the same key the refusals kept nothing');
select is((select (delegate_task('08100000-0000-0000-0000-000000000121', '08100000-0000-0000-0000-0000000000a6', null,
                                 '08100000-0000-0000-0000-0000000c0021', now() + interval '3 day')->>'duplicate')::boolean),
          true, 'P2: the same key again is a duplicate');
reset role;
select is((select array[(c.deadline = p.deadline)::text, (d.deadline = now() + interval '3 day')::text]
             from tasks c, tasks p, tasks d
            where c.id = (select (r->>'child_task_id')::uuid from r081 where k = 'd20') and p.id = '08100000-0000-0000-0000-000000000120'
              and d.id = (select (r->>'child_task_id')::uuid from r081 where k = 'd21')),
          array['true', 'true'], 'P2: by default the subtask is due when the order is; the earlier date the head gave stays');

-- moving the subtask's deadline: «Срок», «Согласовать», «Изменить задачу», a direct update
set local role authenticated;
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ select extend_task_deadline((select (r->>'child_task_id')::uuid from r081 where k = 'd21'), now() + interval '6 day') $$,
                 'P0001', 'deadline_past_parent', 'P2: «Срок» past the order''s is refused');
select lives_ok($$ select extend_task_deadline((select (r->>'child_task_id')::uuid from r081 where k = 'd21'), now() + interval '4 day') $$,
                'P2: within it, taken');
select throws_ok($$ select edit_task(task_id => (select (r->>'child_task_id')::uuid from r081 where k = 'd21'), new_title => 'P21 pgtap-081',
                                     change_deadline => true, new_deadline => now() + interval '9 day') $$,
                 'P0001', 'deadline_past_parent', 'P2: «Изменить задачу» past the order''s is refused');
select throws_ok($$ select edit_task(task_id => (select (r->>'child_task_id')::uuid from r081 where k = 'd21'), new_title => 'P21 pgtap-081',
                                     change_deadline => true, new_deadline => null) $$,
                 'P0001', 'deadline_past_parent', 'P2: and taking the deadline away while the order has one');
select throws_ok($$ update tasks set deadline = now() + interval '8 day' where id = (select (r->>'child_task_id')::uuid from r081 where k = 'd21') $$,
                 'P0001', 'deadline_past_parent', 'P2: a direct update past the order''s is refused');
select throws_ok($$ update tasks set deadline = null where id = (select (r->>'child_task_id')::uuid from r081 where k = 'd20') $$,
                 'P0001', 'deadline_past_parent', 'P2: nor takes the deadline away');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ select request_deadline((select (r->>'child_task_id')::uuid from r081 where k = 'd21'), now() + interval '8 day', 'жду', gen_random_uuid()) $$,
                'P2: the person asks for a date past the order''s');
select throws_ok($$ update tasks set deadline = now() + interval '1 day' where id = (select (r->>'child_task_id')::uuid from r081 where k = 'd21') $$,
                 'P0001', 'forbidden_field_update', 'P2: the subtask''s person moves no deadline herself, not even earlier');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ select answer_deadline_request((select (r->>'child_task_id')::uuid from r081 where k = 'd21'), true, gen_random_uuid()) $$,
                 'P0001', 'deadline_past_parent', 'P2: «Согласовать» past the order''s is refused');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ select request_deadline((select (r->>'child_task_id')::uuid from r081 where k = 'd21'), now() + interval '4 day 12 hour', 'жду', gen_random_uuid()) $$,
                'P2: she asks again, within the order''s');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select answer_deadline_request((select (r->>'child_task_id')::uuid from r081 where k = 'd21'), true, gen_random_uuid()) $$,
                'P2: «Согласовать» within it is taken');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_ok($$ select extend_task_deadline((select (r->>'child_task_id')::uuid from r081 where k = 'd21'), now() + interval '2 day') $$,
                 'P0001', 'forbidden', 'P2: the head of another department moves nothing of it');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$ select extend_task_deadline((select (r->>'child_task_id')::uuid from r081 where k = 'd21'), now() + interval '2 day') $$,
                 'P0001', 'task_not_found', 'P2: another company finds nothing');

-- the director: not past his own order either; he moves the order first, and the subtasks follow
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ select edit_task(task_id => (select (r->>'child_task_id')::uuid from r081 where k = 'd21'), new_title => 'P21 pgtap-081',
                                     change_deadline => true, new_deadline => now() + interval '9 day') $$,
                 'P0001', 'deadline_past_parent', 'P2: the director moves no subtask past his own order');
select throws_ok($$ select reassign_task((select (r->>'child_task_id')::uuid from r081 where k = 'd21'), '08100000-0000-0000-0000-0000000000a5',
                                         gen_random_uuid(), now() + interval '9 day', true) $$,
                 'P0001', 'deadline_past_parent', 'P2: nor gives it to another person with a later date (the copy is a subtask too)');
select lives_ok($$ select extend_task_deadline('08100000-0000-0000-0000-000000000121', now() + interval '10 day') $$,
                'P2: he moves his order P21 to ten days');
reset role;
select is((select (c.deadline = now() + interval '4 day 12 hour')::text from tasks c
            where c.id = (select (r->>'child_task_id')::uuid from r081 where k = 'd21')),
          'true', 'P2: the head''s earlier date of the subtask stays — it still fits');
set local role authenticated;
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select edit_task(task_id => (select (r->>'child_task_id')::uuid from r081 where k = 'd21'), new_title => 'P21 pgtap-081',
                                    change_deadline => true, new_deadline => now() + interval '9 day') $$,
                'P2: now the director may move the subtask to nine days');
select lives_ok($$ select extend_task_deadline('08100000-0000-0000-0000-000000000121', now() + interval '2 day');
                   select extend_task_deadline('08100000-0000-0000-0000-000000000120', now() + interval '8 day') $$,
                'P2: he moves P21 in to two days and P20 out to eight');
reset role;
select is((select (c.deadline = now() + interval '2 day')::text || ' / ' || (d.deadline = now() + interval '8 day')::text
             from tasks c, tasks d
            where c.id = (select (r->>'child_task_id')::uuid from r081 where k = 'd21')
              and d.id = (select (r->>'child_task_id')::uuid from r081 where k = 'd20')),
          'true / true', 'P2: a subtask past the order''s new date is pulled in to it; one that kept the order''s date follows it out');

-- a chain of three
set local role authenticated;
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r081 select 'd23', delegate_task('08100000-0000-0000-0000-000000000123', '08100000-0000-0000-0000-0000000000a3') $$,
                'P2: M1 delegates P23 to M2');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok($$ select delegate_task((select (r->>'child_task_id')::uuid from r081 where k = 'd23'), '08100000-0000-0000-0000-0000000000a7', null,
                                         gen_random_uuid(), now() + interval '6 day') $$,
                 'P0001', 'deadline_past_parent', 'P2: down the chain too — not past the link above');
select lives_ok($$ insert into r081 select 'd23b', delegate_task((select (r->>'child_task_id')::uuid from r081 where k = 'd23'), '08100000-0000-0000-0000-0000000000a7',
                                                                  null, gen_random_uuid(), now() + interval '4 day') $$,
                'P2: M2 delegates it on to E3 a day earlier');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select extend_task_deadline('08100000-0000-0000-0000-000000000123', now() + interval '3 day') $$,
                'P2: the director moves P23 in to three days');
reset role;
select is((select string_agg((t.deadline = now() + interval '3 day')::text, ' ' order by t.created_at) from tasks t
            where t.id in ((select (r->>'child_task_id')::uuid from r081 where k = 'd23'), (select (r->>'child_task_id')::uuid from r081 where k = 'd23b'))),
          'true true', 'P2: both links below are pulled in to it, down the chain');

-- an order without a deadline puts no limit
set local role authenticated;
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r081 select 'd24', delegate_task('08100000-0000-0000-0000-000000000124', '08100000-0000-0000-0000-0000000000a5', null,
                                                                 gen_random_uuid(), now() + interval '20 day') $$,
                'P2: an order with no deadline: the subtask is given any');
select lives_ok($$ select extend_task_deadline((select (r->>'child_task_id')::uuid from r081 where k = 'd24'), now() + interval '30 day');
                   select extend_task_deadline((select (r->>'child_task_id')::uuid from r081 where k = 'd24'), null) $$,
                'P2: moved later, or taken away');
reset role;
select is((select c.deadline from tasks c where c.id = (select (r->>'child_task_id')::uuid from r081 where k = 'd24')), null::timestamptz,
          'P2: none at all');

-- what the service left due past its order: the migration's last step (a copy of it)
set local request.jwt.claims = '{}';
update tasks set deadline = now() + interval '40 day' where id = (select (r->>'child_task_id')::uuid from r081 where k = 'd20');
update tasks set deadline = null where id = (select (r->>'child_task_id')::uuid from r081 where k = 'd23');
insert into tasks (id, company_id, author_id, assignee_id, department_id, delegated_from, title, status, deadline, scheduled_send_at) values
  -- an order already late: its subtasks keep their dates (never pulled to a date gone)
  ('08100000-0000-0000-0000-000000000130', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P30 pgtap-081', 'accepted', now() - interval '1 day', null),
  ('08100000-0000-0000-0000-000000000131', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a5', '08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000130', 'P30 pgtap-081', 'accepted', now() + interval '5 day', null),
  ('08100000-0000-0000-0000-000000000132', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a6', '08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000130', 'P30 pgtap-081', 'pending_review', now() + interval '5 day', null),
  ('08100000-0000-0000-0000-000000000133', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a6', '08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000130', 'P30 pgtap-081', 'done', now() + interval '5 day', null),
  -- an order with a date, its subtask without one; and a held one past it
  ('08100000-0000-0000-0000-000000000134', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P34 pgtap-081', 'accepted', now() + interval '2 day', null),
  ('08100000-0000-0000-0000-000000000135', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a5', '08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000134', 'P34 pgtap-081', 'sent', null, null),
  ('08100000-0000-0000-0000-000000000136', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a6', '08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000134', 'P34 pgtap-081', 'scheduled', now() + interval '4 day', now() + interval '10 hour'),
  -- chains of three: the link below follows the middle one; a handed-in last link stays
  ('08100000-0000-0000-0000-000000000137', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P37 pgtap-081', 'accepted', now() + interval '3 day', null),
  ('08100000-0000-0000-0000-000000000138', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a3', '08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000137', 'P37 pgtap-081', 'accepted', now() + interval '6 day', null),
  ('08100000-0000-0000-0000-000000000139', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a3', '08100000-0000-0000-0000-0000000000a7', '08100000-0000-0000-0000-0000000000d2', '08100000-0000-0000-0000-000000000138', 'P37 pgtap-081', 'accepted', now() + interval '6 day', null),
  ('08100000-0000-0000-0000-000000000140', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P40 pgtap-081', 'accepted', now() + interval '3 day', null),
  ('08100000-0000-0000-0000-000000000141', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a3', '08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000140', 'P40 pgtap-081', 'accepted', now() + interval '6 day', null),
  ('08100000-0000-0000-0000-000000000142', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a3', '08100000-0000-0000-0000-0000000000a7', '08100000-0000-0000-0000-0000000000d2', '08100000-0000-0000-0000-000000000141', 'P40 pgtap-081', 'pending_review', now() + interval '6 day', null);
create temp table heard081 as
select (select count(*) from notification_deliveries d join tasks t on t.id = d.task_id where t.company_id = '08100000-0000-0000-0000-000000000a00') as pushes,
       (select count(*) from task_messages m where m.company_id = '08100000-0000-0000-0000-000000000a00') as lines;
do $$
declare
  v_moved int;
begin
  with recursive walk (id, due, depth) as (
    select t.id, t.deadline, 0
      from tasks t
     where t.delegated_from is null
       and exists (select 1 from tasks c where c.delegated_from = t.id)
    union all
    select c.id,
           case when c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework')
                     and w.due is not null and w.due > now()
                     and (c.deadline is null or c.deadline > w.due)
                then w.due
                else c.deadline end,
           w.depth + 1
      from walk w
      join tasks c on c.delegated_from = w.id
     where w.depth < 16
  )
  update tasks t
     set deadline = w.due
    from walk w
   where w.id = t.id and w.depth > 0
     and t.deadline is distinct from w.due;
  get diagnostics v_moved = row_count;
end
$$;
select is((select string_agg(right(t.id::text, 3) || ':' || case when t.deadline is null then '-'
                                                                 when t.deadline = now() then 'now'
                                                                 else round(extract(epoch from t.deadline - now()) / 86400)::text || 'd' end,
                             ' ' order by t.id)
             from tasks t
            where t.id between '08100000-0000-0000-0000-000000000131' and '08100000-0000-0000-0000-000000000142'
              and t.delegated_from is not null),
          '131:5d 132:5d 133:5d 135:2d 136:2d 138:3d 139:3d 141:3d 142:6d',
          'P2 (migration): to-do subtasks are pulled in to an order''s date ahead; under a late order nothing moves (never to «now» or the past); the handed-in and the closed stay; a chain follows its middle link');
select is((select (c.deadline = p.deadline)::text from tasks c, tasks p
            where c.id = (select (r->>'child_task_id')::uuid from r081 where k = 'd20') and p.id = '08100000-0000-0000-0000-000000000120')
          || ' / ' || (select (c.deadline = now() + interval '3 day')::text from tasks c
                        where c.id = (select (r->>'child_task_id')::uuid from r081 where k = 'd23')),
          'true / true', 'P2 (migration): one past its order and one without a date get the order''s');
select is((select (count(*) filter (where c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework')))::int
             from tasks c join tasks p on p.id = c.delegated_from
            where c.company_id = '08100000-0000-0000-0000-000000000a00'
              and p.deadline > now() and (c.deadline is null or c.deadline > p.deadline)),
          0, 'P2 (migration): no subtask still to do is due past an order''s date ahead, nor dateless under it');
select is((select (select count(*) from notification_deliveries d join tasks t on t.id = d.task_id where t.company_id = '08100000-0000-0000-0000-000000000a00') - h.pushes
                  || ' / ' || (select count(*) from task_messages m where m.company_id = '08100000-0000-0000-0000-000000000a00') - h.lines
             from heard081 h),
          '0 / 0', 'P2 (migration): a correction of the data — no push, no line in any task');

-- ===========================================================================
-- P2. Work sent back for rework, and the copies of a handover and a pass
-- ===========================================================================
set local request.jwt.claims = '{}';
insert into tasks (id, company_id, author_id, assignee_id, department_id, delegated_from, title, status, deadline, accepted_at, completed_at) values
  ('08100000-0000-0000-0000-000000000150', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P50 pgtap-081', 'sent', now() + interval '3 day', null, null),
  -- an order already late, its subtask handed in with its own later date
  ('08100000-0000-0000-0000-000000000151', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P51 pgtap-081', 'accepted', now() - interval '1 day', now() - interval '2 day', null),
  ('08100000-0000-0000-0000-000000000152', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a5', '08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000151', 'P51 pgtap-081', 'pending_review', now() + interval '3 day', now() - interval '1 day', now() - interval '1 hour'),
  -- an order ahead, its subtask (left by the service) due past it
  ('08100000-0000-0000-0000-000000000153', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P53 pgtap-081', 'accepted', now() + interval '2 day', now() - interval '2 day', null),
  ('08100000-0000-0000-0000-000000000154', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a5', '08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000153', 'P53 pgtap-081', 'accepted', now() + interval '5 day', now() - interval '1 day', null),
  ('08100000-0000-0000-0000-000000000155', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a1', '08100000-0000-0000-0000-0000000000a2', null, null, 'P55 pgtap-081', 'accepted', now() + interval '2 day', now() - interval '2 day', null),
  ('08100000-0000-0000-0000-000000000156', '08100000-0000-0000-0000-000000000a00', '08100000-0000-0000-0000-0000000000a2', '08100000-0000-0000-0000-0000000000a3', '08100000-0000-0000-0000-0000000000d1', '08100000-0000-0000-0000-000000000155', 'P55 pgtap-081', 'accepted', now() + interval '6 day', now() - interval '1 day', null);
set local role authenticated;
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r081 select 'd50', delegate_task('08100000-0000-0000-0000-000000000150', '08100000-0000-0000-0000-0000000000a5') $$,
                'P2: M1 delegates P50 (three days) to E1');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r081 where k = 'd50'), 'accepted');
                   select transition_task((select (r->>'child_task_id')::uuid from r081 where k = 'd50'), 'pending_review') $$,
                'P2: E1 hands it in');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select extend_task_deadline('08100000-0000-0000-0000-000000000150', now() + interval '1 hour') $$,
                'P2: the director moves P50 in to the hour');
reset role;
select is((select (deadline = now() + interval '3 day')::text from tasks where id = (select (r->>'child_task_id')::uuid from r081 where k = 'd50')),
          'true', 'P2: the work handed in keeps the date it was handed in against');
set local role authenticated;
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r081 where k = 'd50'), 'rework', '{"comment": "Доделать"}'::jsonb);
                   select transition_task('08100000-0000-0000-0000-000000000152', 'rework', '{"comment": "Доделать"}'::jsonb) $$,
                'P2 (SEC4-2): M1 sends both handed-in subtasks back for rework');
reset role;
select is((select string_agg(right(t.id::text, 3) || ':' || t.status::text || ':' || (t.deadline = case when t.id = '08100000-0000-0000-0000-000000000152' then now() + interval '3 day'
                                                                                                      else now() + interval '1 hour' end)::text, ' ' order by right(t.id::text, 3))
             from tasks t where t.id in ((select (r->>'child_task_id')::uuid from r081 where k = 'd50'), '08100000-0000-0000-0000-000000000152')),
          (select string_agg(x, ' ' order by x) from unnest(array[right((select r->>'child_task_id' from r081 where k = 'd50'), 3) || ':rework:true',
                                                                 '152:rework:true']) x),
          'P2 (SEC4-2): back in work it is due with its order''s hour; under an order already late it keeps its own date');
set local role authenticated;
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r081 select 'ra54', reassign_task('08100000-0000-0000-0000-000000000154', '08100000-0000-0000-0000-0000000000a6') $$,
                'P2: «Переназначить» of a subtask carrying a date past its order goes through');
select lives_ok($$ insert into r081 select 'ra52', reassign_task('08100000-0000-0000-0000-000000000152', '08100000-0000-0000-0000-0000000000a6') $$,
                'P2: and of one under an order already late');
set local request.jwt.claims = '{"sub":"08100000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ insert into r081 select 'pa56', pass_task('08100000-0000-0000-0000-000000000156', '08100000-0000-0000-0000-0000000000a5') $$,
                'P2: and «Передать» of a subtask carrying a date past its order');
reset role;
select is((select string_agg(x.k || ':' || (t.deadline = case x.k when 'ra52' then now() + interval '3 day' else now() + interval '2 day' end)::text, ' ' order by x.k)
             from r081 x join tasks t on t.id = (x.r->>'new_task_id')::uuid where x.k in ('ra54', 'ra52', 'pa56')),
          'pa56:true ra52:true ra54:true',
          'P2: a copy carrying a late date is cut to its order''s date ahead; under a late order it keeps what it carries');

select * from finish();
rollback;
