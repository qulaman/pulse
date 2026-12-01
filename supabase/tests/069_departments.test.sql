-- Departments (20261129100000_departments, D-221). The director and the secretary keep the
-- structure through save_department / delete_department and every refusal has its code; an
-- employee named head becomes a manager in his department; a head stays in it while he leads and
-- leads nothing once he is no longer a manager or is switched off; subordinates is the branch
-- under the caller, so a manager reads the tasks and threads of his branch and not of the
-- department next door; another company reads, writes and is told nothing (принцип 6); the wall
-- reads no department; the director and the wall are in none, the secretary and the shopkeeper
-- may be; the ops console keeps departments on a wipe and clears them on a purge.
-- Own fixtures: company A — director 1, secretary 2, employees 3 4 5 7 11, managers 6 8, gone 9,
-- the wall 10 (and 12, added later), shopkeeper 13; company B — director 21, employee 22, manager 23 with «Отдел B»; company C —
-- director 31, manager 32, employee 33 with two departments (the purge); operator 41.
begin;
select plan(123);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create function pg_temp.u(n int) returns uuid language sql immutable as $$
  select ('06900000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.a() returns uuid language sql immutable as $$ select '06900000-0000-0000-0000-00000000000a'::uuid $$;
create function pg_temp.b() returns uuid language sql immutable as $$ select '06900000-0000-0000-0000-00000000000b'::uuid $$;
create function pg_temp.c() returns uuid language sql immutable as $$ select '06900000-0000-0000-0000-00000000000c'::uuid $$;

-- signed in as person n (no session id: a live session, as auth_session_live reads it)
create function pg_temp.login(n int) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true);
end;
$$;

-- department ids by name, read past RLS (copied by pg_temp.remember as the owner)
create temp table t_dep (name text primary key, id uuid not null) on commit drop;
create function pg_temp.remember() returns void language sql as $$
  insert into t_dep (name, id)
  select d.name, d.id from departments d where d.company_id in (pg_temp.a(), pg_temp.b(), pg_temp.c())
  on conflict (name) do update set id = excluded.id
$$;
create function pg_temp.d(p_name text) returns uuid language sql stable as $$
  select t.id from t_dep t where t.name = p_name
$$;

grant all on t_dep to public;
grant execute on all functions in schema pg_temp to public;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  (pg_temp.a(), 'pgtap-069 A', '{}'::jsonb),
  (pg_temp.b(), 'pgtap-069 B', '{}'::jsonb),
  (pg_temp.c(), 'pgtap-069 C', '{}'::jsonb);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', pg_temp.u(x.n), 'authenticated', 'authenticated',
       'pgtap-069-' || x.n || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 21, 22, 23, 31, 32, 33, 41]) as x(n);

insert into profiles (id, company_id, full_name, role, is_active) values
  (pg_temp.u(1),  pg_temp.a(), 'pgtap-069 Директор',  'director',  true),
  (pg_temp.u(2),  pg_temp.a(), 'pgtap-069 Секретарь', 'secretary', true),
  (pg_temp.u(3),  pg_temp.a(), 'Марат pgtap-069',     'employee',  true),
  (pg_temp.u(4),  pg_temp.a(), 'Ерлан pgtap-069',     'employee',  true),
  (pg_temp.u(5),  pg_temp.a(), 'Айгуль pgtap-069',    'employee',  true),
  (pg_temp.u(6),  pg_temp.a(), 'Бекзат pgtap-069',    'manager',   true),
  (pg_temp.u(7),  pg_temp.a(), 'Дана pgtap-069',      'employee',  true),
  (pg_temp.u(8),  pg_temp.a(), 'Нурлан pgtap-069',    'manager',   true),
  (pg_temp.u(9),  pg_temp.a(), 'Ушедший pgtap-069',   'employee',  false),
  (pg_temp.u(10), pg_temp.a(), 'TV Kiosk',            'tv',        true),
  (pg_temp.u(11), pg_temp.a(), 'Свободный pgtap-069', 'employee',  true),
  (pg_temp.u(13), pg_temp.a(), 'Завхоз pgtap-069',    'shopkeeper', true),
  (pg_temp.u(21), pg_temp.b(), 'pgtap-069 Директор B', 'director', true),
  (pg_temp.u(22), pg_temp.b(), 'pgtap-069 Сотрудник B', 'employee', true),
  (pg_temp.u(23), pg_temp.b(), 'pgtap-069 Руководитель B', 'manager', true),
  (pg_temp.u(31), pg_temp.c(), 'pgtap-069 Директор C', 'director', true),
  (pg_temp.u(32), pg_temp.c(), 'pgtap-069 Руководитель C', 'manager', true),
  (pg_temp.u(33), pg_temp.c(), 'pgtap-069 Сотрудник C', 'employee', true);

