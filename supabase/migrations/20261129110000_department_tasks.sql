-- Department tasks (D-222) and passing the director's task on (D-223).
--
-- A manager gives tasks to the people of his department and runs them himself: accepts, returns,
-- recalls, moves the deadline. Principle 3 reads «the task is closed and recalled by the one who runs
-- it: the director's task — by the director, a department's task — by its manager; the director may
-- any». A task the director gave a manager can be passed on: the task stays on the manager, the
-- person gets a subtask; when the manager accepts the subtask, his task goes to the director for
-- review with the person's report.
--
--  1. tasks.department_id — the department's lane (null = the director's lane), tasks.delegated_from —
--     a subtask's parent; both set once, at insert (the stamp, part 3), never changed by a person.
--  2. my_departments() — the departments the caller leads (the policies ask it, a signed-in person
--     may call it); can_run_task(tasks) — does the caller run the task: a manager runs the tasks of
--     the departments he leads, never by who gave or who does them, and never his own work;
--     task_owner(tasks) — who hears
--     «На приёмку», «Не может», «Не принята», «Просрочено»; task_follows_parent — a subtask taking
--     its parent's change (part 10). can_run_task, task_owner, task_follows_parent are internal:
--     triggers and definer RPCs call them, clients do not (closed by default,
--     20261124120000_functions_closed_by_default).
--  2b. tasks_select, tasks_update, task_messages_select, task_messages_insert: a manager also sees the
--     tasks of the departments he leads.
--  3. tasks_department_stamp (before insert): a manager's task is born new, in his department, to his
--     people; one open subtask per parent, the parent's row locked first.
--  4. task_status_guard — body of 20260926140000_send_now.sql:23: the four director checks are
--     can_run_task(old).
--  5. tasks_field_guard — body of 20261126120000_edit_task.sql:405: the deadline and the words belong to
--     whoever runs the task; the lane and the parent link do not change; a manager who runs a task
--     changes its words, deadline and person (one of his) only, the handover pointer and the send
--     time only with their transition; a handover points inside the company; the director as
--     before.
--  6. The director-only checks become «runs the task», bodies copied whole: revoke_task
--     (20260910100100_task_rpc.sql:137), task_handover, reassign_task, edit_task
--     (20261126120000_edit_task.sql:17, :84, :174), extend_task_deadline
--     (20261123120000_deadline_fixes.sql:17), answer_deadline_request, nudge_task
--     (20260926120000_task_lifecycle.sql:311, :519), send_task_now (20260926140000_send_now.sql:81).
--     The role is read first, as before — an employee hears `forbidden` for any id; the task is read
--     next, so another company's id is still `task_not_found`; then `forbidden` for a task of the
--     company the caller does not run. Signatures stay: the grants stay. A manager's reminder says
--     «Руководитель напоминает», not «Директор». A client_request_id another person of the
--     company used is `forbidden`, in every RPC here, never answered with his stored result. A
--     subtask's parent is locked before the subtask on every path.
--  7. notify_outbox_task — body of 20260925200000_push_words.sql:48: «На приёмку» and «Не может» go to
--     task_owner(new); nobody to hear it — no push, the move goes.
--  7b. notify_outbox_message — body of 20260926120000_task_lifecycle.sql:742: the thread's other side
--     is task_owner, not the author; task_question_answered — body of
--     20261123120000_deadline_fixes.sql:148: a question is answered by the one who runs the task.
--  8. delegate_task — «Передать…» of the manager.
--  9. transition_task — body of 20260930120000_rework_handover_one_call.sql:12: the manager accepting a
--     subtask sends his own task up with the person's report.
-- 10. tasks_subtasks_follow (after update): a parent closed closes its open subtasks; its words,
--     details, deadline and urgency reach them, with a line and one push.
-- 11. delete_department — body of 20261129100000_departments.sql: refused while the department has
--     open tasks.

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------
alter table tasks
  add column department_id  uuid references departments on delete set null,
  add column delegated_from uuid references tasks on delete set null;

alter table tasks
  add constraint tasks_delegated_from_not_self check (delegated_from is distinct from id);

comment on column tasks.department_id is
  'D-222: the department whose manager gave the task, stamped at insert; null = the director''s lane';
comment on column tasks.delegated_from is
  'D-223: a subtask — the task that stays on the manager who passed the work on';

-- the foreign keys' `set null` and the department's open work (departments_overview, delete_department)
create index tasks_department_idx on tasks (department_id, status) where department_id is not null;
-- a task's subtasks: the cascade, «already passed on», the parent link's `set null`
create index tasks_delegated_from_idx on tasks (delegated_from, status) where delegated_from is not null;

-- ---------------------------------------------------------------------------
-- 2. Who runs a task, who hears of it
-- ---------------------------------------------------------------------------
-- The departments the caller leads: the one he heads and every one below it (department_tree ends
-- in a circle too); nothing for anyone who heads none. The caller's company only, a manager only —
-- a head who stopped being one leads nothing (profiles_head_off clears him, this holds meanwhile).
-- The task and message policies ask it, once per query: executable by a signed-in person
create function my_departments() returns setof uuid
language sql stable security definer set search_path = public
as $fn$
  select t.id
    from departments d
    cross join lateral department_tree(d.id) t(id)
   where d.head_id = (select auth.uid())
     and d.company_id = (select auth_company_id())
     and (select auth_role()) = 'manager'
$fn$;

revoke execute on function my_departments() from public, anon;
grant execute on function my_departments() to authenticated;

-- The director runs every task of the company; a manager — the tasks of the departments he leads
-- (D-222). A task belongs to its department, not to who gave it nor to who does it: the director's
-- task given straight to one of his people he sees but does not run; the head of a department below
-- does not run the task of the one above; a head who left runs nothing he gave; a person moved to
-- another department leaves the task with its own. Nobody runs his own work: a head who is the
-- person of a task of his department hands it in to the head above or the director, like anyone
-- (else he would accept it himself and take its points). No role (an inactive profile, a closed
-- session) runs nothing.
create function can_run_task(p_task tasks) returns boolean
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_uid  uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then
    return true;                                           -- service role / tick
  end if;
  if p_task.company_id is distinct from auth_company_id() then
    return false;
  end if;
  v_role := auth_role();
  if v_role = 'director' then
    return true;
  end if;
  if v_role = 'manager' then
    return coalesce(p_task.department_id in (select my_departments())
                    and p_task.assignee_id is distinct from v_uid, false);
  end if;
  return false;
end;
$fn$;

-- Who hears «На приёмку», «Не может», «Не принята», «Просрочено» — whoever runs the task:
-- - the director's lane: its author while he is an active director of the company (a task written
--   by a manager before departments, a director who left: the company's director below)
-- - a department's task: the nearest active manager heading its department or one above it, never
--   the task's own person (a head's own work goes up, as can_run_task says); a department without
--   a head answers to the one above. A circle of parents ends by depth
-- - nobody of these: the company's active director, the earliest; none at all — null, and the
--   outbox queues no push (notify_outbox_task)
create function task_owner(p_task tasks) returns uuid
language sql stable security definer set search_path = public
as $fn$
  select coalesce(
           case
             when p_task.department_id is null then
               (select a.id from profiles a
                 where a.id = p_task.author_id and a.company_id = p_task.company_id
                   and a.role = 'director' and a.is_active)
             else
               (with recursive up (id, parent_id, head_id, depth) as (
                  select d.id, d.parent_id, d.head_id, 0
                    from departments d
                   where d.id = p_task.department_id and d.company_id = p_task.company_id
                  union all
                  select d.id, d.parent_id, d.head_id, u.depth + 1
                    from departments d
                    join up u on d.id = u.parent_id
                   where d.company_id = p_task.company_id and u.depth < 64
                )
                select u.head_id
                  from up u
                  join profiles h on h.id = u.head_id
                 where h.company_id = p_task.company_id and h.is_active and h.role = 'manager'
                   and h.id is distinct from p_task.assignee_id
                 order by u.depth
                 limit 1)
           end,
           (select p.id
              from profiles p
             where p.company_id = p_task.company_id and p.role = 'director' and p.is_active
             order by p.created_at, p.id
             limit 1))
$fn$;

-- A subtask taking its parent's change (part 10): only from inside a trigger (a direct write runs at
-- depth 1), only the words, details, deadline and urgency the parent has now, and a recall only when
-- the parent is closed. The parent's own change passed its guards; the subtask follows it even when
-- the one who changed the parent does not run the subtask any more (its person moved on)
create function task_follows_parent(p_old tasks, p_new tasks) returns boolean
language plpgsql security definer set search_path = public
as $fn$
declare
  v_parent tasks%rowtype;
begin
  if pg_trigger_depth() < 2 or p_old.delegated_from is null then
    return false;
  end if;
  select * into v_parent from tasks p where p.id = p_old.delegated_from;
  if not found then
    return false;
  end if;
  return coalesce(
    (p_new.status = p_old.status or (p_new.status = 'revoked' and v_parent.status in ('done', 'revoked')))
    and (p_new.title    is not distinct from p_old.title    or p_new.title    is not distinct from v_parent.title)
    and (p_new.body     is not distinct from p_old.body     or p_new.body     is not distinct from v_parent.body)
    and (p_new.deadline is not distinct from p_old.deadline or p_new.deadline is not distinct from v_parent.deadline)
    and (p_new.priority is not distinct from p_old.priority or p_new.priority is not distinct from v_parent.priority),
    false);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 2b. Who sees: a manager — the tasks of his people (as before: the director's task given straight
--     to one of them he sees, not runs) and the tasks of the departments he leads, whoever does them
--     now (a person moved, a head replaced). The policies of 20260926210000_rls_initplan_fk_indexes
--     .sql:128, :131 and 20260917120000_messages_fixes.sql:59, :71 plus `department_id in
--     (select my_departments())`; their roles and the update's check stay. A held subtask (passed on
--     outside the delivery window) is seen by whoever sees the subtask by the rules below — the
--     director sees that his task went down — except its person, who sees no held task till it goes
--     (D-38); any other held task — its author only
-- ---------------------------------------------------------------------------
alter policy tasks_select on public.tasks
  using (company_id = (select auth_company_id())
         and (status <> 'scheduled' or author_id = (select auth.uid())
              or (delegated_from is not null and assignee_id is distinct from (select auth.uid())))
         and (assignee_id = (select auth.uid()) or author_id = (select auth.uid())
              or (select auth_role()) = 'director'
              or ((select auth_role()) = 'manager'
                  and (assignee_id in (select subordinates((select auth.uid())))
                       or department_id in (select my_departments())))));

