-- The daily report gathers data for a later analysis (20261210120000_report_data.sql, D-270):
--   1. daily_reports.in_work — the tasks in the person's hands (accepted, in_progress, rework, no
--      echo of an open subtask, own company only, deadline first — none last —, created_at, id; fifty
--      at most): a snapshot on every hand-in, live in my_daily_report today, `[]` another day;
--   2. day_load — the person's grade of the day: null keeps, '' takes off, one of four sets it,
--      anything else is bad_day_load; a grade alone keeps «Просмотрено» / «Проверено», new words take
--      them off; a call without it (an older build, four arguments) works as before; a replay of the
--      same key gets the stored report, whatever grade it carries; a grade opens no door
--      (not_team_member, bad_times, daily_report_disabled stand); no client writes a row by hand;
--   3. position, department_id, department_name — written at insert from the profile, whatever the
--      insert carried (a hand-in, a «missed» row, as postgres and as service_role), only of the row's
--      own company; an edit of the day after a move keeps them; a department removed nulls the id,
--      keeps the name and moves no updated_at; the director and the head read them in «Подряд»;
--   4. availability_log — a row a change of availability (who changed it), none without a change; the
--      last row of every person on the base is their value; nobody of any company reads or writes it,
--      its counter neither, no socket carries it; the service reads and writes it;
--   5. the push «Сдайте отчёт за день» without «одной строкой»; the reports stay closed to the head of
--      another branch and to another company.
-- Own fixtures: company A — director a1, employees a2 (Кладовщик, «Склад»), a3 (no department), a4
-- (Монтажник, «Склад»), a5 (Водитель, «Монтаж»), a6 (55 tasks for the limit), heads a7 («Склад») and
-- a8 («Монтаж»); company B — director b1, employee b2. Every count is of this file's rows.
begin;
select plan(73);

set local request.jwt.claims = '{}';

create temp table d093 as
select (now() at time zone 'Asia/Aqtobe')::date as today;
grant select on d093 to public;

create temp table rj093 (k text primary key, v jsonb);
grant all on rj093 to public;

-- the titles of a list of tasks, in its order, without the file's prefix
create function pg_temp.t093(p jsonb) returns text
language sql immutable as $$
  select coalesce(string_agg(replace(x.e ->> 'title', 'pgtap-093 ', ''), ',' order by x.n), '')
    from jsonb_array_elements(coalesce(p, '[]'::jsonb)) with ordinality x(e, n)
$$;
-- a write as the current role: how many rows it took, or `denied`
create function pg_temp.try093(p_sql text) returns text
language plpgsql as $$
declare
  v_rows bigint;
begin
  execute p_sql;
  get diagnostics v_rows = row_count;
  return v_rows::text;
exception when insufficient_privilege then
  return 'denied';
end $$;
grant execute on all functions in schema pg_temp to public;

-- ---------------------------------------------------------------------------
-- 4. The history starts with the migration (before any fixture of this file): the last row of every
--    person is the value they have — a seed row, or a later change
-- ---------------------------------------------------------------------------
select ok(
  not exists (select 1 from profiles p
               where p.availability is distinct from (select l.availability from availability_log l
                                                       where l.user_id = p.id
                                                       order by l.id desc limit 1)),
  'every person on the base: the last row of availability_log is the value they have'
);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings)
select x.id, x.name,
       jsonb_build_object(
         'delivery_window', jsonb_build_object('from', '00:00', 'to', '23:59'),
         'daily_report', jsonb_build_object('enabled', true, 'workdays', jsonb_build_array(1, 2, 3, 4, 5, 6, 7),
                                            'remind_at', '18:00',
                                            'started_on', to_char(today - 10, 'YYYY-MM-DD'),
                                            'checked_on', to_char(today - 2, 'YYYY-MM-DD')))
  from d093,
       (values ('09300000-0000-0000-0000-00000000000a'::uuid, 'pgtap-093 A'),
               ('09300000-0000-0000-0000-00000000000b'::uuid, 'pgtap-093 B')) x(id, name);

create temp table p093 (id uuid primary key, company_id uuid, full_name text, role user_role, pos text);
insert into p093 values
  ('09300000-0000-0000-0000-0000000000a1', '09300000-0000-0000-0000-00000000000a', 'Директор pgtap-093', 'director', 'Директор'),
  ('09300000-0000-0000-0000-0000000000a2', '09300000-0000-0000-0000-00000000000a', 'Асель pgtap-093', 'employee', 'Кладовщик'),
  ('09300000-0000-0000-0000-0000000000a3', '09300000-0000-0000-0000-00000000000a', 'Арман pgtap-093', 'employee', null),
  ('09300000-0000-0000-0000-0000000000a4', '09300000-0000-0000-0000-00000000000a', 'Алия pgtap-093', 'employee', 'Монтажник'),
  ('09300000-0000-0000-0000-0000000000a5', '09300000-0000-0000-0000-00000000000a', 'Азамат pgtap-093', 'employee', 'Водитель'),
  ('09300000-0000-0000-0000-0000000000a6', '09300000-0000-0000-0000-00000000000a', 'Айжан pgtap-093', 'employee', null),
  ('09300000-0000-0000-0000-0000000000a7', '09300000-0000-0000-0000-00000000000a', 'Марат pgtap-093', 'manager', 'Завсклад'),
  ('09300000-0000-0000-0000-0000000000a8', '09300000-0000-0000-0000-00000000000a', 'Ерлан pgtap-093', 'manager', 'Прораб'),
  ('09300000-0000-0000-0000-0000000000b1', '09300000-0000-0000-0000-00000000000b', 'Директор B pgtap-093', 'director', null),
  ('09300000-0000-0000-0000-0000000000b2', '09300000-0000-0000-0000-00000000000b', 'Бекзат pgtap-093', 'employee', null);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', p.id, 'authenticated', 'authenticated',
       'pgtap-093-' || right(p.id::text, 2) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from p093 p;

