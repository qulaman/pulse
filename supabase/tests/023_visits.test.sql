-- «К вам посетитель» (D-96): объявляет секретарь, отвечает директор, стена узнаёт через
-- версию tv_state и расписывается квитанцией, текст секретаря гостю не показывается.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, менеджер …0002, киоск …0004, Марат …0007,
-- Айгуль …0008 (здесь — секретарь).
begin;
select plan(36);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0231c000-0000-0000-0000-000000000000', 'pgtap-023 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-023-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0231a000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000002', '0231a000-0000-0000-0000-000000000003',
                    '0231a000-0000-0000-0000-000000000004', '0231a000-0000-0000-0000-000000000005', '0231a000-0000-0000-0000-000000000006',
                    '0231a000-0000-0000-0000-000000000007', '0231a000-0000-0000-0000-000000000008', '0231a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0231a000-0000-0000-0000-000000000001', '0231c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0231a000-0000-0000-0000-000000000002', '0231c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0231a000-0000-0000-0000-000000000003', '0231c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0231a000-0000-0000-0000-000000000004', '0231c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0231a000-0000-0000-0000-000000000005', '0231c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0231a000-0000-0000-0000-000000000006', '0231c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0231a000-0000-0000-0000-000000000007', '0231c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0231a000-0000-0000-0000-000000000008', '0231c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0231a000-0000-0000-0000-000000000009', '0231c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0231d000-0000-0000-0000-000000000001', '0231c000-0000-0000-0000-000000000000', 'Продажи', '0231a000-0000-0000-0000-000000000002', null),
  ('0231d000-0000-0000-0000-000000000002', '0231c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0231a000-0000-0000-0000-000000000002'::uuid, '0231d000-0000-0000-0000-000000000001'::uuid),
               ('0231a000-0000-0000-0000-000000000007'::uuid, '0231d000-0000-0000-0000-000000000001'::uuid),
               ('0231a000-0000-0000-0000-000000000003'::uuid, '0231d000-0000-0000-0000-000000000002'::uuid),
               ('0231a000-0000-0000-0000-000000000008'::uuid, '0231d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0231b000-0000-0000-0000-000000000001', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0231b000-0000-0000-0000-000000000002', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0231b000-0000-0000-0000-000000000010', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0231b000-0000-0000-0000-000000000003', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0231b000-0000-0000-0000-000000000004', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0231b000-0000-0000-0000-000000000005', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0231b000-0000-0000-0000-000000000006', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0231b000-0000-0000-0000-000000000007', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0231b000-0000-0000-0000-000000000008', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0231b000-0000-0000-0000-000000000009', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0231c000-0000-0000-0000-000000000000', '0231b000-0000-0000-0000-000000000002', '0231a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0231c000-0000-0000-0000-000000000000', '0231b000-0000-0000-0000-000000000008', '0231a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0231e000-0000-0000-0000-000000000001', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', '0231c000-0000-0000-0000-000000000000/0231a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0231e000-0000-0000-0000-000000000001', '0231a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0231f000-0000-0000-0000-000000000001', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('02319000-0000-0000-0000-000000000001', '0231c000-0000-0000-0000-000000000000', '0231a000-0000-0000-0000-000000000001', 'parsed', '0231c000-0000-0000-0000-000000000000/0231a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- роль меняет только директор (trg_profiles_guard): сначала его claims
set local request.jwt.claims = '{"sub":"0231a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set role = 'secretary' where id = '0231a000-0000-0000-0000-000000000008';

set local role authenticated;

-- ---------------------------------------------------------------------------
-- 1. Секретарь объявляет: строка, пуш директору сразу, версия стены +1
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0231a000-0000-0000-0000-000000000008","role":"authenticated"}';
create temp table v1 as
select (announce_visit('Иванов, по поставкам', '7a000000-0000-0000-0000-000000000001')).id as id;

select is((select count(*) from visits), 1::bigint, 'the secretary sees the visit');
select is((select status from visits), 'waiting', 'it waits for the director');
select is((select tv_version from visits), 1, 'it rode on the wall''s first version');

select is(
  (select (announce_visit('Иванов, по поставкам', '7a000000-0000-0000-0000-000000000001')).id),
  (select id from v1),
  'a replay of the same request returns the same visit'
);
select is((select count(*) from visits), 1::bigint, 'and creates no second one');

set local role postgres;
select is(
  (select count(*) from notification_deliveries where event_kind = 'visit_arrived'
     and user_id = '0231a000-0000-0000-0000-000000000001'),
  1::bigint,
  'the director got one push'
);
select ok(
  (select bool_and(deliver_after <= now()) from notification_deliveries
    where event_kind = 'visit_arrived' and company_id = '0231c000-0000-0000-0000-000000000000'),
  'and it never waits for the delivery window (D-38 does not apply)'
);
select is((select version from tv_state where company_id = '0231c000-0000-0000-0000-000000000000'), 1, 'the wall row was born at version 1');
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 2. Кто видит: директор и секретарь — да; сотрудник, менеджер, киоск — нет
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0231a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is((select count(*) from visits), 1::bigint, 'the director sees it');
set local request.jwt.claims = '{"sub":"0231a000-0000-0000-0000-000000000007","role":"authenticated"}';
select is((select count(*) from visits), 0::bigint, 'an employee does not');
select throws_ok($$ select announce_visit('я', null) $$, 'P0001', 'forbidden', 'and cannot announce');
set local request.jwt.claims = '{"sub":"0231a000-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*) from visits), 0::bigint, 'the manager does not see it either');
set local request.jwt.claims = '{"sub":"0231a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select count(*) from visits), 0::bigint, 'the kiosk never reads the table');

-- ---------------------------------------------------------------------------
-- 3. Стена: надпись с текстом, квитанция по версии
-- ---------------------------------------------------------------------------
select is((select tv_overlay()->'visit'->>'status'), 'waiting', 'the wall gets the notice');
select is((select tv_overlay()->'visit'->>'note'), 'Иванов, по поставкам', 'with the secretary''s words');
select is((select (tv_overlay()->>'waiting')::int), 1, 'one visitor waits');

select lives_ok($$ select tv_heartbeat(1) $$, 'the kiosk acks version 1');
set local request.jwt.claims = '{"sub":"0231a000-0000-0000-0000-000000000008","role":"authenticated"}';
select isnt((select shown_at from visits), null::timestamptz, 'and the secretary sees «на экране»');

-- ---------------------------------------------------------------------------
-- 4. Отвечает только директор
-- ---------------------------------------------------------------------------
select throws_ok($$ select answer_visit((select id from v1), 'invited') $$, 'P0001', 'forbidden',
                 'the secretary does not answer for the director');

set local request.jwt.claims = '{"sub":"0231a000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok($$ select answer_visit((select id from v1), 'maybe') $$, 'P0001', 'bad_answer',
                 'an unknown answer is refused');

