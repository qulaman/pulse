-- The head's desk: what his branch is about, read under his own rights (D-245). The owner: «хочу
-- чтобы у руководителя была вся информация которая касается его отдела». Facts about the branch —
-- the department he heads and the departments under it, by the structure (subordinates(),
-- my_departments(): an acting head above, standing in for a head on leave, does not widen or narrow
-- anybody's branch) — not new rights: he gives no points, no announcements, no meetings.
--
--   1. branch_rating() — «Неделя отдела»: the people of the branch and the head himself, as the
--      company's rating counts them (fn_rating — body of 20261201110000_department_numbers.sql:399:
--      points of the last seven days and the seven before, «в срок» of the work accepted in them,
--      the echo and the redo not counted, D-230), all of them in rank order. Only the week's sums:
--      no balance (a period of the caller's choosing could be all time — the window is fixed here),
--      no lines of the ledger, nobody outside the branch.
--   2. branch_push_reach() — «без уведомлений»: whether the pushes of each active person of the branch
--      reach a phone, the same verdict the director's «Команда» reads off push_health()
--      (lib/push/health.ts: no device, every device switched off, or the last push failed after the
--      last that got through). The verdict only: no devices, no errors, no times.
--   3. branch_day_events(p_from) — «Лента дня»: the wall's task events (`tv_events`: sent, taken,
--      handed in, accepted) since p_from, of the tasks the head reads anyway — the rule of
--      tasks_select for a manager: his own, the ones he gave, his people's (the director's to them
--      too) and his departments'. No points, no announcements, no rewards: those are the director's
--      and the wall's. The rows in the shape the director's day reads (lib/tv/queries.ts fetchDay).
-- Each is a head's only: a manager who heads a department; the director has fn_rating, push_health
-- and the wall's events, anybody else gets `forbidden`. New functions start closed (20261124120000):
-- each is given to signed-in people below, its body decides who it answers.
--   4. delete_department: the people of a removed group go to the department above, whoever removes
--      it (they went there only when a head removed it); a top department's people — none, as before.
--   5. pass_task, task_handover: the copy's line «Передал Глеб» instead of «Передана от Глеб».
-- Grants of the redefined functions are kept by create or replace.

-- ---------------------------------------------------------------------------
-- 0. Whose branch: the caller heads a department (internal)
-- ---------------------------------------------------------------------------
create function head_desk_branch_head() returns uuid
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_user uuid := auth.uid();
begin
  if auth_role() = 'manager'
     and exists (select 1 from departments d where d.head_id = v_user and d.company_id = auth_company_id()) then
    return v_user;
  end if;
  raise exception 'forbidden' using errcode = 'P0001';
end;
$fn$;

comment on function head_desk_branch_head() is
  'D-245: the caller, when he is a manager who heads a department of his company; forbidden for anyone else';

revoke execute on function head_desk_branch_head() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. «Неделя отдела»
-- ---------------------------------------------------------------------------
create function branch_rating()
returns table (
  user_id uuid, display_name text, points int, rank int, delta_vs_prev int,
  on_time_pct numeric, is_me boolean
)
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_company uuid := auth_company_id();
  v_user    uuid := head_desk_branch_head();
  -- the week the director's «Неделя» reads (lib/points/queries.ts periodBounds), and the one before
  v_to      timestamptz := now() + interval '1 minute';
  v_from    timestamptz := now() - interval '7 days';
  v_span    interval;
begin
  v_span := v_to - v_from;
  return query
  with people as (
    -- the head and the people of his branch at work, the team's roles only — as the company's rating
    select p.id, p.full_name
      from profiles p
     where p.company_id = v_company and p.is_active
       and team_role(p.role)
       and (p.id = v_user or p.id in (select subordinates(v_user)))
  ),
  cur as (
    select t.user_id, sum(t.amount)::int as pts
      from point_transactions t
     where t.company_id = v_company and t.created_at >= v_from and t.created_at < v_to
       and t.user_id in (select pe.id from people pe)
     group by t.user_id
  ),
  prev as (
    select t.user_id, sum(t.amount)::int as pts
      from point_transactions t
     where t.company_id = v_company and t.created_at >= v_from - v_span and t.created_at < v_from
       and t.user_id in (select pe.id from people pe)
     group by t.user_id
  ),
  done as (
    select k.assignee_id,
           count(*) filter (where k.deadline is null or coalesce(k.completed_at, k.closed_at) <= k.deadline)::numeric as on_time,
           count(*)::numeric as total
      from tasks k
     where k.company_id = v_company and k.status = 'done'
       and k.closed_at >= v_from and k.closed_at < v_to
       and k.assignee_id in (select pe.id from people pe)
       -- the work handed up from a subtask is its person's, not the holder's (D-230, as fn_rating)
       and not exists (select 1 from tasks c
                        where c.delegated_from = k.id
                          and (c.status = 'done'
                               or (c.status = 'revoked' and c.closed_at = k.closed_at and task_crossed(c.id, k.id))))
       -- the same order redone by the same person is one piece of work: its last hand-in
       and not (k.delegated_from is not null and exists (
             select 1 from tasks s
              where s.delegated_from = k.delegated_from and s.assignee_id = k.assignee_id
                and s.status = 'done' and s.id <> k.id
                and (s.closed_at > k.closed_at or (s.closed_at = k.closed_at and s.id > k.id))))
     group by k.assignee_id
  ),
  ranked as (
    select pe.id as uid, pe.full_name as name,
           coalesce(cur.pts, 0) as pts,
           coalesce(cur.pts, 0) - coalesce(prev.pts, 0) as delta,
           case when done.total > 0 then round(100 * done.on_time / done.total, 0) else null end as otp,
           dense_rank() over (order by coalesce(cur.pts, 0) desc, pe.full_name) as rnk
      from people pe
      left join cur  on cur.user_id = pe.id
      left join prev on prev.user_id = pe.id
      left join done on done.assignee_id = pe.id
  )
  select r.uid, r.name, r.pts, r.rnk::int, r.delta, r.otp, r.uid = v_user
    from ranked r
   order by r.rnk, r.name;
