-- The wall and the work passed down (D-223, D-224). «Передать…» leaves the director's task on the
-- manager and gives the work to his person as a subtask: one piece of work lives in two rows of
-- `tasks`, and both walk «принял → сдал → принято». The wall shows and counts the work by the one
-- who does it — the subtask, as any task of its person; the parent's steps that only repeat it are
-- an «echo» and are neither events nor numbers. What the manager does himself — a task he took
-- without passing it on, or did himself after recalling the subtask — is his work as before.
--
-- The rule — task_echo(tasks), read off the subtasks themselves (the index tasks_delegated_from_idx
-- on (delegated_from, status) answers it in one probe):
--   - a task in hand (sent, accepted, in_progress, rework) is an echo while a subtask of it is open:
--     held, sent, accepted, in progress, back for rework or handed in. A subtask the person refused
--     (declined) waits for its manager's decision, the work is back in his hands: no echo;
--   - a task handed in or accepted (pending_review, done) is an echo once a subtask of it was
--     accepted (done): the work handed up is the person's. A recalled subtask is no work below.
--   Either way the subtask stays a plain task of its person; a chain (a subtask passed on again by a
--   head of a department below) holds at every level, the last one counts.
-- Why not «has any subtask»: a subtask the manager recalled must leave the work his own, and the
-- director's return of a task handed up (rework) puts it back into the manager's hands — in hand it
-- is his again until he passes it on anew; handed in again, the work below still answers for it,
-- so one order is never counted twice. Why not a stamp column: the state changes with the subtask, a
-- column would need a trigger on every path to stay right; the probe is always right.
-- One row (the feed's trigger, the order on the wall, one person's card) asks task_echo. A count over
-- the company writes the half of it that its rows need inline — `not exists (… c.status = 'done')`
-- for accepted work, the open statuses for work in hand: an anti-join, not a call per row (20 000
-- done rows: 9 ms inline, 270 ms through the function). 072_department_wall holds both to one answer.
--
-- «Передать…» moves the parent to `accepted` before the subtask is written (delegate_task): when the
-- parent's «В работе» is projected there is no subtask yet. The subtask's own insert takes the
-- parent's `task_accepted` line written in the same transaction back off the feed. A line of an
-- earlier transaction (the manager pressed «Принял», later passed it on) stays: it happened then.
--
-- Department tasks (D-222) are tasks of the company like the director's: no wall function picks a
-- task by its author or the author's role — every event and number goes by status, time and the
-- person (assignee_id), so a department's task is an ordinary line and an ordinary number, never
-- twice. No negative goes up on the wall here either (D-45, D-70, D-185).
--
--   1. task_echo(tasks)  — the rule; internal (definer functions of the wall call it)
--   2. tv_events_task    — body of 20260917190000_tv_events.sql:84: an echo is no event; a subtask's
--                          birth takes back its parent's «В работе» of the same transaction
--   3. tv_focus          — body of 20261124180000_tenant_guards_tail.sql:463: one order on the wall
--                          shows the work where it is done — down the chain to the subtask in
--                          work or accepted; a person on the wall: no echo in his counts, lists
--                          and figures of the week
--   4. tv_rating         — body of 20261124180000_tenant_guards_tail.sql:771: «сдано» and «в срок»
--                          of the five and of the team count no echo. Points stay as they are:
--                          who is paid for work passed down waits for the owner
--   5. tv_summary        — body of 20261124180000_tenant_guards_tail.sql:895: «принято сегодня»,
--                          the pace, the week and its result, the leader by handed-in work, «в
--                          работе», the overdue figure and the people's load count no echo;
--                          «поручено сегодня» counts orders, not their passing on (a subtask is no
--                          new order). fn_rating (points) is not touched
-- New functions start closed (20261124120000): task_echo has no grant of its own.

