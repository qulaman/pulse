-- Department tasks (20261129110000_department_tasks, D-222) and «Передать…» (D-223).
-- A manager runs the department tasks of his branch — accepts, returns, recalls, edits, moves the
-- deadline, reminds, sends a held one now — and nothing else: the director's task given straight to
-- one of his people he sees but does not run, a sibling department's task he does not touch, an
-- employee runs nothing, another company's id is `task_not_found`. A task's lane is stamped at
-- insert and never changes; the director's task passed on stays on the manager with a subtask for
-- his person; the manager accepting the subtask sends his task up with the person's report; a
-- parent closed or changed reaches its subtasks down the chain; a department with open tasks stays.
-- Own fixtures: company A — director DA; departments D1 (head M1) with D2 under it (head M2), D3
-- (head M3), D4 and D5 without a head; managers M1, M2, M3 and MX (no department); employees E1, E4
-- and gone EX in D1, E2 in D2, E3 in D3. Company B — director DB, manager MB (department DB1), EB.
begin;
select plan(228);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('07000000-0000-0000-0000-000000000a00', 'pgtap-070 Компания A',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}}'),
  ('07000000-0000-0000-0000-000000000b00', 'pgtap-070 Компания B',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, now(), now(),
       '', '', '', '', '', '', '', ''
  from (values ('07000000-0000-0000-0000-0000000000a1'::uuid, 'pgtap-070-da@demo.local'),
               ('07000000-0000-0000-0000-0000000000a2'::uuid, 'pgtap-070-m1@demo.local'),
               ('07000000-0000-0000-0000-0000000000a3'::uuid, 'pgtap-070-m2@demo.local'),
               ('07000000-0000-0000-0000-0000000000a4'::uuid, 'pgtap-070-m3@demo.local'),
               ('07000000-0000-0000-0000-0000000000a5'::uuid, 'pgtap-070-mx@demo.local'),
               ('07000000-0000-0000-0000-0000000000a6'::uuid, 'pgtap-070-e1@demo.local'),
               ('07000000-0000-0000-0000-0000000000a7'::uuid, 'pgtap-070-e2@demo.local'),
               ('07000000-0000-0000-0000-0000000000a8'::uuid, 'pgtap-070-e3@demo.local'),
               ('07000000-0000-0000-0000-0000000000a9'::uuid, 'pgtap-070-e4@demo.local'),
               ('07000000-0000-0000-0000-0000000000aa'::uuid, 'pgtap-070-ex@demo.local'),
               ('07000000-0000-0000-0000-0000000000ab'::uuid, 'pgtap-070-ez@demo.local'),
               ('07000000-0000-0000-0000-0000000000b1'::uuid, 'pgtap-070-db@demo.local'),
               ('07000000-0000-0000-0000-0000000000b2'::uuid, 'pgtap-070-mb@demo.local'),
               ('07000000-0000-0000-0000-0000000000b3'::uuid, 'pgtap-070-eb@demo.local')) u(id, email);

insert into profiles (id, company_id, full_name, role, is_active, availability) values
  ('07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-000000000a00', 'pgtap-070 Директор A', 'director', true, 'active'),
  ('07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-000000000a00', 'Марат pgtap-070', 'manager', true, 'active'),
  ('07000000-0000-0000-0000-0000000000a3', '07000000-0000-0000-0000-000000000a00', 'Ерлан pgtap-070', 'manager', true, 'active'),
  ('07000000-0000-0000-0000-0000000000a4', '07000000-0000-0000-0000-000000000a00', 'Сауле pgtap-070', 'manager', true, 'active'),
  ('07000000-0000-0000-0000-0000000000a5', '07000000-0000-0000-0000-000000000a00', 'Безотдела pgtap-070', 'manager', true, 'active'),
  ('07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-000000000a00', 'Айгуль pgtap-070', 'employee', true, 'active'),
  ('07000000-0000-0000-0000-0000000000a7', '07000000-0000-0000-0000-000000000a00', 'Данияр pgtap-070', 'employee', true, 'active'),
  ('07000000-0000-0000-0000-0000000000a8', '07000000-0000-0000-0000-000000000a00', 'Жанна pgtap-070', 'employee', true, 'active'),
  ('07000000-0000-0000-0000-0000000000a9', '07000000-0000-0000-0000-000000000a00', 'Бекзат pgtap-070', 'employee', true, 'active'),
  ('07000000-0000-0000-0000-0000000000aa', '07000000-0000-0000-0000-000000000a00', 'Ушедший pgtap-070', 'employee', false, 'active'),
  ('07000000-0000-0000-0000-0000000000ab', '07000000-0000-0000-0000-000000000a00', 'Бывший руководитель pgtap-070', 'employee', true, 'active'),
  ('07000000-0000-0000-0000-0000000000b1', '07000000-0000-0000-0000-000000000b00', 'pgtap-070 Директор B', 'director', true, 'active'),
  ('07000000-0000-0000-0000-0000000000b2', '07000000-0000-0000-0000-000000000b00', 'Руководитель B pgtap-070', 'manager', true, 'active'),
  ('07000000-0000-0000-0000-0000000000b3', '07000000-0000-0000-0000-000000000b00', 'Сотрудник B pgtap-070', 'employee', true, 'active');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('07000000-0000-0000-0000-0000000000d1', '07000000-0000-0000-0000-000000000a00', 'Продажи pgtap-070', '07000000-0000-0000-0000-0000000000a2', null),
  ('07000000-0000-0000-0000-0000000000d2', '07000000-0000-0000-0000-000000000a00', 'Опт pgtap-070', '07000000-0000-0000-0000-0000000000a3', '07000000-0000-0000-0000-0000000000d1'),
  ('07000000-0000-0000-0000-0000000000d3', '07000000-0000-0000-0000-000000000a00', 'Склад pgtap-070', '07000000-0000-0000-0000-0000000000a4', null),
  ('07000000-0000-0000-0000-0000000000d4', '07000000-0000-0000-0000-000000000a00', 'Закрытый pgtap-070', null, null),
  ('07000000-0000-0000-0000-0000000000d5', '07000000-0000-0000-0000-000000000a00', 'Занятой pgtap-070', null, null),
  ('07000000-0000-0000-0000-0000000000db', '07000000-0000-0000-0000-000000000b00', 'Отдел B pgtap-070', '07000000-0000-0000-0000-0000000000b2', null);

update profiles p set department_id = x.dep
  from (values ('07000000-0000-0000-0000-0000000000a2'::uuid, '07000000-0000-0000-0000-0000000000d1'::uuid),
               ('07000000-0000-0000-0000-0000000000a6'::uuid, '07000000-0000-0000-0000-0000000000d1'::uuid),
               ('07000000-0000-0000-0000-0000000000a9'::uuid, '07000000-0000-0000-0000-0000000000d1'::uuid),
               ('07000000-0000-0000-0000-0000000000aa'::uuid, '07000000-0000-0000-0000-0000000000d1'::uuid),
               ('07000000-0000-0000-0000-0000000000a3'::uuid, '07000000-0000-0000-0000-0000000000d2'::uuid),
               ('07000000-0000-0000-0000-0000000000a7'::uuid, '07000000-0000-0000-0000-0000000000d2'::uuid),
               ('07000000-0000-0000-0000-0000000000a4'::uuid, '07000000-0000-0000-0000-0000000000d3'::uuid),
               ('07000000-0000-0000-0000-0000000000a8'::uuid, '07000000-0000-0000-0000-0000000000d3'::uuid),
               ('07000000-0000-0000-0000-0000000000b2'::uuid, '07000000-0000-0000-0000-0000000000db'::uuid),
               ('07000000-0000-0000-0000-0000000000b3'::uuid, '07000000-0000-0000-0000-0000000000db'::uuid)) x(id, dep)
 where p.id = x.id;

-- the tasks, written as the service writes them (no caller: the lane as given)
-- DA = …a1, M1 = …a2, M2 = …a3, M3 = …a4, E1 = …a6, E2 = …a7, E3 = …a8, E4 = …a9
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, deadline, scheduled_send_at, accepted_at, completed_at, closed_at) values
  -- the director's tasks to M1: passed on from «sent», from «accepted», handed in already
  ('07000000-0000-0000-0000-000000000101', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a2', null,
   'Отчёт по продажам', 'sent', now() + interval '2 day', null, null, null, null),
  ('07000000-0000-0000-0000-000000000102', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a2', null,
   'Сверка склада', 'accepted', now() + interval '2 day', null, now() - interval '1 hour', null, null),
  ('07000000-0000-0000-0000-000000000122', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a2', null,
   'Сданная руководителем', 'pending_review', null, null, now() - interval '2 hour', now() - interval '1 hour', null),
  -- the director's task straight to E1 of D1: M1 sees it, does not run it
  ('07000000-0000-0000-0000-000000000103', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a6', null,
   'Прямая директора', 'pending_review', null, null, now() - interval '2 hour', now() - interval '1 hour', null),
  -- department tasks of D1
  ('07000000-0000-0000-0000-000000000104', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d1',
   'Принять отделом', 'pending_review', null, null, now() - interval '2 hour', now() - interval '1 hour', null),
  ('07000000-0000-0000-0000-000000000105', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d1',
   'Вернуть отделом', 'pending_review', null, null, now() - interval '2 hour', now() - interval '1 hour', null),
  ('07000000-0000-0000-0000-000000000106', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a9', '07000000-0000-0000-0000-0000000000d1',
   'Отозвать отделом', 'accepted', null, null, now() - interval '1 hour', null, null),
  -- D2 under D1, and the sibling D3
  ('07000000-0000-0000-0000-000000000107', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a3', '07000000-0000-0000-0000-0000000000a7', '07000000-0000-0000-0000-0000000000d2',
   'Вложенный отдел', 'pending_review', null, null, now() - interval '2 hour', now() - interval '1 hour', null),
  ('07000000-0000-0000-0000-000000000108', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a4', '07000000-0000-0000-0000-0000000000a8', '07000000-0000-0000-0000-0000000000d3',
   'Соседний отдел', 'pending_review', null, null, now() - interval '2 hour', now() - interval '1 hour', null),
  -- RPCs of D1 against the director's
  ('07000000-0000-0000-0000-000000000109', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d1',
   'Передать отделом', 'accepted', now() + interval '1 day', null, now() - interval '1 hour', null, null),
  ('07000000-0000-0000-0000-000000000110', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d1',
   'Изменить отделом', 'accepted', now() + interval '1 day', null, now() - interval '1 hour', null, null),
  ('07000000-0000-0000-0000-000000000111', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a6', null,
   'Директорская в работе', 'accepted', now() + interval '1 day', null, now() - interval '1 hour', null, null),
  ('07000000-0000-0000-0000-000000000112', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d1',
   'Просьба о сроке', 'sent', now() + interval '1 day', null, null, null, null),
  ('07000000-0000-0000-0000-000000000113', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d1',
   'Отложенная отделом', 'scheduled', now() + interval '2 day', now() + interval '1 hour', null, null, null),
  ('07000000-0000-0000-0000-000000000114', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a6', null,
   'Отложенная директора', 'scheduled', now() + interval '2 day', now() + interval '1 hour', null, null, null),
  -- chains: recalled; edited; deadline three levels down; run by M1 when the person moved on
  ('07000000-0000-0000-0000-000000000115', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a2', null,
   'Цепочка отзыв', 'accepted', null, null, now() - interval '1 hour', null, null),
  ('07000000-0000-0000-0000-000000000116', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a2', null,
   'Цепочка правка', 'accepted', now() + interval '2 day', null, now() - interval '1 hour', null, null),
  ('07000000-0000-0000-0000-000000000117', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a2', null,
   'Цепочка срок', 'accepted', now() + interval '2 day', null, now() - interval '1 hour', null, null),
  ('07000000-0000-0000-0000-000000000118', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a3', '07000000-0000-0000-0000-0000000000d1',
   'Ветка ушла', 'accepted', null, null, now() - interval '1 hour', null, null),
  -- the departments to delete: one with closed work only, one with open work
  ('07000000-0000-0000-0000-000000000119', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d4',
   'Закрыта в отделе', 'done', null, null, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour'),
  ('07000000-0000-0000-0000-000000000120', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d5',
   'Открыта в отделе', 'accepted', null, null, now() - interval '1 hour', null, null),
  -- «Не может» on a department task
  ('07000000-0000-0000-0000-000000000121', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d1',
   'Не может отделом', 'sent', null, null, null, null, null);

create temp table r070 (k text primary key, r jsonb);
grant all on r070 to public;

-- ---------------------------------------------------------------------------
-- 1. The stamp: the lane of the one who gives the task
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into tasks (id, company_id, author_id, assignee_id, department_id, title)
     values ('07000000-0000-0000-0000-000000000201', '07000000-0000-0000-0000-000000000a00',
             '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a6',
             '07000000-0000-0000-0000-0000000000d3', 'Штамп pgtap-070') $$,
  'a manager gives a task to his person'
);
select lives_ok(
  $$ insert into tasks (id, company_id, author_id, assignee_id, title)
     values ('07000000-0000-0000-0000-000000000202', '07000000-0000-0000-0000-000000000a00',
             '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a7', 'Штамп ниже pgtap-070') $$,
  'and to a person of the department under his'
);
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2',
             '07000000-0000-0000-0000-0000000000a8', 'Чужому pgtap-070') $$,
  'P0001', 'not_your_person',
  'not to a person of the sibling department'
);
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, delegated_from)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2',
             '07000000-0000-0000-0000-0000000000a6', 'Не своя подзадача pgtap-070',
             '07000000-0000-0000-0000-000000000103') $$,
  'P0001', 'forbidden',
  'a subtask of a task that is not in his hands is refused'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a5',
             '07000000-0000-0000-0000-0000000000a6', 'Без отдела pgtap-070') $$,
  'P0001', 'no_department',
  'a manager without a department gives no task'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ insert into tasks (id, company_id, author_id, assignee_id, department_id, title)
     values ('07000000-0000-0000-0000-000000000203', '07000000-0000-0000-0000-000000000a00',
             '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a6',
             '07000000-0000-0000-0000-0000000000d1', 'Директор с отделом pgtap-070') $$,
  'the director writes a task naming a department'
);
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, delegated_from)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1',
             '07000000-0000-0000-0000-0000000000a6', 'Подзадача директора pgtap-070',
             '07000000-0000-0000-0000-000000000101') $$,
  'P0001', 'forbidden',
  'the director cannot hang a subtask under the manager''s task'
);
reset role;
select is(
  (select department_id from tasks where id = '07000000-0000-0000-0000-000000000201'),
  '07000000-0000-0000-0000-0000000000d1'::uuid,
  'the manager''s task is his department''s, whatever the client wrote'
);
select is(
  (select department_id from tasks where id = '07000000-0000-0000-0000-000000000202'),
  '07000000-0000-0000-0000-0000000000d1'::uuid,
  'a task to the department below is the giver''s department too'
);
select is(
  (select department_id from tasks where id = '07000000-0000-0000-0000-000000000203'),
  null::uuid,
  'the director''s task is the director''s lane'
);

