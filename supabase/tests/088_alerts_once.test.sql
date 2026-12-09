-- The sweep's signals and the pushes of a thread go out once (20261207130000_alerts_once.sql,
-- principle 8). Two sweeps at the same time cannot be played in one session: what is checked here is
-- what one session can see —
--   1. each tick that checks «none queued yet» before queueing holds its own lock ('sweep:<name>'),
--      taken before it reads the outbox, to the end of the transaction: a second sweep would wait
--      for it. Run twice in a row, every tick queues its signal once (this held before too);
--   2. «Сдайте отчёт за день» has a unique key on the person and the day: a second row is refused,
--      another day is not; the sweep's insert does nothing on a conflict;
--   3. a new word of a thread is not folded into a push the sender has claimed: it gets a row of its
--      own; an unclaimed row still takes the words, and so does a row the sender gives back;
--   4. a person runs no tick and writes no outbox row;
--   5. «Напомнить» that meets the day's reminder the sweep queued after its own check answers
--      `already` and does not fail (the race is played by a trigger of this file that queues the
--      sweep's row right before the tap's insert);
--   6. nudge_task takes the task row `for update`, and a second tap in the half hour is `too_soon`;
--   7. edit_task (section 8) and tasks_subtasks_follow (section 9): a first push the sender has ever
--      taken — claimed now, or given back after a failed send — keeps its words, and the change goes
--      into a «Задача изменена» of its own, which takes the next edits while it waits unclaimed; a
--      first push never taken takes the new words, as before, and nothing more is queued.
-- Own fixtures: company A — director DA (a1), employees E1 (a2), E2 (a3), E3 (a4), E4 (a5, on leave
-- until section 5); E1 heads a department with E2 from section 9. Dev data never leans in: every
-- count is of this file's rows.
begin;
select plan(48);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{}';

create temp table d088 as
select (now() at time zone 'Asia/Aqtobe')::date as today,
       (((now() at time zone 'Asia/Aqtobe')::date + time '18:05') at time zone 'Asia/Aqtobe') as remind_at;
grant select on d088 to public;

-- the window is the whole day, every day is a working one, the reports are asked at 18:00
insert into companies (id, name, settings) values
  ('08800000-0000-0000-0000-000000000a00', 'pgtap-088 A',
   '{"delivery_window": {"from": "00:00", "to": "23:59"},
     "daily_report": {"enabled": true, "workdays": [1, 2, 3, 4, 5, 6, 7], "remind_at": "18:00"}}'::jsonb);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-088-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '08800000-0000-0000-0000-0000000000a1', '08800000-0000-0000-0000-0000000000a2',
    '08800000-0000-0000-0000-0000000000a3', '08800000-0000-0000-0000-0000000000a4',
    '08800000-0000-0000-0000-0000000000a5'
  ]::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('08800000-0000-0000-0000-0000000000a1', '08800000-0000-0000-0000-000000000a00', 'Директор pgtap-088', 'director', true, 'active', now() - interval '60 days'),
  ('08800000-0000-0000-0000-0000000000a2', '08800000-0000-0000-0000-000000000a00', 'Айгуль pgtap-088', 'employee', true, 'active', now() - interval '60 days'),
  ('08800000-0000-0000-0000-0000000000a3', '08800000-0000-0000-0000-000000000a00', 'Ерлан pgtap-088', 'employee', true, 'active', now() - interval '60 days'),
  ('08800000-0000-0000-0000-0000000000a4', '08800000-0000-0000-0000-000000000a00', 'Марат pgtap-088', 'employee', true, 'active', now() - interval '60 days'),
  ('08800000-0000-0000-0000-0000000000a5', '08800000-0000-0000-0000-000000000a00', 'Дана pgtap-088', 'employee', true, 'vacation', now() - interval '60 days');

-- everybody here signed in long ago: the report is due from the day they came (D-266 waits for the
-- first sign-in; its own checks are in 091)
update profiles set first_seen_at = timestamptz '2000-01-01'
 where company_id = '08800000-0000-0000-0000-000000000a00';

