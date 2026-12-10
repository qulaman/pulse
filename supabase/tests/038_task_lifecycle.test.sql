-- D-128: the task's life between the director and the employee — «Не могу» from rework with
-- a suggested colleague, «Нужно больше времени» and its answers, honest «Срок», «Напомнить»,
-- a reassign with a new deadline and a word, «Скоро срок», no «Просрочено» while a request waits.
-- Counts are scoped to this file's rows: dev holds other people's tasks and queues.
-- Fixtures — the copy of supabase/seed.sql below: director …0001, Марат …0007, Ерлан Б. …0005.
begin;
select plan(53);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0380c000-0000-0000-0000-000000000000', 'pgtap-038 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-038-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000002', '0380a000-0000-0000-0000-000000000003',
                    '0380a000-0000-0000-0000-000000000004', '0380a000-0000-0000-0000-000000000005', '0380a000-0000-0000-0000-000000000006',
                    '0380a000-0000-0000-0000-000000000007', '0380a000-0000-0000-0000-000000000008', '0380a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0380a000-0000-0000-0000-000000000001', '0380c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0380a000-0000-0000-0000-000000000002', '0380c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0380a000-0000-0000-0000-000000000003', '0380c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0380a000-0000-0000-0000-000000000004', '0380c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0380a000-0000-0000-0000-000000000005', '0380c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0380a000-0000-0000-0000-000000000006', '0380c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0380a000-0000-0000-0000-000000000007', '0380c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0380a000-0000-0000-0000-000000000008', '0380c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0380a000-0000-0000-0000-000000000009', '0380c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0380d000-0000-0000-0000-000000000001', '0380c000-0000-0000-0000-000000000000', 'Продажи', '0380a000-0000-0000-0000-000000000002', null),
  ('0380d000-0000-0000-0000-000000000002', '0380c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0380a000-0000-0000-0000-000000000002'::uuid, '0380d000-0000-0000-0000-000000000001'::uuid),
               ('0380a000-0000-0000-0000-000000000007'::uuid, '0380d000-0000-0000-0000-000000000001'::uuid),
               ('0380a000-0000-0000-0000-000000000003'::uuid, '0380d000-0000-0000-0000-000000000002'::uuid),
               ('0380a000-0000-0000-0000-000000000008'::uuid, '0380d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0380b000-0000-0000-0000-000000000001', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0380b000-0000-0000-0000-000000000002', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0380b000-0000-0000-0000-000000000010', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0380b000-0000-0000-0000-000000000003', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0380b000-0000-0000-0000-000000000004', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0380b000-0000-0000-0000-000000000005', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0380b000-0000-0000-0000-000000000006', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0380b000-0000-0000-0000-000000000007', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0380b000-0000-0000-0000-000000000008', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0380b000-0000-0000-0000-000000000009', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0380c000-0000-0000-0000-000000000000', '0380b000-0000-0000-0000-000000000002', '0380a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0380c000-0000-0000-0000-000000000000', '0380b000-0000-0000-0000-000000000008', '0380a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0380e000-0000-0000-0000-000000000001', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', '0380c000-0000-0000-0000-000000000000/0380a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0380e000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0380f000-0000-0000-0000-000000000001', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('03809000-0000-0000-0000-000000000001', '0380c000-0000-0000-0000-000000000000', '0380a000-0000-0000-0000-000000000001', 'parsed', '0380c000-0000-0000-0000-000000000000/0380a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


set local request.jwt.claims = '{"sub":"0380a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set role = 'employee', is_active = true
 where id in ('0380a000-0000-0000-0000-000000000007', '0380a000-0000-0000-0000-000000000005');
update companies set settings = jsonb_set(coalesce(settings, '{}'), '{delivery_window}', '{"from":"00:00","to":"23:59"}')
 where id = '0380c000-0000-0000-0000-000000000000';

-- the tasks given earlier are the service's rows: a task a person inserts is born at the base's time
set local request.jwt.claims = '{}';
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline, created_at, accepted_at) values
  ('95000000-0000-0000-0000-000000000001', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Смета ERG', 'rework',
   now() + interval '1 day', now() - interval '1 day', now() - interval '1 day'),
  ('95000000-0000-0000-0000-000000000002', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Договор с поставщиком', 'sent',
   now() + interval '1 day', now() - interval '1 hour', null),
  ('95000000-0000-0000-0000-000000000003', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Пропуска на объект', 'accepted',
   now() + interval '1 day', now() - interval '1 hour', now() - interval '1 hour'),
  ('95000000-0000-0000-0000-000000000004', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Акт приёмки', 'accepted',
   now() + interval '1 day', now() - interval '1 hour', now() - interval '1 hour'),
  ('95000000-0000-0000-0000-000000000005', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Отчёт по складу', 'accepted',
   now() + interval '2 day', now() - interval '1 hour', now() - interval '1 hour'),
  ('95000000-0000-0000-0000-000000000006', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Сверка кассы', 'accepted',
   now() + interval '1 day', now() - interval '1 hour', now() - interval '1 hour'),
  ('95000000-0000-0000-0000-000000000007', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Забрать груз', 'accepted',
   now() + interval '1 hour', now() - interval '1 day', now() - interval '1 day'),
  ('95000000-0000-0000-0000-000000000008', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Счёт Полиграфу', 'accepted',
   now() - interval '10 minute', now() - interval '1 day', now() - interval '1 day'),
  ('95000000-0000-0000-0000-000000000009', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Счёт КазАзоту', 'accepted',
   now() - interval '10 minute', now() - interval '1 day', now() - interval '1 day'),
  ('95000000-0000-0000-0000-000000000010', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Позвонить в банк', 'accepted',
   now() + interval '30 minute', now() - interval '5 hour', now() - interval '5 hour'),
  ('95000000-0000-0000-0000-000000000011', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Купить бумагу', 'accepted',
   now() + interval '30 minute', now() - interval '1 hour', now() - interval '1 hour'),
  ('95000000-0000-0000-0000-000000000012', '0380c000-0000-0000-0000-000000000000',
   '0380a000-0000-0000-0000-000000000001', '0380a000-0000-0000-0000-000000000007', 'Фото объекта', 'accepted',
   now() + interval '1 day', now() - interval '1 hour', now() - interval '1 hour');

