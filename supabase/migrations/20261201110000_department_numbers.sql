-- Department numbers and rights (D-221…D-230): what the review of the departments wave left in the
-- figures, the points, the push window, the receipts and the cards.
--
--   1. The departments' figures (D-224): departments_stale_line and departments_overview — bodies of
--      20261129120000_department_alerts.sql:562 and :588. No figure counts an echo: a task in hand
--      whose work a person does in a live subtask is that subtask's (task_echo's half for work in
--      hand, inline). For the director and the secretary, and in the director's one line, a subtask
--      whose chain of delegated_from starts in the director's lane is his own order passed down: his
--      lane counts it already, a department does not count it again. A head's own view keeps it — he
--      runs the subtask. The line says «1 просрочена, 2 просрочены, 5 просрочено», as the screens do
--      (lib/tasks/department-lines.ts).
--   2. One piece of work, one bonus (D-230): tasks_points — body of 20261130120000_closures.sql:489.
--      A subtask pays no «быстро принял» and no «досрочно»/«в срок» (one bonus of the deadline) to a
--      person paid the same already for another subtask of the same order — the top of its chain —
--      as when the director returns the work handed up and the head passes it down again. An order
--      closed without acceptance and given again is the same order only in the same words: a «быстро
--      принял» paid for a task of the same author with the same title, recalled or refused (not
--      passed on) within a day, is not paid again; another order of the same author is paid as any.
--   3. The work handed up, read the same later as at the moment (D-223, D-230): when the holder
--      handed in first and the person after him, the director's acceptance pays nobody for the
--      deadline and recalls the subtask with it. task_echo — body of 20261130120000_closures.sql:791 —
--      keeps calling such a task an echo afterwards (task_crossed: the subtask was recalled from
--      «handed in» by that acceptance), and the counts of «сдано», «в срок» and the streak read it
--      so: the rating, the wall and the points say one thing. A redo of the same order by the same
--      person (two accepted subtasks of one task) is one piece of work: its last hand-in counts.
--      task_streak_of — closures:878, fn_rating — closures:717, tv_focus, tv_rating, tv_summary —
--      20261129130000_department_wall.sql:116, :378, :503. The counts write the rules inline (an
--      anti-join, not a call per row: department_wall says why).
--   4. The push window for all but the director (principle 8): notification_deliveries_deliver_after
--      — body of 20261104130000_ops_console.sql:1572. «На приёмку», «Не может» and a word in a task
--      wait for the company's window like any word to the team: a head has no quiet hours of his own
--      (D-114). A task the producer sends at its own moment (a batch, «Отправить сейчас») is as before.
--   5. Receipts for whoever runs the task (principle 8): notification_deliveries_select reads, besides
--      one's own rows and a director's, the rows of a task a head runs (can_run_task, written inline:
--      a policy may call only what a signed-in person may execute). The screens' queries stay.
--   6. The cards (D-229): profiles_guard — body of 20261130120000_closures.sql:348. On one's own card a
--      person changes what his screens write there and nothing else: the secretary her name,
--      nicknames, position, presence, photo and «не на месте до»; nobody else's screens write his own
--      card (the streak, from inside a trigger, as before). «Руководитель» is what the structure makes
--      of a person: save_department names the head of a department and then gives the role; a hand of
--      the director or the secretary giving it to one who heads none is refused (`role_by_structure`).
--      The service role (no person in the token: the ticks, the migrations, the console of /ops) is not
--      judged by the guard, as before — its paths name their roles themselves: the console's
--      ops_add_person and ops_update_person — bodies of 20261104130000_ops_console.sql:755, :827 —
--      refuse «Руководитель» for one who heads no department in the same code. One brought back to
--      the team (is_active false → true) who heads no department comes back an employee, whoever
--      brings him back (profiles_back_to_team, a trigger after the guard).
-- Grants are kept by create or replace; the two new functions (task_crossed, profiles_back_to_team)
-- are closed.

-- ---------------------------------------------------------------------------
-- 1. The departments' figures
-- ---------------------------------------------------------------------------
-- «В отделах: 2 просрочены больше 2 дней» — the director's one line about the departments (D-224);
-- null while nothing in them is late past the threshold. His own order passed down is his lane's,
-- and a task in hand whose work its person's subtask does is counted in that subtask
create or replace function departments_stale_line(p_company uuid, p_now timestamptz) returns text
language sql stable security definer set search_path = public
as $$
  with recursive lane (id, depth) as (
    -- the director's orders passed down, all the way down the open chain
    select c.id, 1
      from tasks c
      join tasks p on p.id = c.delegated_from
     where c.company_id = p_company and p.company_id = p_company
       and p.department_id is null
       and c.status not in ('done', 'revoked')
    union all
    select c.id, l.depth + 1
      from lane l
      join tasks c on c.delegated_from = l.id
     where c.company_id = p_company and c.status not in ('done', 'revoked') and l.depth < 16
  )
  select case when s.n > 0 then
    'В отделах: ' || ru_plural(s.n, 'просрочена', 'просрочены', 'просрочено')
      || ' больше ' || ru_plural(departments_overdue_days(s.settings), 'дня', 'дней', 'дней') end
    from (
      select c.settings,
             (select count(*)::int
                from tasks t
               where t.company_id = c.id
                 and t.department_id is not null
                 and t.status in ('sent', 'accepted', 'in_progress', 'rework')
                 and t.deadline is not null
                 and t.deadline < p_now
                 and (t.deadline at time zone 'Asia/Aqtobe')::date < b.before
                 and t.id not in (select l.id from lane l)
                 and not exists (select 1 from tasks e
                                  where e.delegated_from = t.id
                                    and e.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review'))) as n
        from companies c
        -- the threshold's day is worked out once, not once per task
        cross join lateral (select departments_stale_before(c.settings, p_now) as before) b
       where c.id = p_company
    ) s
$$;

create or replace function departments_overview(p_now timestamptz default now())
returns table (department_id uuid, open int, in_work int, waiting int, overdue int, stale int)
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
  )
  select s.id,
         count(t.id)::int,
         count(t.id) filter (where t.status in ('accepted', 'in_progress', 'rework'))::int,
         count(t.id) filter (where t.status in ('pending_review', 'declined'))::int,
         count(t.id) filter (where t.status in ('sent', 'accepted', 'in_progress', 'rework')
                               and t.deadline is not null and t.deadline < p_now)::int,
         count(t.id) filter (where t.status in ('sent', 'accepted', 'in_progress', 'rework')
                               and t.deadline is not null and t.deadline < p_now
                               and (t.deadline at time zone 'Asia/Aqtobe')::date < cfg.before)::int
    from scope s
    cross join cfg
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
   group by s.id, cfg.before
   order by s.id;
$fn$;

-- ---------------------------------------------------------------------------
-- 2. Points: one piece of work, one bonus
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
  v_root     tasks%rowtype;
  v_hops     int := 0;
  v_family   text[];
  v_again    boolean := false;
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

-- ---------------------------------------------------------------------------
-- 3. The work handed up, read the same later as at the moment
-- ---------------------------------------------------------------------------
-- The two crossed (D-230): the holder handed in his task first, the person handed in the subtask
-- after him, and the acceptance of the task recalled the subtask still handed in. The thread says it
-- in order: the subtask's own line «pending_review → revoked» comes after the task's «→ done» (the
-- cascade runs after the task's status line, in the same moment). A subtask recalled by hand before
-- — handed in and taken back, returned for rework — is no crossing: its line comes earlier or from
-- another status. Called by the definer functions below only for a recalled subtask closed in the
-- moment its task was accepted; internal
create function task_crossed(p_sub uuid, p_task uuid) returns boolean
language sql stable security definer set search_path = public
as $fn$
  select exists (
    select 1
      from task_messages m
     where m.task_id = p_sub and m.type = 'status_change'
       and m.meta ->> 'old_status' = 'pending_review' and m.meta ->> 'new_status' = 'revoked'
       and m.seq > coalesce((select max(d.seq) from task_messages d
                              where d.task_id = p_task and d.type = 'status_change'
                                and d.meta ->> 'new_status' = 'done'), 0))
$fn$;

revoke execute on function task_crossed(uuid, uuid) from public, anon, authenticated;

-- task_echo: a task in hand is an echo while a subtask of it is open; a task handed in or accepted —
-- once a subtask was handed in or accepted. A subtask that crossed its holder (task_crossed) keeps
-- the accepted task an echo afterwards, as it was in the moment it was accepted and paid nobody for
-- the deadline (D-230): the rating, the wall and the streak read later what the points read then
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
                      where c.delegated_from = p_task.id
                        and (c.status in ('done', 'pending_review')
                             or (c.status = 'revoked' and c.closed_at = p_task.closed_at
                                 and task_crossed(c.id, p_task.id))))
           else false
         end
$fn$;

-- task_streak_of: an echo is no hand-in of the holder; a redo of the same order by the same person
-- is one hand-in, its last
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
         -- still handed in counts too: the streak is written before the cascade accepts it; one
         -- handed in after the holder went with the accepted task (task_echo)
         and not exists (select 1 from tasks c
                          where c.delegated_from = t.id
                            and (c.status in ('done', 'pending_review')
                                 or (c.status = 'revoked' and c.closed_at = t.closed_at
                                     and task_crossed(c.id, t.id))))
         and not (t.delegated_from is not null and exists (
               select 1 from tasks s
                where s.delegated_from = t.delegated_from and s.assignee_id = t.assignee_id
                  and s.status = 'done' and s.id <> t.id
                  and (s.closed_at > t.closed_at or (s.closed_at = t.closed_at and s.id > t.id))))
    ) s
   where s.breaks = 0