-- ---------------------------------------------------------------------------
-- 1. The rule
-- ---------------------------------------------------------------------------
create function task_echo(p_task tasks) returns boolean
language sql stable security definer set search_path = public
as $fn$
  select case
           when p_task.status in ('sent', 'accepted', 'in_progress', 'rework') then
             exists (select 1 from tasks c
                      where c.delegated_from = p_task.id
                        and c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review'))
           when p_task.status in ('pending_review', 'done') then
             exists (select 1 from tasks c
                      where c.delegated_from = p_task.id and c.status = 'done')
           else false
         end
$fn$;

comment on function task_echo(tasks) is
  'D-223: the task''s step only repeats the work of its subtask — in hand while a subtask is open, handed in or accepted once a subtask was accepted; the wall neither shows nor counts it';

revoke execute on function task_echo(tasks) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. The wall's feed: no echo; the passing on is no «В работе» of the manager
-- ---------------------------------------------------------------------------
create or replace function tv_events_task() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_kind text;
begin
  if tg_op = 'INSERT' then
    -- a subtask is born (D-223): «Передать…» moved its parent to «accepted» a moment ago, in this
    -- transaction — that was the passing on, not the manager's work. tv_events.created_at is the
    -- transaction's now(): a line of an earlier «Принял» is older and stays
    if new.delegated_from is not null then
      delete from tv_events e
       where e.task_id = new.delegated_from and e.kind = 'task_accepted'
         and e.company_id = new.company_id and e.created_at >= now();
    end if;
    -- отложенная задача живёт для адресата, а не для экрана: ждём перехода в sent
    if new.status = 'sent' then v_kind := 'task_sent'; end if;
  elsif new.status is distinct from old.status then
    v_kind := case new.status
                when 'sent'           then 'task_sent'
                when 'accepted'       then 'task_accepted'
                when 'pending_review' then 'task_review'
                when 'done'           then 'task_done'
                else null                       -- declined / rework / revoked: D-45
              end;
  end if;

  if v_kind is null then return null; end if;
  -- the work passed down goes up by who does it: the parent's step is its echo (D-223). On the way
  -- up the subtask is already accepted, a statement before its parent moves (transition_task)
  if tg_op = 'UPDATE' and task_echo(new) then return null; end if;
  perform tv_emit(new.company_id, v_kind, new.assignee_id, new.id, new.title, null);
  return null;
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
       and not task_echo(k);                               -- the work passed down is its doer's (D-223)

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
                           order by t2.closed_at desc limit 3) d),
                 '[]'::jsonb)
             )
        from tasks t
       where t.company_id = v_company and t.assignee_id = v_emp
         and t.status = 'done' and t.closed_at >= v_day
         and not task_echo(t)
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
       -- one piece of work, its doer's: task_echo of a done row, as an anti-join (D-223)
       and not exists (select 1 from tasks c where c.delegated_from = k.id and c.status = 'done')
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
  -- once, by its doer (D-223)
  select count(*), count(distinct t.assignee_id) into v_done, v_people
    from tasks t
   where t.company_id = v_company and t.status = 'done' and t.closed_at >= v_day
     and not exists (select 1 from tasks c where c.delegated_from = t.id and c.status = 'done');

  -- the pace of the day: today against the same weekday of the last four weeks — by this hour and
  -- the whole day, days without a single accepted task left out (a holiday is no «usual day») — and
  -- the best day of eight weeks. Today itself is not in the record: the wall compares against it.
  with done as (
    select t.closed_at
      from tasks t
     where t.company_id = v_company and t.status = 'done'
       and t.closed_at >= v_day - interval '56 days' and t.closed_at < v_day
       and not exists (select 1 from tasks c where c.delegated_from = t.id and c.status = 'done')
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
               and not exists (select 1 from tasks c where c.delegated_from = t.id and c.status = 'done')) as done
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
                       and not exists (select 1 from tasks c where c.delegated_from = t.id and c.status = 'done')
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
                                      and not exists (select 1 from tasks c where c.delegated_from = t.id and c.status = 'done')),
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
            -- rows counted below — in hand, accepted this week — as an anti-join (D-223)
            left join (
              select t0.id, t0.assignee_id, t0.status, t0.closed_at
                from tasks t0
               where t0.company_id = v_company
                 and (t0.status in ('accepted', 'in_progress', 'rework')
                      or (t0.status = 'done' and t0.closed_at >= v_week))
                 and not exists (
                       select 1 from tasks c
                        where c.delegated_from = t0.id
                          and case when t0.status = 'done' then c.status = 'done'
                                   else c.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review') end)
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
                     and not exists (select 1 from tasks c where c.delegated_from = t.id and c.status = 'done')) as done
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