-- ---------------------------------------------------------------------------
-- 1. «Не могу» from rework, «Это к другому»
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0380a000-0000-0000-0000-000000000007","role":"authenticated"}';

select throws_ok(
  $$ select transition_task('95000000-0000-0000-0000-000000000001', 'declined',
       '{"reason":"Это не ко мне","suggest_assignee_id":"0380a000-0000-0000-0000-000000000007"}'::jsonb) $$,
  'P0001', 'same_assignee',
  'an employee cannot suggest themselves'
);
select lives_ok(
  $$ select transition_task('95000000-0000-0000-0000-000000000001', 'declined',
       '{"reason":"Это не ко мне","suggest_assignee_id":"0380a000-0000-0000-0000-000000000005"}'::jsonb) $$,
  'rework → declined by the assignee, with a suggested colleague'
);
select is(
  (select status from tasks where id = '95000000-0000-0000-0000-000000000001'),
  'declined'::task_status,
  'the task is back with the director'
);
select is(
  (select meta ->> 'suggest_assignee_id' from task_messages
    where task_id = '95000000-0000-0000-0000-000000000001' and meta ->> 'decline_reason' = 'true'),
  '0380a000-0000-0000-0000-000000000005',
  'the reason row carries the suggestion'
);
reset role;
select ok(
  (select meta ->> 'body' from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000001' and event_kind = 'declined') like '%предлагает: %',
  'the director''s push says the reason and the suggestion'
);

-- ---------------------------------------------------------------------------
-- 2. «Возьму, но к …» on a new task, a second request replaces the first
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0380a000-0000-0000-0000-000000000005","role":"authenticated"}';
select throws_ok(
  $$ select request_deadline('95000000-0000-0000-0000-000000000002', now() + interval '2 day') $$,
  'P0001', 'forbidden',
  'only the assignee asks for time'
);
set local request.jwt.claims = '{"sub":"0380a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok(
  $$ select request_deadline('95000000-0000-0000-0000-000000000002', now() - interval '1 hour') $$,
  'P0001', 'bad_deadline',
  'a time already behind is not a request'
);
select is(
  (select (request_deadline('95000000-0000-0000-0000-000000000002', now() + interval '2 day', 'жду поставку')) ->> 'accepted'),
  'true',
  'a request on a new task takes it'
);
select is(
  (select status from tasks where id = '95000000-0000-0000-0000-000000000002'),
  'accepted'::task_status,
  'the task is in work'
);
reset role;
select ok(
  (select acted_at is not null from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000002' and event_kind = 'task_sent'),
  'the director''s receipt says «принял»'
);
select is(
  (select category from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000002' and event_kind = 'message'
      and user_id = '0380a000-0000-0000-0000-000000000001'),
  'questions',
  'the director gets the request as a question'
);
select ok(
  (select meta ->> 'title' from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000002' and event_kind = 'message'
      and user_id = '0380a000-0000-0000-0000-000000000001') like 'Просит срок · %',
  'the push says what is asked'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"0380a000-0000-0000-0000-000000000007","role":"authenticated"}';
select lives_ok(
  $$ select request_deadline('95000000-0000-0000-0000-000000000002', now() + interval '3 day') $$,
  'a second request'
);
select is(
  (select count(*) from task_messages
    where task_id = '95000000-0000-0000-0000-000000000002' and meta ->> 'time_request' = 'true'
      and meta ->> 'answered_at' is null),
  1::bigint,
  'only the newest request waits'
);
reset role;
select is(
  (select count(*) from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000002' and event_kind = 'message'
      and user_id = '0380a000-0000-0000-0000-000000000001'),
  2::bigint,
  'each request is its own push, never folded into chat'
);

-- ---------------------------------------------------------------------------
-- 3. «Согласовать» / «Оставить прежний»
-- ---------------------------------------------------------------------------
set local role authenticated;
select throws_ok(
  $$ select answer_deadline_request('95000000-0000-0000-0000-000000000002', true) $$,
  'P0001', 'forbidden',
  'the employee does not grant their own time'
);
set local request.jwt.claims = '{"sub":"0380a000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ select answer_deadline_request('95000000-0000-0000-0000-000000000003', true) $$,
  'P0001', 'no_request',
  'nothing to answer without a request'
);
select lives_ok(
  $$ select answer_deadline_request('95000000-0000-0000-0000-000000000002', true) $$,
  'the director grants the time'
);
select is(
  (select deadline from tasks where id = '95000000-0000-0000-0000-000000000002'),
  (select (meta ->> 'proposed_deadline')::timestamptz from task_messages
    where task_id = '95000000-0000-0000-0000-000000000002' and meta ->> 'answer' = 'approved'),
  'the deadline is the one asked for'
);
select ok(
  (select content from task_messages
    where task_id = '95000000-0000-0000-0000-000000000002' and type = 'system'
    order by seq desc limit 1) like 'Срок согласован: до %',
  'the thread says it was granted'
);
reset role;
select is(
  (select count(*) from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000002' and event_kind = 'deadline_extended'
      and user_id = '0380a000-0000-0000-0000-000000000007'),
  1::bigint,
  'the employee hears «Срок согласован»'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"0380a000-0000-0000-0000-000000000007","role":"authenticated"}';
