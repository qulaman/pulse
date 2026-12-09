-- The first day of a pilot (20261209100000_first_day.sql, D-266):
--   1. sign-in by code — a code the base never issued counts against the address, 40 of them in 15
--      minutes close it; a code the base knows that no longer opens (expired, used, replaced) is kept
--      `stale`: twenty of them an address sends free, past twenty they count as guesses, and the busy
--      base never counts them — one address with one old code holds no office back; the answer is one
--      for both. The device's ten counts every miss, as before. A code lives an hour; a company holds
--      60 open codes.
--      The first sign-in is stamped once (profiles.first_seen_at): by a code taken, or by the sweep's
--      safety net from the traces of another sign-in; a later sign-in moves nothing; nobody moves or
--      clears a stamp — the service included — and no signed-in caller writes one: the person, the
--      director, the head;
--   2. «Уведомления не доходят» — one push to each director per run, the people by number (one person
--      by name, as before), each person once a week — pushes before D-266 named one in person_id;
--      twenty ids at most, the rest by number (a hundred people: a small push, and the ones counted
--      not told again); a digest counts the people of such a push;
--   3. the daily report is expected from the working day after a person's first sign-in: nothing
--      before, nothing from one who has never signed in — the tick, the reminder, the screens; a day
--      with a row (a report, a «не сдан» written before) counts as written; «Напомнить» skips by the
--      same rule: whoever has never signed in, whoever signed in for the first time today;
--   4. a company without its own fine for a missed report fines 0.
-- Own fixtures: A — code sign-in (director a1, people a2–a6 and a8, head a7 of a3's department); B —
-- sixty-one people for the codes'
-- limit; C, D, E — people without pushes; G (…0100) — a hundred people without pushes; F — the daily
-- report with a fine of 10 (director f1, people f2–f8); F2 (…01f0) — the daily report without a fine
-- of its own. Every hash and address is the test's own; every count is of this file's rows.
begin;
select plan(55);

set local request.jwt.claims = '{}';

create temp table d091 as
select (now() at time zone 'Asia/Aqtobe')::date as today;
grant select on d091 to public;

create temp table r091 (k text primary key, v text);
grant all on r091 to public;
create temp table rj091 (k text primary key, v jsonb);
grant all on rj091 to public;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('09100000-0000-0000-0000-00000000000a', 'pgtap-091 A', '{"delivery_window": {"from": "00:00", "to": "23:59"}}'),
  ('09100000-0000-0000-0000-00000000000b', 'pgtap-091 B', '{"delivery_window": {"from": "00:00", "to": "23:59"}}'),
  ('09100000-0000-0000-0000-00000000000c', 'pgtap-091 C', '{"delivery_window": {"from": "00:00", "to": "23:59"}}'),
  ('09100000-0000-0000-0000-00000000000d', 'pgtap-091 D', '{"delivery_window": {"from": "00:00", "to": "23:59"}}'),
  ('09100000-0000-0000-0000-00000000000e', 'pgtap-091 E', '{"delivery_window": {"from": "00:00", "to": "23:59"}}'),
  ('09100000-0000-0000-0000-000000000100', 'pgtap-091 G', '{"delivery_window": {"from": "00:00", "to": "23:59"}}');
-- F: every day a working one, the fines from ten days ago, the days up to three days ago closed
insert into companies (id, name, settings)
select '09100000-0000-0000-0000-00000000000f'::uuid, 'pgtap-091 F',
       jsonb_build_object(
         'delivery_window', jsonb_build_object('from', '00:00', 'to', '23:59'),
         'points_enabled', true,
         'points_rules', jsonb_build_object('daily_report', 1, 'daily_report_missed', 10),
         'daily_report', jsonb_build_object('enabled', true, 'workdays', jsonb_build_array(1, 2, 3, 4, 5, 6, 7),
                                            'remind_at', '18:00',
                                            'started_on', to_char(today - 10, 'YYYY-MM-DD'),
                                            'checked_on', to_char(today - 3, 'YYYY-MM-DD')))
  from d091
union all
-- F2: the same, without a fine of its own; the days up to the day before yesterday closed
select '09100000-0000-0000-0000-0000000001f0'::uuid, 'pgtap-091 F2',
       jsonb_build_object(
         'delivery_window', jsonb_build_object('from', '00:00', 'to', '23:59'),
         'points_enabled', true,
         'daily_report', jsonb_build_object('enabled', true, 'workdays', jsonb_build_array(1, 2, 3, 4, 5, 6, 7),
                                            'remind_at', '18:00',
                                            'started_on', to_char(today - 10, 'YYYY-MM-DD'),
                                            'checked_on', to_char(today - 2, 'YYYY-MM-DD')))
  from d091;

create temp table p091 (id uuid primary key, company_id uuid, full_name text, role user_role);
insert into p091 values
  ('09100000-0000-0000-0000-0000000000a1', '09100000-0000-0000-0000-00000000000a', 'Директор pgtap-091 A', 'director'),
  ('09100000-0000-0000-0000-0000000000a2', '09100000-0000-0000-0000-00000000000a', 'Асель pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000a3', '09100000-0000-0000-0000-00000000000a', 'Арман pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000a4', '09100000-0000-0000-0000-00000000000a', 'Алия pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000a5', '09100000-0000-0000-0000-00000000000a', 'Азамат pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000a6', '09100000-0000-0000-0000-00000000000a', 'Айжан pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000a7', '09100000-0000-0000-0000-00000000000a', 'Марат pgtap-091', 'manager'),
  ('09100000-0000-0000-0000-0000000000a8', '09100000-0000-0000-0000-00000000000a', 'Ботагоз pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-000000001000', '09100000-0000-0000-0000-000000000100', 'Директор pgtap-091 G', 'director'),
  ('09100000-0000-0000-0000-0000000000b1', '09100000-0000-0000-0000-00000000000b', 'Директор pgtap-091 B', 'director'),
  ('09100000-0000-0000-0000-0000000000c1', '09100000-0000-0000-0000-00000000000c', 'Директор pgtap-091 C', 'director'),
  ('09100000-0000-0000-0000-0000000000c2', '09100000-0000-0000-0000-00000000000c', 'Второй директор pgtap-091 C', 'director'),
  ('09100000-0000-0000-0000-0000000000c4', '09100000-0000-0000-0000-00000000000c', 'Айгуль pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000c5', '09100000-0000-0000-0000-00000000000c', 'Бекзат pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000c6', '09100000-0000-0000-0000-00000000000c', 'Вера pgtap-091', 'manager'),
  ('09100000-0000-0000-0000-0000000000c7', '09100000-0000-0000-0000-00000000000c', 'Гульнар pgtap-091', 'secretary'),
  ('09100000-0000-0000-0000-0000000000c8', '09100000-0000-0000-0000-00000000000c', 'Дана pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000c9', '09100000-0000-0000-0000-00000000000c', 'Ерлан pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000d1', '09100000-0000-0000-0000-00000000000d', 'Директор pgtap-091 D', 'director'),
  ('09100000-0000-0000-0000-0000000000d2', '09100000-0000-0000-0000-00000000000d', 'Жанар pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000d3', '09100000-0000-0000-0000-00000000000d', 'Зарина pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000d4', '09100000-0000-0000-0000-00000000000d', 'Ильяс pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000e1', '09100000-0000-0000-0000-00000000000e', 'Директор pgtap-091 E', 'director'),
  ('09100000-0000-0000-0000-0000000000e2', '09100000-0000-0000-0000-00000000000e', 'Ержан pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000e3', '09100000-0000-0000-0000-00000000000e', 'Карим pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000e4', '09100000-0000-0000-0000-00000000000e', 'Лаура pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000f1', '09100000-0000-0000-0000-00000000000f', 'Директор pgtap-091 F', 'director'),
  ('09100000-0000-0000-0000-0000000000f2', '09100000-0000-0000-0000-00000000000f', 'Нурлан pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000f3', '09100000-0000-0000-0000-00000000000f', 'Фарид pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000f4', '09100000-0000-0000-0000-00000000000f', 'Сауле pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000f5', '09100000-0000-0000-0000-00000000000f', 'Олжас pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000f6', '09100000-0000-0000-0000-00000000000f', 'Тимур pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000f7', '09100000-0000-0000-0000-00000000000f', 'Света pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000000f8', '09100000-0000-0000-0000-00000000000f', 'Роза pgtap-091', 'employee'),
  ('09100000-0000-0000-0000-0000000001f1', '09100000-0000-0000-0000-0000000001f0', 'Директор pgtap-091 F2', 'director'),
  ('09100000-0000-0000-0000-0000000001f2', '09100000-0000-0000-0000-0000000001f0', 'Павел pgtap-091', 'employee');
-- B: sixty-one people for the limit of open codes
insert into p091
select ('09100000-0000-0000-0000-00000000b' || lpad(i::text, 3, '0'))::uuid, '09100000-0000-0000-0000-00000000000b',
       'Человек ' || i || ' pgtap-091', 'employee'
  from generate_series(1, 61) i;
-- G: a hundred people, none with pushes
insert into p091
select ('09100000-0000-0000-0000-000000001' || lpad(i::text, 3, '0'))::uuid, '09100000-0000-0000-0000-000000000100',
       'Г' || lpad(i::text, 3, '0') || ' pgtap-091', 'employee'
  from generate_series(1, 100) i;

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', p.id, 'authenticated', 'authenticated',
       'pgtap-091-' || right(p.id::text, 4) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from p091 p;

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at)
select p.id, p.company_id, p.full_name, p.role, true, 'active', now() - interval '60 days'
  from p091 p;

