-- The sweep's signals and the pushes of a thread go out once (principle 8), also when two sweeps run
-- at the same time: the platform's cron, the minute tick and a sweep started by hand may overlap,
-- and each of them calls the same ticks (app/api/push/sweep/route.ts); and a push the sender has
-- taken is not rewritten under it — the new words get a row of their own. Six rules:
--
--   1. A tick that queues a signal only after checking that none is queued yet takes a lock of its
--      own first, held to the end of its transaction: a second sweep waits for the first one to
--      commit, then reads the rows it queued and adds nothing. A sweep alone runs as before, row for
--      row, with the same answer. The key of each lock is
--        pg_advisory_xact_lock(hashtextextended('sweep:<function name>', 0))
--      — the 'sweep:' namespace is used nowhere else; the other advisory keys of the base are
--      'points:<person>', 'daily_report_remind:<person>:<day>' and 'departments:<company>'.
--        overdue_alerts_due          «Просрочено»               once a task and deadline
--        deadline_reminders_due      «Скоро срок»               once a task and deadline
--        unseen_task_alerts_due      «Задача не принята»        once a sending of the task
--        team_channel_alerts_due     «Уведомления не доходят»   once a week a person
--        director_digests_due        «Сводка»                   the held news go into one digest
--        director_day_summaries_due  «Итог дня»                 once a day a director
--      A lock and not a unique key: «once» there is a time window, a digest of whatever is held, or a
--      deadline kept in meta as text whose shape follows the session's time zone — none of them is a
--      value an index can hold. The ticks are not run by company, so the lock is the function's.
--   2. «Сдайте отчёт за день» is one push a person a day, whoever sends it — the sweep or «Напомнить»
--      (remind_daily_report, which checks for the same row): a unique key on the person and the day,
--      as the morning brief has (notification_deliveries_morning_brief_key), and the sweep's insert
--      does nothing on a conflict. The outbox holds no two such rows, so the key builds. «Напомнить»
--      that meets the key (the sweep queued the day's reminder after its own check) does nothing
--      either and answers what it answers for a reminder already there: skipped, `already`.
--   3. notify_outbox_message — a new word of a thread is folded into a queued push only while the
--      sender has not claimed it (claimed_at is null), as the digests fold only unclaimed rows
--      (director_digests_due): a claimed row is being sent with the words it had, so a word folded
--      into it would never arrive. The new word gets a row of its own. A send that fails gives the
--      row back to the queue unclaimed (lib/push/send.ts), and it takes words again.
--   4. nudge_task — «one reminder per half hour» holds for two taps at once with two request keys:
--      the task row it reads is taken `for update`, as the other task RPCs of the base take it, so
--      the second tap waits for the first to commit, reads its reminder and answers `too_soon`.
--   5. edit_task and tasks_subtasks_follow (an edit of a task, and the same edit carried to its
--      subtasks) — a `task_sent` row the sender has ever taken (claimed now, or tried before:
--      attempts > 0) is not rewritten: the words it carries are, or may already be, on the person's
--      phone. The change goes into its own «Задача изменена» row, which keeps folding the next edits
--      while it waits unclaimed; a claimed one is not rewritten either, the next edit gets a row of
--      its own. A first push that failed once before any edit goes out with its old words, followed
--      by «Задача изменена»: the two agree, one push more in a rare case. A first push never taken
--      takes the new words as before, and no second push follows.
--   6. Grants: as they were; the lines are said again.


-- ---------------------------------------------------------------------------
-- 1a. overdue_alerts_due — body of 20261129120000_department_alerts.sql:482; one statement added:
-- the lock, before anything is read
-- ---------------------------------------------------------------------------
create or replace function overdue_alerts_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  v_count int;
begin
  -- one sweep at a time (see the header): a second one waits here, then reads what the first queued
  perform pg_advisory_xact_lock(hashtextextended('sweep:overdue_alerts_due', 0));
  insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
  select t.company_id, own.id, t.id, 'task_overdue',
         jsonb_build_object(
           'title', 'Просрочено · ' || coalesce(split_part(p.full_name, ' ', 1), 'без исполнителя'),
           'body', '«' || left(coalesce(t.title, 'Задача'), 80) || '» · срок был ' ||
                   case when (t.deadline at time zone 'Asia/Aqtobe')::date = (p_now at time zone 'Asia/Aqtobe')::date
                        then to_char(t.deadline at time zone 'Asia/Aqtobe', 'HH24:MI')
                        else to_char(t.deadline at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI') end,
           'url', '/tasks/' || t.id,
           'tag', 'task:' || t.id,
           'deadline', t.deadline),
         -- D-224: a head has no digest and no quiet hours of his own — the news waits for the
         -- company window like every word to the team; the director's rules decide for him
         case when own.role = 'manager' then coalesce(next_delivery_slot(t.company_id, p_now), now()) else now() end
    from tasks t
    -- D-222: whoever runs the task, as in unseen_task_alerts_due
    join profiles own on own.id = task_owner(t) and own.company_id = t.company_id and own.is_active
                   and own.role in ('director', 'manager')
    left join profiles p on p.id = t.assignee_id
   where t.status in ('sent', 'accepted', 'in_progress', 'rework')
     and t.deadline is not null
     and t.deadline <= p_now
     and t.deadline > p_now - interval '3 days'
     and coalesce(task_signal_prefs(own.id, own.role::text) -> 'modes' ->> 'overdue', 'digest') <> 'off'
     and not exists (
           select 1 from notification_deliveries o
            where o.task_id = t.id and o.event_kind = 'task_overdue'
              and (o.meta ->> 'deadline')::timestamptz = t.deadline)
     -- the director already holds «просит срок» for this task: that is the news, not the lateness
     and not exists (
           select 1 from task_messages r
            where r.task_id = t.id
              and r.meta ->> 'time_request' = 'true'
              and r.meta ->> 'answered_at' is null);
  get diagnostics v_count = row_count;
  return v_count;
end
$fn$;

-- ---------------------------------------------------------------------------
-- 1b. deadline_reminders_due — body of 20260926120000_task_lifecycle.sql:885; one statement added:
-- the lock, before anything is read
-- ---------------------------------------------------------------------------
create or replace function deadline_reminders_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  v_count int;
begin
  -- one sweep at a time (see the header): a second one waits here, then reads what the first queued
  perform pg_advisory_xact_lock(hashtextextended('sweep:deadline_reminders_due', 0));
  insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
  select t.company_id, t.assignee_id, t.id, 'deadline_soon',
         jsonb_build_object(
           'title', 'Скоро срок · ' || to_char(t.deadline at time zone 'Asia/Aqtobe', 'HH24:MI'),
           'body', '«' || left(coalesce(t.title, 'Задача'), 80) || '» · не успеваете — попросите время',
           'url', '/tasks/' || t.id,
           'tag', 'task:' || t.id,
           'deadline', t.deadline),
         coalesce(next_delivery_slot(t.company_id, p_now), p_now)
    from tasks t
    join profiles p on p.id = t.assignee_id and p.is_active and p.role <> 'tv'
   where t.status in ('sent', 'accepted', 'in_progress', 'rework')
     and t.deadline is not null
     and t.deadline > p_now
     and t.deadline <= p_now + interval '60 minutes'
     -- a task given for less than three hours is all «скоро»: no reminder, no noise
     and t.deadline - t.created_at > interval '3 hours'
     -- a reminder the quiet hours would hold past the deadline is not sent at all
     and coalesce(next_delivery_slot(t.company_id, p_now), p_now) < t.deadline
     and not exists (
           select 1 from notification_deliveries d
            where d.task_id = t.id and d.event_kind = 'deadline_soon'
              and (d.meta ->> 'deadline')::timestamptz = t.deadline);
  get diagnostics v_count = row_count;
  return v_count;
end
$fn$;

-- ---------------------------------------------------------------------------
-- 1c. unseen_task_alerts_due — body of 20261129120000_department_alerts.sql:429; one statement
-- added: the lock, before anything is read
-- ---------------------------------------------------------------------------
create or replace function unseen_task_alerts_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  v_count int;
begin
  -- one sweep at a time (see the header): a second one waits here, then reads what the first queued
  perform pg_advisory_xact_lock(hashtextextended('sweep:unseen_task_alerts_due', 0));
  with due as (
    select distinct on (t.id)
           t.id, t.company_id, own.id as owner_id, t.title,
           coalesce(d.sent_at, d.created_at) as pushed_at, d.seen_at, d.status as push_status, d.last_error,
           coalesce(split_part(p.full_name, ' ', 1), 'Сотрудник') as who
      from notification_deliveries d
      join tasks t on t.id = d.task_id and t.status = 'sent'
      -- D-222: whoever runs the task hears it — task_owner(): the director his own lane, a head
      -- the department's; a department without a head up the whole branch reaches the director,
      -- the one left who can take its work. Somebody switched off hears nothing
      join profiles own on own.id = task_owner(t) and own.company_id = t.company_id and own.is_active
                     and own.role in ('director', 'manager')
      cross join lateral (select task_signal_prefs(own.id, own.role::text) as prefs) r
      left join profiles p on p.id = t.assignee_id
     where d.event_kind = 'task_sent'
       and d.status in ('sent', 'failed')
       and coalesce(d.sent_at, d.created_at) > p_now - interval '24 hours'
       and coalesce(d.sent_at, d.created_at) <= p_now - make_interval(mins =>
             case when r.prefs ->> 'unseen_after_min' ~ '^[0-9]{1,3}$'
                  then greatest(5, least(240, (r.prefs ->> 'unseen_after_min')::int))
                  else 30 end)
       and coalesce(r.prefs -> 'modes' ->> 'unseen', 'now') <> 'off'
       -- only in working hours: at night nobody is expected to press anything
       and next_delivery_slot(t.company_id, p_now) is null
       and not exists (
             select 1 from notification_deliveries u
              where u.task_id = t.id and u.event_kind = 'task_unseen'
                and u.created_at >= coalesce(d.sent_at, d.created_at))
     order by t.id, d.created_at desc
  )
  insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta)
  select company_id, owner_id, id, 'task_unseen',
         jsonb_build_object(
           'title', 'Задача не принята · ' || who,
           'body', '«' || left(coalesce(title, 'Задача'), 80) || '» · ' ||
                   case when push_status = 'failed' and last_error = 'no_subscription' then 'уведомления не включены'
                        when push_status = 'failed' then 'пуш не прошёл'
                        when seen_at is not null then 'увидел в ' || to_char(seen_at at time zone 'Asia/Aqtobe', 'HH24:MI')
                        else 'не открывал с ' || to_char(pushed_at at time zone 'Asia/Aqtobe', 'HH24:MI') end,
           'url', '/tasks/' || id,
           'tag', 'task:' || id)
    from due;
  get diagnostics v_count = row_count;
  return v_count;
end
$fn$;

-- ---------------------------------------------------------------------------
-- 1d. team_channel_alerts_due — body of 20260924160000_push_followups.sql:124; one statement added:
-- the lock, before anything is read
-- ---------------------------------------------------------------------------
create or replace function team_channel_alerts_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  v_count int;
begin
  -- one sweep at a time (see the header): a second one waits here, then reads what the first queued
  perform pg_advisory_xact_lock(hashtextextended('sweep:team_channel_alerts_due', 0));
  with dead as (
    select distinct on (d.user_id)
           d.user_id, d.company_id, d.created_at as failed_at, d.last_error,
           coalesce(split_part(p.full_name, ' ', 1), 'Сотрудник') as who
      from notification_deliveries d
      join profiles p on p.id = d.user_id and p.is_active and p.role not in ('director', 'tv')
     where d.status = 'failed'
       and (d.last_error = 'no_subscription' or d.last_error like 'push %')
       and d.created_at > p_now - interval '24 hours'
       and d.created_at <= p_now
       -- something reached them since: the channel is alive again
       and not exists (
             select 1 from notification_deliveries ok
              where ok.user_id = d.user_id and ok.status = 'sent' and ok.sent_at > d.created_at)
       -- once a week per person
       and not exists (
             select 1 from notification_deliveries a
              where a.event_kind = 'team_channel' and a.meta ->> 'person_id' = d.user_id::text
                and a.created_at > p_now - interval '7 days')
     order by d.user_id, d.created_at desc
  )
  insert into notification_deliveries (company_id, user_id, event_kind, meta)
  select dead.company_id, dir.id, 'team_channel',
         jsonb_build_object(
           'title', 'Уведомления не доходят · ' || dead.who,
           'body', case when dead.last_error = 'no_subscription'
                        then 'Уведомления не включены — задачи увидит, только открыв Pulse. Карточка → «Прислать проверку»'
                        else 'Пуш в ' || to_char(dead.failed_at at time zone 'Asia/Aqtobe', 'HH24:MI') ||
                             ' не прошёл — пусть откроет Pulse и включит уведомления заново' end,
           'url', '/people/' || dead.user_id || '/edit',
           'tag', 'team:' || dead.user_id,
           'person_id', dead.user_id)
    from dead
    join profiles dir on dir.company_id = dead.company_id and dir.role = 'director' and dir.is_active
   where coalesce(notify_prefs_of(dir.id) -> 'modes' ->> 'team', 'now') <> 'off';
  get diagnostics v_count = row_count;
  return v_count;
end
$fn$;

-- ---------------------------------------------------------------------------
-- 1e. director_digests_due — body of 20261129120000_department_alerts.sql:634; one statement added:
-- the lock, before anything is read or changed
-- ---------------------------------------------------------------------------
create or replace function director_digests_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  r        record;
  v_count  int := 0;
  v_id     uuid;
  v_title  text;
  v_body   text;
  v_line   text;                                                                       -- D-224
  v_today  text := to_char((p_now at time zone 'Asia/Aqtobe')::date, 'YYYY-MM-DD');  -- D-224
begin
  -- one sweep at a time (see the header): a second one waits here, then reads what the first queued
  perform pg_advisory_xact_lock(hashtextextended('sweep:director_digests_due', 0));

  -- already seen in the app: nothing left to tell
  update notification_deliveries
     set status = 'failed', attempts = 3, last_error = 'seen_in_app'
   where status = 'queued' and mode = 'digest' and deliver_after <= p_now
     and seen_at is not null and claimed_at is null;

  for r in
    select d.user_id,
           d.company_id,
           count(*)::int as total,
           count(*) filter (where d.category = 'review')::int as review,
           count(*) filter (where d.category = 'declined')::int as declined,
           count(*) filter (where d.category = 'questions')::int as questions,
           coalesce(sum(case when d.category = 'messages'
                             then case when d.meta ->> 'count' ~ '^[0-9]+$' then (d.meta ->> 'count')::int else 1 end
                        end), 0)::int as messages,
           count(*) filter (where d.category = 'unseen')::int as unseen,
           count(*) filter (where d.category = 'overdue')::int as overdue,
           count(*) filter (where d.category = 'team')::int as team,
           count(*) filter (where d.category = 'secretary')::int as secretary,
           count(*) filter (where d.category = 'calendar')::int as calendar,
           count(*) filter (where d.category = 'shop')::int as shop,
           count(*) filter (where d.category not in ('review', 'declined', 'questions', 'messages', 'unseen',
                                                     'overdue', 'team', 'secretary', 'calendar', 'shop')
                               or d.category is null)::int as other,
           bool_or(d.held = 'quiet') as quiet,
           bool_or(d.held = 'meeting') as meeting
      from notification_deliveries d
     where d.status = 'queued' and d.mode = 'digest' and d.deliver_after <= p_now and d.claimed_at is null
     group by d.user_id, d.company_id
  loop
    if r.total = 1 then
      -- one word needs no summary: it goes out as itself, with its own text and link
      update notification_deliveries
         set mode = 'now', deliver_after = p_now
       where user_id = r.user_id and status = 'queued' and mode = 'digest'
         and deliver_after <= p_now and claimed_at is null;
      v_count := v_count + 1;
      continue;
    end if;

    v_title := case when r.quiet then 'Пока вы отдыхали'
                    when r.meeting then 'Пока вы были на встрече'
                    else 'Сводка' end;
    v_body := concat_ws(' · ',
      case when r.review > 0 then r.review || ' на приёмку' end,
      case when r.declined > 0 then ru_plural(r.declined, 'отказ', 'отказа', 'отказов') end,
      case when r.questions > 0 then ru_plural(r.questions, 'вопрос', 'вопроса', 'вопросов') end,
      case when r.messages > 0 then ru_plural(r.messages, 'сообщение', 'сообщения', 'сообщений') end,
      case when r.unseen > 0 then 'не приняли ' || ru_plural(r.unseen, 'задачу', 'задачи', 'задач') end,
      case when r.overdue > 0 then ru_plural(r.overdue, 'просрочка', 'просрочки', 'просрочек') end,
      case when r.team > 0 then 'без уведомлений: ' || r.team end,
      case when r.secretary > 0 then r.secretary || ' от секретаря' end,
      case when r.calendar > 0 then r.calendar || ' в календаре' end,
      case when r.shop > 0 then ru_plural(r.shop, 'заказ', 'заказа', 'заказов') end,
      case when r.other > 0 then 'ещё ' || r.other end);
    -- D-224: the departments are quiet for the director but for one line — what is late past the
    -- company's threshold — once a day: in his first digest of the Aqtobe day that has it to say.
    -- That digest carries the day in meta.departments_day; a digest of a head says nothing of it
    v_line := null;
    if exists (select 1 from profiles p where p.id = r.user_id and p.role = 'director')
       and not exists (select 1 from notification_deliveries s
                        where s.user_id = r.user_id and s.event_kind = 'digest'
                          and s.meta ->> 'departments_day' = v_today) then
      v_line := departments_stale_line(r.company_id, p_now);
    end if;
    v_body := concat_ws(E'\n', nullif(v_body, ''), v_line);

    insert into notification_deliveries (company_id, user_id, event_kind, meta)
    values (r.company_id, r.user_id, 'digest',
            jsonb_build_object('title', v_title, 'body', v_body, 'url', '/pulse', 'tag', 'digest')
              || case when v_line is not null then jsonb_build_object('departments_day', v_today)
                      else '{}'::jsonb end)
    returning id into v_id;

    update notification_deliveries
       set status = 'sent', sent_at = p_now, digest_id = v_id
     where user_id = r.user_id and status = 'queued' and mode = 'digest'
       and deliver_after <= p_now and claimed_at is null;
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$fn$;

-- ---------------------------------------------------------------------------
-- 1f. director_day_summaries_due — body of 20261129120000_department_alerts.sql:731; one statement
-- added: the lock, before anything is read
-- ---------------------------------------------------------------------------
create or replace function director_day_summaries_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  r         record;
  v_count   int := 0;
  v_local   timestamp := p_now at time zone 'Asia/Aqtobe';
  v_day     timestamptz := date_trunc('day', v_local) at time zone 'Asia/Aqtobe';
  v_start   timestamp;
  v_body    text;
  v_done    int;
  v_review  int;
  v_work    int;
  v_waiting int;
  v_late    int;
begin
  -- one sweep at a time (see the header): a second one waits here, then reads what the first queued
  perform pg_advisory_xact_lock(hashtextextended('sweep:director_day_summaries_due', 0));
  for r in
    select p.id, p.company_id, notify_prefs_of(p.id) ->> 'day_summary_at' as at
      from profiles p
     where p.role = 'director' and p.is_active
  loop
    continue when r.at is null or r.at !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$';
    v_start := date_trunc('day', v_local) + r.at::time;
    -- at the director's time, and not hours later after a dead tick
    continue when v_local < v_start or v_local >= v_start + interval '3 hours';
    continue when exists (
      select 1 from notification_deliveries s
       where s.user_id = r.id and s.event_kind = 'day_summary' and s.created_at >= v_day);

    select count(*) filter (where t.status = 'done' and t.closed_at >= v_day),
           count(*) filter (where t.status = 'pending_review'),
           count(*) filter (where t.status in ('sent', 'accepted', 'in_progress', 'rework')),
           count(*) filter (where t.status = 'sent'),
           count(*) filter (where t.status in ('sent', 'accepted', 'in_progress', 'rework')
                              and t.deadline is not null and t.deadline < p_now)
      into v_done, v_review, v_work, v_waiting, v_late
      from tasks t
     where t.author_id = r.id
       -- D-224: the director's lane — his own tasks are never a department's
       and t.department_id is null;

    v_body := concat_ws(' · ',
      case when v_done > 0 then 'принято ' || v_done end,
      case when v_review > 0 then 'на приёмке ' || v_review end,
      case when v_work > 0 then 'в работе ' || v_work end,
      case when v_waiting > 0 then 'не приняты ' || v_waiting end,
      case when v_late > 0 then 'просрочено ' || v_late end);

    insert into notification_deliveries (company_id, user_id, event_kind, meta)
    values (r.company_id, r.id, 'day_summary',
            jsonb_build_object('title', 'Итог дня',
                               -- D-224: and one line about the departments, when something there is late
                               'body', concat_ws(E'\n', coalesce(nullif(v_body, ''), 'Сегодня без задач в работе'),
                                                 departments_stale_line(r.company_id, p_now)),
                               'url', '/sent', 'tag', 'day-summary'));
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$fn$;

-- ---------------------------------------------------------------------------
-- 2. «Сдайте отчёт за день»: one a person a day, held by a key
-- ---------------------------------------------------------------------------
create unique index if not exists notification_deliveries_daily_report_remind_key
  on notification_deliveries (user_id, (meta ->> 'date'))
  where event_kind = 'daily_report_remind';

-- daily_report_reminders_due — body of 20261125120000_daily_report_checks.sql:567; one clause added:
-- `on conflict … do nothing` on the key above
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
  insert into notification_deliveries (company_id, user_id, event_kind, meta, deliver_after)
  select p.company_id, p.id, 'daily_report_remind',
         jsonb_build_object(
           'title', 'Сдайте отчёт за день',
           'body', 'Что сделали сегодня — одной строкой; задачи дня уже в отчёте',
           'url', '/report',
           'tag', 'daily-report:' || v_day,
           'date', v_day),
         coalesce(next_delivery_slot(p.company_id, p_now), p_now)
    from companies c
    join profiles p
      on p.company_id = c.id and p.is_active and team_role(p.role) and p.availability = 'active'
     and p.created_at < v_end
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

-- remind_daily_report — body of 20261202120000_head_reports.sql:650; its insert does nothing on the
-- key above and then answers `already`, as for a reminder found by its check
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

-- ---------------------------------------------------------------------------
-- 3. notify_outbox_message — body of 20261129110000_department_tasks.sql:1500; one condition added to
-- the fold: the queued row is not claimed by the sender yet
-- ---------------------------------------------------------------------------
create or replace function notify_outbox_message() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_task     tasks%rowtype;
  v_sender   text;
  v_words    text;
  v_title    text;
  v_question boolean := coalesce((new.meta->>'is_question')::boolean, false);
  v_request  boolean := coalesce((new.meta->>'time_request')::boolean, false);
  v_person   uuid;
begin
  -- status lines and system notes are not words of the conversation
  if new.type not in ('text', 'voice', 'photo') then
    return new;
  end if;
  -- these have a push of their own — declined / rework / pending_review / task_sent
  if coalesce((new.meta->>'decline_reason')::boolean, false)
     or coalesce((new.meta->>'rework_comment')::boolean, false)
     or coalesce((new.meta->>'report')::boolean, false)
     or coalesce((new.meta->>'handoff_note')::boolean, false) then
    return new;
  end if;

  select * into v_task from tasks t where t.id = new.task_id;
  if v_task.id is null then
    return new;
  end if;

  select case when p.role = 'director' then 'Директор'
              else nullif(split_part(coalesce(p.full_name, ''), ' ', 1), '') end
    into v_sender
    from profiles p where p.id = new.sender_id;
  v_sender := coalesce(v_sender, 'Сообщение');

  v_words := case
    when v_request then '«' || left(v_task.title, 60) || '» · ' || left(regexp_replace(coalesce(new.content, ''), '^Прошу срок ', ''), 100)
    when new.type = 'photo' then 'Фото' || case when coalesce(new.content, '') <> '' then ': ' || left(new.content, 100) else '' end
    when new.type = 'voice' then 'Голосовое' || case when coalesce(new.content, '') <> '' then ': ' || left(new.content, 100) else '' end
    else left(coalesce(new.content, ''), 120)
  end;

  v_title := case
    when v_request then 'Просит срок · ' || v_sender
    when v_question then 'Вопрос по «' || left(v_task.title, 60) || '»'
    else v_sender || ' · «' || left(v_task.title, 60) || '»'
  end;

  -- everybody in the thread but the one who wrote: the one who runs the task (task_owner, D-222)
  -- and the assignee
  for v_person in
    select distinct person
      from unnest(array[task_owner(v_task), v_task.assignee_id]) as person
     where person is not null and person <> new.sender_id
  loop
    -- still queued? then this is the same buzz — fold the new words into it; a request for
    -- time is a decision to make, never folded into chat
    if not v_request then
      update notification_deliveries d
         set meta = d.meta || jsonb_build_object(
               'count', coalesce((d.meta->>'count')::int, 1) + 1,
               'title', v_title,
               'body', (coalesce((d.meta->>'count')::int, 1) + 1)::text || ' '
                       || case when coalesce((d.meta->>'count')::int, 1) + 1 between 2 and 4
                               then 'новых сообщения' else 'новых сообщений' end
                       || ' · ' || v_words,
               'last_seq', new.seq,
               'message_id', new.id)
       where d.user_id = v_person
         and d.task_id = v_task.id
         and d.event_kind = 'message'
         and d.status = 'queued'
         -- a row the sender has claimed is on its way: the new words get a row of their own
         and d.claimed_at is null
         and coalesce(d.meta->>'time_request', 'false') <> 'true';
    end if;

    if v_request or not found then
      insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta)
      values (new.company_id, v_person, v_task.id, 'message',
              jsonb_build_object(
                'title', v_title,
                'body', v_words,
                'url', '/tasks/' || v_task.id,
                -- one notification per task on the phone: a new word replaces the old bubble
                'tag', 'task:' || v_task.id,
                'count', 1,
                'last_seq', new.seq,
                'message_id', new.id,
                -- the director files a request under «Вопросы» (delivery_category)
                'is_question', v_question or v_request,
                'time_request', v_request));
    end if;
  end loop;

  return new;
