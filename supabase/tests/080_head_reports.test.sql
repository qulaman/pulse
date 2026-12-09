-- A head reads the daily reports of his branch and reminds his people (20261202120000_head_reports,
-- D-152, D-183, D-198, D-222). The branch: the people of the department he leads and of every
-- department under it, as they stand now; not himself — his own reports he reads as anyone does.
-- 1. The rows (daily_reports_select): the head of the person's department or of one above it; not
--    a head of a sibling department, not a group head of a department above his, not a head who
--    leads nothing; the secretary, an employee and another company as before; a person moved to
--    another department is read by the new head, his earlier reports with him.
-- 2. «Сводка», «Табель», «Подряд», «Дневник» answer a head as they answer the director, of his
--    branch only, the director's marks readable, the excuse with its words; the dispute on a minus —
--    the person's word to the director — reaches him as a mark without words; anyone else is
--    refused as before.
-- 3. «Напомнить»: a head reminds his branch — «Руководитель ждёт отчёт за день», by 'manager' and
--    who pressed it; the same one push a person a day as the director's; outside the branch — not_due.
-- 4. The marks, the excuse and the settings stay the director's: a head is refused, and a direct
--    write of a mark changes nothing.
-- Own fixtures (T — today in Aqtobe, every day a working day, fines from T−10): company A — director
-- DA, secretary SA; D1 «Продажи» (head M1: E1, E7 on leave, EG who left) with D2 «Опт» under it
-- (head M2: E2); D3 «Склад» beside it (head M3: E3, E5 — moved here from D1); E4 without a
-- department; MX — a manager who leads nothing. Company B — director DB, DB1 (head MB: EB).
-- Reports: T — E1 (seen and checked by DA), M1, M2, E3, E4, SA, EG, EB; T−1 — E1 missed, E2, E5.
begin;
select plan(60);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
create temp table d080 as
select (now() at time zone 'Asia/Aqtobe')::date as today;
grant select on d080 to public;

insert into companies (id, name, settings)
select x.id, x.name,
       jsonb_build_object(
         'delivery_window', jsonb_build_object('from', '00:00', 'to', '23:59'),
         'daily_report', jsonb_build_object(
           'enabled', true,
           'workdays', jsonb_build_array(1, 2, 3, 4, 5, 6, 7),
           'started_on', to_char(today - 10, 'YYYY-MM-DD')))
  from d080,
       (values ('08000000-0000-0000-0000-000000000a00'::uuid, 'pgtap-080 Компания A'),
               ('08000000-0000-0000-0000-000000000b00'::uuid, 'pgtap-080 Компания B')) x(id, name);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-080-' || u.tag || '@demo.local', now(), now(),
       '', '', '', '', '', '', '', ''
  from (values ('08000000-0000-0000-0000-0000000000a1'::uuid, 'da'), ('08000000-0000-0000-0000-0000000000a9'::uuid, 'sa'),
               ('08000000-0000-0000-0000-0000000000a2'::uuid, 'm1'), ('08000000-0000-0000-0000-0000000000a3'::uuid, 'm2'),
               ('08000000-0000-0000-0000-0000000000a4'::uuid, 'm3'), ('08000000-0000-0000-0000-0000000000a5'::uuid, 'mx'),
               ('08000000-0000-0000-0000-0000000000e1'::uuid, 'e1'), ('08000000-0000-0000-0000-0000000000e2'::uuid, 'e2'),
               ('08000000-0000-0000-0000-0000000000e3'::uuid, 'e3'), ('08000000-0000-0000-0000-0000000000e4'::uuid, 'e4'),
               ('08000000-0000-0000-0000-0000000000e5'::uuid, 'e5'), ('08000000-0000-0000-0000-0000000000e7'::uuid, 'e7'),
               ('08000000-0000-0000-0000-0000000000e8'::uuid, 'eg'),
               ('08000000-0000-0000-0000-0000000000b1'::uuid, 'db'), ('08000000-0000-0000-0000-0000000000b2'::uuid, 'mb'),
               ('08000000-0000-0000-0000-0000000000b3'::uuid, 'eb')) u(id, tag);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at)
