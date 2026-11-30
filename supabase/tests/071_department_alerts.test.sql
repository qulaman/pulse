-- Departments: a head gives tasks by voice, the news goes to whoever runs the task, the director
-- hears one line (20261129120000_department_alerts.sql, D-222, D-224). Needs the migrations
-- 20261129100000_departments.sql and 20261129110000_department_tasks.sql before it.
-- Fixtures are this file's own: company A — a director, a secretary, «Продажи» (head Марат, Ерлан)
-- with «Север» under it (head Асель, Айгуль), «Склад» (head Бауыржан, Дана), «Пусто» with nobody,
-- Тимур without a department, Нурлан a manager without one; company B — a director, a person and
-- a department. Dev data never leans in.
begin;
select plan(76);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{}';

insert into companies (id, name, settings) values
  ('d7240000-0000-0000-0000-0000000000ca', 'pgtap-dep A', '{"delivery_window": {"from": "00:00", "to": "23:59"}}'::jsonb),
  ('d7240000-0000-0000-0000-0000000000cb', 'pgtap-dep B', '{}'::jsonb);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, now(), now(),
       '', '', '', '', '', '', '', ''
  from (values
    ('d7240000-0000-0000-0000-000000000001'::uuid, 'pgtap-dep-01@demo.local'),
    ('d7240000-0000-0000-0000-000000000002'::uuid, 'pgtap-dep-02@demo.local'),
    ('d7240000-0000-0000-0000-000000000003'::uuid, 'pgtap-dep-03@demo.local'),
    ('d7240000-0000-0000-0000-000000000004'::uuid, 'pgtap-dep-04@demo.local'),
    ('d7240000-0000-0000-0000-000000000005'::uuid, 'pgtap-dep-05@demo.local'),
    ('d7240000-0000-0000-0000-000000000006'::uuid, 'pgtap-dep-06@demo.local'),
    ('d7240000-0000-0000-0000-000000000007'::uuid, 'pgtap-dep-07@demo.local'),
    ('d7240000-0000-0000-0000-000000000008'::uuid, 'pgtap-dep-08@demo.local'),
    ('d7240000-0000-0000-0000-000000000009'::uuid, 'pgtap-dep-09@demo.local'),
    ('d7240000-0000-0000-0000-00000000000c'::uuid, 'pgtap-dep-0c@demo.local'),
    ('d7240000-0000-0000-0000-000000000011'::uuid, 'pgtap-dep-11@demo.local'),
    ('d7240000-0000-0000-0000-000000000012'::uuid, 'pgtap-dep-12@demo.local')
  ) as u(id, email);

insert into profiles (id, company_id, full_name, role, is_active) values
  ('d7240000-0000-0000-0000-000000000001', 'd7240000-0000-0000-0000-0000000000ca', 'Директор pgtap-dep', 'director', true),
  ('d7240000-0000-0000-0000-000000000002', 'd7240000-0000-0000-0000-0000000000ca', 'Секретарь pgtap-dep', 'secretary', true),
  ('d7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-0000000000ca', 'Марат pgtap-dep', 'manager', true),
  ('d7240000-0000-0000-0000-000000000004', 'd7240000-0000-0000-0000-0000000000ca', 'Ерлан pgtap-dep', 'employee', true),
  ('d7240000-0000-0000-0000-000000000005', 'd7240000-0000-0000-0000-0000000000ca', 'Асель pgtap-dep', 'manager', true),
  ('d7240000-0000-0000-0000-000000000006', 'd7240000-0000-0000-0000-0000000000ca', 'Айгуль pgtap-dep', 'employee', true),
  ('d7240000-0000-0000-0000-000000000007', 'd7240000-0000-0000-0000-0000000000ca', 'Тимур pgtap-dep', 'employee', true),
  ('d7240000-0000-0000-0000-000000000008', 'd7240000-0000-0000-0000-0000000000ca', 'Бауыржан pgtap-dep', 'manager', true),
  ('d7240000-0000-0000-0000-000000000009', 'd7240000-0000-0000-0000-0000000000ca', 'Дана pgtap-dep', 'employee', true),
  ('d7240000-0000-0000-0000-00000000000c', 'd7240000-0000-0000-0000-0000000000ca', 'Нурлан pgtap-dep', 'manager', true),
  ('d7240000-0000-0000-0000-000000000011', 'd7240000-0000-0000-0000-0000000000cb', 'Директор B pgtap-dep', 'director', true),
  ('d7240000-0000-0000-0000-000000000012', 'd7240000-0000-0000-0000-0000000000cb', 'Сотрудник B pgtap-dep', 'employee', true);

insert into departments (id, company_id, name, head_id, parent_id) values
  ('d7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-0000000000ca', 'pgtap-dep Продажи', 'd7240000-0000-0000-0000-000000000003', null),
  ('d7240000-0000-0000-0000-0000000000d2', 'd7240000-0000-0000-0000-0000000000ca', 'pgtap-dep Север', 'd7240000-0000-0000-0000-000000000005', 'd7240000-0000-0000-0000-0000000000d1'),
  ('d7240000-0000-0000-0000-0000000000d3', 'd7240000-0000-0000-0000-0000000000ca', 'pgtap-dep Склад', 'd7240000-0000-0000-0000-000000000008', null),
  ('d7240000-0000-0000-0000-0000000000d4', 'd7240000-0000-0000-0000-0000000000ca', 'pgtap-dep Пусто', null, null),
  ('d7240000-0000-0000-0000-0000000000db', 'd7240000-0000-0000-0000-0000000000cb', 'pgtap-dep Отдел B', null, null);