select lives_ok(
  $$ select request_deadline('95000000-0000-0000-0000-000000000003', now() + interval '4 day') $$,
  'a request on work in hand'
);
set local request.jwt.claims = '{"sub":"0380a000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ select answer_deadline_request('95000000-0000-0000-0000-000000000003', false) $$,
  'the director keeps the deadline'
);
select is(
  (select deadline::date from tasks where id = '95000000-0000-0000-0000-000000000003'),
  (now() + interval '1 day')::date,
  'the deadline did not move'
);
reset role;
select is(
  (select count(*) from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000003' and event_kind = 'deadline_kept'),
  1::bigint,
  'the employee hears «Срок прежний»'
);

-- ---------------------------------------------------------------------------
-- 4. «Срок»: a request answered by another date; earlier rings, later does not
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0380a000-0000-0000-0000-000000000007","role":"authenticated"}';
select lives_ok(
  $$ select request_deadline('95000000-0000-0000-0000-000000000004', now() + interval '5 day') $$,
  'a request'
);
set local request.jwt.claims = '{"sub":"0380a000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ select extend_task_deadline('95000000-0000-0000-0000-000000000004', now() + interval '2 day') $$,
  'the director names another date'
);
select is(
  (select meta ->> 'answer' from task_messages
    where task_id = '95000000-0000-0000-0000-000000000004' and meta ->> 'time_request' = 'true'),
  'changed',
  'the request is answered by it'
);
select ok(
  (select content from task_messages
    where task_id = '95000000-0000-0000-0000-000000000004' and type = 'system'
    order by seq desc limit 1) like 'Новый срок: до %',
  'the thread says «Новый срок»'
);

