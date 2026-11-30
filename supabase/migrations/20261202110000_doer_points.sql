-- Points for the one who did the work, the lateness of the moment of the hand-in (D-230, the owner's
-- answers of 2026-12-01: 4 and 6).
--
--   1. The director's reaction pays whoever did the work. A reaction to a task whose work a person
--      did in a subtask — handed up through any number of links: the newest accepted subtask, then
--      its newest accepted subtask, and so on — pays the person of the last link and is his:
--      task_reactions.doer_task_id names his task (null — the task itself), the points are written
--      on it and to him, the push goes to him and opens it, and he reads the reaction there (RLS).
--      A task the holder did himself — he recalled the subtask, or handed in before his person and
--      the acceptance recalled hers (task_crossed) — has no accepted subtask: the reaction is his,
--      as on any plain task. A reaction keeps the person it was first given to (task_reactions.
--      doer_id): changed or taken back, it pays or takes back the difference from him, whoever holds
--      the task by then. Each reaction keeps its own account (point_transactions.reaction_task_id —
--      the task it was put on): one on the director's order and one on the subtask that did it are
--      two reactions, never one sum. A reaction given before this rule keeps the person its points
--      were written to, and its rows (no reaction_task_id) are the rows of its own task, as they
--      were. One reaction a task and a director, the key of a retry, the price of each reaction — as
--      before. The wall and the rating read the
--      points by their person (tv_rating, tv_summary: «awards»), so they name the doer as they are;
--      Эфир shows manual awards only. react_to_task — body of 20261014120000_points_game.sql:209;
--      task_reactions_select — the same file :200, plus the doer.
--   2. «После срока» is decided when the work is handed in (D-189 judges «в срок» by that moment
--      already): tasks.late_fine keeps the verdict of the last hand-in — handed in after the deadline
--      of that moment by a person at work — written by a trigger on the move to `pending_review`,
--      whoever makes it (transition_task, a subtask's acceptance raising its parent, a direct
--      update). It is the last hand-in that counts: the one whose work was accepted (`done` comes
--      from `pending_review` only). Presence changed after the hand-in changes nothing; a deadline
--      changed after it neither. The fine is still written at the acceptance, once, while the
--      company's rule is on. A holder whose task carries his person's work answers for the deadline
--      (D-230): his hand-in is the moment his task went up — by his own hand or as his person's
--      accepted work raised it — and his presence then. Tasks handed in before this migration have
--      no verdict (null) and keep the rule they were handed in under: lateness by completed_at,
--      presence at the acceptance. tasks_points — body of 20261201110000_department_numbers.sql:166.
-- Grants are kept by create or replace; the new trigger function is closed.

-- ---------------------------------------------------------------------------
-- 1. The reaction is the doer's
-- ---------------------------------------------------------------------------
alter table task_reactions add column doer_task_id uuid references tasks (id) on delete set null;
-- the person, not a key: a fact of who was paid, kept whatever becomes of the card (the ledger's own
-- user_id holds the key)
alter table task_reactions add column doer_id uuid;

comment on column task_reactions.doer_task_id is
  'D-230: the task of the person the reaction pays when the work was handed up from a subtask (the last accepted link); null — the task itself';
comment on column task_reactions.doer_id is
  'D-230: the person the reaction was first paid to; its changes and its removal settle with him. Null — given before the rule: the person its points were written to';

create index task_reactions_doer_task_idx on task_reactions (doer_task_id) where doer_task_id is not null;

-- a reaction's own account in the ledger: the rows of one reaction add up to its price. Written once
-- with the row (the ledger only grows, principle 4); null on the rows before the rule — theirs is
-- their task_id, the task the reaction was put on
alter table point_transactions add column reaction_task_id uuid;

comment on column point_transactions.reaction_task_id is
  'source = reaction: the task the reaction was put on (task_reactions.task_id); task_id is the task of the person paid. Null before D-230''s doer rule — then task_id is the reaction''s task';

-- the author, the director, the task's person, and the person whose work the reaction is for
alter policy task_reactions_select on public.task_reactions
  using (company_id = (select auth_company_id())
         and (author_id = (select auth.uid())
              or (select auth_role()) = 'director'
              or exists (select 1 from tasks t where t.id = task_reactions.task_id and t.assignee_id = (select auth.uid()))
              or exists (select 1 from tasks t where t.id = task_reactions.doer_task_id and t.assignee_id = (select auth.uid()))));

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
  -- reaction on the same work (on the subtask that did it) keeps its own rows
  select c.settings into v_settings from companies c where c.id = v_company;
  select p.role into v_role from profiles p where p.id = v_person and p.company_id = v_company;
  if coalesce(v_settings ->> 'points_enabled', 'false') = 'true' and v_role is not null and team_role(v_role) then
    if p_code is not null then
      v_target := reaction_points(v_settings, p_code);
    end if;
    select coalesce(sum(t.amount), 0)::int into v_paid
      from point_transactions t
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
       and d.event_kind = 'reaction' and d.status = 'queued';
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
-- 2. «После срока» — the verdict of the hand-in
-- ---------------------------------------------------------------------------
alter table tasks add column late_fine boolean;

comment on column tasks.late_fine is
  'the «после срока» verdict of the last hand-in (move to pending_review): after the deadline of that moment, by a person at work; null — handed in before the rule (D-189, D-230)';

