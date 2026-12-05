-- The director tunes his own pushes, nobody else has a switch (D-114): the routing trigger
-- mutes, quiets, folds into a digest, holds for «Не беспокоить»; important people come at
-- once; the alarm is never touched; an employee's row keeps the fixed policy; saving the
-- rules re-routes what still waits; push_health is for the people who run the team.
-- Fixtures — the copy of supabase/seed.sql below: director …0001, Марат …0007 (employee), Тимур …0003 (shopkeeper).
begin;
select plan(25);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0300c000-0000-0000-0000-000000000000', 'pgtap-030 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-030-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000002', '0300a000-0000-0000-0000-000000000003',
                    '0300a000-0000-0000-0000-000000000004', '0300a000-0000-0000-0000-000000000005', '0300a000-0000-0000-0000-000000000006',
                    '0300a000-0000-0000-0000-000000000007', '0300a000-0000-0000-0000-000000000008', '0300a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0300a000-0000-0000-0000-000000000001', '0300c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0300a000-0000-0000-0000-000000000002', '0300c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0300a000-0000-0000-0000-000000000003', '0300c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0300a000-0000-0000-0000-000000000004', '0300c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0300a000-0000-0000-0000-000000000005', '0300c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0300a000-0000-0000-0000-000000000006', '0300c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0300a000-0000-0000-0000-000000000007', '0300c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0300a000-0000-0000-0000-000000000008', '0300c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0300a000-0000-0000-0000-000000000009', '0300c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0300d000-0000-0000-0000-000000000001', '0300c000-0000-0000-0000-000000000000', 'Продажи', '0300a000-0000-0000-0000-000000000002', null),
  ('0300d000-0000-0000-0000-000000000002', '0300c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0300a000-0000-0000-0000-000000000002'::uuid, '0300d000-0000-0000-0000-000000000001'::uuid),
               ('0300a000-0000-0000-0000-000000000007'::uuid, '0300d000-0000-0000-0000-000000000001'::uuid),
               ('0300a000-0000-0000-0000-000000000003'::uuid, '0300d000-0000-0000-0000-000000000002'::uuid),
               ('0300a000-0000-0000-0000-000000000008'::uuid, '0300d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0300b000-0000-0000-0000-000000000001', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0300b000-0000-0000-0000-000000000002', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0300b000-0000-0000-0000-000000000010', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0300b000-0000-0000-0000-000000000003', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0300b000-0000-0000-0000-000000000004', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0300b000-0000-0000-0000-000000000005', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0300b000-0000-0000-0000-000000000006', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0300b000-0000-0000-0000-000000000007', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0300b000-0000-0000-0000-000000000008', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0300b000-0000-0000-0000-000000000009', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0300c000-0000-0000-0000-000000000000', '0300b000-0000-0000-0000-000000000002', '0300a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0300c000-0000-0000-0000-000000000000', '0300b000-0000-0000-0000-000000000008', '0300a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0300e000-0000-0000-0000-000000000001', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', '0300c000-0000-0000-0000-000000000000/0300a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0300e000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0300f000-0000-0000-0000-000000000001', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('03009000-0000-0000-0000-000000000001', '0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', 'parsed', '0300c000-0000-0000-0000-000000000000/0300a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- a task of the director's for Марат, and a second one for Ерлан Б. (…0005)
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000001","role":"authenticated"}';
-- Марат is the employee of the seed
update profiles set role = 'employee' where id = '0300a000-0000-0000-0000-000000000007';
update companies set settings = jsonb_set(coalesce(settings, '{}'), '{delivery_window}', '{"from":"00:00","to":"23:59"}')
 where id = '0300c000-0000-0000-0000-000000000000';
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('93000000-0000-0000-0000-000000000001', '0300c000-0000-0000-0000-000000000000',
   '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000007', 'Отчёт по складу', 'sent'),
  ('93000000-0000-0000-0000-000000000002', '0300c000-0000-0000-0000-000000000000',
   '0300a000-0000-0000-0000-000000000001', '0300a000-0000-0000-0000-000000000005', 'Договор с поставщиком', 'sent');

-- ---------------------------------------------------------------------------
-- 1. Nobody but a director has rules
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok(
  $$ select set_notify_prefs('{"modes":{"messages":"off"}}'::jsonb) $$,
  'P0001', 'forbidden', 'an employee cannot save push rules'
);
select throws_ok(
  $$ insert into notification_prefs (user_id, company_id, prefs)
     values ('0300a000-0000-0000-0000-000000000007', '0300c000-0000-0000-0000-000000000000', '{}') $$,
  '42501', null, 'an employee cannot write a rules row either'
);

-- ---------------------------------------------------------------------------
-- 2. Defaults are today's behaviour: the director's news goes at once
-- ---------------------------------------------------------------------------
reset role;
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000007","role":"authenticated"}';
insert into task_messages (company_id, task_id, sender_id, type, content)
values ('0300c000-0000-0000-0000-000000000000', '93000000-0000-0000-0000-000000000001',
        '0300a000-0000-0000-0000-000000000007', 'text', 'Отчёт почти готов');
select is(
  (select mode || '/' || category || '/' || status::text from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'message'
      and user_id = '0300a000-0000-0000-0000-000000000001'),
  'now/messages/queued',
  'without rules a message to the director goes at once'
);
select is(
  (select category from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'task_sent'),
  'tasks',
  'an employee''s row gets a category too'
);

-- ---------------------------------------------------------------------------
-- 3. «Не присылать», «Тихо», «Сводкой», text on the lock screen
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok(
  $$ select set_notify_prefs('{"modes":{"review":"off","declined":"quiet","messages":"digest"},"lock_text":"short"}'::jsonb) $$,
  'the director saves his rules'
);
select is(
  (select prefs -> 'modes' ->> 'review' from notification_prefs where user_id = '0300a000-0000-0000-0000-000000000001'),
  'off',
  'and reads them back'
);
select is(
  (select mode || '/' || held from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'message'
      and user_id = '0300a000-0000-0000-0000-000000000001'),
  'digest/schedule',
  'saving re-routes what waits: the message joins the digest'
);
select ok(
  (select deliver_after > now() from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'message'
      and user_id = '0300a000-0000-0000-0000-000000000001'),
  'a digest row waits for its slot'
);

reset role;
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000005","role":"authenticated"}';
update tasks set status = 'accepted' where id = '93000000-0000-0000-0000-000000000002';
update tasks set status = 'pending_review' where id = '93000000-0000-0000-0000-000000000002';
select is(
  (select status::text || '/' || last_error from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000002' and event_kind = 'pending_review'),
  'failed/muted',
  '«Не присылать» never sends: the row is kept as muted'
);
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000007","role":"authenticated"}';
update tasks set status = 'declined' where id = '93000000-0000-0000-0000-000000000001';
select is(
  (select silent::text || '/' || private::text || '/' || mode from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'declined'),
  'true/true/now',
  '«Тихо» goes now without sound, «только что случилось» hides the words'
);

-- ---------------------------------------------------------------------------
-- 4. Important people come at once, over «Сводкой»
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000001","role":"authenticated"}';
select set_notify_prefs('{"modes":{"messages":"digest"},"vip":["0300a000-0000-0000-0000-000000000005"]}'::jsonb);
reset role;
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000005","role":"authenticated"}';
insert into task_messages (company_id, task_id, sender_id, type, content)
values ('0300c000-0000-0000-0000-000000000000', '93000000-0000-0000-0000-000000000002',
        '0300a000-0000-0000-0000-000000000005', 'text', 'Договор подписан');
select is(
  (select mode from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000002' and event_kind = 'message'
      and user_id = '0300a000-0000-0000-0000-000000000001'),
  'now',
  'an important person''s message goes at once despite «Сводкой»'
);
select is(
  (select mode from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'message'
      and user_id = '0300a000-0000-0000-0000-000000000001'),
  'digest',
  'everybody else''s still waits for the digest'
);

-- ---------------------------------------------------------------------------
-- 5. «Не беспокоить»: held till the end; the director's own reminder passes
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000001","role":"authenticated"}';
select set_notify_prefs(jsonb_build_object('quiet', jsonb_build_object(
  'on', true,
  'from', to_char((now() - interval '1 hour') at time zone 'Asia/Aqtobe', 'HH24:MI'),
  'to', to_char((now() + interval '1 hour') at time zone 'Asia/Aqtobe', 'HH24:MI'))));
select is(
  (select held from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'message'
      and user_id = '0300a000-0000-0000-0000-000000000001'),
  'quiet',
  'the waiting message is now held by the quiet hours'
);
select ok(
  (select deliver_after between now() + interval '50 minutes' and now() + interval '61 minutes'
     from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'message'
      and user_id = '0300a000-0000-0000-0000-000000000001'),
  'until the quiet hours end'
);
reset role;
insert into notification_deliveries (company_id, user_id, event_kind, meta)
values ('0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', 'note_reminder',
        '{"title":"Напоминание","body":"Позвонить в банк","url":"/notes"}');
select is(
  (select mode || '/' || coalesce(held, '-') from notification_deliveries
    where user_id = '0300a000-0000-0000-0000-000000000001' and event_kind = 'note_reminder'
      and meta ->> 'body' = 'Позвонить в банк'),
  'now/-',
  'his own «напомни мне» passes the quiet hours'
);
insert into notification_deliveries (company_id, user_id, event_kind, meta)
values ('0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', 'errand_accepted',
        '{"title":"Принято · Айгуль","body":"Охрана","urgent":true}');
select is(
  (select category || '/' || mode from notification_deliveries
    where user_id = '0300a000-0000-0000-0000-000000000001' and event_kind = 'errand_accepted'
      and meta ->> 'body' = 'Охрана'),
  'alarm/now',
  'the alarm is never held'
);

-- ---------------------------------------------------------------------------
-- 6. The employees' fixed policy: no rules apply, the shopkeeper's order waits for the window
-- ---------------------------------------------------------------------------
update companies set settings = jsonb_set(settings, '{delivery_window}', '{"from":"00:00","to":"00:01"}')
 where id = '0300c000-0000-0000-0000-000000000000';
insert into notification_deliveries (company_id, user_id, event_kind, meta)
values ('0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000003', 'shop_order',
        '{"title":"Заказ в магазине","body":"Термокружка","url":"/shop"}'),
       ('0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', 'shop_order',
        '{"title":"Заказ в магазине","body":"Термокружка","url":"/shop"}');
select ok(
  (select deliver_after > now() from notification_deliveries
    where user_id = '0300a000-0000-0000-0000-000000000003' and event_kind = 'shop_order'
      and meta ->> 'body' = 'Термокружка'),
  'a night order waits for the window at the shopkeeper'
);
select is(
  (select held from notification_deliveries
    where user_id = '0300a000-0000-0000-0000-000000000001' and event_kind = 'shop_order'
      and meta ->> 'body' = 'Термокружка'),
  'quiet',
  'and at the director it follows his own quiet hours'
);
select is(
  (select mode || '/' || silent::text from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'task_sent'),
  'now/false',
  'the director''s rules never touch an employee''s row'
);

-- ---------------------------------------------------------------------------
-- 7. Meetings: only the urgent comes while the director is in one
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000001","role":"authenticated"}';
select set_notify_prefs('{"meetings":true}'::jsonb);
reset role;
insert into events (id, company_id, author_id, title, starts_at, ends_at)
values ('93000000-0000-0000-0000-000000000003', '0300c000-0000-0000-0000-000000000000',
        '0300a000-0000-0000-0000-000000000001', 'Совет директоров',
        now() - interval '10 minutes', now() + interval '50 minutes');
insert into event_participants (event_id, user_id, status)
values ('93000000-0000-0000-0000-000000000003', '0300a000-0000-0000-0000-000000000001', 'going')
on conflict do nothing;
insert into notification_deliveries (company_id, user_id, event_kind, meta)
values ('0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', 'errand_question',
        '{"title":"Айгуль спрашивает","body":"Кофе: с сахаром?"}'),
       ('0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', 'visit_arrived',
        '{"title":"К вам посетитель","body":"Из банка"}');
select is(
  (select held from notification_deliveries
    where user_id = '0300a000-0000-0000-0000-000000000001' and event_kind = 'errand_question'
      and meta ->> 'body' = 'Кофе: с сахаром?'),
  'meeting',
  'a question from the desk waits for the end of the meeting'
);
select is(
  (select mode from notification_deliveries
    where user_id = '0300a000-0000-0000-0000-000000000001' and event_kind = 'visit_arrived'
      and meta ->> 'body' = 'Из банка'),
  'now',
  'a visitor is told at once'
);

-- ---------------------------------------------------------------------------
-- 8. A broken rule never breaks the producer; push_health is for the team's managers
-- ---------------------------------------------------------------------------
-- such a row is no longer storable (`notification_prefs_valid`, 074 proves the refusal); the reader
-- stays tolerant on its own, so the constraint steps aside here, inside this file's rollback
alter table notification_prefs drop constraint if exists notification_prefs_valid;
update notification_prefs set prefs = '{"modes":"garbage","quiet":{"on":true,"from":"99:99"},"vip":{"x":1}}'
 where user_id = '0300a000-0000-0000-0000-000000000001';
select lives_ok(
  $$ insert into notification_deliveries (company_id, user_id, event_kind, meta)
     values ('0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000001', 'event_declined',
             '{"title":"Не сможет","body":"Марат · Планёрка"}') $$,
  'garbage rules do not break an insert'
);

insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth, label, last_ok_at)
values ('0300c000-0000-0000-0000-000000000000', '0300a000-0000-0000-0000-000000000007',
        'https://fcm.googleapis.com/fcm/send/pgtap-030-93-marat', 'k', 'a', 'Android · Chrome', now());
set local role authenticated;
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select devices from push_health() where user_id = '0300a000-0000-0000-0000-000000000007'),
  (select count(*)::int from push_subscriptions where user_id = '0300a000-0000-0000-0000-000000000007'),
  'the director sees Марат''s devices'
);
select ok(
  (select count(*) from push_health()) > 1,
  'the director sees the whole team'
);
set local request.jwt.claims = '{"sub":"0300a000-0000-0000-0000-000000000007","role":"authenticated"}';
select is(
  (select count(*) from push_health()),
  0::bigint,
  'an employee sees nobody''s channel'
);

select * from finish();
rollback;
