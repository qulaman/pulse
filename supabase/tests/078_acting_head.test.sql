-- An absent head is stood in for, the secretary is in no department, a new head answers for what the
-- former head passed down (20261202100000_acting_head.sql).
-- Company A (window all day, every day a working day): director DA; D1 «Продажи» (M1) with D2 «Опт»
-- (M2) under it; D3 «Склад» (M3) at the top; E1, E4, E7 in D1; E2, E5, E8 in D2; E3, E6 in D3;
-- secretary SC. Company B: director DB, D-B (MB) with EB.
begin;
select plan(75);

insert into companies (id, name, settings) values
  ('07800000-0000-0000-0000-000000000a00', 'pgtap-078 Компания',
   '{"delivery_window": {"from": "00:00", "to": "24:00"}, "daily_report": {"workdays": [1, 2, 3, 4, 5, 6, 7]}, "points_enabled": true}'),
  ('07800000-0000-0000-0000-000000000b00', 'pgtap-078 Чужая', '{"delivery_window": {"from": "00:00", "to": "24:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-078-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '07800000-0000-0000-0000-0000000000a1', '07800000-0000-0000-0000-0000000000a2', '07800000-0000-0000-0000-0000000000a3',
    '07800000-0000-0000-0000-0000000000a4', '07800000-0000-0000-0000-0000000000a5', '07800000-0000-0000-0000-0000000000a6',
    '07800000-0000-0000-0000-0000000000a7', '07800000-0000-0000-0000-0000000000a8', '07800000-0000-0000-0000-0000000000a9',
    '07800000-0000-0000-0000-0000000000aa', '07800000-0000-0000-0000-0000000000ab', '07800000-0000-0000-0000-0000000000ac',
    '07800000-0000-0000-0000-0000000000ad', '07800000-0000-0000-0000-0000000000ae',
    '07800000-0000-0000-0000-0000000000b1', '07800000-0000-0000-0000-0000000000b2', '07800000-0000-0000-0000-0000000000b3']::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('07800000-0000-0000-0000-0000000000a1', '07800000-0000-0000-0000-000000000a00', 'Директор pgtap-078', 'director', true, 'active', now() - interval '1 hour'),
  ('07800000-0000-0000-0000-0000000000a2', '07800000-0000-0000-0000-000000000a00', 'Марат pgtap-078', 'manager', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000a3', '07800000-0000-0000-0000-000000000a00', 'Ерлан pgtap-078', 'manager', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000a4', '07800000-0000-0000-0000-000000000a00', 'Сауле pgtap-078', 'manager', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000a5', '07800000-0000-0000-0000-000000000a00', 'Айгуль pgtap-078', 'employee', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000a6', '07800000-0000-0000-0000-000000000a00', 'Стас pgtap-078', 'employee', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000a7', '07800000-0000-0000-0000-000000000a00', 'Жанна pgtap-078', 'employee', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000a8', '07800000-0000-0000-0000-000000000a00', 'Данияр pgtap-078', 'employee', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000a9', '07800000-0000-0000-0000-000000000a00', 'Секретарь pgtap-078', 'secretary', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000aa', '07800000-0000-0000-0000-000000000a00', 'Нурлан pgtap-078', 'employee', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000ab', '07800000-0000-0000-0000-000000000a00', 'Гульнар pgtap-078', 'employee', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000ac', '07800000-0000-0000-0000-000000000a00', 'Асель pgtap-078', 'employee', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000ae', '07800000-0000-0000-0000-000000000a00', 'Тимур pgtap-078', 'employee', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000b1', '07800000-0000-0000-0000-000000000b00', 'Директор B pgtap-078', 'director', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000b2', '07800000-0000-0000-0000-000000000b00', 'Руководитель B pgtap-078', 'manager', true, 'active', now()),
  ('07800000-0000-0000-0000-0000000000b3', '07800000-0000-0000-0000-000000000b00', 'Сотрудник B pgtap-078', 'employee', true, 'active', now());

insert into departments (id, company_id, name, head_id, parent_id) values
  ('07800000-0000-0000-0000-0000000000d1', '07800000-0000-0000-0000-000000000a00', 'Продажи pgtap-078', '07800000-0000-0000-0000-0000000000a2', null),
  ('07800000-0000-0000-0000-0000000000d2', '07800000-0000-0000-0000-000000000a00', 'Опт pgtap-078', '07800000-0000-0000-0000-0000000000a3', '07800000-0000-0000-0000-0000000000d1'),
  ('07800000-0000-0000-0000-0000000000d3', '07800000-0000-0000-0000-000000000a00', 'Склад pgtap-078', '07800000-0000-0000-0000-0000000000a4', null),
  ('07800000-0000-0000-0000-0000000000db', '07800000-0000-0000-0000-000000000b00', 'Отдел B pgtap-078', '07800000-0000-0000-0000-0000000000b2', null);

update profiles p set department_id = x.dep
  from (values ('07800000-0000-0000-0000-0000000000a2'::uuid, '07800000-0000-0000-0000-0000000000d1'::uuid),
               ('07800000-0000-0000-0000-0000000000a5'::uuid, '07800000-0000-0000-0000-0000000000d1'::uuid),
               ('07800000-0000-0000-0000-0000000000a8'::uuid, '07800000-0000-0000-0000-0000000000d1'::uuid),
               ('07800000-0000-0000-0000-0000000000ac'::uuid, '07800000-0000-0000-0000-0000000000d1'::uuid),
               ('07800000-0000-0000-0000-0000000000a3'::uuid, '07800000-0000-0000-0000-0000000000d2'::uuid),
               ('07800000-0000-0000-0000-0000000000a6'::uuid, '07800000-0000-0000-0000-0000000000d2'::uuid),
               ('07800000-0000-0000-0000-0000000000aa'::uuid, '07800000-0000-0000-0000-0000000000d2'::uuid),
               ('07800000-0000-0000-0000-0000000000ae'::uuid, '07800000-0000-0000-0000-0000000000d2'::uuid),
               ('07800000-0000-0000-0000-0000000000a4'::uuid, '07800000-0000-0000-0000-0000000000d3'::uuid),
               ('07800000-0000-0000-0000-0000000000a7'::uuid, '07800000-0000-0000-0000-0000000000d3'::uuid),
               ('07800000-0000-0000-0000-0000000000ab'::uuid, '07800000-0000-0000-0000-0000000000d3'::uuid),
               ('07800000-0000-0000-0000-0000000000b2'::uuid, '07800000-0000-0000-0000-0000000000db'::uuid),
               ('07800000-0000-0000-0000-0000000000b3'::uuid, '07800000-0000-0000-0000-0000000000db'::uuid)) x(id, dep)
 where p.id = x.id;

-- the heads have phones on: the morning brief goes only to one
insert into push_subscriptions (company_id, user_id, endpoint, p256dh, auth, enabled)
select p.company_id, p.id, 'https://fcm.googleapis.com/fcm/send/pgtap-078-' || p.id, 'k', 'a', true
  from profiles p
 where p.id in ('07800000-0000-0000-0000-0000000000a2', '07800000-0000-0000-0000-0000000000a3', '07800000-0000-0000-0000-0000000000a4');

-- Q1: the work of the departments, written as the service
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, deadline, accepted_at) values
  ('07800000-0000-0000-0000-000000000201', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a3', '07800000-0000-0000-0000-0000000000a6',
   '07800000-0000-0000-0000-0000000000d2', 'K1 pgtap-078', 'accepted', null, now() - interval '1 hour'),
  ('07800000-0000-0000-0000-000000000202', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a3', '07800000-0000-0000-0000-0000000000a6',
   '07800000-0000-0000-0000-0000000000d2', 'K2 pgtap-078', 'sent', null, null),
  ('07800000-0000-0000-0000-000000000203', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a3', '07800000-0000-0000-0000-0000000000a6',
   '07800000-0000-0000-0000-0000000000d2', 'K3 pgtap-078', 'accepted', now() + interval '3 day', now() - interval '1 hour'),
  ('07800000-0000-0000-0000-000000000204', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a3', '07800000-0000-0000-0000-0000000000a6',
   '07800000-0000-0000-0000-0000000000d2', 'K4 pgtap-078', 'accepted', null, now() - interval '1 hour'),
  ('07800000-0000-0000-0000-000000000205', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a3', '07800000-0000-0000-0000-0000000000a6',
   '07800000-0000-0000-0000-0000000000d2', 'K5 pgtap-078', 'accepted', null, now() - interval '1 hour'),
  ('07800000-0000-0000-0000-000000000206', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a4', '07800000-0000-0000-0000-0000000000a7',
   '07800000-0000-0000-0000-0000000000d3', 'K6 pgtap-078', 'accepted', null, now() - interval '1 hour'),
  ('07800000-0000-0000-0000-0000000002b1', '07800000-0000-0000-0000-000000000b00', '07800000-0000-0000-0000-0000000000b2', '07800000-0000-0000-0000-0000000000b3',
   '07800000-0000-0000-0000-0000000000db', 'KB pgtap-078', 'accepted', null, now() - interval '1 hour');