-- everybody signed in long ago: the report is due from the day they came (D-266)
insert into profiles (id, company_id, full_name, role, "position", is_active, availability, created_at, first_seen_at)
select p.id, p.company_id, p.full_name, p.role, p.pos, true, 'active', now() - interval '60 days', timestamptz '2000-01-01'
  from p093 p;

insert into departments (id, company_id, name, head_id) values
  ('09300000-0000-0000-0000-0000000000ad', '09300000-0000-0000-0000-00000000000a', 'Склад pgtap-093', '09300000-0000-0000-0000-0000000000a7'),
  ('09300000-0000-0000-0000-0000000000ae', '09300000-0000-0000-0000-00000000000a', 'Монтаж pgtap-093', '09300000-0000-0000-0000-0000000000a8');
update profiles set department_id = '09300000-0000-0000-0000-0000000000ad'
 where id in ('09300000-0000-0000-0000-0000000000a2', '09300000-0000-0000-0000-0000000000a4', '09300000-0000-0000-0000-0000000000a7');
update profiles set department_id = '09300000-0000-0000-0000-0000000000ae'
 where id in ('09300000-0000-0000-0000-0000000000a5', '09300000-0000-0000-0000-0000000000a8');

-- a2's work: T03 due tomorrow, T04 and T01 the day after (T04 given earlier), T02 without a term; not
-- in hand: T05 sent, T06 handed in today, T09 scheduled; T07 is an echo — its subtask T08 is in a3's
-- hands; T11 is a stray row of company B with a2 on it
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline, created_at, completed_at, scheduled_send_at)
select x.id, x.company, '09300000-0000-0000-0000-0000000000a1', x.who, 'pgtap-093 ' || x.title, x.status::task_status,
       case when x.due is null then null else (today + x.due) at time zone 'Asia/Aqtobe' end,
       now() - x.age,
       case when x.status = 'pending_review' then now() end,
       case when x.status = 'scheduled' then now() + interval '1 day' end
  from d093,
       (values
         ('09300000-0000-0000-0000-000000000101'::uuid, '09300000-0000-0000-0000-00000000000a'::uuid, '09300000-0000-0000-0000-0000000000a2'::uuid, 'T01', 'accepted', interval '2 days 18 hours', interval '5 hours'),
         ('09300000-0000-0000-0000-000000000102', '09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2', 'T02', 'rework', null, interval '6 hours'),
         ('09300000-0000-0000-0000-000000000103', '09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2', 'T03', 'in_progress', interval '1 day 12 hours', interval '4 hours'),
         ('09300000-0000-0000-0000-000000000104', '09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2', 'T04', 'accepted', interval '2 days 18 hours', interval '7 hours'),
         ('09300000-0000-0000-0000-000000000105', '09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2', 'T05', 'sent', null, interval '3 hours'),
         ('09300000-0000-0000-0000-000000000106', '09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2', 'T06', 'pending_review', null, interval '3 hours'),
         ('09300000-0000-0000-0000-000000000107', '09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2', 'T07', 'accepted', interval '1 day', interval '8 hours'),
         ('09300000-0000-0000-0000-000000000109', '09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2', 'T09', 'scheduled', null, interval '2 hours'),
         ('09300000-0000-0000-0000-000000000111', '09300000-0000-0000-0000-00000000000b', '09300000-0000-0000-0000-0000000000a2', 'T11', 'accepted', interval '1 day', interval '9 hours')
       ) x(id, company, who, title, status, due, age);
insert into tasks (id, company_id, author_id, assignee_id, delegated_from, title, status, deadline, created_at)
values ('09300000-0000-0000-0000-000000000108', '09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2',
        '09300000-0000-0000-0000-0000000000a3', '09300000-0000-0000-0000-000000000107', 'pgtap-093 T08', 'accepted',
        now() + interval '1 day', now() - interval '1 hour');
-- a6: fifty-two tasks with a term, an hour apart, and three without
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline, created_at)
select ('09300000-0000-0000-0000-000000000' || (300 + i))::uuid, '09300000-0000-0000-0000-00000000000a',
       '09300000-0000-0000-0000-0000000000a1', '09300000-0000-0000-0000-0000000000a6',
       'pgtap-093 L' || lpad(i::text, 2, '0'), 'accepted',
       case when i <= 52 then now() + make_interval(hours => i) end,
       now() - make_interval(mins => 100 - i)
  from generate_series(1, 55) i;

