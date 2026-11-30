-- Department numbers and rights (20261201110000_department_numbers.sql, D-221…D-230): the departments'
-- figures, one bonus for one piece of work, the work handed up read the same later, the push window
-- for all but the director, receipts for whoever runs the task, one's own card, «Руководитель» only
-- from the structure. Needs the migrations of the departments wave before it (applied on dev); run
-- with 20261201100000_task_pairs.sql and 20261201110000_department_numbers.sql as arguments.
-- Fixtures are this file's own: company A — director DA, secretary SC, «Продажи» D1 (head M1) with
-- the group «Опт» D2 under it (head M2), «Склад» D3 (head M3), D5 (head MZ); E1, E4 in D1, E2 in D2,
-- E3 in D3, X without a department. Company B — director DB, head MB of DB1, EB in it: the wall's
-- company. Company W — director DW, head MW of DW1, EW in it; its delivery window is two hours ahead,
-- so «now» is night there. Dev data never leans in.
begin;
select plan(100);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{}';

insert into companies (id, name, settings) values
  ('07600000-0000-0000-0000-000000000a00', 'pgtap-076 A',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "points_enabled": true}'::jsonb),
  ('07600000-0000-0000-0000-000000000b00', 'pgtap-076 B',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "points_enabled": true}'::jsonb);
insert into companies (id, name, settings)
select '07600000-0000-0000-0000-000000000c00', 'pgtap-076 W',
       jsonb_build_object('delivery_window', jsonb_build_object(
         'from', to_char((now() at time zone 'Asia/Aqtobe') + interval '2 hours', 'HH24:MI'),
         'to',   to_char((now() at time zone 'Asia/Aqtobe') + interval '3 hours', 'HH24:MI')));

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-076-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '07600000-0000-0000-0000-0000000000a1', '07600000-0000-0000-0000-0000000000a2', '07600000-0000-0000-0000-0000000000a3',
    '07600000-0000-0000-0000-0000000000a4', '07600000-0000-0000-0000-0000000000a5', '07600000-0000-0000-0000-0000000000a6',
    '07600000-0000-0000-0000-0000000000a7', '07600000-0000-0000-0000-0000000000a8', '07600000-0000-0000-0000-0000000000a9',
    '07600000-0000-0000-0000-0000000000aa', '07600000-0000-0000-0000-0000000000ac',
    '07600000-0000-0000-0000-0000000000b1', '07600000-0000-0000-0000-0000000000b2', '07600000-0000-0000-0000-0000000000b3',
    '07600000-0000-0000-0000-0000000000c1', '07600000-0000-0000-0000-0000000000c2', '07600000-0000-0000-0000-0000000000c3'
  ]::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, aliases, created_at) values
  ('07600000-0000-0000-0000-0000000000a1', '07600000-0000-0000-0000-000000000a00', 'Директор pgtap-076', 'director', true, 'active', '{}', now() - interval '1 hour'),
  ('07600000-0000-0000-0000-0000000000a2', '07600000-0000-0000-0000-000000000a00', 'Секретарь pgtap-076', 'secretary', true, 'active', '{}', now()),
  ('07600000-0000-0000-0000-0000000000a3', '07600000-0000-0000-0000-000000000a00', 'Марат pgtap-076', 'manager', true, 'active', '{Марат}', now()),
  ('07600000-0000-0000-0000-0000000000a4', '07600000-0000-0000-0000-000000000a00', 'Ерлан pgtap-076', 'manager', true, 'active', '{}', now()),
  ('07600000-0000-0000-0000-0000000000a5', '07600000-0000-0000-0000-000000000a00', 'Сауле pgtap-076', 'manager', true, 'active', '{}', now()),
  ('07600000-0000-0000-0000-0000000000a6', '07600000-0000-0000-0000-000000000a00', 'Айгуль pgtap-076', 'employee', true, 'active', '{Айгуль}', now()),
  ('07600000-0000-0000-0000-0000000000a7', '07600000-0000-0000-0000-000000000a00', 'Стас pgtap-076', 'employee', true, 'active', '{}', now()),
  ('07600000-0000-0000-0000-0000000000a8', '07600000-0000-0000-0000-000000000a00', 'Жанна pgtap-076', 'employee', true, 'active', '{}', now()),
  ('07600000-0000-0000-0000-0000000000a9', '07600000-0000-0000-0000-000000000a00', 'Икс pgtap-076', 'employee', true, 'active', '{}', now()),
  ('07600000-0000-0000-0000-0000000000aa', '07600000-0000-0000-0000-000000000a00', 'Данияр pgtap-076', 'employee', true, 'active', '{}', now()),
  ('07600000-0000-0000-0000-0000000000ac', '07600000-0000-0000-0000-000000000a00', 'Зарина pgtap-076', 'manager', true, 'active', '{}', now()),
  ('07600000-0000-0000-0000-0000000000b1', '07600000-0000-0000-0000-000000000b00', 'Директор B pgtap-076', 'director', true, 'active', '{}', now() - interval '1 hour'),
  ('07600000-0000-0000-0000-0000000000b2', '07600000-0000-0000-0000-000000000b00', 'Мади B pgtap-076', 'manager', true, 'active', '{}', now()),
  ('07600000-0000-0000-0000-0000000000b3', '07600000-0000-0000-0000-000000000b00', 'Ботагоз B pgtap-076', 'employee', true, 'active', '{}', now()),
  ('07600000-0000-0000-0000-0000000000c1', '07600000-0000-0000-0000-000000000c00', 'Директор W pgtap-076', 'director', true, 'active', '{}', now() - interval '1 hour'),
  ('07600000-0000-0000-0000-0000000000c2', '07600000-0000-0000-0000-000000000c00', 'Нурлан W pgtap-076', 'manager', true, 'active', '{}', now()),
  ('07600000-0000-0000-0000-0000000000c3', '07600000-0000-0000-0000-000000000c00', 'Асель W pgtap-076', 'employee', true, 'active', '{}', now());

