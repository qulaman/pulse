-- Task pairs (20261201100000_task_pairs.sql): the work stays where it is when it changes hands, an
-- accepted subtask sends its order up whoever accepted it, no refusal over open work, delete takes the
-- chain, «Очистить закрытые» is the director's lane, a removed group leaves its history above, a
-- person switched off sends nothing in the morning, the person changes in place only on a held task,
-- a head's task is typed by hand.
-- Company A: director DA; D1 «Продажи» (M1) with D2 «Опт» (M2), D4 «Розница» (M4), D5, D7 under it;
-- D3 «Склад» (M3, D8 under it) and D6 at the top; E1, E2, E6 in D1; E3, E4 in D2; E5, E8 in D3; E7, E9 in D4;
-- secretary SC. Company B: director DB, employee EB.
begin;
select plan(169);

insert into companies (id, name, settings) values
  ('07500000-0000-0000-0000-000000000a00', 'pgtap-075 Компания',
   '{"delivery_window": {"from": "00:00", "to": "24:00"}, "points_enabled": true}'),
  ('07500000-0000-0000-0000-000000000b00', 'pgtap-075 Чужая', '{"delivery_window": {"from": "00:00", "to": "24:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-075-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a3',
    '07500000-0000-0000-0000-0000000000a4', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000a6',
    '07500000-0000-0000-0000-0000000000a7', '07500000-0000-0000-0000-0000000000a8', '07500000-0000-0000-0000-0000000000a9',
    '07500000-0000-0000-0000-0000000000aa', '07500000-0000-0000-0000-0000000000ab', '07500000-0000-0000-0000-0000000000ac',
    '07500000-0000-0000-0000-0000000000ad', '07500000-0000-0000-0000-0000000000ae', '07500000-0000-0000-0000-0000000000af',
    '07500000-0000-0000-0000-0000000000b1', '07500000-0000-0000-0000-0000000000b2']::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-000000000a00', 'Директор pgtap-075', 'director', true, 'active', now() - interval '1 hour'),
  ('07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-000000000a00', 'Марат pgtap-075', 'manager', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000a3', '07500000-0000-0000-0000-000000000a00', 'Ерлан pgtap-075', 'manager', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000a4', '07500000-0000-0000-0000-000000000a00', 'Сауле pgtap-075', 'manager', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-000000000a00', 'Айгуль pgtap-075', 'employee', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000a6', '07500000-0000-0000-0000-000000000a00', 'Данияр pgtap-075', 'employee', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000a7', '07500000-0000-0000-0000-000000000a00', 'Стас pgtap-075', 'employee', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000a8', '07500000-0000-0000-0000-000000000a00', 'Нурлан pgtap-075', 'employee', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000a9', '07500000-0000-0000-0000-000000000a00', 'Жанна pgtap-075', 'employee', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000aa', '07500000-0000-0000-0000-000000000a00', 'Асель pgtap-075', 'employee', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000ab', '07500000-0000-0000-0000-000000000a00', 'Бекзат pgtap-075', 'manager', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000ac', '07500000-0000-0000-0000-000000000a00', 'Тимур pgtap-075', 'employee', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000ad', '07500000-0000-0000-0000-000000000a00', 'Гульнар pgtap-075', 'employee', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000ae', '07500000-0000-0000-0000-000000000a00', 'Секретарь pgtap-075', 'secretary', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000af', '07500000-0000-0000-0000-000000000a00', 'Карина pgtap-075', 'employee', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000b1', '07500000-0000-0000-0000-000000000b00', 'Директор B pgtap-075', 'director', true, 'active', now()),
  ('07500000-0000-0000-0000-0000000000b2', '07500000-0000-0000-0000-000000000b00', 'Сотрудник B pgtap-075', 'employee', true, 'active', now());

insert into departments (id, company_id, name, head_id, parent_id) values
  ('07500000-0000-0000-0000-0000000000d1', '07500000-0000-0000-0000-000000000a00', 'Продажи pgtap-075', '07500000-0000-0000-0000-0000000000a2', null),
  ('07500000-0000-0000-0000-0000000000d2', '07500000-0000-0000-0000-000000000a00', 'Опт pgtap-075', '07500000-0000-0000-0000-0000000000a3', '07500000-0000-0000-0000-0000000000d1'),
  ('07500000-0000-0000-0000-0000000000d3', '07500000-0000-0000-0000-000000000a00', 'Склад pgtap-075', '07500000-0000-0000-0000-0000000000a4', null),
  ('07500000-0000-0000-0000-0000000000d4', '07500000-0000-0000-0000-000000000a00', 'Розница pgtap-075', '07500000-0000-0000-0000-0000000000ab', '07500000-0000-0000-0000-0000000000d1'),
  ('07500000-0000-0000-0000-0000000000d5', '07500000-0000-0000-0000-000000000a00', 'Архив pgtap-075', null, '07500000-0000-0000-0000-0000000000d1'),
  ('07500000-0000-0000-0000-0000000000d6', '07500000-0000-0000-0000-000000000a00', 'Филиал pgtap-075', null, null),
  ('07500000-0000-0000-0000-0000000000d7', '07500000-0000-0000-0000-000000000a00', 'Группа pgtap-075', null, '07500000-0000-0000-0000-0000000000d1'),
  ('07500000-0000-0000-0000-0000000000d8', '07500000-0000-0000-0000-000000000a00', 'Цех pgtap-075', null, '07500000-0000-0000-0000-0000000000d3'),
  ('07500000-0000-0000-0000-0000000000db', '07500000-0000-0000-0000-000000000b00', 'Отдел B pgtap-075', null, null);

update profiles p set department_id = x.dep
  from (values ('07500000-0000-0000-0000-0000000000a2'::uuid, '07500000-0000-0000-0000-0000000000d1'::uuid),
               ('07500000-0000-0000-0000-0000000000a5'::uuid, '07500000-0000-0000-0000-0000000000d1'::uuid),
               ('07500000-0000-0000-0000-0000000000a6'::uuid, '07500000-0000-0000-0000-0000000000d1'::uuid),
               ('07500000-0000-0000-0000-0000000000aa'::uuid, '07500000-0000-0000-0000-0000000000d1'::uuid),
               ('07500000-0000-0000-0000-0000000000a3'::uuid, '07500000-0000-0000-0000-0000000000d2'::uuid),
               ('07500000-0000-0000-0000-0000000000a7'::uuid, '07500000-0000-0000-0000-0000000000d2'::uuid),
               ('07500000-0000-0000-0000-0000000000a8'::uuid, '07500000-0000-0000-0000-0000000000d2'::uuid),
               ('07500000-0000-0000-0000-0000000000a4'::uuid, '07500000-0000-0000-0000-0000000000d3'::uuid),
               ('07500000-0000-0000-0000-0000000000a9'::uuid, '07500000-0000-0000-0000-0000000000d3'::uuid),
               ('07500000-0000-0000-0000-0000000000ad'::uuid, '07500000-0000-0000-0000-0000000000d3'::uuid),
               ('07500000-0000-0000-0000-0000000000ab'::uuid, '07500000-0000-0000-0000-0000000000d4'::uuid),
               ('07500000-0000-0000-0000-0000000000ac'::uuid, '07500000-0000-0000-0000-0000000000d4'::uuid),
               ('07500000-0000-0000-0000-0000000000af'::uuid, '07500000-0000-0000-0000-0000000000d4'::uuid)) x(id, dep)
 where p.id = x.id;