$$;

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
       -- the work handed up from a subtask is its person's, not the holder's (D-230, as the wall);
       -- a subtask handed in after the holder went with the accepted task (task_echo)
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
   where v_mode = 'full' or auth_role() = 'director' or r.rnk <= 5 or r.uid = v_user
   order by r.rnk, r.name;
end;
$fn$;

create or replace function tv_focus() returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_company  uuid;
  v_state    tv_state;
  v_guest    boolean;
  v_day      timestamptz;
  v_points   boolean;
  v_emp      uuid;
  v_weeks    int[];
  v_rank     int;
  v_done     int;
  v_on_time  int;
  v_rating   jsonb;
  v_task     tasks;
  v_below    tasks;
  v_depth    int := 0;
begin
  if coalesce(auth_role(), '') not in ('tv', 'director') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  v_company := auth_company_id();

  select * into v_state from tv_state where company_id = v_company;

  if not found or v_state.expires_at is null or v_state.expires_at <= now() then
    return jsonb_build_object('mode', 'ether');
  end if;

  v_guest := tv_guest_on(v_state);

  -- ---- one order on the whole wall (D-123) --------------------------------------------
  if v_state.mode = 'task' then
    select * into v_task from tasks t where t.id = v_state.task_id and t.company_id = v_company;
    -- declined, revoked or put off while on the wall: the wall goes back to the ether (D-45)
    if not found or v_task.status not in ('sent', 'accepted', 'in_progress', 'rework', 'pending_review', 'done') then
      return jsonb_build_object('mode', 'ether');
    end if;

    -- the work passed down is shown where it is done (D-223): while the order is an echo, the wall
    -- goes down to the newest subtask that carries it — in work (one the wall may show: not held)
    -- or accepted — and shows its person, its story and its thread. A chain is walked to its end
    -- (a circle cannot be: a subtask is younger than its parent; the depth bounds it anyway)
    while v_depth < 8 and task_echo(v_task) loop
      select * into v_below from tasks c
       where c.delegated_from = v_task.id and c.company_id = v_company
         and case when v_task.status in ('pending_review', 'done') then c.status = 'done'
                  else c.status in ('sent', 'accepted', 'in_progress', 'rework', 'pending_review') end
       order by c.created_at desc, c.id desc
       limit 1;
      exit when not found;
      v_task := v_below;
      v_depth := v_depth + 1;
    end loop;

    return jsonb_build_object(
      'mode', 'task',
      'guest', v_guest,
      'expires_at', v_state.expires_at,
      'employee', (
        select jsonb_build_object(
                 'id', p.id,
                 'name', case when v_guest then split_part(p.full_name, ' ', 1) else p.full_name end,
                 'position', p."position",
                 'avatar_url', case when v_guest then null else p.avatar_url end
               )
          from profiles p where p.id = v_task.assignee_id
      ),
      'task', jsonb_build_object(
        'id', v_task.id,
        -- a guest reads neither the title nor what the director wrote (D-33)
        'title', case when v_guest then null else v_task.title end,
        'body', case when v_guest then null else left(nullif(trim(v_task.body), ''), 600) end,
        'status', v_task.status,
        'deadline', v_task.deadline,
        'source', v_task.source,
        'created_at', v_task.created_at,
        'closed_at', v_task.closed_at,
        'story', tv_task_story(v_task.id),
        -- how much was said and shown, as numbers only: no words of the thread on the wall
        'counts', (
          select jsonb_build_object(
                   'photos', count(*) filter (where m.type = 'photo'),
                   'voices', count(*) filter (where m.type = 'voice'),
                   'texts', count(*) filter (where m.type = 'text'
                                              and not coalesce((m.meta->>'decline_reason')::boolean, false)
                                              and not coalesce((m.meta->>'rework_comment')::boolean, false)),
                   'questions', count(*) filter (where coalesce((m.meta->>'is_question')::boolean, false))
                 )
            from task_messages m where m.task_id = v_task.id
        )
      )
    );
  end if;

  if v_state.mode is distinct from 'employee' or v_state.employee_id is null then
    return jsonb_build_object('mode', 'ether');
  end if;

  -- ---- a person on the wall (D-96, D-120) ----------------------------------------------
  v_emp := v_state.employee_id;
  -- сутки компании, а не UTC (CLAUDE.md §6)
  v_day := date_trunc('day', now() at time zone 'Asia/Aqtobe') at time zone 'Asia/Aqtobe';
  select coalesce((c.settings->>'points_enabled')::boolean, false) into v_points
    from companies c where c.id = v_company;

  -- рейтинг человека: гостю — ничего (D-33)
  if not v_guest then
    if v_points then
      -- четыре недели очков, старая первой; окна по 7 суток от «сейчас», как у экрана «Рейтинг»
      select array[
               coalesce(sum(t.amount) filter (where t.created_at >= now() - interval '28 days'
                                                and t.created_at <  now() - interval '21 days'), 0),
               coalesce(sum(t.amount) filter (where t.created_at >= now() - interval '21 days'
                                                and t.created_at <  now() - interval '14 days'), 0),
               coalesce(sum(t.amount) filter (where t.created_at >= now() - interval '14 days'
                                                and t.created_at <  now() - interval '7 days'), 0),
               coalesce(sum(t.amount) filter (where t.created_at >= now() - interval '7 days'), 0)
             ]::int[]
        into v_weeks
        from point_transactions t
       where t.company_id = v_company and t.user_id = v_emp
         and t.created_at >= now() - interval '28 days';

      -- место — та же арифметика, что fn_rating, но без фильтра по смотрящему
      with people as (
        select p.id, p.full_name
          from profiles p
         where p.company_id = v_company and p.is_active
           and p.role in ('employee', 'manager', 'shopkeeper')
      ),
      cur as (
        select t.user_id, sum(t.amount)::int as pts
          from point_transactions t
         where t.company_id = v_company and t.created_at >= now() - interval '7 days'
         group by t.user_id
      ),
      ranked as (
        select pe.id, coalesce(cur.pts, 0) as pts,
               dense_rank() over (order by coalesce(cur.pts, 0) desc, pe.full_name) as rnk
          from people pe left join cur on cur.user_id = pe.id
      )
      select r.rnk::int into v_rank from ranked r where r.id = v_emp and r.pts > 0;
    end if;

    select count(*)::int,
           (count(*) filter (where k.deadline is null or coalesce(k.completed_at, k.closed_at) <= k.deadline))::int
      into v_done, v_on_time
      from tasks k
     where k.company_id = v_company and k.assignee_id = v_emp
       and k.status = 'done' and k.closed_at >= now() - interval '7 days'
       and not task_echo(k)                                -- the work passed down is its doer's (D-223)
       -- the same order redone by the same person is one piece of work: its last hand-in (D-230)
       and not (k.delegated_from is not null and exists (
             select 1 from tasks s
              where s.delegated_from = k.delegated_from and s.assignee_id = k.assignee_id
                and s.status = 'done' and s.id <> k.id
                and (s.closed_at > k.closed_at or (s.closed_at = k.closed_at and s.id > k.id))));

    v_rating := jsonb_build_object(
      'points', v_points,
      -- место на стене — только из первой пятёрки (D-45)
      'rank', case when v_points and v_rank <= 5 then v_rank end,
      'weeks', case when v_points then to_jsonb(v_weeks) end,
      'done_week', v_done,
      'on_time_week', v_on_time
    );
  end if;

  return jsonb_build_object(
    'mode', 'employee',
    'guest', v_guest,
    'expires_at', v_state.expires_at,
    'employee', (
      select jsonb_build_object(
               'id', p.id,
               -- гость видит имя без фамилии, та же маска, что у ленты экрана (D-33)
               'name', case when v_guest then split_part(p.full_name, ' ', 1) else p.full_name end,
               'position', p."position",
               -- лицо человека постороннему не показываем: гостю — только инициалы
               'avatar_url', case when v_guest then null else p.avatar_url end
             )
        from profiles p where p.id = v_emp
    ),
    -- числа по стадиям — по всем открытым делам, а не по показанным (limit ниже)
    'counts', (
      select jsonb_build_object(
               'new',    count(*) filter (where t.status = 'sent'),
               'work',   count(*) filter (where t.status in ('accepted', 'in_progress', 'rework')),
               'review', count(*) filter (where t.status = 'pending_review')
             )
        from tasks t
       where t.company_id = v_company and t.assignee_id = v_emp
         and t.status in ('sent', 'accepted', 'in_progress', 'rework', 'pending_review')
         and not task_echo(t)                              -- the order he passed on is his person's (D-223)
    ),
    -- хорошее тоже видно: что директор принял сегодня (D-45 — позитив можно)
    'done_today', (
      select jsonb_build_object(
               'count', count(*),
               'titles', coalesce(
                 (select jsonb_agg(d.title order by d.closed_at desc)
                    from (select case when v_guest then null else t2.title end as title, t2.closed_at
                            from tasks t2
                           where t2.company_id = v_company and t2.assignee_id = v_emp
                             and t2.status = 'done' and t2.closed_at >= v_day
                             and not task_echo(t2)
                             and not (t2.delegated_from is not null and exists (
                                   select 1 from tasks s
                                    where s.delegated_from = t2.delegated_from and s.assignee_id = t2.assignee_id
                                      and s.status = 'done' and s.id <> t2.id
                                      and (s.closed_at > t2.closed_at or (s.closed_at = t2.closed_at and s.id > t2.id))))
                           order by t2.closed_at desc limit 3) d),
                 '[]'::jsonb)
             )
        from tasks t
       where t.company_id = v_company and t.assignee_id = v_emp
         and t.status = 'done' and t.closed_at >= v_day
         and not task_echo(t)
         and not (t.delegated_from is not null and exists (
               select 1 from tasks s
                where s.delegated_from = t.delegated_from and s.assignee_id = t.assignee_id
                  and s.status = 'done' and s.id <> t.id
                  and (s.closed_at > t.closed_at or (s.closed_at = t.closed_at and s.id > t.id))))
    ),
    -- очки недели (контракт v2): для любого места, не только для топ-5
    'points_week', case when v_points and not v_guest then v_weeks[4] end,
    'rating', v_rating,
    'tasks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id,
               -- гостю названий не показываем вовсе: экран скажет «Поручение»
               'title', case when v_guest then null else t.title end,
               'status', t.status,
               'deadline', t.deadline,
               'source', t.source,
               'story', tv_task_story(t.id)
             ) order by t.deadline nulls last, t.created_at)
        from (
          select t2.id, t2.title, t2.status, t2.deadline, t2.created_at, t2.source
            from tasks t2
           where t2.company_id = v_company
             and t2.assignee_id = v_emp
             -- отказ, отложенная и закрытые на стену не выносятся (D-45)
             and t2.status in ('sent','accepted','in_progress','rework','pending_review')
             -- the order he passed on is on his person's card (D-223)
             and not task_echo(t2)
           order by t2.deadline nulls last, t2.created_at
           limit 12
        ) t
    ), '[]'::jsonb),
    -- сданное за неделю — когда открытых дел нет, стена показывает его хронологию
    'done_recent', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id,
               'title', case when v_guest then null else t.title end,
               'status', t.status,
               'deadline', t.deadline,
               'source', t.source,
               'story', tv_task_story(t.id)
             ) order by t.closed_at desc)
        from (
          select t2.id, t2.title, t2.status, t2.deadline, t2.source, t2.closed_at
            from tasks t2
           where t2.company_id = v_company
             and t2.assignee_id = v_emp
             and t2.status = 'done'
             and t2.closed_at >= now() - interval '7 days'
             and not task_echo(t2)
             and not (t2.delegated_from is not null and exists (
                   select 1 from tasks s
                    where s.delegated_from = t2.delegated_from and s.assignee_id = t2.assignee_id
                      and s.status = 'done' and s.id <> t2.id
                      and (s.closed_at > t2.closed_at or (s.closed_at = t2.closed_at and s.id > t2.id))))
           order by t2.closed_at desc
           limit 6
        ) t
    ), '[]'::jsonb)
  );
