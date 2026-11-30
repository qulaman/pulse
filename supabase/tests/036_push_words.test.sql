-- A push says who and when (D-125): task pushes name the other side and carry a deadline that
-- is still ahead, a request without a note names who asks, a visitor without a name gets the
-- question the director answers. push_when() speaks like humanAqtobe() on the card.
-- Fixtures — the copy of supabase/seed.sql below: director …0001, …0006 (employee), …0008 (secretary here);
-- names and roles are pinned below.
begin;
select plan(20);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0360c000-0000-0000-0000-000000000000', 'pgtap-036 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-036-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000002', '0360a000-0000-0000-0000-000000000003',
                    '0360a000-0000-0000-0000-000000000004', '0360a000-0000-0000-0000-000000000005', '0360a000-0000-0000-0000-000000000006',
                    '0360a000-0000-0000-0000-000000000007', '0360a000-0000-0000-0000-000000000008', '0360a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0360a000-0000-0000-0000-000000000001', '0360c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0360a000-0000-0000-0000-000000000002', '0360c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0360a000-0000-0000-0000-000000000003', '0360c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0360a000-0000-0000-0000-000000000004', '0360c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0360a000-0000-0000-0000-000000000005', '0360c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0360a000-0000-0000-0000-000000000006', '0360c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0360a000-0000-0000-0000-000000000007', '0360c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0360a000-0000-0000-0000-000000000008', '0360c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0360a000-0000-0000-0000-000000000009', '0360c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0360d000-0000-0000-0000-000000000001', '0360c000-0000-0000-0000-000000000000', 'Продажи', '0360a000-0000-0000-0000-000000000002', null),
  ('0360d000-0000-0000-0000-000000000002', '0360c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0360a000-0000-0000-0000-000000000002'::uuid, '0360d000-0000-0000-0000-000000000001'::uuid),
               ('0360a000-0000-0000-0000-000000000007'::uuid, '0360d000-0000-0000-0000-000000000001'::uuid),
               ('0360a000-0000-0000-0000-000000000003'::uuid, '0360d000-0000-0000-0000-000000000002'::uuid),
               ('0360a000-0000-0000-0000-000000000008'::uuid, '0360d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0360b000-0000-0000-0000-000000000001', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0360b000-0000-0000-0000-000000000002', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0360b000-0000-0000-0000-000000000010', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0360b000-0000-0000-0000-000000000003', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0360b000-0000-0000-0000-000000000004', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0360b000-0000-0000-0000-000000000005', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0360b000-0000-0000-0000-000000000006', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0360b000-0000-0000-0000-000000000007', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0360b000-0000-0000-0000-000000000008', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0360b000-0000-0000-0000-000000000009', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0360c000-0000-0000-0000-000000000000', '0360b000-0000-0000-0000-000000000002', '0360a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0360c000-0000-0000-0000-000000000000', '0360b000-0000-0000-0000-000000000008', '0360a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0360e000-0000-0000-0000-000000000001', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', '0360c000-0000-0000-0000-000000000000/0360a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0360e000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0360f000-0000-0000-0000-000000000001', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('03609000-0000-0000-0000-000000000001', '0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001', 'parsed', '0360c000-0000-0000-0000-000000000000/0360a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- the rest of dev's queue must not get in the way
update notification_deliveries set claimed_at = now() where status = 'queued';

set local request.jwt.claims = '{"sub":"0360a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set full_name = 'Ерлан Сапаров' where id = '0360a000-0000-0000-0000-000000000001';
update profiles set full_name = 'Айгуль Нурланова', role = 'employee' where id = '0360a000-0000-0000-0000-000000000006';
update profiles set full_name = 'Сауле Ахметова', role = 'secretary' where id = '0360a000-0000-0000-0000-000000000008';

-- ---------------------------------------------------------------------------
-- 1. push_when — Friday 25.09.2026 10:00 Aqtobe is «now»
-- ---------------------------------------------------------------------------
select is(push_when('2026-09-25 13:00+00', '2026-09-25 05:00+00'), 'сегодня 18:00', 'today');
select is(push_when('2026-09-26 13:00+00', '2026-09-25 05:00+00'), 'завтра 18:00', 'tomorrow');
select is(push_when('2026-09-29 13:00+00', '2026-09-25 05:00+00'), 'вт 18:00', 'within the week — the weekday');
select is(push_when('2026-10-05 13:00+00', '2026-09-25 05:00+00'), '05.10 18:00', 'further — the date');
select is(push_when('2027-01-05 04:00+00', '2026-09-25 05:00+00'), '05.01.2027 09:00', 'another year — with the year');
select is(push_when('2026-09-25 19:30+00', '2026-09-25 18:00+00'), 'завтра 00:30', 'the day turns at Aqtobe midnight, not UTC');
select is(push_when(null), null, 'no date — no words');

-- ---------------------------------------------------------------------------
-- 2. A new task: who gave it and until when
-- ---------------------------------------------------------------------------
set local role authenticated;
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline) values
  ('93000000-0000-0000-0000-000000000001', '0360c000-0000-0000-0000-000000000000',
   '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000006',
   'Купить две пачки А4', 'sent', now() + interval '2 days'),
  ('93000000-0000-0000-0000-000000000002', '0360c000-0000-0000-0000-000000000000',
   '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000006',
   'Сверить склад', 'sent', null),
  ('93000000-0000-0000-0000-000000000003', '0360c000-0000-0000-0000-000000000000',
   '0360a000-0000-0000-0000-000000000001', '0360a000-0000-0000-0000-000000000006',
   'Старый отчёт', 'sent', now() - interval '1 hour');

