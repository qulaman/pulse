-- Every word of a thread reaches the other side once (D-64, наряд 011B): one `message`
-- row per recipient, collapsed while it is still queued, and the three events that have
-- a push of their own are not doubled.
begin;
select plan(8);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0160c000-0000-0000-0000-000000000000', 'pgtap-016 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-016-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0160a000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000002', '0160a000-0000-0000-0000-000000000003',
                    '0160a000-0000-0000-0000-000000000004', '0160a000-0000-0000-0000-000000000005', '0160a000-0000-0000-0000-000000000006',
                    '0160a000-0000-0000-0000-000000000007', '0160a000-0000-0000-0000-000000000008', '0160a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0160a000-0000-0000-0000-000000000001', '0160c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0160a000-0000-0000-0000-000000000002', '0160c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0160a000-0000-0000-0000-000000000003', '0160c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0160a000-0000-0000-0000-000000000004', '0160c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0160a000-0000-0000-0000-000000000005', '0160c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0160a000-0000-0000-0000-000000000006', '0160c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0160a000-0000-0000-0000-000000000007', '0160c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0160a000-0000-0000-0000-000000000008', '0160c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0160a000-0000-0000-0000-000000000009', '0160c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0160d000-0000-0000-0000-000000000001', '0160c000-0000-0000-0000-000000000000', 'Продажи', '0160a000-0000-0000-0000-000000000002', null),
  ('0160d000-0000-0000-0000-000000000002', '0160c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0160a000-0000-0000-0000-000000000002'::uuid, '0160d000-0000-0000-0000-000000000001'::uuid),
               ('0160a000-0000-0000-0000-000000000007'::uuid, '0160d000-0000-0000-0000-000000000001'::uuid),
               ('0160a000-0000-0000-0000-000000000003'::uuid, '0160d000-0000-0000-0000-000000000002'::uuid),
               ('0160a000-0000-0000-0000-000000000008'::uuid, '0160d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0160b000-0000-0000-0000-000000000001', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0160b000-0000-0000-0000-000000000002', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0160b000-0000-0000-0000-000000000010', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0160b000-0000-0000-0000-000000000003', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0160b000-0000-0000-0000-000000000004', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0160b000-0000-0000-0000-000000000005', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0160b000-0000-0000-0000-000000000006', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0160b000-0000-0000-0000-000000000007', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0160b000-0000-0000-0000-000000000008', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0160b000-0000-0000-0000-000000000009', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0160c000-0000-0000-0000-000000000000', '0160b000-0000-0000-0000-000000000002', '0160a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0160c000-0000-0000-0000-000000000000', '0160b000-0000-0000-0000-000000000008', '0160a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0160e000-0000-0000-0000-000000000001', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', '0160c000-0000-0000-0000-000000000000/0160a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0160e000-0000-0000-0000-000000000001', '0160a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0160f000-0000-0000-0000-000000000001', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('01609000-0000-0000-0000-000000000001', '0160c000-0000-0000-0000-000000000000', '0160a000-0000-0000-0000-000000000001', 'parsed', '0160c000-0000-0000-0000-000000000000/0160a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


set local role authenticated;

-- Марат writes in his own task 004 (author: the director)
set local request.jwt.claims = '{"sub":"0160a000-0000-0000-0000-000000000007","role":"authenticated"}';
insert into task_messages (company_id, task_id, sender_id, type, content)
values ('0160c000-0000-0000-0000-000000000000', '0160b000-0000-0000-0000-000000000004',
        '0160a000-0000-0000-0000-000000000007', 'text', 'Сделал, отчёт в папке');

-- the receipts are the director's rows: Марат cannot read them, they are counted as the service
reset role;
select is(
  (select count(*) from notification_deliveries
    where task_id = '0160b000-0000-0000-0000-000000000004' and event_kind = 'message'),
  1::bigint,
  'one row: the author hears it, the sender does not'
);
select is(
  (select user_id from notification_deliveries
    where task_id = '0160b000-0000-0000-0000-000000000004' and event_kind = 'message'),
  '0160a000-0000-0000-0000-000000000001'::uuid,
  'and the one who hears it is the task author'
);
select is(
  (select (meta->>'count')::int from notification_deliveries
    where task_id = '0160b000-0000-0000-0000-000000000004' and event_kind = 'message'),
  1,
  'the first word is one word'
);

-- a second word while the first is still queued: the same buzz, not a new one
set local role authenticated;
insert into task_messages (company_id, task_id, sender_id, type, content)
values ('0160c000-0000-0000-0000-000000000000', '0160b000-0000-0000-0000-000000000004',
        '0160a000-0000-0000-0000-000000000007', 'text', 'И ещё вопрос по смете');
reset role;
select is(
  (select count(*) from notification_deliveries
    where task_id = '0160b000-0000-0000-0000-000000000004' and event_kind = 'message'),
  1::bigint,
  'messages in a row collapse into the queued row'
);
select is(
  (select meta->>'body' from notification_deliveries
    where task_id = '0160b000-0000-0000-0000-000000000004' and event_kind = 'message'),
  '2 новых сообщения · И ещё вопрос по смете',
  'the body counts them and keeps the last words'
);

-- the report of a handover and the reason of a «Не могу» keep their own pushes; transition_task
-- writes them, a client may not (D-226), so they are written as the service
insert into task_messages (company_id, task_id, sender_id, type, content, meta)
values ('0160c000-0000-0000-0000-000000000000', '0160b000-0000-0000-0000-000000000004',
        '0160a000-0000-0000-0000-000000000007', 'text', 'Готово', '{"report": true}'::jsonb),
       ('0160c000-0000-0000-0000-000000000000', '0160b000-0000-0000-0000-000000000004',
        '0160a000-0000-0000-0000-000000000007', 'text', 'Занят срочным', '{"decline_reason": true}'::jsonb);
select is(
  (select (meta->>'count')::int from notification_deliveries
    where task_id = '0160b000-0000-0000-0000-000000000004' and event_kind = 'message'),
  2,
  'a report and a decline reason are not messages'
);

-- the director writes to the employee: the row waits for the delivery window
set local role authenticated;
set local request.jwt.claims = '{"sub":"0160a000-0000-0000-0000-000000000001","role":"authenticated"}';
insert into task_messages (company_id, task_id, sender_id, type, content)
values ('0160c000-0000-0000-0000-000000000000', '0160b000-0000-0000-0000-000000000003',
        '0160a000-0000-0000-0000-000000000001', 'text', 'Да, до пятницы');
select is(
  (select count(*) from notification_deliveries
    where task_id = '0160b000-0000-0000-0000-000000000003' and event_kind = 'message'
      and user_id = '0160a000-0000-0000-0000-000000000006'
      and deliver_after >= now() - interval '1 second'),
  1::bigint,
  'the employee hears the director, in the delivery window'
);

-- reading the thread closes the receipt (seq is one sequence for every thread: read up to the last)
select mark_thread_read('0160b000-0000-0000-0000-000000000004'::uuid,
  (select max(seq) from task_messages where task_id = '0160b000-0000-0000-0000-000000000004'));
select is(
  (select count(*) from notification_deliveries
    where task_id = '0160b000-0000-0000-0000-000000000004' and event_kind = 'message'
      and acted_at is not null),
  1::bigint,
  '«Прочитал» closes the message receipt it covers'
);

set local role postgres;
select * from finish();
rollback;