insert into departments (id, company_id, name, head_id, parent_id) values
  ('07600000-0000-0000-0000-0000000000d1', '07600000-0000-0000-0000-000000000a00', 'Продажи pgtap-076', '07600000-0000-0000-0000-0000000000a3', null),
  ('07600000-0000-0000-0000-0000000000d2', '07600000-0000-0000-0000-000000000a00', 'Опт pgtap-076', '07600000-0000-0000-0000-0000000000a4', '07600000-0000-0000-0000-0000000000d1'),
  ('07600000-0000-0000-0000-0000000000d3', '07600000-0000-0000-0000-000000000a00', 'Склад pgtap-076', '07600000-0000-0000-0000-0000000000a5', null),
  ('07600000-0000-0000-0000-0000000000d5', '07600000-0000-0000-0000-000000000a00', 'Касса pgtap-076', '07600000-0000-0000-0000-0000000000ac', null),
  ('07600000-0000-0000-0000-0000000000db', '07600000-0000-0000-0000-000000000b00', 'Отдел B pgtap-076', '07600000-0000-0000-0000-0000000000b2', null),
  ('07600000-0000-0000-0000-0000000000dc', '07600000-0000-0000-0000-000000000c00', 'Отдел W pgtap-076', '07600000-0000-0000-0000-0000000000c2', null);

update profiles p set department_id = x.dep
  from (values ('07600000-0000-0000-0000-0000000000a3'::uuid, '07600000-0000-0000-0000-0000000000d1'::uuid),
               ('07600000-0000-0000-0000-0000000000a6'::uuid, '07600000-0000-0000-0000-0000000000d1'::uuid),
               ('07600000-0000-0000-0000-0000000000aa'::uuid, '07600000-0000-0000-0000-0000000000d1'::uuid),
               ('07600000-0000-0000-0000-0000000000a4'::uuid, '07600000-0000-0000-0000-0000000000d2'::uuid),
               ('07600000-0000-0000-0000-0000000000a7'::uuid, '07600000-0000-0000-0000-0000000000d2'::uuid),
               ('07600000-0000-0000-0000-0000000000a5'::uuid, '07600000-0000-0000-0000-0000000000d3'::uuid),
               ('07600000-0000-0000-0000-0000000000a8'::uuid, '07600000-0000-0000-0000-0000000000d3'::uuid),
               ('07600000-0000-0000-0000-0000000000ac'::uuid, '07600000-0000-0000-0000-0000000000d5'::uuid),
               ('07600000-0000-0000-0000-0000000000b2'::uuid, '07600000-0000-0000-0000-0000000000db'::uuid),
               ('07600000-0000-0000-0000-0000000000b3'::uuid, '07600000-0000-0000-0000-0000000000db'::uuid),
               ('07600000-0000-0000-0000-0000000000c2'::uuid, '07600000-0000-0000-0000-0000000000dc'::uuid),
               ('07600000-0000-0000-0000-0000000000c3'::uuid, '07600000-0000-0000-0000-0000000000dc'::uuid)) x(id, dep)
 where p.id = x.id;

create temp table r076 (k text primary key, r jsonb);
grant all on r076 to public;

-- DA = a1, SC = a2, M1 = a3, M2 = a4, M3 = a5, E1 = a6, E2 = a7, E3 = a8, X = a9, E4 = aa, MZ = ac
-- DB = b1, MB = b2, EB = b3; DW = c1, MW = c2, EW = c3

-- ---------------------------------------------------------------------------
-- 1. The departments' figures (D-224)
-- ---------------------------------------------------------------------------
-- p1: the director's own order, ten days late, passed down M1 → M2 → E2 (s1, s2); t1: a task of
-- «Продажи» to E1, ten days late
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, deadline) values
  ('07600000-0000-0000-0000-000000000101', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1', '07600000-0000-0000-0000-0000000000a3', null,
   'Поручение директора pgtap-076', 'sent', now() - interval '10 days'),
  ('07600000-0000-0000-0000-000000000102', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a3', '07600000-0000-0000-0000-0000000000a6', '07600000-0000-0000-0000-0000000000d1',
   'Отдела pgtap-076', 'accepted', now() - interval '10 days');

set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ insert into r076 select 's1', delegate_task('07600000-0000-0000-0000-000000000101', '07600000-0000-0000-0000-0000000000a4') $$,
                'M1 passes the director''s late order down to M2');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ insert into r076 select 's2', delegate_task((select (r->>'child_task_id')::uuid from r076 where k = 's1'), '07600000-0000-0000-0000-0000000000a7') $$,
                'M2 passes it on to E2');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r076 where k = 's2'), 'accepted') $$,
                'E2 takes it');
reset role;
set local request.jwt.claims = '{}';

select is(departments_stale_line('07600000-0000-0000-0000-000000000a00', now()),
          'В отделах: 1 просрочена больше 2 дней',
          'the director''s line: the task of «Продажи» only — his own order is in his lane, not twice «в отделах»');

set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select array[o.open, o.in_work, o.overdue, o.stale] from departments_overview() o
            where o.department_id = '07600000-0000-0000-0000-0000000000d1'),
          array[1, 1, 1, 1],
          'the director''s «Продажи»: the department''s own task, not his order passed down (s1)');
select is((select array[o.open, o.in_work, o.overdue, o.stale] from departments_overview() o
            where o.department_id = '07600000-0000-0000-0000-0000000000d2'),
          array[0, 0, 0, 0],
          '…nor its next link in «Опт» (s2): the chain is his lane''s all the way down');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select array[o.open, o.overdue] from departments_overview() o
            where o.department_id = '07600000-0000-0000-0000-0000000000d2'),
          array[0, 0],
          'the secretary reads the director''s figures');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select string_agg(right(o.department_id::text, 2) || ':' || o.open || '/' || o.overdue, ',' order by o.department_id)
             from departments_overview() o),
          'd1:1/1,d2:1/1',
          'M1''s «У отдела»: s1 is the echo of s2 (counted once, in «Опт»), his department''s task counted');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select string_agg(right(o.department_id::text, 2) || ':' || o.open || '/' || o.overdue, ',' order by o.department_id)
             from departments_overview() o),
          'd2:1/1',
          'M2 runs s2: his group keeps it');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select is((select string_agg(right(o.department_id::text, 2), ',' order by o.department_id) from departments_overview() o),
          'd3',
          'the head of another department reads his own only');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select count(*)::int from departments_overview() o
            where o.department_id in ('07600000-0000-0000-0000-0000000000d1', '07600000-0000-0000-0000-0000000000d2')),
          0,
          'another company''s director reads none of A''s departments');
