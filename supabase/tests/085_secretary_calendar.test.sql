-- D-256 (20261207100000_secretary_calendar.sql): the secretary runs the directors' calendar; a meeting
-- may be «Личное». She reads every meeting of her company that is not private (a private one only when
-- she is in it), puts meetings in an active director's name (secretary_put_event: author = the director,
-- set_by = her, idempotent by the request id), changes, moves and deletes them through edit_event and
-- delete_event, never reaches «Личное» or another company; the meeting's author hears of each of her
-- real changes exactly once (event_by_secretary), of a form saved unchanged and of a repeat — never;
-- nobody is told of his own act; the wall, a head's «Лента дня» and a series keep a private meeting to
-- itself; a seat she gives is marked (`added_by`), and a secretary reads a private meeting only
-- through a seat a director gave — a role swap opens nothing; one secretary causes at most 300
-- notices a day. Own fixtures (company A — directors DA1, DA2, a director who left XA, secretaries SA «Сауле»
-- and SA2, employee EA in the department of head MA, the wall TA; company B — director DB, secretary SB,
-- employee EB). Every row of B is as it was at the end. The delivery window of A is open all day
-- (00:00–24:00) until section 8 closes it around the current hour: the file passes at any hour.
begin;
select plan(152);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
create temp table d085 as
select (now() at time zone 'Asia/Aqtobe')::date + 3 as day3;
grant select on d085 to public;

create temp table r085 (k text primary key, v jsonb);
grant all on r085 to public;

insert into companies (id, name, settings) values
  ('08500000-0000-0000-0000-00000000000a', 'pgtap-085 Компания A',
   '{"delivery_window": {"from": "00:00", "to": "24:00"}}'::jsonb),
  ('08500000-0000-0000-0000-00000000000b', 'pgtap-085 Компания B',
   '{"delivery_window": {"from": "00:00", "to": "24:00"}}'::jsonb);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-085-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '08500000-0000-0000-0000-0000000000a1', '08500000-0000-0000-0000-0000000000a2', '08500000-0000-0000-0000-0000000000a3',
    '08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a5', '08500000-0000-0000-0000-0000000000a6',
    '08500000-0000-0000-0000-0000000000a7', '08500000-0000-0000-0000-0000000000a8',
    '08500000-0000-0000-0000-0000000000b1', '08500000-0000-0000-0000-0000000000b2', '08500000-0000-0000-0000-0000000000b3'
  ]::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('08500000-0000-0000-0000-0000000000a1', '08500000-0000-0000-0000-00000000000a', 'pgtap-085 Директор', 'director', true, 'active', now() - interval '9 days'),
  ('08500000-0000-0000-0000-0000000000a2', '08500000-0000-0000-0000-00000000000a', 'pgtap-085 Второй директор', 'director', true, 'active', now() - interval '8 days'),
  ('08500000-0000-0000-0000-0000000000a3', '08500000-0000-0000-0000-00000000000a', 'Сауле pgtap-085', 'secretary', true, 'active', now() - interval '7 days'),
  ('08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-00000000000a', 'pgtap-085 Сотрудник', 'employee', true, 'active', now() - interval '6 days'),
  ('08500000-0000-0000-0000-0000000000a5', '08500000-0000-0000-0000-00000000000a', 'pgtap-085 Руководитель', 'manager', true, 'active', now() - interval '5 days'),
  ('08500000-0000-0000-0000-0000000000a6', '08500000-0000-0000-0000-00000000000a', 'pgtap-085 Экран', 'tv', true, 'active', now() - interval '4 days'),
  ('08500000-0000-0000-0000-0000000000a7', '08500000-0000-0000-0000-00000000000a', 'Мадина pgtap-085', 'secretary', true, 'active', now() - interval '3 days'),
  ('08500000-0000-0000-0000-0000000000a8', '08500000-0000-0000-0000-00000000000a', 'pgtap-085 Ушедший директор', 'director', false, 'active', now() - interval '2 days'),
  ('08500000-0000-0000-0000-0000000000b1', '08500000-0000-0000-0000-00000000000b', 'pgtap-085 Директор B', 'director', true, 'active', now() - interval '9 days'),
  ('08500000-0000-0000-0000-0000000000b2', '08500000-0000-0000-0000-00000000000b', 'pgtap-085 Секретарь B', 'secretary', true, 'active', now() - interval '8 days'),
  ('08500000-0000-0000-0000-0000000000b3', '08500000-0000-0000-0000-00000000000b', 'pgtap-085 Сотрудник B', 'employee', true, 'active', now() - interval '7 days');

-- the head MA leads EA
insert into departments (id, company_id, name, head_id) values
  ('08500000-0000-0000-0000-000000000d0a', '08500000-0000-0000-0000-00000000000a', 'pgtap-085 Отдел A',
   '08500000-0000-0000-0000-0000000000a5');
update profiles set department_id = '08500000-0000-0000-0000-000000000d0a'
 where id in ('08500000-0000-0000-0000-0000000000a5', '08500000-0000-0000-0000-0000000000a4');

-- A: e1 the director's meeting with EA; e2 his private one; e3 a private one SA is in; e4 the second
-- director's alone. B: eB of its director with EB
insert into events (id, company_id, author_id, title, location, starts_at, ends_at, private) values
  ('08500000-0000-0000-0000-000000000e01', '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1',
   'pgtap-085 планёрка', 'Переговорная', now() + interval '20 hours', now() + interval '21 hours', false),
  ('08500000-0000-0000-0000-000000000e02', '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1',
   'pgtap-085 личное у врача', 'Клиника', now() + interval '21 hours', null, true),
  ('08500000-0000-0000-0000-000000000e03', '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1',
   'pgtap-085 личное с секретарём', null, now() + interval '22 hours', null, true),
  ('08500000-0000-0000-0000-000000000e04', '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a2',
   'pgtap-085 без сотрудника', null, now() + interval '23 hours', null, false),
  ('08500000-0000-0000-0000-000000000e0b', '08500000-0000-0000-0000-00000000000b', '08500000-0000-0000-0000-0000000000b1',
   'pgtap-085 встреча B', null, now() + interval '20 hours', null, false);
insert into event_participants (event_id, user_id, status) values
  ('08500000-0000-0000-0000-000000000e01', '08500000-0000-0000-0000-0000000000a1', 'going'),
  ('08500000-0000-0000-0000-000000000e01', '08500000-0000-0000-0000-0000000000a4', 'invited'),
  ('08500000-0000-0000-0000-000000000e02', '08500000-0000-0000-0000-0000000000a1', 'going'),
  ('08500000-0000-0000-0000-000000000e03', '08500000-0000-0000-0000-0000000000a1', 'going'),
  ('08500000-0000-0000-0000-000000000e03', '08500000-0000-0000-0000-0000000000a3', 'invited'),
  ('08500000-0000-0000-0000-000000000e04', '08500000-0000-0000-0000-0000000000a2', 'going'),
  ('08500000-0000-0000-0000-000000000e0b', '08500000-0000-0000-0000-0000000000b1', 'going'),
  ('08500000-0000-0000-0000-000000000e0b', '08500000-0000-0000-0000-0000000000b3', 'invited');
-- A's invitations went out already: a later change is a move for its people, not a refreshed invitation
update notification_deliveries set status = 'sent', sent_at = now()
 where company_id = '08500000-0000-0000-0000-00000000000a' and event_kind = 'event_invite';

-- Every row of company B: per table with company_id, its count and a hash of its rows; the company
-- itself; the two link tables through their parent (the rule of 084)
create function pg_temp.b085_rows() returns table (rel text, cnt bigint, hash text)
language plpgsql as $$
declare
  t text;
  v_b constant uuid := '08500000-0000-0000-0000-00000000000b';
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
end $$;

create temp table b085_before as select * from pg_temp.b085_rows();

-- ---------------------------------------------------------------------------
-- 1. Reading (R1)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select is(
  (select array_agg(id order by id) from events),
  array['08500000-0000-0000-0000-000000000e01', '08500000-0000-0000-0000-000000000e03',
        '08500000-0000-0000-0000-000000000e04']::uuid[],
  'SA reads every meeting of her company that is not private — both directors'' — and the private one she is in on a row stored with no mark (a director''s seat, R13); not B''s'
);
select is(
  (select count(*)::int from event_participants where event_id = '08500000-0000-0000-0000-000000000e01'),
  2, 'and the people and answers of a meeting she is not in'
);
select is(
  (select count(*)::int from event_participants where event_id = '08500000-0000-0000-0000-000000000e02'),
  0, 'nothing of a private meeting she is not in, not even its people'
);
select is(
  (select can_see_event('08500000-0000-0000-0000-000000000e01')::text || '/' || can_see_event('08500000-0000-0000-0000-000000000e02')::text),
  'true/false', 'can_see_event answers her the same'
);

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select is(
  (select array_agg(id order by id) from events),
  array['08500000-0000-0000-0000-000000000e01', '08500000-0000-0000-0000-000000000e04']::uuid[],
  'SA2, in none of them, reads the two that are not private'
);

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is(
  (select array_agg(id order by id) from events),
  array['08500000-0000-0000-0000-000000000e01']::uuid[],
  'an employee reads only the meeting he is in — not another one, not a private one'
);

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select is((select count(*)::int from events), 0, 'a head reads no meeting he is not in');

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select count(*)::int from events), 4, 'another director reads the whole calendar of A, private ones too');

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select is((select count(*)::int from events) + (select count(*)::int from event_participants), 0,
          'the wall reads no meeting and no participant');

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is(
  (select array_agg(id order by id) from events),
  array['08500000-0000-0000-0000-000000000e0b']::uuid[],
  'B''s secretary reads her own company''s meeting and nothing of A'
);
select is(
  (select count(*)::int from event_participants where event_id = '08500000-0000-0000-0000-000000000e01'),
  0, 'nor the people of A''s meeting'
);

-- ---------------------------------------------------------------------------
-- 2. What she cannot do (R2, R4, R5) and who cannot put (R3)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';