end;
$fn$;

create or replace function tv_rating(p_guest boolean default false, p_period text default 'week') returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_company uuid;
  v_state   tv_state;
  v_points  boolean;
  v_period  text := case when p_period = 'month' then 'month' else 'week' end;
  v_span    interval;
  v_from    timestamptz;
  v_prev    timestamptz;
  v_result  jsonb;
begin
  if coalesce(auth_role(), '') not in ('tv', 'director') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  v_company := auth_company_id();

  select * into v_state from tv_state where company_id = v_company;
  if coalesce(p_guest, false) or (found and tv_guest_on(v_state)) then
    return jsonb_build_object('hidden', true);
  end if;

  select coalesce((c.settings->>'points_enabled')::boolean, false) into v_points
    from companies c where c.id = v_company;
  if not coalesce(v_points, false) then
    return jsonb_build_object('hidden', false, 'enabled', false, 'period', v_period);
  end if;

  v_span := case when v_period = 'month' then interval '1 month' else interval '7 days' end;
  v_from := now() - v_span;
  v_prev := v_from - v_span;

  with people as (
    select p.id, p.full_name, p."position", p.avatar_url, p.streak_count
      from profiles p
     where p.company_id = v_company and p.is_active
       and p.role in ('employee', 'manager', 'shopkeeper')
  ),
  cur as (
    select t.user_id, sum(t.amount)::int as pts
      from point_transactions t
     where t.company_id = v_company and t.created_at >= v_from
     group by t.user_id
  ),
  prev as (
    select t.user_id, sum(t.amount)::int as pts
      from point_transactions t
     where t.company_id = v_company and t.created_at >= v_prev and t.created_at < v_from
     group by t.user_id
  ),
  done as (
    select k.assignee_id,
           count(*)::int as total,
           (count(*) filter (where k.deadline is null or coalesce(k.completed_at, k.closed_at) <= k.deadline))::int as on_time
      from tasks k
     where k.company_id = v_company and k.status = 'done' and k.closed_at >= v_from
       -- one piece of work, its doer's: task_echo of a done row, as an anti-join (D-223, D-230)
       and not exists (select 1 from tasks c
                        where c.delegated_from = k.id
                          and (c.status = 'done'
                               or (c.status = 'revoked' and c.closed_at = k.closed_at and task_crossed(c.id, k.id))))
       -- the same order redone by the same person: its last hand-in
       and not (k.delegated_from is not null and exists (
             select 1 from tasks s
              where s.delegated_from = k.delegated_from and s.assignee_id = k.assignee_id
                and s.status = 'done' and s.id <> k.id
                and (s.closed_at > k.closed_at or (s.closed_at = k.closed_at and s.id > k.id))))
     group by k.assignee_id
  ),
  ranked as (
    select pe.id, pe.full_name, pe."position", pe.avatar_url, pe.streak_count,
           coalesce(cur.pts, 0) as pts,
           coalesce(cur.pts, 0) - coalesce(prev.pts, 0) as delta,
           coalesce(done.total, 0) as done,
           coalesce(done.on_time, 0) as on_time,
           dense_rank() over (order by coalesce(cur.pts, 0) desc, pe.full_name)::int as rnk
      from people pe
      left join cur  on cur.user_id = pe.id
      left join prev on prev.user_id = pe.id
      left join done on done.assignee_id = pe.id
  ),
  awards as (
    -- what was given and why: only rewards, never a penalty or a shop hold (D-45); the director's
    -- own — an automatic bonus is a «сдал» line already, a quiet award and a refund stay private (D-133)
    select p.full_name as name, t.amount, t.reason, t.created_at as at
      from point_transactions t
      join profiles p on p.id = t.user_id
     where t.company_id = v_company and t.created_at >= v_from
       and t.amount > 0 and ((t.source = 'manual' and not t.quiet) or t.source = 'reaction')
     order by t.created_at desc
     limit 3
  )
  select jsonb_build_object(
    'hidden', false,
    'enabled', true,
    'period', v_period,
    -- the first five with points: no bottom of the list on the wall (D-45)
    'top', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', r.id, 'name', r.full_name, 'position', r."position", 'avatar_url', r.avatar_url,
               'points', r.pts, 'rank', r.rnk, 'delta', r.delta, 'done', r.done, 'on_time', r.on_time,
               'streak', r.streak_count
             ) order by r.rnk)
        from ranked r where r.rnk <= 5 and r.pts > 0
    ), '[]'::jsonb),
    -- who grew most against the span before: growth only
    'riser', (
      select jsonb_build_object('id', r.id, 'name', r.full_name, 'avatar_url', r.avatar_url, 'delta', r.delta, 'points', r.pts)
        from ranked r where r.delta > 0 and r.pts > 0
       order by r.delta desc, r.full_name
       limit 1
    ),
    'awards', coalesce((select jsonb_agg(jsonb_build_object('name', a.name, 'amount', a.amount, 'reason', a.reason, 'at', a.at) order by a.at desc) from awards a), '[]'::jsonb),
    'team', jsonb_build_object(
      'done', (select coalesce(sum(r.done), 0) from ranked r),
      'on_time', (select coalesce(sum(r.on_time), 0) from ranked r),
      'earned', (select coalesce(sum(t.amount), 0)
                   from point_transactions t
                  where t.company_id = v_company and t.created_at >= v_from
                    and t.amount > 0 and t.source in ('manual', 'reaction', 'auto_rule')
                    -- D-155 §1: a minus given back is no earning, like a refund by «Оспорить»;
                    -- D-183: nor one the director excused
                    and t.rule_code is distinct from 'refund'
                    and t.rule_code is distinct from 'daily_report_missed_refund'
                    and t.rule_code is distinct from 'daily_report_excused'),
      'people', (select count(*) from ranked r where r.pts > 0)
    )
  ) into v_result;

  return v_result;
