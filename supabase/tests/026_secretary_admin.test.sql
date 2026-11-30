-- Секретарь ведёт настройки и команду рядом с директором (D-104): правит карточки,
-- роли и «работает в компании» всех, кроме директоров, директором никого не делает,
-- свою роль и активность не трогает; настройки и название компании меняет, сотрудник —
-- нет. Фикстуры — копия supabase/seed.sql ниже: директор …0001, Динара (менеджер) …0002,
-- Ерлан Б. …0005, Марат …0007, Айгуль …0008.
begin;
select plan(20);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0260c000-0000-0000-0000-000000000000', 'pgtap-026 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-026-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0260a000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000002', '0260a000-0000-0000-0000-000000000003',
                    '0260a000-0000-0000-0000-000000000004', '0260a000-0000-0000-0000-000000000005', '0260a000-0000-0000-0000-000000000006',
                    '0260a000-0000-0000-0000-000000000007', '0260a000-0000-0000-0000-000000000008', '0260a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0260a000-0000-0000-0000-000000000001', '0260c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0260a000-0000-0000-0000-000000000002', '0260c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0260a000-0000-0000-0000-000000000003', '0260c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0260a000-0000-0000-0000-000000000004', '0260c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0260a000-0000-0000-0000-000000000005', '0260c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0260a000-0000-0000-0000-000000000006', '0260c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0260a000-0000-0000-0000-000000000007', '0260c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0260a000-0000-0000-0000-000000000008', '0260c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0260a000-0000-0000-0000-000000000009', '0260c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0260d000-0000-0000-0000-000000000001', '0260c000-0000-0000-0000-000000000000', 'Продажи', '0260a000-0000-0000-0000-000000000002', null),
  ('0260d000-0000-0000-0000-000000000002', '0260c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0260a000-0000-0000-0000-000000000002'::uuid, '0260d000-0000-0000-0000-000000000001'::uuid),
               ('0260a000-0000-0000-0000-000000000007'::uuid, '0260d000-0000-0000-0000-000000000001'::uuid),
               ('0260a000-0000-0000-0000-000000000003'::uuid, '0260d000-0000-0000-0000-000000000002'::uuid),
               ('0260a000-0000-0000-0000-000000000008'::uuid, '0260d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0260b000-0000-0000-0000-000000000001', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0260b000-0000-0000-0000-000000000002', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0260b000-0000-0000-0000-000000000010', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0260b000-0000-0000-0000-000000000003', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0260b000-0000-0000-0000-000000000004', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0260b000-0000-0000-0000-000000000005', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0260b000-0000-0000-0000-000000000006', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0260b000-0000-0000-0000-000000000007', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0260b000-0000-0000-0000-000000000008', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0260b000-0000-0000-0000-000000000009', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0260c000-0000-0000-0000-000000000000', '0260b000-0000-0000-0000-000000000002', '0260a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0260c000-0000-0000-0000-000000000000', '0260b000-0000-0000-0000-000000000008', '0260a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0260e000-0000-0000-0000-000000000001', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', '0260c000-0000-0000-0000-000000000000/0260a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0260e000-0000-0000-0000-000000000001', '0260a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0260f000-0000-0000-0000-000000000001', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('02609000-0000-0000-0000-000000000001', '0260c000-0000-0000-0000-000000000000', '0260a000-0000-0000-0000-000000000001', 'parsed', '0260c000-0000-0000-0000-000000000000/0260a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- Айгуль — секретарь. Роль меняет директор (trg_profiles_guard), поэтому сначала его
-- claims, и только потом роль authenticated.
set local request.jwt.claims = '{"sub":"0260a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set role = 'secretary' where id = '0260a000-0000-0000-0000-000000000008';

set local role authenticated;
set local request.jwt.claims = '{"sub":"0260a000-0000-0000-0000-000000000008","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- 1. Чужая карточка: должность, роль, руководитель, увольнение
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ update profiles set "position" = 'Снабженец' where id = '0260a000-0000-0000-0000-000000000007' $$,
  'the secretary edits a colleague''s position'
);
select is(
  (select "position" from profiles where id = '0260a000-0000-0000-0000-000000000007'),
  'Снабженец',
  'and it is stored'
);
select lives_ok(
  $$ update profiles set role = 'shopkeeper' where id = '0260a000-0000-0000-0000-000000000007' $$,
  'she gives Марат another role («Руководитель» comes from «Структура» only, D-229)'
);
select is(
  (select role::text from profiles where id = '0260a000-0000-0000-0000-000000000007'),
  'shopkeeper',
  'and the role is stored'
);
select lives_ok(
  $$ update profiles set manager_id = '0260a000-0000-0000-0000-000000000001' where id = '0260a000-0000-0000-0000-000000000005' $$,
  'she sets Ерлан''s manager'
);
select lives_ok(
  $$ update profiles set is_active = false where id = '0260a000-0000-0000-0000-000000000005' $$,
  'she switches off a person who left'
);
select is(
  (select is_active from profiles where id = '0260a000-0000-0000-0000-000000000005'),
  false,
  'and the person is inactive'
);

