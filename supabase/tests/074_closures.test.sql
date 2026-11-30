-- Closures (20261130120000_closures, D-226, D-229, D-230).
-- 1. company.settings and notification_prefs.prefs hold no value a cast could fail on — under the
--    service role too; the checks are immutable, the day check is arithmetic.
-- 2. A client_request_id is its owner's in the old functions too: another person's key is refused
--    and creates nothing, one's own retry answers as before (points, a request for time, the shop,
--    an errand).
-- 3. One's own card: only what the app writes about oneself.
-- 4. Points for delegated work: a chain of three pays the last link only; `late` stays on the
--    holder; a head who did it himself after recalling the subtask is paid; «в срок» of the rating
--    counts no echo.
-- 5. The export knows the new tables, task_pass_marks stays out, every foreign key has an index.
-- Own fixtures: company A — directors DA1, DA2; D1 (head M1) with D2 under it (head M2); E1 in D1,
-- E2 in D2, secretary SC. Company B — director DB.
begin;
select plan(93);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('07400000-0000-0000-0000-000000000a00', 'pgtap-074 Компания A',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "points_enabled": true, "points_rules": {"late_on": true}}'),
  ('07400000-0000-0000-0000-000000000b00', 'pgtap-074 Компания B',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, now(), now(),
       '', '', '', '', '', '', '', ''
  from (values ('07400000-0000-0000-0000-0000000000a1'::uuid, 'pgtap-074-da1@demo.local'),
               ('07400000-0000-0000-0000-0000000000a0'::uuid, 'pgtap-074-da2@demo.local'),
               ('07400000-0000-0000-0000-0000000000a2'::uuid, 'pgtap-074-m1@demo.local'),
               ('07400000-0000-0000-0000-0000000000a3'::uuid, 'pgtap-074-m2@demo.local'),
               ('07400000-0000-0000-0000-0000000000a6'::uuid, 'pgtap-074-e1@demo.local'),
               ('07400000-0000-0000-0000-0000000000a7'::uuid, 'pgtap-074-e2@demo.local'),
               ('07400000-0000-0000-0000-0000000000ab'::uuid, 'pgtap-074-sc@demo.local'),
               ('07400000-0000-0000-0000-0000000000b1'::uuid, 'pgtap-074-db@demo.local')) u(id, email);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('07400000-0000-0000-0000-0000000000a1', '07400000-0000-0000-0000-000000000a00', 'pgtap-074 Директор', 'director', true, 'active', now() - interval '1 hour'),
  ('07400000-0000-0000-0000-0000000000a0', '07400000-0000-0000-0000-000000000a00', 'pgtap-074 Второй директор', 'director', true, 'active', now()),
  ('07400000-0000-0000-0000-0000000000a2', '07400000-0000-0000-0000-000000000a00', 'Марат pgtap-074', 'manager', true, 'active', now()),
  ('07400000-0000-0000-0000-0000000000a3', '07400000-0000-0000-0000-000000000a00', 'Ерлан pgtap-074', 'manager', true, 'active', now()),
  ('07400000-0000-0000-0000-0000000000a6', '07400000-0000-0000-0000-000000000a00', 'Айгуль pgtap-074', 'employee', true, 'active', now()),
  ('07400000-0000-0000-0000-0000000000a7', '07400000-0000-0000-0000-000000000a00', 'Данияр pgtap-074', 'employee', true, 'active', now()),
  ('07400000-0000-0000-0000-0000000000ab', '07400000-0000-0000-0000-000000000a00', 'Секретарь pgtap-074', 'secretary', true, 'active', now()),
  ('07400000-0000-0000-0000-0000000000b1', '07400000-0000-0000-0000-000000000b00', 'pgtap-074 Директор B', 'director', true, 'active', now());

insert into departments (id, company_id, name, head_id, parent_id) values
  ('07400000-0000-0000-0000-0000000000d1', '07400000-0000-0000-0000-000000000a00', 'Продажи pgtap-074', '07400000-0000-0000-0000-0000000000a2', null),
  ('07400000-0000-0000-0000-0000000000d2', '07400000-0000-0000-0000-000000000a00', 'Опт pgtap-074', '07400000-0000-0000-0000-0000000000a3', '07400000-0000-0000-0000-0000000000d1');

update profiles p set department_id = x.dep
  from (values ('07400000-0000-0000-0000-0000000000a2'::uuid, '07400000-0000-0000-0000-0000000000d1'::uuid),
               ('07400000-0000-0000-0000-0000000000a6'::uuid, '07400000-0000-0000-0000-0000000000d1'::uuid),
               ('07400000-0000-0000-0000-0000000000a3'::uuid, '07400000-0000-0000-0000-0000000000d2'::uuid),
               ('07400000-0000-0000-0000-0000000000a7'::uuid, '07400000-0000-0000-0000-0000000000d2'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline) values
  -- the keys: a request for time on each employee's task
  ('07400000-0000-0000-0000-000000000101', '07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a1', '07400000-0000-0000-0000-0000000000a6', 'Ключ Айгуль pgtap-074', 'sent', now() + interval '1 day'),
  ('07400000-0000-0000-0000-000000000102', '07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a1', '07400000-0000-0000-0000-0000000000a7', 'Ключ Данияр pgtap-074', 'sent', now() + interval '1 day'),
  -- the points: a chain of three; one handed in late; one the head did himself after the recall
  ('07400000-0000-0000-0000-000000000201', '07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a1', '07400000-0000-0000-0000-0000000000a2', 'Цепочка pgtap-074', 'sent', now() + interval '5 day'),
  ('07400000-0000-0000-0000-000000000202', '07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a1', '07400000-0000-0000-0000-0000000000a2', 'Опоздание pgtap-074', 'sent', now() - interval '1 hour'),
  ('07400000-0000-0000-0000-000000000203', '07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a1', '07400000-0000-0000-0000-0000000000a2', 'Сам после отзыва pgtap-074', 'sent', now() + interval '5 day'),
  -- the holder hands in himself while the person's work waits; the order delegated round and round
  ('07400000-0000-0000-0000-000000000204', '07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a1', '07400000-0000-0000-0000-0000000000a2', 'Сдал сам pgtap-074', 'sent', now() + interval '5 day'),
  ('07400000-0000-0000-0000-000000000205', '07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a1', '07400000-0000-0000-0000-0000000000a2', 'По кругу pgtap-074', 'sent', now() + interval '5 day'),
  ('07400000-0000-0000-0000-000000000206', '07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a1', '07400000-0000-0000-0000-0000000000a2', 'Вернул и сдал сам pgtap-074', 'sent', now() + interval '5 day'),
  ('07400000-0000-0000-0000-000000000207', '07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a1', '07400000-0000-0000-0000-0000000000a2', 'Разминулись pgtap-074', 'sent', now() + interval '5 day'),
  ('07400000-0000-0000-0000-000000000208', '07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a1', '07400000-0000-0000-0000-0000000000a2', 'Пустая сдача pgtap-074', 'sent', now() + interval '5 day');

insert into shop_items (id, company_id, title, price) values
  ('07400000-0000-0000-0000-000000000501', '07400000-0000-0000-0000-000000000a00', 'Кружка pgtap-074', 3);

insert into errands (id, company_id, author_id, kind, label, status, claimed_by, accepted_at, done_at) values
  ('07400000-0000-0000-0000-000000000601', '07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a1',
   'coffee', 'Кофе', 'done', '07400000-0000-0000-0000-0000000000ab', now(), now());

create temp table r074 (k text primary key, r jsonb);
grant all on r074 to public;
create temp table r074col (col text, outcome text);
grant all on r074col to public;

-- ---------------------------------------------------------------------------
-- 1. The settings: no bad value under any role
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ update companies c set settings = c.settings || '{"delivery_window": {"from": "25:99", "to": "21:00"}}'
      where c.id = '07400000-0000-0000-0000-000000000b00' $$,
  '23514', null, 'the service role does not store a window that is no time'
);
select throws_ok(
  $$ update companies c set settings = c.settings || '{"points_enabled": "yes"}' where c.id = '07400000-0000-0000-0000-000000000b00' $$,
  '23514', null, 'nor a points switch that is no boolean'
);
select throws_ok(
  $$ update companies c set settings = c.settings || '{"dev_tools": "on"}' where c.id = '07400000-0000-0000-0000-000000000b00' $$,
  '23514', null, 'nor a console switch that is no boolean'
);
select throws_ok(
  $$ update companies c set settings = c.settings || '{"secretary": {"escalate_after_min": "3"}}' where c.id = '07400000-0000-0000-0000-000000000b00' $$,
  '23514', null, 'nor an escalation that is no number'
);
select throws_ok(
  $$ update companies c set settings = c.settings || '{"daily_report": {"started_on": "2026-02-29"}}' where c.id = '07400000-0000-0000-0000-000000000b00' $$,
  '23514', null, 'nor a day that is no day'
);
select throws_ok(
  $$ insert into companies (name, settings) values ('pgtap-074 Плохая', '{"delivery_window": {"from": "всегда"}}') $$,
  '23514', null, 'a new company is held to the same'
);
select lives_ok(
  $$ update companies c set settings = c.settings || '{"daily_report": {"started_on": "2028-02-29"}, "dev_tools": true}'
      where c.id = '07400000-0000-0000-0000-000000000b00' $$,
  'a leap day and the console''s own switch are stored'
);
select lives_ok(
  $$ update companies c set settings = c.settings || '{"daily_report": {"started_on": "2028-02-29", "holidays": ["не дата", 7]}}'
      where c.id = '07400000-0000-0000-0000-000000000b00' $$,
  'a broken list of holidays — read through its guard as none (D-155) — is no danger to a cast'
);
select throws_ok(
  $$ insert into notification_prefs (user_id, company_id, prefs)
     values ('07400000-0000-0000-0000-0000000000b1', '07400000-0000-0000-0000-000000000b00', '{"unseen_after_min": 3}') $$,
  '23514', null, 'the service role does not store notification prefs a cast would fail on'
);
select lives_ok(
  $$ insert into notification_prefs (user_id, company_id, prefs)
     values ('07400000-0000-0000-0000-0000000000b1', '07400000-0000-0000-0000-000000000b00', '{"unseen_after_min": 30, "quiet": {"on": true, "from": "22:00", "to": "07:00"}}') $$,
  'good ones are stored'
);
select is(
  (select array[settings_day_ok('"2024-02-29"'), settings_day_ok('"2026-02-29"'), settings_day_ok('"1900-02-29"'),
                settings_day_ok('"2000-02-29"'), settings_day_ok('"2026-04-31"'), settings_day_ok('"2026-12-31"')]),
  array[true, false, false, true, false, true],
  'a day is checked by the calendar''s arithmetic'
);
select is(
  (select array_agg(p.proname::text || ':' || p.provolatile::text order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('company_settings_problems', 'company_settings_unsafe', 'notify_prefs_problems', 'settings_int_ok', 'settings_clock_ok', 'settings_day_ok')),
  array['company_settings_problems:i', 'company_settings_unsafe:i', 'notify_prefs_problems:i', 'settings_clock_ok:i', 'settings_day_ok:i', 'settings_int_ok:i'],
  'what the constraints call is immutable'
);
select is(
  (select array_agg(c.conname::text order by c.conname) from pg_constraint c
    where c.conname in ('companies_settings_valid', 'notification_prefs_valid') and c.convalidated),
  array['companies_settings_valid', 'notification_prefs_valid'],
  'both constraints hold over every stored row'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ select update_company_settings('{"delivery_window": {"from": "25:99"}}') $$,
  'P0001', 'invalid_settings', 'the director''s own path still says invalid_settings'
);
reset role;

-- ---------------------------------------------------------------------------
-- 2. A key is its owner's in the old functions too
-- ---------------------------------------------------------------------------
set local role authenticated;
-- points (award_points)
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 'aw1', award_points('07400000-0000-0000-0000-0000000000a6', 5, 'За помощь', '07400000-0000-0000-0000-00000000c001') $$,
  'a director awards points with a key'
);
select lives_ok(
  $$ insert into r074 select 'aw2', award_points('07400000-0000-0000-0000-0000000000a6', 5, 'За помощь', '07400000-0000-0000-0000-00000000c001') $$,
  'and repeats it'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a0","role":"authenticated"}';
select throws_ok(
  $$ select award_points('07400000-0000-0000-0000-0000000000a7', 7, 'Чужим ключом', '07400000-0000-0000-0000-00000000c001') $$,
  'P0001', 'forbidden', 'the second director''s same key is refused'
);
-- a request for time (request_deadline)
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 'rd1', request_deadline('07400000-0000-0000-0000-000000000101', now() + interval '3 day', 'Нужно время', '07400000-0000-0000-0000-00000000c002') $$,
  'an employee asks for time with a key'
);
select lives_ok(
  $$ insert into r074 select 'rd2', request_deadline('07400000-0000-0000-0000-000000000101', now() + interval '3 day', 'Нужно время', '07400000-0000-0000-0000-00000000c002') $$,
  'and repeats it'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select throws_ok(
  $$ select request_deadline('07400000-0000-0000-0000-000000000102', now() + interval '3 day', null, '07400000-0000-0000-0000-00000000c002') $$,
  'P0001', 'forbidden', 'a colleague''s same key is refused'
);
-- the shop (create_shop_order)
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 'so1', create_shop_order('07400000-0000-0000-0000-000000000501', '07400000-0000-0000-0000-00000000c003') $$,
  'an employee orders with a key'
);
select lives_ok(
  $$ insert into r074 select 'so2', create_shop_order('07400000-0000-0000-0000-000000000501', '07400000-0000-0000-0000-00000000c003') $$,
  'and repeats it'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select throws_ok(
  $$ select create_shop_order('07400000-0000-0000-0000-000000000501', '07400000-0000-0000-0000-00000000c003') $$,
  'P0001', 'forbidden', 'a colleague''s same key is refused'
);
-- an errand (thank_errand)
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 'th1', thank_errand('07400000-0000-0000-0000-000000000601', '07400000-0000-0000-0000-00000000c004') $$,
  'the director thanks for an errand with a key'
);
select lives_ok(
  $$ insert into r074 select 'th2', thank_errand('07400000-0000-0000-0000-000000000601', '07400000-0000-0000-0000-00000000c004') $$,
  'and repeats it'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ select thank_errand('07400000-0000-0000-0000-000000000601', '07400000-0000-0000-0000-00000000c004') $$,
  'P0001', 'forbidden', 'an employee''s same key is refused, never answered with the errand'
);
reset role;
select is(
  (select array_agg((r->>'duplicate') order by k) from r074 where k in ('aw2', 'rd2', 'so2', 'th2')),
  array['true', 'true', 'true', 'true'],
  'one''s own retry answers as before, as a repeat'
);
select is(
  (select array[(select count(*) from point_transactions t where t.user_id = '07400000-0000-0000-0000-0000000000a7')::int,
                (select count(*) from task_messages m where m.task_id = '07400000-0000-0000-0000-000000000102' and m.meta->>'time_request' = 'true')::int,
                (select count(*) from orders o where o.user_id = '07400000-0000-0000-0000-0000000000a7')::int,
                (select count(*) from point_transactions t where t.user_id = '07400000-0000-0000-0000-0000000000a6' and t.source = 'manual')::int,
                (select count(*) from orders o where o.user_id = '07400000-0000-0000-0000-0000000000a6')::int]),
  array[0, 0, 0, 1, 1],
  'the refused calls created nothing; the retried ones created once'
);
-- the service writes as before (no person in the token)
set local request.jwt.claims = '{}';
select lives_ok(
  $$ insert into ingest_batches (company_id, user_id, client_request_id, result)
     values ('07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a7', '07400000-0000-0000-0000-00000000c001', '{}')
     on conflict on constraint ingest_batches_company_request_key do nothing $$,
  'the service''s write of a taken key is a plain conflict, as before'
);

-- ---------------------------------------------------------------------------
-- 3. One's own card: only what the app writes about oneself
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ update profiles set full_name = 'Айгуль Новая pgtap-074', position = 'Продавец', aliases = array['Айка'], availability = 'sick'
      where id = '07400000-0000-0000-0000-0000000000a6' $$,
  'P0001', 'forbidden_field_update',
  'an employee writes neither her name, nicknames, position nor presence: no screen of hers does (D-229, 20261201110000)'
);
do $do$
declare
  c record;
