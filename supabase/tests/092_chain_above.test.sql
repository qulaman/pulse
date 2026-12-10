-- The chain upward (20261210100000_chain_above.sql, D-269): on a done subtask the base keeps where the
-- order above stands — tasks.above_status, tasks.above_lane. Written in the very update that accepts
-- the subtask (one change of its row), followed down a chain of any depth, carried by the newest
-- subtask of an order only (by the base's own time of its birth), written by no person; the moves
-- above add no line, push, points or wall event to the subtask; the data of the migration fills done
-- subtasks of open orders in place.
-- Company A (window all day, points on): director DA; D1 «Альфа» (M1) with D2 «Альфа-1» (M2) under it,
-- D3 «Альфа-2» (M3) under D2, D4 «Альфа-3» (M4) under D3; E1, E3 in D1; E2 in D2; E5 in D4.
-- Company B: director DB; D «Бета» (MB) with EB.
begin;
select plan(148);

set local request.jwt.claims = '{}';

insert into companies (id, name, settings) values
  ('09200000-0000-0000-0000-000000000a00', 'pgtap-092 Компания',
   '{"delivery_window": {"from": "00:00", "to": "24:00"}, "points_enabled": true}'),
  ('09200000-0000-0000-0000-000000000b00', 'pgtap-092 Чужая', '{"delivery_window": {"from": "00:00", "to": "24:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-092-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', '09200000-0000-0000-0000-0000000000a3',
    '09200000-0000-0000-0000-0000000000a4', '09200000-0000-0000-0000-0000000000a5', '09200000-0000-0000-0000-0000000000a6',
    '09200000-0000-0000-0000-0000000000a7', '09200000-0000-0000-0000-0000000000a8', '09200000-0000-0000-0000-0000000000a9',
    '09200000-0000-0000-0000-0000000000b1', '09200000-0000-0000-0000-0000000000b2', '09200000-0000-0000-0000-0000000000b3']::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-000000000a00', 'Директор pgtap-092', 'director', true, 'active', now() - interval '1 hour'),
  ('09200000-0000-0000-0000-0000000000a2', '09200000-0000-0000-0000-000000000a00', 'Марат pgtap-092', 'manager', true, 'active', now()),
  ('09200000-0000-0000-0000-0000000000a3', '09200000-0000-0000-0000-000000000a00', 'Ерлан pgtap-092', 'manager', true, 'active', now()),
  ('09200000-0000-0000-0000-0000000000a4', '09200000-0000-0000-0000-000000000a00', 'Айгуль pgtap-092', 'employee', true, 'active', now()),
  ('09200000-0000-0000-0000-0000000000a5', '09200000-0000-0000-0000-000000000a00', 'Стас pgtap-092', 'employee', true, 'active', now()),
  ('09200000-0000-0000-0000-0000000000a6', '09200000-0000-0000-0000-000000000a00', 'Данияр pgtap-092', 'employee', true, 'active', now()),
  ('09200000-0000-0000-0000-0000000000a7', '09200000-0000-0000-0000-000000000a00', 'Гульнар pgtap-092', 'manager', true, 'active', now()),
  ('09200000-0000-0000-0000-0000000000a8', '09200000-0000-0000-0000-000000000a00', 'Тимур pgtap-092', 'manager', true, 'active', now()),
  ('09200000-0000-0000-0000-0000000000a9', '09200000-0000-0000-0000-000000000a00', 'Асель pgtap-092', 'employee', true, 'active', now()),
  ('09200000-0000-0000-0000-0000000000b1', '09200000-0000-0000-0000-000000000b00', 'Директор B pgtap-092', 'director', true, 'active', now() - interval '1 hour'),
  ('09200000-0000-0000-0000-0000000000b2', '09200000-0000-0000-0000-000000000b00', 'Руководитель B pgtap-092', 'manager', true, 'active', now()),
  ('09200000-0000-0000-0000-0000000000b3', '09200000-0000-0000-0000-000000000b00', 'Сотрудник B pgtap-092', 'employee', true, 'active', now());

insert into departments (id, company_id, name, head_id, parent_id) values
  ('09200000-0000-0000-0000-0000000000d1', '09200000-0000-0000-0000-000000000a00', 'Альфа pgtap-092', '09200000-0000-0000-0000-0000000000a2', null),
  ('09200000-0000-0000-0000-0000000000d2', '09200000-0000-0000-0000-000000000a00', 'Альфа-1 pgtap-092', '09200000-0000-0000-0000-0000000000a3', '09200000-0000-0000-0000-0000000000d1'),
  ('09200000-0000-0000-0000-0000000000d3', '09200000-0000-0000-0000-000000000a00', 'Альфа-2 pgtap-092', '09200000-0000-0000-0000-0000000000a7', '09200000-0000-0000-0000-0000000000d2'),
  ('09200000-0000-0000-0000-0000000000d4', '09200000-0000-0000-0000-000000000a00', 'Альфа-3 pgtap-092', '09200000-0000-0000-0000-0000000000a8', '09200000-0000-0000-0000-0000000000d3'),
  ('09200000-0000-0000-0000-0000000000db', '09200000-0000-0000-0000-000000000b00', 'Бета pgtap-092', '09200000-0000-0000-0000-0000000000b2', null);

update profiles p set department_id = x.dep
  from (values ('09200000-0000-0000-0000-0000000000a2'::uuid, '09200000-0000-0000-0000-0000000000d1'::uuid),
               ('09200000-0000-0000-0000-0000000000a4'::uuid, '09200000-0000-0000-0000-0000000000d1'::uuid),
               ('09200000-0000-0000-0000-0000000000a6'::uuid, '09200000-0000-0000-0000-0000000000d1'::uuid),
               ('09200000-0000-0000-0000-0000000000a3'::uuid, '09200000-0000-0000-0000-0000000000d2'::uuid),
               ('09200000-0000-0000-0000-0000000000a5'::uuid, '09200000-0000-0000-0000-0000000000d2'::uuid),
               ('09200000-0000-0000-0000-0000000000a7'::uuid, '09200000-0000-0000-0000-0000000000d3'::uuid),
               ('09200000-0000-0000-0000-0000000000a8'::uuid, '09200000-0000-0000-0000-0000000000d4'::uuid),
               ('09200000-0000-0000-0000-0000000000a9'::uuid, '09200000-0000-0000-0000-0000000000d4'::uuid),
               ('09200000-0000-0000-0000-0000000000b2'::uuid, '09200000-0000-0000-0000-0000000000db'::uuid),
               ('09200000-0000-0000-0000-0000000000b3'::uuid, '09200000-0000-0000-0000-0000000000db'::uuid)) x(id, dep)
 where p.id = x.id;

-- the orders, written as the service: O1…O7, O9…O14 the director's to M1, H8 M1's own to M2; B's
-- chain handed in above, its subtask accepted
insert into tasks (id, company_id, author_id, assignee_id, department_id, delegated_from, title, status, deadline) values
  ('09200000-0000-0000-0000-000000000109', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O9 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-00000000010a', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O10 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-00000000010b', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O11 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-00000000010c', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O12 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-00000000010d', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O13 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-00000000010e', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O14 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-000000000101', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O1 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-000000000102', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O2 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-000000000103', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O3 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-000000000104', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O4 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-000000000105', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O5 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-000000000106', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O6 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-000000000107', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'O7 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-000000000108', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a2', '09200000-0000-0000-0000-0000000000a3', '09200000-0000-0000-0000-0000000000d1', null, 'H8 pgtap-092', 'sent', now() + interval '5 day'),
  ('09200000-0000-0000-0000-0000000001b1', '09200000-0000-0000-0000-000000000b00', '09200000-0000-0000-0000-0000000000b1', '09200000-0000-0000-0000-0000000000b2', null, null, 'OB pgtap-092', 'pending_review', now() + interval '5 day'),
  ('09200000-0000-0000-0000-0000000001b2', '09200000-0000-0000-0000-000000000b00', '09200000-0000-0000-0000-0000000000b2', '09200000-0000-0000-0000-0000000000b3', '09200000-0000-0000-0000-0000000000db', '09200000-0000-0000-0000-0000000001b1', 'OB pgtap-092', 'done', now() + interval '5 day');

create temp table r092 (k text primary key, r jsonb);
grant all on r092 to public;

-- a task's two values as one word: «pending_review/director», «-/-»
create function pg_temp.above(p_id uuid) returns text
language sql stable as $$
  select coalesce(t.above_status::text, '-') || '/' || coalesce(t.above_lane, '-') from tasks t where t.id = p_id
$$;
grant execute on function pg_temp.above(uuid) to public;
create function pg_temp.st(p_id uuid) returns text
language sql stable as $$ select t.status::text from tasks t where t.id = p_id $$;
grant execute on function pg_temp.st(uuid) to public;
-- the subtask a «Делегировать» of this file wrote
create function pg_temp.child(p_k text) returns uuid
language sql stable as $$ select (r.r->>'child_task_id')::uuid from r092 r where r.k = p_k $$;
grant execute on function pg_temp.child(text) to public;

-- B as it is, to be compared at the end
create temp table b092 as
select md5(string_agg(to_jsonb(t)::text, ',' order by t.id)) as h from tasks t where t.company_id = '09200000-0000-0000-0000-000000000b00';

-- ===========================================================================
-- 0. The columns, the functions, the order of the triggers
-- ===========================================================================
select has_column('public', 'tasks', 'above_status', 'tasks.above_status');
select has_column('public', 'tasks', 'above_lane', 'tasks.above_lane');
select ok(exists (select 1 from pg_constraint c
                   where c.conrelid = 'public.tasks'::regclass and c.conname = 'tasks_above_lane_check'),
          'above_lane is director or head');
select is((select count(*)::int from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname in ('task_above_lane', 'task_above_of', 'task_upward_refresh', 'tasks_upward', 'tasks_upward_follow', 'tasks_upward_settle')
              and p.prosecdef and p.proconfig @> array['search_path=public']
              and not has_function_privilege('anon', p.oid, 'execute')
              and not has_function_privilege('authenticated', p.oid, 'execute')),
          6, 'the six functions run as their owner with the search path pinned, closed to anon and signed-in people');
select is((select t.tgname::text from pg_trigger t
            where t.tgrelid = 'public.tasks'::regclass and not t.tgisinternal
              and (t.tgtype & 2) = 2                                   -- before
            order by t.tgname desc limit 1),
          'trg_tasks_upward', 'the row is computed by the last before-trigger of tasks: the guards have judged it');
select is((select t.tgenabled::text from pg_trigger t
            where t.tgrelid = 'public.tasks'::regclass and t.tgname = 'trg_tasks_updated_at'),
          'O', 'the stamp of updated_at is on: the data step turned it back on');
select is(pg_temp.above('09200000-0000-0000-0000-0000000001b2'), 'pending_review/director',
          'a done subtask written by the service gets the two at its insert');

-- ===========================================================================
-- 1. Director → head → person: the accept writes it once; the moves above follow
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'x1', delegate_task('09200000-0000-0000-0000-000000000101', '09200000-0000-0000-0000-0000000000a4') $$,
                'S1: M1 passes O1 down to E1');
select is(pg_temp.above(pg_temp.child('x1')) || ' ' || pg_temp.st('09200000-0000-0000-0000-000000000101'), '-/- accepted',
          'S1: a subtask just given carries nothing; the order is in its holder''s hands');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('x1'), 'accepted');
                   select transition_task(pg_temp.child('x1'), 'pending_review') $$,
                'S1: E1 takes it and hands it in');