-- the tasks, written as the service (the stamp keeps what is written)
insert into tasks (id, company_id, author_id, assignee_id, department_id, delegated_from, title, status, deadline,
                   source, source_audio_path, source_transcript, group_id, scheduled_send_at, accepted_at, completed_at, closed_at) values
  -- R1
  ('07500000-0000-0000-0000-000000000101', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', null, null,
   'P1 pgtap-075', 'sent', now() + interval '5 day', 'voice', '07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a1/p1.webm', 'слова директора', null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000102', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000d1', null,
   'Отдела 102 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000103', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000d1', null,
   'Отдела 103 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000104', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a6', '07500000-0000-0000-0000-0000000000d1', null,
   'Отдела 104 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000105', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a3', '07500000-0000-0000-0000-0000000000a7', '07500000-0000-0000-0000-0000000000d2', null,
   'Группы 105 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000106', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a3', '07500000-0000-0000-0000-0000000000a7', '07500000-0000-0000-0000-0000000000d2', null,
   'Группы 106 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000107', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a3', null, null,
   'P7 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  -- R2
  ('07500000-0000-0000-0000-000000000108', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', null, null,
   'P8 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000109', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a4', null, null,
   'P9 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000110', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a3', null, null,
   'P10 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000111', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a3', null, null,
   'P11 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000141', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', null, null,
   'P14 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  -- R3
  ('07500000-0000-0000-0000-000000000112', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', null, null,
   'P12 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000133', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', null, null,
   'P33 pgtap-075', 'accepted', now() + interval '5 day', null, null, null, null, null, now() - interval '1 hour', null, null),
  ('07500000-0000-0000-0000-000000000134', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000d1', '07500000-0000-0000-0000-000000000133',
   'P33 pgtap-075', 'scheduled', now() + interval '5 day', null, null, null, null, now() + interval '10 hour', null, null, null),
  -- R4
  ('07500000-0000-0000-0000-000000000113', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', null, null,
   'P13 pgtap-075', 'sent', now() + interval '5 day', null, null, null, null, null, null, null, null),
  -- R5
  ('07500000-0000-0000-0000-000000000114', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a9', null, null,
   'Закрыта директора pgtap-075', 'done', null, null, null, null, null, null, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour'),
  ('07500000-0000-0000-0000-000000000115', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a9', null, null,
   'Отозвана директора pgtap-075', 'revoked', null, null, null, null, null, null, null, null, now() - interval '1 hour'),
  ('07500000-0000-0000-0000-000000000116', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000d1', null,
   'Закрыта отдела pgtap-075', 'done', null, null, null, null, null, null, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour'),
  ('07500000-0000-0000-0000-000000000117', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000d1', null,
   'Отказ в отделе pgtap-075', 'declined', null, null, null, null, null, null, null, null, now() - interval '1 hour'),
  ('07500000-0000-0000-0000-000000000118', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', null, null,
   'P18 pgtap-075', 'done', null, null, null, null, null, null, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour'),
  ('07500000-0000-0000-0000-000000000119', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000d1', '07500000-0000-0000-0000-000000000118',
   'P18 pgtap-075', 'done', null, null, null, null, null, null, now() - interval '3 hour', now() - interval '2 hour', now() - interval '2 hour'),
  -- R6
  ('07500000-0000-0000-0000-000000000120', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a6', '07500000-0000-0000-0000-0000000000d5', null,
   'История D5 pgtap-075', 'done', null, null, null, null, null, null, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour'),
  ('07500000-0000-0000-0000-000000000121', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a6', '07500000-0000-0000-0000-0000000000d6', null,
   'История D6 pgtap-075', 'revoked', null, null, null, null, null, null, null, null, now() - interval '1 hour'),
  ('07500000-0000-0000-0000-000000000122', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a6', '07500000-0000-0000-0000-0000000000d7', null,
   'История D7 pgtap-075', 'done', null, null, null, null, null, null, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour'),
  ('07500000-0000-0000-0000-000000000160', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a4', '07500000-0000-0000-0000-0000000000a9', '07500000-0000-0000-0000-0000000000d8', null,
   'История D8 pgtap-075', 'revoked', null, null, null, null, null, null, null, null, now() - interval '1 hour'),
  -- R18
  ('07500000-0000-0000-0000-000000000123', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000d1', null,
   'Сдала pgtap-075', 'pending_review', now() + interval '1 day', null, null, null, null, null, now() - interval '2 hour', now() - interval '1 minute', null),
  ('07500000-0000-0000-0000-000000000124', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000d1', null,
   'Принята pgtap-075', 'done', now() + interval '1 day', null, null, null, null, null, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour'),
  ('07500000-0000-0000-0000-000000000125', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a5', null, null,
   'Утром от директора pgtap-075', 'scheduled', null, null, null, null, null, now() + interval '10 hour', null, null, null),
  ('07500000-0000-0000-0000-000000000131', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000d1', null,
   'Утром от Марата pgtap-075', 'scheduled', null, null, null, null, null, now() + interval '10 hour', null, null, null),
  -- R19
  ('07500000-0000-0000-0000-000000000127', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a9', null, null,
   'Голосом Жанне pgtap-075', 'sent', null, 'voice', '07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a1/x27.webm', 'Жанне', '07500000-0000-0000-0000-0000000005a0', null, null, null, null),
  ('07500000-0000-0000-0000-000000000128', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', null, null,
   'P28 pgtap-075', 'sent', null, 'voice', '07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a1/p28.webm', 'слова P28', null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000129', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', null, null,
   'P29 pgtap-075', 'sent', null, 'voice', '07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a1/p29.webm', 'слова P29', null, null, null, null, null),
  -- company B
  ('07500000-0000-0000-0000-0000000001b1', '07500000-0000-0000-0000-000000000b00', '07500000-0000-0000-0000-0000000000b1', '07500000-0000-0000-0000-0000000000b2', null, null,
   'B открыта pgtap-075', 'sent', null, null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-0000000001b2', '07500000-0000-0000-0000-000000000b00', '07500000-0000-0000-0000-0000000000b1', '07500000-0000-0000-0000-0000000000b2', null, null,
   'B закрыта pgtap-075', 'done', null, null, null, null, null, null, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour'),
  ('07500000-0000-0000-0000-0000000001b3', '07500000-0000-0000-0000-000000000b00', '07500000-0000-0000-0000-0000000000b1', '07500000-0000-0000-0000-0000000000b2', null, null,
   'B утром pgtap-075', 'scheduled', null, null, null, null, null, now() + interval '10 hour', null, null, null),
  -- R7
  ('07500000-0000-0000-0000-000000000152', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000ab', '07500000-0000-0000-0000-0000000000ac', '07500000-0000-0000-0000-0000000000d4', null,
   'Розницы 152 pgtap-075', 'sent', null, null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000153', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000ab', null, null,
   'P53 pgtap-075', 'sent', null, null, null, null, null, null, null, null, null),
  -- SEC2: an order in M1's hands again, its first subtask accepted long ago, the second one live
  ('07500000-0000-0000-0000-000000000170', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', null, null,
   'P70 pgtap-075', 'accepted', now() + interval '2 day', null, null, null, null, null, now() - interval '3 hour', null, null),
  ('07500000-0000-0000-0000-000000000171', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000d1', '07500000-0000-0000-0000-000000000170',
   'P70 pgtap-075', 'done', now() + interval '2 day', null, null, null, null, null, now() - interval '170 minute', now() - interval '160 minute', now() - interval '150 minute'),
  ('07500000-0000-0000-0000-000000000172', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000d1', '07500000-0000-0000-0000-000000000170',
   'P70 pgtap-075', 'sent', now() + interval '2 day', null, null, null, null, null, null, null, null),
  ('07500000-0000-0000-0000-000000000173', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a6', null, null,
   'Личная 173 pgtap-075', 'sent', null, null, null, null, null, null, null, null, null),
  -- an order its holder handed in himself while its subtask was in work
  ('07500000-0000-0000-0000-000000000174', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a2', null, null,
   'P74 pgtap-075', 'pending_review', null, null, null, null, null, null, now() - interval '3 hour', now() - interval '1 hour', null),
  ('07500000-0000-0000-0000-000000000175', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a6', '07500000-0000-0000-0000-0000000000d1', '07500000-0000-0000-0000-000000000174',
   'P74 pgtap-075', 'pending_review', null, null, null, null, null, null, now() - interval '2 hour', now() - interval '30 minute', null);

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-000000000171', '07500000-0000-0000-0000-0000000000a5',
   'text', 'настоящий отчёт pgtap-075', '{"report": true}');

create temp table r075 (k text primary key, r jsonb);
grant all on r075 to public;

-- ===========================================================================
-- R1. Handing over keeps the work where it is (task_handover)
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'd101', delegate_task('07500000-0000-0000-0000-000000000101', '07500000-0000-0000-0000-0000000000a5', null, gen_random_uuid()) $$,
                'R1: M1 delegates the director''s P1 to E1');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'ra1', reassign_task((select (r->>'child_task_id')::uuid from r075 where k = 'd101'),
                                                                 '07500000-0000-0000-0000-0000000000a6', '07500000-0000-0000-0000-0000000c0001') $$,
                'R1: the director gives the subtask to E2');
reset role;
select is((select array[coalesce(t.delegated_from::text, '-'), t.author_id::text, coalesce(t.department_id::text, '-'), t.assignee_id::text]
             from tasks t where t.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra1')),
          array['07500000-0000-0000-0000-000000000101', '07500000-0000-0000-0000-0000000000a2',
                '07500000-0000-0000-0000-0000000000d1', '07500000-0000-0000-0000-0000000000a6'],
          'R1 (B-1, A-1): the copy stays P1''s subtask, with its author and department');
select is((select p.status::text || ' / ' || (select count(*) from tasks c where c.delegated_from = p.id and c.status not in ('done', 'revoked'))::text
             from tasks p where p.id = '07500000-0000-0000-0000-000000000101'),
          'accepted / 1', 'R1: P1 is still in work with one open subtask');
select is((select array[t.source_audio_path, t.parent_task_id::text] from tasks t where t.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra1')),
          array['07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a1/p1.webm',
                (select r->>'child_task_id' from r075 where k = 'd101')],
          'principle 5: the copy carries the director''s recording, linked to the subtask it replaced');
set local role authenticated;
select is((select (x.r->>'duplicate')::boolean and x.r->>'new_task_id' = (select r->>'new_task_id' from r075 where k = 'ra1')
             from (select reassign_task((select (r->>'child_task_id')::uuid from r075 where k = 'd101'),
                                        '07500000-0000-0000-0000-0000000000a6', '07500000-0000-0000-0000-0000000c0001') as r) x),
          true, 'R1: the same key again answers the same copy, nothing new');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ select reassign_task((select (r->>'child_task_id')::uuid from r075 where k = 'd101'),
                                         '07500000-0000-0000-0000-0000000000a6', '07500000-0000-0000-0000-0000000c0001') $$,
                 'P0001', 'forbidden', 'R1: another person''s key is refused');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'ra2', reassign_task((select (r->>'new_task_id')::uuid from r075 where k = 'ra1'), '07500000-0000-0000-0000-0000000000a9') $$,
                'R1: the director gives it on to E5 of another department');
reset role;
select is((select array[coalesce(t.delegated_from::text, '-'), t.author_id::text, coalesce(t.department_id::text, '-'), t.assignee_id::text]
             from tasks t where t.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra2')),
          array['07500000-0000-0000-0000-000000000101', '07500000-0000-0000-0000-0000000000a2',
                '07500000-0000-0000-0000-0000000000d1', '07500000-0000-0000-0000-0000000000a9'],
          'R1: a subtask stays its order''s, whoever gets it');
set local role authenticated;
select lives_ok($$ insert into r075 select 'ed1', edit_task(task_id => (select (r->>'new_task_id')::uuid from r075 where k = 'ra2'),
                                                             new_title => 'P1 другими словами pgtap-075',
                                                             new_assignee_id => '07500000-0000-0000-0000-0000000000a5') $$,
                'R1: «Изменить задачу» with another person');
reset role;
select is((select array[coalesce(t.delegated_from::text, '-'), t.author_id::text, coalesce(t.department_id::text, '-'), t.assignee_id::text, t.title]
             from tasks t where t.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ed1')),
          array['07500000-0000-0000-0000-000000000101', '07500000-0000-0000-0000-0000000000a2',
                '07500000-0000-0000-0000-0000000000d1', '07500000-0000-0000-0000-0000000000a5', 'P1 другими словами pgtap-075'],
          'R1: edit_task''s copy is the same subtask too');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select ok((select can_run_task(t) from tasks t where t.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ed1')),
          'R1: M1 still runs the work he passed down');

-- a department's task, handed over by the director or a head above
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'ra3', reassign_task('07500000-0000-0000-0000-000000000102', '07500000-0000-0000-0000-0000000000a6') $$,
                'R1: the director passes a D1 task E1 -> E2');
select lives_ok($$ insert into r075 select 'ra4', reassign_task('07500000-0000-0000-0000-000000000103', '07500000-0000-0000-0000-0000000000a9') $$,
                'R1: the director passes a D1 task to E5 of D3');
select lives_ok($$ insert into r075 select 'ra5', reassign_task('07500000-0000-0000-0000-000000000104', '07500000-0000-0000-0000-0000000000a7') $$,
                'R1: the director passes a D1 task to E3 of D2, inside D1''s tree');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'ra6', reassign_task('07500000-0000-0000-0000-000000000105', '07500000-0000-0000-0000-0000000000a8') $$,
                'R1: M1 passes a D2 task E3 -> E4, inside D2');
select lives_ok($$ insert into r075 select 'ra7', reassign_task('07500000-0000-0000-0000-000000000106', '07500000-0000-0000-0000-0000000000a5') $$,
                'R1: M1 passes a D2 task to E1 of D1');
reset role;
select is((select string_agg(x.k || ':' || coalesce(t.department_id::text, '-') || ':' || t.author_id::text, ' ' order by x.k)
             from r075 x join tasks t on t.id = (x.r->>'new_task_id')::uuid where x.k in ('ra3', 'ra4', 'ra5', 'ra6', 'ra7')),
          'ra3:07500000-0000-0000-0000-0000000000d1:07500000-0000-0000-0000-0000000000a2 '
          || 'ra4:-:07500000-0000-0000-0000-0000000000a1 '
          || 'ra5:07500000-0000-0000-0000-0000000000d1:07500000-0000-0000-0000-0000000000a2 '
          || 'ra6:07500000-0000-0000-0000-0000000000d2:07500000-0000-0000-0000-0000000000a3 '
          || 'ra7:07500000-0000-0000-0000-0000000000d1:07500000-0000-0000-0000-0000000000a2',
          'R1 (B-2, B-9): in the department''s tree the copy stays the department''s with its author; outside — the caller''s lane');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select ok((select can_run_task(t) from tasks t where t.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra3')),
          'R1: M1 runs the copy the director made in his department');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select ok((select can_run_task(t) from tasks t where t.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra6')),
          'R1 (B-9): M2 runs the copy of his group''s task the head above passed inside it');

-- a subtask down the chain, handed over by the head above
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'd107', delegate_task('07500000-0000-0000-0000-000000000107', '07500000-0000-0000-0000-0000000000a7') $$,
                'R1: M2 delegates the director''s P7 to E3');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'ra8', reassign_task((select (r->>'child_task_id')::uuid from r075 where k = 'd107'), '07500000-0000-0000-0000-0000000000a8') $$,
                'R1: M1, the head above, gives the subtask to E4');
reset role;
select is((select array[coalesce(t.delegated_from::text, '-'), t.author_id::text, coalesce(t.department_id::text, '-')]
             from tasks t where t.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra8')),
          array['07500000-0000-0000-0000-000000000107', '07500000-0000-0000-0000-0000000000a3', '07500000-0000-0000-0000-0000000000d2'],
          'R1: the copy stays M2''s subtask of P7 in D2');

-- refusals: another department, another company, and the fields nobody forges
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_ok($$ select reassign_task((select (r->>'new_task_id')::uuid from r075 where k = 'ra3'), '07500000-0000-0000-0000-0000000000a9') $$,
                 'P0001', 'forbidden', 'R1: the head of another department hands nothing of D1');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$ select reassign_task((select (r->>'new_task_id')::uuid from r075 where k = 'ra3'), '07500000-0000-0000-0000-0000000000b2') $$,
                 'P0001', 'task_not_found', 'R1: another company''s director does not find the task');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, department_id, delegated_from)
                    values ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a5', '07500000-0000-0000-0000-0000000000a6',
                            'Подделка pgtap-075', 'sent', '07500000-0000-0000-0000-0000000000d1', '07500000-0000-0000-0000-000000000101') $$,
                 'P0001', 'forbidden', 'R1: an employee hangs no task under an order, names no department');
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status)
                    values ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a6',
                            'Подделка автора pgtap-075', 'sent') $$,
                 '42501', null, 'R1: nor one in his head''s name');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, delegated_from)
                    values ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5',
                            'Чужой родитель pgtap-075', 'sent', '07500000-0000-0000-0000-000000000107') $$,
                 'P0001', 'forbidden', 'R1: a head hangs no task under an order he does not hold');
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status)
                    values ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1', '07500000-0000-0000-0000-0000000000a5',
                            'От директора pgtap-075', 'sent') $$,
                 '42501', null, 'R1: nor writes a task in the director''s name');
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status, department_id)
                   values ('07500000-0000-0000-0000-000000000132', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2',
                           '07500000-0000-0000-0000-0000000000a5', 'Чужой отдел pgtap-075', 'sent', '07500000-0000-0000-0000-0000000000d3') $$,
                'R1: a head''s own task, naming another department');
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, passed_by)
                    values ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5',
                            'Передал сам pgtap-075', 'sent', '07500000-0000-0000-0000-0000000000a2') $$,
                 'P0001', 'forbidden', 'R1: a copy''s «передал» is written by pass_task only');
