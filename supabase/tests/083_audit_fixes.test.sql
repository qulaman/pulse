-- The 2026-12-04 review, the base's part (20261204130000_audit_fixes.sql): who reads a repeating rule,
-- a line's cursor and time, a device's address and who writes devices, what `voice` takes and who
-- writes into it, the table privileges of the API roles, the code sign-in limits, the console's
-- «Удалить задачу» and its export by key, the paid settings, the departments' figures, the indexes.
-- Own fixtures: company A — director DA (a1), head M (a2) of «Отдел» D1 with employee E1 (a3), employee
-- E2 (a4) without a department, the wall TV (a5), secretary SC (a6). Company B — director DB (b1) with
-- the developers' tools on, employee EB (b2), later in «Отдел B» D2. An operator O for the console.
-- Dev data never leans in.
begin;
select plan(99);

set local request.jwt.claims = '{}';

insert into companies (id, name, settings) values
  ('08300000-0000-0000-0000-000000000a00', 'pgtap-083 A',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "departments": {"overdue_days": 1}}'::jsonb),
  ('08300000-0000-0000-0000-000000000b00', 'pgtap-083 B',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "dev_tools": true}'::jsonb);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-083-' || right(u.id::text, 3) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '08300000-0000-0000-0000-0000000000a1', '08300000-0000-0000-0000-0000000000a2', '08300000-0000-0000-0000-0000000000a3',
    '08300000-0000-0000-0000-0000000000a4', '08300000-0000-0000-0000-0000000000a5', '08300000-0000-0000-0000-0000000000a6',
    '08300000-0000-0000-0000-0000000000b1', '08300000-0000-0000-0000-0000000000b2', '08300000-0000-0000-0000-0000000000f1'
  ]::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('08300000-0000-0000-0000-0000000000a1', '08300000-0000-0000-0000-000000000a00', 'Директор pgtap-083', 'director', true, 'active', now() - interval '1 hour'),
  ('08300000-0000-0000-0000-0000000000a2', '08300000-0000-0000-0000-000000000a00', 'Марат pgtap-083', 'manager', true, 'active', now()),
  ('08300000-0000-0000-0000-0000000000a3', '08300000-0000-0000-0000-000000000a00', 'Айгуль pgtap-083', 'employee', true, 'active', now()),
  ('08300000-0000-0000-0000-0000000000a4', '08300000-0000-0000-0000-000000000a00', 'Стас pgtap-083', 'employee', true, 'active', now()),
  ('08300000-0000-0000-0000-0000000000a5', '08300000-0000-0000-0000-000000000a00', 'Стена pgtap-083', 'tv', true, 'active', now()),
  ('08300000-0000-0000-0000-0000000000a6', '08300000-0000-0000-0000-000000000a00', 'Секретарь pgtap-083', 'secretary', true, 'active', now()),
  ('08300000-0000-0000-0000-0000000000b1', '08300000-0000-0000-0000-000000000b00', 'Директор B pgtap-083', 'director', true, 'active', now() - interval '1 hour'),
  ('08300000-0000-0000-0000-0000000000b2', '08300000-0000-0000-0000-000000000b00', 'Ботагоз B pgtap-083', 'employee', true, 'active', now());

insert into departments (id, company_id, name, head_id) values
  ('08300000-0000-0000-0000-0000000000d1', '08300000-0000-0000-0000-000000000a00', 'Отдел pgtap-083', '08300000-0000-0000-0000-0000000000a2');
update profiles set department_id = '08300000-0000-0000-0000-0000000000d1'
 where id in ('08300000-0000-0000-0000-0000000000a2', '08300000-0000-0000-0000-0000000000a3');

create temp table r083 (k text primary key, v jsonb);
grant all on r083 to public;

-- ---------------------------------------------------------------------------
-- 1. Repeating rules: read by whoever reads their work
-- ---------------------------------------------------------------------------
insert into recurrence_rules (id, company_id, author_id, assignee_id, target, title, every, participant_ids, everyone) values
  ('08300000-0000-0000-0000-0000000000e1', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a1',
   '08300000-0000-0000-0000-0000000000a3', 'task', 'R1 Айгуль', 'day', '{}', false),
  ('08300000-0000-0000-0000-0000000000e2', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a1',
   '08300000-0000-0000-0000-0000000000a4', 'task', 'R2 Стас', 'day', '{}', false),
  ('08300000-0000-0000-0000-0000000000e3', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a1',
   null, 'event', 'R3 встреча Стаса', 'week', '{08300000-0000-0000-0000-0000000000a4}', false),
  ('08300000-0000-0000-0000-0000000000e4', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a1',
   null, 'event', 'R4 планёрка всех', 'week', '{}', true),
  ('08300000-0000-0000-0000-0000000000e5', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a1',
   '08300000-0000-0000-0000-0000000000a4', 'task', 'R5 Стас, день — секретарю', 'day', '{}', false),
  ('08300000-0000-0000-0000-0000000000eb', '08300000-0000-0000-0000-000000000b00', '08300000-0000-0000-0000-0000000000b1',
   '08300000-0000-0000-0000-0000000000b2', 'task', 'RB чужая', 'day', '{}', false);