alter policy tasks_update on public.tasks
  using (company_id = (select auth_company_id())
         and (status <> 'scheduled' or author_id = (select auth.uid()))
         and (assignee_id = (select auth.uid()) or author_id = (select auth.uid())
              or (select auth_role()) = 'director'
              or ((select auth_role()) = 'manager'
                  and (assignee_id in (select subordinates((select auth.uid())))
                       or department_id in (select my_departments())))));

alter policy task_messages_select on public.task_messages
  using (exists (
    select 1 from tasks t
     where t.id = task_messages.task_id
       and t.company_id = (select auth_company_id())
       and (t.assignee_id = (select auth.uid()) or t.author_id = (select auth.uid())
            or (select auth_role()) = 'director'
            or ((select auth_role()) = 'manager'
                and (t.assignee_id in (select subordinates((select auth.uid())))
                     or t.department_id in (select my_departments()))))
  ));

alter policy task_messages_insert on public.task_messages
  with check (
    sender_id = (select auth.uid())
    and company_id = (select auth_company_id())
    and exists (
      select 1 from tasks t
       where t.id = task_messages.task_id
         and t.company_id = (select auth_company_id())
         and (t.assignee_id = (select auth.uid()) or t.author_id = (select auth.uid())
              or (select auth_role()) = 'director'
              or ((select auth_role()) = 'manager'
                  and (t.assignee_id in (select subordinates((select auth.uid())))
                       or t.department_id in (select my_departments()))))
    )
  );

-- ---------------------------------------------------------------------------
-- 3. The stamp: a task's lane is the lane of the one who gives it
-- ---------------------------------------------------------------------------
-- - a manager gives a task in his department, to his people only (`no_department`, `not_your_person`);
--   it is born new — sent or held for later, no stamps of work, no handover pointer, no day of a
--   repeating order (`forbidden`): a task written as handed in or accepted would pay auto-points for
--   work nobody did, and a day of the director's repeating order taken would silence it
-- - the director's task is the director's lane, whatever the client wrote
-- - a subtask names an open task of the same company in the caller's own hands (`forbidden`) that
--   has no other open subtask (`already_delegated`): a second one, handed in, would send the
--   parent up while the first is still in work
-- - the service role and the tick: as written
create function tasks_department_stamp() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_uid    uuid := auth.uid();
  v_role   text;
  v_parent tasks%rowtype;
  v_dept   uuid;
begin
  if new.delegated_from is not null then
    -- the parent's row is locked first: two subtasks written at once wait for each other, and the
    -- second sees the first. Every path takes the parent before its subtasks (delegate_task,
    -- task_handover, transition_task, the cascade), so the order never crosses
    select * into v_parent from tasks p where p.id = new.delegated_from for update;
    if not found
       or v_parent.company_id is distinct from new.company_id
       or (v_uid is not null
           and (v_parent.assignee_id is distinct from v_uid
                or v_parent.status not in ('sent', 'accepted', 'rework'))) then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;
    if v_uid is not null
       and exists (select 1 from tasks c
                    where c.delegated_from = new.delegated_from and c.status not in ('done', 'revoked')) then
      raise exception 'already_delegated' using errcode = 'P0001';
    end if;
  end if;

  if v_uid is null then
    return new;
  end if;

  v_role := auth_role();
  if v_role = 'manager' then
    select d.id into v_dept
      from departments d
     where d.head_id = v_uid and d.company_id = new.company_id;
    if v_dept is null then
      raise exception 'no_department' using errcode = 'P0001';
    end if;
    if not coalesce(new.assignee_id in (select subordinates(v_uid)), false) then
      raise exception 'not_your_person' using errcode = 'P0001';
    end if;
    if new.status not in ('sent', 'scheduled')
       or new.accepted_at is not null or new.completed_at is not null or new.closed_at is not null
       or new.passed_to is not null
       or new.recurrence_rule_id is not null or new.recurrence_on is not null then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;
    new.department_id := v_dept;
  else
    -- the director's lane; nobody else gives tasks (tasks_insert), a definer path under such a
    -- caller does not open a department's lane either
    new.department_id := null;
  end if;
  return new;
end;
$fn$;

create trigger trg_tasks_department_stamp
  before insert on tasks
  for each row execute function tasks_department_stamp();

-- ---------------------------------------------------------------------------
-- 4. The status guard: what was the director's is the one who runs the task
-- ---------------------------------------------------------------------------
create or replace function task_status_guard() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  uid   uuid    := auth.uid();
  ok    boolean := false;
begin
  if new.status = old.status then
    return new;
  end if;

  if old.status = 'scheduled' and new.status = 'sent' then
    ok := uid is null or can_run_task(old);                -- the tick, or «Отправить сейчас» (D-129)
  elsif old.status = 'sent' and new.status = 'accepted' then
    ok := uid is null or uid = old.assignee_id;
  elsif old.status in ('sent','accepted') and new.status = 'declined' then
    ok := uid is null or uid = old.assignee_id;
  elsif old.status = 'accepted' and new.status = 'pending_review' then
    ok := uid is null or uid = old.assignee_id;
  elsif old.status = 'pending_review' and new.status in ('done','rework') then
    ok := uid is null or can_run_task(old);                -- D-222: whoever runs it
  elsif old.status = 'rework' and new.status = 'accepted' then
    ok := uid is null or uid = old.assignee_id;
  elsif old.status = 'declined' and new.status = 'sent' then
    ok := uid is null or can_run_task(old);                -- "Настоять" (G.20)
  elsif new.status = 'revoked' and old.status not in ('done','revoked') then
    -- incl. declined: "Отменить"; a subtask goes with its closed parent (D-223)
    ok := uid is null or can_run_task(old) or task_follows_parent(old, new);
  end if;

  if not ok then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  new.accepted_at  := old.accepted_at;
  new.completed_at := old.completed_at;
  new.closed_at    := old.closed_at;

  if new.status = 'accepted' and old.status = 'sent' then
    new.accepted_at := now();
  end if;
  if new.status = 'pending_review' then
    new.completed_at := now();
  end if;
  if new.status in ('done','declined','revoked') then
    new.closed_at := now();
  end if;
  if old.status = 'declined' and new.status = 'sent' then
    new.closed_at := null;                                 -- the task is open again
  end if;

  return new;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. The field guard: the deadline and the words belong to whoever runs the task
-- ---------------------------------------------------------------------------
create or replace function tasks_field_guard() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_runs    boolean;
  v_follows boolean := false;
  v_words   boolean;
