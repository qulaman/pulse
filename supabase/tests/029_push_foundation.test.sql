-- The delivery subsystem stops losing and doubling pushes (D-114, stage 0): held tasks go out
-- on the tick (tasks/017), a worker claims what it sends, «Настоять» at night waits for the
-- window, a deleted announcement takes its queued pushes along, «Не смогу» twice pushes once.
-- Fixtures — the copy of supabase/seed.sql below: director …0001, Марат …0007.
begin;
select plan(20);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0290c000-0000-0000-0000-000000000000', 'pgtap-029 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-029-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000002', '0290a000-0000-0000-0000-000000000003',
                    '0290a000-0000-0000-0000-000000000004', '0290a000-0000-0000-0000-000000000005', '0290a000-0000-0000-0000-000000000006',
                    '0290a000-0000-0000-0000-000000000007', '0290a000-0000-0000-0000-000000000008', '0290a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0290a000-0000-0000-0000-000000000001', '0290c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0290a000-0000-0000-0000-000000000002', '0290c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0290a000-0000-0000-0000-000000000003', '0290c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0290a000-0000-0000-0000-000000000004', '0290c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0290a000-0000-0000-0000-000000000005', '0290c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0290a000-0000-0000-0000-000000000006', '0290c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0290a000-0000-0000-0000-000000000007', '0290c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0290a000-0000-0000-0000-000000000008', '0290c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0290a000-0000-0000-0000-000000000009', '0290c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0290d000-0000-0000-0000-000000000001', '0290c000-0000-0000-0000-000000000000', 'Продажи', '0290a000-0000-0000-0000-000000000002', null),
  ('0290d000-0000-0000-0000-000000000002', '0290c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0290a000-0000-0000-0000-000000000002'::uuid, '0290d000-0000-0000-0000-000000000001'::uuid),
               ('0290a000-0000-0000-0000-000000000007'::uuid, '0290d000-0000-0000-0000-000000000001'::uuid),
               ('0290a000-0000-0000-0000-000000000003'::uuid, '0290d000-0000-0000-0000-000000000002'::uuid),
               ('0290a000-0000-0000-0000-000000000008'::uuid, '0290d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0290b000-0000-0000-0000-000000000001', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0290b000-0000-0000-0000-000000000002', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0290b000-0000-0000-0000-000000000010', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0290b000-0000-0000-0000-000000000003', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0290b000-0000-0000-0000-000000000004', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0290b000-0000-0000-0000-000000000005', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0290b000-0000-0000-0000-000000000006', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0290b000-0000-0000-0000-000000000007', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0290b000-0000-0000-0000-000000000008', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0290b000-0000-0000-0000-000000000009', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0290c000-0000-0000-0000-000000000000', '0290b000-0000-0000-0000-000000000002', '0290a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0290c000-0000-0000-0000-000000000000', '0290b000-0000-0000-0000-000000000008', '0290a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0290e000-0000-0000-0000-000000000001', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', '0290c000-0000-0000-0000-000000000000/0290a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0290e000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0290f000-0000-0000-0000-000000000001', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('02909000-0000-0000-0000-000000000001', '0290c000-0000-0000-0000-000000000000', '0290a000-0000-0000-0000-000000000001', 'parsed', '0290c000-0000-0000-0000-000000000000/0290a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- the company window is set per case below; the rest of dev's queue must not get in the way
update notification_deliveries set claimed_at = now() where status = 'queued';

set local role authenticated;
set local request.jwt.claims = '{"sub":"0290a000-0000-0000-0000-000000000001","role":"authenticated"}';

-- one task is due (the window opened a minute ago), the other waits for the morning
insert into tasks (id, company_id, author_id, assignee_id, title, status, scheduled_send_at) values
  ('92000000-0000-0000-0000-000000000001', '0290c000-0000-0000-0000-000000000000',
   '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000007',
   'Отвезти образцы', 'scheduled', now() - interval '1 minute'),
  ('92000000-0000-0000-0000-000000000002', '0290c000-0000-0000-0000-000000000000',
   '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000007',
   'Позвонить в банк', 'scheduled', now() + interval '1 hour');

-- ---------------------------------------------------------------------------
-- 1. Held tasks (tasks/017)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0290a000-0000-0000-0000-000000000007","role":"authenticated"}';
select is(
  (select count(*) from tasks where id = '92000000-0000-0000-0000-000000000001'),
  0::bigint,
  'the assignee does not see a held task'
);
select throws_ok(
  $$ select publish_due_scheduled(now()) $$,
  '42501', null, 'an employee cannot run the tick'
);

set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select is(
  (select count(*) from notification_deliveries
    where task_id = '92000000-0000-0000-0000-000000000001' and event_kind = 'task_sent'),
  0::bigint,
  'a held task queues no push'
);
select ok(publish_due_scheduled(now()) >= 1, 'the tick releases the due task');
select is(
  (select status::text from tasks where id = '92000000-0000-0000-0000-000000000001'),
  'sent',
  'the due task is sent'
);
select is(
  (select status::text from tasks where id = '92000000-0000-0000-0000-000000000002'),
  'scheduled',
  'the morning task keeps waiting'
);
select is(
  (select count(*) from notification_deliveries
    where task_id = '92000000-0000-0000-0000-000000000001' and event_kind = 'task_sent'
      and user_id = '0290a000-0000-0000-0000-000000000007'),
  1::bigint,
  'the release queues one push for the assignee'
);
select is(
  (select count(*) from tv_events
    where task_id = '92000000-0000-0000-0000-000000000001' and kind = 'task_sent'),
  1::bigint,
  'and one wall event'
);
select publish_due_scheduled(now());
select is(
  (select count(*) from notification_deliveries
    where task_id = '92000000-0000-0000-0000-000000000001' and event_kind = 'task_sent'),
  1::bigint,
  'a second tick queues no second push'
);
select publish_due_scheduled(now() + interval '2 hours');
select is(
  (select status::text from tasks where id = '92000000-0000-0000-0000-000000000002'),
  'sent',
  'the morning task goes at its time'
);

-- ---------------------------------------------------------------------------
-- 2. A worker claims what it sends; the second worker gets nothing of it
-- ---------------------------------------------------------------------------
create temp table first_claim as select id from claim_deliveries(500);
select ok(
  exists (select 1 from first_claim f join notification_deliveries d on d.id = f.id
           where d.task_id = '92000000-0000-0000-0000-000000000001' and d.event_kind = 'task_sent'),
  'the first worker claims the released push'
);
select is(
  (select count(*) from claim_deliveries(500) c where c.id in (select id from first_claim)),
  0::bigint,
  'a second worker at the same moment gets none of the claimed rows'
);
update notification_deliveries set claimed_at = now() - interval '3 minutes'
 where id in (select id from first_claim);
select is(
  (select count(*) from claim_deliveries(500) c where c.id in (select id from first_claim)),
  (select count(*) from first_claim),
  'a claim older than two minutes goes back to the queue'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"0290a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok(
  $$ select * from claim_deliveries(1) $$,
  '42501', null, 'no person can claim pushes'
);

-- ---------------------------------------------------------------------------
-- 3. «Настоять» at night waits for the window (the guard reads the claims; RLS is bypassed)
-- ---------------------------------------------------------------------------
reset role;
update companies set settings = jsonb_set(coalesce(settings, '{}'), '{delivery_window}', '{"from":"00:00","to":"00:01"}')
 where id = '0290c000-0000-0000-0000-000000000000';
set local request.jwt.claims = '{"sub":"0290a000-0000-0000-0000-000000000001","role":"authenticated"}';
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('92000000-0000-0000-0000-000000000003', '0290c000-0000-0000-0000-000000000000',
   '0290a000-0000-0000-0000-000000000001', '0290a000-0000-0000-0000-000000000007',
   'Сверить накладные', 'sent');
set local request.jwt.claims = '{"sub":"0290a000-0000-0000-0000-000000000007","role":"authenticated"}';
update tasks set status = 'declined' where id = '92000000-0000-0000-0000-000000000003';
set local request.jwt.claims = '{"sub":"0290a000-0000-0000-0000-000000000001","role":"authenticated"}';
update tasks set status = 'sent' where id = '92000000-0000-0000-0000-000000000003';
select ok(
  (select deliver_after > now() from notification_deliveries
    where task_id = '92000000-0000-0000-0000-000000000003' and event_kind = 'task_sent'
    order by created_at desc, deliver_after desc limit 1),
  '«Настоять» outside the window waits for it'
);

-- ---------------------------------------------------------------------------
-- 4. A deleted announcement takes its queued pushes along
-- ---------------------------------------------------------------------------
insert into announcements (id, company_id, author_id, transcript)
values ('92000000-0000-0000-0000-000000000004', '0290c000-0000-0000-0000-000000000000',
        '0290a000-0000-0000-0000-000000000001', 'Собрание в пятницу');
select ok(
  (select count(*) from notification_deliveries
    where event_kind = 'announcement' and meta->>'announcement_id' = '92000000-0000-0000-0000-000000000004') > 0,
  'an announcement push knows its announcement'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"0290a000-0000-0000-0000-000000000001","role":"authenticated"}';
delete from announcements where id = '92000000-0000-0000-0000-000000000004';
reset role;
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'announcement' and meta->>'announcement_id' = '92000000-0000-0000-0000-000000000004'),
  0::bigint,
  'deleting it drops the pushes still waiting for the window'
);

