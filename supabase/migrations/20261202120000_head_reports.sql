-- A head reads the daily reports of his people and reminds them (D-152, D-183, D-198, D-222): the
-- people of the department he leads and of every department under it — as they stand now (a person
-- moved to another department is read by the new head, his earlier reports with him). His own
-- reports he reads as anyone does; he is no person of his own branch.
--
--   1. daily_report_branch() — whose reports the caller reads: null for a director (the company,
--      as before), the people of the branch for a manager who leads a department, `forbidden` for
--      anyone else (a manager leading none, the secretary, an employee — as before).
--   2. daily_reports_select — the author, the director, and the head of the author's department or
--      of one above it (subordinates). Realtime reads through it as well.
--   3. team_daily_report_day — body of 20261201120000_department_reports.sql:247;
--   4. team_daily_report_period — of the same file :369;
--   5. team_daily_reports_feed — of 20261125120000_daily_report_checks.sql:361;
--   6. person_daily_reports — of 20261118120000_daily_report_remind_excuse.sql:655:
--      a head gets the same answer as the director, of his branch only — its people, their counts,
--      their reports with the director's marks (seen, checked, excused with its words), read-only —
--      what the rows of daily_reports give him too. The dispute on a minus is the person's word to
--      the director (point_disputes stays closed to a head): it comes to him as a mark (its id,
--      when, decided or not) with `text` null. Somebody outside the branch reads exactly as
--      somebody of another company: no row, an empty list.
--   7. remind_daily_report — body of 20261118120000_daily_report_remind_excuse.sql:245: a head
--      reminds his branch; somebody outside it is skipped as `not_due`. The same one push a person a
--      day (the evening sweep's and the director's included), the same delivery window. A head's
--      push says «Руководитель ждёт отчёт за день»; meta.by is 'manager' (the director's stays
--      'director', the sweep's 'auto'), meta.by_id — who pressed it, and the day's `reminded`
--      carries both.
-- The marks «Просмотрено» / «Проверено» (mark_daily_reports_seen, check_daily_reports), the excuse
-- (excuse_daily_report), the fines and the settings stay the director's: their bodies refuse
-- everybody else already and are not touched. daily_report_json and daily_report_review_json are
-- shapes the definer functions write, with no rule of their own: not touched either.
-- Grants are kept by create or replace; the new function is internal (no grant of its own).

-- ---------------------------------------------------------------------------
-- 1. Whose reports the caller reads
-- ---------------------------------------------------------------------------
-- null — the whole company (a director); the people of the branch — a manager who leads a
-- department (not himself: his own reports are his as anyone's); anyone else is refused
create function daily_report_branch() returns uuid[]
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_user uuid := auth.uid();
begin
  if auth_role() = 'director' then
    return null;
  end if;
  if auth_role() = 'manager'
     and exists (select 1 from departments d where d.head_id = v_user and d.company_id = auth_company_id()) then
    return array(select subordinates(v_user));
  end if;
  raise exception 'forbidden' using errcode = 'P0001';
end;
$fn$;

comment on function daily_report_branch() is
  'D-152, D-222: whose daily reports the caller reads — null for a director (the company), the people of the branch for a head, forbidden for anyone else';

revoke execute on function daily_report_branch() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. The rows: the author, the director, the head of the author's department or one above it
-- ---------------------------------------------------------------------------
-- no insert/update/delete policies, as before: writes go through the definer functions only
drop policy daily_reports_select on daily_reports;
create policy daily_reports_select on daily_reports for select to authenticated using (
  company_id = (select auth_company_id())
  and (user_id = (select auth.uid())
       or (select auth_role()) = 'director'
       or ((select auth_role()) = 'manager'
           and user_id in (select subordinates((select auth.uid())))))
);

-- ---------------------------------------------------------------------------
-- 3. «Сводка» — the day
-- ---------------------------------------------------------------------------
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
  v_branch   uuid[];
begin
  -- the director: the company; a head: his branch; anyone else: forbidden
  v_branch := daily_report_branch();
  select c.settings into v_settings from companies c where c.id = v_company;
  v_from := v_day::timestamp at time zone 'Asia/Aqtobe';
  v_to := (v_day + 1)::timestamp at time zone 'Asia/Aqtobe';

  -- the team now, and whoever left but has a report for the day: history keeps its people
  with people as (
    select p.id, p.full_name, p."position", p.avatar_url, p.availability, p.created_at,
           (p.is_active and team_role(p.role)) as active
      from profiles p
     where p.company_id = v_company
       and (v_branch is null or p.id = any(v_branch))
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
        -- D-183: the day's last «Сдайте отчёт» — the director's, a head's or the sweep's — with its
        -- receipt; by_id: who pressed «Напомнить» (null for the sweep and for older rows)
        select jsonb_build_object('at', d.created_at, 'by', coalesce(d.meta ->> 'by', 'auto'),
                                  'by_id', d.meta ->> 'by_id',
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

-- ---------------------------------------------------------------------------
-- 4. «Табель» — the period
-- ---------------------------------------------------------------------------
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
  v_branch   uuid[];
begin
  -- the director: the company; a head: his branch; anyone else: forbidden
  v_branch := daily_report_branch();
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from + 1 > 92 then
    raise exception 'bad_period' using errcode = 'P0001';
  end if;
  select c.settings into v_settings from companies c where c.id = v_company;
  v_begin := coalesce(daily_report_started_on(v_settings), v_today);
  v_on := daily_report_on(v_settings);
  v_checked := daily_report_checked_on(v_settings);
  v_start := p_from::timestamp at time zone 'Asia/Aqtobe';
  v_end := (p_to + 1)::timestamp at time zone 'Asia/Aqtobe';

  -- the team now, and whoever left but has a report in the period: history keeps its people. Every
  -- count below is of these people: a head's period is his branch's
  with people as (
    select p.id, p.full_name, p."position", p.avatar_url, p.availability, p.created_at,
           (p.is_active and team_role(p.role)) as active
      from profiles p
     where p.company_id = v_company
       and (v_branch is null or p.id = any(v_branch))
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
-- 5. «Подряд» — the feed
-- ---------------------------------------------------------------------------
create or replace function team_daily_reports_feed(
  p_before    date default null,
  p_days      int default 7,
  p_user      uuid default null,
  p_query     text default null,
  p_unchecked boolean default false
) returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_company   uuid := auth_company_id();
  v_settings  jsonb;
  v_today     date := (now() at time zone 'Asia/Aqtobe')::date;
  v_from      date;
  v_to        date;
  v_begin     date;
  v_on        boolean;
  v_checked   date;
  v_query     text := nullif(left(trim(coalesce(p_query, '')), 200), '');
  v_like      text;
  v_unchecked boolean := coalesce(p_unchecked, false);
  -- words or «не проверены»: the reports alone, nobody «без отчёта»
  v_narrow    boolean;
  v_more      date;
  v_days      jsonb;
  v_branch    uuid[];
begin
  -- the director: the company; a head: his branch — the people, their reports, the page before
  v_branch := daily_report_branch();
  if p_days is null or p_days < 1 or p_days > 31 then
    raise exception 'bad_period' using errcode = 'P0001';
  end if;
  select c.settings into v_settings from companies c where c.id = v_company;
  v_begin := coalesce(daily_report_started_on(v_settings), v_today);
  v_on := daily_report_on(v_settings);
  v_checked := daily_report_checked_on(v_settings);
  -- nothing after today: by default the window ends with it
  v_to := least(coalesce(p_before, v_today + 1), v_today + 1) - 1;
  v_from := v_to + 1 - p_days;
  v_narrow := v_query is not null or v_unchecked;
  if v_query is not null then
    -- the words as typed, not as a pattern
    v_like := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;

  with people as (
    -- the team now: the day's counts and «без отчёта» are theirs (lib/people/team.ts)
    select p.id, p.full_name, p.avatar_url, p.availability, p.created_at
      from profiles p
     where p.company_id = v_company and p.is_active and team_role(p.role)
       and (v_branch is null or p.id = any(v_branch))
  ),
  days as (
    select g::date as day,
           daily_report_workday(v_settings, g::date) as workday,
           ((g::date + 1)::timestamp at time zone 'Asia/Aqtobe') as day_end
      from generate_series(v_from::timestamp, v_to::timestamp, interval '1 day') g
  ),
  reps as (
    select r.id, r.user_id, r.report_date, r.status, r.excused_at
      from daily_reports r
     where r.company_id = v_company and r.report_date between v_from and v_to
  ),
  -- every person on every day, as the period's grid (team_daily_report_period, branch for branch)
  grid as (
    select pe.id as user_id, pe.full_name, pe.avatar_url, dd.day, r.id as report_id,
           r.excused_at is not null as excused,
           case when r.status = 'submitted' then 'submitted'
                when r.status = 'missed' then 'missed'
                when not v_on or not dd.workday or dd.day < v_begin
                  or pe.created_at >= dd.day_end then 'off'
                when pe.availability <> 'active' then 'away'
                when dd.day <= v_checked then 'away'
                when dd.day < v_today then 'missed'
                else 'pending'
           end as state,
           (dd.workday and dd.day >= v_begin and dd.day <= v_today and pe.created_at < dd.day_end) as due
      from people pe
     cross join days dd
      left join reps r on r.user_id = pe.id and r.report_date = dd.day
  ),
  counts as (
    select g.day,
           (count(*) filter (where g.due and g.state = 'submitted'))::int as submitted,
           (count(*) filter (where g.due and g.state = 'missed' and not g.excused))::int as missed,
           (count(*) filter (where g.due and g.state = 'missed' and g.excused))::int as excused,
           (count(*) filter (where g.due and g.state = 'pending'))::int as pending
      from grid g
     group by g.day
  ),
  missed as (
    select g.day,
           jsonb_agg(jsonb_build_object(
             'user_id', g.user_id,
             'full_name', g.full_name,
             'avatar_url', g.avatar_url,
             'excused', g.excused,
             'report_id', g.report_id
           ) order by g.full_name, g.user_id) as people
      from grid g
     where not v_narrow and g.due and g.state = 'missed' and (p_user is null or g.user_id = p_user)
     group by g.day
  ),
  -- the reports under the filters, the latest hand-in first; whoever left keeps their reports
  hits as (
    select r.report_date as day,
           jsonb_agg(daily_report_json(r) || jsonb_build_object(
             'full_name', p.full_name,
             'position', p."position",
             'avatar_url', p.avatar_url,
             'gone', not (p.is_active and team_role(p.role))
           ) order by r.submitted_at desc, r.id) as reports
      from daily_reports r
      join profiles p on p.id = r.user_id
     where r.company_id = v_company and r.report_date between v_from and v_to
       and r.status = 'submitted'
       and (v_branch is null or r.user_id = any(v_branch))
       and (p_user is null or r.user_id = p_user)
       and (not v_unchecked or r.checked_at is null)
       and (v_like is null or r.summary ilike v_like
            or exists (select 1 from jsonb_array_elements(r.tasks) t where t ->> 'title' ilike v_like))
     group by r.report_date
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'date', dd.day,
           'today', dd.day = v_today,
           'workday', dd.workday,
           'due', coalesce(c.submitted + c.missed + c.excused + c.pending, 0),
           'submitted', coalesce(c.submitted, 0),
           'missed', coalesce(c.missed, 0),
           'excused', coalesce(c.excused, 0),
           'pending', coalesce(c.pending, 0),
           'reports', coalesce(f.reports, '[]'::jsonb),
           'missed_people', coalesce(m.people, '[]'::jsonb)
         ) order by dd.day desc), '[]'::jsonb)
    into v_days
    from days dd
    left join counts c on c.day = dd.day
    left join hits f on f.day = dd.day
    left join missed m on m.day = dd.day
   where dd.day = v_today or f.reports is not null or m.people is not null;

  -- the page before: from the latest earlier day with something to list, so a search does not
  -- walk empty months; null — nothing earlier (before the module started or the first report)
  if not v_narrow and v_on and v_from - 1 >= v_begin and v_from - 1 > coalesce(v_checked, v_from - 2) then
    -- the morning tick has not closed the day before the window: its missed people are worked
    -- out, not stored
    v_more := v_from - 1;
  else
    select max(r.report_date) into v_more
      from daily_reports r
      join profiles p on p.id = r.user_id
     where r.company_id = v_company and r.report_date < v_from
       and (v_branch is null or r.user_id = any(v_branch))
       and (p_user is null or r.user_id = p_user)
       and case when r.status = 'submitted'
                then (not v_unchecked or r.checked_at is null)
                     and (v_like is null or r.summary ilike v_like
                          or exists (select 1 from jsonb_array_elements(r.tasks) t where t ->> 'title' ilike v_like))
                else not v_narrow and p.is_active and team_role(p.role)
           end;
  end if;

  return jsonb_build_object(
    'days', v_days,
    'from', v_from,
    'next_before', case when v_more is not null then v_more + 1 end);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 6. «Дневник» — one person's reports
-- ---------------------------------------------------------------------------
create or replace function person_daily_reports(p_user_id uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_company uuid := auth_company_id();
  v_branch  uuid[];
begin
  -- the director: anybody of the company; a head: a person of his branch; anyone else: forbidden
  v_branch := daily_report_branch();
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from + 1 > 92 then
    raise exception 'bad_period' using errcode = 'P0001';
  end if;
  -- somebody outside a head's branch reads as somebody of another company: an empty list
  if v_branch is not null and not coalesce(p_user_id = any(v_branch), false) then
    return '[]'::jsonb;
  end if;

  -- somebody of another company has no reports here: an empty list, as for nobody
  return coalesce((
    select jsonb_agg(daily_report_json(r) || jsonb_build_object('dispute', (
             -- the person's «Оспорить» on this report's minus. A dispute is the person's word to the
             -- director: a head learns that there is one and whether it is decided, not its words
             select jsonb_build_object('id', d.id, 'transaction_id', d.transaction_id,
                                       'text', case when v_branch is null then d.text end,
                                       'created_at', d.created_at, 'resolved', d.status <> 'open')
               from point_disputes d
               join point_transactions t on t.id = d.transaction_id
              where t.daily_report_id = r.id and d.company_id = v_company
              order by d.created_at desc
              limit 1))
           order by r.report_date desc)
      from daily_reports r
     where r.company_id = v_company and r.user_id = p_user_id
       and r.report_date between p_from and p_to
  ), '[]'::jsonb);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 7. «Напомнить»
-- ---------------------------------------------------------------------------
create or replace function remind_daily_report(
  p_user_ids uuid[],
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid      uuid := client_request_id;
  v_company   uuid := auth_company_id();
  v_user      uuid := auth.uid();
  v_now       timestamptz := now();
  v_today     date := (now() at time zone 'Asia/Aqtobe')::date;
  v_day       text := to_char((now() at time zone 'Asia/Aqtobe')::date, 'YYYY-MM-DD');
  v_end       timestamptz := ((now() at time zone 'Asia/Aqtobe')::date + 1)::timestamp at time zone 'Asia/Aqtobe';
  v_settings  jsonb;
  v_due       boolean;
  v_slot      timestamptz;
  v_id        uuid;
  v_found     uuid;
  v_active    boolean;
  v_team      boolean;
  v_away      boolean;
  v_reason    text;
  v_reminded  jsonb := '[]'::jsonb;
  v_skipped   jsonb := '[]'::jsonb;
  v_result    jsonb;
  v_branch    uuid[];
  v_head      boolean;
begin
  -- the director: anybody of the company; a head: the people of his branch; anyone else: forbidden
  v_branch := daily_report_branch();
  v_head := v_branch is not null;
  if p_user_ids is null or cardinality(p_user_ids) not between 1 and 100 then
    raise exception 'bad_request' using errcode = 'P0001';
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

  select c.settings into v_settings from companies c where c.id = v_company;
  v_due := daily_report_on(v_settings) and daily_report_workday(v_settings, v_today);
  -- inside the window: now; before it: its start today; after it: tomorrow — too late for today
  v_slot := next_delivery_slot(v_company, v_now);

  for v_id in select distinct u from unnest(p_user_ids) u where u is not null order by u
  loop
    -- two taps at once (two tabs, «всем» and one) queue one push: one person-day at a time
    perform pg_advisory_xact_lock(hashtextextended('daily_report_remind:' || v_id::text || ':' || v_day, 0));

    v_found := null;
    select p.id, p.is_active, team_role(p.role), p.availability <> 'active'
      into v_found, v_active, v_team, v_away
      from profiles p
     where p.id = v_id and p.company_id = v_company;

    -- somebody of another company, or outside a head's branch, reads exactly as nobody: not_due
    v_reason := case
      when v_found is null or not v_active or not v_team or not v_due then 'not_due'
      when v_head and not (v_id = any(v_branch)) then 'not_due'
      when exists (select 1 from daily_reports r
                    where r.user_id = v_id and r.company_id = v_company and r.report_date = v_today) then 'submitted'
      when v_away then 'away'
      when exists (select 1 from notification_deliveries d
                    where d.user_id = v_id and d.event_kind = 'daily_report_remind'
                      and d.meta ->> 'date' = v_day) then 'already'
      when coalesce(v_slot, v_now) >= v_end then 'late'
    end;

    if v_reason is not null then
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('user_id', v_id, 'reason', v_reason));
      continue;
    end if;

    insert into notification_deliveries (company_id, user_id, event_kind, meta, deliver_after)
    values (v_company, v_id, 'daily_report_remind',
            jsonb_build_object(
              -- the push names who waits: the director, or the person's head
              'title', case when v_head then 'Руководитель ждёт отчёт за день' else 'Директор ждёт отчёт за день' end,
              'body', 'Что сделали сегодня — одной строкой; задачи дня уже в отчёте',
              'url', '/report',
              'tag', 'daily-report:' || v_day,
              'date', v_day,
              'by', case when v_head then 'manager' else 'director' end,
              'by_id', v_user),
            coalesce(v_slot, v_now));
    v_reminded := v_reminded || jsonb_build_array(v_id);
  end loop;

  v_result := jsonb_build_object(
    'reminded', v_reminded,
    'skipped', v_skipped,
    -- null: the pushes go now; else the window's start they wait for
    'deliver_after', case when jsonb_array_length(v_reminded) > 0 then v_slot end);
  if v_crid is not null then
    update ingest_batches b set result = v_result
     where b.company_id = v_company and b.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;
