-- The wall and the work passed down (20261129130000_department_wall, D-223, D-224). «Передать…» makes
-- one piece of work two rows of `tasks`; the wall shows and counts it once, by the one who does it:
-- the subtask gives the events, its parent (the echo) does not — «принял» of the passing on, «сдал»
-- of the way up, «принято» of the director; «принято сегодня», the week's bars, «в работе», the
-- overdue figure, the people's load, the rating's «сдано» and the order on the wall count one work
-- once. A task the manager took himself, or did himself after recalling the subtask, is his work; a
-- department's task is an ordinary line; a chain of two departments counts its last link; another
-- company sees nothing. task_echo and the inline halves the counts use agree.
-- Own fixtures (dev has live data — every count is of this company's own rows): company A — director
-- DA, kiosk TA, department D1 (head M1: E1, E2) with D2 under it (head M2: E3); company B — director
-- DB, kiosk TB, EB. T1…T6 — DA's orders to M1, K1 — M1's department task to E2.
begin;
select plan(94);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('07200000-0000-0000-0000-000000000a00', 'pgtap-072 Компания A',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "points_enabled": true}'),
  ('07200000-0000-0000-0000-000000000b00', 'pgtap-072 Компания B',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "points_enabled": true}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, now(), now(),
       '', '', '', '', '', '', '', ''
  from (values ('07200000-0000-0000-0000-0000000000a1'::uuid, 'pgtap-072-da@demo.local'),
               ('07200000-0000-0000-0000-0000000000a2'::uuid, 'pgtap-072-m1@demo.local'),
               ('07200000-0000-0000-0000-0000000000a3'::uuid, 'pgtap-072-m2@demo.local'),
               ('07200000-0000-0000-0000-0000000000a6'::uuid, 'pgtap-072-e1@demo.local'),
               ('07200000-0000-0000-0000-0000000000a7'::uuid, 'pgtap-072-e2@demo.local'),
               ('07200000-0000-0000-0000-0000000000a8'::uuid, 'pgtap-072-e3@demo.local'),
               ('07200000-0000-0000-0000-0000000000a9'::uuid, 'pgtap-072-ta@demo.local'),
               ('07200000-0000-0000-0000-0000000000b1'::uuid, 'pgtap-072-db@demo.local'),
               ('07200000-0000-0000-0000-0000000000b6'::uuid, 'pgtap-072-eb@demo.local'),
               ('07200000-0000-0000-0000-0000000000b9'::uuid, 'pgtap-072-tb@demo.local')) u(id, email);

insert into profiles (id, company_id, full_name, role, is_active, availability) values
  ('07200000-0000-0000-0000-0000000000a1', '07200000-0000-0000-0000-000000000a00', 'pgtap-072 Директор A', 'director', true, 'active'),
  ('07200000-0000-0000-0000-0000000000a2', '07200000-0000-0000-0000-000000000a00', 'Марат pgtap-072', 'manager', true, 'active'),
  ('07200000-0000-0000-0000-0000000000a3', '07200000-0000-0000-0000-000000000a00', 'Ерлан pgtap-072', 'manager', true, 'active'),
  ('07200000-0000-0000-0000-0000000000a6', '07200000-0000-0000-0000-000000000a00', 'Мади pgtap-072', 'employee', true, 'active'),
  ('07200000-0000-0000-0000-0000000000a7', '07200000-0000-0000-0000-000000000a00', 'Айгуль pgtap-072', 'employee', true, 'active'),
  ('07200000-0000-0000-0000-0000000000a8', '07200000-0000-0000-0000-000000000a00', 'Жанна pgtap-072', 'employee', true, 'active'),
  ('07200000-0000-0000-0000-0000000000a9', '07200000-0000-0000-0000-000000000a00', 'pgtap-072 Стена A', 'tv', true, 'active'),
  ('07200000-0000-0000-0000-0000000000b1', '07200000-0000-0000-0000-000000000b00', 'pgtap-072 Директор B', 'director', true, 'active'),
  ('07200000-0000-0000-0000-0000000000b6', '07200000-0000-0000-0000-000000000b00', 'Сотрудник B pgtap-072', 'employee', true, 'active'),
  ('07200000-0000-0000-0000-0000000000b9', '07200000-0000-0000-0000-000000000b00', 'pgtap-072 Стена B', 'tv', true, 'active');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('07200000-0000-0000-0000-0000000000d1', '07200000-0000-0000-0000-000000000a00', 'Продажи pgtap-072', '07200000-0000-0000-0000-0000000000a2', null),
  ('07200000-0000-0000-0000-0000000000d2', '07200000-0000-0000-0000-000000000a00', 'Опт pgtap-072', '07200000-0000-0000-0000-0000000000a3', '07200000-0000-0000-0000-0000000000d1');

update profiles p set department_id = x.dep
  from (values ('07200000-0000-0000-0000-0000000000a2'::uuid, '07200000-0000-0000-0000-0000000000d1'::uuid),
               ('07200000-0000-0000-0000-0000000000a6'::uuid, '07200000-0000-0000-0000-0000000000d1'::uuid),
               ('07200000-0000-0000-0000-0000000000a7'::uuid, '07200000-0000-0000-0000-0000000000d1'::uuid),
               ('07200000-0000-0000-0000-0000000000a3'::uuid, '07200000-0000-0000-0000-0000000000d2'::uuid),
               ('07200000-0000-0000-0000-0000000000a8'::uuid, '07200000-0000-0000-0000-0000000000d2'::uuid)) x(id, dep)
 where p.id = x.id;

-- the orders, written as the service writes them (no caller: the lane as given). DA = …a1, M1 = …a2,
-- M2 = …a3, E1 = …a6, E2 = …a7, E3 = …a8
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, deadline) values
  ('07200000-0000-0000-0000-000000000101', '07200000-0000-0000-0000-000000000a00', '07200000-0000-0000-0000-0000000000a1', '07200000-0000-0000-0000-0000000000a2', null,
   'Передана pgtap-072', 'sent', null),
  ('07200000-0000-0000-0000-000000000102', '07200000-0000-0000-0000-000000000a00', '07200000-0000-0000-0000-0000000000a1', '07200000-0000-0000-0000-0000000000a2', null,
   'Сам сделал pgtap-072', 'sent', null),
  ('07200000-0000-0000-0000-000000000103', '07200000-0000-0000-0000-000000000a00', '07200000-0000-0000-0000-0000000000a1', '07200000-0000-0000-0000-0000000000a2', null,
   'Отозвал и сделал сам pgtap-072', 'sent', null),
  ('07200000-0000-0000-0000-000000000104', '07200000-0000-0000-0000-000000000a00', '07200000-0000-0000-0000-0000000000a1', '07200000-0000-0000-0000-0000000000a2', null,
   'Просрочена pgtap-072', 'sent', now() - interval '1 hour'),
  ('07200000-0000-0000-0000-000000000105', '07200000-0000-0000-0000-000000000a00', '07200000-0000-0000-0000-0000000000a1', '07200000-0000-0000-0000-0000000000a2', null,
   'Цепочка pgtap-072', 'sent', null),
  ('07200000-0000-0000-0000-000000000106', '07200000-0000-0000-0000-000000000a00', '07200000-0000-0000-0000-0000000000a1', '07200000-0000-0000-0000-0000000000a2', null,
   'Принял раньше pgtap-072', 'sent', null),
  ('07200000-0000-0000-0000-000000000107', '07200000-0000-0000-0000-000000000a00', '07200000-0000-0000-0000-0000000000a2', '07200000-0000-0000-0000-0000000000a7', '07200000-0000-0000-0000-0000000000d1',
   'Задача отдела pgtap-072', 'sent', null),
  ('07200000-0000-0000-0000-0000000001b1', '07200000-0000-0000-0000-000000000b00', '07200000-0000-0000-0000-0000000000b1', '07200000-0000-0000-0000-0000000000b6', null,
   'Чужая pgtap-072', 'sent', null);