begin
  if auth.uid() is null then
    return new;                                            -- service role / cron
  end if;

  -- the lane and the parent link are set once, at insert (D-222, D-223); only a department or a
  -- parent that is gone clears them — the foreign key's `set null`, run under the caller's uid
  if new.department_id is distinct from old.department_id
     and not (new.department_id is null
              and not exists (select 1 from departments d where d.id = old.department_id)) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  if new.delegated_from is distinct from old.delegated_from
     and not (new.delegated_from is null
              and not exists (select 1 from tasks p where p.id = old.delegated_from)) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  -- a handover points at a person of the same company, whoever writes it (the director too)
  if new.passed_to is distinct from old.passed_to and new.passed_to is not null
     and not exists (select 1 from profiles p where p.id = new.passed_to and p.company_id = new.company_id) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;

  -- fails closed: a caller with no role (an inactive profile) runs nothing
  v_runs := can_run_task(old);
  -- the director edits a task of his company as before D-222
  if v_runs and auth_role() = 'director' then
    if new.deadline is distinct from old.deadline
       and old.status not in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review', 'declined') then
      raise exception 'forbidden_field_update' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if not v_runs then
    v_follows := task_follows_parent(old, new);
  end if;

  -- every deadline change of the app is an RPC of the one who runs an open task — or the parent's
  -- deadline reaching its subtask
  if new.deadline is distinct from old.deadline
     and (not (v_runs or v_follows)
          or old.status not in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review', 'declined')) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;

  -- the words: whoever runs the task, or its parent reaching it — not who once gave it (D-222)
  v_words := v_runs or v_follows;

  -- a manager who runs the task gives it to his own people only
  if new.assignee_id is distinct from old.assignee_id then
    if not v_runs then
      raise exception 'forbidden_field_update' using errcode = 'P0001';
    end if;
    if not coalesce(new.assignee_id in (select subordinates(auth.uid())), false) then
      raise exception 'not_your_person' using errcode = 'P0001';
    end if;
  end if;

  -- what a task is and where it came from: nobody but the director and the service changes it.
  -- A handover pointer only with the recall it explains, the send time only with the send
  if new.company_id         is distinct from old.company_id
     or new.author_id       is distinct from old.author_id
     or new.parent_task_id  is distinct from old.parent_task_id
     or new.group_id        is distinct from old.group_id
     or (not v_words and (
           new.title        is distinct from old.title
        or new.body         is distinct from old.body
        or new.priority     is distinct from old.priority))
     or new.source          is distinct from old.source
     or new.source_audio_path  is distinct from old.source_audio_path
     or new.source_transcript  is distinct from old.source_transcript
     or (new.scheduled_send_at is distinct from old.scheduled_send_at
         and not (v_runs and old.status = 'scheduled' and new.status = 'sent'))
     or new.recurrence_rule_id is distinct from old.recurrence_rule_id
     or new.recurrence_on   is distinct from old.recurrence_on
     or (new.passed_to is distinct from old.passed_to
         and not (v_runs and new.status = 'revoked' and old.status <> 'revoked'))
     or new.created_at      is distinct from old.created_at then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;

  -- Stamps are the status guard's business: without a transition they are frozen.
  if new.status = old.status and (
       new.accepted_at   is distinct from old.accepted_at
    or new.completed_at  is distinct from old.completed_at
    or new.closed_at     is distinct from old.closed_at) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6a. revoke_task (D-01): whoever runs the task recalls it
-- ---------------------------------------------------------------------------
create or replace function revoke_task(
  task_id uuid,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid    uuid := client_request_id;
  v_task    uuid := task_id;
  v_company uuid := auth_company_id();
  v_user    uuid := auth.uid();
  v_result  jsonb;
  v_row     tasks%rowtype;
  v_status  task_status;
  v_action  text;
begin
  if coalesce(auth_role(), '') not in ('director', 'manager') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;

    if not found then
      -- the key is the caller's own: another person's key of the company is refused, never
      -- answered with that person's stored result (D-222)
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid and b.user_id is not distinct from v_user;
      if not found then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  select * into v_row
    from tasks t
   where t.id = v_task and t.company_id = v_company;

  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  -- D-222: the director any task, a manager the department tasks of his branch
  if not can_run_task(v_row) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  v_status := v_row.status;

  if v_status = 'scheduled' then
    delete from tasks t where t.id = v_task;
    v_action := 'deleted';
  else
    update tasks t set status = 'revoked' where t.id = v_task;  -- guard checks terminality
    v_action := 'revoked';
  end if;

  v_result := jsonb_build_object('task_id', v_task, 'action', v_action);

  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;

  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6b. task_handover: a subtask handed to another of the manager's people stays a subtask (D-223);
--     the copy's lane is the stamp's. The old task closes before the copy is written (the copy's id
--     is taken first, the lines point at it): the stamp allows one open subtask per parent
-- ---------------------------------------------------------------------------
create or replace function task_handover(
  p_task     tasks,
  p_assignee uuid,
  p_name     text,
  p_title    text,
  p_body     text,
  p_priority task_priority,
  p_deadline timestamptz,
  p_note     text
) returns uuid
language plpgsql security definer set search_path = public
as $fn$
declare
  v_company uuid := p_task.company_id;
  v_user    uuid := auth.uid();
  v_new_id  uuid;
  v_from    text;
  v_slot    timestamptz;
  v_note    text := nullif(btrim(coalesce(p_note, '')), '');
  v_parent  uuid;
begin
  select nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') into v_from
    from profiles p where p.id = p_task.assignee_id;

  -- the one who passed the work on gives it to another of his people: still the same parent's work,
  -- while that parent is open in his hands (the stamp holds the same rule). The parent's row is
  -- taken before the old task's (parent → subtask, the order of every path)
  if p_task.delegated_from is not null then
    perform 1 from tasks p where p.id = p_task.delegated_from for update;
    select p.id into v_parent
      from tasks p
     where p.id = p_task.delegated_from and p.assignee_id = v_user
       and p.status in ('sent', 'accepted', 'rework');
  end if;

  -- the old one closes first, with a pointer to where the work went, in its own words: a subtask's
  -- copy is then the parent's only open subtask, as the stamp requires (D-223)
  v_new_id := gen_random_uuid();
  update tasks set passed_to = p_assignee, status = 'revoked' where id = p_task.id;
  -- …and its holder hears «передана», not «отозвано» (the trigger queued the row a moment ago)
  update notification_deliveries d
     set meta = d.meta || jsonb_build_object('title', 'Задача передана · ' || split_part(p_name, ' ', 1))
   where d.task_id = p_task.id and d.event_kind = 'revoked' and d.status = 'queued'
     and d.created_at >= now();
  insert into task_messages (company_id, task_id, sender_id, type, content, meta)
  values (v_company, p_task.id, v_user, 'system', 'Передана: ' || p_name,
          jsonb_build_object('reassigned_to', v_new_id, 'assignee_id', p_assignee));

  -- the same order for a new person; outside the delivery window it waits for the morning (D-38)
  v_slot := next_delivery_slot(v_company, now());
  insert into tasks (id, company_id, author_id, assignee_id, group_id, parent_task_id, title, body,
                     deadline, priority, status, scheduled_send_at, source, source_audio_path, source_transcript,
                     delegated_from)
  values (v_new_id, v_company, v_user, p_assignee, p_task.group_id, p_task.id, p_title, p_body,
          p_deadline, p_priority,
          case when v_slot is null then 'sent'::task_status else 'scheduled'::task_status end,
          v_slot, p_task.source, p_task.source_audio_path, p_task.source_transcript,
          v_parent);

  -- the new person learns where it came from — the name, never the old holder's reason (D-45)
  insert into task_messages (company_id, task_id, sender_id, type, content, meta)
  values (v_company, v_new_id, v_user, 'system',
          'Передана' || coalesce(' от ' || v_from, ''),
          jsonb_build_object('passed_from', p_task.id, 'from_assignee_id', p_task.assignee_id));
  if v_note is not null then
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_new_id, v_user, 'text', v_note, '{"handoff_note": true}'::jsonb);
    -- the director's word rides in the task's own push, not in a second one
    update notification_deliveries d
       set meta = d.meta || jsonb_build_object('body', coalesce(d.meta->>'body', p_title) || ' · ' || left(v_note, 90))
     where d.task_id = v_new_id and d.event_kind = 'task_sent' and d.status = 'queued';
  end if;

  return v_new_id;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6c. «Переназначить»: whoever runs the task; a manager — to one of his people
-- ---------------------------------------------------------------------------
create or replace function reassign_task(
  task_id uuid,
  new_assignee_id uuid,
  client_request_id uuid default null,
  new_deadline timestamptz default null,
  change_deadline boolean default false,
  note text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid     uuid := client_request_id;
  v_task     tasks%rowtype;
  v_company  uuid := auth_company_id();
  v_user     uuid := auth.uid();
  v_result   jsonb;
  v_new_id   uuid;
  v_name     text;
  v_deadline timestamptz;
begin
  if coalesce(auth_role(), '') not in ('director', 'manager') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      -- the key is the caller's own: another person's key of the company is refused, never
      -- answered with that person's stored result (D-222)
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid and b.user_id is not distinct from v_user;
      if not found then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  select * into v_task from tasks t where t.id = task_id and t.company_id = v_company;
  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  -- D-222: the director any task, a manager the department tasks of his branch
  if not can_run_task(v_task) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if v_task.status not in ('sent', 'accepted', 'in_progress', 'rework', 'declined') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if new_assignee_id = v_task.assignee_id then
    raise exception 'same_assignee' using errcode = 'P0001';
  end if;
  if change_deadline and new_deadline is not null and new_deadline <= now() then
    raise exception 'bad_deadline' using errcode = 'P0001';
  end if;

  select p.full_name into v_name
    from profiles p
   where p.id = new_assignee_id and p.company_id = v_company and p.is_active and p.role <> 'tv';
  if not found then
    raise exception 'assignee_not_found' using errcode = 'P0001';
  end if;
  -- a manager hands work only to his own people (D-222)
  if auth_role() = 'manager' and not coalesce(new_assignee_id in (select subordinates(v_user)), false) then
    raise exception 'not_your_person' using errcode = 'P0001';
  end if;

  v_deadline := case when change_deadline then new_deadline else v_task.deadline end;
  v_new_id := task_handover(v_task, new_assignee_id, v_name, v_task.title, v_task.body, v_task.priority, v_deadline, note);

  v_result := jsonb_build_object('old_task_id', v_task.id, 'new_task_id', v_new_id, 'assignee', v_name,
                                 'scheduled_send_at', (select t.scheduled_send_at from tasks t where t.id = v_new_id),
                                 'deadline', v_deadline);
  if v_crid is not null then
    update ingest_batches set result = v_result
     where company_id = v_company and ingest_batches.client_request_id = v_crid;
  end if;
  return v_result;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6d. «Изменить задачу» (D-200): whoever runs the task; a manager — to one of his people
-- ---------------------------------------------------------------------------
create or replace function edit_task(
  task_id           uuid,
  new_title         text,
  new_body          text default null,
  new_priority      task_priority default null,
  change_deadline   boolean default false,
  new_deadline      timestamptz default null,
  new_assignee_id   uuid default null,
  note              text default null,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid      uuid := client_request_id;
  v_task      tasks%rowtype;
  v_company   uuid := auth_company_id();
  v_user      uuid := auth.uid();
  v_result    jsonb;
  v_title     text := btrim(coalesce(new_title, ''));
  v_body      text := nullif(btrim(coalesce(new_body, '')), '');
  v_priority  task_priority;
  v_deadline  timestamptz;
  v_name      text;
  v_new_id    uuid;
  v_text      boolean;
  v_details   boolean;
  v_urgency   boolean;
  v_date      boolean;
  v_parts     text[] := '{}';
  v_line      text;
  v_label     text;
  v_when      text;
  v_request   boolean;
  v_stricter  boolean;
  v_push      text;
  v_due       text;
  v_handoff   text;
begin
  if coalesce(auth_role(), '') not in ('director', 'manager') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      -- the key is the caller's own: another person's key of the company is refused, never
      -- answered with that person's stored result (D-222)
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid and b.user_id is not distinct from v_user;
      if not found then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  -- a subtask's parent is taken before the subtask (a new person goes through task_handover, whose
  -- copy locks the parent): parent → subtask, the order of every path (D-223)
  perform 1 from tasks p
   where p.id = (select t.delegated_from from tasks t where t.id = task_id and t.company_id = v_company)
     for update;
  select * into v_task from tasks t where t.id = task_id and t.company_id = v_company for update;
  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  -- D-222: the director any task, a manager the department tasks of his branch
  if not can_run_task(v_task) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if v_task.status not in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review', 'declined') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if v_title = '' then
    raise exception 'empty_title' using errcode = 'P0001';
  end if;

  v_priority := coalesce(new_priority, v_task.priority);
  v_deadline := case when change_deadline then new_deadline else v_task.deadline end;
  -- the stored words are read as the form shows them: a batch may have kept stray spaces or ''
  v_text     := v_title is distinct from btrim(v_task.title);
  v_details  := v_body is distinct from nullif(btrim(coalesce(v_task.body, '')), '');
  v_urgency  := v_priority is distinct from v_task.priority;
  v_date     := v_deadline is distinct from v_task.deadline;

  -- a deadline that stays as it was is never judged again: an overdue task may still change its words
  if v_date and v_deadline is not null and v_deadline <= now() then
    raise exception 'deadline_in_past' using errcode = 'P0001';
  end if;
  if v_date and v_task.status = 'scheduled' and v_deadline is not null
     and v_task.scheduled_send_at is not null and v_deadline <= v_task.scheduled_send_at then
    raise exception 'deadline_before_send' using errcode = 'P0001';
  end if;

  -- ---- another person ----
  if new_assignee_id is not null and new_assignee_id is distinct from v_task.assignee_id then
    -- handed-in work is judged first: «Принять» or «На доработку», then it may change hands
    if v_task.status = 'pending_review' then
      raise exception 'invalid_transition' using errcode = 'P0001';
    end if;
    select p.full_name into v_name
      from profiles p
     where p.id = new_assignee_id and p.company_id = v_company and p.is_active and p.role <> 'tv';
    if not found then
      raise exception 'assignee_not_found' using errcode = 'P0001';
    end if;
    -- a manager hands work only to his own people (D-222)
    if auth_role() = 'manager' and not coalesce(new_assignee_id in (select subordinates(v_user)), false) then
      raise exception 'not_your_person' using errcode = 'P0001';
    end if;

    if v_task.status = 'scheduled' then
      -- nobody has seen it: the same task simply goes to another person when its time comes
      update tasks
         set assignee_id = new_assignee_id, title = v_title, body = v_body, priority = v_priority, deadline = v_deadline
       where id = v_task.id;
      v_result := jsonb_build_object('task_id', v_task.id, 'assignee', v_name, 'deadline', v_deadline, 'moved', true);
    else
      v_new_id := task_handover(v_task, new_assignee_id, v_name, v_title, v_body, v_priority, v_deadline, note);
      v_result := jsonb_build_object('old_task_id', v_task.id, 'new_task_id', v_new_id, 'assignee', v_name,
                                     'scheduled_send_at', (select t.scheduled_send_at from tasks t where t.id = v_new_id),
                                     'deadline', v_deadline);
    end if;

  -- ---- nothing changed ----
  elsif not (v_text or v_details or v_urgency or v_date) then
    v_result := jsonb_build_object('task_id', v_task.id, 'unchanged', true);

  -- ---- held for later: quietly ----
  elsif v_task.status = 'scheduled' then
    update tasks set title = v_title, body = v_body, priority = v_priority, deadline = v_deadline where id = v_task.id;
    v_result := jsonb_build_object('task_id', v_task.id, 'deadline', v_deadline, 'edited', true);

  -- ---- only the date: «Срок» word for word (a refused task has no «Срок»: the way below) ----
  elsif not (v_text or v_details or v_urgency) and v_task.status <> 'declined' then
    v_result := extend_task_deadline(v_task.id, v_deadline, null) || jsonb_build_object('edited', true);

  -- ---- the words, in place ----
  else
    update tasks set title = v_title, body = v_body, priority = v_priority, deadline = v_deadline where id = v_task.id;

    if v_date then
      -- the deadline as «Срок» says it (extend_task_deadline): a waiting request is answered by it
      update task_messages m
         set meta = m.meta || jsonb_build_object('answered_at', to_jsonb(now()), 'answer', 'changed',
                                                 'final_deadline', v_deadline)
       where m.task_id = v_task.id
         and m.meta->>'time_request' = 'true'
         and m.meta->>'answered_at' is null;
      v_request := found;
      v_stricter := v_deadline is not null and (v_task.deadline is null or v_deadline < v_task.deadline);
      v_when := to_char(v_deadline at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI');
      v_label := case
        when v_deadline is null then 'Срок снят'
        when v_request then 'Новый срок: до ' || v_when
        when v_task.deadline is null then 'Назначен срок: до ' || v_when
        when v_stricter then 'Срок перенесён раньше: до ' || v_when
        else 'Срок продлён до ' || v_when
      end;
      insert into task_messages (company_id, task_id, sender_id, type, content, meta)
      values (v_company, v_task.id, v_user, 'system', v_label,
              jsonb_build_object('deadline_changed', true,
                                 'old_deadline', v_task.deadline,
                                 'new_deadline', v_deadline,
                                 'stricter', v_stricter));
    end if;

    -- one line that says what changed, and what the words were
    if v_text and v_details then
      v_parts := v_parts || 'текст и подробности изменены'::text;
    elsif v_text then
      v_parts := v_parts || 'текст изменён'::text;
    elsif v_details then
      v_parts := v_parts || (case when v_task.body is null then 'добавлены подробности'
                                  when v_body is null then 'подробности убраны'
                                  else 'подробности изменены' end)::text;
    end if;
    if v_urgency then
      v_parts := v_parts || (case when v_priority = 'high' then 'отмечена срочной'
                                  when v_task.priority = 'high' then 'больше не срочная'
                                  else 'срочность изменена' end)::text;
    end if;
    if cardinality(v_parts) > 0 then
      v_line := array_to_string(v_parts, ', ');
      v_line := upper(left(v_line, 1)) || substr(v_line, 2);
      if v_text then
        v_line := v_line || ' · было «' || left(v_task.title, 120)
                  || case when char_length(v_task.title) > 120 then '…' else '' end || '»';
      end if;
      insert into task_messages (company_id, task_id, sender_id, type, content, meta)
      values (v_company, v_task.id, v_user, 'system', v_line,
              jsonb_build_object('task_edited', true,
                                 'old_title', v_task.title, 'new_title', v_title,
                                 'old_body', v_task.body, 'new_body', v_body,
                                 'old_priority', v_task.priority, 'new_priority', v_priority));
    end if;

    -- one push. The task's first push still waiting for the window carries the new words itself,
    -- with the director's word of a handover kept in it (task_handover)
    v_due := case when v_deadline > now() then ' · срок ' || push_when(v_deadline) else '' end;
    select m.content into v_handoff
      from task_messages m
     where m.task_id = v_task.id and m.meta->>'handoff_note' = 'true'
     order by m.seq desc limit 1;
    update notification_deliveries d
       set meta = d.meta || jsonb_build_object('body', left(v_title, 120) || v_due || coalesce(' · ' || left(v_handoff, 90), ''))
     where d.task_id = v_task.id and d.user_id = v_task.assignee_id
       and d.event_kind = 'task_sent' and d.status = 'queued';
    if not found then
      v_push := 'Задача изменена'
                || case when not v_date then ''
                        when v_deadline is null then ' · срок снят'
                        else ' · срок ' || push_when(v_deadline) end;
      -- an earlier «изменена» still waiting is rewritten, not chased by a second
      update notification_deliveries d
         set meta = d.meta || jsonb_build_object('title', v_push, 'body', left(v_title, 120))
       where d.task_id = v_task.id and d.user_id = v_task.assignee_id
         and d.event_kind = 'task_edited' and d.status = 'queued';
      if not found then
        insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
        values (v_company, v_task.assignee_id, v_task.id, 'task_edited',
                jsonb_build_object('title', v_push, 'body', left(v_title, 120),
                                   'url', '/tasks/' || v_task.id, 'tag', 'task:' || v_task.id),
                coalesce(next_delivery_slot(v_company, now()), now()));
      end if;
    end if;

    v_result := jsonb_build_object('task_id', v_task.id, 'deadline', v_deadline, 'edited', true);
  end if;

  if v_crid is not null then
    update ingest_batches set result = v_result
     where company_id = v_company and ingest_batches.client_request_id = v_crid;
  end if;
  return v_result;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6e. «Срок»: whoever runs the task
-- ---------------------------------------------------------------------------
create or replace function extend_task_deadline(
  task_id uuid,
  new_deadline timestamptz,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid     uuid := client_request_id;
  v_task     tasks%rowtype;
  v_company  uuid := auth_company_id();
  v_user     uuid := auth.uid();
  v_result   jsonb;
  v_label    text;
  v_when     text;
  v_request  boolean;
  v_stricter boolean;
begin
  if coalesce(auth_role(), '') not in ('director', 'manager') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      -- the key is the caller's own: another person's key of the company is refused, never
      -- answered with that person's stored result (D-222)
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid and b.user_id is not distinct from v_user;
      if not found then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  select * into v_task from tasks t where t.id = task_id and t.company_id = v_company;
  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  -- D-222: the director any task, a manager the department tasks of his branch
  if not can_run_task(v_task) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if v_task.status not in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if new_deadline is not null and new_deadline <= now() then
    raise exception 'deadline_in_past' using errcode = 'P0001';
  end if;
  -- a task held for later would reach its person already late
  if v_task.status = 'scheduled' and new_deadline is not null
     and v_task.scheduled_send_at is not null and new_deadline <= v_task.scheduled_send_at then
    raise exception 'deadline_before_send' using errcode = 'P0001';
  end if;

  -- the same deadline again is no news: no line, no push, a waiting request stays waiting
  if new_deadline is not distinct from v_task.deadline then
    v_result := jsonb_build_object('task_id', v_task.id, 'deadline', new_deadline, 'unchanged', true);
    if v_crid is not null then
      update ingest_batches set result = v_result
       where company_id = v_company and ingest_batches.client_request_id = v_crid;
    end if;
    return v_result;
  end if;

  -- a task held for later is not the assignee's yet: the date changes, nobody is told
  if v_task.status = 'scheduled' then
    update tasks set deadline = new_deadline where id = v_task.id;
    v_result := jsonb_build_object('task_id', v_task.id, 'deadline', new_deadline);
    if v_crid is not null then
      update ingest_batches set result = v_result
       where company_id = v_company and ingest_batches.client_request_id = v_crid;
    end if;
    return v_result;
  end if;

  -- the director named another date: a request still waiting is answered by it
  update task_messages m
     set meta = m.meta || jsonb_build_object('answered_at', to_jsonb(now()), 'answer', 'changed',
                                             'final_deadline', new_deadline)
   where m.task_id = v_task.id
     and m.meta->>'time_request' = 'true'
     and m.meta->>'answered_at' is null;
  v_request := found;

  update tasks set deadline = new_deadline where id = v_task.id;

  -- a deadline that appears or comes closer is stricter news than one that moves away
  v_stricter := new_deadline is not null and (v_task.deadline is null or new_deadline < v_task.deadline);
  v_when := to_char(new_deadline at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI');
  v_label := case
    when new_deadline is null then 'Срок снят'
    when v_request then 'Новый срок: до ' || v_when
    when v_task.deadline is null then 'Назначен срок: до ' || v_when
    when v_stricter then 'Срок перенесён раньше: до ' || v_when
    else 'Срок продлён до ' || v_when
  end;
  insert into task_messages (company_id, task_id, sender_id, type, content, meta)
  values (v_company, v_task.id, v_user, 'system', v_label,
          jsonb_build_object('deadline_changed', true,
                             'old_deadline', v_task.deadline,
                             'new_deadline', new_deadline,
                             'stricter', v_stricter));

  if new_deadline is not null then
    if v_stricter then
      -- sooner work rings; it still waits for the window like any word to an employee
      insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
      values (v_company, v_task.assignee_id, v_task.id, 'deadline_moved',
              jsonb_build_object('title', case when v_task.deadline is null then 'Назначен срок' else 'Срок перенесён' end
                                          || ' · до ' || v_when,
                                 'body', left(v_task.title, 120),
                                 'url', '/tasks/' || v_task.id,
                                 'tag', 'task:' || v_task.id),
              coalesce(next_delivery_slot(v_company, now()), now()));
    else
      insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta)
      values (v_company, v_task.assignee_id, v_task.id, 'deadline_extended',
              jsonb_build_object('title', v_label, 'body', left(v_task.title, 120),
                                 'url', '/tasks/' || v_task.id, 'tag', 'task:' || v_task.id));
    end if;
  end if;

  v_result := jsonb_build_object('task_id', v_task.id, 'deadline', new_deadline);
  if v_crid is not null then
    update ingest_batches set result = v_result
     where company_id = v_company and ingest_batches.client_request_id = v_crid;
  end if;
  return v_result;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6f. «Согласовать» / «Оставить прежний»: whoever runs the task
-- ---------------------------------------------------------------------------
create or replace function answer_deadline_request(
  task_id uuid,
  approve boolean,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid     uuid := client_request_id;
  v_task     tasks%rowtype;
  v_company  uuid := auth_company_id();
  v_user     uuid := auth.uid();
  v_result   jsonb;
  v_req      task_messages%rowtype;
  v_proposed timestamptz;
  v_label    text;
  v_when     text;
begin
  if coalesce(auth_role(), '') not in ('director', 'manager') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      -- the key is the caller's own: another person's key of the company is refused, never
      -- answered with that person's stored result (D-222)
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid and b.user_id is not distinct from v_user;
      if not found then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  select * into v_task from tasks t where t.id = task_id and t.company_id = v_company;
  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  -- D-222: the director any task, a manager the department tasks of his branch
  if not can_run_task(v_task) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if v_task.status not in ('sent', 'accepted', 'in_progress', 'rework') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  select * into v_req
    from task_messages m
   where m.task_id = v_task.id
     and m.meta->>'time_request' = 'true'
     and m.meta->>'answered_at' is null
   order by m.seq desc
   limit 1;
  if not found then
    raise exception 'no_request' using errcode = 'P0001';
  end if;
  v_proposed := (v_req.meta->>'proposed_deadline')::timestamptz;

  if approve then
    update tasks set deadline = v_proposed where id = v_task.id;
    update task_messages
       set meta = meta || jsonb_build_object('answered_at', to_jsonb(now()), 'answer', 'approved')
     where id = v_req.id;
    v_when  := to_char(v_proposed at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI');
    v_label := 'Срок согласован: до ' || v_when;
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_task.id, v_user, 'system', v_label,
            jsonb_build_object('deadline_changed', true,
                               'old_deadline', v_task.deadline,
                               'new_deadline', v_proposed,
                               'request_id', v_req.id));
    -- good news waits for the window and does not ring (policy of deadline_extended)
    insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta)
    values (v_company, v_task.assignee_id, v_task.id, 'deadline_extended',
            jsonb_build_object('title', 'Срок согласован · до ' || v_when,
                               'body', left(v_task.title, 120),
                               'url', '/tasks/' || v_task.id,
                               'tag', 'task:' || v_task.id));
  else
    update task_messages
       set meta = meta || jsonb_build_object('answered_at', to_jsonb(now()), 'answer', 'kept')
     where id = v_req.id;
    v_when  := case when v_task.deadline is null then null
                    else to_char(v_task.deadline at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI') end;
    v_label := coalesce('Срок прежний: до ' || v_when, 'Срок прежний — без срока');
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_task.id, v_user, 'system', v_label,
            jsonb_build_object('deadline_kept', true, 'request_id', v_req.id));
    -- «нет» is news the employee has to hear: it rings, and waits for the window like any word
    insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
    values (v_company, v_task.assignee_id, v_task.id, 'deadline_kept',
            jsonb_build_object('title', coalesce('Срок прежний · до ' || v_when, 'Срок прежний'),
                               'body', left(v_task.title, 120),
                               'url', '/tasks/' || v_task.id,
                               'tag', 'task:' || v_task.id),
            coalesce(next_delivery_slot(v_company, now()), now()));
  end if;

  v_result := jsonb_build_object('task_id', v_task.id, 'approved', approve,
                                 'deadline', case when approve then v_proposed else v_task.deadline end);
  if v_crid is not null then
    update ingest_batches set result = v_result
     where company_id = v_company and ingest_batches.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6g. «Напомнить»: whoever runs the task; the words name who reminds — «Руководитель напоминает»
--     when a manager does, the director's words as before
-- ---------------------------------------------------------------------------
create or replace function nudge_task(
  task_id uuid,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid    uuid := client_request_id;
  v_task    tasks%rowtype;
  v_company uuid := auth_company_id();
  v_user    uuid := auth.uid();
  v_result  jsonb;
  v_last    timestamptz;
  v_after   timestamptz;
  v_slot    timestamptz;
  v_title   text;
  -- the words say who reminds (D-222): a manager on his department's task, the director on any
  v_who     text := case when auth_role() = 'manager' then 'Руководитель' else 'Директор' end;
begin
  if coalesce(auth_role(), '') not in ('director', 'manager') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      -- the key is the caller's own: another person's key of the company is refused, never
      -- answered with that person's stored result (D-222)
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid and b.user_id is not distinct from v_user;
      if not found then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  select * into v_task from tasks t where t.id = task_id and t.company_id = v_company;
  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  -- D-222: the director any task, a manager the department tasks of his branch
  if not can_run_task(v_task) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if v_task.status not in ('sent', 'accepted', 'in_progress', 'rework') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  -- one reminder per half hour: a second tap is a receipt, not a second buzz
  select max(m.created_at) into v_last
    from task_messages m
   where m.task_id = v_task.id and m.meta->>'nudge' = 'true';
  if v_last is not null and v_last > now() - interval '30 minutes' then
    v_result := jsonb_build_object('task_id', v_task.id, 'too_soon', true, 'last_at', v_last);
  else
    v_slot  := next_delivery_slot(v_company, now());
    v_after := coalesce(v_slot, now());
    v_title := case
      when v_task.status = 'sent' then v_who || ' ждёт: примите задачу'
      when v_task.deadline is not null and v_task.deadline < now() then v_who || ' напоминает · срок прошёл'
      else v_who || ' напоминает'
    end;
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_task.id, v_user, 'system', v_who || ' напомнил', '{"nudge": true}'::jsonb);
    insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
    values (v_company, v_task.assignee_id, v_task.id, 'task_nudge',
            jsonb_build_object('title', v_title,
                               'body', left(v_task.title, 120)
                                       || case when v_task.deadline > now()
                                               then ' · срок ' || to_char(v_task.deadline at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI')
                                               else '' end,
                               'url', '/tasks/' || v_task.id,
                               'tag', 'task:' || v_task.id),
            v_after);
    v_result := jsonb_build_object('task_id', v_task.id, 'too_soon', false, 'last_at', now(),
                                   'deliver_after', v_slot);
  end if;

  if v_crid is not null then
    update ingest_batches set result = v_result
     where company_id = v_company and ingest_batches.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6h. «Отправить сейчас» (D-129): whoever runs the task
-- ---------------------------------------------------------------------------
create or replace function send_task_now(
  task_id uuid,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid     uuid := client_request_id;      -- the parameters shadow column names
  v_task     uuid := task_id;
  v_company  uuid := auth_company_id();
  v_user     uuid := auth.uid();
  v_row      tasks%rowtype;
  v_status   task_status;
  v_released int := 0;
  v_result   jsonb;
begin
  if coalesce(auth_role(), '') not in ('director', 'manager') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;

    if not found then
      -- the key is the caller's own: another person's key of the company is refused, never
      -- answered with that person's stored result (D-222)
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid and b.user_id is not distinct from v_user;
      if not found then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  select * into v_row
    from tasks t
   where t.id = v_task and t.company_id = v_company
   for update;

  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  -- D-222: the director any task, a manager the department tasks of his branch
  if not can_run_task(v_row) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  v_status := v_row.status;

  -- a held task goes out: the outbox trigger queues `task_sent` without a wait (the producer
  -- chose the moment), tv_events tells the wall; the moment it left is now, not the morning
  if v_status = 'scheduled' then
    update tasks t set status = 'sent', scheduled_send_at = now() where t.id = v_task;
    v_status := 'sent';
  end if;

  -- what this task queued for the morning to the team leaves with it
  update notification_deliveries d
     set deliver_after = now()
   where d.task_id = v_task
     and d.company_id = v_company
     and d.status = 'queued'
     and d.deliver_after > now()
     and not exists (select 1 from profiles p where p.id = d.user_id and p.role = 'director');
  get diagnostics v_released = row_count;

  v_result := jsonb_build_object('task_id', v_task, 'status', v_status, 'released', v_released);

  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;

  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 7. The outbox: handed-in work and a refusal reach the one who runs the task
-- ---------------------------------------------------------------------------
create or replace function notify_outbox_task() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_title    text := left(coalesce(new.title, 'Задача'), 120);
  v_after    timestamptz := now();
  v_author   text;
  v_assignee text;
  v_due      text;
  v_owner    uuid;
begin
  -- the other side of the push, by first name — the way the team calls each other
  select nullif(split_part(p.full_name, ' ', 1), '') into v_author from profiles p where p.id = new.author_id;
  select nullif(split_part(p.full_name, ' ', 1), '') into v_assignee from profiles p where p.id = new.assignee_id;
  -- a deadline still ahead says when; one already behind says nothing (the card shows it red)
  v_due := case when new.deadline > now() then ' · срок ' || push_when(new.deadline) else '' end;

  -- to the assignee: the task went out (insert as sent, or scheduled -> sent by the tick);
  -- a batch or a reassign already chose its moment, «Настоять» (declined -> sent) did not —
  -- at night it waits for the window like any other word to an employee
  if new.status = 'sent' and (tg_op = 'INSERT' or old.status is distinct from 'sent') then
    if tg_op = 'UPDATE' and old.status = 'declined' then
      v_after := coalesce(next_delivery_slot(new.company_id, now()), now());
    end if;
    insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
    values (new.company_id, new.assignee_id, new.id, 'task_sent',
            jsonb_build_object('title', 'Новая задача' || coalesce(' · ' || v_author, ''),
                               'body', v_title || v_due, 'url', '/tasks/' || new.id),
            v_after);
  end if;

  -- to the one who runs it (task_owner, D-222); nobody to hear it — no push, the move still goes
  if tg_op = 'UPDATE' and new.status = 'pending_review' and old.status is distinct from 'pending_review' then
    v_owner := task_owner(new);
    if v_owner is not null then
      insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta)
      values (new.company_id, v_owner, new.id, 'pending_review',
              jsonb_build_object('title', 'На приёмку' || coalesce(' · ' || v_assignee, ''),
                                 'body', v_title, 'url', '/tasks/' || new.id));
    end if;
  end if;

  if tg_op = 'UPDATE' and new.status = 'declined' and old.status is distinct from 'declined' then
    v_owner := task_owner(new);
    if v_owner is not null then
      insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta)
      values (new.company_id, v_owner, new.id, 'declined',
              jsonb_build_object('title', 'Не может' || coalesce(' · ' || v_assignee, ''),
                                 'body', v_title, 'url', '/tasks/' || new.id));
    end if;
  end if;

  -- back to the assignee: what the director decided
  if tg_op = 'UPDATE' and new.status = 'rework' and old.status is distinct from 'rework' then
    insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta)
    values (new.company_id, new.assignee_id, new.id, 'rework',
            jsonb_build_object('title', 'На доработку' || coalesce(' · ' || v_author, ''),
                               'body', v_title || v_due, 'url', '/tasks/' || new.id));
  end if;

  if tg_op = 'UPDATE' and new.status = 'done' and old.status is distinct from 'done' then
    insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta)
    values (new.company_id, new.assignee_id, new.id, 'done',
            jsonb_build_object('title', 'Принято' || coalesce(' · ' || v_author, ''),
                               'body', v_title, 'url', '/tasks/' || new.id));
  end if;

  if tg_op = 'UPDATE' and new.status = 'revoked' and old.status is distinct from 'revoked'
     and old.status in ('sent', 'accepted', 'in_progress', 'rework', 'pending_review') then
    insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta)
    values (new.company_id, new.assignee_id, new.id, 'revoked',
            jsonb_build_object('title', 'Отозвано' || coalesce(' · ' || v_author, ''),
                               'body', v_title, 'url', '/tasks/' || new.id));
  end if;

  return new;
end
$fn$;

-- ---------------------------------------------------------------------------
-- 7b. The thread: its other side is the one who runs the task (D-222)
-- ---------------------------------------------------------------------------
-- notify_outbox_message — body of 20260926120000_task_lifecycle.sql:742; one line changes: the
-- words of the thread go to task_owner(task) and the assignee, not to the author. On the
-- director's lane the owner is the director who gave it; on a department's task — the head who
-- runs it now, so a question or «Прошу срок» reaches the one who can answer it after the head
-- changed, and the former head hears nothing. Nobody owns it — the assignee's side only
create or replace function notify_outbox_message() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_task     tasks%rowtype;
  v_sender   text;
  v_words    text;
  v_title    text;
  v_question boolean := coalesce((new.meta->>'is_question')::boolean, false);
  v_request  boolean := coalesce((new.meta->>'time_request')::boolean, false);
  v_person   uuid;
begin
  -- status lines and system notes are not words of the conversation
  if new.type not in ('text', 'voice', 'photo') then
    return new;
  end if;
  -- these have a push of their own — declined / rework / pending_review / task_sent
  if coalesce((new.meta->>'decline_reason')::boolean, false)
     or coalesce((new.meta->>'rework_comment')::boolean, false)
     or coalesce((new.meta->>'report')::boolean, false)
     or coalesce((new.meta->>'handoff_note')::boolean, false) then
    return new;
  end if;

  select * into v_task from tasks t where t.id = new.task_id;
  if v_task.id is null then
    return new;
  end if;

  select case when p.role = 'director' then 'Директор'
              else nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') end
    into v_sender
    from profiles p where p.id = new.sender_id;
  v_sender := coalesce(v_sender, 'Сообщение');

  v_words := case
    when v_request then '«' || left(v_task.title, 60) || '» · ' || left(regexp_replace(coalesce(new.content, ''), '^Прошу срок ', ''), 100)
    when new.type = 'photo' then 'Фото' || case when coalesce(new.content, '') <> '' then ': ' || left(new.content, 100) else '' end
    when new.type = 'voice' then 'Голосовое' || case when coalesce(new.content, '') <> '' then ': ' || left(new.content, 100) else '' end
    else left(coalesce(new.content, ''), 120)
  end;

  v_title := case
    when v_request then 'Просит срок · ' || v_sender
    when v_question then 'Вопрос по «' || left(v_task.title, 60) || '»'
    else v_sender || ' · «' || left(v_task.title, 60) || '»'
  end;

  -- everybody in the thread but the one who wrote: the one who runs the task (task_owner, D-222)
  -- and the assignee
  for v_person in
    select distinct person
      from unnest(array[task_owner(v_task), v_task.assignee_id]) as person
     where person is not null and person <> new.sender_id
  loop
    -- still queued? then this is the same buzz — fold the new words into it; a request for
    -- time is a decision to make, never folded into chat
    if not v_request then
      update notification_deliveries d
         set meta = d.meta || jsonb_build_object(
               'count', coalesce((d.meta->>'count')::int, 1) + 1,
               'title', v_title,
               'body', (coalesce((d.meta->>'count')::int, 1) + 1)::text || ' '
                       || case when coalesce((d.meta->>'count')::int, 1) + 1 between 2 and 4
                               then 'новых сообщения' else 'новых сообщений' end
                       || ' · ' || v_words,
               'last_seq', new.seq,
               'message_id', new.id)
       where d.user_id = v_person
         and d.task_id = v_task.id
         and d.event_kind = 'message'
         and d.status = 'queued'
         and coalesce(d.meta->>'time_request', 'false') <> 'true';
    end if;

    if v_request or not found then
      insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta)
      values (new.company_id, v_person, v_task.id, 'message',
              jsonb_build_object(
                'title', v_title,
                'body', v_words,
                'url', '/tasks/' || v_task.id,
                -- one notification per task on the phone: a new word replaces the old bubble
                'tag', 'task:' || v_task.id,
                'count', 1,
                'last_seq', new.seq,
                'message_id', new.id,
                -- the director files a request under «Вопросы» (delivery_category)
                'is_question', v_question or v_request,
                'time_request', v_request));
    end if;
  end loop;

  return new;