-- A: Марат heads the department of Арман
insert into departments (id, company_id, name, head_id) values
  ('09100000-0000-0000-0000-0000000000ad', '09100000-0000-0000-0000-00000000000a', 'Отдел pgtap-091',
   '09100000-0000-0000-0000-0000000000a7');
update profiles set department_id = '09100000-0000-0000-0000-0000000000ad'
 where id in ('09100000-0000-0000-0000-0000000000a7', '09100000-0000-0000-0000-0000000000a3');

-- ---------------------------------------------------------------------------
-- 1. Sign-in by code
-- ---------------------------------------------------------------------------
insert into r091 values ('issue', issue_login_code('09100000-0000-0000-0000-0000000000a2',
                                                   '09100000-0000-0000-0000-0000000000a1', 'pgtap-091-live2')::text);
select is((select (v::json ->> 'expires_at')::timestamptz from r091 where k = 'issue'), now() + interval '60 minutes',
          'a code issued without a term of its own lives an hour');

-- the codes a person may still hold: expired, used, replaced by a newer one
insert into login_codes (company_id, user_id, issued_by, code_hash, issued_at, expires_at) values
  ('09100000-0000-0000-0000-00000000000a', '09100000-0000-0000-0000-0000000000a3', '09100000-0000-0000-0000-0000000000a1',
   'pgtap-091-expired', now() - interval '2 hours', now() - interval '1 hour');