create temp table r078 (k text primary key, r jsonb);
grant all on r078 to public;

-- who heard what of a task: «kind:user» by kind and user
create function pg_temp.heard(p_task uuid) returns text
language sql stable as $$
  select coalesce(string_agg(d.event_kind || ':' || right(d.user_id::text, 2), ' ' order by d.event_kind, d.user_id, d.created_at), '')
    from notification_deliveries d
   where d.task_id = p_task and d.event_kind in ('pending_review', 'declined', 'message', 'task_edited')
$$;

-- ===========================================================================
-- Q1. A head away is stood in for by the head above, and with nobody there by the director
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ update profiles set availability = 'vacation' where id = '07800000-0000-0000-0000-0000000000a3' $$,
                'Q1: M2, the head of D2, goes on vacation');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ select transition_task('07800000-0000-0000-0000-000000000201', 'pending_review', '{"report": {"text": "Готово K1"}}'::jsonb) $$,
                'Q1: E2 hands K1 in');
select lives_ok($$ select transition_task('07800000-0000-0000-0000-000000000202', 'declined', '{"reason": "Нет материала"}'::jsonb) $$,
                'Q1: E2 refuses K2');
select lives_ok($$ insert into task_messages (company_id, task_id, sender_id, type, content, meta)
                   values ('07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-000000000203',
                           '07800000-0000-0000-0000-0000000000a6', 'text', 'Какой формат?', '{"is_question": true}'::jsonb) $$,
                'Q1: E2 asks a question in K3');
