-- A head's own rights (20261130100000_head_rights, D-226, D-229).
-- «Передать»: the holder of a task, a manager, gives it to any active person of the company's team
-- for good — the task closes with a pointer, its open subtask goes, the copy keeps the author, the
-- lane and the parent, so whoever ran the task runs the copy; a push to the new person only. The
-- guards still refuse every direct way to the same rows, a forged mark included. A head shapes the
-- groups below his own department and keeps the cards, phones and photos of his own people — and
-- nothing else: not the people themselves, roles, activity, names, entry, the company's settings.
-- The settings and notification prefs the ticks cast take no value the cast would fail on.
-- Own fixtures: company A — director DA; departments D1 (head M1) with D2 under it (head M2), D3
-- (head M3); manager MX without a department; employees E1, E4, E5 and gone EX in D1, E2 in D2,
-- E3 in D3, E0 without a department; secretary SC, shopkeeper SH, the wall TV. Company B — director
-- DB, manager MB (department DB1), employee EB.
begin;
select plan(208);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('07300000-0000-0000-0000-000000000a00', 'pgtap-073 Компания A',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}}'),
  ('07300000-0000-0000-0000-000000000b00', 'pgtap-073 Компания B',
   '{"delivery_window": {"from": "00:00", "to": "23:59"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, now(), now(),
       '', '', '', '', '', '', '', ''
  from (values ('07300000-0000-0000-0000-0000000000a1'::uuid, 'pgtap-073-da@demo.local'),
               ('07300000-0000-0000-0000-0000000000a2'::uuid, 'pgtap-073-m1@demo.local'),
               ('07300000-0000-0000-0000-0000000000a3'::uuid, 'pgtap-073-m2@demo.local'),
               ('07300000-0000-0000-0000-0000000000a4'::uuid, 'pgtap-073-m3@demo.local'),
               ('07300000-0000-0000-0000-0000000000a5'::uuid, 'pgtap-073-e0@demo.local'),
               ('07300000-0000-0000-0000-0000000000a6'::uuid, 'pgtap-073-e1@demo.local'),
               ('07300000-0000-0000-0000-0000000000a7'::uuid, 'pgtap-073-e2@demo.local'),
               ('07300000-0000-0000-0000-0000000000a8'::uuid, 'pgtap-073-e3@demo.local'),
               ('07300000-0000-0000-0000-0000000000a9'::uuid, 'pgtap-073-e4@demo.local'),
               ('07300000-0000-0000-0000-0000000000aa'::uuid, 'pgtap-073-ex@demo.local'),
               ('07300000-0000-0000-0000-0000000000ab'::uuid, 'pgtap-073-sc@demo.local'),
               ('07300000-0000-0000-0000-0000000000ac'::uuid, 'pgtap-073-sh@demo.local'),
               ('07300000-0000-0000-0000-0000000000ad'::uuid, 'pgtap-073-tv@demo.local'),
               ('07300000-0000-0000-0000-0000000000ae'::uuid, 'pgtap-073-e5@demo.local'),
               ('07300000-0000-0000-0000-0000000000af'::uuid, 'pgtap-073-mx@demo.local'),
               ('07300000-0000-0000-0000-0000000000b1'::uuid, 'pgtap-073-db@demo.local'),
               ('07300000-0000-0000-0000-0000000000b2'::uuid, 'pgtap-073-mb@demo.local'),
               ('07300000-0000-0000-0000-0000000000b3'::uuid, 'pgtap-073-eb@demo.local')) u(id, email);

insert into profiles (id, company_id, full_name, role, is_active, availability) values
  ('07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-000000000a00', 'pgtap-073 Директор A', 'director', true, 'active'),
  ('07300000-0000-0000-0000-0000000000a2', '07300000-0000-0000-0000-000000000a00', 'Марат pgtap-073', 'manager', true, 'active'),
  ('07300000-0000-0000-0000-0000000000a3', '07300000-0000-0000-0000-000000000a00', 'Ерлан pgtap-073', 'manager', true, 'active'),
  ('07300000-0000-0000-0000-0000000000a4', '07300000-0000-0000-0000-000000000a00', 'Сауле pgtap-073', 'manager', true, 'active'),
  ('07300000-0000-0000-0000-0000000000a5', '07300000-0000-0000-0000-000000000a00', 'Безотдела pgtap-073', 'employee', true, 'active'),
  ('07300000-0000-0000-0000-0000000000a6', '07300000-0000-0000-0000-000000000a00', 'Айгуль pgtap-073', 'employee', true, 'active'),
  ('07300000-0000-0000-0000-0000000000a7', '07300000-0000-0000-0000-000000000a00', 'Данияр pgtap-073', 'employee', true, 'active'),
  ('07300000-0000-0000-0000-0000000000a8', '07300000-0000-0000-0000-000000000a00', 'Жанна pgtap-073', 'employee', true, 'active'),
  ('07300000-0000-0000-0000-0000000000a9', '07300000-0000-0000-0000-000000000a00', 'Бекзат pgtap-073', 'employee', true, 'active'),
  ('07300000-0000-0000-0000-0000000000aa', '07300000-0000-0000-0000-000000000a00', 'Ушедший pgtap-073', 'employee', false, 'active'),
  ('07300000-0000-0000-0000-0000000000ab', '07300000-0000-0000-0000-000000000a00', 'Секретарь pgtap-073', 'secretary', true, 'active'),
  ('07300000-0000-0000-0000-0000000000ac', '07300000-0000-0000-0000-000000000a00', 'Кладовщик pgtap-073', 'shopkeeper', true, 'active'),
  ('07300000-0000-0000-0000-0000000000ad', '07300000-0000-0000-0000-000000000a00', 'Экран pgtap-073', 'tv', true, 'active'),
  ('07300000-0000-0000-0000-0000000000ae', '07300000-0000-0000-0000-000000000a00', 'Стас pgtap-073', 'employee', true, 'active'),
  ('07300000-0000-0000-0000-0000000000af', '07300000-0000-0000-0000-000000000a00', 'Безотдельный pgtap-073', 'manager', true, 'active'),
  ('07300000-0000-0000-0000-0000000000b1', '07300000-0000-0000-0000-000000000b00', 'pgtap-073 Директор B', 'director', true, 'active'),
  ('07300000-0000-0000-0000-0000000000b2', '07300000-0000-0000-0000-000000000b00', 'Руководитель B pgtap-073', 'manager', true, 'active'),
  ('07300000-0000-0000-0000-0000000000b3', '07300000-0000-0000-0000-000000000b00', 'Сотрудник B pgtap-073', 'employee', true, 'active');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('07300000-0000-0000-0000-0000000000d1', '07300000-0000-0000-0000-000000000a00', 'Продажи pgtap-073', '07300000-0000-0000-0000-0000000000a2', null),
  ('07300000-0000-0000-0000-0000000000d2', '07300000-0000-0000-0000-000000000a00', 'Опт pgtap-073', '07300000-0000-0000-0000-0000000000a3', '07300000-0000-0000-0000-0000000000d1'),
  ('07300000-0000-0000-0000-0000000000d3', '07300000-0000-0000-0000-000000000a00', 'Склад pgtap-073', '07300000-0000-0000-0000-0000000000a4', null),
  ('07300000-0000-0000-0000-0000000000db', '07300000-0000-0000-0000-000000000b00', 'Отдел B pgtap-073', '07300000-0000-0000-0000-0000000000b2', null);

update profiles p set department_id = x.dep
  from (values ('07300000-0000-0000-0000-0000000000a2'::uuid, '07300000-0000-0000-0000-0000000000d1'::uuid),
               ('07300000-0000-0000-0000-0000000000a6'::uuid, '07300000-0000-0000-0000-0000000000d1'::uuid),
               ('07300000-0000-0000-0000-0000000000a9'::uuid, '07300000-0000-0000-0000-0000000000d1'::uuid),
               ('07300000-0000-0000-0000-0000000000aa'::uuid, '07300000-0000-0000-0000-0000000000d1'::uuid),
               ('07300000-0000-0000-0000-0000000000ae'::uuid, '07300000-0000-0000-0000-0000000000d1'::uuid),
               ('07300000-0000-0000-0000-0000000000a3'::uuid, '07300000-0000-0000-0000-0000000000d2'::uuid),
               ('07300000-0000-0000-0000-0000000000a7'::uuid, '07300000-0000-0000-0000-0000000000d2'::uuid),
               ('07300000-0000-0000-0000-0000000000a4'::uuid, '07300000-0000-0000-0000-0000000000d3'::uuid),
               ('07300000-0000-0000-0000-0000000000a8'::uuid, '07300000-0000-0000-0000-0000000000d3'::uuid),
               ('07300000-0000-0000-0000-0000000000b2'::uuid, '07300000-0000-0000-0000-0000000000db'::uuid),
               ('07300000-0000-0000-0000-0000000000b3'::uuid, '07300000-0000-0000-0000-0000000000db'::uuid)) x(id, dep)
 where p.id = x.id;

-- the tasks, written as the service writes them (no caller: the lane as given)
-- DA = …a1, M1 = …a2, M2 = …a3, E1 = …a6, E5 = …ae
insert into tasks (id, company_id, author_id, assignee_id, department_id, delegated_from, title, body, priority,
                   status, deadline, accepted_at, completed_at, source_audio_path) values
  -- the director's task to M1, from «sent», with a voice
  ('07300000-0000-0000-0000-000000000101', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', null, null,
   'Отчёт pgtap-073', 'Подробно', 'high', 'sent', now() + interval '2 day', null, null, '07300000-0000-0000-0000-0000000000a1/voice-073.webm'),
  -- the director's task to M1, taken, passed down to E5
  ('07300000-0000-0000-0000-000000000102', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', null, null,
   'С подзадачей pgtap-073', null, 'normal', 'accepted', null, now() - interval '1 hour', null, null),
  ('07300000-0000-0000-0000-000000000103', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a2', '07300000-0000-0000-0000-0000000000ae', '07300000-0000-0000-0000-0000000000d1', '07300000-0000-0000-0000-000000000102',
   'С подзадачей pgtap-073', null, 'normal', 'sent', null, null, null, null),
  -- back for rework; handed in already
  ('07300000-0000-0000-0000-000000000104', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', null, null,
   'Доработка pgtap-073', null, 'normal', 'rework', null, now() - interval '2 hour', now() - interval '1 hour', null),
  ('07300000-0000-0000-0000-000000000105', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', null, null,
   'Сдана pgtap-073', null, 'normal', 'pending_review', null, now() - interval '2 hour', now() - interval '1 hour', null),
  -- the director's task to E1 (not M1's to pass); M1's department task to E1
  ('07300000-0000-0000-0000-000000000106', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a6', null, null,
   'Айгуль директора pgtap-073', null, 'normal', 'sent', null, null, null, null),
  ('07300000-0000-0000-0000-000000000107', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a2', '07300000-0000-0000-0000-0000000000a6', '07300000-0000-0000-0000-0000000000d1', null,
   'Айгуль отдела pgtap-073', null, 'normal', 'sent', null, null, null, null),
  -- D1's task to M2, the head of D2 under D1
  ('07300000-0000-0000-0000-000000000108', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a2', '07300000-0000-0000-0000-0000000000a3', '07300000-0000-0000-0000-0000000000d1', null,
   'Ерлану от отдела pgtap-073', null, 'normal', 'accepted', null, now() - interval '1 hour', null, null),
  -- refusals and the key; a subtask's pass; the window; the bypasses
  ('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', null, null,
   'Отказы pgtap-073', null, 'normal', 'sent', null, null, null, null),
  ('07300000-0000-0000-0000-000000000110', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', null, null,
   'Родитель pgtap-073', null, 'normal', 'accepted', null, now() - interval '1 hour', null, null),
  ('07300000-0000-0000-0000-000000000111', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a2', '07300000-0000-0000-0000-0000000000a3', '07300000-0000-0000-0000-0000000000d1', '07300000-0000-0000-0000-000000000110',
   'Родитель pgtap-073', null, 'normal', 'accepted', null, now() - interval '30 minute', null, null),
  ('07300000-0000-0000-0000-000000000112', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', null, null,
   'Ночью pgtap-073', null, 'normal', 'sent', null, null, null, null),
  ('07300000-0000-0000-0000-000000000113', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', null, null,
   'Обходы pgtap-073', null, 'normal', 'sent', null, null, null, null),
  ('07300000-0000-0000-0000-000000000116', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', null, null,
   'Делегировать pgtap-073', null, 'normal', 'sent', null, null, null, null),
  -- a manager without a department holds one; M1 holds a task of his own department
  ('07300000-0000-0000-0000-000000000117', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000af', null, null,
   'Безотдельному pgtap-073', null, 'normal', 'sent', null, null, null, null),
  ('07300000-0000-0000-0000-000000000118', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', '07300000-0000-0000-0000-0000000000d1', null,
   'Своего отдела pgtap-073', null, 'normal', 'accepted', now() + interval '5 day', now() - interval '1 hour', null, null),
  -- the points: a fresh order passed back and forth; an order sent four days ago, passed once
  ('07300000-0000-0000-0000-000000000119', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', null, null,
   'Пинг-понг pgtap-073', null, 'normal', 'sent', now() + interval '5 day', null, null, null),
  ('07300000-0000-0000-0000-000000000120', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-0000000000a2', null, null,
   'Давняя pgtap-073', null, 'normal', 'sent', now() + interval '1 day', null, null, null),
  ('07300000-0000-0000-0000-000000000115', '07300000-0000-0000-0000-000000000b00', '07300000-0000-0000-0000-0000000000b1', '07300000-0000-0000-0000-0000000000b2', null, null,
   'Компания B pgtap-073', null, 'normal', 'sent', null, null, null, null);