reset role;
set local request.jwt.claims = '{}';

-- t3: a task of «Продажи» to M2 (head of the group under it), late, passed on by him to E2 (s3)
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, deadline) values
  ('07600000-0000-0000-0000-000000000103', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a3', '07600000-0000-0000-0000-0000000000a4', '07600000-0000-0000-0000-0000000000d1',
   'Через группу pgtap-076', 'sent', now() - interval '10 days');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ insert into r076 select 's3', delegate_task('07600000-0000-0000-0000-000000000103', '07600000-0000-0000-0000-0000000000a7') $$,
                'M2 passes a task of «Продажи» on to E2');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select string_agg(right(o.department_id::text, 2) || ':' || o.open || '/' || o.overdue || '/' || o.stale, ',' order by o.department_id)
             from departments_overview() o
            where o.department_id in ('07600000-0000-0000-0000-0000000000d1', '07600000-0000-0000-0000-0000000000d2')),
          'd1:1/1/1,d2:1/1/1',
          'a department''s task passed on counts once, in the hands that do it (t3 is the echo of s3)');
select is((select sum(o.stale)::int from departments_overview() o), 2,
          'the director''s figures add up to…');
reset role;
set local request.jwt.claims = '{}';
select is(departments_stale_line('07600000-0000-0000-0000-000000000a00', now()),
          'В отделах: 2 просрочены больше 2 дней',
          '…his one line');

insert into tasks (company_id, author_id, assignee_id, department_id, title, status, deadline)
select '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a5', '07600000-0000-0000-0000-0000000000a8',
       '07600000-0000-0000-0000-0000000000d3', 'Склад pgtap-076 ' || i, 'accepted', now() - interval '10 days'
  from generate_series(1, 3) i;
select is(departments_stale_line('07600000-0000-0000-0000-000000000a00', now()),
          'В отделах: 5 просрочено больше 2 дней',
          'five and more: «просрочено», as the screens say it (lib/tasks/department-lines.ts)');
select is(departments_stale_line('07600000-0000-0000-0000-000000000b00', now()), null,
          'another company''s line knows nothing of A');

-- ---------------------------------------------------------------------------
-- 2. One piece of work, one bonus (D-230)
-- ---------------------------------------------------------------------------
-- p2: returned by the director twice, passed down to E1, then E4, then E1 again
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline) values
  ('07600000-0000-0000-0000-000000000201', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1', '07600000-0000-0000-0000-0000000000a3',
   'Договор pgtap-076', 'sent', now() + interval '5 days'),
  ('07600000-0000-0000-0000-000000000202', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1', '07600000-0000-0000-0000-0000000000a3',
   'Цепочка pgtap-076', 'sent', now() + interval '5 days');

set local role authenticated;
do $do$
declare
  v_round int;
  v_who   uuid;
  v_child uuid;
begin
  for v_round in 1..3 loop
    v_who := case when v_round = 2 then '07600000-0000-0000-0000-0000000000aa' else '07600000-0000-0000-0000-0000000000a6' end;
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
    v_child := (delegate_task('07600000-0000-0000-0000-000000000201', v_who) ->> 'child_task_id')::uuid;
    insert into r076 values ('r' || v_round, jsonb_build_object('id', v_child));
    perform set_config('request.jwt.claims', '{"sub":"' || v_who || '","role":"authenticated"}', true);
    perform transition_task(v_child, 'accepted');
    perform transition_task(v_child, 'pending_review');
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
    perform transition_task(v_child, 'done');
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
    perform transition_task('07600000-0000-0000-0000-000000000201', case when v_round < 3 then 'rework' else 'done' end::task_status,
                            '{"comment": "переделать"}'::jsonb);
  end loop;
end
$do$;
reset role;
set local request.jwt.claims = '{}';
select is((select status::text from tasks where id = '07600000-0000-0000-0000-000000000201'), 'done',
          'three rounds: returned twice, accepted the third time');
select is((select array_agg(p.full_name || ':' || t.rule_code || ':' || t.amount order by p.full_name, t.rule_code)
             from point_transactions t join profiles p on p.id = t.user_id
            where t.task_id = '07600000-0000-0000-0000-000000000201'
               or t.task_id in (select (r->>'id')::uuid from r076 where k in ('r1', 'r2', 'r3'))),
          array['Айгуль pgtap-076:early:5', 'Айгуль pgtap-076:quick_accept:1',
                'Данияр pgtap-076:early:5', 'Данияр pgtap-076:quick_accept:1'],
          'E1 is paid her work once though she did it twice; E4, who redid it once, is paid as anybody; the head nothing');

-- p3: a chain of three passed down again: M1 → M2 → E2, returned, M1 → M2 → E2 again
set local role authenticated;
do $do$
declare
  v_round int;
  v_mid   uuid;
  v_leaf  uuid;
begin
  for v_round in 1..2 loop
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
    v_mid := (delegate_task('07600000-0000-0000-0000-000000000202', '07600000-0000-0000-0000-0000000000a4') ->> 'child_task_id')::uuid;
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
    v_leaf := (delegate_task(v_mid, '07600000-0000-0000-0000-0000000000a7') ->> 'child_task_id')::uuid;
    insert into r076 values ('c' || v_round, jsonb_build_object('mid', v_mid, 'leaf', v_leaf));
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000a7","role":"authenticated"}', true);
    perform transition_task(v_leaf, 'accepted');
    perform transition_task(v_leaf, 'pending_review');
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000a4","role":"authenticated"}', true);
    perform transition_task(v_leaf, 'done');
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
    perform transition_task(v_mid, 'done');
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
    perform transition_task('07600000-0000-0000-0000-000000000202', case when v_round = 1 then 'rework' else 'done' end::task_status,
                            '{"comment": "ещё раз"}'::jsonb);
  end loop;