select x.id, x.company, x.name, x.role::user_role, x.active, x.avail::availability_t, now() - interval '30 days'
  from (values
    ('08000000-0000-0000-0000-0000000000a1'::uuid, '08000000-0000-0000-0000-000000000a00'::uuid, 'Директор pgtap-080 DA', 'director', true, 'active'),
    ('08000000-0000-0000-0000-0000000000a9', '08000000-0000-0000-0000-000000000a00', 'Секретарь pgtap-080 SA', 'secretary', true, 'active'),
    ('08000000-0000-0000-0000-0000000000a2', '08000000-0000-0000-0000-000000000a00', 'Марат pgtap-080 M1', 'manager', true, 'active'),
    ('08000000-0000-0000-0000-0000000000a3', '08000000-0000-0000-0000-000000000a00', 'Ерлан pgtap-080 M2', 'manager', true, 'active'),
    ('08000000-0000-0000-0000-0000000000a4', '08000000-0000-0000-0000-000000000a00', 'Нурлан pgtap-080 M3', 'manager', true, 'active'),
    ('08000000-0000-0000-0000-0000000000a5', '08000000-0000-0000-0000-000000000a00', 'Бахыт pgtap-080 MX', 'manager', true, 'active'),
    ('08000000-0000-0000-0000-0000000000e1', '08000000-0000-0000-0000-000000000a00', 'Айгуль pgtap-080 E1', 'employee', true, 'active'),
    ('08000000-0000-0000-0000-0000000000e2', '08000000-0000-0000-0000-000000000a00', 'Данияр pgtap-080 E2', 'employee', true, 'active'),
    ('08000000-0000-0000-0000-0000000000e3', '08000000-0000-0000-0000-000000000a00', 'Жанна pgtap-080 E3', 'employee', true, 'active'),
    ('08000000-0000-0000-0000-0000000000e4', '08000000-0000-0000-0000-000000000a00', 'Мади pgtap-080 E4', 'employee', true, 'active'),
    ('08000000-0000-0000-0000-0000000000e5', '08000000-0000-0000-0000-000000000a00', 'Стас pgtap-080 E5', 'employee', true, 'active'),
    ('08000000-0000-0000-0000-0000000000e7', '08000000-0000-0000-0000-000000000a00', 'Аян pgtap-080 E7', 'employee', true, 'vacation'),
    ('08000000-0000-0000-0000-0000000000e8', '08000000-0000-0000-0000-000000000a00', 'Ушёл pgtap-080 EG', 'employee', false, 'active'),
    ('08000000-0000-0000-0000-0000000000b1', '08000000-0000-0000-0000-000000000b00', 'Директор pgtap-080 DB', 'director', true, 'active'),
    ('08000000-0000-0000-0000-0000000000b2', '08000000-0000-0000-0000-000000000b00', 'Руководитель pgtap-080 MB', 'manager', true, 'active'),
    ('08000000-0000-0000-0000-0000000000b3', '08000000-0000-0000-0000-000000000b00', 'Сотрудник pgtap-080 EB', 'employee', true, 'active')
  ) x(id, company, name, role, active, avail);

insert into departments (id, company_id, name, head_id, parent_id) values
  ('08000000-0000-0000-0000-0000000000d1', '08000000-0000-0000-0000-000000000a00', 'Продажи pgtap-080', '08000000-0000-0000-0000-0000000000a2', null),
  ('08000000-0000-0000-0000-0000000000d2', '08000000-0000-0000-0000-000000000a00', 'Опт pgtap-080', '08000000-0000-0000-0000-0000000000a3', '08000000-0000-0000-0000-0000000000d1'),
  ('08000000-0000-0000-0000-0000000000d3', '08000000-0000-0000-0000-000000000a00', 'Склад pgtap-080', '08000000-0000-0000-0000-0000000000a4', null),
  ('08000000-0000-0000-0000-0000000000db', '08000000-0000-0000-0000-000000000b00', 'Продажи B pgtap-080', '08000000-0000-0000-0000-0000000000b2', null);