select lives_ok($$ select request_deadline('07800000-0000-0000-0000-000000000203', now() + interval '6 day', 'жду поставку', gen_random_uuid()) $$,
                'Q1: and asks for time on it');
reset role;
select is(pg_temp.heard('07800000-0000-0000-0000-000000000201') || ' | ' || pg_temp.heard('07800000-0000-0000-0000-000000000202')
          || ' | ' || pg_temp.heard('07800000-0000-0000-0000-000000000203'),
          'pending_review:a2 | declined:a2 | message:a2 message:a2',
          'Q1: «На приёмку», «Не может», the question and «Просит срок» go to M1, who stands in — not to M2 away');
select is((select count(*)::int from notification_deliveries d
            where d.user_id in ('07800000-0000-0000-0000-0000000000a3', '07800000-0000-0000-0000-0000000000a4', '07800000-0000-0000-0000-0000000000a1')
              and d.task_id in ('07800000-0000-0000-0000-000000000201', '07800000-0000-0000-0000-000000000202', '07800000-0000-0000-0000-000000000203')),
          0, 'Q1: nothing to the head away, to the head of the next branch or to the director');
select is((select task_owner(t) from tasks t where t.id = '07800000-0000-0000-0000-000000000204'), '07800000-0000-0000-0000-0000000000a2'::uuid,
          'Q1: task_owner is the head above while the head is away');

-- back at work: his again
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ update profiles set availability = 'active' where id = '07800000-0000-0000-0000-0000000000a3' $$, 'Q1: M2 is back');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ select transition_task('07800000-0000-0000-0000-000000000204', 'pending_review') $$, 'Q1: E2 hands K4 in');
reset role;
select is(pg_temp.heard('07800000-0000-0000-0000-000000000204'), 'pending_review:a3', 'Q1: back at work, M2 hears his department again');
select is((select task_owner(t) from tasks t where t.id = '07800000-0000-0000-0000-000000000201'), '07800000-0000-0000-0000-0000000000a3'::uuid,
          'Q1: and what waited while he was away is his to decide again — nothing was moved');

-- two levels away: the director
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ update profiles set availability = 'vacation' where id = '07800000-0000-0000-0000-0000000000a3';
                   update profiles set availability = 'sick' where id = '07800000-0000-0000-0000-0000000000a2';
                   update profiles set availability = 'sick' where id = '07800000-0000-0000-0000-0000000000a4' $$,
                'Q1: M2 on vacation, M1 and M3 sick');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select lives_ok($$ select transition_task('07800000-0000-0000-0000-000000000205', 'pending_review') $$, 'Q1: E2 hands K5 in');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok($$ select transition_task('07800000-0000-0000-0000-000000000206', 'pending_review') $$, 'Q1: E3 hands K6 in');
reset role;
select is(pg_temp.heard('07800000-0000-0000-0000-000000000205') || ' | ' || pg_temp.heard('07800000-0000-0000-0000-000000000206'),
          'pending_review:a1 | pending_review:a1',
          'Q1: with both heads of the branch away — and the head of a top department sick — the director hears it');
select is((select task_owner(t) from tasks t where t.id = '07800000-0000-0000-0000-0000000002b1'), '07800000-0000-0000-0000-0000000000b2'::uuid,
          'Q1: another company''s head is its own, untouched');

