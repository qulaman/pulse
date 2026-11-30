-- Правка и удаление мероприятия (D-94): форма «Изменить» — одна команда edit_event,
-- «Удалить» — delete_event. Кто уже знал о встрече, узнаёт о переносе, новом месте и
-- отмене; кто не узнал (приглашение ещё ждало окна) — не получает ничего.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, Ерлан Б. …0005, Марат …0007, Айгуль …0008.
-- Outbox читается только в пределах этой транзакции (`created_at = now()`): тест не
-- зависит от того, что уже лежит в базе.
begin;
select plan(29);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0232c000-0000-0000-0000-000000000000', 'pgtap-023 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-023-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000002', '0232a000-0000-0000-0000-000000000003',
                    '0232a000-0000-0000-0000-000000000004', '0232a000-0000-0000-0000-000000000005', '0232a000-0000-0000-0000-000000000006',
                    '0232a000-0000-0000-0000-000000000007', '0232a000-0000-0000-0000-000000000008', '0232a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0232a000-0000-0000-0000-000000000001', '0232c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0232a000-0000-0000-0000-000000000002', '0232c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0232a000-0000-0000-0000-000000000003', '0232c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0232a000-0000-0000-0000-000000000004', '0232c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0232a000-0000-0000-0000-000000000005', '0232c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0232a000-0000-0000-0000-000000000006', '0232c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0232a000-0000-0000-0000-000000000007', '0232c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0232a000-0000-0000-0000-000000000008', '0232c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0232a000-0000-0000-0000-000000000009', '0232c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0232d000-0000-0000-0000-000000000001', '0232c000-0000-0000-0000-000000000000', 'Продажи', '0232a000-0000-0000-0000-000000000002', null),
  ('0232d000-0000-0000-0000-000000000002', '0232c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0232a000-0000-0000-0000-000000000002'::uuid, '0232d000-0000-0000-0000-000000000001'::uuid),
               ('0232a000-0000-0000-0000-000000000007'::uuid, '0232d000-0000-0000-0000-000000000001'::uuid),
               ('0232a000-0000-0000-0000-000000000003'::uuid, '0232d000-0000-0000-0000-000000000002'::uuid),
               ('0232a000-0000-0000-0000-000000000008'::uuid, '0232d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0232b000-0000-0000-0000-000000000001', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0232b000-0000-0000-0000-000000000002', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0232b000-0000-0000-0000-000000000010', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0232b000-0000-0000-0000-000000000003', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0232b000-0000-0000-0000-000000000004', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0232b000-0000-0000-0000-000000000005', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0232b000-0000-0000-0000-000000000006', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0232b000-0000-0000-0000-000000000007', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0232b000-0000-0000-0000-000000000008', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0232b000-0000-0000-0000-000000000009', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0232c000-0000-0000-0000-000000000000', '0232b000-0000-0000-0000-000000000002', '0232a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0232c000-0000-0000-0000-000000000000', '0232b000-0000-0000-0000-000000000008', '0232a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0232e000-0000-0000-0000-000000000001', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', '0232c000-0000-0000-0000-000000000000/0232a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0232e000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0232f000-0000-0000-0000-000000000001', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('02329000-0000-0000-0000-000000000001', '0232c000-0000-0000-0000-000000000000', '0232a000-0000-0000-0000-000000000001', 'parsed', '0232c000-0000-0000-0000-000000000000/0232a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


set local role authenticated;
set local request.jwt.claims = '{"sub":"0232a000-0000-0000-0000-000000000001","role":"authenticated"}';

create temp table run as
select (confirm_voice_batch(
  payload := ('{
    "source": "typed",
    "transcript": "Планёрка",
    "confirmed_entities": [
      {"kind":"event","title":"Планёрка",
       "starts_at_iso":"' || to_char((current_date + 2)::timestamp + time '10:00',
                                     'YYYY-MM-DD"T"HH24:MI:SS') || '+05:00",
       "ends_at_iso":null,"body":null,"location":"Офис",
       "remind_before_min":30,"everyone":false,
       "participant_ids":["0232a000-0000-0000-0000-000000000007",
                          "0232a000-0000-0000-0000-000000000008"],
       "source_span":"Планёрка"}
    ]
  }')::jsonb,
  client_request_id := '4e000000-0000-0000-0000-000000000101'::uuid,
  p_now := now()
)->'event_ids'->>0)::uuid as id;

