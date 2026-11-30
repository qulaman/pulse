-- Task pairs (the order on a head and its subtask) after the departments wave: the work stays where it
-- is when it changes hands, an accepted subtask sends its order up whoever accepted it, an order is not
-- refused while its work is being done below, deleting takes the whole chain, «Очистить закрытые» is
-- the director's lane only, a removed group leaves its history to the department above, a person
-- switched off sends nothing in the morning; a person changes hands in place only on a held task; a
-- head's task is typed by hand (D-221…D-230, D-227).
--
--   0. task_pass_marks.kind — the marks the guards read: 'pass' (pass_task, as before), 'handover'
--      (task_handover's copy), 'rise' (transition_task: the order going up as its subtask's step).
--      Still written and deleted only inside one definer call; no client access (20261130100000)
--   1. task_handover — body of 20261129110000_department_tasks.sql:570. The copy keeps the work's place:
--      a subtask of an open order stays its subtask (delegated_from, author, department), whoever gets
--      it; a department's task stays the department's (author, department) when the new person is in
--      that department's tree; otherwise the caller's lane, as before. The copy is marked, so the stamp
--      keeps what this function wrote (the recording included — principle 5)
--   2. tasks_department_stamp — body of 20261130100000_head_rights.sql:268, plus: the copy task_handover
--      marked is kept as written, like pass_task's; a head's own task (D-227) is typed by hand — source
--      'typed', no recording, no transcript; a subtask carries exactly its order's recording; it
--      names no source task (parent_task_id — the marked copies' link only); its group_id names only
--      a group he runs or wrote, or a new one
--   3. tasks_field_guard — body of 20261130100000_head_rights.sql:149, plus: the person of a task
--      changes in place only while it is held (`scheduled`, edit_task) — for everyone, the director
--      included; an open task changes hands as a copy (task_handover). A removed department's closed
--      tasks move to the department above it, from the departments' own trigger (part 6); a task that
--      named a held task of a person switched off loses the link, from that trigger (part 8). The
--      holder's pass reads the 'pass' mark only
--   4. task_status_guard — body of 20261130120000_closures.sql:812, plus: «Не могу» on an order whose
--      subtask is open is refused (`subtask_open`) — the work is recalled first (D-223); the order goes
--      up for review as its accepted subtask's step (the 'rise' mark), whoever accepted it; the
--      holder's recall reads the 'pass' mark only
--   5. transition_task — body of 20261129110000_department_tasks.sql:1768: a subtask accepted by
--      anyone who runs it (its head, a new head, the head above, the director) sends its order from
--      `accepted` / `in_progress` up for review with the person's report, the holder switched off or
--      no longer a head as well; the one who accepted hears no «На приёмку» of his own act. Only the
--      accept this call makes (handed in → accepted) sends the order up, and only then does the answer
--      name it. A move to the status the task already has is refused (`invalid_transition`) and writes
--      nothing; a reason is written with a refusal only, a comment with a return, a report with a
--      hand-in — after the move the guard let through
--   6. departments_history_up (before delete on departments): a removed department leaves its closed
--      tasks to the department above it; a top department's go without one, as before (D-221)
--   7. delete_task — body of 20260916120000_delete_tasks.sql:9: the order's subtasks down the whole
--      chain go with it — the same work. purge_closed_tasks — same file, :38: the director's lane only
--      (`department_id is null`); the departments' closed and refused tasks stay, a closed subtask of
--      an order removed stays its department's history (delegated_from → null, its foreign key)
--   8. profiles_left_held_tasks (after update of is_active on profiles): a person switched off sends
--      nothing in the morning — what he held back for the window himself (his new tasks, his
--      «Делегировать») goes, as a held task recalled goes (D-01), the links to it cut first, as
--      delete_task cuts them; a copy in his name stays
--   9. confirm_voice_batch — body of 20261129120000_department_alerts.sql:49: voice and the parser are
--      the director's (D-227). A head's batch is the form «Новая задача» typed by hand: a batch of his
--      carrying a recording or spoken words is `forbidden`
--
-- Signatures stay: create or replace keeps the grants. New functions start closed (20261124120000):
-- the trigger functions below have no grant.

-- ---------------------------------------------------------------------------
-- 0. The marks: what kind of step a mark opens
-- ---------------------------------------------------------------------------
alter table task_pass_marks
  add column kind text not null default 'pass'
  constraint task_pass_marks_kind_check check (kind in ('pass', 'handover', 'rise'));

comment on table task_pass_marks is
  'D-226, D-223: written and deleted by a definer call within that call — pass_task (pass), task_handover (handover: the copy), transition_task (rise: task_id the order, new_task_id its accepted subtask, assignee_id the order''s holder). The task guards let exactly the marked step through. No client access';

-- ---------------------------------------------------------------------------
-- 1. task_handover: the work stays where it is
-- ---------------------------------------------------------------------------
-- The old task closes before the copy is written (the copy's id is taken first, the lines point at
-- it): one open subtask per order, as the stamp requires. Where the copy belongs:
-- - a subtask of an order still open (sent, accepted, rework) stays that order's subtask — its link,
--   author and department — whoever gives it to whomever: the holder keeps «делает …», the work goes
--   up by itself when it is accepted (D-223)
-- - a department's task given to a person of that department's tree stays the department's, with its
--   author: whoever ran it runs it still, its «На приёмку» goes to the same head (D-222)
-- - anything else is the caller's lane, as the stamp makes it: the director's task, or the task of the
--   department the head leads
-- The parent's row is taken before the old task's (parent → subtask, the order of every path)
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
  v_author  uuid := v_user;
  v_dept    uuid;
begin
  select nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') into v_from
    from profiles p where p.id = p_task.assignee_id;

  if p_task.delegated_from is not null then
    perform 1 from tasks p where p.id = p_task.delegated_from for update;
    select p.id into v_parent
      from tasks p
     where p.id = p_task.delegated_from and p.company_id = v_company
       and p.status in ('sent', 'accepted', 'rework');
  end if;

  if v_parent is not null then
    v_author := p_task.author_id;
    v_dept   := p_task.department_id;
  elsif p_task.department_id is not null
        and exists (select 1 from profiles p
                     where p.id = p_assignee and p.company_id = v_company
                       and p.department_id in (select department_tree(p_task.department_id))) then
    v_author := p_task.author_id;
    v_dept   := p_task.department_id;
  elsif auth_role() = 'manager' then
    select d.id into v_dept
      from departments d
     where d.head_id = v_user and d.company_id = v_company;
    if v_dept is null then
      raise exception 'no_department' using errcode = 'P0001';
    end if;
  else
    v_dept := null;
  end if;

  -- the mark names this copy: the stamp keeps it as written here
  v_new_id := gen_random_uuid();
  insert into task_pass_marks (task_id, new_task_id, user_id, assignee_id, kind)
  values (p_task.id, v_new_id, v_user, p_assignee, 'handover');

  -- the old one closes first, with a pointer to where the work went, in its own words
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
  insert into tasks (id, company_id, author_id, assignee_id, department_id, group_id, parent_task_id,
                     title, body, deadline, priority, status, scheduled_send_at,
                     source, source_audio_path, source_transcript, delegated_from)
  values (v_new_id, v_company, v_author, p_assignee, v_dept, p_task.group_id, p_task.id,
          p_title, p_body, p_deadline, p_priority,
          case when v_slot is null then 'sent'::task_status else 'scheduled'::task_status end,
          v_slot, p_task.source, p_task.source_audio_path, p_task.source_transcript,
          v_parent);

  delete from task_pass_marks m where m.task_id = p_task.id and m.kind = 'handover';

  -- the new person learns where it came from — the name, never the old holder's reason (D-45)
  insert into task_messages (company_id, task_id, sender_id, type, content, meta)
  values (v_company, v_new_id, v_user, 'system',
          'Передана' || coalesce(' от ' || v_from, ''),
          jsonb_build_object('passed_from', p_task.id, 'from_assignee_id', p_task.assignee_id));
  if v_note is not null then
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_new_id, v_user, 'text', v_note, '{"handoff_note": true}'::jsonb);
    -- the word rides in the task's own push, not in a second one
    update notification_deliveries d
       set meta = d.meta || jsonb_build_object('body', coalesce(d.meta->>'body', p_title) || ' · ' || left(v_note, 90))
     where d.task_id = v_new_id and d.event_kind = 'task_sent' and d.status = 'queued';
  end if;

  return v_new_id;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 2. The stamp