-- «не на месте до» is no absence
set local request.jwt.claims = '{}';
update profiles set availability = 'active', away_until = now() + interval '1 hour' where id = '07800000-0000-0000-0000-0000000000a3';
select is((select task_owner(t) from tasks t where t.id = '07800000-0000-0000-0000-000000000203'), '07800000-0000-0000-0000-0000000000a3'::uuid,
          'Q1: a head «не на месте до» an hour from now is at work: still his');
update profiles set away_until = null where id = '07800000-0000-0000-0000-0000000000a3';
update profiles set availability = 'active' where id in ('07800000-0000-0000-0000-0000000000a2', '07800000-0000-0000-0000-0000000000a4');

-- the morning brief: «ждут решения» go to the one who stands in
update profiles set availability = 'vacation' where id = '07800000-0000-0000-0000-0000000000a3';
select lives_ok($$ select employee_morning_briefs_due((((now() at time zone 'Asia/Aqtobe')::date + time '08:30') at time zone 'Asia/Aqtobe')) $$,
                'Q1: the brief tick at 08:30');
select is((select string_agg(right(d.user_id::text, 2) || ':' || (d.meta->>'body'), ' | ' order by d.user_id) from notification_deliveries d
            where d.event_kind = 'morning_brief'
              and d.user_id in ('07800000-0000-0000-0000-0000000000a2', '07800000-0000-0000-0000-0000000000a3', '07800000-0000-0000-0000-0000000000a4')),
          'a2:Отдел: 4 ждут решения | a4:Отдел: 1 ждёт решения',
          'Q1: M1 hears the four of D2 that wait while M2 is away; M2 away gets no brief; M3 his own');
update profiles set availability = 'active' where id = '07800000-0000-0000-0000-0000000000a3';

-- ===========================================================================
-- Q3. The secretary is in no department
-- ===========================================================================
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ update profiles set department_id = '07800000-0000-0000-0000-0000000000d1' where id = '07800000-0000-0000-0000-0000000000a9' $$,
                'Q3: the director puts the secretary into D1');
select lives_ok($$ update profiles set role = 'secretary' where id = '07800000-0000-0000-0000-0000000000ac' $$,
                'Q3: and makes E7 of D1 a secretary');
select throws_ok($$ select save_department('07800000-0000-0000-0000-0000000000d3', 'Склад pgtap-078', '07800000-0000-0000-0000-0000000000a9', null) $$,
                 'P0001', 'head_role', 'Q3: a secretary heads no department');
reset role;
select is((select string_agg(right(id::text, 2) || ':' || coalesce(department_id::text, '-'), ' ' order by id) from profiles
            where id in ('07800000-0000-0000-0000-0000000000a9', '07800000-0000-0000-0000-0000000000ac')),
          'a9:- ac:-', 'Q3: both secretaries are in no department');
set local request.jwt.claims = '{}';
insert into profiles (id, company_id, full_name, role, is_active, availability, department_id)
values ('07800000-0000-0000-0000-0000000000ad', '07800000-0000-0000-0000-000000000a00', 'Секретарь 2 pgtap-078', 'secretary', true, 'active',
        '07800000-0000-0000-0000-0000000000d1');
select is((select department_id from profiles where id = '07800000-0000-0000-0000-0000000000ad'), null::uuid,
          'Q3: a secretary written into a department by the service is in none either');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is((select count(*)::int from subordinates('07800000-0000-0000-0000-0000000000a2') s
            where s in ('07800000-0000-0000-0000-0000000000a9', '07800000-0000-0000-0000-0000000000ac', '07800000-0000-0000-0000-0000000000ad')),
          0, 'Q3: no secretary is a head''s person');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a9","role":"authenticated"}';
select lives_ok($$ update profiles set position = 'Кассир pgtap-078' where id = '07800000-0000-0000-0000-0000000000a5' $$,
                'Q3: the secretary still keeps the roster');
select lives_ok($$ update profiles set department_id = '07800000-0000-0000-0000-0000000000d1' where id = '07800000-0000-0000-0000-0000000000a6' $$,
                'Q3: …and moves people between departments');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ update profiles set department_id = '07800000-0000-0000-0000-0000000000d2' where id = '07800000-0000-0000-0000-0000000000a6' $$,
                'Q3: (E2 back to D2)');
reset role;