-- B and C keep their structure the way the migration's owner writes it (auth.uid() is null)
insert into departments (id, company_id, name, head_id) values
  (pg_temp.u(901), pg_temp.b(), 'Отдел B', pg_temp.u(23)),
  (pg_temp.u(931), pg_temp.c(), 'Отдел C', pg_temp.u(32));
insert into departments (id, company_id, name, parent_id) values
  (pg_temp.u(932), pg_temp.c(), 'Подотдел C', pg_temp.u(931));
update profiles set department_id = pg_temp.u(901) where id in (pg_temp.u(22), pg_temp.u(23));
update profiles set department_id = pg_temp.u(931) where id in (pg_temp.u(32), pg_temp.u(33));
select pg_temp.remember();

-- ---------------------------------------------------------------------------
-- 1. The catalog
-- ---------------------------------------------------------------------------
select ok((select c.relrowsecurity from pg_class c where c.oid = 'public.departments'::regclass), 'departments: RLS on');
select is(
  (select string_agg(p.policyname || ' ' || p.cmd || ' ' || p.roles::text, '; ') from pg_policies p
    where p.schemaname = 'public' and p.tablename = 'departments'),
  'departments_select SELECT {authenticated}', 'one policy: reading, for a signed-in user; writes go through the RPCs'
);
select ok(
  not has_function_privilege('authenticated', 'department_tree(uuid)', 'execute')
  and not has_function_privilege('anon', 'department_tree(uuid)', 'execute'),
  'department_tree is internal'
);
select ok(
  has_function_privilege('authenticated', 'save_department(uuid, text, uuid, uuid, uuid)', 'execute')
  and has_function_privilege('authenticated', 'delete_department(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'save_department(uuid, text, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'delete_department(uuid, uuid)', 'execute'),
  'the RPCs are for a signed-in person, not for anon'
);
select ok(
  has_function_privilege('authenticated', 'subordinates(uuid)', 'execute')
  and has_function_privilege('anon', 'subordinates(uuid)', 'execute'),
  'subordinates keeps its grants'
);
select ok(
  exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'departments')
  or not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'profiles'),
  'departments are live where the roster is'
);
select is_empty(
  $$select a.attname
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.conrelid = 'public.departments'::regclass
       and c.confrelid in ('public.companies'::regclass, 'public.profiles'::regclass)
       and not exists (select 1 from pg_index i
                        where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1] and i.indpred is null)$$,
  'the foreign keys of departments to companies and profiles have an index behind them'
);
select ok('departments' = any(ops.export_tables()), 'the export lists departments');

-- ---------------------------------------------------------------------------
-- 2. The director builds the structure; an employee named head becomes a manager
-- ---------------------------------------------------------------------------
select pg_temp.login(1);
select lives_ok(
  $$ select save_department(null, '  Продажи ', pg_temp.u(3), null, pg_temp.u(801)) $$,
  'the director creates a department with a head'
);
reset role;
select pg_temp.remember();
select is((select name from departments where id = pg_temp.d('Продажи')), 'Продажи', 'the name is kept trimmed');
select is((select role::text from profiles where id = pg_temp.u(3)), 'manager', 'the employee named head is a manager now');
select is((select department_id from profiles where id = pg_temp.u(3)), pg_temp.d('Продажи'), 'and is in his department');