update profiles p set department_id = x.dep
  from (values ('08000000-0000-0000-0000-0000000000a2'::uuid, '08000000-0000-0000-0000-0000000000d1'::uuid),
               ('08000000-0000-0000-0000-0000000000e1'::uuid, '08000000-0000-0000-0000-0000000000d1'::uuid),
               ('08000000-0000-0000-0000-0000000000e7'::uuid, '08000000-0000-0000-0000-0000000000d1'::uuid),
               ('08000000-0000-0000-0000-0000000000e8'::uuid, '08000000-0000-0000-0000-0000000000d1'::uuid),
               ('08000000-0000-0000-0000-0000000000a3'::uuid, '08000000-0000-0000-0000-0000000000d2'::uuid),
               ('08000000-0000-0000-0000-0000000000e2'::uuid, '08000000-0000-0000-0000-0000000000d2'::uuid),
               ('08000000-0000-0000-0000-0000000000a4'::uuid, '08000000-0000-0000-0000-0000000000d3'::uuid),
               ('08000000-0000-0000-0000-0000000000e3'::uuid, '08000000-0000-0000-0000-0000000000d3'::uuid),
               -- E5 worked in D1 and was moved to D3: the head of D3 reads him now
               ('08000000-0000-0000-0000-0000000000e5'::uuid, '08000000-0000-0000-0000-0000000000d3'::uuid),
               ('08000000-0000-0000-0000-0000000000b2'::uuid, '08000000-0000-0000-0000-0000000000db'::uuid),
               ('08000000-0000-0000-0000-0000000000b3'::uuid, '08000000-0000-0000-0000-0000000000db'::uuid)) x(id, dep)
 where p.id = x.id;

insert into daily_reports (company_id, user_id, report_date, status, summary, submitted_at)
select x.company, x.uid, today + x.shift, x.status,
       case when x.status = 'submitted' then 'pgtap-080 ' || x.words end,
       case when x.status = 'submitted' then now() - interval '1 hour' end
  from d080,
       (values
         ('08000000-0000-0000-0000-000000000a00'::uuid, '08000000-0000-0000-0000-0000000000e1'::uuid, 0, 'submitted', 'E1 сегодня'),
         ('08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000a2', 0, 'submitted', 'M1 сегодня'),
         ('08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000a3', 0, 'submitted', 'M2 сегодня'),
         ('08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000e3', 0, 'submitted', 'E3 сегодня'),
         ('08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000e4', 0, 'submitted', 'E4 сегодня'),
         ('08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000a9', 0, 'submitted', 'SA сегодня'),
         ('08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000e8', 0, 'submitted', 'EG сегодня'),
         ('08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000e1', -1, 'missed', null),
         ('08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000e2', -1, 'submitted', 'E2 вчера'),
         ('08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000e5', -1, 'submitted', 'E5 вчера'),
         ('08000000-0000-0000-0000-000000000b00', '08000000-0000-0000-0000-0000000000b3', 0, 'submitted', 'EB сегодня')
       ) x(company, uid, shift, status, words);

-- everybody here signed in long ago (D-266): their reports are expected from the day they joined,
-- and «Напомнить» reaches them
update profiles set first_seen_at = timestamptz '2000-01-01'
 where company_id in ('08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-000000000b00');

-- E1's missed day T−1 cost −5 and E1 disputes it with the director; E1's missed day T−2 the
-- director excused in his own words
insert into point_transactions (id, company_id, user_id, amount, reason, source, rule_code, daily_report_id)
select '08000000-0000-0000-0000-0000000000c1', '08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000e1',
       -5, 'не сдан отчёт', 'auto_rule', 'daily_report_missed', r.id
  from daily_reports r, d080
 where r.user_id = '08000000-0000-0000-0000-0000000000e1' and r.report_date = today - 1;
insert into point_disputes (id, company_id, transaction_id, user_id, text, status)
values ('08000000-0000-0000-0000-0000000000c2', '08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000c1',
        '08000000-0000-0000-0000-0000000000e1', 'pgtap-080 был у врача, справка', 'open');
insert into daily_reports (company_id, user_id, report_date, status, excused_at, excused_by, excused_reason)
select '08000000-0000-0000-0000-000000000a00', '08000000-0000-0000-0000-0000000000e1', today - 2, 'missed',
       now(), '08000000-0000-0000-0000-0000000000a1', 'pgtap-080 болел'
  from d080;

-- the director saw and checked E1's report of today
update daily_reports r
   set seen_at = now(), seen_by = '08000000-0000-0000-0000-0000000000a1',
       checked_at = now(), checked_by = '08000000-0000-0000-0000-0000000000a1'
  from d080
 where r.user_id = '08000000-0000-0000-0000-0000000000e1' and r.report_date = today;

-- whose report rows a person reads (RLS), by the code that ends each name, in order
create function pg_temp.seen_by(p_user uuid) returns text
language plpgsql as $$
declare
  v_ids uuid[];
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select array_agg(distinct r.user_id) into v_ids from daily_reports r;
  execute 'reset role';
  perform set_config('request.jwt.claims', '{}', true);
  return (select string_agg(distinct split_part(p.full_name, ' ', 3), ',' order by split_part(p.full_name, ' ', 3))
            from profiles p where p.id = any(v_ids));