end;
$fn$;

create or replace function tv_summary(p_guest boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_company   uuid := auth_company_id();
  v_now       timestamptz := now();
  v_guest     boolean := coalesce(p_guest, false);
  -- сутки компании, а не UTC: в БД всё в UTC, показываем в Asia/Aqtobe (CLAUDE.md §6)
  v_day       timestamptz := date_trunc('day', v_now at time zone 'Asia/Aqtobe') at time zone 'Asia/Aqtobe';
  v_week      timestamptz := v_day - interval '6 days';
  v_clock     text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
  v_settings  jsonb;
  v_points    boolean;
  v_directors uuid[];
  v_done      int;
  v_people    int;
  v_pace      jsonb;
  v_week_res  jsonb;
begin
  if auth.uid() is not null and coalesce(auth_role(), '') not in ('tv', 'director') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if v_company is null then
    return '{}'::jsonb;
  end if;

  select c.settings into v_settings from companies c where c.id = v_company;
  v_points := coalesce((v_settings->>'points_enabled')::boolean, false);

  -- the office's owner: the wall calls «через 15 минут» only for the director's own meetings
  select coalesce(array_agg(p.id), '{}') into v_directors
    from profiles p
   where p.company_id = v_company and p.role = 'director' and p.is_active;

  -- what the director accepted today, and from how many people: a piece of work passed down counts
  -- once, by its doer (D-223); a redo of the same order by the same person once, by its last hand-in
  -- (D-230). The same two rules, written inline, in every count of accepted work below
  select count(*), count(distinct t.assignee_id) into v_done, v_people
    from tasks t
   where t.company_id = v_company and t.status = 'done' and t.closed_at >= v_day
     and not exists (select 1 from tasks c
                      where c.delegated_from = t.id
                        and (c.status = 'done'
                             or (c.status = 'revoked' and c.closed_at = t.closed_at and task_crossed(c.id, t.id))))
     and not (t.delegated_from is not null and exists (
           select 1 from tasks s
            where s.delegated_from = t.delegated_from and s.assignee_id = t.assignee_id
              and s.status = 'done' and s.id <> t.id
              and (s.closed_at > t.closed_at or (s.closed_at = t.closed_at and s.id > t.id))));

  -- the pace of the day: today against the same weekday of the last four weeks — by this hour and
  -- the whole day, days without a single accepted task left out (a holiday is no «usual day») — and
  -- the best day of eight weeks. Today itself is not in the record: the wall compares against it.
  with done as (
    select t.closed_at
      from tasks t
     where t.company_id = v_company and t.status = 'done'
       and t.closed_at >= v_day - interval '56 days' and t.closed_at < v_day
       and not exists (select 1 from tasks c
                        where c.delegated_from = t.id
                          and (c.status = 'done'
                               or (c.status = 'revoked' and c.closed_at = t.closed_at and task_crossed(c.id, t.id))))
       and not (t.delegated_from is not null and exists (
             select 1 from tasks s
              where s.delegated_from = t.delegated_from and s.assignee_id = t.assignee_id
                and s.status = 'done' and s.id <> t.id
                and (s.closed_at > t.closed_at or (s.closed_at = t.closed_at and s.id > t.id))))
  ),
  days as (
    select g.n, v_day - make_interval(days => g.n) as d0
      from generate_series(1, 56) g(n)
  ),
  per_day as (
    select d.n,
           count(x.closed_at) as total,
           count(x.closed_at) filter (where x.closed_at < d.d0 + (v_now - v_day)) as by_now
      from days d
      left join done x on x.closed_at >= d.d0 and x.closed_at < d.d0 + interval '1 day'
     group by d.n
  )
  select jsonb_build_object(
           'done', v_done,
           'usual_now', coalesce(round(avg(p.by_now) filter (where p.n % 7 = 0 and p.n <= 28 and p.total > 0), 1), 0),
           'usual_day', coalesce(round(avg(p.total) filter (where p.n % 7 = 0 and p.n <= 28 and p.total > 0), 1), 0),
           'best_day', coalesce(max(p.total), 0)
         )
    into v_pace
    from per_day p;

  -- the week's result: the last seven days of the company, today included (the same days as `week`)
  with week_days as (
    select (g.day at time zone 'Asia/Aqtobe')::date as day,
           (select count(*) from tasks t
             where t.company_id = v_company and t.status = 'done'
               and t.closed_at >= g.day and t.closed_at < g.day + interval '1 day'
               and not exists (select 1 from tasks c
                                where c.delegated_from = t.id
                                  and (c.status = 'done'
                                       or (c.status = 'revoked' and c.closed_at = t.closed_at and task_crossed(c.id, t.id))))
               and not (t.delegated_from is not null and exists (
                     select 1 from tasks s
                      where s.delegated_from = t.delegated_from and s.assignee_id = t.assignee_id
                        and s.status = 'done' and s.id <> t.id
                        and (s.closed_at > t.closed_at or (s.closed_at = t.closed_at and s.id > t.id))))) as done
      from generate_series(v_week, v_day, interval '1 day') g(day)
  )
  select jsonb_build_object(
           'done', (select coalesce(sum(w.done), 0) from week_days w),
           -- earned, as the rating's «заработано»: rewards and rules, no minus, no refund (D-155)
           'points', case when v_guest or not v_points then null else (
             select coalesce(sum(t.amount), 0)
               from point_transactions t
              where t.company_id = v_company and t.created_at >= v_week
                and t.amount > 0 and t.source in ('manual', 'reaction', 'auto_rule')
                and t.rule_code is distinct from 'refund'
                and t.rule_code is distinct from 'daily_report_missed_refund'
                and t.rule_code is distinct from 'daily_report_excused'
           ) end,
           'best_day', (
             select jsonb_build_object('day', w.day, 'done', w.done)
               from week_days w
              where w.done > 0
              order by w.done desc, w.day desc
              limit 1
           ),
           -- the first of the rating with points, else the one who handed in most; a guest — first name only
           'leader', (
             select case when v_guest then split_part(x.name, ' ', 1) else x.name end
               from (
                 select coalesce(
                   case when v_points then (
                     select r.display_name
                       from fn_rating(v_week, v_now + interval '1 minute') r
                      where r.points > 0
                      order by r.rank, r.display_name
                      limit 1
                   ) end,
                   (select p.full_name
                      from tasks t
                      join profiles p on p.id = t.assignee_id
                     where t.company_id = v_company and t.status = 'done' and t.closed_at >= v_week
                       and not exists (select 1 from tasks c
                                        where c.delegated_from = t.id
                                          and (c.status = 'done'
                                               or (c.status = 'revoked' and c.closed_at = t.closed_at and task_crossed(c.id, t.id))))
                       and not (t.delegated_from is not null and exists (
                             select 1 from tasks s
                              where s.delegated_from = t.delegated_from and s.assignee_id = t.assignee_id
                                and s.status = 'done' and s.id <> t.id
                                and (s.closed_at > t.closed_at or (s.closed_at = t.closed_at and s.id > t.id))))
                       and p.is_active and team_role(p.role)
                     group by p.id, p.full_name
                     order by count(*) desc, p.full_name
                     limit 1)
                 ) as name
               ) x
              where x.name is not null
           )
         )
    into v_week_res;

  return jsonb_build_object(
    'guest', v_guest,
    'points_enabled', v_points,
    'now', v_now,

    -- the program of the wall's day (D-182): night = after the delivery window till its start,
    -- evening = from the hour Лента asks for the daily report; a broken value reads as the default
    'program', jsonb_build_object(
      'night_from', case when v_settings->'delivery_window'->>'to' ~ v_clock
                         then v_settings->'delivery_window'->>'to' else '21:00' end,
      'night_to', case when v_settings->'delivery_window'->>'from' ~ v_clock
                       then v_settings->'delivery_window'->>'from' else '08:00' end,
      'evening_from', case when v_settings->'daily_report'->>'ask_from' ~ v_clock
                           then v_settings->'daily_report'->>'ask_from' else '17:00' end
    ),

    -- фон экрана: пульс дня — сколько событий пришлось на каждый час суток компании
    'pulse', coalesce((
      select jsonb_agg(coalesce(c.events, 0) order by c.hour)
        from (
          select h.hour,
                 (select count(*) from tv_events e
                   where e.company_id = v_company
                     and e.created_at >= v_day + make_interval(hours => h.hour)
                     and e.created_at <  v_day + make_interval(hours => h.hour + 1)) as events
            from generate_series(0, 23) h(hour)
        ) c
    ), '[]'::jsonb),

    -- ближайшие встречи: бегущая строка и сцена «часы». Гостю — ни названия, ни места (D-33).
    -- `director` — директор созвал встречу или идёт на неё (не отказался)
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id,
               'title', case when v_guest then null else e.title end,
               'starts_at', e.starts_at,
               'location', case when v_guest then null else e.location end,
               'people', (select count(*) from event_participants ep
                           where ep.event_id = e.id and ep.status <> 'declined'),
               'director', e.author_id = any (v_directors)
                           or exists (select 1 from event_participants ep
                                       where ep.event_id = e.id and ep.status <> 'declined'
                                         and ep.user_id = any (v_directors))
             ) order by e.starts_at)
        from (
          select * from events e
           where e.company_id = v_company and e.cancelled_at is null
             and e.starts_at >= v_now - interval '30 minutes'
             and e.starts_at < v_day + interval '2 days'
           order by e.starts_at limit 6
        ) e
    ), '[]'::jsonb),

    -- вердикт: только числа, ни одного имени — негатив на ТВ безличен (D-45); гостю — нули (D-33)
    'counts', case when v_guest
      then jsonb_build_object('overdue', 0, 'declined', 0, 'review', 0, 'questions', 0)
      else (
        select jsonb_build_object(
          -- the order passed on is late once, in its subtask's hands (D-223)
          'overdue',  count(*) filter (where t.deadline < v_now and t.status in ('sent','accepted','in_progress','rework')
                                         and not exists (select 1 from tasks c where c.delegated_from = t.id
                                                           and c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review'))),
          'declined', count(*) filter (where t.status = 'declined'),
          'review',   count(*) filter (where t.status = 'pending_review'),
          'questions', (
            select count(distinct m.task_id)
              from task_messages m
              join tasks q on q.id = m.task_id
             where m.company_id = v_company
               and (m.meta->>'is_question')::boolean is true
               and m.meta->>'answered_at' is null
               and q.status not in ('done','revoked','declined')
          )
        )
        from tasks t where t.company_id = v_company
      ) end,

    -- три числа дня
    'today', (
      select jsonb_build_object(
        -- an order given today; its passing on to a person is the same order, no new one (D-223)
        'sent',    count(*) filter (where t.created_at >= v_day and t.status <> 'scheduled' and t.delegated_from is null),
        'done',    count(*) filter (where t.status = 'done' and t.closed_at >= v_day
                                      and not exists (select 1 from tasks c
                                                       where c.delegated_from = t.id
                                                         and (c.status = 'done'
                                                              or (c.status = 'revoked' and c.closed_at = t.closed_at and task_crossed(c.id, t.id))))
                                      and not (t.delegated_from is not null and exists (
                                            select 1 from tasks s
                                             where s.delegated_from = t.delegated_from and s.assignee_id = t.assignee_id
                                               and s.status = 'done' and s.id <> t.id
                                               and (s.closed_at > t.closed_at or (s.closed_at = t.closed_at and s.id > t.id))))),
        -- «в работе» is the wall's stage of a taken task (lib/tv/words.ts): an order not yet accepted is «Поручено»;
        -- the order passed on is in work once, in its subtask (D-223)
        'in_work', count(*) filter (where t.status in ('accepted','in_progress','rework')
                                      and not exists (select 1 from tasks c where c.delegated_from = t.id
                                                        and c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review')))
      )
      from tasks t where t.company_id = v_company
    ),

    -- карусель 1: топ-5 недели, через тот же fn_rating, что и экран «Рейтинг»
    'rating', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name',   case when v_guest then split_part(r.display_name, ' ', 1) else r.display_name end,
               -- гостю очки не показываем: остаётся порядок мест
               'points', case when v_guest then null else r.points end,
               'rank',   r.rank
             ) order by r.rank)
        from fn_rating(v_now - interval '7 days', v_now + interval '1 minute') r
       -- good news only (D-45): a zero or a minus never goes up by name, for a guest neither
       where r.rank <= 5 and r.points > 0
    ), '[]'::jsonb),

    -- carousel 2: the people's load — how much is in hand, how much was accepted today and over the week,
    -- the position (none for a guest); not a word about debts (D-45): `overdue` is zero for old builds that read it
    'load', coalesce((
      select jsonb_agg(jsonb_build_object('name', l.name, 'active', l.active, 'overdue', 0, 'done_today', l.done_today,
                                          'done_week', l.done_week, 'position', l.position)
                       order by l.sort_name)
        from (
          -- сортировочное имя остаётся внутри подзапроса: в выдачу гостю фамилия не попадает
          select case when v_guest then split_part(p.full_name, ' ', 1) else p.full_name end as name,
                 p.full_name as sort_name,
                 case when v_guest then null else nullif(btrim(p.position), '') end as position,
                 count(t.id) filter (where t.status in ('accepted','in_progress','rework')) as active,
                 count(t.id) filter (where t.status = 'done' and t.closed_at >= v_day) as done_today,
                 -- the week of `week` and `week_result`: the last seven days of the company, today included
                 count(t.id) filter (where t.status = 'done' and t.closed_at >= v_week) as done_week
            from profiles p
            -- a manager's order passed on is in his person's hands and done by them: task_echo of the
            -- rows counted below — in hand, accepted this week — as an anti-join (D-223); a redo of the
            -- same order by the same person is one piece of work, its last hand-in (D-230)
            left join (
              select t0.id, t0.assignee_id, t0.status, t0.closed_at
                from tasks t0
               where t0.company_id = v_company
                 and (t0.status in ('accepted', 'in_progress', 'rework')
                      or (t0.status = 'done' and t0.closed_at >= v_week))
                 and not exists (
                       select 1 from tasks c
                        where c.delegated_from = t0.id
                          and case when t0.status = 'done'
                                   then c.status = 'done'
                                        or (c.status = 'revoked' and c.closed_at = t0.closed_at and task_crossed(c.id, t0.id))
                                   else c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review') end)
                 and not (t0.status = 'done' and t0.delegated_from is not null and exists (
                       select 1 from tasks s
                        where s.delegated_from = t0.delegated_from and s.assignee_id = t0.assignee_id
                          and s.status = 'done' and s.id <> t0.id
                          and (s.closed_at > t0.closed_at or (s.closed_at = t0.closed_at and s.id > t0.id))))
            ) t on t.assignee_id = p.id
           where p.company_id = v_company and p.is_active
             and team_role(p.role)
           group by p.id, p.full_name
        ) l
    ), '[]'::jsonb),

    -- карусель 3: неделя — сколько задач закрыто по дням (график рисуется руками, без Recharts)
    'week', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'done', d.done) order by d.day)
        from (
          select (g.day at time zone 'Asia/Aqtobe')::date as day,
                 (select count(*) from tasks t
                   where t.company_id = v_company and t.status = 'done'
                     and t.closed_at >= g.day and t.closed_at < g.day + interval '1 day'
                     and not exists (select 1 from tasks c
                                      where c.delegated_from = t.id
                                        and (c.status = 'done'
                                             or (c.status = 'revoked' and c.closed_at = t.closed_at and task_crossed(c.id, t.id))))
                     and not (t.delegated_from is not null and exists (
                           select 1 from tasks s
                            where s.delegated_from = t.delegated_from and s.assignee_id = t.assignee_id
                              and s.status = 'done' and s.id <> t.id
                              and (s.closed_at > t.closed_at or (s.closed_at = t.closed_at and s.id > t.id))))) as done
            from generate_series(v_week, v_day, interval '1 day') g(day)
        ) d
    ), '[]'::jsonb),

    -- карусель 4: выдачи наград за две недели
    'merch', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name',  case when v_guest then split_part(p.full_name, ' ', 1) else p.full_name end,
               'title', i.title,
               'at',    o.delivered_at
             ) order by o.delivered_at desc)
        from orders o
        join profiles p on p.id = o.user_id
        join shop_items i on i.id = o.item_id
       where o.company_id = v_company and o.status = 'delivered'
         and o.delivered_at >= v_now - interval '14 days'
    ), '[]'::jsonb),

    -- «Объявление» (D-182): последнее сегодняшнее и сколько людей его прочли. Гостю — нет: текст
    -- объявления — внутреннее слово компании (D-33)
    'announcement', case when v_guest then null else (
      select jsonb_build_object(
               'id', a.id,
               'text', case when char_length(btrim(a.transcript)) > 400
                            then left(btrim(a.transcript), 399) || '…'
                            else btrim(a.transcript) end,
               'at', a.created_at,
               'acks', (select count(*) from announcement_acks k
                         where k.announcement_id = a.id and k.user_id <> a.author_id)
             )
        from announcements a
       where a.company_id = v_company and a.created_at >= v_day and btrim(a.transcript) <> ''
       order by a.created_at desc
       limit 1
    ) end,

    -- «Итог дня» (D-182): принято, заработано (гостю и без очков — нет), сколько людей сдали,
    -- до трёх наград — только поощрения директора и реакции, как в заставке «Рейтинг» (D-133)
    'day', jsonb_build_object(
      'done', v_done,
      'points', case when v_guest or not v_points then null else (
        select coalesce(sum(t.amount), 0)
          from point_transactions t
         where t.company_id = v_company and t.created_at >= v_day
           and t.amount > 0 and t.source in ('manual', 'reaction', 'auto_rule')
           and t.rule_code is distinct from 'refund'
           and t.rule_code is distinct from 'daily_report_missed_refund'
           and t.rule_code is distinct from 'daily_report_excused'
      ) end,
      'people', v_people,
      'awards', case when v_guest or not v_points then '[]'::jsonb else coalesce((
        select jsonb_agg(jsonb_build_object('name', a.name, 'amount', a.amount, 'reason', a.reason, 'at', a.at)
                         order by a.at desc)
          from (
            select p.full_name as name, t.amount, t.reason, t.created_at as at
              from point_transactions t
              join profiles p on p.id = t.user_id
             where t.company_id = v_company and t.created_at >= v_day
               and t.amount > 0 and ((t.source = 'manual' and not t.quiet) or t.source = 'reaction')
             order by t.created_at desc
             limit 3
          ) a
      ), '[]'::jsonb) end
    ),

    'week_result', v_week_res,
    'pace', v_pace
  );
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 4. The push window for all but the director
-- ---------------------------------------------------------------------------
create or replace function public.notification_deliveries_deliver_after()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role    text;
  v_prefs   jsonb;
  v_mode    text := 'now';
  v_vip     boolean := false;
  v_until   timestamptz;
  v_now     timestamptz := now();
  -- computed first, applied at the end: a broken rule leaves the row as it was
  r_mode    text := 'now';
  r_held    text;
  r_after   timestamptz;
  r_silent  boolean := false;
  r_private boolean := false;
  r_muted   boolean := false;