-- ---------------------------------------------------------------------------
-- 2. can_run_task and task_owner, as the guards ask them
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select ok(
  (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000104')
  and (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000107'),
  'the manager runs his department''s task and the one of the department under it'
);
select ok(
  not (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000108'),
  'not the sibling department''s'
);
select ok(
  not (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000103')
  and not (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000101'),
  'nor the director''s task to his person, nor the director''s task to him'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select ok(
  not (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000104'),
  'an employee runs nothing'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok(
  (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000108'),
  'the director runs any task of the company'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select ok(
  not (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000104'),
  'another company''s director runs nothing here'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-00000000dead","role":"authenticated"}';
select is(
  (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000104'),
  false,
  'no profile, no role: false, not null'
);
select is(
  (select array[task_owner(a), task_owner(b), task_owner(c), task_owner(d)]
     from tasks a, tasks b, tasks c, tasks d
    where a.id = '07000000-0000-0000-0000-000000000104' and b.id = '07000000-0000-0000-0000-000000000107'
      and c.id = '07000000-0000-0000-0000-000000000101' and d.id = '07000000-0000-0000-0000-000000000119'),
  array['07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a3',
        '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a1']::uuid[],
  'the owner: the department''s manager; the director for his lane; the author when nobody leads'
);
select ok(
  not has_function_privilege('authenticated', 'can_run_task(tasks)', 'execute')
  and not has_function_privilege('authenticated', 'task_owner(tasks)', 'execute')
  and not has_function_privilege('anon', 'can_run_task(tasks)', 'execute'),
  'the helpers are internal'
);
select ok(
  has_function_privilege('authenticated', 'delegate_task(uuid, uuid, text, uuid, timestamptz)', 'execute')
  and not has_function_privilege('anon', 'delegate_task(uuid, uuid, text, uuid, timestamptz)', 'execute'),
  'delegate_task is for a signed-in person (its deadline argument, 20261203100000)'
);

-- ---------------------------------------------------------------------------
-- 3. The manager runs the department's work
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000104', 'done') $$,
  'the manager accepts his department''s work'
);
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000105', 'rework', '{"comment": "Добавьте цифры"}') $$,
  'and returns it'
);
select is(
  (select revoke_task('07000000-0000-0000-0000-000000000106') ->> 'action'),
  'revoked',
  'and recalls it'
);
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000107', 'done') $$,
  'and accepts the work of the department under his'
);
select throws_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000108', 'done') $$,
  'P0001', 'invalid_transition',
  'not the sibling department''s'
);
select throws_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000103', 'done') $$,
  'P0001', 'invalid_transition',
  'nor the director''s task given straight to his person'
);
select throws_ok(
  $$ select revoke_task('07000000-0000-0000-0000-000000000103') $$,
  'P0001', 'forbidden',
  'he does not recall it'
);
select throws_ok(
  $$ select extend_task_deadline('07000000-0000-0000-0000-000000000103', now() + interval '3 day') $$,
  'P0001', 'forbidden',
  'nor moves its deadline'
);
reset role;
select is(
  (select string_agg(status::text, ',' order by id) from tasks
    where id in ('07000000-0000-0000-0000-000000000104', '07000000-0000-0000-0000-000000000105',
                 '07000000-0000-0000-0000-000000000106', '07000000-0000-0000-0000-000000000107',
                 '07000000-0000-0000-0000-000000000108', '07000000-0000-0000-0000-000000000103')),
  'pending_review,done,rework,revoked,done,pending_review',
  'what he runs moved, what he does not stayed'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_ok(
  $$ select revoke_task('07000000-0000-0000-0000-000000000109') $$,
  'P0001', 'forbidden',
  'the sibling department''s manager recalls nothing of D1'
);
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000108', 'done') $$,
  'and accepts his own department''s work'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ select revoke_task('07000000-0000-0000-0000-000000000110') $$,
  'P0001', 'forbidden',
  'an employee recalls nothing'
);
select throws_ok(
  $$ select extend_task_deadline('07000000-0000-0000-0000-000000000110', now() + interval '3 day') $$,
  'P0001', 'forbidden',
  'nor moves a deadline'
);
select throws_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000105', 'done') $$,
  'P0001', 'invalid_transition',
  'nor accepts her own work'
);

-- every RPC the manager calls: yes on his department's task, no on the director's
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into r070 select 'reassign', reassign_task('07000000-0000-0000-0000-000000000109', '07000000-0000-0000-0000-0000000000a9');
select throws_ok(
  $$ select reassign_task('07000000-0000-0000-0000-000000000110', '07000000-0000-0000-0000-0000000000a8') $$,
  'P0001', 'not_your_person',
  'reassign_task: not to a person outside his branch'
);
select throws_ok(
  $$ select reassign_task('07000000-0000-0000-0000-000000000111', '07000000-0000-0000-0000-0000000000a9') $$,
  'P0001', 'forbidden',
  'reassign_task: not the director''s task'
);
select is(
  (select edit_task('07000000-0000-0000-0000-000000000110', 'Изменить отделом — точнее') ->> 'edited'),
  'true',
  'edit_task: his department''s task'
);
select throws_ok(
  $$ select edit_task('07000000-0000-0000-0000-000000000110', 'Изменить отделом — точнее',
                      new_assignee_id := '07000000-0000-0000-0000-0000000000a8') $$,
  'P0001', 'not_your_person',
  'edit_task: not to a person outside his branch'
);
select throws_ok(
  $$ select edit_task('07000000-0000-0000-0000-000000000111', 'Директорская — мои слова') $$,
  'P0001', 'forbidden',
  'edit_task: not the director''s task'
);
select lives_ok(
  $$ select extend_task_deadline('07000000-0000-0000-0000-000000000110', now() + interval '3 day') $$,
  'extend_task_deadline: his department''s task'
);
select throws_ok(
  $$ select extend_task_deadline('07000000-0000-0000-0000-000000000111', now() + interval '3 day') $$,
  'P0001', 'forbidden',
  'extend_task_deadline: not the director''s task'
);
select is(
  (select nudge_task('07000000-0000-0000-0000-000000000110') ->> 'too_soon'),
  'false',
  'nudge_task: his department''s task'
);
select throws_ok(
  $$ select nudge_task('07000000-0000-0000-0000-000000000111') $$,
  'P0001', 'forbidden',
  'nudge_task: not the director''s task'
);
select lives_ok(
  $$ select nudge_task('07000000-0000-0000-0000-000000000201') $$,
  'nudge_task: his department''s task not taken yet'
);
select is(
  (select send_task_now('07000000-0000-0000-0000-000000000113') ->> 'status'),
  'sent',
  'send_task_now: his department''s held task'
);
select throws_ok(
  $$ select send_task_now('07000000-0000-0000-0000-000000000114') $$,
  'P0001', 'forbidden',
  'send_task_now: not the director''s'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok(
  $$ select request_deadline('07000000-0000-0000-0000-000000000112', now() + interval '5 day', 'Нужны данные') $$,
  'the person asks the manager for time'
);
select lives_ok(
  $$ select request_deadline('07000000-0000-0000-0000-000000000111', now() + interval '5 day') $$,
  'and the director, on the director''s task'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is(
  (select answer_deadline_request('07000000-0000-0000-0000-000000000112', true) ->> 'approved'),
  'true',
  'answer_deadline_request: the manager agrees on his department''s task'
);
select throws_ok(
  $$ select answer_deadline_request('07000000-0000-0000-0000-000000000111', true) $$,
  'P0001', 'forbidden',
  'answer_deadline_request: not on the director''s'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select nudge_task('07000000-0000-0000-0000-000000000112') $$,
  'the director reminds on a department''s task'
);
reset role;
select is(
  (select string_agg(d.meta ->> 'title', ' | ' order by d.task_id) from notification_deliveries d
    where d.event_kind = 'task_nudge'
      and d.task_id in ('07000000-0000-0000-0000-000000000110', '07000000-0000-0000-0000-000000000112',
                        '07000000-0000-0000-0000-000000000201')),
  'Руководитель напоминает | Директор напоминает | Руководитель ждёт: примите задачу',
  'the reminder''s push names who reminds'
);
select is(
  (select string_agg(m.content, ' | ' order by m.task_id) from task_messages m
    where m.meta ->> 'nudge' = 'true'
      and m.task_id in ('07000000-0000-0000-0000-000000000110', '07000000-0000-0000-0000-000000000112',
                        '07000000-0000-0000-0000-000000000201')),
  'Руководитель напомнил | Директор напомнил | Руководитель напомнил',
  'and so does the line in the thread'
);
select is(
  (select t.author_id::text || ' / ' || t.department_id::text || ' / ' || t.assignee_id::text
     from tasks t, r070 where r070.k = 'reassign' and t.id = (r070.r ->> 'new_task_id')::uuid),
  '07000000-0000-0000-0000-0000000000a2 / 07000000-0000-0000-0000-0000000000d1 / 07000000-0000-0000-0000-0000000000a9',
  'reassign_task: the copy is the manager''s, in his department, to his person'
);
select is(
  (select title || ' / ' || (deadline = now() + interval '3 day')::text
     from tasks where id = '07000000-0000-0000-0000-000000000110'),
  'Изменить отделом — точнее / true',
  'the words and the deadline of his department''s task changed'
);
select is(
  (select deadline from tasks where id = '07000000-0000-0000-0000-000000000112'),
  now() + interval '5 day',
  'the agreed deadline is stored'
);
select is(
  (select title from tasks where id = '07000000-0000-0000-0000-000000000111'),
  'Директорская в работе',
  'the director''s task kept its words'
);

-- another company reaches nothing: the id is not found, not forbidden
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok($$ select revoke_task('07000000-0000-0000-0000-000000000110') $$,
  'P0001', 'task_not_found', 'company B''s manager: revoke_task');
select throws_ok($$ select edit_task('07000000-0000-0000-0000-000000000110', 'Чужие слова') $$,
  'P0001', 'task_not_found', 'company B''s manager: edit_task');
select throws_ok($$ select reassign_task('07000000-0000-0000-0000-000000000110', '07000000-0000-0000-0000-0000000000b3') $$,
  'P0001', 'task_not_found', 'company B''s manager: reassign_task');
select throws_ok($$ select extend_task_deadline('07000000-0000-0000-0000-000000000110', now() + interval '3 day') $$,
  'P0001', 'task_not_found', 'company B''s manager: extend_task_deadline');
select throws_ok($$ select nudge_task('07000000-0000-0000-0000-000000000110') $$,
  'P0001', 'task_not_found', 'company B''s manager: nudge_task');
select throws_ok($$ select answer_deadline_request('07000000-0000-0000-0000-000000000112', true) $$,
  'P0001', 'task_not_found', 'company B''s manager: answer_deadline_request');
select throws_ok($$ select send_task_now('07000000-0000-0000-0000-000000000114') $$,
  'P0001', 'task_not_found', 'company B''s manager: send_task_now');
select throws_ok($$ select transition_task('07000000-0000-0000-0000-000000000105', 'done') $$,
  'P0001', 'task_not_found', 'company B''s manager: transition_task');
select throws_ok($$ select delegate_task('07000000-0000-0000-0000-000000000101', '07000000-0000-0000-0000-0000000000b3') $$,
  'P0001', 'task_not_found', 'company B''s manager: delegate_task');
reset role;

-- «Не может» reaches the one who runs the task
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000121', 'declined', '{"reason": "Нет доступа"}') $$,
  'the person refuses a department task'
);
reset role;
select is(
  (select string_agg(user_id::text, ',') from notification_deliveries
    where task_id = '07000000-0000-0000-0000-000000000121' and event_kind = 'declined'),
  '07000000-0000-0000-0000-0000000000a2',
  '«Не может» goes to the manager, not the director'
);

-- ---------------------------------------------------------------------------
-- 4. «Передать…»: the director's task stays on the manager, the person gets a subtask
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into r070 select 'd1', delegate_task('07000000-0000-0000-0000-000000000101', '07000000-0000-0000-0000-0000000000a6',
                                            'Возьмите цифры у склада', '07000000-0000-0000-0000-00000000c001');
select is(
  (select delegate_task('07000000-0000-0000-0000-000000000101', '07000000-0000-0000-0000-0000000000a6',
                        'Возьмите цифры у склада', '07000000-0000-0000-0000-00000000c001') ->> 'duplicate'),
  'true',
  'a repeat of the same request is a duplicate'
);
select throws_ok(
  $$ select delegate_task('07000000-0000-0000-0000-000000000101', '07000000-0000-0000-0000-0000000000a9') $$,
  'P0001', 'already_delegated',
  'one open subtask at a time'
);
select throws_ok(
  $$ select delegate_task('07000000-0000-0000-0000-000000000102', '07000000-0000-0000-0000-0000000000a8') $$,
  'P0001', 'not_your_person',
  'not to a person outside his branch'
);
select throws_ok(
  $$ select delegate_task('07000000-0000-0000-0000-000000000102', '07000000-0000-0000-0000-0000000000aa') $$,
  'P0001', 'assignee_not_found',
  'not to a person who left'
);
select throws_ok(
  $$ select delegate_task('07000000-0000-0000-0000-000000000102', '07000000-0000-0000-0000-0000000000b3') $$,
  'P0001', 'assignee_not_found',
  'not to a person of another company'
);
select throws_ok(
  $$ select delegate_task('07000000-0000-0000-0000-000000000122', '07000000-0000-0000-0000-0000000000a6') $$,
  'P0001', 'invalid_transition',
  'not a task already handed in'
);
select throws_ok(
  $$ select delegate_task('07000000-0000-0000-0000-000000000103', '07000000-0000-0000-0000-0000000000a9') $$,
  'P0001', 'forbidden',
  'not a task in somebody else''s hands'
);
select throws_ok(
  $$ select delegate_task('07000000-0000-0000-0000-0000000001ff', '07000000-0000-0000-0000-0000000000a6') $$,
  'P0001', 'task_not_found',
  'not a task that does not exist'
);
insert into r070 select 'd2', delegate_task('07000000-0000-0000-0000-000000000102', '07000000-0000-0000-0000-0000000000a9');
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ select delegate_task('07000000-0000-0000-0000-000000000105', '07000000-0000-0000-0000-0000000000a9') $$,
  'P0001', 'forbidden',
  'an employee passes nothing on'
);
select is(
  (select count(*)::int from tasks t, r070 where r070.k = 'd1' and t.id = (r070.r ->> 'child_task_id')::uuid),
  1,
  'the person sees the subtask'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ select delegate_task('07000000-0000-0000-0000-000000000116', '07000000-0000-0000-0000-0000000000a6') $$,
  'P0001', 'forbidden',
  'the director does not pass on (he reassigns)'
);
select is(
  (select count(*)::int from tasks t, r070 where r070.k = 'd1' and t.id = (r070.r ->> 'child_task_id')::uuid),
  1,
  'the director sees the subtask'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok(
  $$ select delegate_task('07000000-0000-0000-0000-000000000116', '07000000-0000-0000-0000-0000000000a7') $$,
  'P0001', 'forbidden',
  'another manager does not pass on M1''s task'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is(
  (select count(*)::int from tasks t, r070 where r070.k = 'd1' and t.id = (r070.r ->> 'child_task_id')::uuid),
  0,
  'the sibling department''s manager does not'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is(
  (select count(*)::int from tasks t, r070 where r070.k = 'd1' and t.id = (r070.r ->> 'child_task_id')::uuid),
  0,
  'nor company B'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is(
  (select count(*)::int from tasks t, r070 where r070.k = 'd1' and t.id = (r070.r ->> 'child_task_id')::uuid),
  1,
  'the manager sees it'
);
reset role;

select is(
  (select r ->> 'assignee' from r070 where k = 'd1'),
  'Айгуль pgtap-070',
  'the answer names the person'
);
select is(
  (select count(*)::int from tasks where delegated_from = '07000000-0000-0000-0000-000000000101'),
  1,
  'one subtask'
);
select is(
  (select status from tasks where id = '07000000-0000-0000-0000-000000000101'),
  'accepted'::task_status,
  'the manager''s task is in work: he took the responsibility'
);
select ok(
  (select acted_at is not null from notification_deliveries
    where task_id = '07000000-0000-0000-0000-000000000101' and event_kind = 'task_sent'
      and user_id = '07000000-0000-0000-0000-0000000000a2'),
  'the director''s receipt says «принял»'
);
select is(
  (select t.author_id::text || ' / ' || t.assignee_id::text || ' / ' || t.department_id::text || ' / '
          || t.title || ' / ' || t.status::text || ' / ' || (t.deadline = now() + interval '2 day')::text
     from tasks t, r070 where r070.k = 'd1' and t.id = (r070.r ->> 'child_task_id')::uuid),
  '07000000-0000-0000-0000-0000000000a2 / 07000000-0000-0000-0000-0000000000a6 / 07000000-0000-0000-0000-0000000000d1 / '
  || 'Отчёт по продажам / sent / true',
  'the subtask: from the manager, to the person, in his department, the task''s words and deadline'
);
select is(
  (select m.content || ' / ' || (m.meta ->> 'delegated_to')
     from task_messages m where m.task_id = '07000000-0000-0000-0000-000000000101' and m.meta ? 'delegated_to'),
  'Делегировал: Айгуль pgtap-070 / ' || (select r ->> 'child_task_id' from r070 where k = 'd1'),
  'the manager''s task says who does it now'
);
select is(
  (select string_agg(m.content, ' / ' order by m.seq)
     from task_messages m, r070
    where r070.k = 'd1' and m.task_id = (r070.r ->> 'child_task_id')::uuid
      and (m.meta ? 'delegated_from' or m.meta ? 'handoff_note')),
  'Делегировал Марат / Возьмите цифры у склада',
  'the subtask says where it came from, and the manager''s word'
);
select ok(
  (select d.meta ->> 'body' like 'Отчёт по продажам%· Возьмите цифры у склада'
     from notification_deliveries d, r070
    where r070.k = 'd1' and d.task_id = (r070.r ->> 'child_task_id')::uuid and d.event_kind = 'task_sent'),
  'the manager''s word rides in the subtask''s push'
);
select is(
  (select count(*)::int from notification_deliveries d
    where d.user_id = '07000000-0000-0000-0000-0000000000a1'
      and d.task_id in ('07000000-0000-0000-0000-000000000101', '07000000-0000-0000-0000-000000000102',
                        (select (r ->> 'child_task_id')::uuid from r070 where k = 'd1'),
                        (select (r ->> 'child_task_id')::uuid from r070 where k = 'd2'))),
  0,
  'the director hears nothing of it'
);
select is(
  (select status from tasks where id = '07000000-0000-0000-0000-000000000102'),
  'accepted'::task_status,
  'passed on from «в работе» too'
);

-- ---------------------------------------------------------------------------
-- 5. The person's work goes up: the manager accepts it, his task goes to the director
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'd1'), 'accepted') $$,
  'the person takes the subtask'
);
select lives_ok(
  $$ select transition_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'd1'), 'pending_review',
                            '{"report": {"text": "Цифры собраны",
                                         "file_path": "07000000-0000-0000-0000-000000000a00/07000000-0000-0000-0000-0000000000a6/r070.jpg"}}') $$,
  'and hands it in with a photo and words'
);
reset role;
select is(
  (select string_agg(d.user_id::text, ',') from notification_deliveries d, r070
    where r070.k = 'd1' and d.task_id = (r070.r ->> 'child_task_id')::uuid and d.event_kind = 'pending_review'),
  '07000000-0000-0000-0000-0000000000a2',
  '«На приёмку» of the subtask goes to the manager'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into r070 select 'up', transition_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'd1'), 'done');
reset role;
select is(
  (select (r ->> 'parent_task_id') || ' / ' || (r ->> 'parent_status') from r070 where k = 'up'),
  '07000000-0000-0000-0000-000000000101 / pending_review',
  'the answer says where the work went'
);
select is(
  (select status from tasks where id = '07000000-0000-0000-0000-000000000101'),
  'pending_review'::task_status,
  'the manager''s task is handed in'
);
select is(
  (select m.sender_id::text || ' / ' || m.type::text || ' / ' || m.content || ' / ' || m.file_path || ' / '
          || (m.meta ->> 'report') || ' / ' || (m.meta ->> 'from_task')
     from task_messages m
    where m.task_id = '07000000-0000-0000-0000-000000000101' and m.meta ? 'from_task'),
  '07000000-0000-0000-0000-0000000000a6 / photo / Цифры собраны / '
  || '07000000-0000-0000-0000-000000000a00/07000000-0000-0000-0000-0000000000a6/r070.jpg / true / '
  || (select r ->> 'child_task_id' from r070 where k = 'd1'),
  'the person''s report moved up in the person''s own name'
);
select is(
  (select count(*)::int || ' / ' || min(meta ->> 'title') from notification_deliveries
    where task_id = '07000000-0000-0000-0000-000000000101' and event_kind = 'pending_review'
      and user_id = '07000000-0000-0000-0000-0000000000a1'),
  '1 / На приёмку · Марат',
  'the director gets one «На приёмку · Марат»'
);

-- the director accepting the subtask himself sends the manager's task up as well
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a9","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'd2'), 'accepted') $$,
  'the second person takes the subtask'
);
select lives_ok(
  $$ select transition_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'd2'), 'pending_review',
                            '{"report": {"text": "Сверено"}}') $$,
  'and hands it in'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into r070 select 'up2', transition_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'd2'), 'done');