create temp table r073 (k text primary key, r jsonb);
grant all on r073 to public;
create temp table r073meta (meta jsonb, outcome text);
grant all on r073meta to public;

-- ---------------------------------------------------------------------------
-- 1. «Передать» from «sent»: to a person of a sibling department
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r073 select 't1', pass_task('07300000-0000-0000-0000-000000000101', '07300000-0000-0000-0000-0000000000a8', '  Срочно, пожалуйста  ') $$,
  'the head passes the director''s task to a person of another department'
);
reset role;
select is(
  (select array[r->>'old_task_id', r->>'assignee', coalesce(r->>'scheduled_send_at', '-'), r->>'duplicate']
     from r073 where k = 't1'),
  array['07300000-0000-0000-0000-000000000101', 'Жанна pgtap-073', '-', 'false'],
  'the answer: the old task, the person, sent now, not a repeat'
);
select is(
  (select array[t.status::text, t.passed_to::text, (t.closed_at is not null)::text]
     from tasks t where t.id = '07300000-0000-0000-0000-000000000101'),
  array['revoked', '07300000-0000-0000-0000-0000000000a8', 'true'],
  'the task closes with the pointer to the person'
);
select is(
  (select array[c.author_id::text, coalesce(c.department_id::text, '-'), c.assignee_id::text, c.parent_task_id::text,
                coalesce(c.delegated_from::text, '-'), c.status::text]
     from tasks c where c.id = (select (r->>'new_task_id')::uuid from r073 where k = 't1')),
  array['07300000-0000-0000-0000-0000000000a1', '-', '07300000-0000-0000-0000-0000000000a8',
        '07300000-0000-0000-0000-000000000101', '-', 'sent'],
  'the copy keeps the director as its author and his lane; its parent is the task passed on'
);
select ok(
  (select c.title = o.title and c.body = o.body and c.priority = o.priority and c.deadline = o.deadline
          and c.source_audio_path = o.source_audio_path
     from tasks c, tasks o
    where c.id = (select (r->>'new_task_id')::uuid from r073 where k = 't1')
      and o.id = '07300000-0000-0000-0000-000000000101'),
  'the words, details, urgency, deadline and voice go with it'
);
select is(
  (select array_agg(m.content order by m.seq) from task_messages m
    where m.task_id = '07300000-0000-0000-0000-000000000101' and m.type = 'system'),
  array['Передана: Жанна pgtap-073'],
  'the task passed on reads where it went'
);
select is(
  (select array_agg(m.type::text || ':' || m.content order by m.seq) from task_messages m
    where m.task_id = (select (r->>'new_task_id')::uuid from r073 where k = 't1')),
  array['system:Передана от Марат', 'text:Срочно, пожалуйста'],
  'the copy reads who passed it, and his word'
);
select is(
  (select array_agg(d.user_id::text || ':' || d.event_kind order by d.event_kind) from notification_deliveries d
    where d.task_id in ('07300000-0000-0000-0000-000000000101', (select (r->>'new_task_id')::uuid from r073 where k = 't1'))
      and d.status = 'queued'),
  array['07300000-0000-0000-0000-0000000000a8:task_sent'],
  'one push: to the new person; nothing to the holder, nothing to the director'
);
select is(
  (select array[d.meta->>'title', d.meta->>'body'] from notification_deliveries d
    where d.task_id = (select (r->>'new_task_id')::uuid from r073 where k = 't1') and d.event_kind = 'task_sent'),
  array['Новая задача · pgtap-073',
        'Отчёт pgtap-073 · срок ' || push_when((select t.deadline from tasks t where t.id = '07300000-0000-0000-0000-000000000101'))
        || ' · передал Марат · Срочно, пожалуйста'],
  'the push is the author''s task; its body says who passed it, and his word'
);
select is(
  (select count(*)::int from task_pass_marks),
  0,
  'no mark outlives the call'
);

-- the copy is run by whoever ran the task: the director accepts it, the head who passed it does not
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 't1'), 'accepted');
     select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 't1'), 'pending_review') $$,
  'the new person takes the copy and hands it in'
);
reset role;
select is(
  (select array_agg(d.user_id::text) from notification_deliveries d
    where d.task_id = (select (r->>'new_task_id')::uuid from r073 where k = 't1') and d.event_kind = 'pending_review'),
  array['07300000-0000-0000-0000-0000000000a1'],
  '«На приёмку» goes to the director, who ran the task passed on'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 't1'), 'done') $$,
  'P0001', 'invalid_transition',
  'the head who passed it does not accept the copy'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 't1'), 'done') $$,
  'the director does'
);
-- the person reads the voice through the copy: the copy is hers, it holds the recording, its
-- author is the recording's author (/api/voice/audio-url looks the same way)
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select is(
  (select count(*)::int from tasks t
    where t.source_audio_path = '07300000-0000-0000-0000-0000000000a1/voice-073.webm'
      and t.author_id = '07300000-0000-0000-0000-0000000000a1'),
  1,
  'the new person sees a task of hers holding the director''s recording'
);
reset role;