begin
  new.category := delivery_category(new.event_kind, new.meta);

  -- tasks/029: ops.take set this for the transaction, a service edit pushes nobody
  if current_setting('pulse.ops_quiet', true) = '1' then
    new.status := 'failed';
    new.attempts := 3;
    new.last_error := 'muted';
    return new;
  end if;

  select p.role::text into v_role from profiles p where p.id = new.user_id;

  if v_role is distinct from 'director' then
    -- the fixed policy (D-114): what reaches an employee, a secretary, a shopkeeper or a head and can
    -- wait, waits for the company window; a task whose moment the producer already decided
    -- (batch / «отправить сейчас» / scheduled reassign), a reminder, a request to the
    -- secretary do not. A head hears his people's hand-ins, refusals and words in working hours like
    -- any word to the team: he has no quiet hours of his own (principle 8, D-222)
    if new.event_kind in ('reply', 'rework', 'done', 'revoked', 'deadline_extended', 'announcement',
                          'shop_order', 'shop_approved', 'shop_ready', 'shop_cancelled',
                          'event_invite', 'event_moved', 'event_cancelled',
                          'reaction', 'points_answer',
                          'pending_review', 'declined', 'message') then
      new.deliver_after := greatest(new.deliver_after, coalesce(next_delivery_slot(new.company_id, v_now), v_now));
    end if;
    return new;
  end if;

  -- the director: the alarm and the product's own pushes are never tuned away
  if new.category in ('alarm', 'system') then
    return new;
  end if;

  begin
    v_prefs := notify_prefs_of(new.user_id);
    if new.category not in ('reminders', 'tasks') then
      v_mode := coalesce(v_prefs -> 'modes' ->> new.category, 'now');
      if v_mode not in ('now', 'quiet', 'digest', 'off') then
        v_mode := 'now';
      end if;
    end if;

    if v_mode = 'off' then
      r_muted := true;
    else
      if new.task_id is not null then
        select exists (
          select 1 from tasks t
           where t.id = new.task_id and t.assignee_id is not null
             and (v_prefs -> 'vip') ? t.assignee_id::text
        ) into v_vip;
      end if;
      -- an important person's news is never quiet and never waits for the digest
      if v_vip and v_mode in ('quiet', 'digest') then
        v_mode := 'now';
      end if;
      r_silent := v_mode = 'quiet';
      r_private := v_prefs ->> 'lock_text' = 'short';

      v_until := director_quiet_until(v_prefs, v_now);
      if v_until is not null and not (
           (new.category = 'reminders' and coalesce(v_prefs -> 'pass' ->> 'reminders', 'true') = 'true')
        or (new.event_kind = 'visit_arrived' and coalesce(v_prefs -> 'pass' ->> 'visitors', 'true') = 'true')
        or (v_vip and v_prefs -> 'pass' ->> 'vip' = 'true')
      ) then
        r_mode := 'digest';
        r_held := 'quiet';
        r_after := v_until;
      elsif v_prefs ->> 'meetings' = 'true'
            and not (new.category = 'reminders' or new.event_kind in ('event_reminder', 'visit_arrived') or v_vip)
            and director_meeting_until(new.user_id, v_now) is not null then
        r_mode := 'digest';
        r_held := 'meeting';
        r_after := director_meeting_until(new.user_id, v_now);
      elsif v_mode = 'digest' then
        r_mode := 'digest';
        r_held := 'schedule';
        r_after := director_digest_slot(v_prefs, v_now);
      end if;
    end if;
  exception when others then
    -- never let a rule break the producer's transaction: the row goes as before
    r_mode := 'now'; r_held := null; r_after := null; r_silent := false; r_private := false; r_muted := false;
  end;

  if r_muted then
    new.status := 'failed';
    new.attempts := 3;
    new.last_error := 'muted';
    return new;
  end if;
  new.mode := r_mode;
  new.held := r_held;
  new.silent := r_silent;
  new.private := r_private;
  if r_after is not null then
    new.deliver_after := greatest(new.deliver_after, r_after);
  end if;
  return new;
