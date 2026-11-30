-- «Сообщение на экран» (D-116): секретарь пишет — стена показывает, директор отвечает
-- «Понятно», гостю слова не показываются; «Пусть заходит» больше не пишет «Заходите».
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, киоск …0004, Айгуль …0008 (здесь —
-- секретарь). Счёт — только по своим строкам (`created_at = now()` постоянен в транзакции):
-- файл проходит и на свежей базе, и на dev с живыми визитами.
begin;
select plan(33);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0321c000-0000-0000-0000-000000000000', 'pgtap-032 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-032-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0321a000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000002', '0321a000-0000-0000-0000-000000000003',
                    '0321a000-0000-0000-0000-000000000004', '0321a000-0000-0000-0000-000000000005', '0321a000-0000-0000-0000-000000000006',
                    '0321a000-0000-0000-0000-000000000007', '0321a000-0000-0000-0000-000000000008', '0321a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0321a000-0000-0000-0000-000000000001', '0321c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0321a000-0000-0000-0000-000000000002', '0321c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0321a000-0000-0000-0000-000000000003', '0321c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0321a000-0000-0000-0000-000000000004', '0321c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0321a000-0000-0000-0000-000000000005', '0321c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0321a000-0000-0000-0000-000000000006', '0321c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0321a000-0000-0000-0000-000000000007', '0321c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0321a000-0000-0000-0000-000000000008', '0321c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0321a000-0000-0000-0000-000000000009', '0321c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0321d000-0000-0000-0000-000000000001', '0321c000-0000-0000-0000-000000000000', 'Продажи', '0321a000-0000-0000-0000-000000000002', null),
  ('0321d000-0000-0000-0000-000000000002', '0321c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0321a000-0000-0000-0000-000000000002'::uuid, '0321d000-0000-0000-0000-000000000001'::uuid),
               ('0321a000-0000-0000-0000-000000000007'::uuid, '0321d000-0000-0000-0000-000000000001'::uuid),
               ('0321a000-0000-0000-0000-000000000003'::uuid, '0321d000-0000-0000-0000-000000000002'::uuid),
               ('0321a000-0000-0000-0000-000000000008'::uuid, '0321d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0321b000-0000-0000-0000-000000000001', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0321b000-0000-0000-0000-000000000002', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0321b000-0000-0000-0000-000000000010', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0321b000-0000-0000-0000-000000000003', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0321b000-0000-0000-0000-000000000004', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0321b000-0000-0000-0000-000000000005', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0321b000-0000-0000-0000-000000000006', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0321b000-0000-0000-0000-000000000007', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0321b000-0000-0000-0000-000000000008', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0321b000-0000-0000-0000-000000000009', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0321c000-0000-0000-0000-000000000000', '0321b000-0000-0000-0000-000000000002', '0321a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0321c000-0000-0000-0000-000000000000', '0321b000-0000-0000-0000-000000000008', '0321a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0321e000-0000-0000-0000-000000000001', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', '0321c000-0000-0000-0000-000000000000/0321a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0321e000-0000-0000-0000-000000000001', '0321a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0321f000-0000-0000-0000-000000000001', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('03219000-0000-0000-0000-000000000001', '0321c000-0000-0000-0000-000000000000', '0321a000-0000-0000-0000-000000000001', 'parsed', '0321c000-0000-0000-0000-000000000000/0321a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- роль меняет только директор (trg_profiles_guard): сначала его claims
set local request.jwt.claims = '{"sub":"0321a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set role = 'secretary' where id = '0321a000-0000-0000-0000-000000000008';

create temp table ver0 as
select coalesce(
  (select s.version from tv_state s
    where s.company_id = (select company_id from profiles where id = '0321a000-0000-0000-0000-000000000001')),
  0
) as v;
grant select on ver0 to authenticated;
-- the wall starts without a guest (dev keeps whatever the remote said last)
update tv_state s set guest = false, guest_until = null
  from profiles p where p.id = '0321a000-0000-0000-0000-000000000001' and s.company_id = p.company_id;

set local role authenticated;

-- ---------------------------------------------------------------------------
-- 1. Секретарь пишет: строка вида message, пуш директору, версия стены +1
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0321a000-0000-0000-0000-000000000008","role":"authenticated"}';
select throws_ok($$ select announce_visit('  ', null, 'message') $$, 'P0001', 'empty_message',
                 'a message without words is not sent');
select throws_ok($$ select announce_visit('что-то', null, 'letter') $$, 'P0001', 'bad_kind',
                 'an unknown kind is refused');

create temp table m1 as
select (announce_visit('Звонил Ахметов, просит перезвонить', '7b000000-0000-0000-0000-000000000001', 'message')).id as id;

select is((select kind from visits where id = (select id from m1)), 'message', 'the row is a message');
select is((select status from visits where id = (select id from m1)), 'waiting', 'it waits to be read');
select is(
  (select (announce_visit('Звонил Ахметов, просит перезвонить', '7b000000-0000-0000-0000-000000000001', 'message')).id),
  (select id from m1),
  'a replay of the same request returns the same message'
);
select is((select count(*) from visits where created_at = now()), 1::bigint, 'and creates no second one');

set local role postgres;
select is(
  (select count(*) from notification_deliveries where event_kind = 'visit_message'
     and user_id = '0321a000-0000-0000-0000-000000000001' and meta->>'visit_id' = (select id from m1)::text),
  1::bigint,
  'the director got one push'
);
select is(
  (select category from notification_deliveries where meta->>'visit_id' = (select id from m1)::text limit 1),
  'secretary',
  'filed under «Секретарь» in the director''s settings'
);
select is(
  (select s.version from tv_state s join profiles p on p.company_id = s.company_id
    where p.id = '0321a000-0000-0000-0000-000000000001'),
  (select v + 1 from ver0),
  'the wall heard of it'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 2. Стена: слова секретаря, квитанция
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0321a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select tv_overlay()->'message'->>'note'), 'Звонил Ахметов, просит перезвонить', 'the wall shows the words');
select is((select (tv_overlay()->>'messages')::int), 1, 'one message unread');
select isnt((select tv_overlay()->'visit'->>'id'), (select id from m1)::text, 'and it is not a visitor');
select lives_ok(format('select tv_heartbeat(%s)', (select v + 1 from ver0)), 'the kiosk acks the new version');