-- ---------------------------------------------------------------------------
-- 5. «Не смогу» twice tells the author once
-- ---------------------------------------------------------------------------
insert into events (id, company_id, author_id, title, starts_at)
values ('92000000-0000-0000-0000-000000000005', '0290c000-0000-0000-0000-000000000000',
        '0290a000-0000-0000-0000-000000000001', 'Планёрка', now() + interval '1 day');
insert into event_participants (event_id, user_id)
values ('92000000-0000-0000-0000-000000000005', '0290a000-0000-0000-0000-000000000007');
set local role authenticated;
set local request.jwt.claims = '{"sub":"0290a000-0000-0000-0000-000000000007","role":"authenticated"}';
select respond_event('92000000-0000-0000-0000-000000000005', 'declined', 'в командировке');
select respond_event('92000000-0000-0000-0000-000000000005', 'declined', 'в командировке до среды');
reset role;
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'event_declined' and meta->>'url' = '/calendar?e=92000000-0000-0000-0000-000000000005'),
  1::bigint,
  'the author hears «не сможет» once'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"0290a000-0000-0000-0000-000000000007","role":"authenticated"}';
select respond_event('92000000-0000-0000-0000-000000000005', 'going');
select respond_event('92000000-0000-0000-0000-000000000005', 'declined');
reset role;
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'event_declined' and meta->>'url' = '/calendar?e=92000000-0000-0000-0000-000000000005'),
  2::bigint,
  'changing the mind back to «не смогу» is news again'
);
select is(
  (select count(*) from notification_deliveries
    where task_id = '92000000-0000-0000-0000-000000000001' and event_kind = 'task_sent' and claimed_at is not null),
  1::bigint,
  'the released push stays claimed by its worker'
);

select * from finish();
rollback;