insert into login_codes (company_id, user_id, issued_by, code_hash, issued_at, expires_at, used_at) values
  ('09100000-0000-0000-0000-00000000000a', '09100000-0000-0000-0000-0000000000a5', '09100000-0000-0000-0000-0000000000a1',
   'pgtap-091-used', now() - interval '40 minutes', now() + interval '20 minutes', now() - interval '30 minutes');
select issue_login_code('09100000-0000-0000-0000-0000000000a4', '09100000-0000-0000-0000-0000000000a1', 'pgtap-091-old');
select issue_login_code('09100000-0000-0000-0000-0000000000a4', '09100000-0000-0000-0000-0000000000a1', 'pgtap-091-new');

insert into r091 values ('unknown', redeem_login_code('pgtap-091-never', 'pgtap-091-ip-stale')::text);
insert into r091 values ('expired', redeem_login_code('pgtap-091-expired', 'pgtap-091-ip-stale')::text);
insert into r091 values ('used', redeem_login_code('pgtap-091-used', 'pgtap-091-ip-stale')::text);
insert into r091 values ('replaced', redeem_login_code('pgtap-091-old', 'pgtap-091-ip-stale')::text);
select is((select v::jsonb from r091 where k = 'unknown'), '{"ok": false, "error": "bad_code"}'::jsonb,
          'a code never issued: bad_code');
select is((select string_agg(k || '=' || (v = (select v from r091 where k = 'unknown'))::text, ', ' order by k)
             from r091 where k in ('expired', 'used', 'replaced')),
          'expired=true, replaced=true, used=true',
          'an expired, a used and a replaced code answer word for word as a code never issued');
select is((select (count(*) filter (where stale)) || '/' || (count(*) filter (where not stale))
             from login_attempts where ip_hash = 'pgtap-091-ip-stale'),
          '3/1', 'the three are kept as stale, the code never issued as a guess');
select is(redeem_login_code('pgtap-091-new', 'pgtap-091-ip-stale') ->> 'user_id', '09100000-0000-0000-0000-0000000000a4',
          'the newer code opens from the same address');

