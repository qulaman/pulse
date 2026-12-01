-- A department in the task lists is the work of its people (D-241), and a subtask is due no later
-- than the order it came from (D-242).
--
--   1. departments_overview — body of 20261201110000_department_numbers.sql:98, plus three figures:
--      the director's own tasks (his lane, department_id null) to the people of each department —
--      `direct_open` (open: sent, taken, back for rework, handed in, refused), `direct_in_work`
--      (taken or back for rework) and `direct_waiting` (handed in or refused: they wait for the
--      director). A person counts in the department he is in now, a group's people in the group;
--      people without a department in none. The old figures keep their meaning — the tasks the heads
--      run, which the alarms of D-224 read. One line a piece of work: in the director's view an order a
--      head passed down counts here and its subtask not above; in a head's view the subtask counts
--      above and the order not here, nor the head's own task. The result's shape changes: drop and
--      create, the grants given again (signed-in people and the service; not anon)
--   2. delegate_task — body of 20261130120000_closures.sql:597, plus `new_deadline` (default null):
--      the subtask is due when the order is, or earlier if the head says so; later, or none while the
--      order has one — `deadline_past_parent`; a time already gone — `deadline_in_past`. The new
--      argument changes the signature: drop and create, the grants given again
--   3. tasks_department_stamp — body of 20261201100000_task_pairs.sql:191: a subtask written by a
--      signed-in person (delegate_task, a handover's or a pass's copy) is due no later than its order,
--      and has a deadline while the order has one (`deadline_past_parent`)
--   4. tasks_field_guard — body of 20261202100000_acting_head.sql:104: a subtask's deadline is never
--      moved past its order's, nor taken away while the order has one, whoever moves it — «Срок»,
--      «Согласовать», «Изменить задачу», a direct update, the director too (`deadline_past_parent`):
--      extend_task_deadline, answer_deadline_request and edit_task meet the rule here, unchanged
--   5. tasks_subtasks_follow — body of 20261129110000_department_tasks.sql:1960: the order's new
--      deadline reaches its subtasks as before, except that a subtask the head set earlier keeps its
--      own date while that date is no later than the order's new one, and work already handed in
--      keeps the date it was handed in against
--   3a. …and a copy of a handover or a pass carrying its task's own date past the order's is cut to
--      the order's date while that is ahead, instead of being refused
--   4a. …and a subtask sent back for rework from «handed in» is pulled in to its order's date while
--      that is ahead
--   6. The subtasks still to be done (held, sent, taken, back for rework) that are due past their
--      order, or have no deadline under an order with one, are pulled in to the order's date when that
--      date is still ahead — never to «now» or into the past: under an order already late a subtask
--      keeps its date till the director moves the order (the cascade then pulls it) — down the whole
--      chain, in one statement: a correction of the data, no line and no push. Work handed in and
--      closed is not touched. The rule for all three: a deadline is never pulled to a date gone
--
-- Signatures of 3–5 stay: create or replace keeps the grants.

-- ---------------------------------------------------------------------------
-- 1. departments_overview: the department is the work of its people
-- ---------------------------------------------------------------------------
drop function departments_overview(timestamptz);

create function departments_overview(p_now timestamptz default now())
returns table (department_id uuid, open int, in_work int, waiting int, overdue int, stale int,
               direct_open int, direct_in_work int, direct_waiting int)
