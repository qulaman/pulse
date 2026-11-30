-- D-114 follow-ups: «Задача не принята» fires even when the phone showed the push; the
-- director hears «Уведомления не доходят» once a week per person; the outbox cleans itself —
-- 30 days for what went, 7 days for what never did.
-- Fixtures — the copy of supabase/seed.sql below: directors …0001 and …0009, Марат …0007, Ерлан Б. …0005.
begin;
select plan(12);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0320c000-0000-0000-0000-000000000000', 'pgtap-032 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-032-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000002', '0320a000-0000-0000-0000-000000000003',
                    '0320a000-0000-0000-0000-000000000004', '0320a000-0000-0000-0000-000000000005', '0320a000-0000-0000-0000-000000000006',
                    '0320a000-0000-0000-0000-000000000007', '0320a000-0000-0000-0000-000000000008', '0320a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0320a000-0000-0000-0000-000000000001', '0320c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0320a000-0000-0000-0000-000000000002', '0320c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0320a000-0000-0000-0000-000000000003', '0320c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0320a000-0000-0000-0000-000000000004', '0320c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0320a000-0000-0000-0000-000000000005', '0320c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0320a000-0000-0000-0000-000000000006', '0320c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0320a000-0000-0000-0000-000000000007', '0320c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0320a000-0000-0000-0000-000000000008', '0320c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0320a000-0000-0000-0000-000000000009', '0320c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0320d000-0000-0000-0000-000000000001', '0320c000-0000-0000-0000-000000000000', 'Продажи', '0320a000-0000-0000-0000-000000000002', null),
  ('0320d000-0000-0000-0000-000000000002', '0320c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0320a000-0000-0000-0000-000000000002'::uuid, '0320d000-0000-0000-0000-000000000001'::uuid),
               ('0320a000-0000-0000-0000-000000000007'::uuid, '0320d000-0000-0000-0000-000000000001'::uuid),
               ('0320a000-0000-0000-0000-000000000003'::uuid, '0320d000-0000-0000-0000-000000000002'::uuid),
               ('0320a000-0000-0000-0000-000000000008'::uuid, '0320d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0320b000-0000-0000-0000-000000000001', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0320b000-0000-0000-0000-000000000002', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0320b000-0000-0000-0000-000000000010', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0320b000-0000-0000-0000-000000000003', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0320b000-0000-0000-0000-000000000004', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0320b000-0000-0000-0000-000000000005', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0320b000-0000-0000-0000-000000000006', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0320b000-0000-0000-0000-000000000007', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0320b000-0000-0000-0000-000000000008', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0320b000-0000-0000-0000-000000000009', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0320c000-0000-0000-0000-000000000000', '0320b000-0000-0000-0000-000000000002', '0320a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0320c000-0000-0000-0000-000000000000', '0320b000-0000-0000-0000-000000000008', '0320a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0320e000-0000-0000-0000-000000000001', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', '0320c000-0000-0000-0000-000000000000/0320a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0320e000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0320f000-0000-0000-0000-000000000001', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('03209000-0000-0000-0000-000000000001', '0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000001', 'parsed', '0320c000-0000-0000-0000-000000000000/0320a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


set local request.jwt.claims = '{"sub":"0320a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set role = 'employee' where id = '0320a000-0000-0000-0000-000000000007';
update companies set settings = jsonb_set(coalesce(settings, '{}'), '{delivery_window}', '{"from":"00:00","to":"23:59"}')
 where id = '0320c000-0000-0000-0000-000000000000';

insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('95000000-0000-0000-0000-000000000001', '0320c000-0000-0000-0000-000000000000',
   '0320a000-0000-0000-0000-000000000001', '0320a000-0000-0000-0000-000000000007', 'Сверка остатков', 'sent');

-- ---------------------------------------------------------------------------
-- 1. «Задача не принята»: the phone showed it, nobody pressed «Принял»
-- ---------------------------------------------------------------------------
update notification_deliveries
   set status = 'sent', sent_at = now() - interval '40 minutes', seen_at = now() - interval '39 minutes'
 where task_id = '95000000-0000-0000-0000-000000000001' and event_kind = 'task_sent';
select unseen_task_alerts_due(now());
select is(
  (select meta ->> 'title' from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000001' and event_kind = 'task_unseen'),
  'Задача не принята · Марат',
  'a shown but not accepted task is news for the director'
);
select ok(
  (select meta ->> 'body' like '«Сверка остатков» · увидел в %' from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000001' and event_kind = 'task_unseen'),
  'and the body says the phone showed it'
);
set local request.jwt.claims = '{"sub":"0320a000-0000-0000-0000-000000000007","role":"authenticated"}';
update tasks set status = 'accepted' where id = '95000000-0000-0000-0000-000000000001';
delete from notification_deliveries
 where task_id = '95000000-0000-0000-0000-000000000001' and event_kind = 'task_unseen';
select unseen_task_alerts_due(now());
select is(
  (select count(*) from notification_deliveries
    where task_id = '95000000-0000-0000-0000-000000000001' and event_kind = 'task_unseen'),
  0::bigint,
  'an accepted task is not news'
);

-- ---------------------------------------------------------------------------
-- 2. «Уведомления не доходят»
-- ---------------------------------------------------------------------------
-- dev's own failures of Марат would answer first: cleared inside the rollback
delete from notification_deliveries
 where user_id = '0320a000-0000-0000-0000-000000000007' and status = 'failed';
insert into notification_deliveries (company_id, user_id, event_kind, meta, status, attempts, last_error, created_at)
values ('0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000005', 'task_sent',
        '{"title":"Новая задача"}', 'failed', 3, 'no_subscription', now() - interval '1 hour');
select team_channel_alerts_due(now());
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'team_channel' and meta ->> 'person_id' = '0320a000-0000-0000-0000-000000000005'),
  (select count(*) from profiles
    where company_id = '0320c000-0000-0000-0000-000000000000' and role = 'director' and is_active),
  'every director hears that Ерлан gets no pushes'
);
select is(
  (select meta ->> 'title' from notification_deliveries
    where event_kind = 'team_channel' and meta ->> 'person_id' = '0320a000-0000-0000-0000-000000000005'
    limit 1),
  'Уведомления не доходят · Ерлан',
  'by name'
);
select is(
  (select category from notification_deliveries
    where event_kind = 'team_channel' and meta ->> 'person_id' = '0320a000-0000-0000-0000-000000000005'
    limit 1),
  'team',
  'in the director''s own category'
);
select team_channel_alerts_due(now() + interval '1 hour');
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'team_channel' and meta ->> 'person_id' = '0320a000-0000-0000-0000-000000000005'),
  (select count(*) from profiles
    where company_id = '0320c000-0000-0000-0000-000000000000' and role = 'director' and is_active),
  'once a week, not every minute'
);