-- a day of R5 that went to the secretary (the rule's person changed since)
insert into tasks (company_id, author_id, assignee_id, title, status, recurrence_rule_id, recurrence_on) values
  ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a1', '08300000-0000-0000-0000-0000000000a6',
   'R5 день', 'sent', '08300000-0000-0000-0000-0000000000e5', current_date);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select string_agg(left(title, 2), ',' order by title) from recurrence_rules), 'R1,R2,R3,R4,R5',
          'the director reads every rule of his company, none of B');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select string_agg(left(title, 2), ',' order by title) from recurrence_rules), 'R1,R4',
          'an employee: the rule of her own task and the series of the whole company — not a colleague''s');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select string_agg(left(title, 2), ',' order by title) from recurrence_rules), 'R2,R3,R4,R5',
          'another employee: his orders, the series he is in, the series of everyone');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select string_agg(left(title, 2), ',' order by title) from recurrence_rules), 'R1,R4',
          'the head: the rules of his people (subordinates), not of a person outside his branch');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select is((select string_agg(left(title, 2), ',' order by title) from recurrence_rules), 'R4,R5',
          'the secretary: the series of everyone and the rule of a day she was given — not the rest');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select is((select count(*)::int from recurrence_rules), 0, 'the wall reads no rule, the series of everyone neither');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is((select string_agg(left(title, 2), ',' order by title) from recurrence_rules), 'RB',
          'company B: its own rule only');
reset role;
set local request.jwt.claims = '{}';

-- ---------------------------------------------------------------------------
-- 2. A line's cursor and time are the base's
-- ---------------------------------------------------------------------------
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('08300000-0000-0000-0000-000000000c01', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a1',
   '08300000-0000-0000-0000-0000000000a3', 'Тред pgtap-083', 'sent');
insert into task_messages (id, company_id, task_id, sender_id, type, content) values
  ('08300000-0000-0000-0000-000000000c11', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-000000000c01',
   '08300000-0000-0000-0000-0000000000a1', 'text', 'первая');

set local role authenticated;
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok(
  $$ insert into task_messages (id, company_id, task_id, sender_id, type, content, seq, created_at)
     values ('08300000-0000-0000-0000-000000000c12', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-000000000c01',
             '08300000-0000-0000-0000-0000000000a3', 'text', 'со своим номером', 9000000000000000000, now() - interval '1 day') $$,
  'a person''s line is written');
reset role;
set local request.jwt.claims = '{}';
select ok((select m.seq < 9000000000000000000
                  and m.seq > (select f.seq from task_messages f where f.id = '08300000-0000-0000-0000-000000000c11')
             from task_messages m where m.id = '08300000-0000-0000-0000-000000000c12'),
          'its cursor is the base''s next number, not the one it carried');
select is((select created_at from task_messages where id = '08300000-0000-0000-0000-000000000c12'), now(),
          'its time is now, not the one it carried');
insert into task_messages (id, company_id, task_id, sender_id, type, content, created_at) values
  ('08300000-0000-0000-0000-000000000c13', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-000000000c01',
   '08300000-0000-0000-0000-0000000000a1', 'system', 'служебная', now() - interval '2 days');
select is((select created_at from task_messages where id = '08300000-0000-0000-0000-000000000c13'), now() - interval '2 days',
          'without a user (the service, a tick) the row is taken as written');
select ok(not has_function_privilege('authenticated', 'task_messages_stamp()', 'execute'),
          'the stamp is no function of the API');

-- ---------------------------------------------------------------------------
-- 3. A device's address is a push service's
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth)
     values ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', 'https://10.0.0.5:8443/x', 'k', 'a') $$,
  '23514', null, 'an address on the inner network: refused');
select throws_ok(
  $$ insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth)
     values ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', 'https://fcm.googleapis.com.example.org/x', 'k', 'a') $$,
  '23514', null, 'a host that only starts like a push service: refused');
select throws_ok(
  $$ insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth)
     values ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', 'http://fcm.googleapis.com/fcm/send/x', 'k', 'a') $$,
  '23514', null, 'not https: refused');
select throws_ok(
  $$ insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth)
     values ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', 'https://user@fcm.googleapis.com/x', 'k', 'a') $$,
  '23514', null, 'a name before the host: refused');
select throws_ok(
  $$ insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth)
     values ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', 'https://push.example/pgtap-083', 'k', 'a') $$,
  '23514', null, 'a name outside the list of lib/push/endpoint.ts: refused, a reserved one too');