-- ---------------------------------------------------------------------------
-- As 20261130100000 says, plus:
-- - the copy task_handover marked (this row, its old task, its person and the caller, in this
--   transaction) is kept as written, like pass_task's copy: its place and its recording are that
--   function's word (part 1)
-- - a head's own task is typed by hand (D-227): source 'typed', no recording, no transcript; a subtask
--   carries its order's recording and words, exactly (principle 5: the person hears the director)
-- - it names no source task (parent_task_id is a copy's link, written by the marked copies only);
--   its group_id is a group whose tasks are all his to run or his own, or a new one (`forbidden`)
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
-- 3. The field guard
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
begin
  if auth.uid() is null then
    return new;                                            -- service role / cron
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
-- 4. The status guard
-- ---------------------------------------------------------------------------
-- A direct update and transition_task both pass this guard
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
    -- the work is being done below: the holder recalls it first, then refuses (D-223)
    if ok and uid is not null
       and exists (select 1 from tasks c
                    where c.delegated_from = old.id
                      and c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review')) then
      raise exception 'subtask_open' using errcode = 'P0001';
    end if;
  elsif old.status in ('accepted', 'in_progress') and new.status = 'pending_review' then
    if uid is not null
       and exists (select 1 from task_pass_marks m
                    where m.task_id = old.id and m.kind = 'rise' and m.user_id = uid
                      and m.txid = txid_current()) then
      -- the order goes up as the step of its subtask accepted (D-223), whoever accepted it
      ok := true;
    else
      ok := uid is null or (old.status = 'accepted' and uid = old.assignee_id);
      -- the holder does not hand in his own task while its subtask waits on his desk handed in
      -- (D-230): he accepts that work first, returns it, or recalls it
      if ok and uid is not null
         and exists (select 1 from tasks c where c.delegated_from = old.id and c.status = 'pending_review') then
        raise exception 'subtask_waits' using errcode = 'P0001';
      end if;
    end if;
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
                           where m.task_id = old.id and m.user_id = uid and m.kind = 'pass'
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
-- 5. transition_task: an accepted subtask sends its order up, whoever accepted it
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
  v_old     task_status;                    -- the task's status before this call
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

  -- the task as it is now, locked: a move is judged from here. A move to where the task already is
  -- moves nothing and writes nothing — every line below follows a move the status guard let through
  -- (a retry of the same key got its stored answer above)
  select t.status into v_old
    from tasks t
   where t.id = v_task and t.company_id = v_company
     for update;
  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  if v_old = to_status then
    raise exception 'invalid_transition' using errcode = 'P0001';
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

  -- the reason of "Не могу" / the comment of a rework becomes a visible message — each with its own
  -- move only: a reason with a refusal, a comment with a return, a report with a hand-in
  if v_reason is not null and v_status = 'declined' then
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_task, coalesce(v_user, v_author), 'text', v_reason, v_meta);

    -- the director's push says why, not only that (the trigger queued it a moment ago)
    update notification_deliveries d
       set meta = d.meta || jsonb_build_object(
             'body', '«' || left(coalesce(v_title, 'Задача'), 60) || '» · ' || left(v_reason, 90)
                     || coalesce(' · предлагает: ' || nullif(split_part(v_suggest_name, ' ', 1), ''), ''))
     where d.task_id = v_task and d.event_kind = 'declined' and d.status = 'queued'
       and d.created_at >= now();
  elsif v_comment is not null and v_status = 'rework' then
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_task, coalesce(v_user, v_author), 'text', v_comment,
            '{"rework_comment": true}'::jsonb);
  end if;

  -- what was done, in the same transaction as the handover
  if v_status = 'pending_review' and (v_report_text is not null or v_report_path is not null or v_partial) then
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

  -- D-223: the work passed on is accepted — by whoever runs the subtask: its head, a head who came
  -- after him, the head above, the director. The order, still in its holder's hands, goes up for
  -- review with the person's report — the holder switched off or no longer a head as well: the work
  -- is done, it goes up by itself. Only the accept this very call made — handed in → accepted, which
  -- the guard lets through for whoever runs the subtask, never its own person; the order's move is
  -- that accept's step, marked for the status guard. The answer names the order only when it went up
  if v_status = 'done' and v_old = 'pending_review' and v_parent_id is not null then
    select * into v_parent from tasks p where p.id = v_parent_id and p.company_id = v_company for update;
    if found and v_parent.status in ('accepted', 'in_progress') then
      if v_user is not null then
        insert into task_pass_marks (task_id, new_task_id, user_id, assignee_id, kind)
        values (v_parent.id, v_task, v_user, v_parent.assignee_id, 'rise');
      end if;
      -- the outbox tells the one who runs the parent: «На приёмку · <holder>»
      update tasks p set status = 'pending_review' where p.id = v_parent.id;
      delete from task_pass_marks m where m.task_id = v_parent.id and m.kind = 'rise';
      -- …but not the one who has just accepted the work: the order is on his desk already
      if v_user is not null then
        delete from notification_deliveries d
         where d.task_id = v_parent.id and d.user_id = v_user
           and d.event_kind = 'pending_review' and d.status = 'queued';
      end if;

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
      v_result := v_result || jsonb_build_object('parent_task_id', v_parent.id, 'parent_status', 'pending_review');
    end if;
  end if;

  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;

  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. A removed department leaves its history to the department above it
