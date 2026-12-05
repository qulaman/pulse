-- A sign-in taken away stops working at once (D-135, second step): a deleted session closes the
-- company to its token, a fired person reads nothing of the company, «Выйти со всех устройств»
-- removes sessions, push devices and open codes — by the rule of the password reset — and
-- firing does the same by itself.
-- Fixtures — the copy of supabase/seed.sql below: director …0001, …0007 and …0008 (roles pinned here).
begin;
select plan(21);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0430c000-0000-0000-0000-000000000000', 'pgtap-043 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-043-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0430a000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000002', '0430a000-0000-0000-0000-000000000003',
                    '0430a000-0000-0000-0000-000000000004', '0430a000-0000-0000-0000-000000000005', '0430a000-0000-0000-0000-000000000006',
                    '0430a000-0000-0000-0000-000000000007', '0430a000-0000-0000-0000-000000000008', '0430a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0430a000-0000-0000-0000-000000000001', '0430c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0430a000-0000-0000-0000-000000000002', '0430c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0430a000-0000-0000-0000-000000000003', '0430c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0430a000-0000-0000-0000-000000000004', '0430c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0430a000-0000-0000-0000-000000000005', '0430c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0430a000-0000-0000-0000-000000000006', '0430c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0430a000-0000-0000-0000-000000000007', '0430c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0430a000-0000-0000-0000-000000000008', '0430c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0430a000-0000-0000-0000-000000000009', '0430c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0430d000-0000-0000-0000-000000000001', '0430c000-0000-0000-0000-000000000000', 'Продажи', '0430a000-0000-0000-0000-000000000002', null),
  ('0430d000-0000-0000-0000-000000000002', '0430c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0430a000-0000-0000-0000-000000000002'::uuid, '0430d000-0000-0000-0000-000000000001'::uuid),
               ('0430a000-0000-0000-0000-000000000007'::uuid, '0430d000-0000-0000-0000-000000000001'::uuid),
               ('0430a000-0000-0000-0000-000000000003'::uuid, '0430d000-0000-0000-0000-000000000002'::uuid),
               ('0430a000-0000-0000-0000-000000000008'::uuid, '0430d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0430b000-0000-0000-0000-000000000001', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0430b000-0000-0000-0000-000000000002', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0430b000-0000-0000-0000-000000000010', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0430b000-0000-0000-0000-000000000003', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0430b000-0000-0000-0000-000000000004', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0430b000-0000-0000-0000-000000000005', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0430b000-0000-0000-0000-000000000006', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0430b000-0000-0000-0000-000000000007', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0430b000-0000-0000-0000-000000000008', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0430b000-0000-0000-0000-000000000009', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0430c000-0000-0000-0000-000000000000', '0430b000-0000-0000-0000-000000000002', '0430a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0430c000-0000-0000-0000-000000000000', '0430b000-0000-0000-0000-000000000008', '0430a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0430e000-0000-0000-0000-000000000001', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', '0430c000-0000-0000-0000-000000000000/0430a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0430e000-0000-0000-0000-000000000001', '0430a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0430f000-0000-0000-0000-000000000001', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('04309000-0000-0000-0000-000000000001', '0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000001', 'parsed', '0430c000-0000-0000-0000-000000000000/0430a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


update profiles set role = 'secretary', is_active = true where id = '0430a000-0000-0000-0000-000000000007';
update profiles set role = 'employee', is_active = true where id = '0430a000-0000-0000-0000-000000000008';

-- two phones of Айгуль, one of the director
insert into auth.sessions (id, user_id, created_at, updated_at) values
  ('96000000-0000-0000-0000-0000000000a1', '0430a000-0000-0000-0000-000000000008', now(), now()),
  ('96000000-0000-0000-0000-0000000000a2', '0430a000-0000-0000-0000-000000000008', now(), now()),
  ('96000000-0000-0000-0000-0000000000d1', '0430a000-0000-0000-0000-000000000001', now(), now());
insert into auth.refresh_tokens (token, user_id, session_id, revoked, created_at, updated_at) values
  ('t-96-a1', '0430a000-0000-0000-0000-000000000008', '96000000-0000-0000-0000-0000000000a1', false, now(), now());
insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth) values
  ('0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000008', 'https://fcm.googleapis.com/fcm/send/pgtap-043-96-a1', 'k', 'a'),
  ('0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000008', 'https://fcm.googleapis.com/fcm/send/pgtap-043-96-a2', 'k', 'a');

-- ---------------------------------------------------------------------------
-- 1. A live session sees the company; a deleted one does not
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0430a000-0000-0000-0000-000000000008","role":"authenticated","session_id":"96000000-0000-0000-0000-0000000000a1"}';
select ok(auth_company_id() is not null, 'a live session: the company answers');
select ok((select count(*) from profiles) > 1, 'and the roster is readable');
reset role;
delete from auth.sessions where id = '96000000-0000-0000-0000-0000000000a1';
select is((select count(*)::int from auth.refresh_tokens where token = 't-96-a1'), 0, 'a deleted session takes its refresh tokens with it');
set local role authenticated;
select ok(auth_company_id() is null, 'the token of a deleted session: no company');
select ok(auth_role() is null, 'no role');
select is((select count(*)::int from profiles), 0, 'not even its own profile row — the server answers 401');
select is((select count(*)::int from tasks), 0, 'no tasks');
set local request.jwt.claims = '{"sub":"0430a000-0000-0000-0000-000000000008","role":"authenticated"}';
select ok(auth_company_id() is not null, 'a token without a session id (scripts, tests) still counts as live');
reset role;