-- what the wall answered, kept for the checks
create temp table s072 (k text primary key, r jsonb);
grant all on s072 to public;

-- what the wall's feed says about a task: «kind kind …» in order of kind
create function pg_temp.lines(p_task uuid) returns text
language sql stable as $$
  select coalesce(string_agg(e.kind, ' ' order by e.kind), '')
    from tv_events e where e.task_id = p_task
$$;
-- the subtask of a parent, read as the owner (a person reads only his own)
create function pg_temp.child(p_parent uuid) returns uuid
language sql stable as $$
  select c.id from tasks c where c.delegated_from = p_parent order by c.created_at desc, c.id desc limit 1
$$;

-- ---------------------------------------------------------------------------
-- 1. The rule is internal
-- ---------------------------------------------------------------------------
select ok(
  not has_function_privilege('authenticated', 'task_echo(tasks)', 'execute')
  and not has_function_privilege('anon', 'task_echo(tasks)', 'execute'),
  'task_echo is the wall''s, no client calls it'
);

select is(pg_temp.lines('07200000-0000-0000-0000-000000000101'), 'task_sent',
          'an order given to the manager is a line «Новая задача», as always');
select is(pg_temp.lines('07200000-0000-0000-0000-000000000107'), 'task_sent',
          'a department''s task given by its manager is a line too (D-222)');