end
$fn$;

-- task_question_answered — body of 20261123120000_deadline_fixes.sql:148; one rule changes: an
-- open question is answered by the one who runs the task (D-222) — its owner, or whoever runs it
-- writing in his own name (the director on any task, a head above) — not by its author, who may
-- be a head that left
create or replace function task_question_answered() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_task tasks%rowtype;
begin
  if coalesce((new.meta->>'is_question')::boolean, false)
     or coalesce((new.meta->>'nudge')::boolean, false) then
    return null;
  end if;

  select * into v_task from tasks t where t.id = new.task_id;
  if not found
     or not (new.sender_id = task_owner(v_task)
             or (new.sender_id = auth.uid() and can_run_task(v_task))) then
    return null;
  end if;

  -- «Когда срок?» is answered by a new deadline; «Какой формат?» waits for the author's words.
  -- The pattern is WHEN of lib/tasks/answers.ts; word edges are spelled out, as there.
  update task_messages m
     set meta = m.meta || jsonb_build_object('answered_at', to_jsonb(now()))
   where m.task_id = new.task_id
     and coalesce((m.meta->>'is_question')::boolean, false)
     and m.meta->>'answered_at' is null
     and (new.type <> 'system'
          or coalesce(m.content, '') ~* ('^[[:space:]]*(когда|к какому|до какого|на когда)([[:space:]?,.!]|$)'
                                         || '|(^|[[:space:],])срок([[:space:]?,.!]|$)'));

  return null;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 8. «Передать…» (D-223): the director's task stays on the manager, his person gets a subtask