-- a channel that works again is not news
insert into notification_deliveries (company_id, user_id, event_kind, meta, status, attempts, last_error, created_at)
values ('0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000007', 'task_sent',
        '{"title":"Новая задача"}', 'failed', 3, 'push 500', now() - interval '2 hours');
insert into notification_deliveries (company_id, user_id, event_kind, meta, status, sent_at, created_at)
values ('0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000007', 'rework',
        '{"title":"Директор вернул задачу"}', 'sent', now() - interval '1 hour', now() - interval '1 hour');
select team_channel_alerts_due(now());
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'team_channel' and meta ->> 'person_id' = '0320a000-0000-0000-0000-000000000007'),
  0::bigint,
  'a push that went through after the failure closes the question'
);

-- ---------------------------------------------------------------------------
-- 3. The outbox cleans itself
-- ---------------------------------------------------------------------------
insert into notification_deliveries (company_id, user_id, event_kind, meta, status, created_at) values
  ('0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000007', 'done', '{"t":"old-sent"}', 'sent', '2000-01-01'),
  ('0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000007', 'done', '{"t":"old-queued"}', 'queued', '2000-01-02'),
  ('0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000007', 'done', '{"t":"ten-days"}', 'sent', now() - interval '10 days'),
  ('0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000007', 'done', '{"t":"week-queued"}', 'queued', now() - interval '8 days'),
  ('0320c000-0000-0000-0000-000000000000', '0320a000-0000-0000-0000-000000000007', 'done', '{"t":"fresh-queued"}', 'queued', now() - interval '1 day');
select ok(notification_deliveries_purge(now()) >= 3, 'the purge deletes what outlived its time');
select is(
  (select string_agg(meta ->> 't', ',' order by meta ->> 't') from notification_deliveries
    where meta ->> 't' in ('old-sent', 'old-queued', 'ten-days', 'week-queued', 'fresh-queued')),
  'fresh-queued,ten-days',
  'a sent push lives 30 days, a queued one 7'
);
select is(notification_deliveries_purge(now(), 30, 7, 1) <= 1, true, 'one tick deletes at most its batch');

set local role authenticated;
select throws_ok(
  $$ select notification_deliveries_purge(now()) $$,
  '42501', null, 'no person can purge the outbox'
);

select * from finish();
rollback;
