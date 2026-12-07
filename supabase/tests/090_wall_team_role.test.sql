-- 20261207150000_wall_team_role.sql: the wall counts the team the phone counts — team_role(), the
-- secretary included (decisions/secretary.md). Own fixtures: company A — director DA (a1), employee E
-- (a2) with 5 points, secretary S (a3) with 10, the wall kiosk TV (a4) with 99 it must never show.
-- Dev data never leans in.
begin;
select plan(7);

set local request.jwt.claims = '{}';

insert into companies (id, name, settings) values
  ('09000000-0000-0000-0000-000000000a00', 'pgtap-090 A',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "points_enabled": true}'::jsonb);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-090-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '09000000-0000-0000-0000-0000000000a1', '09000000-0000-0000-0000-0000000000a2',
    '09000000-0000-0000-0000-0000000000a3', '09000000-0000-0000-0000-0000000000a4'
  ]::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('09000000-0000-0000-0000-0000000000a1', '09000000-0000-0000-0000-000000000a00', 'Директор pgtap-090', 'director', true, 'active', now() - interval '1 hour'),
  ('09000000-0000-0000-0000-0000000000a2', '09000000-0000-0000-0000-000000000a00', 'Айгуль pgtap-090', 'employee', true, 'active', now()),
  ('09000000-0000-0000-0000-0000000000a3', '09000000-0000-0000-0000-000000000a00', 'Сауле pgtap-090', 'secretary', true, 'active', now()),
  ('09000000-0000-0000-0000-0000000000a4', '09000000-0000-0000-0000-000000000a00', 'Стена pgtap-090', 'tv', true, 'active', now());

insert into point_transactions (company_id, user_id, amount, reason, source, actor_id) values
  ('09000000-0000-0000-0000-000000000a00', '09000000-0000-0000-0000-0000000000a2', 5, 'pgtap-090', 'manual', '09000000-0000-0000-0000-0000000000a1'),
  ('09000000-0000-0000-0000-000000000a00', '09000000-0000-0000-0000-0000000000a3', 10, 'pgtap-090', 'manual', '09000000-0000-0000-0000-0000000000a1'),
  ('09000000-0000-0000-0000-000000000a00', '09000000-0000-0000-0000-0000000000a4', 99, 'pgtap-090', 'manual', '09000000-0000-0000-0000-0000000000a1');

set local role authenticated;
set local request.jwt.claims = '{"sub":"09000000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is(
  (select string_agg(a->>'name', ',' order by (a->>'rank')::int) from jsonb_array_elements(tv_rating(false, 'week')->'top') a),
  'Сауле pgtap-090,Айгуль pgtap-090',
  'the «Рейтинг» scene: the secretary with ten points stands first, the employee with five second');

select is((select (tv_rating(false, 'week')->'team'->>'people')::int), 2,
  'two people with points on the wall: the kiosk is nobody''s rival, the director is not in the team');

select is(
  (select string_agg(r.user_id::text, ',' order by r.rank) from fn_rating(now() - interval '7 days', now() + interval '1 minute') r where r.points > 0),
  (select string_agg(a->>'id', ',' order by (a->>'rank')::int) from jsonb_array_elements(tv_rating(false, 'week')->'top') a),
  'the wall names the same people on the same places as the rating on the phone');

set local role postgres;
set local request.jwt.claims = '{}';

select ok(pg_get_functiondef('public.tv_rating(boolean, text)'::regprocedure) like '%team_role(p.role)%',
  'tv_rating asks team_role()');
select ok(pg_get_functiondef('public.tv_focus()'::regprocedure) like '%team_role(p.role)%',
  'tv_focus counts a person''s place among team_role()');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosrc like '%in (''employee'', ''manager'', ''shopkeeper'')%'),
  0, 'no function keeps the role list from before the secretary joined the team');
select is(
  (select p.prosecdef and p.proconfig @> array['search_path=public'] from pg_proc p
    where p.oid = 'public.tv_rating(boolean, text)'::regprocedure),
  true, 'tv_rating still runs as its owner with the search path pinned');

select * from finish();
rollback;