set local request.jwt.claims = '{"sub":"0321a000-0000-0000-0000-000000000008","role":"authenticated"}';
select isnt((select shown_at from visits where id = (select id from m1)), null::timestamptz, 'the secretary sees «на экране»');

-- ---------------------------------------------------------------------------
-- 3. Директор: «Понятно» — только сообщению и только директор
-- ---------------------------------------------------------------------------
select throws_ok($$ select answer_visit((select id from m1), 'read') $$, 'P0001', 'forbidden',
                 'the secretary does not read for the director');

set local request.jwt.claims = '{"sub":"0321a000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok($$ select answer_visit((select id from m1), 'invited') $$, 'P0001', 'bad_answer',
                 'a message is not let in');
select lives_ok($$ select answer_visit((select id from m1), 'read') $$, 'the director reads it');
select is((select status from visits where id = (select id from m1)), 'read', 'the message is read');
select lives_ok($$ select answer_visit((select id from m1), 'read') $$, 'reading twice is harmless');
select is((select tv_overlay()->'message'), 'null'::jsonb, 'and it leaves the wall');

set local role postgres;
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'visit_answered' and meta->>'visit_id' = (select id from m1)::text),
  0::bigint,
  '«прочитал» is not pushed to the secretary: the card turns live'
);
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'visit_message' and status = 'queued' and meta->>'visit_id' = (select id from m1)::text),
  0::bigint,
  'the director''s push that had not left is dropped: the words were read on the wall'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 4. Гость в кабинете: сообщение — без слов, посетитель — без имени
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0321a000-0000-0000-0000-000000000008","role":"authenticated"}';
create temp table m2 as
select (announce_visit('Жена просила перезвонить', null, 'message')).id as id;
create temp table v1 as
select (announce_visit('Иванов, по поставкам', null)).id as id;
select is((select kind from visits where id = (select id from v1)), 'visitor', 'the old call is still a visitor');

set local role postgres;
update tv_state s set guest = true, guest_until = null
  from profiles p where p.id = '0321a000-0000-0000-0000-000000000001' and s.company_id = p.company_id;
set local role authenticated;

set local request.jwt.claims = '{"sub":"0321a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select tv_overlay()->'message'->>'id'), (select id from m2)::text, 'the newest message is on the wall');
select is((select tv_overlay()->'message'->>'note'), null, 'but a guest does not see its words (D-33)');

-- ---------------------------------------------------------------------------
-- 5. «Пусть заходит» — надпись о посетителе просто уходит, «Заходите» нет
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0321a000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok($$ select answer_visit((select id from v1), 'read') $$, 'P0001', 'bad_answer',
                 'a visitor is not «read»');
select lives_ok($$ select answer_visit((select id from v1), 'invited') $$, 'the director lets the visitor in');
set local request.jwt.claims = '{"sub":"0321a000-0000-0000-0000-000000000004","role":"authenticated"}';
select isnt(
  (select coalesce(tv_overlay()->'visit'->>'id', '')),
  (select id from v1)::text,
  'the wall says nothing to a visitor who is not in the room'
);

-- ---------------------------------------------------------------------------
-- 6. Без «Понятно» — 30 минут, секретарь узнаёт
-- ---------------------------------------------------------------------------
set local role postgres;
update visits set created_at = now() - interval '25 minutes' where id = (select id from m2);
select lives_ok($$ select visits_due_expiry() $$, 'the minute tick runs at twenty-five minutes');
select is((select status from visits where id = (select id from m2)), 'waiting', 'and the message still hangs');
update visits set created_at = now() - interval '31 minutes' where id = (select id from m2);
select lives_ok($$ select visits_due_expiry() $$, 'the minute tick runs at thirty-one minutes');
select is((select status from visits where id = (select id from m2)), 'expired', 'thirty minutes without «Понятно» — it leaves the wall');
select is(
  (select meta->>'title' from notification_deliveries
    where event_kind = 'visit_answered' and meta->>'visit_id' = (select id from m2)::text),
  'Директор не прочитал',
  'and the secretary learns it'
);

select * from finish();
rollback;
