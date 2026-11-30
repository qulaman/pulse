-- Departments and their heads, the noise (D-222, D-224): a head gives tasks to the people of their
-- branch by voice or one line of text, the same parse as the director's; the news of a department
-- task («не принята», «просрочено») goes to whoever runs it, and the director hears only his own
-- lane plus one line about what is late in the departments.
--
-- 1. confirm_voice_batch: the director and a head. A head's batch holds tasks only (`task`,
--    `delegation`); anything else — `forbidden_kind`, checked before a row is written, so a batch is
--    never half applied. A head without a department — `no_department`; the person must be of the
--    head's branch (`subordinates`) — `not_your_person`, after the old `assignee_inactive` (a person
--    of another company is still never told apart from one who left). The task's department is
--    stamped by the insert trigger of 20261129110000_department_tasks.sql, not here.
--    The key and the rows it names are the caller's own (a head and the director share a company):
--    a client_request_id another person of the company used is `forbidden`, not their stored
--    batch; the parse row (ai_logs) and the draft (inbox_items) closed are the caller's only.
--    Body: 20261103094500_rpc_guards.sql:13, changed only where marked «D-222».
-- 2. unseen_task_alerts_due, overdue_alerts_due: the receiver is task_owner(t)
--    (20261129110000_department_tasks.sql) while active and a director or a head — the director
--    for his lane, for a department task the nearest working head up the tree from its department,
--    and with nobody there the director. A director's own rules as before; a head has none yet —
--    the defaults (notify_prefs_defaults).
--    A head has no digest and no quiet hours of his own, so «Просрочено» to a head waits for the
--    company's delivery window (principle 8) instead of waking him at night.
--    Bodies: 20260924160000_push_followups.sql:73 and 20260926120000_task_lifecycle.sql:842.
-- 3. settings.departments.overdue_days — 0..14, 2 by default, 0 = never mentioned; lib/settings.ts
--    holds the same rule (anything else reads as 2). update_company_settings already keeps every
--    key but `dev_tools`, so it is not touched. Working days are the daily report's calendar —
--    daily_report_workday(): the company's working weekdays and holidays. That helper does not
--    look at whether the reports are switched on, so the departments' count works with the
--    reports off as well.
--    «Late by N working days» = the working days that passed whole between the deadline's day and
--    today (both excluded). A Monday deadline is late by two working days on Thursday — «больше
--    двух дней» in plain words; Friday's on Wednesday, the weekend not counted.
-- 4. departments_overview(p_now): per department, its own tasks (tasks.department_id) — open, in
--    work, waiting for the head, overdue, late past the threshold. The director and the secretary
--    see every department of the company, a head the branch under the department they run, anybody
--    else nothing; departments without tasks come with zeros.
-- 5. director_digests_due, director_day_summaries_due: one more line «В отделах: 2 просрочены
--    больше 2 дней» when something in the company's departments is late past the threshold; the
--    rest of the words stay. «Итог дня» says it every time (it is once a day anyway); the digests —
--    once per director and Aqtobe day, in the first one that has it to say: that digest's
--    meta.departments_day holds the day, and a later digest of the same day sees it. The day summary counted the director's own tasks by author — that is
--    his lane (a department task is never authored by the director), now said in so many words.
--    Bodies: 20260924160000_push_followups.sql:173 and :258.
-- Signatures of the old functions stay, so `create or replace` keeps their grants.