select lives_ok(
  $$ insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth) values
       ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', 'https://fcm.googleapis.com/fcm/send/pgtap-083', 'k', 'a'),
       ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', 'https://web.push.apple.com/pgtap-083', 'k', 'a'),
       ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', 'https://updates.push.services.mozilla.com/wpush/v2/pgtap-083', 'k', 'a'),
       ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', 'https://wns2-par02p.notify.windows.com/w/?token=pgtap-083', 'k', 'a') $$,
  'Google, Apple, Mozilla, Windows');
select is((select convalidated from pg_constraint where conname = 'push_subscriptions_endpoint_service'), true,
          'the rule holds for every row of the table');

-- a browser reads its own devices and writes none: the server does, with the service role
set local role authenticated;
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok(
  $$ insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth)
     values ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', 'https://fcm.googleapis.com/fcm/send/pgtap-083-own', 'k', 'a') $$,
  '42501', null, 'a person registers no device of her own straight through PostgREST');
select throws_ok(
  $$ update push_subscriptions set updated_at = now() + interval '1 year'
      where user_id = '08300000-0000-0000-0000-0000000000a3' $$,
  '42501', null, 'changes none');
select throws_ok(
  $$ delete from push_subscriptions where user_id = '08300000-0000-0000-0000-0000000000a3' $$,
  '42501', null, 'removes none');
select is((select string_agg(split_part(endpoint, '/', 3), ',' order by endpoint) from push_subscriptions),
          'fcm.googleapis.com,updates.push.services.mozilla.com,web.push.apple.com,wns2-par02p.notify.windows.com',
          'and reads her own four');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select count(*)::int from push_subscriptions), 0, 'a colleague reads none of them');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select count(*)::int from push_subscriptions where company_id = '08300000-0000-0000-0000-000000000a00'), 0,
          'nor the director of another company');
reset role;
set local request.jwt.claims = '{}';
select ok(not has_table_privilege('authenticated', 'public.push_subscriptions', 'INSERT, UPDATE, DELETE')
          and not has_table_privilege('anon', 'public.push_subscriptions', 'INSERT, UPDATE, DELETE')
          and not has_any_column_privilege('authenticated', 'public.push_subscriptions', 'INSERT, UPDATE')
          and has_any_column_privilege('authenticated', 'public.push_subscriptions', 'SELECT'),
          'the API roles: reading only');
select is((select string_agg(policyname || ' ' || cmd, '; ') from pg_policies
            where schemaname = 'public' and tablename = 'push_subscriptions'),
          'push_subscriptions_select SELECT', 'one policy left: reading');

-- ---------------------------------------------------------------------------
-- 4. Storage: `voice` takes audio up to 25 MB; the wall writes nothing
-- ---------------------------------------------------------------------------
select is((select row(file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'voice'),
          '(26214400,{audio/*})', 'voice: 25 MB, audio of any kind');
set local role authenticated;
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('voice', '08300000-0000-0000-0000-000000000a00/08300000-0000-0000-0000-0000000000a5/x.webm') $$,
  '42501', null, 'the wall puts no file into its own voice folder');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('photos', '08300000-0000-0000-0000-000000000a00/08300000-0000-0000-0000-0000000000a5/x.jpg') $$,
  '42501', null, 'nor into photos');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('voice', '08300000-0000-0000-0000-000000000a00/08300000-0000-0000-0000-0000000000a3/x.webm') $$,
  'a person still writes her own voice folder');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('photos', '08300000-0000-0000-0000-000000000a00/08300000-0000-0000-0000-0000000000a3/x.jpg') $$,
  'and her own photos folder');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('voice', '08300000-0000-0000-0000-000000000a00/08300000-0000-0000-0000-0000000000a4/x.webm') $$,
  '42501', null, 'not a colleague''s folder');
reset role;
set local request.jwt.claims = '{}';

-- ---------------------------------------------------------------------------
-- 5. Table privileges the API roles never use
-- ---------------------------------------------------------------------------
select is_empty(
  $$select g.table_name, g.grantee, g.privilege_type
      from information_schema.role_table_grants g
     where g.table_schema = 'public' and g.grantee in ('anon', 'authenticated')
       and g.privilege_type in ('TRUNCATE', 'TRIGGER', 'REFERENCES')$$,
  'no TRUNCATE, TRIGGER or REFERENCES for anon and authenticated on any table of public');
select ok(has_table_privilege('authenticated', 'public.tasks', 'SELECT')
          and has_table_privilege('authenticated', 'public.tasks', 'INSERT')
          and has_table_privilege('authenticated', 'public.tasks', 'UPDATE')
          and has_table_privilege('authenticated', 'public.tasks', 'DELETE'),
          'reads and writes stay granted (RLS decides)');