select lives_ok($$ select answer_visit((select id from v1), 'wait') $$, 'the director asks to wait');
select is((select status from visits), 'wait', 'the visit waits');
select lives_ok($$ select answer_visit((select id from v1), 'wait') $$, 'the same answer twice is harmless');

select lives_ok($$ select answer_visit((select id from v1), 'invited') $$, 'then lets them in');
select is((select status from visits), 'invited', 'the visit is invited');
select ok((select guest from tv_state), 'the wall switched guest mode on by itself');
select ok(
  (select guest_until between now() + interval '59 minutes' and now() + interval '61 minutes' from tv_state),
  'for an hour'
);
select throws_ok($$ select answer_visit((select id from v1), 'declined') $$, 'P0001', 'bad_transition',
                 'a decided visit is decided');

-- ---------------------------------------------------------------------------
-- 5. Приглашённый уходит со стены: «Заходите» там никто не видит (D-116 §1);
--    маска гостя для текста секретаря — в 032
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0231a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select tv_overlay()->'visit'), 'null'::jsonb, 'the invited visitor leaves the wall at once');
select is((select (tv_overlay()->>'waiting')::int), 0, 'nobody waits any more');

set local role postgres;
select is(
  (select count(*) from notification_deliveries where event_kind = 'visit_answered'
     and user_id = '0231a000-0000-0000-0000-000000000008'),
  2::bigint,
  'the secretary heard both answers'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 6. Закрытие и истечение
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0231a000-0000-0000-0000-000000000008","role":"authenticated"}';
select lives_ok($$ select close_visit((select id from v1)) $$, 'the secretary puts the card away');
select isnt((select closed_at from visits), null::timestamptz, 'the visit is closed');

select lives_ok($$ select announce_visit(null, null) $$, 'a visitor without a name is fine too');
set local role postgres;
update visits set created_at = now() - interval '25 minutes' where closed_at is null and company_id = '0231c000-0000-0000-0000-000000000000';
-- the tick runs over every company: a visit of another company past its time counts too
select ok(visits_due_expiry() >= 1, 'twenty minutes without an answer — the notice goes out');
select is((select status from visits where closed_at is null and company_id = '0231c000-0000-0000-0000-000000000000'), 'expired', 'and the secretary learns it');

select * from finish();
rollback;