end
$function$;

-- ---------------------------------------------------------------------------
-- 5. Receipts for whoever runs the task
-- ---------------------------------------------------------------------------
-- one's own rows, a director's company, and — for a head — the rows of a task he runs: a task of the
-- departments he leads that is not his own work (can_run_task's rule for a manager; the function is
-- closed to a signed-in person, so the policy writes it out). A head of another department, the
-- person of the task and another company read nothing more than before
alter policy notification_deliveries_select on public.notification_deliveries
  using (company_id = (select auth_company_id())
         and (user_id = (select auth.uid())
              or (select auth_role()) = 'director'
              or ((select auth_role()) = 'manager'
                  and task_id is not null
                  and exists (select 1 from tasks t
                               where t.id = notification_deliveries.task_id
                                 and t.company_id = (select auth_company_id())
                                 and t.department_id in (select my_departments())
                                 and t.assignee_id is distinct from (select auth.uid())))));

-- ---------------------------------------------------------------------------
-- 6. The cards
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

-- One brought back to the team (D-160 «Вернуть в команду») who heads no department comes back an
-- employee (D-229): switching him off took him off his department and kept the role his history
-- shows; leading nothing now, «Руководитель» would give him a «Передать» nobody can take and keys to
-- no department. Whoever brings him back — a person or the service. After profiles_guard (BEFORE
-- triggers fire by name): the guard judges the change asked for, this one finishes it
create function profiles_back_to_team() returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  if not exists (select 1 from departments d where d.head_id = new.id and d.company_id = new.company_id) then
    new.role := 'employee';
  end if;
  return new;
