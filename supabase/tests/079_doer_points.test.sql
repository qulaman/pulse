-- Points for the one who did the work, lateness at the hand-in (20261202110000_doer_points.sql,
-- D-189, D-230). Run with the migrations of this wave as arguments, in order.
-- 1. The director's reaction to work handed up pays the person of the last accepted link and is his:
--    he reads it on his task, the push and the points name him; a plain task, a task the holder did
--    himself and a crossed hand-in stay the holder's; a reaction keeps its person when changed or
--    taken back; a retry is one; only the director reacts, only in his company.
-- 2. «После срока» is decided when the work is handed in: the deadline and the presence of that
--    moment; a change after it changes nothing; a task handed in before the rule keeps the old one;
--    the holder of work handed up answers for his deadline from the moment his task went up; nobody
--    writes the verdict by hand.
-- Own fixtures: company A — director DA; D1 (head M1: E1, E3) with D2 under it (head M2: E2); D3 (head
-- M3: E5); X without a department. Company B — director DB, EB. Dev data never leans in.
begin;
select plan(55);

set local request.jwt.claims = '{}';

insert into companies (id, name, settings) values
  ('07900000-0000-0000-0000-000000000a00', 'pgtap-079 A',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "points_enabled": true, "points_rules": {"late_on": true}}'::jsonb),
  ('07900000-0000-0000-0000-000000000b00', 'pgtap-079 B',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}, "points_enabled": true}'::jsonb);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-079-' || right(u.id::text, 2) || '@demo.local',
       now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[
    '07900000-0000-0000-0000-0000000000a1', '07900000-0000-0000-0000-0000000000a2', '07900000-0000-0000-0000-0000000000a3',
    '07900000-0000-0000-0000-0000000000a4', '07900000-0000-0000-0000-0000000000a5', '07900000-0000-0000-0000-0000000000a6',
    '07900000-0000-0000-0000-0000000000a7', '07900000-0000-0000-0000-0000000000a8', '07900000-0000-0000-0000-0000000000a9',
    '07900000-0000-0000-0000-0000000000b1', '07900000-0000-0000-0000-0000000000b2'
  ]::uuid[]) u(id);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at) values
  ('07900000-0000-0000-0000-0000000000a1', '07900000-0000-0000-0000-000000000a00', 'Директор pgtap-079', 'director', true, 'active', now() - interval '1 hour'),
  ('07900000-0000-0000-0000-0000000000a2', '07900000-0000-0000-0000-000000000a00', 'Марат pgtap-079', 'manager', true, 'active', now()),
  ('07900000-0000-0000-0000-0000000000a3', '07900000-0000-0000-0000-000000000a00', 'Ерлан pgtap-079', 'manager', true, 'active', now()),
  ('07900000-0000-0000-0000-0000000000a4', '07900000-0000-0000-0000-000000000a00', 'Сауле pgtap-079', 'manager', true, 'active', now()),
  ('07900000-0000-0000-0000-0000000000a5', '07900000-0000-0000-0000-000000000a00', 'Айгуль pgtap-079', 'employee', true, 'active', now()),
  ('07900000-0000-0000-0000-0000000000a6', '07900000-0000-0000-0000-000000000a00', 'Стас pgtap-079', 'employee', true, 'active', now()),
  ('07900000-0000-0000-0000-0000000000a7', '07900000-0000-0000-0000-000000000a00', 'Данияр pgtap-079', 'employee', true, 'active', now()),
  ('07900000-0000-0000-0000-0000000000a8', '07900000-0000-0000-0000-000000000a00', 'Жанна pgtap-079', 'employee', true, 'active', now()),
  ('07900000-0000-0000-0000-0000000000a9', '07900000-0000-0000-0000-000000000a00', 'Икс pgtap-079', 'employee', true, 'active', now()),
  ('07900000-0000-0000-0000-0000000000b1', '07900000-0000-0000-0000-000000000b00', 'Директор B pgtap-079', 'director', true, 'active', now() - interval '1 hour'),
  ('07900000-0000-0000-0000-0000000000b2', '07900000-0000-0000-0000-000000000b00', 'Сотрудник B pgtap-079', 'employee', true, 'active', now());

