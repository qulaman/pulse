-- Стена v2 (D-96): часы со стрелками и заставка «календарь» через тот же tv_control,
-- карточка сотрудника с числами по стадиям, неделя мероприятий для киоска, гость с
-- таймером гаснет сам, а ручной переключатель таймер снимает.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, киоск …0004, Марат …0007.
begin;
select plan(22);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0221c000-0000-0000-0000-000000000000', 'pgtap-022 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-022-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0221a000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000002', '0221a000-0000-0000-0000-000000000003',
                    '0221a000-0000-0000-0000-000000000004', '0221a000-0000-0000-0000-000000000005', '0221a000-0000-0000-0000-000000000006',
                    '0221a000-0000-0000-0000-000000000007', '0221a000-0000-0000-0000-000000000008', '0221a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0221a000-0000-0000-0000-000000000001', '0221c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0221a000-0000-0000-0000-000000000002', '0221c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0221a000-0000-0000-0000-000000000003', '0221c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0221a000-0000-0000-0000-000000000004', '0221c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0221a000-0000-0000-0000-000000000005', '0221c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0221a000-0000-0000-0000-000000000006', '0221c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0221a000-0000-0000-0000-000000000007', '0221c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0221a000-0000-0000-0000-000000000008', '0221c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0221a000-0000-0000-0000-000000000009', '0221c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0221d000-0000-0000-0000-000000000001', '0221c000-0000-0000-0000-000000000000', 'Продажи', '0221a000-0000-0000-0000-000000000002', null),
  ('0221d000-0000-0000-0000-000000000002', '0221c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0221a000-0000-0000-0000-000000000002'::uuid, '0221d000-0000-0000-0000-000000000001'::uuid),
               ('0221a000-0000-0000-0000-000000000007'::uuid, '0221d000-0000-0000-0000-000000000001'::uuid),
               ('0221a000-0000-0000-0000-000000000003'::uuid, '0221d000-0000-0000-0000-000000000002'::uuid),
               ('0221a000-0000-0000-0000-000000000008'::uuid, '0221d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0221b000-0000-0000-0000-000000000001', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0221b000-0000-0000-0000-000000000002', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0221b000-0000-0000-0000-000000000010', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0221b000-0000-0000-0000-000000000003', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0221b000-0000-0000-0000-000000000004', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0221b000-0000-0000-0000-000000000005', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0221b000-0000-0000-0000-000000000006', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0221b000-0000-0000-0000-000000000007', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0221b000-0000-0000-0000-000000000008', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0221b000-0000-0000-0000-000000000009', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0221c000-0000-0000-0000-000000000000', '0221b000-0000-0000-0000-000000000002', '0221a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0221c000-0000-0000-0000-000000000000', '0221b000-0000-0000-0000-000000000008', '0221a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0221e000-0000-0000-0000-000000000001', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', '0221c000-0000-0000-0000-000000000000/0221a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0221e000-0000-0000-0000-000000000001', '0221a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0221f000-0000-0000-0000-000000000001', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('02219000-0000-0000-0000-000000000001', '0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001', 'parsed', '0221c000-0000-0000-0000-000000000000/0221a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


set local role authenticated;
set local request.jwt.claims = '{"sub":"0221a000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- 1. Вид часов и заставка «календарь» — тем же пультом
-- ---------------------------------------------------------------------------
select lives_ok($$ select tv_control(p_clock => 'analog') $$, 'the director switches the wall to hands');
select is((select clock_style from tv_state), 'analog', 'the row keeps the hands');
select lives_ok($$ select tv_control(p_scene => 'calendar') $$, 'the calendar is a scene of its own');
select is((select scene from tv_state), 'calendar', 'and the row says so');
select is((select clock_style from tv_state), 'analog', 'the scene did not reset the clock');
select throws_ok($$ select tv_control(p_clock => 'sundial') $$, 'P0001', 'bad_clock', 'an unknown clock is refused');
select throws_ok($$ select tv_control(p_scene => 'disco') $$, 'P0001', 'bad_scene', 'an unknown scene still is');

-- ---------------------------------------------------------------------------
-- 2. Гость с таймером гаснет сам; ручной переключатель таймер снимает
-- ---------------------------------------------------------------------------
set local role postgres;
update tv_state set guest = true, guest_until = now() - interval '1 minute';
set local role authenticated;
select ok(not (select tv_guest_on(s) from tv_state s), 'a guest mode past its hour is off');

set local role postgres;
update tv_state set guest_until = now() + interval '30 minutes';
set local role authenticated;
select ok((select tv_guest_on(s) from tv_state s), 'and on while its hour lasts');

select lives_ok($$ select tv_control(p_guest => true) $$, 'the hand switches guest mode on');
select is((select guest_until from tv_state), null::timestamptz, 'and the timer is gone: on until switched off');

select lives_ok($$ select tv_control(p_guest => false) $$, 'the hand switches it off');

-- ---------------------------------------------------------------------------
-- 3. Карточка сотрудника: числа по стадиям, сданное сегодня
-- ---------------------------------------------------------------------------
set local role postgres;
insert into tasks (company_id, author_id, assignee_id, title, status)
values ('0221c000-0000-0000-0000-000000000000', '0221a000-0000-0000-0000-000000000001',
        '0221a000-0000-0000-0000-000000000007', 'Стена v2: новая', 'sent');
set local role authenticated;

select lives_ok($$ select tv_control('employee', '0221a000-0000-0000-0000-000000000007'::uuid) $$,
                'Марат on the wall');

set local request.jwt.claims = '{"sub":"0221a000-0000-0000-0000-000000000004","role":"authenticated"}';
select ok((select (tv_focus()->'counts'->>'new')::int >= 1), 'the kiosk gets the count of new orders');
select ok((select tv_focus()->'counts' ? 'work'), 'and of the work in hand');
select ok((select tv_focus()->'counts' ? 'review'), 'and of the work on review');
select ok((select tv_focus()->'done_today' ? 'count'), 'what was done today is counted');
select ok((select jsonb_typeof(tv_focus()->'tasks') = 'array'), 'the tasks are still a list (v1 contract)');

-- ---------------------------------------------------------------------------
-- 4. Неделя мероприятий: киоск читает функцией, таблицу — нет
-- ---------------------------------------------------------------------------
select ok((select jsonb_typeof(tv_calendar(false, 7)->'events') = 'array'), 'the kiosk reads the week');
select is((select count(*) from events), 0::bigint, 'but never the events table itself (D-78 §4)');

set local request.jwt.claims = '{"sub":"0221a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok($$ select tv_calendar() $$, 'P0001', 'forbidden', 'an employee does not call the wall''s week');
select throws_ok($$ select tv_control(p_clock => 'digital') $$, 'P0001', 'forbidden',
                 'and cannot change the clock');

set local role postgres;
select * from finish();
rollback;
