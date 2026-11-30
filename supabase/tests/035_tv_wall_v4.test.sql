-- Стена v4 (D-123): заставка «Рейтинг», смена заставок по кругу, одно дело во весь экран.
-- Рейтинг — только первая пятёрка, только награды (не штрафы и не магазин), гостю —
-- ничего; круг выключает любой выбор руками; отказанное дело на стену не встаёт и
-- снимается со стены, если стало отказом.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, киоск …0004, Марат …0007; люди рейтинга
-- …0002, …0003, …0005, …0006, …0008. На dev роли дрейфуют — прибиваем их здесь.
begin;
select plan(32);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0350c000-0000-0000-0000-000000000000', 'pgtap-035 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-035-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0350a000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000002', '0350a000-0000-0000-0000-000000000003',
                    '0350a000-0000-0000-0000-000000000004', '0350a000-0000-0000-0000-000000000005', '0350a000-0000-0000-0000-000000000006',
                    '0350a000-0000-0000-0000-000000000007', '0350a000-0000-0000-0000-000000000008', '0350a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0350a000-0000-0000-0000-000000000001', '0350c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0350a000-0000-0000-0000-000000000002', '0350c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0350a000-0000-0000-0000-000000000003', '0350c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0350a000-0000-0000-0000-000000000004', '0350c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0350a000-0000-0000-0000-000000000005', '0350c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0350a000-0000-0000-0000-000000000006', '0350c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0350a000-0000-0000-0000-000000000007', '0350c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0350a000-0000-0000-0000-000000000008', '0350c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0350a000-0000-0000-0000-000000000009', '0350c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0350d000-0000-0000-0000-000000000001', '0350c000-0000-0000-0000-000000000000', 'Продажи', '0350a000-0000-0000-0000-000000000002', null),
  ('0350d000-0000-0000-0000-000000000002', '0350c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0350a000-0000-0000-0000-000000000002'::uuid, '0350d000-0000-0000-0000-000000000001'::uuid),
               ('0350a000-0000-0000-0000-000000000007'::uuid, '0350d000-0000-0000-0000-000000000001'::uuid),
               ('0350a000-0000-0000-0000-000000000003'::uuid, '0350d000-0000-0000-0000-000000000002'::uuid),
               ('0350a000-0000-0000-0000-000000000008'::uuid, '0350d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0350b000-0000-0000-0000-000000000001', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0350b000-0000-0000-0000-000000000002', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0350b000-0000-0000-0000-000000000010', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0350b000-0000-0000-0000-000000000003', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0350b000-0000-0000-0000-000000000004', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0350b000-0000-0000-0000-000000000005', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0350b000-0000-0000-0000-000000000006', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0350b000-0000-0000-0000-000000000007', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0350b000-0000-0000-0000-000000000008', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0350b000-0000-0000-0000-000000000009', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0350c000-0000-0000-0000-000000000000', '0350b000-0000-0000-0000-000000000002', '0350a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0350c000-0000-0000-0000-000000000000', '0350b000-0000-0000-0000-000000000008', '0350a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0350e000-0000-0000-0000-000000000001', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', '0350c000-0000-0000-0000-000000000000/0350a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0350e000-0000-0000-0000-000000000001', '0350a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0350f000-0000-0000-0000-000000000001', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('03509000-0000-0000-0000-000000000001', '0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001', 'parsed', '0350c000-0000-0000-0000-000000000000/0350a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


set local role postgres;
set local request.jwt.claims = '{}';

update companies set settings = settings || '{"points_enabled": true}'::jsonb
 where id = '0350c000-0000-0000-0000-000000000000';
update profiles set role = 'employee', is_active = true
 where id in ('0350a000-0000-0000-0000-000000000007', '0350a000-0000-0000-0000-000000000005',
              '0350a000-0000-0000-0000-000000000006', '0350a000-0000-0000-0000-000000000008');
update profiles set is_active = true
 where id in ('0350a000-0000-0000-0000-000000000002', '0350a000-0000-0000-0000-000000000003');
update tv_state set guest = false, guest_until = null
 where company_id = '0350c000-0000-0000-0000-000000000000';

-- пятеро с большими очками, Тимур (…0003) шестой с одним очком; штраф и покупка — не награды
insert into point_transactions (company_id, user_id, amount, reason, source)
select '0350c000-0000-0000-0000-000000000000', p.id, v.n, 'стена v4: награда', 'manual'
  from (values ('0350a000-0000-0000-0000-000000000002'::uuid, 1000005), ('0350a000-0000-0000-0000-000000000005'::uuid, 1000004),
               ('0350a000-0000-0000-0000-000000000006'::uuid, 1000003), ('0350a000-0000-0000-0000-000000000007'::uuid, 2000000),
               ('0350a000-0000-0000-0000-000000000008'::uuid, 1000001)) as v(id, n)
  join profiles p on p.id = v.id;
insert into point_transactions (company_id, user_id, amount, reason, source)
values ('0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000003', 1, 'стена v4: мелочь', 'manual'),
       ('0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000005', -7, 'стена v4: штраф', 'manual'),
       ('0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000006', -3, 'стена v4: покупка', 'shop_hold');

-- два дела Марата: живое и отказанное
insert into tasks (company_id, author_id, assignee_id, title, body, status, deadline, source)
values ('0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001',
        '0350a000-0000-0000-0000-000000000007', 'Стена v4: одно дело', 'Замерить окна на третьем этаже', 'sent',
        now() + interval '2 days', 'voice'),
       ('0350c000-0000-0000-0000-000000000000', '0350a000-0000-0000-0000-000000000001',
        '0350a000-0000-0000-0000-000000000007', 'Стена v4: отказ', null, 'sent', null, 'typed');
update tasks set status = 'accepted' where title = 'Стена v4: одно дело';
update tasks set status = 'declined' where title = 'Стена v4: отказ';
insert into task_messages (company_id, task_id, sender_id, type, file_path)
select company_id, id, assignee_id, 'photo', 'x/v4.jpg' from tasks where title = 'Стена v4: одно дело';

create temp table v4_tasks as select id, title from tasks where title like 'Стена v4:%';
grant select on v4_tasks to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0350a000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- 1. Заставка «Рейтинг» и её вид — тем же пультом
-- ---------------------------------------------------------------------------
select lives_ok($$ select tv_control(p_scene => 'rating') $$, 'the rating is a scene of its own');
select is((select scene from tv_state), 'rating', 'and the row says so');
select lives_ok($$ select tv_control(p_rating => 'month') $$, 'the rating counts the month');
select is((select rating_view from tv_state), 'month', 'the row keeps the month');
select is((select scene from tv_state), 'rating', 'the view did not move the scene');
select throws_ok($$ select tv_control(p_rating => 'year') $$, 'P0001', 'bad_rating', 'an unknown period is refused');

-- ---------------------------------------------------------------------------
-- 2. Круг заставок: включает переключатель, выключает любой выбор руками
-- ---------------------------------------------------------------------------
select lives_ok($$ select tv_control(p_carousel => true) $$, 'the round is switched on');
select ok((select carousel from tv_state), 'the row keeps the round');
select lives_ok($$ select tv_control(p_scene => 'clock') $$, 'a scene picked by hand');
select ok(not (select carousel from tv_state), 'stops the round');
select lives_ok($$ select tv_control(p_carousel => true) $$, 'the round again');
select lives_ok($$ select tv_control(p_clock => 'analog') $$, 'the clock style');
select ok((select carousel from tv_state), 'does not stop the round');

set local role postgres;
update tv_state set scene = 'board', carousel = false
 where company_id = '0350c000-0000-0000-0000-000000000000';
set local role authenticated;
select lives_ok($$ select tv_control(p_carousel => true) $$, 'the round over a board');
select is((select scene from tv_state), 'face', 'takes the board down: the round never stands on a board');

-- ---------------------------------------------------------------------------
-- 3. tv_rating для киоска: пятёрка, рост, награды, итог команды
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0350a000-0000-0000-0000-000000000004","role":"authenticated"}';
create temp table r as select tv_rating(false, 'week') as j;

select is((select j->'top'->0->>'id' from r), '0350a000-0000-0000-0000-000000000007', 'Марат is first');
select ok((select jsonb_array_length(j->'top') <= 5 from r), 'never more than five on the wall');
select ok(not exists (select 1 from r, jsonb_array_elements(r.j->'top') e where e->>'id' = '0350a000-0000-0000-0000-000000000003'),
          'the sixth is not on the wall (D-45)');
select ok(exists (select 1 from r, jsonb_array_elements(r.j->'awards') a where a->>'reason' = 'стена v4: награда'),
          'the latest rewards come with their reasons');
select ok(not exists (select 1 from r, jsonb_array_elements(r.j->'awards') a where (a->>'amount')::int <= 0),
          'no penalty and no shop hold among them');
select ok((select (j->'riser'->>'delta')::int > 0 from r), 'the riser grew');
select ok((select (j->'team'->>'earned')::bigint >= 5000000 from r), 'the team total counts rewards');

-- гость в кабинете — заставки нет вовсе
set local request.jwt.claims = '{"sub":"0350a000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok($$ select tv_control(p_guest => true) $$, 'a guest walks in');
set local request.jwt.claims = '{"sub":"0350a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select tv_rating(false, 'week')), '{"hidden": true}'::jsonb, 'the rating hides from a guest (D-33)');

-- ---------------------------------------------------------------------------
-- 4. Одно дело во весь экран
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0350a000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok($$ select tv_control(p_guest => false) $$, 'the guest leaves');
select lives_ok(
  format('select tv_control(''task'', null, %L::uuid)', (select id from v4_tasks where title = 'Стена v4: одно дело')),
  'the director puts one order on the wall'
);
select throws_ok(
  format('select tv_control(''task'', null, %L::uuid)', (select id from v4_tasks where title = 'Стена v4: отказ')),
  'P0001', 'bad_task', 'a declined order never goes up (D-45)'
);

set local request.jwt.claims = '{"sub":"0350a000-0000-0000-0000-000000000004","role":"authenticated"}';
create temp table f as select tv_focus() as j;
select is((select j->>'mode' from f), 'task', 'the kiosk gets one order');
select ok((select j->'task'->>'title' = 'Стена v4: одно дело' and jsonb_typeof(j->'task'->'story') = 'array'
                  and (j->'task'->'counts'->>'photos')::int = 1 from f),
          'with its title, its story and its numbers');

-- стало отказом, пока стоит, — стена возвращается в эфир
set local role postgres;
set local request.jwt.claims = '{}';
update tasks set status = 'declined' where title = 'Стена v4: одно дело';
set local role authenticated;
set local request.jwt.claims = '{"sub":"0350a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select tv_focus()->>'mode'), 'ether', 'declined while on the wall — the ether is back');

-- ---------------------------------------------------------------------------
-- 5. Очки выключены — заставки нет; сотрудник заставку не зовёт
-- ---------------------------------------------------------------------------
set local role postgres;
update companies set settings = settings || '{"points_enabled": false}'::jsonb
 where id = '0350c000-0000-0000-0000-000000000000';
set local role authenticated;
select is((select tv_rating(false, 'week')->>'enabled'), 'false', 'no points — no rating scene');

set local request.jwt.claims = '{"sub":"0350a000-0000-0000-0000-000000000007","role":"authenticated"}';
select throws_ok($$ select tv_rating() $$, 'P0001', 'forbidden', 'an employee does not call the wall''s rating');

set local role postgres;
select * from finish();
rollback;
