-- Доски (D-102): приватность по автору, доска на стене только от автора, киоск читает
-- её функцией и ничего больше, гость без «Показать гостю» видит «скрыта», правка
-- доски на стене поднимает версию строки стены, корзина уносит доску с пунктами.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, киоск …0004, Марат …0007.
-- Счёт строк — только своих: dev не пустой.
begin;
select plan(27);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0250c000-0000-0000-0000-000000000000', 'pgtap-025 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-025-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0250a000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000002', '0250a000-0000-0000-0000-000000000003',
                    '0250a000-0000-0000-0000-000000000004', '0250a000-0000-0000-0000-000000000005', '0250a000-0000-0000-0000-000000000006',
                    '0250a000-0000-0000-0000-000000000007', '0250a000-0000-0000-0000-000000000008', '0250a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0250a000-0000-0000-0000-000000000001', '0250c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0250a000-0000-0000-0000-000000000002', '0250c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0250a000-0000-0000-0000-000000000003', '0250c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0250a000-0000-0000-0000-000000000004', '0250c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0250a000-0000-0000-0000-000000000005', '0250c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0250a000-0000-0000-0000-000000000006', '0250c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0250a000-0000-0000-0000-000000000007', '0250c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0250a000-0000-0000-0000-000000000008', '0250c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0250a000-0000-0000-0000-000000000009', '0250c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0250d000-0000-0000-0000-000000000001', '0250c000-0000-0000-0000-000000000000', 'Продажи', '0250a000-0000-0000-0000-000000000002', null),
  ('0250d000-0000-0000-0000-000000000002', '0250c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0250a000-0000-0000-0000-000000000002'::uuid, '0250d000-0000-0000-0000-000000000001'::uuid),
               ('0250a000-0000-0000-0000-000000000007'::uuid, '0250d000-0000-0000-0000-000000000001'::uuid),
               ('0250a000-0000-0000-0000-000000000003'::uuid, '0250d000-0000-0000-0000-000000000002'::uuid),
               ('0250a000-0000-0000-0000-000000000008'::uuid, '0250d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0250b000-0000-0000-0000-000000000001', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0250b000-0000-0000-0000-000000000002', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0250b000-0000-0000-0000-000000000010', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0250b000-0000-0000-0000-000000000003', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0250b000-0000-0000-0000-000000000004', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0250b000-0000-0000-0000-000000000005', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0250b000-0000-0000-0000-000000000006', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0250b000-0000-0000-0000-000000000007', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0250b000-0000-0000-0000-000000000008', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0250b000-0000-0000-0000-000000000009', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0250c000-0000-0000-0000-000000000000', '0250b000-0000-0000-0000-000000000002', '0250a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0250c000-0000-0000-0000-000000000000', '0250b000-0000-0000-0000-000000000008', '0250a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0250e000-0000-0000-0000-000000000001', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', '0250c000-0000-0000-0000-000000000000/0250a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0250e000-0000-0000-0000-000000000001', '0250a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0250f000-0000-0000-0000-000000000001', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('02509000-0000-0000-0000-000000000001', '0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001', 'parsed', '0250c000-0000-0000-0000-000000000000/0250a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


create temp table snap (v int);
grant all on snap to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0250a000-0000-0000-0000-000000000001","role":"authenticated"}';

select lives_ok($$
  insert into mind_boards (id, company_id, user_id, title)
  values ('b0000000-0000-4000-8000-000000000001', '0250c000-0000-0000-0000-000000000000',
          '0250a000-0000-0000-0000-000000000001', 'Планёрка 025')
$$, 'the director creates a board');
select lives_ok($$
  insert into notes (id, company_id, user_id, text, board_id, position)
  values ('b0000000-0000-4000-8000-0000000000a1', '0250c000-0000-0000-0000-000000000000',
          '0250a000-0000-0000-0000-000000000001', 'Отгрузка Казхром', 'b0000000-0000-4000-8000-000000000001', 1)
$$, 'and puts a point on it');
select throws_ok($$
  insert into notes (company_id, user_id, text, board_id)
  values ('0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001',
          'Без места', 'b0000000-0000-4000-8000-000000000001')
$$, '23514', null, 'a point without a position is refused');

select lives_ok($$ select tv_control(p_board => 'b0000000-0000-4000-8000-000000000001') $$,
                'the author puts the board on the wall');
select is((select scene from tv_state), 'board', 'the scene is the board');
select is((select board_id from tv_state), 'b0000000-0000-4000-8000-000000000001'::uuid, 'this board');
select ok((select board_until > now() from tv_state), 'until later today');
select is((select board_guest from tv_state), false, 'hidden from guests at first');
select throws_ok($$ select tv_control(p_scene => 'board') $$, 'P0001', 'bad_scene',
                 'the board scene comes only with a board');
select throws_ok($$ select tv_control(p_board => gen_random_uuid()) $$, 'P0001', 'bad_board',
                 'an unknown board is refused');

-- a point added to the board on the wall moves the wall's version
insert into snap select version from tv_state;
select lives_ok($$
  insert into notes (company_id, user_id, text, board_id, position)
  values ('0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000001',
          'Прайс на мерч', 'b0000000-0000-4000-8000-000000000001', 2)
$$, 'a second point');
select ok((select version from tv_state) > (select v from snap), 'the wall hears about it');

-- an employee sees nothing of it and cannot slip a point onto it
set local request.jwt.claims = '{"sub":"0250a000-0000-0000-0000-000000000007","role":"authenticated"}';
select is((select count(*) from mind_boards where id = 'b0000000-0000-4000-8000-000000000001'), 0::bigint,
          'an employee does not see the board');
select is((select count(*) from notes where board_id = 'b0000000-0000-4000-8000-000000000001'), 0::bigint,
          'nor its points');
select throws_ok($$
  insert into notes (company_id, user_id, text, board_id, position)
  values ('0250c000-0000-0000-0000-000000000000', '0250a000-0000-0000-0000-000000000007',
          'Чужой пункт', 'b0000000-0000-4000-8000-000000000001', 3)
$$, '42501', null, 'nor put a point onto somebody else''s board');
select throws_ok($$ select tv_control(p_board => 'b0000000-0000-4000-8000-000000000001') $$,
                 'P0001', 'forbidden', 'nor put it on the wall');

-- the kiosk reads the board through the function only
set local request.jwt.claims = '{"sub":"0250a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select count(*) from mind_boards where id = 'b0000000-0000-4000-8000-000000000001'), 0::bigint,
          'the kiosk does not read boards');