update profiles set department_id = 'd7240000-0000-0000-0000-0000000000d1'
 where id in ('d7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004');
update profiles set department_id = 'd7240000-0000-0000-0000-0000000000d2'
 where id in ('d7240000-0000-0000-0000-000000000005', 'd7240000-0000-0000-0000-000000000006');
update profiles set department_id = 'd7240000-0000-0000-0000-0000000000d3'
 where id in ('d7240000-0000-0000-0000-000000000008', 'd7240000-0000-0000-0000-000000000009');
update profiles set department_id = 'd7240000-0000-0000-0000-0000000000db'
 where id = 'd7240000-0000-0000-0000-000000000012';

-- The departments' work on Wednesday 2026-12-02, 11:00 in Aqtobe (p_now below). «Продажи»: one task
-- of each open kind, three closed or not yet sent, three late — on Wednesday (same day), Monday,
-- Friday — and one handed in long ago. «Север»: one task late since Thursday.
insert into tasks (id, company_id, department_id, author_id, assignee_id, title, status, deadline, scheduled_send_at) values
  ('d7240000-0000-0000-0000-0000000000a1', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep a1', 'sent', null, null),
  ('d7240000-0000-0000-0000-0000000000a2', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep a2', 'accepted', '2026-12-05 08:00+00', null),
  ('d7240000-0000-0000-0000-0000000000a3', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep a3', 'rework', '2026-12-02 04:00+00', null),
  ('d7240000-0000-0000-0000-0000000000a4', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep a4', 'pending_review', null, null),
  ('d7240000-0000-0000-0000-0000000000a5', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep a5', 'declined', null, null),
  ('d7240000-0000-0000-0000-0000000000a6', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep a6', 'accepted', '2026-11-27 08:00+00', null),
  ('d7240000-0000-0000-0000-0000000000a7', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep a7', 'sent', '2026-11-30 08:00+00', null),
  ('d7240000-0000-0000-0000-0000000000a8', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep a8', 'done', '2026-11-20 08:00+00', null),
  ('d7240000-0000-0000-0000-0000000000a9', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep a9', 'revoked', '2026-11-20 08:00+00', null),
  ('d7240000-0000-0000-0000-0000000000aa', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep aa', 'scheduled', '2026-11-20 08:00+00', '2026-12-03 03:00+00'),
  ('d7240000-0000-0000-0000-0000000000ab', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep ab', 'pending_review', '2026-11-20 08:00+00', null),
  ('d7240000-0000-0000-0000-0000000000ac', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d2', 'd7240000-0000-0000-0000-000000000005', 'd7240000-0000-0000-0000-000000000006', 'pgtap-dep ac', 'accepted', '2026-11-26 08:00+00', null);

-- ---------------------------------------------------------------------------
-- 1. Settings and the helpers
-- ---------------------------------------------------------------------------
select is(
  (select array[departments_overdue_days('{}'), departments_overdue_days('{"departments": {"overdue_days": 5}}'),
                departments_overdue_days('{"departments": {"overdue_days": 0}}'), departments_overdue_days('{"departments": {"overdue_days": 15}}'),
                departments_overdue_days('{"departments": {"overdue_days": "3"}}'), departments_overdue_days('{"departments": {"overdue_days": 1.5}}'),
                departments_overdue_days('{"departments": "nope"}')]),
  array[2, 5, 0, 2, 2, 2, 2],
  'overdue_days: 2 by default, 0..14 kept, anything else reads as 2 (lib/settings.ts says the same)'
);
select is(
  departments_stale_before('{}', '2026-12-02 06:00+00'), '2026-11-30'::date,
  'two working days back from Wednesday: a deadline before Monday is late past the threshold'
);
select is(
  departments_stale_before('{}', '2026-11-30 06:00+00'), '2026-11-26'::date,
  'on Monday the weekend does not count: Friday and Thursday are the two days'
);
select is(
  departments_stale_before('{"daily_report": {"holidays": ["2026-11-30"]}}', '2026-12-02 06:00+00'), '2026-11-27'::date,
  'a holiday of the daily report''s calendar is no working day either'
);
select is(
  departments_stale_before('{"daily_report": {"enabled": false, "workdays": [1, 2, 3, 4, 5, 6]}}', '2026-11-30 06:00+00'), '2026-11-27'::date,
  'the report''s own weekdays count (a working Saturday), whether the reports are on or off'
);
select ok(
  departments_stale_before('{"departments": {"overdue_days": 0}}', '2026-12-02 06:00+00') is null
  and departments_stale_before('{"daily_report": {"workdays": []}}', '2026-12-02 06:00+00') is null,
  'threshold 0, or a calendar without working days: nothing is ever late past it'
);

-- ---------------------------------------------------------------------------
-- 2. departments_overview: the numbers
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000001","role":"authenticated"}';

select is(
  (select open || '/' || in_work || '/' || waiting || '/' || overdue || '/' || stale
     from departments_overview('2026-12-02 06:00+00') where department_id = 'd7240000-0000-0000-0000-0000000000d1'),
  '8/3/3/3/1',
  '«Продажи»: 8 open, 3 in work, 3 waiting for the head, 3 overdue, 1 late two working days and more'
);
select is(
  (select open || '/' || in_work || '/' || waiting || '/' || overdue || '/' || stale
     from departments_overview('2026-12-02 06:00+00') where department_id = 'd7240000-0000-0000-0000-0000000000d2'),
  '1/1/0/1/1',
  '«Север» counts its own tasks, not its parent''s'
);
select is(
  (select open || '/' || in_work || '/' || waiting || '/' || overdue || '/' || stale
     from departments_overview('2026-12-02 06:00+00') where department_id = 'd7240000-0000-0000-0000-0000000000d4'),
  '0/0/0/0/0',
  'a department without tasks comes with zeros'
);
select is(
  (select overdue || '/' || stale from departments_overview('2026-11-30 06:00+00')
    where department_id = 'd7240000-0000-0000-0000-0000000000d1'),
  '1/0',
  'on Monday Friday''s task is late but not past two working days: the weekend is not counted'
);

reset role;
set local request.jwt.claims = '{}';
update companies set settings = settings || '{"departments": {"overdue_days": 0}}'::jsonb
 where id = 'd7240000-0000-0000-0000-0000000000ca';
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select sum(stale)::int from departments_overview('2026-12-02 06:00+00')),
  0,
  'threshold 0: nothing is counted late past it'
);

reset role;
set local request.jwt.claims = '{}';
update companies set settings = settings || '{"departments": {"overdue_days": 1}}'::jsonb
 where id = 'd7240000-0000-0000-0000-0000000000ca';
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select stale from departments_overview('2026-12-02 06:00+00') where department_id = 'd7240000-0000-0000-0000-0000000000d1'),
  2,
  'threshold 1: Monday''s task joins Friday''s, today''s does not'
);

reset role;
set local request.jwt.claims = '{}';
update companies set settings = settings || '{"departments": {"overdue_days": 2}, "daily_report": {"holidays": ["2026-11-30"]}}'::jsonb
 where id = 'd7240000-0000-0000-0000-0000000000ca';
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select string_agg(stale::text, ',' order by department_id) from departments_overview('2026-12-02 06:00+00')
    where department_id in ('d7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-0000000000d2')),
  '0,1',
  'a holiday on Monday: Friday''s task is one working day late, Thursday''s still two'
);

reset role;
set local request.jwt.claims = '{}';
update companies set settings = settings - 'daily_report' where id = 'd7240000-0000-0000-0000-0000000000ca';

-- ---------------------------------------------------------------------------
-- 3. departments_overview: who sees which departments
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select string_agg(right(department_id::text, 2), ',' order by department_id) from departments_overview('2026-12-02 06:00+00')),
  'd1,d2,d3,d4',
  'the director sees every department of his company and none of another'
);
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000002","role":"authenticated"}';
select is(
  (select string_agg(right(department_id::text, 2), ',' order by department_id) from departments_overview('2026-12-02 06:00+00')),
  'd1,d2,d3,d4',
  'the secretary too'
);
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000003","role":"authenticated"}';
select is(
  (select string_agg(right(department_id::text, 2), ',' order by department_id) from departments_overview('2026-12-02 06:00+00')),
  'd1,d2',
  'the head of «Продажи» — his department and «Север» under it'
);
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000005","role":"authenticated"}';
select is(
  (select string_agg(right(department_id::text, 2), ',' order by department_id) from departments_overview('2026-12-02 06:00+00')),
  'd2',
  'the head of «Север» — his own only, not the department above'
);
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(
  (select count(*)::int from departments_overview('2026-12-02 06:00+00')),
  0,
  'an employee sees nothing'
);
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-00000000000c","role":"authenticated"}';
select is(
  (select count(*)::int from departments_overview('2026-12-02 06:00+00')),
  0,
  'a manager who runs no department sees nothing'
);
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000011","role":"authenticated"}';
select is(
  (select string_agg(right(department_id::text, 2), ',' order by department_id) from departments_overview('2026-12-02 06:00+00')),
  'db',
  'the director of company B sees B''s department, none of A''s'
);
reset role;
set local request.jwt.claims = '{}';

select ok(
  has_function_privilege('authenticated', 'departments_overview(timestamptz)', 'execute')
  and not has_function_privilege('anon', 'departments_overview(timestamptz)', 'execute'),
  'departments_overview is for signed-in people only'
);
select ok(
  not has_function_privilege('authenticated', 'departments_stale_line(uuid, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'departments_stale_before(jsonb, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'departments_overdue_days(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'task_signal_prefs(uuid, text)', 'execute'),
  'the helpers are internal'
);

-- ---------------------------------------------------------------------------
-- 4. The director's digests: one line about the departments
-- ---------------------------------------------------------------------------
select is(
  departments_stale_line('d7240000-0000-0000-0000-0000000000ca', '2026-12-02 06:00+00'),
  'В отделах: 2 просрочены больше 2 дней',
  'the line counts the late tasks of every department of the company'
);
update companies set settings = settings || '{"departments": {"overdue_days": 1}}'::jsonb
 where id = 'd7240000-0000-0000-0000-0000000000ca';
select is(
  departments_stale_line('d7240000-0000-0000-0000-0000000000ca', '2026-12-02 06:00+00'),
  'В отделах: 3 просрочены больше 1 дня',
  'its words follow the numbers'
);
update companies set settings = settings || '{"departments": {"overdue_days": 2}}'::jsonb
 where id = 'd7240000-0000-0000-0000-0000000000ca';
select is(
  departments_stale_line('d7240000-0000-0000-0000-0000000000cb', '2026-12-02 06:00+00'),
  null,
  'nothing late — no line'
);

insert into notification_prefs (user_id, company_id, prefs)
values ('d7240000-0000-0000-0000-000000000001', 'd7240000-0000-0000-0000-0000000000ca', '{"day_summary_at": "10:00"}');
select director_day_summaries_due('2026-12-02 06:00+00');
select is(
  (select meta ->> 'body' from notification_deliveries
    where user_id = 'd7240000-0000-0000-0000-000000000001' and event_kind = 'day_summary'),
  'Сегодня без задач в работе' || E'\n' || 'В отделах: 2 просрочены больше 2 дней',
  '«Итог дня»: the director''s own lane, then the departments'' one line'
);

delete from notification_deliveries
 where user_id = 'd7240000-0000-0000-0000-000000000001' and event_kind = 'day_summary';
update companies set settings = settings || '{"departments": {"overdue_days": 0}}'::jsonb
 where id = 'd7240000-0000-0000-0000-0000000000ca';
select director_day_summaries_due('2026-12-02 06:00+00');
select is(
  (select meta ->> 'body' from notification_deliveries
    where user_id = 'd7240000-0000-0000-0000-000000000001' and event_kind = 'day_summary'),
  'Сегодня без задач в работе',
  'with nothing counted late the summary is word for word as before'
);
update companies set settings = settings || '{"departments": {"overdue_days": 2}}'::jsonb
 where id = 'd7240000-0000-0000-0000-0000000000ca';

insert into notification_deliveries (company_id, user_id, event_kind, meta) values
  ('d7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-000000000001', 'pending_review', '{"title": "pgtap-dep на приёмку"}'),
  ('d7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-000000000001', 'declined', '{"title": "pgtap-dep отказ"}');
update notification_deliveries
   set status = 'queued', mode = 'digest', held = null, claimed_at = null, deliver_after = '2026-12-02 05:59+00'
 where user_id = 'd7240000-0000-0000-0000-000000000001' and meta ->> 'title' like 'pgtap-dep %';
select director_digests_due('2026-12-02 06:00+00');
select is(
  (select meta ->> 'body' from notification_deliveries
    where user_id = 'd7240000-0000-0000-0000-000000000001' and event_kind = 'digest'),
  '1 на приёмку · 1 отказ' || E'\n' || 'В отделах: 2 просрочены больше 2 дней',
  '«Сводка»: the held news, then the departments'' line'
);
select is(
  (select meta ->> 'departments_day' from notification_deliveries
    where user_id = 'd7240000-0000-0000-0000-000000000001' and event_kind = 'digest'),
  '2026-12-02',
  'the digest that said it keeps the Aqtobe day'
);

-- an hour later the same day: the held news again, the line not — once a day is enough
update notification_deliveries
   set status = 'queued', mode = 'digest', held = null, claimed_at = null, sent_at = null, digest_id = null,
       deliver_after = '2026-12-02 06:59+00'
 where user_id = 'd7240000-0000-0000-0000-000000000001' and meta ->> 'title' like 'pgtap-dep %';
select director_digests_due('2026-12-02 07:00+00');
select is(
  (select string_agg(coalesce(meta ->> 'departments_day', '-') || ':' || (meta ->> 'body'), ' | '
                     order by meta ->> 'departments_day' nulls last)
     from notification_deliveries
    where user_id = 'd7240000-0000-0000-0000-000000000001' and event_kind = 'digest'),
  '2026-12-02:1 на приёмку · 1 отказ' || E'\n' || 'В отделах: 2 просрочены больше 2 дней | -:1 на приёмку · 1 отказ',
  'a second digest of the same day has no such line'
);

-- «Итог дня» says it whatever the digests said
delete from notification_deliveries
 where user_id = 'd7240000-0000-0000-0000-000000000001' and event_kind = 'day_summary';
select director_day_summaries_due('2026-12-02 06:00+00');
select is(
  (select meta ->> 'body' from notification_deliveries
    where user_id = 'd7240000-0000-0000-0000-000000000001' and event_kind = 'day_summary'),
  'Сегодня без задач в работе' || E'\n' || 'В отделах: 2 просрочены больше 2 дней',
  '«Итог дня» carries the line even after a digest of the day did'
);

-- the next day the first digest says it again, with that day's numbers
update notification_deliveries
   set status = 'queued', mode = 'digest', held = null, claimed_at = null, sent_at = null, digest_id = null,
       deliver_after = '2026-12-03 05:59+00'
 where user_id = 'd7240000-0000-0000-0000-000000000001' and meta ->> 'title' like 'pgtap-dep %';
select director_digests_due('2026-12-03 06:00+00');
select is(
  (select meta ->> 'body' from notification_deliveries
    where user_id = 'd7240000-0000-0000-0000-000000000001' and event_kind = 'digest'
      and meta ->> 'departments_day' = '2026-12-03'),
  '1 на приёмку · 1 отказ' || E'\n' || 'В отделах: 3 просрочены больше 2 дней',
  'the next day''s first digest has the line again'
);

update notification_deliveries
   set status = 'queued', mode = 'digest', held = null, claimed_at = null, sent_at = null, digest_id = null,
       deliver_after = '2026-12-02 05:59+00'
 where user_id = 'd7240000-0000-0000-0000-000000000001' and meta ->> 'title' like 'pgtap-dep %';
delete from notification_deliveries
 where user_id = 'd7240000-0000-0000-0000-000000000001' and event_kind = 'digest';
update companies set settings = settings || '{"departments": {"overdue_days": 0}}'::jsonb
 where id = 'd7240000-0000-0000-0000-0000000000ca';
select director_digests_due('2026-12-02 06:00+00');
select is(
  (select meta ->> 'body' from notification_deliveries
    where user_id = 'd7240000-0000-0000-0000-000000000001' and event_kind = 'digest'),
  '1 на приёмку · 1 отказ',
  'and without anything late the digest has no such line'
);
update companies set settings = settings - 'departments' where id = 'd7240000-0000-0000-0000-0000000000ca';

-- ---------------------------------------------------------------------------
-- 5. confirm_voice_batch: a head gives tasks to the people of the branch
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000003","role":"authenticated"}';

select lives_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "pgtap-dep т1 т2", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep т1", "assignee_id": "d7240000-0000-0000-0000-000000000004", "priority": "normal"},
          {"kind": "delegation", "title": "pgtap-dep т2", "note": "через Асель", "assignee_id": "d7240000-0000-0000-0000-000000000006"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c001') $$,
  'a head confirms a batch of tasks for his people, the department below his included'
);
select is(
  (select (confirm_voice_batch('{"source": "typed", "transcript": "pgtap-dep т1 т2", "confirmed_entities": []}'::jsonb,
                               'd7240000-0000-0000-0000-00000000c001') ->> 'duplicate')::boolean),
  true,
  'the same key again is a duplicate'
);
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep чужому", "assignee_id": "d7240000-0000-0000-0000-000000000007"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c002') $$,
  'P0001', 'not_your_person', 'a person without a department is not his'
);
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep складу", "assignee_id": "d7240000-0000-0000-0000-000000000009"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c003') $$,
  'P0001', 'not_your_person', 'nor a person of another branch'
);
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep в B", "assignee_id": "d7240000-0000-0000-0000-000000000012"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c004') $$,
  'P0001', 'assignee_inactive', 'a person of another company is told apart from nobody'
);
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep т-смесь", "assignee_id": "d7240000-0000-0000-0000-000000000004"},
          {"kind": "announcement", "text": "pgtap-dep объявление"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c005') $$,
  'P0001', 'forbidden_kind', 'a task and an announcement: the batch is refused'
);
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "event", "title": "pgtap-dep встреча", "starts_at_iso": "2026-12-10T05:00:00Z"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c006') $$,
  'P0001', 'forbidden_kind', 'no meetings from a head'
);
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "points", "assignee_id": "d7240000-0000-0000-0000-000000000004", "amount": 5, "reason": "pgtap-dep"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c007') $$,
  'P0001', 'forbidden_kind', 'no points'
);
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [{"kind": "note", "text": "pgtap-dep мысль"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c008') $$,
  'P0001', 'forbidden_kind', 'no notes'
);
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "recurrence", "title": "pgtap-dep повтор", "assignee_id": "d7240000-0000-0000-0000-000000000004", "every": "week", "weekdays": [1]}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c009') $$,
  'P0001', 'forbidden_kind', 'no repeats'
);
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "reminder", "text": "pgtap-dep напомни", "remind_at_iso": "2026-12-10T05:00:00Z"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c00a') $$,
  'P0001', 'forbidden_kind', 'no reminders'
);

