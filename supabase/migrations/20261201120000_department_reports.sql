-- The briefs and the reports after the departments (D-191, D-223, D-224, D-226, D-230): what a head
-- is told in the morning, what the reports write down to whom, what the wall's feed says once, and the
-- head's word in a subtask that waited for the morning.
--
--   1. The employee's morning brief (D-191) to a head: one more part — «отдел: N ждут решения», the
--      department's work handed in or refused whose nearest head he is (task_owner: the one its
--      «На приёмку» / «Не может» went to; a head above a group hears nothing of the group's work, a
--      department without a head answers to the director, who gets no brief). A task whose work a
--      subtask's person does (task_echo) is not the holder's work of the day: the person's subtask is
--      counted in the person's own brief. A director gets no brief, an employee the same words as
--      before. morning_brief_body takes the count as an eighth argument, 0 by default — the seven
--      arguments of before give the same words (drop + create: a new argument list is a new
--      function, the grant is given anew). employee_morning_briefs_due — body of
--      20261124110000_morning_brief.sql:111, morning_brief_body — of the same file :45.
--   2. The reports write down to a person his own work only (D-230, as the rating and the wall): a
--      hand-in and an acceptance that only carry up the work of a person below — a task with a
--      subtask handed in or accepted (task_echo's half for work handed in) — are not the holder's
--      «сдал», «закрыто» or «в срок»; «принял» does not count the acceptance «Делегировать» made by
--      itself (the subtask is written in the same moment, its created_at is the parent's
--      accepted_at — delegate_task). The day's tasks the report writes in by themselves
--      (daily_report_tasks: my_daily_report, submit_daily_report, the day) leave the echo out too, so
--      a head's day with only his people's work is no «day with tasks»: the report asks for his words.
--      daily_report_tasks — body of 20261028120000_daily_reports.sql:117; team_daily_report_day — of
--      20261124130000_reports_count_the_team.sql:18; team_daily_report_period — of
--      20261124172000_daily_report_period_speed.sql:44. The counts over the company write the half
--      inline (an anti-join, not a call per row — 20261129130000_department_wall.sql says why), as
--      20261201110000_department_numbers.sql has it, the two crossed included (the person handed in
--      after the holder, recalled with his accepted task — task_crossed of that migration, which this
--      one needs before it); it is read off the subtasks whatever the task's status is now, so a
--      hand-in the director returned stays the person's below — supabase/tests/077 holds it equal to
--      task_echo on work handed in, a crossed pair included.
--   3. The wall's feed (D-224): one order — one «Новая задача». A subtask is the order passed on, not
--      a new one: it writes no `task_sent`, born `sent`, going out of `scheduled` or sent again after
--      «Не могу»; its person's «В работе», «На проверке», «Готово» tell the wall, and «поручено
--      сегодня» (tv_summary) does not count it either. tv_events_task — body of
--      20261129130000_department_wall.sql:80.
--   4. The word given with a task at night (D-226): «Делегировать», the director's «Передать» and a
--      copy an edit makes wait for the morning as `scheduled`, and their push is written only then —
--      it carries the «пару слов» now, as a head's pass copy did: any task going out of `scheduled`
--      takes the last word written with it (task_messages.meta.handoff_note); a task given without
--      one is told as before. notify_outbox_task — body of 20261130100000_head_rights.sql:628.
-- Grants are kept by create or replace; morning_brief_body is given its own again.

-- ---------------------------------------------------------------------------
-- 1. The morning brief
-- ---------------------------------------------------------------------------
drop function morning_brief_body(int, int, int, int, timestamptz, int, timestamptz);

-- the words: the tasks by urgency, then what waits for the head's decision, then the meetings; the
-- first word with a capital; null when there is nothing to say
create function morning_brief_body(
  p_late      int,
  p_rework    int,
  p_new       int,
  p_today     int,
  p_due       timestamptz,
  p_meetings  int,
  p_first     timestamptz,
  p_decisions int default 0
) returns text
language sql stable
as $fn$
  select nullif(upper(left(w.line, 1)) || substr(w.line, 2), '')
    from (
      select concat_ws(' · ',
        case
          when n.total = 0 then null
          -- one thing: say what it is
          when n.total = 1 then
            case when n.late = 1 then 'Просроченная задача'
                 when n.rework = 1 then 'Задача на доработке'
                 when n.fresh = 1 then 'Новая задача'
                 else 'Задача на сегодня' || coalesce(', срок в ' || to_char(p_due at time zone 'Asia/Aqtobe', 'HH24:MI'), '') end
          -- all of one kind: the kind and the number
          when n.late = n.total then ru_plural(n.total, 'просроченная задача', 'просроченные задачи', 'просроченных задач')
          when n.rework = n.total then ru_plural(n.total, 'задача', 'задачи', 'задач') || ' на доработке'
          when n.fresh = n.total then ru_plural(n.total, 'новая задача', 'новые задачи', 'новых задач')
          when n.today = n.total then ru_plural(n.total, 'задача', 'задачи', 'задач') || ' на сегодня'
                                      || coalesce(', первый срок в ' || to_char(p_due at time zone 'Asia/Aqtobe', 'HH24:MI'), '')
          -- a mix: the number of the day, then the urgent part first; «today» ones are the rest
          else ru_plural(n.total, 'дело', 'дела', 'дел') || ' на сегодня, ' || concat_ws(', ',
                 case when n.late > 0 then n.late || ' просрочено' end,
                 case when n.rework > 0 then n.rework || ' на доработке' end,
                 case when n.fresh > 0 then ru_plural(n.fresh, 'новое', 'новых', 'новых') end)
        end,
        -- a head's department (D-224): the words of his Лента row «Отдел: 2 ждут решения»
        case when n.decisions > 0 then 'отдел: ' || ru_plural(n.decisions, 'ждёт', 'ждут', 'ждут') || ' решения' end,
        case
          when n.meetings = 0 then null
          when n.meetings = 1 then 'встреча в ' || to_char(p_first at time zone 'Asia/Aqtobe', 'HH24:MI')
          else ru_plural(n.meetings, 'встреча', 'встречи', 'встреч') || ', первая в ' || to_char(p_first at time zone 'Asia/Aqtobe', 'HH24:MI')
        end) as line
        from (
          select greatest(coalesce(p_late, 0), 0) as late,
                 greatest(coalesce(p_rework, 0), 0) as rework,
                 greatest(coalesce(p_new, 0), 0) as fresh,
                 greatest(coalesce(p_today, 0), 0) as today,
                 greatest(coalesce(p_late, 0), 0) + greatest(coalesce(p_rework, 0), 0)
                   + greatest(coalesce(p_new, 0), 0) + greatest(coalesce(p_today, 0), 0) as total,
                 greatest(coalesce(p_decisions, 0), 0) as decisions,
                 case when p_first is null then 0 else greatest(coalesce(p_meetings, 0), 0) end as meetings
        ) n
    ) w
$fn$;

comment on function morning_brief_body(int, int, int, int, timestamptz, int, timestamptz, int) is
  'D-191: the morning brief''s body — overdue, rework, new, today''s tasks, a head''s «отдел: N ждут решения» (D-224) and the meetings; null when empty';

revoke execute on function morning_brief_body(int, int, int, int, timestamptz, int, timestamptz, int) from public, anon, authenticated;
grant execute on function morning_brief_body(int, int, int, int, timestamptz, int, timestamptz, int) to service_role;

create or replace function employee_morning_briefs_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  v_local timestamp := p_now at time zone 'Asia/Aqtobe';
  v_today date := (p_now at time zone 'Asia/Aqtobe')::date;
  v_day   text := to_char((p_now at time zone 'Asia/Aqtobe')::date, 'YYYY-MM-DD');
  v_end   timestamptz := ((p_now at time zone 'Asia/Aqtobe')::date + 1)::timestamp at time zone 'Asia/Aqtobe';
  -- a window that opens late (or a first tick after an outage) still greets by the clock
  v_title text := case when v_local::time < time '12:00' then 'Доброе утро'
                       when v_local::time < time '18:00' then 'Добрый день'
                       else 'Добрый вечер' end;
  v_count int;
begin
  with people as (
    select p.id, p.company_id
      from companies c
      join profiles p
        on p.company_id = c.id and p.is_active and team_role(p.role) and p.availability = 'active'
     where morning_brief_on(c.settings)
       and daily_report_workday(c.settings, v_today)
       -- the company's window is open: not before its start, not after its end
       and next_delivery_slot(c.id, p_now) is null
       -- a phone to show it on (see the header)
       and exists (select 1 from push_subscriptions s where s.user_id = p.id and s.enabled)
       and not exists (
             select 1 from notification_deliveries d
              where d.user_id = p.id and d.event_kind = 'morning_brief' and d.meta ->> 'date' = v_day)
  ),
  -- each task in one bucket, the most urgent one it fits
  work as (
    select t.assignee_id as user_id,
           case when t.deadline is not null and t.deadline < p_now then 'late'
                when t.status = 'rework' then 'rework'
                when t.status = 'sent' then 'new'
                else 'today' end as bucket,
           t.deadline
      from people pe
      join tasks t on t.assignee_id = pe.id and t.company_id = pe.company_id
     where (t.status in ('sent', 'rework')
            or (t.status in ('accepted', 'in_progress') and t.deadline is not null and t.deadline < v_end))
       -- a task whose work a subtask's person does is its holder's echo, not his work of the day
       -- (D-223): the subtask is counted in its person's own brief
       and not task_echo(t)
  ),
  counts as (
    select user_id,
           count(*) filter (where bucket = 'late')::int as late,
           count(*) filter (where bucket = 'rework')::int as rework,
           count(*) filter (where bucket = 'new')::int as fresh,
           count(*) filter (where bucket = 'today')::int as today,
           min(deadline) filter (where bucket = 'today') as due
      from work
     group by user_id
  ),
  -- what waits for a head's decision (D-224): a department's task handed in or refused, counted to
  -- its nearest head — task_owner, the one its push went to. A head above a group is not told of the
  -- group's work; a department without a head answers to the director, who gets no brief
  decisions as (
    select pe.id as user_id, count(*)::int as n
      from (select t.company_id, task_owner(t) as owner
              from tasks t
             where t.department_id is not null
               and t.status in ('pending_review', 'declined')
               and t.company_id in (select pe.company_id from people pe)) o
      join people pe on pe.id = o.owner and pe.company_id = o.company_id
     group by pe.id
  ),
  meetings as (
    select ep.user_id, count(*)::int as n, min(e.starts_at) as first_at
      from people pe
      join event_participants ep on ep.user_id = pe.id and ep.status <> 'declined'
      join events e on e.id = ep.event_id and e.company_id = pe.company_id
     where e.cancelled_at is null
       and e.starts_at >= p_now
       and e.starts_at < v_end
     group by ep.user_id
  ),
  briefs as (
    select pe.id, pe.company_id,
           morning_brief_body(c.late, c.rework, c.fresh, c.today, c.due, m.n, m.first_at, dc.n) as body
      from people pe
      left join counts c on c.user_id = pe.id
      left join meetings m on m.user_id = pe.id
      left join decisions dc on dc.user_id = pe.id
  )
  insert into notification_deliveries (company_id, user_id, event_kind, meta, deliver_after)
  select b.company_id, b.id, 'morning_brief',
         jsonb_build_object(
           'title', v_title,
           'body', b.body,
           'url', '/feed',
           'tag', 'morning:' || v_day,
           'date', v_day),
         p_now
    from briefs b
   where b.body is not null
  on conflict (user_id, (meta ->> 'date')) where event_kind = 'morning_brief' do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end
$fn$;

comment on function employee_morning_briefs_due(timestamptz) is
  'D-191: the employee morning brief — one push a local working day in the company window; a head also hears what waits for his decision (D-224), a task done through a subtask is not his (D-223); sweep tick after publish_due_scheduled';

-- ---------------------------------------------------------------------------
-- 2. The reports: a person's own work only
-- ---------------------------------------------------------------------------
-- the day's tasks: handed over (completed_at) that day, or accepted by the director (closed_at,
-- done only) that day — and not an echo: the work a subtask's person handed up is in that person's
-- report (D-230). Not a definer: called by the definer RPCs, never by a client
create or replace function daily_report_tasks(p_company uuid, p_user uuid, p_day date) returns jsonb
language sql stable set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', t.id,
           'title', t.title,
           'status', t.status,
           'completed_at', t.completed_at,
           'closed_at', case when t.status = 'done' then t.closed_at end,
           'on_time', case when t.deadline is not null and t.completed_at is not null
                           then t.completed_at <= t.deadline end
         ) order by coalesce(t.completed_at, t.closed_at), t.id), '[]'::jsonb)
    from tasks t
   where t.company_id = p_company and t.assignee_id = p_user
     and t.status in ('pending_review', 'done')
     and ((t.completed_at >= (p_day::timestamp at time zone 'Asia/Aqtobe')
           and t.completed_at < ((p_day + 1)::timestamp at time zone 'Asia/Aqtobe'))
       or (t.status = 'done'
           and t.closed_at >= (p_day::timestamp at time zone 'Asia/Aqtobe')
           and t.closed_at < ((p_day + 1)::timestamp at time zone 'Asia/Aqtobe')))
     and not task_echo(t)
