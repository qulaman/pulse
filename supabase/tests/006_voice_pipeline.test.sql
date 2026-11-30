-- Voice pipeline: RLS of the staging tables, the `voice` bucket and
-- confirm_voice_batch (idempotency, multi-assignee copies, quiet hours, G.22).
begin;
select plan(22);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0060c000-0000-0000-0000-000000000000', 'pgtap-006 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-006-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0060a000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000002', '0060a000-0000-0000-0000-000000000003',
                    '0060a000-0000-0000-0000-000000000004', '0060a000-0000-0000-0000-000000000005', '0060a000-0000-0000-0000-000000000006',
                    '0060a000-0000-0000-0000-000000000007', '0060a000-0000-0000-0000-000000000008', '0060a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0060a000-0000-0000-0000-000000000001', '0060c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0060a000-0000-0000-0000-000000000002', '0060c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0060a000-0000-0000-0000-000000000003', '0060c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0060a000-0000-0000-0000-000000000004', '0060c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0060a000-0000-0000-0000-000000000005', '0060c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0060a000-0000-0000-0000-000000000006', '0060c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0060a000-0000-0000-0000-000000000007', '0060c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0060a000-0000-0000-0000-000000000008', '0060c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0060a000-0000-0000-0000-000000000009', '0060c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0060d000-0000-0000-0000-000000000001', '0060c000-0000-0000-0000-000000000000', 'Продажи', '0060a000-0000-0000-0000-000000000002', null),
  ('0060d000-0000-0000-0000-000000000002', '0060c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0060a000-0000-0000-0000-000000000002'::uuid, '0060d000-0000-0000-0000-000000000001'::uuid),
               ('0060a000-0000-0000-0000-000000000007'::uuid, '0060d000-0000-0000-0000-000000000001'::uuid),
               ('0060a000-0000-0000-0000-000000000003'::uuid, '0060d000-0000-0000-0000-000000000002'::uuid),
               ('0060a000-0000-0000-0000-000000000008'::uuid, '0060d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0060b000-0000-0000-0000-000000000001', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0060b000-0000-0000-0000-000000000002', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0060b000-0000-0000-0000-000000000010', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0060b000-0000-0000-0000-000000000003', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0060b000-0000-0000-0000-000000000004', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0060b000-0000-0000-0000-000000000005', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0060b000-0000-0000-0000-000000000006', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0060b000-0000-0000-0000-000000000007', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0060b000-0000-0000-0000-000000000008', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0060b000-0000-0000-0000-000000000009', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0060c000-0000-0000-0000-000000000000', '0060b000-0000-0000-0000-000000000002', '0060a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0060c000-0000-0000-0000-000000000000', '0060b000-0000-0000-0000-000000000008', '0060a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0060e000-0000-0000-0000-000000000001', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', '0060c000-0000-0000-0000-000000000000/0060a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0060e000-0000-0000-0000-000000000001', '0060a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0060f000-0000-0000-0000-000000000001', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('00609000-0000-0000-0000-000000000001', '0060c000-0000-0000-0000-000000000000', '0060a000-0000-0000-0000-000000000001', 'parsed', '0060c000-0000-0000-0000-000000000000/0060a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------

-- the seed's voice file of Айгуль: nobody else may read it by policy
insert into storage.objects (bucket_id, name, owner, owner_id) values
  ('voice', '0060c000-0000-0000-0000-000000000000/0060a000-0000-0000-0000-000000000008/x.m4a',
   '0060a000-0000-0000-0000-000000000008', '0060a000-0000-0000-0000-000000000008');
select is(
  (select count(*) from storage.objects
    where name = '0060c000-0000-0000-0000-000000000000/0060a000-0000-0000-0000-000000000008/x.m4a'),
  1::bigint,
  'the voice file of Айгуль is in the bucket'
);

-- ---------------------------------------------------------------------------
-- An employee sees none of the director's pipeline (RLS cases 8-9)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0060a000-0000-0000-0000-000000000005","role":"authenticated"}';

select is((select count(*) from ai_logs), 0::bigint, 'employee reads no ai_logs');
select is((select count(*) from inbox_items), 0::bigint,
          'employee reads no inbox_items of the director');
select is((select count(*) from ingest_batches), 0::bigint, 'employee reads no ingest_batches');

-- somebody else's voice file: readable only through a server-issued signed URL (D-18)
select is(
  (select count(*) from storage.objects
    where name = '0060c000-0000-0000-0000-000000000000/0060a000-0000-0000-0000-000000000008/x.m4a'),
  0::bigint,
  'employee does not see the voice object of another employee'
);

-- ---------------------------------------------------------------------------
-- The director confirms a batch: 3 tasks (two of them one multi-assignee
-- phrase), 1 announcement, points and query skipped. 10:00 Aqtobe -> `sent`.
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0060a000-0000-0000-0000-000000000001","role":"authenticated"}';

create temp table confirm_run as
select confirm_voice_batch(
  payload := '{
    "source": "voice",
    "audio_path": "0060c000-0000-0000-0000-000000000000/0060a000-0000-0000-0000-000000000001/batch-1.m4a",
    "transcript": "Ерлану и Марату собрать документы, Айгуль проверить склад, всем собрание в пятницу",
    "was_edited": true,
    "edit_fields": ["deadline"],
    "parsed_entities": [],
    "inbox_id": "00609000-0000-0000-0000-000000000001",
    "confirmed_entities": [
      {"kind":"task","assignee_id":"0060a000-0000-0000-0000-000000000008","group_id":null,
       "title":"Проверить склад","body":null,
       "deadline_iso":"2026-09-12T13:00:00+05:00","priority":"high","scheduled_send_at":null},
      {"kind":"task","assignee_id":"0060a000-0000-0000-0000-000000000005","group_id":"g1",
       "title":"Собрать документы","body":"Оригиналы",
       "deadline_iso":null,"priority":"normal","scheduled_send_at":null},
      {"kind":"task","assignee_id":"0060a000-0000-0000-0000-000000000007","group_id":"g1",
       "title":"Собрать документы","body":"Оригиналы",
       "deadline_iso":null,"priority":"normal","scheduled_send_at":null},
      {"kind":"announcement","text":"В пятницу собрание в 10:00"},
      {"kind":"points","assignee_id":"0060a000-0000-0000-0000-000000000005","amount":10,
       "reason":"быстро закрыл"},
      {"kind":"query","question":"что там у Ерлана?"}
    ]
  }'::jsonb,
  client_request_id := '40000000-0000-0000-0000-000000000001'::uuid,
  p_now := '2026-09-10T05:00:00Z'::timestamptz
) as r;