create table public.pgtap_083_later (id int primary key);
select ok(not has_table_privilege('authenticated', 'public.pgtap_083_later', 'TRUNCATE')
          and not has_table_privilege('anon', 'public.pgtap_083_later', 'TRUNCATE')
          and not has_table_privilege('authenticated', 'public.pgtap_083_later', 'TRIGGER')
          and not has_table_privilege('authenticated', 'public.pgtap_083_later', 'REFERENCES'),
          'a table made later does not get them either');
select ok(has_table_privilege('authenticated', 'public.pgtap_083_later', 'SELECT'),
          'and keeps the usual grants');
drop table public.pgtap_083_later;

-- ---------------------------------------------------------------------------
-- 6. Code sign-in: the address's and the device's limits; a busy base slows each address
-- ---------------------------------------------------------------------------
-- every hash here is the test's own: the base's real attempts never match them
insert into login_codes (company_id, user_id, issued_by, code_hash, expires_at) values
  ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', '08300000-0000-0000-0000-0000000000a1',
   'pgtap-083-code-1', now() + interval '10 minutes'),
  ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a4', '08300000-0000-0000-0000-0000000000a1',
   'pgtap-083-code-2', now() + interval '10 minutes'),
  ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a2', '08300000-0000-0000-0000-0000000000a1',
   'pgtap-083-code-3', now() + interval '10 minutes');

-- a quiet base: the normal limits
-- forty for an address (D-266: an office signs in from one address), ten for a device
insert into login_attempts (ip_hash, device, ok)
select 'pgtap-083-one-ip', null, false from generate_series(1, 40);
select is(redeem_login_code('pgtap-083-code-2', 'pgtap-083-one-ip') ->> 'error', 'too_many',
          'forty misses from one address in fifteen minutes close it');
insert into login_attempts (ip_hash, device, ok)
select 'pgtap-083-ip-' || i, 'pgtap-083-device', false from generate_series(1, 10) i;
select is(redeem_login_code('pgtap-083-code-3', 'pgtap-083-other-ip', 'pgtap-083-device') ->> 'error', 'too_many',
          'and ten from one device');
insert into login_attempts (ip_hash, device, ok, at)
select 'pgtap-083-dirty-ip', null, false, now() - interval '30 minutes' from generate_series(1, 5);
select is(redeem_login_code('pgtap-083-no-such-code', 'pgtap-083-dirty-ip') ->> 'error', 'bad_code',
          'an address with misses earlier in the day still tries while the base is quiet');

-- a busy base: two hundred and fifty misses in ten minutes
insert into login_attempts (ip_hash, device, ok)
select 'pgtap-083-crowd-' || i, null, false from generate_series(1, 250) i;
select is(redeem_login_code('pgtap-083-code-1', 'pgtap-083-fresh-ip') ->> 'user_id', '08300000-0000-0000-0000-0000000000a3',
          'an address without misses gets in with a right code: nobody is shut out by the others');
select is(redeem_login_code('pgtap-083-code-2', 'pgtap-083-dirty-ip') ->> 'error', 'too_many',
          'an address with misses in the day waits, even with a right code');
insert into login_attempts (ip_hash, device, ok, at)
values ('pgtap-083-once-ip', null, false, now() - interval '20 hours');
select is(redeem_login_code('pgtap-083-code-2', 'pgtap-083-once-ip') ->> 'error', 'too_many',
          'one miss twenty hours ago is enough to wait');
select is(redeem_login_code('pgtap-083-no-such-code', 'pgtap-083-new-ip') ->> 'error', 'bad_code',
          'a clean address tries');
select is(redeem_login_code('pgtap-083-code-2', 'pgtap-083-new-ip') ->> 'error', 'too_many',
          'and after its first miss it waits too');
select ok(pg_get_indexdef('public.login_attempts_ip'::regclass) like '%(ip_hash, at) WHERE (NOT ok)'
          and pg_get_indexdef('public.login_attempts_at'::regclass) like '%(at) WHERE (NOT ok)',
          'the counts have their indexes: the address''s and the base''s misses');

-- ---------------------------------------------------------------------------
-- 7. The console's «Удалить задачу» takes the chain
-- ---------------------------------------------------------------------------
insert into ops.operators (user_id, note) values ('08300000-0000-0000-0000-0000000000f1', 'pgtap-083');
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status) values
  ('08300000-0000-0000-0000-000000000c21', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a1',
   '08300000-0000-0000-0000-0000000000a2', null, 'Поручение pgtap-083', 'accepted');
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, delegated_from) values
  ('08300000-0000-0000-0000-000000000c22', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a2',
   '08300000-0000-0000-0000-0000000000a3', '08300000-0000-0000-0000-0000000000d1', 'Подзадача pgtap-083', 'accepted',
   '08300000-0000-0000-0000-000000000c21');
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, delegated_from) values
  ('08300000-0000-0000-0000-000000000c23', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3',
   '08300000-0000-0000-0000-0000000000a4', '08300000-0000-0000-0000-0000000000d1', 'Под-подзадача pgtap-083', 'sent',
   '08300000-0000-0000-0000-000000000c22');
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('08300000-0000-0000-0000-000000000c24', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a1',
   '08300000-0000-0000-0000-0000000000a4', 'Соседняя pgtap-083', 'sent');
