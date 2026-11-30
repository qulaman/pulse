-- D-130: «Выполнено» after a rework is one call — transition_task walks rework → accepted →
-- pending_review itself, the report travels in the same transaction, a replay of the key is a
-- duplicate, and nobody else can walk that edge.
-- Counts are scoped to this file's rows: dev holds other people's tasks and queues.
-- Fixtures — the copy of supabase/seed.sql below: director …0001, Марат …0007, Ерлан Б. …0005.
begin;
select plan(12);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0400c000-0000-0000-0000-000000000000', 'pgtap-040 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-040-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000002', '0400a000-0000-0000-0000-000000000003',
                    '0400a000-0000-0000-0000-000000000004', '0400a000-0000-0000-0000-000000000005', '0400a000-0000-0000-0000-000000000006',
                    '0400a000-0000-0000-0000-000000000007', '0400a000-0000-0000-0000-000000000008', '0400a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0400a000-0000-0000-0000-000000000001', '0400c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0400a000-0000-0000-0000-000000000002', '0400c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0400a000-0000-0000-0000-000000000003', '0400c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0400a000-0000-0000-0000-000000000004', '0400c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0400a000-0000-0000-0000-000000000005', '0400c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0400a000-0000-0000-0000-000000000006', '0400c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0400a000-0000-0000-0000-000000000007', '0400c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0400a000-0000-0000-0000-000000000008', '0400c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0400a000-0000-0000-0000-000000000009', '0400c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0400d000-0000-0000-0000-000000000001', '0400c000-0000-0000-0000-000000000000', 'Продажи', '0400a000-0000-0000-0000-000000000002', null),
  ('0400d000-0000-0000-0000-000000000002', '0400c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0400a000-0000-0000-0000-000000000002'::uuid, '0400d000-0000-0000-0000-000000000001'::uuid),
               ('0400a000-0000-0000-0000-000000000007'::uuid, '0400d000-0000-0000-0000-000000000001'::uuid),
               ('0400a000-0000-0000-0000-000000000003'::uuid, '0400d000-0000-0000-0000-000000000002'::uuid),
               ('0400a000-0000-0000-0000-000000000008'::uuid, '0400d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0400b000-0000-0000-0000-000000000001', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0400b000-0000-0000-0000-000000000002', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0400b000-0000-0000-0000-000000000010', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0400b000-0000-0000-0000-000000000003', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0400b000-0000-0000-0000-000000000004', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0400b000-0000-0000-0000-000000000005', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0400b000-0000-0000-0000-000000000006', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0400b000-0000-0000-0000-000000000007', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0400b000-0000-0000-0000-000000000008', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0400b000-0000-0000-0000-000000000009', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0400c000-0000-0000-0000-000000000000', '0400b000-0000-0000-0000-000000000002', '0400a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0400c000-0000-0000-0000-000000000000', '0400b000-0000-0000-0000-000000000008', '0400a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0400e000-0000-0000-0000-000000000001', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', '0400c000-0000-0000-0000-000000000000/0400a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0400e000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0400f000-0000-0000-0000-000000000001', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('04009000-0000-0000-0000-000000000001', '0400c000-0000-0000-0000-000000000000', '0400a000-0000-0000-0000-000000000001', 'parsed', '0400c000-0000-0000-0000-000000000000/0400a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


set local request.jwt.claims = '{"sub":"0400a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set role = 'employee', is_active = true
 where id in ('0400a000-0000-0000-0000-000000000007', '0400a000-0000-0000-0000-000000000005');
update companies set settings = jsonb_set(coalesce(settings, '{}'), '{delivery_window}', '{"from":"00:00","to":"23:59"}')
 where id = '0400c000-0000-0000-0000-000000000000';

insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline, created_at, accepted_at) values
  ('96000000-0000-0000-0000-000000000001', '0400c000-0000-0000-0000-000000000000',
   '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000007', 'Смета ERG, доработка', 'rework',
   now() + interval '1 day', now() - interval '1 day', now() - interval '1 day'),
  ('96000000-0000-0000-0000-000000000002', '0400c000-0000-0000-0000-000000000000',
   '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000007', 'Договор, доработка', 'rework',
   now() + interval '1 day', now() - interval '1 day', now() - interval '1 day'),
  ('96000000-0000-0000-0000-000000000003', '0400c000-0000-0000-0000-000000000000',
   '0400a000-0000-0000-0000-000000000001', '0400a000-0000-0000-0000-000000000007', 'Пропуска, новая', 'sent',
   now() + interval '1 day', now() - interval '1 hour', null);

