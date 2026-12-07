-- Rules that stood only in the application now stand in the base too (principle 6: tables and
-- functions are reachable from the browser directly). Five blocks:
--
--   1. profiles_guard — body of 20261201110000_department_numbers.sql:1447, plus the rules of
--      lib/people/access.ts for every signed-in caller: the wall's login is made a kiosk and stays one,
--      a person never becomes the wall (D-104: «ТВ-экран» only at creation, `assignableRoles`); the
--      role, the activity and the manager of one's own card are nobody's to change — the director's
--      own card included (D-104, `canChangeAccess`). Everything else of the director's and the
--      secretary's rights is as before; the service role (no auth.uid(): sign-up, the console, seeds)
--      is not judged, as before
--   2. tasks_field_guard — body of 20261203100000_department_people_work.sql:400. The director keeps
--      what D-222 left him (the words, the date and the person of a held task, every task of his
--      company), but what a task is and where it came from — company, author, group, source, recording,
--      transcript, send time, repeating rule, handover pointer, creation time — and the stamps of its
--      moves stay frozen for him as for anybody: only the service writes them, and the functions on
--      their named steps. Two steps of his own stay open: the link to the task it came from is cleared
--      when he deletes that task (delete_task, purge_closed_tasks unlink first); and, for whoever
--      removes a repeating rule, its tasks let it go (the foreign key's `set null`, run under his id)
--   3. The wall's pairing by code (D-182) — rolled back in the app on 2026-11-18, nothing calls it:
--      tv_pair_confirm, tv_pair_issue, tv_pair_poll, tv_pair_release and the tables tv_pairings,
--      tv_pair_attempts (no rows, no policies, no triggers, outside the publication) go
--   4. redeem_login_code — body of 20261204130000_audit_fixes.sql:156; the tries of one address, and
--      of one device, run one at a time (a transaction lock on each), so the misses are counted under
--      the lock: tries at once from the same place no longer all read the same count. Same answers
--   5. Company settings:
--      - company_settings_problems — body of 20261130120000_closures.sql:95, plus: a top-level key the
--        app does not read (lib/settings.ts `CompanySettingsSchema`) is refused; the sections the app
--        reads without a fallback of their own (brand, stt, parser, vocabulary, matching, rating_mode,
--        the three switches mascot_seasons / mascot_telegraph / lab_for_all, points_rules.late_on,
--        ether_events, secretary.actions / .security_phone, dictionary) are checked for their types,
--        choices and lengths as zod has them: one value the schema refuses would turn every setting of
--        the company to the defaults (`parseCompanySettings`). New helpers: settings_trim (zod's
--        `.trim()`) and settings_text_ok (a string's length as zod counts it, in code points)
--      - update_company_settings — body of 20261204130000_audit_fixes.sql:270, plus: the daily
--        report's bookmark `daily_report.checked_on` (daily_reports_due_missed: the days up to it are
--        settled) is the morning tick's alone: a save neither moves it, back or ahead, nor takes it
--        away, nor sets one, whatever copy of the section it carries
--
-- Signatures stay: create or replace keeps the grants. The two new helpers are closed to the API
-- roles, as the other settings helpers.

-- ---------------------------------------------------------------------------
-- 1. The cards: the kiosk stays a kiosk, one's own access is nobody's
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

  -- the wall's login is made a kiosk and stays one, and a person never becomes the wall (D-104:
  -- «ТВ-экран» only at creation, lib/people/access.ts `assignableRoles`) — whoever edits the card
  if (old.role = 'tv') <> (new.role = 'tv') then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  -- the role, the activity and the manager of one's own card are nobody's to change, the director's
  -- own included: a director who demotes or switches off himself locks the door from inside (D-104,
  -- `canChangeAccess`). The other fields of his own card stay his, as before
  if old.id = auth.uid()
     and (new.role       is distinct from old.role
          or new.is_active  is distinct from old.is_active
          or new.manager_id is distinct from old.manager_id) then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;

  -- «Руководитель» is what the structure makes of a person (D-229): save_department names him head of
  -- a department first and gives the role after. The hand of the director or the secretary does not
  -- give it to one who heads none — he would lead nobody. A head's own branch below refuses any other
  -- change of a role anyway
  if v_role in ('director', 'secretary')
     and new.role = 'manager' and old.role is distinct from 'manager'
     and not exists (select 1 from departments d where d.head_id = new.id and d.company_id = new.company_id) then
    raise exception 'role_by_structure' using errcode = 'P0001';
  end if;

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

  -- one's own card, and a card a trigger reaches: only what a screen writes about oneself — and
  -- only the secretary's screens write her own card: her name, nicknames, position and presence
  -- («Команда», PersonForm), her photo and «не на месте до» (D-99, lib/errands/mutations.ts). Nobody
  -- else's screen writes his own card: a person's name, presence and position are kept by the
  -- director, the secretary and his head (D-229). The streak only from inside a trigger (tasks_points
  -- writes it as the one who accepted the work, D-222). What is allowed is put back, anything left
  -- changed is refused — a column added later is refused too
  v_probe := new;
  if v_role = 'secretary' then
    v_probe.full_name    := old.full_name;
    v_probe.aliases      := old.aliases;
    v_probe.position     := old.position;
    v_probe.availability := old.availability;
    v_probe.avatar_url   := old.avatar_url;
    v_probe.away_until   := old.away_until;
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
-- 2. Tasks: what a task is and where it came from, frozen for the director too
-- ---------------------------------------------------------------------------
create or replace function tasks_field_guard() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_runs     boolean;
  v_director boolean := false;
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
  -- the director edits a task of his company as before D-222: the words, the date, the person of a
  -- held task. What a task is and where it came from stays frozen for him too (below)
  if v_runs and auth_role() = 'director' then
    if new.deadline is distinct from old.deadline
       and old.status not in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review', 'declined') then
      raise exception 'forbidden_field_update' using errcode = 'P0001';
    end if;
    v_director := true;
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

  -- a manager who runs the task gives it to his own people only (the director to anybody of his
  -- company: tasks_update holds the company, as before)
  if new.assignee_id is distinct from old.assignee_id and not v_director then
    if not v_runs then
      raise exception 'forbidden_field_update' using errcode = 'P0001';
    end if;
    if not coalesce(new.assignee_id in (select subordinates(auth.uid())), false) then
      raise exception 'not_your_person' using errcode = 'P0001';
    end if;
  end if;

  -- what a task is and where it came from: nobody but the service changes it, the director neither.
  -- A handover pointer only with the recall it explains, the send time only with the send. The
  -- link to the task it came from is only cleared: a level down when a held task goes, or by the
  -- director deleting the task it named (delete_task and purge_closed_tasks unlink first). A
  -- repeating rule goes from its tasks only with the rule itself (the foreign key's `set null`)
  if new.company_id         is distinct from old.company_id
     or new.id              is distinct from old.id
     or new.author_id       is distinct from old.author_id
     or (new.parent_task_id is distinct from old.parent_task_id and not v_unlinked
         and not (v_director and new.parent_task_id is null))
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
     or (new.recurrence_rule_id is distinct from old.recurrence_rule_id
         and not (new.recurrence_rule_id is null
                  and not exists (select 1 from recurrence_rules r where r.id = old.recurrence_rule_id)))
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
-- 3. The wall's pairing by code: gone
-- ---------------------------------------------------------------------------
drop function tv_pair_confirm(text, uuid, uuid);
drop function tv_pair_issue(text, text, text, text, text, int);
drop function tv_pair_poll(text);
drop function tv_pair_release(uuid);
drop table tv_pair_attempts;
drop table tv_pairings;

-- ---------------------------------------------------------------------------
-- 4. Sign-in by code: one try at a time per address and per device
-- ---------------------------------------------------------------------------
create or replace function redeem_login_code(
  p_code_hash text,
  p_ip_hash text,
  p_device text default null,
  p_request_id uuid default null,
  p_used_device text default null
) returns json
language plpgsql security definer set search_path = public
as $fn$
declare
  v_row     login_codes%rowtype;
  v_ok      boolean;
  v_quarter int;      -- the address's misses in the last 15 minutes
  v_day     int;      -- and in the last day
  v_shut    boolean;
begin
  if p_request_id is not null then
    select * into v_row from login_codes
     where redeem_request_id = p_request_id and code_hash = p_code_hash
       and used_at > now() - interval '10 minutes';
    if found then
      return json_build_object('ok', true, 'code_id', v_row.id, 'user_id', v_row.user_id, 'company_id', v_row.company_id);
    end if;
  end if;

  -- one address, and one device, tries one at a time: the misses below are counted under the lock,
  -- so tries at once from the same place cannot all read the same count and pass. The lock goes
  -- with the transaction; the address first, then the device, the same order for every try
  perform pg_advisory_xact_lock(hashtextextended('login_ip:' || p_ip_hash, 0));
  if p_device is not null then
    perform pg_advisory_xact_lock(hashtextextended('login_device:' || p_device, 0));
  end if;

  -- ten misses in fifteen minutes close the address, and the device
  select count(*) filter (where a.at > now() - interval '15 minutes'), count(*)
    into v_quarter, v_day
    from login_attempts a
   where a.ip_hash = p_ip_hash and not a.ok and a.at > now() - interval '1 day';
  v_shut := v_quarter >= 10
            or (p_device is not null
                and (select count(*) from login_attempts a
                      where a.device = p_device and not a.ok and a.at > now() - interval '15 minutes') >= 10);

  -- while the whole base has 200 misses in ten minutes, an address with a miss in the last day
  -- waits; an address without one keeps its tries, so nobody is shut out by the others' misses
  if not v_shut and v_day >= 1 then
    v_shut := (select count(*) from (select 1 from login_attempts a
                                      where not a.ok and a.at > now() - interval '10 minutes'
                                      limit 200) m) >= 200;
  end if;

  if v_shut then
    return json_build_object('ok', false, 'error', 'too_many');
  end if;

  update login_codes c
     set used_at = now(), redeem_request_id = p_request_id, used_device = left(p_used_device, 40)
   where c.code_hash = p_code_hash and c.used_at is null and c.cancelled_at is null and c.expires_at > now()
     and exists (select 1 from profiles p where p.id = c.user_id and p.is_active)
  returning c.* into v_row;
  v_ok := found;

  insert into login_attempts (ip_hash, device, ok) values (p_ip_hash, left(p_device, 64), v_ok);

  if not v_ok then
    return json_build_object('ok', false, 'error', 'bad_code');
  end if;
  return json_build_object('ok', true, 'code_id', v_row.id, 'user_id', v_row.user_id, 'company_id', v_row.company_id);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. Company settings: only the keys the app reads, each in a shape it reads
-- ---------------------------------------------------------------------------
-- What zod's `.trim()` takes off both ends of a string: the ECMAScript white space and line
-- terminators (String.prototype.trim). Immutable: company_settings_problems calls it
create function settings_trim(p_text text) returns text
language sql immutable set search_path = public
as $fn$
  select regexp_replace(p_text, '^[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$', '', 'g')
$fn$;

-- A string as zod measures it: its length in code points between the bounds (null — no upper one),
-- after `.trim()` when the schema trims
create function settings_text_ok(p_value jsonb, p_min int, p_max int, p_trim boolean default true) returns boolean
language plpgsql immutable set search_path = public
as $fn$
declare
  v_text text;
begin
  if jsonb_typeof(p_value) is distinct from 'string' then
    return false;
  end if;
  v_text := p_value #>> '{}';
  if p_trim then
    v_text := settings_trim(v_text);
  end if;
  return char_length(v_text) >= p_min and (p_max is null or char_length(v_text) <= p_max);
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

  -- The keys the app reads (lib/settings.ts CompanySettingsSchema) and nothing else: a key nobody
  -- reads is no setting. The daily report's dates, the parser rules and the console's switch are
  -- among them; every other writer of the row (the morning tick, the console, the seeds) writes
  -- these same keys
  select v_bad || coalesce(array_agg(k order by k), '{}') into v_bad
    from jsonb_object_keys(p_settings) k
   where k not in ('brand', 'stt', 'parser', 'parser_rules', 'vocabulary', 'vocabulary_meta', 'word_kinds',
                   'conventions', 'matching', 'points_enabled', 'rating_mode', 'mascot_seasons',
                   'mascot_telegraph', 'lab_for_all', 'dev_tools', 'points_rules', 'ether_events',
                   'delivery_window', 'secretary', 'dictionary', 'daily_report', 'morning_brief',
                   'voice_retention', 'departments');

  -- The sections the app reads without a fallback of their own: one value their schema refuses
  -- turns every setting of the company to the defaults (parseCompanySettings). Their types,
  -- choices and lengths, as lib/settings.ts has them; a key a section does not name is dropped by
  -- the app and passes here too. The other sections fall back alone (`.catch`) or are free-form
  -- (conventions, parser.kinds)
  if p_settings ? 'brand' then
    v := p_settings -> 'brand';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'brand'::text;
    else
      -- z.url(): an http(s) address with a plain host — what the logo upload writes. Its port is at
      -- most 65535, and a host that ends in a number is read as an IPv4 address: a dotted one here
      if v ? 'logo_url' and jsonb_typeof(v -> 'logo_url') <> 'null'
         and not (jsonb_typeof(v -> 'logo_url') = 'string'
                  and (v ->> 'logo_url') ~* '^https?://[a-z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:]]*)?$'
                  and coalesce(substring(lower(v ->> 'logo_url') from '^https?://[a-z0-9.-]+:([0-9]{1,5})')::int, 0) <= 65535
                  and (substring(lower(v ->> 'logo_url') from '^https?://([a-z0-9.-]+)') !~ '(^|[.])([0-9]+|0x[0-9a-f]*)[.]?$'
                       or substring(lower(v ->> 'logo_url') from '^https?://([a-z0-9.-]+)')
                          ~ '^((25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])[.]){3}(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])[.]?$')) then
        v_bad := v_bad || 'brand.logo_url'::text;
      end if;
      if v ? 'accent' and jsonb_typeof(v -> 'accent') <> 'null'
         and not (jsonb_typeof(v -> 'accent') = 'string' and (v ->> 'accent') ~ '^#[0-9A-Fa-f]{6}$') then
        v_bad := v_bad || 'brand.accent'::text;
      end if;
      if v ? 'tagline' and jsonb_typeof(v -> 'tagline') <> 'null' and not settings_text_ok(v -> 'tagline', 0, 80) then
        v_bad := v_bad || 'brand.tagline'::text;
      end if;
    end if;
  end if;

  if p_settings ? 'stt' then
    v := p_settings -> 'stt';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'stt'::text;
    else
      if v ? 'provider' and (v -> 'provider') not in ('"openai"', '"whisper1"', '"deepgram"', '"elevenlabs"') then
        v_bad := v_bad || 'stt.provider'::text;
      end if;
      if v ? 'fallback' and (v -> 'fallback') not in ('null', '"openai"', '"whisper1"', '"deepgram"', '"elevenlabs"') then
        v_bad := v_bad || 'stt.fallback'::text;
      end if;
      if v ? 'language' and (v -> 'language') not in ('"auto"', '"ru"') then
        v_bad := v_bad || 'stt.language'::text;
      end if;
    end if;
  end if;

  if p_settings ? 'parser' then
    v := p_settings -> 'parser';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'parser'::text;
    else
      for r in select * from (values ('model'), ('escalation_model')) x(k) loop
        if v ? r.k and not settings_text_ok(v -> r.k, 1, null, false) then
          v_bad := v_bad || ('parser.' || r.k);
        end if;
      end loop;
      if v ? 'escalate' and jsonb_typeof(v -> 'escalate') is distinct from 'boolean' then
        v_bad := v_bad || 'parser.escalate'::text;
      end if;
    end if;
  end if;

  if p_settings ? 'vocabulary'
     and (jsonb_typeof(p_settings -> 'vocabulary') is distinct from 'array'
          or exists (select 1 from jsonb_array_elements(p_settings -> 'vocabulary') w(word)
                      where not settings_text_ok(w.word, 1, null, false))) then
    v_bad := v_bad || 'vocabulary'::text;
  end if;

  if p_settings ? 'matching' then
    v := p_settings -> 'matching';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'matching'::text;
    else
      for r in select * from (values ('autoThreshold'), ('minGap'), ('ambiguousThreshold'), ('modelConfidenceYellow')) x(k) loop
        if v ? r.k and not (jsonb_typeof(v -> r.k) = 'number' and (v ->> r.k)::numeric between 0 and 1) then
          v_bad := v_bad || ('matching.' || r.k);
        end if;
      end loop;
    end if;
  end if;

  if p_settings ? 'rating_mode' and (p_settings -> 'rating_mode') not in ('"top5"', '"full"') then
    v_bad := v_bad || 'rating_mode'::text;
  end if;
  for r in select * from (values ('mascot_seasons'), ('mascot_telegraph'), ('lab_for_all')) x(k) loop
    if p_settings ? r.k and jsonb_typeof(p_settings -> r.k) is distinct from 'boolean' then
      v_bad := v_bad || r.k;
    end if;
  end loop;

  if jsonb_typeof(p_settings -> 'points_rules') = 'object' and (p_settings -> 'points_rules') ? 'late_on'
     and jsonb_typeof(p_settings #> '{points_rules,late_on}') is distinct from 'boolean' then
    v_bad := v_bad || 'points_rules.late_on'::text;
  end if;

  if p_settings ? 'ether_events' then
    v := p_settings -> 'ether_events';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'ether_events'::text;
    else
      for r in select * from (values ('merch'), ('praise')) x(k) loop
        if v ? r.k and jsonb_typeof(v -> r.k) is distinct from 'boolean' then
          v_bad := v_bad || ('ether_events.' || r.k);
        end if;
      end loop;
    end if;
  end if;

  -- the secretary's buttons (D-79): at most twelve, each with a code and a label, an icon, up to
  -- twelve spoken forms and a scene of lib/errands/scene.ts; no code twice. The guard's phone
  if jsonb_typeof(p_settings -> 'secretary') = 'object' then
    v := p_settings -> 'secretary';
    if v ? 'actions' then
      if jsonb_typeof(v -> 'actions') is distinct from 'array' or jsonb_array_length(v -> 'actions') > 12 then
        v_bad := v_bad || 'secretary.actions'::text;
      elsif exists (
              select 1 from jsonb_array_elements(v -> 'actions') a(item)
               where jsonb_typeof(a.item) is distinct from 'object'
                  or not settings_text_ok(a.item -> 'code', 1, 32)
                  or not settings_text_ok(a.item -> 'label', 1, 40)
                  or (a.item ? 'icon' and not settings_text_ok(a.item -> 'icon', 0, 8))
                  or (a.item ? 'synonyms'
                      and (jsonb_typeof(a.item -> 'synonyms') is distinct from 'array'
                           or jsonb_array_length(a.item -> 'synonyms') > 12
                           or exists (select 1 from jsonb_array_elements(a.item -> 'synonyms') s(word)
                                       where not settings_text_ok(s.word, 1, null))))
                  or (a.item ? 'scene'
                      and (a.item -> 'scene') not in ('"coffee"', '"tea"', '"water"', '"dnd"', '"security"', '"guest"', '"meeting"',
                                                      '"doctor"', '"come"', '"taxi"', '"print"', '"lunch"', '"courier"', '"other"')))
         -- the codes as the app keeps them: trimmed
         or (select count(*) <> count(distinct settings_trim(a.item ->> 'code'))
               from jsonb_array_elements(v -> 'actions') a(item)) then
        v_bad := v_bad || 'secretary.actions'::text;
      end if;
    end if;
    if v ? 'security_phone'
       and not (settings_text_ok(v -> 'security_phone', 0, 24)
                and settings_trim(v ->> 'security_phone') ~ '^[-+0-9()\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]*$') then
      v_bad := v_bad || 'secretary.security_phone'::text;
    end if;
  end if;

  if p_settings ? 'dictionary' then
    v := p_settings -> 'dictionary';
    if jsonb_typeof(v) is distinct from 'object' then
      v_bad := v_bad || 'dictionary'::text;
    else
      for r in select * from (values ('dismissed'), ('dismissed_words')) x(k) loop
        if v ? r.k
           and (jsonb_typeof(v -> r.k) is distinct from 'array'
                or exists (select 1 from jsonb_array_elements(v -> r.k) w(word) where jsonb_typeof(w.word) <> 'string')) then
          v_bad := v_bad || ('dictionary.' || r.k);
        end if;
      end loop;
    end if;
  end if;

  return v_bad;
end;
$fn$;

create or replace function update_company_settings(patch jsonb) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_company  uuid := auth_company_id();
  v_patch    jsonb := coalesce(patch, '{}'::jsonb) - 'dev_tools';
  v_current  jsonb;
  v_settings jsonb;
  v_bad      text[];
  v_paid     boolean;
begin
  if coalesce(auth_role(), '') not in ('director', 'secretary') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  v_bad := company_settings_problems(v_patch);
  if cardinality(v_bad) > 0 then
    raise exception 'invalid_settings' using errcode = 'P0001', detail = array_to_string(v_bad, ', ');
  end if;

  select c.settings into v_current from companies c where c.id = v_company for update;
  -- each value as the app reads it — absent is the default of lib/settings.ts — before and after the
  -- shallow merge the update below makes. A choice is a new value other than the default: going
  -- back to the default is never one
  if coalesce(v_current -> 'dev_tools', 'false'::jsonb) <> 'true'::jsonb then
    select coalesce(bool_or(n.val is distinct from k.dflt and n.val is distinct from o.val), false)
      into v_paid
      from (values ('{stt,provider}'::text[], '"openai"'::jsonb),
                   ('{stt,fallback}'::text[], 'null'::jsonb),
                   ('{parser,model}'::text[], '"claude-haiku-4-5"'::jsonb),
                   ('{parser,escalation_model}'::text[], '"claude-sonnet-5"'::jsonb),
                   ('{parser,escalate}'::text[], 'true'::jsonb)) k(path, dflt)
      cross join lateral (select coalesce(v_current #> k.path, k.dflt) as val) o
      cross join lateral (select coalesce((v_current || v_patch) #> k.path, k.dflt) as val) n;
    -- «Лаб» for the whole team only opens with the tools; closing it is always the company's own
    v_paid := v_paid
      or (coalesce((v_current || v_patch) -> 'lab_for_all', 'false'::jsonb) = 'true'::jsonb
          and coalesce(v_current -> 'lab_for_all', 'false'::jsonb) <> 'true'::jsonb);
    if v_paid then
      raise exception 'forbidden' using errcode = 'P0001', detail = 'dev_tools';
    end if;
  end if;

  -- the daily report's bookmark is the morning tick's alone (daily_reports_due_missed: the days up to
  -- it are settled, their absences fined or forgiven): a save neither moves it — back or ahead — nor
  -- takes it away, nor sets one where the tick has set none, whatever copy of the section it carries
  if jsonb_typeof(v_patch -> 'daily_report') = 'object' then
    v_patch := case when jsonb_typeof(v_current #> '{daily_report,checked_on}') = 'string'
                    then jsonb_set(v_patch, '{daily_report,checked_on}', v_current #> '{daily_report,checked_on}')
                    else v_patch #- '{daily_report,checked_on}' end;
  end if;

  update companies c set settings = c.settings || v_patch
   where c.id = v_company
  returning c.settings into v_settings;
  return coalesce(v_settings, '{}'::jsonb);
end;
$fn$;

revoke execute on function settings_trim(text) from public, anon, authenticated;
revoke execute on function settings_text_ok(jsonb, int, int, boolean) from public, anon, authenticated;