-- ---------------------------------------------------------------------------
-- 2. Директора не трогает и никого директором не делает
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ update profiles set role = 'director' where id = '0260a000-0000-0000-0000-000000000007' $$,
  'P0001',
  'forbidden_field_update',
  'she cannot make anyone a director'
);
update profiles set "position" = 'Взломано' where id = '0260a000-0000-0000-0000-000000000001';
select is(
  (select "position" from profiles where id = '0260a000-0000-0000-0000-000000000001'),
  'Директор',
  'the director''s card is out of her reach'
);
update profiles set is_active = false where id = '0260a000-0000-0000-0000-000000000001';
select is(
  (select is_active from profiles where id = '0260a000-0000-0000-0000-000000000001'),
  true,
  'and so is switching the director off'
);

-- ---------------------------------------------------------------------------
-- 3. Своя карточка: имя и должность — да, роль и активность — нет
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ update profiles set "position" = 'Офис-менеджер' where id = '0260a000-0000-0000-0000-000000000008' $$,
  'she edits her own position'
);
select throws_ok(
  $$ update profiles set role = 'employee' where id = '0260a000-0000-0000-0000-000000000008' $$,
  'P0001',
  'forbidden_field_update',
  'she cannot change her own role'
);
select throws_ok(
  $$ update profiles set is_active = false where id = '0260a000-0000-0000-0000-000000000008' $$,
  'P0001',
  'forbidden_field_update',
  'nor switch herself off'
);

-- ---------------------------------------------------------------------------
-- 4. Настройки и название компании
-- ---------------------------------------------------------------------------
select lives_ok(
  $$ select update_company_settings('{"points_enabled": true}'::jsonb) $$,
  'the secretary saves a settings section'
);
select is(
  (select settings->>'points_enabled' from companies where id = '0260c000-0000-0000-0000-000000000000'),
  'true',
  'and the section is stored'
);
select lives_ok(
  $$ select update_company_profile('Компания Тест') $$,
  'she renames the company'
);
select is(
  (select name from companies where id = '0260c000-0000-0000-0000-000000000000'),
  'Компания Тест',
  'and the name is stored'
);

-- ---------------------------------------------------------------------------
-- 5. Негатив: сотрудник не правит ни чужие карточки, ни настройки
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0260a000-0000-0000-0000-000000000006","role":"authenticated"}';
update profiles set "position" = 'Взломано' where id = '0260a000-0000-0000-0000-000000000007';
select is(
  (select "position" from profiles where id = '0260a000-0000-0000-0000-000000000007'),
  'Снабженец',
  'an employee cannot touch a colleague''s card'
);
select throws_ok(
  $$ select update_company_settings('{"points_enabled": false}'::jsonb) $$,
  'P0001',
  'forbidden',
  'nor the settings'
);
select throws_ok(
  $$ select update_company_profile('Взломано') $$,
  'P0001',
  'forbidden',
  'nor the company name'
);

set local role postgres;
select * from finish();
rollback;
