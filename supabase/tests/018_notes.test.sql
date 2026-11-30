-- Заметки директора (наряд 012A, D-75): confirm_voice_batch пишет `note`,
-- идемпотентность держится, чужую заметку не видит и не правит никто.
begin;
select plan(12);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0180c000-0000-0000-0000-000000000000', 'pgtap-018 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-018-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0180a000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000002', '0180a000-0000-0000-0000-000000000003',
                    '0180a000-0000-0000-0000-000000000004', '0180a000-0000-0000-0000-000000000005', '0180a000-0000-0000-0000-000000000006',
                    '0180a000-0000-0000-0000-000000000007', '0180a000-0000-0000-0000-000000000008', '0180a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0180a000-0000-0000-0000-000000000001', '0180c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0180a000-0000-0000-0000-000000000002', '0180c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0180a000-0000-0000-0000-000000000003', '0180c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0180a000-0000-0000-0000-000000000004', '0180c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0180a000-0000-0000-0000-000000000005', '0180c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0180a000-0000-0000-0000-000000000006', '0180c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0180a000-0000-0000-0000-000000000007', '0180c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0180a000-0000-0000-0000-000000000008', '0180c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0180a000-0000-0000-0000-000000000009', '0180c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0180d000-0000-0000-0000-000000000001', '0180c000-0000-0000-0000-000000000000', 'Продажи', '0180a000-0000-0000-0000-000000000002', null),
  ('0180d000-0000-0000-0000-000000000002', '0180c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0180a000-0000-0000-0000-000000000002'::uuid, '0180d000-0000-0000-0000-000000000001'::uuid),
               ('0180a000-0000-0000-0000-000000000007'::uuid, '0180d000-0000-0000-0000-000000000001'::uuid),
               ('0180a000-0000-0000-0000-000000000003'::uuid, '0180d000-0000-0000-0000-000000000002'::uuid),
               ('0180a000-0000-0000-0000-000000000008'::uuid, '0180d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0180b000-0000-0000-0000-000000000001', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0180b000-0000-0000-0000-000000000002', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0180b000-0000-0000-0000-000000000010', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0180b000-0000-0000-0000-000000000003', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0180b000-0000-0000-0000-000000000004', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0180b000-0000-0000-0000-000000000005', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0180b000-0000-0000-0000-000000000006', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0180b000-0000-0000-0000-000000000007', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0180b000-0000-0000-0000-000000000008', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0180b000-0000-0000-0000-000000000009', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0180c000-0000-0000-0000-000000000000', '0180b000-0000-0000-0000-000000000002', '0180a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0180c000-0000-0000-0000-000000000000', '0180b000-0000-0000-0000-000000000008', '0180a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0180e000-0000-0000-0000-000000000001', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', '0180c000-0000-0000-0000-000000000000/0180a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0180e000-0000-0000-0000-000000000001', '0180a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0180f000-0000-0000-0000-000000000001', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('01809000-0000-0000-0000-000000000001', '0180c000-0000-0000-0000-000000000000', '0180a000-0000-0000-0000-000000000001', 'parsed', '0180c000-0000-0000-0000-000000000000/0180a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- the director keeps live notes on dev: the file counts the notes this transaction wrote
-- (created_at = now()), and «nobody else sees» is asked of every note of the director.
-- A row count of an update is kept in `changed`: a data-modifying WITH cannot sit inside an expression
create temp table changed (step text primary key, n bigint);
grant all on changed to public;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0180a000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- 1. «запиши мысль …» -> одна строка в notes, сырой транскрипт рядом с текстом
-- ---------------------------------------------------------------------------
create temp table note_run as
select confirm_voice_batch(
  payload := '{
    "source": "voice",
    "transcript": "запиши мысль идея акция для Альфы",
    "confirmed_entities": [
      {"kind":"note","text":"Идея: акция для Альфы","source_span":"идея акция для Альфы"}
    ]
  }'::jsonb,
  client_request_id := '4a000000-0000-0000-0000-000000000001'::uuid,
  p_now := '2026-09-10T05:00:00Z'::timestamptz
) as r;