reset role;
select is(
  (select status::text || ' / ' || (select count(*) from task_messages m
                                     where m.task_id = '07000000-0000-0000-0000-000000000102' and m.meta ? 'from_task')
     from tasks where id = '07000000-0000-0000-0000-000000000102'),
  'pending_review / 1',
  'accepted by the director, the subtask sends the manager''s task up with the report all the same (20261201100000)'
);
select is(
  (select r ->> 'parent_status' from r070 where k = 'up2'),
  'pending_review',
  'and the answer says so'
);

-- the streak of the work the manager accepted is written (tasks_points), a person still cannot write it
select is(
  (select count(*)::int from profiles
    where id in ('07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000a7',
                 '07000000-0000-0000-0000-0000000000a8')
      and streak_updated_at = now()),
  3,
  '«Принять» of a manager writes the person''s streak (his own department, the one below, the sibling''s own)'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ update profiles set streak_count = 99 where id = '07000000-0000-0000-0000-0000000000a6' $$,
  'P0001', 'forbidden_field_update',
  'and a person does not write a streak on her own card'
);
reset role;

-- ---------------------------------------------------------------------------
-- 6. The parent reaches its subtasks
-- ---------------------------------------------------------------------------
-- recalled: three levels — the director's task, M1's subtask to M2, M2's subtask to E2
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into r070 select 'c15', delegate_task('07000000-0000-0000-0000-000000000115', '07000000-0000-0000-0000-0000000000a3');
insert into r070 select 'c17', delegate_task('07000000-0000-0000-0000-000000000117', '07000000-0000-0000-0000-0000000000a3');
insert into r070 select 'c16', delegate_task('07000000-0000-0000-0000-000000000116', '07000000-0000-0000-0000-0000000000a6');
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
insert into r070 select 'g15', delegate_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'c15'), '07000000-0000-0000-0000-0000000000a7');
insert into r070 select 'g17', delegate_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'c17'), '07000000-0000-0000-0000-0000000000a7');
insert into r070 select 'c18', delegate_task('07000000-0000-0000-0000-000000000118', '07000000-0000-0000-0000-0000000000a7');
reset role;
select is(
  (select t.department_id from tasks t, r070 where r070.k = 'g15' and t.id = (r070.r ->> 'child_task_id')::uuid),
  '07000000-0000-0000-0000-0000000000d2'::uuid,
  'a subtask of a subtask is the lower department''s'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select revoke_task('07000000-0000-0000-0000-000000000115') $$,
  'the director recalls his task'
);
reset role;
select is(
  (select string_agg(t.status::text, ',' order by r070.k)
     from tasks t, r070 where r070.k in ('c15', 'g15') and t.id = (r070.r ->> 'child_task_id')::uuid),
  'revoked,revoked',
  'the subtask and its subtask are recalled with it'
);
select is(
  (select count(*)::int from notification_deliveries d, r070
    where r070.k = 'g15' and d.task_id = (r070.r ->> 'child_task_id')::uuid and d.event_kind = 'revoked'
      and d.user_id = '07000000-0000-0000-0000-0000000000a7'),
  1,
  'the person at the end of the chain hears «Отозвано»'
);