set local role service_role;
select is(
  (select meta->>'title' from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'task_sent'),
  'Новая задача · Ерлан',
  'the employee sees who gave the task'
);
select is(
  (select meta->>'body' from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'task_sent'),
  'Купить две пачки А4 · срок ' || push_when(now() + interval '2 days'),
  'and until when'
);
select is(
  (select meta->>'body' from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000002' and event_kind = 'task_sent'),
  'Сверить склад',
  'a task without a deadline is just its title'
);
select is(
  (select meta->>'body' from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000003' and event_kind = 'task_sent'),
  'Старый отчёт',
  'a deadline already behind is not announced'
);

-- ---------------------------------------------------------------------------
-- 3. The way back and forth: each side hears the other's name
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0360a000-0000-0000-0000-000000000006","role":"authenticated"}';
select transition_task(task_id := '93000000-0000-0000-0000-000000000001'::uuid, to_status := 'accepted'::task_status, payload := '{}'::jsonb);
select transition_task(task_id := '93000000-0000-0000-0000-000000000001'::uuid, to_status := 'pending_review'::task_status, payload := '{}'::jsonb);
select transition_task(task_id := '93000000-0000-0000-0000-000000000002'::uuid, to_status := 'declined'::task_status, payload := '{"reason":"Нет доступа"}'::jsonb);

set local request.jwt.claims = '{"sub":"0360a000-0000-0000-0000-000000000001","role":"authenticated"}';
select transition_task(task_id := '93000000-0000-0000-0000-000000000001'::uuid, to_status := 'rework'::task_status, payload := '{"comment":"Не та бумага"}'::jsonb);
select transition_task(task_id := '93000000-0000-0000-0000-000000000003'::uuid, to_status := 'revoked'::task_status, payload := '{}'::jsonb);

set local request.jwt.claims = '{"sub":"0360a000-0000-0000-0000-000000000006","role":"authenticated"}';
select transition_task(task_id := '93000000-0000-0000-0000-000000000001'::uuid, to_status := 'accepted'::task_status, payload := '{}'::jsonb);
select transition_task(task_id := '93000000-0000-0000-0000-000000000001'::uuid, to_status := 'pending_review'::task_status, payload := '{}'::jsonb);
set local request.jwt.claims = '{"sub":"0360a000-0000-0000-0000-000000000001","role":"authenticated"}';
select transition_task(task_id := '93000000-0000-0000-0000-000000000001'::uuid, to_status := 'done'::task_status, payload := '{}'::jsonb);

set local role service_role;
select is(
  (select meta->>'title' from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'pending_review'
    order by created_at limit 1),
  'На приёмку · Айгуль',
  'the director sees who hands it in'
);
select is(
  (select meta->>'title' from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000002' and event_kind = 'declined'),
  'Не может · Айгуль',
  'and who cannot — with no gendered verb'
);
select is(
  (select meta->>'title' || ' / ' || (meta->>'body') from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'rework'),
  'На доработку · Ерлан / Купить две пачки А4 · срок ' || push_when(now() + interval '2 days'),
  'a rework names the director and keeps the deadline'
);
select is(
  (select meta->>'title' from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000003' and event_kind = 'revoked'),
  'Отозвано · Ерлан',
  'a revoked task says who took it back'
);
select is(
  (select meta->>'title' from notification_deliveries
    where task_id = '93000000-0000-0000-0000-000000000001' and event_kind = 'done'),
  'Принято · Ерлан',
  'and who accepted the work'
);

-- ---------------------------------------------------------------------------
-- 4. «Кофе» names who asks; a note still wins
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0360a000-0000-0000-0000-000000000001","role":"authenticated"}';
insert into errands (company_id, author_id, kind, label, client_request_id)
values ('0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001',
        'coffee', 'Кофе', '5e000000-0000-0000-0000-000000000125');
insert into errands (company_id, author_id, kind, label, note, client_request_id)
values ('0360c000-0000-0000-0000-000000000000', '0360a000-0000-0000-0000-000000000001',
        'tea', 'Чай', 'зелёный', '5e000000-0000-0000-0000-000000000126');

set local role service_role;
select ok(
  (select count(*) > 0 and bool_and(n.meta->>'body' = 'Просит Ерлан')
     from notification_deliveries n join errands e on e.id::text = n.meta->>'errand_id'
    where n.event_kind = 'errand_sent' and e.client_request_id = '5e000000-0000-0000-0000-000000000125'),
  'a request without a note says who asks'
);
select ok(
  (select count(*) > 0 and bool_and(n.meta->>'body' = 'зелёный')
     from notification_deliveries n join errands e on e.id::text = n.meta->>'errand_id'
    where n.event_kind = 'errand_sent' and e.client_request_id = '5e000000-0000-0000-0000-000000000126'),
  'a note keeps its own words'
);

-- ---------------------------------------------------------------------------
-- 5. A visitor without a name gets the question; a named one keeps the name
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0360a000-0000-0000-0000-000000000008","role":"authenticated"}';
select announce_visit(null, '7a000000-0000-0000-0000-000000000125');
select announce_visit('Иванов, по поставкам', '7a000000-0000-0000-0000-000000000126');

set local role service_role;
select is(
  (select n.meta->>'body' from notification_deliveries n join visits v on v.id::text = n.meta->>'visit_id'
    where n.event_kind = 'visit_arrived' and v.client_request_id = '7a000000-0000-0000-0000-000000000125' limit 1),
  'Пусть заходит или подождёт?',
  'a nameless visitor still gets words'
);
select is(
  (select n.meta->>'body' from notification_deliveries n join visits v on v.id::text = n.meta->>'visit_id'
    where n.event_kind = 'visit_arrived' and v.client_request_id = '7a000000-0000-0000-0000-000000000126' limit 1),
  'Иванов, по поставкам',
  'a named one keeps the secretary''s words'
);

select * from finish();
rollback;