-- ---------------------------------------------------------------------------
-- 2. «Выйти со всех устройств» — who may
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0430a000-0000-0000-0000-000000000008","role":"authenticated"}';
select throws_ok(
  $$ select revoke_sessions('0430a000-0000-0000-0000-000000000001') $$,
  'P0001', 'forbidden', 'an employee cannot sign the director out'
);
set local request.jwt.claims = '{"sub":"0430a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok(
  $$ select revoke_sessions('0430a000-0000-0000-0000-000000000001') $$,
  'P0001', 'forbidden', 'nor can the secretary'
);
reset role;

-- ---------------------------------------------------------------------------
-- 3. The secretary signs Айгуль out everywhere
-- ---------------------------------------------------------------------------
select issue_login_code('0430a000-0000-0000-0000-000000000008', '0430a000-0000-0000-0000-000000000001', 'h-96-1');
set local role authenticated;
set local request.jwt.claims = '{"sub":"0430a000-0000-0000-0000-000000000007","role":"authenticated"}';
select ok(
  (revoke_sessions('0430a000-0000-0000-0000-000000000008') ->> 'devices')::int >= 2,
  'the secretary signs Айгуль out: her push devices go (dev may hold one more of hers)'
);
reset role;
select is((select count(*)::int from auth.sessions where user_id = '0430a000-0000-0000-0000-000000000008'), 0, 'no sessions left');
select is((select count(*)::int from push_subscriptions where user_id = '0430a000-0000-0000-0000-000000000008'), 0, 'no push devices left');
select is(
  (select count(*)::int from login_codes where user_id = '0430a000-0000-0000-0000-000000000008' and used_at is null and cancelled_at is null),
  0,
  'her open code is cancelled'
);
select is((select count(*)::int from auth.sessions where id = '96000000-0000-0000-0000-0000000000d1'), 1, 'the director''s session is untouched');

-- ---------------------------------------------------------------------------
-- 4. «На других устройствах»: this phone stays
-- ---------------------------------------------------------------------------
insert into auth.sessions (id, user_id, created_at, updated_at) values
  ('96000000-0000-0000-0000-0000000000b1', '0430a000-0000-0000-0000-000000000008', now(), now()),
  ('96000000-0000-0000-0000-0000000000b2', '0430a000-0000-0000-0000-000000000008', now(), now());
insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth) values
  ('0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000008', 'https://fcm.googleapis.com/fcm/send/pgtap-043-96-b1', 'k', 'a'),
  ('0430c000-0000-0000-0000-000000000000', '0430a000-0000-0000-0000-000000000008', 'https://fcm.googleapis.com/fcm/send/pgtap-043-96-b2', 'k', 'a');
set local role authenticated;
set local request.jwt.claims = '{"sub":"0430a000-0000-0000-0000-000000000008","role":"authenticated","session_id":"96000000-0000-0000-0000-0000000000b1"}';
select is(
  revoke_sessions('0430a000-0000-0000-0000-000000000008', true, 'https://fcm.googleapis.com/fcm/send/pgtap-043-96-b1') ->> 'sessions',
  '1',
  'one other phone signed out'
);
reset role;
select is(
  (select array_agg(id::text order by id) from auth.sessions where user_id = '0430a000-0000-0000-0000-000000000008'),
  array['96000000-0000-0000-0000-0000000000b1'],
  'this phone keeps its session'
);
select is(
  (select array_agg(endpoint order by endpoint) from push_subscriptions where user_id = '0430a000-0000-0000-0000-000000000008'),
  array['https://fcm.googleapis.com/fcm/send/pgtap-043-96-b1'],
  'and its pushes'
);

-- ---------------------------------------------------------------------------
-- 5. Firing signs out everywhere by itself
-- ---------------------------------------------------------------------------
select issue_login_code('0430a000-0000-0000-0000-000000000008', '0430a000-0000-0000-0000-000000000001', 'h-96-2');
-- the director fires her (the guard reads who is editing)
set local request.jwt.claims = '{"sub":"0430a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set is_active = false where id = '0430a000-0000-0000-0000-000000000008';
select ok(
  not exists (select 1 from auth.sessions where user_id = '0430a000-0000-0000-0000-000000000008')
  and not exists (select 1 from push_subscriptions where user_id = '0430a000-0000-0000-0000-000000000008')
  and not exists (select 1 from login_codes where user_id = '0430a000-0000-0000-0000-000000000008' and used_at is null and cancelled_at is null),
  'fired: sessions, push devices and open codes are gone'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"0430a000-0000-0000-0000-000000000008","role":"authenticated"}';
select ok(auth_company_id() is null, 'a fired person reads nothing of the company');
select is(
  (select is_active from profiles where id = '0430a000-0000-0000-0000-000000000008'),
  false,
  'but sees their own row — the server says «Аккаунт отключён»'
);
reset role;

select * from finish();
rollback;
