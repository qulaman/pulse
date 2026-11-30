-- Calendar and events (task 014A, D-78): the director's voice makes a meeting with its guests, a
-- participant sees only his own, answers for himself, and the minute tick reminds exactly once.
-- Fixtures — the copy of supabase/seed.sql below: the director …0001, Динара (manager) …0002, the kiosk …0004,
-- Ерлан Б. …0005, Марат …0007, Айгуль …0008.
begin;
select plan(39);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0200c000-0000-0000-0000-000000000000', 'pgtap-020 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-020-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0200a000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000002', '0200a000-0000-0000-0000-000000000003',
                    '0200a000-0000-0000-0000-000000000004', '0200a000-0000-0000-0000-000000000005', '0200a000-0000-0000-0000-000000000006',
                    '0200a000-0000-0000-0000-000000000007', '0200a000-0000-0000-0000-000000000008', '0200a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0200a000-0000-0000-0000-000000000001', '0200c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0200a000-0000-0000-0000-000000000002', '0200c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0200a000-0000-0000-0000-000000000003', '0200c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0200a000-0000-0000-0000-000000000004', '0200c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0200a000-0000-0000-0000-000000000005', '0200c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0200a000-0000-0000-0000-000000000006', '0200c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0200a000-0000-0000-0000-000000000007', '0200c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0200a000-0000-0000-0000-000000000008', '0200c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0200a000-0000-0000-0000-000000000009', '0200c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0200d000-0000-0000-0000-000000000001', '0200c000-0000-0000-0000-000000000000', 'Продажи', '0200a000-0000-0000-0000-000000000002', null),
  ('0200d000-0000-0000-0000-000000000002', '0200c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0200a000-0000-0000-0000-000000000002'::uuid, '0200d000-0000-0000-0000-000000000001'::uuid),
               ('0200a000-0000-0000-0000-000000000007'::uuid, '0200d000-0000-0000-0000-000000000001'::uuid),
               ('0200a000-0000-0000-0000-000000000003'::uuid, '0200d000-0000-0000-0000-000000000002'::uuid),
               ('0200a000-0000-0000-0000-000000000008'::uuid, '0200d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0200b000-0000-0000-0000-000000000001', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0200b000-0000-0000-0000-000000000002', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0200b000-0000-0000-0000-000000000010', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0200b000-0000-0000-0000-000000000003', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0200b000-0000-0000-0000-000000000004', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0200b000-0000-0000-0000-000000000005', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0200b000-0000-0000-0000-000000000006', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0200b000-0000-0000-0000-000000000007', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0200b000-0000-0000-0000-000000000008', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0200b000-0000-0000-0000-000000000009', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0200c000-0000-0000-0000-000000000000', '0200b000-0000-0000-0000-000000000002', '0200a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0200c000-0000-0000-0000-000000000000', '0200b000-0000-0000-0000-000000000008', '0200a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0200e000-0000-0000-0000-000000000001', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', '0200c000-0000-0000-0000-000000000000/0200a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0200e000-0000-0000-0000-000000000001', '0200a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0200f000-0000-0000-0000-000000000001', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('02009000-0000-0000-0000-000000000001', '0200c000-0000-0000-0000-000000000000', '0200a000-0000-0000-0000-000000000001', 'parsed', '0200c000-0000-0000-0000-000000000000/0200a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------

-- a row count of a write is kept in `changed`: a data-modifying WITH cannot sit inside an expression
create temp table changed (step text primary key, n bigint);
grant all on changed to public;

set local role authenticated;
set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- 1. «Собери планёрку завтра в десять»: one row, three participants, two invitations
-- ---------------------------------------------------------------------------
create temp table run as
select confirm_voice_batch(
  payload := ('{
    "source": "voice",
    "transcript": "завтра в десять планёрка в офисе, Марат и Айгуль",
    "confirmed_entities": [
      {"kind":"event","title":"Планёрка",
       "starts_at_iso":"' || to_char((current_date + 1)::timestamp + time '10:00',
                                     'YYYY-MM-DD"T"HH24:MI:SS') || '+05:00",
       "ends_at_iso":null,"body":null,"location":"в офисе",
       "remind_before_min":30,"everyone":false,
       "participant_ids":["0200a000-0000-0000-0000-000000000007",
                          "0200a000-0000-0000-0000-000000000008"],
       "source_span":"завтра в десять планёрка в офисе"}
    ]
  }')::jsonb,
  client_request_id := '4e000000-0000-0000-0000-000000000001'::uuid,
  p_now := now()
) as r;

