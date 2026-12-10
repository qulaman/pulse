-- The chain upward (D-269): where the order above stands, kept on the subtask its doer handed in.
--
-- A subtask its head has accepted is `done`, but for its doer the work is not over while the order
-- above is still open — handed in and waiting for the director (or a head above), or back in its
-- holder's hands. The doer does not read that order (tasks_select stays as it is), so the base keeps
-- where it stands on the doer's own row: two columns written by SQL alone, read with the row and
-- carried by the socket of that row (lib/tasks/chain.ts `aboveOf`, `DOER_BOARD_FILTER`).
--
--   1. tasks.above_status, tasks.above_lane. Only on a `done` subtask that carries its order's work —
--      the newest subtask of the order (`created_at`, then `id`); an older one carries nothing. The
--      status of the order as it counts: its own while it is not `done` or heads the chain; while it
--      is a `done` subtask itself, its own `above_status` (that link is accepted too: look further
--      up). Closed above (`done`, `revoked`) or no order — null. `above_lane` — who decides at that
--      level: `head` when the order's task_owner() is a head, `director` otherwise (the director's
--      lane, a branch with no head at work). Null on every other row. A change of head or a stand-in
--      (D-236) leaves a lane already written as it is
--   2. task_above_lane, task_above_of — the rule, in one place; task_upward_refresh — the subtasks of
--      one order brought to it, each taken locked and read as it stands then (after a subtask's
--      deletion only the rows it writes are taken), only the rows whose value moves
--   3. trg_tasks_upward (before insert or update; its name sorts after every other before-trigger of
--      tasks, so the status guard has judged the move and nothing after it changes the row). Every
--      write of a row computes the two: whatever a request sent is replaced, and a person's own update
--      of them is refused (`forbidden_field_update`), as `late_fine` is. On the accept itself
--      (`pending_review → done`) the order is still in its holder's hands — transition_task sends it
--      up a statement later (D-223, D-234) — so the value is the one it is about to have,
--      `pending_review`: the subtask's row changes once, and the socket never shows its doer the work
--      done with nothing above. «The newest subtask» is judged by `created_at`: a task a person
--      inserts gets the base's time in it and in `updated_at` (no function of the base inserts a task
--      with its own `created_at`), so a time sent with the request decides nothing
--   4. trg_tasks_upward_follow (after update of the status or the two) — the order's subtasks follow
--      it, down the chain of any depth. trg_tasks_upward_born, trg_tasks_upward_gone (after insert,
--      after delete of a subtask) — a new subtask of the order carries its work and the older ones let
--      it go (passed down again after a return, recalled, refused); one deleted hands it back. These
--      writes set the two columns only (`updated_at` is stamped, as on every write of a task): no
--      status move, no line in the thread, no push, no points, no wall event (those triggers are of
--      the status, or write nothing without a move). Each link down is a trigger level deeper: a chain
--      of about 400 accepted links runs out of the stack (max_stack_depth 2MB) and the order's move
--      fails whole — a chain runs down the department tree, far shorter
--   5. trg_tasks_upward_settle (deferred to the commit) — a subtask accepted by a direct update, outside
--      transition_task, sent no order up: it gets the value of what is. After transition_task it finds
--      the value in place and writes nothing
--   6. The data: the done subtasks of an order still open get the two, in place — `updated_at` stays,
--      no other column moves; one statement, whole or not at all
--
-- The functions are the triggers' own: closed to the API roles.

-- ---------------------------------------------------------------------------
-- 1. The columns
-- ---------------------------------------------------------------------------
alter table tasks
  add column above_status task_status,
  add column above_lane   text constraint tasks_above_lane_check check (above_lane in ('director', 'head'));

comment on column tasks.above_status is
  'D-269: on a done subtask carrying its order''s work, the status of the order above as it counts (its own, or its above_status while it is a done subtask too); null when closed above and on every other row. Written by trg_tasks_upward alone';
comment on column tasks.above_lane is
  'D-269: who decides where the order above stands: head — its task_owner() is a head, director — otherwise; null with above_status';