select lives_ok(
  $$ select extend_task_deadline('95000000-0000-0000-0000-000000000005', now() + interval '1 day') $$,
  'the deadline comes closer'
);
select ok(
  (select content from task_messages
    where task_id = '95000000-0000-0000-0000-000000000005' and type = 'system'
    order by seq desc limit 1) like 'Срок перенесён раньше: до %',
  'the words say it is earlier'
);
reset role;
select is(
  (select count(*) from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000005' and event_kind = 'deadline_moved'),
  1::bigint,
  'an earlier deadline rings'
);
set local role authenticated;
select lives_ok(
  $$ select extend_task_deadline('95000000-0000-0000-0000-000000000005', now() + interval '6 day') $$,
  'the deadline moves away'
);
select ok(
  (select content from task_messages
    where task_id = '95000000-0000-0000-0000-000000000005' and type = 'system'
    order by seq desc limit 1) like 'Срок продлён до %',
  'the words say it is later'
);

-- ---------------------------------------------------------------------------
-- 5. «Напомнить»: once per half hour, never an answer to a question
-- ---------------------------------------------------------------------------
reset role;
insert into task_messages (company_id, task_id, sender_id, type, content, meta)
values ('0380c000-0000-0000-0000-000000000000', '95000000-0000-0000-0000-000000000006',
        '0380a000-0000-0000-0000-000000000007', 'text', 'Какая касса?', '{"is_question": true}');
set local role authenticated;
select is(
  (select (nudge_task('95000000-0000-0000-0000-000000000006')) ->> 'too_soon'),
  'false',
  'the director reminds'
);
select is(
  (select (nudge_task('95000000-0000-0000-0000-000000000006')) ->> 'too_soon'),
  'true',
  'a second tap within half an hour is only a receipt'
);
reset role;
select is(
  (select count(*) from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000006' and event_kind = 'task_nudge'),
  1::bigint,
  'one push, not two'
);
select ok(
  (select meta ->> 'answered_at' is null from task_messages
    where task_id = '95000000-0000-0000-0000-000000000006' and meta ->> 'is_question' = 'true'),
  'the employee''s question stays open'
);

-- ---------------------------------------------------------------------------
-- 6. «Переназначить» with a new deadline and a word
-- ---------------------------------------------------------------------------
set local role authenticated;
select is(
  (select (reassign_task('95000000-0000-0000-0000-000000000007', '0380a000-0000-0000-0000-000000000005',
                         null, now() + interval '3 day', true, 'Ключи у охраны')) ->> 'assignee' is not null),
  true,
  'the director reassigns with a new deadline and a word'
);
select is(
  (select deadline::date from tasks
    where parent_task_id = '95000000-0000-0000-0000-000000000007'),
  (now() + interval '3 day')::date,
  'the new task has the new deadline'
);
select ok(
  (select content from task_messages m join tasks t on t.id = m.task_id
    where t.parent_task_id = '95000000-0000-0000-0000-000000000007' and m.type = 'system') like 'Передал %',
  'the new person learns where it came from'
);
reset role;
select is(
  (select count(*) from notification_deliveries d join tasks t on t.id = d.task_id
    where t.parent_task_id = '95000000-0000-0000-0000-000000000007' and d.event_kind = 'message'),
  0::bigint,
  'the handover word is not a second push'
);
select is(
  (select passed_to from tasks where id = '95000000-0000-0000-0000-000000000007'),
  '0380a000-0000-0000-0000-000000000005'::uuid,
  'the old task knows who took over'
);
select ok(
  (select meta ->> 'title' from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000007' and event_kind = 'revoked') like 'Задача передана · %',
  'the old holder hears «передана», not «отозвано»'
);

-- ---------------------------------------------------------------------------
-- 7. No «Просрочено» while a request waits; «Скоро срок» an hour ahead
-- ---------------------------------------------------------------------------
reset role;
update notification_deliveries set status = 'sent'
 where task_id in ('95000000-0000-0000-0000-000000000008', '95000000-0000-0000-0000-000000000009');
insert into task_messages (company_id, task_id, sender_id, type, content, meta)
values ('0380c000-0000-0000-0000-000000000000', '95000000-0000-0000-0000-000000000008',
        '0380a000-0000-0000-0000-000000000007', 'text', 'Прошу срок до завтра',
        jsonb_build_object('time_request', true, 'proposed_deadline', now() + interval '1 day'));
insert into notification_prefs (user_id, company_id, prefs)
values ('0380a000-0000-0000-0000-000000000001', '0380c000-0000-0000-0000-000000000000', '{"modes":{"overdue":"now"}}')
on conflict (user_id) do update
  set prefs = notification_prefs.prefs
              || jsonb_build_object('modes', coalesce(notification_prefs.prefs -> 'modes', '{}') || '{"overdue":"now"}');
select overdue_alerts_due(now());
select is(
  (select count(*) from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000008' and event_kind = 'task_overdue'),
  0::bigint,
  'a late task with a waiting request is not «Просрочено»'
);
select is(
  (select count(*) from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000009' and event_kind = 'task_overdue'),
  1::bigint,
  'a late task without one is'
);

select deadline_reminders_due(now());
select is(
  (select count(*) from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000010' and event_kind = 'deadline_soon'),
  1::bigint,
  'an hour ahead the employee hears «Скоро срок»'
);
select deadline_reminders_due(now());
select is(
  (select count(*) from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000010' and event_kind = 'deadline_soon'),
  1::bigint,
  'once per deadline'
);
select is(
  (select count(*) from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000011' and event_kind = 'deadline_soon'),
  0::bigint,
  'a task given for less than three hours gets no reminder'
);

-- ---------------------------------------------------------------------------
-- 8. A handover closes the request; the old holder cannot rewrite passed_to
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0380a000-0000-0000-0000-000000000007","role":"authenticated"}';
select lives_ok(
  $$ select request_deadline('95000000-0000-0000-0000-000000000012', now() + interval '2 day') $$,
  'a request'
);
select lives_ok(
  $$ select transition_task('95000000-0000-0000-0000-000000000012', 'pending_review',
       '{"report":{"partial":true}}'::jsonb) $$,
  'handed in, «сделано не всё»'
);
select is(
  (select meta ->> 'answer' from task_messages
    where task_id = '95000000-0000-0000-0000-000000000012' and meta ->> 'time_request' = 'true'),
  'closed',
  'the request is over with the handover'
);
select throws_ok(
  $$ update tasks set passed_to = '0380a000-0000-0000-0000-000000000005'
      where id = '95000000-0000-0000-0000-000000000003' $$,
  'P0001', 'forbidden_field_update',
  'the employee cannot write who took over'
);

select * from finish();
rollback;