select is(jsonb_array_length((select r->'event_ids' from run)), 1,
          'one event came back from the batch');
select is((select count(*) from events), 1::bigint, 'and one event lies in the table');
select is((select count(*) from event_participants), 3::bigint, 'three people are in it');
select is(
  (select status from event_participants
    where event_id = (select (r->'event_ids'->>0)::uuid from run)
      and user_id = '0200a000-0000-0000-0000-000000000001'),
  'going',
  'the author is a participant, and is going'
);
select is(
  (select count(*) from event_participants
    where event_id = (select (r->'event_ids'->>0)::uuid from run) and status = 'invited'),
  2::bigint,
  'the other two are invited'
);
select is(
  (select count(*) from notification_deliveries where event_kind = 'event_invite'),
  2::bigint,
  'two invitations went to the outbox — the author invites nobody to his own meeting'
);
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'event_invite' and user_id = '0200a000-0000-0000-0000-000000000001'),
  0::bigint,
  'and none of them is addressed to the author'
);

-- ---------------------------------------------------------------------------
-- 2. The same client_request_id creates nothing
-- ---------------------------------------------------------------------------
create temp table again as
select confirm_voice_batch(
  payload := '{"source":"voice","transcript":"повтор","confirmed_entities":[
      {"kind":"event","title":"Дубль","starts_at_iso":"2026-12-01T10:00:00+05:00",
       "participant_ids":[]}]}'::jsonb,
  client_request_id := '4e000000-0000-0000-0000-000000000001'::uuid,
  p_now := now()
) as r;

select is((select r->>'duplicate' from again), 'true', 'the replay is flagged as a duplicate');
select is((select count(*) from events), 1::bigint, 'and it created no second event');

-- ---------------------------------------------------------------------------
-- 3. A meeting without a time is not a meeting
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ select confirm_voice_batch(
       payload := '{"source":"voice","transcript":"надо бы собраться","confirmed_entities":[
           {"kind":"event","title":"Собраться","starts_at_iso":null,"participant_ids":[]}]}'::jsonb,
       client_request_id := '4e000000-0000-0000-0000-000000000002'::uuid,
       p_now := now()) $$,
  'P0001', 'event_time_required', 'an event without a time is refused'
);

-- ---------------------------------------------------------------------------
-- 4. Visibility: a participant sees it; an outsider, the manager and the kiosk do not
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000007","role":"authenticated"}';
select is((select count(*) from events), 1::bigint, 'Марат sees the meeting he is invited to');
select is((select count(*) from event_participants), 3::bigint, 'and the whole guest list of it');

set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000005","role":"authenticated"}';
select is((select count(*) from events), 0::bigint, 'an employee outside the list sees nothing');
select is((select count(*) from event_participants), 0::bigint, 'and no participants either');

set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*) from events), 0::bigint, 'the manager was not invited and does not see it');

set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select count(*) from events), 0::bigint, 'the kiosk reads no events at all');
select is((select count(*) from event_participants), 0::bigint, 'and no participants at all');

-- ---------------------------------------------------------------------------
-- 5. A participant answers: «Не смогу» with a reason, then «Буду»; nobody answers for another
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000007","role":"authenticated"}';
select is(
  (select (respond_event((select (r->'event_ids'->>0)::uuid from run), 'declined', 'Занят срочным')).status),
  'declined',
  'Марат cannot come'
);
select is(
  (select reason from event_participants
    where event_id = (select (r->'event_ids'->>0)::uuid from run)
      and user_id = '0200a000-0000-0000-0000-000000000007'),
  'Занят срочным',
  'and the reason is stored with the answer'
);
-- the push is the author's row: Марат cannot read it, it is counted as the service
reset role;
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'event_declined' and user_id = '0200a000-0000-0000-0000-000000000001'),
  1::bigint,
  'the author hears about it at once'
);
set local role authenticated;
select is(
  (select (respond_event((select (r->'event_ids'->>0)::uuid from run), 'going')).status),
  'going',
  'he changes his mind'
);
select is(
  (select reason from event_participants
    where event_id = (select (r->'event_ids'->>0)::uuid from run)
      and user_id = '0200a000-0000-0000-0000-000000000007'),
  null,
  'and the old reason is gone'
);
select throws_ok(
  format($$ select respond_event(%L::uuid, 'maybe') $$, (select (r->'event_ids'->>0)::uuid from run)),
  'P0001', 'bad_status', 'there is no third answer'
);