-- ===========================================================================
-- Q8. A new head answers for what the former head passed down
-- ===========================================================================
set local request.jwt.claims = '{}';
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline) values
  ('07800000-0000-0000-0000-000000000301', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a1', '07800000-0000-0000-0000-0000000000a2', 'P1 pgtap-078', 'sent', now() + interval '5 day'),
  ('07800000-0000-0000-0000-000000000303', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a1', '07800000-0000-0000-0000-0000000000a2', 'P3 pgtap-078', 'sent', now() + interval '5 day'),
  ('07800000-0000-0000-0000-000000000304', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a1', '07800000-0000-0000-0000-0000000000a2', 'P4 pgtap-078', 'accepted', null),
  ('07800000-0000-0000-0000-000000000305', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a1', '07800000-0000-0000-0000-0000000000a2', 'P5 pgtap-078', 'sent', null),
  ('07800000-0000-0000-0000-000000000306', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a1', '07800000-0000-0000-0000-0000000000a3', 'P6 pgtap-078', 'sent', null),
  ('07800000-0000-0000-0000-000000000307', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a1', '07800000-0000-0000-0000-0000000000a4', 'P7 pgtap-078', 'sent', null),
  ('07800000-0000-0000-0000-000000000308', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a1', '07800000-0000-0000-0000-0000000000a2', 'P8 pgtap-078', 'sent', now() + interval '5 day'),
  ('07800000-0000-0000-0000-000000000309', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a1', '07800000-0000-0000-0000-0000000000a2', 'P9 pgtap-078', 'sent', null),
  ('07800000-0000-0000-0000-000000000311', '07800000-0000-0000-0000-000000000a00', '07800000-0000-0000-0000-0000000000a1', '07800000-0000-0000-0000-0000000000a2', 'P11 pgtap-078', 'sent', null);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ insert into r078 select 'd301', delegate_task('07800000-0000-0000-0000-000000000301', '07800000-0000-0000-0000-0000000000a5');
                   insert into r078 select 'd303', delegate_task('07800000-0000-0000-0000-000000000303', '07800000-0000-0000-0000-0000000000a8');
                   insert into r078 select 'd305', delegate_task('07800000-0000-0000-0000-000000000305', '07800000-0000-0000-0000-0000000000a6') $$,
                'Q8: M1 delegates P1 to E1, P3 to E4, P5 to E2 of his group');
select lives_ok($$ insert into r078 select 'd308', delegate_task('07800000-0000-0000-0000-000000000308', '07800000-0000-0000-0000-0000000000a5');
                   insert into r078 select 'd309', delegate_task('07800000-0000-0000-0000-000000000309', '07800000-0000-0000-0000-0000000000a5');
                   insert into r078 select 'd311', delegate_task('07800000-0000-0000-0000-000000000311', '07800000-0000-0000-0000-0000000000aa') $$,
                'Q8: and P8, P9 to E1, P11 straight to E5 of the group below');
select lives_ok($$ select transition_task('07800000-0000-0000-0000-000000000308', 'pending_review', '{"report": {"text": "Сделал сам P8"}}'::jsonb);
                   select transition_task('07800000-0000-0000-0000-000000000309', 'pending_review') $$,
                'Q8: M1 hands P8 and P9 in himself, their subtasks still open');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('07800000-0000-0000-0000-000000000309', 'rework', '{"comment": "Доделать P9"}'::jsonb) $$,
                'Q8: the director returns P9 to him');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok($$ insert into r078 select 'd306', delegate_task('07800000-0000-0000-0000-000000000306', '07800000-0000-0000-0000-0000000000aa') $$,
                'Q8: M2, the group''s head, delegates his P6 to E5');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok($$ insert into r078 select 'd307', delegate_task('07800000-0000-0000-0000-000000000307', '07800000-0000-0000-0000-0000000000a7') $$,
                'Q8: M3 delegates his P7 to E3');

-- refusals first: nobody else changes heads, and nobody moves a task in place by hand
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok($$ select save_department('07800000-0000-0000-0000-0000000000d1', 'Продажи pgtap-078', '07800000-0000-0000-0000-0000000000a8', null) $$,
                 'P0001', 'forbidden', 'Q8: an employee changes no head');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_ok($$ select save_department('07800000-0000-0000-0000-0000000000d2', 'Опт pgtap-078', '07800000-0000-0000-0000-0000000000aa',
                                           '07800000-0000-0000-0000-0000000000d1') $$,
                 'P0001', 'forbidden', 'Q8: nor the head of another branch');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$ select save_department('07800000-0000-0000-0000-0000000000d1', 'Продажи pgtap-078', '07800000-0000-0000-0000-0000000000b3', null) $$,
                 'P0001', 'department_not_found', 'Q8: nor another company''s director');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ update tasks set assignee_id = '07800000-0000-0000-0000-0000000000a8' where id = '07800000-0000-0000-0000-000000000301' $$,
                 'P0001', 'forbidden_field_update', 'Q8: the director moves no task in work in place by hand');
select throws_ok($$ insert into task_pass_marks (task_id, new_task_id, user_id, assignee_id, kind)
                    values ('07800000-0000-0000-0000-000000000301', gen_random_uuid(), '07800000-0000-0000-0000-0000000000a1',
                            '07800000-0000-0000-0000-0000000000a8', 'takeover') $$,
                 '42501', null, 'Q8: a client writes no mark');
-- a mark of another person, or of another transaction, or for more than the holder, opens nothing
reset role;
insert into task_pass_marks (task_id, new_task_id, user_id, assignee_id, kind)
values ('07800000-0000-0000-0000-000000000304', '07800000-0000-0000-0000-00000000f304',
        '07800000-0000-0000-0000-0000000000a2', '07800000-0000-0000-0000-0000000000a8', 'takeover');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ update tasks set assignee_id = '07800000-0000-0000-0000-0000000000a8' where id = '07800000-0000-0000-0000-000000000304' $$,
                 'P0001', 'forbidden_field_update', 'Q8: a mark of another person opens nothing');
reset role;
update task_pass_marks set user_id = '07800000-0000-0000-0000-0000000000a1', txid = 1 where task_id = '07800000-0000-0000-0000-000000000304';
set local role authenticated;
select throws_ok($$ update tasks set assignee_id = '07800000-0000-0000-0000-0000000000a8' where id = '07800000-0000-0000-0000-000000000304' $$,
                 'P0001', 'forbidden_field_update', 'Q8: nor one of another transaction');
reset role;
update task_pass_marks set txid = txid_current() where task_id = '07800000-0000-0000-0000-000000000304';
set local role authenticated;
select throws_ok($$ update tasks set assignee_id = '07800000-0000-0000-0000-0000000000a8', title = 'Чужие слова' where id = '07800000-0000-0000-0000-000000000304' $$,
                 'P0001', 'forbidden_field_update', 'Q8: a mark moves the holder only, nothing else of the task');
reset role;
delete from task_pass_marks where task_id = '07800000-0000-0000-0000-000000000304';
select is((select assignee_id from tasks where id = '07800000-0000-0000-0000-000000000304'), '07800000-0000-0000-0000-0000000000a2'::uuid,
          'Q8: the task is untouched');

-- the director names E4 the head of D1 instead of M1
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r078 select 'h1', save_department('07800000-0000-0000-0000-0000000000d1', 'Продажи pgtap-078',
                                                                  '07800000-0000-0000-0000-0000000000a8', null, '07800000-0000-0000-0000-0000000c0001') $$,
                'Q8: the director names E4 the head of D1');
reset role;
select is((select (r->>'moved')::int from r078 where k = 'h1'), 4, 'Q8: the answer says four tasks went over');
select is((select string_agg(right(t.id::text, 3) || ':' || right(t.assignee_id::text, 2) || ':' || t.status::text, ' ' order by t.id) from tasks t
            where t.id in ('07800000-0000-0000-0000-000000000301', '07800000-0000-0000-0000-000000000303', '07800000-0000-0000-0000-000000000304',
                           '07800000-0000-0000-0000-000000000305', '07800000-0000-0000-0000-000000000306', '07800000-0000-0000-0000-000000000308',
                           '07800000-0000-0000-0000-000000000309', '07800000-0000-0000-0000-000000000311')),
          '301:a8:accepted 303:a8:accepted 304:a2:accepted 305:a8:accepted 306:a3:accepted 308:a2:pending_review 309:a2:rework 311:a8:accepted',
          'Q8: P1, P3, P5, P11 — work still going — are E4''s now, in work; P4 M1 did himself, P8 he handed in and P9 back for rework stay his; P6 of the group''s head stays his');
select is((select t.deadline = now() + interval '5 day' from tasks t where t.id = '07800000-0000-0000-0000-000000000301'), true,
          'Q8: the deadline is as it was');
select is((select string_agg(right(c.delegated_from::text, 3) || ':' || right(c.assignee_id::text, 2) || ':' || c.status::text, ' ' order by c.delegated_from)
             from tasks c where c.delegated_from in ('07800000-0000-0000-0000-000000000301', '07800000-0000-0000-0000-000000000303',
                                                     '07800000-0000-0000-0000-000000000305')),
          '301:a5:sent 303:a8:revoked 305:a6:sent',
          'Q8: the subtasks stay with their tasks; the one whose person is the new head himself is recalled');
select is((select string_agg(m.content, ' | ' order by m.task_id) from task_messages m
            where m.task_id in ('07800000-0000-0000-0000-000000000301', '07800000-0000-0000-0000-000000000303', '07800000-0000-0000-0000-000000000305')
              and m.meta->>'holder_changed' = 'true'),
          'Теперь отвечает Данияр pgtap-078 | Теперь отвечает Данияр pgtap-078 | Теперь отвечает Данияр pgtap-078',
          'Q8: each task says who answers for it now');
select is((select string_agg(right(d.task_id::text, 3) || ':' || (d.meta->>'title'), ' ' order by d.task_id) from notification_deliveries d
            where d.user_id = '07800000-0000-0000-0000-0000000000a8'
              and d.task_id in ('07800000-0000-0000-0000-000000000301', '07800000-0000-0000-0000-000000000303', '07800000-0000-0000-0000-000000000305',
                                (select (r->>'child_task_id')::uuid from r078 where k = 'd303'))),
          '301:Теперь отвечаете вы 303:Теперь отвечаете вы 305:Теперь отвечаете вы',
          'Q8: one push a task to the new head, none of his own subtask taken back');
select is((select count(*)::int from notification_deliveries d
            where d.user_id = '07800000-0000-0000-0000-0000000000a1' and d.created_at = now()
              and d.task_id in ('07800000-0000-0000-0000-000000000301', '07800000-0000-0000-0000-000000000303', '07800000-0000-0000-0000-000000000305')),
          0, 'Q8: nothing to the director');
select is((select string_agg(right(id::text, 2) || ':' || role::text, ' ' order by id) from profiles
            where id in ('07800000-0000-0000-0000-0000000000a2', '07800000-0000-0000-0000-0000000000a8')),
          'a2:employee a8:manager', 'Q8: E4 heads D1, M1 is an employee again');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select ok((select can_run_task(c) from tasks c where c.delegated_from = '07800000-0000-0000-0000-000000000301' and c.status = 'sent'),
          'Q8: the new head runs the subtask of the task he took over');

-- the same call again, and the same head again: nothing more goes
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select (x.r->>'duplicate')::boolean and (x.r->>'moved')::int = 4
             from (select save_department('07800000-0000-0000-0000-0000000000d1', 'Продажи pgtap-078', '07800000-0000-0000-0000-0000000000a8', null,
                                          '07800000-0000-0000-0000-0000000c0001') as r) x),
          true, 'Q8: the same key again answers what was stored');