-- ---------------------------------------------------------------------------
-- 1–3. The columns, the keys, the grants
-- ---------------------------------------------------------------------------
select is(
  (select string_agg(column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '-'), ', ' order by column_name)
     from information_schema.columns
    where table_schema = 'public' and table_name = 'daily_reports'
      and column_name in ('in_work', 'day_load', 'position', 'department_id', 'department_name')),
  'day_load:text:YES:-, department_id:uuid:YES:-, department_name:text:YES:-, in_work:jsonb:NO:''[]''::jsonb, position:text:YES:-',
  'daily_reports: in_work (an empty list unless said), day_load, position, department_id, department_name'
);
select is(
  (select string_agg(format('%s.%s>%s:%s', c.conrelid::regclass, a.attname, c.confrelid::regclass, c.confdeltype), ', '
                     order by a.attname)
     from pg_constraint c
     join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f'
      and (c.conrelid = 'public.availability_log'::regclass
           or (c.conrelid = 'public.daily_reports'::regclass and a.attname = 'department_id'))),
  'availability_log.company_id>companies:c, daily_reports.department_id>departments:n, availability_log.user_id>profiles:c',
  'the journal goes with its company and its person; a report outlives its department (set null)'
);
select ok(
  (select c.relrowsecurity
          and not exists (select 1 from pg_policy p where p.polrelid = c.oid)
          and not has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger')
          and not has_table_privilege('authenticated', c.oid, 'select, insert, update, delete, truncate, references, trigger')
     from pg_class c where c.oid = 'public.availability_log'::regclass),
  'availability_log: RLS on, no policy, no grant to anon or authenticated'
);
select ok(
  (select bool_and(not has_function_privilege('anon', f, 'execute')
                   and not has_function_privilege('authenticated', f, 'execute'))
     from unnest(array['daily_report_in_work(uuid, uuid)', 'daily_reports_snapshot()', 'profiles_availability_log()']) f)
  and has_function_privilege('service_role', 'daily_report_in_work(uuid, uuid)', 'execute'),
  'daily_report_in_work and the two trigger functions are no functions of the API (the work in hand is the service''s, as the day''s tasks)'
);
select ok(
  to_regprocedure('submit_daily_report(timestamptz, timestamptz, text, uuid, date)') is null
  and has_function_privilege('authenticated', 'submit_daily_report(timestamptz, timestamptz, text, uuid, date, text)', 'execute')
  and has_function_privilege('service_role', 'submit_daily_report(timestamptz, timestamptz, text, uuid, date, text)', 'execute')
  and not has_function_privilege('anon', 'submit_daily_report(timestamptz, timestamptz, text, uuid, date, text)', 'execute'),
  'submit_daily_report has one argument list, with p_day_load: a signed-in caller''s and the service''s'
);
select ok(
  (select bool_and(has_function_privilege('authenticated', f, 'execute') and not has_function_privilege('anon', f, 'execute'))
     from unnest(array['my_daily_report(date)', 'remind_daily_report(uuid[], uuid)']) f)
  and not has_function_privilege('authenticated', 'daily_report_reminders_due(timestamptz)', 'execute')
  and has_function_privilege('service_role', 'daily_report_reminders_due(timestamptz)', 'execute'),
  'the screen and «Напомнить» stay a signed-in caller''s, the sweep the service''s, as before'
);
select is(
  (select count(*)::int || ' ' || count(*) filter (where l.availability = 'active' and l.changed_by is null)::int
     from availability_log l where l.user_id in (select id from p093)),
  '10 10', 'a person added: one row with the value given, by nobody (the service)'
);

-- ---------------------------------------------------------------------------
-- 1. The work in hand
-- ---------------------------------------------------------------------------
select is(pg_temp.t093(daily_report_in_work('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2')),
          'T03,T04,T01,T02',
          'in hand: accepted, in_progress, rework — by the term, the same term by when given, no term last; '
          || 'not sent, scheduled, handed in, not the echo of an open subtask, not another company''s row');
select is(pg_temp.t093(daily_report_in_work('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a3')),
          'T08', 'the open subtask is in its person''s hands');
select is(
  (select string_agg(k, ',' order by k) || ' ' ||
          (daily_report_in_work('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2') -> 0 ->> 'status') || ' ' ||
          ((daily_report_in_work('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2') -> 0 ->> 'deadline')::timestamptz
             = (select deadline from tasks where id = '09300000-0000-0000-0000-000000000103'))::text
     from jsonb_object_keys(daily_report_in_work('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2') -> 0) k),
  'deadline,id,status,title in_progress true', 'an element: id, title, status, deadline'
);
select is(pg_temp.t093(daily_report_in_work('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a6')),
          (select string_agg('L' || lpad(i::text, 2, '0'), ',' order by i) from generate_series(1, 50) i),
          'fifty at most: the nearest terms first, the ones without a term fall out');
select is(pg_temp.t093(daily_report_in_work('09300000-0000-0000-0000-00000000000b', '09300000-0000-0000-0000-0000000000a6')),
          '', 'another company: nothing of this one');

