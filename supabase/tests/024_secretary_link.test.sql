-- Связь директора и секретаря (D-99): обещание «через 5 мин», вопрос и ответ, результат
-- «Готово», «Напомнить ещё раз», тревога без окна отмены, «не на месте», срок просьбы.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, Марат …0007, Айгуль …0008.
begin;
select plan(19);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0241c000-0000-0000-0000-000000000000', 'pgtap-024 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-024-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0241a000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000002', '0241a000-0000-0000-0000-000000000003',
                    '0241a000-0000-0000-0000-000000000004', '0241a000-0000-0000-0000-000000000005', '0241a000-0000-0000-0000-000000000006',
                    '0241a000-0000-0000-0000-000000000007', '0241a000-0000-0000-0000-000000000008', '0241a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0241a000-0000-0000-0000-000000000001', '0241c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0241a000-0000-0000-0000-000000000002', '0241c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0241a000-0000-0000-0000-000000000003', '0241c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0241a000-0000-0000-0000-000000000004', '0241c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0241a000-0000-0000-0000-000000000005', '0241c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0241a000-0000-0000-0000-000000000006', '0241c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0241a000-0000-0000-0000-000000000007', '0241c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0241a000-0000-0000-0000-000000000008', '0241c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0241a000-0000-0000-0000-000000000009', '0241c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0241d000-0000-0000-0000-000000000001', '0241c000-0000-0000-0000-000000000000', 'Продажи', '0241a000-0000-0000-0000-000000000002', null),
  ('0241d000-0000-0000-0000-000000000002', '0241c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0241a000-0000-0000-0000-000000000002'::uuid, '0241d000-0000-0000-0000-000000000001'::uuid),
               ('0241a000-0000-0000-0000-000000000007'::uuid, '0241d000-0000-0000-0000-000000000001'::uuid),
               ('0241a000-0000-0000-0000-000000000003'::uuid, '0241d000-0000-0000-0000-000000000002'::uuid),
               ('0241a000-0000-0000-0000-000000000008'::uuid, '0241d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0241b000-0000-0000-0000-000000000001', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0241b000-0000-0000-0000-000000000002', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0241b000-0000-0000-0000-000000000010', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0241b000-0000-0000-0000-000000000003', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0241b000-0000-0000-0000-000000000004', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0241b000-0000-0000-0000-000000000005', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0241b000-0000-0000-0000-000000000006', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0241b000-0000-0000-0000-000000000007', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0241b000-0000-0000-0000-000000000008', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0241b000-0000-0000-0000-000000000009', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0241c000-0000-0000-0000-000000000000', '0241b000-0000-0000-0000-000000000002', '0241a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0241c000-0000-0000-0000-000000000000', '0241b000-0000-0000-0000-000000000008', '0241a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0241e000-0000-0000-0000-000000000001', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', '0241c000-0000-0000-0000-000000000000/0241a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0241e000-0000-0000-0000-000000000001', '0241a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0241f000-0000-0000-0000-000000000001', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('02419000-0000-0000-0000-000000000001', '0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', 'parsed', '0241c000-0000-0000-0000-000000000000/0241a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


set local request.jwt.claims = '{"sub":"0241a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set role = 'secretary'
 where id in ('0241a000-0000-0000-0000-000000000008', '0241a000-0000-0000-0000-000000000007');

-- Марат отошёл: просьба уходит одной Айгуль
update profiles set away_until = now() + interval '30 minutes' where id = '0241a000-0000-0000-0000-000000000007';

create temp table e1 as
with ins as (
  insert into errands (company_id, author_id, kind, label)
  values ('0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', 'coffee', 'Кофе')
  returning id
)
select id from ins;
grant select on e1 to authenticated;

select is(
  (select count(*) from notification_deliveries where event_kind = 'errand_sent' and meta->>'errand_id' = (select id::text from e1)),
  1::bigint,
  'the request goes only to the secretary who is at the desk'
);
select is(
  (select user_id::text from notification_deliveries where event_kind = 'errand_sent' and meta->>'errand_id' = (select id::text from e1)),
  '0241a000-0000-0000-0000-000000000008',
  'and that is Айгуль'
);

set local role authenticated;

-- a question before taking it, answered by the director
set local request.jwt.claims = '{"sub":"0241a000-0000-0000-0000-000000000008","role":"authenticated"}';
select is(
  (select errand_ask((select id from e1), 'С сахаром?', '9a000000-0000-0000-0000-000000000001')->>'question'),
  'С сахаром?',
  'a secretary asks about a request nobody took yet'
);
select is(
  (select errand_ask((select id from e1), 'С сахаром?', '9a000000-0000-0000-0000-000000000001')->>'duplicate'),
  'true',
  'the same key twice is a duplicate'
);
-- the push is the director's row, out of the secretary's sight: counted as the service
reset role;
select is(
  (select count(*) from notification_deliveries where event_kind = 'errand_question' and meta->>'errand_id' = (select id::text from e1)),
  1::bigint,
  'the director gets the question as a push'
);
set local role authenticated;
select throws_ok(
  format($q$ select errand_answer(%L::uuid, 'Да') $q$, (select id from e1)),
  'P0001', 'forbidden', 'only the one who asked for it answers'
);

set local request.jwt.claims = '{"sub":"0241a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select errand_answer((select id from e1), 'Да')->>'answer'),
  'Да',
  'the director answers in one tap'
);
select is(
  (select count(*) from notification_deliveries where event_kind = 'errand_answer' and meta->>'errand_id' = (select id::text from e1)),
  1::bigint,
  'and the answer goes back to the secretary'
);
select lives_ok(format($q$ select errand_nudge(%L::uuid) $q$, (select id from e1)), 'the director nudges a request nobody took');
select throws_ok(
  format($q$ select errand_nudge(%L::uuid) $q$, (select id from e1)),
  'P0001', 'too_soon', 'but not twice within a minute'
);