insert into point_transactions (company_id, user_id, amount, reason, source, task_id) values
  ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a3', 5, 'pgtap-083 подзадача', 'manual',
   '08300000-0000-0000-0000-000000000c22');
insert into ops.tickets (id, operator_id, session_id, action, company_id, reason, client_request_id) values
  ('08300000-0000-0000-0000-000000000f11', '08300000-0000-0000-0000-0000000000f1', gen_random_uuid(), 'delete_task',
   '08300000-0000-0000-0000-000000000a00', 'pgtap-083', '08300000-0000-0000-0000-000000000f12');

select lives_ok(
  $$ select ops_delete_task('08300000-0000-0000-0000-000000000f11', '08300000-0000-0000-0000-000000000a00',
                            '08300000-0000-0000-0000-000000000c21') $$,
  'the console deletes the order');
select is((select count(*)::int from tasks where id in ('08300000-0000-0000-0000-000000000c21',
                                                        '08300000-0000-0000-0000-000000000c22',
                                                        '08300000-0000-0000-0000-000000000c23')), 0,
          'and its subtasks all the way down, as the app''s «Удалить»');
select is((select count(*)::int from tasks where id = '08300000-0000-0000-0000-000000000c24'), 1, 'a task outside the chain stays');
select ok((select task_id is null from point_transactions where reason = 'pgtap-083 подзадача'),
          'the award stays, without its task');
select is((select (result ->> 'deleted')::int from ops.audit where client_request_id = '08300000-0000-0000-0000-000000000f12'), 3,
          'the journal counts every task removed');

-- a ticket for company A takes nothing of company B
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('08300000-0000-0000-0000-000000000c31', '08300000-0000-0000-0000-000000000b00', '08300000-0000-0000-0000-0000000000b1',
   '08300000-0000-0000-0000-0000000000b2', 'Поручение B pgtap-083', 'accepted');
insert into tasks (id, company_id, author_id, assignee_id, title, status, delegated_from) values
  ('08300000-0000-0000-0000-000000000c32', '08300000-0000-0000-0000-000000000b00', '08300000-0000-0000-0000-0000000000b2',
   '08300000-0000-0000-0000-0000000000b1', 'Подзадача B pgtap-083', 'sent', '08300000-0000-0000-0000-000000000c31');
insert into ops.tickets (id, operator_id, session_id, action, company_id, reason, client_request_id) values
  ('08300000-0000-0000-0000-000000000f13', '08300000-0000-0000-0000-0000000000f1', gen_random_uuid(), 'delete_task',
   '08300000-0000-0000-0000-000000000a00', 'pgtap-083', '08300000-0000-0000-0000-000000000f14');
select throws_ok(
  $$ select ops_delete_task('08300000-0000-0000-0000-000000000f13', '08300000-0000-0000-0000-000000000a00',
                            '08300000-0000-0000-0000-000000000c31') $$,
  'P0001', 'not_found', 'a ticket of company A and a task of company B: not found');
select is((select string_agg(title, ', ' order by title) from tasks
            where id in ('08300000-0000-0000-0000-000000000c31', '08300000-0000-0000-0000-000000000c32')),
          'Подзадача B pgtap-083, Поручение B pgtap-083', 'and B''s order and its subtask stay as they were');

-- ---------------------------------------------------------------------------
-- 8. What the company pays for changes with the developers' tools only
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ select update_company_settings('{"parser": {"model": "claude-sonnet-5", "escalation_model": "claude-sonnet-5", "escalate": true}}') $$,
  'P0001', 'forbidden', 'another parsing model: refused without the developers'' tools');
select throws_ok(
  $$ select update_company_settings('{"parser": {"model": "claude-haiku-4-5", "escalation_model": "claude-sonnet-5", "escalate": false}}') $$,
  'P0001', 'forbidden', 'the second model switched off: refused too');
select throws_ok(
  $$ select update_company_settings('{"stt": {"provider": "elevenlabs", "fallback": null, "language": "auto"}}') $$,
  'P0001', 'forbidden', 'another recognizer: refused');
select throws_ok(
  $$ select update_company_settings('{"stt": {"provider": "openai", "fallback": "elevenlabs", "language": "auto"}}') $$,
  'P0001', 'forbidden', 'a fallback recognizer: refused');
