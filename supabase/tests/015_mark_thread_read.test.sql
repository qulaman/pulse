-- The read cursor moves through mark_thread_read() and only forward (D-61, наряд 011E):
-- an offline replay of an older «Прочитал» must not light the row up again, and the
-- cursor of one person is never the cursor of another.
begin;
select plan(6);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0150c000-0000-0000-0000-000000000000', 'pgtap-015 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-015-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0150a000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000002', '0150a000-0000-0000-0000-000000000003',
                    '0150a000-0000-0000-0000-000000000004', '0150a000-0000-0000-0000-000000000005', '0150a000-0000-0000-0000-000000000006',
                    '0150a000-0000-0000-0000-000000000007', '0150a000-0000-0000-0000-000000000008', '0150a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0150a000-0000-0000-0000-000000000001', '0150c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0150a000-0000-0000-0000-000000000002', '0150c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0150a000-0000-0000-0000-000000000003', '0150c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0150a000-0000-0000-0000-000000000004', '0150c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0150a000-0000-0000-0000-000000000005', '0150c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0150a000-0000-0000-0000-000000000006', '0150c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0150a000-0000-0000-0000-000000000007', '0150c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0150a000-0000-0000-0000-000000000008', '0150c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0150a000-0000-0000-0000-000000000009', '0150c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0150d000-0000-0000-0000-000000000001', '0150c000-0000-0000-0000-000000000000', 'Продажи', '0150a000-0000-0000-0000-000000000002', null),
  ('0150d000-0000-0000-0000-000000000002', '0150c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0150a000-0000-0000-0000-000000000002'::uuid, '0150d000-0000-0000-0000-000000000001'::uuid),
               ('0150a000-0000-0000-0000-000000000007'::uuid, '0150d000-0000-0000-0000-000000000001'::uuid),
               ('0150a000-0000-0000-0000-000000000003'::uuid, '0150d000-0000-0000-0000-000000000002'::uuid),
               ('0150a000-0000-0000-0000-000000000008'::uuid, '0150d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0150b000-0000-0000-0000-000000000001', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0150b000-0000-0000-0000-000000000002', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0150b000-0000-0000-0000-000000000010', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0150b000-0000-0000-0000-000000000003', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0150b000-0000-0000-0000-000000000004', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0150b000-0000-0000-0000-000000000005', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0150b000-0000-0000-0000-000000000006', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0150b000-0000-0000-0000-000000000007', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0150b000-0000-0000-0000-000000000008', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0150b000-0000-0000-0000-000000000009', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0150c000-0000-0000-0000-000000000000', '0150b000-0000-0000-0000-000000000002', '0150a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0150c000-0000-0000-0000-000000000000', '0150b000-0000-0000-0000-000000000008', '0150a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0150e000-0000-0000-0000-000000000001', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', '0150c000-0000-0000-0000-000000000000/0150a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0150e000-0000-0000-0000-000000000001', '0150a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0150f000-0000-0000-0000-000000000001', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('01509000-0000-0000-0000-000000000001', '0150c000-0000-0000-0000-000000000000', '0150a000-0000-0000-0000-000000000001', 'parsed', '0150c000-0000-0000-0000-000000000000/0150a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- a task of another company, to prove the function refuses what the caller cannot see
insert into companies (id, name) values ('99999999-9999-9999-9999-999999999999', 'Чужая компания');
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
values ('00000000-0000-0000-0000-000000000000', '99999999-0000-0000-0000-000000000001',
        'authenticated', 'authenticated', 'foreign@demo.local', now(), now(), '', '', '', '', '', '', '', '');
insert into profiles (id, company_id, full_name, role) values
  ('99999999-0000-0000-0000-000000000001', '99999999-9999-9999-9999-999999999999', 'Чужой Директор', 'director');
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('99999999-0000-0000-0000-000000000002', '99999999-9999-9999-9999-999999999999',
   '99999999-0000-0000-0000-000000000001', '99999999-0000-0000-0000-000000000001', 'Чужая задача', 'sent');

-- the director reads Марат's thread (task 004) up to seq 5
set local role authenticated;
set local request.jwt.claims = '{"sub":"0150a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  mark_thread_read('0150b000-0000-0000-0000-000000000004'::uuid, 5::bigint),
  5::bigint,
  'the cursor is set and returned'
);

-- the same «Прочитал» replayed from the outbox with an older seq changes nothing
select is(
  mark_thread_read('0150b000-0000-0000-0000-000000000004'::uuid, 2::bigint),
  5::bigint,
  'an older seq never drags the cursor back'
);
select is(
  (select last_seq from task_reads
    where task_id = '0150b000-0000-0000-0000-000000000004'
      and user_id = '0150a000-0000-0000-0000-000000000001'),
  5::bigint,
  'the stored cursor is the greatest of the two'
);

-- a task of another company is not a task this caller has
select throws_ok(
  $$ select mark_thread_read('99999999-0000-0000-0000-000000000002'::uuid, 1::bigint) $$,
  'P0001',
  'task_not_found',
  'a thread of another company cannot be marked read'
);

-- Марат keeps his own cursor on the same task
set local request.jwt.claims = '{"sub":"0150a000-0000-0000-0000-000000000007","role":"authenticated"}';
select is(
  mark_thread_read('0150b000-0000-0000-0000-000000000004'::uuid, 3::bigint),
  3::bigint,
  'the employee writes their own row'
);

set local role postgres;
select is(
  (select last_seq from task_reads
    where task_id = '0150b000-0000-0000-0000-000000000004'
      and user_id = '0150a000-0000-0000-0000-000000000001'),
  5::bigint,
  'and leaves the director''s cursor where it was'
);

select * from finish();
rollback;