-- the address: forty guesses in fifteen minutes; twenty old codes are free, past twenty they count
-- as guesses (all well inside the quarter, outside the busy base's ten minutes)
insert into login_attempts (ip_hash, device, ok, stale, at)
select 'pgtap-091-ip-office', null, false, false, now() - interval '12 minutes' from generate_series(1, 39)
union all
select 'pgtap-091-ip-office', null, false, true, now() - interval '12 minutes' from generate_series(1, 20);
select is(redeem_login_code('pgtap-091-never', 'pgtap-091-ip-office') ->> 'error', 'bad_code',
          'thirty-nine guesses and twenty old codes from one address: it still tries');
select is(redeem_login_code('pgtap-091-live2', 'pgtap-091-ip-office') ->> 'error', 'too_many',
          'the fortieth guess closes it, for a right code too');
insert into login_attempts (ip_hash, device, ok, stale, at)
select 'pgtap-091-ip-hall', null, false, true, now() - interval '12 minutes' from generate_series(1, 59);
select is(redeem_login_code('pgtap-091-live2', 'pgtap-091-ip-hall') ->> 'user_id', '09100000-0000-0000-0000-0000000000a2',
          'fifty-nine old codes from one address in fifteen minutes — twenty free, thirty-nine counted: it still opens');

-- one address sending one old code over and over: sixty misses — twenty free, forty counted — and
-- then it is shut like any guesser
insert into r091
select 'flood', (count(*) filter (where x.r ->> 'error' = 'bad_code')) || ' bad_code, ' ||
                (count(*) filter (where x.r ->> 'error' = 'too_many')) || ' too_many'
  from (select redeem_login_code('pgtap-091-old', 'pgtap-091-ip-flood') as r from generate_series(1, 100)) x;
select is((select v from r091 where k = 'flood') || ', ' ||
          (select count(*) from login_attempts where ip_hash = 'pgtap-091-ip-flood' and stale) || ' stale',
          '60 bad_code, 40 too_many, 60 stale',
          'a hundred tries of one old code from one address: sixty pass as misses, the rest are refused');

-- old codes never make the base busy: 250 of them in ten minutes across the base, and an office whose
-- one typo of the day was three hours ago still gets in with its right code
select issue_login_code('09100000-0000-0000-0000-0000000000a8', '09100000-0000-0000-0000-0000000000a1', 'pgtap-091-live8');
insert into login_attempts (ip_hash, device, ok, stale, at)
values ('pgtap-091-ip-typo', null, false, false, now() - interval '3 hours');
insert into login_attempts (ip_hash, device, ok, stale)
select 'pgtap-091-ip-old-' || i, null, false, true from generate_series(1, 250) i;
select is(redeem_login_code('pgtap-091-live8', 'pgtap-091-ip-typo') ->> 'user_id', '09100000-0000-0000-0000-0000000000a8',
          'old codes are no busy base: the office with one typo of the day gets in');

-- the device: ten misses of any kind, as before
select issue_login_code('09100000-0000-0000-0000-0000000000a6', '09100000-0000-0000-0000-0000000000a1', 'pgtap-091-live6');
insert into login_attempts (ip_hash, device, ok, stale, at)
select 'pgtap-091-ip-d' || i, 'pgtap-091-device', false, true, now() - interval '12 minutes' from generate_series(1, 10) i;
select is(redeem_login_code('pgtap-091-live6', 'pgtap-091-ip-phone', 'pgtap-091-device') ->> 'error', 'too_many',
          'ten misses on one device close it, old codes among them');

-- the busy base: guesses across the base; an address with a miss of the day — an old code too — waits
insert into login_attempts (ip_hash, device, ok, stale, at)
values ('pgtap-091-ip-yesterday', null, false, true, now() - interval '20 hours');
insert into login_attempts (ip_hash, device, ok)
select 'pgtap-091-crowd-' || i, null, false from generate_series(1, 250) i;
select is(redeem_login_code('pgtap-091-live6', 'pgtap-091-ip-yesterday') ->> 'error', 'too_many',
          'a busy base: an address whose one miss of the day was an old code waits, as any address with a miss');
select is(redeem_login_code('pgtap-091-live6', 'pgtap-091-ip-clean') ->> 'user_id', '09100000-0000-0000-0000-0000000000a6',
          'and a clean address gets in');

-- sixty open codes a company
select lives_ok(
  $$ select issue_login_code(('09100000-0000-0000-0000-00000000b' || lpad(i::text, 3, '0'))::uuid,
                             '09100000-0000-0000-0000-0000000000b1', 'pgtap-091-b-' || i)
       from generate_series(1, 60) i $$,
  'sixty open codes in one company: each is issued');
select throws_ok(
  $$ select issue_login_code('09100000-0000-0000-0000-00000000b061', '09100000-0000-0000-0000-0000000000b1', 'pgtap-091-b-61') $$,
  'P0001', 'too_many_codes', 'the sixty-first, while the sixty are open: refused');
select lives_ok(
  $$ select issue_login_code('09100000-0000-0000-0000-00000000b001', '09100000-0000-0000-0000-0000000000b1', 'pgtap-091-b-1-again') $$,
  'a new code for one of the sixty: issued, it replaces hers');
select is((select count(*)::int from login_codes
            where company_id = '09100000-0000-0000-0000-00000000000b' and used_at is null and cancelled_at is null),
          60, 'and the company holds sixty open codes still');

select ok(
  (select bool_and(not has_function_privilege('authenticated', f, 'execute')
                   and not has_function_privilege('anon', f, 'execute')
                   and has_function_privilege('service_role', f, 'execute'))
     from unnest(array['redeem_login_code(text, text, text, uuid, text)',
                       'issue_login_code(uuid, uuid, text, integer, uuid)']) f),
  'the code''s two functions stay the service''s only');
select ok(
  (select is_nullable = 'NO' and column_default = 'false'
     from information_schema.columns
    where table_schema = 'public' and table_name = 'login_attempts' and column_name = 'stale')
  and pg_get_indexdef('public.login_codes_hash'::regclass) = 'CREATE INDEX login_codes_hash ON public.login_codes USING btree (code_hash)',
  'login_attempts.stale is false unless said; the look-up of a code has its index');

-- the first sign-in: a code taken stamps it, once
select is(
  (select string_agg(split_part(full_name, ' ', 1) || ':' ||
                     case when first_seen_at is null then 'never' when first_seen_at = now() then 'now' else 'other' end,
                     ', ' order by full_name)
     from profiles where id in ('09100000-0000-0000-0000-0000000000a2', '09100000-0000-0000-0000-0000000000a3',
                                '09100000-0000-0000-0000-0000000000a4', '09100000-0000-0000-0000-0000000000a6')),
  'Айжан:now, Алия:now, Арман:never, Асель:now',
  'a code taken stamps the first sign-in; a code that never opened stamps nothing'
);
-- Азамат signed in ten days ago; today he takes a code again
update profiles set first_seen_at = now() - interval '10 days' where id = '09100000-0000-0000-0000-0000000000a5';
select issue_login_code('09100000-0000-0000-0000-0000000000a5', '09100000-0000-0000-0000-0000000000a1', 'pgtap-091-live5');
insert into r091 values ('again', redeem_login_code('pgtap-091-live5', 'pgtap-091-ip-again')::text);
select is((select v::json ->> 'user_id' from r091 where k = 'again') || ' ' ||
          (select (first_seen_at = now() - interval '10 days')::text from profiles where id = '09100000-0000-0000-0000-0000000000a5'),
          '09100000-0000-0000-0000-0000000000a5 true',
          'a later sign-in by code gets in and moves nothing');
select throws_ok(
  $$ update profiles set first_seen_at = now() where id = '09100000-0000-0000-0000-0000000000a5' $$,
  'P0001', 'forbidden_field_update', 'nobody moves a stamp, the service included');
select throws_ok(
  $$ update profiles set first_seen_at = null where id = '09100000-0000-0000-0000-0000000000a5' $$,
  'P0001', 'forbidden_field_update', 'nor clears it');

set local role authenticated;
set local request.jwt.claims = '{"sub":"09100000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ update profiles set first_seen_at = now() - interval '1 year' where id = '09100000-0000-0000-0000-0000000000a2' $$,
  'P0001', 'forbidden_field_update', 'a person does not move her own stamp');
set local request.jwt.claims = '{"sub":"09100000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok(
  $$ update profiles set first_seen_at = now() - interval '1 year' where id = '09100000-0000-0000-0000-0000000000a3' $$,
  'P0001', 'forbidden_field_update', 'nor sets one she has not got');
set local request.jwt.claims = '{"sub":"09100000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ update profiles set first_seen_at = now() - interval '1 year' where id = '09100000-0000-0000-0000-0000000000a3' $$,
  'P0001', 'forbidden_field_update', 'the director does not set a person''s stamp');
set local request.jwt.claims = '{"sub":"09100000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select throws_ok(
  $$ update profiles set first_seen_at = now() - interval '1 year' where id = '09100000-0000-0000-0000-0000000000a3' $$,
  'P0001', 'forbidden_field_update', 'nor does the head of her department');