end;
$fn$;

comment on function branch_rating() is
  'D-245: «Неделя отдела» — the head and the people of his branch with their points of the last seven days, the change against the seven before and «в срок», as fn_rating counts them; a head only';

revoke execute on function branch_rating() from public, anon;
grant execute on function branch_rating() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. «Без уведомлений» in the branch
-- ---------------------------------------------------------------------------
create function branch_push_reach()
returns table (user_id uuid, unreachable boolean)
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_user uuid := head_desk_branch_head();
begin
  return query
  select p.id,
         -- lib/push/health.ts channelHealth: «off» (no device, every device off) or «broken» (the
         -- last push failed after the last one that got through)
         coalesce(s.devices, 0) = 0
           or coalesce(s.enabled_devices, 0) = 0
           or (s.last_error_at is not null and s.last_error_at > coalesce(s.last_ok_at, '-infinity'::timestamptz))
    from profiles p
    left join lateral (
      select count(*)::int as devices,
             (count(*) filter (where ps.enabled))::int as enabled_devices,
             max(ps.last_ok_at) as last_ok_at,
             max(ps.last_error_at) as last_error_at
        from push_subscriptions ps
       where ps.user_id = p.id
    ) s on true
   where p.company_id = auth_company_id()
     and p.is_active
     and p.role <> 'tv'
     and p.id in (select subordinates(v_user))
   order by p.id;
end;
$fn$;

comment on function branch_push_reach() is
  'D-245: whether the pushes of each active person of the caller''s branch reach a phone (the verdict of push_health, no details); a head only';

revoke execute on function branch_push_reach() from public, anon;
grant execute on function branch_push_reach() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. «Лента дня» of the branch
-- ---------------------------------------------------------------------------
create function branch_day_events(p_from timestamptz, p_limit int default 300)
returns table (id uuid, kind text, created_at timestamptz, payload jsonb, payload_guest jsonb, task_id uuid)
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_company uuid := auth_company_id();
  v_user    uuid := head_desk_branch_head();
begin
  return query
  select e.id, e.kind, e.created_at, e.payload, e.payload_guest, e.task_id
    from tv_events e
    join tasks t on t.id = e.task_id and t.company_id = v_company
   where e.company_id = v_company
     and e.kind in ('task_sent', 'task_accepted', 'task_review', 'task_done')
     and e.created_at >= p_from
     -- the tasks a manager reads (tasks_select): his own, the ones he gave, his people's, his departments'
     and (t.assignee_id = v_user
          or t.author_id = v_user
          or t.assignee_id in (select subordinates(v_user))
          or t.department_id in (select my_departments()))
   order by e.created_at desc, e.id desc
   limit least(greatest(coalesce(p_limit, 300), 1), 500);
end;
$fn$;

comment on function branch_day_events(timestamptz, int) is
  'D-245: the wall''s task events since p_from of the tasks the head reads (his own, his people''s, his departments''), newest first; no points, announcements or rewards; a head only';

revoke execute on function branch_day_events(timestamptz, int) from public, anon;
grant execute on function branch_day_events(timestamptz, int) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. A removed group's people go to the department above, whoever removes it
-- ---------------------------------------------------------------------------
-- delete_department — body of 20261130100000_head_rights.sql:1071. Its people went up only when a
-- head removed his group; the director's and the secretary's removal left them without one, while
-- the group's closed tasks went up all the same (departments_history_up) — the dialog could not say
-- one thing for both. Now the people of a group go where its history goes, one level up; a top
-- department's people stay without one, as before. The answer is as it was ({department_id, people,
-- children}): where the people went is the removed department's parent, known to the screen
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

  -- a group's people go one level up, whoever removes it (D-245): the department above is where its
  -- history went too (departments_history_up). Its head, leading nothing now, went an employee a
  -- moment ago (the update of head_id above fired trg_departments_head_left) and goes up with them;
  -- the people who left go with their group, as history. A head's own group is of his tree, so the
  -- department above is too. A top department's people stay without one — the foreign key below
  if v_dep.parent_id is not null then
    update profiles p set department_id = v_dep.parent_id where p.department_id = p_id;
  end if;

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

-- ---------------------------------------------------------------------------
-- 5. «Передал Глеб»: the copy's line names who passed it, a name with no case to decline
-- ---------------------------------------------------------------------------
-- pass_task — body of 20261130100000_head_rights.sql:359, task_handover — body of
-- 20261201100000_task_pairs.sql:79. The new person's system line said «Передана от Глеб»: a first
-- name the database cannot put in the genitive. It says «Передал Глеб» now, the way the screens say
-- «Делегировал Марат» (delegate_task); with nobody to name — «Передана». The one named is who passed
-- it: task_handover named the task's former person there («от» him) — it names the caller now, as
-- pass_task does; the former person stays in the line's meta (from_assignee_id). Lines written
-- before stay as they are. Every other word of a task's line the database writes is a name or the caller's role
-- (nudge_task: «Руководитель» / «Директор»); «На проверке у …», «Отозвано …» are the screens' own,
-- composed from the status line's meta (task_status_message writes {old_status, new_status} only)
create or replace function pass_task(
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
          coalesce('Передал ' || v_from, 'Передана'),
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