-- Written on every move to `pending_review`, after the status guard stamped its moment; nobody
-- writes it by hand: a person's change of it at any other step is refused, a task a person inserts
-- carries none. The service (no person in the token) writes as it says
create function tasks_late_fine() returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.late_fine := null;
    end if;
    return new;
  end if;

  if new.status = 'pending_review' and old.status is distinct from 'pending_review' then
    new.late_fine := new.deadline is not null
                     and coalesce(new.completed_at, now()) > new.deadline
                     and exists (select 1 from profiles p
                                  where p.id = new.assignee_id and p.availability = 'active');
  elsif new.late_fine is distinct from old.late_fine and auth.uid() is not null then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;
  return new;
end;
$fn$;

revoke execute on function tasks_late_fine() from public, anon, authenticated;

-- BEFORE triggers fire by name: after trg_task_status_guard (the hand-in's moment: completed_at) and
-- trg_tasks_field_guard, so the guards judge what was asked and this one finishes it
create trigger trg_tasks_late_fine
  before insert or update on tasks
  for each row execute function tasks_late_fine();

-- tasks_points: the fine by the hand-in's verdict (above); the rest as 20261201110000_department_numbers.sql:166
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
  v_root     tasks%rowtype;
  v_hops     int := 0;
  v_family   text[];
  v_again    boolean := false;
  v_late     boolean := false;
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

  if new.status = 'accepted' and old.status = 'sent' and new.accepted_at is not null and new.passed_by is null
     and not v_echo then
    v_points := points_rule(v_settings, 'quick_accept', 1);
    if v_points > 0
       and new.accepted_at <= v_sent + make_interval(mins => greatest(points_rule(v_settings, 'quick_accept_min', 10), 1)) then
      v_code := 'quick_accept';
      v_reason := 'принял быстро: ';
    end if;
  elsif new.status = 'done' and new.deadline is not null and new.completed_at is not null then
    -- «после срока» is the hand-in's verdict (late_fine): the deadline and the presence of that
    -- moment, not of the acceptance; a task handed in before the rule keeps the old reading
    if new.late_fine is not null then
      v_late := new.late_fine;
    else
      v_late := new.completed_at > new.deadline and v_avail = 'active';
    end if;
    if new.completed_at <= new.deadline and not coalesce(new.late_fine, false) then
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
    elsif v_late and v_settings -> 'points_rules' ->> 'late_on' = 'true' then
      -- off by default (D-28); never on somebody away on leave or sick when he handed in (D-09)
      v_code := 'late';
      v_points := -abs(points_rule(v_settings, 'late', 5));
      v_reason := 'после срока: ';
    end if;
  end if;

  -- One piece of work, one bonus to a person (D-230). «Досрочно» and «в срок» are one bonus of the
  -- deadline. Both rules below look for the same thing — this person paid this bonus already for the
  -- same work — so one condition decides, and a bonus is never written twice nor lost to another work
  if v_code in ('quick_accept', 'early', 'on_time') then
    v_family := case when v_code = 'quick_accept' then array['quick_accept'] else array['early', 'on_time'] end;

    -- a subtask: another subtask of the same order — the top of its chain of delegated_from — paid
    -- to this person already: the director returned the work handed up and the head passed it down
    -- again, or recalled it and gave it again. A chain is short, the depth only bounds it
    if new.delegated_from is not null then
      v_root := new;
      while v_root.delegated_from is not null and v_hops < 64 loop
        select * into v_up from tasks t where t.id = v_root.delegated_from and t.company_id = new.company_id;
        exit when not found;
        v_root := v_up;
        v_hops := v_hops + 1;
      end loop;
      v_again := exists (
        with recursive below (id, depth) as (
          select c.id, 1 from tasks c
           where c.delegated_from = v_root.id and c.company_id = new.company_id
          union all
          select c.id, b.depth + 1 from below b join tasks c on c.delegated_from = b.id
           where b.depth < 64
        )
        select 1
          from below b
          join tasks s on s.id = b.id
          join point_transactions pt on pt.task_id = s.id and pt.source = 'auto_rule'
         where s.id <> new.id and s.assignee_id = new.assignee_id
           and pt.user_id = new.assignee_id and pt.rule_code = any (v_family));
    end if;

    -- an order closed without acceptance and given again is the same order — the same words of the
    -- same author to the same person (D-230): a «быстро принял» paid for it, recalled or refused within
    -- a day (closed_at — both moves stamp it), is not paid again. A task passed on (passed_to) went
    -- to somebody else, it is no order given again; another order of the same author is paid as any.
    -- The author of a department's task and of a subtask is the head who gave it (the stamp keeps the
    -- author; delegate_task writes the head)
    if not v_again and v_code = 'quick_accept' then
      v_again := exists (
        select 1
          from tasks r
          join point_transactions pt on pt.task_id = r.id and pt.source = 'auto_rule' and pt.rule_code = 'quick_accept'
         where r.company_id = new.company_id and r.assignee_id = new.assignee_id
           and r.author_id = new.author_id and r.id <> new.id
           and r.status in ('revoked', 'declined') and r.passed_to is null
           and lower(btrim(r.title)) = lower(btrim(new.title))
           and r.closed_at >= now() - interval '24 hours'
           and pt.user_id = new.assignee_id);
    end if;

    if v_again then
      v_code := null;                                      -- no negative entry is written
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
