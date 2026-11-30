-- Пульт ТВ (наряд 013A, D-76): состояние стены живёт строкой, командует только директор,
-- киоск читает и расписывается, сотрудник не видит и не командует.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, менеджер …0002, киоск …0004, Марат …0007.
begin;
select plan(33);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0190c000-0000-0000-0000-000000000000', 'pgtap-019 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-019-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0190a000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000002', '0190a000-0000-0000-0000-000000000003',
                    '0190a000-0000-0000-0000-000000000004', '0190a000-0000-0000-0000-000000000005', '0190a000-0000-0000-0000-000000000006',
                    '0190a000-0000-0000-0000-000000000007', '0190a000-0000-0000-0000-000000000008', '0190a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0190a000-0000-0000-0000-000000000001', '0190c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0190a000-0000-0000-0000-000000000002', '0190c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0190a000-0000-0000-0000-000000000003', '0190c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0190a000-0000-0000-0000-000000000004', '0190c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0190a000-0000-0000-0000-000000000005', '0190c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0190a000-0000-0000-0000-000000000006', '0190c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0190a000-0000-0000-0000-000000000007', '0190c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0190a000-0000-0000-0000-000000000008', '0190c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0190a000-0000-0000-0000-000000000009', '0190c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0190d000-0000-0000-0000-000000000001', '0190c000-0000-0000-0000-000000000000', 'Продажи', '0190a000-0000-0000-0000-000000000002', null),
  ('0190d000-0000-0000-0000-000000000002', '0190c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0190a000-0000-0000-0000-000000000002'::uuid, '0190d000-0000-0000-0000-000000000001'::uuid),
               ('0190a000-0000-0000-0000-000000000007'::uuid, '0190d000-0000-0000-0000-000000000001'::uuid),
               ('0190a000-0000-0000-0000-000000000003'::uuid, '0190d000-0000-0000-0000-000000000002'::uuid),
               ('0190a000-0000-0000-0000-000000000008'::uuid, '0190d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0190b000-0000-0000-0000-000000000001', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0190b000-0000-0000-0000-000000000002', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0190b000-0000-0000-0000-000000000010', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0190b000-0000-0000-0000-000000000003', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0190b000-0000-0000-0000-000000000004', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0190b000-0000-0000-0000-000000000005', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0190b000-0000-0000-0000-000000000006', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0190b000-0000-0000-0000-000000000007', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0190b000-0000-0000-0000-000000000008', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0190b000-0000-0000-0000-000000000009', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0190c000-0000-0000-0000-000000000000', '0190b000-0000-0000-0000-000000000002', '0190a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0190c000-0000-0000-0000-000000000000', '0190b000-0000-0000-0000-000000000008', '0190a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0190e000-0000-0000-0000-000000000001', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', '0190c000-0000-0000-0000-000000000000/0190a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0190e000-0000-0000-0000-000000000001', '0190a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0190f000-0000-0000-0000-000000000001', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('01909000-0000-0000-0000-000000000001', '0190c000-0000-0000-0000-000000000000', '0190a000-0000-0000-0000-000000000001', 'parsed', '0190c000-0000-0000-0000-000000000000/0190a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------

-- a row count of a write is kept in `changed`: a data-modifying WITH cannot sit inside an expression
create temp table changed (step text primary key, n bigint);
grant all on changed to public;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- 1. Директор ставит Марата на стену: фокус на 10 минут, версия 1
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ select tv_control('employee', '0190a000-0000-0000-0000-000000000007'::uuid) $$,
  'the director puts an employee on the wall'
);

select is((select mode from tv_state), 'employee', 'the row says employee');
select is((select employee_id from tv_state), '0190a000-0000-0000-0000-000000000007'::uuid,
          'and it points at Марат');
select ok(
  (select expires_at between now() + interval '9 minutes' and now() + interval '11 minutes' from tv_state),
  'the focus dies in ten minutes'
);
select is((select version from tv_state), 1, 'the first command is version 1');

-- ---------------------------------------------------------------------------
-- 2. Сцена и гость меняются, не трогая фокус
-- ---------------------------------------------------------------------------
create temp table before_scene as select expires_at from tv_state;