select is((select (save_department('07800000-0000-0000-0000-0000000000d1', 'Продажи pgtap-078', '07800000-0000-0000-0000-0000000000a8', null,
                                   gen_random_uuid())->>'moved')::int),
          0, 'Q8: saving the same head again moves nothing');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a9","role":"authenticated"}';
select throws_ok($$ select save_department('07800000-0000-0000-0000-0000000000d1', 'Продажи pgtap-078', '07800000-0000-0000-0000-0000000000a5', null,
                                           '07800000-0000-0000-0000-0000000c0001') $$,
                 'P0001', 'forbidden', 'Q8: another person''s key is refused');
reset role;
select is((select assignee_id from tasks where id = '07800000-0000-0000-0000-000000000304'), '07800000-0000-0000-0000-0000000000a2'::uuid,
          'Q8: M1''s own work is still his');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select transition_task('07800000-0000-0000-0000-000000000308', 'done') $$, 'Q8: the director accepts P8');
reset role;
select is((select count(*)::int || ' / ' || bool_and(pt.user_id = '07800000-0000-0000-0000-0000000000a2')::text from point_transactions pt
            where pt.task_id = '07800000-0000-0000-0000-000000000308' and pt.source = 'auto_rule'),
          '1 / true', 'Q8: what M1 handed in himself is paid to M1, not to the new head');