reset role;
select is((select department_id from tasks where id = '07500000-0000-0000-0000-000000000132'), '07500000-0000-0000-0000-0000000000d1'::uuid,
          'R1: the stamp puts it in his own department');

-- the order handed over with its subtask alive: the subtask is recalled, as before
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'ra9', reassign_task('07500000-0000-0000-0000-000000000101', '07500000-0000-0000-0000-0000000000aa') $$,
                'R1: the director passes P1 itself to E6');
reset role;
select is((select array[coalesce(n.department_id::text, '-'), n.author_id::text, s.status::text]
             from tasks n, tasks s
            where n.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra9')
              and s.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ed1')),
          array['-', '07500000-0000-0000-0000-0000000000a1', 'revoked'],
          'R1: the order''s copy is the director''s lane; its live subtask was recalled by the cascade');

-- ===========================================================================
-- R18. The person changes in place only on a held task
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ update tasks set assignee_id = '07500000-0000-0000-0000-0000000000a6' where id = '07500000-0000-0000-0000-000000000123' $$,
                 'P0001', 'forbidden_field_update', 'R18 (SEC-3): handed-in work does not change hands in place');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ update tasks set assignee_id = '07500000-0000-0000-0000-0000000000a6' where id = '07500000-0000-0000-0000-000000000124' $$,
                 'P0001', 'forbidden_field_update', 'R18 (SEC-3): nor accepted work, by the director either');