reset role;
set local request.jwt.claims = '{}';

-- ---------------------------------------------------------------------------
-- 2. «Уведомления не доходят»: one push a run to each director
-- ---------------------------------------------------------------------------
-- C: the second director has the team's signals off; four people have no pushes, one push failed
insert into notification_prefs (user_id, company_id, prefs)
values ('09100000-0000-0000-0000-0000000000c2', '09100000-0000-0000-0000-00000000000c', '{"modes": {"team": "off"}}');
insert into notification_deliveries (company_id, user_id, event_kind, meta, status, attempts, last_error, created_at)
select p.company_id, p.id, 'task_sent', '{"title": "pgtap-091 не дошло"}', 'failed', 3,
       case when p.id = '09100000-0000-0000-0000-0000000000c8' then 'push 500' else 'no_subscription' end,
       now() - interval '1 hour'
  from p091 p
 where p.id in ('09100000-0000-0000-0000-0000000000c4', '09100000-0000-0000-0000-0000000000c5',
                '09100000-0000-0000-0000-0000000000c6', '09100000-0000-0000-0000-0000000000c7',
                '09100000-0000-0000-0000-0000000000c8',
                -- D: three without pushes
                '09100000-0000-0000-0000-0000000000d2', '09100000-0000-0000-0000-0000000000d3',
                '09100000-0000-0000-0000-0000000000d4',
                -- E: one told last week by a push of one person, two whose push failed
                '09100000-0000-0000-0000-0000000000e2', '09100000-0000-0000-0000-0000000000e3',
                '09100000-0000-0000-0000-0000000000e4');
update notification_deliveries set last_error = 'push 410'
 where user_id in ('09100000-0000-0000-0000-0000000000e3', '09100000-0000-0000-0000-0000000000e4')
   and meta ->> 'title' = 'pgtap-091 не дошло';
insert into notification_deliveries (company_id, user_id, event_kind, meta, created_at)
values ('09100000-0000-0000-0000-00000000000e', '09100000-0000-0000-0000-0000000000e1', 'team_channel',
        '{"title": "Уведомления не доходят · Ержан", "person_id": "09100000-0000-0000-0000-0000000000e2"}',
        now() - interval '2 days');
-- G: a hundred without pushes
insert into notification_deliveries (company_id, user_id, event_kind, meta, status, attempts, last_error, created_at)
select p.company_id, p.id, 'task_sent', '{"title": "pgtap-091 не дошло"}', 'failed', 3, 'no_subscription', now() - interval '1 hour'
  from p091 p
 where p.company_id = '09100000-0000-0000-0000-000000000100' and p.role = 'employee';

select team_channel_alerts_due(now());

select is((select count(*) filter (where user_id = '09100000-0000-0000-0000-0000000000c1') || '/' ||
                  count(*) filter (where user_id = '09100000-0000-0000-0000-0000000000c2')
             from notification_deliveries
            where event_kind = 'team_channel' and company_id = '09100000-0000-0000-0000-00000000000c'),
          '1/0', 'five people of one company: one push to the director, none to the one who switched the team''s signals off');
select is((select meta ->> 'title' from notification_deliveries
            where event_kind = 'team_channel' and user_id = '09100000-0000-0000-0000-0000000000c1'),
          'Уведомления не доходят до 5 человек', 'the title says how many');
select is((select meta ->> 'body' from notification_deliveries
            where event_kind = 'team_channel' and user_id = '09100000-0000-0000-0000-0000000000c1'),
          'Айгуль, Бекзат, Вера и ещё 2 — у 4 не включены, у 1 пуш не прошёл',
          'the body: the first three by name, how many more, and why');
select is((select row(meta ->> 'url', meta ->> 'tag', meta ? 'person_id')::text || ' ' || (meta -> 'person_ids')::text
             from notification_deliveries
            where event_kind = 'team_channel' and user_id = '09100000-0000-0000-0000-0000000000c1'),
          '(/people,team:channel,f) ["09100000-0000-0000-0000-0000000000c4", "09100000-0000-0000-0000-0000000000c5", '
          || '"09100000-0000-0000-0000-0000000000c6", "09100000-0000-0000-0000-0000000000c7", "09100000-0000-0000-0000-0000000000c8"]',
          'to the team, under one tag, naming all five');
select is((select (meta ->> 'title') || ' | ' || (meta ->> 'body') from notification_deliveries
            where event_kind = 'team_channel' and user_id = '09100000-0000-0000-0000-0000000000d1'),
          'Уведомления не включены у 3 человек | Жанар, Зарина, Ильяс — задачи увидят, только открыв Pulse',
          'all without pushes: «не включены»');
select is((select (meta ->> 'title') || ' | ' || (meta ->> 'body') || ' | ' || (meta -> 'person_ids')::text
             from notification_deliveries
            where event_kind = 'team_channel' and user_id = '09100000-0000-0000-0000-0000000000e1' and meta ? 'person_ids'),
          'Уведомления не доходят до 2 человек | Карим, Лаура — пуш не прошёл, пусть откроют Pulse и включат уведомления заново | '
          || '["09100000-0000-0000-0000-0000000000e3", "09100000-0000-0000-0000-0000000000e4"]',
          'all failed pushes: «не прошёл»; the one told this week by a push of one person is not named again');