end
$do$;
reset role;
set local request.jwt.claims = '{}';
select is((select array_agg(p.full_name || ':' || t.rule_code || ':' || t.amount order by p.full_name, t.rule_code)
             from point_transactions t join profiles p on p.id = t.user_id
            where t.task_id = '07600000-0000-0000-0000-000000000202'
               or t.task_id in (select (r->>'mid')::uuid from r076 where k in ('c1', 'c2'))
               or t.task_id in (select (r->>'leaf')::uuid from r076 where k in ('c1', 'c2'))),
          array['Стас pgtap-076:early:5', 'Стас pgtap-076:quick_accept:1'],
          'down a chain passed again, the last link is paid once: the order is the top of the chain');

-- the same order given again, another order, «Передать», «Не могу» (D-230, the rule's narrow reach)
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('07600000-0000-0000-0000-000000000211', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1', '07600000-0000-0000-0000-0000000000a9', 'Отчёт по складу pgtap-076', 'sent'),
  ('07600000-0000-0000-0000-000000000214', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1', '07600000-0000-0000-0000-0000000000a5', 'Передаст дальше pgtap-076', 'sent'),
  ('07600000-0000-0000-0000-000000000216', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1', '07600000-0000-0000-0000-0000000000a8', 'Не смогу pgtap-076', 'sent');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a9","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000211', 'accepted') $$, 'X takes an order at once');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select revoke_task('07600000-0000-0000-0000-000000000211');
                   insert into tasks (id, company_id, author_id, assignee_id, title, status) values
                     ('07600000-0000-0000-0000-000000000212', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1',
                      '07600000-0000-0000-0000-0000000000a9', '  отчёт ПО складу pgtap-076 ', 'sent'),
                     ('07600000-0000-0000-0000-000000000213', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1',
                      '07600000-0000-0000-0000-0000000000a9', 'Совсем другое pgtap-076', 'sent') $$,
                'the director recalls it, gives the same order again and another one');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a9","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000212', 'accepted');
                   select transition_task('07600000-0000-0000-0000-000000000213', 'accepted') $$, 'X takes both at once');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000214', 'accepted');
                   select pass_task('07600000-0000-0000-0000-000000000214', '07600000-0000-0000-0000-0000000000a9') $$,
                'M3 takes the director''s order at once and passes it to X');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status) values
                     ('07600000-0000-0000-0000-000000000215', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1',
                      '07600000-0000-0000-0000-0000000000a5', 'Новое руководителю pgtap-076', 'sent') $$,
                'the director gives M3 a new order');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000215', 'accepted') $$, 'M3 takes it at once');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000216', 'accepted');
                   select transition_task('07600000-0000-0000-0000-000000000216', 'declined', '{"reason": "нет материалов"}'::jsonb) $$,
                'E3 takes an order at once, then says honestly «Не могу»');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status) values
                     ('07600000-0000-0000-0000-000000000217', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1',
                      '07600000-0000-0000-0000-0000000000a8', 'Другая задача pgtap-076', 'sent'),
                     ('07600000-0000-0000-0000-000000000218', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1',
                      '07600000-0000-0000-0000-0000000000a8', 'Не смогу pgtap-076', 'sent') $$,
                'the director gives E3 another order, and the refused one again');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000217', 'accepted');
                   select transition_task('07600000-0000-0000-0000-000000000218', 'accepted') $$, 'E3 takes both at once');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000216', 'sent') $$, 'the director insists on the refused one («Настоять»)');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000216', 'accepted') $$, 'E3 takes it again');
reset role;
set local request.jwt.claims = '{}';
select is((select string_agg(right(x.id::text, 3) || ':' ||
                             (select count(*) from point_transactions t where t.task_id = x.id and t.rule_code = 'quick_accept'), ','
                             order by x.id)
             from unnest(array['07600000-0000-0000-0000-000000000211', '07600000-0000-0000-0000-000000000212',
                               '07600000-0000-0000-0000-000000000213', '07600000-0000-0000-0000-000000000214',
                               '07600000-0000-0000-0000-000000000215', '07600000-0000-0000-0000-000000000216',
                               '07600000-0000-0000-0000-000000000217', '07600000-0000-0000-0000-000000000218']::uuid[]) x(id)),
          '211:1,212:0,213:1,214:1,215:1,216:1,217:1,218:0',
          '«быстро принял»: the same order given again — once; another order the same day, after a pass, after «Не могу» — paid; «Настоять» — no second time');
select is((select count(*)::int from point_transactions t
            where t.amount < 0 and t.company_id = '07600000-0000-0000-0000-000000000a00' and t.source = 'auto_rule'),
          0, 'and nothing is taken back');

-- ---------------------------------------------------------------------------
-- 3. The work handed up, read the same later (company B: the wall)
-- ---------------------------------------------------------------------------
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline) values
  ('07600000-0000-0000-0000-000000000301', '07600000-0000-0000-0000-000000000b00', '07600000-0000-0000-0000-0000000000b1', '07600000-0000-0000-0000-0000000000b2',
   'Разминулись pgtap-076', 'sent', now() + interval '5 days'),
  ('07600000-0000-0000-0000-000000000302', '07600000-0000-0000-0000-000000000b00', '07600000-0000-0000-0000-0000000000b1', '07600000-0000-0000-0000-0000000000b2',
   'Переделка pgtap-076', 'sent', now() + interval '5 days');