-- the director's «Итог дня» at 10:00
insert into notification_prefs (user_id, company_id, prefs)
values ('08800000-0000-0000-0000-0000000000a1', '08800000-0000-0000-0000-000000000a00', '{"day_summary_at": "10:00"}');

create temp table r088 (k text primary key, v jsonb);
grant all on r088 to public;

-- c1 — late an hour; c2 — due in half an hour, given five hours ago; c3 — sent, not taken;
-- c4 — the thread of section 3
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline, created_at) values
  ('08800000-0000-0000-0000-0000000000c1', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a1',
   '08800000-0000-0000-0000-0000000000a2', 'pgtap-088 просрочена', 'accepted', now() - interval '1 hour', now() - interval '1 day'),
  ('08800000-0000-0000-0000-0000000000c2', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a1',
   '08800000-0000-0000-0000-0000000000a2', 'pgtap-088 скоро срок', 'accepted', now() + interval '30 minutes', now() - interval '5 hours'),
  ('08800000-0000-0000-0000-0000000000c3', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a1',
   '08800000-0000-0000-0000-0000000000a3', 'pgtap-088 не принята', 'sent', null, now()),
  ('08800000-0000-0000-0000-0000000000c4', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a1',
   '08800000-0000-0000-0000-0000000000a2', 'pgtap-088 переписка', 'accepted', null, now()),
  ('08800000-0000-0000-0000-0000000000c5', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a1',
   '08800000-0000-0000-0000-0000000000a2', 'pgtap-088 напомнить', 'accepted', null, now());

-- c3's push went out 40 minutes ago and nobody opened it
update notification_deliveries
   set status = 'sent', sent_at = now() - interval '40 minutes'
 where task_id = '08800000-0000-0000-0000-0000000000c3' and event_kind = 'task_sent';
-- E3's phone took no push an hour ago
insert into notification_deliveries (company_id, user_id, event_kind, meta, status, attempts, last_error, created_at)
values ('08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a4', 'task_sent',
        '{"title": "pgtap-088 не дошло"}', 'failed', 3, 'no_subscription', now() - interval '1 hour');
-- two news held for the director's digest of 2026-12-01 11:00 Aqtobe
insert into notification_deliveries (company_id, user_id, event_kind, meta) values
  ('08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a1', 'pending_review', '{"title": "pgtap-088 на приёмку"}'),
  ('08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a1', 'declined', '{"title": "pgtap-088 отказ"}');
update notification_deliveries
   set status = 'queued', mode = 'digest', held = null, claimed_at = null, deliver_after = '2026-12-01 05:59+00'
 where user_id = '08800000-0000-0000-0000-0000000000a1' and meta ->> 'title' like 'pgtap-088 %';

