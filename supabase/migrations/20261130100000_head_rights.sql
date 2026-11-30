-- A head's own rights (D-226, D-229): «Передать» — his task goes to any person of the company for
-- good — and the shape and the cards of his own team.
--
--   1. task_pass_marks       — the pass in progress: a row only pass_task writes, inside its own call
--   2. task_status_guard     — body of 20261129110000_department_tasks.sql:334: the marked recall
--   3. tasks_field_guard     — body of 20261129110000_department_tasks.sql:392: the marked handover pointer
--   4. tasks_department_stamp — body of 20261129110000_department_tasks.sql:268: the marked copy keeps
--                              its task's lane, author and parent
--   5. pass_task             — «Передать» of a manager
--  5b. delegate_task         — body of 20261129110000_department_tasks.sql:1644: the lines say
--                              «Делегировал», the meta stays
--  5c. notify_outbox_task    — body of 20261129110000_department_tasks.sql:1413: a passed copy's push
--                              says who passed it (tasks.passed_by)
--  5d. tasks_points          — body of 20261014120000_points_game.sql:93: a pass is no new task for
--                              the points
--  5e. task_messages_insert  — policy of 20261129110000_department_tasks.sql:240: a client writes the
--                              words of the thread only; task_question_answered — body of
--                              20261129110000_department_tasks.sql:1601: no cast of a client's meta
--   6. save_department, delete_department — a manager inside his own tree. Bodies of
--                              20261129100000_departments.sql:266 and 20261129110000_department_tasks.sql:2131
--   7. profiles_guard        — body of 20261129100000_departments.sql:124, plus a head's branch;
--                              profiles_update_manager — the rows that branch may touch
--   8. profile_phones_select, profile_phones_write (20261104120000_person_contact.sql:36, :42) and
--      avatars_insert_roster (same file, :130) — a head's people, a head's uploads
--   9. the settings the ticks read: company_settings_problems, notify_prefs_problems and their
--      helpers; update_company_settings (body of 20261104122000_dev_tools_flag.sql:13) and
--      set_notify_prefs (20260924150200_notify_prefs.sql:375) refuse a value SQL would fail to
--      cast; next_delivery_slot (20260911220000_reassign_window_reply_dedupe.sql:10) reads a broken
--      window as the default; the values already stored are checked once
--
-- How pass_task gets past the guards, and why a client cannot do the same. The guards hold for any
-- direct request: the holder of a task does not recall it (task_status_guard), the handover pointer
-- is frozen for him (tasks_field_guard), and a manager's insert is stamped into his own department
-- and to his own people (tasks_department_stamp). pass_task needs all three opened, for one task,
-- one copy and one person. What was weighed:
--   - a direct insert or update of `tasks` from PostgREST: the guards above refuse it as before — the
--     exception below is no new rule for a row, only for the call that marked it;
--   - calling the internal functions: task_handover, can_run_task, task_follows_parent and the trigger
--     functions are closed to clients (20261124120000_functions_closed_by_default); nothing new is
--     opened here but pass_task itself;
--   - a session setting (set_config) read by the guards: PostgREST gives a client no way to set one
--     today, but the safety would rest on every exposed function, now and later, never passing a
--     client's word to set_config, and on PostgREST never mapping headers to settings by name (older
--     versions did: request.header.*). Emptying request.jwt.claims for the call (auth.uid() null =
--     the service) would open every guard and every trigger for the whole call. Both rejected;
--   - chosen: a mark row. `task_pass_marks` has no grant for anon or authenticated and RLS without a
--     policy: only a definer function writes or reads it, and only pass_task does, after all its
--     checks. The mark names the task passed on, the copy's id (taken before the copy is written),
--     the caller and the person, and the transaction (txid_current()); pass_task deletes it before it
--     returns, so no mark outlives the call. The guards let through exactly that: the recall of the
--     marked task by the marked caller with passed_to = the marked person, and the insert of the
--     marked copy. Access to the mark is the grants-and-RLS mechanism every table here is audited by.
-- New functions start closed (20261124120000): pass_task has its own grant.

-- ---------------------------------------------------------------------------
-- 1. The pass in progress
-- ---------------------------------------------------------------------------
create table task_pass_marks (
  task_id     uuid primary key,            -- the task passed on
  new_task_id uuid not null unique,        -- its copy, not written yet when the mark is
  user_id     uuid not null,               -- the holder who passes it
  assignee_id uuid not null,               -- the person it goes to
  txid        bigint not null default txid_current()
);

comment on table task_pass_marks is
  'D-226: written and deleted by pass_task within its own call; the task guards let exactly the marked pass through. No client access';

alter table task_pass_marks enable row level security;
revoke all on task_pass_marks from public, anon, authenticated;

-- Who passed a copy on: a column of the task, written once by pass_task's insert (the stamp refuses
-- it on any other insert, the field guard freezes it). The outbox and the points read it — never a
-- message's meta, which a client writes (one forged line must not stop the tick of every company)
alter table tasks add column passed_by uuid references profiles on delete set null;

comment on column tasks.passed_by is
  'D-226: the holder who passed this copy on (pass_task); null — not a pass. Set at insert only';

-- the foreign key's `set null` and a pass chain's walk (tasks_points)
create index tasks_passed_by_idx on tasks (passed_by) where passed_by is not null;