select pg_temp.login(1);
select is(
  (save_department(null, 'Другое', null, null, pg_temp.u(801)) -> 'department' ->> 'id')::uuid,
  pg_temp.d('Продажи'), 'a repeat of the request answers with the same department'
);
select is(
  save_department(null, 'Другое', null, null, pg_temp.u(801)) ->> 'duplicate',
  'true', 'and says it is a repeat'
);
select is((select count(*)::int from departments), 1, 'nothing was created twice');

-- a key is its owner's: the director's key in the secretary's hands is a refusal, not his answer
select pg_temp.login(2);
select throws_ok(
  $$ select save_department(null, 'Чужой ключ', null, null, pg_temp.u(801)) $$,
  'P0001', 'forbidden', 'the secretary sending the director''s key is refused'
);
select is((select count(*)::int from departments where name = 'Чужой ключ'), 0, 'and nothing is created by it');
select throws_ok(
  $$ select delete_department(pg_temp.d('Продажи'), pg_temp.u(801)) $$,
  'P0001', 'forbidden', 'nor does the key delete a department'
);
select is((select count(*)::int from departments where id = pg_temp.d('Продажи')), 1, '«Продажи» stays');

-- the secretary keeps the structure too: a department under a department
select lives_ok(
  $$ select save_department(null, 'Опт', pg_temp.u(6), pg_temp.d('Продажи'), pg_temp.u(802)) $$,
  'the secretary creates a department under another one'
);
reset role;
select pg_temp.remember();
select pg_temp.login(1);
select lives_ok($$ select save_department(null, 'Склад', pg_temp.u(8), null) $$, 'a department next door');
select lives_ok($$ select save_department(null, 'Розница', null, pg_temp.d('Опт')) $$, 'a department without a head, two levels down');
reset role;
select pg_temp.remember();
select is(
  (select parent_id from departments where id = pg_temp.d('Розница')), pg_temp.d('Опт'), 'the parent is kept'
);
select is((select head_id from departments where id = pg_temp.d('Розница')), null, '«Без руководителя»');

-- people come in by their cards
select pg_temp.login(1);
select lives_ok(
  $$ update profiles set department_id = pg_temp.d('Продажи') where id in (pg_temp.u(4), pg_temp.u(9)) $$,
  'the director puts people in a department, a switched-off one too'
);
select pg_temp.login(2);
select lives_ok(
  $$ update profiles set department_id = pg_temp.d('Опт') where id = pg_temp.u(5) $$,
  'so does the secretary'
);
select lives_ok(
  $$ update profiles set department_id = pg_temp.d('Склад') where id in (pg_temp.u(7), pg_temp.u(11)) $$,
  'into the department next door'
);