insert into departments (id, company_id, name, head_id, parent_id) values
  ('07900000-0000-0000-0000-0000000000d1', '07900000-0000-0000-0000-000000000a00', 'Продажи pgtap-079', '07900000-0000-0000-0000-0000000000a2', null),
  ('07900000-0000-0000-0000-0000000000d2', '07900000-0000-0000-0000-000000000a00', 'Опт pgtap-079', '07900000-0000-0000-0000-0000000000a3', '07900000-0000-0000-0000-0000000000d1'),
  ('07900000-0000-0000-0000-0000000000d3', '07900000-0000-0000-0000-000000000a00', 'Склад pgtap-079', '07900000-0000-0000-0000-0000000000a4', null);

update profiles p set department_id = x.dep
  from (values ('07900000-0000-0000-0000-0000000000a2'::uuid, '07900000-0000-0000-0000-0000000000d1'::uuid),
               ('07900000-0000-0000-0000-0000000000a5'::uuid, '07900000-0000-0000-0000-0000000000d1'::uuid),
               ('07900000-0000-0000-0000-0000000000a7'::uuid, '07900000-0000-0000-0000-0000000000d1'::uuid),
               ('07900000-0000-0000-0000-0000000000a3'::uuid, '07900000-0000-0000-0000-0000000000d2'::uuid),
               ('07900000-0000-0000-0000-0000000000a6'::uuid, '07900000-0000-0000-0000-0000000000d2'::uuid),
               ('07900000-0000-0000-0000-0000000000a4'::uuid, '07900000-0000-0000-0000-0000000000d3'::uuid),
               ('07900000-0000-0000-0000-0000000000a8'::uuid, '07900000-0000-0000-0000-0000000000d3'::uuid)) x(id, dep)
 where p.id = x.id;

create temp table r079 (k text primary key, r jsonb);
grant all on r079 to public;

-- DA = a1, M1 = a2, M2 = a3, M3 = a4, E1 = a5, E2 = a6, E3 = a7, E5 = a8, X = a9; DB = b1, EB = b2

