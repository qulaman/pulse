-- Tasks and points under two actions at once (20261207120000_task_points_races.sql). A race cannot be
-- played in one session: what is checked here is the lock each function takes (its text), and what a
-- write does when the row it was judged by has moved on by the time of the write — a stale row handed
-- to task_handover, a minus given back by another path before «Вернуть». Plus the reaction's account
-- after «Оспорить» → «Вернуть», which needs no race at all.
-- Own fixtures: company A with points on and the delivery window all day — director DA (a1),
-- employees E1 (a2), E2 (a3), E3 (a4), E4 (a5). Dev data never leans in: every count is of rows made here.
begin;
select plan(39);

set local request.jwt.claims = '{}';

insert into companies (id, name, settings) values
  ('08700000-0000-0000-0000-000000000a00', 'pgtap-087 A',
   '{"points_enabled": true, "delivery_window": {"from": "00:00", "to": "23:59"}}'::jsonb);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-087-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '08700000-0000-0000-0000-0000000000a1', '08700000-0000-0000-0000-0000000000a2', '08700000-0000-0000-0000-0000000000a3',
    '08700000-0000-0000-0000-0000000000a4', '08700000-0000-0000-0000-0000000000a5'
  ]::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('08700000-0000-0000-0000-0000000000a1', '08700000-0000-0000-0000-000000000a00', 'Директор pgtap-087', 'director', true, 'active', now() - interval '1 hour'),
  ('08700000-0000-0000-0000-0000000000a2', '08700000-0000-0000-0000-000000000a00', 'Айгуль pgtap-087', 'employee', true, 'active', now()),
  ('08700000-0000-0000-0000-0000000000a3', '08700000-0000-0000-0000-000000000a00', 'Бекзат pgtap-087', 'employee', true, 'active', now()),
  ('08700000-0000-0000-0000-0000000000a4', '08700000-0000-0000-0000-000000000a00', 'Дана pgtap-087', 'employee', true, 'active', now()),
  ('08700000-0000-0000-0000-0000000000a5', '08700000-0000-0000-0000-000000000a00', 'Ерлан pgtap-087', 'employee', true, 'active', now());

-- the director's lane, written in their states (no move, so no automatic points)
insert into tasks (id, company_id, author_id, assignee_id, title, status, scheduled_send_at, accepted_at, completed_at, closed_at) values
  ('08700000-0000-0000-0000-000000000c01', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a1',
   '08700000-0000-0000-0000-0000000000a2', 'T1 сдаётся', 'accepted', null, now() - interval '1 hour', null, null),
  ('08700000-0000-0000-0000-000000000c02', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a1',
   '08700000-0000-0000-0000-0000000000a2', 'T2 передаётся', 'accepted', null, now() - interval '1 hour', null, null),
  ('08700000-0000-0000-0000-000000000c03', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a1',
   '08700000-0000-0000-0000-0000000000a2', 'T3 ждёт отправки', 'scheduled', now() + interval '1 day', null, null, null),
  ('08700000-0000-0000-0000-000000000c04', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a1',
   '08700000-0000-0000-0000-0000000000a2', 'T4 отправлена', 'sent', null, null, null, null),
  ('08700000-0000-0000-0000-000000000c05', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a1',
   '08700000-0000-0000-0000-0000000000a2', 'T5 отказ', 'declined', null, null, null, now() - interval '1 hour'),
  ('08700000-0000-0000-0000-000000000c06', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a1',
   '08700000-0000-0000-0000-0000000000a2', 'T6 сделана', 'done', null, now() - interval '3 hour', now() - interval '2 hour', now() - interval '1 hour'),
  ('08700000-0000-0000-0000-000000000c07', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a1',
   '08700000-0000-0000-0000-0000000000a2', 'T7 открыта', 'sent', null, null, null, null),
  ('08700000-0000-0000-0000-000000000c08', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a1',
   '08700000-0000-0000-0000-0000000000a4', 'T8 реакция', 'accepted', null, now() - interval '1 hour', null, null),
  ('08700000-0000-0000-0000-000000000c09', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a1',
   '08700000-0000-0000-0000-0000000000a5', 'T9 реакция', 'accepted', null, now() - interval '1 hour', null, null);

-- a task row as a caller read it before somebody else moved it
create temp table s087 (k text primary key, t tasks);
grant all on s087 to public;

-- ---------------------------------------------------------------------------
-- 1. Every function that judges a row and then writes reads it locked
-- ---------------------------------------------------------------------------
select ok(pg_get_functiondef('revoke_task(uuid, uuid)'::regprocedure)
            ~ 'where t\.id = v_task and t\.company_id = v_company\s+for update;',
          'revoke_task reads the task locked');