-- ---------------------------------------------------------------------------
-- 2. The rule
-- ---------------------------------------------------------------------------
-- who decides on an order: a head, or the director (his lane; a branch with nobody at work)
create function task_above_lane(p_task tasks) returns text
language sql stable security definer set search_path = public
as $fn$
  select case when exists (select 1 from profiles h
                            where h.id = task_owner(p_task) and h.company_id = p_task.company_id
                              and h.role = 'manager')
              then 'head' else 'director' end
$fn$;

-- The two values of a row. `p_rise` — the row is being accepted right now (pending_review → done):
-- an order still in its holder's hands goes up in the same call (transition_task), so it counts as
-- handed in. Reads the tasks of the row's own company only
create function task_above_of(p_task tasks, p_rise boolean, out o_status task_status, out o_lane text)
language plpgsql security definer set search_path = public
as $fn$
declare
  v_order tasks%rowtype;
begin
  if p_task.status is distinct from 'done' or p_task.delegated_from is null then
    return;
  end if;
  -- the newest subtask of the order carries its work; an older one is settled
  if exists (select 1 from tasks c
              where c.delegated_from = p_task.delegated_from and c.company_id = p_task.company_id
                and c.id <> p_task.id
                and (c.created_at > p_task.created_at
                     or (c.created_at = p_task.created_at and c.id > p_task.id))) then
    return;
  end if;
  select * into v_order
    from tasks p
   where p.id = p_task.delegated_from and p.company_id = p_task.company_id;
  if not found then
    return;
  end if;

  if v_order.status = 'done' and v_order.delegated_from is not null then
    -- the link above is accepted too: where its own order stands
    o_status := v_order.above_status;
    o_lane   := v_order.above_lane;
  else
    o_status := case when p_rise and v_order.status in ('accepted', 'in_progress')
                     then 'pending_review'::task_status else v_order.status end;
    o_lane   := task_above_lane(v_order);
  end if;
  if o_status is null or o_status in ('done', 'revoked') then
    o_status := null;
    o_lane   := null;
  end if;
end;
$fn$;

-- the subtasks of one order brought to the rule; a row already right is not written. With `p_lock`
-- every subtask of the order is taken locked first, the older first, after the order (its move or
-- its new subtask is what calls this): a writer of a subtask still at work — an accept by a direct
-- update — is waited out, and the values are computed after, from the rows as they stand, never from
-- a status seen before that writer's commit. A subtask deleted calls it without: that path holds no
-- order, a move of the order may hold it and the older subtasks already, and there is nobody to wait
-- for — only a row whose value moves is taken, by its own update
create function task_upward_refresh(p_order uuid, p_company uuid, p_lock boolean) returns void
language plpgsql security definer set search_path = public
as $fn$
declare
  r record;
begin
  if p_order is null then
    return;
  end if;
  if p_lock then
    perform 1
       from tasks c
      where c.delegated_from = p_order and c.company_id = p_company
      order by c.created_at, c.id
        for update;
  end if;
  for r in
    select c.id, a.o_status, a.o_lane
      from tasks c
     cross join lateral task_above_of(c, false) a
     where c.delegated_from = p_order and c.company_id = p_company
       and (c.above_status is distinct from a.o_status or c.above_lane is distinct from a.o_lane)
     order by c.created_at, c.id
  loop
    update tasks t
       set above_status = r.o_status, above_lane = r.o_lane
     where t.id = r.id and t.company_id = p_company;
  end loop;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 3. The row: computed on every write, never taken from a request
-- ---------------------------------------------------------------------------
create function tasks_upward() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_rise   boolean := false;
  v_status task_status;
  v_lane   text;
begin
  if tg_op = 'INSERT' then
    -- a person's task is born at the base's time: «the newest subtask» is not the request's to say
    if auth.uid() is not null then
      new.created_at := now();
      new.updated_at := now();
    end if;
  else
    -- a person's own request does not write them; the base does, a trigger level down
    if auth.uid() is not null and pg_trigger_depth() < 2
       and (new.above_status is distinct from old.above_status
            or new.above_lane is distinct from old.above_lane) then
      raise exception 'forbidden_field_update' using errcode = 'P0001';
    end if;
    v_rise := old.status = 'pending_review';
  end if;

  select a.o_status, a.o_lane into v_status, v_lane
    from task_above_of(new, v_rise) a;
  new.above_status := v_status;
  new.above_lane   := v_lane;
  return new;
