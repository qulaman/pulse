-- What the director is told on top of the events (D-114): held rows become one «Сводка», one
-- held row goes as itself, what he saw in the app is not told again; «Задача не открыта»
-- (since 20260924160000: «не принята») after N minutes inside the window, once; «Просрочено» once per deadline; «Итог дня» once.
-- Counts are scoped to this file's rows: dev holds other people's tasks and queues.
-- Fixtures — the copy of supabase/seed.sql below: director …0001, Марат …0007, Ерлан Б. …0005.
begin;
select plan(16);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0310c000-0000-0000-0000-000000000000', 'pgtap-031 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-031-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000002', '0310a000-0000-0000-0000-000000000003',
                    '0310a000-0000-0000-0000-000000000004', '0310a000-0000-0000-0000-000000000005', '0310a000-0000-0000-0000-000000000006',
                    '0310a000-0000-0000-0000-000000000007', '0310a000-0000-0000-0000-000000000008', '0310a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0310a000-0000-0000-0000-000000000001', '0310c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0310a000-0000-0000-0000-000000000002', '0310c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0310a000-0000-0000-0000-000000000003', '0310c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0310a000-0000-0000-0000-000000000004', '0310c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0310a000-0000-0000-0000-000000000005', '0310c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0310a000-0000-0000-0000-000000000006', '0310c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0310a000-0000-0000-0000-000000000007', '0310c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0310a000-0000-0000-0000-000000000008', '0310c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0310a000-0000-0000-0000-000000000009', '0310c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0310d000-0000-0000-0000-000000000001', '0310c000-0000-0000-0000-000000000000', 'Продажи', '0310a000-0000-0000-0000-000000000002', null),
  ('0310d000-0000-0000-0000-000000000002', '0310c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0310a000-0000-0000-0000-000000000002'::uuid, '0310d000-0000-0000-0000-000000000001'::uuid),
               ('0310a000-0000-0000-0000-000000000007'::uuid, '0310d000-0000-0000-0000-000000000001'::uuid),
               ('0310a000-0000-0000-0000-000000000003'::uuid, '0310d000-0000-0000-0000-000000000002'::uuid),
               ('0310a000-0000-0000-0000-000000000008'::uuid, '0310d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0310b000-0000-0000-0000-000000000001', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0310b000-0000-0000-0000-000000000002', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0310b000-0000-0000-0000-000000000010', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0310b000-0000-0000-0000-000000000003', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0310b000-0000-0000-0000-000000000004', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0310b000-0000-0000-0000-000000000005', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0310b000-0000-0000-0000-000000000006', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0310b000-0000-0000-0000-000000000007', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0310b000-0000-0000-0000-000000000008', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0310b000-0000-0000-0000-000000000009', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0310c000-0000-0000-0000-000000000000', '0310b000-0000-0000-0000-000000000002', '0310a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0310c000-0000-0000-0000-000000000000', '0310b000-0000-0000-0000-000000000008', '0310a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0310e000-0000-0000-0000-000000000001', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', '0310c000-0000-0000-0000-000000000000/0310a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0310e000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0310f000-0000-0000-0000-000000000001', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('03109000-0000-0000-0000-000000000001', '0310c000-0000-0000-0000-000000000000', '0310a000-0000-0000-0000-000000000001', 'parsed', '0310c000-0000-0000-0000-000000000000/0310a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


set local request.jwt.claims = '{"sub":"0310a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set role = 'employee' where id = '0310a000-0000-0000-0000-000000000007';
update companies set settings = jsonb_set(coalesce(settings, '{}'), '{delivery_window}', '{"from":"00:00","to":"23:59"}')
 where id = '0310c000-0000-0000-0000-000000000000';
-- dev's own queue of the director would join the digest: close it for this run
update notification_deliveries set status = 'sent'
 where user_id = '0310a000-0000-0000-0000-000000000001' and status = 'queued';

insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline) values
  ('94000000-0000-0000-0000-000000000001', '0310c000-0000-0000-0000-000000000000',
   '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000007', 'Сверка с банком', 'sent', null),
  ('94000000-0000-0000-0000-000000000002', '0310c000-0000-0000-0000-000000000000',
   '0310a000-0000-0000-0000-000000000001', '0310a000-0000-0000-0000-000000000005', 'Акт сверки', 'sent',
   now() - interval '1 hour');