-- the work goes up to the new head as it went to the old one
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r078 where k = 'd301'), 'accepted');
                   select transition_task((select (r->>'child_task_id')::uuid from r078 where k = 'd301'), 'pending_review',
                                          '{"report": {"text": "Готово P1"}}'::jsonb) $$,
                'Q8: E1 hands the work of P1 in');
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok($$ select transition_task((select (r->>'child_task_id')::uuid from r078 where k = 'd301'), 'done') $$,
                'Q8: the new head accepts it');
reset role;
select is((select status::text || ' / ' || right(assignee_id::text, 2) from tasks where id = '07800000-0000-0000-0000-000000000301'),
          'pending_review / a8', 'Q8: P1 goes up to the director from its new holder');

-- a head named by his own head for a group of his tree: the group's former head's work goes to him
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok($$ insert into r078 select 'h2', save_department('07800000-0000-0000-0000-0000000000d2', 'Опт pgtap-078',
                                                                  '07800000-0000-0000-0000-0000000000a6', '07800000-0000-0000-0000-0000000000d1') $$,
                'Q8: E4, now the head of D1, names E2 the head of his group D2');
reset role;
select is((select (r->>'moved')::int from r078 where k = 'h2')::text || ' / '
          || (select right(assignee_id::text, 2) from tasks where id = '07800000-0000-0000-0000-000000000306')
          || ' / ' || (select c.status::text || ':' || right(c.assignee_id::text, 2) from tasks c
                        where c.delegated_from = '07800000-0000-0000-0000-000000000306'),
          '1 / a6 / sent:aa', 'Q8: M2''s P6 is E2''s now, its subtask goes on with E5');
