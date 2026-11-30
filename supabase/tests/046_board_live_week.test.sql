-- Связка телефон–ТВ (D-144): у поручённого пункта на стене — нейтральная стадия (без отказов,
-- D-45), гостю — ни имён, ни стадий; смена статуса будит стену. Доска недели: только своя
-- живая доска, только директор; при доске совещания ждёт, в круге — на стене, завершённая
-- уходит из круга сама; чужая компания строки стены не видит.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, киоск …0004, исполнитель …0007.
begin;
select plan(24);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0460c000-0000-0000-0000-000000000000', 'pgtap-046 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-046-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000002', '0460a000-0000-0000-0000-000000000003',
                    '0460a000-0000-0000-0000-000000000004', '0460a000-0000-0000-0000-000000000005', '0460a000-0000-0000-0000-000000000006',
                    '0460a000-0000-0000-0000-000000000007', '0460a000-0000-0000-0000-000000000008', '0460a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0460a000-0000-0000-0000-000000000001', '0460c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0460a000-0000-0000-0000-000000000002', '0460c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0460a000-0000-0000-0000-000000000003', '0460c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0460a000-0000-0000-0000-000000000004', '0460c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0460a000-0000-0000-0000-000000000005', '0460c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0460a000-0000-0000-0000-000000000006', '0460c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0460a000-0000-0000-0000-000000000007', '0460c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0460a000-0000-0000-0000-000000000008', '0460c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0460a000-0000-0000-0000-000000000009', '0460c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0460d000-0000-0000-0000-000000000001', '0460c000-0000-0000-0000-000000000000', 'Продажи', '0460a000-0000-0000-0000-000000000002', null),
  ('0460d000-0000-0000-0000-000000000002', '0460c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0460a000-0000-0000-0000-000000000002'::uuid, '0460d000-0000-0000-0000-000000000001'::uuid),
               ('0460a000-0000-0000-0000-000000000007'::uuid, '0460d000-0000-0000-0000-000000000001'::uuid),
               ('0460a000-0000-0000-0000-000000000003'::uuid, '0460d000-0000-0000-0000-000000000002'::uuid),
               ('0460a000-0000-0000-0000-000000000008'::uuid, '0460d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0460b000-0000-0000-0000-000000000001', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0460b000-0000-0000-0000-000000000002', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0460b000-0000-0000-0000-000000000010', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0460b000-0000-0000-0000-000000000003', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0460b000-0000-0000-0000-000000000004', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0460b000-0000-0000-0000-000000000005', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0460b000-0000-0000-0000-000000000006', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0460b000-0000-0000-0000-000000000007', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0460b000-0000-0000-0000-000000000008', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0460b000-0000-0000-0000-000000000009', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0460c000-0000-0000-0000-000000000000', '0460b000-0000-0000-0000-000000000002', '0460a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0460c000-0000-0000-0000-000000000000', '0460b000-0000-0000-0000-000000000008', '0460a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0460e000-0000-0000-0000-000000000001', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', '0460c000-0000-0000-0000-000000000000/0460a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0460e000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0460f000-0000-0000-0000-000000000001', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('04609000-0000-0000-0000-000000000001', '0460c000-0000-0000-0000-000000000000', '0460a000-0000-0000-0000-000000000001', 'parsed', '0460c000-0000-0000-0000-000000000000/0460a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


insert into companies (id, name) values ('99999999-9999-9999-9999-999999999999', 'Чужая компания 046');
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
values ('00000000-0000-0000-0000-000000000000', '99999999-0000-0000-0000-000000000046',
        'authenticated', 'authenticated', 'foreign046@demo.local', now(), now(), '', '', '', '', '', '', '', '');
insert into profiles (id, company_id, full_name, role) values
  ('99999999-0000-0000-0000-000000000046', '99999999-9999-9999-9999-999999999999', 'Чужой Директор', 'director');

-- handed points need real tasks behind them: one sent, one declined
insert into tasks (id, company_id, author_id, assignee_id, title, status)
values ('f0000000-0000-4000-8000-0000000000f1', '0460c000-0000-0000-0000-000000000000',
        '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000007', 'Поручено 046', 'sent'),
       ('f0000000-0000-4000-8000-0000000000f2', '0460c000-0000-0000-0000-000000000000',
        '0460a000-0000-0000-0000-000000000001', '0460a000-0000-0000-0000-000000000007', 'Отказ 046', 'declined');

set local role authenticated;
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000001","role":"authenticated"}';

-- M — the meeting's board, W — the week's
insert into mind_boards (id, company_id, user_id, title)
values ('f0000000-0000-4000-8000-000000000001', '0460c000-0000-0000-0000-000000000000',
        '0460a000-0000-0000-0000-000000000001', 'Планёрка 046'),
       ('f0000000-0000-4000-8000-000000000002', '0460c000-0000-0000-0000-000000000000',
        '0460a000-0000-0000-0000-000000000001', 'Неделя 046');
insert into notes (id, company_id, user_id, text, board_id, position, converted_task_id)
values ('f0000000-0000-4000-8000-0000000000a1', '0460c000-0000-0000-0000-000000000000',
        '0460a000-0000-0000-0000-000000000001', 'Отгрузка', 'f0000000-0000-4000-8000-000000000001', 1,
        'f0000000-0000-4000-8000-0000000000f1'),
       ('f0000000-0000-4000-8000-0000000000a2', '0460c000-0000-0000-0000-000000000000',
        '0460a000-0000-0000-0000-000000000001', 'Склад', 'f0000000-0000-4000-8000-000000000001', 2,
        'f0000000-0000-4000-8000-0000000000f2'),
       ('f0000000-0000-4000-8000-0000000000b1', '0460c000-0000-0000-0000-000000000000',
        '0460a000-0000-0000-0000-000000000001', 'Итоги недели', 'f0000000-0000-4000-8000-000000000002', 1, null);

select tv_control(p_guest => false);
select tv_control(p_board => 'f0000000-0000-4000-8000-000000000001');

-- ---------------------------------------------------------------------------
-- 1. Стадии на стене
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(tv_board(false)->'board'->'items'->0->>'stage', 'sent', 'a sent task says «отправлено» on the wall');
select is(tv_board(false)->'board'->'items'->1->>'stage', null, 'a declined one says nothing of it (D-45)');

set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000001","role":"authenticated"}';
select tv_control(p_board_guest => true);
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(tv_board(true)->'board'->'items'->0->>'assignee', null, 'a guest sees no name');
select is(tv_board(true)->'board'->'items'->0->>'stage', null, 'and no stage');

-- the assignee accepts: the wall row moves, the stage follows
reset role;
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000007","role":"authenticated"}';
create temp table v0 as select version from tv_state where company_id = '0460c000-0000-0000-0000-000000000000';
update tasks set status = 'accepted' where id = 'f0000000-0000-4000-8000-0000000000f1';
select ok((select version from tv_state where company_id = '0460c000-0000-0000-0000-000000000000') > (select version from v0),
          'a task of a board on the wall wakes the wall when its status changes');
set local role authenticated;
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(tv_board(false)->'board'->'items'->0->>'stage', 'work', 'accepted — «в работе»');

-- ---------------------------------------------------------------------------
-- 2. Доска недели
-- ---------------------------------------------------------------------------
select throws_ok($$ select tv_week_board('f0000000-0000-4000-8000-000000000002') $$,
                 'P0001', 'forbidden', 'the kiosk does not choose the week board');
set local request.jwt.claims = '{"sub":"99999999-0000-0000-0000-000000000046","role":"authenticated"}';
select throws_ok($$ select tv_week_board('f0000000-0000-4000-8000-000000000002') $$,
                 'P0001', 'bad_board', 'another company''s director cannot put it in the round');

set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000001","role":"authenticated"}';
select tv_week_board('f0000000-0000-4000-8000-000000000002');
select is((select carousel from tv_state where company_id = '0460c000-0000-0000-0000-000000000000'), false,
          'a meeting''s board on the wall keeps the wall: the round does not start');
select is((select week_board_id from tv_state where company_id = '0460c000-0000-0000-0000-000000000000'),
          'f0000000-0000-4000-8000-000000000002'::uuid, 'the week board is set');
select is((select to_char(week_board_until at time zone 'Asia/Aqtobe', 'ID HH24:MI') from tv_state
            where company_id = '0460c000-0000-0000-0000-000000000000'), '7 21:00', 'till Sunday 21:00');

set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(tv_board(false)->'board'->>'id', 'f0000000-0000-4000-8000-000000000001', 'the meeting''s board stays on the wall');
select is(tv_board(false)->'board'->>'week', 'false', 'it is not the week board');

-- the meeting is over: the round takes the board down, the week board takes its turn
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000001","role":"authenticated"}';
select tv_board_control(p_point => 'f0000000-0000-4000-8000-0000000000a1');
select tv_control(p_carousel => true);
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(tv_board(false)->'board'->>'id', 'f0000000-0000-4000-8000-000000000002', 'in the round the wall gets the week board');
select is(tv_board(false)->'board'->>'week', 'true', 'and knows it is the week''s');
select is(tv_board(false)->'board'->>'focus', null, 'no presenter''s light on it');

-- finished, it leaves the round by itself
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000001","role":"authenticated"}';
update mind_boards set finished_at = now() where id = 'f0000000-0000-4000-8000-000000000002';
select is((select week_board_id from tv_state where company_id = '0460c000-0000-0000-0000-000000000000'), null,
          'a finished board leaves the round');
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(tv_board(false)->'board', 'null'::jsonb, 'and the wall has no board then');

-- another company does not see the wall row at all
set local request.jwt.claims = '{"sub":"99999999-0000-0000-0000-000000000046","role":"authenticated"}';
select is((select count(*) from tv_state where company_id = '0460c000-0000-0000-0000-000000000000'), 0::bigint,
          'another company does not see the week board');

-- the quiet clock of a meeting stays; on the face the week board starts the round; null takes it off
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000001","role":"authenticated"}';
select tv_control(p_scene => 'clock');
select tv_week_board('f0000000-0000-4000-8000-000000000001');
select is((select carousel from tv_state where company_id = '0460c000-0000-0000-0000-000000000000'), false,
          'a scene picked by hand stays: the round does not start over the clock');
select tv_control(p_scene => 'face');
select tv_week_board('f0000000-0000-4000-8000-000000000001');
select is((select carousel from tv_state where company_id = '0460c000-0000-0000-0000-000000000000'), true,
          'on the face the week board puts the wall on the round');
-- a guest never sees the week board, «Показать гостю» or not (D-33)
select tv_control(p_board_guest => true);
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(tv_board(true)->>'hidden', 'true', 'a guest in the office: the week board is hidden');
select is(tv_board(true)->'board', 'null'::jsonb, 'nothing of it goes to the wall');
set local request.jwt.claims = '{"sub":"0460a000-0000-0000-0000-000000000001","role":"authenticated"}';
select tv_week_board(null);
select is((select week_board_id from tv_state where company_id = '0460c000-0000-0000-0000-000000000000'), null,
          'and leaves it on a word');

select * from finish();
rollback;