-- ---------------------------------------------------------------------------
-- 1. confirm_voice_batch: a head gives tasks to the people of the branch
-- ---------------------------------------------------------------------------
create or replace function confirm_voice_batch(
  payload jsonb,
  client_request_id uuid,
  p_now timestamptz default now()
) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_crid       uuid := client_request_id;   -- the parameter shadows a column name
  v_company    uuid;
  v_user       uuid := auth.uid();
  v_role       text := coalesce(auth_role(), '');   -- D-222
  v_result     jsonb;
  v_window     jsonb;
  v_from       time;
  v_to         time;
  v_local      timestamp;                   -- p_now seen from Asia/Aqtobe
  v_quiet      boolean;
  v_force      boolean := coalesce((payload->>'force_now')::boolean, false);
  v_window_at  timestamptz;                 -- next start of the delivery window
  v_entity     jsonb;
  v_kind       text;
  v_groups     jsonb := '{}'::jsonb;               -- entity group key -> generated uuid
  v_gkey       text;
  v_group      uuid;
  v_assignee   uuid;
  v_status     task_status;
  v_send_at    timestamptz;
  v_id         uuid;
  v_task_ids   uuid[] := '{}'::uuid[];
  v_ann_ids    uuid[] := '{}'::uuid[];
  v_rem_ids    uuid[] := '{}'::uuid[];
  v_rec_ids    uuid[] := '{}'::uuid[];
  v_note_ids   uuid[] := '{}'::uuid[];
  v_event_ids  uuid[] := '{}'::uuid[];
  v_starts     timestamptz;                 -- when the meeting begins
  v_ends       timestamptz;
  v_pid        uuid;                        -- one participant of it
  v_point_ids  uuid[] := '{}'::uuid[];
  v_settings   jsonb;
  v_points_on  boolean;
  v_amount     int;
  v_skipped    jsonb := '[]'::jsonb;
  v_scheduled  boolean := false;
  v_inbox      uuid := nullif(payload->>'inbox_id', '')::uuid;
  v_note       uuid := nullif(payload->>'note_id', '')::uuid;   -- the note this batch came from
  v_every      text;                        -- a rule's step (D-148)
  v_repeat     text;                        -- a meeting's step (D-148)
  v_start_at   timestamp;                   -- the meeting's start on the Aqtobe clock
  v_rule       uuid;