select lives_ok(
  $$ select tv_control(null, null, null, 'clock', true) $$,
  'scene and guest change on their own'
);
select is((select scene from tv_state), 'clock', 'the scene is the clock now');
select is((select guest from tv_state), true, 'the visitor mask is on');
select is((select mode from tv_state), 'employee', 'and the focus is untouched');
select is((select expires_at from tv_state), (select expires_at from before_scene),
          'the focus deadline did not move');
select is((select version from tv_state), 2, 'the second command is version 2');

-- ---------------------------------------------------------------------------
-- 3. Кто видит строку: киоск и директор — да, остальные — нет
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select count(*) from tv_state), 1::bigint, 'the kiosk sees the row');

set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000007","role":"authenticated"}';
select is((select count(*) from tv_state), 0::bigint, 'the employee sees nothing');

set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*) from tv_state), 0::bigint, 'the manager sees nothing either');

-- ---------------------------------------------------------------------------
-- 4. Негатив: командует только директор и только осмысленным
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok($$ select tv_control('ether') $$, 'P0001', 'forbidden',
                 'the employee cannot command the wall');

set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000004","role":"authenticated"}';
select throws_ok($$ select tv_control('ether') $$, 'P0001', 'forbidden',
                 'the kiosk cannot command itself');

set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  $$ select tv_control('employee', '10000000-0000-0000-0000-0000000000ff'::uuid) $$,
  'P0001', 'bad_employee', 'an unknown person is refused'
);
select throws_ok($$ select tv_control('ether', null, null, 'disco') $$,
                 'P0001', 'bad_scene', 'an unknown scene is refused');

-- ---------------------------------------------------------------------------
-- 5. tv_focus под гостем: имя без фамилии, ни одного заголовка
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(
  (select tv_focus()->>'mode'), 'employee', 'the kiosk gets the focus'
);
select ok(
  (select position(' ' in (tv_focus()->'employee'->>'name')) = 0),
  'the guest sees a first name only (D-33)'
);
select ok(
  (select bool_and(task->>'title' is null)
     from jsonb_array_elements(tv_focus()->'tasks') task),
  'and no task title at all'
);

-- ---------------------------------------------------------------------------
-- 6. Гость выключен — имя и заголовки вернулись
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok($$ select tv_control(null, null, null, null, false) $$, 'the visitor mask goes off');

set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000004","role":"authenticated"}';
select ok(
  (select position(' ' in (tv_focus()->'employee'->>'name')) > 0
      and (tv_focus()->'tasks'->0->>'title') is not null),
  'the surname and the titles are back'
);

-- ---------------------------------------------------------------------------
-- 7. Квитанция экрана: расписывается только киоск
-- ---------------------------------------------------------------------------
select lives_ok($$ select tv_heartbeat(3) $$, 'the kiosk signs for what it rendered');

set local role postgres;
select is((select applied_version from tv_state where company_id = '0190c000-0000-0000-0000-000000000000'), 3,
          'the applied version is stored');
select ok((select seen_at is not null from tv_state where company_id = '0190c000-0000-0000-0000-000000000000'),
          'and the wall has been seen');

set local role authenticated;
set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok($$ select tv_heartbeat(3) $$, 'P0001', 'forbidden',
                 'an employee does not sign for the wall');

set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok($$ select tv_heartbeat(3) $$, 'P0001', 'forbidden',
                 'and neither does the director on a laptop');

-- ---------------------------------------------------------------------------
-- 8. Возврат в эфир гасит цель и срок
-- ---------------------------------------------------------------------------
select lives_ok($$ select tv_control('ether') $$, 'the director gives the wall back to the ether');

set local role postgres;
select ok(
  (select employee_id is null and expires_at is null and version = 4 from tv_state
    where company_id = '0190c000-0000-0000-0000-000000000000'),
  'the focus is gone and the version moved on'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"0190a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select tv_focus()->>'mode'), 'ether', 'and the kiosk is back on the ether');

-- ---------------------------------------------------------------------------
-- 9. Писать в строку не может никто: политик insert/update/delete нет вовсе
-- ---------------------------------------------------------------------------
with touched as (update tv_state set guest = true returning 1)
insert into changed select 'update', count(*) from touched;
select is((select n from changed where step = 'update'), 0::bigint, 'the kiosk cannot write the row directly');
with gone as (delete from tv_state returning 1)
insert into changed select 'delete', count(*) from gone;
select is((select n from changed where step = 'delete'), 0::bigint, 'and cannot delete it');

set local role postgres;
select * from finish();
rollback;