reset role;
select is(pg_temp.above(pg_temp.child('x1')), '-/-', 'S1: handed in is not done: nothing above yet');

-- every change of a task row from here to the end of the accept, counted
create temp table hits092 (id uuid);
grant all on hits092 to public;
create function pgtap_092_hit() returns trigger
language plpgsql as $$
begin
  insert into hits092 values (new.id);
  return null;
end
$$;
create trigger pgtap_092_hit after update on tasks for each row execute function pgtap_092_hit();

set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'x1acc', transition_task(pg_temp.child('x1'), 'done') $$,
                'S1: M1 accepts the work');
reset role;
select is(pg_temp.above(pg_temp.child('x1')), 'pending_review/director',
          'S1 (R3): the work is accepted and the order went up — it waits for the director');
select is(pg_temp.st('09200000-0000-0000-0000-000000000101') || ' ' || (select r->>'parent_status' from r092 where k = 'x1acc'),
          'pending_review pending_review', 'S1: the order went up in the same call');
select is((select count(*)::int from hits092 where id = pg_temp.child('x1')), 1,
          'S1 (R3): the subtask''s row changed once — the accept carried the two, the order''s cascade found them in place');
set constraints trg_tasks_upward_settle immediate;
select is((select count(*)::int from hits092 where id = pg_temp.child('x1')), 1,
          'S1 (R3): the check at the commit finds it right and writes nothing');