select ok(pg_get_functiondef('revoke_task(uuid, uuid)'::regprocedure)
            ~ 'delete from tasks t where t\.id = v_task and t\.status = ''scheduled'';',
          'revoke_task deletes only a task still held');
select ok(pg_get_functiondef('reassign_task(uuid, uuid, uuid, timestamptz, boolean, text)'::regprocedure)
            ~ 'perform 1 from tasks p\s+where p\.id = \(select t\.delegated_from from tasks t where t\.id = task_id and t\.company_id = v_company\)\s+for update;\s+select \* into v_task from tasks t where t\.id = task_id and t\.company_id = v_company for update;',
          'reassign_task locks a subtask''s parent, then the task');
select ok(pg_get_functiondef('extend_task_deadline(uuid, timestamptz, uuid)'::regprocedure)
            ~ 'select \* into v_task from tasks t where t\.id = task_id and t\.company_id = v_company for update;',
          'extend_task_deadline reads the task locked');
select ok(pg_get_functiondef('answer_deadline_request(uuid, boolean, uuid)'::regprocedure)
            ~ 'select \* into v_task from tasks t where t\.id = task_id and t\.company_id = v_company for update;',
          'answer_deadline_request reads the task locked');
select ok(pg_get_functiondef('request_deadline(uuid, timestamptz, text, uuid)'::regprocedure)
            ~ 'select \* into v_task from tasks t where t\.id = task_id and t\.company_id = v_company for update;',
          'request_deadline reads the task locked');
select ok(pg_get_functiondef('purge_closed_tasks()'::regprocedure)
            ~ 'order by t\.created_at, t\.id\s+for update\) s;'
          and pg_get_functiondef('purge_closed_tasks()'::regprocedure)
            ~ 'and t\.company_id = v_company\s+and t\.status in \(''done'', ''declined'', ''revoked''\)\s+returning t\.id',
          'purge_closed_tasks takes the closed rows locked, oldest first, and deletes only closed ones');
select ok(pg_get_functiondef('dispute_points(uuid, text, uuid)'::regprocedure)
            ~ 'perform 1 from daily_reports r where r\.id = v_tx\.daily_report_id for update;',
          'dispute_points takes the report''s row of a daily-report minus');
select ok(pg_get_functiondef('resolve_points_dispute(uuid, boolean, text, uuid)'::regprocedure)
            ~ 'perform 1 from daily_reports r where r\.id = v_tx\.daily_report_id for update;',
          'resolve_points_dispute takes the same row');
select ok(pg_get_functiondef('excuse_daily_report(uuid, text, uuid)'::regprocedure)
            ~ 'from daily_reports r\s+where r\.id = p_report and r\.company_id = v_company\s+for update;',
          'excuse_daily_report takes the same row (as before)');

-- ---------------------------------------------------------------------------
-- 2. «Отозвать»: a held task goes unseen, a sent one is recalled
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(revoke_task('08700000-0000-0000-0000-000000000c03') ->> 'action', 'deleted', 'a held task is deleted');
select is((select count(*)::int from tasks where id = '08700000-0000-0000-0000-000000000c03'), 0, 'and is gone');
select is(revoke_task('08700000-0000-0000-0000-000000000c04') ->> 'action', 'revoked', 'a sent task is recalled');

-- ---------------------------------------------------------------------------
-- 3. A handover writes only from where a handover starts, as the row stands at the write
-- ---------------------------------------------------------------------------
reset role;
set local request.jwt.claims = '{}';
insert into s087 select 'T1', t from tasks t where t.id = '08700000-0000-0000-0000-000000000c01';
insert into s087 select 'T2', t from tasks t where t.id = '08700000-0000-0000-0000-000000000c02';

-- meanwhile E1 hands T1 in
set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select transition_task('08700000-0000-0000-0000-000000000c01', 'pending_review', '{}'::jsonb);

-- the director's handover, judged on the row read before the hand-in
reset role;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ select task_handover(s.t, '08700000-0000-0000-0000-0000000000a3', 'Бекзат pgtap-087', (s.t).title, (s.t).body,
                          (s.t).priority, (s.t).deadline, null)
       from s087 s where s.k = 'T1' $$,
  'P0001', 'invalid_transition', 'handed-in work is not handed over by a handover judged before the hand-in');
set local request.jwt.claims = '{}';
select is((select status::text from tasks where id = '08700000-0000-0000-0000-000000000c01'), 'pending_review',
          'the handed-in work stays on the director''s desk');
select is((select count(*)::int from tasks where parent_task_id = '08700000-0000-0000-0000-000000000c01'), 0,
          'no copy of it for anybody');

-- two handovers of one task: the first goes through reassign_task, the second was judged before it
set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok(reassign_task('08700000-0000-0000-0000-000000000c02', '08700000-0000-0000-0000-0000000000a3') ->> 'new_task_id' is not null,
          '«Переназначить» hands T2 to E2');
