-- Стена v3 (D-120): дела карточками с хронологией и рейтинг человека.
-- Хронология — вид и время, без слов; отказ, «Настоять» и комментарий к доработке на стену
-- не выходят (D-45); ответ директора живёт в строке вопроса. Рейтинг — для любого места
-- (не только топ-5, как было через fn_rating), но место — только из первой пятёрки; гостю
-- рейтинга нет (D-33). Хелпер истории напрямую не вызывается никем.
-- Фикстуры — копия supabase/seed.sql ниже: директор …0001, киоск …0004, Марат …0007; люди рейтинга
-- …0002, …0003, …0005, …0006, …0008. На dev роли дрейфуют — прибиваем их здесь.
begin;
select plan(25);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0330c000-0000-0000-0000-000000000000', 'pgtap-033 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-033-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0330a000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000002', '0330a000-0000-0000-0000-000000000003',
                    '0330a000-0000-0000-0000-000000000004', '0330a000-0000-0000-0000-000000000005', '0330a000-0000-0000-0000-000000000006',
                    '0330a000-0000-0000-0000-000000000007', '0330a000-0000-0000-0000-000000000008', '0330a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0330a000-0000-0000-0000-000000000001', '0330c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0330a000-0000-0000-0000-000000000002', '0330c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0330a000-0000-0000-0000-000000000003', '0330c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0330a000-0000-0000-0000-000000000004', '0330c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0330a000-0000-0000-0000-000000000005', '0330c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0330a000-0000-0000-0000-000000000006', '0330c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0330a000-0000-0000-0000-000000000007', '0330c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0330a000-0000-0000-0000-000000000008', '0330c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0330a000-0000-0000-0000-000000000009', '0330c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0330d000-0000-0000-0000-000000000001', '0330c000-0000-0000-0000-000000000000', 'Продажи', '0330a000-0000-0000-0000-000000000002', null),
  ('0330d000-0000-0000-0000-000000000002', '0330c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0330a000-0000-0000-0000-000000000002'::uuid, '0330d000-0000-0000-0000-000000000001'::uuid),
               ('0330a000-0000-0000-0000-000000000007'::uuid, '0330d000-0000-0000-0000-000000000001'::uuid),
               ('0330a000-0000-0000-0000-000000000003'::uuid, '0330d000-0000-0000-0000-000000000002'::uuid),
               ('0330a000-0000-0000-0000-000000000008'::uuid, '0330d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0330b000-0000-0000-0000-000000000001', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0330b000-0000-0000-0000-000000000002', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0330b000-0000-0000-0000-000000000010', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0330b000-0000-0000-0000-000000000003', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0330b000-0000-0000-0000-000000000004', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0330b000-0000-0000-0000-000000000005', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0330b000-0000-0000-0000-000000000006', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0330b000-0000-0000-0000-000000000007', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0330b000-0000-0000-0000-000000000008', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0330b000-0000-0000-0000-000000000009', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0330c000-0000-0000-0000-000000000000', '0330b000-0000-0000-0000-000000000002', '0330a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0330c000-0000-0000-0000-000000000000', '0330b000-0000-0000-0000-000000000008', '0330a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0330e000-0000-0000-0000-000000000001', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', '0330c000-0000-0000-0000-000000000000/0330a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0330e000-0000-0000-0000-000000000001', '0330a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0330f000-0000-0000-0000-000000000001', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('03309000-0000-0000-0000-000000000001', '0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001', 'parsed', '0330c000-0000-0000-0000-000000000000/0330a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- ---------------------------------------------------------------------------
-- 0. Сцена: очки включены, люди рейтинга на местах, два дела Марата
-- ---------------------------------------------------------------------------
set local role postgres;
set local request.jwt.claims = '{}';

update companies set settings = settings || '{"points_enabled": true}'::jsonb
 where id = '0330c000-0000-0000-0000-000000000000';
update profiles set role = 'employee', is_active = true
 where id in ('0330a000-0000-0000-0000-000000000007', '0330a000-0000-0000-0000-000000000005',
              '0330a000-0000-0000-0000-000000000006', '0330a000-0000-0000-0000-000000000008');
update profiles set is_active = true
 where id in ('0330a000-0000-0000-0000-000000000002', '0330a000-0000-0000-0000-000000000003');

-- A: вся жизнь дела; срок в далёком прошлом — чтобы оба дела стояли первыми из двенадцати
insert into tasks (company_id, author_id, assignee_id, title, status, deadline, source)
values ('0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001',
        '0330a000-0000-0000-0000-000000000007', 'Стена v3: история', 'sent',
        now() - interval '1000 days', 'voice');
-- B: отказ и «Настоять» — на стене только «поставлена»
insert into tasks (company_id, author_id, assignee_id, title, status, deadline)
values ('0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000001',
        '0330a000-0000-0000-0000-000000000007', 'Стена v3: отказ', 'sent',
        now() - interval '999 days');

create temp table story_tasks as
  select id, title from tasks where title in ('Стена v3: история', 'Стена v3: отказ');
grant select on story_tasks to authenticated;

-- A: увидел, принял, спросил, директор ответил, фото, сдал с фото, вернули с комментарием
update notification_deliveries set seen_at = now()
 where task_id = (select id from story_tasks where title = 'Стена v3: история')
   and event_kind = 'task_sent';
update tasks set status = 'accepted' where title = 'Стена v3: история';
insert into task_messages (company_id, task_id, sender_id, type, content, meta)
select '0330c000-0000-0000-0000-000000000000', id, '0330a000-0000-0000-0000-000000000007',
       'text', 'Какой объём?', '{"is_question": true}'::jsonb
  from story_tasks where title = 'Стена v3: история';
insert into task_messages (company_id, task_id, sender_id, type, content)
select '0330c000-0000-0000-0000-000000000000', id, '0330a000-0000-0000-0000-000000000001',
       'text', 'Весь этаж'
  from story_tasks where title = 'Стена v3: история';
insert into task_messages (company_id, task_id, sender_id, type, file_path)
select '0330c000-0000-0000-0000-000000000000', id, '0330a000-0000-0000-0000-000000000007',
       'photo', 'x/photo.jpg'
  from story_tasks where title = 'Стена v3: история';
update tasks set status = 'pending_review' where title = 'Стена v3: история';
insert into task_messages (company_id, task_id, sender_id, type, file_path, meta)
select '0330c000-0000-0000-0000-000000000000', id, '0330a000-0000-0000-0000-000000000007',
       'photo', 'x/report.jpg', '{"report": true}'::jsonb
  from story_tasks where title = 'Стена v3: история';
update tasks set status = 'rework' where title = 'Стена v3: история';
insert into task_messages (company_id, task_id, sender_id, type, content, meta)
select '0330c000-0000-0000-0000-000000000000', id, '0330a000-0000-0000-0000-000000000001',
       'text', 'Переделать фасад', '{"rework_comment": true}'::jsonb
  from story_tasks where title = 'Стена v3: история';

-- B: «Не могу» с причиной, директор настоял
update tasks set status = 'declined' where title = 'Стена v3: отказ';
insert into task_messages (company_id, task_id, sender_id, type, content, meta)
select '0330c000-0000-0000-0000-000000000000', id, '0330a000-0000-0000-0000-000000000007',
       'text', 'Нет машины', '{"decline_reason": true}'::jsonb
  from story_tasks where title = 'Стена v3: отказ';
update tasks set status = 'sent' where title = 'Стена v3: отказ';

-- очки: 10 три недели назад, 1 000 000 на этой неделе — Марат первый
insert into point_transactions (company_id, user_id, amount, reason, source, created_at)
values ('0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000007',
        10, 'тест стены', 'manual', now() - interval '20 days'),
       ('0330c000-0000-0000-0000-000000000000', '0330a000-0000-0000-0000-000000000007',
        1000000, 'тест стены', 'manual', now());

-- ---------------------------------------------------------------------------
-- 1. Директор ставит Марата на стену, гостя нет
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0330a000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok($$ select tv_control(p_guest => false) $$, 'no guest in the office');
select lives_ok($$ select tv_control('employee', '0330a000-0000-0000-0000-000000000007'::uuid) $$,
                'Марат on the wall');

-- киоск читает
set local request.jwt.claims = '{"sub":"0330a000-0000-0000-0000-000000000004","role":"authenticated"}';
create temp table wall as select tv_focus() as f;

create temp table story_a as
  select e
    from wall, jsonb_array_elements(wall.f->'tasks') task, jsonb_array_elements(task->'story') e
   where task->>'title' = 'Стена v3: история';

-- ---------------------------------------------------------------------------
-- 2. Хронология дела A
-- ---------------------------------------------------------------------------
select is((select task->>'source' from wall, jsonb_array_elements(wall.f->'tasks') task
            where task->>'title' = 'Стена v3: история'), 'voice', 'the card knows the order was spoken');
select ok(exists (select 1 from story_a where e->>'k' = 'posted'), 'the story starts with the order');
select ok(exists (select 1 from story_a where e->>'k' = 'seen'), 'the receipt says the person saw it');
select ok(exists (select 1 from story_a where e->>'k' = 'accepted'), 'and accepted it');
select ok(exists (select 1 from story_a where e->>'k' = 'question' and e ? 'ans'),
          'the question carries the time of its answer');
select ok(not exists (select 1 from story_a where e->>'k' = 'director'),
          'the answer itself is not a second row');
select is((select count(*)::int from story_a where e->>'k' = 'photo'), 1,
          'one photo in the thread; the report photo rides with the handover');
select is((select e->>'rep' from story_a where e->>'k' = 'review'), 'photo', 'handed over with a photo');
select ok(exists (select 1 from story_a where e->>'k' = 'again'), 'the return is «again», nothing more');
select ok(not exists (select 1 from story_a where e->>'k' = 'text'),
          'the rework comment never reaches the wall (D-45)');
select ok(not exists (select 1 from story_a where e::text ~ 'Какой|Весь|фасад'),
          'no words of the thread on the wall');

-- ---------------------------------------------------------------------------
-- 3. Дело B: отказ и «Настоять» не видны
-- ---------------------------------------------------------------------------
select is(
  (select array_agg(e->>'k')
     from wall, jsonb_array_elements(wall.f->'tasks') task, jsonb_array_elements(task->'story') e
    where task->>'title' = 'Стена v3: отказ'),
  array['posted'],
  'a declined and insisted order shows only that it was given (D-45)'
);

-- ---------------------------------------------------------------------------
-- 4. Рейтинг: место из пятёрки, недели, итоги недели
-- ---------------------------------------------------------------------------
select is((select (f->'rating'->>'rank')::int from wall), 1, 'Марат is first');
select is((select jsonb_array_length(f->'rating'->'weeks') from wall), 4, 'four weeks of points');
select ok((select (f->'rating'->'weeks'->>1)::int >= 10 from wall), 'three weeks ago lands in the second bar');
select is((select (f->'points_week')::int from wall), (select (f->'rating'->'weeks'->>3)::int from wall),
          'points_week (v2) is the last bar');
select ok((select f->'rating' ? 'done_week' and f->'rating' ? 'on_time_week' from wall),
          'the week done is counted');
select ok((select jsonb_typeof(f->'done_recent') = 'array' from wall), 'the week done comes with stories');

-- пятеро обгоняют Марата: места на стене больше нет, очки остаются
set local role postgres;
insert into point_transactions (company_id, user_id, amount, reason, source)
select '0330c000-0000-0000-0000-000000000000', p.id, 10000000, 'тест стены', 'manual'
  from profiles p
 where p.id in ('0330a000-0000-0000-0000-000000000002', '0330a000-0000-0000-0000-000000000003',
                '0330a000-0000-0000-0000-000000000005', '0330a000-0000-0000-0000-000000000006',
                '0330a000-0000-0000-0000-000000000008');
set local role authenticated;
select ok((select tv_focus()->'rating'->>'rank' is null), 'below the fifth place the wall shows no place');
select ok((select (tv_focus()->>'points_week')::int >= 1000000),
          'but the points are there for any place (the kiosk lost them in v2)');

-- ---------------------------------------------------------------------------
-- 5. Гость: ни рейтинга, ни названий; история — только виды и время
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0330a000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok($$ select tv_control(p_guest => true) $$, 'a guest walks in');
set local request.jwt.claims = '{"sub":"0330a000-0000-0000-0000-000000000004","role":"authenticated"}';
select ok((select tv_focus()->'rating' = 'null'::jsonb or not (tv_focus() ? 'rating')),
          'no rating for a guest (D-33)');

-- ---------------------------------------------------------------------------
-- 6. Хелпер истории напрямую не зовут
-- ---------------------------------------------------------------------------
select throws_ok(
  format('select tv_task_story(%L::uuid)', (select id from story_tasks where title = 'Стена v3: история')),
  '42501', null::text, 'the kiosk cannot call the story helper itself'
);

set local role postgres;
select * from finish();
rollback;