select throws_ok($$ update tasks set assignee_id = '07500000-0000-0000-0000-0000000000a5' where id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra3') $$,
                 'P0001', 'forbidden_field_update', 'R18: nor a task sent: it goes as a copy');
select lives_ok($$ insert into r075 select 'ed2', edit_task(task_id => '07500000-0000-0000-0000-000000000125', new_title => 'Утром от директора pgtap-075',
                                                             new_assignee_id => '07500000-0000-0000-0000-0000000000a6') $$,
                'R18: the director''s held task goes to another person in place (edit_task)');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select edit_task(task_id => '07500000-0000-0000-0000-000000000131', new_title => 'Утром от Марата pgtap-075',
                                    new_assignee_id => '07500000-0000-0000-0000-0000000000a6') $$,
                'R18: and a head''s held task, to his person');
select throws_ok($$ update tasks set assignee_id = '07500000-0000-0000-0000-0000000000a9' where id = '07500000-0000-0000-0000-000000000131' $$,
                 'P0001', 'not_your_person', 'R18: a held task still goes to his own people only');
reset role;
select is((select string_agg(t.id::text || ':' || t.status::text || ':' || t.assignee_id::text, ' ' order by t.id) from tasks t
            where t.id in ('07500000-0000-0000-0000-000000000125', '07500000-0000-0000-0000-000000000131')),
          '07500000-0000-0000-0000-000000000125:scheduled:07500000-0000-0000-0000-0000000000a6 '
          || '07500000-0000-0000-0000-000000000131:scheduled:07500000-0000-0000-0000-0000000000a6',
          'R18: the same held rows, the new person');
select is((select (r->>'moved')::boolean from r075 where k = 'ed2'), true, 'R18: edit_task answers «moved» as before');

-- ===========================================================================
-- R3. No «Не могу» over work being done below
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'd112', delegate_task('07500000-0000-0000-0000-000000000112', '07500000-0000-0000-0000-0000000000a6') $$,
                'R3: M1 delegates P12 to E2');
select throws_ok($$ select transition_task('07500000-0000-0000-0000-000000000112', 'declined', '{"reason": "не успеваю"}'::jsonb,
                                           '07500000-0000-0000-0000-0000000c0012') $$,
                 'P0001', 'subtask_open', 'R3 (B-10): «Не могу» on an order whose subtask is open is refused');
select throws_ok($$ update tasks set status = 'declined' where id = '07500000-0000-0000-0000-000000000112' $$,
                 'P0001', 'subtask_open', 'R3: by a direct update too');
select throws_ok($$ select transition_task('07500000-0000-0000-0000-000000000133', 'declined', '{"reason": "не успеваю"}'::jsonb) $$,
                 'P0001', 'subtask_open', 'R3: a subtask held for the morning is open work too');
select lives_ok($$ select revoke_task((select (r->>'child_task_id')::uuid from r075 where k = 'd112')) $$,
                'R3: M1 recalls the subtask');
select lives_ok($$ insert into r075 select 'x112', transition_task('07500000-0000-0000-0000-000000000112', 'declined', '{"reason": "не успеваю"}'::jsonb,
                                                                   '07500000-0000-0000-0000-0000000c0012') $$,
                'R3: then refuses, with the same key — the refused call kept nothing');
reset role;
select is((select (x.r->>'duplicate') || ' / ' || t.status::text from r075 x, tasks t
            where x.k = 'x112' and t.id = '07500000-0000-0000-0000-000000000112'),
          'false / declined', 'R3: the refusal went through once');

-- ===========================================================================
-- R4. Deleting takes the chain
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'd113', delegate_task('07500000-0000-0000-0000-000000000113', '07500000-0000-0000-0000-0000000000a3') $$,
                'R4: M1 delegates P13 to M2');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'd113b', delegate_task((select (r->>'child_task_id')::uuid from r075 where k = 'd113'), '07500000-0000-0000-0000-0000000000a7') $$,
                'R4: M2 delegates it on to E3');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd113b'), 'accepted') $$,
                'R4: E3 takes it at once');
reset role;
select is((select count(*)::int from point_transactions where task_id = (select (r->>'child_task_id')::uuid from r075 where k = 'd113b')),
          1, 'R4: E3''s «быстро принял» is written');
select is((select count(*)::int from notification_deliveries
            where task_id = (select (r->>'child_task_id')::uuid from r075 where k = 'd113b')) > 0
          and (select count(*)::int from task_messages
                where task_id = (select (r->>'child_task_id')::uuid from r075 where k = 'd113')) > 0,
          true, 'R4: the chain has its lines and receipts');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ select delete_task('07500000-0000-0000-0000-000000000113') $$, 'P0001', 'forbidden', 'R4: a head deletes nothing');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$ select delete_task('07500000-0000-0000-0000-000000000113') $$, 'P0001', 'task_not_found', 'R4: another company''s director finds nothing');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'del13', delete_task('07500000-0000-0000-0000-000000000113') $$, 'R4: the director deletes P13');
reset role;
select is((select (r->>'deleted')::int from r075 where k = 'del13'), 3, 'R4: the answer counts the order and its two subtasks');
select is((select count(*)::int from tasks where id in ('07500000-0000-0000-0000-000000000113',
                                                         (select (r->>'child_task_id')::uuid from r075 where k = 'd113'),
                                                         (select (r->>'child_task_id')::uuid from r075 where k = 'd113b'))),
          0, 'R4 (B-7): the whole chain is gone — no subtask lives on without its order');