-- ---------------------------------------------------------------------------
-- 3. Every refusal of save_department has its code
-- ---------------------------------------------------------------------------
select pg_temp.login(1);
select throws_ok($$ select save_department(null, '', null, null) $$, 'P0001', 'invalid_name', 'an empty name');
select throws_ok($$ select save_department(null, '   ', null, null) $$, 'P0001', 'invalid_name', 'a name of spaces');
select throws_ok($$ select save_department(null, repeat('я', 61), null, null) $$, 'P0001', 'invalid_name', 'a name longer than 60');
select throws_ok($$ select save_department(null, 'ПРОДАЖИ', null, null) $$, 'P0001', 'name_taken', 'a name the company has, case aside');
select throws_ok(
  $$ select save_department(pg_temp.d('Склад'), ' продажи ', pg_temp.u(8), null) $$,
  'P0001', 'name_taken', 'nor renamed into one'
);
select lives_ok(
  $$ select save_department(pg_temp.d('Склад'), 'Склад', pg_temp.u(8), null) $$,
  'a department written again keeps its own name'
);
select throws_ok($$ select save_department(null, 'Новый', pg_temp.u(2), null) $$, 'P0001', 'head_role', 'the secretary heads nothing');
select throws_ok($$ select save_department(null, 'Новый', pg_temp.u(1), null) $$, 'P0001', 'head_role', 'nor the director');
select throws_ok($$ select save_department(null, 'Новый', pg_temp.u(10), null) $$, 'P0001', 'head_role', 'nor the wall');
select throws_ok($$ select save_department(null, 'Новый', pg_temp.u(9), null) $$, 'P0001', 'head_role', 'nor a person switched off');
select throws_ok($$ select save_department(null, 'Новый', pg_temp.u(22), null) $$, 'P0001', 'head_role', 'nor a person of another company');
select throws_ok($$ select save_department(null, 'Новый', pg_temp.u(13), null) $$, 'P0001', 'head_role', 'nor the shopkeeper');
select throws_ok($$ select save_department(null, 'Новый', pg_temp.u(3), null) $$, 'P0001', 'head_taken', 'one person leads one department');
select throws_ok(
  $$ select save_department(pg_temp.d('Склад'), 'Склад', pg_temp.u(6), null) $$,
  'P0001', 'head_taken', 'nor is a head taken from another department'
);
select throws_ok(
  $$ select save_department(pg_temp.d('Продажи'), 'Продажи', pg_temp.u(3), pg_temp.d('Продажи')) $$,
  'P0001', 'cycle', 'a department is not its own parent'
);
select throws_ok(
  $$ select save_department(pg_temp.d('Продажи'), 'Продажи', pg_temp.u(3), pg_temp.d('Розница')) $$,
  'P0001', 'cycle', 'nor goes under a department below it'
);
select throws_ok(
  $$ select save_department(gen_random_uuid(), 'Новый', null, null) $$,
  'P0001', 'department_not_found', 'a department that is not there'
);
select throws_ok(
  $$ select save_department(pg_temp.d('Отдел B'), 'Новый', null, null) $$,
  'P0001', 'department_not_found', 'another company''s department is not there for A'
);
select throws_ok(
  $$ select save_department(null, 'Новый', null, pg_temp.d('Отдел B')) $$,
  'P0001', 'department_not_found', 'nor as a parent'
);
select throws_ok($$ select delete_department(pg_temp.d('Отдел B')) $$, 'P0001', 'department_not_found', 'nor to delete');

-- the direct way is shut: no write grant, no write policy
select throws_ok(
  $$ insert into departments (company_id, name) values (pg_temp.a(), 'Напрямую') $$,
  '42501', null, 'nobody inserts a department past the RPC'
);
select throws_ok(
  $$ update departments set name = 'Напрямую' where id = pg_temp.d('Продажи') $$,
  '42501', null, 'nor updates one'
);
select throws_ok(
  $$ delete from departments where id = pg_temp.d('Продажи') $$,
  '42501', null, 'nor deletes one'
);

-- only the director and the secretary
select pg_temp.login(4);
select throws_ok($$ select save_department(null, 'Свой', null, null) $$, 'P0001', 'forbidden', 'an employee keeps no structure');
select throws_ok($$ select delete_department(pg_temp.d('Склад')) $$, 'P0001', 'forbidden', 'nor deletes a department');
select pg_temp.login(3);
select throws_ok(
  $$ select save_department(pg_temp.d('Продажи'), 'Продажи', pg_temp.u(3), null) $$,
  'P0001', 'forbidden', 'a manager does not write even his own department'
);
-- a group under his own he may remove (D-229, 073_head_rights); his own department he may not
select throws_ok($$ select delete_department(pg_temp.d('Продажи')) $$, 'P0001', 'forbidden', 'nor deletes his own');
select pg_temp.login(10);
select throws_ok($$ select save_department(null, 'Стена', null, null) $$, 'P0001', 'forbidden', 'the wall writes nothing');
select pg_temp.login(9);
select throws_ok($$ select save_department(null, 'Ушёл', null, null) $$, 'P0001', 'forbidden', 'a switched-off person has no role');
select pg_temp.login(41);
select throws_ok($$ select save_department(null, 'Никто', null, null) $$, 'P0001', 'forbidden', 'nor an account without a profile');

