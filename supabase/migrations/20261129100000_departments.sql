-- Departments (D-221): a manager leads a department, his people are in it, a department may sit
-- under another one, and the manager sees the whole branch below him. «Подчиняется» on a card
-- follows from the department; profiles.manager_id is read and written by nobody any more.
--   1. departments          — the table, its indexes, RLS (read by the company, written by RPCs
--                             only), the realtime publication
--   2. profiles.department_id, manager_id deprecated
--   3. department_tree      — a department and all below it (internal)
--   4. subordinates         — the same signature and grants, the people of the caller's branch.
--                             Body before — 20261124090000_tenant_guards.sql:158
--   5. profiles_guard       — department_id is guarded as role and manager_id are; a department
--                             is of the card's company; a head stays in his department.
--                             Body before — 20261124090000_tenant_guards.sql:22
--   6. profiles_head_off    — a head who stops being a manager or is switched off leaves the
--                             department without a head; profiles_department_fit — the director
--                             and the wall are in no department
--   7. save_department, delete_department
--   8. the ops console      — the export lists departments; the purge clears them before the
--                             people (profiles.department_id and departments.head_id point at
--                             each other). Bodies before — 20261104130000_ops_console.sql:327 and
--                             :1224. The wipe keeps departments as it keeps people: nothing to change
--   9. data                 — every active manager with people of his own gets a department;
--                             then manager_id is emptied everywhere
-- New functions start closed (20261124120000): each grant below is the function's own.

-- ---------------------------------------------------------------------------
-- 1. departments
-- ---------------------------------------------------------------------------
create table departments (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies,
  name       text not null,
  head_id    uuid references profiles on delete set null,
  parent_id  uuid references departments on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint departments_name_check check (name = btrim(name) and char_length(name) between 1 and 60),
  constraint departments_parent_check check (parent_id is distinct from id),
  -- one person leads one department; NULLs are distinct, so a department without a head is no clash
  constraint departments_head_key unique (head_id)
);

comment on table departments is 'D-221: written only by save_department / delete_department; the head is one of its people (profiles.department_id)';

-- the company first: the foreign key to companies has its index in it (20261124171000_fk_indexes)
create unique index departments_company_name_key on departments (company_id, lower(btrim(name)));
create index departments_parent_idx on departments (parent_id) where parent_id is not null;

create trigger trg_departments_updated_at
  before update on departments
  for each row execute function moddatetime(updated_at);

alter table departments enable row level security;

-- read: the company, the wall excepted; no write policy — the RPCs below run as definer
create policy departments_select on departments for select to authenticated
  using (company_id = (select auth_company_id()) and (select auth_role()) <> 'tv');

revoke insert, update, delete, truncate on departments from anon, authenticated;

-- the roster is live (20260923235500_profiles_realtime): its departments are too
do $$
begin
  if exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles'
  ) and not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'departments'
  ) then
    alter publication supabase_realtime add table departments;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- 2. profiles.department_id
-- ---------------------------------------------------------------------------
alter table profiles add column department_id uuid references departments on delete set null;
create index profiles_department_idx on profiles (department_id) where department_id is not null;

comment on column profiles.department_id is 'D-221: guarded as role is (profiles_guard); a head is in his own department';
comment on column profiles.manager_id is 'deprecated by departments (D-221)';

-- ---------------------------------------------------------------------------
-- 3. A department and every department below it. UNION, not UNION ALL: a circle of parents
--    (save_department refuses one, nothing else writes the table) would still end
-- ---------------------------------------------------------------------------
create function department_tree(p_root uuid) returns setof uuid
language sql stable security definer set search_path = public
as $fn$
  with recursive tree (id, company_id) as (
    select d.id, d.company_id from departments d where d.id = p_root
    union
    select c.id, c.company_id
      from departments c
      join tree t on c.parent_id = t.id and c.company_id = t.company_id
  )
  select tree.id from tree
$fn$;