-- taken with a promise, closed with a result
set local request.jwt.claims = '{"sub":"0241a000-0000-0000-0000-000000000008","role":"authenticated"}';
select lives_ok(format($q$ select transition_errand(%L::uuid, 'accepted') $q$, (select id from e1)), 'Айгуль takes it');
-- the push is the director's row, out of the secretary's sight: counted as the service
reset role;
select is(
  (select count(*) from notification_deliveries where event_kind = 'errand_accepted' and meta->>'errand_id' = (select id::text from e1)),
  0::bigint,
  'an ordinary «принято» sends the director no push'
);
set local role authenticated;
select ok(
  (select (errand_eta((select id from e1), 5)->>'eta_at')::timestamptz > now()),
  'the promise «через 5 мин» is kept on the row'
);
select lives_ok(format($q$ select transition_errand(%L::uuid, 'done') $q$, (select id from e1)), 'and closes it');
select is(
  (select errand_result((select id from e1), 'На столе')->>'result'),
  'На столе',
  'with what to pass back'
);
-- the push is the director's row, out of the secretary's sight: counted as the service
reset role;
select is(
  (select count(*) from notification_deliveries where event_kind = 'errand_done' and meta->>'errand_id' = (select id::text from e1)),
  1::bigint,
  'the director hears «готово» once — the one with the result'
);
set local role authenticated;

-- the alarm: queued at once for everybody at the desk, marked urgent
set local request.jwt.claims = '{"sub":"0241a000-0000-0000-0000-000000000001","role":"authenticated"}';
create temp table e2 as
with ins as (
  insert into errands (company_id, author_id, kind, label, urgent)
  values ('0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', 'security', 'Охрана', true)
  returning id
)
select id from ins;
select is(
  (select meta->>'title' from notification_deliveries where event_kind = 'errand_sent' and meta->>'errand_id' = (select id::text from e2) limit 1),
  '🚨 Вызови охрану!',
  'the alarm has its own title'
);

-- a request with an end ends by itself
create temp table e3 as
with ins as (
  insert into errands (company_id, author_id, kind, label, status, claimed_by, accepted_at, until_at)
  values ('0241c000-0000-0000-0000-000000000000', '0241a000-0000-0000-0000-000000000001', 'dnd', 'Не беспокоить',
          'accepted', '0241a000-0000-0000-0000-000000000008', now() - interval '40 minutes', now() - interval '1 minute')
  returning id
)
select id from ins;
reset role;
-- the sweep runs over every company: another company's request past its end counts too
select ok(errands_expire() >= 1, 'the sweep ends the «не беспокоить» whose time is up');
select is((select status::text from errands where id = (select id from e3)), 'done', 'as done');

select * from finish();
rollback;