-- ---------------------------------------------------------------------------
-- 2. From «accepted» with an open subtask; from «rework»; to a person without a department, the
--    shopkeeper, the secretary
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r073 select 't2', pass_task('07300000-0000-0000-0000-000000000102', '07300000-0000-0000-0000-0000000000a5') $$,
  'from «accepted», with a subtask open, to a person of no department'
);
select lives_ok(
  $$ insert into r073 select 't3', pass_task('07300000-0000-0000-0000-000000000104', '07300000-0000-0000-0000-0000000000ac') $$,
  'from «rework», to the shopkeeper'
);
reset role;
select is(
  (select t.status::text from tasks t where t.id = '07300000-0000-0000-0000-000000000103'),
  'revoked',
  'the open subtask of the task passed on is recalled'
);
select is(
  (select array_agg(d.user_id::text || ':' || d.event_kind) from notification_deliveries d
    where d.task_id = '07300000-0000-0000-0000-000000000103' and d.event_kind = 'revoked'),
  array['07300000-0000-0000-0000-0000000000ae:revoked'],
  'its person hears it is recalled'
);
select is(
  (select array[c.author_id::text, coalesce(c.department_id::text, '-'), coalesce(c.delegated_from::text, '-'), c.status::text]
     from tasks c where c.id = (select (r->>'new_task_id')::uuid from r073 where k = 't2')),
  array['07300000-0000-0000-0000-0000000000a1', '-', '-', 'sent'],
  'the copy is the director''s, sent'
);
select is(
  (select array[t.status::text, c.assignee_id::text, c.status::text]
     from tasks t, tasks c
    where t.id = '07300000-0000-0000-0000-000000000104'
      and c.id = (select (r->>'new_task_id')::uuid from r073 where k = 't3')),
  array['revoked', '07300000-0000-0000-0000-0000000000ac', 'sent'],
  'from rework: closed, and the shopkeeper has it'
);
select is(
  (select count(*)::int from notification_deliveries d
    where d.user_id = '07300000-0000-0000-0000-0000000000a1'
      and d.task_id in ('07300000-0000-0000-0000-000000000102', '07300000-0000-0000-0000-000000000103',
                        '07300000-0000-0000-0000-000000000104',
                        (select (r->>'new_task_id')::uuid from r073 where k = 't2'),
                        (select (r->>'new_task_id')::uuid from r073 where k = 't3'))),
  0,
  'the director heard nothing of the passes'
);

-- ---------------------------------------------------------------------------
-- 3. A department's task held by the head below: the copy stays the department's
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok(
  $$ insert into r073 select 't8', pass_task('07300000-0000-0000-0000-000000000108', '07300000-0000-0000-0000-0000000000ab', 'Это к вам') $$,
  'the head of D2 passes D1''s task to the secretary'
);
reset role;
select is(
  (select array[c.author_id::text, c.department_id::text, c.assignee_id::text]
     from tasks c where c.id = (select (r->>'new_task_id')::uuid from r073 where k = 't8')),
  array['07300000-0000-0000-0000-0000000000a2', '07300000-0000-0000-0000-0000000000d1', '07300000-0000-0000-0000-0000000000ab'],
  'the copy is still D1''s, from its head'
);
select is(
  (select array[task_owner(o)::text, task_owner(c)::text]
     from tasks o, tasks c
    where o.id = '07300000-0000-0000-0000-000000000108'
      and c.id = (select (r->>'new_task_id')::uuid from r073 where k = 't8')),
  array['07300000-0000-0000-0000-0000000000a2', '07300000-0000-0000-0000-0000000000a2'],
  'the same owner hears of the copy as of the task passed on'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000ab","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 't8'), 'accepted');
     select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 't8'), 'pending_review') $$,
  'the secretary hands it in'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select throws_ok(
  $$ select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 't8'), 'done') $$,
  'P0001', 'invalid_transition',
  'the head of D2 who passed it does not accept it'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 't8'), 'done') $$,
  'the head of D1 does'
);
reset role;
select is(
  (select array_agg(d.user_id::text) from notification_deliveries d
    where d.task_id = (select (r->>'new_task_id')::uuid from r073 where k = 't8') and d.event_kind = 'pending_review'),
  array['07300000-0000-0000-0000-0000000000a2'],
  '«На приёмку» went to the head of D1'
);

-- ---------------------------------------------------------------------------
-- 4. A subtask passed on stays its parent's; the wall counts the work once
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok(
  $$ insert into r073 select 's', pass_task('07300000-0000-0000-0000-000000000111', '07300000-0000-0000-0000-0000000000a8') $$,
  'the head of D2 passes the subtask he holds to a person outside the branch'
);
reset role;
select is(
  (select array[c.delegated_from::text, c.parent_task_id::text, c.department_id::text, c.author_id::text]
     from tasks c where c.id = (select (r->>'new_task_id')::uuid from r073 where k = 's')),
  array['07300000-0000-0000-0000-000000000110', '07300000-0000-0000-0000-000000000111',
        '07300000-0000-0000-0000-0000000000d1', '07300000-0000-0000-0000-0000000000a2'],
  'the copy is a subtask of the same parent, D1''s, from its head'
);
select is(
  (select array[p.status::text, (select count(*)::text from tasks c where c.delegated_from = p.id and c.status not in ('done', 'revoked'))]
     from tasks p where p.id = '07300000-0000-0000-0000-000000000110'),
  array['accepted', '1'],
  'the parent stays in work with one open subtask'
);
select ok(
  (select task_echo(p) and not task_echo(c)
     from tasks p, tasks c
    where p.id = '07300000-0000-0000-0000-000000000110'
      and c.id = (select (r->>'new_task_id')::uuid from r073 where k = 's')),
  'on the wall the parent is an echo of the copy, the copy is the work'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a8","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 's'), 'accepted');
     select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 's'), 'pending_review') $$,
  'the new person hands the subtask in'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 's'), 'done') $$,
  'the head of D1, who holds the parent, accepts it'
);
reset role;
select is(
  (select p.status::text from tasks p where p.id = '07300000-0000-0000-0000-000000000110'),
  'pending_review',
  'and his own task goes up to the director'
);
select ok(
  (select task_echo(p) from tasks p where p.id = '07300000-0000-0000-0000-000000000110'),
  'handed up, the parent is still the copy''s echo: the work counts once'
);

-- ---------------------------------------------------------------------------
-- 5. Outside the delivery window the copy waits for the morning
-- ---------------------------------------------------------------------------
update companies c
   set settings = jsonb_set(c.settings, '{delivery_window}', jsonb_build_object(
         'from', to_char((now() at time zone 'Asia/Aqtobe') + interval '2 hour', 'HH24:MI'),
         'to',   to_char((now() at time zone 'Asia/Aqtobe') + interval '3 hour', 'HH24:MI')))
 where c.id = '07300000-0000-0000-0000-000000000a00';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r073 select 'night', pass_task('07300000-0000-0000-0000-000000000112', '07300000-0000-0000-0000-0000000000a6', 'Утром') $$,
  'a pass outside the window'
);
reset role;
select is(
  (select array[c.status::text, (c.scheduled_send_at = (r.r->>'scheduled_send_at')::timestamptz)::text]
     from tasks c, r073 r
    where r.k = 'night' and c.id = (r.r->>'new_task_id')::uuid),
  array['scheduled', 'true'],
  'the copy is held for the morning, the answer says when'
);
select is(
  (select count(*)::int from notification_deliveries d
    where d.task_id = (select (r->>'new_task_id')::uuid from r073 where k = 'night')),
  0,
  'no push at night'
);
update companies c
   set settings = jsonb_set(c.settings, '{delivery_window}', '{"from": "00:00", "to": "23:59"}'::jsonb)
 where c.id = '07300000-0000-0000-0000-000000000a00';
-- the morning: the tick sends it (no caller)
set local request.jwt.claims = '{}';
update tasks t set status = 'sent'
 where t.id = (select (r->>'new_task_id')::uuid from r073 where k = 'night');
select is(
  (select array[d.user_id::text, d.meta->>'title', d.meta->>'body'] from notification_deliveries d
    where d.task_id = (select (r->>'new_task_id')::uuid from r073 where k = 'night') and d.event_kind = 'task_sent'),
  array['07300000-0000-0000-0000-0000000000a6', 'Новая задача · pgtap-073', 'Ночью pgtap-073 · передал Марат · Утром'],
  'in the morning the push says who passed it, and his word, as one sent at once'
);
select is(
  (select d.meta->>'body' from notification_deliveries d
    where d.task_id = '07300000-0000-0000-0000-000000000113' and d.event_kind = 'task_sent'),
  'Обходы pgtap-073',
  'any other task''s push is as before'
);

-- ---------------------------------------------------------------------------
-- 5b. «Делегировать»: the subtask to his own person says so
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r073 select 'dlg', delegate_task('07300000-0000-0000-0000-000000000116', '07300000-0000-0000-0000-0000000000a6', 'Цифры у склада') $$,
  'the head delegates the director''s task to his person'
);
reset role;
select is(
  (select array_agg(m.content || ' / ' || (m.meta->>'delegated_to') order by m.seq) from task_messages m
    where m.task_id = '07300000-0000-0000-0000-000000000116' and m.meta ? 'delegated_to'),
  array['Делегировал: Айгуль pgtap-073 / ' || (select r->>'child_task_id' from r073 where k = 'dlg')],
  'his task reads «Делегировал: Имя Фамилия», the meta as before'
);
select is(
  (select array_agg(m.content order by m.seq) from task_messages m
    where m.task_id = (select (r->>'child_task_id')::uuid from r073 where k = 'dlg')
      and (m.meta ? 'delegated_from' or m.meta ? 'handoff_note')),
  array['Делегировал Марат', 'Цифры у склада'],
  'the subtask reads «Делегировал Марат» and his word'
);