set constraints trg_tasks_upward_settle deferred;
drop trigger pgtap_092_hit on tasks;

-- R7: the doer reads it on his row, and still not the order
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select coalesce(t.above_status::text, '-') || '/' || coalesce(t.above_lane, '-') from tasks t where t.id = pg_temp.child('x1')),
          'pending_review/director', 'R7: the person reads the two on his own row');
select is((select count(*)::int from tasks t where t.id = '09200000-0000-0000-0000-000000000101'), 0,
          'R7: and still does not read the order above');

-- R1, R9: nobody writes them
select throws_ok($$ update tasks set above_status = 'rework' where id = pg_temp.child('x1') $$,
                 'P0001', 'forbidden_field_update', 'R1: the person does not write them');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ update tasks set above_lane = 'head' where id = pg_temp.child('x1') $$,
                 'P0001', 'forbidden_field_update', 'R1: nor the head who runs the subtask');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ update tasks set above_status = null, above_lane = null where id = pg_temp.child('x1') $$,
                 'P0001', 'forbidden_field_update', 'R1: nor the director');
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status, above_status, above_lane)
                   values ('09200000-0000-0000-0000-000000000301', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1',
                           '09200000-0000-0000-0000-0000000000a4', 'R1 pgtap-092', 'sent', 'pending_review', 'head') $$,
                'R1: the director inserts a task carrying the two…');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status, above_status, above_lane)
                   values ('09200000-0000-0000-0000-000000000302', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a2',
                           '09200000-0000-0000-0000-0000000000a6', 'R1 pgtap-092', 'sent', 'rework', 'director') $$,
                'R1: …and the head');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select lives_ok($$ update tasks set above_status = 'rework' where id = pg_temp.child('x1') $$,
                'R9: B''s director''s update of A''s subtask meets no row');
select is((select count(*)::int from tasks t where t.id in (pg_temp.child('x1'), '09200000-0000-0000-0000-000000000101')), 0,
          'R9: B''s director reads none of A''s chain');
reset role;
select is(pg_temp.above('09200000-0000-0000-0000-000000000301') || ' ' || pg_temp.above('09200000-0000-0000-0000-000000000302')
          || ' ' || pg_temp.above(pg_temp.child('x1')),
          '-/- -/- pending_review/director', 'R1, R9: the inserts carry nothing, and none of the attempts moved the subtask''s values');

-- R5 stands on it: the birth time of a task is moved by no person
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_ok($$ update tasks set created_at = now() + interval '10 year' where id = pg_temp.child('x1') $$,
                 'P0001', 'forbidden_field_update', 'R5: the person does not move his subtask''s created_at');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ update tasks set created_at = now() - interval '10 year' where id = pg_temp.child('x1') $$,
                 'P0001', 'forbidden_field_update', 'R5: nor the head who wrote it (its author)');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ update tasks set created_at = now() + interval '10 year' where id = pg_temp.child('x1') $$,
                 'P0001', 'forbidden_field_update', 'R5: nor the director');
reset role;

-- R9: a subtask hangs only under an order of its inserter's own hands, of his own company
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, delegated_from)
                   values ('09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a2', '09200000-0000-0000-0000-0000000000a4',
                           'R9 pgtap-092', 'sent', '09200000-0000-0000-0000-0000000001b1') $$,
                 'P0001', 'forbidden', 'R9: a head of A links no subtask to an order of B');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, delegated_from)
                   values ('09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a3', '09200000-0000-0000-0000-0000000000a5',
                           'R9 pgtap-092', 'sent', '09200000-0000-0000-0000-00000000010a') $$,
                 'P0001', 'forbidden', 'R9: a head links none to an order of his company that is not in his hands');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, delegated_from)
                   values ('09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a4',
                           'R9 pgtap-092', 'done', '09200000-0000-0000-0000-0000000001b1') $$,
                 'P0001', 'forbidden', 'R9: the director of A writes no done subtask under an order of B');
reset role;
set local request.jwt.claims = '{}';
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, delegated_from)
                   values ('09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a4',
                           'R9 pgtap-092', 'done', '09200000-0000-0000-0000-0000000001b1') $$,
                 'P0001', 'forbidden', 'R9: nor the service, across the companies');
select is((select coalesce(a.o_status::text, '-') || '/' || coalesce(a.o_lane, '-')
             from task_above_of(jsonb_populate_record(null::tasks,
                    jsonb_build_object('id', gen_random_uuid(), 'company_id', '09200000-0000-0000-0000-000000000a00', 'status', 'done',
                                       'delegated_from', '09200000-0000-0000-0000-0000000001b1', 'created_at', now())), true) a),
          '-/-', 'R9: the rule itself, fed a row of A under an order of B, reads nothing of B');