set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000005","role":"authenticated"}';
select lives_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep т3", "assignee_id": "d7240000-0000-0000-0000-000000000006"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c00b') $$,
  'the head of «Север» gives his own person a task'
);
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep наверх", "assignee_id": "d7240000-0000-0000-0000-000000000004"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c00c') $$,
  'P0001', 'not_your_person', 'but not a person of the department above him'
);

set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-00000000000c","role":"authenticated"}';
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep без отдела", "assignee_id": "d7240000-0000-0000-0000-000000000004"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c00d') $$,
  'P0001', 'no_department', 'a manager without a department gives nobody a task'
);

set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000004","role":"authenticated"}';
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep от сотрудника", "assignee_id": "d7240000-0000-0000-0000-000000000007"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c00e') $$,
  'P0001', 'forbidden', 'an employee confirms nothing'
);

set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep т-дир", "assignee_id": "d7240000-0000-0000-0000-000000000004"},
          {"kind": "announcement", "text": "pgtap-dep объявление директора"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c00f') $$,
  'the director''s batch is as before: any person, any kind'
);

-- the director's key is not the head's: no stored answer of his comes back, no batch is lost silently
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000003","role":"authenticated"}';
select throws_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep чужой ключ", "assignee_id": "d7240000-0000-0000-0000-000000000004"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c00f') $$,
  'P0001', 'forbidden', 'a key another person of the company used is refused, not answered with his batch'
);