select is((select string_agg(jsonb_array_length(meta -> 'person_ids') || ' ids, ' || (meta ->> 'person_count') || ' people | '
                             || (meta ->> 'title') || ' | ' || (meta ->> 'body'), '; ')
             from notification_deliveries
            where event_kind = 'team_channel' and company_id = '09100000-0000-0000-0000-000000000100'),
          '20 ids, 100 people | Уведомления не включены у 100 человек | Г001, Г002, Г003 и ещё 97 — задачи увидят, только открыв Pulse',
          'a hundred people: one push, twenty of them by id, all of them by number');
select cmp_ok((select octet_length(meta::text) from notification_deliveries
                where event_kind = 'team_channel' and company_id = '09100000-0000-0000-0000-000000000100'),
              '<', 1200, 'and the push stays small, whatever the number (a Web Push holds about 4 KB)');

select team_channel_alerts_due(now());
select is((select count(*)::int from notification_deliveries
            where event_kind = 'team_channel'
              and company_id in ('09100000-0000-0000-0000-00000000000c', '09100000-0000-0000-0000-00000000000d',
                                 '09100000-0000-0000-0000-00000000000e')),
          4, 'the run again: nothing more');
select is((select count(*)::int from notification_deliveries
            where event_kind = 'team_channel' and company_id = '09100000-0000-0000-0000-000000000100'),
          1, 'nor for the eighty counted but not named: the push told them by its number');

-- one more person in C later: a push of one person, by name, as before
insert into notification_deliveries (company_id, user_id, event_kind, meta, status, attempts, last_error, created_at)
values ('09100000-0000-0000-0000-00000000000c', '09100000-0000-0000-0000-0000000000c9', 'task_sent',
        '{"title": "pgtap-091 не дошло"}', 'failed', 3, 'no_subscription', now() - interval '30 minutes');
select team_channel_alerts_due(now());
select is((select string_agg(concat_ws(' | ', meta ->> 'title', meta ->> 'body', meta ->> 'url', meta ->> 'tag',
                                       meta ->> 'person_id', (meta -> 'person_ids')::text), '; ')
             from notification_deliveries
            where event_kind = 'team_channel' and company_id = '09100000-0000-0000-0000-00000000000c' and meta ? 'person_id'),
          'Уведомления не доходят · Ерлан | Уведомления не включены — задачи увидит, только открыв Pulse. Карточка → «Прислать проверку» | '
          || '/people/09100000-0000-0000-0000-0000000000c9/edit | team:09100000-0000-0000-0000-0000000000c9 | '
          || '09100000-0000-0000-0000-0000000000c9 | ["09100000-0000-0000-0000-0000000000c9"]',
          'one person: by name, to the card, the five of the first push not named again');

-- the digest of D's director: the push of three people and a refusal
insert into notification_deliveries (company_id, user_id, event_kind, meta) values
  ('09100000-0000-0000-0000-00000000000d', '09100000-0000-0000-0000-0000000000d1', 'declined', '{"title": "pgtap-091 отказ"}');
update notification_deliveries
   set status = 'queued', mode = 'digest', held = null, claimed_at = null, deliver_after = '2026-12-01 05:59+00'
 where user_id = '09100000-0000-0000-0000-0000000000d1';
select director_digests_due('2026-12-01 06:00+00');
select is((select split_part(meta ->> 'body', E'\n', 1) from notification_deliveries
            where user_id = '09100000-0000-0000-0000-0000000000d1' and event_kind = 'digest'),
          '1 отказ · без уведомлений: 3', 'the digest counts the people of the push, not the push');

-- ---------------------------------------------------------------------------
-- 3. The daily report waits for the first sign-in
-- ---------------------------------------------------------------------------
-- Нурлан has never signed in; Фарид signed in (a password) the day before yesterday; Сауле took a
-- code five days ago and signed in again today; Олжас is of old — stamped long ago — and handed in a
-- report five days ago; Тимур signed in for the first time today; Света has only a session of the
-- day before yesterday; Роза only a report handed in four days ago. Павел of F2 is of old and handed
-- in a report five days ago. The traces are written straight into the base: the sweep's safety net
-- (first_seen_due) stamps from them
update auth.users set last_sign_in_at = timestamptz '2000-01-01'
 where id in ('09100000-0000-0000-0000-0000000000f1', '09100000-0000-0000-0000-0000000001f1',
              '09100000-0000-0000-0000-0000000001f2');
update profiles set first_seen_at = timestamptz '2000-01-01' where id = '09100000-0000-0000-0000-0000000000f5';
update auth.users set last_sign_in_at = ((select today from d091) - 2 + time '12:00') at time zone 'Asia/Aqtobe'
 where id = '09100000-0000-0000-0000-0000000000f3';
update auth.users set last_sign_in_at = now()
 where id in ('09100000-0000-0000-0000-0000000000f4', '09100000-0000-0000-0000-0000000000f6');
insert into login_codes (company_id, user_id, issued_by, code_hash, issued_at, expires_at, used_at)
select '09100000-0000-0000-0000-00000000000f', '09100000-0000-0000-0000-0000000000f4', '09100000-0000-0000-0000-0000000000f1',
       'pgtap-091-f4', (today - 5 + time '11:55') at time zone 'Asia/Aqtobe', (today - 5 + time '12:55') at time zone 'Asia/Aqtobe',
       (today - 5 + time '12:00') at time zone 'Asia/Aqtobe'
  from d091;
insert into auth.sessions (id, user_id, created_at, updated_at)
select '09100000-0000-0000-0000-0000000005f7', '09100000-0000-0000-0000-0000000000f7',
       (today - 2 + time '12:00') at time zone 'Asia/Aqtobe', now()
  from d091;