-- R8: what the subtask has, before the moves above
create temp table heard092 as
select (select count(*) from task_messages m where m.task_id = pg_temp.child('x1')) as lines,
       (select count(*) from notification_deliveries d where d.task_id = pg_temp.child('x1')) as pushes,
       (select count(*) from point_transactions p where p.task_id = pg_temp.child('x1')) as points,
       (select count(*) from tv_events e where e.task_id = pg_temp.child('x1')) as wall,
       (select t.accepted_at::text || t.completed_at::text || t.closed_at::text || t.status::text
          from tasks t where t.id = pg_temp.child('x1')) as stamps;

set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-000000000101', 'rework', '{"comment": "Доделать"}'::jsonb) $$,
                'S1: the director sends the order back');
reset role;
select is(pg_temp.above(pg_temp.child('x1')), 'rework/director', 'S1: the order is back with its holder — the person sees it returned');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-000000000101', 'pending_review') $$,
                'S1: M1 hands the order in again himself');
reset role;
select is(pg_temp.above(pg_temp.child('x1')), 'pending_review/director', 'S1: it waits for the director again');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-000000000101', 'done') $$,
                'S1: the director accepts the order');
reset role;
select is(pg_temp.above(pg_temp.child('x1')), '-/-', 'S1: the chain is closed — the work is closed for the person');
select is((select ((select count(*) from task_messages m where m.task_id = pg_temp.child('x1')) - h.lines) || '/'
                  || ((select count(*) from notification_deliveries d where d.task_id = pg_temp.child('x1')) - h.pushes) || '/'
                  || ((select count(*) from point_transactions p where p.task_id = pg_temp.child('x1')) - h.points) || '/'
                  || ((select count(*) from tv_events e where e.task_id = pg_temp.child('x1')) - h.wall)
             from heard092 h),
          '0/0/0/0', 'R8: the three moves above wrote no line, push, points or wall event on the subtask');
select is((select t.accepted_at::text || t.completed_at::text || t.closed_at::text || t.status::text
             from tasks t where t.id = pg_temp.child('x1')),
          (select h.stamps from heard092 h), 'R4: the subtask''s status and stamps did not move');

-- ===========================================================================
-- 2. Three links: director → M1 → M2 (group) → E2
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'y1', delegate_task('09200000-0000-0000-0000-000000000102', '09200000-0000-0000-0000-0000000000a3') $$,
                'S2: M1 passes O2 down to M2, the head of his group');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('y1'), 'accepted');
                   insert into r092 select 'y2', delegate_task(pg_temp.child('y1'), '09200000-0000-0000-0000-0000000000a5') $$,
                'S2: M2 takes it and passes it on to E2');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('y2'), 'accepted');
                   select transition_task(pg_temp.child('y2'), 'pending_review') $$,
                'S2: E2 hands it in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('y2'), 'done') $$, 'S2: M2 accepts');
reset role;
select is(pg_temp.above(pg_temp.child('y2')) || ' ' || pg_temp.st(pg_temp.child('y1')), 'pending_review/head pending_review',
          'S2: accepted by the head of the group — it waits for the head above');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('y1'), 'done') $$, 'S2: M1 accepts M2''s link');
reset role;
select is(pg_temp.above(pg_temp.child('y1')) || ' ' || pg_temp.above(pg_temp.child('y2')) || ' ' || pg_temp.st('09200000-0000-0000-0000-000000000102'),
          'pending_review/director pending_review/director pending_review',
          'S2: accepted by the head of the department — both links below wait for the director');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-000000000102', 'done') $$, 'S2: the director accepts O2');
reset role;
select is(pg_temp.above(pg_temp.child('y1')) || ' ' || pg_temp.above(pg_temp.child('y2')), '-/- -/-',
          'S2: the chain is closed all the way down');

-- ===========================================================================
-- 3. Sent back, passed down again: the old work settles, the new one carries
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'z1', delegate_task('09200000-0000-0000-0000-000000000103', '09200000-0000-0000-0000-0000000000a4') $$,
                'S3: M1 passes O3 down to E1');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('z1'), 'accepted');
                   select transition_task(pg_temp.child('z1'), 'pending_review') $$,
                'S3: E1 hands it in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('z1'), 'done') $$, 'S3: M1 accepts');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-000000000103', 'rework', '{"comment": "Переделать"}'::jsonb) $$,
                'S3: the director sends O3 back');
reset role;
select is(pg_temp.above(pg_temp.child('z1')), 'rework/director', 'S3: the person sees it returned');
-- the first subtask an hour older (one transaction gives both the same now())
set local request.jwt.claims = '{}';
update tasks set created_at = created_at - interval '1 hour' where id = pg_temp.child('z1');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'z2', delegate_task('09200000-0000-0000-0000-000000000103', '09200000-0000-0000-0000-0000000000a6') $$,
                'S3: M1 passes O3 down again, to E3');
reset role;
select is(pg_temp.above(pg_temp.child('z1')) || ' ' || pg_temp.above(pg_temp.child('z2')) || ' ' || pg_temp.st('09200000-0000-0000-0000-000000000103'),
          '-/- -/- accepted', 'S3 (R5): the new subtask carries the order''s work — the old one is settled');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('z2'), 'accepted');
                   select transition_task(pg_temp.child('z2'), 'pending_review') $$,
                'S3: E3 hands it in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('z2'), 'done') $$, 'S3: M1 accepts');
reset role;
select is(pg_temp.above(pg_temp.child('z2')) || ' ' || pg_temp.above(pg_temp.child('z1')), 'pending_review/director -/-',
          'S3: the new work waits for the director; the old one stays settled');