end
$fn$;

-- ---------------------------------------------------------------------------
-- 4. nudge_task — body of 20261129110000_department_tasks.sql:1237; the task row it reads is taken
-- `for update`
-- ---------------------------------------------------------------------------
create or replace function nudge_task(
  task_id uuid,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid    uuid := client_request_id;
  v_task    tasks%rowtype;
  v_company uuid := auth_company_id();
  v_user    uuid := auth.uid();
  v_result  jsonb;
  v_last    timestamptz;
  v_after   timestamptz;
  v_slot    timestamptz;
  v_title   text;
  -- the words say who reminds (D-222): a manager on his department's task, the director on any
  v_who     text := case when auth_role() = 'manager' then 'Руководитель' else 'Директор' end;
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

  -- two taps at once (two keys) take turns on the task: the second reads the first one's reminder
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

  -- one reminder per half hour: a second tap is a receipt, not a second buzz
  select max(m.created_at) into v_last
    from task_messages m
   where m.task_id = v_task.id and m.meta->>'nudge' = 'true';
  if v_last is not null and v_last > now() - interval '30 minutes' then
    v_result := jsonb_build_object('task_id', v_task.id, 'too_soon', true, 'last_at', v_last);
  else
    v_slot  := next_delivery_slot(v_company, now());
    v_after := coalesce(v_slot, now());
    v_title := case
      when v_task.status = 'sent' then v_who || ' ждёт: примите задачу'
      when v_task.deadline is not null and v_task.deadline < now() then v_who || ' напоминает · срок прошёл'
      else v_who || ' напоминает'
    end;
    insert into task_messages (company_id, task_id, sender_id, type, content, meta)
    values (v_company, v_task.id, v_user, 'system', v_who || ' напомнил', '{"nudge": true}'::jsonb);
    insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
    values (v_company, v_task.assignee_id, v_task.id, 'task_nudge',
            jsonb_build_object('title', v_title,
                               'body', left(v_task.title, 120)
                                       || case when v_task.deadline > now()
                                               then ' · срок ' || to_char(v_task.deadline at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI')
                                               else '' end,
                               'url', '/tasks/' || v_task.id,
                               'tag', 'task:' || v_task.id),
            v_after);
    v_result := jsonb_build_object('task_id', v_task.id, 'too_soon', false, 'last_at', now(),
                                   'deliver_after', v_slot);
  end if;

  if v_crid is not null then
    update ingest_batches set result = v_result
     where company_id = v_company and ingest_batches.client_request_id = v_crid;
  end if;
  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 5. edit_task — body of 20261129110000_department_tasks.sql:737; two conditions added to its two
-- folds: the first push only while never taken, «Задача изменена» only while unclaimed
-- ---------------------------------------------------------------------------
create or replace function edit_task(
  task_id           uuid,
  new_title         text,
  new_body          text default null,
  new_priority      task_priority default null,
  change_deadline   boolean default false,
  new_deadline      timestamptz default null,
  new_assignee_id   uuid default null,
  note              text default null,
  client_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid      uuid := client_request_id;
  v_task      tasks%rowtype;
  v_company   uuid := auth_company_id();
  v_user      uuid := auth.uid();
  v_result    jsonb;
  v_title     text := btrim(coalesce(new_title, ''));
  v_body      text := nullif(btrim(coalesce(new_body, '')), '');
  v_priority  task_priority;
  v_deadline  timestamptz;
  v_name      text;
  v_new_id    uuid;
  v_text      boolean;
  v_details   boolean;
  v_urgency   boolean;
  v_date      boolean;
  v_parts     text[] := '{}';
  v_line      text;
  v_label     text;
  v_when      text;
  v_request   boolean;
  v_stricter  boolean;
  v_push      text;
  v_due       text;
  v_handoff   text;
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

  -- a subtask's parent is taken before the subtask (a new person goes through task_handover, whose
  -- copy locks the parent): parent → subtask, the order of every path (D-223)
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
  if v_task.status not in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review', 'declined') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if v_title = '' then
    raise exception 'empty_title' using errcode = 'P0001';
  end if;

  v_priority := coalesce(new_priority, v_task.priority);
  v_deadline := case when change_deadline then new_deadline else v_task.deadline end;
  -- the stored words are read as the form shows them: a batch may have kept stray spaces or ''
  v_text     := v_title is distinct from btrim(v_task.title);
  v_details  := v_body is distinct from nullif(btrim(coalesce(v_task.body, '')), '');
  v_urgency  := v_priority is distinct from v_task.priority;
  v_date     := v_deadline is distinct from v_task.deadline;

  -- a deadline that stays as it was is never judged again: an overdue task may still change its words
  if v_date and v_deadline is not null and v_deadline <= now() then
    raise exception 'deadline_in_past' using errcode = 'P0001';
  end if;
  if v_date and v_task.status = 'scheduled' and v_deadline is not null
     and v_task.scheduled_send_at is not null and v_deadline <= v_task.scheduled_send_at then
    raise exception 'deadline_before_send' using errcode = 'P0001';
  end if;

  -- ---- another person ----
  if new_assignee_id is not null and new_assignee_id is distinct from v_task.assignee_id then
    -- handed-in work is judged first: «Принять» or «На доработку», then it may change hands
    if v_task.status = 'pending_review' then
      raise exception 'invalid_transition' using errcode = 'P0001';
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

    if v_task.status = 'scheduled' then
      -- nobody has seen it: the same task simply goes to another person when its time comes
      update tasks
         set assignee_id = new_assignee_id, title = v_title, body = v_body, priority = v_priority, deadline = v_deadline
       where id = v_task.id;
      v_result := jsonb_build_object('task_id', v_task.id, 'assignee', v_name, 'deadline', v_deadline, 'moved', true);
    else
      v_new_id := task_handover(v_task, new_assignee_id, v_name, v_title, v_body, v_priority, v_deadline, note);
      v_result := jsonb_build_object('old_task_id', v_task.id, 'new_task_id', v_new_id, 'assignee', v_name,
                                     'scheduled_send_at', (select t.scheduled_send_at from tasks t where t.id = v_new_id),
                                     'deadline', v_deadline);
    end if;

  -- ---- nothing changed ----
  elsif not (v_text or v_details or v_urgency or v_date) then
    v_result := jsonb_build_object('task_id', v_task.id, 'unchanged', true);

  -- ---- held for later: quietly ----
  elsif v_task.status = 'scheduled' then
    update tasks set title = v_title, body = v_body, priority = v_priority, deadline = v_deadline where id = v_task.id;
    v_result := jsonb_build_object('task_id', v_task.id, 'deadline', v_deadline, 'edited', true);

  -- ---- only the date: «Срок» word for word (a refused task has no «Срок»: the way below) ----
  elsif not (v_text or v_details or v_urgency) and v_task.status <> 'declined' then
    v_result := extend_task_deadline(v_task.id, v_deadline, null) || jsonb_build_object('edited', true);

  -- ---- the words, in place ----
  else
    update tasks set title = v_title, body = v_body, priority = v_priority, deadline = v_deadline where id = v_task.id;

    if v_date then
      -- the deadline as «Срок» says it (extend_task_deadline): a waiting request is answered by it
      update task_messages m
         set meta = m.meta || jsonb_build_object('answered_at', to_jsonb(now()), 'answer', 'changed',
                                                 'final_deadline', v_deadline)
       where m.task_id = v_task.id
         and m.meta->>'time_request' = 'true'
         and m.meta->>'answered_at' is null;
      v_request := found;
      v_stricter := v_deadline is not null and (v_task.deadline is null or v_deadline < v_task.deadline);
      v_when := to_char(v_deadline at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI');
      v_label := case
        when v_deadline is null then 'Срок снят'
        when v_request then 'Новый срок: до ' || v_when
        when v_task.deadline is null then 'Назначен срок: до ' || v_when
        when v_stricter then 'Срок перенесён раньше: до ' || v_when
        else 'Срок продлён до ' || v_when
      end;
      insert into task_messages (company_id, task_id, sender_id, type, content, meta)
      values (v_company, v_task.id, v_user, 'system', v_label,
              jsonb_build_object('deadline_changed', true,
                                 'old_deadline', v_task.deadline,
                                 'new_deadline', v_deadline,
                                 'stricter', v_stricter));
    end if;

    -- one line that says what changed, and what the words were
    if v_text and v_details then
      v_parts := v_parts || 'текст и подробности изменены'::text;
    elsif v_text then
      v_parts := v_parts || 'текст изменён'::text;
    elsif v_details then
      v_parts := v_parts || (case when v_task.body is null then 'добавлены подробности'
                                  when v_body is null then 'подробности убраны'
                                  else 'подробности изменены' end)::text;
    end if;
    if v_urgency then
      v_parts := v_parts || (case when v_priority = 'high' then 'отмечена срочной'
                                  when v_task.priority = 'high' then 'больше не срочная'
                                  else 'срочность изменена' end)::text;
    end if;
    if cardinality(v_parts) > 0 then
      v_line := array_to_string(v_parts, ', ');
      v_line := upper(left(v_line, 1)) || substr(v_line, 2);
      if v_text then
        v_line := v_line || ' · было «' || left(v_task.title, 120)
                  || case when char_length(v_task.title) > 120 then '…' else '' end || '»';
      end if;
      insert into task_messages (company_id, task_id, sender_id, type, content, meta)
      values (v_company, v_task.id, v_user, 'system', v_line,
              jsonb_build_object('task_edited', true,
                                 'old_title', v_task.title, 'new_title', v_title,
                                 'old_body', v_task.body, 'new_body', v_body,
                                 'old_priority', v_task.priority, 'new_priority', v_priority));
    end if;

    -- one push. The task's first push still waiting for the window carries the new words itself,
    -- with the director's word of a handover kept in it (task_handover)
    v_due := case when v_deadline > now() then ' · срок ' || push_when(v_deadline) else '' end;
    select m.content into v_handoff
      from task_messages m
     where m.task_id = v_task.id and m.meta->>'handoff_note' = 'true'
     order by m.seq desc limit 1;
    update notification_deliveries d
       set meta = d.meta || jsonb_build_object('body', left(v_title, 120) || v_due || coalesce(' · ' || left(v_handoff, 90), ''))
     where d.task_id = v_task.id and d.user_id = v_task.assignee_id
       and d.event_kind = 'task_sent' and d.status = 'queued'
       -- a first push the sender has ever taken (claimed now, or tried before) keeps its words: they
       -- are, or may already be, on the person's phone; the change goes into «Задача изменена»
       and d.claimed_at is null and d.attempts = 0;
    if not found then
      v_push := 'Задача изменена'
                || case when not v_date then ''
                        when v_deadline is null then ' · срок снят'
                        else ' · срок ' || push_when(v_deadline) end;
      -- an earlier «изменена» still waiting is rewritten, not chased by a second
      update notification_deliveries d
         set meta = d.meta || jsonb_build_object('title', v_push, 'body', left(v_title, 120))
       where d.task_id = v_task.id and d.user_id = v_task.assignee_id
         and d.event_kind = 'task_edited' and d.status = 'queued'
         -- only while it waits unclaimed: a claimed one is on its way, the change gets a row of its own
         and d.claimed_at is null;
      if not found then
        insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
        values (v_company, v_task.assignee_id, v_task.id, 'task_edited',
                jsonb_build_object('title', v_push, 'body', left(v_title, 120),
                                   'url', '/tasks/' || v_task.id, 'tag', 'task:' || v_task.id),
                coalesce(next_delivery_slot(v_company, now()), now()));
      end if;
    end if;

    v_result := jsonb_build_object('task_id', v_task.id, 'deadline', v_deadline, 'edited', true);
  end if;

  if v_crid is not null then
    update ingest_batches set result = v_result
     where company_id = v_company and ingest_batches.client_request_id = v_crid;
  end if;
  return v_result;
end;
$fn$;

-- tasks_subtasks_follow — body of 20261203100000_department_people_work.sql:568; the same two
-- conditions in the subtask's folds (its trigger stays as it is)
create or replace function tasks_subtasks_follow() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_child    tasks%rowtype;
  v_sender   uuid;
  v_title    text;
  v_body     text;
  v_priority task_priority;
  v_deadline timestamptz;
  v_text     boolean;
  v_details  boolean;
  v_urgency  boolean;
  v_date     boolean;
  v_parts    text[];
  v_line     text;
  v_label    text;
  v_when     text;
  v_request  boolean;
  v_stricter boolean;
  v_push     text;
  v_due      text;
  v_handoff  text;
begin
  if not exists (select 1 from tasks c
                  where c.delegated_from = new.id and c.status not in ('done', 'revoked')) then
    return null;
  end if;

  if new.status in ('done', 'revoked') and old.status is distinct from new.status then
    delete from tasks c where c.delegated_from = new.id and c.status = 'scheduled';
    update tasks c set status = 'revoked'
     where c.delegated_from = new.id and c.status not in ('done', 'revoked');
    return null;
  end if;

  if not (old.title is distinct from new.title or old.body is distinct from new.body
          or old.deadline is distinct from new.deadline or old.priority is distinct from new.priority) then
    return null;
  end if;

  for v_child in
    select * from tasks c
     where c.delegated_from = new.id and c.status not in ('done', 'revoked')
     order by c.created_at
     for update
  loop
    -- only what changed in the parent: what the manager set apart in the subtask otherwise stays
    v_title    := case when old.title    is distinct from new.title    then new.title    else v_child.title    end;
    v_body     := case when old.body     is distinct from new.body     then new.body     else v_child.body     end;
    v_priority := case when old.priority is distinct from new.priority then new.priority else v_child.priority end;
    -- the deadline (D-242): a subtask that kept the order's date follows it, wherever it goes; one the
    -- head set earlier keeps its own date while that is no later than the order's new one, and is
    -- pulled in to it otherwise. Work already handed in keeps the date it was handed in against
    v_deadline := case
                    when old.deadline is not distinct from new.deadline then v_child.deadline
                    when v_child.status = 'pending_review' then v_child.deadline
                    when v_child.deadline is not distinct from old.deadline then new.deadline
                    when new.deadline is not null
                         and (v_child.deadline is null or v_child.deadline > new.deadline) then new.deadline
                    else v_child.deadline
                  end;
    v_text     := v_title    is distinct from v_child.title;
    v_details  := v_body     is distinct from v_child.body;
    v_urgency  := v_priority is distinct from v_child.priority;
    v_date     := v_deadline is distinct from v_child.deadline;
    continue when not (v_text or v_details or v_urgency or v_date);

    update tasks c
       set title = v_title, body = v_body, priority = v_priority, deadline = v_deadline
     where c.id = v_child.id;

    -- held for later: nobody has seen it yet
    continue when v_child.status = 'scheduled';

    v_sender := coalesce(auth.uid(), v_child.author_id);

    if v_date then
      update task_messages m
         set meta = m.meta || jsonb_build_object('answered_at', to_jsonb(now()), 'answer', 'changed',
                                                 'final_deadline', v_deadline)
       where m.task_id = v_child.id
         and m.meta->>'time_request' = 'true'
         and m.meta->>'answered_at' is null;
      v_request := found;
      v_stricter := v_deadline is not null and (v_child.deadline is null or v_deadline < v_child.deadline);
      v_when := to_char(v_deadline at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI');
      v_label := case
        when v_deadline is null then 'Срок снят'
        when v_request then 'Новый срок: до ' || v_when
        when v_child.deadline is null then 'Назначен срок: до ' || v_when
        when v_stricter then 'Срок перенесён раньше: до ' || v_when
        else 'Срок продлён до ' || v_when
      end;
      insert into task_messages (company_id, task_id, sender_id, type, content, meta)
      values (v_child.company_id, v_child.id, v_sender, 'system', v_label,
              jsonb_build_object('deadline_changed', true,
                                 'old_deadline', v_child.deadline,
                                 'new_deadline', v_deadline,
                                 'stricter', v_stricter));
    end if;

    v_parts := '{}';
    if v_text and v_details then
      v_parts := v_parts || 'текст и подробности изменены'::text;
    elsif v_text then
      v_parts := v_parts || 'текст изменён'::text;
    elsif v_details then
      v_parts := v_parts || (case when v_child.body is null then 'добавлены подробности'
                                  when v_body is null then 'подробности убраны'
                                  else 'подробности изменены' end)::text;
    end if;
    if v_urgency then
      v_parts := v_parts || (case when v_priority = 'high' then 'отмечена срочной'
                                  when v_child.priority = 'high' then 'больше не срочная'
                                  else 'срочность изменена' end)::text;
    end if;
    if cardinality(v_parts) > 0 then
      v_line := array_to_string(v_parts, ', ');
      v_line := upper(left(v_line, 1)) || substr(v_line, 2);
      if v_text then
        v_line := v_line || ' · было «' || left(v_child.title, 120)
                  || case when char_length(v_child.title) > 120 then '…' else '' end || '»';
      end if;
      insert into task_messages (company_id, task_id, sender_id, type, content, meta)
      values (v_child.company_id, v_child.id, v_sender, 'system', v_line,
              jsonb_build_object('task_edited', true,
                                 'old_title', v_child.title, 'new_title', v_title,
                                 'old_body', v_child.body, 'new_body', v_body,
                                 'old_priority', v_child.priority, 'new_priority', v_priority));
    end if;

    -- one push to the subtask's person
    v_due := case when v_deadline > now() then ' · срок ' || push_when(v_deadline) else '' end;
    v_handoff := null;
    select m.content into v_handoff
      from task_messages m
     where m.task_id = v_child.id and m.meta->>'handoff_note' = 'true'
     order by m.seq desc limit 1;
    update notification_deliveries d
       set meta = d.meta || jsonb_build_object('body', left(v_title, 120) || v_due || coalesce(' · ' || left(v_handoff, 90), ''))
     where d.task_id = v_child.id and d.user_id = v_child.assignee_id
       and d.event_kind = 'task_sent' and d.status = 'queued'
       -- a first push the sender has ever taken (claimed now, or tried before) keeps its words: they
       -- are, or may already be, on the person's phone; the change goes into «Задача изменена»
       and d.claimed_at is null and d.attempts = 0;
    if not found then
      v_push := 'Задача изменена'
                || case when not v_date then ''
                        when v_deadline is null then ' · срок снят'
                        else ' · срок ' || push_when(v_deadline) end;
      update notification_deliveries d
         set meta = d.meta || jsonb_build_object('title', v_push, 'body', left(v_title, 120))
       where d.task_id = v_child.id and d.user_id = v_child.assignee_id
         and d.event_kind = 'task_edited' and d.status = 'queued'
         -- only while it waits unclaimed: a claimed one is on its way, the change gets a row of its own
         and d.claimed_at is null;
      if not found then
        insert into notification_deliveries (company_id, user_id, task_id, event_kind, meta, deliver_after)
        values (v_child.company_id, v_child.assignee_id, v_child.id, 'task_edited',
                jsonb_build_object('title', v_push, 'body', left(v_title, 120),
                                   'url', '/tasks/' || v_child.id, 'tag', 'task:' || v_child.id),
                coalesce(next_delivery_slot(v_child.company_id, now()), now()));
      end if;
    end if;
  end loop;

  return null;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- Grants: as they were — the ticks are the sweep's only (create or replace keeps them; said again)
-- ---------------------------------------------------------------------------
revoke execute on function overdue_alerts_due(timestamptz) from public, anon, authenticated;
revoke execute on function deadline_reminders_due(timestamptz) from public, anon, authenticated;
revoke execute on function unseen_task_alerts_due(timestamptz) from public, anon, authenticated;
revoke execute on function team_channel_alerts_due(timestamptz) from public, anon, authenticated;
revoke execute on function director_digests_due(timestamptz) from public, anon, authenticated;
revoke execute on function daily_report_reminders_due(timestamptz) from public, anon, authenticated;
grant execute on function overdue_alerts_due(timestamptz) to service_role;
grant execute on function deadline_reminders_due(timestamptz) to service_role;
grant execute on function unseen_task_alerts_due(timestamptz) to service_role;
grant execute on function team_channel_alerts_due(timestamptz) to service_role;
grant execute on function director_digests_due(timestamptz) to service_role;
grant execute on function daily_report_reminders_due(timestamptz) to service_role;
revoke execute on function director_day_summaries_due(timestamptz) from public, anon, authenticated;
grant execute on function director_day_summaries_due(timestamptz) to service_role;
-- the three RPCs stay a signed-in caller's (each checks who calls)
revoke execute on function remind_daily_report(uuid[], uuid) from public, anon;
grant execute on function remind_daily_report(uuid[], uuid) to authenticated, service_role;
revoke execute on function nudge_task(uuid, uuid) from public, anon;
grant execute on function nudge_task(uuid, uuid) to authenticated, service_role;
revoke execute on function edit_task(uuid, text, text, task_priority, boolean, timestamptz, uuid, text, uuid) from public, anon;
grant execute on function edit_task(uuid, text, text, task_priority, boolean, timestamptz, uuid, text, uuid) to authenticated;
-- tasks_subtasks_follow is a trigger's: it never had a grant line, and create or replace keeps its own