-- ---------------------------------------------------------------------------
-- 2. The manager: passes T1, T3, T4, T5 on; does T2 himself; took T6 earlier
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select delegate_task('07200000-0000-0000-0000-000000000101', '07200000-0000-0000-0000-0000000000a6') $$,
                'M1 passes T1 on to E1');
select lives_ok($$ select transition_task('07200000-0000-0000-0000-000000000102', 'accepted') $$, 'M1 takes T2 himself');
select lives_ok($$ select transition_task('07200000-0000-0000-0000-000000000102', 'pending_review', '{"report": {"text": "Сделал сам"}}') $$,
                'and hands it in');
select lives_ok($$ select delegate_task('07200000-0000-0000-0000-000000000103', '07200000-0000-0000-0000-0000000000a7') $$,
                'M1 passes T3 on to E2');
select lives_ok($$ select delegate_task('07200000-0000-0000-0000-000000000104', '07200000-0000-0000-0000-0000000000a6') $$,
                'M1 passes the late T4 on to E1');
select lives_ok($$ select delegate_task('07200000-0000-0000-0000-000000000105', '07200000-0000-0000-0000-0000000000a3') $$,
                'M1 passes T5 on to M2, the head of the department under his');
select lives_ok($$ select transition_task('07200000-0000-0000-0000-000000000106', 'accepted') $$, 'M1 takes T6');
reset role;
-- T6's «Принял» was a transaction of its own, an hour ago
update tv_events set created_at = now() - interval '1 hour' where task_id = '07200000-0000-0000-0000-000000000106';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select delegate_task('07200000-0000-0000-0000-000000000106', '07200000-0000-0000-0000-0000000000a7') $$,
                'then passes T6 on to E2');
reset role;

select is(pg_temp.lines('07200000-0000-0000-0000-000000000101'), 'task_sent',
          'the passing on is no «В работе» of the manager: T1''s line of it is taken back');
select is(pg_temp.lines(pg_temp.child('07200000-0000-0000-0000-000000000101')), '',
          'the subtask is no second «Новая задача»: one order, one line (D-224)');
select is((select e.actor_id from tv_events e where e.task_id = '07200000-0000-0000-0000-000000000101'),
          '07200000-0000-0000-0000-0000000000a2'::uuid, 'the order''s one line is about M1, to whom it was given');