-- ---------------------------------------------------------------------------
-- 1. Digests
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_notify_prefs('{"modes":{"messages":"digest","questions":"digest","declined":"digest"}}'::jsonb);
reset role;
set local request.jwt.claims = '{"sub":"0310a000-0000-0000-0000-000000000007","role":"authenticated"}';
insert into task_messages (company_id, task_id, sender_id, type, content, meta)
values ('0310c000-0000-0000-0000-000000000000', '94000000-0000-0000-0000-000000000001',
        '0310a000-0000-0000-0000-000000000007', 'text', 'Какой банк?', '{"is_question": true}');
set local request.jwt.claims = '{"sub":"0310a000-0000-0000-0000-000000000005","role":"authenticated"}';
update tasks set status = 'declined' where id = '94000000-0000-0000-0000-000000000002';

select is(
  (select count(*) from notification_deliveries
    where user_id = '0310a000-0000-0000-0000-000000000001' and status = 'queued' and mode = 'digest'
      and task_id in ('94000000-0000-0000-0000-000000000001', '94000000-0000-0000-0000-000000000002')),
  2::bigint,
  'a question and a refusal wait for the digest'
);
select director_digests_due(now());
select is(
  (select count(*) from notification_deliveries
    where user_id = '0310a000-0000-0000-0000-000000000001' and event_kind = 'digest' and created_at = now()),
  0::bigint,
  'before its slot the digest is not made'
);
select director_digests_due(now() + interval '2 hours');
select is(
  (select meta ->> 'title' || ': ' || (meta ->> 'body') from notification_deliveries
    where user_id = '0310a000-0000-0000-0000-000000000001' and event_kind = 'digest' and created_at = now()),
  'Сводка: 1 отказ · 1 вопрос',
  'at its slot two held words become one push'
);
select is(
  (select count(*) from notification_deliveries d
    where d.task_id in ('94000000-0000-0000-0000-000000000001', '94000000-0000-0000-0000-000000000002')
      and d.user_id = '0310a000-0000-0000-0000-000000000001' and d.status = 'sent' and d.digest_id is not null),
  2::bigint,
  'the held rows are marked as told inside the digest'
);
select director_digests_due(now() + interval '3 hours');
select is(
  (select count(*) from notification_deliveries
    where user_id = '0310a000-0000-0000-0000-000000000001' and event_kind = 'digest' and created_at = now()),
  1::bigint,
  'a second tick makes no second digest'
);

-- one held word goes as itself; a word seen in the app is not told again
set local request.jwt.claims = '{"sub":"0310a000-0000-0000-0000-000000000007","role":"authenticated"}';
insert into task_messages (company_id, task_id, sender_id, type, content)
values ('0310c000-0000-0000-0000-000000000000', '94000000-0000-0000-0000-000000000001',
        '0310a000-0000-0000-0000-000000000007', 'text', 'Выписка готова');
select director_digests_due(now() + interval '2 hours');
select is(
  (select mode || '/' || status::text from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000001' and event_kind = 'message'
      and user_id = '0310a000-0000-0000-0000-000000000001' and meta ->> 'body' = 'Выписка готова'),
  'now/queued',
  'a single held word goes out as itself'
);
-- the worker took it; the next word is a row of its own, not folded into the sent one
update notification_deliveries set status = 'sent'
 where user_id = '0310a000-0000-0000-0000-000000000001' and meta ->> 'body' = 'Выписка готова';
insert into task_messages (company_id, task_id, sender_id, type, content)
values ('0310c000-0000-0000-0000-000000000000', '94000000-0000-0000-0000-000000000001',
        '0310a000-0000-0000-0000-000000000007', 'text', 'Банк ответил');