select is(
  (select count(*) from notification_deliveries where created_at = now() and event_kind = 'event_invite'),
  2::bigint,
  'two invitations wait in the outbox'
);

-- Марат уже получил приглашение; Айгуль — ещё нет (её строка ждёт окна)
set local role postgres;
update notification_deliveries set status = 'sent', sent_at = now()
 where created_at = now() and event_kind = 'event_invite' and user_id = '0232a000-0000-0000-0000-000000000007';
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 1. Права и проверки
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0232a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok(
  format($$ select edit_event(%L::uuid, 'Своё', now() + interval '1 day') $$, (select id from run)),
  'P0001', 'forbidden', 'an employee does not edit a meeting'
);
select throws_ok(
  format($$ select delete_event(%L::uuid) $$, (select id from run)),
  'P0001', 'forbidden', 'nor delete it'
);

set local request.jwt.claims = '{"sub":"0232a000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  format($$ select edit_event(%L::uuid, '   ', now() + interval '1 day') $$, (select id from run)),
  'P0001', 'event_title_required', 'a meeting keeps a name'
);
select throws_ok(
  format($$ select edit_event(%L::uuid, 'Планёрка', now() + interval '1 day', now() + interval '23 hours') $$,
         (select id from run)),
  'P0001', 'event_end_before_start', 'the end comes after the start'
);
select throws_ok(
  format($$ select edit_event(%L::uuid, 'Планёрка', now() + interval '1 day', null, null, null, 5000) $$,
         (select id from run)),
  'P0001', 'event_bad_reminder', 'a reminder lies within a day'
);

-- ---------------------------------------------------------------------------
-- 2. Айгуль убрали, место сменили: ей — ничего, Марату — «Новое место»
-- ---------------------------------------------------------------------------
select lives_ok(
  format($$ select edit_event(%L::uuid, 'Планёрка', (select starts_at from events where id = %L::uuid),
                              null, 'Переговорка', 'повестка', 60, false,
                              array['0232a000-0000-0000-0000-000000000007']::uuid[]) $$,
         (select id from run), (select id from run)),
  'the director saves the form'
);
select is(
  (select array_agg(user_id order by user_id) from event_participants where event_id = (select id from run)),
  array['0232a000-0000-0000-0000-000000000001', '0232a000-0000-0000-0000-000000000007']::uuid[],
  'the author and Marat are left'
);
select is(
  (select location || ' / ' || body || ' / ' || remind_before_min from events where id = (select id from run)),
  'Переговорка / повестка / 60',
  'the row carries the new fields'
);