select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e02', 'pgtap-085 чужое', now() + interval '21 hours') $$,
  'P0001', 'event_not_found', 'SA cannot edit a private meeting: it answers as absent'
);
select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e03', 'pgtap-085 чужое', now() + interval '22 hours') $$,
  'P0001', 'event_not_found', 'nor the private one she is in: the director alone changes it'
);
select lives_ok(
  $$ select delete_event('08500000-0000-0000-0000-000000000e02') $$,
  'her «Удалить» on a private meeting finds nothing to delete (checked below)'
);
select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 планёрка', now() + interval '20 hours', p_private => true) $$,
  'P0001', 'forbidden', '«Личное» is not hers to switch on'
);
select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 планёрка', now() + interval '20 hours', p_private => false) $$,
  'P0001', 'forbidden', 'nor to switch off: any p_private from her is refused'
);
select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e02', 'pgtap-085 чужое', now() + interval '21 hours', p_private => false) $$,
  'P0001', 'forbidden', 'refused before the lookup: the answer does not tell a private meeting stands behind the id'
);
select lives_ok(
  $$ select delete_event('08500000-0000-0000-0000-000000000e03') $$,
  'nor on the private one she is in (checked below)'
);
select is_empty(
  $$ update events set title = 'pgtap-085 переписано' where id = '08500000-0000-0000-0000-000000000e01' returning id $$,
  'a direct update is still the director''s: she writes only through the functions'
);
-- R2: no direct way past the functions — to the meeting or to its list
select throws_ok(
  $$ insert into events (company_id, author_id, title, starts_at)
     values ('08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 мимо', now() + interval '1 day') $$,
  '42501', null, 'she inserts no meeting directly'
);
select is_empty(
  $$ delete from events where id in ('08500000-0000-0000-0000-000000000e01', '08500000-0000-0000-0000-000000000e02') returning id $$,
  'nor deletes one directly'
);
select throws_ok(
  $$ insert into event_participants (event_id, user_id, status)
     values ('08500000-0000-0000-0000-000000000e02', '08500000-0000-0000-0000-0000000000a3', 'going') $$,
  '42501', null, 'nor seats herself in a meeting'
);
select is_empty(
  $$ with u as (update event_participants set status = 'declined'
                 where event_id in ('08500000-0000-0000-0000-000000000e01', '08500000-0000-0000-0000-000000000e03')
                returning event_id),
          d as (delete from event_participants
                 where event_id in ('08500000-0000-0000-0000-000000000e01', '08500000-0000-0000-0000-000000000e03')
                returning event_id)
     select event_id from u union all select event_id from d $$,
  'nor changes an answer or takes anybody off a list directly'
);

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 чужая', now() + interval '20 hours') $$,
  'P0001', 'event_not_found', 'B''s secretary cannot edit A''s meeting'
);
select lives_ok(
  $$ select delete_event('08500000-0000-0000-0000-000000000e01') $$,
  'B''s secretary deleting A''s meeting finds nothing to delete (checked below)'
);

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 планёрка', now() + interval '20 hours') $$,
  'P0001', 'forbidden', 'an employee does not edit a meeting, even one he is in'
);
select throws_ok(
  $$ select delete_event('08500000-0000-0000-0000-000000000e01') $$,
  'P0001', 'forbidden', 'nor deletes it'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c09', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 x', now() + interval '1 day') $$,
  'P0001', 'forbidden', 'nor puts a meeting in the director''s name'
);

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c09', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 x', now() + interval '1 day') $$,
  'P0001', 'forbidden', 'a head does not put one'
);
select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 планёрка', now() + interval '20 hours') $$,
  'P0001', 'forbidden', 'nor edits one'
);

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c09', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 x', now() + interval '1 day') $$,
  'P0001', 'forbidden', 'the wall does not put one'
);
select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 планёрка', now() + interval '20 hours') $$,
  'P0001', 'forbidden', 'nor edits one'
);

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c09', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 x', now() + interval '1 day') $$,
  'P0001', 'forbidden', 'the director keeps his own path (confirm_voice_batch)'
);

reset role;
select is(
  (select count(*)::int from events where id in ('08500000-0000-0000-0000-000000000e01', '08500000-0000-0000-0000-000000000e02',
                                                 '08500000-0000-0000-0000-000000000e03')
                                      and title in ('pgtap-085 планёрка', 'pgtap-085 личное у врача', 'pgtap-085 личное с секретарём'))
  || '/' || (select count(*)::int from event_participants
              where event_id in ('08500000-0000-0000-0000-000000000e01', '08500000-0000-0000-0000-000000000e02',
                                 '08500000-0000-0000-0000-000000000e03') and status <> 'declined'),
  '3/5', 'the three meetings are where they were, unchanged, their lists too'
);

-- ---------------------------------------------------------------------------
-- 3. secretary_put_event (R3, R6, R8)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';

-- the list names EA, herself and B's employee
insert into r085
select 'put', to_jsonb(secretary_put_event(
  '08500000-0000-0000-0000-000000000c01', '08500000-0000-0000-0000-0000000000a1', '  pgtap-085 встреча с банком  ',
  now() + interval '26 hours', now() + interval '27 hours', ' Банк ', null, 30, false,
  array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a3',
        '08500000-0000-0000-0000-0000000000b3']::uuid[]));

reset role;
select is(
  (select row(e.company_id, e.author_id, e.set_by, e.private, e.request_id, e.recurrence_rule_id, e.title, e.location)::text
     from events e where e.id = (select (v->>'id')::uuid from r085 where k = 'put')),
  row('08500000-0000-0000-0000-00000000000a'::uuid, '08500000-0000-0000-0000-0000000000a1'::uuid,
      '08500000-0000-0000-0000-0000000000a3'::uuid, false, '08500000-0000-0000-0000-000000000c01'::uuid,
      null::uuid, 'pgtap-085 встреча с банком', 'Банк')::text,
  'put: in A, the author is the director, set_by is her, not private, the key, no series, the words trimmed'
);
select is(
  (select string_agg(right(user_id::text, 2) || ':' || status || ':' || coalesce(right(added_by::text, 2), '-'), ',' order by user_id)
     from event_participants where event_id = (select (v->>'id')::uuid from r085 where k = 'put')),
  'a1:going:a3,a4:invited:a3',
  'the director is in and going; she listed herself and is not in (R10); B''s employee is skipped; every seat carries her id (R13)'
);
select is(
  (select string_agg(right(user_id::text, 2), ',' order by user_id)
     from notification_deliveries
    where event_kind = 'event_invite' and meta->>'url' = '/calendar?e=' || (select v->>'id' from r085 where k = 'put')),
  'a4', 'one invitation — to EA; not to the director (the author), not to herself (R8)'
);
select is(
  (select string_agg(right(d.user_id::text, 2) || '|' || (d.meta->>'title') || '|' || (d.meta->>'body') || '|' || (d.meta->>'url'), ';')
     from notification_deliveries d
    where d.company_id = '08500000-0000-0000-0000-00000000000a' and d.event_kind = 'event_by_secretary'),
  'a1|Секретарь: новая встреча|pgtap-085 встреча с банком · '
    || to_char((now() + interval '26 hours') at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI') || ' · Сауле|/calendar?e='
    || (select v->>'id' from r085 where k = 'put'),
  'exactly one notice, to the director: «Секретарь: новая встреча», title · time · her first name, the meeting''s link'
);
select is(
  (select row(d.category, d.mode, d.deliver_after = now(), d.meta->>'tag')::text
     from notification_deliveries d
    where d.company_id = '08500000-0000-0000-0000-00000000000a' and d.event_kind = 'event_by_secretary'),
  row('calendar', 'now', true, 'event:' || (select v->>'id' from r085 where k = 'put'))::text,
  'it is «Календарь» to his rules, goes at once inside the open window, one bubble per meeting'
);

-- the same key again, with other words: the first meeting comes back, nothing is written
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
insert into r085
select 'put_again', to_jsonb(secretary_put_event(
  '08500000-0000-0000-0000-000000000c01', '08500000-0000-0000-0000-0000000000a2', 'pgtap-085 другое',
  now() + interval '5 days'));

select is(
  (select v->>'id' from r085 where k = 'put_again'),
  (select v->>'id' from r085 where k = 'put'),
  'a repeat of the key answers with the first meeting'
);

reset role;
select is(
  (select count(*)::int from events where company_id = '08500000-0000-0000-0000-00000000000a' and request_id = '08500000-0000-0000-0000-000000000c01')::text
    || '/' || (select count(*)::int from notification_deliveries
                where company_id = '08500000-0000-0000-0000-00000000000a' and event_kind = 'event_by_secretary')::text
    || '/' || (select count(*)::int from notification_deliveries
                where event_kind = 'event_invite' and meta->>'url' = '/calendar?e=' || (select v->>'id' from r085 where k = 'put'))::text,
  '1/1/1', 'and writes nothing: one meeting, one notice, one invitation'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c01', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 встреча с банком', now() + interval '26 hours') $$,
  'P0001', 'forbidden', 'another secretary with her key is refused, never answered with her meeting'
);

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c01', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 чужая', now() + interval '1 day') $$,
  'P0001', 'not_a_director', 'B''s secretary with A''s key and A''s director: no meeting of A comes back, no name of A is hers'
);

-- validation: the codes of edit_event, and whose calendar
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c02', '08500000-0000-0000-0000-0000000000a1', '   ', now() + interval '1 day') $$,
  'P0001', 'event_title_required', 'no title — refused'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c02', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 x', null) $$,
  'P0001', 'event_time_required', 'no time — refused'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c02', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 x',
                                now() + interval '1 day', now() + interval '23 hours') $$,
  'P0001', 'event_end_before_start', 'an end before the start — refused'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c02', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 x',
                                now() + interval '1 day', null, null, null, 5000) $$,
  'P0001', 'event_bad_reminder', 'a reminder out of 0–1440 — refused'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c02', '08500000-0000-0000-0000-0000000000a3', 'pgtap-085 x', now() + interval '1 day') $$,
  'P0001', 'not_a_director', 'her own name is no director''s'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c02', '08500000-0000-0000-0000-0000000000a4', 'pgtap-085 x', now() + interval '1 day') $$,
  'P0001', 'not_a_director', 'nor an employee''s'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c02', '08500000-0000-0000-0000-0000000000a8', 'pgtap-085 x', now() + interval '1 day') $$,
  'P0001', 'not_a_director', 'nor a director who left'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c02', '08500000-0000-0000-0000-0000000000b1', 'pgtap-085 x', now() + interval '1 day') $$,
  'P0001', 'not_a_director', 'nor B''s director (principle 6)'
);
select throws_ok(
  $$ select secretary_put_event(null, '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 x', now() + interval '1 day') $$,
  'P0001', 'request_id_required', 'no key — refused (principle 7)'
);

-- «все»: the whole active company but the wall, for the second director
insert into r085
select 'all', to_jsonb(secretary_put_event(
  '08500000-0000-0000-0000-000000000c03', '08500000-0000-0000-0000-0000000000a2', 'pgtap-085 общее собрание',
  now() + interval '2 days', null, null, null, 30, true));