begin
  -- D-222: the director and a head of a department
  if v_role not in ('director', 'manager') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  v_company := auth_company_id();

  -- D-222: a head gives tasks to the people of the branch and nothing else (no announcements,
  -- meetings, repeats, points or notes). Checked over the whole batch before a row is written:
  -- one forbidden card refuses the batch, it is never half saved.
  if v_role = 'manager' then
    if exists (select 1 from jsonb_array_elements(coalesce(payload->'confirmed_entities', '[]'::jsonb)) e
                where coalesce(e.value->>'kind', '') not in ('task', 'delegation')) then
      raise exception 'forbidden_kind' using errcode = 'P0001';
    end if;
    if not exists (select 1 from departments d where d.head_id = v_user and d.company_id = v_company) then
      raise exception 'no_department' using errcode = 'P0001';
    end if;
  end if;

  -- 1. idempotency: a duplicate returns the stored result and creates nothing
  insert into ingest_batches (company_id, user_id, client_request_id, result)
  values (v_company, v_user, v_crid, '{}'::jsonb)
  on conflict on constraint ingest_batches_company_request_key do nothing;

  if not found then
    -- D-222: the key is the caller's own — somebody else's key of the company is refused, never
    -- answered with that person's stored batch (and never taken for a batch that was not saved)
    select b.result into v_result
      from ingest_batches b
     where b.company_id = v_company and b.client_request_id = v_crid and b.user_id = v_user;
    if not found then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;
    return coalesce(v_result, '{}'::jsonb) || jsonb_build_object('duplicate', true);
  end if;

  -- 2. quiet hours (D-38): outside the delivery window tasks wait for its start
  select c.settings into v_settings from companies c where c.id = v_company;
  v_window    := coalesce(v_settings->'delivery_window', '{"from":"08:00","to":"21:00"}'::jsonb);
  v_points_on := coalesce((v_settings->>'points_enabled')::boolean, false);

  v_from  := coalesce(v_window->>'from', '08:00')::time;
  v_to    := coalesce(v_window->>'to',   '21:00')::time;
  v_local := p_now at time zone 'Asia/Aqtobe';
  v_quiet := not (v_local::time >= v_from and v_local::time < v_to);

  if v_quiet then
    if v_local::time < v_from then
      v_window_at := (v_local::date + v_from) at time zone 'Asia/Aqtobe';
    else
      v_window_at := ((v_local::date + 1) + v_from) at time zone 'Asia/Aqtobe';
    end if;
  end if;

  -- 3. entities: only what the director confirmed on /confirm
  for v_entity in
    select value from jsonb_array_elements(coalesce(payload->'confirmed_entities', '[]'::jsonb))
  loop
    v_kind := v_entity->>'kind';

    if v_kind in ('task', 'delegation') then
      v_assignee := nullif(v_entity->>'assignee_id', '')::uuid;
      if v_assignee is null then
        raise exception 'assignee_required' using errcode = 'P0001';
      end if;
      -- the route checks this too, but the RPC is callable through PostgREST: the guard lives here
      -- (tasks.assignee_id is a bare FK to profiles, it does not hold the company)
      if not exists (select 1 from profiles p where p.id = v_assignee and p.company_id = v_company and p.is_active and p.role <> 'tv') then
        raise exception 'assignee_inactive' using errcode = 'P0001';
      end if;
      -- D-222: a head's person is one of the branch; the insert trigger checks it again and stamps
      -- the department, this answers first with the code the route words
      if v_role = 'manager' and not exists (select 1 from subordinates(v_user) s where s = v_assignee) then
        raise exception 'not_your_person' using errcode = 'P0001';
      end if;

      -- one spoken phrase for several people = N copies sharing a group_id (D-02)
      v_group := null;
      v_gkey  := nullif(v_entity->>'group_id', '');
      if v_gkey is not null then
        if v_groups ? v_gkey then
          v_group := (v_groups->>v_gkey)::uuid;
        else
          v_group  := gen_random_uuid();
          v_groups := v_groups || jsonb_build_object(v_gkey, v_group::text);
        end if;
      end if;

      v_send_at := nullif(v_entity->>'scheduled_send_at', '')::timestamptz;
      if v_send_at is not null then
        v_status := 'scheduled';                       -- explicit "отправь утром"
      elsif v_quiet and not v_force then
        v_status  := 'scheduled';
        v_send_at := v_window_at;
      else
        v_status := 'sent';
      end if;
      v_scheduled := v_scheduled or v_status = 'scheduled';

      insert into tasks (
        company_id, author_id, assignee_id, group_id, title, body, deadline,
        priority, status, source, source_audio_path, source_transcript, scheduled_send_at
      ) values (
        v_company, v_user, v_assignee, v_group,
        v_entity->>'title',
        case when v_kind = 'delegation' then v_entity->>'note' else v_entity->>'body' end,
        nullif(v_entity->>'deadline_iso', '')::timestamptz,
        coalesce(nullif(v_entity->>'priority', '')::task_priority, 'normal'),
        v_status,
        nullif(payload->>'source', '')::ai_source,
        nullif(payload->>'audio_path', ''),
        nullif(payload->>'transcript', ''),
        v_send_at
      ) returning id into v_id;
      v_task_ids := v_task_ids || v_id;

    elsif v_kind = 'announcement' then
      insert into announcements (company_id, author_id, audio_path, transcript)
      values (v_company, v_user, nullif(payload->>'audio_path', ''), v_entity->>'text')
      returning id into v_id;
      v_ann_ids := v_ann_ids || v_id;

    elsif v_kind = 'reminder' then
      -- «напомни мне …» is a note with a time (D-95): the director sees it in «Заметки»,
      -- moves or drops it there, and notes_due_reminders sends it when the time comes
      insert into notes (company_id, user_id, text, raw_transcript, audio_path, inbox_item_id, remind_at)
      values (v_company, v_user, v_entity->>'text', payload->>'transcript',
              nullif(payload->>'audio_path', ''), v_inbox,
              nullif(v_entity->>'remind_at_iso', '')::timestamptz)
      returning id into v_id;
      v_rem_ids := v_rem_ids || v_id;

    elsif v_kind = 'event' then
      -- a meeting without a time is not a meeting: /confirm keeps such a card blocked
      v_starts := nullif(v_entity->>'starts_at_iso', '')::timestamptz;
      if v_starts is null then
        raise exception 'event_time_required' using errcode = 'P0001';
      end if;
      v_ends := nullif(v_entity->>'ends_at_iso', '')::timestamptz;
      insert into events (company_id, author_id, title, body, location, starts_at, ends_at,
                          remind_before_min, everyone, audio_path, source_transcript, inbox_item_id)
      values (v_company, v_user, v_entity->>'title', v_entity->>'body', v_entity->>'location',
              v_starts, v_ends,
              coalesce((v_entity->>'remind_before_min')::int, 30),
              coalesce((v_entity->>'everyone')::boolean, false),
              nullif(payload->>'audio_path', ''), nullif(payload->>'transcript', ''), v_inbox)
      returning id into v_id;
      v_event_ids := v_event_ids || v_id;
      -- the author is always in, and always going
      insert into event_participants (event_id, user_id, status, responded_at)
      values (v_id, v_user, 'going', p_now);
      if coalesce((v_entity->>'everyone')::boolean, false) then
        insert into event_participants (event_id, user_id)
        select v_id, p.id from profiles p
         where p.company_id = v_company and p.is_active and p.role <> 'tv' and p.id <> v_user
        on conflict do nothing;
      else
        for v_pid in
          select value::uuid from jsonb_array_elements_text(coalesce(v_entity->'participant_ids', '[]'::jsonb))
        loop
          -- somebody else's company or an inactive person is skipped silently (D-56: ids are the server's)
          insert into event_participants (event_id, user_id)
          select v_id, p.id from profiles p
           where p.id = v_pid and p.company_id = v_company and p.is_active and p.role <> 'tv' and p.id <> v_user
          on conflict do nothing;
        end loop;
      end if;

      -- a series (D-148): this meeting is its first; the next is made as this one begins
      v_repeat := coalesce(nullif(v_entity->>'repeat', ''), 'none');
      if v_repeat in ('day', 'workday', 'week', 'biweek', 'month') then
        v_start_at := v_starts at time zone 'Asia/Aqtobe';
        insert into recurrence_rules (
          company_id, author_id, assignee_id, target, title, body, every, interval_n, weekdays, month_day,
          at_time, duration_min, location, remind_before_min, everyone, participant_ids,
          source_audio_path, source_transcript, anchor_on, last_on, is_active
        ) values (
          v_company, v_user, null, 'event', v_entity->>'title', v_entity->>'body',
          case v_repeat when 'biweek' then 'week' else v_repeat end,
          case v_repeat when 'biweek' then 2 else 1 end,
          case when v_repeat in ('week', 'biweek') then array[extract(isodow from v_start_at)::int] else '{}'::int[] end,
          case when v_repeat = 'month' then extract(day from v_start_at)::int else 0 end,
          v_start_at::time,
          case when v_ends > v_starts
               then least(greatest(round(extract(epoch from (v_ends - v_starts)) / 60)::int, 1), 1440) end,
          v_entity->>'location',
          coalesce((v_entity->>'remind_before_min')::int, 30),
          coalesce((v_entity->>'everyone')::boolean, false),
          coalesce((select array_agg(p.id) from profiles p
                     where p.company_id = v_company
                       and p.id::text in (select jsonb_array_elements_text(coalesce(v_entity->'participant_ids', '[]'::jsonb)))),
                   '{}'::uuid[]),
          nullif(payload->>'audio_path', ''), nullif(payload->>'transcript', ''),
          v_start_at::date, v_start_at::date, true
        ) returning id into v_rule;
        update events set recurrence_rule_id = v_rule, recurrence_on = v_start_at::date where id = v_id;
        v_rec_ids := v_rec_ids || v_rule;
      end if;

    elsif v_kind = 'note' then
      -- a thought of the director: no assignee, no deadline, nobody else ever reads it
      insert into notes (company_id, user_id, text, raw_transcript, audio_path, inbox_item_id)
      values (v_company, v_user, v_entity->>'text', payload->>'transcript',
              nullif(payload->>'audio_path', ''), v_inbox)
      returning id into v_id;
      v_note_ids := v_note_ids || v_id;

    elsif v_kind = 'recurrence' then
      -- a repeating order (D-148): the fields the parser named; the trigger finds its first day
      v_assignee := nullif(v_entity->>'assignee_id', '')::uuid;
      if v_assignee is null then
        raise exception 'assignee_required' using errcode = 'P0001';
      end if;
      -- every task the rule makes goes to this person: the same guard as a task, here and not only in the route
      if not exists (select 1 from profiles p where p.id = v_assignee and p.company_id = v_company and p.is_active and p.role <> 'tv') then
        raise exception 'assignee_inactive' using errcode = 'P0001';
      end if;
      v_every := coalesce(nullif(v_entity->>'every', ''), 'week');
      if v_every not in ('day', 'workday', 'week', 'month') then
        v_every := 'week';
      end if;
      insert into recurrence_rules (
        company_id, author_id, assignee_id, target, title, body, priority, every, interval_n,
        weekdays, month_day, at_time, source_audio_path, source_transcript, is_active
      ) values (
        v_company, v_user, v_assignee, 'task', v_entity->>'title', null, 'normal', v_every,
        least(greatest(coalesce(round(nullif(v_entity->>'interval', '')::numeric)::int, 1), 1), 12),
        coalesce((select array_agg(round(x::numeric)::int)
                    from jsonb_array_elements_text(coalesce(v_entity->'weekdays', '[]'::jsonb)) x), '{}'::int[]),
        least(greatest(coalesce(round(nullif(v_entity->>'month_day', '')::numeric)::int, 0), 0), 31),
        coalesce(nullif(v_entity->>'due_time', '')::time, '18:00'::time),
        nullif(payload->>'audio_path', ''), nullif(payload->>'transcript', ''), true
      ) returning id into v_id;
      v_rec_ids := v_rec_ids || v_id;

    elsif v_kind = 'points' then
      -- off by default for the pilot (G.22); the director switches them on in settings (D-48)
      v_assignee := nullif(v_entity->>'assignee_id', '')::uuid;
      v_amount   := nullif(v_entity->>'amount', '')::int;
      if not v_points_on then
        v_skipped := v_skipped || jsonb_build_object('kind', v_kind, 'reason', 'points_disabled');
      elsif v_assignee is null then
        raise exception 'assignee_required' using errcode = 'P0001';
      -- the ledger row would land on whatever id came in: the guard lives in the RPC, not only in the route
      elsif not exists (select 1 from profiles p where p.id = v_assignee and p.company_id = v_company and p.is_active and p.role <> 'tv') then
        raise exception 'assignee_inactive' using errcode = 'P0001';
      elsif v_amount is null or v_amount = 0 then
        -- nothing to award or take
        v_skipped := v_skipped || jsonb_build_object('kind', v_kind, 'reason', 'points_blocked');
      else
        -- a minus the director said is a minus (D-137, revises D-30); the person may dispute it (D-133)
        insert into point_transactions (company_id, user_id, amount, reason, source, actor_id)
        values (v_company, v_assignee, v_amount,
                coalesce(nullif(trim(v_entity->>'reason'), ''), case when v_amount < 0 then 'снял директор' else 'от директора' end),
                'manual', v_user)
        returning id into v_id;
        v_point_ids := v_point_ids || v_id;
      end if;

    elsif v_kind = 'query' then
      -- a question is answered by /api/voice/query, nothing is persisted here
      v_skipped := v_skipped || jsonb_build_object('kind', v_kind, 'reason', 'query_not_persisted');

    else
      v_skipped := v_skipped || jsonb_build_object('kind', v_kind, 'reason', 'unknown_kind');
    end if;
  end loop;

  -- 4. the edit ratio metric lands on the parse row of the same batch (D-35)
  update ai_logs l
     set confirmed_entities = payload->'confirmed_entities',
         was_edited         = (payload->>'was_edited')::boolean,
         edit_fields        = case
                                when payload ? 'edit_fields'
                                then (select array_agg(x)
                                        from jsonb_array_elements_text(payload->'edit_fields') x)
                              end
   where l.company_id = v_company
     and l.client_request_id = v_crid
     and l.kind = 'parse'
     and l.user_id = v_user;                         -- D-222: the caller's own parse only

  -- D-222: the caller's own draft only — the director's inbox is not a head's to close
  if v_inbox is not null then
    update inbox_items i set status = 'confirmed'
     where i.id = v_inbox and i.company_id = v_company and i.user_id = v_user;
  end if;

  -- the note this batch was started from becomes 'converted' (D-75 §5); somebody
  -- else's note and a deleted one are silently left alone
  if v_note is not null then
    update notes n
       set converted_task_id         = coalesce(v_task_ids[1], n.converted_task_id),
           converted_announcement_id = coalesce(v_ann_ids[1], n.converted_announcement_id),
           converted_at              = p_now
     where n.id = v_note and n.user_id = v_user and n.deleted_at is null;
  end if;

  v_result := jsonb_build_object(
    'task_ids',        to_jsonb(v_task_ids),
    'announcement_ids', to_jsonb(v_ann_ids),
    'reminder_ids',    to_jsonb(v_rem_ids),
    'recurrence_ids',  to_jsonb(v_rec_ids),
    'note_ids',        to_jsonb(v_note_ids),
    'event_ids',       to_jsonb(v_event_ids),
    'point_ids',       to_jsonb(v_point_ids),
    'skipped',         v_skipped,
    'scheduled',       v_scheduled
  );

  update ingest_batches b set result = v_result
   where b.company_id = v_company and b.client_request_id = v_crid;

  return v_result || jsonb_build_object('duplicate', false);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 2. «Задача не принята» and «Просрочено» go to whoever runs the task