select is(jsonb_array_length((select r->'task_ids' from confirm_run)), 3,
          'three tasks were created');
select is(jsonb_array_length((select r->'announcement_ids' from confirm_run)), 1,
          'one announcement was created');
select is((select r->>'duplicate' from confirm_run), 'false', 'the first call is not a duplicate');
select is((select r->>'scheduled' from confirm_run), 'false',
          '10:00 Aqtobe is inside the delivery window: nothing is scheduled');

select is(
  (select count(*) from tasks t
    where t.id::text in (select jsonb_array_elements_text(r->'task_ids') from confirm_run)
      and t.status = 'sent'),
  3::bigint,
  'all three tasks are sent'
);

-- the two copies of one phrase share a generated group_id (D-02)
select is(
  (select count(distinct t.group_id) from tasks t
    where t.id::text in (select jsonb_array_elements_text(r->'task_ids') from confirm_run)
      and t.group_id is not null),
  1::bigint,
  'the multi-assignee copies share one group_id'
);
select is(
  (select count(*) from tasks t
    where t.id::text in (select jsonb_array_elements_text(r->'task_ids') from confirm_run)
      and t.group_id is not null),
  2::bigint,
  'exactly two tasks carry that group_id'
);

-- points are off during the pilot (G.22), a question persists nothing
select is(
  (select r->'skipped' from confirm_run),
  '[{"kind":"points","reason":"points_disabled"},{"kind":"query","reason":"query_not_persisted"}]'::jsonb,
  'points and query are reported as skipped'
);