select is(pg_temp.lines('07200000-0000-0000-0000-000000000102'), 'task_accepted task_review task_sent',
          'T2, taken by the manager himself: his «В работе» and «На проверке»');
select is(pg_temp.lines('07200000-0000-0000-0000-000000000106'), 'task_accepted task_sent',
          'T6: the «В работе» of an earlier «Принял» stays — it happened then');
select is(pg_temp.lines('07200000-0000-0000-0000-000000000105'), 'task_sent', 'T5 passed on: no «В работе» either');

select ok((select task_echo(t) from tasks t where t.id = '07200000-0000-0000-0000-000000000101'),
          'T1 in hand with an open subtask is an echo');
select ok(not (select task_echo(t) from tasks t where t.id = '07200000-0000-0000-0000-000000000102'),
          'T2, his own, is not');
select ok(not (select task_echo(t) from tasks t where t.id = pg_temp.child('07200000-0000-0000-0000-000000000101')),
          'nor is the subtask');

-- ---------------------------------------------------------------------------
-- 3. Work in hand: E1 takes S1, S4 waits; the wall counts each work once
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ select transition_task((select id from tasks where title = 'Передана pgtap-072'), 'accepted') $$,
                'E1 takes S1');

set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a9","role":"authenticated"}';
insert into s072 values ('in_hand', tv_summary(false));
reset role;

select is(pg_temp.lines(pg_temp.child('07200000-0000-0000-0000-000000000101')), 'task_accepted',
          'S1 taken: «В работе» of E1');
select is((select (r->'today'->>'in_work')::int from s072 where k = 'in_hand'), 1,
          '«в работе»: S1 once — T1, T3, T4, T5, T6 are in their subtasks'' hands, not twice');
select is((select (r->'counts'->>'overdue')::int from s072 where k = 'in_hand'), 1,
          'the late order passed on is late once — in S4');
select is((select (l->>'active')::int from s072, jsonb_array_elements(r->'load') l
            where k = 'in_hand' and l->>'name' = 'Марат pgtap-072'), 0,
          'the manager''s card: nothing in his hands — his orders are with his people');
select is((select (l->>'active')::int from s072, jsonb_array_elements(r->'load') l
            where k = 'in_hand' and l->>'name' = 'Мади pgtap-072'), 1,
          'E1''s card: S1 in work');

-- the order on the wall shows its work where it is done
set local role authenticated;
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select tv_control(p_mode => 'task', p_task_id => '07200000-0000-0000-0000-000000000104') $$,
                'DA puts T4 on the wall');
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a9","role":"authenticated"}';
insert into s072 values ('focus_t4', tv_focus());
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select tv_control(p_mode => 'task', p_task_id => '07200000-0000-0000-0000-000000000102') $$,
                'DA puts T2 on the wall');
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a9","role":"authenticated"}';
insert into s072 values ('focus_t2', tv_focus());
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select tv_control(p_mode => 'employee', p_employee_id => '07200000-0000-0000-0000-0000000000a2') $$,
                'DA puts M1 on the wall');
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a9","role":"authenticated"}';
insert into s072 values ('focus_m1', tv_focus());
reset role;

select is((select r->'employee'->>'id' from s072 where k = 'focus_t4'), '07200000-0000-0000-0000-0000000000a6',
          'T4 on the wall: E1, who does it');
select is((select (r->'task'->>'id')::uuid from s072 where k = 'focus_t4'), pg_temp.child('07200000-0000-0000-0000-000000000104'),
          'with S4, its story and its thread');
select is((select r->'task'->>'status' from s072 where k = 'focus_t4'), 'sent', 'S4 is new');
select is((select r->'employee'->>'id' from s072 where k = 'focus_t2'), '07200000-0000-0000-0000-0000000000a2',
          'T2 on the wall: the manager, he does it himself');
select is((select (r->'task'->>'id')::uuid from s072 where k = 'focus_t2'), '07200000-0000-0000-0000-000000000102'::uuid,
          'the order itself');
