-- «Отправить сейчас» after the fact (D-129): the director sends a held task at once, and the
-- words a task queued for the morning leave with it; the director's own held pushes stay; a
-- held announcement goes the same way. Only the director has the button.
-- Fixtures — the copy of supabase/seed.sql below: director …0001, …0007 (pinned an employee here).
begin;
select plan(18);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0370c000-0000-0000-0000-000000000000', 'pgtap-037 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-037-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000002', '0370a000-0000-0000-0000-000000000003',
                    '0370a000-0000-0000-0000-000000000004', '0370a000-0000-0000-0000-000000000005', '0370a000-0000-0000-0000-000000000006',
                    '0370a000-0000-0000-0000-000000000007', '0370a000-0000-0000-0000-000000000008', '0370a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0370a000-0000-0000-0000-000000000001', '0370c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0370a000-0000-0000-0000-000000000002', '0370c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0370a000-0000-0000-0000-000000000003', '0370c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0370a000-0000-0000-0000-000000000004', '0370c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0370a000-0000-0000-0000-000000000005', '0370c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0370a000-0000-0000-0000-000000000006', '0370c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0370a000-0000-0000-0000-000000000007', '0370c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0370a000-0000-0000-0000-000000000008', '0370c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0370a000-0000-0000-0000-000000000009', '0370c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0370d000-0000-0000-0000-000000000001', '0370c000-0000-0000-0000-000000000000', 'Продажи', '0370a000-0000-0000-0000-000000000002', null),
  ('0370d000-0000-0000-0000-000000000002', '0370c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0370a000-0000-0000-0000-000000000002'::uuid, '0370d000-0000-0000-0000-000000000001'::uuid),
               ('0370a000-0000-0000-0000-000000000007'::uuid, '0370d000-0000-0000-0000-000000000001'::uuid),
               ('0370a000-0000-0000-0000-000000000003'::uuid, '0370d000-0000-0000-0000-000000000002'::uuid),
               ('0370a000-0000-0000-0000-000000000008'::uuid, '0370d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0370b000-0000-0000-0000-000000000001', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0370b000-0000-0000-0000-000000000002', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0370b000-0000-0000-0000-000000000010', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0370b000-0000-0000-0000-000000000003', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0370b000-0000-0000-0000-000000000004', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0370b000-0000-0000-0000-000000000005', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0370b000-0000-0000-0000-000000000006', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0370b000-0000-0000-0000-000000000007', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0370b000-0000-0000-0000-000000000008', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0370b000-0000-0000-0000-000000000009', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0370c000-0000-0000-0000-000000000000', '0370b000-0000-0000-0000-000000000002', '0370a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0370c000-0000-0000-0000-000000000000', '0370b000-0000-0000-0000-000000000008', '0370a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0370e000-0000-0000-0000-000000000001', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', '0370c000-0000-0000-0000-000000000000/0370a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0370e000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0370f000-0000-0000-0000-000000000001', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('03709000-0000-0000-0000-000000000001', '0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001', 'parsed', '0370c000-0000-0000-0000-000000000000/0370a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- the rest of dev's queue must not get in the way
update notification_deliveries set claimed_at = now() where status = 'queued';
update profiles set role = 'employee' where id = '0370a000-0000-0000-0000-000000000007';
-- night for the whole test: the window is one minute long
update companies set settings = jsonb_set(coalesce(settings, '{}'), '{delivery_window}', '{"from":"00:00","to":"00:01"}')
 where id = '0370c000-0000-0000-0000-000000000000';

set local role authenticated;
set local request.jwt.claims = '{"sub":"0370a000-0000-0000-0000-000000000001","role":"authenticated"}';

insert into tasks (id, company_id, author_id, assignee_id, title, status, scheduled_send_at) values
  ('94000000-0000-0000-0000-000000000001', '0370c000-0000-0000-0000-000000000000',
   '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000007',
   'Встретить проверку в 7:30', 'scheduled', now() + interval '8 hours'),
  ('94000000-0000-0000-0000-000000000002', '0370c000-0000-0000-0000-000000000000',
   '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000007',
   'Сверить накладные', 'sent', null),
  ('94000000-0000-0000-0000-000000000003', '0370c000-0000-0000-0000-000000000000',
   '0370a000-0000-0000-0000-000000000001', '0370a000-0000-0000-0000-000000000007',
   'Заказать щебень', 'sent', null);

-- ---------------------------------------------------------------------------
-- 1. Only the director has the button
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0370a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok(
  $$ select send_task_now('94000000-0000-0000-0000-000000000001', null) $$,
  'P0001', 'forbidden', 'an employee cannot send a held task'
);
select throws_ok(
  $$ select send_announcements_now(array['94000000-0000-0000-0000-000000000009'::uuid], null) $$,
  'P0001', 'forbidden', 'an employee cannot send a held announcement'
);
-- the guard reads the claims; RLS is bypassed so the row is really there to update
reset role;
select throws_ok(
  $$ update tasks set status = 'sent' where id = '94000000-0000-0000-0000-000000000001' $$,
  'P0001', 'invalid_transition', 'an employee cannot release a held task through the guard'
);

-- ---------------------------------------------------------------------------
-- 2. A held task goes out now
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0370a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  send_task_now('94000000-0000-0000-0000-000000000001', '94000000-0000-0000-0000-0000000000a1') ->> 'status',
  'sent',
  'the director sends a held task now'
);
reset role;
select ok(
  (select status = 'sent' and scheduled_send_at <= now() from tasks where id = '94000000-0000-0000-0000-000000000001'),
  'the task is sent, and it left now — not in the morning'
);
select is(
  (select count(*) from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000001' and event_kind = 'task_sent'
      and user_id = '0370a000-0000-0000-0000-000000000007' and deliver_after <= now()),
  1::bigint,
  'one push for the assignee, due at once despite the night'
);
select is(
  (select count(*) from tv_events where task_id = '94000000-0000-0000-0000-000000000001' and kind = 'task_sent'),
  1::bigint,
  'and one wall event'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"0370a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (send_task_now('94000000-0000-0000-0000-000000000001', '94000000-0000-0000-0000-0000000000a1') ->> 'duplicate')::boolean,
  true,
  'a replay of the same tap is the same call'
);
reset role;
select is(
  (select count(*) from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000001' and event_kind = 'task_sent'),
  1::bigint,
  'and queues no second push'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"0370a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  send_task_now('94000000-0000-0000-0000-000000000001', null) ->> 'released',
  '0',
  'a task already out has nothing more to send'
);

-- ---------------------------------------------------------------------------
-- 3. The words a task queued for the morning leave with it
-- ---------------------------------------------------------------------------
insert into task_messages (company_id, task_id, sender_id, type, content) values
  ('0370c000-0000-0000-0000-000000000000', '94000000-0000-0000-0000-000000000002',
   '0370a000-0000-0000-0000-000000000001', 'text', 'Накладные в синей папке'),
  ('0370c000-0000-0000-0000-000000000000', '94000000-0000-0000-0000-000000000003',
   '0370a000-0000-0000-0000-000000000001', 'text', 'Щебень фракции 20–40');
select ok(
  (select bool_and(deliver_after > now()) from notification_deliveries
    where task_id in ('94000000-0000-0000-0000-000000000002', '94000000-0000-0000-0000-000000000003')
      and event_kind = 'message' and user_id = '0370a000-0000-0000-0000-000000000007'),
  'at night the director''s words wait for the morning'
);

-- the director's own push of the same task, held by their «Не беспокоить»
reset role;
insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
values ('0370c000-0000-0000-0000-000000000000', '0370a000-0000-0000-0000-000000000001',
        '94000000-0000-0000-0000-000000000002', 'message', '{"title":"t","body":"b"}', now() + interval '6 hours');
set local role authenticated;
set local request.jwt.claims = '{"sub":"0370a000-0000-0000-0000-000000000001","role":"authenticated"}';

select is(
  send_task_now('94000000-0000-0000-0000-000000000002', '94000000-0000-0000-0000-0000000000a2') ->> 'released',
  '1',
  '«отправить сейчас» on a sent task releases its held word'
);
reset role;
select ok(
  (select bool_and(deliver_after <= now()) from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000002' and user_id = '0370a000-0000-0000-0000-000000000007'),
  'the employee gets it now'
);
select ok(
  (select deliver_after > now() from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000002' and user_id = '0370a000-0000-0000-0000-000000000001'),
  'the director''s own held push keeps the director''s settings'
);
select ok(
  (select bool_and(deliver_after > now()) from notification_deliveries
    where task_id = '94000000-0000-0000-0000-000000000003' and event_kind = 'message'
      and user_id = '0370a000-0000-0000-0000-000000000007'),
  'another task''s words keep waiting'
);
select is(
  (select status::text from tasks where id = '94000000-0000-0000-0000-000000000002'),
  'sent',
  'the task itself does not move'
);

-- ---------------------------------------------------------------------------
-- 4. A held announcement
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0370a000-0000-0000-0000-000000000001","role":"authenticated"}';
insert into announcements (id, company_id, author_id, transcript)
values ('94000000-0000-0000-0000-000000000009', '0370c000-0000-0000-0000-000000000000',
        '0370a000-0000-0000-0000-000000000001', 'Завтра офис открыт с 10:00');
select is(
  send_announcements_now(array['94000000-0000-0000-0000-000000000009'::uuid], null) ->> 'released',
  (select count(*)::text from notification_deliveries d
    where d.event_kind = 'announcement' and d.meta->>'announcement_id' = '94000000-0000-0000-0000-000000000009'
      and not exists (select 1 from profiles p where p.id = d.user_id and p.role = 'director')),
  'every held push of the announcement is released'
);
reset role;
select ok(
  (select bool_and(deliver_after <= now()) from notification_deliveries d
    where d.event_kind = 'announcement' and d.meta->>'announcement_id' = '94000000-0000-0000-0000-000000000009'
      and not exists (select 1 from profiles p where p.id = d.user_id and p.role = 'director')),
  'the team hears it now'
);

select * from finish();
rollback;