revoke execute on function department_tree(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. subordinates: the people of the department mgr leads and of every department under it,
--    not mgr himself; switched-off people stay in (their tasks are history the manager sees).
--    The task and message policies ask it about the caller, once per query; the caller's company
--    only, as before. Same signature, so the grants stay (anon included: 20261124090000 §6)
-- ---------------------------------------------------------------------------
create or replace function subordinates(mgr uuid) returns setof uuid
language sql stable security definer set search_path = public
as $$
  select p.id
    from departments d
    cross join lateral department_tree(d.id) t(id)
    join profiles p on p.department_id = t.id and p.company_id = d.company_id
   where d.head_id = mgr
     and d.company_id = (select auth_company_id())
     and p.id <> mgr
$$;

-- ---------------------------------------------------------------------------
-- 5. profiles_guard: the body of 20261124090000_tenant_guards.sql, plus the department
-- ---------------------------------------------------------------------------
create or replace function profiles_guard() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_role  text;
  v_probe profiles;
begin
  if auth.uid() is null then
    return new;                                            -- service role / cron
  end if;

  -- a department that is gone takes its people off by its own foreign key (on delete set null):
  -- that is no edit of a card, whoever removed the department — a director in it included (D-221)
  if old.department_id is not null and new.department_id is null
     and not exists (select 1 from departments d where d.id = old.department_id) then
    v_probe := new;
    v_probe.department_id := old.department_id;
    if v_probe is not distinct from old then
      return new;
    end if;
  end if;

  -- a card stays in its company whoever edits it: a director moving his own card would become
  -- the director of another company (the ops console moves nothing — it runs as the service role)
  if new.company_id is distinct from old.company_id then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  -- a manager is somebody of the same company
  if new.manager_id is distinct from old.manager_id and new.manager_id is not null
     and not exists (select 1 from profiles m where m.id = new.manager_id and m.company_id = new.company_id) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  -- a department is one of the same company (D-221)
  if new.department_id is distinct from old.department_id and new.department_id is not null
     and not exists (select 1 from departments d where d.id = new.department_id and d.company_id = new.company_id) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  -- the head of a department is one of its people while he leads it: another department for him
  -- is a new head there (save_department), not an edit of his card. An edit that ends his lead —
  -- another role, switched off — takes him off the department (profiles_head_off) and may move him
  if new.department_id is distinct from old.department_id
     and new.role = 'manager' and new.is_active
     and exists (select 1 from departments d where d.head_id = new.id and d.id is distinct from new.department_id) then
    raise exception 'head_stays' using errcode = 'P0001';
  end if;

  v_role := auth_role();
  if v_role = 'director' then
    return new;
  end if;

  -- the secretary manages the roster: role, activity, manager and department of anyone but a
  -- director; nobody becomes a director by her hand
  if v_role = 'secretary' and old.id <> auth.uid() then
    if old.role = 'director'
       or new.role = 'director'
       or new.company_id        is distinct from old.company_id
       or new.streak_count      is distinct from old.streak_count
       or new.streak_updated_at is distinct from old.streak_updated_at then
      raise exception 'forbidden_field_update' using errcode = 'P0001';
    end if;
    return new;
  end if;

  if new.role              is distinct from old.role
     or new.company_id     is distinct from old.company_id
     or new.is_active      is distinct from old.is_active
     or new.manager_id     is distinct from old.manager_id
     or new.department_id  is distinct from old.department_id
     -- the streak is a trigger's: tasks_points writes the assignee's streak as the one who accepted
     -- the work, and a manager accepts his department's work now (D-222). From inside a trigger
     -- (depth > 1) it may change; a direct write of a card runs at depth 1 and is refused
     or (pg_trigger_depth() < 2
         and (new.streak_count      is distinct from old.streak_count
              or new.streak_updated_at is distinct from old.streak_updated_at)) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;

  -- the secretary keeps her own card too (canEditPerson); an employee does not put a picture of
  -- their choosing on the wall through their own row
  if v_role is distinct from 'secretary' and new.avatar_url is distinct from old.avatar_url then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. A head who is no longer a manager, or is switched off, leads nothing: the department stays
--    «Без руководителя», he stays in it (his card says where he is)
-- ---------------------------------------------------------------------------
create function profiles_head_off() returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  update departments d set head_id = null where d.head_id = new.id;
  return null;
end;
$fn$;

revoke execute on function profiles_head_off() from public, anon, authenticated;

create trigger trg_profiles_head_off
  after update of role, is_active on profiles
  for each row
  when (new.role is distinct from 'manager' or not new.is_active)
  execute function profiles_head_off();

-- The director is the root of the tree and the wall is no person: neither is in a department.
-- Not a refusal — a person of a department made director simply leaves it. A trigger of its own,
-- not a line of profiles_guard: it holds on insert and under the service role too (the ops
-- console's change of director), where the guard lets everything by. Its name sorts before
-- trg_profiles_guard, so the guard sees the department already taken off
create function profiles_department_fit() returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  new.department_id := null;
  return new;
end;
$fn$;

revoke execute on function profiles_department_fit() from public, anon, authenticated;

create trigger trg_profiles_department_fit
  before insert or update of role, department_id on profiles
  for each row
  when (new.role in ('director', 'tv') and new.department_id is not null)
  execute function profiles_department_fit();

-- ---------------------------------------------------------------------------
-- 7. The RPCs: the director and the secretary keep the structure
-- ---------------------------------------------------------------------------
-- save_department writes a department whole: a new one (p_id null) or the one named.
-- - forbidden: not the director or the secretary (a NULL role fails closed)
-- - department_not_found: the department, or its parent, is not of the caller's company
-- - invalid_name: empty or longer than 60; name_taken: the same name in the company, case aside
-- - head_role: the head is not an active person of the company with the role employee or manager;
--   head_taken: he leads another department. An employee named head becomes a manager (one act,
--   not two), and the head is in his department. A head taken off stays in it as a manager
-- - cycle: the parent is the department itself or one below it
create function save_department(
  p_id              uuid,
  p_name            text,
  p_head_id         uuid,
  p_parent_id       uuid,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid    uuid := client_request_id;
  v_company uuid := auth_company_id();
  v_user    uuid := auth.uid();
  v_name    text := btrim(coalesce(p_name, ''));
  v_dep     departments;
  v_head    profiles;
  v_key     text;
  v_result  jsonb;
begin
  if coalesce(auth_role(), '') not in ('director', 'secretary') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- one structure change of a company at a time, till the transaction ends: two saves at once
  -- (A under B, B under A) would each pass the cycle check on the tree as it was and make a circle
  -- together; row locks cannot hold that, the rows they read are not the rows they write
  perform pg_advisory_xact_lock(hashtextextended('departments:' || v_company::text, 0));

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      -- a key is its owner's: somebody else of the company sending the same key gets a refusal,
      -- never the answer stored for another person
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid and b.user_id = v_user;
      if not found then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  if p_id is not null then
    select * into v_dep from departments d where d.id = p_id and d.company_id = v_company for update;
    if not found then
      raise exception 'department_not_found' using errcode = 'P0001';
    end if;
  end if;

  if v_name = '' or char_length(v_name) > 60 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if exists (select 1 from departments d
              where d.company_id = v_company and lower(btrim(d.name)) = lower(v_name)
                and d.id is distinct from p_id) then
    raise exception 'name_taken' using errcode = 'P0001';
  end if;

  if p_head_id is not null then
    select * into v_head from profiles p where p.id = p_head_id and p.company_id = v_company for update;
    if not found or not v_head.is_active or v_head.role not in ('employee', 'manager') then
      raise exception 'head_role' using errcode = 'P0001';
    end if;
    if exists (select 1 from departments d where d.head_id = p_head_id and d.id is distinct from p_id) then
      raise exception 'head_taken' using errcode = 'P0001';
    end if;
  end if;

  if p_parent_id is not null then
    if not exists (select 1 from departments d where d.id = p_parent_id and d.company_id = v_company) then
      raise exception 'department_not_found' using errcode = 'P0001';
    end if;
    if p_id is not null and exists (select 1 from department_tree(p_id) t(id) where t.id = p_parent_id) then
      raise exception 'cycle' using errcode = 'P0001';
    end if;
  end if;

  -- two hands at once: the unique indexes decide, in the same words as the checks above
  begin
    if p_id is null then
      insert into departments (company_id, name, head_id, parent_id)
      values (v_company, v_name, p_head_id, p_parent_id)
      returning * into v_dep;
    else
      update departments d
         set name = v_name, head_id = p_head_id, parent_id = p_parent_id
       where d.id = p_id
      returning * into v_dep;
    end if;
  exception when unique_violation then
    get stacked diagnostics v_key = constraint_name;
    if v_key = 'departments_head_key' then
      raise exception 'head_taken' using errcode = 'P0001';
    end if;
    raise exception 'name_taken' using errcode = 'P0001';
  end;

  -- the head leads from inside: in this department, a manager. The department names him already,
  -- so profiles_guard lets him in (head_stays holds him to this one)
  if p_head_id is not null and (v_head.role <> 'manager' or v_head.department_id is distinct from v_dep.id) then
    update profiles p set role = 'manager', department_id = v_dep.id where p.id = p_head_id;
  end if;

  v_result := jsonb_build_object('department', to_jsonb(v_dep));
  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

revoke execute on function save_department(uuid, text, uuid, uuid, uuid) from public, anon;
grant execute on function save_department(uuid, text, uuid, uuid, uuid) to authenticated;

-- delete_department: the people stay without a department, the departments under it go to its
-- parent (or to the top). forbidden and department_not_found as save_department says them
create function delete_department(p_id uuid, client_request_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid     uuid := client_request_id;
  v_company  uuid := auth_company_id();
  v_user     uuid := auth.uid();
  v_dep      departments;
  v_people   int;
  v_children int;
  v_result   jsonb;
begin
  if coalesce(auth_role(), '') not in ('director', 'secretary') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- the same lock as save_department: a department moved up while another one is saved under it
  -- would let the cycle check read a tree that is about to change
  perform pg_advisory_xact_lock(hashtextextended('departments:' || v_company::text, 0));

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      -- a key is its owner's: somebody else of the company sending the same key gets a refusal,
      -- never the answer stored for another person
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid and b.user_id = v_user;
      if not found then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  select * into v_dep from departments d where d.id = p_id and d.company_id = v_company for update;
  if not found then
    raise exception 'department_not_found' using errcode = 'P0001';
  end if;

  select count(*)::int into v_people from profiles p where p.department_id = p_id;

  -- the head leads nothing first; the departments under it move one level up
  update departments d set head_id = null where d.id = p_id and d.head_id is not null;
  update departments d set parent_id = v_dep.parent_id where d.parent_id = p_id;
  get diagnostics v_children = row_count;

  -- the people leave by the foreign key (on delete set null): profiles_guard lets a gone
  -- department go, whose ever card it was
  delete from departments d where d.id = p_id;

  v_result := jsonb_build_object('department_id', p_id, 'people', v_people, 'children', v_children);
  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

revoke execute on function delete_department(uuid, uuid) from public, anon;
grant execute on function delete_department(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. The ops console
-- ---------------------------------------------------------------------------
-- The export's white list: the body of 20261104130000_ops_console.sql, plus departments.
-- lib/ops/db.ts OPS_EXPORT_TABLES repeats it word for word
create or replace function ops.export_tables() returns text[]
language sql immutable security definer set search_path = public
as $fn$
  select array[
    'companies', 'profiles', 'departments', 'tasks', 'task_messages', 'task_reactions', 'task_reads',
    'announcements', 'announcement_acks', 'events', 'event_participants', 'errands', 'visits',
    'recurrence_rules', 'inbox_items', 'ingest_batches', 'ai_logs', 'daily_reports',
    'point_transactions', 'point_disputes', 'ether_events', 'shop_items', 'orders', 'reminders',
    'tv_state', 'tv_events', 'voice_kept', 'notification_prefs'
  ]::text[];
$fn$;

-- The purge: the body of 20261104130000_ops_console.sql, plus departments — after the tasks that
-- name them, before the people they name (their head) and who name them (their department)
create or replace function public.ops_purge_company(p_ticket uuid, p_company uuid, p_confirm_name text) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_ticket ops.tickets;
  v_name   text;
  v_before jsonb;
  v_left   jsonb;
  v_files  int;
  v_people uuid[];
  v_result jsonb;
begin
  v_ticket := ops.take(p_ticket, 'purge_company', p_company);

  select c.name into v_name from companies c where c.id = p_company for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if p_confirm_name is distinct from v_name then
    raise exception 'confirm_mismatch' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from ops.exports e
     where e.company_id = p_company and e.finished_at > now() - interval '24 hours'
  ) then
    raise exception 'export_required' using errcode = 'P0001';
  end if;

  v_files := ops.queue_files(p_company, null, false);
  select coalesce(array_agg(p.id), '{}') into v_people from profiles p where p.company_id = p_company;
  v_before := ops.table_counts(p_company);

  delete from tv_state s where s.company_id = p_company;

  perform ops.clear_rows(p_company, array[
    'notification_deliveries', 'push_subscriptions', 'notification_prefs', 'login_codes', 'voice_kept',
    'tv_events', 'reminders',
    'ether_events', 'point_disputes', 'point_transactions', 'daily_reports',
    'orders', 'shop_items',
    'mind_boards', 'notes',
    'announcements',
    'tasks',
    'departments',
    'events', 'errands', 'visits', 'recurrence_rules', 'inbox_items', 'ai_logs', 'ingest_batches'
  ]);

  delete from profiles p where p.company_id = p_company;
  delete from auth.users u where u.id = any(v_people);
  delete from ops.company_requests r where r.director_id = any(v_people) or r.tv_id = any(v_people);
  delete from companies c where c.id = p_company;

  v_left := ops.table_counts(p_company);
  if exists (select 1 from jsonb_each(v_left) l where l.value::text::bigint <> 0) then
    raise exception 'purge_incomplete' using errcode = 'P0001', detail = v_left::text;
  end if;

  v_result := jsonb_build_object('rows', ops.rows_taken(v_before, v_left), 'files_queued', v_files);
  perform ops.log(v_ticket, v_result, v_name);
  return v_result;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 9. Data: every active manager with people of his own (manager_id) leads «Отдел · Имя», he and
--    those people are in it. A name the company has already gets the full name, then a number.
--    A head who answered to another head keeps being seen by him: his department sits under that
--    one (never in a circle). Last, manager_id is emptied. Runs as the migration's owner:
--    auth.uid() is null, the guards let it be
-- ---------------------------------------------------------------------------
do $$
declare
  m       record;
  r       record;
  v_words text[];
  v_name  text;
  v_n     int;
begin
  for m in
    select p.id, p.company_id, p.full_name
      from profiles p
     where p.role = 'manager' and p.is_active
       and exists (select 1 from profiles s
                    where s.manager_id = p.id and s.company_id = p.company_id and s.id <> p.id)
     order by p.company_id, p.created_at, p.id
  loop
    v_words := regexp_split_to_array(btrim(m.full_name), '\s+');
    v_name := btrim(left('Отдел · ' || coalesce(nullif(v_words[1], ''), 'руководителя'), 60));
    if exists (select 1 from departments d where d.company_id = m.company_id and lower(btrim(d.name)) = lower(v_name)) then
      v_name := btrim(left('Отдел · ' || array_to_string(v_words, ' '), 60));
    end if;
    v_n := 1;
    while exists (select 1 from departments d where d.company_id = m.company_id and lower(btrim(d.name)) = lower(v_name)) loop
      v_n := v_n + 1;
      v_name := btrim(left('Отдел · ' || coalesce(nullif(v_words[1], ''), 'руководителя'), 60 - char_length(' ' || v_n))) || ' ' || v_n;
    end loop;

    insert into departments (company_id, name, head_id) values (m.company_id, v_name, m.id);
  end loop;

  -- the heads in their own departments
  update profiles p set department_id = d.id
    from departments d
   where d.head_id = p.id and d.company_id = p.company_id;

  -- their people, but a head stays in the department he leads
  update profiles s set department_id = d.id
    from departments d
   where d.head_id = s.manager_id and d.company_id = s.company_id
     and s.department_id is null
     and not exists (select 1 from departments h where h.head_id = s.id);

  -- a head under a head: his department under the other one
  for r in
    select c.id as dep, pd.id as parent
      from departments c
      join profiles h on h.id = c.head_id
      join departments pd on pd.head_id = h.manager_id and pd.company_id = c.company_id
     where pd.id <> c.id and c.parent_id is null
     order by c.created_at, c.id
  loop
    if not exists (select 1 from department_tree(r.dep) t(id) where t.id = r.parent) then
      update departments d set parent_id = r.parent where d.id = r.dep;
    end if;
  end loop;
end
$$;

-- the departments above have taken what manager_id said; the column is read by nobody now, and
-- an old link (its foreign key has no cascade) would keep a former manager's card from being
-- erased for good (D-160). No trigger of profiles stands in the way: the guard lets the owner by,
-- the others fire on role, is_active and department_id only
update profiles set manager_id = null where manager_id is not null;