end;
$$;
-- the rows of an answer, by the code that ends each name, in order
create function pg_temp.names(p_rows jsonb) returns text
language sql immutable as $$
  select coalesce(string_agg(distinct split_part(x ->> 'full_name', ' ', 3), ',' order by split_part(x ->> 'full_name', ' ', 3)), '')
    from jsonb_array_elements(p_rows) x
$$;
-- an RPC called as a person
create function pg_temp.as_user(p_user uuid, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  execute p_sql into v;
  execute 'reset role';
  perform set_config('request.jwt.claims', '{}', true);
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. The rows
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'daily_report_branch()', 'execute')
          and not has_function_privilege('anon', 'daily_report_branch()', 'execute'),
          'whose reports a caller reads is an inner piece of the definer functions');

select is(pg_temp.seen_by('08000000-0000-0000-0000-0000000000a2'), 'E1,E2,EG,M1,M2',
          'M1 reads his own, his department''s (E1, EG who left) and the group''s below (M2, E2) — not E3, E4, E5');
select is(pg_temp.seen_by('08000000-0000-0000-0000-0000000000a3'), 'E2,M2',
          'M2, the group head, reads his group and his own — not the department above');
select is(pg_temp.seen_by('08000000-0000-0000-0000-0000000000a4'), 'E3,E5',
          'M3 of the department beside reads his people — E5 moved to him, with his earlier report');
select is(pg_temp.seen_by('08000000-0000-0000-0000-0000000000a5'), null, 'a manager who leads nothing reads nobody''s');
select is(pg_temp.seen_by('08000000-0000-0000-0000-0000000000e1'), 'E1', 'an employee — only his own');
select is(pg_temp.seen_by('08000000-0000-0000-0000-0000000000a9'), 'SA', 'the secretary — only her own, as before');
select is(pg_temp.seen_by('08000000-0000-0000-0000-0000000000a1'), 'E1,E2,E3,E4,E5,EG,M1,M2,SA',
          'the director — the whole company, as before');
select is(pg_temp.seen_by('08000000-0000-0000-0000-0000000000b2'), 'EB', 'company B''s head — his department, nothing of A');

-- ---------------------------------------------------------------------------
-- 2. «Сводка», «Табель», «Подряд», «Дневник»
-- ---------------------------------------------------------------------------
create temp table r080 (k text primary key, r jsonb);
grant all on r080 to public;
insert into r080 values
  ('day_m1', pg_temp.as_user('08000000-0000-0000-0000-0000000000a2', 'select team_daily_report_day(null)')),
  ('day_m2', pg_temp.as_user('08000000-0000-0000-0000-0000000000a3', 'select team_daily_report_day(null)')),
  ('day_m3', pg_temp.as_user('08000000-0000-0000-0000-0000000000a4', 'select team_daily_report_day(null)')),
  ('day_da', pg_temp.as_user('08000000-0000-0000-0000-0000000000a1', 'select team_daily_report_day(null)')),
  ('day_mb', pg_temp.as_user('08000000-0000-0000-0000-0000000000b2', 'select team_daily_report_day(null)')),
  ('period_m1', pg_temp.as_user('08000000-0000-0000-0000-0000000000a2',
                 'select team_daily_report_period((now() at time zone ''Asia/Aqtobe'')::date - 1, (now() at time zone ''Asia/Aqtobe'')::date)')),
  ('period_m3', pg_temp.as_user('08000000-0000-0000-0000-0000000000a4',
                 'select team_daily_report_period((now() at time zone ''Asia/Aqtobe'')::date - 1, (now() at time zone ''Asia/Aqtobe'')::date)')),
  ('period_da', pg_temp.as_user('08000000-0000-0000-0000-0000000000a1',
                 'select team_daily_report_period((now() at time zone ''Asia/Aqtobe'')::date - 1, (now() at time zone ''Asia/Aqtobe'')::date)')),
  ('feed_m1', pg_temp.as_user('08000000-0000-0000-0000-0000000000a2', 'select team_daily_reports_feed(null, 7)')),
  ('feed_m2', pg_temp.as_user('08000000-0000-0000-0000-0000000000a3', 'select team_daily_reports_feed(null, 7)')),
  ('feed_da', pg_temp.as_user('08000000-0000-0000-0000-0000000000a1', 'select team_daily_reports_feed(null, 7)'));