insert into daily_reports (company_id, user_id, report_date, status, arrived_at, left_at, summary, submitted_at)
select r.company_id, r.user_id, d.today - r.back, 'submitted',
       (d.today - r.back + time '09:00') at time zone 'Asia/Aqtobe', (d.today - r.back + time '18:00') at time zone 'Asia/Aqtobe',
       'pgtap-091', (d.today - r.back + time '18:05') at time zone 'Asia/Aqtobe'
  from d091 d,
       (values ('09100000-0000-0000-0000-00000000000f'::uuid, '09100000-0000-0000-0000-0000000000f5'::uuid, 5),
               ('09100000-0000-0000-0000-00000000000f'::uuid, '09100000-0000-0000-0000-0000000000f8'::uuid, 4),
               ('09100000-0000-0000-0000-0000000001f0'::uuid, '09100000-0000-0000-0000-0000000001f2'::uuid, 5)) r(company_id, user_id, back);
-- a «не сдан» of Нурлан written before D-266: it stays, and counts as written
insert into daily_reports (company_id, user_id, report_date, status)
select '09100000-0000-0000-0000-00000000000f', '09100000-0000-0000-0000-0000000000f2', today - 5, 'missed' from d091;

-- the sweep's safety net: the stamps from the traces, in days from today
select first_seen_due(now());
select is(
  (select string_agg(split_part(p.full_name, ' ', 1) || ':' ||
                     case when p.first_seen_at is null then 'never'
                          when p.first_seen_at < timestamptz '2001-01-01' then 'long ago'
                          else ((p.first_seen_at at time zone 'Asia/Aqtobe')::date - d.today)::text end,
                     ', ' order by p.full_name)
     from profiles p cross join d091 d
    where p.company_id = '09100000-0000-0000-0000-00000000000f' and p.role = 'employee'),
  'Нурлан:never, Олжас:long ago, Роза:-4, Сауле:-5, Света:-2, Тимур:0, Фарид:-2',
  'the safety net stamps the earliest trace — a password sign-in, a session, a code taken, a report — and leaves a stamp as it was'
);

-- from when, in days from the start of today
select is(
  (select string_agg(split_part(p.full_name, ' ', 1) || ':' ||
                     case when s = 'infinity' then 'never'
                          when s = p.created_at then 'joined'
                          else (extract(epoch from s - (d.today::timestamp at time zone 'Asia/Aqtobe')) / 86400)::int::text end,
                     ', ' order by p.full_name)
     from profiles p
     cross join d091 d
     cross join lateral daily_report_since(p.first_seen_at, p.created_at) s
    where p.company_id = '09100000-0000-0000-0000-00000000000f' and p.role = 'employee'),
  'Нурлан:never, Олжас:joined, Роза:-3, Сауле:-4, Света:-1, Тимур:1, Фарид:-1',
  'from the day after the first sign-in, never before joining, never without one'
);

-- the screens, before the morning tick
set local role authenticated;
set local request.jwt.claims = '{"sub":"09100000-0000-0000-0000-0000000000f1","role":"authenticated"}';
insert into rj091 select 'day -2', team_daily_report_day(today - 2) from d091;
insert into rj091 select 'day 0', team_daily_report_day(today) from d091;
insert into rj091 select 'period', team_daily_report_period(today - 6, today) from d091;
insert into rj091 values ('feed', team_daily_reports_feed());
reset role;
set local request.jwt.claims = '{}';

select is(
  (select string_agg(split_part(e ->> 'full_name', ' ', 1) || ':' || (e ->> 'state'), ', ' order by e ->> 'full_name')
     from jsonb_array_elements((select v from rj091 where k = 'day -2') -> 'rows') e),
  'Нурлан:off, Олжас:missed, Роза:missed, Сауле:missed, Света:off, Тимур:off, Фарид:off',
  'the day before yesterday: not due from those who had not signed in before it'
);
select is(
  (select string_agg(split_part(e ->> 'full_name', ' ', 1) || ':' || (e ->> 'state'), ', ' order by e ->> 'full_name')
     from jsonb_array_elements((select v from rj091 where k = 'day 0') -> 'rows') e),
  'Нурлан:off, Олжас:pending, Роза:pending, Сауле:pending, Света:pending, Тимур:off, Фарид:pending',
  'today: not from the one who has never signed in, nor from the one who signed in today'
);
select is(
  (select string_agg(split_part(e ->> 'full_name', ' ', 1) || ':' || (e ->> 'workdays') || '/' || (e ->> 'missed'), ', '
                     order by e ->> 'full_name')
     from jsonb_array_elements((select v from rj091 where k = 'period') -> 'rows') e),
  'Нурлан:1/1, Олжас:7/2, Роза:5/2, Сауле:5/2, Света:2/1, Тимур:0/0, Фарид:2/1',
  'the week: the days due and missed count from the day after the first sign-in; a day with a row counts as written — '
  || 'Роза''s report of her first day, Нурлан''s old «не сдан»'
);
select is(
  (select string_agg((d.today - (x ->> 'date')::date) || ':' ||
                     (select string_agg(split_part(m ->> 'full_name', ' ', 1), ',' order by m ->> 'full_name')
                        from jsonb_array_elements(x -> 'missed_people') m),
                     ' | ' order by x ->> 'date')
     from jsonb_array_elements((select v from rj091 where k = 'feed') -> 'days') x, d091 d
    where jsonb_array_length(x -> 'missed_people') > 0),
  '5:Нурлан | 2:Олжас,Роза,Сауле | 1:Олжас,Роза,Сауле,Света,Фарид',
  'the feed: «без отчёта» only those who were expected, and the «не сдан» written before'
);