-- ---------------------------------------------------------------------------
-- 6. Refusals
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-0000000000a2') $$,
  'P0001', 'same_assignee', 'not to himself'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-0000000000a1') $$,
  'P0001', 'assignee_not_found', 'not to the director'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-0000000000ad') $$,
  'P0001', 'assignee_not_found', 'not to the wall'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-0000000000aa') $$,
  'P0001', 'assignee_not_found', 'not to a person switched off'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-0000000000b3') $$,
  'P0001', 'assignee_not_found', 'a person of another company is as unknown as nobody'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-00000000dead') $$,
  'P0001', 'assignee_not_found', 'nobody'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000109', null) $$,
  'P0001', 'assignee_not_found', 'no person at all'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000106', '07300000-0000-0000-0000-0000000000a7') $$,
  'P0001', 'forbidden', 'not a task he does not hold — the director''s to his person'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000107', '07300000-0000-0000-0000-0000000000a7') $$,
  'P0001', 'forbidden', 'nor his department''s task held by his person'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000105', '07300000-0000-0000-0000-0000000000a6') $$,
  'P0001', 'invalid_transition', 'not a task handed in'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000101', '07300000-0000-0000-0000-0000000000a6') $$,
  'P0001', 'invalid_transition', 'not a task passed on already'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000115', '07300000-0000-0000-0000-0000000000a6') $$,
  'P0001', 'task_not_found', 'another company''s task is not found'
);
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-00000000beef', '07300000-0000-0000-0000-0000000000a6') $$,
  'P0001', 'task_not_found', 'nor a task that is not'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000107', '07300000-0000-0000-0000-0000000000a7') $$,
  'P0001', 'forbidden', 'an employee holding a task does not pass it'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-0000000000a6') $$,
  'P0001', 'forbidden', 'the director has his own «Передать» (reassign_task)'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-0000000000b3') $$,
  'P0001', 'task_not_found', 'another company''s head finds nothing here'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000af","role":"authenticated"}';
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000117', '07300000-0000-0000-0000-0000000000a6') $$,
  'P0001', 'forbidden', 'a manager who leads no department passes nothing'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000118', '07300000-0000-0000-0000-0000000000a6') $$,
  'P0001', 'forbidden', 'a task of the department he leads he delegates, never passes'
);
reset role;
select is(
  (select array[t.status::text, coalesce(t.passed_to::text, '-')] from tasks t where t.id = '07300000-0000-0000-0000-000000000118'),
  array['accepted', '-'],
  'that task stays his'
);
select is(
  (select array[t.status::text, coalesce(t.passed_to::text, '-')] from tasks t where t.id = '07300000-0000-0000-0000-000000000109'),
  array['sent', '-'],
  'every refusal left the task as it was'
);

-- the key: once; the same answer again; somebody else's key is refused
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r073 select 'k1', pass_task('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-0000000000a7',
                                             null, '07300000-0000-0000-0000-00000000c001') $$,
  'a pass with a key'
);
select lives_ok(
  $$ insert into r073 select 'k2', pass_task('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-0000000000a7',
                                             null, '07300000-0000-0000-0000-00000000c001') $$,
  'the same pass again'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000109', '07300000-0000-0000-0000-0000000000a7',
                      null, '07300000-0000-0000-0000-00000000c001') $$,
  'P0001', 'forbidden', 'another head''s key is refused, never answered'
);
reset role;
select is(
  (select array[a.r->>'new_task_id' = b.r->>'new_task_id', (b.r->>'duplicate')::boolean]
     from r073 a, r073 b where a.k = 'k1' and b.k = 'k2'),
  array[true, true],
  'the repeat answers the same copy, as a repeat'
);
select is(
  (select count(*)::int from tasks c where c.parent_task_id = '07300000-0000-0000-0000-000000000109'),
  1,
  'one copy'
);

-- ---------------------------------------------------------------------------
-- 7. The guards: no direct way to the same rows
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ update tasks set status = 'revoked' where id = '07300000-0000-0000-0000-000000000113' $$,
  'P0001', 'invalid_transition', 'the holder does not recall his task himself'
);
select throws_ok(
  $$ update tasks set status = 'revoked', passed_to = '07300000-0000-0000-0000-0000000000a8'
      where id = '07300000-0000-0000-0000-000000000113' $$,
  'P0001', 'invalid_transition', 'nor with a pointer'
);
select throws_ok(
  $$ update tasks set passed_to = '07300000-0000-0000-0000-0000000000a8' where id = '07300000-0000-0000-0000-000000000113' $$,
  'P0001', 'forbidden_field_update', 'the pointer alone is not his to write'
);
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, parent_task_id)
     values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1',
             '07300000-0000-0000-0000-0000000000a8', 'Копия руками pgtap-073', '07300000-0000-0000-0000-000000000113') $$,
  'P0001', 'not_your_person', 'a copy written by hand to a person outside his branch is refused'
);
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, parent_task_id)
     values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1',
             '07300000-0000-0000-0000-0000000000a6', 'Копия от директора pgtap-073', '07300000-0000-0000-0000-000000000113') $$,
  'P0001', 'forbidden', 'and one in the director''s name to his own person too (its link to a task he does not run is refused first)'
);
select throws_ok(
  $$ insert into task_pass_marks (task_id, new_task_id, user_id, assignee_id)
     values ('07300000-0000-0000-0000-000000000113', gen_random_uuid(),
             '07300000-0000-0000-0000-0000000000a2', '07300000-0000-0000-0000-0000000000a8') $$,
  '42501', null, 'a mark cannot be written by a client'
);
select throws_ok(
  $$ select count(*) from task_pass_marks $$,
  '42501', null, 'nor read'
);
select throws_ok(
  $$ select task_handover(t, '07300000-0000-0000-0000-0000000000a8', 'x', t.title, t.body, t.priority, t.deadline, null)
       from tasks t where t.id = '07300000-0000-0000-0000-000000000113' $$,
  '42501', null, 'the internal handover is closed to clients'
);
-- a mark left by somebody else, or of another transaction, opens nothing
reset role;
insert into task_pass_marks (task_id, new_task_id, user_id, assignee_id)
values ('07300000-0000-0000-0000-000000000113', '07300000-0000-0000-0000-00000000f113',
        '07300000-0000-0000-0000-0000000000a4', '07300000-0000-0000-0000-0000000000a8');
set local role authenticated;
select throws_ok(
  $$ update tasks set status = 'revoked', passed_to = '07300000-0000-0000-0000-0000000000a8'
      where id = '07300000-0000-0000-0000-000000000113' $$,
  'P0001', 'invalid_transition', 'a mark of another person does not open the recall'
);
reset role;
update task_pass_marks set user_id = '07300000-0000-0000-0000-0000000000a2', txid = 1
 where task_id = '07300000-0000-0000-0000-000000000113';
set local role authenticated;
select throws_ok(
  $$ update tasks set status = 'revoked', passed_to = '07300000-0000-0000-0000-0000000000a8'
      where id = '07300000-0000-0000-0000-000000000113' $$,
  'P0001', 'invalid_transition', 'nor a mark of another transaction'
);
select throws_ok(
  $$ update tasks set passed_to = '07300000-0000-0000-0000-0000000000a8' where id = '07300000-0000-0000-0000-000000000113' $$,
  'P0001', 'forbidden_field_update', 'nor the pointer'
);
select throws_ok(
  $$ insert into tasks (id, company_id, author_id, assignee_id, title, parent_task_id)
     values ('07300000-0000-0000-0000-00000000f113', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1',
             '07300000-0000-0000-0000-0000000000a8', 'Подделка pgtap-073', '07300000-0000-0000-0000-000000000113') $$,
  'P0001', 'not_your_person', 'nor the copy it names'
);
reset role;
delete from task_pass_marks where task_id = '07300000-0000-0000-0000-000000000113';
select is(
  (select array[t.status::text, coalesce(t.passed_to::text, '-')] from tasks t where t.id = '07300000-0000-0000-0000-000000000113'),
  array['sent', '-'],
  'the task is untouched'
);

-- ---------------------------------------------------------------------------
-- 7b. Who passed it is the task's column, written by pass_task only; the thread takes words only
-- ---------------------------------------------------------------------------
select is(
  (select array[c.passed_by::text, coalesce(o.passed_by::text, '-')]
     from tasks c, tasks o
    where c.id = (select (r->>'new_task_id')::uuid from r073 where k = 't1') and o.id = '07300000-0000-0000-0000-000000000101'),
  array['07300000-0000-0000-0000-0000000000a2', '-'],
  'the copy names who passed it; the task passed on names nobody'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, passed_by)
     values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a2',
             '07300000-0000-0000-0000-0000000000a6', 'Своя с передавшим pgtap-073', '07300000-0000-0000-0000-0000000000a2') $$,
  'P0001', 'forbidden', 'a task written by hand names nobody who passed it'
);
select throws_ok(
  $$ insert into tasks (company_id, author_id, assignee_id, title, status, scheduled_send_at)
     values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a2',
             '07300000-0000-0000-0000-0000000000a6', 'Отложенная руками pgtap-073', 'scheduled', now() + interval '1 hour');
     insert into task_messages (company_id, task_id, sender_id, type, content, meta)
     values ('07300000-0000-0000-0000-000000000a00',
             (select t.id from tasks t where t.title = 'Отложенная руками pgtap-073'),
             '07300000-0000-0000-0000-0000000000a2', 'system', 'Передана от кого-то', '{"passed_by": "not-a-uuid"}') $$,
  '42501', null, 'a client writes no system line into a task'
);
select throws_ok(
  $$ insert into task_messages (company_id, task_id, sender_id, type, content)
     values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-000000000113',
             '07300000-0000-0000-0000-0000000000a2', 'status_change', 'Принята') $$,
  '42501', null, 'nor a status line'
);
select throws_ok(
  $$ insert into task_messages (company_id, task_id, sender_id, type, content, meta)
     values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-000000000113',
             '07300000-0000-0000-0000-0000000000a2', 'text', 'Вопрос?', '{"is_question": "x"}') $$,
  '42501', null, 'nor a flag that is not a boolean'
);
select lives_ok(
  $$ insert into task_messages (company_id, task_id, sender_id, type, content, meta)
     values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-000000000113',
             '07300000-0000-0000-0000-0000000000a2', 'text', 'Когда срок?', '{"is_question": true}') $$,
  'his words and his question go as before'
);
-- the meta of a client's line: only what the client writes itself — is_question, duration_ms
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a6","role":"authenticated"}';
do $do$
declare
  p jsonb;
