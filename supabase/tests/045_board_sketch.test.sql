-- Пункт-рисунок (D-141): рисунок — только у строки доски, небольшой объект; стена видит пункт
-- с рисунком и без слов, ведущий его подсвечивает, копия доски переносит рисунок; чужая
-- компания рисунка не видит.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, киоск …0004. Чужая компания — внутри отката.
begin;
select plan(14);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0450c000-0000-0000-0000-000000000000', 'pgtap-045 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-045-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0450a000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000002', '0450a000-0000-0000-0000-000000000003',
                    '0450a000-0000-0000-0000-000000000004', '0450a000-0000-0000-0000-000000000005', '0450a000-0000-0000-0000-000000000006',
                    '0450a000-0000-0000-0000-000000000007', '0450a000-0000-0000-0000-000000000008', '0450a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0450a000-0000-0000-0000-000000000001', '0450c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0450a000-0000-0000-0000-000000000002', '0450c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0450a000-0000-0000-0000-000000000003', '0450c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0450a000-0000-0000-0000-000000000004', '0450c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0450a000-0000-0000-0000-000000000005', '0450c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0450a000-0000-0000-0000-000000000006', '0450c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0450a000-0000-0000-0000-000000000007', '0450c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0450a000-0000-0000-0000-000000000008', '0450c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0450a000-0000-0000-0000-000000000009', '0450c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0450d000-0000-0000-0000-000000000001', '0450c000-0000-0000-0000-000000000000', 'Продажи', '0450a000-0000-0000-0000-000000000002', null),
  ('0450d000-0000-0000-0000-000000000002', '0450c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0450a000-0000-0000-0000-000000000002'::uuid, '0450d000-0000-0000-0000-000000000001'::uuid),
               ('0450a000-0000-0000-0000-000000000007'::uuid, '0450d000-0000-0000-0000-000000000001'::uuid),
               ('0450a000-0000-0000-0000-000000000003'::uuid, '0450d000-0000-0000-0000-000000000002'::uuid),
               ('0450a000-0000-0000-0000-000000000008'::uuid, '0450d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0450b000-0000-0000-0000-000000000001', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0450b000-0000-0000-0000-000000000002', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0450b000-0000-0000-0000-000000000010', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0450b000-0000-0000-0000-000000000003', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0450b000-0000-0000-0000-000000000004', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0450b000-0000-0000-0000-000000000005', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0450b000-0000-0000-0000-000000000006', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0450b000-0000-0000-0000-000000000007', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0450b000-0000-0000-0000-000000000008', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0450b000-0000-0000-0000-000000000009', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0450c000-0000-0000-0000-000000000000', '0450b000-0000-0000-0000-000000000002', '0450a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0450c000-0000-0000-0000-000000000000', '0450b000-0000-0000-0000-000000000008', '0450a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0450e000-0000-0000-0000-000000000001', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', '0450c000-0000-0000-0000-000000000000/0450a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0450e000-0000-0000-0000-000000000001', '0450a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0450f000-0000-0000-0000-000000000001', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('04509000-0000-0000-0000-000000000001', '0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', 'parsed', '0450c000-0000-0000-0000-000000000000/0450a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


insert into companies (id, name) values ('99999999-9999-9999-9999-999999999999', 'Чужая компания 045');
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
values ('00000000-0000-0000-0000-000000000000', '99999999-0000-0000-0000-000000000045',
        'authenticated', 'authenticated', 'foreign045@demo.local', now(), now(), '', '', '', '', '', '', '', '');
insert into profiles (id, company_id, full_name, role) values
  ('99999999-0000-0000-0000-000000000045', '99999999-9999-9999-9999-999999999999', 'Чужой Директор', 'director');

set local role authenticated;
set local request.jwt.claims = '{"sub":"0450a000-0000-0000-0000-000000000001","role":"authenticated"}';

insert into mind_boards (id, company_id, user_id, title)
values ('e0000000-0000-4000-8000-000000000001', '0450c000-0000-0000-0000-000000000000',
        '0450a000-0000-0000-0000-000000000001', 'Схема склада 045');
insert into notes (id, company_id, user_id, text, board_id, position)
values ('e0000000-0000-4000-8000-0000000000a1', '0450c000-0000-0000-0000-000000000000',
        '0450a000-0000-0000-0000-000000000001', 'Аренда', 'e0000000-0000-4000-8000-000000000001', 1);

select lives_ok($$
  insert into notes (id, company_id, user_id, text, board_id, position, sketch)
  values ('e0000000-0000-4000-8000-0000000000b1', '0450c000-0000-0000-0000-000000000000',
          '0450a000-0000-0000-0000-000000000001', '', 'e0000000-0000-4000-8000-000000000001', 2,
          '{"v":1,"strokes":[{"c":"accent","w":1,"p":[10,20,300,400,800,450]}]}')
$$, 'a drawing is a point of the board, words or not');
select throws_ok($$
  insert into notes (company_id, user_id, text, sketch)
  values ('0450c000-0000-0000-0000-000000000000', '0450a000-0000-0000-0000-000000000001', 'Мысль',
          '{"v":1,"strokes":[]}')
$$, '23514', null, 'a loose thought carries no drawing');
select throws_ok($$
  update notes set sketch = '[1,2,3]' where id = 'e0000000-0000-4000-8000-0000000000a1'
$$, '23514', null, 'a drawing is an object');
select throws_ok($$
  update notes set sketch = '{"v":1,"strokes":[]}' where id = 'e0000000-0000-4000-8000-0000000000a1'
$$, '23514', null, 'a drawing has lines');
select throws_ok($$
  update notes set sketch = jsonb_build_object('v', 1, 'strokes', jsonb_build_array(jsonb_build_object(
           'c', 'text', 'w', 1, 'p', (select jsonb_agg(g) from generate_series(1, 40000) g))))
   where id = 'e0000000-0000-4000-8000-0000000000a1'
$$, '23514', null, 'and stays small');
select lives_ok($$
  update notes set sketch = '{"v":1,"strokes":[{"c":"warn","w":2,"p":[0,0,1600,900]}]}'
   where id = 'e0000000-0000-4000-8000-0000000000a1'
$$, 'a point with words gets a drawing too');
update notes set sketch = null where id = 'e0000000-0000-4000-8000-0000000000a1';

-- the wall: the drawing without words is a point; the presenter lights it
select tv_control(p_guest => false);
select tv_control(p_board => 'e0000000-0000-4000-8000-000000000001');
select lives_ok($$ select tv_board_control(p_point => 'e0000000-0000-4000-8000-0000000000b1') $$,
                'the presenter lights a drawing without words');

set local request.jwt.claims = '{"sub":"0450a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((tv_board(false)->'board'->>'total')::int, 2, 'the wall counts the drawing as a point');
select is(tv_board(false)->'board'->'items'->1->'sketch'->'strokes'->0->>'c', 'accent', 'and gets the drawing with it');
select is(tv_board(false)->'board'->>'focus', 'e0000000-0000-4000-8000-0000000000b1', 'lit on the wall');
select is(tv_board(false)->'board'->'items'->0->'sketch', 'null'::jsonb, 'a point without a drawing has none');

-- another company sees neither the point nor the drawing
set local request.jwt.claims = '{"sub":"99999999-0000-0000-0000-000000000045","role":"authenticated"}';
select is((select count(*) from notes where id = 'e0000000-0000-4000-8000-0000000000b1'), 0::bigint,
          'another company does not see the drawing');

-- the copy carries the open drawing over
set local request.jwt.claims = '{"sub":"0450a000-0000-0000-0000-000000000001","role":"authenticated"}';
select mind_board_copy('e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000002', 'Схема · копия', 'e0000000-0000-4000-8000-0000000000cc');
select is((select count(*) from notes where board_id = 'e0000000-0000-4000-8000-000000000002'), 2::bigint,
          'the copy takes the drawing point as well');
select is((select sketch->'strokes'->0->>'c' from notes where board_id = 'e0000000-0000-4000-8000-000000000002' and btrim(text) = ''),
          'accent', 'with its drawing');

select * from finish();
rollback;