-- edited: the words and the deadline reach the subtask, with one push
update notification_deliveries d set status = 'sent', sent_at = now()
  from r070 where r070.k = 'c16' and d.task_id = (r070.r ->> 'child_task_id')::uuid and d.event_kind = 'task_sent';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select edit_task('07000000-0000-0000-0000-000000000116', 'Цепочка правка — новые слова', 'Подробности директора',
                      null, true, now() + interval '4 day') $$,
  'the director rewrites the task he gave the manager'
);
select lives_ok(
  $$ select extend_task_deadline('07000000-0000-0000-0000-000000000117', now() + interval '5 day') $$,
  'and moves the deadline of another one'
);
reset role;
select is(
  (select t.title || ' / ' || t.body || ' / ' || (t.deadline = now() + interval '4 day')::text || ' / ' || t.status::text
     from tasks t, r070 where r070.k = 'c16' and t.id = (r070.r ->> 'child_task_id')::uuid),
  'Цепочка правка — новые слова / Подробности директора / true / sent',
  'the subtask has the new words, details and deadline, its status kept'
);
select is(
  (select count(*)::int || ' / ' || min(d.meta ->> 'title') from notification_deliveries d, r070
    where r070.k = 'c16' and d.task_id = (r070.r ->> 'child_task_id')::uuid and d.event_kind = 'task_edited'
      and d.user_id = '07000000-0000-0000-0000-0000000000a6'),
  '1 / Задача изменена · срок ' || push_when(now() + interval '4 day'),
  'its person gets one «Задача изменена» with the new deadline'
);
select is(
  (select string_agg(m.content, ' | ' order by m.seq) from task_messages m, r070
    where r070.k = 'c16' and m.task_id = (r070.r ->> 'child_task_id')::uuid
      and (m.meta ? 'task_edited' or m.meta ? 'deadline_changed')),
  'Срок продлён до ' || to_char((now() + interval '4 day') at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI')
  || ' | Текст и подробности изменены · было «Цепочка правка»',
  'and the lines of «Изменить задачу» in its thread'
);
select is(
  (select string_agg((t.deadline = now() + interval '5 day')::text, ',' order by r070.k)
     from tasks t, r070 where r070.k in ('c17', 'g17') and t.id = (r070.r ->> 'child_task_id')::uuid),
  'true,true',
  'a new deadline goes down the whole chain'
);

-- handed in at the end of the chain, «не всё»: up to its manager, then up to the director
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'g17'), 'accepted') $$,
  'the person at the end of the chain takes the work'
);
select lives_ok(
  $$ select transition_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'g17'), 'pending_review',
                            '{"report": {"text": "Сделано частично", "partial": true}}') $$,
  'and hands it in, not all of it'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
