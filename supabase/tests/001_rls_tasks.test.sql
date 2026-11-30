-- RLS on tasks: cases 1, 3, 4, 5, 7 of docs/DATABASE.md "RLS-тесты".
-- Fixtures: the copy of supabase/seed.sql below.
begin;
select plan(6);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0010c000-0000-0000-0000-000000000000', 'pgtap-001 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-001-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0010a000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000002', '0010a000-0000-0000-0000-000000000003',
                    '0010a000-0000-0000-0000-000000000004', '0010a000-0000-0000-0000-000000000005', '0010a000-0000-0000-0000-000000000006',
                    '0010a000-0000-0000-0000-000000000007', '0010a000-0000-0000-0000-000000000008', '0010a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0010a000-0000-0000-0000-000000000001', '0010c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0010a000-0000-0000-0000-000000000002', '0010c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0010a000-0000-0000-0000-000000000003', '0010c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0010a000-0000-0000-0000-000000000004', '0010c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0010a000-0000-0000-0000-000000000005', '0010c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0010a000-0000-0000-0000-000000000006', '0010c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0010a000-0000-0000-0000-000000000007', '0010c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0010a000-0000-0000-0000-000000000008', '0010c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0010a000-0000-0000-0000-000000000009', '0010c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0010d000-0000-0000-0000-000000000001', '0010c000-0000-0000-0000-000000000000', 'Продажи', '0010a000-0000-0000-0000-000000000002', null),
  ('0010d000-0000-0000-0000-000000000002', '0010c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0010a000-0000-0000-0000-000000000002'::uuid, '0010d000-0000-0000-0000-000000000001'::uuid),
               ('0010a000-0000-0000-0000-000000000007'::uuid, '0010d000-0000-0000-0000-000000000001'::uuid),
               ('0010a000-0000-0000-0000-000000000003'::uuid, '0010d000-0000-0000-0000-000000000002'::uuid),
               ('0010a000-0000-0000-0000-000000000008'::uuid, '0010d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0010b000-0000-0000-0000-000000000001', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0010b000-0000-0000-0000-000000000002', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0010b000-0000-0000-0000-000000000010', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0010b000-0000-0000-0000-000000000003', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0010b000-0000-0000-0000-000000000004', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0010b000-0000-0000-0000-000000000005', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0010b000-0000-0000-0000-000000000006', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0010b000-0000-0000-0000-000000000007', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0010b000-0000-0000-0000-000000000008', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0010b000-0000-0000-0000-000000000009', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0010c000-0000-0000-0000-000000000000', '0010b000-0000-0000-0000-000000000002', '0010a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0010c000-0000-0000-0000-000000000000', '0010b000-0000-0000-0000-000000000008', '0010a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0010e000-0000-0000-0000-000000000001', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', '0010c000-0000-0000-0000-000000000000/0010a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0010e000-0000-0000-0000-000000000001', '0010a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0010f000-0000-0000-0000-000000000001', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('00109000-0000-0000-0000-000000000001', '0010c000-0000-0000-0000-000000000000', '0010a000-0000-0000-0000-000000000001', 'parsed', '0010c000-0000-0000-0000-000000000000/0010a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- case 1: employee (Ерлан Б.) reads a task that belongs to somebody else
set local role authenticated;
set local request.jwt.claims = '{"sub":"0010a000-0000-0000-0000-000000000005","role":"authenticated"}';
select is(
  (select count(*) from tasks where id = '0010b000-0000-0000-0000-000000000005'),
  0::bigint,
  'employee does not see a task assigned to another employee'
);

-- case 3: the same employee does not see his own task while it is scheduled
select is(
  (select count(*) from tasks where id = '0010b000-0000-0000-0000-000000000001'),
  0::bigint,
  'employee does not see a scheduled task, even his own'
);

-- case 4: manager (Динара) sees the task of her direct subordinate (Марат)
set local request.jwt.claims = '{"sub":"0010a000-0000-0000-0000-000000000002","role":"authenticated"}';
select is(
  (select count(*) from tasks where id = '0010b000-0000-0000-0000-000000000004'),
  1::bigint,
  'manager sees the task of a direct subordinate'
);

-- case 5: the same manager does not see the task of somebody outside her subtree
select is(
  (select count(*) from tasks where id = '0010b000-0000-0000-0000-000000000002'),
  0::bigint,
  'manager does not see the task of a non-subordinate'
);

-- case 7: anon sees nothing at all
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*) from tasks), 0::bigint, 'anon sees no tasks');
select is((select count(*) from profiles), 0::bigint, 'anon sees no profiles');

set local role postgres;
select * from finish();
rollback;