-- the two crossed: MB hands in his own, EB after him, the director accepts MB's
set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select lives_ok($$ insert into r076 select 'x', delegate_task('07600000-0000-0000-0000-000000000301', '07600000-0000-0000-0000-0000000000b3') $$,
                'MB passes the order down to EB');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000b3","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r076 where k = 'x'), 'accepted') $$, 'EB takes it');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000301', 'pending_review') $$, 'MB hands in his own while it is in work');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000b3","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r076 where k = 'x'), 'pending_review') $$, 'EB hands hers in after him');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000301', 'done') $$, 'the director accepts MB''s');

-- a redo: passed down to EB, returned by the director, passed down to EB again
set local role authenticated;
do $do$
declare
  v_round int;
  v_child uuid;
begin
  for v_round in 1..2 loop
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
    v_child := (delegate_task('07600000-0000-0000-0000-000000000302', '07600000-0000-0000-0000-0000000000b3') ->> 'child_task_id')::uuid;
    insert into r076 values ('k' || v_round, jsonb_build_object('id', v_child));
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000b3","role":"authenticated"}', true);
    perform transition_task(v_child, 'accepted');
    perform transition_task(v_child, 'pending_review');
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000b2","role":"authenticated"}', true);
    perform transition_task(v_child, 'done');
    perform set_config('request.jwt.claims', '{"sub":"07600000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
    perform transition_task('07600000-0000-0000-0000-000000000302', case when v_round = 1 then 'rework' else 'done' end::task_status,
                            '{"comment": "не то"}'::jsonb);
  end loop;
end
$do$;
reset role;
set local request.jwt.claims = '{}';

select is((select count(*)::int from point_transactions t
            where t.rule_code in ('early', 'on_time')
              and t.task_id in ('07600000-0000-0000-0000-000000000301', (select (r->>'child_task_id')::uuid from r076 where k = 'x'))),
          0, 'crossed: nobody is paid for the deadline (074)');
select ok((select task_echo(t) from tasks t where t.id = '07600000-0000-0000-0000-000000000301')
          and (select status::text from tasks where id = (select (r->>'child_task_id')::uuid from r076 where k = 'x')) = 'revoked',
          '…and the accepted order stays an echo after its subtask was recalled with it');
select is((select array_agg(t.rule_code || ':' || t.amount order by t.rule_code) from point_transactions t
            where t.task_id in (select (r->>'id')::uuid from r076 where k in ('k1', 'k2'))),
          array['early:5', 'quick_accept:1'],
          'the redo pays EB once');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select array_agg(coalesce(r.on_time_pct::text, '-') order by r.display_name) from fn_rating(now() - interval '1 day', now() + interval '1 day') r),
          array['100', '-'],
          'the rating: EB «100 % в срок» for one piece of work; MB nothing of his own — not «100 %» for the crossed order');
select is((select array[(s->'today'->>'done')::int, (s->'day'->>'done')::int, (s->'week_result'->>'done')::int]
             from (select tv_summary(false) as s) x),
          array[1, 1, 1],
          'the wall: one piece of work accepted today — the redo once, the crossed order and the echoes not at all');
select is((select (l->>'done_today')::int from (select tv_summary(false) as s) x, jsonb_array_elements(x.s->'load') l
            where l->>'name' = 'Ботагоз B pgtap-076'),
          1, 'EB''s card on the wall: one accepted');
select is((select (tv_rating(false, 'week')->'team'->>'done')::int), 1, 'the wall''s rating: «сдано» 1');
select lives_ok($$ select tv_control(p_mode => 'employee', p_employee_id => '07600000-0000-0000-0000-0000000000b3') $$,
                'the director puts EB on the wall');
select is((select array[(f->'rating'->>'done_week')::int, (f->'done_today'->>'count')::int] from (select tv_focus() as f) x),
          array[1, 1], 'her card: one this week, one today');
reset role;
set local request.jwt.claims = '{}';
select is((select array[task_streak_of('07600000-0000-0000-0000-000000000b00', '07600000-0000-0000-0000-0000000000b3'),
                        task_streak_of('07600000-0000-0000-0000-000000000b00', '07600000-0000-0000-0000-0000000000b2'),
                        (select streak_count from profiles where id = '07600000-0000-0000-0000-0000000000b3')]),
          array[1, 0, 1],
          'the streak: EB one hand-in, MB none of his own');

-- ---------------------------------------------------------------------------
-- 4. The push window: all but the director (company W, night)
-- ---------------------------------------------------------------------------
select ok(next_delivery_slot('07600000-0000-0000-0000-000000000c00', now()) is not null, 'setup: it is night in W');
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, deadline, scheduled_send_at) values
  ('07600000-0000-0000-0000-000000000401', '07600000-0000-0000-0000-000000000c00', '07600000-0000-0000-0000-0000000000c2', '07600000-0000-0000-0000-0000000000c3', '07600000-0000-0000-0000-0000000000dc',
   'Ночная сдача pgtap-076', 'accepted', null, null),
  ('07600000-0000-0000-0000-000000000402', '07600000-0000-0000-0000-000000000c00', '07600000-0000-0000-0000-0000000000c2', '07600000-0000-0000-0000-0000000000c3', '07600000-0000-0000-0000-0000000000dc',
   'Ночной отказ pgtap-076', 'sent', null, null),
  ('07600000-0000-0000-0000-000000000403', '07600000-0000-0000-0000-000000000c00', '07600000-0000-0000-0000-0000000000c1', '07600000-0000-0000-0000-0000000000c3', null,
   'Директору ночью pgtap-076', 'accepted', null, null),
  ('07600000-0000-0000-0000-000000000404', '07600000-0000-0000-0000-000000000c00', '07600000-0000-0000-0000-0000000000c2', '07600000-0000-0000-0000-0000000000c3', '07600000-0000-0000-0000-0000000000dc',
   'Утром pgtap-076', 'scheduled', null, next_delivery_slot('07600000-0000-0000-0000-000000000c00', now())),
  ('07600000-0000-0000-0000-000000000405', '07600000-0000-0000-0000-000000000c00', '07600000-0000-0000-0000-0000000000c2', '07600000-0000-0000-0000-0000000000c3', '07600000-0000-0000-0000-0000000000dc',
   'Просрочена pgtap-076', 'accepted', now() - interval '1 hour', null);