select is((select count(*) from notes where board_id = 'b0000000-0000-4000-8000-000000000001'), 0::bigint,
          'nor notes');
select is(tv_board(false)->'board'->>'title', 'Планёрка 025', 'but gets the board on the wall');
select is(jsonb_array_length(tv_board(false)->'board'->'items'), 2, 'with both points, in order');
select is(tv_board(false)->'board'->'items'->0->>'text', 'Отгрузка Казхром', 'the first one first');
select is((tv_board(true)->>'hidden')::boolean, true, 'a guest in the office hides it');

set local request.jwt.claims = '{"sub":"0250a000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok($$ select tv_control(p_board_guest => true) $$, 'the director shows it to the guest');
set local request.jwt.claims = '{"sub":"0250a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(jsonb_array_length(tv_board(true)->'board'->'items'), 2, 'then the guest sees it');

-- another scene takes it off; a deleted board never reaches the wall
set local request.jwt.claims = '{"sub":"0250a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is((select board_id from tv_control(p_scene => 'clock')), null::uuid, 'another scene takes the board off');
select tv_control(p_board => 'b0000000-0000-4000-8000-000000000001');
update mind_boards set deleted_at = now() where id = 'b0000000-0000-4000-8000-000000000001';
set local request.jwt.claims = '{"sub":"0250a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(tv_board(false)->'board', 'null'::jsonb, 'a deleted board is not on the wall');

-- the bin keeps a deleted board three days, then takes it with its points
set local role postgres;
select notes_purge_trash(now() + interval '4 days');
select is((select count(*) from notes where board_id = 'b0000000-0000-4000-8000-000000000001'), 0::bigint,
          'the purge takes the points with the board');

select * from finish();
rollback;