-- ---------------------------------------------------------------------------
-- - only the one who holds the task, a manager (`forbidden`); an open task — sent, taken or back for
--   rework (`invalid_transition`); one open subtask at a time (`already_delegated`); the person is
--   active, of the company (`assignee_not_found`) and one of his (`not_your_person`)
-- - the manager's task is in work: he took the responsibility; the director's receipt says «принял»
-- - the subtask: from the manager, the task's words, details, deadline, urgency and voice; outside the
--   delivery window it waits for the morning (D-38); the manager's word rides in its push
-- - a line in each thread; the director hears nothing — it is the manager's to run
create function delegate_task(
  task_id uuid,
  assignee_id uuid,
  note text default null,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid    uuid := client_request_id;        -- the parameters shadow column names
  v_task_id uuid := task_id;
  v_person  uuid := assignee_id;
  v_company uuid := auth_company_id();
  v_user    uuid := auth.uid();
  v_task    tasks%rowtype;
  v_name    text;
  v_from    text;
  v_slot    timestamptz;
  v_child   uuid;
  v_note    text := nullif(btrim(coalesce(note, '')), '');
  v_result  jsonb;
begin
  if coalesce(auth_role(), '') <> 'manager' then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      -- the key is the caller's own: another person's key of the company is refused, never
      -- answered with that person's stored result (D-222)
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid and b.user_id is not distinct from v_user;
      if not found then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  select * into v_task from tasks t where t.id = v_task_id and t.company_id = v_company for update;
  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  if v_task.assignee_id is distinct from v_user then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if v_task.status not in ('sent', 'accepted', 'rework') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  select p.full_name into v_name
    from profiles p
   where p.id = v_person and p.company_id = v_company and p.is_active and p.role <> 'tv';
  if not found then
    raise exception 'assignee_not_found' using errcode = 'P0001';
  end if;
  if not coalesce(v_person in (select subordinates(v_user)), false) then
    raise exception 'not_your_person' using errcode = 'P0001';
  end if;

  if exists (select 1 from tasks c
              where c.delegated_from = v_task.id and c.status not in ('done', 'revoked')) then
    raise exception 'already_delegated' using errcode = 'P0001';
  end if;

  -- he took the responsibility: his own task is in work
  if v_task.status in ('sent', 'rework') then
    update tasks t set status = 'accepted' where t.id = v_task.id;
    if v_task.status = 'sent' then
      -- «принял» on the director's receipt, as «Принял» does (D-32)
      update notification_deliveries d
         set acted_at = now(), seen_at = coalesce(d.seen_at, now())
       where d.task_id = v_task.id and d.user_id = v_user and d.event_kind = 'task_sent' and d.acted_at is null;
    end if;
  end if;

  select nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') into v_from
    from profiles p where p.id = v_user;

  v_slot := next_delivery_slot(v_company, now());
  insert into tasks (company_id, author_id, assignee_id, title, body, deadline, priority, status,
                     scheduled_send_at, source, source_audio_path, source_transcript, delegated_from)
  values (v_company, v_user, v_person, v_task.title, v_task.body, v_task.deadline, v_task.priority,
          case when v_slot is null then 'sent'::task_status else 'scheduled'::task_status end,
          v_slot, v_task.source, v_task.source_audio_path, v_task.source_transcript, v_task.id)
  returning id into v_child;

  -- the director reads in the manager's task who does it now
  insert into task_messages (company_id, task_id, sender_id, type, content, meta)
  values (v_company, v_task.id, v_user, 'system', 'Передал: ' || v_name,
          jsonb_build_object('delegated_to', v_child, 'assignee_id', v_person));
  -- the person reads where it came from
  insert into task_messages (company_id, task_id, sender_id, type, content, meta)
  values (v_company, v_child, v_user, 'system', 'Передана' || coalesce(' от ' || v_from, ''),
          jsonb_build_object('delegated_from', v_task.id));
  if v_note is not null then
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_child, v_user, 'text', v_note, '{"handoff_note": true}'::jsonb);
    -- the manager's word rides in the subtask's own push, not in a second one
    update notification_deliveries d
       set meta = d.meta || jsonb_build_object('body', coalesce(d.meta->>'body', v_task.title) || ' · ' || left(v_note, 90))
     where d.task_id = v_child and d.event_kind = 'task_sent' and d.status = 'queued';
  end if;

  v_result := jsonb_build_object('task_id', v_task.id, 'child_task_id', v_child, 'assignee', v_name,
                                 'scheduled_send_at', v_slot);
  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

