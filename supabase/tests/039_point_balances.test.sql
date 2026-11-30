-- point_balances (D-126): the balance summed by the database under the caller's RLS, and the
-- unique key of inbox_items that makes the voice upload idempotent.
begin;
select plan(9);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0390c000-0000-0000-0000-000000000000', 'pgtap-039 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-039-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0390a000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000002', '0390a000-0000-0000-0000-000000000003',
                    '0390a000-0000-0000-0000-000000000004', '0390a000-0000-0000-0000-000000000005', '0390a000-0000-0000-0000-000000000006',
                    '0390a000-0000-0000-0000-000000000007', '0390a000-0000-0000-0000-000000000008', '0390a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0390a000-0000-0000-0000-000000000001', '0390c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0390a000-0000-0000-0000-000000000002', '0390c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0390a000-0000-0000-0000-000000000003', '0390c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0390a000-0000-0000-0000-000000000004', '0390c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0390a000-0000-0000-0000-000000000005', '0390c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0390a000-0000-0000-0000-000000000006', '0390c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0390a000-0000-0000-0000-000000000007', '0390c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0390a000-0000-0000-0000-000000000008', '0390c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0390a000-0000-0000-0000-000000000009', '0390c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0390d000-0000-0000-0000-000000000001', '0390c000-0000-0000-0000-000000000000', 'Продажи', '0390a000-0000-0000-0000-000000000002', null),
  ('0390d000-0000-0000-0000-000000000002', '0390c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0390a000-0000-0000-0000-000000000002'::uuid, '0390d000-0000-0000-0000-000000000001'::uuid),
               ('0390a000-0000-0000-0000-000000000007'::uuid, '0390d000-0000-0000-0000-000000000001'::uuid),
               ('0390a000-0000-0000-0000-000000000003'::uuid, '0390d000-0000-0000-0000-000000000002'::uuid),
               ('0390a000-0000-0000-0000-000000000008'::uuid, '0390d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0390b000-0000-0000-0000-000000000001', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0390b000-0000-0000-0000-000000000002', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0390b000-0000-0000-0000-000000000010', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0390b000-0000-0000-0000-000000000003', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0390b000-0000-0000-0000-000000000004', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0390b000-0000-0000-0000-000000000005', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0390b000-0000-0000-0000-000000000006', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0390b000-0000-0000-0000-000000000007', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0390b000-0000-0000-0000-000000000008', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0390b000-0000-0000-0000-000000000009', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0390c000-0000-0000-0000-000000000000', '0390b000-0000-0000-0000-000000000002', '0390a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0390c000-0000-0000-0000-000000000000', '0390b000-0000-0000-0000-000000000008', '0390a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0390e000-0000-0000-0000-000000000001', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', '0390c000-0000-0000-0000-000000000000/0390a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0390e000-0000-0000-0000-000000000001', '0390a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0390f000-0000-0000-0000-000000000001', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('03909000-0000-0000-0000-000000000001', '0390c000-0000-0000-0000-000000000000', '0390a000-0000-0000-0000-000000000001', 'parsed', '0390c000-0000-0000-0000-000000000000/0390a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- ledger rows for Марат (a hold among them) and for the employee, written as the owner
insert into point_transactions (company_id, user_id, amount, reason, source)
select p.company_id, p.id, v.amount, 'pgtap balances', v.source::point_source
  from profiles p,
       (values (10, 'manual'), (-3, 'manual'), (-4, 'shop_hold')) as v(amount, source)
 where p.id = '0390a000-0000-0000-0000-000000000007';
insert into point_transactions (company_id, user_id, amount, reason, source)
select p.company_id, p.id, 7, 'pgtap balances', 'manual'
  from profiles p
 where p.id = '0390a000-0000-0000-0000-000000000005';

-- the director reads anyone's line, and it is the plain sum of the ledger
set local role authenticated;
set local request.jwt.claims = '{"sub":"0390a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select balance from point_balances where user_id = '0390a000-0000-0000-0000-000000000007'),
  (select sum(amount)::bigint from point_transactions where user_id = '0390a000-0000-0000-0000-000000000007'),
  'director: balance = SUM(point_transactions) of the person'
);
select is(
  (select spent from point_balances where user_id = '0390a000-0000-0000-0000-000000000007'),
  (select -sum(amount)::bigint from point_transactions
    where user_id = '0390a000-0000-0000-0000-000000000007' and source in ('shop_hold', 'shop_release')),
  'director: spent = holds minus releases'
);
select is(
  (select earned_30d from point_balances where user_id = '0390a000-0000-0000-0000-000000000007'),
  (select coalesce(sum(amount), 0)::bigint from point_transactions
    where user_id = '0390a000-0000-0000-0000-000000000007'
      and amount > 0 and source not in ('shop_hold', 'shop_release')
      and created_at >= now() - interval '30 days'),
  'director: earned_30d counts awards only, shop rows and deductions left out'
);

-- the employee reads exactly their own line
set local request.jwt.claims = '{"sub":"0390a000-0000-0000-0000-000000000005","role":"authenticated"}';
select is(
  (select count(*) from point_balances where user_id <> '0390a000-0000-0000-0000-000000000005'),
  0::bigint,
  'employee: no balance of anybody else'
);
select is(
  (select count(*) from point_balances where user_id = '0390a000-0000-0000-0000-000000000005'),
  1::bigint,
  'employee: their own line is there'
);
select is(
  (select balance from point_balances where user_id = '0390a000-0000-0000-0000-000000000005'),
  (select sum(amount)::bigint from point_transactions where user_id = '0390a000-0000-0000-0000-000000000005'),
  'employee: own balance = SUM of own ledger'
);

-- nobody signed in reads nothing at all
set local role anon;
select throws_ok(
  $$ select * from point_balances $$,
  '42501', null,
  'anon: no access to point_balances'
);

-- inbox_items: one staging row per capture
set local role postgres;
insert into inbox_items (company_id, user_id, status, client_request_id)
select company_id, id, 'recorded', '43000000-0000-0000-0000-000000000001'
  from profiles where id = '0390a000-0000-0000-0000-000000000001';
select throws_ok(
  $$ insert into inbox_items (company_id, user_id, status, client_request_id)
     select company_id, id, 'recorded', '43000000-0000-0000-0000-000000000001'
       from profiles where id = '0390a000-0000-0000-0000-000000000001' $$,
  '23505', null,
  'inbox_items: a second row of the same capture is a conflict'
);
select lives_ok(
  $$ insert into inbox_items (company_id, user_id, status)
     select company_id, id, 'recorded' from profiles where id = '0390a000-0000-0000-0000-000000000001';
     insert into inbox_items (company_id, user_id, status)
     select company_id, id, 'recorded' from profiles where id = '0390a000-0000-0000-0000-000000000001' $$,
  'inbox_items: rows without a request id never collide'
);

select * from finish();
rollback;