-- ---------------------------------------------------------------------------
-- Departments are removed by delete_department only (no client grant), and only with no open work
-- (`has_open_tasks`): what is left are closed tasks. They stay the department above's — its head
-- keeps the history of his group; a top department's go without one by the foreign key, as before.
-- A trigger, not a line of delete_department: its update runs a level down, the one place
-- tasks_field_guard lets a task's department move up (part 3)
create function departments_history_up() returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  if old.parent_id is not null then
    update tasks t set department_id = old.parent_id
     where t.department_id = old.id and t.company_id = old.company_id
       and t.status in ('done', 'revoked');
  end if;
  return old;
end;
$fn$;

revoke execute on function departments_history_up() from public, anon, authenticated;

create trigger trg_departments_history_up
  before delete on departments
  for each row execute function departments_history_up();

-- ---------------------------------------------------------------------------
-- 7. Deleting
-- ---------------------------------------------------------------------------
-- «Удалить» of the director: the task and its subtasks down the whole chain — the same work, never
-- left alive below an order that is gone. Messages, receipts and reads go by their foreign keys;
-- point_transactions are append-only (principle 4): the award stays, its link to the task is cut; a
-- copy made by «Передать» keeps living with parent_task_id cleared. Another company's id is
-- `task_not_found`. `deleted` counts every task removed
create or replace function delete_task(task_id uuid) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_task    uuid := task_id;
  v_company uuid := auth_company_id();
  v_status  task_status;
  v_ids     uuid[];
  v_count   int;
