-- Tasks and points under two actions at once: a function that judges a row and then writes holds
-- that row from the reading to the write, so what it judged is what it changes. Locks are taken in
-- the order of every path: a task's parent before the task, a subtask after its order.
--
--   1. revoke_task — the task is read locked. A held task (`scheduled`) is deleted only while it is
--      still held: the delete carries the status, and a task the sweep sent by then is recalled
--      (`revoked`) like any sent one, the answer says `revoked`
--   2. task_handover — the old task closes only from where reassign_task and edit_task start a
--      handover (sent, accepted, in_progress, rework, declined), as the row stands at the write;
--      otherwise `invalid_transition` and nothing is written: handed-in work is judged first, a task
--      closed or handed over already is not handed on a second time
--   3. reassign_task — the parent of a subtask, then the task, read locked (as edit_task does); the
--      checks run on the locked row
--   4. extend_task_deadline, 5. answer_deadline_request, 6. request_deadline — the task is read
--      locked; the checks run on the locked row. answer_deadline_request still writes the proposed
--      time as it was asked
--   7. purge_closed_tasks — the closed tasks of the director's lane are taken locked, oldest first;
--      the delete repeats the closed statuses: a refused task sent again («Настоять») stays
--   8. react_to_task — a reaction's account counts the refunds of its own minuses disputed and given
--      back («Оспорить» → «Вернуть»), the way daily_report_json counts a report's: a reaction taken off
--      nets zero to its person, put again it pays its price once. The ledger only grows (принцип 4)
--   9. dispute_points, 10. resolve_points_dispute — a daily-report minus is disputed and settled under
--      its report's row, the lock excuse_daily_report already takes: a dispute and an excuse of one
--      day are never both written, and «Вернуть» on a minus the soft start or the excuse gave back
--      already is refused (`already_refunded`, as dispute_points says); «Оставить» still closes it
--  11. point_transactions — one give-back of a daily-report minus: the soft start's
--      (`daily_report_missed_refund`) or the excuse's (`daily_report_excused`), not both
--
-- Bodies are copies of the definitions in force (supabase/SCHEMA.md) plus the change. Signatures stay:
-- create or replace keeps the grants; the grant lines of the files in force are repeated.

-- ---------------------------------------------------------------------------
-- 1. revoke_task — body of 20261129110000_department_tasks.sql:495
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

  -- the row is read locked: the checks and the move below judge it as it stays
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

  -- a task still held goes unseen; the delete carries the status it was judged by, and a task no
  -- longer held is recalled instead
  if v_status = 'scheduled' then
    delete from tasks t where t.id = v_task and t.status = 'scheduled';
    if found then
      v_action := 'deleted';
    end if;
  end if;
  if v_action is null then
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
-- 2. task_handover — body of 20261204100000_head_desk.sql:452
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
  v_author  uuid := v_user;
  v_dept    uuid;