end;
$fn$;

-- after every other before-trigger of tasks (`upward` sorts after `updated_at`)
create trigger trg_tasks_upward
  before insert or update on tasks
  for each row execute function tasks_upward();

-- ---------------------------------------------------------------------------
-- 4. Down the chain
-- ---------------------------------------------------------------------------
create function tasks_upward_follow() returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  if tg_op = 'UPDATE' then
    -- the order moved: its subtasks follow, and theirs after them
    perform task_upward_refresh(new.id, new.company_id, true);
  elsif tg_op = 'INSERT' then
    -- a new subtask carries the order's work: the older ones let it go
    perform task_upward_refresh(new.delegated_from, new.company_id, true);
  else
    -- the newest one is gone: the one before it carries the work again (nothing locked ahead)
    perform task_upward_refresh(old.delegated_from, old.company_id, false);
  end if;
  return null;
end;
$fn$;

create trigger trg_tasks_upward_follow
  after update on tasks
  for each row
  when (old.status is distinct from new.status
        or old.above_status is distinct from new.above_status
        or old.above_lane is distinct from new.above_lane)
  execute function tasks_upward_follow();

create trigger trg_tasks_upward_born
  after insert on tasks
  for each row
  when (new.delegated_from is not null)
  execute function tasks_upward_follow();

create trigger trg_tasks_upward_gone
  after delete on tasks
  for each row
  when (old.delegated_from is not null)
  execute function tasks_upward_follow();

-- ---------------------------------------------------------------------------
-- 5. An accept outside transition_task, settled at the commit
-- ---------------------------------------------------------------------------
create function tasks_upward_settle() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_task   tasks%rowtype;
  v_status task_status;
  v_lane   text;
begin
  select * into v_task from tasks t where t.id = new.id and t.company_id = new.company_id;
  if not found then
    return null;
  end if;
  select a.o_status, a.o_lane into v_status, v_lane from task_above_of(v_task, false) a;
  if v_task.above_status is distinct from v_status or v_task.above_lane is distinct from v_lane then
    update tasks t set above_status = v_status, above_lane = v_lane where t.id = v_task.id;
  end if;
  return null;
end;
$fn$;

create constraint trigger trg_tasks_upward_settle
  after update on tasks
  deferrable initially deferred
  for each row
  when (old.status = 'pending_review' and new.status = 'done' and new.delegated_from is not null)
  execute function tasks_upward_settle();

revoke execute on function task_above_lane(tasks) from public, anon, authenticated;
revoke execute on function task_above_of(tasks, boolean) from public, anon, authenticated;
revoke execute on function task_upward_refresh(uuid, uuid, boolean) from public, anon, authenticated;
revoke execute on function tasks_upward() from public, anon, authenticated;
revoke execute on function tasks_upward_follow() from public, anon, authenticated;
revoke execute on function tasks_upward_settle() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. The data: the done subtasks of an order still open
-- ---------------------------------------------------------------------------
-- One update of the two columns. Its triggers: the guards pass the service; the status ones (outbox,
-- thread line, points, wall, time requests, subtasks' words) do not fire without the status in the
-- statement, and the wall's feed writes nothing without a move; trg_tasks_upward_follow brings the
-- links further down. `updated_at` is not stamped: the rows are what they were. One block, one
-- statement: the stamp is off only inside it, and however the file is applied the block is whole or
-- not at all (the table is held by the block's own `alter table` till the commit)
do $data$
begin
  alter table tasks disable trigger trg_tasks_updated_at;

  with due as (
    select s.id, a.o_status, a.o_lane
      from tasks s
     cross join lateral task_above_of(s, false) a
     where s.status = 'done' and s.delegated_from is not null
  )
  update tasks t
     set above_status = due.o_status, above_lane = due.o_lane
    from due
   where due.id = t.id
     and (t.above_status is distinct from due.o_status or t.above_lane is distinct from due.o_lane);

  alter table tasks enable trigger trg_tasks_updated_at;
end
$data$;
