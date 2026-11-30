-- Доска v2 (D-121): подпункты одного уровня, корзина веткой, ведущий с пульта, вид стены.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, киоск …0004, Марат …0007.
-- На dev Марат бывает секретарём — внутри отката он сотрудник. Счёт — только своих строк.
begin;
select plan(40);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0340c000-0000-0000-0000-000000000000', 'pgtap-034 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-034-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0340a000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000002', '0340a000-0000-0000-0000-000000000003',
                    '0340a000-0000-0000-0000-000000000004', '0340a000-0000-0000-0000-000000000005', '0340a000-0000-0000-0000-000000000006',
                    '0340a000-0000-0000-0000-000000000007', '0340a000-0000-0000-0000-000000000008', '0340a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0340a000-0000-0000-0000-000000000001', '0340c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0340a000-0000-0000-0000-000000000002', '0340c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0340a000-0000-0000-0000-000000000003', '0340c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0340a000-0000-0000-0000-000000000004', '0340c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0340a000-0000-0000-0000-000000000005', '0340c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0340a000-0000-0000-0000-000000000006', '0340c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0340a000-0000-0000-0000-000000000007', '0340c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0340a000-0000-0000-0000-000000000008', '0340c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0340a000-0000-0000-0000-000000000009', '0340c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0340d000-0000-0000-0000-000000000001', '0340c000-0000-0000-0000-000000000000', 'Продажи', '0340a000-0000-0000-0000-000000000002', null),
  ('0340d000-0000-0000-0000-000000000002', '0340c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0340a000-0000-0000-0000-000000000002'::uuid, '0340d000-0000-0000-0000-000000000001'::uuid),
               ('0340a000-0000-0000-0000-000000000007'::uuid, '0340d000-0000-0000-0000-000000000001'::uuid),
               ('0340a000-0000-0000-0000-000000000003'::uuid, '0340d000-0000-0000-0000-000000000002'::uuid),
               ('0340a000-0000-0000-0000-000000000008'::uuid, '0340d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0340b000-0000-0000-0000-000000000001', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0340b000-0000-0000-0000-000000000002', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0340b000-0000-0000-0000-000000000010', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0340b000-0000-0000-0000-000000000003', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0340b000-0000-0000-0000-000000000004', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0340b000-0000-0000-0000-000000000005', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0340b000-0000-0000-0000-000000000006', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0340b000-0000-0000-0000-000000000007', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0340b000-0000-0000-0000-000000000008', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0340b000-0000-0000-0000-000000000009', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0340c000-0000-0000-0000-000000000000', '0340b000-0000-0000-0000-000000000002', '0340a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0340c000-0000-0000-0000-000000000000', '0340b000-0000-0000-0000-000000000008', '0340a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0340e000-0000-0000-0000-000000000001', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', '0340c000-0000-0000-0000-000000000000/0340a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0340e000-0000-0000-0000-000000000001', '0340a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0340f000-0000-0000-0000-000000000001', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('03409000-0000-0000-0000-000000000001', '0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', 'parsed', '0340c000-0000-0000-0000-000000000000/0340a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


update profiles set role = 'employee' where id = '0340a000-0000-0000-0000-000000000007';

create temp table snap (v int);
grant all on snap to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0340a000-0000-0000-0000-000000000001","role":"authenticated"}';

-- a board with two points; the first gets two sub-points
insert into mind_boards (id, company_id, user_id, title)
values ('c0000000-0000-4000-8000-000000000001', '0340c000-0000-0000-0000-000000000000',
        '0340a000-0000-0000-0000-000000000001', 'Брифинг 034'),
       ('c0000000-0000-4000-8000-000000000002', '0340c000-0000-0000-0000-000000000000',
        '0340a000-0000-0000-0000-000000000001', 'Другая 034');
insert into notes (id, company_id, user_id, text, board_id, position)
values ('c0000000-0000-4000-8000-0000000000a1', '0340c000-0000-0000-0000-000000000000',
        '0340a000-0000-0000-0000-000000000001', 'Продажи Q4', 'c0000000-0000-4000-8000-000000000001', 1),
       ('c0000000-0000-4000-8000-0000000000a2', '0340c000-0000-0000-0000-000000000000',
        '0340a000-0000-0000-0000-000000000001', 'Новый склад', 'c0000000-0000-4000-8000-000000000001', 2),
       ('c0000000-0000-4000-8000-0000000000b1', '0340c000-0000-0000-0000-000000000000',
        '0340a000-0000-0000-0000-000000000001', 'Чужая доска', 'c0000000-0000-4000-8000-000000000002', 1);

select lives_ok($$
  insert into notes (id, company_id, user_id, text, board_id, parent_id, position)
  values ('c0000000-0000-4000-8000-0000000000c1', '0340c000-0000-0000-0000-000000000000',
          '0340a000-0000-0000-0000-000000000001', 'План 120 млн', 'c0000000-0000-4000-8000-000000000001',
          'c0000000-0000-4000-8000-0000000000a1', 1),
         ('c0000000-0000-4000-8000-0000000000c2', '0340c000-0000-0000-0000-000000000000',
          '0340a000-0000-0000-0000-000000000001', 'Отчёт к пятнице', 'c0000000-0000-4000-8000-000000000001',
          'c0000000-0000-4000-8000-0000000000a1', 2)
$$, 'a point gets two sub-points');

select throws_ok($$
  insert into notes (company_id, user_id, text, board_id, parent_id, position)
  values ('0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', 'Глубже',
          'c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-0000000000c1', 1)
$$, 'P0001', 'bad_parent', 'a sub-point of a sub-point is refused: one level');

select throws_ok($$
  insert into notes (company_id, user_id, text, board_id, parent_id, position)
  values ('0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', 'Мимо',
          'c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-0000000000b1', 1)
$$, 'P0001', 'bad_parent', 'a sub-point under a point of another board is refused');

select throws_ok($$
  insert into notes (company_id, user_id, text, parent_id)
  values ('0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000001', 'Мысль',
          'c0000000-0000-4000-8000-0000000000a1')
$$, 'P0001', 'bad_parent', 'a loose thought is never a sub-point');

select throws_ok($$
  update notes set parent_id = 'c0000000-0000-4000-8000-0000000000a2'
   where id = 'c0000000-0000-4000-8000-0000000000a1'
$$, 'P0001', 'bad_parent', 'a point with sub-points does not become a sub-point');

select lives_ok($$
  update notes set parent_id = 'c0000000-0000-4000-8000-0000000000a1', position = 3
   where id = 'c0000000-0000-4000-8000-0000000000a2'
$$, 'a point without sub-points moves under another one');
select lives_ok($$
  update notes set parent_id = null, position = 2
   where id = 'c0000000-0000-4000-8000-0000000000a2'
$$, 'and back to the top');

select lives_ok($$
  update notes set text = 'План 125 млн' where id = 'c0000000-0000-4000-8000-0000000000c1'
$$, 'a sub-point''s text changes freely');

-- the bin takes the branch and gives it back; a sub-point deleted on its own keeps its time
update notes set deleted_at = now() - interval '1 hour' where id = 'c0000000-0000-4000-8000-0000000000c2';
update notes set deleted_at = now() where id = 'c0000000-0000-4000-8000-0000000000a1';
select is((select deleted_at from notes where id = 'c0000000-0000-4000-8000-0000000000c1'), now(),
          'deleting a point takes its live sub-points with the same time');
select is((select deleted_at from notes where id = 'c0000000-0000-4000-8000-0000000000c2'), now() - interval '1 hour',
          'a sub-point deleted earlier keeps its own time');

select lives_ok($$
  insert into notes (id, company_id, user_id, text, board_id, parent_id, position)
  values ('c0000000-0000-4000-8000-0000000000c3', '0340c000-0000-0000-0000-000000000000',
          '0340a000-0000-0000-0000-000000000001', 'Сказано без сети', 'c0000000-0000-4000-8000-000000000001',
          'c0000000-0000-4000-8000-0000000000a1', 3)
$$, 'a sub-point that lands under a deleted point is not lost');
select is((select deleted_at from notes where id = 'c0000000-0000-4000-8000-0000000000c3'), now(),
          'it rides in the bin with its point');

update notes set deleted_at = null where id = 'c0000000-0000-4000-8000-0000000000a1';
select is((select count(*) from notes where parent_id = 'c0000000-0000-4000-8000-0000000000a1' and deleted_at is null),
          2::bigint, 'restoring the point brings back exactly the sub-points deleted with it');
select is((select deleted_at is not null from notes where id = 'c0000000-0000-4000-8000-0000000000c2'), true,
          'the one deleted on its own stays in the bin');

-- a sub-point restored while its point is in the bin comes back as a point
update notes set deleted_at = now() where id = 'c0000000-0000-4000-8000-0000000000a1';
update notes set deleted_at = null where id = 'c0000000-0000-4000-8000-0000000000c1';
select is((select parent_id from notes where id = 'c0000000-0000-4000-8000-0000000000c1'), null::uuid,
          'a sub-point restored without its point becomes a point');
select is((select deleted_at from notes where id = 'c0000000-0000-4000-8000-0000000000c1'), null::timestamptz,
          'and is on the board');
update notes set deleted_at = null where id = 'c0000000-0000-4000-8000-0000000000a1';
select is((select count(*) from notes where parent_id = 'c0000000-0000-4000-8000-0000000000a1' and deleted_at is null),
          1::bigint, 'its point comes back with the rest of the branch');
update notes set parent_id = 'c0000000-0000-4000-8000-0000000000a1', position = 1
 where id = 'c0000000-0000-4000-8000-0000000000c1';

-- an employee cannot hang a sub-point onto the director's point
set local request.jwt.claims = '{"sub":"0340a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok($$
  insert into notes (company_id, user_id, text, board_id, parent_id, position)
  values ('0340c000-0000-0000-0000-000000000000', '0340a000-0000-0000-0000-000000000007', 'Чужое',
          'c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-0000000000a1', 9)
$$, 'P0001', 'bad_parent', 'an employee cannot add a sub-point to the director''s board');
select throws_ok($$ select tv_board_control(p_view => 'map') $$, 'P0001', 'forbidden',
                 'an employee does not drive the wall');

