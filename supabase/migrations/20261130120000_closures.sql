-- Closures (D-226, D-229, D-230): what the review of the departments wave left open, in one place.
--
--   1. company.settings and notification_prefs.prefs hold no value the database could fail to cast:
--      a CHECK on each column, whoever writes — the console and the service included:
--      company_settings_unsafe (the keys an unguarded cast reads; the write path keeps its wider
--      company_settings_problems) and notify_prefs_problems. settings_day_ok — body of
--      20261130100000_head_rights.sql — becomes plain arithmetic, so the checks are truly immutable
--      (a CHECK may call only such functions; pg_dump restores the functions before the rows they
--      check). company_settings_problems — body of the same file — also checks `dev_tools`.
--      The values the old functions cast are now held by these constraints:
--        delivery_window.from/.to (::time) — next_delivery_slot, recurrence_run_at,
--          daily_reports_due_missed, confirm_voice_batch;
--        secretary.escalate_after_min (::int) — errands_due_escalation;
--        points_enabled (::boolean) — award_points, confirm_voice_batch, tv_focus, tv_rating,
--          tv_summary; dev_tools (::boolean) — ops_company_card;
--        daily_report.started_on/.checked_on (::date) — daily_report_started_on, _checked_on;
--        points_rules, voice_retention, departments, the daily report's clocks — read with guards
--          anyway; prefs.unseen_after_min, quiet.from/.to, day_summary_at — read with guards anyway.
--      Left unguarded by design: casts of a caller's own arguments (the entities of
--      confirm_voice_batch, a console patch, transition_task's payload) fail that call only; the
--      meta of a delivery or a message is written by the database's own functions (a client's line
--      carries only is_question and duration_ms, 20261130100000_head_rights.sql 5e). No tick casts a
--      value a person writes besides these two columns.
--   2. A client_request_id is its owner's in every function: a BEFORE INSERT trigger on
--      ingest_batches refuses (`forbidden`) a key of the company another person already holds. Every
--      function inserts the key before its replay branch, so none of them answers somebody else's
--      stored result any more; one's own retry and the service (no auth.uid()) are as before. Every
--      function writes the key under the caller's own id (checked: none writes it in another's name).
--   3. One's own card: profiles_guard — body of 20261130100000_head_rights.sql — lets a person change
--      on his own row only what the app writes about oneself (name, nicknames, position, presence;
--      the secretary also her photo and «не на месте до»); `id`, `created_at`, `client_request_id`,
--      `telegram_chat_id`, `settings` change on no card under a person's token.
--   4. Points for delegated work (D-230): the automatic rules pay whoever did the work. A task that
--      is an echo of its subtask (task_echo) pays its holder no «быстро принял», «в срок», «досрочно»;
--      `late` stays — the holder answers for the deadline to the one above. Down a chain only the
--      last link is paid; a head who took the task himself, or did it after recalling the subtask,
--      is paid as before. tasks_points — body of 20261130100000_head_rights.sql; delegate_task — the
--      same file's body, the subtask written before the holder's task moves to `accepted`, so the
--      move is an echo already; fn_rating — body of 20261124100000_on_time_by_handover.sql:12, «в
--      срок» counts no echo, as the wall does (20261129130000_department_wall.sql).
--      An order closed without acceptance and given again is the same order: «быстро принял»
--      already paid to the person for a task of the same author recalled or refused within 24 hours
--      is not paid again (no negative entry is written). The person's work handed in is not taken
--      over: the holder does not hand in his own task while its subtask waits handed in
--      (task_status_guard, `subtask_waits`) — he accepts it, returns it or recalls it first; a task
--      handed in or accepted is an echo once its subtask is handed in or accepted (task_echo), so a
--      hand-in that crosses the holder's pays nobody for the deadline. An accepted parent recalls all
--      its open subtasks, as before. The holder's streak counts no echo (task_streak_of).
--   5. The console and the indexes: the export knows profile_phones (ops.export_tables — body of
--      20261129100000_departments.sql:456); the wall's pairings (tv_pairings, tv_pair_attempts) stay
--      out with the login codes and attempts — they hold hashes of codes, secrets and addresses;
--      task_pass_marks stays out (always empty outside a call, no company column, nothing for the
--      purge to clear). Every foreign key to companies and profiles has a plain index
--      (tasks.passed_by's partial one is replaced).
-- New functions start closed (20261124120000): those below have no grant of their own.

-- ---------------------------------------------------------------------------
-- 1. Settings: no value a cast would fail on, whoever writes
-- ---------------------------------------------------------------------------
-- a real calendar day "YYYY-MM-DD", by arithmetic: no date input, nothing that depends on the
-- session — the CHECK below may call only an immutable function
create or replace function settings_day_ok(p_value jsonb) returns boolean
language plpgsql immutable set search_path = public
as $fn$
declare
  v_text  text;
  v_year  int;
  v_month int;
  v_day   int;
  v_last  int;
begin
  if jsonb_typeof(p_value) is distinct from 'string' then
    return false;
  end if;
  v_text := p_value #>> '{}';
  if v_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    return false;
  end if;
  v_year  := substr(v_text, 1, 4)::int;
  v_month := substr(v_text, 6, 2)::int;
  v_day   := substr(v_text, 9, 2)::int;
  if v_year < 1 or v_month < 1 or v_month > 12 or v_day < 1 then
    return false;
  end if;
  v_last := case
    when v_month = 2 then
      case when (v_year % 4 = 0 and v_year % 100 <> 0) or v_year % 400 = 0 then 29 else 28 end
    when v_month in (4, 6, 9, 11) then 30
    else 31
  end;
  return v_day <= v_last;
end;
$fn$;

create or replace function company_settings_problems(p_settings jsonb) returns text[]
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
  -- the console's switch (ops_company_card casts it); written by the service only
  if p_settings ? 'dev_tools' and jsonb_typeof(p_settings -> 'dev_tools') is distinct from 'boolean' then
    v_bad := v_bad || 'dev_tools'::text;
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

-- The keys of company.settings an unguarded SQL cast reads, holding a value the cast would fail on:
-- the window (::time), the escalation (::int), the two switches (::boolean), the daily report's two
-- server dates (::date). The same predicates as company_settings_problems, which the write path
-- (update_company_settings) applies to every key it knows; the constraint holds only these, the
-- danger class: the other keys are read through guards that take a broken value as the default
-- (D-155 §7: a broken list of holidays reads as none — supabase/tests/050, 066 store one on purpose)
create function company_settings_unsafe(p_settings jsonb) returns text[]
language plpgsql immutable set search_path = public
as $fn$
declare
  v_bad text[] := '{}';
  v     jsonb;
begin
  if jsonb_typeof(p_settings) is distinct from 'object' then
    return array['settings'];
  end if;
  v := p_settings -> 'delivery_window';
  if jsonb_typeof(v) = 'object' then
    if v ? 'from' and not settings_clock_ok(v -> 'from', true) then v_bad := v_bad || 'delivery_window.from'::text; end if;
    if v ? 'to' and not settings_clock_ok(v -> 'to', true) then v_bad := v_bad || 'delivery_window.to'::text; end if;
  end if;
  v := p_settings -> 'secretary';
  if jsonb_typeof(v) = 'object' and v ? 'escalate_after_min'
     and not settings_int_ok(v -> 'escalate_after_min', 1, 60) then
    v_bad := v_bad || 'secretary.escalate_after_min'::text;
  end if;
  if p_settings ? 'points_enabled' and jsonb_typeof(p_settings -> 'points_enabled') is distinct from 'boolean' then
    v_bad := v_bad || 'points_enabled'::text;
  end if;
  if p_settings ? 'dev_tools' and jsonb_typeof(p_settings -> 'dev_tools') is distinct from 'boolean' then
    v_bad := v_bad || 'dev_tools'::text;
  end if;
  v := p_settings -> 'daily_report';
  if jsonb_typeof(v) = 'object' then
    if v ? 'started_on' and jsonb_typeof(v -> 'started_on') <> 'null' and not settings_day_ok(v -> 'started_on') then
      v_bad := v_bad || 'daily_report.started_on'::text;
    end if;
    if v ? 'checked_on' and jsonb_typeof(v -> 'checked_on') <> 'null' and not settings_day_ok(v -> 'checked_on') then
      v_bad := v_bad || 'daily_report.checked_on'::text;
    end if;
  end if;
  return v_bad;
end;
$fn$;

revoke execute on function company_settings_unsafe(jsonb) from public, anon, authenticated;

-- What is already stored goes first: a bad value is taken off (its reader takes the default) and
-- named in a notice; then the constraints hold
do $$
declare
  r     record;
  v_bad text[];
  v_p   text;
begin
  for r in select c.id, c.name, c.settings from companies c loop
    v_bad := company_settings_unsafe(coalesce(r.settings, '{}'::jsonb));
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

-- update_company_settings keeps its own, wider check: its refusal is `invalid_settings` with the
-- paths, not a constraint's error. Every reader of notification prefs is guarded already; their
-- constraint is the same rule as set_notify_prefs, so no path stores what the screen could not
alter table companies
  add constraint companies_settings_valid check (cardinality(company_settings_unsafe(settings)) = 0);

alter table notification_prefs
  add constraint notification_prefs_valid check (cardinality(notify_prefs_problems(prefs)) = 0);

-- ---------------------------------------------------------------------------
-- 2. A client_request_id is its owner's, in every function
-- ---------------------------------------------------------------------------
-- The registry is unique per company; a key another person of the company already holds is
-- refused before the function's replay branch could answer with that person's stored result.
-- The service and the ticks (no auth.uid()) are not checked
create function ingest_batches_owner() returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  if auth.uid() is null then
    return new;
  end if;
  if exists (select 1 from ingest_batches b
              where b.company_id = new.company_id and b.client_request_id = new.client_request_id
                and b.user_id is distinct from new.user_id) then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  return new;
end;
$fn$;

revoke execute on function ingest_batches_owner() from public, anon, authenticated;

create trigger trg_ingest_batches_owner
  before insert on ingest_batches
  for each row execute function ingest_batches_owner();

-- ---------------------------------------------------------------------------
-- 3. One's own card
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

  -- written once, by the server, or read by nobody: no person changes them on any card, his own and
  -- the director's included (D-226)
  if new.id                   is distinct from old.id
     or new.created_at        is distinct from old.created_at
     or new.client_request_id is distinct from old.client_request_id
     or new.telegram_chat_id  is distinct from old.telegram_chat_id
     or new.settings          is distinct from old.settings then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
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

  -- one's own card, and a card a trigger reaches (D-226): only what the app writes about oneself —
  -- the name, the nicknames, the position, the presence (lib/people/queries.ts, PersonForm); the
  -- secretary also her photo and «не на месте до» (D-99, lib/errands/mutations.ts); the streak only
  -- from inside a trigger (tasks_points writes it as the one who accepted the work, D-222). What is
  -- allowed is put back, anything left changed is refused — a column added later is refused too
  v_probe := new;
  v_probe.full_name    := old.full_name;
  v_probe.aliases      := old.aliases;
  v_probe.position     := old.position;
  v_probe.availability := old.availability;
  if v_role = 'secretary' then
    v_probe.avatar_url := old.avatar_url;
    v_probe.away_until := old.away_until;
  end if;
  if pg_trigger_depth() >= 2 then
    v_probe.streak_count      := old.streak_count;
    v_probe.streak_updated_at := old.streak_updated_at;
  end if;
  if v_probe is distinct from old then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Points for delegated work (D-230)
-- ---------------------------------------------------------------------------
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
  v_echo     boolean;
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

  -- D-230: the work passed down is paid to the one who did it. A task that is an echo of its subtask
  -- (task_echo, 20261129130000_department_wall: in hand while a subtask is open, handed in or accepted
  -- once a subtask was accepted) brings its holder no bonus — the subtask's person got it. Down a
  -- chain only the last link is paid. The holder still answers for the deadline: `late` stays
  v_echo := task_echo(new);

  -- an order closed without acceptance and given again is the same order (D-230): a «быстро
  -- принял» already paid to this person for a task of the same author recalled or refused within a
  -- day (closed_at — both moves stamp it) is not paid again. The author of a department's task and
  -- of a delegated subtask is the head who gave it (the stamp keeps the author; delegate_task writes
  -- the head), so «the same author» is «the same giver» on every path
  if new.status = 'accepted' and old.status = 'sent' and new.accepted_at is not null and new.passed_by is null
     and not v_echo
     and not exists (
           select 1
             from tasks r
             join point_transactions pt on pt.task_id = r.id and pt.source = 'auto_rule' and pt.rule_code = 'quick_accept'
            where r.company_id = new.company_id and r.assignee_id = new.assignee_id
              and r.author_id = new.author_id and r.id <> new.id
              and r.status in ('revoked', 'declined') and r.closed_at >= now() - interval '24 hours') then
    v_points := points_rule(v_settings, 'quick_accept', 1);
    if v_points > 0
       and new.accepted_at <= v_sent + make_interval(mins => greatest(points_rule(v_settings, 'quick_accept_min', 10), 1)) then
      v_code := 'quick_accept';
      v_reason := 'принял быстро: ';
    end if;
  elsif new.status = 'done' and new.deadline is not null and new.completed_at is not null then
    if new.completed_at <= new.deadline then
      if v_echo then
        null;                                              -- the bonus is the subtask's person's
      -- «досрочно» — handed over within the first half of the time it was given
      elsif new.deadline > v_sent and new.completed_at <= v_sent + (new.deadline - v_sent) / 2 then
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

  select nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') into v_from
    from profiles p where p.id = v_user;

  v_slot := next_delivery_slot(v_company, now());
  insert into tasks (company_id, author_id, assignee_id, title, body, deadline, priority, status,
                     scheduled_send_at, source, source_audio_path, source_transcript, delegated_from)
  values (v_company, v_user, v_person, v_task.title, v_task.body, v_task.deadline, v_task.priority,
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

create or replace function fn_rating(p_from timestamptz, p_to timestamptz)
returns table (
  user_id uuid, display_name text, points int, rank int, delta_vs_prev int,
  on_time_pct numeric, is_me boolean
)
language plpgsql security definer set search_path = public
as $fn$
declare
  v_company uuid := auth_company_id();
  v_user    uuid := auth.uid();
  v_mode    text;
  v_span    interval := p_to - p_from;
begin
  if v_company is null then
    return;
  end if;
  select coalesce(c.settings->>'rating_mode', 'top5') into v_mode from companies c where c.id = v_company;

  return query
  with people as (
    select p.id, p.full_name
      from profiles p
     where p.company_id = v_company and p.is_active
       and team_role(p.role)
  ),
  cur as (
    select t.user_id, sum(t.amount)::int as pts
      from point_transactions t
     where t.company_id = v_company and t.created_at >= p_from and t.created_at < p_to
     group by t.user_id
  ),
  prev as (
    select t.user_id, sum(t.amount)::int as pts
      from point_transactions t
     where t.company_id = v_company and t.created_at >= p_from - v_span and t.created_at < p_from
     group by t.user_id
  ),
  done as (
    select k.assignee_id,
           count(*) filter (where k.deadline is null or coalesce(k.completed_at, k.closed_at) <= k.deadline)::numeric as on_time,
           count(*)::numeric as total
      from tasks k
     where k.company_id = v_company and k.status = 'done'
       and k.closed_at >= p_from and k.closed_at < p_to
       -- the work handed up from a subtask is its person's, not the holder's (D-230, as the wall)
       and not exists (select 1 from tasks c where c.delegated_from = k.id and c.status = 'done')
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
   where v_mode = 'full' or auth_role() = 'director' or r.rnk <= 5 or r.uid = v_user
   order by r.rnk, r.name;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 4b. The work handed in is the person's to be accepted (D-230)
-- ---------------------------------------------------------------------------
-- task_echo — body of 20261129130000_department_wall.sql:57: a task handed in or accepted is an
-- echo once a subtask of it was handed in or accepted. The holder cannot hand in over a subtask
-- handed in (task_status_guard below); a person who hands in after him — the two crossed — leaves
-- the holder's acceptance an echo: no bonus for the holder, and the subtask is recalled with the
-- accepted parent, unpaid. `late` stays on the holder
create or replace function task_echo(p_task tasks) returns boolean
language sql stable security definer set search_path = public
as $fn$
  select case
           when p_task.status in ('sent', 'accepted', 'in_progress', 'rework') then
             exists (select 1 from tasks c
                      where c.delegated_from = p_task.id
                        and c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review'))
           when p_task.status in ('pending_review', 'done') then
             exists (select 1 from tasks c
                      where c.delegated_from = p_task.id and c.status in ('done', 'pending_review'))
           else false
         end
$fn$;


-- task_status_guard — body of 20261130100000_head_rights.sql:86, plus one rule (D-230): the holder
-- does not hand in his own task while its subtask waits on his desk handed in (`subtask_waits`) —
-- he accepts that work first (his task then goes up by itself), returns it, or recalls it. A subtask
-- in work does not stop him: doing it himself stays his right. A direct update and transition_task
-- both pass this guard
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
    if ok and uid is not null
       and exists (select 1 from tasks c where c.delegated_from = old.id and c.status = 'pending_review') then
      raise exception 'subtask_waits' using errcode = 'P0001';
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


-- task_streak_of — body of 20261014120000_points_game.sql:74: an echo is no hand-in of the holder
create or replace function task_streak_of(p_company uuid, p_user uuid) returns int
language sql stable security definer set search_path = public
as $$
  select count(*)::int
    from (
      select sum(case when t.completed_at <= t.deadline then 0 else 1 end)
               over (order by t.closed_at desc, t.id rows unbounded preceding) as breaks
        from tasks t
       where t.company_id = p_company and t.assignee_id = p_user and t.status = 'done'
         and t.deadline is not null and t.completed_at is not null
         -- the work handed up from a subtask is its person's, not the holder's (D-230); a subtask
         -- still handed in counts too: the streak is written before the cascade accepts it
         and not exists (select 1 from tasks c
                          where c.delegated_from = t.id and c.status in ('done', 'pending_review'))
    ) s
   where s.breaks = 0
$$;


-- ---------------------------------------------------------------------------
-- 5. The console's export and the indexes of the foreign keys
-- ---------------------------------------------------------------------------
-- The export's white list. Left out on purpose: notes and mind_boards (private, D-75), login_codes,
-- login_attempts, tv_pairings and tv_pair_attempts (hashes of codes, secrets and addresses, as the
-- login codes), push_subscriptions, notification_deliveries, task_pass_marks (a pass in progress,
-- empty outside its call). A new table is out until named here; supabase/tests/052 fails until it is
-- named on one side or the other. lib/ops/db.ts OPS_EXPORT_TABLES repeats it word for word
create or replace function ops.export_tables() returns text[]
language sql immutable security definer set search_path = public
as $fn$
  select array[
    'companies', 'profiles', 'profile_phones', 'departments', 'tasks', 'task_messages', 'task_reactions',
    'task_reads', 'announcements', 'announcement_acks', 'events', 'event_participants', 'errands',
    'visits', 'recurrence_rules', 'inbox_items', 'ingest_batches', 'ai_logs', 'daily_reports',
    'point_transactions', 'point_disputes', 'ether_events', 'shop_items', 'orders', 'reminders',
    'tv_state', 'tv_events', 'voice_kept', 'notification_prefs'
  ]::text[];
$fn$;

-- every foreign key to companies and profiles has a plain index (052): the purge and the `set null`
-- of a person's removal find their rows without a scan. A partial index (`where … is not null`)
-- does not serve the foreign key's own lookup, so those are replaced
drop index if exists tasks_passed_by_idx;
create index tasks_passed_by_idx on tasks (passed_by);
drop index if exists daily_reports_seen_by_idx;
create index daily_reports_seen_by_idx on daily_reports (seen_by);
drop index if exists daily_reports_checked_by_idx;
create index daily_reports_checked_by_idx on daily_reports (checked_by);
create index if not exists tv_pairings_company_idx on tv_pairings (company_id);
create index if not exists tv_pairings_tv_user_idx on tv_pairings (tv_user_id);
create index if not exists tv_pairings_confirmed_by_idx on tv_pairings (confirmed_by);
create index if not exists tv_pair_attempts_user_id_idx on tv_pair_attempts (user_id);