-- ---------------------------------------------------------------------------
-- 1. Each tick twice in a row: one signal (held before the migration too)
-- ---------------------------------------------------------------------------
select overdue_alerts_due(now());
select overdue_alerts_due(now());
select is(
  (select count(*)::int from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c1' and event_kind = 'task_overdue'),
  1, '«Просрочено» twice in a row: one row'
);

select deadline_reminders_due(now());
select deadline_reminders_due(now());
select is(
  (select count(*)::int from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c2' and event_kind = 'deadline_soon'),
  1, '«Скоро срок» twice in a row: one row'
);

select unseen_task_alerts_due(now());
select unseen_task_alerts_due(now());
select is(
  (select count(*)::int from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c3' and event_kind = 'task_unseen'),
  1, '«Задача не принята» twice in a row: one row'
);

select team_channel_alerts_due(now());
select team_channel_alerts_due(now());
select is(
  (select count(*)::int from notification_deliveries
    where event_kind = 'team_channel' and meta ->> 'person_id' = '08800000-0000-0000-0000-0000000000a4'),
  1, '«Уведомления не доходят» twice in a row: one row (one director)'
);

select director_digests_due('2026-12-01 06:00+00');
select director_digests_due('2026-12-01 06:00+00');
select is(
  (select count(*)::int from notification_deliveries
    where user_id = '08800000-0000-0000-0000-0000000000a1' and event_kind = 'digest')
  || '/' ||
  (select count(*)::int from notification_deliveries h
     join notification_deliveries d on d.id = h.digest_id
    where d.user_id = '08800000-0000-0000-0000-0000000000a1' and d.event_kind = 'digest'
      and h.meta ->> 'title' like 'pgtap-088 %'),
  '1/2', '«Сводка» twice in a row: one digest, the two held news in it'
);

select daily_report_reminders_due((select remind_at from d088));
select daily_report_reminders_due((select remind_at from d088));
select is(
  (select count(*)::int from notification_deliveries
    where user_id = '08800000-0000-0000-0000-0000000000a2' and event_kind = 'daily_report_remind'),
  1, '«Сдайте отчёт за день» twice in a row: one row'
);

select director_day_summaries_due('2026-12-02 06:00+00');
select director_day_summaries_due('2026-12-02 06:00+00');
select is(
  (select count(*)::int from notification_deliveries
    where user_id = '08800000-0000-0000-0000-0000000000a1' and event_kind = 'day_summary'),
  1, '«Итог дня» twice in a row: one row'
);

-- a new deadline is a new «Просрочено», as before
update tasks set deadline = now() - interval '30 minutes' where id = '08800000-0000-0000-0000-0000000000c1';
select overdue_alerts_due(now());
select is(
  (select count(*)::int from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c1' and event_kind = 'task_overdue'),
  2, 'a deadline moved and missed again is said again: the lock keeps no signal back'
);

-- ---------------------------------------------------------------------------
-- 2. The locks: taken first, held by the transaction that ran the tick
-- ---------------------------------------------------------------------------
select ok(
  (select bool_and(position(format('pg_advisory_xact_lock(hashtextextended(%L, 0))', 'sweep:' || p.proname) in p.prosrc)
                     between 1 and position('notification_deliveries' in p.prosrc))
     from pg_proc p
    where p.oid in ('overdue_alerts_due(timestamptz)'::regprocedure, 'deadline_reminders_due(timestamptz)'::regprocedure,
                    'unseen_task_alerts_due(timestamptz)'::regprocedure, 'team_channel_alerts_due(timestamptz)'::regprocedure,
                    'director_digests_due(timestamptz)'::regprocedure)),
  'each of the five ticks takes its own sweep lock before it reads the outbox'
);
select ok(
  (select position('pg_advisory_xact_lock(hashtextextended(''sweep:director_day_summaries_due'', 0))' in p.prosrc)
            between 1 and position('notification_deliveries' in p.prosrc)
     from pg_proc p where p.oid = 'director_day_summaries_due(timestamptz)'::regprocedure),
  'director_day_summaries_due takes its sweep lock before it reads the outbox'
);

create temp table l088 as
select n.name,
       exists (select 1 from pg_locks l
                where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.granted and l.objsubid = 1
                  and l.classid::bigint = (hashtextextended('sweep:' || n.name, 0) >> 32) & 4294967295
                  and l.objid::bigint = hashtextextended('sweep:' || n.name, 0) & 4294967295) as held
  from unnest(array['overdue_alerts_due', 'deadline_reminders_due', 'unseen_task_alerts_due',
                    'team_channel_alerts_due', 'director_digests_due', 'director_day_summaries_due']) n(name);
grant select on l088 to public;
select ok((select held from l088 where name = 'overdue_alerts_due'),
          'overdue_alerts_due: this transaction holds its lock — a second sweep waits for the commit');
select ok((select held from l088 where name = 'deadline_reminders_due'),
          'deadline_reminders_due: the same');
select ok((select held from l088 where name = 'unseen_task_alerts_due'),
          'unseen_task_alerts_due: the same');
select ok((select held from l088 where name = 'team_channel_alerts_due'),
          'team_channel_alerts_due: the same');
select ok((select held from l088 where name = 'director_digests_due'),
          'director_digests_due: the same');
select ok((select held from l088 where name = 'director_day_summaries_due'),
          'director_day_summaries_due: the same');

-- ---------------------------------------------------------------------------
-- 3. «Сдайте отчёт за день»: one a person a day, by a key
-- ---------------------------------------------------------------------------
select ok(
  exists (select 1 from pg_indexes
           where schemaname = 'public' and tablename = 'notification_deliveries'
             and indexname = 'notification_deliveries_daily_report_remind_key'
             and indexdef like 'CREATE UNIQUE INDEX%(user_id, ((meta ->> ''date''::text)))%daily_report_remind%'),
  'the outbox has a unique key on the person and the day of «Сдайте отчёт за день»'
);
select ok(
  (select position('on conflict (user_id, (meta ->> ''date'')) where event_kind = ''daily_report_remind'' do nothing' in p.prosrc) > 0
     from pg_proc p where p.oid = 'daily_report_reminders_due(timestamptz)'::regprocedure),
  'the sweep''s insert does nothing on that key: a second sweep at once adds nothing and fails nothing'
);
select throws_ok(
  $$ insert into notification_deliveries (company_id, user_id, event_kind, meta)
     select '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a2', 'daily_report_remind',
            jsonb_build_object('title', 'pgtap-088 второй', 'date', to_char(today, 'YYYY-MM-DD'))
       from d088 $$,
  '23505', 'duplicate key value violates unique constraint "notification_deliveries_daily_report_remind_key"',
  'a second reminder of the same person and day is refused by the key'
);
select lives_ok(
  $$ insert into notification_deliveries (company_id, user_id, event_kind, meta)
     select '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a2', 'daily_report_remind',
            jsonb_build_object('title', 'pgtap-088 завтра', 'date', to_char(today + 1, 'YYYY-MM-DD'))
       from d088 $$,
  'the next day''s reminder of the same person is not'
);

-- ---------------------------------------------------------------------------
-- 4. A word of a thread is not folded into a push already being sent
-- ---------------------------------------------------------------------------
insert into task_messages (id, company_id, task_id, sender_id, type, content) values
  ('08800000-0000-0000-0000-0000000000e1', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000c4',
   '08800000-0000-0000-0000-0000000000a1', 'text', 'pgtap-088 первое');
-- the sender has taken the push (claim_deliveries): it is on its way with the words it has
update notification_deliveries set claimed_at = now()
 where task_id = '08800000-0000-0000-0000-0000000000c4' and event_kind = 'message'
   and user_id = '08800000-0000-0000-0000-0000000000a2';
insert into task_messages (id, company_id, task_id, sender_id, type, content) values
  ('08800000-0000-0000-0000-0000000000e2', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000c4',
   '08800000-0000-0000-0000-0000000000a1', 'text', 'pgtap-088 второе');
select is(
  (select count(*)::int from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c4' and event_kind = 'message'),
  2, 'the second word, while the first push is being sent, is queued in a row of its own'
);
select is(
  (select (meta ->> 'count') || ':' || (meta ->> 'body') from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c4' and event_kind = 'message' and claimed_at is not null),
  '1:pgtap-088 первое', 'the claimed push keeps the words it is being sent with'
);
select is(
  (select (meta ->> 'count') || ':' || (meta ->> 'body') from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c4' and event_kind = 'message' and claimed_at is null),
  '1:pgtap-088 второе', 'and the new row carries the second word'
);

insert into task_messages (id, company_id, task_id, sender_id, type, content) values
  ('08800000-0000-0000-0000-0000000000e3', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000c4',
   '08800000-0000-0000-0000-0000000000a1', 'text', 'pgtap-088 третье');
select is(
  (select string_agg((meta ->> 'count') || ':' || (meta ->> 'body'), ' | ' order by claimed_at nulls last)
     from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c4' and event_kind = 'message'),
  '1:pgtap-088 первое | 2:2 новых сообщения · pgtap-088 третье',
  'a third word folds into the row still waiting, as before, not into the one being sent'
);

-- the send fails: lib/push/send.ts gives the row back to the queue, unclaimed
update notification_deliveries
   set claimed_at = null, attempts = attempts + 1, last_error = 'push 500'
 where task_id = '08800000-0000-0000-0000-0000000000c4' and event_kind = 'message' and claimed_at is not null;
insert into task_messages (id, company_id, task_id, sender_id, type, content) values
  ('08800000-0000-0000-0000-0000000000e4', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000c4',
   '08800000-0000-0000-0000-0000000000a1', 'text', 'pgtap-088 четвёртое');
select ok(
  (select count(*) = 2
          and bool_or(attempts = 1 and meta ->> 'message_id' = '08800000-0000-0000-0000-0000000000e4')
          and bool_and(status = 'queued' and claimed_at is null)
     from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c4' and event_kind = 'message'),
  'a row given back takes the words again: nothing new queued, nothing left behind, both wait to be sent'
);

-- ---------------------------------------------------------------------------
-- 5. «Напомнить» after the sweep: `already`, not an error
-- ---------------------------------------------------------------------------
-- E4 is back from leave and owes today's report. The race is played in one session: a trigger of
-- this file queues the sweep's reminder of the day right before the tap's own row goes in — what a
-- sweep committing between the tap's check and its insert leaves
update profiles set availability = 'active' where id = '08800000-0000-0000-0000-0000000000a5';
create function pgtap_088_sweep_first() returns trigger
language plpgsql as $$
begin
  if new.event_kind = 'daily_report_remind' and new.meta ? 'by'
     and new.user_id = '08800000-0000-0000-0000-0000000000a5' then
    insert into notification_deliveries (company_id, user_id, event_kind, meta)
    values (new.company_id, new.user_id, 'daily_report_remind',
            jsonb_build_object('title', 'Сдайте отчёт за день', 'date', new.meta ->> 'date'));
  end if;
  return new;
end
$$;
create trigger pgtap_088_sweep_first before insert on notification_deliveries
  for each row execute function pgtap_088_sweep_first();

set local role authenticated;
set local request.jwt.claims = '{"sub":"08800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ insert into r088 select 'remind', remind_daily_report(array['08800000-0000-0000-0000-0000000000a5']::uuid[]) $$,
  'a tap that meets the reminder the sweep has just queued does not fail'
);
reset role;
set local request.jwt.claims = '{}';
drop trigger pgtap_088_sweep_first on notification_deliveries;

select is(
  (select v from r088 where k = 'remind'),
  jsonb_build_object('reminded', '[]'::jsonb,
                     'skipped', jsonb_build_array(jsonb_build_object('user_id', '08800000-0000-0000-0000-0000000000a5',
                                                                     'reason', 'already')),
                     'deliver_after', null,
                     'duplicate', false),
  'and answers as for a reminder already there: skipped, already'
);
select is(
  (select count(*)::int || ':' || coalesce(max(meta ->> 'by'), '-') from notification_deliveries
    where user_id = '08800000-0000-0000-0000-0000000000a5' and event_kind = 'daily_report_remind'),
  '1:-', 'one push to that person that day: the sweep''s'
);

-- ---------------------------------------------------------------------------
-- 6. nudge_task: two taps take turns on the task
-- ---------------------------------------------------------------------------
select ok(
  (select position('from tasks t where t.id = task_id and t.company_id = v_company for update' in p.prosrc) > 0
     from pg_proc p where p.oid = 'nudge_task(uuid, uuid)'::regprocedure),
  'nudge_task takes the task row for update before it reads the last reminder'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"08800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into r088 values ('nudge1', nudge_task('08800000-0000-0000-0000-0000000000c5', '08800000-0000-0000-0000-0000000000f1'));
insert into r088 values ('nudge2', nudge_task('08800000-0000-0000-0000-0000000000c5', '08800000-0000-0000-0000-0000000000f2'));
reset role;
set local request.jwt.claims = '{}';
select is(
  (select v ->> 'too_soon' from r088 where k = 'nudge1') || '/' || (select v ->> 'too_soon' from r088 where k = 'nudge2'),
  'false/true', 'a second tap in the half hour, with another key, is too soon'
);
select is(
  (select count(*)::int from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c5' and event_kind = 'task_nudge'),
  1, 'one reminder push'
);

-- ---------------------------------------------------------------------------
-- 7. A person runs no tick and writes no outbox row
-- ---------------------------------------------------------------------------
select ok(
  (select bool_and(not has_function_privilege('authenticated', f, 'execute')
                   and not has_function_privilege('anon', f, 'execute')
                   and has_function_privilege('service_role', f, 'execute'))
     from unnest(array['overdue_alerts_due(timestamptz)', 'deadline_reminders_due(timestamptz)',
                       'unseen_task_alerts_due(timestamptz)', 'team_channel_alerts_due(timestamptz)',
                       'director_digests_due(timestamptz)', 'daily_report_reminders_due(timestamptz)',
                       'director_day_summaries_due(timestamptz)']) f),
  'the seven ticks are the sweep''s only, as before'
);
select ok(
  (select bool_and(has_function_privilege('authenticated', f, 'execute')
                   and not has_function_privilege('anon', f, 'execute')
                   and has_function_privilege('service_role', f, 'execute'))
     from unnest(array['remind_daily_report(uuid[], uuid)', 'nudge_task(uuid, uuid)']) f),
  '«Напомнить» of a report and of a task stay a signed-in caller''s, as before'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"08800000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ select daily_report_reminders_due(now()) $$,
  '42501', null, 'an employee cannot run the tick'
);
select throws_ok(
  $$ insert into notification_deliveries (company_id, user_id, event_kind, meta)
     values ('08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a2', 'daily_report_remind',
             '{"title": "pgtap-088 своя", "date": "2099-01-01"}') $$,
  '42501', null, 'nor write an outbox row that would take a day''s key'
);
reset role;
set local request.jwt.claims = '{}';

-- ---------------------------------------------------------------------------
-- 8. edit_task: a first push the sender has ever taken keeps its words
-- ---------------------------------------------------------------------------
-- c6 — sent, its first push waits, never taken; c7 — sent, its first push is being sent
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('08800000-0000-0000-0000-0000000000c6', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a1',
   '08800000-0000-0000-0000-0000000000a2', 'pgtap-088 c6 v1', 'sent'),
  ('08800000-0000-0000-0000-0000000000c7', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a1',
   '08800000-0000-0000-0000-0000000000a2', 'pgtap-088 c7 v1', 'sent');
update notification_deliveries set claimed_at = now()
 where task_id = '08800000-0000-0000-0000-0000000000c7' and event_kind = 'task_sent';
insert into r088 select 'c7 sent', meta from notification_deliveries
 where task_id = '08800000-0000-0000-0000-0000000000c7' and event_kind = 'task_sent';

set local role authenticated;
set local request.jwt.claims = '{"sub":"08800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into r088 values ('edit c6', edit_task('08800000-0000-0000-0000-0000000000c6', 'pgtap-088 c6 v2'));
insert into r088 values ('edit c7 v2', edit_task('08800000-0000-0000-0000-0000000000c7', 'pgtap-088 c7 v2'));
reset role;
set local request.jwt.claims = '{}';

select is(
  (select string_agg(event_kind::text || ':' || (meta ->> 'body'), ' | ') from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c6' and user_id = '08800000-0000-0000-0000-0000000000a2'),
  'task_sent:pgtap-088 c6 v2', 'a first push never taken takes the new words, as before, and no second push follows'
);
select is(
  (select meta from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c7' and event_kind = 'task_sent' and claimed_at is not null),
  (select v from r088 where k = 'c7 sent'), 'a first push being sent keeps the words it is being sent with'
);
select is(
  (select count(*)::int || ':' || max(meta ->> 'title') || ':' || max(meta ->> 'body') from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c7' and event_kind = 'task_edited' and status = 'queued'),
  '1:Задача изменена:pgtap-088 c7 v2', 'and the change goes into a «Задача изменена» of its own'
);

-- the sender takes both and the device fails both: lib/push/send.ts gives them back, unclaimed
update notification_deliveries set claimed_at = now()
 where task_id = '08800000-0000-0000-0000-0000000000c7' and status = 'queued';
update notification_deliveries set claimed_at = null, attempts = attempts + 1, last_error = 'push 500'
 where task_id = '08800000-0000-0000-0000-0000000000c7' and status = 'queued';
set local role authenticated;
set local request.jwt.claims = '{"sub":"08800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into r088 values ('edit c7 v3', edit_task('08800000-0000-0000-0000-0000000000c7', 'pgtap-088 c7 v3'));
reset role;
set local request.jwt.claims = '{}';

select is(
  (select meta from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c7' and event_kind = 'task_sent'
      and status = 'queued' and claimed_at is null and attempts = 1),
  (select v from r088 where k = 'c7 sent'),
  'given back after a failed send, the first push keeps its words still: they may be on the phone already'
);
select is(
  (select count(*)::int || ':' || max(meta ->> 'title') || ':' || max(meta ->> 'body') from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c7' and event_kind = 'task_edited' and status = 'queued'),
  '1:Задача изменена:pgtap-088 c7 v3', 'the «Задача изменена» waiting unclaimed takes the latest words: the two pushes agree'
);

-- the sender takes the «Задача изменена»; one more edit
update notification_deliveries set claimed_at = now()
 where task_id = '08800000-0000-0000-0000-0000000000c7' and event_kind = 'task_edited';
set local role authenticated;
set local request.jwt.claims = '{"sub":"08800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into r088 values ('edit c7 v4', edit_task('08800000-0000-0000-0000-0000000000c7', 'pgtap-088 c7 v4'));
reset role;
set local request.jwt.claims = '{}';
select is(
  (select string_agg((meta ->> 'body') || case when claimed_at is null then '' else ' (taken)' end, ' | '
                     order by claimed_at nulls last)
     from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c7' and event_kind = 'task_edited' and status = 'queued'),
  'pgtap-088 c7 v3 (taken) | pgtap-088 c7 v4', 'a «Задача изменена» being sent keeps its words; the next edit gets a row of its own'
);

select ok(
  has_function_privilege('authenticated', 'edit_task(uuid, text, text, task_priority, boolean, timestamptz, uuid, text, uuid)', 'execute')
  and not has_function_privilege('anon', 'edit_task(uuid, text, text, task_priority, boolean, timestamptz, uuid, text, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'tasks_subtasks_follow()', 'execute')
  and not has_function_privilege('anon', 'tasks_subtasks_follow()', 'execute'),
  'edit_task stays a signed-in caller''s, tasks_subtasks_follow the trigger''s only, as before'
);

-- ---------------------------------------------------------------------------
-- 9. tasks_subtasks_follow: the same, for the push of a subtask that follows its parent
-- ---------------------------------------------------------------------------
-- E1 heads a department with E2 in it; the director's orders c8 and ca went to E1, who handed each to
-- E2 as a subtask (c9, cb). c9's first push waits, never taken; cb's is being sent
insert into departments (id, company_id, name, head_id, parent_id) values
  ('08800000-0000-0000-0000-0000000000d1', '08800000-0000-0000-0000-000000000a00', 'Отдел pgtap-088',
   '08800000-0000-0000-0000-0000000000a2', null);
update profiles set department_id = '08800000-0000-0000-0000-0000000000d1'
 where id in ('08800000-0000-0000-0000-0000000000a2', '08800000-0000-0000-0000-0000000000a3');
insert into tasks (id, company_id, author_id, assignee_id, department_id, delegated_from, title, status) values
  ('08800000-0000-0000-0000-0000000000c8', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a1',
   '08800000-0000-0000-0000-0000000000a2', null, null, 'pgtap-088 c8 v1', 'accepted'),
  ('08800000-0000-0000-0000-0000000000ca', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a1',
   '08800000-0000-0000-0000-0000000000a2', null, null, 'pgtap-088 ca v1', 'accepted');
insert into tasks (id, company_id, author_id, assignee_id, department_id, delegated_from, title, status) values
  ('08800000-0000-0000-0000-0000000000c9', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a2',
   '08800000-0000-0000-0000-0000000000a3', '08800000-0000-0000-0000-0000000000d1', '08800000-0000-0000-0000-0000000000c8',
   'pgtap-088 c8 v1', 'sent'),
  ('08800000-0000-0000-0000-0000000000cb', '08800000-0000-0000-0000-000000000a00', '08800000-0000-0000-0000-0000000000a2',
   '08800000-0000-0000-0000-0000000000a3', '08800000-0000-0000-0000-0000000000d1', '08800000-0000-0000-0000-0000000000ca',
   'pgtap-088 ca v1', 'sent');
update notification_deliveries set claimed_at = now()
 where task_id = '08800000-0000-0000-0000-0000000000cb' and event_kind = 'task_sent';
insert into r088 select 'cb sent', meta from notification_deliveries
 where task_id = '08800000-0000-0000-0000-0000000000cb' and event_kind = 'task_sent';

-- the director rewrites both orders; the subtasks follow
set local role authenticated;
set local request.jwt.claims = '{"sub":"08800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into r088 values ('edit c8', edit_task('08800000-0000-0000-0000-0000000000c8', 'pgtap-088 c8 v2'));
insert into r088 values ('edit ca v2', edit_task('08800000-0000-0000-0000-0000000000ca', 'pgtap-088 ca v2'));
reset role;
set local request.jwt.claims = '{}';

select is(
  (select string_agg(event_kind::text || ':' || (meta ->> 'body'), ' | ') from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000c9' and user_id = '08800000-0000-0000-0000-0000000000a3'),
  'task_sent:pgtap-088 c8 v2', 'subtask: a first push never taken takes the new words, as before, and no second push follows'
);
select is(
  (select meta from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000cb' and event_kind = 'task_sent' and claimed_at is not null),
  (select v from r088 where k = 'cb sent'), 'subtask: a first push being sent keeps the words it is being sent with'
);
select is(
  (select count(*)::int || ':' || max(meta ->> 'title') || ':' || max(meta ->> 'body') from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000cb' and event_kind = 'task_edited' and status = 'queued'),
  '1:Задача изменена:pgtap-088 ca v2', 'subtask: and the change goes into a «Задача изменена» of its own'
);

-- the sender takes both and the device fails both
update notification_deliveries set claimed_at = now()
 where task_id = '08800000-0000-0000-0000-0000000000cb' and status = 'queued';
update notification_deliveries set claimed_at = null, attempts = attempts + 1, last_error = 'push 500'
 where task_id = '08800000-0000-0000-0000-0000000000cb' and status = 'queued';
set local role authenticated;
set local request.jwt.claims = '{"sub":"08800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into r088 values ('edit ca v3', edit_task('08800000-0000-0000-0000-0000000000ca', 'pgtap-088 ca v3'));
reset role;
set local request.jwt.claims = '{}';

select is(
  (select meta from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000cb' and event_kind = 'task_sent'
      and status = 'queued' and claimed_at is null and attempts = 1),
  (select v from r088 where k = 'cb sent'),
  'subtask: given back after a failed send, the first push keeps its words still'
);
select is(
  (select count(*)::int || ':' || max(meta ->> 'title') || ':' || max(meta ->> 'body') from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000cb' and event_kind = 'task_edited' and status = 'queued'),
  '1:Задача изменена:pgtap-088 ca v3', 'subtask: the «Задача изменена» waiting unclaimed takes the latest words'
);

-- the sender takes the subtask's «Задача изменена»; one more edit of the order
update notification_deliveries set claimed_at = now()
 where task_id = '08800000-0000-0000-0000-0000000000cb' and event_kind = 'task_edited';
set local role authenticated;
set local request.jwt.claims = '{"sub":"08800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into r088 values ('edit ca v4', edit_task('08800000-0000-0000-0000-0000000000ca', 'pgtap-088 ca v4'));
reset role;
set local request.jwt.claims = '{}';
select is(
  (select string_agg((meta ->> 'body') || case when claimed_at is null then '' else ' (taken)' end, ' | '
                     order by claimed_at nulls last)
     from notification_deliveries
    where task_id = '08800000-0000-0000-0000-0000000000cb' and event_kind = 'task_edited' and status = 'queued'),
  'pgtap-088 ca v3 (taken) | pgtap-088 ca v4', 'subtask: a «Задача изменена» being sent keeps its words; the next edit gets a row of its own'
);

select * from finish();
rollback;
