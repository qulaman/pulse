-- The company boundary on the RPCs and reads no other file crosses (principle 6, D-134): a director,
-- an employee — and, where the role alone would refuse them first, a head, a secretary, a shopkeeper
-- and the wall of company A — call each of these with company B's ids and are refused (the error
-- the function raises, an empty answer, or an answer of A's rows only); a client_request_id that B
-- already used never replays B's saved answer to A; A's own rows still answer where a check needs a
-- positive side. At the end every row of company B, in every table with company_id, is as it was.
-- Points: dispute_points, resolve_points_dispute, the point_disputes table, the point_balances view.
-- Shop: cancel_shop_order, set_shop_order_status. Daily reports: mark_daily_reports_seen,
-- check_daily_reports, excuse_daily_report, person_daily_reports, remind_daily_report,
-- team_daily_reports_feed. Errands: errand_answer, errand_ask, errand_eta, errand_nudge, errand_result,
-- transition_errand. Visits: answer_visit, announce_visit. Meetings: delete_event, edit_event,
-- respond_event. Announcements: send_announcements_now. Pushes: push_health. Wall: tv_calendar,
-- tv_heartbeat.
-- Own fixtures (T — today in Aqtobe; reports on every day from T−10, delivery window all day):
-- company A — director DA, head MA of department DPA with employee EA in it, secretary SA,
-- shopkeeper KA, wall TA; company B — director DB, employee EB, secretary SB, and a row in each
-- table the calls touch. People are 30 days old, so A's EA is «без отчёта» on the days before T.
begin;
select plan(80);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
create temp table d084 as
select (now() at time zone 'Asia/Aqtobe')::date as today;
grant select on d084 to public;

insert into companies (id, name, settings)
select x.id, x.name,
       jsonb_build_object(
         'delivery_window', jsonb_build_object('from', '00:00', 'to', '23:59'),
         'daily_report', jsonb_build_object(
           'enabled', true,
           'workdays', jsonb_build_array(1, 2, 3, 4, 5, 6, 7),
           'started_on', to_char(today - 10, 'YYYY-MM-DD')))
  from d084,
       (values ('08400000-0000-0000-0000-00000000000a'::uuid, 'pgtap-084 Компания A'),
               ('08400000-0000-0000-0000-00000000000b'::uuid, 'pgtap-084 Компания B')) x(id, name);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-084-' || u.tag || '@demo.local', now(), now(),
       '', '', '', '', '', '', '', ''
  from (values ('08400000-0000-0000-0000-0000000000a1'::uuid, 'da'), ('08400000-0000-0000-0000-0000000000a2'::uuid, 'ma'),
               ('08400000-0000-0000-0000-0000000000a3'::uuid, 'ea'), ('08400000-0000-0000-0000-0000000000a4'::uuid, 'sa'),
               ('08400000-0000-0000-0000-0000000000a5'::uuid, 'ka'), ('08400000-0000-0000-0000-0000000000a6'::uuid, 'ta'),
               ('08400000-0000-0000-0000-0000000000b1'::uuid, 'db'), ('08400000-0000-0000-0000-0000000000b3'::uuid, 'eb'),
               ('08400000-0000-0000-0000-0000000000b4'::uuid, 'sb')) u(id, tag);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at)
select x.id, x.company, x.name, x.role::user_role, true, 'active', now() - interval '30 days'
  from (values
    ('08400000-0000-0000-0000-0000000000a1'::uuid, '08400000-0000-0000-0000-00000000000a'::uuid, 'pgtap-084 Директор A', 'director'),
    ('08400000-0000-0000-0000-0000000000a2'::uuid, '08400000-0000-0000-0000-00000000000a'::uuid, 'pgtap-084 Руководитель A', 'manager'),
    ('08400000-0000-0000-0000-0000000000a3'::uuid, '08400000-0000-0000-0000-00000000000a'::uuid, 'pgtap-084 Сотрудник A', 'employee'),
    ('08400000-0000-0000-0000-0000000000a4'::uuid, '08400000-0000-0000-0000-00000000000a'::uuid, 'pgtap-084 Секретарь A', 'secretary'),
    ('08400000-0000-0000-0000-0000000000a5'::uuid, '08400000-0000-0000-0000-00000000000a'::uuid, 'pgtap-084 Завхоз A', 'shopkeeper'),
    ('08400000-0000-0000-0000-0000000000a6'::uuid, '08400000-0000-0000-0000-00000000000a'::uuid, 'pgtap-084 Экран A', 'tv'),
    ('08400000-0000-0000-0000-0000000000b1'::uuid, '08400000-0000-0000-0000-00000000000b'::uuid, 'pgtap-084 Директор B', 'director'),
    ('08400000-0000-0000-0000-0000000000b3'::uuid, '08400000-0000-0000-0000-00000000000b'::uuid, 'pgtap-084 Сотрудник B', 'employee'),
    ('08400000-0000-0000-0000-0000000000b4'::uuid, '08400000-0000-0000-0000-00000000000b'::uuid, 'pgtap-084 Секретарь B', 'secretary')
  ) as x(id, company, name, role);