reset role;
select is(
  (select string_agg(right(user_id::text, 2) || ':' || status, ',' order by user_id)
     from event_participants where event_id = (select (v->>'id')::uuid from r085 where k = 'all')),
  'a1:invited,a2:going,a4:invited,a5:invited',
  '«все»: every active person of A but the wall, who left and the secretaries (R10); the second director is the author'
);
select is(
  (select string_agg(right(user_id::text, 2) || ':' || event_kind, ',' order by user_id, event_kind)
     from notification_deliveries
    where meta->>'url' = '/calendar?e=' || (select v->>'id' from r085 where k = 'all')),
  'a1:event_invite,a2:event_by_secretary,a4:event_invite,a5:event_invite',
  'the second director hears of it as its author; the first is invited like the rest; nothing to a secretary'
);
select is(
  (select count(*)::int from events where request_id = '08500000-0000-0000-0000-000000000c02'),
  0, 'the refused puts wrote nothing'
);

-- ---------------------------------------------------------------------------
-- 4. Her changes (R4, R6, R8)
-- ---------------------------------------------------------------------------
-- EA has opened his invitation: a move is news to him now
update notification_deliveries set status = 'sent', sent_at = now()
 where event_kind = 'event_invite' and meta->>'url' = '/calendar?e=' || (select v->>'id' from r085 where k = 'put');

create function pg_temp.notices085(p_k text) returns text
language sql as $$
  select format('новая %s, перенесена %s, изменена %s, отменена %s',
                count(*) filter (where d.meta->>'title' = 'Секретарь: новая встреча'),
                count(*) filter (where d.meta->>'title' = 'Секретарь: встреча перенесена'),
                count(*) filter (where d.meta->>'title' = 'Секретарь: встреча изменена'),
                count(*) filter (where d.meta->>'title' = 'Секретарь: встреча отменена'))
    from notification_deliveries d
   where d.event_kind = 'event_by_secretary'
     and d.meta->>'tag' = 'event:' || (select r.v->>'id' from r085 r where r.k = p_k);
$$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';

-- the form saved as it is
select edit_event((select (v->>'id')::uuid from r085 where k = 'put'), 'pgtap-085 встреча с банком',
                  now() + interval '26 hours', now() + interval '27 hours', 'Банк', null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a3']::uuid[]);
reset role;
select is(pg_temp.notices085('put'), 'новая 1, перенесена 0, изменена 0, отменена 0',
          'a form saved unchanged tells the director nothing');

set local role authenticated;
-- moved two hours later
select edit_event((select (v->>'id')::uuid from r085 where k = 'put'), 'pgtap-085 встреча с банком',
                  now() + interval '28 hours', now() + interval '29 hours', 'Банк', null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a3']::uuid[]);
reset role;
select is(pg_temp.notices085('put'), 'новая 1, перенесена 1, изменена 0, отменена 0',
          'moved: one «Секретарь: встреча перенесена»');
select is(
  (select d.meta->>'body' from notification_deliveries d
    where d.event_kind = 'event_by_secretary' and d.meta->>'title' = 'Секретарь: встреча перенесена'
      and d.meta->>'tag' = 'event:' || (select v->>'id' from r085 where k = 'put')),
  'pgtap-085 встреча с банком · ' || to_char((now() + interval '28 hours') at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI') || ' · Сауле',
  'with the new time'
);
select is(
  (select string_agg(right(user_id::text, 2), ',' order by user_id) from notification_deliveries
    where event_kind = 'event_moved' and meta->>'url' = '/calendar?e=' || (select v->>'id' from r085 where k = 'put')),
  'a4', 'its people hear «Перенос» as before — not she who moved it (R8), not the author'
);

set local role authenticated;
-- a new title only
select edit_event((select (v->>'id')::uuid from r085 where k = 'put'), 'pgtap-085 встреча с банком (Народный)',
                  now() + interval '28 hours', now() + interval '29 hours', 'Банк', null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a3']::uuid[]);
-- the list only: MA is added
select edit_event((select (v->>'id')::uuid from r085 where k = 'put'), 'pgtap-085 встреча с банком (Народный)',
                  now() + interval '28 hours', now() + interval '29 hours', 'Банк', null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a3',
                        '08500000-0000-0000-0000-0000000000a5']::uuid[]);
-- the director's own meeting: a new place
select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 планёрка',
                  now() + interval '20 hours', now() + interval '21 hours', 'Переговорная 2', null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a4']::uuid[]);
reset role;
select is(pg_temp.notices085('put'), 'новая 1, перенесена 1, изменена 2, отменена 0',
          'a new title, then a new person on the list: «Секретарь: встреча изменена» each');
select is(
  (select string_agg(right(user_id::text, 2) || ':' || event_kind, ',' order by user_id) from notification_deliveries
    where meta->>'url' = '/calendar?e=08500000-0000-0000-0000-000000000e01'
      and event_kind in ('event_by_secretary', 'event_moved')),
  'a1:event_by_secretary,a4:event_moved',
  'the director''s own meeting with a new place: «изменена» to him, «Новое место» to its people'
);
select is(
  (select meta->>'title' from notification_deliveries
    where meta->>'url' = '/calendar?e=08500000-0000-0000-0000-000000000e01' and event_kind = 'event_by_secretary'),
  'Секретарь: встреча изменена', 'in those words'
);

-- ---------------------------------------------------------------------------
-- 5. Her «Удалить» (R5, R6, R8)
-- ---------------------------------------------------------------------------
-- MA has opened his invitation too: both people knew the meeting
update notification_deliveries set status = 'sent', sent_at = now()
 where event_kind = 'event_invite' and meta->>'url' = '/calendar?e=' || (select v->>'id' from r085 where k = 'put');

set local role authenticated;
select delete_event((select (v->>'id')::uuid from r085 where k = 'put'));
select delete_event((select (v->>'id')::uuid from r085 where k = 'put'));
reset role;

select is(
  (select count(*)::int from events where id = (select (v->>'id')::uuid from r085 where k = 'put')),
  0, 'the meeting is gone'
);
select is(pg_temp.notices085('put'), 'новая 0, перенесена 0, изменена 0, отменена 1',
          'the director hears «отменена» once — her repeat adds nothing; the words still waiting about it went with it');
select is(
  (select (meta->>'body') || '|' || (meta->>'url') || '|' || right(user_id::text, 2) from notification_deliveries
    where event_kind = 'event_by_secretary' and meta->>'tag' = 'event:' || (select v->>'id' from r085 where k = 'put')),
  'pgtap-085 встреча с банком (Народный) · ' || to_char((now() + interval '28 hours') at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI')
    || ' · Сауле|/calendar|a1',
  'the title and time it had, the calendar as its link'
);
select is(
  (select string_agg(right(user_id::text, 2), ',' order by user_id) from notification_deliveries
    where event_kind = 'event_cancelled' and meta->>'body' like 'pgtap-085 встреча с банком (Народный)%'),
  'a4,a5', 'its people hear «Отмена» — not she who deleted it (R8)'
);

-- R3: a late retry of the put (the answer was lost, the meeting deleted since) — the key is spent
set local role authenticated;
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c01', '08500000-0000-0000-0000-0000000000a1',
                                'pgtap-085 встреча с банком', now() + interval '26 hours', now() + interval '27 hours',
                                'Банк', null, 30, false, array['08500000-0000-0000-0000-0000000000a4']::uuid[]) $$,
  'P0001', 'event_not_found', 'the key of a deleted meeting is spent: a late retry answers «нет такой встречи»'
);
reset role;
select is(
  (select count(*)::int from events
    where company_id = '08500000-0000-0000-0000-00000000000a' and title like 'pgtap-085 встреча с банком%')::text
  || '/' || (select count(*)::int from notification_deliveries
              where event_kind = 'event_by_secretary' and meta->>'title' = 'Секретарь: новая встреча'
                and meta->>'body' like 'pgtap-085 встреча с банком%')::text
  || '/' || (select count(*)::int from notification_deliveries
              where event_kind = 'event_invite' and meta->>'body' like 'pgtap-085 встреча с банком%'
                and user_id = '08500000-0000-0000-0000-0000000000a4')::text,
  '0/0/1', 'and makes nothing: no second meeting, no new notice, no second invitation'
);

-- ---------------------------------------------------------------------------
-- 6. The director's own writes: «Личное», no notice; confirm and series (R4, R7)
-- ---------------------------------------------------------------------------
-- the notices of A so far: what this section adds is counted against it
insert into r085
select 'n6', to_jsonb(count(*)) from notification_deliveries
 where company_id = '08500000-0000-0000-0000-00000000000a' and event_kind = 'event_by_secretary';

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 планёрка',
                  now() + interval '20 hours', now() + interval '21 hours', 'Переговорная 2', null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a4']::uuid[], p_private => true);
select is((select private from events where id = '08500000-0000-0000-0000-000000000e01'), true,
          'the director switches «Личное» on');
select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 планёрка',
                  now() + interval '20 hours', now() + interval '21 hours', 'Переговорная 2', null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a4']::uuid[]);
select is((select private from events where id = '08500000-0000-0000-0000-000000000e01'), true,
          'a save without p_private keeps it');

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is((select count(*)::int from events where id = '08500000-0000-0000-0000-000000000e01'), 0,
          'the meeting turned private is gone from her calendar');
select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 планёрка', now() + interval '20 hours') $$,
  'P0001', 'event_not_found', 'and from her hands'
);

-- a meeting she put that the director then makes private: her repeat shows nothing of it
insert into r085
select 'later', to_jsonb(secretary_put_event(
  '08500000-0000-0000-0000-000000000c04', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 потом личное',
  now() + interval '4 days'));
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event((select (v->>'id')::uuid from r085 where k = 'later'), 'pgtap-085 потом личное',
                  now() + interval '4 days', p_private => true);
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c04', '08500000-0000-0000-0000-0000000000a1', 'pgtap-085 потом личное', now() + interval '4 days') $$,
  'P0001', 'event_not_found', 'a repeat of her key never shows a meeting turned private'
);

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 планёрка',
                  now() + interval '20 hours', now() + interval '21 hours', 'Переговорная 2', null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a4']::uuid[], p_private => false);
select is((select private from events where id = '08500000-0000-0000-0000-000000000e01'), false,
          'and switches it off');
select delete_event('08500000-0000-0000-0000-000000000e04');