end;
$fn$;

revoke execute on function profiles_back_to_team() from public, anon, authenticated;

create trigger trg_profiles_returned
  before update of is_active on profiles
  for each row
  when (old.is_active = false and new.is_active = true and new.role = 'manager')
  execute function profiles_back_to_team();

-- The console of /ops gives «Руководитель» the way the company's people do (D-229): only the
-- structure makes a head. The console runs as the service role, which profiles_guard does not judge,
-- so its two person functions say it themselves, in the same code (`role_by_structure`): a new person
-- heads nothing yet; another role turned into «Руководитель» only for one who heads a department.
-- A head's other fields are corrected as before, his role kept. ops_add_person — body of
-- 20261104130000_ops_console.sql:755, ops_update_person — of the same file :827; their grants (the
-- service role only) are kept by create or replace
create or replace function public.ops_add_person(p_ticket uuid, p_company uuid, p_user uuid, p_full_name text, p_role text,
                                                 p_position text, p_aliases text[]) returns void
language plpgsql security definer set search_path = public
as $fn$
declare
  v_ticket ops.tickets;
  v_name   text := nullif(btrim(coalesce(p_full_name, '')), '');
begin
  v_ticket := ops.take(p_ticket, 'add_person', p_company);

  if p_role = 'director' then
    raise exception 'use_change_director' using errcode = 'P0001';
  end if;
  if p_role is null or p_role not in ('manager', 'employee', 'shopkeeper', 'secretary') then
    raise exception 'bad_role' using errcode = 'P0001';
  end if;
  -- a new person heads no department yet: «Руководитель» comes from the structure (D-229)
  if p_role = 'manager' then
    raise exception 'role_by_structure' using errcode = 'P0001';
  end if;
  if v_name is null or char_length(v_name) > 120 then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if not exists (select 1 from companies c where c.id = p_company) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  insert into profiles (id, company_id, full_name, role, position, aliases)
  values (p_user, p_company, v_name, p_role::user_role, nullif(btrim(coalesce(p_position, '')), ''),
          coalesce(p_aliases, '{}'));

  perform ops.log(v_ticket, jsonb_build_object('user_id', p_user));