-- ===========================================================================
-- 4. The order revoked; 5. the director accepts the subtask himself (D-234)
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'w1', delegate_task('09200000-0000-0000-0000-000000000104', '09200000-0000-0000-0000-0000000000a4');
                   insert into r092 select 'v1', delegate_task('09200000-0000-0000-0000-000000000105', '09200000-0000-0000-0000-0000000000a4') $$,
                'S4, S5: M1 passes O4 and O5 down to E1');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('w1'), 'accepted');
                   select transition_task(pg_temp.child('w1'), 'pending_review');
                   select transition_task(pg_temp.child('v1'), 'accepted');
                   select transition_task(pg_temp.child('v1'), 'pending_review') $$,
                'S4, S5: E1 hands both in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('w1'), 'done') $$, 'S4: M1 accepts W');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select revoke_task('09200000-0000-0000-0000-000000000104') $$, 'S4: the director revokes O4');
select lives_ok($$ select transition_task(pg_temp.child('v1'), 'done') $$, 'S5: the director accepts V himself');
reset role;
select is(pg_temp.above(pg_temp.child('w1')), '-/-', 'S4: the order revoked — the work is closed for the person');
select is(pg_temp.above(pg_temp.child('v1')) || ' ' || pg_temp.st('09200000-0000-0000-0000-000000000105'),
          'pending_review/director pending_review',
          'S5 (D-234): accepted by the director, the order still went up — the person sees it waiting for the director');

-- ===========================================================================
-- 6. The order handed in before the subtask was accepted: the value of what is
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'u1', delegate_task('09200000-0000-0000-0000-000000000106', '09200000-0000-0000-0000-0000000000a4') $$,
                'S6: M1 passes O6 down to E1');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('u1'), 'accepted') $$, 'S6: E1 takes it');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-000000000106', 'pending_review') $$,
                'S6: M1 hands O6 in himself while the work is in hand');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('u1'), 'pending_review') $$, 'S6: E1 hands it in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'u1acc', transition_task(pg_temp.child('u1'), 'done') $$, 'S6: M1 accepts');
reset role;
select is(pg_temp.above(pg_temp.child('u1')) || ' ' || coalesce((select r->>'parent_status' from r092 where k = 'u1acc'), 'stayed'),
          'pending_review/director stayed', 'S6: no order went up with this accept — the two say where it is');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-000000000106', 'rework', '{"comment": "Ещё раз"}'::jsonb) $$,
                'S6: the director sends O6 back');
reset role;
select is(pg_temp.above(pg_temp.child('u1')), 'rework/director', 'S6: the person sees it returned');

-- ===========================================================================
-- 7. An accept outside transition_task (a direct update): settled at the commit
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 't1', delegate_task('09200000-0000-0000-0000-000000000107', '09200000-0000-0000-0000-0000000000a4') $$,
                'S7: M1 passes O7 down to E1');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('t1'), 'accepted');
                   select transition_task(pg_temp.child('t1'), 'pending_review') $$,
                'S7: E1 hands it in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ update tasks set status = 'done', above_status = 'rework', above_lane = 'head' where id = pg_temp.child('t1') $$,
                 'P0001', 'forbidden_field_update', 'S7 (R1): the accept by a direct update carrying the two is refused whole');
select lives_ok($$ update tasks set status = 'done' where id = pg_temp.child('t1') $$,
                'S7: M1 accepts it by a direct update');
reset role;
select is(pg_temp.st('09200000-0000-0000-0000-000000000107'), 'accepted', 'S7: no order went up');
set constraints trg_tasks_upward_settle immediate;
select is(pg_temp.above(pg_temp.child('t1')), 'accepted/director',
          'S7: at the commit the subtask gets what is — the order is still in its holder''s hands');
set constraints trg_tasks_upward_settle deferred;

-- ===========================================================================
-- 8. A head's own order: a head decides; with him away, the director
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'h1', delegate_task('09200000-0000-0000-0000-000000000108', '09200000-0000-0000-0000-0000000000a5') $$,
                'S8: M2 passes M1''s order H8 down to E2');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('h1'), 'accepted');
                   select transition_task(pg_temp.child('h1'), 'pending_review') $$,
                'S8: E2 hands it in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('h1'), 'done') $$, 'S8: M2 accepts');
reset role;
select is(pg_temp.above(pg_temp.child('h1')) || ' ' || pg_temp.st('09200000-0000-0000-0000-000000000108'), 'pending_review/head pending_review',
          'S8: the order of the head above waits for him — a head decides');
set local request.jwt.claims = '{}';
update profiles set availability = 'vacation' where id = '09200000-0000-0000-0000-0000000000a2';
select is((select task_above_lane(t) from tasks t where t.id = '09200000-0000-0000-0000-000000000108')
          || ' ' || pg_temp.above(pg_temp.child('h1')),
          'director pending_review/head',
          'S8: with that head away the director decides (task_owner); a lane already written stays (D-236)');
update profiles set availability = 'active' where id = '09200000-0000-0000-0000-0000000000a2';

-- ===========================================================================
-- 9. The order deleted with its chain
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'del', delete_task('09200000-0000-0000-0000-000000000102') $$,
                'S9: the director deletes O2 with its two links');
reset role;
select is((select (r->>'deleted')::int from r092 where k = 'del')
          + (select count(*)::int from tasks t where t.id in ('09200000-0000-0000-0000-000000000102', pg_temp.child('y1'), pg_temp.child('y2'))),
          3, 'S9: three tasks gone, none left');

-- ===========================================================================
-- 10. A subtask is born at the base's time: a time sent with the request decides nothing (R5)
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status, delegated_from, created_at, updated_at, deadline)
                   values ('09200000-0000-0000-0000-000000000401', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a2',
                           '09200000-0000-0000-0000-0000000000a4', 'F1 pgtap-092', 'sent', '09200000-0000-0000-0000-000000000109',
                           now() + interval '10 year', now() + interval '10 year', now() + interval '2 day') $$,
                'S10: M1 writes a subtask of O9 himself, «born» ten years ahead by the request');
select lives_ok($$ select revoke_task('09200000-0000-0000-0000-000000000401') $$, 'S10: and recalls it');
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status, delegated_from, created_at, updated_at, deadline)
                   values ('09200000-0000-0000-0000-000000000402', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a2',
                           '09200000-0000-0000-0000-0000000000a4', 'F2 pgtap-092', 'sent', '09200000-0000-0000-0000-000000000109',
                           now() - interval '10 year', now() - interval '10 year', now() + interval '2 day') $$,
                'S10: another, «born» ten years back');