-- the wall: a branch, the spotlight, the view
set local request.jwt.claims = '{"sub":"0340a000-0000-0000-0000-000000000001","role":"authenticated"}';
select tv_control(p_guest => false);
select lives_ok($$ select tv_control(p_board => 'c0000000-0000-4000-8000-000000000001') $$, 'the board goes up');
select is((select board_point from tv_state), null::uuid, 'a new board starts without a spotlight');

insert into snap select version from tv_state;
select lives_ok($$ select tv_board_control(p_point => 'c0000000-0000-4000-8000-0000000000a2') $$,
                'the author spotlights a point');
select is((select board_point from tv_state), 'c0000000-0000-4000-8000-0000000000a2'::uuid, 'the spotlight is on it');
select ok((select version from tv_state) > (select v from snap), 'the wall hears about it');
select throws_ok($$ select tv_board_control(p_point => 'c0000000-0000-4000-8000-0000000000c1') $$,
                 'P0001', 'bad_point', 'a sub-point is not spotlighted on its own');
select throws_ok($$ select tv_board_control(p_point => 'c0000000-0000-4000-8000-0000000000b1') $$,
                 'P0001', 'bad_point', 'nor a point of another board');
select throws_ok($$ select tv_board_control(p_point => 'c0000000-0000-4000-8000-0000000000a2', p_clear_point => true) $$,
                 'P0001', 'bad_point', 'spotlight and clear at once is refused');