begin
  -- who passes it on: the caller, as pass_task and delegate_task name him («Передал Аян»); where it
  -- was before, the line's meta says (from_assignee_id)
  select nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') into v_from
    from profiles p where p.id = v_user;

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

  -- the old one closes first, with a pointer to where the work went, in its own words. Only from
  -- where its callers start a handover (reassign_task, edit_task), as the row stands at the write:
  -- work handed in, closed or already handed over is not handed on again
  update tasks set passed_to = p_assignee, status = 'revoked'
   where id = p_task.id and status in ('sent', 'accepted', 'in_progress', 'rework', 'declined');
  if not found then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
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
          coalesce('Передал ' || v_from, 'Передана'),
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
-- 3. reassign_task — body of 20261129110000_department_tasks.sql:650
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

  -- the row is read locked, a subtask's parent first (task_handover takes it for the copy): parent →
  -- subtask, the order of every path (D-223). The checks below judge the row as it stays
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
-- 4. extend_task_deadline — body of 20261129110000_department_tasks.sql:981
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

  -- the row is read locked: the checks and the writes below judge it as it stays
  select * into v_task from tasks t where t.id = task_id and t.company_id = v_company for update;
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
-- 5. answer_deadline_request — body of 20261129110000_department_tasks.sql:1120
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

  -- the row is read locked: the checks and the writes below judge it as it stays
  select * into v_task from tasks t where t.id = task_id and t.company_id = v_company for update;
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
-- 6. request_deadline — body of 20260926120000_task_lifecycle.sql:225
-- ---------------------------------------------------------------------------
create or replace function request_deadline(
  task_id uuid,
  proposed timestamptz,
  words text default null,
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
  v_words    text := nullif(btrim(coalesce(words, '')), '');
  v_accepted boolean := false;
  v_id       uuid;
begin
  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      select b.result into v_result
        from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  -- the row is read locked: the checks and the writes below judge it as it stays
  select * into v_task from tasks t where t.id = task_id and t.company_id = v_company for update;
  if not found then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  -- only the one who holds the work asks for its time
  if v_task.assignee_id is distinct from v_user then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if v_task.status not in ('sent', 'accepted', 'in_progress', 'rework') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if proposed is null or proposed <= now() or proposed > now() + interval '365 days' then
    raise exception 'bad_deadline' using errcode = 'P0001';
  end if;

  -- «возьму, но к …»: the task is taken now, the time waits for the director
  if v_task.status = 'sent' then
    update tasks set status = 'accepted' where id = v_task.id;
    v_accepted := true;
    -- «принял» on the director's receipt, as the transition route does for «Принял» (D-32)
    update notification_deliveries d
       set acted_at = now(), seen_at = coalesce(d.seen_at, now())
     where d.task_id = v_task.id and d.user_id = v_user and d.event_kind = 'task_sent' and d.acted_at is null;
  end if;

  -- a newer request replaces the one still waiting
  update task_messages m
     set meta = m.meta || jsonb_build_object('answered_at', to_jsonb(now()), 'answer', 'replaced')
   where m.task_id = v_task.id
     and m.meta->>'time_request' = 'true'
     and m.meta->>'answered_at' is null;

  -- the words stay readable anywhere: the date is absolute, Aqtobe wall time
  insert into task_messages (company_id, task_id, sender_id, type, content, meta)
  values (v_company, v_task.id, v_user, 'text',
          'Прошу срок до ' || to_char(proposed at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI')
            || coalesce(' · ' || v_words, ''),
          jsonb_build_object('time_request', true,
                             'proposed_deadline', proposed,
                             'old_deadline', v_task.deadline,
                             'words', v_words))
  returning id into v_id;

  v_result := jsonb_build_object('task_id', v_task.id, 'request_id', v_id,
                                 'proposed', proposed, 'accepted', v_accepted);
  if v_crid is not null then
    update ingest_batches set result = v_result
     where company_id = v_company and ingest_batches.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

grant execute on function request_deadline(uuid, timestamptz, text, uuid)                     to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. purge_closed_tasks — body of 20261201100000_task_pairs.sql:805
-- ---------------------------------------------------------------------------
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

  -- the closed rows are taken locked, the older first (an order before its subtasks): a refused task
  -- sent again meanwhile («Настоять») is open work and stays
  select coalesce(array_agg(s.id), '{}') into v_ids
    from (select t.id
            from tasks t
           where t.company_id = v_company and t.department_id is null
             and t.status in ('done', 'declined', 'revoked')
           order by t.created_at, t.id
             for update) s;

  update point_transactions p set task_id = null where p.task_id = any(v_ids);
  update tasks t set parent_task_id = null where t.parent_task_id = any(v_ids);

  with gone as (
    delete from tasks t where t.id = any(v_ids) and t.company_id = v_company
                          and t.status in ('done', 'declined', 'revoked')
    returning t.id
  )
  select count(*) into v_count from gone;

  return jsonb_build_object('deleted', v_count);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 8. react_to_task — body of 20261202110000_doer_points.sql:67
-- ---------------------------------------------------------------------------
create or replace function react_to_task(
  p_task uuid,
  p_code text,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid     uuid := client_request_id;
  v_company  uuid := auth_company_id();
  v_user     uuid := auth.uid();
  v_task     tasks%rowtype;
  v_mine     task_reactions%rowtype;
  v_doer     tasks%rowtype;
  v_below    tasks%rowtype;
  v_doer_id  uuid;
  v_person   uuid;
  v_hops     int := 0;
  v_old      text;
  v_settings jsonb;
  v_role     user_role;
  v_paid     int;
  v_target   int := 0;
  v_delta    int := 0;
  v_reason   text;
  v_first    text;
  v_body     text;
  v_result   jsonb;
begin
  if auth_role() is distinct from 'director' then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if p_code is not null and p_code not in ('like', 'fire', 'heart', 'clap', 'zap', 'think', 'dislike') then
    raise exception 'unknown_reaction' using errcode = 'P0001';
  end if;

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      select b.result into v_result from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  -- the task row is the lock: two quick taps settle one after the other
  select * into v_task from tasks t where t.id = p_task and t.company_id = v_company for update;
  if v_task.id is null then
    raise exception 'task_not_found' using errcode = 'P0001';
  end if;
  if v_task.status in ('scheduled', 'revoked') or v_task.assignee_id is null or v_task.assignee_id = v_user then
    raise exception 'not_reactable' using errcode = 'P0001';
  end if;

  select * into v_mine from task_reactions r where r.task_id = p_task and r.author_id = v_user;
  v_old := v_mine.code;

  -- whose work it is (D-230): a reaction already given keeps its task and its person — a reaction
  -- of before this rule, the person its points were written to; a new one goes down the work handed
  -- up — the newest accepted subtask, then its own, to the last link. A task with no accepted
  -- subtask is its own person's: done by himself, or crossed (task_crossed) — his
  if v_mine.task_id is not null then
    v_doer_id := v_mine.doer_task_id;
    v_person := v_mine.doer_id;
    if v_person is null then
      select t.user_id into v_person
        from point_transactions t
       where t.company_id = v_company and t.source = 'reaction' and t.actor_id = v_user
         and coalesce(t.reaction_task_id, t.task_id) = p_task
       group by t.user_id
      having sum(t.amount) <> 0
       order by max(t.created_at) desc
       limit 1;
    end if;
  else
    v_doer := v_task;
    while v_hops < 64 loop
      select * into v_below from tasks c
       where c.delegated_from = v_doer.id and c.company_id = v_company and c.status = 'done'
       order by c.closed_at desc, c.created_at desc, c.id desc
       limit 1;
      exit when not found;
      v_doer := v_below;
      v_hops := v_hops + 1;
    end loop;
    v_doer_id := case when v_doer.id = v_task.id then null else v_doer.id end;
  end if;
  v_doer := null;
  select * into v_doer from tasks t where t.id = coalesce(v_doer_id, p_task) and t.company_id = v_company;
  if v_doer.id is null then
    v_doer := v_task;                                      -- the doer's task is gone: the task's own person
    v_doer_id := null;
  end if;
  -- the person: fixed when the reaction is first given, never read anew off who holds a task now
  v_person := coalesce(v_person, v_doer.assignee_id);

  if p_code is null then
    delete from task_reactions r where r.task_id = p_task and r.author_id = v_user;
  else
    insert into task_reactions (task_id, author_id, company_id, code, doer_task_id, doer_id)
    values (p_task, v_user, v_company, p_code, v_doer_id, v_person)
    on conflict (task_id, author_id) do update
       set code = excluded.code, updated_at = now(),
           doer_id = coalesce(task_reactions.doer_id, excluded.doer_id);
  end if;

  -- points: the rows of this reaction — put on this task by this director — add up to the price of
  -- its current code, all to its person: a change pays or takes back the difference from him. Another
  -- reaction on the same work (on the subtask that did it) keeps its own rows. A minus of the
  -- reaction disputed and given back (resolve_points_dispute) counts with its refund: taken off, the
  -- reaction nets zero; put again, it pays its price once
  select c.settings into v_settings from companies c where c.id = v_company;
  select p.role into v_role from profiles p where p.id = v_person and p.company_id = v_company;
  if coalesce(v_settings ->> 'points_enabled', 'false') = 'true' and v_role is not null and team_role(v_role) then
    if p_code is not null then
      v_target := reaction_points(v_settings, p_code);
    end if;
    select coalesce(sum(t.amount + coalesce(f.amount, 0)), 0)::int into v_paid
      from point_transactions t
      left join point_disputes d on d.transaction_id = t.id
      left join point_transactions f on f.id = d.refund_id
     where t.company_id = v_company and t.source = 'reaction' and t.actor_id = v_user
       and t.user_id = v_person
       and coalesce(t.reaction_task_id, t.task_id) = p_task;
    v_delta := v_target - v_paid;
    if v_delta <> 0 then
      v_reason := case
                    when p_code is null then 'реакция снята'
                    when v_old is null or v_old = p_code then 'реакция ' || reaction_glyph(p_code)
                    else 'реакция ' || reaction_glyph(v_old) || ' → ' || reaction_glyph(p_code)
                  end || ': «' || left(coalesce(v_task.title, 'Задача'), 60) || '»';
      insert into point_transactions (company_id, user_id, amount, reason, source, task_id, actor_id, reaction_task_id)
      values (v_company, v_person, v_delta, v_reason, 'reaction', v_doer.id, v_user, p_task);
    end if;
  end if;

  -- the push to the doer, opening his task: a new reaction only; one not yet sent is rewritten,
  -- never doubled
  if p_code is not null and v_old is distinct from p_code then
    select nullif(split_part(p.full_name, ' ', 1), '') into v_first from profiles p where p.id = v_user;
    v_body := '«' || left(coalesce(v_task.title, 'Задача'), 90) || '»'
              || case when v_delta > 0 then ' · +' || v_delta || ' ' || ru_plural(v_delta, 'очко', 'очка', 'очков') else '' end;
    update notification_deliveries d
       set meta = jsonb_build_object('title', reaction_glyph(p_code) || coalesce(' · ' || v_first, ''),
                                     'body', v_body, 'url', '/tasks/' || v_doer.id)
     where d.task_id = v_doer.id and d.user_id = v_person
       -- a row the sender has claimed is on its way: the new mark gets a row of its own
       and d.event_kind = 'reaction' and d.status = 'queued' and d.claimed_at is null;
    if not found then
      insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta)
      values (v_company, v_person, v_doer.id, 'reaction',
              jsonb_build_object('title', reaction_glyph(p_code) || coalesce(' · ' || v_first, ''),
                                 'body', v_body, 'url', '/tasks/' || v_doer.id));
    end if;
  end if;

  v_result := jsonb_build_object('task_id', p_task, 'code', p_code, 'points', v_delta,
                                 'doer_task_id', v_doer_id, 'doer_id', v_person);
  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 9. dispute_points — body of 20261118120000_daily_report_remind_excuse.sql:167
-- ---------------------------------------------------------------------------
create or replace function dispute_points(
  p_transaction uuid,
  p_text text,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid    uuid := client_request_id;
  v_company uuid := auth_company_id();
  v_user    uuid := auth.uid();
  v_tx      point_transactions%rowtype;
  v_id      uuid;
  v_first   text;
  v_result  jsonb;
begin
  if length(trim(coalesce(p_text, ''))) = 0 then
    raise exception 'text_required' using errcode = 'P0001';
  end if;

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      select b.result into v_result from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  select * into v_tx from point_transactions t
   where t.id = p_transaction and t.company_id = v_company and t.user_id = v_user;
  if v_tx.id is null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  -- only a minus is disputed; a hold is the person's own order, not a judgement
  if v_tx.amount >= 0 or v_tx.source in ('shop_hold', 'shop_release') then
    raise exception 'not_disputable' using errcode = 'P0001';
  end if;
  -- a daily-report minus is judged under its report's row, the lock excuse_daily_report and
  -- resolve_points_dispute take: a dispute and an excuse of one day are never both written
  if v_tx.daily_report_id is not null then
    perform 1 from daily_reports r where r.id = v_tx.daily_report_id for update;
  end if;
  -- D-155 §1: a daily-report minus given back by daily_report_refund_early_fines is settled;
  -- D-183: so is one the director excused
  if v_tx.daily_report_id is not null and (
       exists (select 1 from point_transactions f
                where f.daily_report_id = v_tx.daily_report_id and f.rule_code = 'daily_report_missed_refund')
       or exists (select 1 from daily_reports r
                   where r.id = v_tx.daily_report_id and r.excused_at is not null)) then
    raise exception 'already_refunded' using errcode = 'P0001';
  end if;
  if exists (select 1 from point_disputes d where d.transaction_id = v_tx.id) then
    raise exception 'already_disputed' using errcode = 'P0001';
  end if;

  insert into point_disputes (company_id, transaction_id, user_id, text)
  values (v_company, v_tx.id, v_user, left(trim(p_text), 500))
  returning id into v_id;

  select nullif(split_part(p.full_name, ' ', 1), '') into v_first from profiles p where p.id = v_user;
  insert into notification_deliveries (company_id, user_id, event_kind, meta)
  select v_company, p.id, 'points_dispute',
         jsonb_build_object('title', 'Оспаривает' || coalesce(' · ' || v_first, ''),
                            'body', v_tx.amount || ' «' || left(v_tx.reason, 60) || '» · ' || left(trim(p_text), 90),
                            'url', '/rating#disputes')
    from profiles p
   where p.company_id = v_company and p.role = 'director' and p.is_active;

  v_result := jsonb_build_object('id', v_id, 'status', 'open');
  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 10. resolve_points_dispute — body of 20261014120000_points_game.sql:415
-- ---------------------------------------------------------------------------
create or replace function resolve_points_dispute(
  p_dispute uuid,
  p_refund boolean,
  p_answer text default null,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid    uuid := client_request_id;
  v_company uuid := auth_company_id();
  v_user    uuid := auth.uid();
  v_dispute point_disputes%rowtype;
  v_tx      point_transactions%rowtype;
  v_refund  uuid;
  v_answer  text := nullif(left(trim(coalesce(p_answer, '')), 500), '');
  v_result  jsonb;
begin
  if auth_role() is distinct from 'director' then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  if v_crid is not null then
    insert into ingest_batches (company_id, user_id, client_request_id, result)
    values (v_company, v_user, v_crid, '{}'::jsonb)
    on conflict on constraint ingest_batches_company_request_key do nothing;
    if not found then
      select b.result into v_result from ingest_batches b
       where b.company_id = v_company and b.client_request_id = v_crid;
      return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
    end if;
  end if;

  select * into v_dispute from point_disputes d
   where d.id = p_dispute and d.company_id = v_company
   for update;
  if v_dispute.id is null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_dispute.status <> 'open' then
    raise exception 'already_resolved' using errcode = 'P0001';
  end if;
  select * into v_tx from point_transactions t where t.id = v_dispute.transaction_id;
  -- a daily-report minus is settled under its report's row, as dispute_points and excuse_daily_report
  -- judge it: a minus the soft start or the director's excuse gave back already is not given back twice
  if v_tx.daily_report_id is not null then
    perform 1 from daily_reports r where r.id = v_tx.daily_report_id for update;
    if p_refund and (
         exists (select 1 from daily_reports r where r.id = v_tx.daily_report_id and r.excused_at is not null)
         or exists (select 1 from point_transactions f
                     where f.daily_report_id = v_tx.daily_report_id
                       and f.rule_code in ('daily_report_missed_refund', 'daily_report_excused'))) then
      raise exception 'already_refunded' using errcode = 'P0001';
    end if;
  end if;

  if p_refund then
    -- the minus stays; one quiet row gives it back — never on Эфир or the wall
    insert into point_transactions (company_id, user_id, amount, reason, source, rule_code, actor_id, quiet)
    values (v_company, v_dispute.user_id, -v_tx.amount, 'возврат: ' || v_tx.reason, 'manual', 'refund', v_user, true)
    returning id into v_refund;
  end if;

  update point_disputes d
     set status = case when p_refund then 'refunded' else 'kept' end,
         answer = v_answer, resolved_by = v_user, resolved_at = now(), refund_id = v_refund
   where d.id = v_dispute.id;

  insert into notification_deliveries (company_id, user_id, event_kind, meta)
  values (v_company, v_dispute.user_id, 'points_answer',
          jsonb_build_object('title', case when p_refund then 'Очки вернули · +' || (-v_tx.amount) else 'Начисление оставили' end,
                             'body', coalesce(v_answer, '«' || left(v_tx.reason, 90) || '»'),
                             'url', '/rating'));

  v_result := jsonb_build_object('id', v_dispute.id, 'status', case when p_refund then 'refunded' else 'kept' end);
  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

revoke execute on function resolve_points_dispute(uuid, boolean, text, uuid) from public, anon;
grant execute on function resolve_points_dispute(uuid, boolean, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 11. One give-back of a daily-report minus
-- ---------------------------------------------------------------------------
create unique index point_transactions_daily_report_giveback_key
  on point_transactions (daily_report_id)
  where daily_report_id is not null
    and rule_code in ('daily_report_missed_refund', 'daily_report_excused');

comment on index point_transactions_daily_report_giveback_key is
  'A daily-report minus comes back once: by the soft start (daily_report_missed_refund) or by the director''s excuse (daily_report_excused), never both';