select lives_ok($$ select revoke_task('09200000-0000-0000-0000-000000000402') $$, 'S10: recalled too');
reset role;
select is((select count(*)::int from tasks t
            where t.id in ('09200000-0000-0000-0000-000000000401', '09200000-0000-0000-0000-000000000402')
              and t.created_at = now() and t.updated_at = now()),
          2, 'S10 (R5): both are born at the base''s time, not at the request''s');
-- each came in its own request, before the next one (one transaction gives all of them the same now())
set local request.jwt.claims = '{}';
update tasks set created_at = created_at - interval '1 hour'
 where id in ('09200000-0000-0000-0000-000000000401', '09200000-0000-0000-0000-000000000402');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'f3', delegate_task('09200000-0000-0000-0000-000000000109', '09200000-0000-0000-0000-0000000000a6') $$,
                'S10: M1 passes O9 down the usual way, to E3');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('f3'), 'accepted');
                   select transition_task(pg_temp.child('f3'), 'pending_review') $$,
                'S10: E3 hands it in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('f3'), 'done') $$, 'S10: M1 accepts');
reset role;
select is(pg_temp.above(pg_temp.child('f3')) || ' ' || pg_temp.above('09200000-0000-0000-0000-000000000401') || ' ' || pg_temp.st('09200000-0000-0000-0000-000000000109'),
          'pending_review/director -/- pending_review',
          'S10 (R5): the accepted work carries the order — the subtask «born ten years ahead» does not take it');

-- ===========================================================================
-- 11. The newest subtask deleted alone: the one before it carries the work again
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'g1', delegate_task('09200000-0000-0000-0000-00000000010a', '09200000-0000-0000-0000-0000000000a4') $$,
                'S11: M1 passes O10 down to E1');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('g1'), 'accepted');
                   select transition_task(pg_temp.child('g1'), 'pending_review') $$,
                'S11: E1 hands it in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('g1'), 'done') $$, 'S11: M1 accepts');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-00000000010a', 'rework', '{"comment": "Ещё"}'::jsonb) $$,
                'S11: the director sends O10 back');
reset role;
select is(pg_temp.above(pg_temp.child('g1')), 'rework/director', 'S11: the person sees it returned');
-- the first subtask an hour older (one transaction gives both the same now())
set local request.jwt.claims = '{}';
update tasks set created_at = created_at - interval '1 hour' where id = pg_temp.child('g1');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'g2', delegate_task('09200000-0000-0000-0000-00000000010a', '09200000-0000-0000-0000-0000000000a6') $$,
                'S11: M1 passes O10 down again, to E3');
reset role;
select is(pg_temp.above(pg_temp.child('g1')), '-/-', 'S11: the new subtask took the work');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select delete_task(pg_temp.child('g2')) $$, 'S11: the director deletes the new subtask alone');
reset role;
select is((select count(*)::int from tasks t where t.id = pg_temp.child('g2'))
          || ' ' || pg_temp.above(pg_temp.child('g1')) || ' ' || pg_temp.st('09200000-0000-0000-0000-00000000010a'),
          '0 accepted/director accepted',
          'S11: gone — the older done subtask carries the order again, in its holder''s hands');

-- ===========================================================================
-- 12. The order passed on by a copy (task_handover, pass_task): the accepted subtask stays under the
--     revoked row and reads closed above — as meant, the copy is new work of its own
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'k1', delegate_task('09200000-0000-0000-0000-00000000010c', '09200000-0000-0000-0000-0000000000a4');
                   insert into r092 select 'm1', delegate_task('09200000-0000-0000-0000-00000000010d', '09200000-0000-0000-0000-0000000000a4') $$,
                'S12: M1 passes O12 and O13 down to E1');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('k1'), 'accepted');
                   select transition_task(pg_temp.child('k1'), 'pending_review');
                   select transition_task(pg_temp.child('m1'), 'accepted');
                   select transition_task(pg_temp.child('m1'), 'pending_review') $$,
                'S12: E1 hands both in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('k1'), 'done');
                   select transition_task(pg_temp.child('m1'), 'done') $$,
                'S12: M1 accepts both');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-00000000010c', 'rework', '{"comment": "Ещё"}'::jsonb);
                   select transition_task('09200000-0000-0000-0000-00000000010d', 'rework', '{"comment": "Ещё"}'::jsonb) $$,
                'S12: the director sends both orders back');
reset role;
select is(pg_temp.above(pg_temp.child('k1')) || ' ' || pg_temp.above(pg_temp.child('m1')), 'rework/director rework/director',
          'S12: the person sees both returned');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'k2', reassign_task('09200000-0000-0000-0000-00000000010c', '09200000-0000-0000-0000-0000000000a3') $$,
                'S12: the director hands O12 over to M2 — a copy');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'm2', pass_task('09200000-0000-0000-0000-00000000010d', '09200000-0000-0000-0000-0000000000a6') $$,
                'S12: M1 passes O13 on to E3 — a copy');
reset role;
select is(pg_temp.st('09200000-0000-0000-0000-00000000010c') || ' ' || pg_temp.above(pg_temp.child('k1'))
          || ' ' || pg_temp.st('09200000-0000-0000-0000-00000000010d') || ' ' || pg_temp.above(pg_temp.child('m1')),
          'revoked -/- revoked -/-',
          'S12: the order passed on by a copy — the accepted subtask stays under the revoked row and reads closed above');