-- ---------------------------------------------------------------------------
-- 2. The hand-in: the snapshot, the grade, the marks
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into rj093 values ('s1', submit_daily_report(p_summary => 'pgtap-093 склад', client_request_id => '09300000-0000-0000-0000-000000000c01'));
reset role;
set local request.jwt.claims = '{}';

select is(
  (select concat_ws(' | ', pg_temp.t093(v -> 'report' -> 'in_work'), pg_temp.t093(v -> 'report' -> 'tasks'),
                    (v -> 'report' ? 'day_load')::text, coalesce(v -> 'report' ->> 'day_load', 'null'))
     from rj093 where k = 's1'),
  'T03,T04,T01,T02 | T06 | true | null',
  'a hand-in without the grade (as before): the work in hand is in the report beside the day''s tasks, the grade empty'
);
select is(
  (select concat_ws(' | ', r."position", r.department_id::text, r.department_name)
     from daily_reports r, d093 where r.user_id = '09300000-0000-0000-0000-0000000000a2' and r.report_date = d093.today),
  'Кладовщик | 09300000-0000-0000-0000-0000000000ad | Склад pgtap-093',
  'the row keeps who she was on the day: position and department'
);
select throws_ok(
  $$ update daily_reports set day_load = 'busy' where user_id = '09300000-0000-0000-0000-0000000000a2' $$,
  '23514', null, 'the base takes no grade outside the four, the service neither'
);

-- the director looks and checks
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select check_daily_reports(array(select r.id from daily_reports r, d093
                                  where r.user_id = '09300000-0000-0000-0000-0000000000a2' and r.report_date = d093.today), true);

-- the grade alone, three ways: set, kept (not given), taken off ('')
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into rj093 values ('s2', submit_daily_report(p_summary => 'pgtap-093 склад', p_day_load => 'hard'));
insert into rj093 values ('s3', submit_daily_report(p_summary => 'pgtap-093 склад'));
insert into rj093 values ('s4', submit_daily_report(p_summary => 'pgtap-093 склад', p_day_load => 'rush'));
insert into rj093 values ('s5', submit_daily_report(p_summary => 'pgtap-093 склад', p_day_load => ''));
select throws_ok(
  $$ select submit_daily_report(p_summary => 'pgtap-093 склад', p_day_load => 'busy') $$,
  'P0001', 'bad_day_load', 'a grade outside the four: bad_day_load'
);
select throws_ok(
  $$ select submit_daily_report(p_summary => 'pgtap-093 склад', p_day_load => 'Hard') $$,
  'P0001', 'bad_day_load', 'the words exactly: «Hard» is no grade'
);
reset role;
set local request.jwt.claims = '{}';