select is((select count(*)::int from point_transactions
            where user_id = '07500000-0000-0000-0000-0000000000a7' and rule_code = 'quick_accept' and task_id is null
              and reason like '%P13 pgtap-075%'),
          1, 'R4: the award stays (principle 4), its link cut');
select is((select count(*)::int from notification_deliveries
            where task_id in ((select (r->>'child_task_id')::uuid from r075 where k = 'd113'),
                              (select (r->>'child_task_id')::uuid from r075 where k = 'd113b')))
          + (select count(*)::int from task_messages
              where task_id in ((select (r->>'child_task_id')::uuid from r075 where k = 'd113'),
                                (select (r->>'child_task_id')::uuid from r075 where k = 'd113b'))),
          0, 'R4: their lines and receipts went with them');
select is((select count(*)::int from tasks where id = '07500000-0000-0000-0000-0000000001b1'), 1, 'R4: company B''s task is untouched');

-- ===========================================================================
-- R5. «Очистить закрытые» — the director's lane only
-- ===========================================================================
insert into r075 select 'n5', jsonb_build_object('n', (select count(*) from tasks t
                                                        where t.company_id = '07500000-0000-0000-0000-000000000a00' and t.department_id is null
                                                          and t.status in ('done', 'declined', 'revoked')));
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ select purge_closed_tasks() $$, 'P0001', 'forbidden', 'R5: a head purges nothing');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'p5', purge_closed_tasks() $$, 'R5: the director clears his closed tasks');
reset role;
select is((select (p.r->>'deleted')::int = (n.r->>'n')::int and (n.r->>'n')::int >= 3 from r075 p, r075 n where p.k = 'p5' and n.k = 'n5'),
          true, 'R5 (B-3): the answer is the count of the director''s closed tasks, the number his window names');
select is((select count(*)::int from tasks t
            where t.company_id = '07500000-0000-0000-0000-000000000a00' and t.department_id is null
              and t.status in ('done', 'declined', 'revoked')),
          0, 'R5: none of the director''s closed tasks is left');
select is((select count(*)::int from tasks where id in ('07500000-0000-0000-0000-000000000116', '07500000-0000-0000-0000-000000000117',
                                                         '07500000-0000-0000-0000-000000000103', '07500000-0000-0000-0000-000000000105')),
          4, 'R5: the departments'' closed, revoked and refused tasks stay');
select is((select array[coalesce(t.delegated_from::text, '-'), t.department_id::text, t.status::text] from tasks t where t.id = '07500000-0000-0000-0000-000000000119'),
          array['-', '07500000-0000-0000-0000-0000000000d1', 'done'],
          'R5: a closed subtask of a cleared order stays its department''s history');
select is((select count(*)::int from tasks where id = '07500000-0000-0000-0000-0000000001b2'), 1, 'R5: company B''s closed task is untouched');
select is((select parent_task_id from tasks where id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra9')), null::uuid,
          'R5: a copy of a cleared task lives on without the link');

-- ===========================================================================
-- R6. A removed group leaves its history to the department above
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select delete_department('07500000-0000-0000-0000-0000000000d5') $$, 'R6: the director removes D5 under D1');
select lives_ok($$ select delete_department('07500000-0000-0000-0000-0000000000d6') $$, 'R6: and D6 at the top');
select throws_ok($$ update tasks set department_id = '07500000-0000-0000-0000-0000000000d1' where id = '07500000-0000-0000-0000-000000000105' $$,
                 'P0001', 'forbidden_field_update', 'R6: a closed task is not moved up by hand, by the director either');
select throws_ok($$ select delete_department('07500000-0000-0000-0000-0000000000d2') $$, 'P0001', 'has_open_tasks', 'R6: a department with open work stays');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select delete_department('07500000-0000-0000-0000-0000000000d7') $$, 'R6: M1 removes his group D7');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000ae","role":"authenticated"}';
select lives_ok($$ select delete_department('07500000-0000-0000-0000-0000000000d8') $$, 'R6: the secretary removes D8 under D3');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$ select delete_department('07500000-0000-0000-0000-0000000000d2') $$, 'P0001', 'department_not_found', 'R6: another company''s director finds no department');
reset role;
select is((select string_agg(right(t.id::text, 3) || ':' || coalesce(t.department_id::text, '-'), ' ' order by t.id) from tasks t
            where t.id in ('07500000-0000-0000-0000-000000000120', '07500000-0000-0000-0000-000000000121', '07500000-0000-0000-0000-000000000122',
                           '07500000-0000-0000-0000-000000000160')),
          '120:07500000-0000-0000-0000-0000000000d1 121:- 122:07500000-0000-0000-0000-0000000000d1 160:07500000-0000-0000-0000-0000000000d3',
          'R6 (B-14, A-5): a removed group''s history is the department above''s; a top department''s goes without one');
select is((select department_id from tasks where id = '07500000-0000-0000-0000-000000000105'), '07500000-0000-0000-0000-0000000000d2'::uuid,
          'R6: the refused hand-moves left the task where it was');

-- ===========================================================================
-- R19. A head's task is typed by hand; the director's recording reaches the person
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status, source, source_audio_path, source_transcript)
                   values ('07500000-0000-0000-0000-000000000140', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2',
                           '07500000-0000-0000-0000-0000000000a5', 'Руками pgtap-075', 'sent', 'voice',
                           '07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a2/own.webm', 'сказал') $$,
                'R19: a head writes his task straight');
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, parent_task_id)
                    values ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5',
                            'Ссылка pgtap-075', 'sent', '07500000-0000-0000-0000-000000000127') $$,
                 'P0001', 'forbidden', 'R19 (SEC-5): a head links no task he neither runs nor wrote');
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, group_id)
                    values ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2', '07500000-0000-0000-0000-0000000000a5',
                            'Группа pgtap-075', 'sent', '07500000-0000-0000-0000-0000000005a0') $$,
                 'P0001', 'forbidden', 'R19 (SEC-5): nor joins the director''s group');
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, parent_task_id)
                    values ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2',
                            '07500000-0000-0000-0000-0000000000a5', 'Своя ссылка pgtap-075', 'sent', '07500000-0000-0000-0000-000000000116') $$,
                 'P0001', 'forbidden', 'R19 (SEC2-6): nor links his own task — the source link is a copy''s alone');
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status, group_id)
                   values ('07500000-0000-0000-0000-000000000142', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a2',
                           '07500000-0000-0000-0000-0000000000a5', 'Своя группа pgtap-075', 'sent', '07500000-0000-0000-0000-0000000005a1') $$,
                'R19: a new group of his own');
select throws_ok($$ select confirm_voice_batch(
                      '{"source": "voice", "audio_path": "07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a2/own.webm",
                        "transcript": "сказал руководитель",
                        "confirmed_entities": [{"kind": "task", "assignee_id": "07500000-0000-0000-0000-0000000000a5", "title": "Голосом pgtap-075"}]}'::jsonb,
                      '07500000-0000-0000-0000-0000000c0019') $$,
                 'P0001', 'forbidden', 'R19 (SEC-5): a head''s batch with a recording is refused');
select throws_ok($$ select confirm_voice_batch(
                      '{"source": "voice", "transcript": "сказал руководитель",
                        "confirmed_entities": [{"kind": "task", "assignee_id": "07500000-0000-0000-0000-0000000000a5", "title": "Голосом pgtap-075"}]}'::jsonb,
                      '07500000-0000-0000-0000-0000000c001a') $$,
                 'P0001', 'forbidden', 'R19: and one that says it was spoken');
select lives_ok($$ insert into r075 select 'cvb', confirm_voice_batch(
                     '{"source": "", "audio_path": "", "transcript": "", "force_now": false, "confirmed_entities": [
                        {"kind": "task", "assignee_id": "07500000-0000-0000-0000-0000000000a5", "group_id": "manual", "title": "Формой pgtap-075", "body": null, "deadline_iso": null, "priority": "high"},
                        {"kind": "task", "assignee_id": "07500000-0000-0000-0000-0000000000a6", "group_id": "manual", "title": "Формой pgtap-075", "body": null, "deadline_iso": null, "priority": "high"}]}'::jsonb,
                     '07500000-0000-0000-0000-0000000c001b') $$,
                'R19: the form «Новая задача» (D-227) still gives a task to two people');