-- ---------------------------------------------------------------------------
-- 1. The reaction is the doer's
-- ---------------------------------------------------------------------------
-- t1: a plain task accepted; p1: passed down to E1; p2: M1 → M2 → E2; p3: crossed; p4: done by the
-- holder himself; p5: an echo with a reaction given before the rule
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  ('07900000-0000-0000-0000-000000000101', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a1', '07900000-0000-0000-0000-0000000000a9', 'Своя pgtap-079', 'done'),
  ('07900000-0000-0000-0000-000000000102', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a1', '07900000-0000-0000-0000-0000000000a2', 'Через Айгуль pgtap-079', 'sent'),
  ('07900000-0000-0000-0000-000000000103', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a1', '07900000-0000-0000-0000-0000000000a2', 'Цепочка pgtap-079', 'sent'),
  ('07900000-0000-0000-0000-000000000104', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a1', '07900000-0000-0000-0000-0000000000a2', 'Разминулись pgtap-079', 'sent'),
  ('07900000-0000-0000-0000-000000000105', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a1', '07900000-0000-0000-0000-0000000000a2', 'Сам pgtap-079', 'sent'),
  ('07900000-0000-0000-0000-000000000106', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a1', '07900000-0000-0000-0000-0000000000a2', 'Прежняя реакция pgtap-079', 'sent');

set local role authenticated;
do $do$
declare
  v_s uuid;
  v_m uuid;
begin
  -- p1, p5: M1 → E1, E1 hands in, M1 accepts (the task goes up), the director accepts
  for v_s in select unnest(array['07900000-0000-0000-0000-000000000102', '07900000-0000-0000-0000-000000000106']::uuid[]) loop
    perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
    v_m := (delegate_task(v_s, '07900000-0000-0000-0000-0000000000a5') ->> 'child_task_id')::uuid;
    insert into r079 values ('sub' || right(v_s::text, 3), jsonb_build_object('id', v_m));
    perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a5","role":"authenticated"}', true);
    perform transition_task(v_m, 'accepted');
    perform transition_task(v_m, 'pending_review');
    perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
    perform transition_task(v_m, 'done');
    perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
    perform transition_task(v_s, 'done');
  end loop;

  -- p2: M1 → M2 → E2, up the chain, accepted
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
  v_m := (delegate_task('07900000-0000-0000-0000-000000000103', '07900000-0000-0000-0000-0000000000a3') ->> 'child_task_id')::uuid;
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
  v_s := (delegate_task(v_m, '07900000-0000-0000-0000-0000000000a6') ->> 'child_task_id')::uuid;
  insert into r079 values ('mid103', jsonb_build_object('id', v_m)), ('sub103', jsonb_build_object('id', v_s));
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a6","role":"authenticated"}', true);
  perform transition_task(v_s, 'accepted');
  perform transition_task(v_s, 'pending_review');
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
  perform transition_task(v_s, 'done');
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
  perform transition_task(v_m, 'done');
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  perform transition_task('07900000-0000-0000-0000-000000000103', 'done');

  -- p3: crossed — M1 hands in first, E3 after him, the director accepts M1's
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
  v_s := (delegate_task('07900000-0000-0000-0000-000000000104', '07900000-0000-0000-0000-0000000000a7') ->> 'child_task_id')::uuid;
  insert into r079 values ('sub104', jsonb_build_object('id', v_s));
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a7","role":"authenticated"}', true);
  perform transition_task(v_s, 'accepted');
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
  perform transition_task('07900000-0000-0000-0000-000000000104', 'pending_review');
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a7","role":"authenticated"}', true);
  perform transition_task(v_s, 'pending_review');
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  perform transition_task('07900000-0000-0000-0000-000000000104', 'done');

  -- p4: M1 passes it down, recalls it and does it himself
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
  v_s := (delegate_task('07900000-0000-0000-0000-000000000105', '07900000-0000-0000-0000-0000000000a7') ->> 'child_task_id')::uuid;
  perform revoke_task(v_s);
  perform transition_task('07900000-0000-0000-0000-000000000105', 'pending_review');
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
  perform transition_task('07900000-0000-0000-0000-000000000105', 'done');
end
$do$;
reset role;
set local request.jwt.claims = '{}';
select is((select string_agg(right(id::text, 3) || ':' || status::text, ',' order by id) from tasks
            where id::text like '07900000-0000-0000-0000-0000000001%'),
          '101:done,102:done,103:done,104:done,105:done,106:done', 'setup: every order accepted');

-- p5 got its reaction before the rule: on the task, its points to the holder
insert into task_reactions (task_id, author_id, company_id, code)
values ('07900000-0000-0000-0000-000000000106', '07900000-0000-0000-0000-0000000000a1', '07900000-0000-0000-0000-000000000a00', 'like');
insert into point_transactions (company_id, user_id, amount, reason, source, task_id, actor_id)
values ('07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a2', 1, 'реакция 👍', 'reaction',
        '07900000-0000-0000-0000-000000000106', '07900000-0000-0000-0000-0000000000a1');

set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r079 select 'x101', react_to_task('07900000-0000-0000-0000-000000000101', 'fire', '07900000-0000-0000-0000-00000000c101') $$,
                'the director reacts 🔥 on a plain task');
select lives_ok($$ insert into r079 select 'x102', react_to_task('07900000-0000-0000-0000-000000000102', 'heart', '07900000-0000-0000-0000-00000000c102') $$,
                '❤️ on the order Марат passed down to Айгуль');
select lives_ok($$ insert into r079 select 'x103', react_to_task('07900000-0000-0000-0000-000000000103', 'fire') $$,
                '🔥 on the order passed down two links');
select lives_ok($$ insert into r079 select 'x104', react_to_task('07900000-0000-0000-0000-000000000104', 'fire') $$,
                '🔥 on the crossed order');
select lives_ok($$ insert into r079 select 'x105', react_to_task('07900000-0000-0000-0000-000000000105', 'fire') $$,
                '🔥 on the order the holder did himself');
select lives_ok($$ insert into r079 select 'x106', react_to_task('07900000-0000-0000-0000-000000000106', 'fire') $$,
                '🔥 instead of the 👍 given before the rule');
reset role;
set local request.jwt.claims = '{}';

select is((select string_agg(right(r.task_id::text, 3) || ':' || coalesce(right(r.doer_task_id::text, 12), '-'), ',' order by r.task_id)
             from task_reactions r where r.company_id = '07900000-0000-0000-0000-000000000a00'),
          '101:-,102:' || right((select r->>'id' from r079 where k = 'sub102'), 12) || ',103:' || right((select r->>'id' from r079 where k = 'sub103'), 12)
            || ',104:-,105:-,106:-',
          'one reaction a task, on the task the director tapped; doer_task_id — the last accepted link''s task, none for the holder''s own work and for the reaction given before');
select is((select string_agg(p.full_name || ':' || t.amount || ':' || coalesce(right(t.task_id::text, 3), '-'), ',' order by p.full_name, t.amount, t.task_id)
             from point_transactions t join profiles p on p.id = t.user_id
            where t.company_id = '07900000-0000-0000-0000-000000000a00' and t.source = 'reaction'),
          'Айгуль pgtap-079:100:' || right((select r->>'id' from r079 where k = 'sub102'), 3)
            || ',Икс pgtap-079:10:101'
            || ',Марат pgtap-079:1:106,Марат pgtap-079:9:106,Марат pgtap-079:10:104,Марат pgtap-079:10:105'
            || ',Стас pgtap-079:10:' || right((select r->>'id' from r079 where k = 'sub103'), 3),
          'the points: Айгуль and Стас for the work they did (on their tasks); the holder for his own and the crossed work; the reaction given before keeps its holder');
select is((select string_agg(p.full_name || ' ' || (d.meta->>'title') || ' ' || (d.meta->>'url'), ' | ' order by p.full_name)
             from notification_deliveries d join profiles p on p.id = d.user_id
            where d.event_kind = 'reaction' and d.task_id in (select (r->>'id')::uuid from r079 where k in ('sub102', 'sub103'))),
          'Айгуль pgtap-079 ❤️ · Директор /tasks/' || (select r->>'id' from r079 where k = 'sub102')
            || ' | Стас pgtap-079 🔥 · Директор /tasks/' || (select r->>'id' from r079 where k = 'sub103'),
          'the push goes to the one who did it and opens his task');
select is((select count(*)::int from notification_deliveries d
            where d.event_kind = 'reaction'
              and d.user_id in ('07900000-0000-0000-0000-0000000000a2', '07900000-0000-0000-0000-0000000000a3')
              and d.task_id in ('07900000-0000-0000-0000-000000000102', '07900000-0000-0000-0000-000000000103',
                                (select (r->>'id')::uuid from r079 where k = 'mid103'))),
          0, 'the heads who passed it down hear nothing of it');

-- who reads the reaction
set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select is((select string_agg(coalesce(right(r.doer_task_id::text, 12), '-') || ':' || r.code, ',')
             from task_reactions r where r.task_id = '07900000-0000-0000-0000-000000000102'),
          right((select r->>'id' from r079 where k = 'sub102'), 12) || ':heart',
          'Айгуль reads the reaction on her task (doer_task_id)');
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select is((select count(*)::int from task_reactions r where r.task_id = '07900000-0000-0000-0000-000000000103'), 1,
          'Стас, the last of three links, reads his');
select is((select count(*)::int from task_reactions r where r.task_id = '07900000-0000-0000-0000-000000000102'), 0,
          'nobody else''s');
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select is((select count(*)::int from task_reactions r
            where r.task_id in ('07900000-0000-0000-0000-000000000102', '07900000-0000-0000-0000-000000000103')), 0,
          'another person of the department reads none');
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select is((select count(*)::int from task_reactions r where r.company_id = '07900000-0000-0000-0000-000000000a00'), 0,
          'the head of another branch reads none');
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select count(*)::int from task_reactions r where r.company_id = '07900000-0000-0000-0000-000000000a00'), 0,
          'another company''s director reads none');

-- the wall names the doer: its rating and «награды» are read off the points by their person
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select ok((select bool_or(a->>'name' = 'Айгуль pgtap-079' and (a->>'points')::int >= 100)
                  and not bool_or(a->>'name' = 'Ерлан pgtap-079')
             from jsonb_array_elements(tv_rating(false, 'week') -> 'top') a)
          and not exists (select 1 from jsonb_array_elements(tv_rating(false, 'week') -> 'awards') a
                           where a->>'name' = 'Ерлан pgtap-079'),
          'the wall counts the ❤️ of her work to Айгуль; Ерлан, who passed it on, is in no line of it');

-- changed and taken back: the difference from the same person; a retry is one
select lives_ok($$ insert into r079 select 'x102b', react_to_task('07900000-0000-0000-0000-000000000102', 'like') $$, '❤️ → 👍');
select is((select (r->>'duplicate')::boolean from (select react_to_task('07900000-0000-0000-0000-000000000102', 'heart', '07900000-0000-0000-0000-00000000c102') as r) x),
          true, 'the first tap''s key again: a retry, nothing moves');
select lives_ok($$ insert into r079 select 'x102c', react_to_task('07900000-0000-0000-0000-000000000102', null) $$, 'the reaction taken back');
reset role;
set local request.jwt.claims = '{}';
select is((select string_agg(t.amount::text, ',' order by t.amount desc)
             from point_transactions t
            where t.source = 'reaction' and t.user_id = '07900000-0000-0000-0000-0000000000a5'),
          '100,-1,-99', 'Айгуль: +100, then −99 and −1 — every change from her, nothing from Марат');
select is((select coalesce(sum(t.amount), 0)::int from point_transactions t
            where t.source = 'reaction' and t.user_id = '07900000-0000-0000-0000-0000000000a2'
              and t.task_id = '07900000-0000-0000-0000-000000000102'), 0,
          'Марат was never paid for her work');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ insert into r079 select 'x102d', react_to_task('07900000-0000-0000-0000-000000000102', 'fire') $$, 'a new reaction after it was taken back');
reset role;
set local request.jwt.claims = '{}';
select is((select array[right(r.doer_task_id::text, 12), (select sum(t.amount)::text from point_transactions t
                                                           where t.source = 'reaction' and t.user_id = '07900000-0000-0000-0000-0000000000a5')]
             from task_reactions r where r.task_id = '07900000-0000-0000-0000-000000000102'),
          array[right((select r->>'id' from r079 where k = 'sub102'), 12), '10'],
          '…is hers again');

-- two reactions on one piece of work keep two accounts: one on the order, one on the subtask that
-- did it — here given before the rule (its row on the subtask, no reaction_task_id)
insert into task_reactions (task_id, author_id, company_id, code)
values ((select (r->>'id')::uuid from r079 where k = 'sub102'), '07900000-0000-0000-0000-0000000000a1', '07900000-0000-0000-0000-000000000a00', 'fire');
insert into point_transactions (company_id, user_id, amount, reason, source, task_id, actor_id)
values ('07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a5', 10, 'реакция 🔥', 'reaction',
        (select (r->>'id')::uuid from r079 where k = 'sub102'), '07900000-0000-0000-0000-0000000000a1');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select react_to_task((select (r->>'id')::uuid from r079 where k = 'sub102'), 'like');
                   select react_to_task('07900000-0000-0000-0000-000000000102', null) $$,
                'on the subtask 🔥 → 👍; on the order 🔥 taken back');
reset role;
set local request.jwt.claims = '{}';
select is((select array[(select sum(t.amount)::int from point_transactions t
                          where t.source = 'reaction' and t.user_id = '07900000-0000-0000-0000-0000000000a5'),
                        (select sum(t.amount)::int from point_transactions t
                          where t.source = 'reaction' and t.user_id = '07900000-0000-0000-0000-0000000000a5'
                            and coalesce(t.reaction_task_id, t.task_id) = '07900000-0000-0000-0000-000000000102'),
                        (select sum(t.amount)::int from point_transactions t
                          where t.source = 'reaction' and t.user_id = '07900000-0000-0000-0000-0000000000a5'
                            and coalesce(t.reaction_task_id, t.task_id) = (select (r->>'id')::uuid from r079 where k = 'sub102'))]),
          array[1, 0, 1],
          'Айгуль holds 1 — the 👍 that stands on her subtask; the order''s reaction taken back took only its own 10');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ select react_to_task('07900000-0000-0000-0000-000000000102', 'heart') $$, '❤️ on the order');