begin
  if auth_role() is distinct from 'director' then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select t.status into v_status
    from tasks t
   where t.id = v_task and t.company_id = v_company
     for update;

  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;

  -- a subtask is always younger than its order and never its own: the walk ends; the depth bounds it
  with recursive chain (id, depth) as (
    select v_task, 0
    union all
    select c.id, ch.depth + 1
      from tasks c
      join chain ch on c.delegated_from = ch.id
     where c.company_id = v_company and ch.depth < 64
  )
  select array_agg(distinct ch.id) into v_ids from chain ch;

  update point_transactions p set task_id = null where p.task_id = any(v_ids);
  update tasks t set parent_task_id = null where t.parent_task_id = any(v_ids);

  with gone as (
    delete from tasks t where t.id = any(v_ids) and t.company_id = v_company
    returning t.id
  )
  select count(*) into v_count from gone;

  return jsonb_build_object('deleted', v_count, 'status', v_status);
end;
$fn$;

-- «Очистить закрытые»: the director's own lane — every done / declined / revoked task with no
-- department (what his «Закрытые» shows and counts). A department's tasks are its head's history,
-- and a department's refused task is open work waiting for its head: neither is touched. A closed
-- subtask of an order removed stays its department's, without the link (its foreign key)
create or replace function purge_closed_tasks() returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_company uuid := auth_company_id();
  v_ids     uuid[];
  v_count   int;
begin
  if auth_role() is distinct from 'director' then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(t.id), '{}') into v_ids
    from tasks t
   where t.company_id = v_company and t.department_id is null
     and t.status in ('done', 'declined', 'revoked');

  update point_transactions p set task_id = null where p.task_id = any(v_ids);
  update tasks t set parent_task_id = null where t.parent_task_id = any(v_ids);

  with gone as (
    delete from tasks t where t.id = any(v_ids) and t.company_id = v_company
    returning t.id
  )
  select count(*) into v_count from gone;

  return jsonb_build_object('deleted', v_count);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 8. A person switched off sends nothing in the morning
-- ---------------------------------------------------------------------------
-- What he himself held back for the window goes, as a held task recalled goes (revoke_task deletes
-- it, D-01): his own new tasks and his own «Делегировать» — nobody has seen them, and nobody would
-- answer for them. A copy (parent_task_id: task_handover, pass_task) is no new order: it is work
-- already given once, its first task is closed, and a copy keeps its task's author — often made by
-- somebody else in his name. It stays and goes out in the morning, as any open task of a person who
-- left. What still points at a task that goes is cut first, as delete_task cuts it: an award keeps
-- its row (principle 4), a task that named it as its source lives on without the link
-- (tasks_field_guard lets exactly that step through, a level down); its lines and receipts go by
-- their foreign keys
create function profiles_left_held_tasks() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(t.id), '{}') into v_ids
    from tasks t
   where t.author_id = new.id and t.company_id = new.company_id and t.status = 'scheduled'
     and t.parent_task_id is null;
  if cardinality(v_ids) = 0 then
    return null;
  end if;

  update point_transactions p set task_id = null where p.task_id = any(v_ids);
  update tasks t set parent_task_id = null where t.parent_task_id = any(v_ids);
  delete from tasks t where t.id = any(v_ids);
  return null;
end;
$fn$;

revoke execute on function profiles_left_held_tasks() from public, anon, authenticated;