-- one batch: a private meeting, an open one (neither with words of its own), and a private daily
-- series starting on day3 at 10:00
select confirm_voice_batch(
  jsonb_build_object('source', 'voice',
    'transcript', 'pgtap-085 личное голосом, открытое голосом и каждый день в десять личная серия',
    'confirmed_entities', jsonb_build_array(
      jsonb_build_object('kind', 'event', 'title', 'pgtap-085 личное голосом', 'private', true,
                         'starts_at_iso', now() + interval '3 days', 'everyone', false, 'participant_ids', jsonb_build_array()),
      jsonb_build_object('kind', 'event', 'title', 'pgtap-085 открытое голосом',
                         'starts_at_iso', now() + interval '3 days 1 hour', 'everyone', false, 'participant_ids', jsonb_build_array(),
                         'source_span', '   '),
      jsonb_build_object('kind', 'event', 'title', 'pgtap-085 личная серия', 'private', true, 'repeat', 'day',
                         'starts_at_iso', (select to_char(day3, 'YYYY-MM-DD') || 'T10:00:00+05:00' from d085),
                         'ends_at_iso', (select to_char(day3, 'YYYY-MM-DD') || 'T10:30:00+05:00' from d085),
                         'everyone', false, 'participant_ids', jsonb_build_array(),
                         'source_span', 'каждый день в десять личная серия'))),
  '08500000-0000-0000-0000-000000000c05'::uuid);