-- ---------------------------------------------------------------------------
-- 4. Reading: the company, the wall excepted; another company reads nothing
-- ---------------------------------------------------------------------------
select pg_temp.login(4);
select is((select count(*)::int from departments), 4, 'an employee reads the departments of his company');
select pg_temp.login(21);
select is((select count(*)::int from departments where company_id = pg_temp.a()), 0, 'B reads none of A');
select is((select count(*)::int from departments), 1, 'B reads its own');
select pg_temp.login(10);
select is((select count(*)::int from departments), 0, 'the wall reads no department');
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from departments), 0, 'nor does a visitor without a session');

-- ---------------------------------------------------------------------------
-- 5. Another company writes nothing of A's
-- ---------------------------------------------------------------------------
select pg_temp.login(21);
select throws_ok(
  $$ select save_department(pg_temp.d('Продажи'), 'Взлом', null, null) $$,
  'P0001', 'department_not_found', 'B cannot write A''s department'
);
select throws_ok($$ select delete_department(pg_temp.d('Продажи')) $$, 'P0001', 'department_not_found', 'nor delete it');
select throws_ok($$ select save_department(null, 'Чужой глава', pg_temp.u(4), null) $$, 'P0001', 'head_role', 'nor make A''s person a head');
select throws_ok($$ select save_department(null, 'Под чужим', null, pg_temp.d('Продажи')) $$, 'P0001', 'department_not_found', 'nor hang under A''s department');
select throws_ok(
  $$ update profiles set department_id = pg_temp.d('Продажи') where id = pg_temp.u(22) $$,
  'P0001', 'forbidden_field_update', 'nor put his person in A''s department'
);
select pg_temp.login(1);
select throws_ok(
  $$ update profiles set department_id = pg_temp.d('Отдел B') where id = pg_temp.u(11) $$,
  'P0001', 'forbidden_field_update', 'and A cannot put a person in B''s department'
);

-- ---------------------------------------------------------------------------
-- 6. The department on a card is guarded as the role is; a head stays in his department
-- ---------------------------------------------------------------------------
select pg_temp.login(4);
select throws_ok(
  $$ update profiles set department_id = pg_temp.d('Склад') where id = pg_temp.u(4) $$,
  'P0001', 'forbidden_field_update', 'an employee does not move himself'
);
select throws_ok($$ update profiles set position = 'pgtap-069 продавец' where id = pg_temp.u(4) $$,
                 'P0001', 'forbidden_field_update', 'nor writes his own card: the director, the secretary and his head keep it (D-229)');
select pg_temp.login(3);
select throws_ok(
  $$ update profiles set department_id = pg_temp.d('Склад') where id = pg_temp.u(3) $$,
  'P0001', null, 'nor does a head move himself'
);
select pg_temp.login(2);
select lives_ok(
  $$ update profiles set department_id = pg_temp.d('Продажи') where id = pg_temp.u(1) $$,
  'the secretary''s edit of the director''s card…'
);
select is((select department_id from profiles where id = pg_temp.u(1)), null, '…moves nothing: the director is not hers');
select pg_temp.login(1);
select throws_ok(
  $$ update profiles set department_id = pg_temp.d('Склад') where id = pg_temp.u(3) $$,
  'P0001', 'head_stays', 'the director does not move a head out of his department by the card'
);
select pg_temp.login(2);
select throws_ok(
  $$ update profiles set department_id = null where id = pg_temp.u(6) $$,
  'P0001', 'head_stays', 'nor does the secretary take one out'
);
select lives_ok(
  $$ update profiles set position = 'pgtap-069 глава опта' where id = pg_temp.u(6) $$,
  'the rest of a head''s card is edited as before'
);
-- a person of another department named head goes into his new one
select pg_temp.login(1);
select lives_ok($$ select save_department(null, 'Логистика', pg_temp.u(7), null) $$, 'a person of «Склад» named head of a new department');
reset role;
select pg_temp.remember();
select is((select department_id from profiles where id = pg_temp.u(7)), pg_temp.d('Логистика'), 'goes into it');
select is((select role::text from profiles where id = pg_temp.u(7)), 'manager', 'as a manager');