select is((select (confirm_voice_batch('{"source": "", "audio_path": "", "transcript": "", "confirmed_entities": []}'::jsonb,
                                       '07500000-0000-0000-0000-0000000c001b')->>'duplicate')::boolean),
          true, 'R19: the same key again is a duplicate');
select lives_ok($$ insert into r075 select 'd128', delegate_task('07500000-0000-0000-0000-000000000128', '07500000-0000-0000-0000-0000000000a6') $$,
                'R19: M1 delegates the director''s voice task P28');
select lives_ok($$ insert into r075 select 'pass29', pass_task('07500000-0000-0000-0000-000000000129', '07500000-0000-0000-0000-0000000000a9') $$,
                'R19: M1 passes the director''s voice task P29 to E5');
select lives_ok($$ insert into task_messages (company_id, task_id, sender_id, type, file_path, meta)
                   values ('07500000-0000-0000-0000-000000000a00', (select (r->>'new_task_id')::uuid from r075 where k = 'ra3'),
                           '07500000-0000-0000-0000-0000000000a2', 'voice',
                           '07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a2/m1.webm', '{"duration_ms": 1200}'::jsonb) $$,
                'R19: a head''s voice message in his department''s task thread');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ insert into task_messages (company_id, task_id, sender_id, type, file_path, meta)
                   values ('07500000-0000-0000-0000-000000000a00', (select (r->>'new_task_id')::uuid from r075 where k = 'ra3'),
                           '07500000-0000-0000-0000-0000000000a6', 'voice',
                           '07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a6/e2.webm', '{"duration_ms": 900}'::jsonb) $$,
                'R19: and the person''s voice answer in her task');
select throws_ok($$ select confirm_voice_batch('{"source": "typed", "transcript": "x", "confirmed_entities": []}'::jsonb, gen_random_uuid()) $$,
                 'P0001', 'forbidden', 'R19: an employee confirms nothing');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'cvbd', confirm_voice_batch(
                     '{"source": "voice", "audio_path": "07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a1/d.webm",
                       "transcript": "Айгуль, отчёт", "confirmed_entities": [{"kind": "task", "assignee_id": "07500000-0000-0000-0000-0000000000a5", "title": "Голос директора pgtap-075"}]}'::jsonb,
                     gen_random_uuid()) $$,
                'R19: the director''s voice batch as before');
reset role;
select is((select array[t.source::text, coalesce(t.source_audio_path, '-'), coalesce(t.source_transcript, '-'), t.department_id::text]
             from tasks t where t.id = '07500000-0000-0000-0000-000000000140'),
          array['typed', '-', '-', '07500000-0000-0000-0000-0000000000d1'],
          'R19 (D-227): the head''s task is typed, with no recording or words said');
select is((select count(*)::int || ' / ' || count(distinct t.group_id)::text || ' / ' || bool_and(t.group_id is not null)::text || ' / '
                  || string_agg(distinct t.source::text, ',') || ' / ' || bool_and(t.source_audio_path is null and t.source_transcript is null)::text
                  || ' / ' || string_agg(distinct t.department_id::text, ',')
             from tasks t where t.id in (select jsonb_array_elements_text(r->'task_ids')::uuid from r075 where k = 'cvb')),
          '2 / 1 / true / typed / true / 07500000-0000-0000-0000-0000000000d1',
          'R19: the form''s two tasks share one group, typed, in his department');
select is((select array[c.source::text, c.source_audio_path, c.source_transcript] from tasks c
            where c.id = (select (r->>'child_task_id')::uuid from r075 where k = 'd128')),
          array['voice', '07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a1/p28.webm', 'слова P28'],
          'principle 5: the subtask carries the director''s recording to the person');
select is((select array[c.source_audio_path, c.author_id::text, c.parent_task_id::text, c.passed_by::text] from tasks c
            where c.id = (select (r->>'new_task_id')::uuid from r075 where k = 'pass29')),
          array['07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a1/p29.webm', '07500000-0000-0000-0000-0000000000a1',
                '07500000-0000-0000-0000-000000000129', '07500000-0000-0000-0000-0000000000a2'],
          'principle 5: «Передать»''s copy carries the director''s recording, his authorship and the link up');
select is((select t.source_audio_path from tasks t where t.id = (select (r->'task_ids'->>0)::uuid from r075 where k = 'cvbd')),
          '07500000-0000-0000-0000-000000000a00/07500000-0000-0000-0000-0000000000a1/d.webm',
          'R19: the director''s task keeps his recording');

-- ===========================================================================
-- R2. An accepted subtask sends its order up, whoever accepted it
-- ===========================================================================
-- 2a. the director accepts the subtask himself
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'd108', delegate_task('07500000-0000-0000-0000-000000000108', '07500000-0000-0000-0000-0000000000a5') $$,
                'R2: M1 delegates P8 to E1');
select lives_ok($$ insert into r075 select 'd141', delegate_task('07500000-0000-0000-0000-000000000141', '07500000-0000-0000-0000-0000000000aa') $$,
                'R2: and P14 to E6');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd108'), 'accepted');
                   select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd108'), 'pending_review',
                                          '{"report": {"text": "Готово P8"}}'::jsonb) $$,
                'R2: E1 takes the subtask and hands it in');
select throws_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd108'), 'done') $$,
                 'P0001', 'invalid_transition', 'R2: the person does not accept her own work');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd108'), 'done') $$,
                 'P0001', 'invalid_transition', 'R2: nor does the head of another department');
select throws_ok($$ insert into task_pass_marks (task_id, new_task_id, user_id, assignee_id, kind)
                    values ('07500000-0000-0000-0000-000000000108', gen_random_uuid(), '07500000-0000-0000-0000-0000000000a4',
                            '07500000-0000-0000-0000-0000000000a2', 'rise') $$,
                 '42501', null, 'R2: a client writes no mark');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ update tasks set status = 'pending_review' where id = '07500000-0000-0000-0000-000000000108' $$,
                 'P0001', 'subtask_waits', 'R2: the holder does not hand in his order over the work handed in');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'up8', transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd108'), 'done', '{}'::jsonb,
                                                                   '07500000-0000-0000-0000-0000000c0008') $$,
                'R2: the director accepts the subtask himself');
reset role;
select is((select (x.r->>'parent_status') || ' / ' || t.status::text from r075 x, tasks t where x.k = 'up8' and t.id = '07500000-0000-0000-0000-000000000108'),
          'pending_review / pending_review', 'R2: the order goes up for review, and the answer says so');
select is((select string_agg(m.sender_id::text || ':' || m.content, ',') from task_messages m
            where m.task_id = '07500000-0000-0000-0000-000000000108' and m.meta ? 'from_task'),
          '07500000-0000-0000-0000-0000000000a5:Готово P8', 'R2: with the person''s report, in her name');
select is((select count(*)::int from notification_deliveries
            where task_id = '07500000-0000-0000-0000-000000000108' and event_kind = 'pending_review'
              and user_id = '07500000-0000-0000-0000-0000000000a1'),
          0, 'R2: the director who accepted the work gets no «На приёмку» of his own act');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select (transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd108'), 'done', '{}'::jsonb,
                                   '07500000-0000-0000-0000-0000000c0008')->>'duplicate')::boolean),
          true, 'R2: the same key again is a duplicate');
reset role;
select is((select count(*)::int from task_messages m where m.task_id = '07500000-0000-0000-0000-000000000108' and m.meta ? 'from_task'),
          1, 'R2: …and the report went up once');

-- the old way, for the points: the holder accepts the subtask of P14
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000aa","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd141'), 'accepted');
                   select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd141'), 'pending_review') $$,
                'R2: E6 takes the subtask of P14 and hands it in');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd141'), 'done') $$,
                'R2: M1 accepts it — his P14 goes up, as before');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('07500000-0000-0000-0000-000000000108', 'done');
                   select transition_task('07500000-0000-0000-0000-000000000141', 'done') $$,
                'R2: the director accepts both orders');