-- R9: one phrase, three things — a task and a weekly task rule for SA2, and a meeting fifty days
-- ahead (past the wall's 42 days below); the meeting keeps only its own words
select confirm_voice_batch(
  jsonb_build_object('source', 'voice',
    'transcript', 'pgtap-085 Мадине подготовить отчёт по складу, каждый понедельник сверка, а через неделю встреча с аудитором в переговорной',
    'confirmed_entities', jsonb_build_array(
      jsonb_build_object('kind', 'task', 'assignee_id', '08500000-0000-0000-0000-0000000000a7',
                         'title', 'pgtap-085 отчёт по складу', 'body', null, 'deadline_iso', null,
                         'priority', 'normal', 'scheduled_send_at', null,
                         'source_span', 'Мадине подготовить отчёт по складу'),
      jsonb_build_object('kind', 'recurrence', 'assignee_id', '08500000-0000-0000-0000-0000000000a7',
                         'title', 'pgtap-085 сверка', 'every', 'week', 'interval', 1,
                         'weekdays', jsonb_build_array(1), 'month_day', 0, 'due_time', '18:00',
                         'source_span', 'каждый понедельник сверка'),
      jsonb_build_object('kind', 'event', 'title', 'pgtap-085 встреча с аудитором',
                         'starts_at_iso', now() + interval '50 days', 'everyone', false, 'participant_ids', jsonb_build_array(),
                         'source_span', '  а через неделю встреча с аудитором в переговорной  '))),
  '08500000-0000-0000-0000-000000000c06'::uuid);

-- what the secretary reads of that meeting
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
insert into r085
select 'auditor_sa', to_jsonb(e.source_transcript) from events e where e.title = 'pgtap-085 встреча с аудитором';

reset role;
select is(
  (select e.source_transcript || '|' || (select count(*) from tasks t
                                           where t.company_id = e.company_id and t.title = 'pgtap-085 отчёт по складу')::text
     from events e where e.company_id = '08500000-0000-0000-0000-00000000000a' and e.title = 'pgtap-085 встреча с аудитором'),
  'а через неделю встреча с аудитором в переговорной|1',
  'R9: a meeting said in one breath with a task keeps only its own words, trimmed — no word of the task (which was made)'
);
select is(
  (select v #>> '{}' from r085 where k = 'auditor_sa'),
  'а через неделю встреча с аудитором в переговорной',
  'and that is all of the phrase the secretary reads on it'
);
select is(
  (select string_agg(title || ':' || private::text, ', ' order by starts_at)
     from events where company_id = '08500000-0000-0000-0000-00000000000a' and title like 'pgtap-085 %голосом'),
  'pgtap-085 личное голосом:true, pgtap-085 открытое голосом:false',
  'confirm writes «Личное» from the confirmed card; absent — not private'
);
select is(
  (select (count(*) - (select (v #>> '{}')::int from r085 where k = 'n6'))::text || '/'
          || string_agg(meta->>'title', ',') filter (where meta->>'tag' = 'event:' || (select v->>'id' from r085 where k = 'later'))
     from notification_deliveries
    where company_id = '08500000-0000-0000-0000-00000000000a' and event_kind = 'event_by_secretary'),
  '1/Секретарь: новая встреча',
  'the section added one notice — her own put; the directors'' «Личное», edits, deletes and voice told nobody of the secretary'
);

select recurrence_spawn((select (day3 + time '10:01') at time zone 'Asia/Aqtobe' from d085));
select is(
  (select string_agg(e.recurrence_on::text || ':' || e.private::text, ', ' order by e.recurrence_on)
     from events e join recurrence_rules r on r.id = e.recurrence_rule_id
    where r.company_id = '08500000-0000-0000-0000-00000000000a' and r.title = 'pgtap-085 личная серия'),
  (select to_char(day3, 'YYYY-MM-DD') || ':true, ' || to_char(day3 + 1, 'YYYY-MM-DD') || ':true' from d085),
  'the next meeting of a private series is private too (R7)'
);
select is(
  (select string_agg(e.title || ':' || coalesce(e.source_transcript, '-'), ', ' order by e.title, e.starts_at)
     from events e
    where e.company_id = '08500000-0000-0000-0000-00000000000a'
      and (e.title like 'pgtap-085 %голосом' or e.title = 'pgtap-085 личная серия')),
  'pgtap-085 личная серия:каждый день в десять личная серия, pgtap-085 личная серия:каждый день в десять личная серия, pgtap-085 личное голосом:-, pgtap-085 открытое голосом:-',
  'R9: a meeting without words of its own (absent, blank) keeps none of the phrase; a series'' next meeting carries the series'' words'
);
select is(
  (select string_agg(r.title || ':' || coalesce(r.source_transcript, '-'), ' | ' order by r.title)
     from recurrence_rules r
    where r.company_id = '08500000-0000-0000-0000-00000000000a' and r.title in ('pgtap-085 личная серия', 'pgtap-085 сверка')),
  'pgtap-085 личная серия:каждый день в десять личная серия | pgtap-085 сверка:pgtap-085 Мадине подготовить отчёт по складу, каждый понедельник сверка, а через неделю встреча с аудитором в переговорной',
  'R9: the rule of a meeting series holds its own words only; a task rule is untouched (the whole phrase)'
);

-- R9, the rows stored before this migration: its data steps ran before any row of this file could
-- exist, so they are checked on the base as the migration found it — counts, no row is read
select is(
  (select count(*)::int from events where source_transcript is not null and created_at < '2026-12-07 00:00+05')
  + (select count(*)::int from recurrence_rules
      where target = 'event' and source_transcript is not null and created_at < '2026-12-07 00:00+05'),
  0, 'R9: no meeting and no meeting series made before D-256, in any company, still carries the phrase of its batch'
);

-- ---------------------------------------------------------------------------
-- 7. The wall and a head's «Лента дня» (R7)
-- ---------------------------------------------------------------------------
insert into events (id, company_id, author_id, title, starts_at, remind_before_min, private) values
  ('08500000-0000-0000-0000-000000000e05', '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1',
   'pgtap-085 личное скоро', now() + interval '10 minutes', 30, true),
  ('08500000-0000-0000-0000-000000000e06', '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1',
   'pgtap-085 скоро для всех', now() + interval '15 minutes', 30, false);
insert into event_participants (event_id, user_id, status) values
  ('08500000-0000-0000-0000-000000000e05', '08500000-0000-0000-0000-0000000000a1', 'going'),
  ('08500000-0000-0000-0000-000000000e06', '08500000-0000-0000-0000-0000000000a1', 'going');
-- a task to EA from the director: the head's day has something of his branch to show
insert into tasks (company_id, author_id, assignee_id, title, status) values
  ('08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1', '08500000-0000-0000-0000-0000000000a4',
   'pgtap-085 задача отдела', 'sent');

select events_due_reminders(now());

select is(
  (select coalesce(string_agg(payload->>'title', ', '), '') from tv_events
    where company_id = '08500000-0000-0000-0000-00000000000a' and kind = 'event'),
  'pgtap-085 скоро для всех', 'the wall''s «скоро начнётся» carries the open meeting and not the private one'
);
select is(
  (select string_agg(meta->>'url', ', ' order by meta->>'url') from notification_deliveries
    where event_kind = 'event_reminder' and user_id = '08500000-0000-0000-0000-0000000000a1'),
  '/calendar?e=08500000-0000-0000-0000-000000000e05, /calendar?e=08500000-0000-0000-0000-000000000e06',
  '«Скоро» still reaches the people of a private meeting'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a6","role":"authenticated"}';
insert into r085 select 'tv_summary', tv_summary(false);
insert into r085 select 'tv_calendar', tv_calendar(false, 42);
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
insert into r085 select 'tv_summary_d', tv_summary(false);
insert into r085 select 'tv_calendar_d', tv_calendar(false, 42);
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a5","role":"authenticated"}';
insert into r085
select 'head_day', coalesce(jsonb_agg(jsonb_build_object('kind', x.kind, 'payload', x.payload, 'guest', x.payload_guest)), '[]'::jsonb)
  from branch_day_events(now() - interval '1 day') x;
reset role;

select is(
  (select jsonb_path_query_array(v, '$.events[*].id') from r085 where k = 'tv_summary'),
  '["08500000-0000-0000-0000-000000000e06", "08500000-0000-0000-0000-000000000e01"]'::jsonb,
  'tv_summary of the wall: the open meetings ahead, no private one'
);
select is(
  (select v::text like '%личн%' from r085 where k = 'tv_summary_d'),
  false, 'the director''s remote sees the wall''s picture: no private title'
);
select is(
  (select count(*)::int
     from r085 r, jsonb_array_elements(r.v->'events') x
     join events e on e.id = (x->>'id')::uuid
    where r.k in ('tv_calendar', 'tv_calendar_d') and e.private),
  0, 'tv_calendar, the wall''s and the remote''s: not one private meeting'
);
select is(
  (select string_agg(x->>'title', ', ' order by x->>'starts_at')
     from r085 r, jsonb_array_elements(r.v->'events') x
    where r.k = 'tv_calendar' and x->>'title' like 'pgtap-085%'),
  'pgtap-085 скоро для всех, pgtap-085 планёрка, pgtap-085 общее собрание, pgtap-085 открытое голосом',
  'and the open ones all there'
);
select is(
  (select (v::text like '%личн%')::text || '/' || jsonb_array_length(v)::text || '/'
          || (select count(*) from jsonb_array_elements(v) x where x->>'kind' = 'event')::text
     from r085 where k = 'head_day'),
  'false/1/0', 'the head''s «Лента дня»: his branch''s task, no meeting and no private title'
);

-- ---------------------------------------------------------------------------
-- 8. Outside the company window the notice waits for it (R6)
-- ---------------------------------------------------------------------------
-- a window of one hour, two hours from now on the Aqtobe clock: now is outside it at any hour
update companies
   set settings = jsonb_build_object('delivery_window', jsonb_build_object(
         'from', to_char((now() at time zone 'Asia/Aqtobe') + interval '2 hours', 'HH24:00'),
         'to',   to_char((now() at time zone 'Asia/Aqtobe') + interval '3 hours', 'HH24:00')))
 where id = '08500000-0000-0000-0000-00000000000a';

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select edit_event((select (v->>'id')::uuid from r085 where k = 'all'), 'pgtap-085 общее собрание',
                  now() + interval '2 days 1 hour', null, null, null, 30, true);
reset role;

select is(
  (select (d.deliver_after > now())::text || '/' || (d.deliver_after = next_delivery_slot(d.company_id, now()))::text
          || '/' || right(d.user_id::text, 2)
     from notification_deliveries d
    where d.event_kind = 'event_by_secretary' and d.meta->>'title' = 'Секретарь: встреча перенесена'
      and d.meta->>'tag' = 'event:' || (select v->>'id' from r085 where k = 'all')),
  'true/true/a2', 'outside the window the director''s notice waits for its start, like an invitation'
);
select is(
  (select count(*)::int from notification_deliveries
    where event_kind = 'event_by_secretary' and user_id in ('08500000-0000-0000-0000-0000000000a3', '08500000-0000-0000-0000-0000000000a7')),
  0, 'no secretary ever got a notice of her own'
);

-- ---------------------------------------------------------------------------
-- 9. The functions' shape and grants
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from pg_proc where proname = 'edit_event' and pronamespace = 'public'::regnamespace),
  1, 'one edit_event: the nine-argument form is gone, no overload to pick between'
);
select is(
  (select pg_get_function_identity_arguments('public.edit_event'::regproc)),
  'p_event uuid, p_title text, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_location text, p_body text, p_remind_before_min integer, p_everyone boolean, p_participant_ids uuid[], p_private boolean',
  'its arguments end with p_private'
);
select ok(
  has_function_privilege('authenticated', 'edit_event(uuid, text, timestamptz, timestamptz, text, text, int, boolean, uuid[], boolean)', 'execute')
  and has_function_privilege('authenticated', 'secretary_put_event(uuid, uuid, text, timestamptz, timestamptz, text, text, int, boolean, uuid[])', 'execute')
  and has_function_privilege('authenticated', 'delete_event(uuid)', 'execute')
  and has_function_privilege('authenticated', 'is_event_participant_by_director(uuid)', 'execute'),
  'edit_event, secretary_put_event, delete_event are given to signed-in people (the body decides who); the seat helper the reading rules call too'
);
select ok(
  not has_function_privilege('anon', 'edit_event(uuid, text, timestamptz, timestamptz, text, text, int, boolean, uuid[], boolean)', 'execute')
  and not has_function_privilege('anon', 'secretary_put_event(uuid, uuid, text, timestamptz, timestamptz, text, text, int, boolean, uuid[])', 'execute')
  and not has_function_privilege('anon', 'event_secretary_notice(events, text, boolean)', 'execute')
  and not has_function_privilege('authenticated', 'event_secretary_notice(events, text, boolean)', 'execute'),
  'nothing of it to anon; the notice helper to nobody signed in'
);
select is(
  (select string_agg(p.proname, ', ' order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('event_release', 'events_due_reminders', 'recurrence_spawn', 'event_secretary_notice', 'event_fields_check',
                        'event_secretary_quota', 'event_seat_blind')
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  null::text, 'the internal helpers this file replaces or adds stay closed to signed-in people and to anon'
);
select is(
  (select string_agg(p.proname, ', ' order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('can_see_event', 'is_event_participant_by_director', 'edit_event', 'delete_event',
                        'secretary_put_event', 'confirm_voice_batch', 'tv_summary', 'tv_calendar', 'respond_event')
      -- trigger functions cannot be called directly (the rule of 062)
      and p.prorettype <> 'trigger'::regtype
      and has_function_privilege('anon', p.oid, 'execute')),
  null::text, 'and every function it changes that a person can call stays closed to anon'
);

-- ---------------------------------------------------------------------------
-- 10. A secretary seats no secretary (R10)
-- ---------------------------------------------------------------------------
-- e07: the director's open meeting two months ahead (past the wall's 42 days), SA2 seated by him
insert into events (id, company_id, author_id, title, starts_at) values
  ('08500000-0000-0000-0000-000000000e07', '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1',
   'pgtap-085 совет директоров', now() + interval '60 days');
insert into event_participants (event_id, user_id, status) values
  ('08500000-0000-0000-0000-000000000e07', '08500000-0000-0000-0000-0000000000a1', 'going'),
  ('08500000-0000-0000-0000-000000000e07', '08500000-0000-0000-0000-0000000000a7', 'invited');
insert into r085 values ('e07', '{"id": "08500000-0000-0000-0000-000000000e07"}');

create function pg_temp.list085(p_event uuid) returns text
language sql as $$
  select string_agg(right(user_id::text, 2) || ':' || status, ',' order by user_id)
    from event_participants where event_id = p_event;
$$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
-- herself by id, with SA2; then a list without SA2
select edit_event('08500000-0000-0000-0000-000000000e07', 'pgtap-085 совет директоров', now() + interval '60 days',
                  null, null, null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a3', '08500000-0000-0000-0000-0000000000a7']::uuid[]);
select edit_event('08500000-0000-0000-0000-000000000e07', 'pgtap-085 совет директоров', now() + interval '60 days',
                  null, null, null, 30, false, '{}'::uuid[]);
reset role;
select is(
  pg_temp.list085('08500000-0000-0000-0000-000000000e07') || '|' || pg_temp.notices085('e07'),
  'a1:going,a7:invited|новая 0, перенесена 0, изменена 0, отменена 0',
  'she cannot seat herself by id; SA2, seated by the director, stays when her list leaves SA2 out: nothing changed, nothing told'
);

set local role authenticated;
select edit_event('08500000-0000-0000-0000-000000000e07', 'pgtap-085 совет директоров', now() + interval '60 days',
                  null, null, null, 30, true);
reset role;
select is(
  pg_temp.list085('08500000-0000-0000-0000-000000000e07') || '|' || pg_temp.notices085('e07'),
  'a1:going,a2:invited,a4:invited,a5:invited,a7:invited|новая 0, перенесена 0, изменена 1, отменена 0',
  '«все» from her seats the company but no secretary, herself included; the director hears «изменена» once'
);

-- the director seats her, then makes the meeting private
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event('08500000-0000-0000-0000-000000000e07', 'pgtap-085 совет директоров', now() + interval '60 days',
                  null, null, null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a2', '08500000-0000-0000-0000-0000000000a3',
                        '08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a5',
                        '08500000-0000-0000-0000-0000000000a7']::uuid[], p_private => true);
reset role;
select is(
  pg_temp.list085('08500000-0000-0000-0000-000000000e07'),
  'a1:going,a2:invited,a3:invited,a4:invited,a5:invited,a7:invited',
  'the director seats a secretary as before: R10 binds the secretary alone'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
insert into r085 select 'e07_sa', to_jsonb(count(*)) from events where id = '08500000-0000-0000-0000-000000000e07';
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
insert into r085 select 'e07_sa2', to_jsonb(count(*)) from events where id = '08500000-0000-0000-0000-000000000e07';
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a4","role":"authenticated"}';
insert into r085 select 'e07_ea', to_jsonb(count(*)) from events where id = '08500000-0000-0000-0000-000000000e07';
reset role;
select is(
  (select string_agg(v::text, '/' order by k) from r085 where k in ('e07_ea', 'e07_sa', 'e07_sa2')),
  '1/1/1', 'made private, it stays with those the director seated: the employee and both secretaries still read it'
);

-- ---------------------------------------------------------------------------
-- 11. «Личное» of a series is its rule's (R7)
-- ---------------------------------------------------------------------------
-- a private daily series at 12:00 and an open one at 13:00, both from day3
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select confirm_voice_batch(
  jsonb_build_object('source', 'typed', 'transcript', 'pgtap-085 серии',
    'confirmed_entities', jsonb_build_array(
      jsonb_build_object('kind', 'event', 'title', 'pgtap-085 личная серия 2', 'private', true, 'repeat', 'day',
                         'starts_at_iso', (select to_char(day3, 'YYYY-MM-DD') || 'T12:00:00+05:00' from d085),
                         'everyone', false, 'participant_ids', jsonb_build_array()),
      jsonb_build_object('kind', 'event', 'title', 'pgtap-085 открытая серия', 'repeat', 'day',
                         'starts_at_iso', (select to_char(day3, 'YYYY-MM-DD') || 'T13:00:00+05:00' from d085),
                         'everyone', false, 'participant_ids', jsonb_build_array()))),
  '08500000-0000-0000-0000-000000000c07'::uuid);
-- «не на этой неделе»: he deletes the first (only) meeting of the private series; the series goes on
select delete_event((select id from events where title = 'pgtap-085 личная серия 2'));
reset role;
select recurrence_spawn((select (day3 + time '13:01') at time zone 'Asia/Aqtobe' from d085));

create function pg_temp.series085(p_title text) returns text
language sql as $$
  select string_agg((e.recurrence_on - d.day3)::text || ':' || e.private::text, ', ' order by e.recurrence_on)
         || '|' || (select r.private::text from recurrence_rules r
                     where r.company_id = '08500000-0000-0000-0000-00000000000a' and r.title = p_title)
    from events e, d085 d
   where e.company_id = '08500000-0000-0000-0000-00000000000a' and e.title = p_title;
$$;
grant execute on all functions in schema pg_temp to public;

select is(
  pg_temp.series085('pgtap-085 личная серия 2'),
  '1:true|true',
  'its first meeting deleted, the next meeting of a private series is private all the same: the rule decides'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
insert into r085
select 's1_sa', jsonb_build_array((select count(*) from events where title = 'pgtap-085 личная серия 2'),
                                  (select count(*) from recurrence_rules where title = 'pgtap-085 личная серия 2'));
-- the director makes the coming meeting of the open series private
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event((select id from events where title = 'pgtap-085 открытая серия' and recurrence_on = (select day3 + 1 from d085)),
                  'pgtap-085 открытая серия', (select ((day3 + 1) + time '13:00') at time zone 'Asia/Aqtobe' from d085),
                  p_private => true);
-- she moves its first, open meeting two months ahead — past every meeting of the series
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select edit_event((select id from events where title = 'pgtap-085 открытая серия' and recurrence_on = (select day3 from d085)),
                  'pgtap-085 открытая серия', now() + interval '60 days');
reset role;
select recurrence_spawn((select ((day3 + 1) + time '13:01') at time zone 'Asia/Aqtobe' from d085));
set local role authenticated;
insert into r085
select 's2_sa', jsonb_build_array((select count(*) from events where title = 'pgtap-085 открытая серия'),
                                  (select count(*) from recurrence_rules where title = 'pgtap-085 открытая серия'));
reset role;

select is(
  (select v::text from r085 where k = 's1_sa'),
  '[0, 0]', 'she reads neither a meeting nor the rule of the private series'
);
select is(
  pg_temp.series085('pgtap-085 открытая серия'),
  '0:false, 1:true, 2:true|true',
  'a series made private stays private when she moves an older open meeting past the rest'
);
select is(
  (select v::text from r085 where k = 's2_sa'),
  '[1, 0]', 'she reads the open meeting she moved — not the private ones, not the private series'' rule'
);

-- the director switches «Личное» off on the second meeting, then on again
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event((select id from events where title = 'pgtap-085 открытая серия' and recurrence_on = (select day3 + 1 from d085)),
                  'pgtap-085 открытая серия', (select ((day3 + 1) + time '13:00') at time zone 'Asia/Aqtobe' from d085),
                  p_private => false);
reset role;
select is(
  pg_temp.series085('pgtap-085 открытая серия'),
  '0:false, 1:false, 2:false|false',
  'off on a meeting of a series: the rule and the later meetings follow'
);
set local role authenticated;
select edit_event((select id from events where title = 'pgtap-085 открытая серия' and recurrence_on = (select day3 + 1 from d085)),
                  'pgtap-085 открытая серия', (select ((day3 + 1) + time '13:00') at time zone 'Asia/Aqtobe' from d085),
                  p_private => true);
reset role;
select is(
  pg_temp.series085('pgtap-085 открытая серия'),
  '0:false, 1:true, 2:true|true',
  'on again: an earlier meeting of the series keeps its own flag, though it now starts later'
);

-- the director saves the older, open meeting with a new place; his form sends the switch as it stands
-- on that meeting (off) with every save
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event((select id from events where title = 'pgtap-085 открытая серия' and recurrence_on = (select day3 from d085)),
                  'pgtap-085 открытая серия', now() + interval '60 days', p_location => 'pgtap-085 зал',
                  p_private => false);
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
insert into r085
select 's3_sa', jsonb_build_array((select count(*) from events where title = 'pgtap-085 открытая серия'),
                                  (select count(*) from recurrence_rules where title = 'pgtap-085 открытая серия'));
reset role;
select is(
  pg_temp.series085('pgtap-085 открытая серия') || '|' || (select coalesce(location, '-') from events
                                                             where title = 'pgtap-085 открытая серия'
                                                               and recurrence_on = (select day3 from d085)),
  '0:false, 1:true, 2:true|true|pgtap-085 зал',
  'an older open meeting saved with the switch as it was: the save lands, the rule and the later private meetings stay private'
);
select is(
  (select v::text from r085 where k = 's3_sa'),
  '[1, 0]', 'and she still reads none of them — the open meeting only, not the rule'
);

-- ---------------------------------------------------------------------------
-- 12. Bounds, for every caller (R11)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c21', '08500000-0000-0000-0000-0000000000a1',
                                repeat('Ж', 201), now() + interval '3 days') $$,
  'P0001', 'event_too_long', 'a title over 200 characters — refused'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c21', '08500000-0000-0000-0000-0000000000a1',
                                'pgtap-085 x', now() + interval '3 days', null, repeat('М', 201)) $$,
  'P0001', 'event_too_long', 'a place over 200 — refused'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c21', '08500000-0000-0000-0000-0000000000a1',
                                'pgtap-085 x', now() + interval '3 days', null, null, repeat('Т', 4001)) $$,
  'P0001', 'event_too_long', 'a text over 4000 — refused'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c21', '08500000-0000-0000-0000-0000000000a1',
                                'pgtap-085 x', 'infinity'::timestamptz) $$,
  'P0001', 'event_bad_time', 'an endless start — refused'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c21', '08500000-0000-0000-0000-0000000000a1',
                                'pgtap-085 x', now() + interval '3 days', 'infinity'::timestamptz) $$,
  'P0001', 'event_bad_time', 'an endless end — refused'
);
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c21', '08500000-0000-0000-0000-0000000000a1',
                                'pgtap-085 x', now() + interval '6 years') $$,
  'P0001', 'event_bad_time', 'a start more than five years away — refused'
);
select lives_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c22', '08500000-0000-0000-0000-0000000000a1',
                                repeat('Ж', 200), now() + interval '3 days', null, repeat('М', 200), repeat('Т', 4000)) $$,
  'at the limits it goes through'
);