select throws_ok(
  $$ select update_company_settings('{"lab_for_all": true}') $$,
  'P0001', 'forbidden', '«Лаб» for the whole team: refused');
select lives_ok(
  $$ select update_company_settings('{"parser": {"model": "claude-haiku-4-5", "escalation_model": "claude-sonnet-5", "escalate": true, "kinds": ["task", "note"]}}') $$,
  'the parser section with the same models and other kinds: written');
select is((select settings -> 'parser' -> 'kinds' from companies where id = '08300000-0000-0000-0000-000000000a00'), '["task", "note"]'::jsonb,
          'the kinds are in');
select lives_ok(
  $$ select update_company_settings('{"stt": {"provider": "openai", "fallback": null, "language": "ru"}, "lab_for_all": false}') $$,
  'the language of the same recognizer, «Лаб» left as it was: written');
select lives_ok(
  $$ select update_company_settings('{"parser_rules": {"versions": [], "request_id": null}}') $$,
  'the company''s parser rules are no paid choice');
select throws_ok(
  $$ select update_company_settings('{"dev_tools": true, "lab_for_all": true}') $$,
  'P0001', 'forbidden', 'the tools cannot be switched on in the same patch');
reset role;
update companies set settings = settings || '{"lab_for_all": true}' where id = '08300000-0000-0000-0000-000000000a00';
set local role authenticated;
select lives_ok(
  $$ select update_company_settings('{"lab_for_all": false}') $$,
  '«Лаб» for the whole team, open without the tools: closing it is written');
select throws_ok(
  $$ select update_company_settings('{"lab_for_all": true}') $$,
  'P0001', 'forbidden', 'and opening it again is refused');
-- choices stored while the tools were on: going back to the default is the company's own
reset role;
update companies
   set settings = settings || '{"parser": {"model": "deepseek-chat", "escalation_model": "deepseek-reasoner", "escalate": true},
                                "stt": {"provider": "elevenlabs", "fallback": "openai", "language": "auto"}}'::jsonb
 where id = '08300000-0000-0000-0000-000000000a00';
set local role authenticated;
select throws_ok(
  $$ select update_company_settings('{"parser": {"model": "claude-sonnet-5", "escalation_model": "deepseek-reasoner", "escalate": true}}') $$,
  'P0001', 'forbidden', 'a model chosen earlier to another one, not the default: refused');
select lives_ok(
  $$ select update_company_settings('{"parser": {"model": "claude-haiku-4-5", "escalation_model": "claude-sonnet-5", "escalate": true}}') $$,
  'both models back to the defaults: written');
select lives_ok(
  $$ select update_company_settings('{"stt": {"provider": "openai", "fallback": null, "language": "auto"}}') $$,
  'the recognizer and its fallback back to the defaults: written');
reset role;
select is((select row(settings #>> '{parser,model}', settings #>> '{parser,escalation_model}',
                      settings #>> '{stt,provider}', coalesce(settings #>> '{stt,fallback}', '-'))::text
             from companies where id = '08300000-0000-0000-0000-000000000a00'),
          '(claude-haiku-4-5,claude-sonnet-5,openai,-)', 'the defaults are in');
set local role authenticated;
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ select update_company_settings('{"parser": {"model": "deepseek-chat", "escalation_model": "claude-sonnet-5", "escalate": true}}') $$,
  'P0001', 'forbidden', 'the secretary: the same rule');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select lives_ok(
  $$ select update_company_settings('{"parser": {"model": "deepseek-chat", "escalation_model": "deepseek-reasoner", "escalate": true}, "lab_for_all": true}') $$,
  'with the developers'' tools on, the director chooses');
reset role;
set local request.jwt.claims = '{}';
select is((select row(settings -> 'parser' ->> 'model', settings ->> 'lab_for_all')::text
             from companies where id = '08300000-0000-0000-0000-000000000b00'), '(deepseek-chat,true)', 'and it is written');
select is((select settings -> 'parser' ->> 'model' from companies where id = '08300000-0000-0000-0000-000000000a00'), 'claude-haiku-4-5',
          'company A keeps its model');

-- ---------------------------------------------------------------------------
-- 9. The export pages by key
-- ---------------------------------------------------------------------------
insert into ops.exports (id, company_id, operator_id) values
  ('08300000-0000-0000-0000-000000000f21', '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000f1');
insert into tasks (company_id, author_id, assignee_id, title, status)
select '08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a1', '08300000-0000-0000-0000-0000000000a4',
       'Выгрузка pgtap-083 ' || i, 'sent'
  from generate_series(1, 7) i;