reset role;
set local request.jwt.claims = '{}';
select is((select array[(select sum(t.amount)::int from point_transactions t
                          where t.source = 'reaction' and t.user_id = '07900000-0000-0000-0000-0000000000a5'),
                        (select sum(reaction_points(c.settings, r.code))::int
                           from task_reactions r join companies c on c.id = r.company_id
                          where r.task_id in ('07900000-0000-0000-0000-000000000102', (select (r->>'id')::uuid from r079 where k = 'sub102')))]),
          array[101, 101],
          'her balance of reactions is the sum of the two that stand: 👍 1 + ❤️ 100');
select is((select array_agg(coalesce(right(r.doer_id::text, 2), '-') order by r.task_id = '07900000-0000-0000-0000-000000000102')
             from task_reactions r
            where r.task_id in ('07900000-0000-0000-0000-000000000102', (select (r->>'id')::uuid from r079 where k = 'sub102'))),
          array['a5', 'a5'],
          'both remember her as the one paid (the one given before the rule — by its points)');

-- the person is fixed when the reaction is first given: a new holder of the task gets nothing of it
update tasks set assignee_id = '07900000-0000-0000-0000-0000000000a7' where id = '07900000-0000-0000-0000-000000000101';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is((select r->>'doer_id' from (select react_to_task('07900000-0000-0000-0000-000000000101', 'heart') as r) x),
          '07900000-0000-0000-0000-0000000000a9', 'the plain task changed hands; its 🔥 → ❤️ still settles with X');