begin
  for c in select * from (values
      ('created_at', 'now() - interval ''1 day'''),
      ('client_request_id', 'gen_random_uuid()'),
      ('telegram_chat_id', '42'),
      ('settings', '''{"x": 1}''::jsonb'),
      ('away_until', 'now() + interval ''1 hour'''),
      ('avatar_url', '''https://x.supabase.co/storage/v1/object/public/avatars/a/b.jpg'''),
      ('role', '''manager'''),
      ('is_active', 'false'),
      ('department_id', '''07400000-0000-0000-0000-0000000000d2'''),
      ('manager_id', '''07400000-0000-0000-0000-0000000000a2'''),
      ('streak_count', '9'),
      ('streak_updated_at', 'now()'),
      ('company_id', '''07400000-0000-0000-0000-000000000b00'''),
      ('id', 'gen_random_uuid()')) x(col, val)
  loop
    begin
      execute format('update profiles set %I = %s where id = %L', c.col, c.val, '07400000-0000-0000-0000-0000000000a6');
      insert into r074col values (c.col, 'written');
    exception when others then
      insert into r074col values (c.col, sqlstate || ':' || sqlerrm);
    end;
  end loop;
end
$do$;
reset role;
select is(
  (select array_agg(col order by col) from r074col where outcome <> 'P0001:forbidden_field_update'),
  null::text[],
  'every other column of her own card is refused: forbidden_field_update'
);
select is(
  (select count(*)::int from r074col),
  14,
  'all fourteen were tried'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000ab","role":"authenticated"}';
select lives_ok(
  $$ update profiles set away_until = now() + interval '1 hour',
                         avatar_url = 'https://x.supabase.co/storage/v1/object/public/avatars/07400000-0000-0000-0000-000000000a00/10000000-0000-4000-8000-000000000074.jpg'
      where id = '07400000-0000-0000-0000-0000000000ab' $$,
  'the secretary writes «не на месте до» and her photo'
);
select throws_ok(
  $$ update profiles set settings = '{"x": 1}' where id = '07400000-0000-0000-0000-0000000000ab' $$,
  'P0001', 'forbidden_field_update', 'not her settings'
);
select throws_ok(
  $$ update profiles set telegram_chat_id = 7 where id = '07400000-0000-0000-0000-0000000000a6' $$,
  'P0001', 'forbidden_field_update', 'nor anything of the kind on a card she keeps'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ update profiles set position = 'Основатель' where id = '07400000-0000-0000-0000-0000000000a1' $$,
  'the director writes his own position'
);
select throws_ok(
  $$ update profiles set created_at = now() - interval '1 year' where id = '07400000-0000-0000-0000-0000000000a1' $$,
  'P0001', 'forbidden_field_update', 'not his created_at'
);
select throws_ok(
  $$ update profiles set client_request_id = gen_random_uuid() where id = '07400000-0000-0000-0000-0000000000a6' $$,
  'P0001', 'forbidden_field_update', 'nor anybody''s key of creation'
);
reset role;
select is(
  (select array[p.full_name, p.position, p.availability::text, coalesce(p.telegram_chat_id::text, '-'), p.settings::text]
     from profiles p where p.id = '07400000-0000-0000-0000-0000000000a6'),
  array['Айгуль pgtap-074', null, 'active', '-', '{}'],
  'her card holds nothing she wrote herself'
);
set local request.jwt.claims = '{}';
update profiles set availability = 'active' where id = '07400000-0000-0000-0000-0000000000a6';

-- ---------------------------------------------------------------------------
-- 4. Points for delegated work: whoever did it
-- ---------------------------------------------------------------------------
-- a chain of three: the director → M1 → M2 → E2
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 's1', delegate_task('07400000-0000-0000-0000-000000000201', '07400000-0000-0000-0000-0000000000a3') $$,
  'M1 delegates the director''s task to M2'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 's2', delegate_task((select (r->>'child_task_id')::uuid from r074 where k = 's1'), '07400000-0000-0000-0000-0000000000a7') $$,
  'M2 delegates on to E2'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 's2'), 'accepted');
     select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 's2'), 'pending_review') $$,
  'E2 takes it at once and hands it in'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 's2'), 'done') $$,
  'M2 accepts; his task goes up'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 's1'), 'done') $$,
  'M1 accepts; his task goes up'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07400000-0000-0000-0000-000000000201', 'done') $$,
  'the director accepts'
);
reset role;
select is(
  (select array_agg(p.full_name || ':' || t.rule_code || ':' || t.amount order by p.full_name, t.rule_code)
     from point_transactions t join profiles p on p.id = t.user_id
    where t.task_id in ('07400000-0000-0000-0000-000000000201',
                        (select (r->>'child_task_id')::uuid from r074 where k = 's1'),
                        (select (r->>'child_task_id')::uuid from r074 where k = 's2'))),
  array['Данияр pgtap-074:early:5', 'Данияр pgtap-074:quick_accept:1'],
  'only the last link is paid: no «быстро принял», no «досрочно» for the heads who passed it down'
);
select is(
  (select array_agg(t.status::text order by t.created_at) from tasks t
    where t.id in ('07400000-0000-0000-0000-000000000201',
                   (select (r->>'child_task_id')::uuid from r074 where k = 's1'),
                   (select (r->>'child_task_id')::uuid from r074 where k = 's2'))),
  array['done', 'done', 'done'],
  'the whole chain is accepted'
);
-- late: the holder answers for the deadline
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 'late', delegate_task('07400000-0000-0000-0000-000000000202', '07400000-0000-0000-0000-0000000000a6') $$,
  'M1 delegates a task already late'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'late'), 'accepted');
     select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'late'), 'pending_review') $$,
  'E1 hands it in, late'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'late'), 'done') $$,
  'M1 accepts'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07400000-0000-0000-0000-000000000202', 'done') $$,
  'the director accepts'
);
reset role;
select is(
  (select array_agg(p.full_name || ':' || t.rule_code || ':' || t.amount order by p.full_name, t.rule_code)
     from point_transactions t join profiles p on p.id = t.user_id
    where t.task_id in ('07400000-0000-0000-0000-000000000202', (select (r->>'child_task_id')::uuid from r074 where k = 'late'))),
  array['Айгуль pgtap-074:late:-5', 'Айгуль pgtap-074:quick_accept:1', 'Марат pgtap-074:late:-5'],
  'the late one stays on the head too: he answers for the deadline'
);
-- recalled, then done by the head himself: paid as before
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 'own', delegate_task('07400000-0000-0000-0000-000000000203', '07400000-0000-0000-0000-0000000000a6');
     select revoke_task((select (r->>'child_task_id')::uuid from r074 where k = 'own'));
     select transition_task('07400000-0000-0000-0000-000000000203', 'pending_review') $$,
  'M1 delegates, recalls the subtask, does the work himself and hands it in'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07400000-0000-0000-0000-000000000203', 'done') $$,
  'the director accepts'
);
reset role;
select is(
  (select array_agg(t.rule_code || ':' || t.amount) from point_transactions t
    where t.task_id = '07400000-0000-0000-0000-000000000203' and t.user_id = '07400000-0000-0000-0000-0000000000a2'),
  array['early:5'],
  'his own work is paid'
);
-- the rating's «в срок»: no echo either
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(
  (select array[r.on_time_pct::text] from fn_rating(now() - interval '1 day', now() + interval '1 day') r
    where r.user_id = '07400000-0000-0000-0000-0000000000a2'),
  array['100'],
  '«в срок» of M1 counts his own work only (with the echoes it would be 67)'
);
select is(
  (select array[r.on_time_pct::text] from fn_rating(now() - interval '1 day', now() + interval '1 day') r
    where r.user_id = '07400000-0000-0000-0000-0000000000a3'),
  array[null::text],
  'M2 handed in nothing of his own'
);
reset role;
select is(
  (select count(*)::int from tv_events e
    where e.task_id = '07400000-0000-0000-0000-000000000201' and e.kind = 'task_accepted'),
  0,
  'passing it down is no «В работе» of the head on the wall'
);