set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e01', repeat('Ж', 201), now() + interval '20 hours') $$,
  'P0001', 'event_too_long', 'the director''s edit has the same bounds'
);
select throws_ok(
  $$ select edit_event('08500000-0000-0000-0000-000000000e01', 'pgtap-085 планёрка', '-infinity'::timestamptz) $$,
  'P0001', 'event_bad_time', 'and no endless time from him either'
);

-- SA2 writes herself a 100-letter first name, then puts a meeting
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
update profiles set full_name = repeat('Я', 100) where id = '08500000-0000-0000-0000-0000000000a7';
select secretary_put_event('08500000-0000-0000-0000-000000000c23', '08500000-0000-0000-0000-0000000000a1',
                           'pgtap-085 имя', now() + interval '3 days');
reset role;
select is(
  (select split_part(meta->>'body', ' · ', 3) from notification_deliveries
    where event_kind = 'event_by_secretary' and meta->>'body' like 'pgtap-085 имя ·%'),
  repeat('Я', 40), 'the name she writes herself comes to the director cut to 40 characters'
);

-- ---------------------------------------------------------------------------
-- 13. At most 100 puts of a secretary a day (R12)
-- ---------------------------------------------------------------------------
-- a hundred puts of SA today, written straight into the register
insert into ingest_batches (company_id, user_id, client_request_id, result)
select '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a3', gen_random_uuid(),
       jsonb_build_object('kind', 'secretary_put_event', 'event_id', gen_random_uuid())
  from generate_series(1, 100);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c30', '08500000-0000-0000-0000-0000000000a1',
                                'pgtap-085 сто первая', now() + interval '3 days') $$,
  'P0001', 'too_many_meetings', 'past a hundred meetings in her day the next is refused'
);
select is(
  (select (secretary_put_event('08500000-0000-0000-0000-000000000c03', '08500000-0000-0000-0000-0000000000a2',
                               'pgtap-085 общее собрание', now() + interval '2 days')).id::text),
  (select v->>'id' from r085 where k = 'all'),
  'a repeat of a key she used is still answered'
);
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c31', '08500000-0000-0000-0000-0000000000a1',
                                'pgtap-085 от второй', now() + interval '3 days') $$,
  'the count is hers alone: another secretary puts'
);
reset role;

-- ---------------------------------------------------------------------------
-- 14. Who seated a person (R13)
-- ---------------------------------------------------------------------------
-- e08: the director's open meeting from a recording, three months ahead; EA on a row stored with no
-- mark (a director's seat)
insert into events (id, company_id, author_id, title, starts_at, audio_path) values
  ('08500000-0000-0000-0000-000000000e08', '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1',
   'pgtap-085 разбор с записью', now() + interval '90 days',
   '08500000-0000-0000-0000-00000000000a/08500000-0000-0000-0000-0000000000a1/085.webm');
insert into event_participants (event_id, user_id, status) values
  ('08500000-0000-0000-0000-000000000e08', '08500000-0000-0000-0000-0000000000a1', 'going'),
  ('08500000-0000-0000-0000-000000000e08', '08500000-0000-0000-0000-0000000000a4', 'invited');

create function pg_temp.marks085(p_event uuid) returns text
language sql as $$
  select string_agg(right(user_id::text, 2) || ':' || coalesce(right(added_by::text, 2), '-'), ',' order by user_id)
    from event_participants where event_id = p_event;
$$;
-- the lookup of the recording route (app/api/voice/audio-url) for anybody but the author and a
-- director: the meeting under the caller's RLS, joined to his own seat with no mark
create function pg_temp.hears085() returns jsonb
language sql as $$
  select jsonb_build_array(
    (select count(*) from events where id = '08500000-0000-0000-0000-000000000e08'),
    (select count(*) from events e join event_participants ep on ep.event_id = e.id
      where e.audio_path = '08500000-0000-0000-0000-00000000000a/08500000-0000-0000-0000-0000000000a1/085.webm'
        and e.author_id = '08500000-0000-0000-0000-0000000000a1'
        and ep.user_id = auth.uid() and ep.added_by is null));
$$;
grant execute on all functions in schema pg_temp to public;

-- SA2 puts a meeting of her own while she is a secretary
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
insert into r085
select 'x41', to_jsonb(secretary_put_event('08500000-0000-0000-0000-000000000c41', '08500000-0000-0000-0000-0000000000a1',
                                           'pgtap-085 от Мадины', now() + interval '91 days'));

-- the role swap: SA makes SA2 an employee, seats her — on e08 (with MA), on SA2's
-- own meeting, on the older open meeting of the series made private — and makes her a secretary again
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
update profiles set role = 'employee' where id = '08500000-0000-0000-0000-0000000000a7';
select edit_event('08500000-0000-0000-0000-000000000e08', 'pgtap-085 разбор с записью', now() + interval '90 days',
                  p_participant_ids => array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a5',
                                             '08500000-0000-0000-0000-0000000000a7']::uuid[]);
select edit_event((select (v->>'id')::uuid from r085 where k = 'x41'), 'pgtap-085 от Мадины', now() + interval '91 days',
                  p_participant_ids => array['08500000-0000-0000-0000-0000000000a7']::uuid[]);