select lives_ok($$ select react_to_task('07900000-0000-0000-0000-000000000101', null) $$, 'and is taken back');
reset role;
set local request.jwt.claims = '{}';
select is((select array[coalesce((select sum(t.amount)::int from point_transactions t
                                   where t.source = 'reaction' and t.task_id = '07900000-0000-0000-0000-000000000101'
                                     and t.user_id = '07900000-0000-0000-0000-0000000000a9'), 0),
                        coalesce((select sum(t.amount)::int from point_transactions t
                                   where t.source = 'reaction' and t.user_id = '07900000-0000-0000-0000-0000000000a7'), 0)]),
          array[0, 0],
          'X: +10, +90, −100; the new holder: nothing');

-- only the director, only in his company
set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ select react_to_task('07900000-0000-0000-0000-000000000102', 'heart') $$, 'P0001', 'forbidden',
                 'a head does not react');
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok($$ select react_to_task((select (r->>'id')::uuid from r079 where k = 'sub102'), 'heart') $$, 'P0001', 'forbidden',
                 'nor an employee, not even on her own task');
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select throws_ok($$ select react_to_task('07900000-0000-0000-0000-000000000102', 'heart') $$, 'P0001', 'task_not_found',
                 'another company''s director reaches no task of A');
select throws_ok($$ insert into task_reactions (task_id, author_id, company_id, code, doer_task_id)
                    values ('07900000-0000-0000-0000-000000000101', '07900000-0000-0000-0000-0000000000b1',
                            '07900000-0000-0000-0000-000000000a00', 'heart', null) $$,
                 '42501', null, 'nobody writes a reaction straight');