-- (а) the person handed in; the holder does not hand in over it. (в) He accepts it: his task goes
-- up by itself, the person is paid, he is not
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 'wait', delegate_task('07400000-0000-0000-0000-000000000204', '07400000-0000-0000-0000-0000000000a6') $$,
  'M1 delegates to E1'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'wait'), 'accepted');
     select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'wait'), 'pending_review', '{"report": {"text": "сделала"}}'::jsonb) $$,
  'E1 takes it and hands it in'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ select transition_task('07400000-0000-0000-0000-000000000204', 'pending_review') $$,
  'P0001', 'subtask_waits', 'the holder does not hand in over the work waiting on his desk'
);
select throws_ok(
  $$ update tasks set status = 'pending_review' where id = '07400000-0000-0000-0000-000000000204' $$,
  'P0001', 'subtask_waits', 'nor by a direct update'
);
reset role;
select is(
  (select array[p.status::text, c.status::text] from tasks p, tasks c
    where p.id = '07400000-0000-0000-0000-000000000204' and c.id = (select (r->>'child_task_id')::uuid from r074 where k = 'wait')),
  array['accepted', 'pending_review'],
  'nothing moved'
);
-- the person's own and a head beside do not accept it either
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ update tasks set status = 'done' where id = (select (r->>'child_task_id')::uuid from r074 where k = 'wait') $$,
  'P0001', 'invalid_transition', 'the person does not accept her own subtask straight'
);
select throws_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'wait'), 'done') $$,
  'P0001', 'invalid_transition', 'nor through transition_task'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'wait'), 'done') $$,
  'P0001', 'invalid_transition', 'nor a head who does not run it'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'wait'), 'done') $$,
  'M1 accepts her work: his task goes up by itself'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07400000-0000-0000-0000-000000000204', 'done') $$,
  'the director accepts it'
);
reset role;
select is(
  (select array_agg(t.user_id::text || ':' || t.rule_code || ':' || t.amount order by t.user_id, t.rule_code)
     from point_transactions t
    where t.task_id in ('07400000-0000-0000-0000-000000000204', (select (r->>'child_task_id')::uuid from r074 where k = 'wait'))),
  array['07400000-0000-0000-0000-0000000000a6:early:5', '07400000-0000-0000-0000-0000000000a6:quick_accept:1'],
  'her work is paid to her; the holder takes nothing for it'
);
-- (б) returned for rework, he does it himself: paid as before
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 'back', delegate_task('07400000-0000-0000-0000-000000000206', '07400000-0000-0000-0000-0000000000a6') $$,
  'M1 delegates to E1'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'back'), 'accepted');
     select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'back'), 'pending_review') $$,
  'E1 hands it in'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'back'), 'rework', '{"comment": "не то"}'::jsonb);
     select transition_task('07400000-0000-0000-0000-000000000206', 'pending_review') $$,
  'M1 returns it for rework and hands in his own: a subtask in work does not stop him'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07400000-0000-0000-0000-000000000206', 'done') $$,
  'the director accepts it'
);
reset role;
select is(
  (select array[(select array_agg(t.user_id::text || ':' || t.rule_code || ':' || t.amount order by t.user_id, t.rule_code)
                   from point_transactions t
                  where t.task_id in ('07400000-0000-0000-0000-000000000206', (select (r->>'child_task_id')::uuid from r074 where k = 'back')))::text,
                (select c.status::text from tasks c where c.id = (select (r->>'child_task_id')::uuid from r074 where k = 'back'))]),
  array['{07400000-0000-0000-0000-0000000000a2:early:5,07400000-0000-0000-0000-0000000000a6:quick_accept:1}', 'revoked'],
  'his own work is paid to him; the subtask in rework goes with the accepted order'
);
select is(
  (select array[task_streak_of('07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a2'), p.streak_count]
     from profiles p where p.id = '07400000-0000-0000-0000-0000000000a2'),
  array[2, 2],
  'his streak counts his own hand-ins only — the echoes (one of them late) are not his'
);
-- (г) the two crossed: he handed in first, the person after — nobody is paid for the deadline
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 'cross', delegate_task('07400000-0000-0000-0000-000000000207', '07400000-0000-0000-0000-0000000000a7') $$,
  'M1 delegates to E2'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'cross'), 'accepted') $$,
  'E2 takes it'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07400000-0000-0000-0000-000000000207', 'pending_review') $$,
  'M1 hands in his own while the subtask is in work'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'cross'), 'pending_review') $$,
  'E2 hands his in after him'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07400000-0000-0000-0000-000000000207', 'done') $$,
  'the director accepts M1''s task'
);
reset role;
select is(
  (select array[(select count(*) from point_transactions t
                  where t.rule_code in ('early', 'on_time')
                    and t.task_id in ('07400000-0000-0000-0000-000000000207', (select (r->>'child_task_id')::uuid from r074 where k = 'cross')))::text,
                (select c.status::text from tasks c where c.id = (select (r->>'child_task_id')::uuid from r074 where k = 'cross'))]),
  array['0', 'revoked'],
  'nobody is paid for the deadline; the subtask is recalled'
);

