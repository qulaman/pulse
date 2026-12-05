-- Delivery outbox, tier 1: triggers queue rows, receipts are readable by the
-- director and the addressee only, subscriptions are strictly one's own and written by the server.
begin;
select plan(12);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0100c000-0000-0000-0000-000000000000', 'pgtap-010 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-010-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000002', '0100a000-0000-0000-0000-000000000003',
                    '0100a000-0000-0000-0000-000000000004', '0100a000-0000-0000-0000-000000000005', '0100a000-0000-0000-0000-000000000006',
                    '0100a000-0000-0000-0000-000000000007', '0100a000-0000-0000-0000-000000000008', '0100a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0100a000-0000-0000-0000-000000000001', '0100c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0100a000-0000-0000-0000-000000000002', '0100c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0100a000-0000-0000-0000-000000000003', '0100c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0100a000-0000-0000-0000-000000000004', '0100c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0100a000-0000-0000-0000-000000000005', '0100c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0100a000-0000-0000-0000-000000000006', '0100c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0100a000-0000-0000-0000-000000000007', '0100c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0100a000-0000-0000-0000-000000000008', '0100c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0100a000-0000-0000-0000-000000000009', '0100c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0100d000-0000-0000-0000-000000000001', '0100c000-0000-0000-0000-000000000000', 'Продажи', '0100a000-0000-0000-0000-000000000002', null),
  ('0100d000-0000-0000-0000-000000000002', '0100c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0100a000-0000-0000-0000-000000000002'::uuid, '0100d000-0000-0000-0000-000000000001'::uuid),
               ('0100a000-0000-0000-0000-000000000007'::uuid, '0100d000-0000-0000-0000-000000000001'::uuid),
               ('0100a000-0000-0000-0000-000000000003'::uuid, '0100d000-0000-0000-0000-000000000002'::uuid),
               ('0100a000-0000-0000-0000-000000000008'::uuid, '0100d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0100b000-0000-0000-0000-000000000001', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0100b000-0000-0000-0000-000000000002', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0100b000-0000-0000-0000-000000000010', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0100b000-0000-0000-0000-000000000003', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0100b000-0000-0000-0000-000000000004', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0100b000-0000-0000-0000-000000000005', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0100b000-0000-0000-0000-000000000006', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0100b000-0000-0000-0000-000000000007', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0100b000-0000-0000-0000-000000000008', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0100b000-0000-0000-0000-000000000009', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0100c000-0000-0000-0000-000000000000', '0100b000-0000-0000-0000-000000000002', '0100a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0100c000-0000-0000-0000-000000000000', '0100b000-0000-0000-0000-000000000008', '0100a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0100e000-0000-0000-0000-000000000001', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', '0100c000-0000-0000-0000-000000000000/0100a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0100e000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0100f000-0000-0000-0000-000000000001', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('01009000-0000-0000-0000-000000000001', '0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000001', 'parsed', '0100c000-0000-0000-0000-000000000000/0100a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- ---------------------------------------------------------------------------
-- The director hands out a task: one queued push for the assignee
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0100a000-0000-0000-0000-000000000001","role":"authenticated"}';

insert into tasks (id, company_id, author_id, assignee_id, title, status)
values ('90000000-0000-0000-0000-000000000001', '0100c000-0000-0000-0000-000000000000',
        '0100a000-0000-0000-0000-000000000001', '0100a000-0000-0000-0000-000000000007',
        'Проверить склад', 'sent');

select is(
  (select count(*) from notification_deliveries
    where task_id = '90000000-0000-0000-0000-000000000001' and event_kind = 'task_sent' and status = 'queued'),
  1::bigint,
  'sent task queues exactly one push for the assignee'
);
select is(
  (select user_id from notification_deliveries where task_id = '90000000-0000-0000-0000-000000000001' and event_kind = 'task_sent'),
  '0100a000-0000-0000-0000-000000000007'::uuid,
  'the push goes to the assignee'
);

-- an announcement reaches every active person except the kiosk and the author
insert into announcements (id, company_id, author_id, transcript)
values ('90000000-0000-0000-0000-000000000002', '0100c000-0000-0000-0000-000000000000',
        '0100a000-0000-0000-0000-000000000001', 'Завтра собрание');
select is(
  (select count(*) from notification_deliveries where event_kind = 'announcement' and meta->>'body' = 'Завтра собрание'),
  (select count(*) from profiles
    where company_id = '0100c000-0000-0000-0000-000000000000' and is_active and role <> 'tv'
      and id <> '0100a000-0000-0000-0000-000000000001'),
  'announcement queues one push per active person minus kiosk and author'
);

-- ---------------------------------------------------------------------------
-- A question from the assignee queues a push for the author
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0100a000-0000-0000-0000-000000000007","role":"authenticated"}';
insert into task_messages (company_id, task_id, sender_id, type, content, meta)
values ('0100c000-0000-0000-0000-000000000000', '90000000-0000-0000-0000-000000000001',
        '0100a000-0000-0000-0000-000000000007', 'text', 'Какой склад?', '{"is_question": true}');
-- the receipt belongs to the author: count it as the director, then return to the assignee.
-- A word of the thread is the event `message`, a question is flagged in its meta (D-64)
set local request.jwt.claims = '{"sub":"0100a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select count(*) from notification_deliveries
    where task_id = '90000000-0000-0000-0000-000000000001' and event_kind = 'message'
      and (meta->>'is_question')::boolean),
  1::bigint,
  'question queues a push for the author'
);
set local request.jwt.claims = '{"sub":"0100a000-0000-0000-0000-000000000007","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- Receipts: the addressee reads own rows, the director reads all, others none
-- ---------------------------------------------------------------------------
select is(
  (select count(*) from notification_deliveries where task_id = '90000000-0000-0000-0000-000000000001' and event_kind = 'task_sent'),
  1::bigint,
  'assignee reads own delivery row'
);
select is(
  (select count(*) from notification_deliveries
    where task_id = '90000000-0000-0000-0000-000000000001' and event_kind = 'message'
      and (meta->>'is_question')::boolean),
  0::bigint,
  'assignee does not read the director''s receipt row'
);