select is(jsonb_array_length((select r->'note_ids' from note_run)), 1,
          'one note came back from the batch');
select is((select count(*) from notes where created_at = now()), 1::bigint, 'and one note lies in the table');
select is(
  (select raw_transcript from notes
    where id = (select (r->'note_ids'->>0)::uuid from note_run)),
  'запиши мысль идея акция для Альфы',
  'the note keeps what STT heard, next to the text'
);

-- ---------------------------------------------------------------------------
-- 2. Тот же client_request_id ничего не создаёт
-- ---------------------------------------------------------------------------
create temp table note_again as
select confirm_voice_batch(
  payload := '{"source":"voice","transcript":"повтор","confirmed_entities":[
      {"kind":"note","text":"Дубль","source_span":"дубль"}]}'::jsonb,
  client_request_id := '4a000000-0000-0000-0000-000000000001'::uuid,
  p_now := '2026-09-10T05:00:00Z'::timestamptz
) as r;

select is((select r->>'duplicate' from note_again), 'true', 'the replay is flagged as a duplicate');
select is((select count(*) from notes where created_at = now()), 1::bigint, 'and it created no second note');

-- ---------------------------------------------------------------------------
-- 3. Приватность по автору: заметку директора не видит никто (D-75 §2)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0180a000-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*) from notes where user_id = '0180a000-0000-0000-0000-000000000001'), 0::bigint, 'the manager sees no note of the director');

set local request.jwt.claims = '{"sub":"0180a000-0000-0000-0000-000000000005","role":"authenticated"}';
select is((select count(*) from notes where user_id = '0180a000-0000-0000-0000-000000000001'), 0::bigint, 'the employee sees no note of the director');

set local request.jwt.claims = '{"sub":"0180a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select count(*) from notes where user_id = '0180a000-0000-0000-0000-000000000001'), 0::bigint, 'the kiosk sees no note of the director');

-- ---------------------------------------------------------------------------
-- 4. «Поручить»: batch с note_id помечает заметку конвертированной (D-75 §5)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0180a000-0000-0000-0000-000000000001","role":"authenticated"}';

create temp table convert_run as
select confirm_voice_batch(
  payload := ('{
    "source": "typed",
    "transcript": "Идея: акция для Альфы",
    "note_id": "' || (select (r->'note_ids'->>0)::uuid from note_run) || '",
    "confirmed_entities": [
      {"kind":"task","assignee_id":"0180a000-0000-0000-0000-000000000007","group_id":null,
       "title":"Идея: акция для Альфы","body":null,
       "deadline_iso":null,"priority":"normal","scheduled_send_at":null}
    ]
  }')::jsonb,
  client_request_id := '4a000000-0000-0000-0000-000000000002'::uuid,
  p_now := '2026-09-10T05:00:00Z'::timestamptz
) as r;

select is(
  (select converted_task_id from notes
    where id = (select (r->'note_ids'->>0)::uuid from note_run)),
  (select (r->'task_ids'->>0)::uuid from convert_run),
  'the note points at the task it became'
);
select ok(
  (select converted_at is not null from notes
    where id = (select (r->'note_ids'->>0)::uuid from note_run)),
  'and it is marked converted'
);

-- ---------------------------------------------------------------------------
-- 5. Мягкое удаление: свою заметку директор гасит, чужую менеджер не трогает
-- ---------------------------------------------------------------------------
with gone as (
  update notes set deleted_at = now()
   where id = (select (r->'note_ids'->>0)::uuid from note_run)
   returning 1)
insert into changed select 'director', count(*) from gone;
select is((select n from changed where step = 'director'), 1::bigint, 'the director soft-deletes his own note');

set local request.jwt.claims = '{"sub":"0180a000-0000-0000-0000-000000000002","role":"authenticated"}';
with gone as (
  update notes set deleted_at = now()
   where id = (select (r->'note_ids'->>0)::uuid from note_run)
   returning 1)
insert into changed select 'manager', count(*) from gone;
select is((select n from changed where step = 'manager'), 0::bigint, 'the manager cannot touch it');

set local role postgres;
select * from finish();
rollback;