select edit_event((select id from events where title = 'pgtap-085 открытая серия' and recurrence_on = (select day3 from d085)),
                  'pgtap-085 открытая серия', now() + interval '60 days', p_location => 'pgtap-085 зал',
                  p_participant_ids => array['08500000-0000-0000-0000-0000000000a7']::uuid[]);
update profiles set role = 'secretary' where id = '08500000-0000-0000-0000-0000000000a7';
reset role;

select is(
  pg_temp.marks085('08500000-0000-0000-0000-000000000e08'),
  'a1:-,a4:-,a5:a3,a7:a3',
  'the seats SA gave carry her id — SA2''s too, given while SA2 was an employee; the rows stored before carry none'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a5","role":"authenticated"}';
insert into r085 select 'hears_ma', pg_temp.hears085();
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a4","role":"authenticated"}';
insert into r085 select 'hears_ea', pg_temp.hears085();
reset role;
select is(
  (select string_agg(v::text, ' ' order by k) from r085 where k in ('hears_ea', 'hears_ma')),
  '[1, 1] [1, 0]',
  'the recording route''s lookup: EA, seated by the director, finds the recording; MA, seated by her, reads the meeting and finds none'
);

-- the director makes e08 and SA2's meeting «Личное», each saved with the list as it is
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event('08500000-0000-0000-0000-000000000e08', 'pgtap-085 разбор с записью', now() + interval '90 days',
                  p_participant_ids => array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a5',
                                             '08500000-0000-0000-0000-0000000000a7']::uuid[],
                  p_private => true);
select edit_event((select (v->>'id')::uuid from r085 where k = 'x41'), 'pgtap-085 от Мадины', now() + interval '91 days',
                  p_participant_ids => array['08500000-0000-0000-0000-0000000000a7']::uuid[], p_private => true);
-- a seat or its mark written directly is nobody's: the functions alone write them
select throws_ok(
  $$ insert into event_participants (event_id, user_id, status)
     values ('08500000-0000-0000-0000-000000000e08', '08500000-0000-0000-0000-0000000000a2', 'invited') $$,
  '42501', null, 'nobody seats a person directly, not even the director'
);
select is_empty(
  $$ update event_participants set added_by = null where event_id = '08500000-0000-0000-0000-000000000e08' returning user_id $$,
  'nor clears a mark'
);
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
update event_participants set added_by = null
 where event_id in ('08500000-0000-0000-0000-000000000e08', (select (v->>'id')::uuid from r085 where k = 'x41'));
reset role;
select is(
  pg_temp.marks085('08500000-0000-0000-0000-000000000e08'),
  'a1:-,a4:-,a5:a3,a7:a3',
  'the director''s save that keeps them keeps the marks; SA2''s own try to clear hers changed nothing'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
insert into r085
select 'sa2_e08', jsonb_build_array((select count(*) from events where id = '08500000-0000-0000-0000-000000000e08'),
                                    (select count(*) from event_participants where event_id = '08500000-0000-0000-0000-000000000e08'),
                                    can_see_event('08500000-0000-0000-0000-000000000e08'),
                                    (select count(*) from events where id = (select (v->>'id')::uuid from r085 where k = 'x41')));
insert into r085
select 'sa2_series', jsonb_build_array((select count(*) from events where title = 'pgtap-085 открытая серия'),
                                       (select count(*) from recurrence_rules where title = 'pgtap-085 открытая серия'));
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c41', '08500000-0000-0000-0000-0000000000a1',
                                'pgtap-085 от Мадины', now() + interval '91 days') $$,
  'P0001', 'event_not_found', 'nor gets her own meeting back by repeating its key: her seat in it is the other secretary''s'
);
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a5","role":"authenticated"}';
insert into r085 select 'ma_e08', to_jsonb((select count(*) from events where id = '08500000-0000-0000-0000-000000000e08'));
reset role;
select is(
  (select v::text from r085 where k = 'sa2_e08'),
  '[0, 0, false, 0]',
  'made a secretary again, the colleague SA seated reads nothing of the meetings made «Личное» — not the meeting, not its people (p08 d6)'
);
select is(
  (select v::text from r085 where k = 'sa2_series'),
  '[1, 0]',
  'a seat SA gave her in the open meeting of a private series leaves her that meeting, not the series'' rule (R7)'
);
select is(
  (select v::text from r085 where k = 'ma_e08'),
  '1', 'a head SA seated still reads it: the mark binds the role secretary only'
);

-- the director takes SA2 off e08 and puts her back
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event('08500000-0000-0000-0000-000000000e08', 'pgtap-085 разбор с записью', now() + interval '90 days',
                  p_participant_ids => array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a5']::uuid[]);
select edit_event('08500000-0000-0000-0000-000000000e08', 'pgtap-085 разбор с записью', now() + interval '90 days',
                  p_participant_ids => array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a5',
                                             '08500000-0000-0000-0000-0000000000a7']::uuid[]);
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
insert into r085 select 'sa2_back', to_jsonb((select count(*) from events where id = '08500000-0000-0000-0000-000000000e08'));
reset role;
select is(
  pg_temp.marks085('08500000-0000-0000-0000-000000000e08') || '|' || (select v::text from r085 where k = 'sa2_back'),
  'a1:-,a4:-,a5:a3,a7:-|1',
  'taken off and put back by the director, she sits on a new, clean row: a secretary the director seated reads the meeting made «Личное»'
);

-- ---------------------------------------------------------------------------
-- 15. «все» from a secretary names a list, never the flag (R14)
-- ---------------------------------------------------------------------------
-- e09: the director's open meeting from a recording, three months ahead, he alone on it; e10: his
-- meeting he will make «все» himself
insert into events (id, company_id, author_id, title, starts_at, audio_path) values
  ('08500000-0000-0000-0000-000000000e09', '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1',
   'pgtap-085 разбор второй', now() + interval '92 days',
   '08500000-0000-0000-0000-00000000000a/08500000-0000-0000-0000-0000000000a1/085b.webm'),
  ('08500000-0000-0000-0000-000000000e10', '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1',
   'pgtap-085 общий сбор', now() + interval '94 days', null);
insert into event_participants (event_id, user_id, status) values
  ('08500000-0000-0000-0000-000000000e09', '08500000-0000-0000-0000-0000000000a1', 'going'),
  ('08500000-0000-0000-0000-000000000e10', '08500000-0000-0000-0000-0000000000a1', 'going');
insert into r085 values ('e09', '{"id": "08500000-0000-0000-0000-000000000e09"}');

-- what the caller reads of a meeting and what the recording route finds for him (no mark on his seat)
create function pg_temp.route085(p_event uuid) returns jsonb
language sql as $$
  select jsonb_build_array(
    (select count(*) from events where id = p_event),
    (select count(*) from events e join event_participants ep on ep.event_id = e.id
      where e.id = p_event and e.audio_path is not null and ep.user_id = auth.uid() and ep.added_by is null));
$$;
grant execute on all functions in schema pg_temp to public;

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
insert into r085
select 'all43', to_jsonb(secretary_put_event('08500000-0000-0000-0000-000000000c43', '08500000-0000-0000-0000-0000000000a1',
                                             'pgtap-085 все от неё', now() + interval '93 days', p_everyone => true));
-- her «все» on the director's meeting, then the same form saved again
select edit_event('08500000-0000-0000-0000-000000000e09', 'pgtap-085 разбор второй', now() + interval '92 days',
                  p_everyone => true);
select edit_event('08500000-0000-0000-0000-000000000e09', 'pgtap-085 разбор второй', now() + interval '92 days',
                  p_everyone => true);
reset role;
select is(
  (select everyone::text from events where id = (select (v->>'id')::uuid from r085 where k = 'all43'))
    || '|' || pg_temp.marks085((select (v->>'id')::uuid from r085 where k = 'all43')),
  'false|a1:a7,a2:a7,a4:a7,a5:a7',
  'her put with «все»: the flag stays off; every active person but the wall and the secretaries is seated, each seat hers'
);
select is(
  (select everyone::text from events where id = '08500000-0000-0000-0000-000000000e09')
    || '|' || pg_temp.marks085('08500000-0000-0000-0000-000000000e09') || '|' || pg_temp.notices085('e09'),
  'false|a1:-,a2:a7,a4:a7,a5:a7|новая 0, перенесена 0, изменена 1, отменена 0',
  'her «все» on the director''s meeting: that list, the flag still off; «изменена» once — the same form saved again tells nothing'
);

-- the director saves it as his form does — the flag as stored, the list it shows — once plain, once
-- switching «Личное» on
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event('08500000-0000-0000-0000-000000000e09', 'pgtap-085 разбор второй', now() + interval '92 days',
                  null, 'pgtap-085 зал', null, 30, (select everyone from events where id = '08500000-0000-0000-0000-000000000e09'),
                  array['08500000-0000-0000-0000-0000000000a2', '08500000-0000-0000-0000-0000000000a4',
                        '08500000-0000-0000-0000-0000000000a5']::uuid[]);
select edit_event('08500000-0000-0000-0000-000000000e09', 'pgtap-085 разбор второй', now() + interval '92 days',
                  null, 'pgtap-085 зал', null, 30, (select everyone from events where id = '08500000-0000-0000-0000-000000000e09'),
                  array['08500000-0000-0000-0000-0000000000a2', '08500000-0000-0000-0000-0000000000a4',
                        '08500000-0000-0000-0000-0000000000a5']::uuid[], p_private => true);
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
insert into r085 select 'r09_sa2', pg_temp.route085('08500000-0000-0000-0000-000000000e09');
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
insert into r085 select 'r09_sa', pg_temp.route085('08500000-0000-0000-0000-000000000e09');
reset role;
select is(
  pg_temp.marks085('08500000-0000-0000-0000-000000000e09') || '|'
    || (select private::text from events where id = '08500000-0000-0000-0000-000000000e09'),
  'a1:-,a2:a7,a4:a7,a5:a7|true',
  'the director''s saves that send the flag back, plain and with «Личное», seat no secretary'
);
select is(
  (select string_agg(v::text, ' ' order by k) from r085 where k in ('r09_sa', 'r09_sa2')),
  '[0, 0] [0, 0]',
  'neither secretary reads the meeting made private, and the recording route finds nothing for either'
);