reset role;
set local request.jwt.claims = '{}';
select ok(not has_function_privilege('authenticated', 'tasks_late_fine()', 'execute')
          and has_function_privilege('authenticated', 'react_to_task(uuid, text, uuid)', 'execute'),
          'the trigger is internal; react_to_task as before');

-- ---------------------------------------------------------------------------
-- 2. «После срока» at the hand-in
-- ---------------------------------------------------------------------------
-- f1: late, E1 present at the hand-in, away at the acceptance; f2: late, E3 away at the hand-in,
-- back at the acceptance; f3: in time at the hand-in, its deadline passed by the acceptance; f4: late
-- at the hand-in, the deadline moved on after it; f5, f6: handed in before the rule (no verdict)
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, deadline, accepted_at) values
  ('07900000-0000-0000-0000-000000000201', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a2', '07900000-0000-0000-0000-0000000000a5', '07900000-0000-0000-0000-0000000000d1',
   'Поздно pgtap-079', 'accepted', now() - interval '1 hour', now() - interval '3 hours'),
  ('07900000-0000-0000-0000-000000000202', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a2', '07900000-0000-0000-0000-0000000000a7', '07900000-0000-0000-0000-0000000000d1',
   'Поздно в отпуске pgtap-079', 'accepted', now() - interval '1 hour', now() - interval '3 hours'),
  ('07900000-0000-0000-0000-000000000203', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a2', '07900000-0000-0000-0000-0000000000a5', '07900000-0000-0000-0000-0000000000d1',
   'Вовремя pgtap-079', 'accepted', now() + interval '1 hour', now() - interval '3 hours'),
  ('07900000-0000-0000-0000-000000000204', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a2', '07900000-0000-0000-0000-0000000000a5', '07900000-0000-0000-0000-0000000000d1',
   'Продлили после pgtap-079', 'accepted', now() - interval '1 hour', now() - interval '3 hours');
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, deadline, accepted_at, completed_at) values
  ('07900000-0000-0000-0000-000000000205', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a2', '07900000-0000-0000-0000-0000000000a5', '07900000-0000-0000-0000-0000000000d1',
   'Сдана до правила pgtap-079', 'pending_review', now() - interval '2 hours', now() - interval '3 hours', now() - interval '1 hour'),
  ('07900000-0000-0000-0000-000000000206', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a2', '07900000-0000-0000-0000-0000000000a7', '07900000-0000-0000-0000-0000000000d1',
   'Сдана до правила в отпуске pgtap-079', 'pending_review', now() - interval '2 hours', now() - interval '3 hours', now() - interval '1 hour');