select is((select pg_temp.names(r -> 'rows') from r080 where k = 'day_m1'), 'E1,E2,E7,EG,M2',
          'M1''s day: E1, E7 on leave, EG who left with a report, the group (M2, E2) — not himself, not D3, not E4');
select is((select r -> 'totals' ->> 'team' from r080 where k = 'day_m1'), '4', 'his team now: E1, E7, M2, E2');
select is((select pg_temp.names(r -> 'rows') from r080 where k = 'day_m2'), 'E2', 'M2''s day: his group');
select is((select pg_temp.names(r -> 'rows') from r080 where k = 'day_m3'), 'E3,E5', 'M3''s day: E3 and E5, moved to him');
select is((select pg_temp.names(r -> 'rows') from r080 where k = 'day_mb'), 'EB', 'company B''s head: his department only');
select is((select pg_temp.names(r -> 'rows') from r080 where k = 'day_da'), 'E1,E2,E3,E4,E5,E7,EG,M1,M2,M3,MX,SA',
          'the director''s day: the whole team, as before');
select is((select (r -> 'rows') @> jsonb_build_array(jsonb_build_object('user_id', '08000000-0000-0000-0000-0000000000b3')) from r080 where k = 'day_da'), false,
          'nothing of company B in it');
select results_eq(
  $$select x -> 'report' ->> 'summary', (x -> 'report' ->> 'seen_at') is not null, (x -> 'report' ->> 'checked_at') is not null,
           x -> 'report' ->> 'checked_by'
      from r080, jsonb_array_elements(r -> 'rows') x
     where k = 'day_m1' and x ->> 'user_id' = '08000000-0000-0000-0000-0000000000e1'$$,
  $$values ('pgtap-080 E1 сегодня', true, true, '08000000-0000-0000-0000-0000000000a1')$$,
  'a head reads the report as the director does, the director''s marks with it'
);
select is((select array[(select string_agg(k2, ',' order by k2) from jsonb_object_keys(r) k2),
                        (select string_agg(k2, ',' order by k2) from jsonb_object_keys(r -> 'rows' -> 0) k2),
                        (select string_agg(k2, ',' order by k2) from jsonb_object_keys(r -> 'totals') k2)]
             from r080 where k = 'day_m1'),
          (select array[(select string_agg(k2, ',' order by k2) from jsonb_object_keys(r) k2),
                        (select string_agg(k2, ',' order by k2) from jsonb_object_keys(r -> 'rows' -> 0) k2),
                        (select string_agg(k2, ',' order by k2) from jsonb_object_keys(r -> 'totals') k2)]
             from r080 where k = 'day_da'),
          'the answer''s shape is the director''s: the same keys of the day, of a row, of the totals');

select is((select pg_temp.names(r -> 'rows') from r080 where k = 'period_m1'), 'E1,E2,E7,EG,M2', 'M1''s period: the same people');
select is((select pg_temp.names(r -> 'rows') from r080 where k = 'period_m3'), 'E3,E5', 'M3''s period: E3 and E5');
select is((select (r -> 'totals' ->> 'team')::int from r080 where k = 'period_m1'), 4, 'his period''s team: four');
select ok((select (r -> 'totals' ->> 'team')::int from r080 where k = 'period_da')
          > (select (r -> 'totals' ->> 'team')::int from r080 where k = 'period_m1'),
          'the director''s period counts the whole team, as before');

select is(
  (select coalesce(string_agg(distinct split_part(x ->> 'full_name', ' ', 3), ','), '')
     from r080, jsonb_array_elements(r -> 'days') d, jsonb_array_elements(d -> 'reports') x
    where k = 'feed_m1'),
  'E1,E2,EG,M2', '«Подряд» of M1: the reports of his branch — not his own, not D3, E4 or the secretary');
select is(
  (select count(*)::int
     from r080, jsonb_array_elements(r -> 'days') d, jsonb_array_elements(d -> 'missed_people') x
    where k = 'feed_m1'
      and (x ->> 'user_id') not in ('08000000-0000-0000-0000-0000000000e1', '08000000-0000-0000-0000-0000000000e2',
                                    '08000000-0000-0000-0000-0000000000a3', '08000000-0000-0000-0000-0000000000e7')),
  0, '…and «без отчёта» of his branch only');