-- the drafts and the parse rows a head's batch closes are his own
reset role;
set local request.jwt.claims = '{}';
insert into inbox_items (id, company_id, user_id, status, transcript, client_request_id) values
  ('d7240000-0000-0000-0000-0000000001b1', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-000000000001', 'parsed', 'pgtap-dep черновик директора', 'd7240000-0000-0000-0000-00000000c0b1'),
  ('d7240000-0000-0000-0000-0000000001b2', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-000000000003', 'parsed', 'pgtap-dep черновик Марата', 'd7240000-0000-0000-0000-00000000c011');
insert into ai_logs (company_id, user_id, kind, provider, model, status, client_request_id, transcript) values
  ('d7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-000000000001', 'parse', 'pgtap', 'pgtap', 'ok', 'd7240000-0000-0000-0000-00000000c010', 'pgtap-dep разбор директора');
set local role authenticated;
set local request.jwt.claims = '{"sub":"d7240000-0000-0000-0000-000000000003","role":"authenticated"}';
select lives_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "inbox_id": "d7240000-0000-0000-0000-0000000001b1", "was_edited": true, "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep т4", "assignee_id": "d7240000-0000-0000-0000-000000000004"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c010') $$,
  'a head''s batch naming the director''s draft and the key of the director''s parse is saved as his own'
);
select lives_ok(
  $$ select confirm_voice_batch(
       '{"source": "typed", "transcript": "x", "inbox_id": "d7240000-0000-0000-0000-0000000001b2", "confirmed_entities": [
          {"kind": "task", "title": "pgtap-dep т5", "assignee_id": "d7240000-0000-0000-0000-000000000004"}]}'::jsonb,
       'd7240000-0000-0000-0000-00000000c011') $$,
  'and a batch from his own draft'
);
reset role;
set local request.jwt.claims = '{}';
select is(
  (select string_agg(right(id::text, 2) || ':' || status::text, ',' order by id) from inbox_items
    where id in ('d7240000-0000-0000-0000-0000000001b1', 'd7240000-0000-0000-0000-0000000001b2')),
  'b1:parsed,b2:confirmed',
  'the director''s draft stays as it was; the head''s own is confirmed'
);
select ok(
  (select confirmed_entities is null and was_edited is null from ai_logs
    where company_id = 'd7240000-0000-0000-0000-0000000000ca' and client_request_id = 'd7240000-0000-0000-0000-00000000c010'),
  'the director''s parse row gets nothing of the head''s batch'
);