select is((select (r->'counts'->>'work')::int from s072 where k = 'focus_m1'), 0,
          'M1 on the wall: nothing in work — his passed orders are on his people''s cards');
select is((select (r->'counts'->>'review')::int from s072 where k = 'focus_m1'), 1, 'T2, his own, on review');
select is((select string_agg(x->>'id', ',') from s072, jsonb_array_elements(r->'tasks') x where k = 'focus_m1'),
          '07200000-0000-0000-0000-000000000102', 'his list: T2 only');

-- ---------------------------------------------------------------------------
-- 4. The way up: S1 handed in and accepted, T1 goes up and is accepted
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ select transition_task((select id from tasks where title = 'Передана pgtap-072'), 'pending_review', '{"report": {"text": "Готово"}}') $$,
                'E1 hands S1 in');
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task((select id from tasks where title = 'Передана pgtap-072' and delegated_from is not null), 'done') $$,
                'M1 accepts S1 — T1 goes up');
-- T3: the subtask recalled, the manager does it himself
select lives_ok($$ select revoke_task((select id from tasks where title = 'Отозвал и сделал сам pgtap-072' and delegated_from is not null)) $$,
                'M1 recalls S3');
select lives_ok($$ select transition_task('07200000-0000-0000-0000-000000000103', 'pending_review', '{"report": {"text": "Сам"}}') $$,
                'and hands T3 in himself');
reset role;

select is((select status::text from tasks where id = '07200000-0000-0000-0000-000000000101'), 'pending_review',
          'T1 went up for review');
select is(pg_temp.lines(pg_temp.child('07200000-0000-0000-0000-000000000101')), 'task_accepted task_done task_review',
          'S1: «В работе», «На проверке», «Готово» — all E1''s');
select is(pg_temp.lines('07200000-0000-0000-0000-000000000101'), 'task_sent',
          'T1 going up is no «На проверке» of the manager: the work handed up is E1''s');
select is(pg_temp.lines('07200000-0000-0000-0000-000000000103'), 'task_review task_sent',
          'T3 with its subtask recalled: the manager''s own «На проверке»');
select ok(not (select task_echo(t) from tasks t where t.id = '07200000-0000-0000-0000-000000000103'),
          'a recalled subtask is no work below');

-- the chain: M2 passes S5 on to E3, E3 does it, it goes up two levels
set local role authenticated;
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ select delegate_task((select id from tasks where title = 'Цепочка pgtap-072' and assignee_id = '07200000-0000-0000-0000-0000000000a3'), '07200000-0000-0000-0000-0000000000a8') $$,
                'M2 passes S5 on to E3');
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok($$ select transition_task((select id from tasks where title = 'Цепочка pgtap-072'), 'accepted') $$, 'E3 takes it');
select lives_ok($$ select transition_task((select id from tasks where title = 'Цепочка pgtap-072'), 'pending_review', '{"report": {"text": "Сделано"}}') $$,
                'and hands it in');
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ select transition_task((select id from tasks where title = 'Цепочка pgtap-072' and assignee_id = '07200000-0000-0000-0000-0000000000a8'), 'done') $$,
                'M2 accepts — S5 goes up to M1');
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task((select id from tasks where title = 'Цепочка pgtap-072' and assignee_id = '07200000-0000-0000-0000-0000000000a3'), 'done') $$,
                'M1 accepts S5 — T5 goes up to DA');

-- the department's task: E2 does it, M1 accepts
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok($$ select transition_task('07200000-0000-0000-0000-000000000107', 'accepted') $$, 'E2 takes K1');
select lives_ok($$ select transition_task('07200000-0000-0000-0000-000000000107', 'pending_review', '{"report": {"text": "Сдала"}}') $$,
                'and hands it in');
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task('07200000-0000-0000-0000-000000000107', 'done') $$, 'M1 accepts K1');

