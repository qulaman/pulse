-- Просьба ко времени (D-106 §8): «· к 18:00» в пуше, одно напоминание за 10 минут до срока
-- тому, кто взял, ничья — кто на месте; просьба «впритык» и прошедший срок не напоминаются.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, Марат …0007, Айгуль …0008.
begin;
select plan(10);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0280c000-0000-0000-0000-000000000000', 'pgtap-028 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-028-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0280a000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000002', '0280a000-0000-0000-0000-000000000003',
                    '0280a000-0000-0000-0000-000000000004', '0280a000-0000-0000-0000-000000000005', '0280a000-0000-0000-0000-000000000006',
                    '0280a000-0000-0000-0000-000000000007', '0280a000-0000-0000-0000-000000000008', '0280a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0280a000-0000-0000-0000-000000000001', '0280c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0280a000-0000-0000-0000-000000000002', '0280c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0280a000-0000-0000-0000-000000000003', '0280c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0280a000-0000-0000-0000-000000000004', '0280c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0280a000-0000-0000-0000-000000000005', '0280c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0280a000-0000-0000-0000-000000000006', '0280c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0280a000-0000-0000-0000-000000000007', '0280c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0280a000-0000-0000-0000-000000000008', '0280c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0280a000-0000-0000-0000-000000000009', '0280c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0280d000-0000-0000-0000-000000000001', '0280c000-0000-0000-0000-000000000000', 'Продажи', '0280a000-0000-0000-0000-000000000002', null),
  ('0280d000-0000-0000-0000-000000000002', '0280c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0280a000-0000-0000-0000-000000000002'::uuid, '0280d000-0000-0000-0000-000000000001'::uuid),
               ('0280a000-0000-0000-0000-000000000007'::uuid, '0280d000-0000-0000-0000-000000000001'::uuid),
               ('0280a000-0000-0000-0000-000000000003'::uuid, '0280d000-0000-0000-0000-000000000002'::uuid),
               ('0280a000-0000-0000-0000-000000000008'::uuid, '0280d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0280b000-0000-0000-0000-000000000001', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0280b000-0000-0000-0000-000000000002', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0280b000-0000-0000-0000-000000000010', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0280b000-0000-0000-0000-000000000003', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0280b000-0000-0000-0000-000000000004', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0280b000-0000-0000-0000-000000000005', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0280b000-0000-0000-0000-000000000006', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0280b000-0000-0000-0000-000000000007', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0280b000-0000-0000-0000-000000000008', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0280b000-0000-0000-0000-000000000009', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0280c000-0000-0000-0000-000000000000', '0280b000-0000-0000-0000-000000000002', '0280a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0280c000-0000-0000-0000-000000000000', '0280b000-0000-0000-0000-000000000008', '0280a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0280e000-0000-0000-0000-000000000001', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', '0280c000-0000-0000-0000-000000000000/0280a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0280e000-0000-0000-0000-000000000001', '0280a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0280f000-0000-0000-0000-000000000001', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('02809000-0000-0000-0000-000000000001', '0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', 'parsed', '0280c000-0000-0000-0000-000000000000/0280a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


set local request.jwt.claims = '{"sub":"0280a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set role = 'secretary', away_until = null
 where id in ('0280a000-0000-0000-0000-000000000008', '0280a000-0000-0000-0000-000000000007');

-- a taxi for 18:00 Aqtobe (13:00 UTC), asked in the morning
create temp table taxi as
with ins as (
  insert into errands (company_id, author_id, kind, label, due_at, created_at)
  values ('0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', 'taxi', 'Такси',
          '2030-01-10 13:00:00+00', '2030-01-10 05:00:00+00')
  returning id
)
select id from ins;

select is(
  (select meta->>'title' from notification_deliveries
    where event_kind = 'errand_sent' and meta->>'errand_id' = (select id::text from taxi) limit 1),
  'Такси · к 18:00',
  'the push says the time, on the Aqtobe clock'
);

-- asked late in the evening for the next afternoon: the push says «завтра»
insert into errands (company_id, author_id, kind, label, due_at, created_at)
values ('0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', 'taxi', 'Такси',
        '2030-01-15 12:30:00+00', '2030-01-14 17:00:00+00');
select is(
  (select meta->>'title' from notification_deliveries n join errands e on e.id::text = n.meta->>'errand_id'
    where n.event_kind = 'errand_sent' and e.due_at = '2030-01-15 12:30:00+00' limit 1),
  'Такси · завтра к 17:30',
  'a time on the next day says «завтра»'
);

select is(errands_due_remind('2030-01-10 12:40:00+00'), 0, 'twenty minutes before — no reminder yet');
select is(errands_due_remind('2030-01-10 12:50:00+00'), 1, 'ten minutes before — the reminder');
select is(
  (select count(*) from notification_deliveries
    where meta->>'errand_id' = (select id::text from taxi) and (meta->>'due')::boolean),
  2::bigint,
  'nobody took it — both secretaries at the desk hear it'
);
select is(errands_due_remind('2030-01-10 12:55:00+00'), 0, 'once, not every minute');

-- taken: the reminder goes to the one who took it
create temp table coffee as
with ins as (
  insert into errands (company_id, author_id, kind, label, due_at, created_at, status, claimed_by)
  values ('0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', 'coffee', 'Кофе',
          '2030-01-11 10:00:00+00', '2030-01-11 08:00:00+00', 'accepted', '0280a000-0000-0000-0000-000000000008')
  returning id
)
select id from ins;
select is(errands_due_remind('2030-01-11 09:51:00+00'), 1, 'a taken request is reminded too');
select is(
  (select array_agg(user_id::text) from notification_deliveries
    where meta->>'errand_id' = (select id::text from coffee) and (meta->>'due')::boolean),
  array['0280a000-0000-0000-0000-000000000008'],
  'only to Айгуль, who took it'
);

-- asked fifteen minutes ahead: it has just come, no separate reminder
insert into errands (company_id, author_id, kind, label, due_at, created_at)
values ('0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', 'tea', 'Чай',
        '2030-01-12 10:00:00+00', '2030-01-12 09:45:00+00');
select is(errands_due_remind('2030-01-12 09:52:00+00'), 0, 'a request asked close to its time is not reminded');

-- a long outage: a time long gone is not reminded
insert into errands (company_id, author_id, kind, label, due_at, created_at)
values ('0280c000-0000-0000-0000-000000000000', '0280a000-0000-0000-0000-000000000001', 'tea', 'Чай',
        '2030-01-13 10:00:00+00', '2030-01-13 06:00:00+00');
select is(errands_due_remind('2030-01-13 11:00:00+00'), 0, 'after an outage the past is not reminded');

select * from finish();
rollback;