-- the morning tick of today
select daily_reports_due_missed(((select today from d091) + time '09:00') at time zone 'Asia/Aqtobe');
select is(
  (select string_agg(split_part(p.full_name, ' ', 1) || ':' || (d.today - r.report_date), ', ' order by p.full_name, r.report_date)
     from daily_reports r join profiles p on p.id = r.user_id, d091 d
    where r.company_id = '09100000-0000-0000-0000-00000000000f' and r.status = 'missed'
      and r.report_date between d.today - 2 and d.today - 1),
  'Олжас:2, Олжас:1, Роза:2, Роза:1, Сауле:2, Сауле:1, Света:1, Фарид:1',
  'the tick writes «не сдан» only for the days after the first sign-in: none for the one who has never signed in'
);
select is(
  (select string_agg(split_part(p.full_name, ' ', 1) || ':' || t.amount, ', ' order by p.full_name, t.amount)
     from point_transactions t join profiles p on p.id = t.user_id
    where t.company_id = '09100000-0000-0000-0000-00000000000f' and t.rule_code = 'daily_report_missed'),
  'Олжас:-10, Олжас:-10, Роза:-10, Роза:-10',
  'the company''s own fine, for those who have handed in a report before (D-155), as before'
);
select is(
  (select count(*)::int from daily_reports where company_id = '09100000-0000-0000-0000-0000000001f0' and status = 'missed')
  || '/' ||
  (select count(*)::int from point_transactions where company_id = '09100000-0000-0000-0000-0000000001f0' and rule_code = 'daily_report_missed'),
  '1/0', 'a company without a fine of its own: «не сдан» is written, nothing is taken'
);

-- the evening reminder
select daily_report_reminders_due(((select today from d091) + time '18:05') at time zone 'Asia/Aqtobe');
select is(
  (select string_agg(split_part(p.full_name, ' ', 1), ', ' order by p.full_name)
     from notification_deliveries n join profiles p on p.id = n.user_id
    where n.company_id = '09100000-0000-0000-0000-00000000000f' and n.event_kind = 'daily_report_remind'),
  'Олжас, Роза, Сауле, Света, Фарид',
  '«Сдайте отчёт за день»: not to the one who has never signed in, nor to the one who signed in today'
);

-- «Напомнить» by the director: Нурлан has never signed in, Фарид got the evening's reminder, Тимур
-- signed in for the first time today — his report is expected from tomorrow
set local role authenticated;
set local request.jwt.claims = '{"sub":"09100000-0000-0000-0000-0000000000f1","role":"authenticated"}';
insert into rj091 values ('remind', remind_daily_report(array['09100000-0000-0000-0000-0000000000f2',
                                                              '09100000-0000-0000-0000-0000000000f3',
                                                              '09100000-0000-0000-0000-0000000000f6']::uuid[]));
reset role;
set local request.jwt.claims = '{}';
select is(
  (select (v -> 'reminded')::text || ' ' || (v -> 'skipped')::text from rj091 where k = 'remind'),
  '[] [{"reason": "not_signed_in", "user_id": "09100000-0000-0000-0000-0000000000f2"}, '
  || '{"reason": "already", "user_id": "09100000-0000-0000-0000-0000000000f3"}, '
  || '{"reason": "first_day", "user_id": "09100000-0000-0000-0000-0000000000f6"}]',
  '«Напомнить» by the rule of the sweep: not whoever has never signed in, nor whoever signed in for the first time today'
);

-- the fine said in advance
set local role authenticated;
set local request.jwt.claims = '{"sub":"09100000-0000-0000-0000-0000000000f5","role":"authenticated"}';
insert into rj091 values ('my F', my_daily_report());
set local request.jwt.claims = '{"sub":"09100000-0000-0000-0000-0000000001f2","role":"authenticated"}';
insert into rj091 values ('my F2', my_daily_report());
reset role;
set local request.jwt.claims = '{}';
select is((select v -> 'points' ->> 'penalty' from rj091 where k = 'my F'), '10',
          'the report screen says the company''s own fine');
select is((select v -> 'points' ->> 'penalty' from rj091 where k = 'my F2'), '0',
          'and no fine where the company has none of its own');

select ok(
  (select bool_and(not has_function_privilege('authenticated', f, 'execute')
                   and not has_function_privilege('anon', f, 'execute'))
     from unnest(array['daily_report_since(timestamptz, timestamptz)', 'first_seen_trace(uuid)']) f),
  'daily_report_since and first_seen_trace are no functions of the API'
);
select ok(
  (select bool_and(has_function_privilege('authenticated', f, 'execute')
                   and not has_function_privilege('anon', f, 'execute')
                   and has_function_privilege('service_role', f, 'execute'))
     from unnest(array['team_daily_report_day(date)', 'team_daily_report_period(date, date)',
                       'team_daily_reports_feed(date, integer, uuid, text, boolean)', 'my_daily_report(date)',
                       'remind_daily_report(uuid[], uuid)']) f),
  'the screens and «Напомнить» stay a signed-in caller''s, as before'
);
select ok(
  (select bool_and(not has_function_privilege('authenticated', f, 'execute')
                   and not has_function_privilege('anon', f, 'execute')
                   and has_function_privilege('service_role', f, 'execute'))
     from unnest(array['daily_reports_due_missed(timestamptz)', 'daily_report_reminders_due(timestamptz)',
                       'team_channel_alerts_due(timestamptz)', 'director_digests_due(timestamptz)',
                       'first_seen_due(timestamptz)']) f),
  'the ticks stay the sweep''s only, as before, and the stamps'' safety net is the sweep''s'
);

select * from finish();
rollback;