begin
  foreach p in array array[
    '{"time_request": true, "proposed_deadline": "когда-нибудь"}',
    '{"time_request": true, "proposed_deadline": "2030-01-01T10:00:00Z"}',
    '{"nudge": true}',
    '{"report": true}',
    '{"partial": true}',
    '{"decline_reason": true}',
    '{"rework_comment": true}',
    '{"handoff_note": true}',
    '{"answered_at": "2026-11-30T10:00:00Z"}',
    '{"passed_by": "07300000-0000-0000-0000-0000000000a2"}',
    '{"delegated_from": "07300000-0000-0000-0000-000000000107"}',
    '{"is_question": true, "suggest_assignee_id": "07300000-0000-0000-0000-0000000000a7"}',
    '{"is_question": "true"}',
    '{"duration_ms": "4200"}',
    '[]'
  ]::jsonb[]
  loop
    begin
      insert into task_messages (company_id, task_id, sender_id, type, content, meta)
      values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-000000000107',
              '07300000-0000-0000-0000-0000000000a6', 'text', 'Слова', p);
      insert into r073meta values (p, 'saved');
    exception when others then
      insert into r073meta values (p, sqlstate);
    end;
  end loop;
end
$do$;
select is(
  (select count(*)::int from r073meta where outcome = '42501'),
  15,
  'every key a function writes is refused in a client''s line (a request for time, a reminder, a report, a handover …)'
);
select lives_ok(
  $$ insert into task_messages (company_id, task_id, sender_id, type, content, meta)
     values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-000000000107',
             '07300000-0000-0000-0000-0000000000a6', 'text', 'Какой формат?', '{"is_question": true}');
     insert into task_messages (company_id, task_id, sender_id, type, content, file_path, meta)
     values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-000000000107',
             '07300000-0000-0000-0000-0000000000a6', 'voice', null, '07300000-0000-0000-0000-0000000000a6/voice-073.webm',
             '{"duration_ms": 4200}');
     insert into task_messages (company_id, task_id, sender_id, type, content, file_path, meta)
     values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-000000000107',
             '07300000-0000-0000-0000-0000000000a6', 'photo', 'Готово', '07300000-0000-0000-0000-0000000000a6/photo-073.jpg', '{}');
     insert into task_messages (company_id, task_id, sender_id, type, content)
     values ('07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-000000000107',
             '07300000-0000-0000-0000-0000000000a6', 'text', 'Принято, сделаю') $$,
  'the employee''s question, voice, photo and plain words go as before'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select throws_ok(
  $$ update tasks set passed_by = '07300000-0000-0000-0000-0000000000a1'
      where id = (select (r->>'new_task_id')::uuid from r073 where k = 't2') $$,
  'P0001', 'forbidden_field_update', 'who passed it is changed by nobody, the director included'
);
select throws_ok(
  $$ update tasks set passed_by = null where id = (select (r->>'new_task_id')::uuid from r073 where k = 't2') $$,
  'P0001', 'forbidden_field_update', 'nor cleared'
);
-- a pass column naming another company's person (only the service could write it) names nobody in the push
reset role;
set local request.jwt.claims = '{}';
insert into tasks (id, company_id, author_id, assignee_id, title, status, scheduled_send_at, passed_by)
values ('07300000-0000-0000-0000-000000000121', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a1',
        '07300000-0000-0000-0000-0000000000a6', 'Чужой передавший pgtap-073', 'scheduled', '2000-01-01 08:00+00',
        '07300000-0000-0000-0000-0000000000b3');
select lives_ok(
  $$ select publish_due_scheduled('2000-01-02 00:00+00') $$,
  'the publish tick runs (asked for the year 2000: nobody''s live work is touched)'
);
select is(
  (select d.meta->>'body' from notification_deliveries d
    where d.task_id = '07300000-0000-0000-0000-000000000121' and d.event_kind = 'task_sent'),
  'Чужой передавший pgtap-073',
  'a person of another company is named nowhere'
);

-- ---------------------------------------------------------------------------
-- 7c. The points: a pass is the same order
-- ---------------------------------------------------------------------------
update companies c set settings = c.settings || '{"points_enabled": true}'::jsonb
 where c.id = '07300000-0000-0000-0000-000000000a00';
-- the old order reached M1 four days ago
update notification_deliveries d
   set created_at = now() - interval '4 day', deliver_after = now() - interval '4 day', status = 'sent'
 where d.task_id = '07300000-0000-0000-0000-000000000120' and d.event_kind = 'task_sent';
insert into r073 values ('pp0', jsonb_build_object('id', '07300000-0000-0000-0000-000000000119'));
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07300000-0000-0000-0000-000000000119', 'accepted');
     insert into r073 select 'pp1', jsonb_build_object('id', pass_task('07300000-0000-0000-0000-000000000119', '07300000-0000-0000-0000-0000000000a4') ->> 'new_task_id') $$,
  'M1 takes the order at once and passes it to M3'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'id')::uuid from r073 where k = 'pp1'), 'accepted');
     insert into r073 select 'pp2', jsonb_build_object('id', pass_task((select (r->>'id')::uuid from r073 where k = 'pp1'), '07300000-0000-0000-0000-0000000000a2') ->> 'new_task_id') $$,
  'M3 takes it at once and passes it back'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'id')::uuid from r073 where k = 'pp2'), 'accepted');
     insert into r073 select 'pp3', jsonb_build_object('id', pass_task((select (r->>'id')::uuid from r073 where k = 'pp2'), '07300000-0000-0000-0000-0000000000a4') ->> 'new_task_id') $$,
  'and again'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'id')::uuid from r073 where k = 'pp3'), 'accepted');
     select transition_task((select (r->>'id')::uuid from r073 where k = 'pp3'), 'pending_review') $$,
  'M3 takes it once more and hands it in'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'id')::uuid from r073 where k = 'pp3'), 'done') $$,
  'the director accepts'
);
reset role;
select is(
  (select array_agg(p.full_name || ':' || t.rule_code || ':' || t.amount order by t.created_at, p.full_name)
     from point_transactions t join profiles p on p.id = t.user_id
    where t.task_id in (select (r->>'id')::uuid from r073 where k like 'pp%')),
  array['Марат pgtap-073:quick_accept:1', 'Сауле pgtap-073:early:5'],
  'one quick take — the first — and one bonus for the work, however often it went round'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select transition_task('07300000-0000-0000-0000-000000000120', 'accepted');
     insert into r073 select 'old', pass_task('07300000-0000-0000-0000-000000000120', '07300000-0000-0000-0000-0000000000a4') $$,
  'M1 takes the old order and passes it'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 'old'), 'accepted');
     select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 'old'), 'pending_review') $$,
  'M3 hands it in at once'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select transition_task((select (r->>'new_task_id')::uuid from r073 where k = 'old'), 'done') $$,
  'the director accepts'
);
reset role;
select is(
  (select array_agg(t.rule_code order by t.created_at) from point_transactions t
    where t.task_id in ('07300000-0000-0000-0000-000000000120', (select (r->>'new_task_id')::uuid from r073 where k = 'old'))),
  array['on_time'],
  '«досрочно» counts from the order''s first sending: four days of five gone — in time, not early'
);
update companies c set settings = c.settings - 'points_enabled'
 where c.id = '07300000-0000-0000-0000-000000000a00';

