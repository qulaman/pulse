-- D-270: the daily report gathers what a later analysis will read — nothing is analysed here, and the
-- hand-in asks for nothing more than before (no length, no check of the words).
--
--   1. daily_reports.in_work — the tasks in the person's hands (accepted, in_progress, rework; not an
--      echo of a subtask), a snapshot taken on every hand-in, as `tasks` is: a day over one long task
--      is seen though nothing was handed in. daily_report_in_work(company, person) is the rule — sql,
--      not a definer, closed to the API roles as daily_report_tasks is; its deadline first (none — at
--      the end), then created_at and id; fifty at most.
--   2. daily_reports.day_load — the person's own grade of the day: light | normal | hard | rush
--      («Мало дел · Обычный · Трудный · Аврал»), optional. submit_daily_report takes p_day_load
--      (a new argument list: dropped and created, granted anew): null keeps the row's, '' takes it
--      off, one of the four sets it, anything else is `bad_day_load`. A grade alone is no new report
--      for the director: only a change of the words takes «Просмотрено» and «Проверено» off, as
--      before. The rest of the body is the one in force.
--   3. daily_reports.position, department_id, department_name — who the person was on the day:
--      trg_daily_reports_snapshot (before insert, the table's only insert trigger) writes them from the
--      profile, whatever the insert carried — a hand-in and the morning tick's «missed» alike. An edit
--      of the same day is an update and leaves them as they were. A department removed later sets the
--      id null (its name stays): no edit of the report, so updated_at — the screens' «правка» — does
--      not move for it (trg_daily_reports_updated_at, the 20261125120000 rule plus department_id).
--      Only the person of the row's own company, a department of that company: anything else — a
--      service insert naming somebody of another company — leaves them null.
--      Rows written before this migration carry none: their past is not known. No screen shows them.
--   Taken as it is: position and department are those of the moment the row is INSERTED — the
--   morning tick writes «missed» after the day, up to a week back, so a move in between is not seen;
--   the in_work snapshot outlives its tasks (a title stays in the report after the task is revoked or
--   deleted); rows from before this migration and «missed» rows carry in_work = [].
--   4. daily_report_json carries in_work and day_load; my_daily_report — the live in_work of today
--      (`[]` on another day).
--   5. The push «Сдайте отчёт за день» (daily_report_reminders_due, remind_daily_report): the words
--      without «одной строкой» — they asked for a one-liner.
--   6. availability_log — the journal of «в отпуске», «на больничном» and back: a row a change, only
--      ever added. trg_profiles_availability_log (after insert or update of availability, a definer)
--      writes it when the value became another one; changed_by — auth.uid(), null for the service and
--      the ticks. RLS on, no policy, no grant to anon or authenticated: no client reads or writes it,
--      the definer functions and the service do. Every person on the base gets one row now with the
--      value they have: the history starts with this migration. No screen shows it.
--      The console's export lists it (ops.export_tables, 20261130120000 body plus the name; lib/ops/db.ts
--      OPS_EXPORT_TABLES repeats it); a company's purge takes it with its people (on delete cascade).
-- Bodies are copies of the definitions in force (supabase/SCHEMA.md), changed only where marked D-270.
-- New functions start closed (20261124120000): each grant below is the function's own.

-- ---------------------------------------------------------------------------
-- 1–3. daily_reports: the work in hand, the grade, who the person was on the day
-- ---------------------------------------------------------------------------
alter table daily_reports
  add column in_work         jsonb not null default '[]',
  add column day_load        text constraint daily_reports_day_load_check
                                  check (day_load in ('light', 'normal', 'hard', 'rush')),
  add column "position"      text,
  add column department_id   uuid references departments on delete set null,
  add column department_name text;

comment on column daily_reports.in_work is
  'D-270: the tasks in the person''s hands (DailyReportWorkTask[]: accepted, in_progress, rework, no echo) as they were at the last submit — daily_report_in_work';