set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000c3","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000401', 'pending_review');
                   select transition_task('07600000-0000-0000-0000-000000000402', 'declined', '{"reason": "нет времени"}'::jsonb);
                   select transition_task('07600000-0000-0000-0000-000000000403', 'pending_review');
                   insert into task_messages (company_id, task_id, sender_id, type, content, meta)
                   values ('07600000-0000-0000-0000-000000000c00', '07600000-0000-0000-0000-000000000405', '07600000-0000-0000-0000-0000000000c3',
                           'text', 'Какой формат?', '{"is_question": true}') $$,
                'EW at night: hands in, refuses, hands in the director''s, asks the head a question');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000c2","role":"authenticated"}';
select lives_ok($$ insert into task_messages (company_id, task_id, sender_id, type, content)
                   values ('07600000-0000-0000-0000-000000000c00', '07600000-0000-0000-0000-000000000405', '07600000-0000-0000-0000-0000000000c2',
                           'text', 'В таблице') $$,
                'MW answers at night');
select lives_ok($$ insert into r076 select 'now', send_task_now('07600000-0000-0000-0000-000000000404') $$,
                'MW sends his held task now («Отправить сейчас»)');
reset role;
set local request.jwt.claims = '{}';
select is((select string_agg(d.event_kind || ':' || (d.deliver_after >= next_delivery_slot('07600000-0000-0000-0000-000000000c00', now()))::text, ','
                             order by d.event_kind)
             from notification_deliveries d
            where d.user_id = '07600000-0000-0000-0000-0000000000c2'
              and d.task_id in ('07600000-0000-0000-0000-000000000401', '07600000-0000-0000-0000-000000000402', '07600000-0000-0000-0000-000000000405')),
          'declined:true,message:true,pending_review:true',
          'the head''s «На приёмку», «Не может» and the question wait for the window, as any word to the team');
select is((select string_agg(d.event_kind || ':' || (d.deliver_after > now())::text, ',' order by d.event_kind)
             from notification_deliveries d
            where d.user_id = '07600000-0000-0000-0000-0000000000c3' and d.task_id = '07600000-0000-0000-0000-000000000405'),
          'message:true',
          'his answer to the person waits too, as before');
select is((select string_agg(d.event_kind || ':' || (d.deliver_after <= now())::text, ',')
             from notification_deliveries d
            where d.user_id = '07600000-0000-0000-0000-0000000000c1' and d.task_id = '07600000-0000-0000-0000-000000000403'),
          'pending_review:true',
          'the director''s «На приёмку» goes by his own rules, as before (no quiet hours set: now)');
select is((select string_agg(d.event_kind || ':' || (d.deliver_after <= now())::text, ',')
             from notification_deliveries d
            where d.user_id = '07600000-0000-0000-0000-0000000000c3' and d.task_id = '07600000-0000-0000-0000-000000000404'),
          'task_sent:true',
          '«Отправить сейчас» still sends now: the producer chose the moment');
select overdue_alerts_due(now());
select ok((select deliver_after > now() from notification_deliveries
            where task_id = '07600000-0000-0000-0000-000000000405' and event_kind = 'task_overdue'
              and user_id = '07600000-0000-0000-0000-0000000000c2'),
          'the tick''s «Просрочено» to the head waits for the window, as before');

-- ---------------------------------------------------------------------------
-- 5. Receipts for whoever runs the task (principle 8)
-- ---------------------------------------------------------------------------
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status) values
  ('07600000-0000-0000-0000-000000000501', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a3', '07600000-0000-0000-0000-0000000000a6', '07600000-0000-0000-0000-0000000000d1',
   'Квитанция pgtap-076', 'sent'),
  ('07600000-0000-0000-0000-000000000502', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a4', '07600000-0000-0000-0000-0000000000a7', '07600000-0000-0000-0000-0000000000d2',
   'Квитанция группы pgtap-076', 'sent'),
  ('07600000-0000-0000-0000-000000000503', '07600000-0000-0000-0000-000000000a00', '07600000-0000-0000-0000-0000000000a1', '07600000-0000-0000-0000-0000000000a6', null,
   'Директор Айгуль pgtap-076', 'sent'),
  ('07600000-0000-0000-0000-000000000504', '07600000-0000-0000-0000-000000000b00', '07600000-0000-0000-0000-0000000000b2', '07600000-0000-0000-0000-0000000000b3', '07600000-0000-0000-0000-0000000000db',
   'Чужая квитанция pgtap-076', 'sent');
select is((select count(*)::int from notification_deliveries
            where task_id in ('07600000-0000-0000-0000-000000000501', '07600000-0000-0000-0000-000000000502',
                              '07600000-0000-0000-0000-000000000503', '07600000-0000-0000-0000-000000000504')
              and event_kind = 'task_sent'),
          4, 'setup: each task has its «task_sent» receipt');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ select transition_task('07600000-0000-0000-0000-000000000501', 'accepted');
                   select transition_task('07600000-0000-0000-0000-000000000501', 'pending_review') $$,
                'E1 takes the task of «Продажи» and hands it in: «На приёмку» to M1');
reset role;
set local request.jwt.claims = '{}';
-- «принял» on the receipt, as /api/tasks/[id]/transition writes it after «Принял» (D-32)
update notification_deliveries set acted_at = now(), seen_at = now()
 where task_id = '07600000-0000-0000-0000-000000000501' and user_id = '07600000-0000-0000-0000-0000000000a6' and event_kind = 'task_sent';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select string_agg(right(d.task_id::text, 3) || ':' || d.event_kind, ',' order by d.task_id, d.event_kind)
             from notification_deliveries d
            where d.task_id in ('07600000-0000-0000-0000-000000000501', '07600000-0000-0000-0000-000000000502',
                                '07600000-0000-0000-0000-000000000503', '07600000-0000-0000-0000-000000000504')
              and d.user_id <> '07600000-0000-0000-0000-0000000000a3'),
          '501:task_sent,502:task_sent',
          'M1 reads the receipts of the tasks he runs — his department''s and his group''s — not of the director''s task to his person, nor of another company');