create trigger trg_profiles_left_held_tasks
  after update of is_active on profiles
  for each row
  when (old.is_active and not new.is_active)
  execute function profiles_left_held_tasks();

-- ---------------------------------------------------------------------------
-- 9. confirm_voice_batch: the director's voice, a head's form typed by hand
-- ---------------------------------------------------------------------------
create or replace function confirm_voice_batch(
  payload jsonb,
  client_request_id uuid,
  p_now timestamptz default now()
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid       uuid := client_request_id;   -- the parameter shadows a column name
  v_company    uuid;
  v_user       uuid := auth.uid();
  v_role       text := coalesce(auth_role(), '');   -- D-222
  v_result     jsonb;
  v_window     jsonb;
  v_from       time;
  v_to         time;
  v_local      timestamp;                   -- p_now seen from Asia/Aqtobe
  v_quiet      boolean;
  v_force      boolean := coalesce((payload->>'force_now')::boolean, false);
  v_window_at  timestamptz;                 -- next start of the delivery window
  v_entity     jsonb;
  v_kind       text;
  v_groups     jsonb := '{}'::jsonb;               -- entity group key -> generated uuid
  v_gkey       text;
  v_group      uuid;
  v_assignee   uuid;
  v_status     task_status;
  v_send_at    timestamptz;
  v_id         uuid;
  v_task_ids   uuid[] := '{}'::uuid[];
  v_ann_ids    uuid[] := '{}'::uuid[];
  v_rem_ids    uuid[] := '{}'::uuid[];
  v_rec_ids    uuid[] := '{}'::uuid[];
  v_note_ids   uuid[] := '{}'::uuid[];
  v_event_ids  uuid[] := '{}'::uuid[];
  v_starts     timestamptz;                 -- when the meeting begins
  v_ends       timestamptz;
  v_pid        uuid;                        -- one participant of it
  v_point_ids  uuid[] := '{}'::uuid[];
  v_settings   jsonb;
  v_points_on  boolean;
  v_amount     int;
  v_skipped    jsonb := '[]'::jsonb;
  v_scheduled  boolean := false;
  v_inbox      uuid := nullif(payload->>'inbox_id', '')::uuid;
  v_note       uuid := nullif(payload->>'note_id', '')::uuid;   -- the note this batch came from
  v_every      text;                        -- a rule's step (D-148)
  v_repeat     text;                        -- a meeting's step (D-148)
  v_start_at   timestamp;                   -- the meeting's start on the Aqtobe clock
  v_rule       uuid;
begin
  -- D-222: the director and a head of a department
  if v_role not in ('director', 'manager') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  v_company := auth_company_id();

  -- D-222: a head gives tasks to the people of the branch and nothing else (no announcements,
  -- meetings, repeats, points or notes). Checked over the whole batch before a row is written:
  -- one forbidden card refuses the batch, it is never half saved.
  if v_role = 'manager' then
    if exists (select 1 from jsonb_array_elements(coalesce(payload->'confirmed_entities', '[]'::jsonb)) e
                where coalesce(e.value->>'kind', '') not in ('task', 'delegation')) then
      raise exception 'forbidden_kind' using errcode = 'P0001';
    end if;
    -- D-227: voice and the parser are the director's — a head's batch is the form typed by hand,
    -- with no recording and nothing said (the stamp writes his tasks as typed)
    if nullif(payload->>'audio_path', '') is not null
       or coalesce(nullif(payload->>'source', ''), 'typed') <> 'typed' then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;
    if not exists (select 1 from departments d where d.head_id = v_user and d.company_id = v_company) then
      raise exception 'no_department' using errcode = 'P0001';
    end if;
  end if;

  -- 1. idempotency: a duplicate returns the stored result and creates nothing
  insert into ingest_batches (company_id, user_id, client_request_id, result)
  values (v_company, v_user, v_crid, '{}'::jsonb)
  on conflict on constraint ingest_batches_company_request_key do nothing;

  if not found then
    -- D-222: the key is the caller's own — somebody else's key of the company is refused, never
    -- answered with that person's stored batch (and never taken for a batch that was not saved)
    select b.result into v_result
      from ingest_batches b
     where b.company_id = v_company and b.client_request_id = v_crid and b.user_id = v_user;
    if not found then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;
    return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
  end if;

  -- 2. quiet hours (D-38): outside the delivery window tasks wait for its start
  select c.settings into v_settings from companies c where c.id = v_company;
  v_window    := coalesce(v_settings->'delivery_window', '{"from":"08:00","to":"21:00"}'::jsonb);
  v_points_on := coalesce((v_settings->>'points_enabled')::boolean, false);

  v_from  := coalesce(v_window->>'from', '08:00')::time;
  v_to    := coalesce(v_window->>'to',   '21:00')::time;
  v_local := p_now at time zone 'Asia/Aqtobe';
  v_quiet := not (v_local::time >= v_from and v_local::time < v_to);

  if v_quiet then
    if v_local::time < v_from then
      v_window_at := (v_local::date + v_from) at time zone 'Asia/Aqtobe';
    else
      v_window_at := ((v_local::date + 1) + v_from) at time zone 'Asia/Aqtobe';
    end if;
  end if;

  -- 3. entities: only what the director confirmed on /confirm
  for v_entity in
    select value from jsonb_array_elements(coalesce(payload->'confirmed_entities', '[]'::jsonb))
  loop
    v_kind := v_entity->>'kind';

    if v_kind in ('task', 'delegation') then
      v_assignee := nullif(v_entity->>'assignee_id', '')::uuid;
      if v_assignee is null then
        raise exception 'assignee_required' using errcode = 'P0001';
      end if;
      -- the route checks this too, but the RPC is callable through PostgREST: the guard lives here
      -- (tasks.assignee_id is a bare FK to profiles, it does not hold the company)
      if not exists (select 1 from profiles p where p.id = v_assignee and p.company_id = v_company and p.is_active and p.role <> 'tv') then
        raise exception 'assignee_inactive' using errcode = 'P0001';
      end if;
      -- D-222: a head's person is one of the branch; the insert trigger checks it again and stamps
      -- the department, this answers first with the code the route words
      if v_role = 'manager' and not exists (select 1 from subordinates(v_user) s where s = v_assignee) then
        raise exception 'not_your_person' using errcode = 'P0001';
      end if;

      -- one spoken phrase for several people = N copies sharing a group_id (D-02)
      v_group := null;
      v_gkey  := nullif(v_entity->>'group_id', '');
      if v_gkey is not null then
        if v_groups ? v_gkey then
          v_group := (v_groups->>v_gkey)::uuid;
        else
          v_group  := gen_random_uuid();
          v_groups := v_groups || jsonb_build_object(v_gkey, v_group::text);
        end if;
      end if;

      v_send_at := nullif(v_entity->>'scheduled_send_at', '')::timestamptz;
      if v_send_at is not null then
        v_status := 'scheduled';                       -- explicit "отправь утром"
      elsif v_quiet and not v_force then
        v_status  := 'scheduled';
        v_send_at := v_window_at;
      else
        v_status := 'sent';
      end if;
      v_scheduled := v_scheduled or v_status = 'scheduled';

      insert into tasks (
        company_id, author_id, assignee_id, group_id, title, body, deadline,
        priority, status, source, source_audio_path, source_transcript, scheduled_send_at
      ) values (
        v_company, v_user, v_assignee, v_group,
        v_entity->>'title',
        case when v_kind = 'delegation' then v_entity->>'note' else v_entity->>'body' end,
        nullif(v_entity->>'deadline_iso', '')::timestamptz,
        coalesce(nullif(v_entity->>'priority', '')::task_priority, 'normal'),
        v_status,
        nullif(payload->>'source', '')::ai_source,
        nullif(payload->>'audio_path', ''),
        nullif(payload->>'transcript', ''),
        v_send_at
      ) returning id into v_id;
      v_task_ids := v_task_ids || v_id;

    elsif v_kind = 'announcement' then
      insert into announcements (company_id, author_id, audio_path, transcript)
      values (v_company, v_user, nullif(payload->>'audio_path', ''), v_entity->>'text')
      returning id into v_id;
      v_ann_ids := v_ann_ids || v_id;

    elsif v_kind = 'reminder' then
      -- «напомни мне …» is a note with a time (D-95): the director sees it in «Заметки»,
      -- moves or drops it there, and notes_due_reminders sends it when the time comes
      insert into notes (company_id, user_id, text, raw_transcript, audio_path, inbox_item_id, remind_at)
      values (v_company, v_user, v_entity->>'text', payload->>'transcript',
              nullif(payload->>'audio_path', ''), v_inbox,
              nullif(v_entity->>'remind_at_iso', '')::timestamptz)
      returning id into v_id;
      v_rem_ids := v_rem_ids || v_id;

    elsif v_kind = 'event' then
      -- a meeting without a time is not a meeting: /confirm keeps such a card blocked
      v_starts := nullif(v_entity->>'starts_at_iso', '')::timestamptz;
      if v_starts is null then
        raise exception 'event_time_required' using errcode = 'P0001';
      end if;
      v_ends := nullif(v_entity->>'ends_at_iso', '')::timestamptz;
      insert into events (company_id, author_id, title, body, location, starts_at, ends_at,
                          remind_before_min, everyone, audio_path, source_transcript, inbox_item_id)
      values (v_company, v_user, v_entity->>'title', v_entity->>'body', v_entity->>'location',
              v_starts, v_ends,
              coalesce((v_entity->>'remind_before_min')::int, 30),
              coalesce((v_entity->>'everyone')::boolean, false),
              nullif(payload->>'audio_path', ''), nullif(payload->>'transcript', ''), v_inbox)
      returning id into v_id;
      v_event_ids := v_event_ids || v_id;
      -- the author is always in, and always going
      insert into event_participants (event_id, user_id, status, responded_at)
      values (v_id, v_user, 'going', p_now);
      if coalesce((v_entity->>'everyone')::boolean, false) then
        insert into event_participants (event_id, user_id)
        select v_id, p.id from profiles p
         where p.company_id = v_company and p.is_active and p.role <> 'tv' and p.id <> v_user
        on conflict do nothing;
      else
        for v_pid in
          select value::uuid from jsonb_array_elements_text(coalesce(v_entity->'participant_ids', '[]'::jsonb))
        loop
          -- somebody else's company or an inactive person is skipped silently (D-56: ids are the server's)
          insert into event_participants (event_id, user_id)
          select v_id, p.id from profiles p
           where p.id = v_pid and p.company_id = v_company and p.is_active and p.role <> 'tv' and p.id <> v_user
          on conflict do nothing;
        end loop;
      end if;

      -- a series (D-148): this meeting is its first; the next is made as this one begins
      v_repeat := coalesce(nullif(v_entity->>'repeat', ''), 'none');
      if v_repeat in ('day', 'workday', 'week', 'biweek', 'month') then
        v_start_at := v_starts at time zone 'Asia/Aqtobe';
        insert into recurrence_rules (
          company_id, author_id, assignee_id, target, title, body, every, interval_n, weekdays, month_day,
          at_time, duration_min, location, remind_before_min, everyone, participant_ids,
          source_audio_path, source_transcript, anchor_on, last_on, is_active
        ) values (
          v_company, v_user, null, 'event', v_entity->>'title', v_entity->>'body',
          case v_repeat when 'biweek' then 'week' else v_repeat end,
          case v_repeat when 'biweek' then 2 else 1 end,
          case when v_repeat in ('week', 'biweek') then array[extract(isodow from v_start_at)::int] else '{}'::int[] end,
          case when v_repeat = 'month' then extract(day from v_start_at)::int else 0 end,
          v_start_at::time,
          case when v_ends > v_starts
               then least(greatest(round(extract(epoch from (v_ends - v_starts)) / 60)::int, 1), 1440) end,
          v_entity->>'location',
          coalesce((v_entity->>'remind_before_min')::int, 30),
          coalesce((v_entity->>'everyone')::boolean, false),
          coalesce((select array_agg(p.id) from profiles p
                     where p.company_id = v_company
                       and p.id::text in (select jsonb_array_elements_text(coalesce(v_entity->'participant_ids', '[]'::jsonb)))),
                   '{}'::uuid[]),
          nullif(payload->>'audio_path', ''), nullif(payload->>'transcript', ''),
          v_start_at::date, v_start_at::date, true
        ) returning id into v_rule;
        update events set recurrence_rule_id = v_rule, recurrence_on = v_start_at::date where id = v_id;
        v_rec_ids := v_rec_ids || v_rule;
      end if;

    elsif v_kind = 'note' then
      -- a thought of the director: no assignee, no deadline, nobody else ever reads it
      insert into notes (company_id, user_id, text, raw_transcript, audio_path, inbox_item_id)
      values (v_company, v_user, v_entity->>'text', payload->>'transcript',
              nullif(payload->>'audio_path', ''), v_inbox)
      returning id into v_id;
      v_note_ids := v_note_ids || v_id;

    elsif v_kind = 'recurrence' then
      -- a repeating order (D-148): the fields the parser named; the trigger finds its first day
      v_assignee := nullif(v_entity->>'assignee_id', '')::uuid;
      if v_assignee is null then
        raise exception 'assignee_required' using errcode = 'P0001';
      end if;
      -- every task the rule makes goes to this person: the same guard as a task, here and not only in the route
      if not exists (select 1 from profiles p where p.id = v_assignee and p.company_id = v_company and p.is_active and p.role <> 'tv') then
        raise exception 'assignee_inactive' using errcode = 'P0001';
      end if;
      v_every := coalesce(nullif(v_entity->>'every', ''), 'week');
      if v_every not in ('day', 'workday', 'week', 'month') then
        v_every := 'week';
      end if;
      insert into recurrence_rules (
        company_id, author_id, assignee_id, target, title, body, priority, every, interval_n,
        weekdays, month_day, at_time, source_audio_path, source_transcript, is_active
      ) values (
        v_company, v_user, v_assignee, 'task', v_entity->>'title', null, 'normal', v_every,
        least(greatest(coalesce(round(nullif(v_entity->>'interval', '')::numeric)::int, 1), 1), 12),
        coalesce((select array_agg(round(x::numeric)::int)
                    from jsonb_array_elements_text(coalesce(v_entity->'weekdays', '[]'::jsonb)) x), '{}'::int[]),
        least(greatest(coalesce(round(nullif(v_entity->>'month_day', '')::numeric)::int, 0), 0), 31),
        coalesce(nullif(v_entity->>'due_time', '')::time, '18:00'::time),
        nullif(payload->>'audio_path', ''), nullif(payload->>'transcript', ''), true
      ) returning id into v_id;
      v_rec_ids := v_rec_ids || v_id;

    elsif v_kind = 'points' then
      -- off by default for the pilot (G.22); the director switches them on in settings (D-48)
      v_assignee := nullif(v_entity->>'assignee_id', '')::uuid;
      v_amount   := nullif(v_entity->>'amount', '')::int;
      if not v_points_on then
        v_skipped := v_skipped || jsonb_build_object('kind', v_kind, 'reason', 'points_disabled');
      elsif v_assignee is null then
        raise exception 'assignee_required' using errcode = 'P0001';
      -- the ledger row would land on whatever id came in: the guard lives in the RPC, not only in the route
      elsif not exists (select 1 from profiles p where p.id = v_assignee and p.company_id = v_company and p.is_active and p.role <> 'tv') then
        raise exception 'assignee_inactive' using errcode = 'P0001';
      elsif v_amount is null or v_amount = 0 then
        -- nothing to award or take
        v_skipped := v_skipped || jsonb_build_object('kind', v_kind, 'reason', 'points_blocked');
      else
        -- a minus the director said is a minus (D-137, revises D-30); the person may dispute it (D-133)
        insert into point_transactions (company_id, user_id, amount, reason, source, actor_id)
        values (v_company, v_assignee, v_amount,
                coalesce(nullif(trim(v_entity->>'reason'), ''), case when v_amount < 0 then 'снял директор' else 'от директора' end),
                'manual', v_user)
        returning id into v_id;
        v_point_ids := v_point_ids || v_id;
      end if;

    elsif v_kind = 'query' then
      -- a question is answered by /api/voice/query, nothing is persisted here
      v_skipped := v_skipped || jsonb_build_object('kind', v_kind, 'reason', 'query_not_persisted');

    else
      v_skipped := v_skipped || jsonb_build_object('kind', v_kind, 'reason', 'unknown_kind');
    end if;
  end loop;

  -- 4. the edit ratio metric lands on the parse row of the same batch (D-35)
  update ai_logs l
     set confirmed_entities = payload->'confirmed_entities',
         was_edited         = (payload->>'was_edited')::boolean,
         edit_fields        = case
                                when payload ? 'edit_fields'
                                then (select array_agg(x)
                                        from jsonb_array_elements_text(payload->'edit_fields') x)
                              end
   where l.company_id = v_company
     and l.client_request_id = v_crid
     and l.kind = 'parse'
     and l.user_id = v_user;                         -- D-222: the caller's own parse only

  -- D-222: the caller's own draft only — the director's inbox is not a head's to close
  if v_inbox is not null then
    update inbox_items i set status = 'confirmed'
     where i.id = v_inbox and i.company_id = v_company and i.user_id = v_user;
  end if;

  -- the note this batch was started from becomes 'converted' (D-75 §5); somebody
  -- else's note and a deleted one are silently left alone
  if v_note is not null then
    update notes n
       set converted_task_id         = coalesce(v_task_ids[1], n.converted_task_id),
           converted_announcement_id = coalesce(v_ann_ids[1], n.converted_announcement_id),
           converted_at              = p_now
     where n.id = v_note and n.user_id = v_user and n.deleted_at is null;
  end if;

  v_result := jsonb_build_object(
    'task_ids',        to_jsonb(v_task_ids),
    'announcement_ids', to_jsonb(v_ann_ids),
    'reminder_ids',    to_jsonb(v_rem_ids),
    'recurrence_ids',  to_jsonb(v_rec_ids),
    'note_ids',        to_jsonb(v_note_ids),
    'event_ids',       to_jsonb(v_event_ids),
    'point_ids',       to_jsonb(v_point_ids),
    'skipped',         v_skipped,
    'scheduled',       v_scheduled
  );

  update ingest_batches b set result = v_result
   where b.company_id = v_company and b.client_request_id = v_crid;

  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;