-- the director accepts what came up
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('07200000-0000-0000-0000-000000000101', 'done') $$, 'DA accepts T1');
select lives_ok($$ select transition_task('07200000-0000-0000-0000-000000000102', 'done') $$, 'DA accepts T2');
select lives_ok($$ select transition_task('07200000-0000-0000-0000-000000000103', 'done') $$, 'DA accepts T3');
select lives_ok($$ select transition_task('07200000-0000-0000-0000-000000000105', 'done') $$, 'DA accepts T5');
reset role;

select is(pg_temp.lines('07200000-0000-0000-0000-000000000101'), 'task_sent', 'T1 accepted is no «Готово» of the manager');
select is(pg_temp.lines('07200000-0000-0000-0000-000000000102'), 'task_accepted task_done task_review task_sent',
          'T2, his own work: «Готово» of the manager');
select is(pg_temp.lines('07200000-0000-0000-0000-000000000103'), 'task_done task_review task_sent',
          'T3, done by himself after the recall: «Готово» of the manager');
select is(pg_temp.lines('07200000-0000-0000-0000-000000000105'), 'task_sent', 'T5: nothing beyond «Новая задача»');
select is(pg_temp.lines(pg_temp.child('07200000-0000-0000-0000-000000000105')), '',
          'S5, passed on again by M2: neither «Новая задача», «В работе», «На проверке» nor «Готово»');
select is(pg_temp.lines(pg_temp.child(pg_temp.child('07200000-0000-0000-0000-000000000105'))),
          'task_accepted task_done task_review', 'the last link of the chain gives all of E3''s work');
select is(pg_temp.lines('07200000-0000-0000-0000-000000000107'), 'task_accepted task_done task_review task_sent',
          'a department''s task: an ordinary line at every step');
select is((select count(*)::int from tv_events e
            where e.company_id = '07200000-0000-0000-0000-000000000a00' and e.kind = 'task_done'), 5,
          '«Готово» five times — S1, T2, T3, E3''s link, K1 — for five pieces of work, not eight');

-- ---------------------------------------------------------------------------
-- 5. The numbers of the day and of the week: one work once
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a9","role":"authenticated"}';
insert into s072 values ('done', tv_summary(false));
insert into s072 values ('rating', tv_rating(false, 'week'));
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select tv_control(p_mode => 'task', p_task_id => '07200000-0000-0000-0000-000000000101') $$,
                'DA puts T1, accepted, on the wall');
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a9","role":"authenticated"}';
insert into s072 values ('focus_t1', tv_focus());
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select tv_control(p_mode => 'task', p_task_id => '07200000-0000-0000-0000-000000000105') $$,
                'and T5, the chain');
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a9","role":"authenticated"}';
insert into s072 values ('focus_t5', tv_focus());
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select tv_control(p_mode => 'employee', p_employee_id => '07200000-0000-0000-0000-0000000000a2') $$,
                'and M1 again');
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000a9","role":"authenticated"}';
insert into s072 values ('focus_m1_done', tv_focus());
reset role;

select is((select (r->'today'->>'done')::int from s072 where k = 'done'), 5,
          '«принято сегодня»: five — T1, T5 and S5 are echoes of S1 and E3''s link');
select is((select (r->'day'->>'done')::int from s072 where k = 'done'), 5, '«Итог дня» says the same');
select is((select (r->'day'->>'people')::int from s072 where k = 'done'), 4,
          'from four people: E1, M1 (T2, T3), E3, E2');
select is((select (r->'week'->-1->>'done')::int from s072 where k = 'done'), 5, 'today''s bar of the week: five');
select is((select (r->'week_result'->>'done')::int from s072 where k = 'done'), 5, 'the week''s result: five');
select is((select (r->'today'->>'sent')::int from s072 where k = 'done'), 7,
          '«поручено сегодня»: seven orders — their passing on is no new order');