-- no update policy: an addressee cannot forge a receipt
update notification_deliveries set seen_at = now() where task_id = '90000000-0000-0000-0000-000000000001';
select is(
  (select count(*) from notification_deliveries
    where task_id = '90000000-0000-0000-0000-000000000001' and seen_at is not null),
  0::bigint,
  'addressee cannot stamp seen_at'
);

set local request.jwt.claims = '{"sub":"0100a000-0000-0000-0000-000000000005","role":"authenticated"}';
select is(
  (select count(*) from notification_deliveries where task_id = '90000000-0000-0000-0000-000000000001'),
  0::bigint,
  'another employee reads no receipts of that task'
);

-- ---------------------------------------------------------------------------
-- Subscriptions: the server registers a browser (/api/push/subscribe, service role); a person
-- reads her own only
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth)
     values ('0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000005',
             'https://fcm.googleapis.com/fcm/send/pgtap-010-own', 'k', 'a') $$,
  '42501',
  null,
  'employee registers no browser straight through PostgREST, not even her own'
);
select throws_ok(
  $$ insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth)
     values ('0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000007',
             'https://fcm.googleapis.com/fcm/send/pgtap-010-other', 'k', 'a') $$,
  '42501',
  null,
  'nor one for somebody else'
);

reset role;
insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth)
values ('0100c000-0000-0000-0000-000000000000', '0100a000-0000-0000-0000-000000000005',
        'https://fcm.googleapis.com/fcm/send/pgtap-010-own', 'k', 'a');
set local role authenticated;
select is(
  (select count(*) from push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/pgtap-010-own'),
  1::bigint,
  'the employee reads the browser the server registered for her'
);

set local request.jwt.claims = '{"sub":"0100a000-0000-0000-0000-000000000007","role":"authenticated"}';
select is(
  (select count(*) from push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/pgtap-010-own'),
  0::bigint,
  'another employee does not see that subscription'
);

select * from finish();
rollback;