-- the director is the root of the tree and the wall is no person: neither is in a department;
-- nor is the secretary (20261202100000); the shopkeeper may be
select pg_temp.login(1);
select lives_ok(
  $$ update profiles set department_id = pg_temp.d('Склад') where id = pg_temp.u(1) $$,
  'the director''s own card asks for «Склад»…'
);
select is((select department_id from profiles where id = pg_temp.u(1)), null, '…and he stays in no department: the root');
select lives_ok(
  $$ update profiles set department_id = pg_temp.d('Склад') where id = pg_temp.u(10) $$,
  'the wall''s card asks for one…'
);
select is((select department_id from profiles where id = pg_temp.u(10)), null, '…and it stays in none');
select lives_ok(
  $$ update profiles set department_id = pg_temp.d('Склад') where id in (pg_temp.u(2), pg_temp.u(13)) $$,
  'the secretary and the shopkeeper are put in «Склад»'
);
select is(
  (select count(*)::int from profiles where id in (pg_temp.u(2), pg_temp.u(13)) and department_id = pg_temp.d('Склад')),
  1, 'the shopkeeper is in it, the secretary stays in none'
);
reset role;
insert into profiles (id, company_id, full_name, role, department_id) values
  (pg_temp.u(12), pg_temp.a(), 'TV Kiosk 2', 'tv', pg_temp.d('Склад'));
select is((select department_id from profiles where id = pg_temp.u(12)), null, 'a wall added with a department is in none');

-- ---------------------------------------------------------------------------
-- 7. subordinates: the branch under the caller
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{}', true);
insert into tasks (id, company_id, author_id, assignee_id, title, status) values
  (pg_temp.u(601), pg_temp.a(), pg_temp.u(1), pg_temp.u(4), 'pgtap-069 задача Продаж', 'sent'),
  (pg_temp.u(602), pg_temp.a(), pg_temp.u(1), pg_temp.u(5), 'pgtap-069 задача Опта', 'sent'),
  (pg_temp.u(603), pg_temp.a(), pg_temp.u(1), pg_temp.u(7), 'pgtap-069 задача Логистики', 'sent'),
  (pg_temp.u(604), pg_temp.a(), pg_temp.u(1), pg_temp.u(8), 'pgtap-069 задача Склада', 'sent'),
  (pg_temp.u(606), pg_temp.a(), pg_temp.u(1), pg_temp.u(6), 'pgtap-069 задача главы Опта', 'sent'),
  (pg_temp.u(605), pg_temp.b(), pg_temp.u(21), pg_temp.u(22), 'pgtap-069 задача B', 'sent');
insert into task_messages (company_id, task_id, sender_id, type, content) values
  (pg_temp.a(), pg_temp.u(601), pg_temp.u(1), 'text', 'pgtap-069 слово в Продажах'),
  (pg_temp.a(), pg_temp.u(603), pg_temp.u(1), 'text', 'pgtap-069 слово в Логистике');