insert into tasks (company_id, author_id, assignee_id, title, status) values
  ('08300000-0000-0000-0000-000000000b00', '08300000-0000-0000-0000-0000000000b1', '08300000-0000-0000-0000-0000000000b2', 'Чужая pgtap-083', 'sent');
insert into task_reads (task_id, user_id, company_id)
select t.id, p.id, t.company_id
  from tasks t cross join profiles p
 where t.company_id = '08300000-0000-0000-0000-000000000a00' and t.title like 'Выгрузка pgtap-083%'
   and p.id in ('08300000-0000-0000-0000-0000000000a1', '08300000-0000-0000-0000-0000000000a4');

create temp table e083 (tbl text, n int, row jsonb);
grant all on e083 to public;
-- every page of two rows; between the first and the second page every task of A is updated (a new
-- place in the heap for each): an offset walk would lose and repeat rows here
do $$
declare
  v_after jsonb;
  v_page  jsonb;
  v_n     int;
  v_tbl   text;
begin
  foreach v_tbl in array array['tasks', 'task_reads'] loop
    v_after := null;
    v_n := 0;
    loop
      v_page := ops_export_page('08300000-0000-0000-0000-000000000f21', v_tbl, v_after, 2);
      v_n := v_n + 1;
      insert into e083 select v_tbl, v_n, r from jsonb_array_elements(v_page -> 'rows') r;
      exit when jsonb_array_length(v_page -> 'rows') < 2 or v_n > 50;
      v_after := v_page -> 'after';
      if v_n = 1 and v_tbl = 'tasks' then
        update tasks set body = 'тронута во время выгрузки' where company_id = '08300000-0000-0000-0000-000000000a00';
      end if;
    end loop;
  end loop;
end $$;

select is((select count(*)::int from e083 where tbl = 'tasks'),
          (select count(*)::int from tasks where company_id = '08300000-0000-0000-0000-000000000a00'),
          'every task of the company comes, rows changed during the run included');
select is((select count(distinct row ->> 'id')::int from e083 where tbl = 'tasks'),
          (select count(*)::int from e083 where tbl = 'tasks'), 'and none twice');
select is((select count(*)::int from e083 where tbl = 'tasks' and row ->> 'company_id' <> '08300000-0000-0000-0000-000000000a00'), 0,
          'nothing of company B');
select is((select count(*)::int from e083 where tbl = 'task_reads'), 14, 'a two-column key pages too: every read');
select is((select count(distinct (row ->> 'task_id') || (row ->> 'user_id'))::int from e083 where tbl = 'task_reads'), 14,
          'each once');
select is((select jsonb_object_keys(ops_export_page('08300000-0000-0000-0000-000000000f21', 'task_reads', null::jsonb, 1) -> 'after')
             order by 1 limit 1), 'task_id', 'the key handed back is the table''s primary key');
select is(ops_export_page('08300000-0000-0000-0000-000000000f21', 'tasks', '{"id": "ffffffff-ffff-ffff-ffff-ffffffffffff"}'::jsonb, 2),
          '{"rows": [], "after": null}'::jsonb, 'past the last key: an empty page, no key');
select throws_ok(
  $$ select ops_export_page('08300000-0000-0000-0000-000000000f21', 'tasks', '{"title": "x"}'::jsonb, 2) $$,
  'P0001', 'bad_after', 'a key without the key''s columns is refused');
select throws_ok(
  $$ select ops_export_page('08300000-0000-0000-0000-000000000f21', 'tasks', '[1]'::jsonb, 2) $$,
  'P0001', 'bad_after', 'a key that is no object is refused');
select throws_ok(
  $$ select ops_export_page('08300000-0000-0000-0000-000000000f21', 'notes', null::jsonb, 2) $$,
  'P0001', 'bad_table', 'the white list stands');
select is(jsonb_array_length(ops_export_page('08300000-0000-0000-0000-000000000f21', 'companies', null::jsonb, 500) -> 'rows'), 1,
          'the company itself');
select is(jsonb_array_length(ops_export_page('08300000-0000-0000-0000-000000000f21', 'tasks', 0, 500)),
          (select count(*)::int from tasks where company_id = '08300000-0000-0000-0000-000000000a00'),
          'the offset form still answers');
select ok(not has_function_privilege('authenticated', 'ops_export_page(uuid, text, jsonb, integer)', 'execute')
          and not has_function_privilege('anon', 'ops_export_page(uuid, text, jsonb, integer)', 'execute')
          and has_function_privilege('service_role', 'ops_export_page(uuid, text, jsonb, integer)', 'execute'),
          'the service only');
update ops.exports set created_at = now() - interval '31 minutes' where id = '08300000-0000-0000-0000-000000000f21';
select throws_ok(
  $$ select ops_export_page('08300000-0000-0000-0000-000000000f21', 'tasks', null::jsonb, 2) $$,
  'P0001', 'export_expired', 'an export lives thirty minutes');