end;
$fn$;

create or replace function public.ops_update_person(p_ticket uuid, p_company uuid, p_user uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = public
as $fn$
declare
  v_ticket ops.tickets;
  v_person profiles%rowtype;
  v_patch  jsonb := coalesce(p_patch, '{}'::jsonb);
  v_name   text := nullif(btrim(coalesce(v_patch ->> 'full_name', '')), '');
  v_role   text := v_patch ->> 'role';
begin
  v_ticket := ops.take(p_ticket, 'update_person', p_company);

  if jsonb_typeof(v_patch) <> 'object'
     or exists (select 1 from jsonb_object_keys(v_patch) k
                 where k not in ('full_name', 'position', 'role', 'is_active')) then
    raise exception 'bad_patch' using errcode = 'P0001';
  end if;

  select * into v_person from profiles p where p.id = p_user and p.company_id = p_company for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  -- a director's name may be mistyped; who the director is changes through ops_change_director only
  if v_role = 'director'
     or (v_person.role = 'director' and (v_patch ? 'role' or v_patch ? 'is_active')) then
    raise exception 'use_change_director' using errcode = 'P0001';
  end if;
  if v_patch ? 'role' and (v_role is null or v_person.role = 'tv'
                           or v_role not in ('manager', 'employee', 'shopkeeper', 'secretary')) then
    raise exception 'bad_role' using errcode = 'P0001';
  end if;
  -- another role turned into «Руководитель» only for one who heads a department (D-229): the
  -- structure names him, the role follows; a head kept a head is no change
  if v_patch ? 'role' and v_role = 'manager' and v_person.role is distinct from 'manager'
     and not exists (select 1 from departments d where d.head_id = p_user and d.company_id = p_company) then
    raise exception 'role_by_structure' using errcode = 'P0001';
  end if;
  if v_patch ? 'full_name' and (v_name is null or char_length(v_name) > 120) then
    raise exception 'invalid_name' using errcode = 'P0001';
  end if;
  if v_patch ? 'is_active' and jsonb_typeof(v_patch -> 'is_active') <> 'boolean' then
    raise exception 'bad_patch' using errcode = 'P0001';
  end if;

  update profiles p
     set full_name = case when v_patch ? 'full_name' then v_name else p.full_name end,
         position  = case when v_patch ? 'position' then nullif(btrim(coalesce(v_patch ->> 'position', '')), '')
                          else p.position end,
         role      = case when v_patch ? 'role' then v_role::user_role else p.role end,
         is_active = case when v_patch ? 'is_active' then (v_patch ->> 'is_active')::boolean else p.is_active end
   where p.id = p_user;

  perform ops.log(v_ticket, jsonb_build_object(
    'user_id', p_user,
    'fields', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(v_patch) k)));
end;
$fn$;