comment on column daily_reports.day_load is
  'D-270: the person''s own grade of the day — light, normal, hard, rush; null — not given';
comment on column daily_reports."position" is
  'D-270: the person''s position on the day — the profile''s, written at insert (trg_daily_reports_snapshot), never moved';
comment on column daily_reports.department_id is
  'D-270: the person''s department on the day — written at insert, null once that department is gone';
comment on column daily_reports.department_name is
  'D-270: the name of that department as it was at insert; stays when the department is renamed or removed';

-- the removal of a department nulls the id across its reports: found by the index, not a scan
create index daily_reports_department_idx on daily_reports (department_id);

-- the snapshot: always the profile's, whatever the insert carried; only a person of the row's company
-- and a department of that company — a service insert naming somebody of another company gets nulls
create function daily_reports_snapshot() returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  select p."position", d.id, d.name
    into new."position", new.department_id, new.department_name
    from profiles p
    left join departments d on d.id = p.department_id and d.company_id = p.company_id
   where p.id = new.user_id and p.company_id = new.company_id;
  return new;
end;
$fn$;

comment on function daily_reports_snapshot() is
  'D-270: a daily report row gets the person''s position and department (id and name) from the profile at insert; an edit of the day leaves them';

create trigger trg_daily_reports_snapshot
  before insert on daily_reports
  for each row execute function daily_reports_snapshot();

-- the 20261125120000 rule: the marks move nothing; D-270 — nor does the `set null` of a department
-- removed (the report was not edited)
drop trigger trg_daily_reports_updated_at on daily_reports;
create trigger trg_daily_reports_updated_at
  before update on daily_reports
  for each row
  when ((to_jsonb(old) - array['seen_at', 'seen_by', 'checked_at', 'checked_by', 'changed_after_check_at', 'updated_at', 'department_id'])
        is distinct from
        (to_jsonb(new) - array['seen_at', 'seen_by', 'checked_at', 'checked_by', 'changed_after_check_at', 'updated_at', 'department_id']))
  execute function moddatetime(updated_at);

-- ---------------------------------------------------------------------------
-- 1. The work in hand — daily_report_tasks (20261201120000_department_reports.sql:224) is the model.
-- Not a definer: called by the definer RPCs, never by a client
-- ---------------------------------------------------------------------------
create function daily_report_in_work(p_company uuid, p_user uuid) returns jsonb
language sql stable set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', w.id,
           'title', w.title,
           'status', w.status,
           'deadline', w.deadline
         ) order by w.deadline nulls last, w.created_at, w.id), '[]'::jsonb)
    from (select t.id, t.title, t.status, t.deadline, t.created_at
            from tasks t
           where t.company_id = p_company and t.assignee_id = p_user
             and t.status in ('accepted', 'in_progress', 'rework')
             -- a task whose subtask is open is in the subtask's person's hands (D-230)
             and not task_echo(t)
           order by t.deadline nulls last, t.created_at, t.id
           limit 50) w
$$;

comment on function daily_report_in_work(uuid, uuid) is
  'D-270: the tasks in a person''s hands — accepted, in_progress, rework, not an echo; by deadline (none last), created_at, id; fifty at most';