-- ---------------------------------------------------------------------------
-- 8. The structure: groups below his own department
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r073 select 'g1', save_department(null, 'Группа А pgtap-073', null, '07300000-0000-0000-0000-0000000000d1') $$,
  'the head makes a group under his department'
);
select lives_ok(
  $$ insert into r073 select 'g2', save_department(null, 'Подгруппа pgtap-073', '07300000-0000-0000-0000-0000000000a9',
                                                   (select (r->'department'->>'id')::uuid from r073 where k = 'g1')) $$,
  'and one under the group, headed by his person'
);
reset role;
select is(
  (select array[p.role::text, p.department_id::text] from profiles p where p.id = '07300000-0000-0000-0000-0000000000a9'),
  array['manager', (select r->'department'->>'id' from r073 where k = 'g2')],
  'the person he named is a manager in that group'
);
select is(
  (select d.parent_id::text from departments d where d.id = (select (r->'department'->>'id')::uuid from r073 where k = 'g2')),
  (select r->'department'->>'id' from r073 where k = 'g1'),
  'under the group'
);
set local role authenticated;
select throws_ok(
  $$ select save_department(null, 'Наверху pgtap-073', null, null) $$,
  'P0001', 'forbidden', 'not a department at the top'
);
select throws_ok(
  $$ select save_department(null, 'У соседа pgtap-073', null, '07300000-0000-0000-0000-0000000000d3') $$,
  'P0001', 'forbidden', 'nor in another tree'
);
select throws_ok(
  $$ select save_department('07300000-0000-0000-0000-0000000000d1', 'Продажи новые pgtap-073', '07300000-0000-0000-0000-0000000000a2', null) $$,
  'P0001', 'forbidden', 'his own department is the director''s to shape'
);
select throws_ok(
  $$ select save_department('07300000-0000-0000-0000-0000000000d1', 'Продажи новые pgtap-073', '07300000-0000-0000-0000-0000000000a2',
                            '07300000-0000-0000-0000-0000000000d2') $$,
  'P0001', 'forbidden', 'even placed under his own tree'
);
select throws_ok(
  $$ select save_department('07300000-0000-0000-0000-0000000000d3', 'Склад новый pgtap-073', null, '07300000-0000-0000-0000-0000000000d1') $$,
  'P0001', 'forbidden', 'nor the sibling department'
);
select throws_ok(
  $$ select save_department((select (r->'department'->>'id')::uuid from r073 where k = 'g1'), 'Группа А pgtap-073',
                            '07300000-0000-0000-0000-0000000000a8', '07300000-0000-0000-0000-0000000000d1') $$,
  'P0001', 'forbidden', 'a head from another department is not his to name'
);
select throws_ok(
  $$ select save_department((select (r->'department'->>'id')::uuid from r073 where k = 'g1'), 'Группа А pgtap-073',
                            '07300000-0000-0000-0000-0000000000a5', '07300000-0000-0000-0000-0000000000d1') $$,
  'P0001', 'forbidden', 'nor a person of no department'
);
select throws_ok(
  $$ select save_department((select (r->'department'->>'id')::uuid from r073 where k = 'g1'), 'Группа А pgtap-073',
                            null, null) $$,
  'P0001', 'forbidden', 'a group of his is not lifted to the top'
);
select throws_ok(
  $$ select save_department((select (r->'department'->>'id')::uuid from r073 where k = 'g1'), 'Группа А pgtap-073',
                            null, '07300000-0000-0000-0000-0000000000d3') $$,
  'P0001', 'forbidden', 'nor moved into another tree'
);
select lives_ok(
  $$ select save_department((select (r->'department'->>'id')::uuid from r073 where k = 'g1'), 'Группа Б pgtap-073',
                            null, '07300000-0000-0000-0000-0000000000d1') $$,
  'he renames his group'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok(
  $$ insert into r073 select 'g3', save_department(null, 'Группа Ерлана pgtap-073', null, '07300000-0000-0000-0000-0000000000d2') $$,
  'the head of D2 makes a group in his own tree'
);
select throws_ok(
  $$ select save_department(null, 'Выше pgtap-073', null, '07300000-0000-0000-0000-0000000000d1') $$,
  'P0001', 'forbidden', 'not in the department above him'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ select save_department((select (r->'department'->>'id')::uuid from r073 where k = 'g3'), 'Группа Ерлана pgtap-073',
                            null, '07300000-0000-0000-0000-0000000000d1') $$,
  'the head of D1 moves a group of his tree inside it'
);
select throws_ok(
  $$ select delete_department('07300000-0000-0000-0000-0000000000d1') $$,
  'P0001', 'forbidden', 'he does not remove his own department'
);
select throws_ok(
  $$ select delete_department('07300000-0000-0000-0000-0000000000d3') $$,
  'P0001', 'forbidden', 'nor the sibling one'
);
reset role;
set local request.jwt.claims = '{}';
insert into tasks (id, company_id, author_id, assignee_id, department_id, title, status, accepted_at)
select '07300000-0000-0000-0000-000000000114', '07300000-0000-0000-0000-000000000a00', '07300000-0000-0000-0000-0000000000a2',
       '07300000-0000-0000-0000-0000000000a6', (r->'department'->>'id')::uuid, 'Открыта в группе pgtap-073', 'accepted', now()
  from r073 where k = 'g1';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ select delete_department((select (r->'department'->>'id')::uuid from r073 where k = 'g1')) $$,
  'P0001', 'has_open_tasks', 'a group with open work stays'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a4","role":"authenticated"}';
select throws_ok(
  $$ select delete_department((select (r->'department'->>'id')::uuid from r073 where k = 'g2')) $$,
  'P0001', 'forbidden', 'another head does not remove his group'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into r073 select 'del', delete_department((select (r->'department'->>'id')::uuid from r073 where k = 'g2')) $$,
  'he removes his group'
);
reset role;
select is(
  (select array[p.role::text, p.department_id::text] from profiles p where p.id = '07300000-0000-0000-0000-0000000000a9'),
  array['employee', (select r->'department'->>'id' from r073 where k = 'g1')],
  'its people stay in his tree, one level up; its head, leading nothing now, is an employee again'
);
select is(
  (select count(*)::int from departments d where d.id = (select (r->'department'->>'id')::uuid from r073 where k = 'g2')),
  0,
  'the group is gone'
);
-- a manager is one who leads a department: replaced or taken off, a head is an employee again
set local role authenticated;
select lives_ok(
  $$ select save_department((select (r->'department'->>'id')::uuid from r073 where k = 'g1'), 'Группа Б pgtap-073',
                            '07300000-0000-0000-0000-0000000000a6', '07300000-0000-0000-0000-0000000000d1') $$,
  'he names a person of his head of his group'
);
select lives_ok(
  $$ select save_department((select (r->'department'->>'id')::uuid from r073 where k = 'g1'), 'Группа Б pgtap-073',
                            '07300000-0000-0000-0000-0000000000a9', '07300000-0000-0000-0000-0000000000d1') $$,
  'and another in his place'
);
reset role;
select is(
  (select array_agg(p.role::text || ':' || p.department_id::text order by p.full_name) from profiles p
    where p.id in ('07300000-0000-0000-0000-0000000000a6', '07300000-0000-0000-0000-0000000000a9')),
  array['employee:' || (select r->'department'->>'id' from r073 where k = 'g1'),
        'manager:' || (select r->'department'->>'id' from r073 where k = 'g1')],
  'the head replaced is an employee in the group, the new one a manager'
);
set local role authenticated;
select lives_ok(
  $$ select save_department((select (r->'department'->>'id')::uuid from r073 where k = 'g1'), 'Группа Б pgtap-073',
                            null, '07300000-0000-0000-0000-0000000000d1') $$,
  'he takes the head off'
);
reset role;
select is(
  (select p.role::text from profiles p where p.id = '07300000-0000-0000-0000-0000000000a9'),
  'employee',
  'the head taken off is an employee again'
);
-- a manager of his department who leads nothing (as data from before D-229 may hold): the head does
-- not demote him by a direct request — only taking a head off does it
set local request.jwt.claims = '{}';
update profiles set role = 'manager' where id = '07300000-0000-0000-0000-0000000000a9';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ update profiles set role = 'employee' where id = '07300000-0000-0000-0000-0000000000a9' $$,
  'P0001', 'forbidden_field_update', 'the head does not demote his person by a direct request'
);
reset role;
select is(
  (select p.role::text from profiles p where p.id = '07300000-0000-0000-0000-0000000000a9'),
  'manager',
  'the role stays'
);
set local request.jwt.claims = '{}';
update profiles set role = 'employee' where id = '07300000-0000-0000-0000-0000000000a9';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ select pass_task('07300000-0000-0000-0000-000000000107', '07300000-0000-0000-0000-0000000000a8') $$,
  'P0001', 'forbidden', 'a person made head and taken off at once passes nothing'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ select save_department(null, 'Сотрудника pgtap-073', null, '07300000-0000-0000-0000-0000000000d1') $$,
  'P0001', 'forbidden', 'an employee shapes nothing'
);
select throws_ok(
  $$ select delete_department((select (r->'department'->>'id')::uuid from r073 where k = 'g1')) $$,
  'P0001', 'forbidden', 'nor removes'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000af","role":"authenticated"}';
select throws_ok(
  $$ select save_department(null, 'Без отдела pgtap-073', null, '07300000-0000-0000-0000-0000000000d1') $$,
  'P0001', 'forbidden', 'a manager who leads nothing shapes nothing'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select throws_ok(
  $$ select save_department(null, 'Чужая pgtap-073', null, '07300000-0000-0000-0000-0000000000d1') $$,
  'P0001', 'forbidden', 'another company''s head makes nothing here'
);
select throws_ok(
  $$ select delete_department((select (r->'department'->>'id')::uuid from r073 where k = 'g1')) $$,
  'P0001', 'department_not_found', 'nor finds a group here'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select save_department(null, 'Наверху директора pgtap-073', null, null) $$,
  'the director still makes a department at the top'
);
reset role;

-- ---------------------------------------------------------------------------
-- 9. The cards of his people
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{}';
update profiles
   set avatar_url = 'https://x.supabase.co/storage/v1/object/public/avatars/07300000-0000-0000-0000-000000000a00/10000000-0000-4000-8000-000000000070.jpg'
 where id = '07300000-0000-0000-0000-0000000000ae';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ update profiles set position = 'Старший продавец', availability = 'vacation' where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'the head sets his person''s position and vacation'
);
select throws_ok(
  $$ update profiles
        set avatar_url = 'https://x.supabase.co/storage/v1/object/public/avatars/07300000-0000-0000-0000-000000000a00/10000000-0000-4000-8000-000000000073.jpg'
      where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'the photo he does not write straight, not even a file of the company''s folder (the server does)'
);
select lives_ok(
  $$ update profiles set department_id = (select (r->'department'->>'id')::uuid from r073 where k = 'g1')
      where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'and moves the person into his group'
);
select is(
  (select array[p.position, p.availability::text, p.avatar_url, p.department_id::text]
     from profiles p where p.id = '07300000-0000-0000-0000-0000000000ae'),
  array['Старший продавец', 'vacation',
        'https://x.supabase.co/storage/v1/object/public/avatars/07300000-0000-0000-0000-000000000a00/10000000-0000-4000-8000-000000000070.jpg',
        (select r->'department'->>'id' from r073 where k = 'g1')],
  'the card holds what he set'
);
select lives_ok(
  $$ update profiles set department_id = '07300000-0000-0000-0000-0000000000d2' where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'between his groups, the department below included'
);
select throws_ok(
  $$ update profiles set avatar_url = 'https://evil.example/face.jpg' where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'not a picture from anywhere'
);
select throws_ok(
  $$ update profiles
        set avatar_url = 'https://evil.example/face.jpg?/storage/v1/object/public/avatars/07300000-0000-0000-0000-000000000a00/10000000-0000-4000-8000-000000000073.jpg'
      where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'nor one hiding the folder''s path in its query'
);
select throws_ok(
  $$ update profiles
        set avatar_url = 'https://x.supabase.co/storage/v1/object/public/avatars/07300000-0000-0000-0000-000000000b00/10000000-0000-4000-8000-000000000073.jpg'
      where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'nor from another company''s folder'
);
select throws_ok(
  $$ update profiles set avatar_url = null where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'nor takes it off'
);
select throws_ok(
  $$ update profiles set department_id = '07300000-0000-0000-0000-0000000000d3' where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'he does not send his person out of his tree'
);
select throws_ok(
  $$ update profiles set department_id = null where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'nor out of every department'
);
select throws_ok(
  $$ update profiles set department_id = '07300000-0000-0000-0000-0000000000db' where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'nor into another company'
);
select throws_ok(
  $$ update profiles set role = 'manager' where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'the role is not his'
);
select throws_ok(
  $$ update profiles set is_active = false where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'nor switching off'
);
select throws_ok(
  $$ update profiles set full_name = 'Другое имя' where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'nor the name'
);
select throws_ok(
  $$ update profiles set aliases = array['Стасик'] where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'nor the nicknames'
);
select throws_ok(
  $$ update profiles set streak_count = 99 where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'nor the streak'
);
select throws_ok(
  $$ update profiles set away_until = now() + interval '1 hour' where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'nor «вышел до»'
);
select throws_ok(
  $$ update profiles set settings = '{"x": 1}'::jsonb where id = '07300000-0000-0000-0000-0000000000ae' $$,
  'P0001', 'forbidden_field_update', 'nor the person''s settings'
);
select throws_ok(
  $$ update profiles set department_id = (select (r->'department'->>'id')::uuid from r073 where k = 'g1')
      where id = '07300000-0000-0000-0000-0000000000a3' $$,
  'P0001', 'head_stays', 'the head of a group below is moved by the structure, not his card'
);
-- not his people: nothing moves
update profiles set position = 'Чужая должность', department_id = '07300000-0000-0000-0000-0000000000d1'
 where id in ('07300000-0000-0000-0000-0000000000a8', '07300000-0000-0000-0000-0000000000a1',
              '07300000-0000-0000-0000-0000000000ab', '07300000-0000-0000-0000-0000000000a5',
              '07300000-0000-0000-0000-0000000000b3');
reset role;
select is(
  (select count(*)::int from profiles p
    where p.id in ('07300000-0000-0000-0000-0000000000a8', '07300000-0000-0000-0000-0000000000a1',
                   '07300000-0000-0000-0000-0000000000ab', '07300000-0000-0000-0000-0000000000a5',
                   '07300000-0000-0000-0000-0000000000b3')
      and (p.position is not null or p.department_id = '07300000-0000-0000-0000-0000000000d1')),
  0,
  'a sibling''s person, the director, the secretary, a person of no department, another company''s: untouched'
);
-- his own card: as everybody's, kept by the director and the secretary
set local role authenticated;
select throws_ok(
  $$ update profiles set position = 'Руководитель продаж' where id = '07300000-0000-0000-0000-0000000000a2' $$,
  'P0001', 'forbidden_field_update', 'not his own position, as nobody''s (D-229)'
);
select throws_ok(
  $$ update profiles set department_id = '07300000-0000-0000-0000-0000000000d2' where id = '07300000-0000-0000-0000-0000000000a2' $$,
  'P0001', 'head_stays', 'not his own department'
);
select throws_ok(
  $$ update profiles
        set avatar_url = 'https://x.supabase.co/storage/v1/object/public/avatars/07300000-0000-0000-0000-000000000a00/10000000-0000-4000-8000-000000000074.jpg'
      where id = '07300000-0000-0000-0000-0000000000a2' $$,
  'P0001', 'forbidden_field_update', 'nor his own photo'
);
select throws_ok(
  $$ update profiles set role = 'director' where id = '07300000-0000-0000-0000-0000000000a2' $$,
  'P0001', 'forbidden_field_update', 'nor his own role'
);
-- the head below keeps his own people only
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select lives_ok(
  $$ update profiles set position = 'Оптовик' where id = '07300000-0000-0000-0000-0000000000a7' $$,
  'the head of D2 keeps his person''s card'
);
update profiles set position = 'Не его' where id = '07300000-0000-0000-0000-0000000000a6';
-- an employee keeps nobody's
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a6","role":"authenticated"}';
update profiles set position = 'Сама решила' where id = '07300000-0000-0000-0000-0000000000ae';
-- another company's head nobody here
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000b2","role":"authenticated"}';
update profiles set position = 'Из B' where id = '07300000-0000-0000-0000-0000000000ae';
reset role;
select is(
  (select array[a.position, coalesce(b.position, '-'), c.position]
     from profiles a, profiles b, profiles c
    where a.id = '07300000-0000-0000-0000-0000000000a7' and b.id = '07300000-0000-0000-0000-0000000000a6'
      and c.id = '07300000-0000-0000-0000-0000000000ae'),
  array['Оптовик', '-', 'Старший продавец'],
  'the head below did not reach above him; an employee and another company changed nothing'
);

-- ---------------------------------------------------------------------------
-- 10. Phones and photos of his people
-- ---------------------------------------------------------------------------
insert into profile_phones (user_id, company_id, phone) values
  ('07300000-0000-0000-0000-0000000000a8', '07300000-0000-0000-0000-000000000a00', '+7 701 000 00 08');
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ insert into profile_phones (user_id, company_id, phone)
     values ('07300000-0000-0000-0000-0000000000ae', '07300000-0000-0000-0000-000000000a00', '+7 701 000 00 01') $$,
  'the head writes his person''s phone'
);
select lives_ok(
  $$ update profile_phones set phone = '+7 701 000 00 02' where user_id = '07300000-0000-0000-0000-0000000000ae' $$,
  'and changes it'
);
select is(
  (select array_agg(p.phone order by p.phone) from profile_phones p
    where p.user_id in ('07300000-0000-0000-0000-0000000000ae', '07300000-0000-0000-0000-0000000000a8')),
  array['+7 701 000 00 02'],
  'he reads his person''s phone, not a sibling''s'
);
select throws_ok(
  $$ insert into profile_phones (user_id, company_id, phone)
     values ('07300000-0000-0000-0000-0000000000a5', '07300000-0000-0000-0000-000000000a00', '+7 701 000 00 05') $$,
  '42501', null, 'not the phone of a person who is not his'
);
select throws_ok(
  $$ insert into profile_phones (user_id, company_id, phone)
     values ('07300000-0000-0000-0000-0000000000a1', '07300000-0000-0000-0000-000000000a00', '+7 701 000 00 06') $$,
  '42501', null, 'nor the director''s'
);
update profile_phones set phone = '+7 701 000 00 09' where user_id = '07300000-0000-0000-0000-0000000000a8';
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select is(
  (select count(*)::int from profile_phones p where p.user_id = '07300000-0000-0000-0000-0000000000ae'),
  0,
  'an employee does not read a colleague''s phone'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000b2","role":"authenticated"}';
select is(
  (select count(*)::int from profile_phones p where p.user_id = '07300000-0000-0000-0000-0000000000ae'),
  0,
  'nor another company''s head'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select lives_ok(
  $$ delete from profile_phones where user_id = '07300000-0000-0000-0000-0000000000ae' $$,
  'the head takes his person''s phone off'
);
reset role;
select is(
  (select array_agg(p.user_id::text || ':' || p.phone order by p.user_id) from profile_phones p
    where p.user_id in ('07300000-0000-0000-0000-0000000000ae', '07300000-0000-0000-0000-0000000000a8')),
  array['07300000-0000-0000-0000-0000000000a8:+7 701 000 00 08'],
  'his person''s phone is gone, the sibling''s untouched'
);
set local role authenticated;
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '07300000-0000-0000-0000-000000000a00/10000000-0000-4000-8000-000000000073.jpg') $$,
  'the head uploads a photo into the company''s folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '07300000-0000-0000-0000-000000000b00/10000000-0000-4000-8000-000000000075.jpg') $$,
  '42501', null, 'not into another company''s'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000af","role":"authenticated"}';
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '07300000-0000-0000-0000-000000000a00/10000000-0000-4000-8000-000000000076.jpg') $$,
  '42501', null, 'a manager who leads nothing uploads nothing'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('avatars', '07300000-0000-0000-0000-000000000a00/10000000-0000-4000-8000-000000000077.jpg') $$,
  '42501', null, 'nor an employee'
);
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a6","role":"authenticated"}';
select throws_ok(
  $$ insert into profile_phones (user_id, company_id, phone)
     values ('07300000-0000-0000-0000-0000000000ae', '07300000-0000-0000-0000-000000000a00', '+7 701 000 00 07') $$,
  '42501', null, 'an employee writes no colleague''s phone'
);
reset role;

