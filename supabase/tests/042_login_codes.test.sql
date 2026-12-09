-- One-time sign-in codes (D-135): clients never touch codes; the server (service role) issues
-- and redeems them; a code works once, for 15 minutes, only inside its company, and only for
-- a person who still works there; a new code cancels the previous one; attempts are limited.
-- Fixtures — the copy of supabase/seed.sql below: director …0001, …0007 (pinned an employee here).
begin;
select plan(22);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0420c000-0000-0000-0000-000000000000', 'pgtap-042 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-042-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0420a000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000002', '0420a000-0000-0000-0000-000000000003',
                    '0420a000-0000-0000-0000-000000000004', '0420a000-0000-0000-0000-000000000005', '0420a000-0000-0000-0000-000000000006',
                    '0420a000-0000-0000-0000-000000000007', '0420a000-0000-0000-0000-000000000008', '0420a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0420a000-0000-0000-0000-000000000001', '0420c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0420a000-0000-0000-0000-000000000002', '0420c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0420a000-0000-0000-0000-000000000003', '0420c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0420a000-0000-0000-0000-000000000004', '0420c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0420a000-0000-0000-0000-000000000005', '0420c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0420a000-0000-0000-0000-000000000006', '0420c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0420a000-0000-0000-0000-000000000007', '0420c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0420a000-0000-0000-0000-000000000008', '0420c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0420a000-0000-0000-0000-000000000009', '0420c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0420d000-0000-0000-0000-000000000001', '0420c000-0000-0000-0000-000000000000', 'Продажи', '0420a000-0000-0000-0000-000000000002', null),
  ('0420d000-0000-0000-0000-000000000002', '0420c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0420a000-0000-0000-0000-000000000002'::uuid, '0420d000-0000-0000-0000-000000000001'::uuid),
               ('0420a000-0000-0000-0000-000000000007'::uuid, '0420d000-0000-0000-0000-000000000001'::uuid),
               ('0420a000-0000-0000-0000-000000000003'::uuid, '0420d000-0000-0000-0000-000000000002'::uuid),
               ('0420a000-0000-0000-0000-000000000008'::uuid, '0420d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0420b000-0000-0000-0000-000000000001', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0420b000-0000-0000-0000-000000000002', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0420b000-0000-0000-0000-000000000010', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0420b000-0000-0000-0000-000000000003', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0420b000-0000-0000-0000-000000000004', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0420b000-0000-0000-0000-000000000005', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0420b000-0000-0000-0000-000000000006', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0420b000-0000-0000-0000-000000000007', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0420b000-0000-0000-0000-000000000008', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0420b000-0000-0000-0000-000000000009', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0420c000-0000-0000-0000-000000000000', '0420b000-0000-0000-0000-000000000002', '0420a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0420c000-0000-0000-0000-000000000000', '0420b000-0000-0000-0000-000000000008', '0420a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0420e000-0000-0000-0000-000000000001', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', '0420c000-0000-0000-0000-000000000000/0420a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0420e000-0000-0000-0000-000000000001', '0420a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0420f000-0000-0000-0000-000000000001', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('04209000-0000-0000-0000-000000000001', '0420c000-0000-0000-0000-000000000000', '0420a000-0000-0000-0000-000000000001', 'parsed', '0420c000-0000-0000-0000-000000000000/0420a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


update profiles set role = 'employee', is_active = true where id = '0420a000-0000-0000-0000-000000000007';

insert into companies (id, name) values ('99999999-9999-9999-9999-999999999999', 'Чужая компания');
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
values ('00000000-0000-0000-0000-000000000000', '99999999-0000-0000-0000-000000000001',
        'authenticated', 'authenticated', 'foreign@demo.local', now(), now(), '', '', '', '', '', '', '', '');
insert into profiles (id, company_id, full_name, role) values
  ('99999999-0000-0000-0000-000000000001', '99999999-9999-9999-9999-999999999999', 'Чужой Директор', 'director');

-- ---------------------------------------------------------------------------
-- 1. Clients have no way in
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0420a000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok($$ select * from login_codes $$, '42501', null, 'a director cannot read codes');
select throws_ok($$ select * from login_attempts $$, '42501', null, 'nor attempts');
select throws_ok(
  $$ select issue_login_code('0420a000-0000-0000-0000-000000000007', '0420a000-0000-0000-0000-000000000001', 'h-x') $$,
  '42501', null, 'a client cannot issue a code itself'
);
select throws_ok(
  $$ select redeem_login_code('h-x', 'ip') $$,
  '42501', null, 'nor redeem one'
);
reset role;

-- ---------------------------------------------------------------------------
-- 2. Issuing
-- ---------------------------------------------------------------------------
set local role service_role;
-- the service key's own claims: no person behind them (the director's from section 1 would stay otherwise)
set local request.jwt.claims = '{"role":"service_role"}';
select ok(
  (issue_login_code('0420a000-0000-0000-0000-000000000007', '0420a000-0000-0000-0000-000000000001', 'h-1', 900,
                    '95000000-0000-0000-0000-000000000001') ->> 'id') is not null,
  'the director issues a code for an employee'
);
select throws_ok(
  $$ select issue_login_code('0420a000-0000-0000-0000-000000000007', '0420a000-0000-0000-0000-000000000001', 'h-1b', 900,
                             '95000000-0000-0000-0000-000000000001') $$,
  'P0001', 'duplicate', 'the same issue request twice makes nothing new'
);
select throws_ok(
  $$ select issue_login_code('0420a000-0000-0000-0000-000000000007', '99999999-0000-0000-0000-000000000001', 'h-f') $$,
  'P0001', 'not_found', 'another company''s director cannot issue a code for our person'
);
select ok(
  (issue_login_code('0420a000-0000-0000-0000-000000000007', '0420a000-0000-0000-0000-000000000001', 'h-2') ->> 'id') is not null,
  'a second code for the same person'
);
select is(
  (select count(*)::int from login_codes
    where user_id = '0420a000-0000-0000-0000-000000000007' and used_at is null and cancelled_at is null),
  1,
  'the new code cancelled the previous one'
);
select ok(
  (issue_login_code('99999999-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001', 'h-own') ->> 'id') is not null,
  'a director issues a code for themselves (another device)'
);
select throws_ok(
  $$ select issue_login_code('99999999-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001', 'h-2') $$,
  'P0001', 'collision', 'an open code''s hash is unique across the whole base'
);