-- the edit ratio metric landed on the parse row of the same batch (D-35)
select is(
  (select jsonb_array_length(confirmed_entities) from ai_logs
    where id = '0060f000-0000-0000-0000-000000000001'),
  6,
  'ai_logs got confirmed_entities'
);
select ok(
  (select was_edited and edit_fields = '{deadline}'::text[] from ai_logs
    where id = '0060f000-0000-0000-0000-000000000001'),
  'ai_logs got was_edited and edit_fields'
);
select is(
  (select status from inbox_items where id = '00609000-0000-0000-0000-000000000001'),
  'confirmed'::inbox_status,
  'the inbox draft is confirmed'
);

-- ---------------------------------------------------------------------------
-- The same client_request_id returns the stored result and creates nothing
-- ---------------------------------------------------------------------------
create temp table confirm_again as
select confirm_voice_batch(
  payload := '{"source":"voice","transcript":"повтор","confirmed_entities":[
      {"kind":"task","assignee_id":"0060a000-0000-0000-0000-000000000005","group_id":null,
       "title":"Дубль","body":null,"deadline_iso":null,"priority":"normal","scheduled_send_at":null}]}'::jsonb,
  client_request_id := '40000000-0000-0000-0000-000000000001'::uuid,
  p_now := '2026-09-10T05:00:00Z'::timestamptz
) as r;

select is(
  (select r - 'duplicate' from confirm_again),
  (select r - 'duplicate' from confirm_run),
  'the duplicate call returns the very same result'
);
select is((select r->>'duplicate' from confirm_again), 'true', 'the duplicate is flagged');
select is((select count(*) from tasks where title = 'Дубль'), 0::bigint,
          'the duplicate call created no task');

-- ---------------------------------------------------------------------------
-- Quiet hours (D-38): 23:30 Aqtobe -> scheduled to the next window start
-- ---------------------------------------------------------------------------
create temp table confirm_quiet as
select confirm_voice_batch(
  payload := '{"source":"voice","transcript":"ночная задача","confirmed_entities":[
      {"kind":"task","assignee_id":"0060a000-0000-0000-0000-000000000005","group_id":null,
       "title":"Ночная задача","body":null,"deadline_iso":null,"priority":"normal","scheduled_send_at":null}]}'::jsonb,
  client_request_id := '40000000-0000-0000-0000-000000000002'::uuid,
  p_now := '2026-09-10T18:30:00Z'::timestamptz
) as r;

select is(
  (select array_agg(t.status::text || ' ' || t.scheduled_send_at::text)
     from tasks t
    where t.id::text in (select jsonb_array_elements_text(r->'task_ids') from confirm_quiet)),
  array['scheduled ' || ('2026-09-11T03:00:00Z'::timestamptz)::text],
  'outside the window the task waits for 08:00 Aqtobe'
);

-- ... unless the director insists on sending it now
create temp table confirm_force as
select confirm_voice_batch(
  payload := '{"source":"voice","transcript":"срочно","force_now":true,"confirmed_entities":[
      {"kind":"task","assignee_id":"0060a000-0000-0000-0000-000000000005","group_id":null,
       "title":"Срочная задача","body":null,"deadline_iso":null,"priority":"high","scheduled_send_at":null}]}'::jsonb,
  client_request_id := '40000000-0000-0000-0000-000000000003'::uuid,
  p_now := '2026-09-10T18:30:00Z'::timestamptz
) as r;

select is(
  (select array_agg(t.status::text) from tasks t
    where t.id::text in (select jsonb_array_elements_text(r->'task_ids') from confirm_force)),
  array['sent'],
  'force_now overrides the quiet hours'
);

-- ---------------------------------------------------------------------------
-- Only the director confirms a batch
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0060a000-0000-0000-0000-000000000005","role":"authenticated"}';
select throws_ok(
  $$ select confirm_voice_batch(
       payload := '{"source":"voice","transcript":"я тоже хочу","confirmed_entities":[]}'::jsonb,
       client_request_id := '40000000-0000-0000-0000-000000000009'::uuid) $$,
  'P0001', 'forbidden',
  'an employee cannot confirm a voice batch'
);

set local role postgres;
select * from finish();
rollback;