set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000005","role":"authenticated"}';
select throws_ok(
  format($$ select respond_event(%L::uuid, 'going') $$, (select (r->'event_ids'->>0)::uuid from run)),
  'P0001', 'forbidden', 'a stranger does not answer for a meeting he was not called to'
);

set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000001","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- 6. A move: the reminder mark goes out, the participants are told, an employee moves nothing
-- ---------------------------------------------------------------------------
-- the invitations have reached the phones: a line still waiting for the window would
-- be rewritten by the move instead of followed by «Перенос» (D-94, 023_calendar_edit)
set local role postgres;
update notification_deliveries set status = 'sent', sent_at = now()
 where event_kind = 'event_invite' and company_id = '0200c000-0000-0000-0000-000000000000';
set local role authenticated;
with moved as (update events set starts_at = starts_at + interval '1 hour' returning 1)
insert into changed select 'director', count(*) from moved;
select is((select n from changed where step = 'director'), 1::bigint, 'the director moves the meeting by an hour');
select is(
  (select count(*) from notification_deliveries where event_kind = 'event_moved'),
  2::bigint,
  'everybody but the author is told'
);

set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000007","role":"authenticated"}';
with moved as (update events set starts_at = starts_at + interval '1 hour' returning 1)
insert into changed select 'participant', count(*) from moved;
select is((select n from changed where step = 'participant'), 0::bigint, 'a participant moves nothing');

-- ---------------------------------------------------------------------------
-- 7. The reminder tick: one meeting, a line for each one coming, one line for the wall
-- ---------------------------------------------------------------------------
select throws_ok(
  $$ select events_due_reminders(now()) $$,
  '42501', null, 'an employee cannot run the tick'
);

-- the tick runs over every company: meetings of other companies due at the same minute count too
set local role postgres;
select ok(
  (select events_due_reminders((select starts_at - interval '20 minutes' from events where company_id = '0200c000-0000-0000-0000-000000000000'))) >= 1,
  'the tick picks the meeting up'
);
select ok((select reminded_at is not null from events where company_id = '0200c000-0000-0000-0000-000000000000'), 'and marks it reminded');
select is(
  (select count(*) from notification_deliveries where event_kind = 'event_reminder' and company_id = '0200c000-0000-0000-0000-000000000000'),
  3::bigint,
  'every participant who is coming gets a reminder, the author included'
);
select is(
  (select count(*) from tv_events where kind = 'event' and payload->>'title' = 'Планёрка'
     and payload_guest->>'title' is null and company_id = '0200c000-0000-0000-0000-000000000000'),
  1::bigint,
  'the wall learns about it, and the guest sees no title (D-33)'
);
select is(
  (select events_due_reminders((select starts_at - interval '20 minutes' from events where company_id = '0200c000-0000-0000-0000-000000000000'))),
  0,
  'and the second tick of the same minute sends nothing'
);

-- ---------------------------------------------------------------------------
-- 8. The wall: the summary gives the meeting, a visitor gets it without a title
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(
  (select tv_summary(false)->'events'->0->>'title'), 'Планёрка',
  'the kiosk sees the meeting in the summary'
);
select is(
  (select tv_summary(false)->'events'->0->>'people'), '3',
  'with the number of people who are coming'
);
select is(
  (select tv_summary(true)->'events'->0->>'title'), null,
  'and a visitor sees no title at all'
);

-- ---------------------------------------------------------------------------
-- 9. Calling it off: everybody is warned, the meeting leaves the summary
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000001","role":"authenticated"}';
select lives_ok($$ update events set cancelled_at = now() $$, 'the director calls it off');
select is(
  (select count(*) from notification_deliveries where event_kind = 'event_cancelled'),
  2::bigint,
  'everybody but the author is told about that too'
);

set local request.jwt.claims = '{"sub":"0200a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is(
  (select jsonb_array_length(tv_summary(false)->'events')), 0,
  'and the wall has nothing ahead any more'
);

set local role postgres;
select * from finish();
rollback;