select is(
  (select string_agg(k || '=' || coalesce(v -> 'report' ->> 'day_load', 'null'), ', ' order by k)
     from rj093 where k in ('s2', 's3', 's4', 's5')),
  's2=hard, s3=hard, s4=rush, s5=null',
  'the grade: a value sets it, a hand-in without it keeps it, another value replaces it, '''' takes it off'
);
select is(
  (select concat_ws(' ', ((v -> 'report' ->> 'seen_at') is not null)::text, ((v -> 'report' ->> 'checked_at') is not null)::text,
                    ((v -> 'report' ->> 'changed_after_check_at') is null)::text)
     from rj093 where k = 's5'),
  'true true true', 'the grade alone is no new report: «Просмотрено» and «Проверено» stay'
);

-- T03 handed in, then new words with a grade
update tasks set status = 'pending_review', completed_at = now() where id = '09300000-0000-0000-0000-000000000103';
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into rj093 values ('s6', submit_daily_report(p_summary => 'pgtap-093 склад и накладные', p_day_load => 'light'));
reset role;
set local request.jwt.claims = '{}';
select is(
  (select concat_ws(' | ', v -> 'report' ->> 'day_load', ((v -> 'report' ->> 'seen_at') is null)::text,
                    ((v -> 'report' ->> 'checked_at') is null)::text, ((v -> 'report' ->> 'changed_after_check_at') is not null)::text)
     from rj093 where k = 's6'),
  'light | true | true | true', 'new words take the marks off and say the check came off, as before; the grade is set with them'
);
select is(
  (select pg_temp.t093(v -> 'report' -> 'in_work') || ' | ' || pg_temp.t093(v -> 'report' -> 'tasks') from rj093 where k = 's6'),
  'T04,T01,T02 | T03,T06', 'the snapshot is taken again: what was handed in left the hands for the day''s tasks'
);

-- the screen: the live work in hand today, the stored snapshot in the report; none live another day
update tasks set status = 'revoked', closed_at = now() where id = '09300000-0000-0000-0000-000000000102';
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into rj093 values ('my today', my_daily_report());
insert into rj093 select 'my yesterday', my_daily_report(today - 1) from d093;
reset role;
set local request.jwt.claims = '{}';
select is(
  (select pg_temp.t093(v -> 'in_work') || ' | ' || pg_temp.t093(v -> 'report' -> 'in_work') || ' | ' || (v -> 'report' ->> 'day_load')
     from rj093 where k = 'my today'),
  'T04,T01 | T04,T01,T02 | light', 'my_daily_report today: the live work in hand, and the report with its snapshot and grade'
);
select is((select (v -> 'in_work')::text from rj093 where k = 'my yesterday'), '[]',
          'another day: no live work in hand');
select ok(
  (select bool_and(daily_report_json(r) ? 'in_work' and daily_report_json(r) ? 'day_load')
     from daily_reports r where r.user_id in (select id from p093)),
  'every report as the screens read it carries in_work and day_load'
);

-- a client writes no report row by hand — the employee, her head, the director: no forged work in
-- hand, grade, position or department, neither a new row nor over hers
create temp table w093 (who text primary key, ins text, upd text);
grant all on w093 to public;
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into w093 values ('a2',
  pg_temp.try093($$ insert into daily_reports (company_id, user_id, report_date, status, summary, submitted_at, in_work, day_load,
                                               "position", department_id, department_name)
                    values ('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2', current_date - 30,
                            'submitted', 'pgtap-093 подделка', now(), '[{"id": "x", "title": "подделка"}]', 'rush',
                            'Директор', '09300000-0000-0000-0000-0000000000ae', 'Подделка') $$),
  pg_temp.try093($$ update daily_reports set in_work = '[]', day_load = 'rush', "position" = 'Директор',
                                             department_id = null, department_name = 'Подделка'
                     where user_id = '09300000-0000-0000-0000-0000000000a2' $$));
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a7","role":"authenticated"}';
insert into w093 values ('a7',
  pg_temp.try093($$ insert into daily_reports (company_id, user_id, report_date, status, summary, submitted_at, in_work, day_load,
                                               "position", department_id, department_name)
                    values ('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2', current_date - 30,
                            'submitted', 'pgtap-093 подделка', now(), '[]', 'rush', 'Директор', null, 'Подделка') $$),
  pg_temp.try093($$ update daily_reports set in_work = '[]', day_load = 'rush', "position" = 'Директор',
                                             department_id = null, department_name = 'Подделка'
                     where user_id = '09300000-0000-0000-0000-0000000000a2' $$));
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into w093 values ('a1',
  pg_temp.try093($$ insert into daily_reports (company_id, user_id, report_date, status, summary, submitted_at, in_work, day_load,
                                               "position", department_id, department_name)
                    values ('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2', current_date - 30,
                            'submitted', 'pgtap-093 подделка', now(), '[]', 'rush', 'Директор', null, 'Подделка') $$),
  pg_temp.try093($$ update daily_reports set in_work = '[]', day_load = 'rush', "position" = 'Директор',
                                             department_id = null, department_name = 'Подделка'
                     where user_id = '09300000-0000-0000-0000-0000000000a2' $$));
reset role;
set local request.jwt.claims = '{}';
select ok(
  (select count(*) = 3 and bool_and(ins = 'denied' and upd in ('0', 'denied')) from w093),
  'the employee, the head and the director insert no report row and change none (no policy for a write)'
);
select is(
  (select concat_ws(' | ', pg_temp.t093(r.in_work), r.day_load, r."position", r.department_id::text, r.department_name,
                    (select count(*) from daily_reports x where x.user_id = r.user_id)::text)
     from daily_reports r, d093 d where r.user_id = '09300000-0000-0000-0000-0000000000a2' and r.report_date = d.today),
  'T04,T01,T02 | light | Кладовщик | 09300000-0000-0000-0000-0000000000ad | Склад pgtap-093 | 1',
  'her report is as she handed it in, and no other row of hers appeared'
);

-- yesterday's report from the offline queue: what is in the hands now; its replays (the same key)
-- get the stored report back — the grade they carry, a wrong one too, changes nothing and fails nothing
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a3","role":"authenticated"}';
insert into rj093 select 'a3 yesterday', submit_daily_report(p_summary => 'pgtap-093 вчера', p_day => today - 1, p_day_load => 'normal',
                                                             client_request_id => '09300000-0000-0000-0000-000000000c03') from d093;
insert into rj093 select 'a3 replay', submit_daily_report(p_summary => 'pgtap-093 другое', p_day => today - 1, p_day_load => 'rush',
                                                          client_request_id => '09300000-0000-0000-0000-000000000c03') from d093;
insert into rj093 select 'a3 replay bad', submit_daily_report(p_summary => 'pgtap-093 другое', p_day => today - 1, p_day_load => 'busy',
                                                              client_request_id => '09300000-0000-0000-0000-000000000c03') from d093;
reset role;
set local request.jwt.claims = '{}';
select is(
  (select string_agg(k || '=' || (v -> 'report' ->> 'summary') || '/' || (v -> 'report' ->> 'day_load'), ', ' order by k)
     from rj093 where k like 'a3 %'),
  'a3 replay=pgtap-093 вчера/normal, a3 replay bad=pgtap-093 вчера/normal, a3 yesterday=pgtap-093 вчера/normal',
  'a replay of the same key: the stored report, its grade as it was — a wrong grade in the replay is no error'
);
select is(
  (select string_agg(r.summary || ' | ' || r.day_load, '; ')
     from daily_reports r where r.user_id = '09300000-0000-0000-0000-0000000000a3'),
  'pgtap-093 вчера | normal', 'and the row is the first one, alone'
);

-- the grade opens no door: the checks before it stand
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ select submit_daily_report(p_summary => 'pgtap-093 директор', p_day_load => 'hard') $$,
  'P0001', 'not_team_member', 'the director, with a grade: not_team_member'
);
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ select submit_daily_report(p_summary => 'pgtap-093 позавчера', p_day => (select today - 2 from d093), p_day_load => 'hard') $$,
  'P0001', 'bad_times', 'a closed day, with a grade: bad_times'
);
reset role;
set local request.jwt.claims = '{}';
update companies set settings = jsonb_set(settings, '{daily_report,enabled}', 'false'::jsonb)
 where id = '09300000-0000-0000-0000-00000000000b';
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok(
  $$ select submit_daily_report(p_summary => 'pgtap-093 B', p_day_load => 'hard') $$,
  'P0001', 'daily_report_disabled', 'reports switched off, with a grade: daily_report_disabled'
);
reset role;
set local request.jwt.claims = '{}';
select is(
  (select concat_ws(' | ', (d.today - (v -> 'report' ->> 'report_date')::date)::text, pg_temp.t093(v -> 'report' -> 'in_work'),
                    v -> 'report' ->> 'day_load')
     from rj093, d093 d where k = 'a3 yesterday'),
  '1 | T08 | normal', 'yesterday''s report sent after midnight: its grade, and the work in hand now'
);
select is(
  (select coalesce(r."position", '-') || ' ' || coalesce(r.department_id::text, '-') || ' ' || coalesce(r.department_name, '-')
     from daily_reports r, d093 d where r.user_id = '09300000-0000-0000-0000-0000000000a3' and r.report_date = d.today - 1),
  '- - -', 'a person without a position and a department: nothing to keep'
);

-- ---------------------------------------------------------------------------
-- 4. Away and back
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
update profiles set availability = 'vacation' where id = '09300000-0000-0000-0000-0000000000a2';
update profiles set "position" = 'Старший кладовщик' where id = '09300000-0000-0000-0000-0000000000a2';
update profiles set availability = 'vacation', full_name = 'Асель К. pgtap-093' where id = '09300000-0000-0000-0000-0000000000a2';
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a7","role":"authenticated"}';
update profiles set availability = 'sick' where id = '09300000-0000-0000-0000-0000000000a4';
reset role;
set local request.jwt.claims = '{}';
update profiles set availability = 'active' where id in ('09300000-0000-0000-0000-0000000000a2', '09300000-0000-0000-0000-0000000000a4');

select is(
  (select string_agg(split_part(p.full_name, ' ', 1) || ':' || l.availability || ':' || coalesce(right(l.changed_by::text, 2), '-'), ', '
                     order by p.full_name, l.id)
     from availability_log l join profiles p on p.id = l.user_id
    where l.user_id in ('09300000-0000-0000-0000-0000000000a2', '09300000-0000-0000-0000-0000000000a4')),
  'Алия:active:-, Алия:sick:a7, Алия:active:-, Асель:active:-, Асель:vacation:a1, Асель:active:-',
  'a row a change, with who made it — the director, the head, the service (nobody); '
  || 'another field, or the same value written again, writes none'
);
select is(
  (select count(*)::int from availability_log l
    where l.user_id in (select id from p093) and l.since <> now()),
  0, 'since: the moment it was set'
);

-- ---------------------------------------------------------------------------
-- 5. Who reads the reports — as before
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select cmp_ok((select count(*)::int from daily_reports where user_id = '09300000-0000-0000-0000-0000000000a2'), '>', 0,
              'the head of her department reads her report');
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select is((select count(*)::int from daily_reports where user_id = '09300000-0000-0000-0000-0000000000a2'), 0,
          'the head of another branch does not');
select is(person_daily_reports('09300000-0000-0000-0000-0000000000a2', (select today - 7 from d093), (select today from d093))::text,
          '[]', 'nor through «Дневник»');
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select count(*)::int from daily_reports where company_id = '09300000-0000-0000-0000-00000000000a'), 0,
          'the director of another company reads no report of this one');
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select count(*)::int from daily_reports where user_id = '09300000-0000-0000-0000-0000000000a2'), 0,
          'a colleague does not');
-- «Подряд» of the director, of her head, of the head of another branch
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into rj093 values ('feed a1', team_daily_reports_feed());
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a7","role":"authenticated"}';
insert into rj093 values ('feed a7', team_daily_reports_feed());
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a8","role":"authenticated"}';
insert into rj093 values ('feed a8', team_daily_reports_feed());
reset role;
set local request.jwt.claims = '{}';
select is(
  (select string_agg(right(x.k, 2) || ':' || coalesce(
            (select pg_temp.t093(r -> 'in_work') || '/' || coalesce(r ->> 'day_load', 'null')
               from jsonb_array_elements(x.v -> 'days') d, jsonb_array_elements(d -> 'reports') r
              where r ->> 'user_id' = '09300000-0000-0000-0000-0000000000a2' and (d ->> 'date')::date = (select today from d093)),
            'none'), ', ' order by x.k)
     from rj093 x where x.k in ('feed a1', 'feed a7', 'feed a8')),
  'a1:T04,T01,T02/light, a7:T04,T01,T02/light, a8:none',
  'the director and her head read the work in hand and the grade in her report; the head of another branch has no such report'
);

-- ---------------------------------------------------------------------------
-- 3. Who the person was on the day
-- ---------------------------------------------------------------------------
-- a4 hands in the way of an older build (four arguments), is moved and renamed, the department
-- renamed, and edits the day
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok(
  $$ select submit_daily_report(null::timestamptz, null::timestamptz, 'pgtap-093 монтаж', '09300000-0000-0000-0000-000000000c04'::uuid) $$,
  'a hand-in of an older build — four arguments — goes as before'
);
reset role;
set local request.jwt.claims = '{}';
update profiles set "position" = 'Бригадир', department_id = '09300000-0000-0000-0000-0000000000ae'
 where id = '09300000-0000-0000-0000-0000000000a4';
update departments set name = 'Склад-2 pgtap-093' where id = '09300000-0000-0000-0000-0000000000ad';
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select submit_daily_report(p_summary => 'pgtap-093 монтаж и склад', p_day_load => 'normal');
reset role;
set local request.jwt.claims = '{}';
select is(
  (select concat_ws(' | ', r.summary, r.day_load, r."position", r.department_id::text, r.department_name)
     from daily_reports r, d093 d where r.user_id = '09300000-0000-0000-0000-0000000000a4' and r.report_date = d.today),
  'pgtap-093 монтаж и склад | normal | Монтажник | 09300000-0000-0000-0000-0000000000ad | Склад pgtap-093',
  'an edit after a move keeps who she was when the day''s report was written — the position, the department and its name then'
);

-- a «missed» row (the morning tick writes these with the service's rights): whatever it carries, the
-- profile's; updated_at a day back, to see it stays
insert into daily_reports (id, company_id, user_id, report_date, status, "position", department_id, department_name, updated_at)
select '09300000-0000-0000-0000-000000000d05', '09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a5',
       today - 1, 'missed', 'Подделка', '09300000-0000-0000-0000-0000000000ad', 'Подделка', now() - interval '1 day'
  from d093;
select is(
  (select concat_ws(' | ', r."position", r.department_id::text, r.department_name, (r.in_work)::text, coalesce(r.day_load, 'null'))
     from daily_reports r where r.id = '09300000-0000-0000-0000-000000000d05'),
  'Водитель | 09300000-0000-0000-0000-0000000000ae | Монтаж pgtap-093 | [] | null',
  'a «missed» row gets the profile''s position and department whatever the insert said; no work in hand, no grade'
);

-- the department of the day is removed: the id goes, the name stays, the report is not «изменён»
delete from departments where id = '09300000-0000-0000-0000-0000000000ae';
select is(
  (select concat_ws(' | ', coalesce(r.department_id::text, 'null'), r.department_name, r."position",
                    (r.updated_at = now() - interval '1 day')::text)
     from daily_reports r where r.id = '09300000-0000-0000-0000-000000000d05'),
  'null | Монтаж pgtap-093 | Водитель | true',
  'a department removed: the report keeps its name, and updated_at (the screens'' «правка») does not move'
);

-- the morning tick's way: a «missed» row written under service_role gets the profile's too
set local role service_role;
insert into daily_reports (company_id, user_id, report_date, status, "position", department_id, department_name)
select '09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a7', today - 1, 'missed',
       'Подделка', null, 'Подделка'
  from d093;
reset role;
select is(
  (select concat_ws(' | ', r."position", r.department_id::text, r.department_name)
     from daily_reports r, d093 d where r.user_id = '09300000-0000-0000-0000-0000000000a7' and r.report_date = d.today - 1),
  'Завсклад | 09300000-0000-0000-0000-0000000000ad | Склад-2 pgtap-093',
  'a «missed» row inserted as service_role: the position and the department of the moment it is written'
);

-- a service insert naming somebody of another company, and a card that points at a department of
-- another company: nothing of the other company lands in the row
update profiles set "position" = 'Кассир', department_id = '09300000-0000-0000-0000-0000000000ad'
 where id = '09300000-0000-0000-0000-0000000000b2';
insert into daily_reports (id, company_id, user_id, report_date, status)
select x.id, '09300000-0000-0000-0000-00000000000b', x.who, today - 5, 'missed'
  from d093,
       (values ('09300000-0000-0000-0000-000000000d0a'::uuid, '09300000-0000-0000-0000-0000000000a2'::uuid),
               ('09300000-0000-0000-0000-000000000d0b'::uuid, '09300000-0000-0000-0000-0000000000b2'::uuid)) x(id, who);
select is(
  (select string_agg(right(r.id::text, 2) || ':' || concat_ws('/', coalesce(r."position", '-'), coalesce(r.department_id::text, '-'),
                                                             coalesce(r.department_name, '-')), ', ' order by r.id)
     from daily_reports r where r.id in ('09300000-0000-0000-0000-000000000d0a', '09300000-0000-0000-0000-000000000d0b')),
  '0a:-/-/-, 0b:Кассир/-/-',
  'a person of another company: no position, no department; a department of another company on the card: none in the row'
);
delete from daily_reports where id in ('09300000-0000-0000-0000-000000000d0a', '09300000-0000-0000-0000-000000000d0b');

-- ---------------------------------------------------------------------------
-- 4, principle 6. Nobody of any company reads or writes the journal, nor calls the work in hand
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ select count(*) from availability_log $$, '42501', null, 'an employee does not read the journal');
select throws_ok(
  $$ insert into availability_log (company_id, user_id, availability) values
       ('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2', 'vacation') $$,
  '42501', null, 'nor writes it');
select throws_ok(
  $$ select daily_report_in_work('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2') $$,
  '42501', null, 'nor calls the work in hand');
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select throws_ok($$ select count(*) from availability_log $$, '42501', null, 'the head does not read it');
select throws_ok($$ update availability_log set availability = 'sick' $$, '42501', null, 'nor changes it');
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ select count(*) from availability_log $$, '42501', null, 'the director does not read it');
select throws_ok(
  $$ insert into availability_log (company_id, user_id, availability) values
       ('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a5', 'sick') $$,
  '42501', null, 'nor writes it');
select throws_ok($$ update availability_log set changed_by = null $$, '42501', null, 'nor changes it');
select throws_ok($$ delete from availability_log $$, '42501', null, 'nor deletes it');
select throws_ok(
  $$ select daily_report_in_work('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a6') $$,
  '42501', null, 'nor calls the work in hand of his person');
set local request.jwt.claims = '{"sub":"09300000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$ select count(*) from availability_log where company_id = '09300000-0000-0000-0000-00000000000a' $$,
                 '42501', null, 'the director of another company reads nothing of it');
select throws_ok($$ delete from availability_log where company_id = '09300000-0000-0000-0000-00000000000a' $$,
                 '42501', null, 'nor deletes it');
select throws_ok(
  $$ select daily_report_in_work('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2') $$,
  '42501', null, 'nor calls the work in hand of somebody of this one');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ select count(*) from availability_log $$, '42501', null, 'a visitor without a session reads nothing of it');
select throws_ok(
  $$ select daily_report_in_work('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a2') $$,
  '42501', null, 'nor calls the work in hand');
reset role;
set local request.jwt.claims = '{}';

select is(
  (select count(*)::int from availability_log l where l.user_id in (select id from p093)),
  14, 'and the journal holds this file''s ten first rows and four changes, nothing else'
);

-- the purge of the console takes the journal with the people (on delete cascade): one person gone
delete from profiles where id = '09300000-0000-0000-0000-0000000000b2';
select is((select count(*)::int from availability_log where user_id = '09300000-0000-0000-0000-0000000000b2'), 0,
          'a person removed takes their rows of the journal');
select ok('availability_log' = any(ops.export_tables()), 'the console''s export lists the journal');

select ok(
  not has_sequence_privilege('anon', 'public.availability_log_id_seq', 'usage, select, update')
  and not has_sequence_privilege('authenticated', 'public.availability_log_id_seq', 'usage, select, update')
  and not exists (select 1 from pg_publication_tables t
                   where t.pubname = 'supabase_realtime' and t.schemaname = 'public' and t.tablename = 'availability_log'),
  'the journal''s counter is closed to the API roles, and no socket carries the journal'
);
set local role service_role;
select is((select count(*)::int from availability_log where user_id = '09300000-0000-0000-0000-0000000000a2'), 3,
          'the service reads the journal');
select lives_ok(
  $$ insert into availability_log (company_id, user_id, availability)
     values ('09300000-0000-0000-0000-00000000000a', '09300000-0000-0000-0000-0000000000a6', 'sick') $$,
  'and writes it'
);
reset role;

-- ---------------------------------------------------------------------------
-- 5. The push «Сдайте отчёт за день»
-- ---------------------------------------------------------------------------
select ok(
  (select count(*) = 2
          and bool_and(position('Напишите, что сделали сегодня; задачи дня уже в отчёте' in p.prosrc) > 0
                       and position('одной строкой' in p.prosrc) = 0)
     from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname in ('daily_report_reminders_due', 'remind_daily_report')),
  'the evening push and «Напомнить» ask what was done, not «одной строкой»'
);
select daily_report_reminders_due(((select today from d093) + time '18:05') at time zone 'Asia/Aqtobe');
select is(
  (select string_agg(distinct (meta ->> 'title') || ' | ' || (meta ->> 'body'), ' / ')
     from notification_deliveries
    where company_id = '09300000-0000-0000-0000-00000000000a' and event_kind = 'daily_report_remind'),
  'Сдайте отчёт за день | Напишите, что сделали сегодня; задачи дня уже в отчёте',
  'the evening push says it so'
);
select ok(
  (select count(*) > 0 from notification_deliveries
    where company_id = '09300000-0000-0000-0000-00000000000a' and event_kind = 'daily_report_remind'
      and user_id = '09300000-0000-0000-0000-0000000000a6'),
  'and it went to the one who owes today''s report'
);
select is(
  (select count(*)::int from notification_deliveries
    where company_id = '09300000-0000-0000-0000-00000000000a' and event_kind = 'daily_report_remind'
      and user_id in ('09300000-0000-0000-0000-0000000000a2', '09300000-0000-0000-0000-0000000000a4')),
  0, 'not to those who handed it in'
);

select * from finish();
rollback;