select is(
  (select coalesce(string_agg(distinct split_part(x ->> 'full_name', ' ', 3), ','), '')
     from r080, jsonb_array_elements(r -> 'days') d, jsonb_array_elements(d -> 'reports') x
    where k = 'feed_m2'),
  'E2', '«Подряд» of M2: his group');
select is(
  (select count(*)::int from r080, jsonb_array_elements(r -> 'days') d, jsonb_array_elements(d -> 'reports') x where k = 'feed_da'),
  9, 'the director''s «Подряд»: every report of the company, as before');

select is(jsonb_array_length(pg_temp.as_user('08000000-0000-0000-0000-0000000000a2',
            'select person_daily_reports(''08000000-0000-0000-0000-0000000000e1'', current_date - 5, current_date + 1)')), 3,
          '«Дневник» of E1 for M1: today''s and the two missed days');
insert into r080 values
  ('diary_m1', pg_temp.as_user('08000000-0000-0000-0000-0000000000a2',
                 'select person_daily_reports(''08000000-0000-0000-0000-0000000000e1'', current_date - 5, current_date + 1)')),
  ('diary_da', pg_temp.as_user('08000000-0000-0000-0000-0000000000a1',
                 'select person_daily_reports(''08000000-0000-0000-0000-0000000000e1'', current_date - 5, current_date + 1)')),
  ('day2_m1', pg_temp.as_user('08000000-0000-0000-0000-0000000000a2',
                 'select team_daily_report_day((now() at time zone ''Asia/Aqtobe'')::date - 2)'));
select results_eq(
  $$select x -> 'dispute' ->> 'id', x -> 'dispute' ? 'text', x -> 'dispute' ->> 'text', x -> 'dispute' ->> 'resolved', x ->> 'points'
      from r080, jsonb_array_elements(r) x where k = 'diary_m1' and x ->> 'report_date' = to_char((select today from d080) - 1, 'YYYY-MM-DD')$$,
  $$values ('08000000-0000-0000-0000-0000000000c2'::text, true, null::text, 'false'::text, '-5'::text)$$,
  'a head learns that the minus is disputed and not decided yet — not the words to the director; the minus itself he sees'
);
select is((select x -> 'dispute' ->> 'text' from r080, jsonb_array_elements(r) x
            where k = 'diary_da' and x ->> 'report_date' = to_char((select today from d080) - 1, 'YYYY-MM-DD')),
          'pgtap-080 был у врача, справка', 'the director reads the dispute''s words, as before');
select results_eq(
  $$select (x ->> 'excused_at') is not null, x ->> 'excused_reason'
      from r080, jsonb_array_elements(r) x where k = 'diary_m1' and x ->> 'report_date' = to_char((select today from d080) - 2, 'YYYY-MM-DD')$$,
  $$values (true, 'pgtap-080 болел'::text)$$,
  'an excused day: a head sees the excuse and its words (he reads them, he does not give them)'
);
select is((select x ->> 'excused_reason' from r080, jsonb_array_elements(r) x
            where k = 'diary_da' and x ->> 'report_date' = to_char((select today from d080) - 2, 'YYYY-MM-DD')),
          'pgtap-080 болел', 'the director reads them, as before');
select is(
  (select x -> 'report' ->> 'excused_reason'
     from r080, jsonb_array_elements(r -> 'rows') x where k = 'day2_m1' and x ->> 'user_id' = '08000000-0000-0000-0000-0000000000e1'),
  (select r.excused_reason
     from daily_reports r, d080
    where r.user_id = '08000000-0000-0000-0000-0000000000e1' and r.report_date = today - 2),
  'the day of the excuse in «Сводка» gives the head what the row gives him: one answer'
);
select is(jsonb_array_length(pg_temp.as_user('08000000-0000-0000-0000-0000000000a2',
            'select person_daily_reports(''08000000-0000-0000-0000-0000000000e2'', current_date - 5, current_date + 1)')), 1,
          'of E2 in the group below: his report');
select is(pg_temp.as_user('08000000-0000-0000-0000-0000000000a2',
            'select person_daily_reports(''08000000-0000-0000-0000-0000000000e5'', current_date - 5, current_date + 1)'), '[]'::jsonb,
          'of E5, moved out of his department: nothing — his reports went with him');
select is(pg_temp.as_user('08000000-0000-0000-0000-0000000000a4',
            'select person_daily_reports(''08000000-0000-0000-0000-0000000000e5'', current_date - 5, current_date + 1)') -> 0 ->> 'summary',
          'pgtap-080 E5 вчера', '…the new head reads them');