-- an order recalled and given again is the same order: «быстро принял» is paid once
set local role authenticated;
do $do$
declare
  i    int;
  v_id uuid;
begin
  for i in 1..3 loop
    perform set_config('request.jwt.claims', '{"sub":"07400000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
    insert into tasks (company_id, author_id, assignee_id, title, status, deadline)
    values ('07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a3', '07400000-0000-0000-0000-0000000000a7',
            'Круг pgtap-074', 'sent', now() + interval '3 day')
    returning id into v_id;
    insert into r074 values ('loop' || i, jsonb_build_object('id', v_id));
    perform set_config('request.jwt.claims', '{"sub":"07400000-0000-0000-0000-0000000000a7","role":"authenticated"}', true);
    perform transition_task(v_id, 'accepted');
    perform set_config('request.jwt.claims', '{"sub":"07400000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
    perform revoke_task(v_id);
  end loop;
  for i in 1..3 loop
    perform set_config('request.jwt.claims', '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
    v_id := (delegate_task('07400000-0000-0000-0000-000000000205', '07400000-0000-0000-0000-0000000000a3') ->> 'child_task_id')::uuid;
    insert into r074 values ('dlg' || i, jsonb_build_object('id', v_id));
    perform set_config('request.jwt.claims', '{"sub":"07400000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
    perform transition_task(v_id, 'accepted');
    perform set_config('request.jwt.claims', '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
    perform revoke_task(v_id);
  end loop;
end
$do$;
reset role;
select is(
  (select array_agg(t.user_id::text || ':' || t.rule_code || ':' || t.amount order by t.user_id)
     from point_transactions t
    where t.task_id in (select (r->>'id')::uuid from r074 where k like 'loop%' or k like 'dlg%')
       or t.task_id = '07400000-0000-0000-0000-000000000205'),
  array['07400000-0000-0000-0000-0000000000a3:quick_accept:1', '07400000-0000-0000-0000-0000000000a7:quick_accept:1'],
  'three rounds of giving, taking and recalling — by hand and by «Делегировать» — pay «быстро принял» once each'
);
select is(
  (select count(*)::int from point_transactions t
    where t.amount < 0 and t.task_id in (select (r->>'id')::uuid from r074 where k like 'loop%' or k like 'dlg%')),
  0,
  'and nothing is taken back'
);
-- refused by the person instead of recalled by the head: the same order too
set local role authenticated;
do $do$
declare
  i    int;
  v_id uuid;
begin
  for i in 1..3 loop
    perform set_config('request.jwt.claims', '{"sub":"07400000-0000-0000-0000-0000000000a0","role":"authenticated"}', true);
    insert into tasks (company_id, author_id, assignee_id, title, status, deadline)
    values ('07400000-0000-0000-0000-000000000a00', '07400000-0000-0000-0000-0000000000a0', '07400000-0000-0000-0000-0000000000a6',
            'Отказ pgtap-074', 'sent', now() + interval '3 day')
    returning id into v_id;
    insert into r074 values ('dec' || i, jsonb_build_object('id', v_id));
    perform set_config('request.jwt.claims', '{"sub":"07400000-0000-0000-0000-0000000000a6","role":"authenticated"}', true);
    perform transition_task(v_id, 'accepted');
    perform transition_task(v_id, 'declined', '{"reason": "не могу"}'::jsonb);
  end loop;
end
$do$;
reset role;
select is(
  (select count(*)::int from point_transactions t
    where t.rule_code = 'quick_accept' and t.task_id in (select (r->>'id')::uuid from r074 where k like 'dec%')),
  1,
  'three rounds of taking and refusing pay «быстро принял» once'
);
-- (д) an empty hand-in waiting on his desk: he recalls it and does the work himself — the person
-- is paid nothing, nobody is written as its acceptor, no «Принято» goes to him
set local role authenticated;
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r074 select 'empty', delegate_task('07400000-0000-0000-0000-000000000208', '07400000-0000-0000-0000-0000000000a7') $$,
  'M1 delegates to E2'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'empty'), 'accepted');
     select transition_task((select (r->>'child_task_id')::uuid from r074 where k = 'empty'), 'pending_review') $$,
  'E2 takes it and hands it in at once, empty'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ select transition_task('07400000-0000-0000-0000-000000000208', 'pending_review', '{"report": {"text": "сделал сам"}}'::jsonb) $$,
  'P0001', 'subtask_waits', 'M1 cannot hand in over it'
);
select lives_ok(
  $$ select revoke_task((select (r->>'child_task_id')::uuid from r074 where k = 'empty'));
     select transition_task('07400000-0000-0000-0000-000000000208', 'pending_review', '{"report": {"text": "сделал сам"}}'::jsonb) $$,
  'he recalls it and hands in his own'
);
set local request.jwt.claims = '{"sub":"07400000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07400000-0000-0000-0000-000000000208', 'done') $$,
  'the director accepts it'
);
reset role;
select is(
  (select array[(select array_agg(t.user_id::text || ':' || t.rule_code || ':' || t.amount order by t.user_id)
                   from point_transactions t
                  where t.task_id in ('07400000-0000-0000-0000-000000000208', (select (r->>'child_task_id')::uuid from r074 where k = 'empty')))::text,
                (select c.status::text from tasks c where c.id = (select (r->>'child_task_id')::uuid from r074 where k = 'empty')),
                (select count(*) from task_messages m
                  where m.task_id = (select (r->>'child_task_id')::uuid from r074 where k = 'empty')
                    and m.type = 'status_change' and m.meta->>'new_status' = 'done')::text,
                (select count(*) from notification_deliveries d
                  where d.task_id = (select (r->>'child_task_id')::uuid from r074 where k = 'empty') and d.event_kind = 'done')::text]),
  array['{07400000-0000-0000-0000-0000000000a2:early:5,07400000-0000-0000-0000-0000000000a7:quick_accept:1}', 'revoked', '0', '0'],
  'his own work is his; the empty hand-in is paid nothing for its deadline (its «быстро принял» — a new order taken at once), accepted by nobody, no «Принято» pushed'
);

-- ---------------------------------------------------------------------------
-- 5. The export and the indexes
-- ---------------------------------------------------------------------------
select ok(
  ops.export_tables() @> array['profile_phones']
  and not (ops.export_tables() && array['task_pass_marks', 'tv_pairings', 'tv_pair_attempts']),
  'the export knows the phones; the wall''s pairings (hashes) and a pass in progress stay out'
);
select is_empty(
  $$select c.relname
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r'
       and not (c.relname = any(ops.export_tables()))
       and c.relname not in ('notes', 'mind_boards', 'login_codes', 'login_attempts', 'tv_pairings', 'tv_pair_attempts',
                             'push_subscriptions', 'notification_deliveries', 'task_pass_marks')$$,
  'every public table is exported or named as left out'
);
select is_empty(
  $$select c.conrelid::regclass::text, a.attname
      from pg_constraint c
      join pg_namespace n on n.oid = c.connamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and n.nspname = 'public'
       and c.confrelid in ('public.companies'::regclass, 'public.profiles'::regclass)
       and not exists (select 1 from pg_index i
                        where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1] and i.indpred is null)$$,
  'every foreign key to companies and profiles has a plain index'
);

select * from finish();
rollback;