-- ---------------------------------------------------------------------------
-- 2. The status guard: the holder recalls his task only as pass_task's step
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
    -- incl. declined: "Отменить"; a subtask goes with its closed parent (D-223); the holder's own
    -- «Передать» closes it inside pass_task, to the person the mark names (D-226)
    ok := uid is null or can_run_task(old) or task_follows_parent(old, new)
          or (old.assignee_id = uid
              and exists (select 1 from task_pass_marks m
                           where m.task_id = old.id and m.user_id = uid
                             and m.assignee_id = new.passed_to and m.txid = txid_current()));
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
-- 3. The field guard: the handover pointer of the holder's own pass
-- ---------------------------------------------------------------------------
create or replace function tasks_field_guard() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_runs    boolean;
  v_follows boolean := false;
  v_passing boolean := false;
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
                          where m.task_id = old.id and m.user_id = auth.uid()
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
-- 4. The stamp: the copy of a pass keeps its task's lane
-- ---------------------------------------------------------------------------
-- As 20261129110000 says, plus: the copy pass_task writes (the mark names this row, its parent, its
-- person and the caller, in this transaction) keeps the lane, the author and the parent of the task
-- passed on — the task is run by whoever ran it (D-226). A passed subtask stays its parent's, whoever
-- holds the parent; the parent is still open and has no other open subtask (the task passed on is
-- closed first)
create or replace function tasks_department_stamp() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_uid    uuid := auth.uid();
  v_role   text;
  v_parent tasks%rowtype;
  v_dept   uuid;
  v_pass   boolean := false;
begin
  if v_uid is not null then
    v_pass := exists (select 1 from task_pass_marks m
                       where m.new_task_id = new.id and m.user_id = v_uid
                         and m.task_id = new.parent_task_id and m.assignee_id = new.assignee_id
                         and m.txid = txid_current());
    -- who passed a copy on is pass_task's word only: the marked copy names its caller, any other
    -- insert of a signed-in person names nobody
    if new.passed_by is distinct from (case when v_pass then v_uid end) then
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
           and ((v_parent.assignee_id is distinct from v_uid and not v_pass)
                or v_parent.status not in ('sent', 'accepted', 'rework'))) then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;
    if v_uid is not null
       and exists (select 1 from tasks c
                    where c.delegated_from = new.delegated_from and c.status not in ('done', 'revoked')) then
      raise exception 'already_delegated' using errcode = 'P0001';
    end if;
  end if;

  if v_uid is null or v_pass then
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