select is(pg_temp.as_user('08000000-0000-0000-0000-0000000000a3',
            'select person_daily_reports(''08000000-0000-0000-0000-0000000000e1'', current_date - 5, current_date + 1)'), '[]'::jsonb,
          'the group head reads nothing of the department above');
select is(pg_temp.as_user('08000000-0000-0000-0000-0000000000a4',
            'select person_daily_reports(''08000000-0000-0000-0000-0000000000e1'', current_date - 5, current_date + 1)'), '[]'::jsonb,
          'the head beside reads nothing of another branch');
select is(pg_temp.as_user('08000000-0000-0000-0000-0000000000b2',
            'select person_daily_reports(''08000000-0000-0000-0000-0000000000e1'', current_date - 5, current_date + 1)'), '[]'::jsonb,
          'company B''s head reads nothing of company A');

-- refused as before: the secretary, an employee, a manager who leads nothing
set local role authenticated;
set local request.jwt.claims = '{"sub":"08000000-0000-0000-0000-0000000000a9","role":"authenticated"}';
select throws_ok($$ select team_daily_report_day(null) $$, 'P0001', 'forbidden', 'the secretary: the day — refused, as before');
select throws_ok($$ select team_daily_reports_feed(null, 7) $$, 'P0001', 'forbidden', '«Подряд» — refused');
set local request.jwt.claims = '{"sub":"08000000-0000-0000-0000-0000000000e1","role":"authenticated"}';
select throws_ok($$ select team_daily_report_period(current_date - 1, current_date) $$, 'P0001', 'forbidden', 'an employee: the period — refused');
select throws_ok($$ select person_daily_reports('08000000-0000-0000-0000-0000000000e2', current_date - 5, current_date) $$,
                 'P0001', 'forbidden', '«Дневник» — refused');
set local request.jwt.claims = '{"sub":"08000000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok($$ select team_daily_report_day(null) $$, 'P0001', 'forbidden', 'a manager who leads nothing: refused');

-- ---------------------------------------------------------------------------
-- 3. «Напомнить»
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
insert into r080 values ('remind_m1', remind_daily_report(array[
  '08000000-0000-0000-0000-0000000000e2', '08000000-0000-0000-0000-0000000000e1', '08000000-0000-0000-0000-0000000000e7',
  '08000000-0000-0000-0000-0000000000e3', '08000000-0000-0000-0000-0000000000a2', '08000000-0000-0000-0000-0000000000b3']::uuid[]));
reset role;
set local request.jwt.claims = '{}';
select is((select r -> 'reminded' from r080 where k = 'remind_m1'), '["08000000-0000-0000-0000-0000000000e2"]'::jsonb,
          'M1 reminds E2 of the group below');
select is((select jsonb_object_agg(x ->> 'user_id', x ->> 'reason') from r080, jsonb_array_elements(r -> 'skipped') x where k = 'remind_m1'),
          jsonb_build_object('08000000-0000-0000-0000-0000000000e1', 'submitted', '08000000-0000-0000-0000-0000000000e7', 'away',
                             '08000000-0000-0000-0000-0000000000e3', 'not_due', '08000000-0000-0000-0000-0000000000a2', 'not_due',
                             '08000000-0000-0000-0000-0000000000b3', 'not_due'),
          'the rest: E1 handed in, E7 on leave; E3 of another branch, himself and company B''s person read as nobody');
select results_eq(
  $$select d.company_id, d.meta ->> 'title', d.meta ->> 'url', d.meta ->> 'by', d.meta ->> 'by_id', d.deliver_after <= now(), d.status::text
      from notification_deliveries d
     where d.user_id = '08000000-0000-0000-0000-0000000000e2' and d.event_kind = 'daily_report_remind'$$,
  $$values ('08000000-0000-0000-0000-000000000a00'::uuid, 'Руководитель ждёт отчёт за день'::text, '/report'::text, 'manager'::text,
            '08000000-0000-0000-0000-0000000000a2'::text, true, 'queued'::text)$$,
  'one push through the queue: «Руководитель ждёт…», by the head who pressed it'
);
select is((select r -> 'skipped' -> 0 ->> 'reason'
             from (select pg_temp.as_user('08000000-0000-0000-0000-0000000000a1',
                     'select remind_daily_report(array[''08000000-0000-0000-0000-0000000000e2'']::uuid[])') as r) s),
          'already', 'the director the same day: already reminded — one push a person a day, whoever presses');