-- ---------------------------------------------------------------------------
-- 10. The departments' figures
-- ---------------------------------------------------------------------------
insert into tasks (company_id, author_id, assignee_id, department_id, title, status, deadline) values
  ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a2', '08300000-0000-0000-0000-0000000000a3',
   '08300000-0000-0000-0000-0000000000d1', 'Давно просрочена pgtap-083', 'sent', now() - interval '30 days'),
  ('08300000-0000-0000-0000-000000000a00', '08300000-0000-0000-0000-0000000000a2', '08300000-0000-0000-0000-0000000000a3',
   '08300000-0000-0000-0000-0000000000d1', 'Просрочена час pgtap-083', 'sent', now() - interval '1 hour');
set local role authenticated;
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select row(open, overdue, stale)::text from departments_overview() where department_id = '08300000-0000-0000-0000-0000000000d1'),
          '(2,2,1)', 'the director: both late, one of them past the threshold of one working day');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select row(open, overdue, stale)::text from departments_overview() where department_id = '08300000-0000-0000-0000-0000000000d1'),
          '(2,2,1)', 'the head sees the same');
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select count(*)::int from departments_overview()), 0, 'an employee: nothing');
reset role;
set local request.jwt.claims = '{}';
-- company B: a department of its own with its employee in it
insert into departments (id, company_id, name) values
  ('08300000-0000-0000-0000-0000000000d2', '08300000-0000-0000-0000-000000000b00', 'Отдел B pgtap-083');
update profiles set department_id = '08300000-0000-0000-0000-0000000000d2' where id = '08300000-0000-0000-0000-0000000000b2';
set local role authenticated;
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select string_agg(department_id::text, ',') from departments_overview()), '08300000-0000-0000-0000-0000000000d2',
          'the director of B: his own department only, none of A''s');
select is((select row(open, overdue, stale, direct_open, direct_in_work, direct_waiting)::text
             from departments_overview() where department_id = '08300000-0000-0000-0000-0000000000d2'),
          '(0,0,0,2,1,0)', 'and his figures are his own people''s work: A''s late tasks are not in them');
reset role;
set local request.jwt.claims = '{}';
update companies set settings = settings || '{"departments": {"overdue_days": 0}}'::jsonb where id = '08300000-0000-0000-0000-000000000a00';
set local role authenticated;
set local request.jwt.claims = '{"sub":"08300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select stale from departments_overview() where department_id = '08300000-0000-0000-0000-0000000000d1'), 0,
          'a threshold of 0: nothing is called stale');
reset role;
set local request.jwt.claims = '{}';

-- ---------------------------------------------------------------------------
-- 11–13. The indexes
-- ---------------------------------------------------------------------------
select is(pg_get_indexdef('public.tasks_lane_closed_idx'::regclass),
          'CREATE INDEX tasks_lane_closed_idx ON public.tasks USING btree (company_id, closed_at DESC NULLS LAST, created_at DESC) '
          || 'WHERE ((department_id IS NULL) AND (status = ANY (ARRAY[''done''::task_status, ''declined''::task_status, ''revoked''::task_status])))',
          'the director''s closed lane has its index');
select is(pg_get_indexdef('public.point_transactions_company_user_created_idx'::regclass),
          'CREATE INDEX point_transactions_company_user_created_idx ON public.point_transactions USING btree (company_id, user_id, created_at) INCLUDE (amount, source)',
          'the balances add up from the index');
select ok(to_regclass('public.tv_pairings_company') is null and to_regclass('public.tv_pairings_tv_user') is null
          and to_regclass('public.tv_pairings_confirmed_by') is null,
          'the partial twins on tv_pairings are gone');
-- the table itself is gone since 20261207110000 (the wall's pairing by code), its indexes with it
select ok(to_regclass('public.tv_pairings') is null
          or (to_regclass('public.tv_pairings_company_idx') is not null and to_regclass('public.tv_pairings_tv_user_idx') is not null
              and to_regclass('public.tv_pairings_confirmed_by_idx') is not null),
          'the plain foreign-key indexes stay while their table does');
select ok(to_regclass('public.login_codes_company_open') is null
          and pg_get_indexdef('public.login_codes_company_id_idx'::regclass)
              = 'CREATE INDEX login_codes_company_id_idx ON public.login_codes USING btree (company_id)',
          'login_codes: the partial twin is gone, the plain foreign-key index stays');
select ok(to_regclass('public.notes_user_id_idx') is not null and to_regclass('public.notes_user_active_idx') is not null
          and to_regclass('public.mind_boards_user_id_idx') is not null and to_regclass('public.mind_boards_user_active_idx') is not null,
          'notes and mind_boards keep both: the foreign-key index and the list of what is not in the bin');

select * from finish();
rollback;