revoke execute on function daily_report_in_work(uuid, uuid) from public, anon, authenticated;
grant execute on function daily_report_in_work(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. daily_report_json — body of 20261125120000_daily_report_checks.sql:72, plus in_work, day_load
-- ---------------------------------------------------------------------------
create or replace function daily_report_json(p_report daily_reports) returns jsonb
language sql stable set search_path = public
as $$
  select jsonb_build_object(
    'id', p_report.id,
    'user_id', p_report.user_id,
    'report_date', p_report.report_date,
    'status', p_report.status,
    'arrived_at', p_report.arrived_at,
    'left_at', p_report.left_at,
    'summary', p_report.summary,
    'tasks', p_report.tasks,
    -- D-270: the work in hand at the last submit, the person's grade of the day
    'in_work', p_report.in_work,
    'day_load', p_report.day_load,
    'submitted_at', p_report.submitted_at,
    'updated_at', p_report.updated_at,
    'points', (select coalesce(sum(t.amount + coalesce(f.amount, 0)), 0)::int
                 from point_transactions t
                 left join point_disputes d on d.transaction_id = t.id
                 left join point_transactions f on f.id = d.refund_id and f.daily_report_id is null
                where t.daily_report_id = p_report.id),
    'excused_at', p_report.excused_at,
    'excused_reason', p_report.excused_reason,
    'seen_at', p_report.seen_at,
    'checked_at', p_report.checked_at,
    'checked_by', p_report.checked_by,
    'changed_after_check_at', p_report.changed_after_check_at)
$$;

-- ---------------------------------------------------------------------------
-- 2. submit_daily_report — body of 20261125120000_daily_report_checks.sql:118, plus p_day_load and
-- the snapshot of the work in hand. Today's report, sent or edited; yesterday's, sent offline before
-- midnight, while the day is still open (SubmitDailyReportResult). Words are required only on a day
-- without tasks: the day's tasks are already the report (D-155 §7); empty words stay ''.
-- ---------------------------------------------------------------------------
drop function submit_daily_report(timestamptz, timestamptz, text, uuid, date);

create function submit_daily_report(
  p_arrived_at timestamptz default null,
  p_left_at timestamptz default null,
  p_summary text default null,
  client_request_id uuid default null,
  p_day date default null,
  p_day_load text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid     uuid := client_request_id;
  v_user     uuid := auth.uid();
  v_company  uuid := auth_company_id();
  v_role     user_role;
  v_settings jsonb;
  v_today    date := (now() at time zone 'Asia/Aqtobe')::date;
  v_day      date;
  v_from     timestamptz;
  v_to       timestamptz;
  v_summary  text := trim(coalesce(p_summary, ''));
  v_load     text := nullif(p_day_load, '');
  v_report   daily_reports%rowtype;
  v_first    boolean;
  v_reward   int;
  v_awarded  int := 0;
begin
  select p.role into v_role from profiles p where p.id = v_user and p.company_id = v_company and p.is_active;
  if v_role is null or not team_role(v_role) then
    raise exception 'not_team_member' using errcode = 'P0001';
  end if;

  -- a replay of a stored submit (the offline queue, a retried POST) gets that report back, even
  -- after midnight
  if v_crid is not null then
    select * into v_report from daily_reports r where r.user_id = v_user and r.client_request_id = v_crid;
    if v_report.id is not null then
      return jsonb_build_object('report', daily_report_json(v_report), 'points_awarded', 0);
    end if;
  end if;

  select c.settings into v_settings from companies c where c.id = v_company;
  if not daily_report_on(v_settings) then
    raise exception 'daily_report_disabled' using errcode = 'P0001';
  end if;

  -- D-198: the times are both given (an older build) or both left out
  if (p_arrived_at is null) <> (p_left_at is null) then
    raise exception 'bad_times' using errcode = 'P0001';
  end if;
  -- the report's day: the local day of the arrival (an older build), else the tap's day, else
  -- today. Today, or yesterday for a report sent offline before midnight that arrives after it —
  -- only while yesterday has no row and the morning tick has not closed it
  v_day := coalesce((p_arrived_at at time zone 'Asia/Aqtobe')::date, p_day, v_today);
  if p_day is not null and v_day <> p_day then
    raise exception 'bad_times' using errcode = 'P0001';
  end if;
  if v_day <> v_today
     and not (v_day = v_today - 1
              and v_day > coalesce(daily_report_checked_on(v_settings), v_day - 1)
              and not exists (select 1 from daily_reports r where r.user_id = v_user and r.report_date = v_day)) then
    raise exception 'bad_times' using errcode = 'P0001';
  end if;
  -- both moments, when given, inside that day, leaving after arriving
  if p_arrived_at is not null then
    v_from := v_day::timestamp at time zone 'Asia/Aqtobe';
    v_to := (v_day + 1)::timestamp at time zone 'Asia/Aqtobe';
    if p_arrived_at < v_from or p_left_at >= v_to or p_left_at <= p_arrived_at then
      raise exception 'bad_times' using errcode = 'P0001';
    end if;
  end if;
  -- D-270: the grade of the day — null keeps the row's, '' takes it off, one of the four sets it
  if v_load is not null and v_load not in ('light', 'normal', 'hard', 'rush') then
    raise exception 'bad_day_load' using errcode = 'P0001';
  end if;
  -- D-155 §7: no words are needed when the day's tasks are in the report
  if v_summary = '' and jsonb_array_length(daily_report_tasks(v_company, v_user, v_day)) = 0 then
    raise exception 'summary_required' using errcode = 'P0001';
  end if;
  if length(v_summary) > 4000 then
    raise exception 'summary_too_long' using errcode = 'P0001';
  end if;

  if v_day = v_today then
    v_first := not exists (select 1 from daily_reports r where r.user_id = v_user and r.report_date = v_day);

    -- a second submit the same day is an edit: the snapshots of the day's tasks and of the work in
    -- hand are taken again. D-198: new words are a new report for the director — not seen, not
    -- checked; a checked one says the check came off. The same words (the snapshots, the grade of
    -- the day alone — D-270) keep the marks.
    insert into daily_reports as r
      (company_id, user_id, report_date, status, arrived_at, left_at, summary, tasks, in_work, day_load,
       submitted_at, client_request_id)
    values
      (v_company, v_user, v_day, 'submitted', p_arrived_at, p_left_at, v_summary,
       daily_report_tasks(v_company, v_user, v_day), daily_report_in_work(v_company, v_user), v_load,
       now(), v_crid)
    on conflict (user_id, report_date) do update
       set status = 'submitted',
           arrived_at = excluded.arrived_at,
           left_at = excluded.left_at,
           summary = excluded.summary,
           tasks = excluded.tasks,
           in_work = excluded.in_work,
           day_load = case when p_day_load is null then r.day_load else excluded.day_load end,
           submitted_at = coalesce(r.submitted_at, excluded.submitted_at),
           client_request_id = excluded.client_request_id,
           seen_at = case when r.summary is distinct from excluded.summary then null else r.seen_at end,
           seen_by = case when r.summary is distinct from excluded.summary then null else r.seen_by end,
           checked_at = case when r.summary is distinct from excluded.summary then null else r.checked_at end,
           checked_by = case when r.summary is distinct from excluded.summary then null else r.checked_by end,
           changed_after_check_at = case when r.summary is distinct from excluded.summary and r.checked_at is not null
                                         then now() else r.changed_after_check_at end
    returning * into v_report;
  else
    -- yesterday's late report never overwrites a row: a tick that wrote «missed» meanwhile wins.
    -- D-270: the work in hand is what is in hand now
    v_first := true;
    insert into daily_reports
      (company_id, user_id, report_date, status, arrived_at, left_at, summary, tasks, in_work, day_load,
       submitted_at, client_request_id)
    values
      (v_company, v_user, v_day, 'submitted', p_arrived_at, p_left_at, v_summary,
       daily_report_tasks(v_company, v_user, v_day), daily_report_in_work(v_company, v_user), v_load,
       now(), v_crid)
    on conflict (user_id, report_date) do nothing
    returning * into v_report;
    if v_report.id is null then
      raise exception 'bad_times' using errcode = 'P0001';
    end if;
  end if;

  -- +1 for the first submit of a working day; the key makes a race of two first submits pay once
  if v_first and daily_report_workday(v_settings, v_day)
     and coalesce(v_settings ->> 'points_enabled', 'false') = 'true' then
    v_reward := points_rule(v_settings, 'daily_report', 1);
    if v_reward > 0 then
      insert into point_transactions (company_id, user_id, amount, reason, source, rule_code, daily_report_id)
      values (v_company, v_user, v_reward, 'отчёт за день ' || to_char(v_day, 'DD.MM'),
              'auto_rule', 'daily_report', v_report.id)
      on conflict (daily_report_id, rule_code) where daily_report_id is not null do nothing
      returning amount into v_awarded;
      v_awarded := coalesce(v_awarded, 0);
    end if;
  end if;

  return jsonb_build_object('report', daily_report_json(v_report), 'points_awarded', v_awarded);
end;
$fn$;

comment on function submit_daily_report(timestamptz, timestamptz, text, uuid, date, text) is 'D-152, D-198, D-270: the person hands in or edits today''s report; times optional (both or neither), p_day — the tap''s day for a submit replayed after midnight, p_day_load — the grade of the day (null keeps, '''' clears); the work in hand is taken on every submit';

revoke execute on function submit_daily_report(timestamptz, timestamptz, text, uuid, date, text) from public, anon;
grant execute on function submit_daily_report(timestamptz, timestamptz, text, uuid, date, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. my_daily_report — body of 20261209100000_first_day.sql:1498, plus the live work in hand of today
-- ---------------------------------------------------------------------------
create or replace function my_daily_report(p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_user     uuid := auth.uid();
  v_company  uuid := auth_company_id();
  v_role     user_role;
  v_settings jsonb;
  v_today    date := (now() at time zone 'Asia/Aqtobe')::date;
  v_day      date := coalesce(p_date, (now() at time zone 'Asia/Aqtobe')::date);
  v_report   daily_reports%rowtype;
  v_last     timestamptz;
  v_arrived  timestamptz;
  v_left     timestamptz;
begin
  select p.role into v_role from profiles p where p.id = v_user and p.company_id = v_company and p.is_active;
  if v_role is null or not team_role(v_role) then
    raise exception 'not_team_member' using errcode = 'P0001';
  end if;
  select c.settings into v_settings from companies c where c.id = v_company;

  select * into v_report from daily_reports r where r.user_id = v_user and r.report_date = v_day;

  -- prefill: arrival at the time of day of the last report sent, else the company's work start;
  -- leaving — now (the screen rounds it)
  select r.arrived_at into v_last
    from daily_reports r
   where r.user_id = v_user and r.status = 'submitted' and r.report_date <= v_day
   order by r.report_date desc
   limit 1;
  v_arrived := (v_day + coalesce(date_trunc('minute', v_last at time zone 'Asia/Aqtobe')::time,
                                 daily_report_clock(v_settings, 'work_start', '09:00')))
               at time zone 'Asia/Aqtobe';
  v_left := case when v_day = v_today then now()
                 else least(v_arrived + interval '9 hours',
                            ((v_day + 1)::timestamp at time zone 'Asia/Aqtobe') - interval '1 minute') end;

  return jsonb_build_object(
    'date', v_day,
    'today', v_day = v_today,
    'workday', daily_report_workday(v_settings, v_day),
    'holiday', daily_report_holiday(v_settings, v_day),
    'enabled', daily_report_on(v_settings),
    'report', case when v_report.id is null then null else daily_report_json(v_report) end,
    'tasks', daily_report_tasks(v_company, v_user, v_day),
    -- D-270: the work in hand now — today only; another day has none to show live
    'in_work', case when v_day = v_today then daily_report_in_work(v_company, v_user) else '[]'::jsonb end,
    'suggest', jsonb_build_object('arrived_at', v_arrived, 'left_at', v_left),
    'points', jsonb_build_object(
      'enabled', coalesce(v_settings ->> 'points_enabled', 'false') = 'true',
      'reward', greatest(points_rule(v_settings, 'daily_report', 1), 0),
      -- D-155 §1: no fine before the person's first report — the tick's rule, said in advance
      'penalty', case when exists (select 1 from daily_reports r
                                    where r.user_id = v_user and r.status = 'submitted' and r.report_date < v_day)
                      then abs(points_rule(v_settings, 'daily_report_missed', 0)) else 0 end));
end;
$fn$;

revoke execute on function my_daily_report(date) from public, anon;
grant execute on function my_daily_report(date) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. The push «Сдайте отчёт за день»: what was done, without «одной строкой»
-- ---------------------------------------------------------------------------
-- daily_report_reminders_due — body of 20261209100000_first_day.sql:769; D-270: the body's words
create or replace function daily_report_reminders_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  v_local timestamp := p_now at time zone 'Asia/Aqtobe';
  v_today date := (p_now at time zone 'Asia/Aqtobe')::date;
  v_day   text := to_char((p_now at time zone 'Asia/Aqtobe')::date, 'YYYY-MM-DD');
  v_end   timestamptz := ((p_now at time zone 'Asia/Aqtobe')::date + 1)::timestamp at time zone 'Asia/Aqtobe';
  v_count int;
begin
  -- whoever signed in since the last sweep without a code gets the stamp first (D-266)
  perform first_seen_due(p_now);

  insert into notification_deliveries (company_id, user_id, event_kind, meta, deliver_after)
  select p.company_id, p.id, 'daily_report_remind',
         jsonb_build_object(
           'title', 'Сдайте отчёт за день',
           'body', 'Напишите, что сделали сегодня; задачи дня уже в отчёте',
           'url', '/report',
           'tag', 'daily-report:' || v_day,
           'date', v_day),
         coalesce(next_delivery_slot(p.company_id, p_now), p_now)
    from companies c
    join profiles p
      on p.company_id = c.id and p.is_active and team_role(p.role) and p.availability = 'active'
     -- today's report is expected of them: signed in before today (D-266)
     and daily_report_since(p.first_seen_at, p.created_at) < v_end
   where daily_report_on(c.settings)
     and daily_report_workday(c.settings, v_today)
     and v_local::time >= daily_report_clock(c.settings, 'remind_at', '18:00')
     -- a reminder the delivery window would hold past the day it is about is not sent at all
     and coalesce(next_delivery_slot(c.id, p_now), p_now) < v_end
     and not exists (select 1 from daily_reports r where r.user_id = p.id and r.report_date = v_today)
     and not exists (
           select 1 from notification_deliveries d
            where d.user_id = p.id and d.event_kind = 'daily_report_remind'
              and d.meta ->> 'date' = v_day)
  -- two sweeps at once: the key keeps it to one (see the header)
  on conflict (user_id, (meta ->> 'date')) where event_kind = 'daily_report_remind' do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end
$fn$;

-- remind_daily_report — body of 20261209100000_first_day.sql:1356; D-270: the body's words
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
  v_never     boolean;
  v_later     boolean;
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
    select p.id, p.is_active, team_role(p.role), p.availability <> 'active', p.first_seen_at is null,
           daily_report_since(p.first_seen_at, p.created_at) >= v_end
      into v_found, v_active, v_team, v_away, v_never, v_later
      from profiles p
     where p.id = v_id and p.company_id = v_company;

    -- somebody of another company, or outside a head's branch, reads exactly as nobody: not_due
    v_reason := case
      when v_found is null or not v_active or not v_team or not v_due then 'not_due'
      when v_head and not (v_id = any(v_branch)) then 'not_due'
      when exists (select 1 from daily_reports r
                    where r.user_id = v_id and r.company_id = v_company and r.report_date = v_today) then 'submitted'
      -- today's report is not expected of them, by the rule of the sweep and the screens (D-266):
      -- never signed in — no phone of theirs takes a push; signed in for the first time today — from
      -- tomorrow
      when v_never then 'not_signed_in'
      when v_later then 'first_day'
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
              'body', 'Напишите, что сделали сегодня; задачи дня уже в отчёте',
              'url', '/report',
              'tag', 'daily-report:' || v_day,
              'date', v_day,
              'by', case when v_head then 'manager' else 'director' end,
              'by_id', v_user),
            coalesce(v_slot, v_now))
    -- the sweep queued the day's reminder after the check above: the key keeps it to one, and the
    -- answer is the one for a reminder already there
    on conflict (user_id, (meta ->> 'date')) where event_kind = 'daily_report_remind' do nothing;
    if not found then
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('user_id', v_id, 'reason', 'already'));
      continue;
    end if;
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

revoke execute on function daily_report_reminders_due(timestamptz) from public, anon, authenticated;
grant execute on function daily_report_reminders_due(timestamptz) to service_role;
revoke execute on function remind_daily_report(uuid[], uuid) from public, anon;
grant execute on function remind_daily_report(uuid[], uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. availability_log — away and back, a row a change
-- ---------------------------------------------------------------------------
create table availability_log (
  -- the order of the journal, also inside one transaction (since = now() is the same there)
  id           bigint generated always as identity primary key,
  company_id   uuid not null references companies on delete cascade,
  user_id      uuid not null references profiles on delete cascade,
  availability availability_t not null,
  since        timestamptz not null default now(),
  changed_by   uuid                                   -- auth.uid(); null — the service, a tick, a migration
);

comment on table availability_log is
  'D-270: when a person went on leave or sick and came back — a row each time profiles.availability became another value (trg_profiles_availability_log), only ever added; the history starts with migration 20261210120000. No client access';
comment on column availability_log.since is 'D-270: the moment the value was set';
comment on column availability_log.changed_by is 'D-270: who changed it (auth.uid()); null — the service, a tick, the migration''s first row';

create index availability_log_user_since_idx on availability_log (user_id, since);
-- the company's journal for a period, and the purge's and the export's look-up
create index availability_log_company_since_idx on availability_log (company_id, since);

alter table availability_log enable row level security;
revoke all on availability_log from public, anon, authenticated;
revoke all on sequence availability_log_id_seq from public, anon, authenticated;

create function profiles_availability_log() returns trigger
language plpgsql security definer set search_path = public
as $fn$
begin
  -- a write that leaves the value as it was is no change
  if tg_op = 'UPDATE' and new.availability is not distinct from old.availability then
    return null;
  end if;
  insert into availability_log (company_id, user_id, availability, changed_by)
  values (new.company_id, new.id, new.availability, auth.uid());
  return null;
end;
$fn$;

comment on function profiles_availability_log() is
  'D-270: a person''s availability set or changed — a row of availability_log (who changed it: auth.uid(), null for the service)';

-- after the guards have judged the write; it changes no row of profiles, so its place among the
-- after-triggers of profiles is free
create trigger trg_profiles_availability_log
  after insert or update of availability on profiles
  for each row execute function profiles_availability_log();

revoke execute on function profiles_availability_log() from public, anon, authenticated;
revoke execute on function daily_reports_snapshot() from public, anon, authenticated;

-- the history starts here: every person on the base with the value they have now
insert into availability_log (company_id, user_id, availability, changed_by)
select p.company_id, p.id, p.availability, null
  from profiles p;

-- the console's export — body of 20261130120000_closures.sql:905, plus availability_log (D-270).
-- lib/ops/db.ts OPS_EXPORT_TABLES repeats it word for word
create or replace function ops.export_tables() returns text[]
language sql immutable security definer set search_path = public
as $fn$
  select array[
    'companies', 'profiles', 'profile_phones', 'departments', 'tasks', 'task_messages', 'task_reactions',
    'task_reads', 'announcements', 'announcement_acks', 'events', 'event_participants', 'errands',
    'visits', 'recurrence_rules', 'inbox_items', 'ingest_batches', 'ai_logs', 'daily_reports',
    'point_transactions', 'point_disputes', 'ether_events', 'shop_items', 'orders', 'reminders',
    'tv_state', 'tv_events', 'voice_kept', 'notification_prefs', 'availability_log'
  ]::text[];
$fn$;