-- ---------------------------------------------------------------------------
-- 3. Redeeming
-- ---------------------------------------------------------------------------
select is(redeem_login_code('h-1', 'ip-a') ->> 'error', 'bad_code', 'a cancelled code does not work');
select is(redeem_login_code('h-nope', 'ip-a') ->> 'error', 'bad_code', 'a wrong code does not work');
select is(
  redeem_login_code('h-2', 'ip-a', 'dev-1', '95000000-0000-0000-0000-0000000000e1', 'iPhone') ->> 'user_id',
  '0420a000-0000-0000-0000-000000000007',
  'the live code signs the person in'
);
select ok(
  (select used_at is not null and used_device = 'iPhone' from login_codes where code_hash = 'h-2'),
  'the code is taken, the device is written'
);
select is(redeem_login_code('h-2', 'ip-b') ->> 'error', 'bad_code', 'the code works once');
select is(
  redeem_login_code('h-2', 'ip-a', 'dev-1', '95000000-0000-0000-0000-0000000000e1') ->> 'user_id',
  '0420a000-0000-0000-0000-000000000007',
  'the same request again (a lost answer) gets the person again'
);

-- given back after a failed session: the code works again
select release_login_code((select id from login_codes where code_hash = 'h-2'));
select is(redeem_login_code('h-2', 'ip-c') ->> 'ok', 'true', 'a released code works again');

-- expired, and a person who left
select issue_login_code('0420a000-0000-0000-0000-000000000007', '0420a000-0000-0000-0000-000000000001', 'h-3');
update login_codes set expires_at = now() - interval '1 second' where code_hash = 'h-3';
select is(redeem_login_code('h-3', 'ip-d') ->> 'error', 'bad_code', 'an expired code does not work');

select issue_login_code('0420a000-0000-0000-0000-000000000007', '0420a000-0000-0000-0000-000000000001', 'h-4');
update profiles set is_active = false where id = '0420a000-0000-0000-0000-000000000007';
select is(redeem_login_code('h-4', 'ip-e') ->> 'error', 'bad_code', 'a person who left does not get in with a live code');
select throws_ok(
  $$ select issue_login_code('0420a000-0000-0000-0000-000000000007', '0420a000-0000-0000-0000-000000000001', 'h-5') $$,
  'P0001', 'inactive', 'and gets no new code'
);
update profiles set is_active = true where id = '0420a000-0000-0000-0000-000000000007';

-- ---------------------------------------------------------------------------
-- 4. Limits
-- ---------------------------------------------------------------------------
-- forty guesses from one address (D-266: an office signs in from one address)
insert into login_attempts (ip_hash, ok) select 'ip-guess', false from generate_series(1, 40);
select is(redeem_login_code('h-4', 'ip-guess') ->> 'error', 'too_many', 'forty misses from one address close it for a while');

reset role;
select * from finish();
rollback;