-- ---------------------------------------------------------------------------
-- 11. Nothing beyond: people, roles, entry, sessions, the company's settings
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$ insert into profiles (id, company_id, full_name, role)
     values ('07300000-0000-0000-0000-00000000a0ff', '07300000-0000-0000-0000-000000000a00', 'Новый pgtap-073', 'employee') $$,
  '42501', null, 'the head does not create a person'
);
do $$ begin delete from profiles where id = '07300000-0000-0000-0000-0000000000ae';
exception when insufficient_privilege then null; end $$;
select throws_ok(
  $$ select revoke_sessions('07300000-0000-0000-0000-0000000000ae') $$,
  'P0001', 'forbidden', 'nor ends his person''s sessions'
);
select throws_ok(
  $$ select issue_login_code('07300000-0000-0000-0000-0000000000ae', '07300000-0000-0000-0000-0000000000a2', 'x') $$,
  '42501', null, 'nor issues a login code'
);
select throws_ok(
  $$ select count(*) from login_codes $$,
  '42501', null, 'nor reads the codes'
);
select throws_ok(
  $$ update auth.users set encrypted_password = 'x' where id = '07300000-0000-0000-0000-0000000000ae' $$,
  '42501', null, 'nor touches a password'
);
select throws_ok(
  $$ select update_company_settings('{"departments": {"overdue_days": 5}}'::jsonb) $$,
  'P0001', 'forbidden', 'nor the company''s settings'
);
select throws_ok(
  $$ select update_company_profile('Другая компания') $$,
  'P0001', 'forbidden', 'nor the company''s name'
);
reset role;
select is(
  (select array[p.role::text, p.is_active::text, p.full_name] from profiles p where p.id = '07300000-0000-0000-0000-0000000000ae'),
  array['employee', 'true', 'Стас pgtap-073'],
  'the person is still there, as he was'
);

-- ---------------------------------------------------------------------------
-- 12. The settings the ticks read: a value SQL casts is checked when written
-- ---------------------------------------------------------------------------
reset role;
set local request.jwt.claims = '{}';
create temp table r073set (kind text, patch jsonb, outcome text);
grant all on r073set to public;
insert into r073 select 'set0', c.settings from companies c where c.id = '07300000-0000-0000-0000-000000000a00';
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
do $do$
declare
  p jsonb;