-- the director's push says what it said: E7 back from leave
update profiles set availability = 'active' where id = '08000000-0000-0000-0000-0000000000e7';
select is((select pg_temp.as_user('08000000-0000-0000-0000-0000000000a1',
             'select remind_daily_report(array[''08000000-0000-0000-0000-0000000000e7'']::uuid[])') -> 'reminded'),
          '["08000000-0000-0000-0000-0000000000e7"]'::jsonb, 'the director reminds E7, back from leave');
select results_eq(
  $$select d.meta ->> 'title', d.meta ->> 'by', d.meta ->> 'by_id'
      from notification_deliveries d
     where d.user_id = '08000000-0000-0000-0000-0000000000e7' and d.event_kind = 'daily_report_remind'$$,
  $$values ('Директор ждёт отчёт за день'::text, 'director'::text, '08000000-0000-0000-0000-0000000000a1'::text)$$,
  'the director''s push: as before, and who pressed it'
);
select is((select r -> 'skipped' -> 0 ->> 'reason'
             from (select pg_temp.as_user('08000000-0000-0000-0000-0000000000a3',
                     'select remind_daily_report(array[''08000000-0000-0000-0000-0000000000e4'']::uuid[])') as r) s),
          'not_due', 'the group head: somebody outside his branch reads as nobody');
select results_eq(
  $$select x -> 'reminded' ->> 'by', x -> 'reminded' ->> 'by_id'
      from jsonb_array_elements(pg_temp.as_user('08000000-0000-0000-0000-0000000000a2', 'select team_daily_report_day(null)') -> 'rows') x
     where x ->> 'user_id' = '08000000-0000-0000-0000-0000000000e2'$$,
  $$values ('manager'::text, '08000000-0000-0000-0000-0000000000a2'::text)$$,
  'the day says who reminded: the head, by his id'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"08000000-0000-0000-0000-0000000000a9","role":"authenticated"}';
select throws_ok($$ select remind_daily_report(array['08000000-0000-0000-0000-0000000000e4']::uuid[]) $$, 'P0001', 'forbidden',
                 'the secretary does not remind, as before');
set local request.jwt.claims = '{"sub":"08000000-0000-0000-0000-0000000000e1","role":"authenticated"}';
select throws_ok($$ select remind_daily_report(array['08000000-0000-0000-0000-0000000000e2']::uuid[]) $$, 'P0001', 'forbidden',
                 'nor an employee');
set local request.jwt.claims = '{"sub":"08000000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok($$ select remind_daily_report(array['08000000-0000-0000-0000-0000000000e4']::uuid[]) $$, 'P0001', 'forbidden',
                 'nor a manager who leads nothing');

-- ---------------------------------------------------------------------------
-- 4. The marks, the excuse, the settings — the director's
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08000000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(format($$ select mark_daily_reports_seen(array[%L]::uuid[]) $$,
                        (select r.id from daily_reports r, d080 where r.user_id = '08000000-0000-0000-0000-0000000000e2' and r.report_date = today - 1)),
                 'P0001', 'forbidden', 'a head does not mark «Просмотрено»');
select throws_ok(format($$ select check_daily_reports(array[%L]::uuid[], true) $$,
                        (select r.id from daily_reports r, d080 where r.user_id = '08000000-0000-0000-0000-0000000000e2' and r.report_date = today - 1)),
                 'P0001', 'forbidden', 'nor «Проверено»');
select throws_ok(format($$ select excuse_daily_report(%L, 'Болел') $$,
                        (select r.id from daily_reports r, d080 where r.user_id = '08000000-0000-0000-0000-0000000000e1' and r.report_date = today - 1)),
                 'P0001', 'forbidden', 'nor gives a missed day a good reason');
select throws_ok($$ select update_company_settings('{"daily_report": {"remind_at": "17:00"}}'::jsonb) $$, 'P0001', 'forbidden',
                 'nor changes the reports'' settings');
select lives_ok($$ update daily_reports set checked_at = now(), checked_by = '08000000-0000-0000-0000-0000000000a2'
                    where user_id = '08000000-0000-0000-0000-0000000000e2' $$,
                'a head''s direct write of a mark meets no row he may change');
reset role;
set local request.jwt.claims = '{}';
select is((select count(*)::int from daily_reports where user_id = '08000000-0000-0000-0000-0000000000e2' and checked_at is not null), 0,
          'a direct write of a mark changes nothing: the rows are read-only to him');

select * from finish();
rollback;