update profiles set availability = 'sick' where id = '07900000-0000-0000-0000-0000000000a7';

set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select lives_ok($$ select transition_task('07900000-0000-0000-0000-000000000201', 'pending_review');
                   select transition_task('07900000-0000-0000-0000-000000000203', 'pending_review');
                   select transition_task('07900000-0000-0000-0000-000000000204', 'pending_review') $$,
                'E1 hands in three: one after its deadline, one in time, one after its deadline');
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a7","role":"authenticated"}';
select lives_ok($$ select transition_task('07900000-0000-0000-0000-000000000202', 'pending_review') $$,
                'E3, on sick leave, hands in after the deadline');
reset role;
set local request.jwt.claims = '{}';
select is((select string_agg(right(id::text, 3) || ':' || coalesce(late_fine::text, '-'), ',' order by id) from tasks
            where id in ('07900000-0000-0000-0000-000000000201', '07900000-0000-0000-0000-000000000202',
                         '07900000-0000-0000-0000-000000000203', '07900000-0000-0000-0000-000000000204',
                         '07900000-0000-0000-0000-000000000205', '07900000-0000-0000-0000-000000000206')),
          '201:true,202:false,203:false,204:true,205:-,206:-',
          'the verdict of each hand-in is kept; the tasks handed in before the rule have none');

-- a verdict is nobody's to write
set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok($$ update tasks set late_fine = false where id = '07900000-0000-0000-0000-000000000201' $$,
                 'P0001', 'forbidden_field_update', 'the person does not write her own verdict');
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok($$ update tasks set late_fine = false where id = '07900000-0000-0000-0000-000000000201' $$,
                 'P0001', 'forbidden_field_update', 'nor the head who runs the task');
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok($$ update tasks set late_fine = null where id = '07900000-0000-0000-0000-000000000201' $$,
                 'P0001', 'forbidden_field_update', 'nor the director');
select lives_ok($$ insert into tasks (id, company_id, author_id, assignee_id, title, status, late_fine)
                   values ('07900000-0000-0000-0000-000000000207', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a1',
                           '07900000-0000-0000-0000-0000000000a9', 'С вердиктом pgtap-079', 'sent', true) $$,
                'a task given with a verdict…');
reset role;
set local request.jwt.claims = '{}';
select is((select late_fine from tasks where id = '07900000-0000-0000-0000-000000000207'), null::boolean,
          '…carries none');

-- the head turns the presence after the hand-ins; the deadlines move after them; then he accepts
set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ update profiles set availability = 'vacation' where id = '07900000-0000-0000-0000-0000000000a5';
                   update profiles set availability = 'active' where id = '07900000-0000-0000-0000-0000000000a7' $$,
                'M1 puts E1 on leave and brings E3 back to work — after they handed in');
reset role;
set local request.jwt.claims = '{}';
-- the acceptance comes after the deadline of the one handed in time; the late one's deadline is moved on
update tasks set deadline = now() - interval '1 minute' where id = '07900000-0000-0000-0000-000000000203';
update tasks set deadline = now() + interval '1 day' where id = '07900000-0000-0000-0000-000000000204';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok($$ select transition_task(x.id, 'done')
                     from unnest(array['07900000-0000-0000-0000-000000000201', '07900000-0000-0000-0000-000000000202',
                                       '07900000-0000-0000-0000-000000000203', '07900000-0000-0000-0000-000000000204',
                                       '07900000-0000-0000-0000-000000000205', '07900000-0000-0000-0000-000000000206']::uuid[]) x(id) $$,
                'M1 accepts all six');