select pg_temp.login(3);
select set_eq(
  $$ select subordinates(pg_temp.u(3)) $$,
  $$ values (pg_temp.u(4)), (pg_temp.u(9)), (pg_temp.u(6)), (pg_temp.u(5)) $$,
  'the branch: his people, the switched-off among them, and the department under his — never himself'
);
select set_eq(
  $$ select id from tasks where title like 'pgtap-069 %' $$,
  $$ values (pg_temp.u(601)), (pg_temp.u(602)), (pg_temp.u(606)) $$,
  'the head reads the tasks of his branch, not of the departments next door nor of B'
);
select is(
  (select count(*)::int from task_messages where task_id = pg_temp.u(601) and content like 'pgtap-069 %'), 1,
  'reads the thread of his person'
);
select is(
  (select count(*)::int from task_messages where task_id = pg_temp.u(603)), 0, 'not the thread of a neighbour''s person'
);
select is((select count(*)::int from subordinates(pg_temp.u(23))), 0, 'B''s head is not listed to A');
select pg_temp.login(6);
select set_eq($$ select subordinates(pg_temp.u(6)) $$, $$ values (pg_temp.u(5)) $$, 'a head lower down: his own department only');
select pg_temp.login(21);
select is((select count(*)::int from subordinates(pg_temp.u(3))), 0, 'another company is told nothing about A''s branch');
select pg_temp.login(1);
select is((select count(*)::int from subordinates(pg_temp.u(11))), 0, 'a person who leads nothing has nobody');

-- ---------------------------------------------------------------------------
-- 8. A head who stops being a manager, or is switched off, leads nothing
-- ---------------------------------------------------------------------------
select pg_temp.login(1);
select lives_ok($$ update profiles set role = 'employee' where id = pg_temp.u(8) $$, 'the director makes the head of «Склад» an employee');
reset role;
select is((select head_id from departments where id = pg_temp.d('Склад')), null, '«Склад» is without a head');
select is((select department_id from profiles where id = pg_temp.u(8)), pg_temp.d('Склад'), 'he stays in it');
select pg_temp.login(2);
select lives_ok($$ update profiles set is_active = false where id = pg_temp.u(6) $$, 'the secretary switches the head of «Опт» off');
reset role;
select is((select head_id from departments where id = pg_temp.d('Опт')), null, '«Опт» is without a head');
select pg_temp.login(1);
select lives_ok(
  $$ update profiles set role = 'employee', department_id = pg_temp.d('Продажи') where id = pg_temp.u(7) $$,
  'an edit that ends a head''s lead may move him in the same go'
);
reset role;
select is((select head_id from departments where id = pg_temp.d('Логистика')), null, '«Логистика» is without a head');
select is((select department_id from profiles where id = pg_temp.u(7)), pg_temp.d('Продажи'), 'and he is in «Продажи»');

-- the head taken off by save_department stays in the department; leading nothing, an employee (D-229)
select pg_temp.login(1);
select lives_ok($$ select save_department(pg_temp.d('Продажи'), 'Продажи', null, null) $$, '«Продажи» without a head');
reset role;
select is(
  (select role::text || ' ' || (department_id = pg_temp.d('Продажи'))::text from profiles where id = pg_temp.u(3)),
  'employee true', 'Марат stays in «Продажи», an employee again'
);
select pg_temp.login(1);
select lives_ok($$ select save_department(pg_temp.d('Продажи'), 'Продажи', pg_temp.u(3), null) $$, 'and leads it again');