insert into r070 select 'up17', transition_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'g17'), 'done');
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into r070 select 'up17b', transition_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'c17'), 'done');
reset role;
select is(
  (select d.user_id::text || ' / ' || (d.meta ->> 'title') from notification_deliveries d, r070
    where r070.k = 'c17' and d.task_id = (r070.r ->> 'child_task_id')::uuid and d.event_kind = 'pending_review'),
  '07000000-0000-0000-0000-0000000000a2 / На приёмку · Ерлан · не всё',
  'the middle manager''s task went to his manager, «не всё» in the push'
);
select is(
  (select status::text from tasks where id = '07000000-0000-0000-0000-000000000117')
  || ' / ' || (select d.user_id::text || ' / ' || (d.meta ->> 'title') from notification_deliveries d
                where d.task_id = '07000000-0000-0000-0000-000000000117' and d.event_kind = 'pending_review'),
  'pending_review / 07000000-0000-0000-0000-0000000000a1 / На приёмку · Марат · не всё',
  'and his, accepted, went to the director'
);
select is(
  (select m.sender_id::text || ' / ' || m.content || ' / ' || (m.meta ->> 'partial') || ' / ' || (m.meta ->> 'from_task')
     from task_messages m where m.task_id = '07000000-0000-0000-0000-000000000117' and m.meta ? 'from_task'),
  '07000000-0000-0000-0000-0000000000a7 / Сделано частично / true / '
  || (select r ->> 'child_task_id' from r070 where k = 'c17'),
  'with the report of the person at the end of the chain, in his name'
);

-- the manager hands his subtask to another of his people: it stays a subtask of his task
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into r070 select 'c16b', reassign_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'c16'),
                                              '07000000-0000-0000-0000-0000000000a9');
reset role;
select is(
  (select t.delegated_from::text || ' / ' || t.department_id::text || ' / ' || t.assignee_id::text
     from tasks t, r070 where r070.k = 'c16b' and t.id = (r070.r ->> 'new_task_id')::uuid),
  '07000000-0000-0000-0000-000000000116 / 07000000-0000-0000-0000-0000000000d1 / 07000000-0000-0000-0000-0000000000a9',
  'the copy keeps the parent, the department, and has the new person'
);