-- departments: A's head leads EA; B's employee sits in B's own department
insert into departments (id, company_id, name, head_id) values
  ('08400000-0000-0000-0000-000000000d0a', '08400000-0000-0000-0000-00000000000a', 'pgtap-084 Отдел A',
   '08400000-0000-0000-0000-0000000000a2'),
  ('08400000-0000-0000-0000-000000000d0b', '08400000-0000-0000-0000-00000000000b', 'pgtap-084 Отдел B', null);
update profiles set department_id = '08400000-0000-0000-0000-000000000d0a'
 where id in ('08400000-0000-0000-0000-0000000000a2', '08400000-0000-0000-0000-0000000000a3');
update profiles set department_id = '08400000-0000-0000-0000-000000000d0b'
 where id = '08400000-0000-0000-0000-0000000000b3';

-- meetings: one in each company tomorrow, B's with its employee invited
insert into events (id, company_id, author_id, title, starts_at) values
  ('08400000-0000-0000-0000-000000000e0a', '08400000-0000-0000-0000-00000000000a',
   '08400000-0000-0000-0000-0000000000a1', 'pgtap-084 встреча A', now() + interval '1 day'),
  ('08400000-0000-0000-0000-000000000e0b', '08400000-0000-0000-0000-00000000000b',
   '08400000-0000-0000-0000-0000000000b1', 'pgtap-084 встреча B', now() + interval '1 day');
insert into event_participants (event_id, user_id) values
  ('08400000-0000-0000-0000-000000000e0b', '08400000-0000-0000-0000-0000000000b3');

-- B's errands: one waiting with a question, one taken by B's secretary, one just done by her
insert into errands (id, company_id, author_id, kind, label, status, claimed_by, accepted_at, done_at, question, asked_at) values
  ('08400000-0000-0000-0000-000000000101', '08400000-0000-0000-0000-00000000000b', '08400000-0000-0000-0000-0000000000b1',
   'coffee', 'pgtap-084 кофе B', 'sent', null, null, null, 'pgtap-084 с сахаром?', now()),
  ('08400000-0000-0000-0000-000000000102', '08400000-0000-0000-0000-00000000000b', '08400000-0000-0000-0000-0000000000b1',
   'tea', 'pgtap-084 чай B', 'accepted', '08400000-0000-0000-0000-0000000000b4', now(), null, null, null),
  ('08400000-0000-0000-0000-000000000103', '08400000-0000-0000-0000-00000000000b', '08400000-0000-0000-0000-0000000000b1',
   'tea', 'pgtap-084 готово B', 'done', '08400000-0000-0000-0000-0000000000b4', now() - interval '10 minutes',
   now() - interval '5 minutes', null, null);

-- B's visitor, waiting and already on B's wall version
insert into visits (id, company_id, author_id, kind, status, note, client_request_id, tv_version) values
  ('08400000-0000-0000-0000-000000000201', '08400000-0000-0000-0000-00000000000b', '08400000-0000-0000-0000-0000000000b4',
   'visitor', 'waiting', 'pgtap-084 гость B', '08400000-0000-0000-0000-000000000c21', 1);

-- B's shop: an item and EB's pending order with its hold
insert into shop_items (id, company_id, title, price, stock) values
  ('08400000-0000-0000-0000-000000000301', '08400000-0000-0000-0000-00000000000b', 'pgtap-084 награда B', 10, 5);