revoke execute on function delegate_task(uuid, uuid, text, uuid) from public, anon;
grant execute on function delegate_task(uuid, uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. transition_task: the manager accepting a subtask sends his own task up (D-223)
-- ---------------------------------------------------------------------------
create or replace function transition_task(
  task_id uuid,
  to_status task_status,
  payload jsonb default '{}',
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid    uuid := client_request_id;      -- the parameters shadow column names
  v_task    uuid := task_id;
  v_company uuid := auth_company_id();
  v_user    uuid := auth.uid();
  v_result  jsonb;
  v_status  task_status;
  v_author  uuid;
  v_title   text;
  v_reason  text := nullif(payload->>'reason', '');
  v_comment text := nullif(payload->>'comment', '');
  v_report_text text := nullif(payload->'report'->>'text', '');
  v_report_path text := nullif(payload->'report'->>'file_path', '');
  v_partial boolean := coalesce((payload->'report'->>'partial')::boolean, false);
  v_suggest uuid := nullif(payload->>'suggest_assignee_id', '')::uuid;
  v_suggest_name text;
  v_meta    jsonb := '{"decline_reason": true}'::jsonb;
  v_parent_id uuid;
  v_parent  tasks%rowtype;
  v_last_report bigint;
  v_from_seq    bigint;
  v_up_partial  boolean;
begin
  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;

    if not found then
      -- the key is the caller's own: another person's key of the company is refused, never
      -- answered with that person's stored result (D-222)
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid and b.user_id is not distinct from v_user;
      if not found then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  -- «Это к другому»: the colleague is checked before anything moves
  if to_status = 'declined' and v_suggest is not null then
    select p.full_name into v_suggest_name
      from profiles p
     where p.id = v_suggest and p.company_id = v_company and p.is_active and p.role <> 'tv';
    if not found then
      raise exception 'assignee_not_found' using errcode = 'P0001';
    end if;
    if v_suggest = v_user then
      raise exception 'same_assignee' using errcode = 'P0001';
    end if;
    v_meta := v_meta || jsonb_build_object('suggest_assignee_id', v_suggest, 'suggest_name', v_suggest_name);
    -- the suggestion travels on the reason's row: a refusal without words still carries one
    v_reason := coalesce(v_reason, 'Это не ко мне');
  end if;

  -- D-223: an accepted subtask may send its parent up — the parent's row is taken before the
  -- subtask's, the order of every path (parent → subtask)
  if to_status = 'done' then
    perform 1 from tasks p
     where p.id = (select t.delegated_from from tasks t where t.id = v_task and t.company_id = v_company)
       for update;
  end if;

  -- From a rework the assignee's next move is one tap — «Выполнено» or «Не могу» — but the guard
  -- knows only accepted → pending_review and accepted → declined, and rework → accepted is the
  -- assignee's own step: the same hand walks it here, in the same transaction as the handover,
  -- the guard's rules untouched. The client used to make it two calls, and a tab closed between
  -- them lost the report (D-130); rework → accepted queues no push of its own.
  if to_status in ('declined', 'pending_review') then
    update tasks t set status = 'accepted'
     where t.id = v_task and t.company_id = v_company and t.status = 'rework';
  end if;

  update tasks t set status = to_status
   where t.id = v_task and t.company_id = v_company
  returning t.status, t.author_id, t.title, t.delegated_from into v_status, v_author, v_title, v_parent_id;

  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;

  -- the reason of "Не могу" / the comment of a rework becomes a visible message
  if v_reason is not null then
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_task, coalesce(v_user, v_author), 'text', v_reason, v_meta);

    -- the director's push says why, not only that (the trigger queued it a moment ago)
    update notification_deliveries d
       set meta = d.meta || jsonb_build_object(
             'body', '«' || left(coalesce(v_title, 'Задача'), 60) || '» · ' || left(v_reason, 90)
                     || coalesce(' · предлагает: ' || nullif(split_part(v_suggest_name, ' ', 1), ''), ''))
     where d.task_id = v_task and d.event_kind = 'declined' and d.status = 'queued'
       and d.created_at >= now();
  elsif v_comment is not null then
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_task, coalesce(v_user, v_author), 'text', v_comment,
            '{"rework_comment": true}'::jsonb);
  end if;

  -- what was done, in the same transaction as the handover
  if v_report_text is not null or v_report_path is not null or v_partial then
    insert into task_messages (company_id, task_id, sender_id, type, content, file_path, meta)
    values (v_company, v_task, coalesce(v_user, v_author),
            case when v_report_path is not null then 'photo'::message_type else 'text'::message_type end,
            coalesce(v_report_text, case when v_partial and v_report_path is null then 'Сделано не всё' end),
            v_report_path,
            jsonb_build_object('report', true) || case when v_partial then '{"partial": true}'::jsonb else '{}'::jsonb end);
  end if;

  -- «сделано не всё» reaches the director's push too
  if v_partial and to_status = 'pending_review' then
    update notification_deliveries d
       set meta = d.meta || jsonb_build_object('title', coalesce(d.meta->>'title', 'На приёмку') || ' · не всё')
     where d.task_id = v_task and d.event_kind = 'pending_review' and d.status = 'queued'
       and d.created_at >= now();
  end if;

  v_result := jsonb_build_object('task_id', v_task, 'status', v_status);

  -- D-223: the manager accepted the work he passed on — his own task, still in his hands, goes up for
  -- review with the person's report. Accepted by anybody else (the director), the parent stays
  if v_status = 'done' and v_parent_id is not null then
    select * into v_parent from tasks p where p.id = v_parent_id and p.company_id = v_company for update;
    if found and v_parent.assignee_id = v_user and v_parent.status = 'accepted' then
      -- the outbox tells the one who runs the parent: «На приёмку · <manager>»
      update tasks p set status = 'pending_review' where p.id = v_parent.id;

      -- the last report of the subtask, in the person's own name: a photo opens only to rows of its
      -- sender's folder (/api/files/url); written after the parent's status line, as a handover is
      select max(m.seq) into v_last_report
        from task_messages m
       where m.task_id = v_task and m.meta->>'report' = 'true';
      if v_last_report is not null then
        select coalesce(max(s.seq), 0) into v_from_seq
          from task_messages s
         where s.task_id = v_task and s.type = 'status_change'
           and s.meta->>'new_status' = 'pending_review' and s.seq < v_last_report;
        insert into task_messages (company_id, task_id, sender_id, type, content, file_path, meta)
        select m.company_id, v_parent.id, m.sender_id, m.type, m.content, m.file_path,
               m.meta || jsonb_build_object('from_task', v_task)
          from task_messages m
         where m.task_id = v_task and m.meta->>'report' = 'true'
           and m.seq > v_from_seq and m.seq <= v_last_report
         order by m.seq;
        select bool_or(coalesce((m.meta->>'partial')::boolean, false)) into v_up_partial
          from task_messages m
         where m.task_id = v_task and m.meta->>'report' = 'true'
           and m.seq > v_from_seq and m.seq <= v_last_report;
        if coalesce(v_up_partial, false) then
          update notification_deliveries d
             set meta = d.meta || jsonb_build_object('title', coalesce(d.meta->>'title', 'На приёмку') || ' · не всё')
           where d.task_id = v_parent.id and d.event_kind = 'pending_review' and d.status = 'queued'
             and d.created_at >= now();
        end if;
      end if;
      v_parent.status := 'pending_review';
    end if;
    v_result := v_result || jsonb_build_object('parent_task_id', v_parent_id,
                                               'parent_status', case when v_parent.id is null then null else v_parent.status end);
  end if;

  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;

  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 10. The subtasks follow their parent (D-223)
