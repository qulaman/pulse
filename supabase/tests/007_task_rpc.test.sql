-- transition_task / revoke_task: the matrix of docs/BACKEND.md section 7 plus
-- "Настоять" (declined -> sent, G.20), revoke (D-01) and idempotency (G.3).
begin;
select plan(12);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0070c000-0000-0000-0000-000000000000', 'pgtap-007 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-007-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0070a000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000002', '0070a000-0000-0000-0000-000000000003',
                    '0070a000-0000-0000-0000-000000000004', '0070a000-0000-0000-0000-000000000005', '0070a000-0000-0000-0000-000000000006',
                    '0070a000-0000-0000-0000-000000000007', '0070a000-0000-0000-0000-000000000008', '0070a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0070a000-0000-0000-0000-000000000001', '0070c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0070a000-0000-0000-0000-000000000002', '0070c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0070a000-0000-0000-0000-000000000003', '0070c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0070a000-0000-0000-0000-000000000004', '0070c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0070a000-0000-0000-0000-000000000005', '0070c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0070a000-0000-0000-0000-000000000006', '0070c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0070a000-0000-0000-0000-000000000007', '0070c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0070a000-0000-0000-0000-000000000008', '0070c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0070a000-0000-0000-0000-000000000009', '0070c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0070d000-0000-0000-0000-000000000001', '0070c000-0000-0000-0000-000000000000', 'Продажи', '0070a000-0000-0000-0000-000000000002', null),
  ('0070d000-0000-0000-0000-000000000002', '0070c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0070a000-0000-0000-0000-000000000002'::uuid, '0070d000-0000-0000-0000-000000000001'::uuid),
               ('0070a000-0000-0000-0000-000000000007'::uuid, '0070d000-0000-0000-0000-000000000001'::uuid),
               ('0070a000-0000-0000-0000-000000000003'::uuid, '0070d000-0000-0000-0000-000000000002'::uuid),
               ('0070a000-0000-0000-0000-000000000008'::uuid, '0070d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0070b000-0000-0000-0000-000000000001', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0070b000-0000-0000-0000-000000000002', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0070b000-0000-0000-0000-000000000010', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0070b000-0000-0000-0000-000000000003', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0070b000-0000-0000-0000-000000000004', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0070b000-0000-0000-0000-000000000005', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0070b000-0000-0000-0000-000000000006', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0070b000-0000-0000-0000-000000000007', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0070b000-0000-0000-0000-000000000008', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0070b000-0000-0000-0000-000000000009', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0070c000-0000-0000-0000-000000000000', '0070b000-0000-0000-0000-000000000002', '0070a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0070c000-0000-0000-0000-000000000000', '0070b000-0000-0000-0000-000000000008', '0070a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0070e000-0000-0000-0000-000000000001', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', '0070c000-0000-0000-0000-000000000000/0070a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0070e000-0000-0000-0000-000000000001', '0070a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0070f000-0000-0000-0000-000000000001', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('00709000-0000-0000-0000-000000000001', '0070c000-0000-0000-0000-000000000000', '0070a000-0000-0000-0000-000000000001', 'parsed', '0070c000-0000-0000-0000-000000000000/0070a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- ---------------------------------------------------------------------------
-- The assignee accepts his task
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0070a000-0000-0000-0000-000000000005","role":"authenticated"}';

select is(
  (select transition_task(
     task_id := '0070b000-0000-0000-0000-000000000002'::uuid,
     to_status := 'accepted'::task_status)->>'status'),
  'accepted',
  'assignee: sent -> accepted'
);

-- ---------------------------------------------------------------------------
-- The assignee cannot close his own task
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0070a000-0000-0000-0000-000000000008","role":"authenticated"}';
select throws_ok(
  $$ select transition_task(
       task_id := '0070b000-0000-0000-0000-000000000005'::uuid,
       to_status := 'done'::task_status) $$,
  'P0001', 'invalid_transition',
  'assignee cannot do pending_review -> done'
);

-- ---------------------------------------------------------------------------
-- "Не могу": the reason becomes a message of the task
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0070a000-0000-0000-0000-000000000006","role":"authenticated"}';
select is(
  (select transition_task(
     task_id := '0070b000-0000-0000-0000-000000000010'::uuid,
     to_status := 'declined'::task_status,
     payload := '{"reason":"Это не ко мне"}'::jsonb)->>'status'),
  'declined',
  'assignee: sent -> declined'
);
select is(
  (select count(*) from task_messages
    where task_id = '0070b000-0000-0000-0000-000000000010'
      and content = 'Это не ко мне'
      and (meta->>'decline_reason')::boolean),
  1::bigint,
  'the decline reason is stored as a message'
);

-- ---------------------------------------------------------------------------
-- "Настоять": the director sends a declined task back (G.20)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0070a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select transition_task(
     task_id := '0070b000-0000-0000-0000-000000000008'::uuid,
     to_status := 'sent'::task_status)->>'status'),
  'sent',
  'director: declined -> sent'
);
select ok(
  (select closed_at is null from tasks where id = '0070b000-0000-0000-0000-000000000008'),
  'the re-sent task is open again: closed_at is cleared'
);

-- ---------------------------------------------------------------------------
-- revoke_task (D-01): a scheduled task was delivered to nobody -> delete
-- ---------------------------------------------------------------------------
select is(
  (select revoke_task(task_id := '0070b000-0000-0000-0000-000000000001'::uuid)->>'action'),
  'deleted',
  'director: a scheduled task is deleted, not revoked'
);
select is(
  (select count(*) from tasks where id = '0070b000-0000-0000-0000-000000000001'),
  0::bigint,
  'the scheduled task is gone'
);

-- anything already delivered is revoked and stays visible
select is(
  (select revoke_task(task_id := '0070b000-0000-0000-0000-000000000003'::uuid)->>'action'),
  'revoked',
  'director: an accepted task is revoked'
);
select is(
  (select status from tasks where id = '0070b000-0000-0000-0000-000000000003'),
  'revoked'::task_status,
  'the task carries the revoked status'
);

-- ---------------------------------------------------------------------------
-- Idempotency: a retry with the same client_request_id changes nothing (G.3)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0070a000-0000-0000-0000-000000000007","role":"authenticated"}';

create temp table rework_accept as
select transition_task(
  task_id := '0070b000-0000-0000-0000-000000000007'::uuid,
  to_status := 'accepted'::task_status,
  payload := '{}'::jsonb,
  client_request_id := '41000000-0000-0000-0000-000000000001'::uuid) as r;

create temp table rework_retry as
select transition_task(
  task_id := '0070b000-0000-0000-0000-000000000007'::uuid,
  to_status := 'accepted'::task_status,
  payload := '{}'::jsonb,
  client_request_id := '41000000-0000-0000-0000-000000000001'::uuid) as r;

select is(
  (select r - 'duplicate' from rework_retry),
  (select r - 'duplicate' from rework_accept),
  'the retry returns the stored result instead of raising'
);

-- ---------------------------------------------------------------------------
-- anon has no execute grant on the RPC
-- ---------------------------------------------------------------------------
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok(
  $$ select transition_task(
       task_id := '0070b000-0000-0000-0000-000000000002'::uuid,
       to_status := 'pending_review'::task_status) $$,
  '42501', 'permission denied for function transition_task',
  'anon cannot execute transition_task'
);

set local role postgres;
select * from finish();
rollback;