reset role;
select is((select string_agg(pt.rule_code || ':' || right(pt.user_id::text, 2), ',' order by pt.rule_code) from point_transactions pt
            where pt.source = 'auto_rule'
              and pt.task_id in ('07500000-0000-0000-0000-000000000108', (select (r->>'child_task_id')::uuid from r075 where k = 'd108'))),
          'early:a5,quick_accept:a5', 'R2: the pair pays the person who did the work, and the holder nothing');
select is((select string_agg(pt.rule_code, ',' order by pt.rule_code) from point_transactions pt
            where pt.source = 'auto_rule'
              and pt.task_id in ('07500000-0000-0000-0000-000000000108', (select (r->>'child_task_id')::uuid from r075 where k = 'd108'))),
          (select string_agg(pt.rule_code, ',' order by pt.rule_code) from point_transactions pt
            where pt.source = 'auto_rule'
              and pt.task_id in ('07500000-0000-0000-0000-000000000141', (select (r->>'child_task_id')::uuid from r075 where k = 'd141'))),
          'R2: exactly as the pair the holder accepted pays: nothing doubled');

-- 2b. the head above accepts the subtask of a group's head (C-2)
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'd110', delegate_task('07500000-0000-0000-0000-000000000110', '07500000-0000-0000-0000-0000000000a7') $$,
                'R2: M2 delegates P10 to E3');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd110'), 'accepted');
                   select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd110'), 'pending_review',
                                          '{"report": {"text": "Готово P10"}}'::jsonb) $$,
                'R2: E3 hands it in');
select is((select count(*)::int from tasks where id = '07500000-0000-0000-0000-000000000110'), 0, 'R2: the person does not see the order');
select lives_ok($$ update tasks set status = 'pending_review' where id = '07500000-0000-0000-0000-000000000110' $$,
                'R2: …so an update of it from her reaches no row');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'up10', transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd110'), 'done') $$,
                'R2 (C-2): M1, the head above, accepts it');
reset role;
select is((select (x.r->>'parent_status') || ' / ' || t.status::text || ' / '
                  || (select count(*) from notification_deliveries d
                       where d.task_id = t.id and d.event_kind = 'pending_review' and d.user_id = '07500000-0000-0000-0000-0000000000a1')::text
             from r075 x, tasks t where x.k = 'up10' and t.id = '07500000-0000-0000-0000-000000000110'),
          'pending_review / pending_review / 1', 'R2 (C-2): M2''s order goes up to the director, who hears «На приёмку»');

-- 2c. a new head accepts the work of the head he replaced (A-2)
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'd109', delegate_task('07500000-0000-0000-0000-000000000109', '07500000-0000-0000-0000-0000000000a9') $$,
                'R2: M3 delegates P9 to E5');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select save_department('07500000-0000-0000-0000-0000000000d3', 'Склад pgtap-075', '07500000-0000-0000-0000-0000000000ad', null) $$,
                'R2: the director makes E8 the head of D3');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a9","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd109'), 'accepted');
                   select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd109'), 'pending_review') $$,
                'R2: E5 hands the work in');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'up9', transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd109'), 'done') $$,
                'R2 (A-2): the new head accepts it');
reset role;
select is((select t.status::text || ' / ' || p.role::text from tasks t join profiles p on p.id = t.assignee_id
            where t.id = '07500000-0000-0000-0000-000000000109'),
          'pending_review / employee', 'R2 (A-2): the order goes up, though its holder heads nothing now');

-- 2d. the holder switched off (B-4)
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'd111', delegate_task('07500000-0000-0000-0000-000000000111', '07500000-0000-0000-0000-0000000000a8') $$,
                'R2: M2 delegates P11 to E4');
reset role;
set local request.jwt.claims = '{}';
update profiles set is_active = false where id = '07500000-0000-0000-0000-0000000000a3';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd111'), 'accepted');
                   select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd111'), 'pending_review') $$,
                'R2: E4 hands the work in after M2 left');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r075 where k = 'd111'), 'done') $$,
                'R2 (B-4): the director accepts it');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$ select transition_task('07500000-0000-0000-0000-000000000111', 'done') $$,
                 'P0001', 'task_not_found', 'R2: another company''s director moves nothing');
reset role;
select is((select t.status::text || ' / ' || p.is_active::text from tasks t join profiles p on p.id = t.assignee_id
            where t.id = '07500000-0000-0000-0000-000000000111'),
          'pending_review / false', 'R2 (B-4): the order of a holder switched off goes up too');

-- ===========================================================================
-- SEC2-1, SEC2-2. transition_task moves only what the caller may, and writes only with that move
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok($$ select transition_task('07500000-0000-0000-0000-000000000171', 'done', '{"report": {"text": "фальшивый отчёт pgtap-075"}}'::jsonb) $$,
                 'P0001', 'invalid_transition', 'SEC2-1: the subtask''s person does not move her long-accepted subtask to «done» again');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select throws_ok($$ select transition_task('07500000-0000-0000-0000-000000000171', 'done') $$,
                 'P0001', 'invalid_transition', 'SEC2-1: nor does an employee of another department');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000ad","role":"authenticated"}';
select throws_ok($$ select transition_task('07500000-0000-0000-0000-000000000171', 'done') $$,
                 'P0001', 'invalid_transition', 'SEC2-1: nor the head of another department');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ select transition_task('07500000-0000-0000-0000-000000000171', 'done') $$,
                 'P0001', 'invalid_transition', 'SEC2-1: nor the head who runs it — a second «Принять» is no move');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$ select transition_task('07500000-0000-0000-0000-000000000171', 'done') $$,
                 'P0001', 'task_not_found', 'SEC2-1: another company''s director finds nothing');
reset role;
select is((select t.status::text || ' / '
                  || (select count(*) from task_messages m where m.task_id = t.id and m.meta ? 'report')::text || ' / '
                  || (select count(*) from notification_deliveries d where d.task_id = t.id and d.event_kind = 'pending_review')::text
                  || ' / ' || (select s.status::text from tasks s where s.id = '07500000-0000-0000-0000-000000000172')
             from tasks t where t.id = '07500000-0000-0000-0000-000000000170'),
          'accepted / 0 / 0 / sent',
          'SEC2-1: the order stays in work — no hand-in, no report put in, no «На приёмку»; its live work goes on');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r075 select 'a175', transition_task('07500000-0000-0000-0000-000000000175', 'done') $$,
                'SEC2-1: M1 accepts a subtask of an order already handed in');
reset role;
select is((select (x.r ? 'parent_task_id') or (x.r ? 'parent_status') from r075 x where x.k = 'a175')::text
          || ' / ' || (select status::text from tasks where id = '07500000-0000-0000-0000-000000000174'),
          'false / pending_review', 'SEC2-1: an accept that sends nothing up names no order in its answer');

set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select is((select count(*)::int from tasks where id = '07500000-0000-0000-0000-000000000173'), 0,
          'SEC2-2: E3 does not see the director''s task to E2');
select throws_ok($$ select transition_task('07500000-0000-0000-0000-000000000173', 'sent',
                                           '{"reason": "чужие слова pgtap-075", "report": {"text": "чужой отчёт pgtap-075"}}'::jsonb) $$,
                 'P0001', 'invalid_transition', 'SEC2-2: a move to the status the task has is refused');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$ select transition_task('07500000-0000-0000-0000-000000000173', 'sent', '{"reason": "из B"}'::jsonb) $$,
                 'P0001', 'task_not_found', 'SEC2-2: another company finds nothing');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ select transition_task('07500000-0000-0000-0000-000000000173', 'accepted',
                                          '{"reason": "лишнее", "comment": "лишнее", "report": {"text": "лишнее"}}'::jsonb,
                                          '07500000-0000-0000-0000-0000000c0173') $$,
                'SEC2-2: E2 takes her task, with words that belong to other moves');
select is((select (transition_task('07500000-0000-0000-0000-000000000173', 'accepted', '{}'::jsonb,
                                   '07500000-0000-0000-0000-0000000c0173')->>'duplicate')::boolean),
          true, 'SEC2-2: a retry of the same key gets its stored answer, not a refusal');