-- run by the upper manager while the subtask's department has moved out of his branch: the
-- subtask follows the parent all the same, and the person cannot use that way himself
set local request.jwt.claims = '{}';
update departments set parent_id = null where id = '07000000-0000-0000-0000-0000000000d2';
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select ok(
  not (select can_run_task(t) from tasks t, r070 where r070.k = 'c18' and t.id = (r070.r ->> 'child_task_id')::uuid),
  'M1 no longer runs the subtask of a department moved out of his branch'
);
set local role authenticated;
select lives_ok(
  $$ select edit_task('07000000-0000-0000-0000-000000000118', 'Ветка ушла — новые слова') $$,
  'he still rewrites his task'
);
reset role;
select is(
  (select t.title from tasks t, r070 where r070.k = 'c18' and t.id = (r070.r ->> 'child_task_id')::uuid),
  'Ветка ушла — новые слова',
  'the subtask followed the new words'
);
-- its own manager sets its words apart; the person may not write the parent's words into it
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok(
  $$ select edit_task((select (r ->> 'child_task_id')::uuid from r070 where k = 'c18'), 'Свои слова Ерлана') $$,
  'the subtask''s own manager rewrites it'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select throws_ok(
  $$ update tasks set title = 'Сам себе'
      where id = (select (r ->> 'child_task_id')::uuid from r070 where k = 'c18') $$,
  'P0001', 'forbidden_field_update',
  'the person does not rewrite his subtask'
);
select throws_ok(
  $$ update tasks set title = 'Ветка ушла — новые слова'
      where id = (select (r ->> 'child_task_id')::uuid from r070 where k = 'c18') $$,
  'P0001', 'forbidden_field_update',
  'not even with the parent''s words: a subtask follows its parent only from inside the trigger'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select revoke_task('07000000-0000-0000-0000-000000000118') $$,
  'and recalls his task'
);
reset role;
select is(
  (select t.title || ' / ' || t.status::text from tasks t, r070 where r070.k = 'c18' and t.id = (r070.r ->> 'child_task_id')::uuid),
  'Свои слова Ерлана / revoked',
  'the subtask is recalled with it'
);
set local request.jwt.claims = '{}';
update departments set parent_id = '07000000-0000-0000-0000-0000000000d1' where id = '07000000-0000-0000-0000-0000000000d2';

-- ---------------------------------------------------------------------------
-- 7. The lane and the parent link do not change
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ update tasks set department_id = '07000000-0000-0000-0000-0000000000d3' where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'the director does not move a task to another department'
);
select throws_ok(
  $$ update tasks set delegated_from = null where id = (select (r ->> 'child_task_id')::uuid from r070 where k = 'd1') $$,
  'P0001', 'forbidden_field_update',
  'nor cuts a subtask from its parent'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ update tasks set department_id = null where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'the manager does not move his task into the director''s lane'
);
select throws_ok(
  $$ update tasks set delegated_from = '07000000-0000-0000-0000-000000000102' where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'nor hangs it under another task'
);
select throws_ok(
  $$ update tasks set assignee_id = '07000000-0000-0000-0000-0000000000a8' where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'nor gives it to a person outside his branch (nor to anybody in place: a copy carries it)'
);
select throws_ok(
  $$ update tasks set author_id = '07000000-0000-0000-0000-0000000000a3' where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'nor writes another giver into it'
);
select lives_ok(
  $$ update tasks set title = 'Изменить отделом — сам' where id = '07000000-0000-0000-0000-000000000110' $$,
  'he edits the words of the task he runs'
);
reset role;
select is(
  (select department_id::text || ' / ' || coalesce(delegated_from::text, '—') || ' / ' || assignee_id::text || ' / ' || title
     from tasks where id = '07000000-0000-0000-0000-000000000110'),
  '07000000-0000-0000-0000-0000000000d1 / — / 07000000-0000-0000-0000-0000000000a6 / Изменить отделом — сам',
  'only the words changed'
);

-- a manager's task from before departments (the director's lane): the director runs it, its
-- giver writes nothing of it; «На приёмку» goes to the director, not to the giver
set local request.jwt.claims = '{}';
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline, accepted_at) values
  ('07000000-0000-0000-0000-000000000123', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2',
   '07000000-0000-0000-0000-0000000000a6', 'Старая руководителя', 'accepted', now() + interval '1 day', now() - interval '1 hour');
select is(
  (select task_owner(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000123'),
  '07000000-0000-0000-0000-0000000000a1'::uuid,
  'the director''s lane written by a manager answers to the director'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ update tasks set title = 'Старая руководителя — уточнено' where id = '07000000-0000-0000-0000-000000000123' $$,
  'P0001', 'forbidden_field_update',
  'the giver of an old task does not edit its words: he does not run it'
);
select throws_ok(
  $$ update tasks set assignee_id = '07000000-0000-0000-0000-0000000000a8' where id = '07000000-0000-0000-0000-000000000123' $$,
  'P0001', 'forbidden_field_update',
  'nor gives it to another person'
);
select throws_ok(
  $$ update tasks set deadline = now() + interval '3 day' where id = '07000000-0000-0000-0000-000000000123' $$,
  'P0001', 'forbidden_field_update',
  'nor moves its deadline'
);
select throws_ok(
  $$ select revoke_task('07000000-0000-0000-0000-000000000123') $$,
  'P0001', 'forbidden',
  'nor recalls it: it is in the director''s lane'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000123', 'pending_review') $$,
  'the person hands the old task in'
);
reset role;
select is(
  (select string_agg(user_id::text, ',') from notification_deliveries
    where task_id = '07000000-0000-0000-0000-000000000123' and event_kind = 'pending_review'),
  '07000000-0000-0000-0000-0000000000a1',
  'and «На приёмку» reaches the director'
);

-- a head made an employee writes no words of the tasks he gave
set local request.jwt.claims = '{}';
insert into tasks (id, company_id, author_id, assignee_id, title, status, accepted_at) values
  ('07000000-0000-0000-0000-000000000135', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000ab',
   '07000000-0000-0000-0000-0000000000a6', 'От бывшего руководителя', 'accepted', now() - interval '1 hour');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000ab","role":"authenticated"}';
select throws_ok(
  $$ update tasks set title = 'Бросьте всё, работа отменена' where id = '07000000-0000-0000-0000-000000000135' $$,
  'P0001', 'forbidden_field_update',
  'a head made an employee does not rewrite the task he gave'
);
reset role;

-- ---------------------------------------------------------------------------
-- 7b. A task belongs to its department: not to who gave it, not to who does it
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{}';
insert into departments (id, company_id, name, head_id, parent_id) values
  ('07000000-0000-0000-0000-0000000000d6', '07000000-0000-0000-0000-000000000a00', 'Без руководителя pgtap-070', null,
   '07000000-0000-0000-0000-0000000000d1');
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, deadline, accepted_at, completed_at) values
  ('07000000-0000-0000-0000-000000000130', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a4', '07000000-0000-0000-0000-0000000000a8', '07000000-0000-0000-0000-0000000000d3',
   'Склад: новый руководитель', 'pending_review', null, now() - interval '2 hour', now() - interval '1 hour'),
  ('07000000-0000-0000-0000-000000000131', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a4', '07000000-0000-0000-0000-0000000000a8', '07000000-0000-0000-0000-0000000000d3',
   'Склад: человек перевёлся', 'accepted', null, now() - interval '1 hour', null),
  ('07000000-0000-0000-0000-000000000132', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a9', '07000000-0000-0000-0000-0000000000d1',
   'Продажи: человек перевёлся', 'accepted', now() + interval '1 day', now() - interval '1 hour', null),
  ('07000000-0000-0000-0000-000000000133', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a7', '07000000-0000-0000-0000-0000000000d1',
   'Продажи → человеку ниже', 'accepted', null, now() - interval '1 hour', null),
  ('07000000-0000-0000-0000-000000000134', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d6',
   'Отдел без руководителя', 'accepted', null, now() - interval '1 hour', null),
  ('07000000-0000-0000-0000-000000000136', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d5',
   'Отдел без руководителя наверху', 'accepted', null, now() - interval '1 hour', null);
insert into recurrence_rules (id, company_id, author_id, assignee_id, target, title, every, is_active) values
  ('07000000-0000-0000-0000-00000000aa01', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1',
   '07000000-0000-0000-0000-0000000000a6', 'task', 'Ежедневная сверка кассы', 'day', true);

-- the owner: the nearest active manager up the tree, else the director — never the giver by himself
select is(
  (select array[task_owner(a), task_owner(b)] from tasks a, tasks b
    where a.id = '07000000-0000-0000-0000-000000000134' and b.id = '07000000-0000-0000-0000-000000000136'),
  array['07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a1']::uuid[],
  'a department without a head answers to the one above it; nobody above — to the director, not the giver'
);

-- the head of the department below does not run the task of the department above given to his person
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select ok(
  not (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000133'),
  'the head below does not run the task of the department above'
);
set local role authenticated;
select is(
  (select count(*)::int from tasks where id = '07000000-0000-0000-0000-000000000133'),
  1,
  'he sees it: the person is his'
);
select throws_ok(
  $$ select revoke_task('07000000-0000-0000-0000-000000000133') $$,
  'P0001', 'forbidden',
  'and does not recall it'
);
select throws_ok(
  $$ select edit_task('07000000-0000-0000-0000-000000000133', 'Переписал задачу отдела выше') $$,
  'P0001', 'forbidden',
  'nor rewrites it'
);
select throws_ok(
  $$ select reassign_task('07000000-0000-0000-0000-000000000133', '07000000-0000-0000-0000-0000000000a7') $$,
  'P0001', 'forbidden',
  'nor hands it on'
);
reset role;

-- a person moved to the sibling department: the task stays with its own department
set local request.jwt.claims = '{}';
update profiles set department_id = '07000000-0000-0000-0000-0000000000d3' where id = '07000000-0000-0000-0000-0000000000a9';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_ok(
  $$ select revoke_task('07000000-0000-0000-0000-000000000132') $$,
  'P0001', 'forbidden',
  'the person''s new head does not run the task of his old department'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select extend_task_deadline('07000000-0000-0000-0000-000000000132', now() + interval '3 day') $$,
  'its own department still runs it'
);
reset role;

-- a head replaced: the new one runs his department's tasks given by the old one, the person moved
-- or not; the old one runs nothing he gave
set local request.jwt.claims = '{}';
update profiles set department_id = '07000000-0000-0000-0000-0000000000d1' where id = '07000000-0000-0000-0000-0000000000a8';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select save_department('07000000-0000-0000-0000-0000000000d3', 'Склад pgtap-070', '07000000-0000-0000-0000-0000000000a5', null) $$,
  'the director gives the department another head'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_ok(
  $$ select revoke_task('07000000-0000-0000-0000-000000000131') $$,
  'P0001', 'forbidden',
  'the former head does not run the task he gave'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ select revoke_task('07000000-0000-0000-0000-000000000131') $$,
  'P0001', 'forbidden',
  'nor the head of the department the person moved to'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select is(
  (select count(*)::int from tasks
    where id in ('07000000-0000-0000-0000-000000000130', '07000000-0000-0000-0000-000000000131')),
  2,
  'the new head sees his department''s tasks, the moved person''s too'
);
select lives_ok(
  $$ insert into task_messages (company_id, task_id, sender_id, type, content)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-000000000131',
             '07000000-0000-0000-0000-0000000000a5', 'text', 'Беру отдел, задача на мне') $$,
  'and writes in their threads'
);
select is(
  (select count(*)::int from task_messages where task_id = '07000000-0000-0000-0000-000000000131'),
  1,
  'and reads them'
);
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000130', 'done') $$,
  'he accepts the work handed in to the old head'
);
select lives_ok(
  $$ select revoke_task('07000000-0000-0000-0000-000000000131') $$,
  'and recalls the moved person''s task'
);
reset role;

-- a manager's task is born new (no work stamps, no pointer, no day of a repeating order)
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, status, deadline, completed_at)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2',
             '07000000-0000-0000-0000-0000000000a6', 'Никто ничего не делал', 'pending_review', now() + interval '1 day', now()) $$,
  'P0001', 'forbidden',
  'a task written as handed in is refused'
);
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, status, completed_at, closed_at)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2',
             '07000000-0000-0000-0000-0000000000a6', 'Сразу принятая', 'done', now(), now()) $$,
  'P0001', 'forbidden',
  'and as accepted'
);
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, accepted_at)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2',
             '07000000-0000-0000-0000-0000000000a6', 'Принята задним числом', now() - interval '3 day') $$,
  'P0001', 'forbidden',
  'a new task carries no stamp of work'
);
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, passed_to)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2',
             '07000000-0000-0000-0000-0000000000a6', 'С указателем', '07000000-0000-0000-0000-0000000000a9') $$,
  'P0001', 'forbidden',
  'nor a handover pointer'
);
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, status, recurrence_rule_id, recurrence_on)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2',
             '07000000-0000-0000-0000-0000000000a6', 'занято', 'revoked', '07000000-0000-0000-0000-00000000aa01',
             (now() at time zone 'Asia/Aqtobe')::date + 1) $$,
  'P0001', 'forbidden',
  'nor takes a day of the director''s repeating order'
);
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, delegated_from, status, completed_at)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2',
             '07000000-0000-0000-0000-0000000000a6', 'Вторая подзадача', '07000000-0000-0000-0000-000000000116',
             'pending_review', now()) $$,
  'P0001', 'already_delegated',
  'a second open subtask is refused, written straight too'
);
reset role;
select is(
  (select count(*)::int from tasks
    where company_id = '07000000-0000-0000-0000-000000000a00'
      and title in ('Никто ничего не делал', 'Сразу принятая', 'Принята задним числом', 'С указателем', 'занято', 'Вторая подзадача')),
  0,
  'none of them was written'
);
set local request.jwt.claims = '{}';
insert into tasks (company_id, author_id, assignee_id, title, status, recurrence_rule_id, recurrence_on)
values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1', '07000000-0000-0000-0000-0000000000a6',
        'Ежедневная сверка кассы', 'sent', '07000000-0000-0000-0000-00000000aa01', (now() at time zone 'Asia/Aqtobe')::date + 1)