reset role;
select throws_ok(
  $$ select task_handover(s.t, '08700000-0000-0000-0000-0000000000a4', 'Дана pgtap-087', (s.t).title, (s.t).body,
                          (s.t).priority, (s.t).deadline, null)
       from s087 s where s.k = 'T2' $$,
  'P0001', 'invalid_transition', 'a second handover of the same task is refused');
set local request.jwt.claims = '{}';
select is((select count(*)::int from tasks
            where parent_task_id = '08700000-0000-0000-0000-000000000c02' and status not in ('done', 'revoked')), 1,
          'one live copy');
select is((select string_agg(p.full_name, ',') from tasks t join profiles p on p.id = t.assignee_id
            where t.parent_task_id = '08700000-0000-0000-0000-000000000c02'), 'Бекзат pgtap-087',
          'the first handover''s');

-- ---------------------------------------------------------------------------
-- 4. A reaction's account counts the refunds of its own disputed minuses
-- ---------------------------------------------------------------------------
-- ❤️ (+100), then 🔥 (−90); E3 disputes the −90 and the director gives it back (+90)
set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select react_to_task('08700000-0000-0000-0000-000000000c08', 'heart');
select react_to_task('08700000-0000-0000-0000-000000000c08', 'fire');
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select dispute_points((select id from point_transactions where user_id = '08700000-0000-0000-0000-0000000000a4' and amount = -90),
                      'было же сердце');
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select resolve_points_dispute((select id from point_disputes where user_id = '08700000-0000-0000-0000-0000000000a4'), true);
reset role;
set local request.jwt.claims = '{}';
select is((select sum(amount)::int from point_transactions where user_id = '08700000-0000-0000-0000-0000000000a4'), 100,
          'the refund stands while the reaction stays');

set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select react_to_task('08700000-0000-0000-0000-000000000c08', null);
reset role;
set local request.jwt.claims = '{}';
select is((select sum(amount)::int from point_transactions where user_id = '08700000-0000-0000-0000-0000000000a4'), 0,
          'taken off, the reaction nets zero to its person — its refund counted');

set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select react_to_task('08700000-0000-0000-0000-000000000c08', 'heart');
reset role;
set local request.jwt.claims = '{}';
select is((select sum(amount)::int from point_transactions where user_id = '08700000-0000-0000-0000-0000000000a4'), 100,
          'put again, ❤️ pays its price once');

-- the push of that ❤️ is with the sender (claimed); the director changes the mark: the row on its way
-- keeps its words, the new mark is queued on its own
update notification_deliveries d set claimed_at = now()
 where d.user_id = '08700000-0000-0000-0000-0000000000a4' and d.event_kind = 'reaction' and d.status = 'queued';
set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select react_to_task('08700000-0000-0000-0000-000000000c08', 'fire');
reset role;
set local request.jwt.claims = '{}';
select is((select array[count(*) filter (where d.claimed_at is not null), count(*) filter (where d.claimed_at is null)]::int[]
             from notification_deliveries d
            where d.user_id = '08700000-0000-0000-0000-0000000000a4' and d.event_kind = 'reaction' and d.status = 'queued'),
          array[1, 1], 'a reaction push already claimed is not rewritten: the changed mark has its own row');

-- ❤️ (+100) taken off (−100); E4 disputes the −100 and the director gives it back: ❤️ again pays nothing more
set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select react_to_task('08700000-0000-0000-0000-000000000c09', 'heart');
select react_to_task('08700000-0000-0000-0000-000000000c09', null);
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select dispute_points((select id from point_transactions where user_id = '08700000-0000-0000-0000-0000000000a5' and amount = -100),
                      'за что сняли?');
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select resolve_points_dispute((select id from point_disputes where user_id = '08700000-0000-0000-0000-0000000000a5'), true);
select is((react_to_task('08700000-0000-0000-0000-000000000c09', 'heart') ->> 'points')::int, 0,
          'the minus given back already paid the ❤️: putting it again pays nothing');
reset role;
set local request.jwt.claims = '{}';
select is((select sum(amount)::int from point_transactions where user_id = '08700000-0000-0000-0000-0000000000a5'), 100,
          'one ❤️, 100 in all');