-- ===========================================================================
-- 13. Five tasks deep: director → M1 → M2 → M3 → M4 → E5
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'd1', delegate_task('09200000-0000-0000-0000-00000000010e', '09200000-0000-0000-0000-0000000000a3') $$,
                'S13: M1 passes O14 down to M2');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('d1'), 'accepted');
                   insert into r092 select 'd2', delegate_task(pg_temp.child('d1'), '09200000-0000-0000-0000-0000000000a7') $$,
                'S13: M2 takes it and passes it to M3');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('d2'), 'accepted');
                   insert into r092 select 'd3', delegate_task(pg_temp.child('d2'), '09200000-0000-0000-0000-0000000000a8') $$,
                'S13: M3 takes it and passes it to M4');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('d3'), 'accepted');
                   insert into r092 select 'd4', delegate_task(pg_temp.child('d3'), '09200000-0000-0000-0000-0000000000a9') $$,
                'S13: M4 takes it and passes it to E5');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a9","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('d4'), 'accepted');
                   select transition_task(pg_temp.child('d4'), 'pending_review') $$,
                'S13: E5 hands it in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('d4'), 'done') $$, 'S13: M4 accepts');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('d3'), 'done') $$, 'S13: M3 accepts M4''s link');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('d2'), 'done') $$, 'S13: M2 accepts M3''s link');
reset role;
select is(pg_temp.above(pg_temp.child('d4')) || ' ' || pg_temp.above(pg_temp.child('d3')) || ' ' || pg_temp.above(pg_temp.child('d2'))
          || ' ' || pg_temp.st(pg_temp.child('d1')),
          'pending_review/head pending_review/head pending_review/head pending_review',
          'S13: three links accepted under M2 — all of them wait for M1, a head');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('d1'), 'done') $$, 'S13: M1 accepts M2''s link');
reset role;
select is(pg_temp.above(pg_temp.child('d4')) || ' ' || pg_temp.above(pg_temp.child('d3')) || ' ' || pg_temp.above(pg_temp.child('d2'))
          || ' ' || pg_temp.above(pg_temp.child('d1')) || ' ' || pg_temp.st('09200000-0000-0000-0000-00000000010e'),
          'pending_review/director pending_review/director pending_review/director pending_review/director pending_review',
          'S13: the order went up — every link down to the fifth task waits for the director');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-00000000010e', 'rework', '{"comment": "Ещё"}'::jsonb) $$,
                'S13: the director sends O14 back');
reset role;
select is(pg_temp.above(pg_temp.child('d4')) || ' ' || pg_temp.above(pg_temp.child('d3')) || ' ' || pg_temp.above(pg_temp.child('d2'))
          || ' ' || pg_temp.above(pg_temp.child('d1')),
          'rework/director rework/director rework/director rework/director',
          'S13: returned — down to the fifth task');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-00000000010e', 'pending_review') $$, 'S13: M1 hands O14 in again');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-00000000010e', 'done') $$, 'S13: the director accepts O14');
reset role;
select is(pg_temp.above(pg_temp.child('d4')) || ' ' || pg_temp.above(pg_temp.child('d3')) || ' ' || pg_temp.above(pg_temp.child('d2'))
          || ' ' || pg_temp.above(pg_temp.child('d1')),
          '-/- -/- -/- -/-', 'S13: closed all the way down');

-- ===========================================================================
-- 14. The order refused above, then purged: the link is cut by its key, the two go with it
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r092 select 'p1', delegate_task('09200000-0000-0000-0000-00000000010b', '09200000-0000-0000-0000-0000000000a4') $$,
                'S14: M1 passes O11 down to E1');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('p1'), 'accepted');
                   select transition_task(pg_temp.child('p1'), 'pending_review') $$,
                'S14: E1 hands it in');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task(pg_temp.child('p1'), 'done') $$, 'S14: M1 accepts');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-00000000010b', 'rework', '{"comment": "Ещё"}'::jsonb) $$,
                'S14: the director sends O11 back');
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-00000000010b', 'declined', '{"reason": "Не могу"}'::jsonb) $$,
                'S14: M1 refuses O11');
reset role;
select is(pg_temp.above(pg_temp.child('p1')), 'declined/director', 'S14: the person sees the order refused above');
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select purge_closed_tasks() $$, 'S14: the director clears his closed tasks — the refused order goes');
reset role;
select is((select count(*)::int from tasks t where t.id = '09200000-0000-0000-0000-00000000010b')
          || ' ' || (select coalesce(t.delegated_from::text, 'null') from tasks t where t.id = pg_temp.child('p1'))
          || ' ' || pg_temp.above(pg_temp.child('p1')),
          '0 null -/-', 'S14: the order is gone, the link cut by its key, the two cleared with it');