-- ---------------------------------------------------------------------------
-- 5. «Передать» of a manager (D-226): the task goes to another person of the company for good
-- ---------------------------------------------------------------------------
-- - only the one who holds the task, a manager who leads a department now, and not a task of a
--   department he leads — that one he delegates (`forbidden`); an open task — sent, taken or back for
--   rework (`invalid_transition`); the person is an active one of the company's team — employee,
--   manager, shopkeeper, secretary — not the director, the wall, a switched-off or another company's
--   person (`assignee_not_found`), not himself (`same_assignee`). Any department: a pass is no
--   delegation, the person need not be his
-- - the task closes as the director's «Передать» closes it: passed_to, revoked, «Передана: Имя
--   Фамилия»; its open subtask is recalled by the cascade (tasks_subtasks_follow)
-- - the copy keeps the author and the lane (whoever ran the task runs the copy: its «На приёмку»
--   goes to the same task_owner), the subtask link, the words, deadline, urgency and voice;
--   parent_task_id is the task passed on (the voice's chain, /api/voice/audio-url); passed_by is the
--   caller (the push says «передал Марат», the points treat it as the same order); outside the
--   delivery window it waits for the morning (D-38)
-- - a push to the new person only: the holder does not hear of his own act, the one who runs the
--   task reads the line and sees the copy
-- - the parent of a passed subtask is locked before the subtask, the order of every path
create function pass_task(
  task_id           uuid,
  new_assignee_id   uuid,
  note              text default null,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid    uuid := client_request_id;        -- the parameters shadow column names
  v_task_id uuid := task_id;
  v_person  uuid := new_assignee_id;
  v_company uuid := auth_company_id();
  v_user    uuid := auth.uid();
  v_task    tasks%rowtype;
  v_name    text;
  v_from    text;
  v_slot    timestamptz;
  v_new_id  uuid;
  v_note    text := nullif(btrim(coalesce(note, '')), '');
  v_result  jsonb;
begin
  -- a manager is one who leads a department now (D-229): a role left without one passes nothing
  if coalesce(auth_role(), '') <> 'manager'
     or not exists (select 1 from departments d where d.head_id = v_user and d.company_id = v_company) then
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

  select * into v_task from tasks t where t.id = v_task_id and t.company_id = v_company;
  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  -- parent → subtask: a passed subtask's parent is taken first, then the task itself
  if v_task.delegated_from is not null then
    perform 1 from tasks p where p.id = v_task.delegated_from for update;
  end if;
  select * into v_task from tasks t where t.id = v_task_id for update;
  if v_task.assignee_id is distinct from v_user then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  -- a task of a department he leads he only delegates: passed on, its copy would stay his
  -- department's and he would run — accept — the work he was to do himself
  if coalesce(v_task.department_id in (select my_departments()), false) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if v_task.status not in ('sent', 'accepted', 'rework') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  if v_person = v_user then
    raise exception 'same_assignee' using errcode = 'P0001';
  end if;
  select p.full_name into v_name
    from profiles p
   where p.id = v_person and p.company_id = v_company and p.is_active
     and p.role in ('employee', 'manager', 'shopkeeper', 'secretary');
  if not found then
    raise exception 'assignee_not_found' using errcode = 'P0001';
  end if;

  select nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') into v_from
    from profiles p where p.id = v_user;

  -- the mark opens the guards for this pass only (the header says why); the copy's id is taken first
  v_new_id := gen_random_uuid();
  insert into task_pass_marks (task_id, new_task_id, user_id, assignee_id)
  values (v_task.id, v_new_id, v_user, v_person);

  -- the task closes first, with a pointer to where it went: a passed subtask's copy is then its
  -- parent's only open subtask, as the stamp requires (D-223)
  update tasks t set passed_to = v_person, status = 'revoked' where t.id = v_task.id;
  -- …and the holder hears nothing of a task he passed on himself: not the «Отозвано» the trigger
  -- queued a moment ago, nor a push of it still waiting for the window
  delete from notification_deliveries d
   where d.task_id = v_task.id and d.user_id = v_user and d.status = 'queued';
  insert into task_messages (company_id, task_id, sender_id, type, content, meta)
  values (v_company, v_task.id, v_user, 'system', 'Передана: ' || v_name,
          jsonb_build_object('reassigned_to', v_new_id, 'assignee_id', v_person));

  -- the same order for a new person; outside the delivery window it waits for the morning (D-38)
  v_slot := next_delivery_slot(v_company, now());
  insert into tasks (id, company_id, author_id, assignee_id, department_id, group_id, parent_task_id,
                     title, body, deadline, priority, status, scheduled_send_at,
                     source, source_audio_path, source_transcript, delegated_from, passed_by)
  values (v_new_id, v_company, v_task.author_id, v_person, v_task.department_id, v_task.group_id, v_task.id,
          v_task.title, v_task.body, v_task.deadline, v_task.priority,
          case when v_slot is null then 'sent'::task_status else 'scheduled'::task_status end,
          v_slot, v_task.source, v_task.source_audio_path, v_task.source_transcript, v_task.delegated_from,
          v_user);

  delete from task_pass_marks m where m.task_id = v_task.id;

  -- the new person learns where it came from — the name, never the holder's reason (D-45). The meta's
  -- `passed_by` is for the screen only; what the database reads is tasks.passed_by
  insert into task_messages (company_id, task_id, sender_id, type, content, meta)
  values (v_company, v_new_id, v_user, 'system',
          'Передана' || coalesce(' от ' || v_from, ''),
          jsonb_build_object('passed_from', v_task.id, 'from_assignee_id', v_user, 'passed_by', v_user));
  if v_note is not null then
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_new_id, v_user, 'text', v_note, '{"handoff_note": true}'::jsonb);
    -- the holder's word rides in the task's own push, after «передал Марат» the outbox wrote
    -- (notify_outbox_task): «Отчёт · срок завтра 18:00 · передал Марат · Срочно»
    update notification_deliveries d
       set meta = d.meta || jsonb_build_object('body', coalesce(d.meta->>'body', v_task.title) || ' · ' || left(v_note, 90))
     where d.task_id = v_new_id and d.event_kind = 'task_sent' and d.status = 'queued';
  end if;

  v_result := jsonb_build_object('old_task_id', v_task.id, 'new_task_id', v_new_id, 'assignee', v_name,
                                 'scheduled_send_at', v_slot);
  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

revoke execute on function pass_task(uuid, uuid, text, uuid) from public, anon;
grant execute on function pass_task(uuid, uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5b. «Делегировать» (D-226): the subtask to his own person has its own word now — «Передать» is
--     pass_task. Body of 20261129110000_department_tasks.sql:1644; only the two lines' words change,
--     their meta (delegated_to, delegated_from) stays — the screens read it, not the text
-- ---------------------------------------------------------------------------
create or replace function delegate_task(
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

-- ---------------------------------------------------------------------------
-- 5c. The outbox: a passed copy says who passed it (D-226)
-- ---------------------------------------------------------------------------
-- notify_outbox_task — body of 20261129110000_department_tasks.sql:1413; one branch changes: the
-- «Новая задача» of a copy with tasks.passed_by says «передал Марат» after its words and deadline,
-- and, going out of `scheduled`, the holder's word too. The title stays «Новая задача · <author>»:
-- the task is still its author's. Nothing here casts a value a client wrote: the publish tick sends
-- every company's held tasks in one statement, one bad row would stop them all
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
  v_body     text;
  v_passer   text;
  v_note     text;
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
    v_body := v_title || v_due;
    -- a manager's pass (D-226): who passed it — tasks.passed_by, which only pass_task writes, a
    -- person of the same company or no word at all. Sent at once, the holder's word is not written
    -- yet (pass_task adds it); a copy going out of `scheduled` carries it here
    if new.passed_by is not null then
      select nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') into v_passer
        from profiles p
       where p.id = new.passed_by and p.company_id = new.company_id;
      v_body := v_body || coalesce(' · передал ' || v_passer, '');
      if tg_op = 'UPDATE' then
        select m.content into v_note
          from task_messages m
         where m.task_id = new.id and m.meta->>'handoff_note' = 'true'
         order by m.seq desc
         limit 1;
        v_body := v_body || coalesce(' · ' || left(v_note, 90), '');
      end if;
    end if;
    insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
    values (new.company_id, new.assignee_id, new.id, 'task_sent',
            jsonb_build_object('title', 'Новая задача' || coalesce(' · ' || v_author, ''),
                               'body', v_body, 'url', '/tasks/' || new.id),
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
-- 5d. The points: a pass is the same order, not a new one (D-226)
-- ---------------------------------------------------------------------------
-- tasks_points — body of 20261014120000_points_game.sql:93, plus: a copy «Передать» made
-- (passed_by) pays no «быстро принял» — the order was taken once, by its first holder, and passing it
-- back and forth would pay again each round; «досрочно» and «в срок» count from the sending of the
-- chain's first task (up parent_task_id while the task is a pass copy), not from the pass
create or replace function tasks_points() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_settings jsonb;
  v_role     user_role;
  v_avail    availability_t;
  v_title    text := '«' || left(coalesce(new.title, 'Задача'), 60) || '»';
  v_sent     timestamptz;
  v_points   int;
  v_code     text;
  v_reason   text;
  v_first    tasks%rowtype;
  v_up       tasks%rowtype;
  v_depth    int := 0;
begin
  if new.status = old.status or new.assignee_id is null or new.status not in ('accepted', 'done') then
    return null;
  end if;

  select p.role, p.availability into v_role, v_avail from profiles p where p.id = new.assignee_id;
  if v_role is null or not team_role(v_role) then
    return null;
  end if;

  -- the streak is a fact of the work: kept whether points are on or off
  if new.status = 'done' then
    update profiles p
       set streak_count = task_streak_of(new.company_id, new.assignee_id),
           streak_updated_at = now()
     where p.id = new.assignee_id;
  end if;

  select c.settings into v_settings from companies c where c.id = new.company_id;
  if coalesce(v_settings ->> 'points_enabled', 'false') <> 'true' or new.author_id = new.assignee_id then
    return null;
  end if;

  -- a pass copy counts from its chain's first task (D-226); a chain is short, the depth only bounds it
  v_first := new;
  while v_first.passed_by is not null and v_first.parent_task_id is not null and v_depth < 64 loop
    select * into v_up from tasks t where t.id = v_first.parent_task_id and t.company_id = new.company_id;
    exit when not found;
    v_first := v_up;
    v_depth := v_depth + 1;
  end loop;
  v_sent := task_sent_at(v_first.id, coalesce(v_first.scheduled_send_at, v_first.created_at));

  if new.status = 'accepted' and old.status = 'sent' and new.accepted_at is not null and new.passed_by is null then
    v_points := points_rule(v_settings, 'quick_accept', 1);
    if v_points > 0
       and new.accepted_at <= v_sent + make_interval(mins => greatest(points_rule(v_settings, 'quick_accept_min', 10), 1)) then
      v_code := 'quick_accept';
      v_reason := 'принял быстро: ';
    end if;
  elsif new.status = 'done' and new.deadline is not null and new.completed_at is not null then
    if new.completed_at <= new.deadline then
      -- «досрочно» — handed over within the first half of the time it was given
      if new.deadline > v_sent and new.completed_at <= v_sent + (new.deadline - v_sent) / 2 then
        v_code := 'early';
        v_points := points_rule(v_settings, 'early', 5);
        v_reason := 'досрочно: ';
      else
        v_code := 'on_time';
        v_points := points_rule(v_settings, 'on_time', 3);
        v_reason := 'в срок: ';
      end if;
    elsif v_settings -> 'points_rules' ->> 'late_on' = 'true' and v_avail = 'active' then
      -- off by default (D-28); never on somebody away on leave or sick (D-09)
      v_code := 'late';
      v_points := -abs(points_rule(v_settings, 'late', 5));
      v_reason := 'после срока: ';
    end if;
  end if;

  if v_code is not null and v_points <> 0 then
    -- one bonus a task and rule: a second «Принято» cannot happen, a replayed update pays nothing (D-31)
    insert into point_transactions (company_id, user_id, amount, reason, source, rule_code, task_id)
    values (new.company_id, new.assignee_id, v_points, v_reason || v_title, 'auto_rule', v_code, new.id)
    on conflict (task_id, rule_code) where source = 'auto_rule' do nothing;
  end if;

  return null;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5e. The thread: a client writes its words, the database its lines (D-226)
-- ---------------------------------------------------------------------------
-- task_messages_insert — the policy of 20261129110000_department_tasks.sql:240, plus: a client inserts
-- only the words of the conversation (text, voice, photo — lib/tasks/thread-mutations.ts,
-- lib/media/message.ts, the offline outbox replaying their rows); status lines and system lines are
-- written by the definer functions and triggers alone, past this policy. Its meta holds only what
-- the client itself writes: `is_question` (a boolean, «Уточнить» —
-- components/tasks/list/useEmployeeControls.tsx) and `duration_ms` (a number, the length of a voice
-- message — components/tasks/thread/Composer.tsx, lib/media/replay.ts). Every other key — a request
-- for time, a reminder, a report, a refusal, a handover — is a function's word: written by a client
-- it would silence «Просрочено» or «Напомнить», or break the cast of an answer (answer_deadline_request)
alter policy task_messages_insert on public.task_messages
  with check (
    sender_id = (select auth.uid())
    and company_id = (select auth_company_id())
    and type in ('text', 'voice', 'photo')
    and jsonb_typeof(coalesce(meta, '{}'::jsonb)) = 'object'
    and not exists (
      select 1
        from jsonb_each(case when jsonb_typeof(meta) = 'object' then meta else '{}'::jsonb end) f
       where not ((f.key = 'is_question' and jsonb_typeof(f.value) = 'boolean')
                  or (f.key = 'duration_ms' and jsonb_typeof(f.value) = 'number')))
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

-- task_question_answered — body of 20261129110000_department_tasks.sql:1601; the flags are compared
-- as text, never cast: one message with a broken flag must not stop the task's thread
create or replace function task_question_answered() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_task tasks%rowtype;
begin
  if new.meta->>'is_question' = 'true' or new.meta->>'nudge' = 'true' then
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
     and m.meta->>'is_question' = 'true'
     and m.meta->>'answered_at' is null
     and (new.type <> 'system'
          or coalesce(m.content, '') ~* ('^[[:space:]]*(когда|к какому|до какого|на когда)([[:space:]?,.!]|$)'
                                         || '|(^|[[:space:],])срок([[:space:]?,.!]|$)'));

  return null;
end;
$fn$;

-- The lines already written: an open request for time whose date does not read as one would stop
-- «Согласовать» and «Оставить прежний» on its cast (answer_deadline_request) and keep «Просрочено»
-- quiet (overdue_alerts_due waits for the answer). It is closed as a closed task closes it
-- (close_time_requests: answered_at, answer = closed), each named in a notice. Nothing is refused
do $$
declare
  r      record;
  v_ok   boolean;
  v_shut int := 0;
begin
  for r in
    select m.id, m.task_id, m.meta->>'proposed_deadline' as proposed
      from task_messages m
     where m.meta->>'time_request' = 'true' and m.meta->>'answered_at' is null
  loop
    begin
      perform (r.proposed)::timestamptz;
      v_ok := true;
    exception when others then
      v_ok := false;
    end;
    continue when v_ok;
    update task_messages m
       set meta = m.meta || jsonb_build_object('answered_at', to_jsonb(now()), 'answer', 'closed')
     where m.id = r.id;
    v_shut := v_shut + 1;
    raise notice 'request for time % of task % closed: its date «%» is no date', r.id, r.task_id, r.proposed;
  end loop;
  raise notice 'requests for time with no date closed: %', v_shut;
end
$$;

-- ---------------------------------------------------------------------------
-- 6. The structure: a head shapes the groups below his own department (D-229)
-- ---------------------------------------------------------------------------
-- save_department, as 20261129100000 says, plus a manager: a group under a department of his tree
-- (p_parent_id in my_departments()), an edit of a group of his tree but not of his own department
-- (its name, head and place are the director's), a head from his own people (subordinates) or
-- none — otherwise `forbidden`. A person of his named head becomes a manager in the group, as
-- the director's act does (profiles_guard lets that one step through for him).
-- And, whoever saves: the role `manager` means «leads a department» (D-229). A head taken off or
-- replaced who leads nothing else is an employee again, in the same act — no manager is left
-- without a department to pass work on with (pass_task). trg_departments_head_left does it, from
-- inside the departments' own trigger: the departments are written by these two functions only (no
-- client grant), so no third path names or drops a head, and profiles_guard lets a head demote one
-- of his people only from there, never by a direct request. A head switched off or given another
-- role leaves his department by profiles_head_off
create or replace function save_department(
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
  v_role    text := coalesce(auth_role(), '');
  v_name    text := btrim(coalesce(p_name, ''));
  v_dep     departments;
  v_head    profiles;
  v_key     text;
  v_result  jsonb;
begin
  if v_role not in ('director', 'secretary', 'manager') then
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

  -- D-229: a head inside his own tree only — never at the top, beside it, or his own department
  if v_role = 'manager'
     and (p_parent_id is null
          or not coalesce(p_parent_id in (select my_departments()), false)
          or (p_id is not null
              and (not coalesce(p_id in (select my_departments()), false) or v_dep.head_id = v_user))
          or (p_head_id is not null
              and not coalesce(p_head_id in (select subordinates(v_user)), false))) then
    raise exception 'forbidden' using errcode = 'P0001';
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

  -- the head taken off or replaced stays in the department; leading nothing now, he is an employee
  -- (D-229) — trg_departments_head_left, fired by the update above
  v_result := jsonb_build_object('department', to_jsonb(v_dep));
  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

-- delete_department, as 20261129110000 says, plus a manager: a group of his tree, not his own
-- department (`forbidden`). His people stay in his tree — he may not take anybody out of it
-- (profiles_guard) — so the people of a group he removes go to the group above it, its head with
-- them; the director's and the secretary's removal leaves them without a department. Whoever
-- removes it, its head leads nothing now and is an employee again (D-229, as save_department says)
create or replace function delete_department(p_id uuid, client_request_id uuid default null) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid     uuid := client_request_id;
  v_company  uuid := auth_company_id();
  v_user     uuid := auth.uid();
  v_role     text := coalesce(auth_role(), '');
  v_dep      departments;
  v_people   int;
  v_children int;
  v_result   jsonb;
begin
  if v_role not in ('director', 'secretary', 'manager') then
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

  -- D-229: a head removes a group of his tree, never his own department
  if v_role = 'manager'
     and (not coalesce(p_id in (select my_departments()), false) or v_dep.head_id = v_user) then
    raise exception 'forbidden' using errcode = 'P0001';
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

  -- a head's group: its people one level up, still his (the parent is of his tree: the group is
  -- not his own department)
  if v_role = 'manager' then
    update profiles p set department_id = v_dep.parent_id where p.department_id = p_id;
  end if;

  -- its head leads nothing now (one person leads one department): an employee (D-229) — the
  -- update of head_id above fired trg_departments_head_left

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

-- A department lost its head (taken off, replaced, the department removed): the former head, if he
-- leads no other department and still works here, is an employee again (D-229). A trigger, not a
-- line of the two functions: its update of the card runs one trigger level down, and that is the
-- only place profiles_guard lets a head's demotion of one of his people through — a client's own
-- update of a card runs at the top level. A switched-off head keeps the role his history shows
create function departments_head_left() returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  if old.head_id is not null
     and (tg_op = 'DELETE' or new.head_id is distinct from old.head_id)
     and not exists (select 1 from departments d where d.head_id = old.head_id) then
    update profiles p set role = 'employee'
     where p.id = old.head_id and p.role = 'manager' and p.is_active;
  end if;
  return null;
end;
$fn$;

revoke execute on function departments_head_left() from public, anon, authenticated;

create trigger trg_departments_head_left
  after update of head_id or delete on departments
  for each row execute function departments_head_left();

-- ---------------------------------------------------------------------------
-- 7. The cards of a head's people (D-229)
-- ---------------------------------------------------------------------------
-- profiles_guard: the body of 20261129100000_departments.sql, plus a head's branch — on a card of
-- his own people (subordinates) only the position, the presence (vacation, sick) and the group inside
-- his tree; the streak as the tasks_points trigger writes it; the role employee → manager only as
-- save_department names the person head of a group of his tree, manager → employee only for one who
-- leads nothing, from trg_departments_head_left. Not the photo: an address written straight could be any picture, or another card's
-- file the server would then remove — /api/people/[id]/avatar writes it for him under the service
-- role, from the file it checked. His own card is everybody's rule below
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

  -- a head keeps the cards of his own people (D-229): what is allowed is put back, anything left
  -- changed is refused — a column added later is refused too. Anybody else's card reaches him only
  -- through a trigger (tasks_points writing the streak of a person outside his tree whose work he
  -- accepted): the rule below, as for everyone
  if v_role = 'manager' and old.id <> auth.uid()
     and coalesce(old.id in (select subordinates(auth.uid())), false) then
    v_probe := new;
    v_probe.position      := old.position;
    v_probe.availability  := old.availability;
    v_probe.department_id := old.department_id;
    -- the streak is the tasks_points trigger's (a head accepts his department's work, D-222)
    if pg_trigger_depth() >= 2 then
      v_probe.streak_count      := old.streak_count;
      v_probe.streak_updated_at := old.streak_updated_at;
    end if;
    -- save_department naming one of his people head of a group of his tree: a manager there;
    -- a head taken off leading nothing: an employee again — only from trg_departments_head_left
    -- (a trigger level down), never by his direct request
    if old.role = 'employee' and new.role = 'manager'
       and exists (select 1 from departments d
                    where d.head_id = new.id and d.id = new.department_id
                      and d.id in (select my_departments())) then
      v_probe.role := old.role;
    elsif old.role = 'manager' and new.role = 'employee' and pg_trigger_depth() >= 2
          and not exists (select 1 from departments d where d.head_id = new.id) then
      v_probe.role := old.role;
    end if;
    if v_probe is distinct from old then
      raise exception 'forbidden_field_update' using errcode = 'P0001';
    end if;
    -- nobody leaves his tree by his hand
    if new.department_id is distinct from old.department_id
       and not coalesce(new.department_id in (select my_departments()), false) then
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

-- the rows: a card of his people, before and after (the guard says which fields). Not his own
-- card — that is profiles_update_self
create policy profiles_update_manager on profiles for update to authenticated
  using (company_id = (select auth_company_id())
         and (select auth_role()) = 'manager'
         and id <> (select auth.uid())
         and id in (select subordinates((select auth.uid()))))
  with check (company_id = (select auth_company_id())
              and (select auth_role()) = 'manager'
              and id <> (select auth.uid())
              and department_id in (select my_departments()));

-- ---------------------------------------------------------------------------
-- 8. A head's people: their phone and photo
-- ---------------------------------------------------------------------------
alter policy profile_phones_select on profile_phones
  using (
    company_id = auth_company_id()
    and (auth_role() in ('director', 'secretary') or user_id = auth.uid()
         or (auth_role() = 'manager' and user_id in (select subordinates(auth.uid()))))
  );

-- the same reach as profiles_guard: the director — any card, the secretary — any but a director's,
-- a head — his own people's (D-229)
alter policy profile_phones_write on profile_phones
  using (
    company_id = auth_company_id()
    and exists (
      select 1 from profiles p
       where p.id = user_id
         and p.company_id = auth_company_id()
         and (auth_role() = 'director' or (auth_role() = 'secretary' and p.role <> 'director')
              or (auth_role() = 'manager' and p.id in (select subordinates(auth.uid()))))
    )
  )
  with check (
    company_id = auth_company_id()
    and exists (
      select 1 from profiles p
       where p.id = user_id
         and p.company_id = auth_company_id()
         and (auth_role() = 'director' or (auth_role() = 'secretary' and p.role <> 'director')
              or (auth_role() = 'manager' and p.id in (select subordinates(auth.uid()))))
    )
  );

-- {company_id}/{file}: exactly one folder, the writer's own company; a head who leads a department
-- uploads for his people from his own browser (lib/people/card-queries.ts) — the card gets the file
-- only through /api/people/[id]/avatar, which checks the person is his
alter policy avatars_insert_roster on storage.objects
  with check (
    bucket_id = 'avatars'
    and (public.auth_role() in ('director', 'secretary')
         or (public.auth_role() = 'manager' and exists (select 1 from public.my_departments())))
    and array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = public.auth_company_id()::text
  );

-- ---------------------------------------------------------------------------
-- 9. The settings the ticks read (D-226)
-- ---------------------------------------------------------------------------
-- A company's settings and a director's notification prefs are written by their own people
-- (update_company_settings, set_notify_prefs — open to the director and the secretary through
-- PostgREST), and read with casts by functions that go over every company at once: the delivery
-- window (`::time` in next_delivery_slot, called by the outbox, unseen_task_alerts_due, the repeats,
-- the daily report's tick), the secretary's escalation (`::int` in errands_due_escalation), the points
-- switch (`::boolean` in award_points, confirm_voice_batch, the wall), the daily report's dates
-- (`::date`). One company's «25:99» or «2026-13-01» would stop such a tick for all. So a value SQL
-- casts is checked when it is written: absent, or of its type within the bounds lib/settings.ts and
-- lib/push/prefs.ts give it (never stricter than the screen's own schema, which writes only these).
-- Keys SQL does not cast are the handlers' (zod). The checks live in plpgsql, not in a CASE of a SQL
-- function: the planner folds the constant branch of a CASE ahead of its condition, and a cast in it
-- would fail on the very value it guards against.

-- an integer within bounds: a JSON number with no fraction
create function settings_int_ok(p_value jsonb, p_lo bigint, p_hi bigint) returns boolean
language plpgsql immutable set search_path = public
as $fn$
declare
  v_text text;
begin
  if jsonb_typeof(p_value) is distinct from 'number' then
    return false;
  end if;
  v_text := p_value::text;
  if v_text !~ '^-?[0-9]{1,15}$' then
    return false;
  end if;
  return v_text::bigint between p_lo and p_hi;
end;
$fn$;

-- "ЧЧ:ММ" on the wall clock; the delivery window also takes "24:00" (a time casts it, the
-- screen's schema lets it by)
create function settings_clock_ok(p_value jsonb, p_midnight boolean default false) returns boolean
language plpgsql immutable set search_path = public
as $fn$
begin
  if jsonb_typeof(p_value) is distinct from 'string' then
    return false;
  end if;
  return p_value #>> '{}' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         or (p_midnight and p_value #>> '{}' = '24:00');
end;
$fn$;

-- a real calendar day "YYYY-MM-DD" (2026-02-30 is not one)
create function settings_day_ok(p_value jsonb) returns boolean
language plpgsql immutable set search_path = public
as $fn$
declare
  v_text text;
begin
  if jsonb_typeof(p_value) is distinct from 'string' then
    return false;
  end if;
  v_text := p_value #>> '{}';
  if v_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    return false;
  end if;
  begin
    return to_char(v_text::date, 'YYYY-MM-DD') = v_text;
  exception when others then
    return false;
  end;
end;
$fn$;

-- The keys of company.settings SQL casts that hold a bad value, as dotted paths; empty — none.
-- Given a patch, it checks what the patch writes (update_company_settings merges sections whole)
create function company_settings_problems(p_settings jsonb) returns text[]
language plpgsql immutable set search_path = public
as $fn$
declare
  v_bad  text[] := '{}';
  v      jsonb;
  r      record;
  v_item jsonb;
begin
  if jsonb_typeof(p_settings) is distinct from 'object' then
    return array['settings'];
  end if;

  if p_settings ? 'delivery_window' then
    v := p_settings -> 'delivery_window';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'delivery_window'::text;
    else
      if v ? 'from' and not settings_clock_ok(v -> 'from', true) then v_bad := v_bad || 'delivery_window.from'::text; end if;
      if v ? 'to' and not settings_clock_ok(v -> 'to', true) then v_bad := v_bad || 'delivery_window.to'::text; end if;
    end if;
  end if;

  if p_settings ? 'secretary' then
    v := p_settings -> 'secretary';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'secretary'::text;
    elsif v ? 'escalate_after_min' and not settings_int_ok(v -> 'escalate_after_min', 1, 60) then
      v_bad := v_bad || 'secretary.escalate_after_min'::text;
    end if;
  end if;

  if p_settings ? 'points_enabled' and jsonb_typeof(p_settings -> 'points_enabled') is distinct from 'boolean' then
    v_bad := v_bad || 'points_enabled'::text;
  end if;

  if p_settings ? 'points_rules' then
    v := p_settings -> 'points_rules';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'points_rules'::text;
    else
      for r in select * from (values ('quick_accept', 0, 1000), ('quick_accept_min', 1, 240), ('on_time', 0, 1000),
                                     ('early', 0, 1000), ('late', 0, 1000), ('daily_report', 0, 1000),
                                     ('daily_report_missed', 0, 1000)) x(k, lo, hi)
      loop
        if v ? r.k and not settings_int_ok(v -> r.k, r.lo, r.hi) then
          v_bad := v_bad || ('points_rules.' || r.k);
        end if;
      end loop;
      if v ? 'reactions' then
        if jsonb_typeof(v -> 'reactions') is distinct from 'object' then
          v_bad := v_bad || 'points_rules.reactions'::text;
        else
          for r in select e.key as k, e.value as val from jsonb_each(v -> 'reactions') e loop
            if not settings_int_ok(r.val, 0, 100000) then
              v_bad := v_bad || ('points_rules.reactions.' || r.k);
            end if;
          end loop;
        end if;
      end if;
    end if;
  end if;

  if p_settings ? 'daily_report' then
    v := p_settings -> 'daily_report';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'daily_report'::text;
    else
      if v ? 'workdays' then
        if jsonb_typeof(v -> 'workdays') is distinct from 'array' then
          v_bad := v_bad || 'daily_report.workdays'::text;
        elsif jsonb_array_length(v -> 'workdays') not between 1 and 7
              or exists (select 1 from jsonb_array_elements(v -> 'workdays') d(day) where not settings_int_ok(d.day, 1, 7)) then
          v_bad := v_bad || 'daily_report.workdays'::text;
        end if;
      end if;
      if v ? 'holidays' then
        if jsonb_typeof(v -> 'holidays') is distinct from 'array' then
          v_bad := v_bad || 'daily_report.holidays'::text;
        elsif jsonb_array_length(v -> 'holidays') > 400 then
          v_bad := v_bad || 'daily_report.holidays'::text;
        else
          for v_item in select h.day from jsonb_array_elements(v -> 'holidays') h(day) loop
            if not settings_day_ok(v_item) then
              v_bad := v_bad || 'daily_report.holidays'::text;
              exit;
            end if;
          end loop;
        end if;
      end if;
      for r in select * from (values ('work_start'), ('remind_at'), ('ask_from')) x(k) loop
        if v ? r.k and not settings_clock_ok(v -> r.k) then
          v_bad := v_bad || ('daily_report.' || r.k);
        end if;
      end loop;
      for r in select * from (values ('started_on'), ('checked_on')) x(k) loop
        if v ? r.k and jsonb_typeof(v -> r.k) <> 'null' and not settings_day_ok(v -> r.k) then
          v_bad := v_bad || ('daily_report.' || r.k);
        end if;
      end loop;
    end if;
  end if;

  if p_settings ? 'voice_retention' then
    v := p_settings -> 'voice_retention';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'voice_retention'::text;
    else
      if v ? 'closed_days' and not settings_int_ok(v -> 'closed_days', 7, 3650) then v_bad := v_bad || 'voice_retention.closed_days'::text; end if;
      if v ? 'orphan_days' and not settings_int_ok(v -> 'orphan_days', 7, 3650) then v_bad := v_bad || 'voice_retention.orphan_days'::text; end if;
    end if;
  end if;

  if p_settings ? 'departments' then
    v := p_settings -> 'departments';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'departments'::text;
    elsif v ? 'overdue_days' and not settings_int_ok(v -> 'overdue_days', 0, 14) then
      v_bad := v_bad || 'departments.overdue_days'::text;
    end if;
  end if;

  return v_bad;
end;
$fn$;

-- The keys of a director's notification prefs SQL casts (unseen_task_alerts_due, the quiet hours,
-- «Итог дня»), as lib/push/prefs.ts bounds them; empty — none
create function notify_prefs_problems(p_prefs jsonb) returns text[]
language plpgsql immutable set search_path = public
as $fn$
declare
  v_bad text[] := '{}';
  v     jsonb;
begin
  if jsonb_typeof(p_prefs) is distinct from 'object' then
    return array['prefs'];
  end if;
  if p_prefs ? 'unseen_after_min' and not settings_int_ok(p_prefs -> 'unseen_after_min', 5, 240) then
    v_bad := v_bad || 'unseen_after_min'::text;
  end if;
  if p_prefs ? 'day_summary_at' and jsonb_typeof(p_prefs -> 'day_summary_at') <> 'null'
     and not settings_clock_ok(p_prefs -> 'day_summary_at') then
    v_bad := v_bad || 'day_summary_at'::text;
  end if;
  if p_prefs ? 'quiet' then
    v := p_prefs -> 'quiet';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'quiet'::text;
    else
      if v ? 'from' and not settings_clock_ok(v -> 'from') then v_bad := v_bad || 'quiet.from'::text; end if;
      if v ? 'to' and not settings_clock_ok(v -> 'to') then v_bad := v_bad || 'quiet.to'::text; end if;
    end if;
  end if;
  return v_bad;
end;
$fn$;

revoke execute on function settings_int_ok(jsonb, bigint, bigint) from public, anon, authenticated;
revoke execute on function settings_clock_ok(jsonb, boolean) from public, anon, authenticated;
revoke execute on function settings_day_ok(jsonb) from public, anon, authenticated;
revoke execute on function company_settings_problems(jsonb) from public, anon, authenticated;
revoke execute on function notify_prefs_problems(jsonb) from public, anon, authenticated;

-- update_company_settings — body of 20261104122000_dev_tools_flag.sql:13, plus the check: a patch
-- with a value SQL would fail to cast is refused whole (`invalid_settings`, the paths in the
-- detail), nothing written. The patch is what is written: the sections arrive whole (app/api/settings)
create or replace function update_company_settings(patch jsonb) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_company  uuid := auth_company_id();
  v_settings jsonb;
  v_bad      text[];
begin
  if coalesce(auth_role(), '') not in ('director', 'secretary') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  v_bad := company_settings_problems(coalesce(patch, '{}'::jsonb) - 'dev_tools');
  if cardinality(v_bad) > 0 then
    raise exception 'invalid_settings' using errcode = 'P0001', detail = array_to_string(v_bad, ', ');
  end if;
  update companies c set settings = c.settings || (coalesce(patch, '{}'::jsonb) - 'dev_tools')
   where c.id = v_company
  returning c.settings into v_settings;
  return coalesce(v_settings, '{}'::jsonb);
end;
$fn$;

-- set_notify_prefs — body of 20260924150200_notify_prefs.sql:375, plus the check of the values SQL
-- casts (`bad_prefs`, as for a broken shape)
create or replace function set_notify_prefs(p_prefs jsonb) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_user    uuid := auth.uid();
  v_company uuid := auth_company_id();
begin
  if v_user is null or auth_role() is distinct from 'director' then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_prefs) is distinct from 'object' or length(p_prefs::text) > 8000 then
    raise exception 'bad_prefs' using errcode = 'P0001';
  end if;
  if cardinality(notify_prefs_problems(p_prefs)) > 0 then
    raise exception 'bad_prefs' using errcode = 'P0001';
  end if;

  insert into notification_prefs (user_id, company_id, prefs, updated_at)
  values (v_user, v_company, p_prefs, now())
  on conflict (user_id) do update set prefs = excluded.prefs, updated_at = now();

  with gone as (
    delete from notification_deliveries
     where user_id = v_user and status = 'queued' and claimed_at is null
    returning company_id, user_id, task_id, event_kind, channel, tier, attempts, meta, created_at, seen_at
  )
  insert into notification_deliveries (company_id, user_id, task_id, event_kind, channel, tier, attempts, meta, created_at, seen_at)
  select company_id, user_id, task_id, event_kind, channel, tier, attempts, meta, created_at, seen_at from gone;

  return notify_prefs_of(v_user);
end
$fn$;

-- next_delivery_slot — body of 20260911220000_reassign_window_reply_dedupe.sql:10: a window that does
-- not read as a time reads as the default 08:00–21:00 instead of failing. The outbox of every
-- company and unseen_task_alerts_due (one statement over all of them) ask it
create or replace function next_delivery_slot(p_company uuid, p_now timestamptz default now())
returns timestamptz
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_window jsonb;
  v_from   time := '08:00';
  v_to     time := '21:00';
  v_local  timestamp;
begin
  select coalesce(c.settings->'delivery_window', '{"from":"08:00","to":"21:00"}'::jsonb)
    into v_window from companies c where c.id = p_company;
  if settings_clock_ok(v_window -> 'from', true) then
    v_from := (v_window ->> 'from')::time;
  end if;
  if settings_clock_ok(v_window -> 'to', true) then
    v_to := (v_window ->> 'to')::time;
  end if;
  v_local := p_now at time zone 'Asia/Aqtobe';
  if v_local::time >= v_from and v_local::time < v_to then
    return null;                                          -- inside the window: send now
  end if;
  if v_local::time < v_from then
    return (v_local::date + v_from) at time zone 'Asia/Aqtobe';
  end if;
  return ((v_local::date + 1) + v_from) at time zone 'Asia/Aqtobe';
end;
$fn$;

-- The values already stored: a bad one goes (its reader takes the default, as for an absent key);
-- each is named in a notice. Nothing is refused here
do $$
declare
  r     record;
  v_bad text[];
  v_p   text;
begin
  for r in select c.id, c.name, c.settings from companies c loop
    v_bad := company_settings_problems(coalesce(r.settings, '{}'::jsonb) - 'dev_tools');
    continue when cardinality(v_bad) = 0;
    if 'settings' = any(v_bad) then
      update companies c set settings = '{}'::jsonb where c.id = r.id;
    else
      foreach v_p in array v_bad loop
        update companies c set settings = c.settings #- string_to_array(v_p, '.') where c.id = r.id;
      end loop;
    end if;
    raise notice 'settings of company % (%) reset to the defaults: %', r.id, r.name, array_to_string(v_bad, ', ');
  end loop;

  for r in select n.user_id, n.prefs from notification_prefs n loop
    v_bad := notify_prefs_problems(coalesce(r.prefs, '{}'::jsonb));
    continue when cardinality(v_bad) = 0;
    if 'prefs' = any(v_bad) then
      update notification_prefs n set prefs = '{}'::jsonb where n.user_id = r.user_id;
    else
      foreach v_p in array v_bad loop
        update notification_prefs n set prefs = n.prefs #- string_to_array(v_p, '.') where n.user_id = r.user_id;
      end loop;
    end if;
    raise notice 'notification prefs of % reset to the defaults: %', r.user_id, array_to_string(v_bad, ', ');
  end loop;
end
$$;