insert into point_transactions (id, company_id, user_id, amount, reason, source) values
  ('08400000-0000-0000-0000-000000000401', '08400000-0000-0000-0000-00000000000b', '08400000-0000-0000-0000-0000000000b3',
   50, 'pgtap-084 премия B', 'manual'),
  ('08400000-0000-0000-0000-000000000402', '08400000-0000-0000-0000-00000000000b', '08400000-0000-0000-0000-0000000000b3',
   -5, 'pgtap-084 штраф B', 'manual'),
  ('08400000-0000-0000-0000-000000000411', '08400000-0000-0000-0000-00000000000a', '08400000-0000-0000-0000-0000000000a3',
   20, 'pgtap-084 премия A', 'manual'),
  ('08400000-0000-0000-0000-000000000412', '08400000-0000-0000-0000-00000000000a', '08400000-0000-0000-0000-0000000000a3',
   -3, 'pgtap-084 штраф A', 'manual');
insert into orders (id, company_id, user_id, item_id, price, stock_reserved) values
  ('08400000-0000-0000-0000-000000000302', '08400000-0000-0000-0000-00000000000b', '08400000-0000-0000-0000-0000000000b3',
   '08400000-0000-0000-0000-000000000301', 10, true);
insert into point_transactions (id, company_id, user_id, amount, reason, source, order_id) values
  ('08400000-0000-0000-0000-000000000403', '08400000-0000-0000-0000-00000000000b', '08400000-0000-0000-0000-0000000000b3',
   -10, 'pgtap-084 заказ B', 'shop_hold', '08400000-0000-0000-0000-000000000302');

-- an open dispute on each company's minus
insert into point_disputes (id, company_id, transaction_id, user_id, text) values
  ('08400000-0000-0000-0000-000000000404', '08400000-0000-0000-0000-00000000000b', '08400000-0000-0000-0000-000000000402',
   '08400000-0000-0000-0000-0000000000b3', 'pgtap-084 не согласен B'),
  ('08400000-0000-0000-0000-000000000414', '08400000-0000-0000-0000-00000000000a', '08400000-0000-0000-0000-000000000412',
   '08400000-0000-0000-0000-0000000000a3', 'pgtap-084 не согласен A');

-- daily reports: B's EB handed in on T−1 and missed T−2; A's EA handed in on T−1
insert into daily_reports (id, company_id, user_id, report_date, status, summary, submitted_at)
select x.id, x.company, x.person, d084.today - x.back, x.status, x.summary,
       case when x.status = 'submitted' then now() - interval '1 day' end
  from d084,
       (values
         ('08400000-0000-0000-0000-000000000501'::uuid, '08400000-0000-0000-0000-00000000000b'::uuid,
          '08400000-0000-0000-0000-0000000000b3'::uuid, 1, 'submitted', 'pgtap-084 отчёт B'),
         ('08400000-0000-0000-0000-000000000502'::uuid, '08400000-0000-0000-0000-00000000000b'::uuid,
          '08400000-0000-0000-0000-0000000000b3'::uuid, 2, 'missed', null),
         ('08400000-0000-0000-0000-000000000511'::uuid, '08400000-0000-0000-0000-00000000000a'::uuid,
          '08400000-0000-0000-0000-0000000000a3'::uuid, 1, 'submitted', 'pgtap-084 отчёт A')
       ) x(id, company, person, back, status, summary);

-- B's announcement and a push of it still waiting for later
insert into announcements (id, company_id, author_id, transcript) values
  ('08400000-0000-0000-0000-000000000601', '08400000-0000-0000-0000-00000000000b',
   '08400000-0000-0000-0000-0000000000b1', 'pgtap-084 объявление B');
insert into notification_deliveries (id, company_id, user_id, event_kind, meta, deliver_after) values
  ('08400000-0000-0000-0000-000000000602', '08400000-0000-0000-0000-00000000000b', '08400000-0000-0000-0000-0000000000b3',
   'announcement', '{"announcement_id": "08400000-0000-0000-0000-000000000601", "title": "pgtap-084", "body": "B"}',
   now() + interval '6 hours');