reset role;
set local request.jwt.claims = '{}';
select is((select string_agg(right(x.id::text, 3) || ':' || coalesce((select string_agg(t.rule_code || t.amount, '+' order by t.rule_code)
                                                                          from point_transactions t
                                                                         where t.task_id = x.id and t.source = 'auto_rule'), '-'), ',' order by x.id)
             from unnest(array['07900000-0000-0000-0000-000000000201', '07900000-0000-0000-0000-000000000202',
                               '07900000-0000-0000-0000-000000000203', '07900000-0000-0000-0000-000000000204',
                               '07900000-0000-0000-0000-000000000205', '07900000-0000-0000-0000-000000000206']::uuid[]) x(id)),
          '201:late-5,202:-,203:-,204:late-5,205:-,206:late-5',
          'late at the hand-in and at work — fined though on leave now; away when handing in — not, though back now; in time at the hand-in — no fine after its deadline passed; a deadline moved after a late hand-in — still late; before the rule — the old reading: presence at the acceptance');

-- the holder of work handed up answers for his deadline (D-230): his task went up when he accepted
-- his person's work — his presence then
insert into tasks (id, company_id, author_id, assignee_id, title, status, deadline) values
  ('07900000-0000-0000-0000-000000000208', '07900000-0000-0000-0000-000000000a00', '07900000-0000-0000-0000-0000000000a1', '07900000-0000-0000-0000-0000000000a2',
   'Эхо поздно pgtap-079', 'sent', now() - interval '1 hour');
update profiles set availability = 'active' where id = '07900000-0000-0000-0000-0000000000a5';
set local role authenticated;
do $do$
declare
  v_s uuid;
begin
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
  v_s := (delegate_task('07900000-0000-0000-0000-000000000208', '07900000-0000-0000-0000-0000000000a5') ->> 'child_task_id')::uuid;
  insert into r079 values ('sub208', jsonb_build_object('id', v_s));
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a5","role":"authenticated"}', true);
  perform transition_task(v_s, 'accepted');
  perform transition_task(v_s, 'pending_review');
  perform set_config('request.jwt.claims', '{"sub":"07900000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
  perform transition_task(v_s, 'done');
end
$do$;
reset role;
set local request.jwt.claims = '{}';
select is((select array[(select late_fine::text from tasks where id = '07900000-0000-0000-0000-000000000208'),
                        (select status::text from tasks where id = '07900000-0000-0000-0000-000000000208')]),
          array['true', 'pending_review'],
          'the holder''s task went up late with his person''s work: its verdict is his, of that moment');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok($$ update profiles set availability = 'vacation' where id = '07900000-0000-0000-0000-0000000000a2';
                   select transition_task('07900000-0000-0000-0000-000000000208', 'done') $$,
                'the director marks M1 on leave, then accepts');
reset role;
set local request.jwt.claims = '{}';
select is((select string_agg(p.full_name || ':' || t.rule_code || t.amount, ',' order by p.full_name, t.rule_code)
             from point_transactions t join profiles p on p.id = t.user_id
            where t.source = 'auto_rule'
              and t.task_id in ('07900000-0000-0000-0000-000000000208', (select (r->>'id')::uuid from r079 where k = 'sub208'))),
          'Айгуль pgtap-079:late-5,Айгуль pgtap-079:quick_accept1,Марат pgtap-079:late-5',
          'the person is fined for her late hand-in, the holder for his — his leave after it changes nothing');

-- another company: nothing of A reaches it
set local role authenticated;
set local request.jwt.claims = '{"sub":"07900000-0000-0000-0000-0000000000b1","role":"authenticated"}';
select is((select count(*)::int from tasks where id = '07900000-0000-0000-0000-000000000201'), 0,
          'another company''s director does not see A''s verdicts');
select lives_ok($$ update tasks set late_fine = false where id = '07900000-0000-0000-0000-000000000201' $$,
                'his update of A''s task…');
reset role;
set local request.jwt.claims = '{}';
select is((select late_fine from tasks where id = '07900000-0000-0000-0000-000000000201'), true,
          '…reaches nothing (RLS)');

select * from finish();
rollback;