language sql stable security definer set search_path = public
as $fn$
  with recursive me as (
    select auth_company_id() as company_id, coalesce(auth_role(), '') as role, auth.uid() as uid
  ),
  cfg as (
    select departments_stale_before(c.settings, p_now) as before
      from companies c join me on c.id = me.company_id
  ),
  -- the director and the secretary — the whole company; a head — the branch under the department
  -- they run (D-221); anybody else — nothing
  scope as (
    select d.id
      from departments d join me on d.company_id = me.company_id
     where me.role in ('director', 'secretary')
        or (me.role = 'manager'
            and d.id in (select department_tree(h.id)
                           from departments h
                          where h.head_id = me.uid and h.company_id = me.company_id))
  ),
  -- the director's view (and the secretary's): his own order passed down is counted in his lane, not
  -- in a department (D-224) — the subtasks whose chain starts there, all the way down. A head runs
  -- such a subtask: his view keeps it
  lane (id, depth) as (
    select c.id, 1
      from tasks c
      join tasks p on p.id = c.delegated_from
     where c.company_id = (select me.company_id from me)
       and p.company_id = c.company_id
       and (select me.role from me) in ('director', 'secretary')
       and p.department_id is null
       and c.status not in ('done', 'revoked')
    union all
    select c.id, l.depth + 1
      from lane l
      join tasks c on c.delegated_from = l.id
     where c.status not in ('done', 'revoked') and l.depth < 16
  ),
  -- the director's own tasks (his lane, department_id null) to the people of each department — whoever
  -- is in it now, a group's people in the group (D-241). One line a piece of work: in the director's
  -- view an order a head passed down is counted here, its subtask is not counted above (lane); in a
  -- head's view he counts the subtask above, so an order passed down is not counted here again, nor
  -- his own task
  direct as (
    select p.department_id as id,
           count(*)::int as open,
           count(*) filter (where t.status in ('accepted', 'in_progress', 'rework'))::int as in_work,
           count(*) filter (where t.status in ('pending_review', 'declined'))::int as waiting
      from tasks t
      join profiles p on p.id = t.assignee_id and p.company_id = t.company_id
     where t.company_id = (select me.company_id from me)
       and t.department_id is null
       and t.status in ('sent', 'accepted', 'in_progress', 'rework', 'pending_review', 'declined')
       and p.department_id in (select s.id from scope s)
       and t.assignee_id is distinct from (select me.uid from me)
       and ((select me.role from me) in ('director', 'secretary')
            or not exists (select 1 from tasks e
                            where e.delegated_from = t.id
                              and e.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review')))
     group by p.department_id
  )
  select s.id,
         count(t.id)::int,
         count(t.id) filter (where t.status in ('accepted', 'in_progress', 'rework'))::int,
         count(t.id) filter (where t.status in ('pending_review', 'declined'))::int,
         count(t.id) filter (where t.status in ('sent', 'accepted', 'in_progress', 'rework')
                               and t.deadline is not null and t.deadline < p_now)::int,
         count(t.id) filter (where t.status in ('sent', 'accepted', 'in_progress', 'rework')
                               and t.deadline is not null and t.deadline < p_now
                               and (t.deadline at time zone 'Asia/Aqtobe')::date < cfg.before)::int,
         coalesce(dr.open, 0),
         coalesce(dr.in_work, 0),
         coalesce(dr.waiting, 0)
    from scope s
    cross join cfg
    left join direct dr on dr.id = s.id
    left join tasks t
           on t.department_id = s.id
          and t.company_id = (select company_id from me)
          and t.status in ('sent', 'accepted', 'in_progress', 'rework', 'pending_review', 'declined')
          and t.id not in (select l.id from lane l)
          -- the echo: a task in hand whose work a person does in a live subtask is that subtask's
          and not (t.status in ('sent', 'accepted', 'in_progress', 'rework')
                   and exists (select 1 from tasks e
                                where e.delegated_from = t.id
                                  and e.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review')))
   group by s.id, cfg.before, dr.open, dr.in_work, dr.waiting
   order by s.id;
$fn$;

revoke execute on function departments_overview(timestamptz) from public, anon;
grant execute on function departments_overview(timestamptz) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. delegate_task: the subtask's deadline
-- ---------------------------------------------------------------------------
drop function delegate_task(uuid, uuid, text, uuid);

create function delegate_task(
  task_id uuid,
  assignee_id uuid,
  note text default null,
  client_request_id uuid default null,
  new_deadline timestamptz default null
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
  v_due     timestamptz;                   -- the subtask's deadline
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

  -- D-242: the subtask's deadline is the order's unless the head gives an earlier one; never later,
  -- and never none while the order has one
  v_due := coalesce(new_deadline, v_task.deadline);
  if new_deadline is not null and new_deadline <= now() then
    raise exception 'deadline_in_past' using errcode = 'P0001';
  end if;
  if v_task.deadline is not null and v_due > v_task.deadline then
    raise exception 'deadline_past_parent' using errcode = 'P0001';
  end if;

  select nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') into v_from
    from profiles p where p.id = v_user;

  v_slot := next_delivery_slot(v_company, now());
  insert into tasks (company_id, author_id, assignee_id, title, body, deadline, priority, status,
                     scheduled_send_at, source, source_audio_path, source_transcript, delegated_from)
  values (v_company, v_user, v_person, v_task.title, v_task.body, v_due, v_task.priority,
          case when v_slot is null then 'sent'::task_status else 'scheduled'::task_status end,
          v_slot, v_task.source, v_task.source_audio_path, v_task.source_transcript, v_task.id)
  returning id into v_child;

  -- he took the responsibility: his own task is in work. After the subtask is written, so the move
  -- is already an echo of the subtask's work: no «быстро принял» for passing it on (D-230), no «В
  -- работе» on the wall (task_echo)
  if v_task.status in ('sent', 'rework') then
    update tasks t set status = 'accepted' where t.id = v_task.id;
    if v_task.status = 'sent' then
      -- «принял» on the director's receipt, as «Принял» does (D-32)
      update notification_deliveries d
         set acted_at = now(), seen_at = coalesce(d.seen_at, now())
       where d.task_id = v_task.id and d.user_id = v_user and d.event_kind = 'task_sent' and d.acted_at is null;
    end if;
  end if;

  -- the director reads in the manager's task who does it now
  insert into task_messages (company_id, task_id, sender_id, type, content, meta)
  values (v_company, v_task.id, v_user, 'system', 'Делегировал: ' || v_name,
          jsonb_build_object('delegated_to', v_child, 'assignee_id', v_person));
  -- the person reads where it came from
  insert into task_messages (company_id, task_id, sender_id, type, content, meta)
  values (v_company, v_child, v_user, 'system', coalesce('Делегировал ' || v_from, 'Делегирована'),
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

revoke execute on function delegate_task(uuid, uuid, text, uuid, timestamptz) from public, anon;
grant execute on function delegate_task(uuid, uuid, text, uuid, timestamptz) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. The stamp: a subtask written is due no later than its order
-- ---------------------------------------------------------------------------
create or replace function tasks_department_stamp() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_uid    uuid := auth.uid();
  v_role   text;
  v_parent tasks%rowtype;
  v_dept   uuid;
  v_kind   text;                                -- the mark of this very copy: pass or handover
begin
  if v_uid is not null then
    select m.kind into v_kind
      from task_pass_marks m
     where m.new_task_id = new.id and m.user_id = v_uid
       and m.task_id = new.parent_task_id and m.assignee_id = new.assignee_id
       and m.kind in ('pass', 'handover')
       and m.txid = txid_current();
    -- who passed a copy on is pass_task's word only: the marked copy names its caller, any other
    -- insert of a signed-in person names nobody
    if new.passed_by is distinct from (case when v_kind = 'pass' then v_uid end) then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;
  end if;

  if new.delegated_from is not null then
    -- the parent's row is locked first: two subtasks written at once wait for each other, and the
    -- second sees the first. Every path takes the parent before its subtasks (delegate_task,
    -- task_handover, pass_task, transition_task, the cascade), so the order never crosses
    select * into v_parent from tasks p where p.id = new.delegated_from for update;
    if not found
       or v_parent.company_id is distinct from new.company_id
       or (v_uid is not null
           and ((v_parent.assignee_id is distinct from v_uid and v_kind is null)
                or v_parent.status not in ('sent', 'accepted', 'rework'))) then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;
    if v_uid is not null
       and exists (select 1 from tasks c
                    where c.delegated_from = new.delegated_from and c.status not in ('done', 'revoked')) then
      raise exception 'already_delegated' using errcode = 'P0001';
    end if;
    -- D-242: a subtask is due no later than its order, and has a deadline while the order has one. A
    -- copy of a handover or a pass that carries its task's own date is cut to the order's while that
    -- is still ahead (an order's date gone is never given: the copy keeps what it carries); a date
    -- written anew past the order's is refused
    if v_uid is not null and v_parent.deadline is not null
       and (new.deadline is null or new.deadline > v_parent.deadline) then
      if v_kind is not null
         and new.deadline is not distinct from (select o.deadline from tasks o where o.id = new.parent_task_id) then
        if v_parent.deadline > now() then
          new.deadline := v_parent.deadline;
        end if;
      else
        raise exception 'deadline_past_parent' using errcode = 'P0001';
      end if;
    end if;
  end if;

  if v_uid is null or v_kind is not null then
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
    -- D-227: voice is the director's — a head's task is typed by hand; a subtask is the order's
    -- words, the recording of whoever gave the order with them
    if new.delegated_from is not null then
      new.source            := v_parent.source;
      new.source_audio_path := v_parent.source_audio_path;
      new.source_transcript := v_parent.source_transcript;
    else
      new.source            := 'typed';
      new.source_audio_path := null;
      new.source_transcript := null;
    end if;
    -- a new task of his is no copy: the link to a source task is the marked copy's alone
    -- (task_handover, pass_task — kept above); his group is one he runs or wrote, or a new one
    if new.parent_task_id is not null then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;
    if new.group_id is not null
       and exists (select 1 from tasks g
                    where g.group_id = new.group_id
                      and not (g.company_id = new.company_id and (g.author_id = v_uid or can_run_task(g)))) then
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

-- ---------------------------------------------------------------------------
-- 4. The field guard: a subtask's deadline is never moved past its order's
-- ---------------------------------------------------------------------------
create or replace function tasks_field_guard() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_runs     boolean;
  v_follows  boolean := false;
  v_passing  boolean := false;
  v_words    boolean;
  v_unlinked boolean;
  v_probe    tasks;
  v_due      timestamptz;
begin
  if auth.uid() is null then
    return new;                                            -- service role / cron
  end if;

  -- a department's new head takes over what its former head passed down (save_department): this
  -- very task to the person the step names, in this call — its holder only, nothing else of it
  if new.assignee_id is distinct from old.assignee_id
     and exists (select 1 from task_pass_marks m
                  where m.task_id = old.id and m.kind = 'takeover' and m.user_id = auth.uid()
                    and m.assignee_id = new.assignee_id and m.txid = txid_current()) then
    v_probe := new;
    v_probe.assignee_id := old.assignee_id;
    v_probe.updated_at  := old.updated_at;
    if v_probe is not distinct from old then
      return new;
    end if;
  end if;

  -- a held task of a person switched off goes (profiles_left_held_tasks): a task that named it as
  -- its source loses the link — that trigger's step only, a level down
  v_unlinked := false;
  if new.parent_task_id is null and old.parent_task_id is not null and pg_trigger_depth() >= 2 then
    v_unlinked := exists (select 1 from tasks p join profiles a on a.id = p.author_id
                           where p.id = old.parent_task_id and p.status = 'scheduled' and not a.is_active);
  end if;

  -- the lane and the parent link are set once, at insert (D-222, D-223); only a department or a
  -- parent that is gone clears them — the foreign key's `set null`, run under the caller's uid —
  -- and a department removed leaves its closed tasks to the one above it: the departments' own
  -- trigger moves them, a level down (departments_history_up)
  if new.department_id is distinct from old.department_id
     and not (new.department_id is null
              and not exists (select 1 from departments d where d.id = old.department_id))
     and not (pg_trigger_depth() >= 2
              and old.status in ('done', 'revoked')
              and new.department_id is not null
              and new.department_id is not distinct from
                    (select d.parent_id from departments d where d.id = old.department_id)) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  if new.delegated_from is distinct from old.delegated_from
     and not (new.delegated_from is null
              and not exists (select 1 from tasks p where p.id = old.delegated_from)) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  -- who passed a copy on is written once, at insert (D-226); only a person who is gone clears it
  if new.passed_by is distinct from old.passed_by
     and not (new.passed_by is null
              and not exists (select 1 from profiles p where p.id = old.passed_by)) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  -- a handover points at a person of the same company, whoever writes it (the director too)
  if new.passed_to is distinct from old.passed_to and new.passed_to is not null
     and not exists (select 1 from profiles p where p.id = new.passed_to and p.company_id = new.company_id) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  -- the person changes in place only while the task waits unseen (edit_task's held task); work
  -- already sent, taken, handed in or closed changes hands as a copy (task_handover), whoever asks
  if new.assignee_id is distinct from old.assignee_id and old.status <> 'scheduled' then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  -- D-242: work handed in and sent back for rework goes on due no later than its order, while the
  -- order's date is still ahead (a date gone is never given: the order is moved first)
  if old.status = 'pending_review' and new.status = 'rework' and new.delegated_from is not null
     and new.deadline is not distinct from old.deadline then
    select p.deadline into v_due from tasks p where p.id = new.delegated_from;
    if v_due is not null and v_due > now() and (new.deadline is null or new.deadline > v_due) then
      new.deadline := v_due;
    end if;
  end if;
  -- D-242: a subtask's deadline is never moved past its order's, nor taken away while the order has
  -- one — by whoever moves it, the director included (he moves his order's first: the cascade follows)
  if new.delegated_from is not null and new.deadline is distinct from old.deadline
     and exists (select 1 from tasks p
                  where p.id = new.delegated_from and p.deadline is not null
                    and (new.deadline is null or new.deadline > p.deadline)) then
    raise exception 'deadline_past_parent' using errcode = 'P0001';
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
    -- «Передать» of the holder (D-226): pass_task's recall of this very task, to the marked person
    v_passing := exists (select 1 from task_pass_marks m
                          where m.task_id = old.id and m.user_id = auth.uid() and m.kind = 'pass'
                            and m.assignee_id = new.passed_to and m.txid = txid_current());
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
     or (new.parent_task_id is distinct from old.parent_task_id and not v_unlinked)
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
         and not ((v_runs or v_passing) and new.status = 'revoked' and old.status <> 'revoked'))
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
-- 5. The cascade: an earlier date of the head's stays while it fits
-- ---------------------------------------------------------------------------
create or replace function tasks_subtasks_follow() returns trigger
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
    -- the deadline (D-242): a subtask that kept the order's date follows it, wherever it goes; one the
    -- head set earlier keeps its own date while that is no later than the order's new one, and is
    -- pulled in to it otherwise. Work already handed in keeps the date it was handed in against
    v_deadline := case
                    when old.deadline is not distinct from new.deadline then v_child.deadline
                    when v_child.status = 'pending_review' then v_child.deadline
                    when v_child.deadline is not distinct from old.deadline then new.deadline
                    when new.deadline is not null
                         and (v_child.deadline is null or v_child.deadline > new.deadline) then new.deadline
                    else v_child.deadline
                  end;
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

-- ---------------------------------------------------------------------------
-- 6. The subtasks due past their order now
-- ---------------------------------------------------------------------------
-- As the service: the guards judge people, not this. Each chain is walked from its top, each link's
-- date worked out from the one above as it will be, and every link is written in one statement: the
-- cascade then finds each subtask at its date already and writes nothing (no line, no push); a
-- handed-in subtask it leaves as it is (part 5). The outbox and the wall hear only a change of status
do $$
declare
  v_moved int;
begin
  with recursive walk (id, due, depth) as (
    select t.id, t.deadline, 0
      from tasks t
     where t.delegated_from is null
       and exists (select 1 from tasks c where c.delegated_from = t.id)
    union all
    select c.id,
           case when c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework')
                     and w.due is not null and w.due > now()
                     and (c.deadline is null or c.deadline > w.due)
                then w.due
                else c.deadline end,
           w.depth + 1
      from walk w
      join tasks c on c.delegated_from = w.id
     where w.depth < 16
  )
  update tasks t
     set deadline = w.due
    from walk w
   where w.id = t.id and w.depth > 0
     and t.deadline is distinct from w.due;
  get diagnostics v_moved = row_count;
  raise notice 'subtasks pulled in to their order''s deadline: %', v_moved;
end
$$;