-- ===========================================================================
-- 15. The migration's data (the statement of its block 6, on this file's rows): done subtasks of an
--     open order
-- ===========================================================================
set local request.jwt.claims = '{}';
-- the checks waiting for the commit run now (each finds its row right): a table with pending trigger
-- events takes no `alter table`
set constraints trg_tasks_upward_settle immediate;
alter table tasks disable trigger trg_tasks_upward;
alter table tasks disable trigger trg_tasks_upward_follow;
alter table tasks disable trigger trg_tasks_upward_born;
insert into tasks (id, company_id, author_id, assignee_id, department_id, delegated_from, title, status, created_at, updated_at) values
  -- an order handed in: an older subtask, the newest one, and its own link below
  ('09200000-0000-0000-0000-000000000201', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'P6 pgtap-092', 'pending_review', now() - interval '3 hour', now() - interval '1 day'),
  ('09200000-0000-0000-0000-000000000202', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a2', '09200000-0000-0000-0000-0000000000a4', '09200000-0000-0000-0000-0000000000d1', '09200000-0000-0000-0000-000000000201', 'P6 pgtap-092', 'done', now() - interval '2 hour', now() - interval '1 day'),
  ('09200000-0000-0000-0000-000000000203', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a2', '09200000-0000-0000-0000-0000000000a3', '09200000-0000-0000-0000-0000000000d1', '09200000-0000-0000-0000-000000000201', 'P6 pgtap-092', 'done', now() - interval '1 hour', now() - interval '1 day'),
  ('09200000-0000-0000-0000-000000000204', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a3', '09200000-0000-0000-0000-0000000000a5', '09200000-0000-0000-0000-0000000000d2', '09200000-0000-0000-0000-000000000203', 'P6 pgtap-092', 'done', now() - interval '30 minute', now() - interval '1 day'),
  -- an order back in its holder's hands; an order closed
  ('09200000-0000-0000-0000-000000000205', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'P7 pgtap-092', 'accepted', now() - interval '3 hour', now() - interval '1 day'),
  ('09200000-0000-0000-0000-000000000206', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a2', '09200000-0000-0000-0000-0000000000a4', '09200000-0000-0000-0000-0000000000d1', '09200000-0000-0000-0000-000000000205', 'P7 pgtap-092', 'done', now() - interval '1 hour', now() - interval '1 day'),
  ('09200000-0000-0000-0000-000000000207', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a1', '09200000-0000-0000-0000-0000000000a2', null, null, 'P8 pgtap-092', 'done', now() - interval '3 hour', now() - interval '1 day'),
  ('09200000-0000-0000-0000-000000000208', '09200000-0000-0000-0000-000000000a00', '09200000-0000-0000-0000-0000000000a2', '09200000-0000-0000-0000-0000000000a4', '09200000-0000-0000-0000-0000000000d1', '09200000-0000-0000-0000-000000000207', 'P8 pgtap-092', 'done', now() - interval '1 hour', now() - interval '1 day');
alter table tasks enable trigger trg_tasks_upward;
alter table tasks enable trigger trg_tasks_upward_follow;
alter table tasks enable trigger trg_tasks_upward_born;
select is((select string_agg(pg_temp.above(t.id), ' ' order by t.id) from tasks t
            where t.id between '09200000-0000-0000-0000-000000000202' and '09200000-0000-0000-0000-000000000208' and t.delegated_from is not null),
          '-/- -/- -/- -/- -/-', 'R6: rows written before the columns carry nothing');
create temp table heard092b as
select (select count(*) from task_messages m where m.company_id = '09200000-0000-0000-0000-000000000a00') as lines,
       (select count(*) from notification_deliveries d where d.company_id = '09200000-0000-0000-0000-000000000a00') as pushes,
       (select count(*) from point_transactions p where p.company_id = '09200000-0000-0000-0000-000000000a00') as points,
       (select count(*) from tv_events e where e.company_id = '09200000-0000-0000-0000-000000000a00') as wall;

-- block 6 as the migration has it, held to A
do $data$
begin
  alter table tasks disable trigger trg_tasks_updated_at;

  with due as (
    select s.id, a.o_status, a.o_lane
      from tasks s
     cross join lateral task_above_of(s, false) a
     where s.status = 'done' and s.delegated_from is not null
       and s.company_id = '09200000-0000-0000-0000-000000000a00'
  )
  update tasks t
     set above_status = due.o_status, above_lane = due.o_lane
    from due
   where due.id = t.id
     and (t.above_status is distinct from due.o_status or t.above_lane is distinct from due.o_lane);

  alter table tasks enable trigger trg_tasks_updated_at;
end
$data$;

select is((select string_agg(right(t.id::text, 3) || ':' || pg_temp.above(t.id), ' ' order by t.id) from tasks t
            where t.id between '09200000-0000-0000-0000-000000000202' and '09200000-0000-0000-0000-000000000208' and t.delegated_from is not null),
          '202:-/- 203:pending_review/director 204:pending_review/director 206:accepted/director 208:-/-',
          'R6: the newest subtask of an open order gets where it stands, the link below it too; an older one and one under a closed order — nothing');
select is((select count(*)::int from tasks t
            where t.id in ('09200000-0000-0000-0000-000000000203', '09200000-0000-0000-0000-000000000204', '09200000-0000-0000-0000-000000000206')
              and t.updated_at = now() - interval '1 day'),
          3, 'R6: written in place — updated_at stays');
select is((select ((select count(*) from task_messages m where m.company_id = '09200000-0000-0000-0000-000000000a00') - h.lines) || '/'
                  || ((select count(*) from notification_deliveries d where d.company_id = '09200000-0000-0000-0000-000000000a00') - h.pushes) || '/'
                  || ((select count(*) from point_transactions p where p.company_id = '09200000-0000-0000-0000-000000000a00') - h.points) || '/'
                  || ((select count(*) from tv_events e where e.company_id = '09200000-0000-0000-0000-000000000a00') - h.wall)
             from heard092b h),
          '0/0/0/0', 'R6: no line, push, points or wall event');

-- a move above is a write of the subtask's row: updated_at is stamped, the client reads the row anew
set local role authenticated;
set local request.jwt.claims = '{"sub":"09200000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task('09200000-0000-0000-0000-000000000205', 'pending_review') $$, 'R4: M1 hands P7 in');
reset role;
select is((select pg_temp.above(t.id) || ' ' || (t.updated_at = now())::text from tasks t where t.id = '09200000-0000-0000-0000-000000000206'),
          'pending_review/director true', 'R4: its subtask follows, and the write of its row stamps updated_at');
select is((select count(*)::int from tasks t
            where t.id in ('09200000-0000-0000-0000-000000000203', '09200000-0000-0000-0000-000000000204')
              and t.updated_at = now() - interval '1 day'),
          2, 'R4: the subtasks of another order are not written');
select is((select count(*)::int from tasks t
            cross join lateral task_above_of(t, false) a
            where t.company_id = '09200000-0000-0000-0000-000000000a00'
              and (t.above_status is distinct from a.o_status or t.above_lane is distinct from a.o_lane)),
          0, 'every row of A is as the rule says');

-- ===========================================================================
-- R9. B as it was
-- ===========================================================================
select is((select md5(string_agg(to_jsonb(t)::text, ',' order by t.id)) from tasks t where t.company_id = '09200000-0000-0000-0000-000000000b00'),
          (select h from b092), 'R9: nothing of B moved');

select * from finish();
rollback;