on conflict (recurrence_rule_id, recurrence_on) where recurrence_rule_id is not null do nothing;
select is(
  (select count(*)::int from tasks where recurrence_rule_id = '07000000-0000-0000-0000-00000000aa01'
      and author_id = '07000000-0000-0000-0000-0000000000a1'),
  1,
  'the tick still makes the director''s repeating task for the day'
);

-- the manager who runs a task changes its words, deadline and person, not what it is
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ update tasks set completed_at = now() - interval '3 day' where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'he does not move a stamp without a transition'
);
select throws_ok(
  $$ update tasks set source_audio_path = '07000000-0000-0000-0000-000000000a00/07000000-0000-0000-0000-0000000000a1/x.webm'
      where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'nor the recording'
);
select throws_ok(
  $$ update tasks set created_at = now() - interval '30 day' where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'nor the creation time'
);
select throws_ok(
  $$ update tasks set passed_to = '07000000-0000-0000-0000-0000000000a9' where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'nor a handover pointer without the recall'
);
select throws_ok(
  $$ update tasks set scheduled_send_at = now() + interval '1 day' where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'nor the send time without the send'
);
select throws_ok(
  $$ update tasks set recurrence_rule_id = '07000000-0000-0000-0000-00000000aa01', recurrence_on = current_date
      where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'nor ties it to a repeating order'
);
select throws_ok(
  $$ update tasks set source_audio_path = null, created_at = now() - interval '30 day',
                      passed_to = '07000000-0000-0000-0000-0000000000a6', accepted_at = now() - interval '20 day'
      where id = '07000000-0000-0000-0000-000000000107' $$,
  'P0001', 'forbidden_field_update',
  'nor any of it on the department below'
);
reset role;

-- ---------------------------------------------------------------------------
-- 8. Deleting: a department with open work stays; a deleted parent takes its subtask with it
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ select delete_department('07000000-0000-0000-0000-0000000000d5') $$,
  'P0001', 'has_open_tasks',
  'a department with open tasks is not deleted'
);
select lives_ok(
  $$ select delete_department('07000000-0000-0000-0000-0000000000d4') $$,
  'a department with closed work only is'
);
select lives_ok(
  $$ select delete_task('07000000-0000-0000-0000-000000000115') $$,
  'the director deletes a task that has a subtask'
);
reset role;
select is(
  (select coalesce(department_id::text, 'null') || ' / ' || status::text from tasks where id = '07000000-0000-0000-0000-000000000119'),
  'null / done',
  'the closed task of the deleted department stays, without it'
);
select is(
  (select count(*)::int from tasks t, r070 where r070.k = 'c15' and t.id = (r070.r ->> 'child_task_id')::uuid),
  0,
  'the subtask of the deleted task goes with it: the same work (20261201100000)'
);
select is(
  (select count(*)::int from departments where id = '07000000-0000-0000-0000-0000000000d5'),
  1,
  'the busy department is still there'
);

-- ---------------------------------------------------------------------------
-- 8b. The thread's other side is the one who runs the task; a held subtask is seen up the branch;
--     without a sign-in nothing is read and nothing fails
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{}';
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, deadline, accepted_at) values
  -- D3's task given by its former head (M3) to E4, who moved to D3; D3 is led by MX now
  ('07000000-0000-0000-0000-000000000140', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a4',
   '07000000-0000-0000-0000-0000000000a9', '07000000-0000-0000-0000-0000000000d3', 'Склад: вопрос новому руководителю', 'accepted',
   now() + interval '1 day', now() - interval '1 hour'),
  -- a task of D5, a department with no head anywhere up its branch
  ('07000000-0000-0000-0000-000000000141', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2',
   '07000000-0000-0000-0000-0000000000a6', '07000000-0000-0000-0000-0000000000d5', 'Ничей отдел: вопрос', 'accepted',
   now() + interval '1 day', now() - interval '1 hour'),
  -- the director's task to M1, to be passed down as a held subtask
  ('07000000-0000-0000-0000-000000000142', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a1',
   '07000000-0000-0000-0000-0000000000a2', null, 'Передать на утро', 'accepted',
   now() + interval '3 day', now() - interval '1 hour');