select is((select (r->'today'->>'in_work')::int from s072 where k = 'done'), 0,
          'in work: nothing — S4 and S6 wait to be taken, T4 and T6 are their echoes');
select is((select (l->>'done_today')::int from s072, jsonb_array_elements(r->'load') l
            where k = 'done' and l->>'name' = 'Марат pgtap-072'), 2,
          'the manager''s card: T2 and T3 — his own work, not T1 nor T5');
select is((select (l->>'done_today')::int from s072, jsonb_array_elements(r->'load') l
            where k = 'done' and l->>'name' = 'Мади pgtap-072'), 1, 'E1''s card: S1');
select is((select (l->>'done_week')::int from s072, jsonb_array_elements(r->'load') l
            where k = 'done' and l->>'name' = 'Ерлан pgtap-072'), 0, 'M2''s card: S5 was E3''s work');
select is((select (l->>'done_week')::int from s072, jsonb_array_elements(r->'load') l
            where k = 'done' and l->>'name' = 'Жанна pgtap-072'), 1, 'E3''s card: the last link');
select is((select (r->'team'->>'done')::int from s072 where k = 'rating'), 5,
          'the rating''s «сдано» of the team: five, not eight');

select is((select r->'employee'->>'id' from s072 where k = 'focus_t1'), '07200000-0000-0000-0000-0000000000a6',
          'T1 accepted on the wall: E1, who did it');
select is((select r->'task'->>'status' from s072 where k = 'focus_t1'), 'done', 'S1, done');
select is((select r->'employee'->>'id' from s072 where k = 'focus_t5'), '07200000-0000-0000-0000-0000000000a8',
          'T5 on the wall: the chain walked to E3');
select is((select (r->'done_today'->>'count')::int from s072 where k = 'focus_m1_done'), 2,
          'M1 on the wall: accepted today — T2 and T3');
select is((select (r->'rating'->>'done_week')::int from s072 where k = 'focus_m1_done'), 2, 'his week: the same two');
select is((select count(*)::int from s072, jsonb_array_elements(r->'done_recent') x
            where k = 'focus_m1_done'
              and (x->>'id')::uuid in ('07200000-0000-0000-0000-000000000101', '07200000-0000-0000-0000-000000000105')), 0,
          'his recent work lists neither T1 nor T5');

-- task_echo and the halves the counts write inline give one answer on every task of the company
select is(
  (select count(*)::int
     from tasks t
    where t.company_id = '07200000-0000-0000-0000-000000000a00'
      and task_echo(t) is distinct from (
            case
              when t.status in ('sent', 'accepted', 'in_progress', 'rework') then
                exists (select 1 from tasks c where c.delegated_from = t.id
                          and c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review'))
              when t.status in ('pending_review', 'done') then
                exists (select 1 from tasks c where c.delegated_from = t.id and c.status = 'done')
              else false
            end)),
  0, 'task_echo and the inline halves agree');
select is((select count(*)::int from tasks t where t.company_id = '07200000-0000-0000-0000-000000000a00' and task_echo(t)), 5,
          'the echoes: T1, T4, T5, T6 and S5 — not T3, whose subtask was recalled');

-- ---------------------------------------------------------------------------
-- 6. Another company sees nothing of it
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07200000-0000-0000-0000-0000000000b9","role":"authenticated"}';
select is((select count(*)::int from tv_events e where e.company_id = '07200000-0000-0000-0000-000000000a00'), 0,
          'B''s kiosk reads no line of A');
select is((select (tv_summary(false)->'today'->>'done')::int), 0, 'B''s day: nothing accepted');
select is((select (tv_summary(false)->'today'->>'sent')::int), 1, 'B''s own order only');
select is((select tv_focus()->>'mode'), 'ether', 'B''s wall shows none of A''s orders');
select is((select (tv_rating(false, 'week')->'team'->>'done')::int), 0, 'B''s rating counts nothing of A');
reset role;

select * from finish();
rollback;