-- B's wall, seen an hour ago
insert into tv_state (company_id, seen_at, applied_version) values
  ('08400000-0000-0000-0000-00000000000b', now() - interval '1 hour', 1);

-- a request id B's director already used, with B's saved answer
insert into ingest_batches (company_id, user_id, client_request_id, result) values
  ('08400000-0000-0000-0000-00000000000b', '08400000-0000-0000-0000-0000000000b1',
   '08400000-0000-0000-0000-000000000c01', '{"pgtap_084": "B"}');

-- Every row of company B: per table with company_id, its count and a hash of its rows; the company
-- itself; the two link tables through their parent
create function pg_temp.b084_rows() returns table (rel text, cnt bigint, hash text)
language plpgsql as $$
declare
  t text;
  v_b constant uuid := '08400000-0000-0000-0000-00000000000b';
begin
  for t in
    select c.relname from pg_class c
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
       and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'company_id' and not a.attisdropped)
  loop
    rel := t;
    execute format(
      'select count(*), coalesce(md5(string_agg(md5(to_jsonb(x)::text), %L order by md5(to_jsonb(x)::text))), %L)
         from public.%I x where x.company_id = $1', ',', '', t)
      into cnt, hash using v_b;
    return next;
  end loop;
  rel := 'companies';
  select count(*), coalesce(md5(string_agg(to_jsonb(c)::text, ',')), '') into cnt, hash
    from public.companies c where c.id = v_b;
  return next;
  rel := 'event_participants';
  select count(*), coalesce(md5(string_agg(md5(to_jsonb(p)::text), ',' order by md5(to_jsonb(p)::text))), '') into cnt, hash
    from public.event_participants p join public.events e on e.id = p.event_id where e.company_id = v_b;
  return next;
  rel := 'announcement_acks';
  select count(*), coalesce(md5(string_agg(md5(to_jsonb(k)::text), ',' order by md5(to_jsonb(k)::text))), '') into cnt, hash
    from public.announcement_acks k join public.announcements a on a.id = k.announcement_id where a.company_id = v_b;
  return next;
end $$;

create temp table b084_before as select * from pg_temp.b084_rows();

-- ---------------------------------------------------------------------------
-- 1. Reads: point_disputes and point_balances show A's rows to A, never B's
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is(
  (select array_agg(id order by id) from point_disputes),
  array['08400000-0000-0000-0000-000000000414']::uuid[],
  'A''s director reads A''s dispute and not B''s'
);
select is(
  (select array_agg(distinct company_id) from point_balances),
  array['08400000-0000-0000-0000-00000000000a']::uuid[],
  'A''s director reads balances of A only'
);
select is(
  (select count(*)::int from point_balances where user_id = '08400000-0000-0000-0000-0000000000b3'),
  0, 'B''s employee has no balance line for A''s director'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select is(
  (select array_agg(id order by id) from point_disputes),
  array['08400000-0000-0000-0000-000000000414']::uuid[],
  'A''s employee reads his own dispute and not B''s'
);
select is(
  (select count(*)::int from point_balances where company_id = '08400000-0000-0000-0000-00000000000b'),
  0, 'A''s employee reads no balance of B'
);

-- ---------------------------------------------------------------------------
-- 2. Points: «Оспорить» and its answer
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select throws_ok(
  $$ select dispute_points('08400000-0000-0000-0000-000000000402', 'pgtap-084 чужой') $$,
  'P0001', 'not_found', 'A''s director cannot dispute B''s minus'
);
select throws_ok(
  $$ select resolve_points_dispute('08400000-0000-0000-0000-000000000404', true) $$,
  'P0001', 'not_found', 'A''s director cannot answer B''s dispute'
);
select throws_ok(
  $$ select resolve_points_dispute('08400000-0000-0000-0000-000000000404', true, null, '08400000-0000-0000-0000-000000000c01') $$,
  'P0001', 'not_found', 'nor with a request id B already used: B''s saved answer is not replayed'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select throws_ok(
  $$ select dispute_points('08400000-0000-0000-0000-000000000402', 'pgtap-084 чужой') $$,
  'P0001', 'not_found', 'A''s employee cannot dispute B''s minus'
);
select throws_ok(
  $$ select resolve_points_dispute('08400000-0000-0000-0000-000000000404', true) $$,
  'P0001', 'forbidden', 'A''s employee cannot answer B''s dispute'
);

-- ---------------------------------------------------------------------------
-- 3. Shop orders
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select throws_ok(
  $$ select cancel_shop_order('08400000-0000-0000-0000-000000000302') $$,
  'P0001', 'order_not_found', 'A''s director cannot cancel B''s order'
);
select throws_ok(
  $$ select set_shop_order_status('08400000-0000-0000-0000-000000000302', 'approved') $$,
  'P0001', 'order_not_found', 'nor approve it'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select throws_ok(
  $$ select cancel_shop_order('08400000-0000-0000-0000-000000000302') $$,
  'P0001', 'order_not_found', 'A''s employee cannot cancel B''s order'
);
select throws_ok(
  $$ select set_shop_order_status('08400000-0000-0000-0000-000000000302', 'approved') $$,
  'P0001', 'forbidden', 'nor approve it'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a5","role":"authenticated"}';

select throws_ok(
  $$ select cancel_shop_order('08400000-0000-0000-0000-000000000302') $$,
  'P0001', 'order_not_found', 'A''s shopkeeper cannot cancel B''s order'
);
select throws_ok(
  $$ select set_shop_order_status('08400000-0000-0000-0000-000000000302', 'delivered') $$,
  'P0001', 'order_not_found', 'nor hand it out'
);

-- ---------------------------------------------------------------------------
-- 4. Daily reports
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is(
  jsonb_path_query_array(mark_daily_reports_seen(array['08400000-0000-0000-0000-000000000511',
                                                       '08400000-0000-0000-0000-000000000501']::uuid[]), '$.reports[*].id'),
  '["08400000-0000-0000-0000-000000000511"]'::jsonb,
  'A''s director marks A''s report seen, B''s is not touched nor returned'
);
select is(
  jsonb_path_query_array(check_daily_reports(array['08400000-0000-0000-0000-000000000511',
                                                   '08400000-0000-0000-0000-000000000501']::uuid[], true), '$.reports[*].id'),
  '["08400000-0000-0000-0000-000000000511"]'::jsonb,
  'A''s director checks A''s report, B''s is not touched nor returned'
);
select throws_ok(
  $$ select excuse_daily_report('08400000-0000-0000-0000-000000000502', 'pgtap-084 причина') $$,
  'P0001', 'not_found', 'A''s director cannot excuse B''s missed day'
);
select is(
  (select person_daily_reports('08400000-0000-0000-0000-0000000000b3', d084.today - 30, d084.today) from d084),
  '[]'::jsonb, 'A''s director reads no report of B''s employee'
);
select is(
  (select jsonb_path_query_array(person_daily_reports('08400000-0000-0000-0000-0000000000a3', d084.today - 30, d084.today), '$[*].id') from d084),
  '["08400000-0000-0000-0000-000000000511"]'::jsonb, 'while A''s employee''s report reads as before'
);
select is(
  remind_daily_report(array['08400000-0000-0000-0000-0000000000b3']::uuid[]),
  jsonb_build_object('reminded', '[]'::jsonb,
                     'skipped', jsonb_build_array(jsonb_build_object('user_id', '08400000-0000-0000-0000-0000000000b3', 'reason', 'not_due')),
                     'deliver_after', null, 'duplicate', false),
  'A''s director cannot remind B''s employee: he reads as nobody'
);
select is(
  (select position('08400000-0000-0000-0000-0000000000a3' in f::text) > 0
          and position('08400000-0000-0000-0000-0000000000b3' in f::text) = 0
          and position('08400000-0000-0000-0000-000000000501' in f::text) = 0
     from (select team_daily_reports_feed(null, 7) f) x),
  true, '«Подряд» of A''s director lists A''s employee and nothing of B'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select throws_ok(
  $$ select mark_daily_reports_seen(array['08400000-0000-0000-0000-000000000501']::uuid[]) $$,
  'P0001', 'forbidden', 'A''s employee cannot mark B''s report seen'
);
select throws_ok(
  $$ select check_daily_reports(array['08400000-0000-0000-0000-000000000501']::uuid[], true) $$,
  'P0001', 'forbidden', 'nor check it'
);
select throws_ok(
  $$ select excuse_daily_report('08400000-0000-0000-0000-000000000502', 'pgtap-084 причина') $$,
  'P0001', 'forbidden', 'nor excuse B''s missed day'
);
select throws_ok(
  $$ select person_daily_reports('08400000-0000-0000-0000-0000000000b3', current_date - 30, current_date) $$,
  'P0001', 'forbidden', 'nor read B''s employee''s reports'
);
select throws_ok(
  $$ select remind_daily_report(array['08400000-0000-0000-0000-0000000000b3']::uuid[]) $$,
  'P0001', 'forbidden', 'nor remind him'
);
select throws_ok(
  $$ select team_daily_reports_feed() $$,
  'P0001', 'forbidden', 'nor read «Подряд»'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a2","role":"authenticated"}';

select is(
  (select person_daily_reports('08400000-0000-0000-0000-0000000000b3', d084.today - 30, d084.today) from d084),
  '[]'::jsonb, 'A''s head reads no report of B''s employee'
);
select is(
  remind_daily_report(array['08400000-0000-0000-0000-0000000000b3']::uuid[]),
  jsonb_build_object('reminded', '[]'::jsonb,
                     'skipped', jsonb_build_array(jsonb_build_object('user_id', '08400000-0000-0000-0000-0000000000b3', 'reason', 'not_due')),
                     'deliver_after', null, 'duplicate', false),
  'nor reminds him'
);
select is(
  (select position('08400000-0000-0000-0000-0000000000a3' in f::text) > 0
          and position('08400000-0000-0000-0000-0000000000b3' in f::text) = 0
          and position('08400000-0000-0000-0000-000000000501' in f::text) = 0
     from (select team_daily_reports_feed(null, 7) f) x),
  true, '«Подряд» of A''s head lists his employee and nothing of B'
);

-- ---------------------------------------------------------------------------
-- 5. Errands
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select throws_ok(
  $$ select errand_answer('08400000-0000-0000-0000-000000000101', 'pgtap-084 да') $$,
  'P0001', 'forbidden', 'A''s director cannot answer the question on B''s errand'
);
select throws_ok(
  $$ select errand_ask('08400000-0000-0000-0000-000000000101', 'pgtap-084 вопрос') $$,
  'P0001', 'forbidden', 'nor ask on it'
);
select throws_ok(
  $$ select errand_eta('08400000-0000-0000-0000-000000000102', 10) $$,
  'P0001', 'forbidden', 'nor set the time of B''s taken errand'
);
select throws_ok(
  $$ select errand_nudge('08400000-0000-0000-0000-000000000101') $$,
  'P0001', 'forbidden', 'nor nudge B''s secretaries'
);
select throws_ok(
  $$ select errand_nudge('08400000-0000-0000-0000-000000000101', '08400000-0000-0000-0000-000000000c01') $$,
  'P0001', 'forbidden', 'nor with a request id B already used'
);
select throws_ok(
  $$ select errand_result('08400000-0000-0000-0000-000000000103', 'pgtap-084 итог') $$,
  'P0001', 'forbidden', 'nor write the result of B''s done errand'
);
select throws_ok(
  $$ select transition_errand('08400000-0000-0000-0000-000000000101', 'cancelled') $$,
  'P0001', 'forbidden', 'nor cancel B''s errand'
);
select throws_ok(
  $$ select transition_errand('08400000-0000-0000-0000-000000000101', 'cancelled', null, '08400000-0000-0000-0000-000000000c01') $$,
  'P0001', 'forbidden', 'nor with a request id B already used'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select throws_ok(
  $$ select errand_answer('08400000-0000-0000-0000-000000000101', 'pgtap-084 да') $$,
  'P0001', 'forbidden', 'A''s employee cannot answer on B''s errand'
);
select throws_ok(
  $$ select errand_ask('08400000-0000-0000-0000-000000000101', 'pgtap-084 вопрос') $$,
  'P0001', 'forbidden', 'nor ask on it'
);
select throws_ok(
  $$ select errand_eta('08400000-0000-0000-0000-000000000102', 10) $$,
  'P0001', 'forbidden', 'nor set its time'
);
select throws_ok(
  $$ select errand_nudge('08400000-0000-0000-0000-000000000101') $$,
  'P0001', 'forbidden', 'nor nudge it'
);
select throws_ok(
  $$ select errand_result('08400000-0000-0000-0000-000000000103', 'pgtap-084 итог') $$,
  'P0001', 'forbidden', 'nor write its result'
);
select throws_ok(
  $$ select transition_errand('08400000-0000-0000-0000-000000000101', 'accepted') $$,
  'P0001', 'forbidden', 'nor take it'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a4","role":"authenticated"}';

select throws_ok(
  $$ select errand_ask('08400000-0000-0000-0000-000000000101', 'pgtap-084 вопрос') $$,
  'P0001', 'forbidden', 'A''s secretary cannot ask on B''s errand'
);
select throws_ok(
  $$ select errand_eta('08400000-0000-0000-0000-000000000102', 10) $$,
  'P0001', 'forbidden', 'nor set the time of B''s taken errand'
);
select throws_ok(
  $$ select errand_result('08400000-0000-0000-0000-000000000103', 'pgtap-084 итог') $$,
  'P0001', 'forbidden', 'nor write the result of B''s done errand'
);
select throws_ok(
  $$ select transition_errand('08400000-0000-0000-0000-000000000101', 'accepted') $$,
  'P0001', 'forbidden', 'nor take B''s errand'
);
select throws_ok(
  $$ select transition_errand('08400000-0000-0000-0000-000000000102', 'done') $$,
  'P0001', 'forbidden', 'nor finish B''s taken errand'
);
select throws_ok(
  $$ select transition_errand('08400000-0000-0000-0000-000000000102', 'declined') $$,
  'P0001', 'forbidden', 'nor decline it'
);

-- ---------------------------------------------------------------------------
-- 6. Visits
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select throws_ok(
  $$ select answer_visit('08400000-0000-0000-0000-000000000201', 'invited') $$,
  'P0001', 'forbidden', 'A''s director cannot answer B''s visitor'
);
select throws_ok(
  $$ select announce_visit('pgtap-084 гость') $$,
  'P0001', 'forbidden', 'and announces no visitor himself'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select throws_ok(
  $$ select answer_visit('08400000-0000-0000-0000-000000000201', 'invited') $$,
  'P0001', 'forbidden', 'A''s employee cannot answer B''s visitor'
);
select throws_ok(
  $$ select announce_visit('pgtap-084 гость') $$,
  'P0001', 'forbidden', 'nor announce one'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a4","role":"authenticated"}';

-- visits_client_request_idx is one index over all companies: B's request id is refused outright
select throws_ok(
  $$ select announce_visit('pgtap-084 гость A', '08400000-0000-0000-0000-000000000c21') $$,
  '23505', null, 'A''s secretary with the request id of B''s visit does not get B''s visit back'
);
select is(
  (select v.company_id from announce_visit('pgtap-084 гость A', '08400000-0000-0000-0000-000000000c22') v),
  '08400000-0000-0000-0000-00000000000a'::uuid,
  'her own announcement goes to A'
);

-- ---------------------------------------------------------------------------
-- 7. Meetings
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select lives_ok(
  $$ select delete_event('08400000-0000-0000-0000-000000000e0b') $$,
  'A''s director deleting B''s meeting finds nothing to delete (checked below)'
);
select throws_ok(
  $$ select edit_event('08400000-0000-0000-0000-000000000e0b', 'pgtap-084 чужая', now() + interval '2 days') $$,
  'P0001', 'event_not_found', 'A''s director cannot edit B''s meeting'
);
select throws_ok(
  $$ select respond_event('08400000-0000-0000-0000-000000000e0b', 'declined', 'pgtap-084 нет') $$,
  'P0001', 'forbidden', 'nor answer its invitation'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select throws_ok(
  $$ select delete_event('08400000-0000-0000-0000-000000000e0b') $$,
  'P0001', 'forbidden', 'A''s employee cannot delete B''s meeting'
);
select throws_ok(
  $$ select edit_event('08400000-0000-0000-0000-000000000e0b', 'pgtap-084 чужая', now() + interval '2 days') $$,
  'P0001', 'forbidden', 'nor edit it'
);
select throws_ok(
  $$ select respond_event('08400000-0000-0000-0000-000000000e0b', 'going') $$,
  'P0001', 'forbidden', 'nor answer its invitation'
);

-- ---------------------------------------------------------------------------
-- 8. Announcements «отправить сейчас»
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is(
  send_announcements_now(array['08400000-0000-0000-0000-000000000601']::uuid[]),
  '{"released": 0, "duplicate": false}'::jsonb,
  'A''s director releases no waiting push of B''s announcement'
);
select is(
  send_announcements_now(array['08400000-0000-0000-0000-000000000601']::uuid[], '08400000-0000-0000-0000-000000000c01'),
  '{"released": 0, "duplicate": false}'::jsonb,
  'nor with a request id B already used: B''s saved answer is not replayed'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select throws_ok(
  $$ select send_announcements_now(array['08400000-0000-0000-0000-000000000601']::uuid[]) $$,
  'P0001', 'forbidden', 'A''s employee releases nothing'
);

-- ---------------------------------------------------------------------------
-- 9. Push health
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is(
  (select array_agg(user_id order by user_id) from push_health()),
  array['08400000-0000-0000-0000-0000000000a1', '08400000-0000-0000-0000-0000000000a2', '08400000-0000-0000-0000-0000000000a3',
        '08400000-0000-0000-0000-0000000000a4', '08400000-0000-0000-0000-0000000000a5']::uuid[],
  'A''s director sees the devices of A''s people only'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a4","role":"authenticated"}';

select is(
  (select array_agg(user_id order by user_id) from push_health()),
  array['08400000-0000-0000-0000-0000000000a1', '08400000-0000-0000-0000-0000000000a2', '08400000-0000-0000-0000-0000000000a3',
        '08400000-0000-0000-0000-0000000000a4', '08400000-0000-0000-0000-0000000000a5']::uuid[],
  'so does A''s secretary'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select is(
  (select count(*)::int from push_health()),
  0, 'A''s employee sees nobody''s devices'
);

-- ---------------------------------------------------------------------------
-- 10. The wall
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is(
  jsonb_path_query_array(tv_calendar(), '$.events[*].id'),
  '["08400000-0000-0000-0000-000000000e0a"]'::jsonb,
  'the wall calendar of A''s director holds A''s meeting, not B''s'
);
select throws_ok(
  $$ select tv_heartbeat(1000000, null) $$,
  'P0001', 'forbidden', 'A''s director is not a wall'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a6","role":"authenticated"}';

select is(
  jsonb_path_query_array(tv_calendar(), '$.events[*].id'),
  '["08400000-0000-0000-0000-000000000e0a"]'::jsonb,
  'A''s wall shows A''s meeting, not B''s'
);
select lives_ok(
  $$ select tv_heartbeat(1000000, '{"pgtap_084": true}'::jsonb) $$,
  'A''s wall reports in (B''s wall row and B''s visitor checked below)'
);

set local request.jwt.claims = '{"sub":"08400000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select throws_ok(
  $$ select tv_calendar() $$,
  'P0001', 'forbidden', 'A''s employee reads no wall calendar'
);
select throws_ok(
  $$ select tv_heartbeat(1000000, null) $$,
  'P0001', 'forbidden', 'nor reports in as a wall'
);

reset role;

-- ---------------------------------------------------------------------------
-- 11. Company B as it was
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from events where id = '08400000-0000-0000-0000-000000000e0b'),
  1, 'B''s meeting is still there after A''s director «deleted» it'
);
select is(
  (select shown_at from visits where id = '08400000-0000-0000-0000-000000000201'),
  null, 'A''s wall marked no visitor of B as shown'
);
select is(
  (select applied_version from tv_state where company_id = '08400000-0000-0000-0000-00000000000a'),
  1000000, 'A''s wall wrote its own row'
);
select set_eq(
  'select rel, cnt, hash from pg_temp.b084_rows()',
  'select rel, cnt, hash from b084_before',
  'every row of company B, in every table, is as it was'
);

select * from finish();
rollback;