begin
  foreach p in array array[
    '[]',
    '{"delivery_window": "08:00"}',
    '{"delivery_window": {"from": "25:99"}}',
    '{"delivery_window": {"to": "8"}}',
    '{"delivery_window": {"from": 8}}',
    '{"secretary": {"escalate_after_min": "3"}}',
    '{"secretary": {"escalate_after_min": 0}}',
    '{"secretary": {"escalate_after_min": 3.5}}',
    '{"secretary": {"escalate_after_min": 61}}',
    '{"secretary": "on"}',
    '{"points_enabled": "yes"}',
    '{"points_enabled": 1}',
    '{"points_rules": {"quick_accept": "1"}}',
    '{"points_rules": {"quick_accept_min": 0}}',
    '{"points_rules": {"early": 1001}}',
    '{"points_rules": {"daily_report_missed": null}}',
    '{"points_rules": {"reactions": {"like": -1}}}',
    '{"points_rules": {"reactions": {"fire": 1.5}}}',
    '{"points_rules": {"reactions": []}}',
    '{"daily_report": {"workdays": []}}',
    '{"daily_report": {"workdays": [0, 1]}}',
    '{"daily_report": {"workdays": "1-5"}}',
    '{"daily_report": {"holidays": ["2026-02-30"]}}',
    '{"daily_report": {"holidays": "2026-12-16"}}',
    '{"daily_report": {"remind_at": "18:60"}}',
    '{"daily_report": {"remind_at": "24:00"}}',
    '{"daily_report": {"work_start": "9:00"}}',
    '{"daily_report": {"ask_from": 17}}',
    '{"daily_report": {"started_on": "2026-13-01"}}',
    '{"daily_report": {"checked_on": "вчера"}}',
    '{"daily_report": []}',
    '{"voice_retention": {"closed_days": 3}}',
    '{"voice_retention": {"orphan_days": "30"}}',
    '{"departments": {"overdue_days": 15}}',
    '{"departments": {"overdue_days": "2"}}',
    '{"departments": 2}'
  ]::jsonb[]
  loop
    begin
      perform update_company_settings(p);
      insert into r073set values ('company', p, 'saved');
    exception when others then
      insert into r073set values ('company', p, sqlerrm);
    end;
  end loop;

  foreach p in array array[
    '[]',
    '{"unseen_after_min": 3}',
    '{"unseen_after_min": "30"}',
    '{"unseen_after_min": 241}',
    '{"quiet": "on"}',
    '{"quiet": {"from": "25:00"}}',
    '{"quiet": {"to": 8}}',
    '{"day_summary_at": "7"}'
  ]::jsonb[]
  loop
    begin
      perform set_notify_prefs(p);
      insert into r073set values ('prefs', p, 'saved');
    exception when others then
      insert into r073set values ('prefs', p, sqlerrm);
    end;
  end loop;
end
$do$;
reset role;
select is(
  (select count(*)::int from r073set where kind = 'company' and outcome = 'invalid_settings'),
  36,
  'every bad value of every key the ticks cast is refused: invalid_settings'
);
select is(
  (select count(*)::int from r073set where kind = 'prefs' and outcome = 'bad_prefs'),
  8,
  'every bad value of the notification prefs SQL casts is refused: bad_prefs'
);
select is(
  (select c.settings from companies c where c.id = '07300000-0000-0000-0000-000000000a00'),
  (select r from r073 where k = 'set0'),
  'nothing of them was written'
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000ab","role":"authenticated"}';
select throws_ok(
  $$ select update_company_settings('{"delivery_window": {"from": "25:99", "to": "21:00"}}') $$,
  'P0001', 'invalid_settings', 'the secretary is refused the same'
);
-- what the screen writes is saved: a new client's defaults (lib/settings.ts), the pilot's own
-- values (read on dev), the bounds themselves, a patch of keys SQL does not read
set local request.jwt.claims = '{"sub":"07300000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$ select update_company_settings('{"delivery_window":{"from":"08:00","to":"21:00"},"secretary":{"escalate_after_min":3,"actions":[{"code":"coffee","label":"Кофе","icon":"☕","synonyms":["кофе","кофейку"]},{"code":"tea","label":"Чай","icon":"🍵","synonyms":["чай","чайку"]},{"code":"dnd","label":"Не беспокоить","icon":"🔕","synonyms":["не беспокоить","никого не пускай","никого не пускать"]},{"code":"guest","label":"Пригласи гостя","icon":"🤝","synonyms":["пригласи гостя","гостя в кабинет","пусть гость заходит","пусть заходит"]},{"code":"security","label":"Охрана","icon":"🚨","synonyms":["охрана","охрану","вызови охрану","вызвать охрану"]},{"code":"doctor","label":"Врач","icon":"🩺","synonyms":["врач","врача","доктор"]},{"code":"come","label":"Зайди ко мне","icon":"🚪","synonyms":["зайди","зайди ко мне","подойди"]}],"security_phone":""},"points_enabled":false,"points_rules":{"quick_accept":1,"quick_accept_min":10,"on_time":3,"early":5,"late_on":false,"late":5,"reactions":{"like":1,"fire":10,"heart":100,"clap":0,"zap":0,"think":0,"dislike":0},"daily_report":1,"daily_report_missed":10},"daily_report":{"enabled":true,"workdays":[1,2,3,4,5],"holidays":[],"work_start":"09:00","remind_at":"18:00","ask_from":"17:00","started_on":null,"checked_on":null},"voice_retention":{"closed_days":90,"orphan_days":30},"departments":{"overdue_days":2},"morning_brief":{"enabled":true},"ether_events":{"merch":true,"praise":true},"rating_mode":"top5"}') $$,
  'a new client''s defaults are saved'
);
select lives_ok(
  $$ select update_company_settings('{"delivery_window":{"to":"23:45","from":"00:00"},"daily_report":{"checked_on":"2026-11-29","started_on":"2026-10-29"},"points_rules":{"daily_report_missed":0},"points_enabled":true,"secretary":{"escalate_after_min":3,"actions":[]}}') $$,
  'the pilot''s own values are saved'
);
select lives_ok(
  $$ select update_company_settings('{"delivery_window":{"from":"00:00","to":"24:00"},"secretary":{"escalate_after_min":60},"points_rules":{"quick_accept":1000,"quick_accept_min":240,"on_time":0,"early":1000,"late_on":true,"late":1000,"reactions":{"like":100000,"dislike":0},"daily_report":0,"daily_report_missed":1000},"daily_report":{"enabled":false,"workdays":[1,2,3,4,5,6,7],"holidays":["2026-12-16","2027-01-01","2028-02-29"],"work_start":"00:00","remind_at":"23:59","ask_from":"12:30","started_on":null,"checked_on":"2026-11-30"},"voice_retention":{"closed_days":7,"orphan_days":3650},"departments":{"overdue_days":0}}') $$,
  'the bounds themselves are saved'
);
select lives_ok(
  $$ select update_company_settings('{"departments":{"overdue_days":14},"morning_brief":{"enabled":false},"rating_mode":"full","vocabulary":["Арлан"]}') $$,
  'a patch of a few sections is saved'
);
select lives_ok(
  $$ select set_notify_prefs('{"modes":{"review":"now","declined":"now","questions":"now","messages":"now","unseen":"now","overdue":"digest","secretary":"now","calendar":"now","shop":"now","team":"now"},"unseen_after_min":30,"digest_every":"hour","day_summary_at":null,"quiet":{"on":false,"from":"21:00","to":"08:00","weekends":false},"pass":{"reminders":true,"visitors":true,"vip":false},"meetings":false,"vip":[],"lock_text":"full"}') $$,
  'the default notification prefs are saved'
);
select lives_ok(
  $$ select set_notify_prefs('{"unseen_after_min":240,"day_summary_at":"19:00","quiet":{"on":true,"from":"22:00","to":"07:30","weekends":true}}') $$,
  'and a director''s own'
);
reset role;
select is(
  (select array[c.settings -> 'departments' ->> 'overdue_days', c.settings -> 'delivery_window' ->> 'to', c.settings ->> 'rating_mode']
     from companies c where c.id = '07300000-0000-0000-0000-000000000a00'),
  array['14', '24:00', 'full'],
  'the saved values are there'
);
-- a broken value already stored (only the service could write it now) stops no tick: the window
-- reads as the default, company A is untouched, the tick over all companies runs
set local request.jwt.claims = '{}';
-- from 20261130120000_closures a constraint refuses this write under any role; taken off inside this
-- rolled-back test to show the readers' own guard
alter table companies drop constraint if exists companies_settings_valid;
update companies c set settings = c.settings || '{"delivery_window": {"from": "zz", "to": "8"}}'::jsonb
 where c.id = '07300000-0000-0000-0000-000000000b00';
select is(
  company_settings_problems((select c.settings from companies c where c.id = '07300000-0000-0000-0000-000000000b00')),
  array['delivery_window.from', 'delivery_window.to'],
  'the check names the broken keys'
);
select is(
  next_delivery_slot('07300000-0000-0000-0000-000000000b00', '2026-11-30 17:00+00'),
  '2026-12-01 03:00+00'::timestamptz,
  'company B''s broken window reads as 08:00–21:00'
);
select is(
  next_delivery_slot('07300000-0000-0000-0000-000000000a00', '2026-11-30 17:00+00'),
  null::timestamptz,
  'company A keeps its own window'
);
select lives_ok(
  $$ select unseen_task_alerts_due(now()) $$,
  'the tick over all companies runs past it'
);
select lives_ok(
  $$ insert into notification_deliveries (company_id, user_id, event_kind, meta)
     values ('07300000-0000-0000-0000-000000000b00', '07300000-0000-0000-0000-0000000000b3', 'announcement', '{"title": "x"}') $$,
  'a push of company B is queued past it'
);

select * from finish();
rollback;