-- ---------------------------------------------------------------------------
-- 5. A daily-report minus comes back once
-- ---------------------------------------------------------------------------
-- E2: R1 and R3 missed (−10 each), R5 missed (−10)
insert into daily_reports (id, company_id, user_id, report_date, status) values
  ('08700000-0000-0000-0000-000000000d01', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a3', current_date - 5, 'missed'),
  ('08700000-0000-0000-0000-000000000d03', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a3', current_date - 4, 'missed'),
  ('08700000-0000-0000-0000-000000000d05', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a3', current_date - 3, 'missed');
insert into point_transactions (id, company_id, user_id, amount, reason, source, rule_code, daily_report_id) values
  ('08700000-0000-0000-0000-000000000e01', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a3',
   -10, 'не сдан отчёт', 'auto_rule', 'daily_report_missed', '08700000-0000-0000-0000-000000000d01'),
  ('08700000-0000-0000-0000-000000000e03', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a3',
   -10, 'не сдан отчёт', 'auto_rule', 'daily_report_missed', '08700000-0000-0000-0000-000000000d03'),
  ('08700000-0000-0000-0000-000000000e05', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a3',
   -10, 'не сдан отчёт', 'auto_rule', 'daily_report_missed', '08700000-0000-0000-0000-000000000d05');

-- R1: the director excuses the day; a dispute on its minus was written beside it (what two actions at
-- once left before the shared lock)
set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select excuse_daily_report('08700000-0000-0000-0000-000000000d01', 'болел');
reset role;
set local request.jwt.claims = '{}';
insert into point_disputes (id, company_id, transaction_id, user_id, text) values
  ('08700000-0000-0000-0000-000000000f01', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-000000000e01',
   '08700000-0000-0000-0000-0000000000a3', 'я болел');

set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ select resolve_points_dispute('08700000-0000-0000-0000-000000000f01', true) $$,
  'P0001', 'already_refunded', '«Вернуть» on a minus the excuse gave back is refused');
reset role;
select is((select (daily_report_json(r) ->> 'points')::int from daily_reports r where r.id = '08700000-0000-0000-0000-000000000d01'), 0,
          'the excused day nets zero, not plus');
set local role authenticated;
select lives_ok($$ select resolve_points_dispute('08700000-0000-0000-0000-000000000f01', false) $$,
                '«Оставить» still answers it');
select is((select status from point_disputes where id = '08700000-0000-0000-0000-000000000f01'), 'kept',
          'and closes the dispute');

-- R3: the soft start gave the minus back; a dispute on it is still open
reset role;
set local request.jwt.claims = '{}';
insert into point_transactions (company_id, user_id, amount, reason, source, rule_code, daily_report_id) values
  ('08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a3', 10,
   'возврат штрафа: до первого отчёта не штрафуем', 'auto_rule', 'daily_report_missed_refund', '08700000-0000-0000-0000-000000000d03');
insert into point_disputes (id, company_id, transaction_id, user_id, text) values
  ('08700000-0000-0000-0000-000000000f03', '08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-000000000e03',
   '08700000-0000-0000-0000-0000000000a3', 'я был на объекте');
set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ select resolve_points_dispute('08700000-0000-0000-0000-000000000f03', true) $$,
  'P0001', 'already_refunded', '«Вернуть» on a minus the soft start gave back is refused');
reset role;
select is((select (daily_report_json(r) ->> 'points')::int from daily_reports r where r.id = '08700000-0000-0000-0000-000000000d03'), 0,
          'that day nets zero too');

-- the soft start's give-back and the excuse's are one key
set local request.jwt.claims = '{}';
select throws_ok(
  $$ insert into point_transactions (company_id, user_id, amount, reason, source, rule_code, daily_report_id)
     values ('08700000-0000-0000-0000-000000000a00', '08700000-0000-0000-0000-0000000000a3', 10, 'pgtap-087 второй возврат',
             'auto_rule', 'daily_report_missed_refund', '08700000-0000-0000-0000-000000000d01') $$,
  '23505', null, 'a second give-back of an excused day is refused by the key');

-- R5, one after the other: dispute, «Вернуть», then the excuse gives back nothing more
set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok(
  $$ select dispute_points('08700000-0000-0000-0000-000000000e05', 'был у клиента') $$,
  'a daily-report minus is disputed');
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(resolve_points_dispute((select d.id from point_disputes d where d.transaction_id = '08700000-0000-0000-0000-000000000e05'), true) ->> 'status',
          'refunded', 'and given back');
select is((excuse_daily_report('08700000-0000-0000-0000-000000000d05', 'был у клиента') ->> 'points_returned')::int, 0,
          'the excuse afterwards gives back nothing more');
reset role;
select is((select (daily_report_json(r) ->> 'points')::int from daily_reports r where r.id = '08700000-0000-0000-0000-000000000d05'), 0,
          'the day nets zero');

-- ---------------------------------------------------------------------------
-- 6. «Очистить закрытые» takes the closed, leaves the open
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"08700000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select purge_closed_tasks();
reset role;
set local request.jwt.claims = '{}';
select is((select count(*)::int from tasks where id in ('08700000-0000-0000-0000-000000000c05', '08700000-0000-0000-0000-000000000c06')), 0,
          'the refused and the done task are cleared');
select is((select status::text from tasks where id = '08700000-0000-0000-0000-000000000c07'), 'sent',
          'an open task stays');

select * from finish();
rollback;