-- ---------------------------------------------------------------------------

-- The rules a receiver of the task signals goes by: a director's own, a head's — the defaults
-- (D-224: nobody tunes a head's pushes yet). Internal, closed to clients.
create or replace function task_signal_prefs(p_user uuid, p_role text) returns jsonb
language sql stable security definer set search_path = public
as $fn$
  select case when p_role = 'director' then notify_prefs_of(p_user) else notify_prefs_defaults() end;
$fn$;

create or replace function unseen_task_alerts_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  v_count int;
begin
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

create or replace function overdue_alerts_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  v_count int;
begin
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
-- 3. settings.departments.overdue_days and the late count
-- ---------------------------------------------------------------------------

-- 0..14 working days, 2 by default; anything else reads as the default, like lib/settings.ts.
-- Nested CASE: the casts run only on a number (the order of AND operands is not guaranteed).
create or replace function departments_overdue_days(p_settings jsonb) returns int
language sql immutable
as $$
  select coalesce(
    case when jsonb_typeof(p_settings -> 'departments' -> 'overdue_days') = 'number' then
      case when (p_settings -> 'departments' ->> 'overdue_days')::numeric between 0 and 14
            and (p_settings -> 'departments' ->> 'overdue_days')::numeric % 1 = 0
           then (p_settings -> 'departments' ->> 'overdue_days')::numeric::int end
    end, 2)
$$;

-- A task is late past the threshold when its deadline's day is earlier than this day: the
-- overdue_days-th working day counted back from yesterday (the daily report's calendar). Then at
-- least overdue_days working days passed whole between the deadline's day and today. Null — nothing
-- is: the threshold is 0, or the calendar has no working day in the last 400 days.
create or replace function departments_stale_before(p_settings jsonb, p_now timestamptz) returns date
language sql stable
as $$
  select case when departments_overdue_days(p_settings) > 0 then (
    select (p_now at time zone 'Asia/Aqtobe')::date - i
      from generate_series(1, 400) i
     where daily_report_workday(p_settings, (p_now at time zone 'Asia/Aqtobe')::date - i)
     order by i
     offset departments_overdue_days(p_settings) - 1
     limit 1) end
$$;

-- «В отделах: 2 просрочены больше 2 дней» — the director's one line about the departments (D-224);
-- null while nothing in them is late past the threshold.
create or replace function departments_stale_line(p_company uuid, p_now timestamptz) returns text
language sql stable security definer set search_path = public
as $$
  select case when s.n > 0 then
    'В отделах: ' || ru_plural(s.n, 'просрочена', 'просрочены', 'просрочены')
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
                 and (t.deadline at time zone 'Asia/Aqtobe')::date < b.before) as n
        from companies c
        -- the threshold's day is worked out once, not once per task
        cross join lateral (select departments_stale_before(c.settings, p_now) as before) b
       where c.id = p_company
    ) s
$$;

-- ---------------------------------------------------------------------------
-- 4. departments_overview
-- ---------------------------------------------------------------------------
create or replace function departments_overview(p_now timestamptz default now())
returns table (department_id uuid, open int, in_work int, waiting int, overdue int, stale int)
language sql stable security definer set search_path = public
as $fn$
  with me as (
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
   group by s.id, cfg.before
   order by s.id;
$fn$;

grant execute on function departments_overview(timestamptz) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. The director's digests: one line about the departments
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