select is(
  (select string_agg(title || ':' || coalesce(right(department_id::text, 2), '-') || ':' || right(author_id::text, 2), ',' order by title collate "C")
     from tasks where company_id = 'd7240000-0000-0000-0000-0000000000ca'
      and title in ('pgtap-dep т1', 'pgtap-dep т2', 'pgtap-dep т3', 'pgtap-dep т-дир')),
  'pgtap-dep т-дир:-:01,pgtap-dep т1:d1:03,pgtap-dep т2:d1:03,pgtap-dep т3:d2:05',
  'a head''s task carries the department he runs, the director''s none'
);
select is(
  (select count(*)::int from tasks where company_id = 'd7240000-0000-0000-0000-0000000000ca'
      and title in ('pgtap-dep т-смесь', 'pgtap-dep чужому', 'pgtap-dep складу', 'pgtap-dep наверх', 'pgtap-dep без отдела',
                    'pgtap-dep от сотрудника', 'pgtap-dep чужой ключ')),
  0,
  'a refused batch made no task'
);
select is(
  (select count(*)::int from announcements where company_id = 'd7240000-0000-0000-0000-0000000000ca' and transcript = 'pgtap-dep объявление'),
  0,
  'nor the announcement it held'
);
select is(
  (select count(*)::int from ingest_batches where company_id = 'd7240000-0000-0000-0000-0000000000ca'
      and client_request_id in ('d7240000-0000-0000-0000-00000000c005', 'd7240000-0000-0000-0000-00000000c006',
                                'd7240000-0000-0000-0000-00000000c00d', 'd7240000-0000-0000-0000-00000000c00e')),
  0,
  'and left no key behind: the same key may come again'
);
select is(
  (select count(*)::int from events where company_id = 'd7240000-0000-0000-0000-0000000000ca')
  + (select count(*)::int from notes where company_id = 'd7240000-0000-0000-0000-0000000000ca')
  + (select count(*)::int from recurrence_rules where company_id = 'd7240000-0000-0000-0000-0000000000ca')
  + (select count(*)::int from point_transactions where company_id = 'd7240000-0000-0000-0000-0000000000ca'),
  0,
  'no meeting, note, repeat or points row came of a head''s batch'
);
select is(
  (select count(*)::int from announcements where company_id = 'd7240000-0000-0000-0000-0000000000ca' and transcript = 'pgtap-dep объявление директора'),
  1,
  'the director''s announcement is there'
);

