-- «Спасибо» за заявку (D-97): благодарит только автор и только за «Готово»; второе «спасибо»
-- не сдвигает время первого; повтор с тем же client_request_id — дубль, а не ошибка.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, Айгуль …0008.
begin;
select plan(8);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0220c000-0000-0000-0000-000000000000', 'pgtap-022 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-022-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0220a000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000002', '0220a000-0000-0000-0000-000000000003',
                    '0220a000-0000-0000-0000-000000000004', '0220a000-0000-0000-0000-000000000005', '0220a000-0000-0000-0000-000000000006',
                    '0220a000-0000-0000-0000-000000000007', '0220a000-0000-0000-0000-000000000008', '0220a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0220a000-0000-0000-0000-000000000001', '0220c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0220a000-0000-0000-0000-000000000002', '0220c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0220a000-0000-0000-0000-000000000003', '0220c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0220a000-0000-0000-0000-000000000004', '0220c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0220a000-0000-0000-0000-000000000005', '0220c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0220a000-0000-0000-0000-000000000006', '0220c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0220a000-0000-0000-0000-000000000007', '0220c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0220a000-0000-0000-0000-000000000008', '0220c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0220a000-0000-0000-0000-000000000009', '0220c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0220d000-0000-0000-0000-000000000001', '0220c000-0000-0000-0000-000000000000', 'Продажи', '0220a000-0000-0000-0000-000000000002', null),
  ('0220d000-0000-0000-0000-000000000002', '0220c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0220a000-0000-0000-0000-000000000002'::uuid, '0220d000-0000-0000-0000-000000000001'::uuid),
               ('0220a000-0000-0000-0000-000000000007'::uuid, '0220d000-0000-0000-0000-000000000001'::uuid),
               ('0220a000-0000-0000-0000-000000000003'::uuid, '0220d000-0000-0000-0000-000000000002'::uuid),
               ('0220a000-0000-0000-0000-000000000008'::uuid, '0220d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0220b000-0000-0000-0000-000000000001', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0220b000-0000-0000-0000-000000000002', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0220b000-0000-0000-0000-000000000010', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0220b000-0000-0000-0000-000000000003', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0220b000-0000-0000-0000-000000000004', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0220b000-0000-0000-0000-000000000005', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0220b000-0000-0000-0000-000000000006', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0220b000-0000-0000-0000-000000000007', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0220b000-0000-0000-0000-000000000008', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0220b000-0000-0000-0000-000000000009', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0220c000-0000-0000-0000-000000000000', '0220b000-0000-0000-0000-000000000002', '0220a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0220c000-0000-0000-0000-000000000000', '0220b000-0000-0000-0000-000000000008', '0220a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0220e000-0000-0000-0000-000000000001', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', '0220c000-0000-0000-0000-000000000000/0220a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0220e000-0000-0000-0000-000000000001', '0220a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0220f000-0000-0000-0000-000000000001', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('02209000-0000-0000-0000-000000000001', '0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', 'parsed', '0220c000-0000-0000-0000-000000000000/0220a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


set local request.jwt.claims = '{"sub":"0220a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set role = 'secretary' where id = '0220a000-0000-0000-0000-000000000008';

-- a done errand straight away: an insert that is not 'sent' queues no push
create temp table t1 as
with ins as (
  insert into errands (company_id, author_id, kind, label, status, claimed_by, accepted_at, done_at)
  values ('0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001',
          'coffee', 'Кофе', 'done', '0220a000-0000-0000-0000-000000000008', now(), now())
  returning id
)
select id from ins;

create temp table t2 as
with ins as (
  insert into errands (company_id, author_id, kind, label)
  values ('0220c000-0000-0000-0000-000000000000', '0220a000-0000-0000-0000-000000000001', 'tea', 'Чай')
  returning id
)
select id from ins;

grant select on t1, t2 to authenticated;
set local role authenticated;

-- the secretary cannot thank herself
set local request.jwt.claims = '{"sub":"0220a000-0000-0000-0000-000000000008","role":"authenticated"}';
select throws_ok(
  format($q$ select thank_errand(%L::uuid) $q$, (select id from t1)),
  'P0001', 'forbidden', 'only the one who asked says thank you'
);

set local request.jwt.claims = '{"sub":"0220a000-0000-0000-0000-000000000001","role":"authenticated"}';
select throws_ok(
  format($q$ select thank_errand(%L::uuid) $q$, (select id from t2)),
  'P0001', 'bad_transition', 'a request that is not done yet cannot be thanked'
);

select isnt(
  (select thank_errand((select id from t1), '7a000000-0000-0000-0000-000000000001')->>'thanked_at'),
  null,
  'the director thanks a done errand'
);
select is(
  (select thank_errand((select id from t1), '7a000000-0000-0000-0000-000000000001')->>'duplicate'),
  'true',
  'a replay of the same request is a duplicate'
);

create temp table first_thanks as select thanked_at from errands where id = (select id from t1);
select is(
  (select (thank_errand((select id from t1))->>'thanked_at')::timestamptz),
  (select thanked_at from first_thanks),
  'a second thank-you keeps the time of the first'
);
select is((select status::text from errands where id = (select id from t1)), 'done', 'the status does not move');
select is(
  (select count(*) from notification_deliveries where meta->>'errand_id' = (select id::text from t1)),
  0::bigint,
  'a thank-you sends no push'
);
select is((select thanked_at from errands where id = (select id from t2)), null, 'the other errand is untouched');

select * from finish();
rollback;