set local role postgres;
select is(
  (select count(*) from notification_deliveries where created_at = now() and user_id = '0232a000-0000-0000-0000-000000000008'),
  0::bigint,
  'Aigul''s unsent invitation is gone and no «Отмена» follows — she never knew'
);
select is(
  (select meta->>'title' from notification_deliveries
    where created_at = now() and event_kind = 'event_moved' and user_id = '0232a000-0000-0000-0000-000000000007'),
  'Новое место',
  'Marat hears about the new place'
);
select is(
  (select count(*) from notification_deliveries where created_at = now() and user_id = '0232a000-0000-0000-0000-000000000001'),
  0::bigint,
  'the author is told nothing about his own changes'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 3. Перенос: время двигается, напоминание обнуляется, Марат слышит «Перенос»
-- ---------------------------------------------------------------------------
set local role postgres;
update events set reminded_at = now() where id = (select id from run);
set local role authenticated;
select lives_ok(
  format($$ select edit_event(%L::uuid, 'Планёрка', (select starts_at + interval '2 hours' from events where id = %L::uuid),
                              null, 'Переговорка', 'повестка', 60, false,
                              array['0232a000-0000-0000-0000-000000000007']::uuid[]) $$,
         (select id from run), (select id from run)),
  'the director moves it two hours on'
);
select is(
  (select reminded_at from events where id = (select id from run)),
  null,
  'the reminder will fire again, at the new time'
);
set local role postgres;
select is(
  (select count(*) from notification_deliveries
    where created_at = now() and event_kind = 'event_moved' and meta->>'title' = 'Перенос'
      and user_id = '0232a000-0000-0000-0000-000000000007'),
  1::bigint,
  'Marat hears «Перенос»'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 4. Ерлана добавили — приглашение уже с новым временем, без «Переноса»
-- ---------------------------------------------------------------------------
select lives_ok(
  format($$ select edit_event(%L::uuid, 'Планёрка', (select starts_at from events where id = %L::uuid),
                              null, 'Переговорка', 'повестка', 60, false,
                              array['0232a000-0000-0000-0000-000000000007',
                                    '0232a000-0000-0000-0000-000000000005']::uuid[]) $$,
         (select id from run), (select id from run)),
  'the director adds Erlan'
);
set local role postgres;
select is(
  (select array_agg(event_kind) from notification_deliveries where created_at = now() and user_id = '0232a000-0000-0000-0000-000000000005'),
  array['event_invite'],
  'Erlan gets one invitation and nothing else'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 4б. Ещё перенос, пока приглашение Ерлана и «Перенос» Марата ждут окна:
--     ждущие строки переписываются, вторых извещений нет
-- ---------------------------------------------------------------------------
select lives_ok(
  format($$ select edit_event(%L::uuid, 'Планёрка', (select starts_at + interval '1 hour' from events where id = %L::uuid),
                              null, 'Переговорка', 'повестка', 60, false,
                              array['0232a000-0000-0000-0000-000000000007',
                                    '0232a000-0000-0000-0000-000000000005']::uuid[]) $$,
         (select id from run), (select id from run)),
  'the director moves it once more'
);
set local role postgres;
select is(
  (select array_agg(event_kind) from notification_deliveries where created_at = now() and user_id = '0232a000-0000-0000-0000-000000000005'),
  array['event_invite'],
  'Erlan still has one line — the invitation'
);
select is(
  (select meta->>'body' from notification_deliveries where created_at = now() and user_id = '0232a000-0000-0000-0000-000000000005'),
  'Планёрка · ' || to_char((select starts_at from events where id = (select id from run)) at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI'),
  'and it already names the new time'
);
select is(
  (select count(*) from notification_deliveries
    where created_at = now() and event_kind = 'event_moved' and user_id = '0232a000-0000-0000-0000-000000000007'),
  1::bigint,
  'Marat''s waiting «Перенос» is rewritten, not doubled'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 5. Удаление: Марат знал — «Отмена» на /calendar; Ерлан не узнал — ничего;
--    всё, что ещё ждёт окна по этой встрече, снято
-- ---------------------------------------------------------------------------
select lives_ok(
  format($$ select delete_event(%L::uuid) $$, (select id from run)),
  'the director deletes the meeting'
);
select is((select count(*) from events where id = (select id from run)), 0::bigint, 'the row is gone');

set local role postgres;
select is(
  (select count(*) from event_participants where event_id = (select id from run)),
  0::bigint,
  'the guest list went with it'
);
select is(
  (select meta->>'url' from notification_deliveries
    where created_at = now() and event_kind = 'event_cancelled' and user_id = '0232a000-0000-0000-0000-000000000007'),
  '/calendar',
  'Marat hears «Отмена», pointing at the calendar — the row is gone'
);
select is(
  (select count(*) from notification_deliveries where created_at = now() and user_id = '0232a000-0000-0000-0000-000000000005'),
  0::bigint,
  'Erlan, whose invitation never left, hears nothing'
);
select is(
  (select count(*) from notification_deliveries
    where created_at = now() and status = 'queued' and meta->>'url' = '/calendar?e=' || (select id from run)),
  0::bigint,
  'nothing queued points at the deleted row'
);
set local role authenticated;

select lives_ok(
  format($$ select delete_event(%L::uuid) $$, (select id from run)),
  'a second delete is harmless'
);
select throws_ok(
  format($$ select edit_event(%L::uuid, 'Планёрка', now() + interval '1 day') $$, (select id from run)),
  'P0001', 'event_not_found', 'a deleted meeting cannot be edited'
);

set local role postgres;
select * from finish();
rollback;