$$;

create or replace function team_daily_report_day(p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_company  uuid := auth_company_id();
  v_settings jsonb;
  v_today    date := (now() at time zone 'Asia/Aqtobe')::date;
  v_day      date := coalesce(p_date, (now() at time zone 'Asia/Aqtobe')::date);
  v_from     timestamptz;
  v_to       timestamptz;
  v_result   jsonb;
begin
  if auth_role() is distinct from 'director' then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  select c.settings into v_settings from companies c where c.id = v_company;
  v_from := v_day::timestamp at time zone 'Asia/Aqtobe';
  v_to := (v_day + 1)::timestamp at time zone 'Asia/Aqtobe';

  -- the team now, and whoever left but has a report for the day: history keeps its people
  with people as (
    select p.id, p.full_name, p."position", p.avatar_url, p.availability, p.created_at,
           (p.is_active and team_role(p.role)) as active
      from profiles p
     where p.company_id = v_company
       and ((p.is_active and team_role(p.role))
         or exists (select 1 from daily_reports r where r.user_id = p.id and r.report_date = v_day))
  ),
  x as (
    select pe.id, pe.full_name, pe."position", pe.avatar_url, pe.availability, pe.active,
           daily_report_state(v_settings, v_day, v_today, r.status, pe.availability, pe.created_at, pe.active) as state,
           r.excused_at is not null as excused,
           case when r.id is null then null else daily_report_json(r) end as report,
           case when r.status = 'submitted'
                then round((extract(epoch from (r.left_at - r.arrived_at)) / 3600)::numeric, 1) end as hours,
           coalesce(a.accepted, 0) as accepted,
           coalesce(a.handed_over, 0) as handed_over,
           coalesce(a.closed, 0) as closed,
           coalesce(m.messages, 0) as messages,
           rm.reminded
      from people pe
      left join daily_reports r on r.user_id = pe.id and r.report_date = v_day
      left join lateral (
        select (count(*) filter (where k.accepted_at >= v_from and k.accepted_at < v_to and not k.passed_on))::int as accepted,
               (count(*) filter (where k.completed_at >= v_from and k.completed_at < v_to and not k.echo))::int as handed_over,
               (count(*) filter (where k.status = 'done' and k.closed_at >= v_from and k.closed_at < v_to and not k.echo))::int as closed
          from (
            select t.accepted_at, t.completed_at, t.closed_at, t.status,
                   -- the work handed up from a subtask is its person's (D-230): a subtask handed in
                   -- or accepted, or one handed in after the holder and recalled with his accepted
                   -- task — task_echo's half for work handed in, read whatever the status is now
                   exists (select 1 from tasks c
                            where c.delegated_from = t.id
                              and (c.status in ('done', 'pending_review')
                                   or (c.status = 'revoked' and c.closed_at = t.closed_at
                                       and task_crossed(c.id, t.id)))) as echo,
                   -- «Делегировать» moved the task to `accepted` in the moment it wrote the subtask:
                   -- that was passing it on, not taking it
                   exists (select 1 from tasks c
                            where c.delegated_from = t.id and c.created_at = t.accepted_at) as passed_on
              from tasks t
             where t.company_id = v_company and t.assignee_id = pe.id
               and (t.accepted_at >= v_from or t.completed_at >= v_from or t.closed_at >= v_from)
          ) k
      ) a on true
      left join lateral (
        -- words in task threads: text, voice, photo — not the status lines
        select count(*)::int as messages
          from task_messages tm
         where tm.sender_id = pe.id and tm.company_id = v_company
           and tm.created_at >= v_from and tm.created_at < v_to
           and tm.type in ('text', 'voice', 'photo')
      ) m on true
      left join lateral (
        -- D-183: the day's last «Сдайте отчёт» — the director's or the sweep's — with its receipt
        select jsonb_build_object('at', d.created_at, 'by', coalesce(d.meta ->> 'by', 'auto'),
                                  'sent_at', d.sent_at, 'seen_at', d.seen_at) as reminded
          from notification_deliveries d
         where d.user_id = pe.id and d.company_id = v_company and d.event_kind = 'daily_report_remind'
           and d.meta ->> 'date' = to_char(v_day, 'YYYY-MM-DD')
         order by d.created_at desc
         limit 1
      ) rm on true
  )
  select jsonb_build_object(
    'date', v_day,
    'today', v_day = v_today,
    'workday', daily_report_workday(v_settings, v_day),
    'rows', coalesce(jsonb_agg(jsonb_build_object(
              'user_id', x.id,
              'full_name', x.full_name,
              'position', x."position",
              'avatar_url', x.avatar_url,
              'availability', x.availability,
              'state', x.state,
              'report', x.report,
              'tasks', daily_report_tasks(v_company, x.id, v_day),
              'activity', jsonb_build_object('accepted', x.accepted, 'handed_over', x.handed_over,
                                             'closed', x.closed, 'messages', x.messages),
              'hours', x.hours,
              'reminded', x.reminded,
              -- left the team since: the row is history, the day's counts are the team's (D-194)
              'gone', not x.active
            ) order by array_position(array['submitted', 'pending', 'missed', 'away', 'off'], x.state), x.full_name),
            '[]'::jsonb),
    -- the people counts are of the team now (lib/people/team.ts): whoever left keeps a row, not a weight
    'totals', jsonb_build_object(
      'team', count(*) filter (where x.active),
      'submitted', count(*) filter (where x.active and x.state = 'submitted'),
      'missed', count(*) filter (where x.active and x.state = 'missed' and not x.excused),
      'excused', count(*) filter (where x.active and x.state = 'missed' and x.excused),
      'pending', count(*) filter (where x.active and x.state = 'pending'),
      'away', count(*) filter (where x.active and x.state = 'away'),
      'handed_over', coalesce(sum(x.handed_over), 0),
      'closed', coalesce(sum(x.closed), 0)))
    into v_result
    from x;

  return v_result;
end;
$fn$;

create or replace function team_daily_report_period(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_company  uuid := auth_company_id();
  v_settings jsonb;
  v_today    date := (now() at time zone 'Asia/Aqtobe')::date;
  v_begin    date;
  v_on       boolean;
  v_checked  date;
  v_start    timestamptz;
  v_end      timestamptz;
  v_result   jsonb;
begin
  if auth_role() is distinct from 'director' then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from + 1 > 92 then
    raise exception 'bad_period' using errcode = 'P0001';
  end if;
  select c.settings into v_settings from companies c where c.id = v_company;
  v_begin := coalesce(daily_report_started_on(v_settings), v_today);
  v_on := daily_report_on(v_settings);
  v_checked := daily_report_checked_on(v_settings);
  v_start := p_from::timestamp at time zone 'Asia/Aqtobe';
  v_end := (p_to + 1)::timestamp at time zone 'Asia/Aqtobe';

  -- the team now, and whoever left but has a report in the period: history keeps its people
  with people as (
    select p.id, p.full_name, p."position", p.avatar_url, p.availability, p.created_at,
           (p.is_active and team_role(p.role)) as active
      from profiles p
     where p.company_id = v_company
       and ((p.is_active and team_role(p.role))
         or exists (select 1 from daily_reports r
                     where r.user_id = p.id and r.report_date between p_from and p_to))
  ),
  -- the days of the period, each with what the settings say of it worked out once per day,
  -- not once per person and day (D-194)
  days as (
    select g::date as day,
           daily_report_workday(v_settings, g::date) as workday,
           ((g::date + 1)::timestamp at time zone 'Asia/Aqtobe') as day_end
      from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g
  ),
  -- the company's reports of the period, read once through (company_id, report_date) (D-194)
  reps as (
    select r.id, r.user_id, r.report_date, r.status, r.arrived_at, r.left_at, r.submitted_at, r.excused_at
      from daily_reports r
     where r.company_id = v_company and r.report_date between p_from and p_to
  ),
  -- every person on every day of the period, with the day's report and state; for one who left
  -- only the days with a row were due (a person gone is never fined)
  grid as (
    select pe.id as user_id, dd.day, r.status, r.arrived_at, r.left_at, r.submitted_at, pe.active,
           r.excused_at is not null as excused,
           -- daily_report_state, branch for branch, with the day's part taken from `days` (D-194);
           -- supabase/tests/066_daily_report_period_cells.test.sql holds the two equal
           case when r.status = 'submitted' then 'submitted'
                when r.status = 'missed' then 'missed'
                when not pe.active or not v_on or not dd.workday or dd.day < v_begin
                  or pe.created_at >= dd.day_end then 'off'
                when pe.availability <> 'active' then 'away'
                when dd.day <= v_checked then 'away'
                when dd.day < v_today then 'missed'
                else 'pending'
           end as state,
           (dd.workday and dd.day >= v_begin and dd.day <= v_today
             and pe.created_at < dd.day_end
             and (pe.active or r.id is not null)) as due
      from people pe
     cross join days dd
      left join reps r on r.user_id = pe.id and r.report_date = dd.day
  ),
  -- D-183: a day counts for submitted / missed / excused only when it was due — a report handed
  -- in on a day off is kept and shown, but «сдал» never exceeds `workdays`
  per as (
    select g.user_id,
           (count(*) filter (where g.due))::int as workdays,
           (count(*) filter (where g.due and g.state = 'submitted'))::int as submitted,
           (count(*) filter (where g.due and g.state = 'missed' and not g.excused))::int as missed,
           (count(*) filter (where g.due and g.state = 'missed' and g.excused))::int as excused,
           avg(extract(epoch from (g.arrived_at at time zone 'Asia/Aqtobe')::time)) filter (where g.status = 'submitted') as arrived_s,
           avg(extract(epoch from (g.left_at at time zone 'Asia/Aqtobe')::time)) filter (where g.status = 'submitted') as left_s,
           avg(extract(epoch from (g.left_at - g.arrived_at)) / 3600) filter (where g.status = 'submitted') as hours_avg,
           -- when the report is handed in, as the phone recorded it — not the typed «Ушёл» (D-194)
           avg(extract(epoch from (g.submitted_at at time zone 'Asia/Aqtobe')::time)) filter (where g.status = 'submitted' and g.submitted_at is not null) as submitted_s,
           coalesce(sum(extract(epoch from (g.left_at - g.arrived_at)) / 3600) filter (where g.status = 'submitted'), 0) as hours_sum
      from grid g
     group by g.user_id
  ),
  -- the team's tasks handed over or accepted in the period, by local day
  tk as (
    select t.assignee_id as user_id,
           case when t.completed_at >= v_start and t.completed_at < v_end
                then (t.completed_at at time zone 'Asia/Aqtobe')::date end as handed_day,
           case when t.status = 'done' and t.closed_at >= v_start and t.closed_at < v_end
                then (t.closed_at at time zone 'Asia/Aqtobe')::date end as closed_day,
           case when t.deadline is not null and t.completed_at is not null
                then t.completed_at <= t.deadline end as on_time
      from tasks t
      join people pe on pe.id = t.assignee_id
     where t.company_id = v_company
       and ((t.completed_at >= v_start and t.completed_at < v_end)
         or (t.status = 'done' and t.closed_at >= v_start and t.closed_at < v_end))
       -- the work handed up from a subtask is its person's (D-230): no «сдал», «закрыто», «в срок»
       -- of the holder — task_echo's half for work handed in, inline (an anti-join over the period)
       and not exists (select 1 from tasks c
                        where c.delegated_from = t.id
                          and (c.status in ('done', 'pending_review')
                               or (c.status = 'revoked' and c.closed_at = t.closed_at
                                   and task_crossed(c.id, t.id))))
  ),
  tk_per as (
    select k.user_id,
           (count(*) filter (where k.handed_day is not null))::int as handed_over,
           (count(*) filter (where k.closed_day is not null))::int as closed,
           (count(*) filter (where k.handed_day is not null and k.on_time))::int as on_time,
           (count(*) filter (where k.handed_day is not null and not k.on_time))::int as late
      from tk k
     group by k.user_id
  ),
  -- what the report rules brought in the period, a refunded dispute counted back — once; an
  -- excuse's row carries the report, so it nets here by itself
  pts as (
    select t.user_id, sum(t.amount + coalesce(f.amount, 0))::int as points
      from reps r
      join point_transactions t on t.daily_report_id = r.id
      left join point_disputes d on d.transaction_id = t.id
      left join point_transactions f on f.id = d.refund_id and f.daily_report_id is null
     group by t.user_id
  ),
  day_line as (
    select dd.day, dd.workday,
           coalesce(gd.submitted, 0) as submitted,
           coalesce(gd.missed, 0) as missed,
           coalesce(gd.excused, 0) as excused,
           coalesce(hd.n, 0) as handed_over,
           coalesce(cd.n, 0) as closed
      from days dd
      left join (
        -- the team now only: whoever left keeps a row, not a weight in the line of the days (D-194)
        select g.day,
               (count(*) filter (where g.active and g.due and g.state = 'submitted'))::int as submitted,
               (count(*) filter (where g.active and g.due and g.state = 'missed' and not g.excused))::int as missed,
               (count(*) filter (where g.active and g.due and g.state = 'missed' and g.excused))::int as excused
          from grid g
         group by g.day
      ) gd on gd.day = dd.day
      left join (select k.handed_day as day, count(*)::int as n from tk k where k.handed_day is not null group by k.handed_day) hd
        on hd.day = dd.day
      left join (select k.closed_day as day, count(*)::int as n from tk k where k.closed_day is not null group by k.closed_day) cd
        on cd.day = dd.day
  ),
  -- the headline is the team's now (lib/people/team.ts): a director who let people go does not get a failed period
  team as (
    select (count(*) filter (where g.active and g.due and g.state = 'submitted'))::int as submitted,
           (count(*) filter (where g.active and g.due and g.state = 'missed' and not g.excused))::int as missed,
           (count(*) filter (where g.active and g.due and g.state = 'missed' and g.excused))::int as excused
      from grid g
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', pe.id,
               'full_name', pe.full_name,
               'position', pe."position",
               'avatar_url', pe.avatar_url,
               'workdays', coalesce(pr.workdays, 0),
               'submitted', coalesce(pr.submitted, 0),
               'missed', coalesce(pr.missed, 0),
               'excused', coalesce(pr.excused, 0),
               'submit_rate', case when coalesce(pr.submitted, 0) + coalesce(pr.missed, 0) > 0
                                   then round(pr.submitted::numeric / (pr.submitted + pr.missed), 3) end,
               'avg_arrived', case when pr.arrived_s is not null
                                   then to_char(make_interval(secs => (round(pr.arrived_s / 60) * 60)::float8), 'HH24:MI') end,
               'avg_left', case when pr.left_s is not null
                                then to_char(make_interval(secs => (round(pr.left_s / 60) * 60)::float8), 'HH24:MI') end,
               'avg_hours', round(pr.hours_avg::numeric, 1),
               'hours_total', round(coalesce(pr.hours_sum, 0)::numeric, 1),
               'handed_over', coalesce(kp.handed_over, 0),
               'closed', coalesce(kp.closed, 0),
               'on_time', coalesce(kp.on_time, 0),
               'late', coalesce(kp.late, 0),
               'points', coalesce(pt.points, 0),
               'usual_submitted', case when pr.submitted_s is not null
                                       then to_char(make_interval(secs => (round(pr.submitted_s / 60) * 60)::float8), 'HH24:MI') end,
               'gone', not pe.active
             ) order by pe.active desc, pe.full_name)
        from people pe
        left join per pr on pr.user_id = pe.id
        left join tk_per kp on kp.user_id = pe.id
        left join pts pt on pt.user_id = pe.id
    ), '[]'::jsonb),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
               'date', dl.day,
               'workday', dl.workday,
               'submitted', dl.submitted,
               'missed', dl.missed,
               'excused', dl.excused,
               'handed_over', dl.handed_over,
               'closed', dl.closed
             ) order by dl.day)
        from day_line dl
    ), '[]'::jsonb),
    'totals', (
      select jsonb_build_object(
               'team', (select count(*) from people where active),
               'submitted', tm.submitted,
               'missed', tm.missed,
               'excused', tm.excused,
               'submit_rate', case when tm.submitted + tm.missed > 0
                                   then round(tm.submitted::numeric / (tm.submitted + tm.missed), 3) end,
               'handed_over', (select count(*) from tk k where k.handed_day is not null),
               'closed', (select count(*) from tk k where k.closed_day is not null),
               'hours_total', round(coalesce((select sum(pr.hours_sum) from per pr), 0)::numeric, 1))
        from team tm
    )
  ) into v_result;

  return v_result;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 3. The wall's feed: one order — one «Новая задача»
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
    -- отложенная задача живёт для адресата, а не для экрана: ждём перехода в sent. A subtask is the
    -- order passed on, not a new one (D-224): its parent already said «Новая задача»
    if new.status = 'sent' and new.delegated_from is null then v_kind := 'task_sent'; end if;
  elsif new.status is distinct from old.status then
    v_kind := case new.status
                -- a subtask going out of `scheduled` or sent again after «Не могу» is no new order either
                when 'sent'           then case when new.delegated_from is null then 'task_sent' end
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

-- ---------------------------------------------------------------------------
-- 4. The outbox: the head's word in a subtask sent in the morning
-- ---------------------------------------------------------------------------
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
    -- person of the same company or no word at all
    if new.passed_by is not null then
      select nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') into v_passer
        from profiles p
       where p.id = new.passed_by and p.company_id = new.company_id;
      v_body := v_body || coalesce(' · передал ' || v_passer, '');
    end if;
    -- the word given with the task (D-226) — «Передать» of the director or of a head, a copy made by
    -- an edit, «Делегировать»: sent at once, it is not written yet — pass_task, task_handover and
    -- delegate_task add it to this push; any task going out of `scheduled` (at night it waited for
    -- the morning) carries it here, and a copy or a subtask sent again after «Не могу» too. A task
    -- given without a word has none to find
    if tg_op = 'UPDATE'
       and (old.status = 'scheduled' or new.passed_by is not null or new.delegated_from is not null) then
      select m.content into v_note
        from task_messages m
       where m.task_id = new.id and m.meta->>'handoff_note' = 'true'
       order by m.seq desc
       limit 1;
      v_body := v_body || coalesce(' · ' || left(v_note, 90), '');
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