select is((select right(t.assignee_id::text, 2) || ' / ' || right(c.department_id::text, 2) || ':' || right(c.assignee_id::text, 2) from tasks t
             join tasks c on c.delegated_from = t.id
            where t.id = '07800000-0000-0000-0000-000000000311' and c.status = 'sent'),
          'a8 / d1:aa', 'Q8: the head above''s task, done by a person of the group, is his department''s work — the group''s change leaves it');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok($$ insert into r078 select 'h2b', save_department('07800000-0000-0000-0000-0000000000d2', 'Опт pgtap-078',
                                                                   '07800000-0000-0000-0000-0000000000ae', '07800000-0000-0000-0000-0000000000d1') $$,
                'Q8: a second change in a row — E8 heads D2 after E2');
reset role;
select is((select (r->>'moved')::int from r078 where k = 'h2b')::text || ' / '
          || (select right(assignee_id::text, 2) || ':' || status::text from tasks where id = '07800000-0000-0000-0000-000000000306')
          || ' / ' || (select role::text from profiles where id = '07800000-0000-0000-0000-0000000000a6'),
          '1 / ae:accepted / employee', 'Q8: P6 goes on to E8; E2, no head now, keeps nothing of it');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok($$ insert into r078 select 'h2c', save_department('07800000-0000-0000-0000-0000000000d2', 'Опт pgtap-078', null,
                                                                   '07800000-0000-0000-0000-0000000000d1') $$,
                'Q8: D2 is left without a head');
select lives_ok($$ insert into r078 select 'h2d', save_department('07800000-0000-0000-0000-0000000000d2', 'Опт pgtap-078',
                                                                   '07800000-0000-0000-0000-0000000000a6', '07800000-0000-0000-0000-0000000000d1') $$,
                'Q8: and later gets one again — E2');
reset role;
select is((select (r->>'moved')::int from r078 where k = 'h2c')::text || ' / ' || (select (r->>'moved')::int from r078 where k = 'h2d')::text
          || ' / ' || (select right(assignee_id::text, 2) from tasks where id = '07800000-0000-0000-0000-000000000306')
          || ' / ' || (select right(assignee_id::text, 2) from tasks where id = '07800000-0000-0000-0000-000000000311'),
          '0 / 1 / a6 / a8', 'Q8: nothing moves to nobody; the head named to the headless group takes P6; the head above''s P11 stays his');

-- the head left the place first (switched off), the successor is named after: the same
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000a9","role":"authenticated"}';
select lives_ok($$ update profiles set is_active = false where id = '07800000-0000-0000-0000-0000000000a4' $$,
                'Q8: the secretary takes M3 out of the team');
select lives_ok($$ insert into r078 select 'h3', save_department('07800000-0000-0000-0000-0000000000d3', 'Склад pgtap-078',
                                                                  '07800000-0000-0000-0000-0000000000ab', null) $$,
                'Q8: and names E6 the head of D3');
reset role;
select is((select (r->>'moved')::int from r078 where k = 'h3')::text || ' / '
          || (select right(assignee_id::text, 2) || ':' || status::text from tasks where id = '07800000-0000-0000-0000-000000000307')
          || ' / ' || (select c.status::text || ':' || right(c.assignee_id::text, 2) from tasks c
                        where c.delegated_from = '07800000-0000-0000-0000-000000000307'),
          '1 / ab:accepted / sent:a7', 'Q8: the switched-off head''s P7 goes to his successor, in work, its subtask with E3');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07800000-0000-0000-0000-0000000000ab","role":"authenticated"}';
select throws_ok($$ select save_department('07800000-0000-0000-0000-0000000000d2', 'Опт pgtap-078', '07800000-0000-0000-0000-0000000000aa',
                                           '07800000-0000-0000-0000-0000000000d1') $$,
                 'P0001', 'forbidden', 'Q8: the new head of D3 changes nothing in another branch');
reset role;

select * from finish();
rollback;