select throws_ok($$ select tv_board_control(p_view => 'grid') $$, 'P0001', 'bad_view', 'an unknown view is refused');
select is((select board_view from tv_board_control(p_view => 'map')), 'map', 'the map view');
select is((select board_point from tv_state), 'c0000000-0000-4000-8000-0000000000a2'::uuid,
          'the view keeps the spotlight');

-- the kiosk reads the branch, the spotlight and the view
set local request.jwt.claims = '{"sub":"0340a000-0000-0000-0000-000000000004","role":"authenticated"}';
select throws_ok($$ select tv_board_control(p_view => 'list') $$, 'P0001', 'forbidden', 'the kiosk does not drive itself');
select is(tv_board(false)->'board'->>'view', 'map', 'the wall draws the map');
select is(tv_board(false)->'board'->>'focus', 'c0000000-0000-4000-8000-0000000000a2', 'with the spotlight');
select is((tv_board(false)->'board'->>'total')::int, 2, 'counting the points of the top level');
select is(jsonb_array_length(tv_board(false)->'board'->'items'), 2, 'two points');
select is(jsonb_array_length(tv_board(false)->'board'->'items'->0->'children'), 2, 'the first carries two live sub-points');
select is(tv_board(false)->'board'->'items'->0->'children'->0->>'text', 'План 125 млн', 'in their order');

-- a deleted spotlight does not shine; another scene ends it
set local request.jwt.claims = '{"sub":"0340a000-0000-0000-0000-000000000001","role":"authenticated"}';
update notes set deleted_at = now() where id = 'c0000000-0000-4000-8000-0000000000a2';
set local request.jwt.claims = '{"sub":"0340a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(tv_board(false)->'board'->'focus', 'null'::jsonb, 'a deleted point is not spotlighted');
set local request.jwt.claims = '{"sub":"0340a000-0000-0000-0000-000000000001","role":"authenticated"}';
select tv_board_control(p_point => 'c0000000-0000-4000-8000-0000000000a1');
select is((select board_point from tv_control(p_scene => 'clock')), null::uuid, 'another scene ends the spotlight');
select throws_ok($$ select tv_board_control(p_point => 'c0000000-0000-4000-8000-0000000000a1') $$,
                 'P0001', 'bad_point', 'no board on the wall — nothing to spotlight');

select * from finish();
rollback;