update notification_deliveries set seen_at = now()
 where task_id = '94000000-0000-0000-0000-000000000001' and meta ->> 'body' like '%Банк ответил%';
select director_digests_due(now() + interval '2 hours');
select is(
  (select status::text || '/' || last_error from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000001' and meta ->> 'body' like '%Банк ответил%'
      and user_id = '0310a000-0000-0000-0000-000000000001'),
  'failed/seen_in_app',
  'what the director saw in the app is not told again'
);

-- ---------------------------------------------------------------------------
-- 2. «Задача не открыта»
-- ---------------------------------------------------------------------------
update notification_deliveries set status = 'sent', sent_at = now() - interval '40 minutes'
 where task_id = '94000000-0000-0000-0000-000000000001' and event_kind = 'task_sent';
select unseen_task_alerts_due(now());
select is(
  (select meta ->> 'title' from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000001' and event_kind = 'task_unseen'),
  'Задача не принята · Марат',
  'forty minutes not accepted: the director is told'
);
select unseen_task_alerts_due(now() + interval '5 minutes');
select is(
  (select count(*) from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000001' and event_kind = 'task_unseen'),
  1::bigint,
  'once per sending'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"0310a000-0000-0000-0000-000000000001","role":"authenticated"}';
select set_notify_prefs('{"unseen_after_min":60}'::jsonb);
reset role;
delete from notification_deliveries
 where task_id = '94000000-0000-0000-0000-000000000001' and event_kind = 'task_unseen';
select unseen_task_alerts_due(now());
select is(
  (select count(*) from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000001' and event_kind = 'task_unseen'),
  0::bigint,
  'with an hour set, forty minutes is not yet news'
);
update companies set settings = jsonb_set(settings, '{delivery_window}', '{"from":"00:00","to":"00:01"}')
 where id = '0310c000-0000-0000-0000-000000000000';
select unseen_task_alerts_due(now() + interval '1 hour');
select is(
  (select count(*) from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000001' and event_kind = 'task_unseen'),
  0::bigint,
  'outside the working window nobody is expected to open anything'
);

-- ---------------------------------------------------------------------------
-- 3. «Просрочено»
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0310a000-0000-0000-0000-000000000001","role":"authenticated"}';
update tasks set status = 'sent' where id = '94000000-0000-0000-0000-000000000002';
select overdue_alerts_due(now());
select is(
  (select meta ->> 'title' from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000002' and event_kind = 'task_overdue'),
  'Просрочено · Ерлан',
  'a passed deadline on an open task is told'
);
select overdue_alerts_due(now() + interval '1 minute');
select is(
  (select count(*) from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000002' and event_kind = 'task_overdue'),
  1::bigint,
  'once per deadline'
);
update tasks set deadline = now() - interval '10 minutes' where id = '94000000-0000-0000-0000-000000000002';
select overdue_alerts_due(now());
select is(
  (select count(*) from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000002' and event_kind = 'task_overdue'),
  2::bigint,
  'a new deadline that passes again is news again'
);

-- ---------------------------------------------------------------------------
-- 4. «Итог дня»
-- ---------------------------------------------------------------------------
set local role authenticated;
select set_notify_prefs(jsonb_build_object('day_summary_at',
  to_char((now() - interval '5 minutes') at time zone 'Asia/Aqtobe', 'HH24:MI')));
reset role;
select director_day_summaries_due(now());
select is(
  (select count(*) from notification_deliveries
    where user_id = '0310a000-0000-0000-0000-000000000001' and event_kind = 'day_summary' and created_at = now()),
  1::bigint,
  'at the director''s time the day summary is made'
);
select director_day_summaries_due(now() + interval '1 minute');
select is(
  (select count(*) from notification_deliveries
    where user_id = '0310a000-0000-0000-0000-000000000001' and event_kind = 'day_summary' and created_at = now()),
  1::bigint,
  'once a day'
);

select * from finish();
rollback;