set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a9","role":"authenticated"}';
select lives_ok(
  $$ insert into task_messages (company_id, task_id, sender_id, type, content, meta)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-000000000140',
             '07000000-0000-0000-0000-0000000000a9', 'text', 'Какой формат отчёта?', '{"is_question": true}') $$,
  'the person asks a question on a department task whose head changed'
);
select lives_ok(
  $$ select request_deadline('07000000-0000-0000-0000-000000000140', now() + interval '4 day', 'Нужно больше времени') $$,
  'and asks for time'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok(
  $$ insert into task_messages (company_id, task_id, sender_id, type, content, meta)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-000000000141',
             '07000000-0000-0000-0000-0000000000a6', 'text', 'Кому сдавать?', '{"is_question": true}') $$,
  'a person of a headless branch asks too'
);
select lives_ok(
  $$ insert into task_messages (company_id, task_id, sender_id, type, content, meta)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-000000000111',
             '07000000-0000-0000-0000-0000000000a6', 'text', 'Уточните адрес', '{"is_question": true}') $$,
  'and on a task of the director'
);
reset role;
select is(
  (select string_agg(d.user_id::text || ':' || coalesce(d.meta ->> 'time_request', 'false'), ',' order by d.user_id, d.meta ->> 'time_request')
     from notification_deliveries d
    where d.task_id = '07000000-0000-0000-0000-000000000140' and d.event_kind = 'message'),
  '07000000-0000-0000-0000-0000000000a5:false,07000000-0000-0000-0000-0000000000a5:true',
  'the question and «Просит срок» reach the new head, not the former one who gave it'
);
select is(
  (select string_agg(d.user_id::text, ',') from notification_deliveries d
    where d.task_id = '07000000-0000-0000-0000-000000000141' and d.event_kind = 'message'),
  '07000000-0000-0000-0000-0000000000a1',
  'with nobody up the branch, the director hears it, not the giver'
);
select is(
  (select string_agg(distinct d.user_id::text, ',') from notification_deliveries d
    where d.task_id = '07000000-0000-0000-0000-000000000111' and d.event_kind = 'message'),
  '07000000-0000-0000-0000-0000000000a1',
  'the director''s task: the director, as he gave it'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok(
  $$ insert into task_messages (company_id, task_id, sender_id, type, content)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-000000000140',
             '07000000-0000-0000-0000-0000000000a4', 'text', 'Пишет бывший руководитель') $$,
  'the former head still writes in the thread of what he gave'
);
select throws_ok(
  $$ select answer_deadline_request('07000000-0000-0000-0000-000000000140', true) $$,
  'P0001', 'forbidden',
  'but does not answer the request for time'
);
reset role;
select is(
  (select count(*)::int from task_messages
    where task_id = '07000000-0000-0000-0000-000000000140' and meta ->> 'is_question' = 'true' and meta ->> 'answered_at' is null),
  1,
  'and his words do not close the question'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select lives_ok(
  $$ insert into task_messages (company_id, task_id, sender_id, type, content)
     values ('07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-000000000140',
             '07000000-0000-0000-0000-0000000000a5', 'text', 'Формат — таблица') $$,
  'the new head answers'
);
select is(
  (select answer_deadline_request('07000000-0000-0000-0000-000000000140', true) ->> 'approved'),
  'true',
  'and agrees on the time'
);
reset role;
select is(
  (select count(*)::int from task_messages
    where task_id = '07000000-0000-0000-0000-000000000140' and meta ->> 'is_question' = 'true' and meta ->> 'answered_at' is null),
  0,
  'the new head''s answer closes the question'
);

-- a held subtask: seen up the branch and by the director, not by its person
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into tasks (id, company_id, author_id, assignee_id, title, delegated_from, status, scheduled_send_at, deadline)
     values ('07000000-0000-0000-0000-000000000143', '07000000-0000-0000-0000-000000000a00',
             '07000000-0000-0000-0000-0000000000a2', '07000000-0000-0000-0000-0000000000a7', 'Передать на утро',
             '07000000-0000-0000-0000-000000000142', 'scheduled', now() + interval '1 day', now() + interval '3 day') $$,
  'the manager passes the director''s task down to be sent in the morning'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(
  (select count(*)::int from tasks where id = '07000000-0000-0000-0000-000000000143'),
  1,
  'the director sees the held subtask under his task'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is(
  (select count(*)::int from tasks where id = '07000000-0000-0000-0000-000000000143'),
  1,
  'so does the head of the person''s department'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select is(
  (select count(*)::int from tasks where id = '07000000-0000-0000-0000-000000000143'),
  0,
  'its person does not, till it goes'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is(
  (select count(*)::int from tasks where id = '07000000-0000-0000-0000-000000000114'),
  0,
  'a held task of the director is still his only: the manager of its person does not see it'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select is(
  (select count(*)::int from tasks where id = '07000000-0000-0000-0000-000000000114'),
  0,
  'nor its person'
);
reset role;

-- without a sign-in: nothing read, nothing fails (the policies name `authenticated`)
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from tasks), 0, 'anon reads no task, and gets no error');
select is((select count(*)::int from task_messages), 0, 'nor any line of a thread');
reset role;

-- ---------------------------------------------------------------------------
-- 9. Nobody accepts his own work; a key is its owner's; a handover points inside the company;
--    nobody to hear a hand-in — the hand-in still goes
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{}';
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, deadline, accepted_at, scheduled_send_at) values
  ('07000000-0000-0000-0000-000000000137', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a3',
   '07000000-0000-0000-0000-0000000000a7', '07000000-0000-0000-0000-0000000000d2', 'Своя работа руководителя', 'accepted', null, now() - interval '1 hour', null),
  ('07000000-0000-0000-0000-000000000138', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a2',
   '07000000-0000-0000-0000-0000000000a3', '07000000-0000-0000-0000-0000000000d2', 'Задача нижнего отдела', 'accepted', null, now() - interval '1 hour', null),
  ('07000000-0000-0000-0000-000000000139', '07000000-0000-0000-0000-000000000a00', '07000000-0000-0000-0000-0000000000a3',
   '07000000-0000-0000-0000-0000000000a3', '07000000-0000-0000-0000-0000000000d2', 'Отложенная нижнего отдела', 'scheduled', now() + interval '3 day', null, now() + interval '1 hour');

-- the person of open department tasks becomes the department's head
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select save_department('07000000-0000-0000-0000-0000000000d2', 'Опт pgtap-070', '07000000-0000-0000-0000-0000000000a7',
                            '07000000-0000-0000-0000-0000000000d1') $$,
  'the director makes the person of open department tasks its head'
);
-- the head above puts a task of the department below on that department's head: a task in work
-- changes hands only as a copy (20261201100000; for the checks below the service puts it on him),
-- a held one by «Изменить задачу» (the same rows, the lane stays)
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ update tasks set assignee_id = '07000000-0000-0000-0000-0000000000a7' where id = '07000000-0000-0000-0000-000000000138' $$,
  'P0001', 'forbidden_field_update',
  'the head above does not move a task in work onto its head in place'
);
reset role;
set local request.jwt.claims = '{}';
update tasks set assignee_id = '07000000-0000-0000-0000-0000000000a7' where id = '07000000-0000-0000-0000-000000000138';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select edit_task('07000000-0000-0000-0000-000000000139', 'Отложенная нижнего отдела', null, null, false, null,
                      '07000000-0000-0000-0000-0000000000a7') $$,
  'and a held one too'
);
reset role;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select ok(
  not (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000137')
  and not (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000138')
  and not (select can_run_task(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000139'),
  'a head does not run his own work, however it came to him'
);
set local role authenticated;
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000137', 'pending_review') $$,
  'he hands his own work in'
);
select throws_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000137', 'done') $$,
  'P0001', 'invalid_transition',
  'and does not accept it himself'
);
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000138', 'pending_review') $$,
  'nor the task the head above put on him: handed in'
);
select throws_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000138', 'done') $$,
  'P0001', 'invalid_transition',
  'not accepted by himself'
);
select throws_ok(
  $$ select send_task_now('07000000-0000-0000-0000-000000000139') $$,
  'P0001', 'forbidden',
  'nor sends the held one on himself'
);
reset role;
select is(
  (select string_agg(user_id::text, ',' order by task_id) from notification_deliveries
    where task_id in ('07000000-0000-0000-0000-000000000137', '07000000-0000-0000-0000-000000000138')
      and event_kind = 'pending_review'),
  '07000000-0000-0000-0000-0000000000a2,07000000-0000-0000-0000-0000000000a2',
  '«На приёмку» of a head''s own work goes to the head above'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000137', 'done') $$,
  'the head above accepts it'
);
reset role;

-- a key is its owner's: another person's key of the company is refused, not answered
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select nudge_task('07000000-0000-0000-0000-000000000111', '07000000-0000-0000-0000-00000000c0ff') $$,
  'the director reminds with his key'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ select nudge_task('07000000-0000-0000-0000-000000000110', '07000000-0000-0000-0000-00000000c0ff') $$,
  'P0001', 'forbidden',
  'the manager with the director''s key is refused'
);
select throws_ok(
  $$ select delegate_task('07000000-0000-0000-0000-000000000116', '07000000-0000-0000-0000-0000000000a6', null,
                          '07000000-0000-0000-0000-00000000c0ff') $$,
  'P0001', 'forbidden',
  'delegate_task too'
);
select throws_ok(
  $$ select edit_task('07000000-0000-0000-0000-000000000110', 'Под чужим ключом',
                      client_request_id := '07000000-0000-0000-0000-00000000c0ff') $$,
  'P0001', 'forbidden',
  'edit_task too'
);
select throws_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000138', 'done', '{}',
                            '07000000-0000-0000-0000-00000000c0ff') $$,
  'P0001', 'forbidden',
  'transition_task too'
);
reset role;
select is(
  (select title from tasks where id = '07000000-0000-0000-0000-000000000110'),
  'Изменить отделом — сам',
  'nothing was written under somebody else''s key'
);

-- a handover points at a person of the company, whoever recalls
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ update tasks set status = 'revoked', passed_to = '07000000-0000-0000-0000-0000000000b3'
      where id = '07000000-0000-0000-0000-000000000111' $$,
  'P0001', 'forbidden_field_update',
  'the director''s recall does not point at a person of another company'
);
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ update tasks set status = 'revoked', passed_to = '07000000-0000-0000-0000-0000000000b3'
      where id = '07000000-0000-0000-0000-000000000110' $$,
  'P0001', 'forbidden_field_update',
  'nor the manager''s'
);
reset role;

-- nobody to hear it (no head up the tree, no active director): the hand-in and the refusal go,
-- no push is queued
set local request.jwt.claims = '{}';
update profiles set is_active = false where id = '07000000-0000-0000-0000-0000000000a1';
select is(
  (select task_owner(t) from tasks t where t.id = '07000000-0000-0000-0000-000000000136'),
  null::uuid,
  'nobody owns a task of a headless department when the director is gone'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07000000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000136', 'pending_review') $$,
  'the person still hands it in'
);
select lives_ok(
  $$ select transition_task('07000000-0000-0000-0000-000000000120', 'declined', '{"reason": "Некому сдать"}') $$,
  'and still refuses another'
);
reset role;
select is(
  (select count(*)::int from notification_deliveries
    where task_id in ('07000000-0000-0000-0000-000000000136', '07000000-0000-0000-0000-000000000120')
      and event_kind in ('pending_review', 'declined')),
  0,
  'no push without somebody to hear it'
);

select * from finish();
rollback;