-- e10: the director's own «все»; SA2 takes it off, then names «все» again
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event('08500000-0000-0000-0000-000000000e10', 'pgtap-085 общий сбор', now() + interval '94 days', p_everyone => true);
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select edit_event('08500000-0000-0000-0000-000000000e10', 'pgtap-085 общий сбор', now() + interval '94 days',
                  p_participant_ids => array['08500000-0000-0000-0000-0000000000a4']::uuid[]);
insert into r085 select 'e10_off', to_jsonb((select everyone from events where id = '08500000-0000-0000-0000-000000000e10'));
select edit_event('08500000-0000-0000-0000-000000000e10', 'pgtap-085 общий сбор', now() + interval '94 days', p_everyone => true);
reset role;
select is(
  (select v::text from r085 where k = 'e10_off') || '/'
    || (select everyone::text from events where id = '08500000-0000-0000-0000-000000000e10'),
  'false/false',
  'she takes the director''s «все» off; her «все» after that does not turn it back on'
);

-- ---------------------------------------------------------------------------
-- 16. A seat that reads nothing is told nothing (R15)
-- ---------------------------------------------------------------------------
-- e11: the director's open meeting a month ahead with EA, whose invitation went out
insert into events (id, company_id, author_id, title, location, starts_at) values
  ('08500000-0000-0000-0000-000000000e11', '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1',
   'pgtap-085 сделка', 'Офис', now() + interval '30 days');
insert into event_participants (event_id, user_id, status) values
  ('08500000-0000-0000-0000-000000000e11', '08500000-0000-0000-0000-0000000000a1', 'going'),
  ('08500000-0000-0000-0000-000000000e11', '08500000-0000-0000-0000-0000000000a4', 'invited');
update notification_deliveries set status = 'sent', sent_at = now()
 where event_kind = 'event_invite' and meta->>'url' = '/calendar?e=08500000-0000-0000-0000-000000000e11';

-- the role swap: SA seats MA and SA2 — an employee for the moment — and makes SA2 a
-- secretary again; their invitations wait for the window
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
update profiles set role = 'employee' where id = '08500000-0000-0000-0000-0000000000a7';
select edit_event('08500000-0000-0000-0000-000000000e11', 'pgtap-085 сделка', now() + interval '30 days', null, 'Офис', null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a5',
                        '08500000-0000-0000-0000-0000000000a7']::uuid[]);
update profiles set role = 'secretary' where id = '08500000-0000-0000-0000-0000000000a7';
-- the director makes it private, renames it, moves it to twenty minutes from now, to another place
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event('08500000-0000-0000-0000-000000000e11', 'pgtap-085 сделка: тайна', now() + interval '20 minutes', null, 'Нотариус',
                  null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a5',
                        '08500000-0000-0000-0000-0000000000a7']::uuid[], p_private => true);
reset role;
select events_due_reminders(now());

select is(
  (select string_agg(right(user_id::text, 2) || ':' || event_kind, ',' order by user_id, event_kind)
     from notification_deliveries
    where meta->>'url' = '/calendar?e=08500000-0000-0000-0000-000000000e11'
      and user_id in ('08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a5',
                      '08500000-0000-0000-0000-0000000000a7')),
  'a4:event_invite,a4:event_moved,a4:event_reminder,a5:event_invite,a5:event_reminder',
  'made private: SA2''s waiting invitation goes, she gets no «Перенос» and no «Скоро»; the director''s guest gets them, the head SA seated keeps his (refreshed) invitation and «Скоро»'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select throws_ok(
  $$ select respond_event('08500000-0000-0000-0000-000000000e11', 'going') $$,
  'P0001', 'event_not_found', 'her answer is refused: the meeting is as absent to her seat'
);
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select respond_event('08500000-0000-0000-0000-000000000e11', 'going');
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select respond_event('08500000-0000-0000-0000-000000000e11', 'declined', 'pgtap-085 занят');
reset role;
select is(
  pg_temp.list085('08500000-0000-0000-0000-000000000e11'),
  'a1:going,a4:going,a5:declined,a7:invited',
  'the director''s guest and the head SA seated still answer'
);

-- the director moves the private meeting once more, five minutes later
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event('08500000-0000-0000-0000-000000000e11', 'pgtap-085 сделка: тайна', now() + interval '25 minutes', null, 'Нотариус',
                  null, 30, false,
                  array['08500000-0000-0000-0000-0000000000a4', '08500000-0000-0000-0000-0000000000a5',
                        '08500000-0000-0000-0000-0000000000a7']::uuid[]);
reset role;
select is(
  (select count(*)::int from notification_deliveries
    where meta->>'url' = '/calendar?e=08500000-0000-0000-0000-000000000e11'
      and user_id = '08500000-0000-0000-0000-0000000000a7'),
  0, 'a move of the meeting already private: still nothing to her seat'
);

-- the director takes EA and SA2 off
set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select edit_event('08500000-0000-0000-0000-000000000e11', 'pgtap-085 сделка: тайна', now() + interval '25 minutes', null, 'Нотариус',
                  null, 30, false, array['08500000-0000-0000-0000-0000000000a5']::uuid[]);
reset role;
select is(
  (select string_agg(right(user_id::text, 2), ',' order by user_id) from notification_deliveries
    where event_kind = 'event_cancelled' and meta->>'body' like 'pgtap-085 сделка: тайна%'),
  'a4', 'taken off: EA hears «Отмена», SA2''s blind seat hears nothing'
);
select is(
  pg_temp.list085('08500000-0000-0000-0000-000000000e11'),
  'a1:going,a5:declined', 'and both are off the list'
);

-- ---------------------------------------------------------------------------
-- 17. At most 300 notices a secretary causes in a day (R12)
-- ---------------------------------------------------------------------------
select is(
  (select string_agg(distinct coalesce(right(meta->>'by', 2), '-'), ',' order by coalesce(right(meta->>'by', 2), '-'))
     from notification_deliveries
    where company_id = '08500000-0000-0000-0000-00000000000a' and event_kind = 'event_by_secretary'),
  'a3,a7', 'every notice names the secretary who caused it (meta.by)'
);

-- SA at 299 notices today: hers so far and as many more as make 299; fifty of yesterday on top
insert into notification_deliveries (company_id, user_id, event_kind, meta)
select '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1', 'event_by_secretary',
       jsonb_build_object('title', 'pgtap-085 счёт', 'body', 'x', 'url', '/calendar', 'by', '08500000-0000-0000-0000-0000000000a3')
  from generate_series(1, 299 - (select count(*)::int from notification_deliveries
                                   where company_id = '08500000-0000-0000-0000-00000000000a'
                                     and event_kind = 'event_by_secretary'
                                     and meta->>'by' = '08500000-0000-0000-0000-0000000000a3'));
insert into notification_deliveries (company_id, user_id, event_kind, meta, created_at)
select '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1', 'event_by_secretary',
       jsonb_build_object('title', 'pgtap-085 вчера', 'body', 'x', 'url', '/calendar', 'by', '08500000-0000-0000-0000-0000000000a3'),
       (date_trunc('day', now() at time zone 'Asia/Aqtobe')) at time zone 'Asia/Aqtobe' - interval '1 minute'
  from generate_series(1, 50);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok(
  $$ select edit_event((select (v->>'id')::uuid from r085 where k = 'all'), 'pgtap-085 общее собрание',
                       now() + interval '2 days 2 hours', null, null, null, 30, true) $$,
  'her 300th notice of the day goes (a move); yesterday''s do not count'
);
select throws_ok(
  $$ select edit_event((select (v->>'id')::uuid from r085 where k = 'all'), 'pgtap-085 общее собрание',
                       now() + interval '2 days 3 hours', null, null, null, 30, true) $$,
  'P0001', 'too_many_meetings', 'the next change is refused'
);
select throws_ok(
  $$ select delete_event((select (v->>'id')::uuid from r085 where k = 'all')) $$,
  'P0001', 'too_many_meetings', 'and a delete'
);
reset role;
select is(
  (select (starts_at = now() + interval '2 days 2 hours')::text from events
    where id = (select (v->>'id')::uuid from r085 where k = 'all'))
  || '/' || (select count(*) from notification_deliveries
              where company_id = '08500000-0000-0000-0000-00000000000a' and event_kind = 'event_by_secretary'
                and meta->>'by' = '08500000-0000-0000-0000-0000000000a3'
                and created_at >= (date_trunc('day', now() at time zone 'Asia/Aqtobe')) at time zone 'Asia/Aqtobe')::text,
  'true/300', 'the refused calls wrote nothing: the meeting where her 300th left it, 300 notices of hers today'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"08500000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok(
  $$ select edit_event((select (v->>'id')::uuid from r085 where k = 'all'), 'pgtap-085 общее собрание',
                       now() + interval '2 days 3 hours', null, null, null, 30, true) $$,
  'the count is hers alone: the other secretary changes the meeting'
);
reset role;
-- SA2 at 300 notices today, far under her 100 puts
insert into notification_deliveries (company_id, user_id, event_kind, meta)
select '08500000-0000-0000-0000-00000000000a', '08500000-0000-0000-0000-0000000000a1', 'event_by_secretary',
       jsonb_build_object('title', 'pgtap-085 счёт', 'body', 'x', 'url', '/calendar', 'by', '08500000-0000-0000-0000-0000000000a7')
  from generate_series(1, 300 - (select count(*)::int from notification_deliveries
                                   where company_id = '08500000-0000-0000-0000-00000000000a'
                                     and event_kind = 'event_by_secretary'
                                     and meta->>'by' = '08500000-0000-0000-0000-0000000000a7'));
set local role authenticated;
select throws_ok(
  $$ select secretary_put_event('08500000-0000-0000-0000-000000000c42', '08500000-0000-0000-0000-0000000000a1',
                                'pgtap-085 сверх счёта', now() + interval '3 days') $$,
  'P0001', 'too_many_meetings', 'at 300 notices her put is refused too'
);
select is(
  (select (secretary_put_event('08500000-0000-0000-0000-000000000c31', '08500000-0000-0000-0000-0000000000a1',
                               'pgtap-085 от второй', now() + interval '3 days')).id),
  (select id from events where company_id = '08500000-0000-0000-0000-00000000000a'
                           and request_id = '08500000-0000-0000-0000-000000000c31'),
  'a repeat of a key she used is still answered'
);
reset role;

-- ---------------------------------------------------------------------------
-- 18. Company B as it was
-- ---------------------------------------------------------------------------
select set_eq(
  'select rel, cnt, hash from pg_temp.b085_rows()',
  'select rel, cnt, hash from b085_before',
  'every row of company B, in every table, is as it was'
);

select * from finish();
rollback;