-- ---------------------------------------------------------------------------
-- 9. delete_department: a group's people go up, a top department's stay without one; the departments
--    under it go up
-- ---------------------------------------------------------------------------
-- the secretary asked into a department stays in none (20261202100000), and deletes it
select lives_ok($$ update profiles set department_id = pg_temp.d('Опт') where id = pg_temp.u(2) $$, 'the director puts the secretary in «Опт» — she stays in none');
select pg_temp.login(2);
select is(
  delete_department(pg_temp.d('Опт'), pg_temp.u(803)) - 'department_id',
  '{"people": 2, "children": 1, "duplicate": false}'::jsonb, 'the secretary deletes «Опт»: two people, one department under it'
);
select is(
  delete_department(pg_temp.d('Опт'), pg_temp.u(803)) ->> 'duplicate', 'true', 'a repeat of the request is a repeat, not a refusal'
);
select throws_ok($$ select delete_department(pg_temp.d('Опт')) $$, 'P0001', 'department_not_found', 'a new request finds it gone');
reset role;
select is(
  (select count(*)::int from profiles
    where (id = pg_temp.u(2) and department_id is null)
       or (id in (pg_temp.u(5), pg_temp.u(6)) and department_id = pg_temp.d('Продажи'))),
  3, 'the group''s people go to «Продажи», the department above, whoever removes it (D-245); the secretary is in none'
);
select is((select parent_id from departments where id = pg_temp.d('Розница')), pg_temp.d('Продажи'), '«Розница» goes to the parent of «Опт»');
select pg_temp.login(3);
select set_eq(
  $$ select subordinates(pg_temp.u(3)) $$,
  $$ values (pg_temp.u(4)), (pg_temp.u(9)), (pg_temp.u(7)), (pg_temp.u(5)), (pg_temp.u(6)) $$,
  'the branch of «Продажи» is what is left in it and the people of «Опт»'
);
select pg_temp.login(1);
select lives_ok($$ select delete_department(pg_temp.d('Продажи')) $$, 'the director deletes «Продажи» with its head in it');
reset role;
select is((select parent_id from departments where id = pg_temp.d('Розница')), null, '«Розница» goes to the top');
select is(
  (select role::text || ' ' || coalesce(department_id::text, 'none') from profiles where id = pg_temp.u(3)),
  'employee none', 'its head, without a department, leads nothing: an employee again (D-229)'
);

-- a person of a department made director leaves it, without a refusal
select pg_temp.login(1);
select lives_ok($$ update profiles set role = 'director' where id = pg_temp.u(11) $$, 'a person of «Склад» is made director');
select is((select department_id from profiles where id = pg_temp.u(11)), null, 'and is in no department');
reset role;

-- ---------------------------------------------------------------------------
-- 10. The ops console: a wipe keeps the structure, a purge clears it
-- ---------------------------------------------------------------------------
insert into ops.operators (user_id, note) values (pg_temp.u(41), 'pgtap-069');
insert into ops.exports (company_id, operator_id, finished_at) values (pg_temp.c(), pg_temp.u(41), now());
insert into ops.tickets (id, operator_id, session_id, action, company_id, reason, client_request_id) values
  (pg_temp.u(701), pg_temp.u(41), pg_temp.u(741), 'wipe_activity', pg_temp.a(), 'pgtap-069 причина', pg_temp.u(711)),
  (pg_temp.u(702), pg_temp.u(41), pg_temp.u(741), 'purge_company', pg_temp.c(), 'pgtap-069 причина', pg_temp.u(712));
create temp table t_kept on commit drop as
  select count(*)::int as n from departments where company_id = pg_temp.a();

set local role service_role;
set local request.jwt.claims = '{"role":"service_role"}';
select lives_ok($$ select ops_wipe_activity(pg_temp.u(701), pg_temp.a(), 'pgtap-069 A') $$, 'the wipe of A goes through');
select lives_ok(
  $$ select ops_purge_company(pg_temp.u(702), pg_temp.c(), 'pgtap-069 C') $$,
  'the purge of C goes through: its head and its departments point at each other'
);
reset role;
select is(
  (select count(*)::int from departments where company_id = pg_temp.a()), (select n from t_kept),
  'the wipe keeps the departments, as it keeps the people'
);
select is(
  (select count(*)::int from departments where id in (pg_temp.u(931), pg_temp.u(932))), 0, 'the purge leaves no department of C'
);
select is((select count(*)::int from departments where company_id = pg_temp.b()), 1, 'B is untouched');

-- a circle of parents nobody can write through save_department: the tree still ends
insert into departments (id, company_id, name) values
  (pg_temp.u(951), pg_temp.b(), 'Круг 1'), (pg_temp.u(952), pg_temp.b(), 'Круг 2');
update departments set parent_id = pg_temp.u(952) where id = pg_temp.u(951);
update departments set parent_id = pg_temp.u(951) where id = pg_temp.u(952);
select set_eq(
  $$ select department_tree(pg_temp.u(951)) $$, $$ values (pg_temp.u(951)), (pg_temp.u(952)) $$,
  'department_tree ends on a circle of parents'
);

select * from finish();
rollback;