-- ---------------------------------------------------------------------------
-- 1. The assignee hands the rework in with one call, the report inside it
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0400a000-0000-0000-0000-000000000007","role":"authenticated"}';

select lives_ok(
  $$ select transition_task('96000000-0000-0000-0000-000000000001', 'pending_review',
       '{"report":{"text":"Исправил итог и НДС"}}'::jsonb, '96000000-0000-0000-0000-0000000000a1') $$,
  'rework → pending_review by the assignee in one call'
);
select is(
  (select status from tasks where id = '96000000-0000-0000-0000-000000000001'),
  'pending_review'::task_status,
  'the task is on the director''s review'
);
select ok(
  (select completed_at is not null from tasks where id = '96000000-0000-0000-0000-000000000001'),
  'the handover time is set'
);
select is(
  (select content from task_messages
    where task_id = '96000000-0000-0000-0000-000000000001' and meta ->> 'report' = 'true'),
  'Исправил итог и НДС',
  'the report is in the thread, from the same transaction'
);
select is(
  ((transition_task('96000000-0000-0000-0000-000000000001', 'pending_review',
     '{"report":{"text":"Исправил итог и НДС"}}'::jsonb, '96000000-0000-0000-0000-0000000000a1')) ->> 'duplicate'),
  'true',
  'a replay of the same key is a duplicate'
);
select is(
  (select count(*)::int from task_messages
    where task_id = '96000000-0000-0000-0000-000000000001' and meta ->> 'report' = 'true'),
  1,
  'the replay wrote no second report'
);
reset role;
select is(
  (select count(*)::int from notification_deliveries
    where task_id = '96000000-0000-0000-0000-000000000001' and event_kind = 'pending_review'
      and user_id = '0400a000-0000-0000-0000-000000000001'),
  1,
  'the director gets one «на приёмку»'
);
select is(
  (select count(*)::int from notification_deliveries
    where task_id = '96000000-0000-0000-0000-000000000001' and event_kind not in ('pending_review', 'message')),
  0,
  'the step through «accepted» pushes nothing of its own'
);

-- ---------------------------------------------------------------------------
-- 2. Nobody else walks that edge, and it is not a way around «Принял»
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0400a000-0000-0000-0000-000000000005","role":"authenticated"}';
select throws_ok(
  $$ select transition_task('96000000-0000-0000-0000-000000000002', 'pending_review', '{}'::jsonb) $$,
  'P0001', 'invalid_transition',
  'another employee cannot hand in someone''s rework'
);
set local request.jwt.claims = '{"sub":"0400a000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ select transition_task('96000000-0000-0000-0000-000000000002', 'pending_review', '{}'::jsonb) $$,
  'P0001', 'invalid_transition',
  'the director cannot hand it in for the employee'
);
reset role;
select is(
  (select status from tasks where id = '96000000-0000-0000-0000-000000000002'),
  'rework'::task_status,
  'a refused call leaves the rework as it was'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"0400a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok(
  $$ select transition_task('96000000-0000-0000-0000-000000000003', 'pending_review', '{}'::jsonb) $$,
  'P0001', 'invalid_transition',
  'a new task still has to be taken first — only rework is walked'
);

reset role;
select * from finish();
rollback;