select throws_ok($$ select transition_task('07500000-0000-0000-0000-000000000173', 'accepted', '{}'::jsonb, gen_random_uuid()) $$,
                 'P0001', 'invalid_transition', 'SEC2-2: a second «Принял» under a new key is no move');
select lives_ok($$ select transition_task('07500000-0000-0000-0000-000000000173', 'pending_review',
                                          '{"report": {"text": "Сделала 173"}, "reason": "лишнее", "comment": "лишнее"}'::jsonb) $$,
                'SEC2-2: E2 hands it in with a report');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('07500000-0000-0000-0000-000000000173', 'rework',
                                          '{"comment": "Переделать 173", "reason": "лишнее", "report": {"text": "лишнее"}}'::jsonb) $$,
                'SEC2-2: the director returns it with a comment');
reset role;
select is((select string_agg(case when m.meta ? 'report' then 'report' when m.meta ? 'rework_comment' then 'comment'
                                  when m.meta ? 'decline_reason' then 'reason' else 'other' end || ':' || m.content, ' | ' order by m.seq)
             from task_messages m where m.task_id = '07500000-0000-0000-0000-000000000173' and m.type <> 'status_change'),
          'report:Сделала 173 | comment:Переделать 173',
          'SEC2-2: a line is written only with its own move — the report with the hand-in, the comment with the return');

-- ===========================================================================
-- R7. A person switched off sends nothing in the morning
-- ===========================================================================
-- night for the company from here on: its delivery window is an hour that is not now
set local request.jwt.claims = '{}';
update companies
   set settings = jsonb_set(settings, '{delivery_window}',
                            case when extract(hour from now() at time zone 'Asia/Aqtobe') < 12
                                 then '{"from": "13:00", "to": "14:00"}'::jsonb
                                 else '{"from": "02:00", "to": "03:00"}'::jsonb end)
 where id = '07500000-0000-0000-0000-000000000a00';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000ab","role":"authenticated"}';
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status, scheduled_send_at)
                   values ('07500000-0000-0000-0000-000000000150', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000ab',
                           '07500000-0000-0000-0000-0000000000ac', 'Утром от Бекзата pgtap-075', 'scheduled', now() + interval '10 hour') $$,
                'R7: M4 leaves a task for the morning');
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status)
                   values ('07500000-0000-0000-0000-000000000151', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000ab',
                           '07500000-0000-0000-0000-0000000000ac', 'Сейчас от Бекзата pgtap-075', 'sent') $$,
                'R7: and one sent now');
select lives_ok($$ insert into r075 select 'd153', delegate_task('07500000-0000-0000-0000-000000000153', '07500000-0000-0000-0000-0000000000ac') $$,
                'R7: M4 delegates the director''s P53 to E7 at night');
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, parent_task_id)
                    values ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000ab',
                            '07500000-0000-0000-0000-0000000000ac', 'Ссылка на утреннюю pgtap-075', 'sent', '07500000-0000-0000-0000-000000000150') $$,
                 'P0001', 'forbidden', 'SEC2-6: M4 names no held task of his as a source');
select throws_ok($$ insert into tasks (company_id, author_id, assignee_id, title, status, scheduled_send_at, parent_task_id)
                    values ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000ab',
                            '07500000-0000-0000-0000-0000000000ac', 'Утром как копия pgtap-075', 'scheduled', now() + interval '10 hour',
                            '07500000-0000-0000-0000-000000000151') $$,
                 'P0001', 'forbidden', 'SEC2-6: nor dresses a held task of his as a copy of his own task');
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status, parent_task_id)
                   values ('07500000-0000-0000-0000-000000000157', '07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000a1',
                           '07500000-0000-0000-0000-0000000000ac', 'Ссылка на утреннюю pgtap-075', 'sent', '07500000-0000-0000-0000-000000000150') $$,
                'SEC2-4: a task names M4''s held one as its source (the director''s own insert may)');
select lives_ok($$ insert into r075 select 'ra152', reassign_task('07500000-0000-0000-0000-000000000152', '07500000-0000-0000-0000-0000000000af') $$,
                'R7: at night the director passes M4''s task of D4 to E9');
reset role;
select is((select array[c.status::text, c.author_id::text, s.status::text, s.author_id::text]
             from tasks c, tasks s
            where c.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra152')
              and s.id = (select (r->>'child_task_id')::uuid from r075 where k = 'd153')),
          array['scheduled', '07500000-0000-0000-0000-0000000000ab', 'scheduled', '07500000-0000-0000-0000-0000000000ab'],
          'R7: both wait for the morning in M4''s name: the director''s copy and M4''s own subtask');
-- an award that names the held task (any row of the ledger may)
set local request.jwt.claims = '{}';
insert into point_transactions (company_id, user_id, amount, reason, source, task_id, actor_id)
values ('07500000-0000-0000-0000-000000000a00', '07500000-0000-0000-0000-0000000000ac', 2, 'pgtap-075 за утреннюю', 'manual',
        '07500000-0000-0000-0000-000000000150', '07500000-0000-0000-0000-0000000000a1');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000ae","role":"authenticated"}';
select lives_ok($$ update profiles set is_active = false where id = '07500000-0000-0000-0000-0000000000ab' $$,
                'R7 (A-6), SEC2-4: the secretary takes M4 out of the team, links to his held task and all');
reset role;
select is((select coalesce(t.parent_task_id::text, '-') || ' / ' || t.status::text from tasks t where t.id = '07500000-0000-0000-0000-000000000157')
          || ' / ' || (select coalesce(p.task_id::text, '-') || ':' || p.amount from point_transactions p where p.reason = 'pgtap-075 за утреннюю'),
          '- / sent / -:2', 'SEC2-4: the task that named it lives on without the link, the award stays without it');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ update tasks set parent_task_id = null where id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra3') $$,
                 'P0001', 'forbidden_field_update', 'SEC2-4: a link is cut by that step only, never by hand');
reset role;
select is((select count(*)::int from tasks where id = '07500000-0000-0000-0000-000000000150'), 0,
          'R7: his task for the morning is gone, as a held task recalled');
select is((select count(*)::int from tasks where id = (select (r->>'child_task_id')::uuid from r075 where k = 'd153')), 0,
          'R7: and so is his own «Делегировать» held for the morning');
select is((select c.status::text || ' / ' || c.author_id::text from tasks c where c.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra152')),
          'scheduled / 07500000-0000-0000-0000-0000000000ab',
          'R7: a copy somebody else made, in his name, stays: the work was given already');
select is((select string_agg(right(id::text, 3) || ':' || status::text, ' ' order by id) from tasks
            where id in ('07500000-0000-0000-0000-000000000151', '07500000-0000-0000-0000-000000000125', '07500000-0000-0000-0000-000000000131')),
          '125:scheduled 131:scheduled 151:sent', 'R7: his work sent stays; the others'' held tasks stay');
select is((select count(*)::int from tasks where id = '07500000-0000-0000-0000-0000000001b3'), 1,
          'R7: another company''s held task is untouched');
select is((select coalesce(d.head_id::text, '-') || ' / ' || p.role::text from departments d, profiles p
            where d.id = '07500000-0000-0000-0000-0000000000d4' and p.id = '07500000-0000-0000-0000-0000000000ab'),
          '- / manager', 'R7: the old triggers as before — D4 without a head, the switched-off head keeps his role');
-- the morning: the tick's own step (publish_due_scheduled) on the copy
set local request.jwt.claims = '{}';
update tasks set status = 'sent' where id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra152');
select is((select c.status::text || ' / '
                  || (select count(*) from notification_deliveries d
                       where d.task_id = c.id and d.user_id = '07500000-0000-0000-0000-0000000000af' and d.event_kind = 'task_sent')::text
             from tasks c where c.id = (select (r->>'new_task_id')::uuid from r075 where k = 'ra152')),
          'sent / 1', 'R7: in the morning the copy goes out to E9, as any held task of a person who left');
update profiles set is_active = true where id = '07500000-0000-0000-0000-0000000000ab';
select is((select count(*)::int from tasks where author_id = '07500000-0000-0000-0000-0000000000ab'), 3,
          'R7: brought back, nothing comes back or goes (his sent task, the passed one and its copy)');

select * from finish();
rollback;