-- ---------------------------------------------------------------------------
-- 6. «Задача не принята» and «Просрочено» go to whoever runs the task
-- ---------------------------------------------------------------------------
-- e1/e4 — «Продажи» (head Марат), e2/e5 — the director's, given to a person of «Продажи», e3/e6 —
-- «Склад», a department at the top that is about to lose its head: «Без руководителя», nobody above
insert into tasks (id, company_id, department_id, author_id, assignee_id, title, status, deadline) values
  ('d7240000-0000-0000-0000-0000000000e1', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep e1', 'sent', null),
  ('d7240000-0000-0000-0000-0000000000e2', 'd7240000-0000-0000-0000-0000000000ca', null, 'd7240000-0000-0000-0000-000000000001', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep e2', 'sent', null),
  ('d7240000-0000-0000-0000-0000000000e3', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d3', 'd7240000-0000-0000-0000-000000000008', 'd7240000-0000-0000-0000-000000000009', 'pgtap-dep e3', 'sent', null),
  ('d7240000-0000-0000-0000-0000000000e4', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep e4', 'accepted', now() - interval '1 hour'),
  ('d7240000-0000-0000-0000-0000000000e5', 'd7240000-0000-0000-0000-0000000000ca', null, 'd7240000-0000-0000-0000-000000000001', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep e5', 'accepted', now() - interval '1 hour'),
  ('d7240000-0000-0000-0000-0000000000e6', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d3', 'd7240000-0000-0000-0000-000000000008', 'd7240000-0000-0000-0000-000000000009', 'pgtap-dep e6', 'accepted', now() - interval '1 hour');
update notification_deliveries
   set status = 'sent', sent_at = now() - interval '40 minutes'
 where task_id in ('d7240000-0000-0000-0000-0000000000e1', 'd7240000-0000-0000-0000-0000000000e2', 'd7240000-0000-0000-0000-0000000000e3')
   and event_kind = 'task_sent';
update departments set head_id = null where id = 'd7240000-0000-0000-0000-0000000000d3';

select unseen_task_alerts_due(now());
select overdue_alerts_due(now());

select is(
  (select string_agg(right(user_id::text, 2), ',') from notification_deliveries
    where task_id = 'd7240000-0000-0000-0000-0000000000e1' and event_kind = 'task_unseen'),
  '03',
  '«Задача не принята» of a department task goes to its head, not to the director'
);
select is(
  (select meta ->> 'title' from notification_deliveries
    where task_id = 'd7240000-0000-0000-0000-0000000000e1' and event_kind = 'task_unseen'),
  'Задача не принята · Ерлан',
  'in the same words the director hears'
);
select is(
  (select string_agg(right(user_id::text, 2), ',') from notification_deliveries
    where task_id = 'd7240000-0000-0000-0000-0000000000e2' and event_kind = 'task_unseen'),
  '01',
  'the director''s task given to a person of a department is the director''s news'
);
select is(
  (select string_agg(right(user_id::text, 2), ',') from notification_deliveries
    where task_id = 'd7240000-0000-0000-0000-0000000000e3' and event_kind = 'task_unseen'),
  '01',
  'a department without a head and nobody above: the director hears it, he alone can take its work'
);
select is(
  (select string_agg(right(user_id::text, 2), ',') from notification_deliveries
    where task_id = 'd7240000-0000-0000-0000-0000000000e4' and event_kind = 'task_overdue'),
  '03',
  '«Просрочено» of a department task goes to its head, not to the director'
);
select is(
  (select string_agg(right(user_id::text, 2), ',') from notification_deliveries
    where task_id = 'd7240000-0000-0000-0000-0000000000e5' and event_kind = 'task_overdue'),
  '01',
  'the director''s late task is the director''s'
);
select is(
  (select string_agg(right(user_id::text, 2), ',') from notification_deliveries
    where task_id = 'd7240000-0000-0000-0000-0000000000e6' and event_kind = 'task_overdue'),
  '01',
  'and «Просрочено» too'
);
select is(
  (select mode from notification_deliveries
    where task_id = 'd7240000-0000-0000-0000-0000000000e4' and event_kind = 'task_overdue'),
  'now',
  'a head''s «Просрочено» goes at once inside the window: he has no digest'
);
select is(
  (select mode || '/' || category from notification_deliveries
    where task_id = 'd7240000-0000-0000-0000-0000000000e5' and event_kind = 'task_overdue'),
  'digest/overdue',
  'the director''s keeps his rules (late news by digest by default)'
);

-- the alerts are said once: a second tick adds nothing
select unseen_task_alerts_due(now());
select overdue_alerts_due(now());
select is(
  (select count(*)::int from notification_deliveries
    where task_id in ('d7240000-0000-0000-0000-0000000000e1', 'd7240000-0000-0000-0000-0000000000e2',
                      'd7240000-0000-0000-0000-0000000000e4', 'd7240000-0000-0000-0000-0000000000e5')
      and event_kind in ('task_unseen', 'task_overdue')),
  4,
  'once per sending and once per deadline, as before'
);

-- a head is not woken at night: his «Просрочено» waits for the company window
update companies
   set settings = settings || jsonb_build_object('delivery_window', jsonb_build_object(
         'from', to_char((now() at time zone 'Asia/Aqtobe') + interval '1 hour', 'HH24:MI'),
         'to',   to_char((now() at time zone 'Asia/Aqtobe') + interval '2 hours', 'HH24:MI')))
 where id = 'd7240000-0000-0000-0000-0000000000ca';
insert into tasks (id, company_id, department_id, author_id, assignee_id, title, status, deadline) values
  ('d7240000-0000-0000-0000-0000000000e7', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep e7', 'accepted', now() - interval '2 hours');
insert into tasks (id, company_id, department_id, author_id, assignee_id, title, status) values
  ('d7240000-0000-0000-0000-0000000000e8', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d1', 'd7240000-0000-0000-0000-000000000003', 'd7240000-0000-0000-0000-000000000004', 'pgtap-dep e8', 'sent');
update notification_deliveries
   set status = 'sent', sent_at = now() - interval '40 minutes', deliver_after = now() - interval '40 minutes'
 where task_id = 'd7240000-0000-0000-0000-0000000000e8' and event_kind = 'task_sent';
select overdue_alerts_due(now());
select unseen_task_alerts_due(now());
select ok(
  (select deliver_after > now() from notification_deliveries
    where task_id = 'd7240000-0000-0000-0000-0000000000e7' and event_kind = 'task_overdue'),
  'outside the window a head''s «Просрочено» waits for its start'
);
select is(
  (select count(*)::int from notification_deliveries
    where task_id = 'd7240000-0000-0000-0000-0000000000e8' and event_kind = 'task_unseen'),
  0,
  'and «не принята» is not said to him outside working hours (as for the director)'
);
update companies set settings = settings || '{"delivery_window": {"from": "00:00", "to": "23:59"}}'::jsonb
 where id = 'd7240000-0000-0000-0000-0000000000ca';

-- «Север» loses its head: the nearest head up the tree, Марат of «Продажи», hears its news
insert into tasks (id, company_id, department_id, author_id, assignee_id, title, status, deadline) values
  ('d7240000-0000-0000-0000-0000000000e9', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d2', 'd7240000-0000-0000-0000-000000000005', 'd7240000-0000-0000-0000-000000000006', 'pgtap-dep e9', 'sent', null),
  ('d7240000-0000-0000-0000-0000000000ea', 'd7240000-0000-0000-0000-0000000000ca', 'd7240000-0000-0000-0000-0000000000d2', 'd7240000-0000-0000-0000-000000000005', 'd7240000-0000-0000-0000-000000000006', 'pgtap-dep ea', 'accepted', now() - interval '1 hour');
update notification_deliveries
   set status = 'sent', sent_at = now() - interval '40 minutes', deliver_after = now() - interval '40 minutes'
 where task_id = 'd7240000-0000-0000-0000-0000000000e9' and event_kind = 'task_sent';
update departments set head_id = null where id = 'd7240000-0000-0000-0000-0000000000d2';
select unseen_task_alerts_due(now());
select overdue_alerts_due(now());
select is(
  (select string_agg(right(task_id::text, 2) || ':' || right(user_id::text, 2), ',' order by task_id) from notification_deliveries
    where task_id in ('d7240000-0000-0000-0000-0000000000e9', 'd7240000-0000-0000-0000-0000000000ea')
      and event_kind in ('task_unseen', 'task_overdue')),
  'e9:03,ea:03',
  'a department without a head: the nearest head above hears its news'
);

-- Марат is switched off: «Продажи» has no head either, and the director hears both departments
update profiles set is_active = false where id = 'd7240000-0000-0000-0000-000000000003';
delete from notification_deliveries
 where task_id in ('d7240000-0000-0000-0000-0000000000e1', 'd7240000-0000-0000-0000-0000000000e4',
                   'd7240000-0000-0000-0000-0000000000e9', 'd7240000-0000-0000-0000-0000000000ea')
   and event_kind in ('task_unseen', 'task_overdue');
select unseen_task_alerts_due(now());
select overdue_alerts_due(now());
select is(
  (select string_agg(right(task_id::text, 2) || ':' || right(user_id::text, 2), ',' order by task_id) from notification_deliveries
    where task_id in ('d7240000-0000-0000-0000-0000000000e1', 'd7240000-0000-0000-0000-0000000000e4',
                      'd7240000-0000-0000-0000-0000000000e9', 'd7240000-0000-0000-0000-0000000000ea')
      and event_kind in ('task_unseen', 'task_overdue')),
  'e1:01,e4:01,e9:01,ea:01',
  'nobody working up the whole branch: the director; the head switched off hears nothing'
);

-- the director is switched off too: nobody left to tell, never somebody who does not work here
update profiles set is_active = false where id = 'd7240000-0000-0000-0000-000000000001';
delete from notification_deliveries
 where task_id in ('d7240000-0000-0000-0000-0000000000e1', 'd7240000-0000-0000-0000-0000000000e2',
                   'd7240000-0000-0000-0000-0000000000e4', 'd7240000-0000-0000-0000-0000000000e5',
                   'd7240000-0000-0000-0000-0000000000e9', 'd7240000-0000-0000-0000-0000000000ea')
   and event_kind in ('task_unseen', 'task_overdue');
select unseen_task_alerts_due(now());
select overdue_alerts_due(now());
select is(
  (select count(*)::int from notification_deliveries
    where task_id in ('d7240000-0000-0000-0000-0000000000e1', 'd7240000-0000-0000-0000-0000000000e2',
                      'd7240000-0000-0000-0000-0000000000e4', 'd7240000-0000-0000-0000-0000000000e5',
                      'd7240000-0000-0000-0000-0000000000e9', 'd7240000-0000-0000-0000-0000000000ea')
      and event_kind in ('task_unseen', 'task_overdue')),
  0,
  'with nobody working above, nobody is told'
);

-- ---------------------------------------------------------------------------
-- 7. The old director's paths are untouched
-- ---------------------------------------------------------------------------
select ok(
  has_function_privilege('authenticated', 'confirm_voice_batch(jsonb, uuid, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'unseen_task_alerts_due(timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'overdue_alerts_due(timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'director_digests_due(timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'director_day_summaries_due(timestamptz)', 'execute'),
  'the grants stay: the batch for people, the ticks for the sweep'
);

select * from finish();
rollback;