select is((select d.acted_at is not null from notification_deliveries d
            where d.task_id = '07600000-0000-0000-0000-000000000501' and d.event_kind = 'task_sent'),
          true, '«принял» is there for him to read: the foot of the task «отправлено / увидел / принял»');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select count(*)::int from notification_deliveries d
            where d.task_id in ('07600000-0000-0000-0000-000000000501', '07600000-0000-0000-0000-000000000503')),
          0, 'the head of the group below reads nothing of the department above');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select is((select count(*)::int from notification_deliveries d
            where d.task_id in ('07600000-0000-0000-0000-000000000501', '07600000-0000-0000-0000-000000000502')),
          0, 'the head of another department reads nothing');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select is((select count(*)::int from notification_deliveries d
            where d.task_id = '07600000-0000-0000-0000-000000000501' and d.user_id <> '07600000-0000-0000-0000-0000000000a6'),
          0, 'the person reads her own rows only, never her head''s');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select is((select count(*)::int from notification_deliveries d where d.task_id = '07600000-0000-0000-0000-000000000501'),
          0, 'another employee reads nothing');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select count(*)::int from notification_deliveries d where d.task_id = '07600000-0000-0000-0000-000000000501'),
          0, 'nor the secretary');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select count(*)::int from notification_deliveries d
            where d.task_id in ('07600000-0000-0000-0000-000000000501', '07600000-0000-0000-0000-000000000502')),
          0, 'a head of another company reads none of A''s');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select count(*)::int from notification_deliveries d where d.task_id = '07600000-0000-0000-0000-000000000501'),
          0, 'nor its director');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select count(*)::int from notification_deliveries d where d.task_id = '07600000-0000-0000-0000-000000000501'),
          2, 'the director reads them all, as before');
reset role;
set local request.jwt.claims = '{}';

-- ---------------------------------------------------------------------------
-- 6. One's own card (D-229)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok($$ update profiles set availability = 'sick' where id = '07600000-0000-0000-0000-0000000000a6' $$,
                 'P0001', 'forbidden_field_update', 'an employee does not set her own presence');
select throws_ok($$ update profiles set aliases = '{Айгуль,Марат}' where id = '07600000-0000-0000-0000-0000000000a6' $$,
                 'P0001', 'forbidden_field_update', 'nor her nicknames');
select throws_ok($$ update profiles set full_name = 'Другая pgtap-076' where id = '07600000-0000-0000-0000-0000000000a6' $$,
                 'P0001', 'forbidden_field_update', 'nor her name');
select throws_ok($$ update profiles set position = 'Главный' where id = '07600000-0000-0000-0000-0000000000a6' $$,
                 'P0001', 'forbidden_field_update', 'nor her position');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok($$ update profiles set availability = 'vacation' where id = '07600000-0000-0000-0000-0000000000a3' $$,
                 'P0001', 'forbidden_field_update', 'a head neither on his own card');
select throws_ok($$ update profiles set position = 'Начальник' where id = '07600000-0000-0000-0000-0000000000a3' $$,
                 'P0001', 'forbidden_field_update', '…nor his position there');
select lives_ok($$ update profiles set position = 'Старший продавец', availability = 'vacation' where id = '07600000-0000-0000-0000-0000000000a6' $$,
                'he still keeps the cards of his people (D-229)');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ update profiles set full_name = 'Секретарь Новая pgtap-076', aliases = '{Секретарь}', position = 'Приёмная',
                                        availability = 'active', away_until = now() + interval '1 hour',
                                        avatar_url = 'https://x.supabase.co/storage/v1/object/public/avatars/07600000-0000-0000-0000-000000000a00/10000000-0000-4000-8000-000000000076.jpg'
                    where id = '07600000-0000-0000-0000-0000000000a2' $$,
                'the secretary writes her own card as her screens do');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ update profiles set position = 'Основатель' where id = '07600000-0000-0000-0000-0000000000a1' $$,
                'the director his own');
reset role;
set local request.jwt.claims = '{}';
select is((select array[p.full_name, array_to_string(p.aliases, ','), p.availability::text, coalesce(p.position, '-')]
             from profiles p where p.id = '07600000-0000-0000-0000-0000000000a6'),
          array['Айгуль pgtap-076', 'Айгуль', 'vacation', 'Старший продавец'],
          'her card holds what her head wrote, nothing she wrote herself');
select is((select streak_count from profiles where id = '07600000-0000-0000-0000-0000000000a6'), 1,
          'the streak still comes from the trigger (her work accepted, one piece)');

-- ---------------------------------------------------------------------------
-- 7. «Руководитель» only from the structure (D-229)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ update profiles set role = 'manager' where id = '07600000-0000-0000-0000-0000000000a8' $$,
                 'P0001', 'role_by_structure', 'the director does not make a head by hand of one who heads nothing');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ update profiles set role = 'manager' where id = '07600000-0000-0000-0000-0000000000a9' $$,
                 'P0001', 'role_by_structure', 'nor the secretary');
select lives_ok($$ update profiles set role = 'shopkeeper' where id = '07600000-0000-0000-0000-0000000000a9' $$,
                'other roles she gives as before');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok($$ update profiles set role = 'manager' where id = '07600000-0000-0000-0000-0000000000aa' $$,
                 'P0001', 'forbidden_field_update', 'a head gives no role by hand, as before');
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select lives_ok($$ update profiles set role = 'manager' where id = '07600000-0000-0000-0000-0000000000a8' $$,
                'another company''s director sends an update to a card of A…');
reset role;
set local request.jwt.claims = '{}';
select is((select role::text from profiles where id = '07600000-0000-0000-0000-0000000000a8'), 'employee',
          '…and reaches nothing (RLS)');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r076 select 'dep', save_department(null, 'Новый pgtap-076', '07600000-0000-0000-0000-0000000000a8', null) $$,
                'the director names E3 head of a new department in «Структура»');
