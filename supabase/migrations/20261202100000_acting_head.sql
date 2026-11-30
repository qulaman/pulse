-- An absent head is stood in for, the secretary is in no department, and a new head answers for what
-- the department's former head passed down (D-221…D-234, the owner's answers of 2026-12-01).
--
--   1. task_owner — body of 20261129110000_department_tasks.sql:137. A head who is not at work —
--      availability `vacation` or `sick` — is passed over: the work of his department answers to the
--      next active head up the tree who is at work, and with nobody there to the director. «На
--      приёмку», «Не может», a question, «Просит срок», «Не принята», «Просрочено» and the morning
--      brief's «ждут решения» all read task_owner, so they follow it. Nothing is moved and nobody's
--      rights change: back at work, it is all his again. `away_until` («не на месте до», the
--      secretary's hour away, D-99) is no absence
--   2. trg_profiles_department_fit — 20261129100000_departments.sql:249, plus the secretary: like the
--      director and the wall, she is in no department; those in one leave it. save_department already
--      refuses her as a head (`head_role`: a head is an employee or a manager)
--   3. task_pass_marks.kind — plus 'takeover': save_department's move of a task to the department's
--      new head (task_id the task, new_task_id its live subtask, assignee_id the new head)
--   4. tasks_field_guard — body of 20261201100000_task_pairs.sql:290: the marked takeover changes the
--      task's holder in place, and nothing else of it
--   5. task_status_guard — body of 20261201100000_task_pairs.sql:426: the marked takeover recalls the
--      subtask whose own person is the new head
--   6. save_department — body of 20261130100000_head_rights.sql:937: a new head (replaced, or named
--      after the place was left — the removal of a head names his successor by this same call) takes
--      over the work still going that was passed down in this department — a task sent or in work
--      with a live subtask of it — in place; the answer adds `moved`, the number of them
--
-- Signatures stay: create or replace keeps the grants.

-- ---------------------------------------------------------------------------
-- 1. Who hears a department's work: a head who is away is stood in for
-- ---------------------------------------------------------------------------
-- - the director's lane: its author while he is an active director of the company
-- - a department's task: the nearest active head at work (availability `active`) of its department or
--   one above it, never the task's own person; a head away on vacation or sick is passed over, as a
--   department without a head is
-- - nobody of these: the company's active director, the earliest; none at all — null
create or replace function task_owner(p_task tasks) returns uuid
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
                   and h.availability = 'active'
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

-- ---------------------------------------------------------------------------
-- 2. The secretary is in no department
-- ---------------------------------------------------------------------------
-- Not a refusal: a secretary put into a department (or a person of one made secretary) simply
-- leaves it, as the director and the wall do — on insert too, and under the service role. Its name
-- still sorts before trg_profiles_guard
drop trigger trg_profiles_department_fit on profiles;

create trigger trg_profiles_department_fit
  before insert or update of role, department_id on profiles
  for each row
  when (new.role in ('director', 'secretary', 'tv') and new.department_id is not null)
  execute function profiles_department_fit();

-- the secretaries in a department now leave it; one named a head somehow leads nothing
update departments d set head_id = null
 where d.head_id in (select p.id from profiles p where p.role = 'secretary');
update profiles p set department_id = null
 where p.role = 'secretary' and p.department_id is not null;

-- ---------------------------------------------------------------------------
-- 3. The marks: a new head's takeover
-- ---------------------------------------------------------------------------
alter table task_pass_marks drop constraint task_pass_marks_kind_check;
alter table task_pass_marks
  add constraint task_pass_marks_kind_check check (kind in ('pass', 'handover', 'rise', 'takeover'));

comment on table task_pass_marks is
  'D-226, D-223: written and deleted by a definer call within that call — pass_task (pass), task_handover (handover: the copy), transition_task (rise: task_id the order, new_task_id its accepted subtask, assignee_id the order''s holder), save_department (takeover: task_id the task, new_task_id its live subtask, assignee_id the new head). The task guards let exactly the marked step through. No client access';

-- ---------------------------------------------------------------------------
-- 4. The field guard: the marked takeover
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
-- 5. The status guard: the new head's own subtask is taken back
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
    -- «Передать» closes it inside pass_task, to the person the mark names (D-226); a new head who is
    -- the subtask's own person takes its work back as he takes over its task (save_department)
    ok := uid is null or can_run_task(old) or task_follows_parent(old, new)
          or (old.assignee_id = uid
              and exists (select 1 from task_pass_marks m
                           where m.task_id = old.id and m.user_id = uid and m.kind = 'pass'
                             and m.assignee_id = new.passed_to and m.txid = txid_current()))
          or exists (select 1 from task_pass_marks m
                      where m.new_task_id = old.id and m.kind = 'takeover' and m.user_id = uid
                        and m.assignee_id = old.assignee_id and m.txid = txid_current());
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
-- 6. save_department: a new head takes over the work passed down
-- ---------------------------------------------------------------------------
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
  v_before  uuid;                           -- the department's head before this save
  v_moved   int := 0;
  r         record;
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
    v_before := v_dep.head_id;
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

  -- A new head answers for what was passed down in his department (D-223): the work is known by
  -- the subtask — a live subtask of this department (one its head gave: the stamp writes the giver's
  -- own department) — and its task, held by anybody but the new head, goes to him in place: the same
  -- task, status, deadline and subtask; only its holder changes. Only work still going moves — a task
  -- sent or in work; one handed in or back for rework stays with whoever handed it in, and its points
  -- with him. What a former head did himself stays his. Whoever left the place — replaced here,
  -- switched off or taken off before, after one change or several — the rule is the same. A new head
  -- who is the subtask's own person takes the work back: the subtask is recalled (a held one goes),
  -- the task stays his. The move is marked for the guards — this task, this person, this call; a line
  -- in the task, one push to the new head in the delivery window, nothing to the director
  if p_id is not null and p_head_id is not null and v_before is distinct from p_head_id then
    for r in
      select t.id, t.title, t.assignee_id, c.id as sub_id, c.status as sub_status, c.assignee_id as sub_person
        from tasks t
        join tasks c on c.delegated_from = t.id
       where t.company_id = v_company
         and t.status in ('sent', 'accepted', 'in_progress')
         and t.assignee_id is distinct from p_head_id
         and c.company_id = v_company
         and c.department_id = v_dep.id
         and c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review')
       order by t.created_at, t.id
         for update of t
    loop
      insert into task_pass_marks (task_id, new_task_id, user_id, assignee_id, kind)
      values (r.id, r.sub_id, v_user, p_head_id, 'takeover');
      update tasks t set assignee_id = p_head_id where t.id = r.id;
      if r.sub_person = p_head_id then
        if r.sub_status = 'scheduled' then
          delete from tasks c where c.id = r.sub_id;
        else
          update tasks c set status = 'revoked' where c.id = r.sub_id;
          -- his own subtask taken back is no news to him
          delete from notification_deliveries d
           where d.task_id = r.sub_id and d.user_id = p_head_id and d.status = 'queued';
        end if;
      end if;
      delete from task_pass_marks m where m.task_id = r.id and m.kind = 'takeover';

      insert into task_messages (company_id, task_id, sender_id, type, content, meta)
      values (v_company, r.id, v_user, 'system', 'Теперь отвечает ' || v_head.full_name,
              jsonb_build_object('holder_changed', true, 'from_assignee_id', r.assignee_id,
                                 'assignee_id', p_head_id));
      insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
      values (v_company, p_head_id, r.id, 'task_edited',
              jsonb_build_object('title', 'Теперь отвечаете вы', 'body', left(coalesce(r.title, 'Задача'), 120),
                                 'url', '/tasks/' || r.id, 'tag', 'task:' || r.id),
              coalesce(next_delivery_slot(v_company, now()), now()));
      v_moved := v_moved + 1;
    end loop;
  end if;

  v_result := jsonb_build_object('department', to_jsonb(v_dep), 'moved', v_moved);
  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;