-- ---------------------------------------------------------------------------
-- - the parent closed (recalled, or accepted) — its open subtasks are recalled; one never sent goes
--   away, as a recalled task held for later does (D-01)
-- - the parent's words, details, deadline or urgency changed — the same values in its open subtasks,
--   and in each the line and the one push of «Изменить задачу» (edit_task): a first push still waiting
--   takes the new words, a waiting «изменена» is rewritten; a subtask held for later changes quietly
-- Each subtask's own update runs this trigger again: the change goes down the whole chain and stops
-- at its end (a subtask is always younger than its parent; no task is its own parent). The guards
-- let these updates through: the one who changed the parent runs its subtasks, and where he no longer
-- does (a person moved on) task_follows_parent holds
create function tasks_subtasks_follow() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_child    tasks%rowtype;
  v_sender   uuid;
  v_title    text;
  v_body     text;
  v_priority task_priority;
  v_deadline timestamptz;
  v_text     boolean;
  v_details  boolean;
  v_urgency  boolean;
  v_date     boolean;
  v_parts    text[];
  v_line     text;
  v_label    text;
  v_when     text;
  v_request  boolean;
  v_stricter boolean;
  v_push     text;
  v_due      text;
  v_handoff  text;
begin
  if not exists (select 1 from tasks c
                  where c.delegated_from = new.id and c.status not in ('done', 'revoked')) then
    return null;
  end if;

  if new.status in ('done', 'revoked') and old.status is distinct from new.status then
    delete from tasks c where c.delegated_from = new.id and c.status = 'scheduled';
    update tasks c set status = 'revoked'
     where c.delegated_from = new.id and c.status not in ('done', 'revoked');
    return null;
  end if;

  if not (old.title is distinct from new.title or old.body is distinct from new.body
          or old.deadline is distinct from new.deadline or old.priority is distinct from new.priority) then
    return null;
  end if;

  for v_child in
    select * from tasks c
     where c.delegated_from = new.id and c.status not in ('done', 'revoked')
     order by c.created_at
     for update
  loop
    -- only what changed in the parent: what the manager set apart in the subtask otherwise stays
    v_title    := case when old.title    is distinct from new.title    then new.title    else v_child.title    end;
    v_body     := case when old.body     is distinct from new.body     then new.body     else v_child.body     end;
    v_priority := case when old.priority is distinct from new.priority then new.priority else v_child.priority end;
    v_deadline := case when old.deadline is distinct from new.deadline then new.deadline else v_child.deadline end;
    v_text     := v_title    is distinct from v_child.title;
    v_details  := v_body     is distinct from v_child.body;
    v_urgency  := v_priority is distinct from v_child.priority;
    v_date     := v_deadline is distinct from v_child.deadline;
    continue when not (v_text or v_details or v_urgency or v_date);

    update tasks c
       set title = v_title, body = v_body, priority = v_priority, deadline = v_deadline
     where c.id = v_child.id;

    -- held for later: nobody has seen it yet
    continue when v_child.status = 'scheduled';

    v_sender := coalesce(auth.uid(), v_child.author_id);

    if v_date then
      update task_messages m
         set meta = m.meta || jsonb_build_object('answered_at', to_jsonb(now()), 'answer', 'changed',
                                                 'final_deadline', v_deadline)
       where m.task_id = v_child.id
         and m.meta->>'time_request' = 'true'
         and m.meta->>'answered_at' is null;
      v_request := found;
      v_stricter := v_deadline is not null and (v_child.deadline is null or v_deadline < v_child.deadline);
      v_when := to_char(v_deadline at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI');
      v_label := case
        when v_deadline is null then 'Срок снят'
        when v_request then 'Новый срок: до ' || v_when
        when v_child.deadline is null then 'Назначен срок: до ' || v_when
        when v_stricter then 'Срок перенесён раньше: до ' || v_when
        else 'Срок продлён до ' || v_when
      end;
      insert into task_messages (company_id, task_id, sender_id, type, content, meta)
      values (v_child.company_id, v_child.id, v_sender, 'system', v_label,
              jsonb_build_object('deadline_changed', true,
                                 'old_deadline', v_child.deadline,
                                 'new_deadline', v_deadline,
                                 'stricter', v_stricter));
    end if;

    v_parts := '{}';
    if v_text and v_details then
      v_parts := v_parts || 'текст и подробности изменены'::text;
    elsif v_text then
      v_parts := v_parts || 'текст изменён'::text;
    elsif v_details then
      v_parts := v_parts || (case when v_child.body is null then 'добавлены подробности'
                                  when v_body is null then 'подробности убраны'
                                  else 'подробности изменены' end)::text;
    end if;
    if v_urgency then
      v_parts := v_parts || (case when v_priority = 'high' then 'отмечена срочной'
                                  when v_child.priority = 'high' then 'больше не срочная'
                                  else 'срочность изменена' end)::text;
    end if;
    if cardinality(v_parts) > 0 then
      v_line := array_to_string(v_parts, ', ');
      v_line := upper(left(v_line, 1)) || substr(v_line, 2);
      if v_text then
        v_line := v_line || ' · было «' || left(v_child.title, 120)
                  || case when char_length(v_child.title) > 120 then '…' else '' end || '»';
      end if;
      insert into task_messages (company_id, task_id, sender_id, type, content, meta)
      values (v_child.company_id, v_child.id, v_sender, 'system', v_line,
              jsonb_build_object('task_edited', true,
                                 'old_title', v_child.title, 'new_title', v_title,
                                 'old_body', v_child.body, 'new_body', v_body,
                                 'old_priority', v_child.priority, 'new_priority', v_priority));
    end if;

    -- one push to the subtask's person
    v_due := case when v_deadline > now() then ' · срок ' || push_when(v_deadline) else '' end;
    v_handoff := null;
    select m.content into v_handoff
      from task_messages m
     where m.task_id = v_child.id and m.meta->>'handoff_note' = 'true'
     order by m.seq desc limit 1;
    update notification_deliveries d
       set meta = d.meta || jsonb_build_object('body', left(v_title, 120) || v_due || coalesce(' · ' || left(v_handoff, 90), ''))
     where d.task_id = v_child.id and d.user_id = v_child.assignee_id
       and d.event_kind = 'task_sent' and d.status = 'queued';
    if not found then
      v_push := 'Задача изменена'
                || case when not v_date then ''
                        when v_deadline is null then ' · срок снят'
                        else ' · срок ' || push_when(v_deadline) end;
      update notification_deliveries d
         set meta = d.meta || jsonb_build_object('title', v_push, 'body', left(v_title, 120))
       where d.task_id = v_child.id and d.user_id = v_child.assignee_id
         and d.event_kind = 'task_edited' and d.status = 'queued';
      if not found then
        insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
        values (v_child.company_id, v_child.assignee_id, v_child.id, 'task_edited',
                jsonb_build_object('title', v_push, 'body', left(v_title, 120),
                                   'url', '/tasks/' || v_child.id, 'tag', 'task:' || v_child.id),
                coalesce(next_delivery_slot(v_child.company_id, now()), now()));
      end if;
    end if;
  end loop;

  return null;
end;
$fn$;

create trigger trg_tasks_subtasks_follow
  after update of status, title, body, deadline, priority on tasks
  for each row
  when (old.status is distinct from new.status
        or old.title is distinct from new.title or old.body is distinct from new.body
        or old.deadline is distinct from new.deadline or old.priority is distinct from new.priority)
  execute function tasks_subtasks_follow();

-- ---------------------------------------------------------------------------
-- 11. delete_department: not while the department has open work
-- ---------------------------------------------------------------------------
-- The body of 20261129100000_departments.sql:386 (its company lock and its own-key replay included); a department with open tasks (anything but done
-- and revoked, held ones too) is refused with `has_open_tasks`: their manager would be gone and
-- the tasks would fall into the director's lane unannounced. Closed tasks lose the department by its
-- foreign key (`set null`, let through by tasks_field_guard). Same signature: the grants stay
create or replace function delete_department(p_id uuid, client_request_id uuid default null) returns jsonb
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

  -- D-222: the department's open work is closed or moved first
  if exists (select 1 from tasks t
              where t.department_id = p_id and t.status not in ('done', 'revoked')) then
    raise exception 'has_open_tasks' using errcode = 'P0001';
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