reset role;
set local request.jwt.claims = '{}';
select is((select role::text from profiles where id = '07600000-0000-0000-0000-0000000000a8'), 'manager',
          'the structure makes her «Руководитель»');

-- back to the team: the head switched off left his department; he comes back an employee
set local role authenticated;
set local request.jwt.claims = '{"sub":"07600000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ update profiles set is_active = false where id = '07600000-0000-0000-0000-0000000000a5' $$,
                'the director takes M3 (head of «Склад») out of the team');
select lives_ok($$ update profiles set is_active = true where id = '07600000-0000-0000-0000-0000000000a5' $$,
                '…and brings him back');
reset role;
set local request.jwt.claims = '{}';
select is((select array[p.role::text, coalesce(p.department_id::text, '-'), coalesce(d.head_id::text, '-')]
             from profiles p, departments d
            where p.id = '07600000-0000-0000-0000-0000000000a5' and d.id = '07600000-0000-0000-0000-0000000000d3'),
          array['employee', '07600000-0000-0000-0000-0000000000d3', '-'],
          'back as an employee of «Склад», which stays without a head till the structure names one');
set local request.jwt.claims = '{}';
update profiles set is_active = false where id = '07600000-0000-0000-0000-0000000000ac';
update profiles set is_active = true where id = '07600000-0000-0000-0000-0000000000ac';
select is((select role::text from profiles where id = '07600000-0000-0000-0000-0000000000ac'), 'employee',
          'brought back by the service (the console), the same');
-- the service writes as it says: no person to judge (the console names its roles itself)
update profiles set role = 'manager' where id = '07600000-0000-0000-0000-0000000000aa';
select is((select role::text from profiles where id = '07600000-0000-0000-0000-0000000000aa'), 'manager',
          'the guard does not judge the service role: its paths name their roles themselves');
select ok(not has_function_privilege('authenticated', 'profiles_back_to_team()', 'execute')
          and not has_function_privilege('authenticated', 'task_crossed(uuid, uuid)', 'execute')
          and not has_function_privilege('anon', 'task_crossed(uuid, uuid)', 'execute'),
          'the new functions are internal');

-- ---------------------------------------------------------------------------
-- 8. The console of /ops names no head by hand either (D-229). Last: a ticket taken mutes the
--    transaction's pushes (pulse.ops_quiet)
-- ---------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-076-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['07600000-0000-0000-0000-0000000000f1', '07600000-0000-0000-0000-0000000000f2',
                    '07600000-0000-0000-0000-0000000000f3']::uuid[]) u(id);
insert into ops.operators (user_id, note) values ('07600000-0000-0000-0000-0000000000f1', 'pgtap-076');
-- the operator's tickets, written as an operator's session would (ops_ticket), one per call
create temp table t076 (k text primary key, id uuid);
grant select on t076 to public;
insert into t076 values
  ('add1', '07600000-0000-0000-0000-0000000008a1'), ('add2', '07600000-0000-0000-0000-0000000008a2'),
  ('upd1', '07600000-0000-0000-0000-0000000008b1'), ('upd2', '07600000-0000-0000-0000-0000000008b2');
insert into ops.tickets (id, operator_id, session_id, action, company_id, reason, client_request_id)
select t.id, '07600000-0000-0000-0000-0000000000f1', gen_random_uuid(),
       case when t.k like 'add%' then 'add_person' else 'update_person' end,
       '07600000-0000-0000-0000-000000000a00', 'pgtap-076', gen_random_uuid()
  from t076 t;
set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select throws_ok($$ select ops_add_person((select id from t076 where k = 'add1'), '07600000-0000-0000-0000-000000000a00',
                                          '07600000-0000-0000-0000-0000000000f2', 'Новый pgtap-076', 'manager', null, '{}') $$,
                 'P0001', 'role_by_structure', 'the console adds no «Руководитель»: a new person heads nothing');
select lives_ok($$ select ops_add_person((select id from t076 where k = 'add2'), '07600000-0000-0000-0000-000000000a00',
                                         '07600000-0000-0000-0000-0000000000f3', 'Новая pgtap-076', 'employee', null, '{}') $$,
                'other roles as before');
select throws_ok($$ select ops_update_person((select id from t076 where k = 'upd1'), '07600000-0000-0000-0000-000000000a00',
                                             '07600000-0000-0000-0000-0000000000a9', '{"role": "manager"}') $$,
                 'P0001', 'role_by_structure', 'nor turns one who heads nothing into «Руководитель»');
select lives_ok($$ select ops_update_person((select id from t076 where k = 'upd2'), '07600000-0000-0000-0000-000000000a00',
                                            '07600000-0000-0000-0000-0000000000a3', '{"position": "Начальник продаж", "role": "manager"}') $$,
                'a head''s card is corrected as before, his role kept');
reset role;
set local request.jwt.claims = '{}';
select is((select array[(select role::text from profiles where id = '07600000-0000-0000-0000-0000000000a9'),
                        (select role::text || ':' || position from profiles where id = '07600000-0000-0000-0000-0000000000a3'),
                        (select count(*)::text from profiles where id = '07600000-0000-0000-0000-0000000000f2')]),
          array['shopkeeper', 'manager:Начальник продаж', '0'],
          'nothing of the refused calls was written');
select ok(has_function_privilege('service_role', 'ops_add_person(uuid, uuid, uuid, text, text, text, text[])', 'execute')
          and not has_function_privilege('authenticated', 'ops_add_person(uuid, uuid, uuid, text, text, text, text[])', 'execute')
          and has_function_privilege('service_role', 'ops_update_person(uuid, uuid, uuid, jsonb)', 'execute')
          and not has_function_privilege('authenticated', 'ops_update_person(uuid, uuid, uuid, jsonb)', 'execute'),
          'the console''s functions keep their grants: the service role only');

select * from finish();
rollback;
