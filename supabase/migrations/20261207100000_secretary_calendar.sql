-- D-256: the secretary runs the directors' calendar; a meeting may be «Личное».
--
-- The owner (2026-12-07), replacing D-158 §5 («секретарь видит только занят / свободен»):
--   1. a secretary reads the meetings of her company — titles, place, people, answers — and makes,
--      changes, moves and deletes them in a director's name;
--   2. a director may mark a meeting «Личное» (`events.private`): the secretary sees it only as busy
--      time (director_busy, spans without words), the wall never shows it;
--   3. the meeting's author hears of every change the secretary makes: one quiet delivery
--      `event_by_secretary`, no confirmation asked;
--   4. several directors: she runs all their calendars and names whose a new meeting is (`p_for`).
--
-- Rules this file enforces (each is named again where it is written):
--   R1  events_select / can_see_event: a secretary of the company reads every meeting that is not
--       private; a private one only through a seat a director gave her (R13). Directors, authors,
--       participants of any other role — as before, whoever seated them; `tv` reads nothing
--       (event_participants_select follows through can_see_event).
--   R2  events_update stays the director's: the secretary writes only through the functions below.
--       A direct write keeps `set_by` inside the company, like the author.
--   R3  secretary_put_event: a secretary of the company only (anybody else, a NULL role — `forbidden`);
--       `p_for` an active director of her company (else `not_a_director`); the author is that
--       director, `set_by` is her, never private, never a series, never «все» (R14). Idempotent by `p_request_id`, kept
--       in the register of every mutating call (`ingest_batches`, as confirm_voice_batch) apart from
--       the meeting: a repeat returns the first call's meeting and writes nothing; it is refused when
--       the key is another person's (`forbidden`, trg_ingest_batches_owner) and answered
--       `event_not_found` when the meeting is gone (deleted — the key is spent, never a second
--       meeting) or turned private without a director's seat for her (R13), so a replay never shows
--       what she may no longer read.
--   R4  edit_event: one function with `p_private` (the nine-argument form is dropped). The director —
--       as before, plus «Личное» (null = keep). A secretary — a meeting that is not private (a private
--       one answers `event_not_found`, as if absent); any `p_private` from her — `forbidden`, checked
--       before the meeting is looked up. Same validation codes as before.
--   R5  delete_event: the director as before; for a secretary a private meeting is absent (returns,
--       deletes nothing).
--   R6  The notice: a secretary's put, change (anything stored that differs) or delete gives the
--       meeting's author exactly one `event_by_secretary`; a change that changes nothing and a repeat
--       of a put give none; she never gets one herself; the director's own writes give none. It waits
--       for the company delivery window like an invitation (the routing trigger), then the director's
--       own rules for «Календарь» apply; the transport plays it silently (lib/push/policy.ts). It
--       carries her id (`meta.by`) for the count of R12; no client reads it.
--   R7  A private meeting never reaches anybody outside it: the wall (tv_summary, tv_calendar, the
--       «скоро» line of tv_events) skips it. «Личное» of a series lives on its rule
--       (`recurrence_rules.private`): confirm_voice_batch writes it, the director's switch on a meeting
--       of a series — when it moves on that meeting (a form saved with the flag as it was touches
--       nothing) — sets the rule, that meeting and every later meeting of the series (by its day in
--       the series, `recurrence_on`), the next
--       meeting (recurrence_spawn) takes the rule's flag — never another meeting's, so deleting or
--       moving a meeting cannot turn a private series open. A private series' rule is read by a
--       secretary only when she takes part in it — its author, on its list, or in one of its meetings
--       through a director's seat (recurrence_rules_select, R13). No rule needs filling:
--       `events.private` is new here, so every series stored before is open, as the default says.
--   R8  Nobody is told of their own act: the person who puts himself on a list is `going` and gets no
--       invitation; a move, a new place or a cancellation is not sent to the one who made it.
--   R9  A meeting row never carries more of the phrase than the meeting itself. A policy cuts rows,
--       not columns: R1 lets a secretary read every column of a meeting she sees, so
--       `events.source_transcript` (the whole phrase of the batch — the director's other orders and
--       notes said in the same breath) would reach her, and every invited person read it already.
--       The same holds for the rule of a meeting series (`recurrence_rules`, target 'event'): whoever
--       reads one of its meetings reads the rule (recurrence_rules_select). confirm_voice_batch writes
--       the entity's own `source_span` into the meeting and into its series' rule; a series' next
--       meeting (recurrence_spawn) copies the rule's, so all meetings of a series carry the same words;
--       the rows already stored are cleared (§1). Task rules (target 'task') are untouched. Nothing
--       reads these columns for meetings (only tasks show theirs). The phrase itself stays in
--       `inbox_items.transcript` (inbox_items_select: its author and the director), in `ai_logs` and in
--       the batch recording.
--   R10 A secretary never puts a secretary on a meeting — herself or another, by id or by «все»
--       (secretary_put_event, her edit_event). A secretary already on the list (a director put her
--       there) stays: a secretary's edit takes no secretary off. So a secretary takes part only where
--       a director invited her; the director's own writes add anybody, as before. R10 looks at the role
--       at the moment of the call; R13 holds when a role changes later.
--   R11 Bounds, for every caller of secretary_put_event and edit_event: title ≤ 200 characters,
--       place ≤ 200, text ≤ 4000 (`event_too_long`); start and end finite and within five years of
--       now either way (`event_bad_time`). The secretary's name in the notice is cut to 40 characters;
--       the notice body is never empty of its parts.
--   R12 At most 100 meetings put by one secretary in a calendar day of Asia/Aqtobe
--       (`too_many_meetings`), counted in the register (a deleted meeting still counts; a repeat of a
--       key is answered and not counted). And at most 300 notices to the directors caused by one
--       secretary in that day (`event_by_secretary` with her `meta.by`): from the 300th on her put,
--       change and delete answer `too_many_meetings` before anything is written (a repeat of a put
--       key is still answered; a notice a deletion took off the queue unsent reached nobody and is
--       not counted). A meeting she puts is delivered exactly as a director's:
--       the same producers (invitation on the participant row, «Скоро» by events_due_reminders) and
--       the same routing; only the author's notice is extra, and it waits for the company window.
--   R13 Who seated a person: `event_participants.added_by` — the secretary's id on every row she
--       writes (secretary_put_event, her edit_event), null on every row a director writes (his
--       edit_event, confirm_voice_batch, a series' next meeting) and on every row stored before. A
--       save that keeps a person keeps the row and its mark; a person taken off and put back by a
--       director gets a new, clean row. Only the functions write it (event_participants has no
--       insert or update policy). Two readers look at it: a secretary reads a private meeting only
--       through a clean seat (R1, R3, R7) — so a colleague seated by a secretary while she was not
--       one keeps nothing when made a secretary again; and the recording route
--       (app/api/voice/audio-url) gives a meeting's recording to its author, to a director, and to a
--       participant with a clean seat only. Invitations, «Скоро», answers and what any other role
--       reads do not look at it — save the one seat R15 names.
--   R14 «все» from a secretary only names a list: every active person of the company but the wall and
--       the secretaries, each seat marked as hers (R10, R13). The stored flag `events.everyone` never
--       turns on by her hand: secretary_put_event stores false, her edit_event keeps the flag or turns
--       it off (`v_before.everyone and p_everyone`). So a director's later save, which sends the
--       stored flag back, never widens «все» to the secretaries with clean seats on her account. The
--       director's writes, confirm_voice_batch and a series' next meeting are as before.
--   R15 A seat that reads nothing is told nothing. A seat is blind when its meeting is private, a
--       secretary gave it (`added_by` set) and its person is a secretary now — the seat R1 reads
--       nothing through. One test, event_seat_blind(): the invitation
--       (notify_outbox_event_participant), the move, the new place, the cancellation and the refresh
--       of a waiting line (notify_outbox_event), «Отмена» to those taken off (event_release) and
--       «Скоро» (events_due_reminders) skip it; respond_event answers it `event_not_found`; when the
--       director's switch turns «Личное» on (this meeting and the later meetings of its series), what
--       still waits in the queue for a blind seat goes. The morning brief
--       (employee_morning_briefs_due) still counts such a meeting — a number and a time, no words: the
--       director's busy time is the secretary's to see anyway (director_busy).
--
-- Every reader of `events` (SCHEMA.md, current definitions) and what this file does with it:
--   events_select, can_see_event, event_participants_select ........ R1, R13 (changed here)
--   tv_summary `events` (the wall, the director's remote) ............ private skipped (here)
--   tv_calendar (the wall's week and month, the remote) ............... private skipped (here)
--   events_due_reminders: «Скоро» to the participants ................. a blind seat skipped (R15, here)
--                         tv_emit 'event' with the title ............... private skipped (here)
--   tv_events / branch_day_events («Лента дня» of a head) ............. task kinds only; no row of a
--                                                                         private meeting exists (R7)
--   director_busy, director_meeting_until ............................. spans only; private counts
--   employee_morning_briefs_due ........................................ per participant, a count and
--                                                                         a time, no title: stays
--   notify_outbox_event_participant, notify_outbox_event, event_release  per participant: stay (+R8,
--                                                                         R15 here)
--   respond_event ...................................................... the participant's own; a blind
--                                                                         seat answers nothing (R15, here)
--   confirm_voice_batch ................................................ writes `private` (here)
--   recurrence_spawn ................................................... «Личное» from the rule (here)
--   recurrence_rules_select (policy) ................................... reads `events` under the
--       reader's RLS: a secretary reads an open series' rule when she reads one of its meetings, a
--       private series' rule only when she takes part in it (changed here, R7, R13)
--   voice_purge_due .................................................... storage references only
--   ops.table_counts, ops.export_tables / ops_export_page, ops_change_director, ops_purge_company,
--   ops_wipe_activity .................................................. the developers' console and
--       the company's whole export: no person of the company reads them
--
-- Bodies copied whole from the files SCHEMA.md names (rule 6), each changed only where marked D-256.

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------
alter table events
  add column private    boolean not null default false,
  add column set_by     uuid references profiles on delete set null,
  add column request_id uuid;

comment on column events.private is
  'D-256: «Личное» — only the director sets it; a secretary who is not in the meeting reads it as busy time (director_busy), the wall never shows it';
comment on column events.set_by is
  'D-256: who put the meeting when it was not its author (the secretary, secretary_put_event); null — the author himself';
comment on column events.request_id is
  'D-256: idempotency key of secretary_put_event, unique per company';

-- one key, one meeting, per company (the repeat itself is answered from ingest_batches, R3)
create unique index events_request_once on events (company_id, request_id) where request_id is not null;

-- R7: «Личное» of a meeting series
alter table recurrence_rules
  add column private boolean not null default false;

comment on column recurrence_rules.private is
  'D-256: «Личное» of a meeting series — its every next meeting is private; set by confirm_voice_batch and by the director''s switch on a meeting of the series (edit_event)';
-- a plain index under the new key to profiles (052, 074: every such key has one)
create index events_set_by_idx on events (set_by);

-- R13: who seated a person — null for a director's write and for every row stored before
alter table event_participants
  add column added_by uuid references profiles on delete set null;

comment on column event_participants.added_by is
  'D-256 (R13): the secretary who put this person on the meeting (secretary_put_event, her edit_event); null — a director''s seat (his edit_event, confirm_voice_batch, a series'' next meeting, every row stored before). A secretary reads a private meeting, and anybody but its author and a director hears its recording, only through a null seat; written only by the functions';

create index event_participants_added_by_idx on event_participants (added_by);

-- R12: the notices one secretary caused today, counted by her id in the notice
create index notification_deliveries_by_secretary_idx on notification_deliveries ((meta->>'by'), created_at)
  where event_kind = 'event_by_secretary';

-- R9: the meeting's own words only (see the header)
comment on column events.source_transcript is
  'D-256 (R9): the part of the phrase about this meeting (the entity''s source_span), never the whole batch phrase; a series'' meeting carries its rule''s words; null for rows made before 20261207100000';

-- R9, the rows already stored: each holds the whole phrase of its batch and nothing reads it.
-- Triggers on events that fire here: trg_events_updated_at (updated_at moves to the migration's
-- time; nothing reads events.updated_at), trg_events_reset_reminder (reacts to starts_at only),
-- trg_notify_outbox_event (reacts to starts_at, location, title, cancelled_at only) — no
-- notification, no reminder reset. All companies: the rule is the product's, not one client's
update events set source_transcript = null where source_transcript is not null;

-- R9, the rules of meeting series already stored: each holds the whole phrase of its batch. The one
-- trigger on recurrence_rules (trg_recurrence_rules_schedule, before update) sets updated_at,
-- skips its person branch (no auth.uid() here) and returns before touching the schedule (nothing of
-- the schedule changes); no notification. Task rules keep theirs
update recurrence_rules set source_transcript = null where target = 'event' and source_transcript is not null;

-- ---------------------------------------------------------------------------
-- 2. Reading (R1, R7, R13)
-- ---------------------------------------------------------------------------
-- R13: the caller sits in the meeting on a seat a director gave (`added_by` null) — is_event_participant
-- of 20260918150000_calendar_events.sql:80 narrowed to such a seat. Read by the reading rules below
-- under the caller's role, so given to signed-in people; it answers only about the caller himself
create function is_event_participant_by_director(p_event uuid) returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from event_participants
     where event_id = p_event and user_id = auth.uid() and added_by is null
  )
$$;

comment on function is_event_participant_by_director(uuid) is
  'D-256 (R13): the caller is on the meeting''s list through a director''s seat (event_participants.added_by is null)';

revoke execute on function is_event_participant_by_director(uuid) from public, anon;
grant execute on function is_event_participant_by_director(uuid) to authenticated, service_role;

-- body of 20260918150000_calendar_events.sql:89 plus the secretary's line
create or replace function can_see_event(p_event uuid) returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from events e
     where e.id = p_event
       and e.company_id = auth_company_id()
       and (auth_role() = 'director'
            or e.author_id = auth.uid()
            -- D-256 (R1, R13): the secretary reads the company's meetings, a private one only through a
            -- seat a director gave her; every other role reads the meetings it is in, as before
            or (auth_role() = 'secretary' and (not e.private or is_event_participant_by_director(p_event)))
            or (auth_role() is distinct from 'secretary' and is_event_participant(p_event)))
  )
$$;

-- the policy of 20260926210000_rls_initplan_fk_indexes.sql:43 (role `authenticated` since
-- 20261124170000 — alter policy keeps it) plus the secretary's line
alter policy events_select on public.events
  using (
    company_id = (select auth_company_id())
    and (select auth_role()) <> 'tv'
    and ((select auth_role()) = 'director'
         or author_id = (select auth.uid())
         -- D-256 (R1, R13): a secretary — every meeting that is not private, a private one through a
         -- seat a director gave her; every other role — the meetings it is in, as before
         or ((select auth_role()) = 'secretary' and (not private or is_event_participant_by_director(id)))
         or ((select auth_role()) is distinct from 'secretary' and is_event_participant(id)))
  );

-- R7: the policy of 20261204130000_audit_fixes.sql:62 plus the last clause — a private meeting series'
-- rule is read by a secretary only when she takes part in it (author, on its list — the director's
-- write — or in one of its meetings through a director's seat, R13); everybody else reads it as before
-- (they reach an event rule only through a meeting they are in, or as its author, assignee, listed
-- person, a director)
alter policy recurrence_rules_select on public.recurrence_rules
  using (company_id = (select auth_company_id())
         and (select auth_role()) <> 'tv'
         and ((select auth_role()) = 'director'
              or author_id = (select auth.uid())
              or assignee_id = (select auth.uid())
              or (select auth.uid()) = any (participant_ids)
              or (target = 'event' and everyone)
              or ((select auth_role()) = 'manager'
                  and assignee_id in (select subordinates((select auth.uid()))))
              -- under the reader's own RLS: a task or a meeting of this rule he sees
              or exists (select 1 from tasks t where t.recurrence_rule_id = recurrence_rules.id)
              or exists (select 1 from events e where e.recurrence_rule_id = recurrence_rules.id))
         -- D-256 (R7): not a private series' rule to a secretary outside it
         and (not private
              or (select auth_role()) is distinct from 'secretary'
              or author_id = (select auth.uid())
              or (select auth.uid()) = any (participant_ids)
              or exists (select 1 from events e
                          where e.recurrence_rule_id = recurrence_rules.id
                            and is_event_participant_by_director(e.id))));

-- R2: the check of 20261124090000_tenant_guards.sql:106 plus `set_by`: a direct write by the director
-- names nobody of another company
alter policy events_update on public.events
  with check (
    company_id = (select auth_company_id())
    and (select auth_role()) = 'director'
    and exists (select 1 from profiles p where p.id = author_id and p.company_id = (select auth_company_id()))
    and (set_by is null
         or exists (select 1 from profiles p where p.id = set_by and p.company_id = (select auth_company_id())))
  );

-- ---------------------------------------------------------------------------
-- 3. The notice to the author (R6), her count of the day (R12), the blind seat (R15) and the checks of
--    a meeting's fields (R11) — internal, no grant
-- ---------------------------------------------------------------------------
create function event_secretary_notice(p_event events, p_title text, p_gone boolean default false)
returns void
language plpgsql security definer set search_path = public
as $fn$
declare
  v_name text;
begin
  -- R6: she never hears of her own act (a meeting she authored herself cannot come from put)
  if p_event.author_id is not distinct from auth.uid() then
    return;
  end if;
  -- the secretary by her first name, as «Не сможет» names a person (respond_event); R11: she writes
  -- her own name, so it is cut
  select left(nullif(split_part(btrim(p.full_name), ' ', 1), ''), 40) into v_name
    from profiles p
   where p.id = auth.uid() and p.company_id = p_event.company_id;

  insert into notification_deliveries (company_id, user_id, event_kind, meta)
  values (p_event.company_id, p_event.author_id, 'event_by_secretary',
          jsonb_build_object(
            'title', p_title,
            -- R11: every part has a value, so the body is never null
            'body', coalesce(left(p_event.title, 80), '') || ' · ' ||
                    coalesce(to_char(p_event.starts_at at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI'), '') || ' · ' ||
                    coalesce(v_name, 'Секретарь'),
            -- a deleted meeting opens the calendar, not a row that is gone
            'url', case when p_gone then '/calendar' else '/calendar?e=' || p_event.id end,
            -- one bubble per meeting in the director's shade: the later word replaces the earlier
            'tag', 'event:' || p_event.id,
            -- R12: whose act it was, for her count of the day (event_secretary_quota); no client reads it
            'by', auth.uid()));
end;
$fn$;

comment on function event_secretary_notice(events, text, boolean) is
  'D-256: one event_by_secretary to the meeting''s author about the secretary''s put, change or delete; internal';

revoke execute on function event_secretary_notice(events, text, boolean) from public, anon, authenticated;

-- R12: what one secretary may cause in a day of Asia/Aqtobe — 300 notices to the directors. Called by
-- her put, change and delete before they write; the count is of the notices that stand (one a
-- deletion took off the queue unsent reached nobody). Internal, no grant
create function event_secretary_quota() returns void
language plpgsql stable security definer set search_path = public
as $fn$
begin
  if (select count(*) from notification_deliveries d
       where d.company_id = auth_company_id()
         and d.event_kind = 'event_by_secretary'
         and d.meta->>'by' = auth.uid()::text
         and d.created_at >= (date_trunc('day', now() at time zone 'Asia/Aqtobe')) at time zone 'Asia/Aqtobe')
     >= 300 then
    raise exception 'too_many_meetings' using errcode = 'P0001';
  end if;
end;
$fn$;

comment on function event_secretary_quota() is
  'D-256 (R12): too_many_meetings once the calling secretary caused 300 event_by_secretary notices in this Asia/Aqtobe day; internal';

revoke execute on function event_secretary_quota() from public, anon, authenticated;

-- R15: a seat that reads nothing — a secretary's seat on a private meeting that a secretary gave (R1,
-- R13). Every producer that addresses a participant and respond_event ask this one test. Internal,
-- no grant (its callers run as the definer)
create function event_seat_blind(p_private boolean, p_added_by uuid, p_user uuid) returns boolean
language sql stable set search_path = public
as $$
  select coalesce(p_private, false) and p_added_by is not null
     and exists (select 1 from profiles p where p.id = p_user and p.role = 'secretary')
$$;

comment on function event_seat_blind(boolean, uuid, uuid) is
  'D-256 (R15): the seat reads nothing of its meeting (private, given by a secretary, its person a secretary now) — it is sent nothing and answers nothing; internal';

revoke execute on function event_seat_blind(boolean, uuid, uuid) from public, anon, authenticated;

-- R11: the fields of a meeting, as secretary_put_event and edit_event take them — one list of checks,
-- one order of codes, for every caller. Internal, no grant
create function event_fields_check(
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_location text,
  p_body text,
  p_remind_before_min int
) returns void
language plpgsql stable set search_path = public
as $fn$
begin
  if nullif(btrim(coalesce(p_title, '')), '') is null then
    raise exception 'event_title_required' using errcode = 'P0001';
  end if;
  if p_starts_at is null then
    raise exception 'event_time_required' using errcode = 'P0001';
  end if;
  -- a time every reader can parse and a span director_busy can bound: finite, five years either way
  if not isfinite(p_starts_at)
     or p_starts_at not between now() - interval '5 years' and now() + interval '5 years'
     or (p_ends_at is not null
         and (not isfinite(p_ends_at)
              or p_ends_at not between now() - interval '5 years' and now() + interval '5 years')) then
    raise exception 'event_bad_time' using errcode = 'P0001';
  end if;
  if p_ends_at is not null and p_ends_at <= p_starts_at then
    raise exception 'event_end_before_start' using errcode = 'P0001';
  end if;
  if p_remind_before_min is null or p_remind_before_min not between 0 and 1440 then
    raise exception 'event_bad_reminder' using errcode = 'P0001';
  end if;
  -- as stored: without the spaces at the ends
  if char_length(btrim(p_title)) > 200
     or char_length(btrim(coalesce(p_location, ''))) > 200
     or char_length(btrim(coalesce(p_body, ''))) > 4000 then
    raise exception 'event_too_long' using errcode = 'P0001';
  end if;
end;
$fn$;

comment on function event_fields_check(text, timestamptz, timestamptz, text, text, int) is
  'D-256 (R11): the checks of a meeting''s fields for secretary_put_event and edit_event; internal';

revoke execute on function event_fields_check(text, timestamptz, timestamptz, text, text, int) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. secretary_put_event (R3, R6, R8, R10, R11, R12, R13, R14)
-- ---------------------------------------------------------------------------
create function secretary_put_event(
  p_request_id uuid,
  p_for uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz default null,
  p_location text default null,
  p_body text default null,
  p_remind_before_min int default 30,
  p_everyone boolean default false,
  p_participant_ids uuid[] default '{}'
) returns events
language plpgsql security definer set search_path = public
as $fn$
declare
  v_user    uuid := auth.uid();
  v_role    text := coalesce(auth_role(), '');
  v_company uuid := auth_company_id();
  v_result  jsonb;
  v_event   events%rowtype;
begin
  -- R3: a secretary of the company, active with a live session (auth_role answers nobody else); the
  -- director keeps his own path (confirm_voice_batch), a head, an employee, the wall — refused
  if v_role <> 'secretary' or v_company is null or v_user is null then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  -- principle 7: without the key a retry would make a second meeting
  if p_request_id is null then
    raise exception 'request_id_required' using errcode = 'P0001';
  end if;

  -- R3: the key goes into the register first; trg_ingest_batches_owner refuses a key another person
  -- of the company holds (`forbidden`) before anything is answered. The row outlives the meeting
  insert into ingest_batches (company_id, user_id, client_request_id, result)
  values (v_company, v_user, p_request_id, '{}'::jsonb)
  on conflict on constraint ingest_batches_company_request_key do nothing;

  if not found then
    -- R3, the repeat: answered from the register, nothing is written
    select b.result into v_result
      from ingest_batches b
     where b.company_id = v_company and b.client_request_id = p_request_id and b.user_id = v_user;
    if not found then
      raise exception 'forbidden' using errcode = 'P0001';
    end if;
    -- the meeting of that put, as she may read it now: gone (deleted — the key is spent, never a
    -- second meeting), turned private without a director's seat for her (R13), or a key of another
    -- kind of call — absent
    select * into v_event from events e
     where e.company_id = v_company
       and e.id = case when v_result->>'kind' = 'secretary_put_event'
                       then (v_result->>'event_id')::uuid end
       and (not e.private
            or exists (select 1 from event_participants ep
                        where ep.event_id = e.id and ep.user_id = v_user and ep.added_by is null));
    if v_event.id is null then
      raise exception 'event_not_found' using errcode = 'P0001';
    end if;
    return v_event;
  end if;

  -- R3: whose calendar — an active director of her own company (principle 6: never another's)
  if not exists (select 1 from profiles p
                  where p.id = p_for and p.company_id = v_company
                    and p.role = 'director' and p.is_active) then
    raise exception 'not_a_director' using errcode = 'P0001';
  end if;

  -- R11: the codes of edit_event, in its order
  perform event_fields_check(p_title, p_starts_at, p_ends_at, p_location, p_body, p_remind_before_min);

  -- R12: at most 100 puts of hers in this day of Asia/Aqtobe, deleted meetings included (this call's
  -- own register row has no kind yet and is not counted)
  if (select count(*) from ingest_batches b
       where b.company_id = v_company and b.user_id = v_user
         and b.result->>'kind' = 'secretary_put_event'
         and b.created_at >= (date_trunc('day', now() at time zone 'Asia/Aqtobe')) at time zone 'Asia/Aqtobe')
     >= 100 then
    raise exception 'too_many_meetings' using errcode = 'P0001';
  end if;
  -- R12: ... and at most 300 notices of hers to the directors in it
  perform event_secretary_quota();

  -- R3: in the director's name, put by her; never private (the director's switch), never a series
  -- (recurrence_* stay null), no recording. R14: never «все» either — her «все» names the list below
  insert into events (company_id, author_id, title, body, location, starts_at, ends_at,
                      remind_before_min, everyone, private, set_by, request_id)
  values (v_company, p_for, btrim(p_title), nullif(btrim(coalesce(p_body, '')), ''),
          nullif(btrim(coalesce(p_location, '')), ''), p_starts_at, p_ends_at,
          p_remind_before_min, false, false, v_user, p_request_id)
  returning * into v_event;

  -- the author is always in, and always going. R13: every seat she writes carries her id
  insert into event_participants (event_id, user_id, status, responded_at, added_by)
  values (v_event.id, p_for, 'going', now(), v_user);
  -- the list as edit_event builds it: active people of the company, not the wall; «все» = all.
  -- Somebody else's company or an inactive person is skipped silently (D-56). R10: no secretary —
  -- not herself, not another — by id or by «все»
  insert into event_participants (event_id, user_id, added_by)
  select v_event.id, p.id, v_user
    from profiles p
   where p.company_id = v_company and p.is_active and p.role not in ('tv', 'secretary') and p.id <> p_for
     and (coalesce(p_everyone, false) or p.id = any (coalesce(p_participant_ids, '{}'::uuid[])))
  on conflict do nothing;

  -- R3, R12: the register remembers what this key made
  update ingest_batches b
     set result = jsonb_build_object('kind', 'secretary_put_event', 'event_id', v_event.id)
   where b.company_id = v_company and b.client_request_id = p_request_id;

  -- R6: the director hears of it once
  perform event_secretary_notice(v_event, 'Секретарь: новая встреча');
  return v_event;
end;
$fn$;

comment on function secretary_put_event(uuid, uuid, text, timestamptz, timestamptz, text, text, int, boolean, uuid[]) is
  'D-256: a secretary puts a meeting in an active director''s name (author = p_for, set_by = her, every seat added_by = her, everyone stored false), idempotent by p_request_id; the author gets one event_by_secretary';

revoke execute on function secretary_put_event(uuid, uuid, text, timestamptz, timestamptz, text, text, int, boolean, uuid[]) from public, anon;
grant execute on function secretary_put_event(uuid, uuid, text, timestamptz, timestamptz, text, text, int, boolean, uuid[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. edit_event (R4, R6, R7, R8, R10-R15): body of 20260923200000_calendar_edit_delete.sql:108; a new argument —
--    drop and create, one function, no overload to pick between
-- ---------------------------------------------------------------------------
drop function edit_event(uuid, text, timestamptz, timestamptz, text, text, int, boolean, uuid[]);

create function edit_event(
  p_event uuid,
  p_title text,
  p_starts_at timestamptz,
  p_ends_at timestamptz default null,
  p_location text default null,
  p_body text default null,
  p_remind_before_min int default 30,
  p_everyone boolean default false,
  p_participant_ids uuid[] default '{}',
  p_private boolean default null
) returns events
language plpgsql security definer set search_path = public
as $fn$
declare
  v_user     uuid := auth.uid();
  v_role     text := coalesce(auth_role(), '');
  v_event    events%rowtype;
  v_before   events%rowtype;
  v_title    text := nullif(btrim(coalesce(p_title, '')), '');
  v_location text := nullif(btrim(coalesce(p_location, '')), '');
  v_body     text := nullif(btrim(coalesce(p_body, '')), '');
  v_keep     uuid[];
  v_removed  uuid[];
  v_added    uuid[];
begin
  -- R4: the director, and the secretary for the directors (D-256); anybody else, a NULL role — refused
  if v_role not in ('director', 'secretary') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  -- R4: «Личное» is the director's switch alone; refused before any lookup, so the answer does not
  -- tell her whether a private meeting stands behind the id
  if v_role = 'secretary' and p_private is not null then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- R4: a meeting of the caller's company (principle 6), not cancelled; for a secretary a private one
  -- is as absent — even when she is in it, the director alone changes it
  select * into v_event from events e
   where e.id = p_event and e.company_id = auth_company_id() and e.cancelled_at is null
     and (v_role = 'director' or not e.private)
   for update;
  if v_event.id is null then
    raise exception 'event_not_found' using errcode = 'P0001';
  end if;
  v_before := v_event;

  -- R11: the same checks and codes as before, plus the bounds — for the director too
  perform event_fields_check(p_title, p_starts_at, p_ends_at, p_location, p_body, p_remind_before_min);
  -- R12: past her 300 notices of the day a secretary changes nothing more
  if v_role = 'secretary' then
    perform event_secretary_quota();
  end if;

  -- the new list: the whole active company for «все», otherwise the ids that are ours
  -- (somebody else's company or an inactive person is skipped silently, D-56)
  select coalesce(array_agg(p.id), '{}') into v_keep
    from profiles p
   where p.company_id = v_event.company_id and p.is_active and p.role <> 'tv'
     and (coalesce(p_everyone, false) or p.id = any(coalesce(p_participant_ids, '{}'::uuid[])))
     -- R10: a secretary adds no secretary, herself included, by id or by «все»
     and (v_role <> 'secretary' or p.role <> 'secretary');
  -- R10: ... and takes none off: a secretary a director put on the list stays on it
  if v_role = 'secretary' then
    select v_keep || coalesce(array_agg(ep.user_id), '{}') into v_keep
      from event_participants ep
      join profiles p on p.id = ep.user_id
     where ep.event_id = p_event and p.role = 'secretary' and not (ep.user_id = any(v_keep));
  end if;

  -- who is new to the list (D-256: a changed list is a change the director hears of)
  select coalesce(array_agg(u), '{}') into v_added
    from unnest(v_keep) as u
   where not exists (select 1 from event_participants ep where ep.event_id = p_event and ep.user_id = u);

  -- 1) those who are out: they hear «Отмена», not the new time (the author stays — it is their meeting).
  --    D-256 (R15): released while their seats still stand, so event_release can tell a blind one
  select coalesce(array_agg(ep.user_id), '{}') into v_removed
    from event_participants ep
   where ep.event_id = p_event and ep.user_id <> v_event.author_id and not (ep.user_id = any(v_keep));
  perform event_release(v_event, v_removed);
  delete from event_participants
   where event_id = p_event and user_id = any(v_removed);

  -- 2) the meeting itself: the triggers reset the reminder and tell the rest about the move
  update events
     set title             = v_title,
         starts_at         = p_starts_at,
         ends_at           = p_ends_at,
         location          = v_location,
         body              = v_body,
         remind_before_min = p_remind_before_min,
         -- R14: a secretary keeps the flag or turns it off, never on; her «все» names the list only
         everyone          = case when v_role = 'secretary' then v_before.everyone and coalesce(p_everyone, false)
                                  else coalesce(p_everyone, false) end,
         -- R4: the director's switch, null = keep; a secretary never reaches this line with one
         private           = case when v_role = 'director' then coalesce(p_private, private) else private end
   where id = p_event
  returning * into v_event;

  -- R7: «Личное» of a meeting of a series is the series' from this meeting on: its rule and every
  -- later meeting of it — later by the series' own day (`recurrence_on`), so a meeting moved in time
  -- keeps its place — follow the director's switch; earlier meetings keep theirs. Only a switch that
  -- moves on this meeting: the forms send the flag with every save, and an older meeting saved as it
  -- is must not reopen (or close) the series after it. No notification: none of these columns is one
  -- a producer watches
  if v_role = 'director' and p_private is not null and v_event.recurrence_rule_id is not null
     and v_before.private is distinct from p_private then
    update recurrence_rules r
       set private = p_private
     where r.id = v_event.recurrence_rule_id and r.company_id = v_event.company_id
       and r.private is distinct from p_private;
    update events e
       set private = p_private
     where e.recurrence_rule_id = v_event.recurrence_rule_id and e.company_id = v_event.company_id
       and e.recurrence_on > v_event.recurrence_on and e.id <> p_event
       and e.private is distinct from p_private;
  end if;

  -- R15: «Личное» switched on here — what still waits in the queue for a blind seat of this meeting
  -- or of the later meetings of its series (made while the meeting was open to it) goes
  if v_role = 'director' and p_private and v_before.private is distinct from p_private then
    delete from notification_deliveries d
     using event_participants ep, events e
     where e.company_id = v_event.company_id and e.private
       and (e.id = p_event
            or (v_event.recurrence_rule_id is not null and e.recurrence_rule_id = v_event.recurrence_rule_id))
       and ep.event_id = e.id
       and event_seat_blind(e.private, ep.added_by, ep.user_id)
       and d.company_id = e.company_id and d.status = 'queued' and d.user_id = ep.user_id
       and d.meta->>'url' = '/calendar?e=' || e.id;
  end if;

  -- 3) those who are new: the insert trigger invites them, already with the new time; the caller who
  --    puts himself on the list is going and is not invited (R8). R13: a seat a secretary gives
  --    carries her id, a director's none; a person kept keeps his row and its mark
  insert into event_participants (event_id, user_id, status, responded_at, added_by)
  select p_event, u,
         case when u = v_user then 'going' else 'invited' end,
         case when u = v_user then now() end,
         case when v_role = 'secretary' then v_user end
    from unnest(v_keep) as u
  on conflict do nothing;

  -- R6: the secretary's change reaches the author once; a form saved unchanged sends nothing.
  -- Compared as stored and shown: words without the spaces at their ends
  if v_role = 'secretary' then
    if v_event.starts_at is distinct from v_before.starts_at then
      perform event_secretary_notice(v_event, 'Секретарь: встреча перенесена');
    elsif nullif(btrim(v_before.title), '') is distinct from v_title
       or v_event.ends_at is distinct from v_before.ends_at
       or nullif(btrim(coalesce(v_before.location, '')), '') is distinct from v_location
       or nullif(btrim(coalesce(v_before.body, '')), '') is distinct from v_body
       or v_event.remind_before_min is distinct from v_before.remind_before_min
       or v_event.everyone is distinct from v_before.everyone
       or cardinality(v_removed) > 0
       or cardinality(v_added) > 0 then
      perform event_secretary_notice(v_event, 'Секретарь: встреча изменена');
    end if;
  end if;

  return v_event;
end;
$fn$;

comment on function edit_event(uuid, text, timestamptz, timestamptz, text, text, int, boolean, uuid[], boolean) is
  'D-94, D-256: the form «Изменить» in one command; the director — any meeting of the company and «Личное» (p_private, null = keep; on a series, when it moves on this meeting — the rule and its later meetings too); a secretary — a meeting that is not private, no p_private, adds and removes no secretary, marks the seats she gives (added_by), never turns «все» on, the author hears of it';

revoke execute on function edit_event(uuid, text, timestamptz, timestamptz, text, text, int, boolean, uuid[], boolean) from public, anon;
grant execute on function edit_event(uuid, text, timestamptz, timestamptz, text, text, int, boolean, uuid[], boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. delete_event (R5, R6, R12): body of 20260923200000_calendar_edit_delete.sql:191; same arguments —
--    create or replace keeps the grants
-- ---------------------------------------------------------------------------
create or replace function delete_event(p_event uuid) returns void
language plpgsql security definer set search_path = public
as $fn$
declare
  v_role  text := coalesce(auth_role(), '');
  v_event events%rowtype;
  v_users uuid[];
begin
  -- R5: the director, and the secretary for the directors (D-256); anybody else — refused
  if v_role not in ('director', 'secretary') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- R5: a meeting of the caller's company; for a secretary a private one is as absent
  select * into v_event from events e
   where e.id = p_event and e.company_id = auth_company_id()
     and (v_role = 'director' or not e.private)
   for update;
  -- already gone (or not hers to see): the command is absolute, a repeat has nothing left to do
  if v_event.id is null then
    return;
  end if;
  -- R12: past her 300 notices of the day a secretary deletes nothing more
  if v_role = 'secretary' then
    perform event_secretary_quota();
  end if;

  select coalesce(array_agg(user_id), '{}') into v_users
    from event_participants where event_id = p_event;
  perform event_release(v_event, v_users);

  -- a line still queued for somebody who left the list earlier (set_event_participants
  -- drops nobody's queue) points at a row that is about to vanish
  delete from notification_deliveries
   where company_id = v_event.company_id and status = 'queued'
     and meta->>'url' = '/calendar?e=' || v_event.id;

  -- participants go with the row (on delete cascade)
  delete from events where id = p_event;

  -- R6: the author hears «отменена» once (the queued words about this meeting went with it above)
  if v_role = 'secretary' then
    perform event_secretary_notice(v_event, 'Секретарь: встреча отменена', true);
  end if;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 7. R8 and R15 in the producers of invitations, moves and cancellations
-- ---------------------------------------------------------------------------
-- body of 20261022120000_recurrence_live.sql:434 plus: whoever adds himself is not invited, nor a
-- blind seat (R15)
create or replace function notify_outbox_event_participant() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_event events%rowtype;
begin
  if current_setting('pulse.recurrence_spawn', true) = 'on' then
    return null;
  end if;
  select * into v_event from events where id = new.event_id;
  -- себя не приглашают, отменённое мероприятие не зовёт никого
  if v_event.id is null or v_event.cancelled_at is not null or new.user_id = v_event.author_id then
    return null;
  end if;
  -- D-256 (R8): the person who puts himself on the list knows of it (a tick has no user: null)
  if new.user_id = auth.uid() then
    return null;
  end if;
  -- D-256 (R15): a seat that reads nothing is told nothing
  if event_seat_blind(v_event.private, new.added_by, new.user_id) then
    return null;
  end if;

  insert into notification_deliveries (company_id, user_id, event_kind, meta)
  values (v_event.company_id, new.user_id, 'event_invite',
          jsonb_build_object(
            'title', 'Приглашение',
            'body', left(v_event.title, 80) || ' · ' ||
                    to_char(v_event.starts_at at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI'),
            'url', '/calendar?e=' || v_event.id));
  return null;
end
$fn$;

-- body of 20260923201000_calendar_queued_refresh.sql:14 plus: the one who moved or cancelled it is
-- not told of it, nor a blind seat (R15)
create or replace function notify_outbox_event() returns trigger
language plpgsql security definer set search_path = public
as $fn$
declare
  v_moved   boolean := new.starts_at is distinct from old.starts_at;
  v_placed  boolean := new.location is distinct from old.location;
  v_renamed boolean := new.title is distinct from old.title;
  v_when    text := to_char(new.starts_at at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI');
  v_url     text := '/calendar?e=' || new.id;
  v_fresh   uuid[] := '{}';
begin
  if new.cancelled_at is null and (v_moved or v_placed or v_renamed) then
    -- a line still waiting for the window carries the meeting as it is now, instead of
    -- being followed by a second one (the invitation keeps its shape: title · time)
    with rewritten as (
      update notification_deliveries d
         set meta = d.meta || jsonb_build_object(
               'title', case when d.event_kind = 'event_moved' and v_moved then 'Перенос'
                             else d.meta->>'title' end,
               'body', left(new.title, 80) || ' · ' || v_when ||
                       case when d.event_kind = 'event_moved' then coalesce(' · ' || new.location, '')
                            else '' end)
       where d.company_id = new.company_id
         and d.status = 'queued'
         and d.event_kind in ('event_invite', 'event_moved')
         and d.meta->>'url' = v_url
         -- only for those still on the list: a line left behind for somebody taken off it
         -- (set_event_participants does not clear the queue) is not refreshed
         and exists (select 1 from event_participants ep
                      where ep.event_id = new.id and ep.user_id = d.user_id
                        -- D-256 (R15): never the new words to a seat that reads nothing
                        and not event_seat_blind(new.private, ep.added_by, ep.user_id))
      returning d.user_id
    )
    select coalesce(array_agg(user_id), '{}') into v_fresh from rewritten;

    -- перенос или новое место: знать обязаны все, кто собирался прийти
    if (v_moved or v_placed) and coalesce(new.ends_at, new.starts_at) > now() then
      insert into notification_deliveries (company_id, user_id, event_kind, meta)
      select new.company_id, ep.user_id, 'event_moved',
             jsonb_build_object(
               'title', case when v_moved then 'Перенос' else 'Новое место' end,
               'body', left(new.title, 80) || ' · ' || v_when || coalesce(' · ' || new.location, ''),
               'url', v_url)
        from event_participants ep
       where ep.event_id = new.id and ep.user_id <> new.author_id and ep.status <> 'declined'
         and not (ep.user_id = any(v_fresh))
         -- D-256 (R8): not the one who moved it (a tick has no user: null)
         and ep.user_id is distinct from auth.uid()
         -- D-256 (R15): nor a seat that reads nothing
         and not event_seat_blind(new.private, ep.added_by, ep.user_id);
    end if;
  end if;

  -- отмена: узнают все позванные, включая отказавшихся — идти больше некуда
  if new.cancelled_at is not null and old.cancelled_at is null then
    insert into notification_deliveries (company_id, user_id, event_kind, meta)
    select new.company_id, ep.user_id, 'event_cancelled',
           jsonb_build_object('title', 'Отмена', 'body', left(new.title, 80),
                              'url', '/calendar?e=' || new.id)
      from event_participants ep
     where ep.event_id = new.id and ep.user_id <> new.author_id
       -- D-256 (R8): not the one who cancelled it
       and ep.user_id is distinct from auth.uid()
       -- D-256 (R15): nor a seat that reads nothing
       and not event_seat_blind(new.private, ep.added_by, ep.user_id);
  end if;

  return null;
end
$fn$;

-- body of 20260923200000_calendar_edit_delete.sql:68 plus: the one who took people off or deleted
-- the meeting is not told «Отмена», nor a blind seat (R15)
create or replace function event_release(p_event events, p_users uuid[]) returns void
language plpgsql security definer set search_path = public
as $fn$
declare
  v_unaware uuid[];
begin
  if coalesce(array_length(p_users, 1), 0) = 0 then
    return;
  end if;

  -- всё, что по этой встрече ещё ждёт окна, этим людям уже не нужно
  with dropped as (
    delete from notification_deliveries d
     where d.company_id = p_event.company_id
       and d.status = 'queued'
       and d.user_id = any(p_users)
       and d.meta->>'url' = '/calendar?e=' || p_event.id
    returning d.user_id, d.event_kind
  )
  select coalesce(array_agg(user_id) filter (where event_kind = 'event_invite'), '{}')
    into v_unaware from dropped;

  if p_event.cancelled_at is null and coalesce(p_event.ends_at, p_event.starts_at) > now() then
    insert into notification_deliveries (company_id, user_id, event_kind, meta)
    select p_event.company_id, u, 'event_cancelled',
           jsonb_build_object(
             'title', 'Отмена',
             'body', left(p_event.title, 80) || ' · ' ||
                     to_char(p_event.starts_at at time zone 'Asia/Aqtobe', 'DD.MM HH24:MI'),
             -- the meeting may be gone by the time the push is opened: the calendar, not the row
             'url', '/calendar')
      from unnest(p_users) as u
     where u <> p_event.author_id and not (u = any(v_unaware))
       -- D-256 (R8): not the one who took people off or deleted the meeting
       and u is distinct from auth.uid()
       -- D-256 (R15): nor a seat that reads nothing (its callers release before the seats go)
       and not exists (select 1 from event_participants ep
                        where ep.event_id = p_event.id and ep.user_id = u
                          and event_seat_blind(p_event.private, ep.added_by, ep.user_id));
  end if;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 8. The routing trigger (R6): body of 20261201110000_department_numbers.sql:1302 plus
--    `event_by_secretary` — in the window list for everybody but a director, and for a director
--    the company window before his own rules (a calendar word is no alarm; set_notify_prefs re-queues
--    through this same trigger, so the window holds after a change of his rules too)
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
                          'event_invite', 'event_moved', 'event_cancelled', 'event_by_secretary',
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

  -- D-256 (R6): the secretary's change to his calendar is told, never urgent — it waits for the
  -- company window like an invitation; his own rules («Календарь», quiet hours) come on top
  if new.event_kind = 'event_by_secretary' then
    new.deliver_after := greatest(new.deliver_after, coalesce(next_delivery_slot(new.company_id, v_now), v_now));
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
-- 9. confirm_voice_batch: body of 20261201100000_task_pairs.sql:879; the event branch writes
--    `private` from the confirmed entity (absent = false) into the meeting and, for a series, into its
--    rule (R7), and, as `source_transcript`, the entity's own `source_span` instead of the batch
--    phrase (R9). A head never reaches the branch (forbidden_kind), so «Личное» stays the director's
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
    -- D-227: voice and the parser are the director's — a head's batch is the form typed by hand,
    -- with no recording and nothing said (the stamp writes his tasks as typed)
    if nullif(payload->>'audio_path', '') is not null
       or coalesce(nullif(payload->>'source', ''), 'typed') <> 'typed' then
      raise exception 'forbidden' using errcode = 'P0001';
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
                          remind_before_min, everyone, audio_path, source_transcript, inbox_item_id,
                          private)
      values (v_company, v_user, v_entity->>'title', v_entity->>'body', v_entity->>'location',
              v_starts, v_ends,
              coalesce((v_entity->>'remind_before_min')::int, 30),
              coalesce((v_entity->>'everyone')::boolean, false),
              nullif(payload->>'audio_path', ''),
              -- D-256 (R9): the words about this meeting, not the whole phrase of the batch
              nullif(btrim(v_entity->>'source_span'), ''),
              v_inbox,
              -- D-256: «Личное» of the director's form; absent = not private
              coalesce((v_entity->>'private')::boolean, false))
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
          source_audio_path, source_transcript, anchor_on, last_on, is_active, private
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
          nullif(payload->>'audio_path', ''),
          -- D-256 (R9): the series' own words — every meeting of it carries them, and whoever reads
          -- one meeting reads the rule (recurrence_rules_select)
          nullif(btrim(v_entity->>'source_span'), ''),
          v_start_at::date, v_start_at::date, true,
          -- D-256 (R7): «Личное» of the series lives on its rule (recurrence_spawn reads it)
          coalesce((v_entity->>'private')::boolean, false)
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
-- 10. recurrence_spawn (R7): body of 20261022120000_recurrence_live.sql:324; the next meeting of a
--     series is private when its rule is (`recurrence_rules.private`) — nothing else decides it (its
--     `source_transcript` is the rule's, which for a meeting series holds only the series' own
--     words — R9)
-- ---------------------------------------------------------------------------
create or replace function recurrence_spawn(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  r        recurrence_rules%rowtype;
  v_count  int := 0;
  v_at     timestamptz;                  -- the task's deadline / the meeting's start
  v_send   timestamptz;
  v_status task_status;
  v_id     uuid;
  v_next   date;
  v_made   boolean;
begin
  -- the series' own meetings invite nobody (notify_outbox_event_participant)
  perform set_config('pulse.recurrence_spawn', 'on', true);

  for r in
    select * from recurrence_rules
     where is_active and next_run_at is not null and next_run_at <= p_now and next_on is not null
     order by next_run_at
     limit 500
     for update skip locked
  loop
    v_at   := (r.next_on + r.at_time) at time zone 'Asia/Aqtobe';
    v_made := false;
    v_id   := null;

    if r.target = 'task' then
      if not exists (
        select 1 from profiles p where p.id = r.assignee_id and p.company_id = r.company_id and p.is_active
      ) then
        -- the person has left: the rule stops and says why on «Повторы»
        update recurrence_rules set is_active = false, stopped_reason = 'assignee_inactive' where id = r.id;
        continue;
      end if;

      -- a day a sleeping tick missed is not made late
      if v_at > p_now then
        v_send   := next_delivery_slot(r.company_id, p_now);
        v_status := case when v_send is null then 'sent'::task_status else 'scheduled'::task_status end;
        insert into tasks (
          company_id, author_id, assignee_id, title, body, deadline, priority, status,
          scheduled_send_at, source_audio_path, source_transcript, recurrence_rule_id, recurrence_on
        ) values (
          r.company_id, r.author_id, r.assignee_id, r.title, r.body, v_at, r.priority, v_status,
          v_send, r.source_audio_path, r.source_transcript, r.id, r.next_on
        )
        on conflict (recurrence_rule_id, recurrence_on) where recurrence_rule_id is not null do nothing
        returning id into v_id;
        v_made := true;
      end if;

      v_next := recurrence_next_on(r, r.next_on);
      update recurrence_rules
         set last_on     = case when v_made then r.next_on else last_on end,
             next_on     = v_next,
             next_run_at = case when v_next is null then null else recurrence_run_at(r, v_next) end
       where id = r.id;

    else
      if v_at > p_now then
        insert into events (
          company_id, author_id, title, body, location, starts_at, ends_at, remind_before_min,
          everyone, audio_path, source_transcript, recurrence_rule_id, recurrence_on, private
        ) values (
          r.company_id, r.author_id, r.title, r.body, r.location, v_at,
          case when r.duration_min is null then null else v_at + make_interval(mins => r.duration_min) end,
          -- (R9: a meeting series' rule holds only the series' own words — confirm_voice_batch and §1)
          r.remind_before_min, r.everyone, r.source_audio_path, r.source_transcript, r.id, r.next_on,
          -- D-256 (R7): «Личное» of the series is its rule's — never another meeting's, so a deleted
          -- or moved meeting cannot turn a private series open
          r.private
        )
        on conflict (recurrence_rule_id, recurrence_on) where recurrence_rule_id is not null do nothing
        returning id into v_id;

        if v_id is not null then
          insert into event_participants (event_id, user_id, status, responded_at)
          values (v_id, r.author_id, 'going', p_now);
          -- «всем» is the company of this day, a list — those of it who still work here
          insert into event_participants (event_id, user_id)
          select v_id, p.id from profiles p
           where p.company_id = r.company_id and p.is_active and p.role <> 'tv' and p.id <> r.author_id
             and (r.everyone or p.id = any (r.participant_ids))
          on conflict do nothing;
        end if;
        v_made := true;
      end if;

      v_next := recurrence_next_on(r, r.next_on);
      update recurrence_rules
         set last_on     = case when v_made then r.next_on else last_on end,
             next_on     = v_next,
             -- the following meeting is made as this one begins; one missed — at the next tick
             next_run_at = case when v_next is null then null when v_made then v_at else p_now end
       where id = r.id;
    end if;

    if v_id is not null then
      v_count := v_count + 1;
    end if;
  end loop;

  perform set_config('pulse.recurrence_spawn', '', true);
  return v_count;
end
$fn$;

-- ---------------------------------------------------------------------------
-- 11. events_due_reminders (R7, R15): body of 20260918150000_calendar_events.sql:656; «Скоро» still goes
--     to every participant but a blind seat, the wall's «скоро начнётся» (tv_events, with the title)
--     skips a private one
-- ---------------------------------------------------------------------------
create or replace function events_due_reminders(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  v_event events%rowtype;
  v_count int := 0;
begin
  for v_event in
    select * from events e
     where e.cancelled_at is null
       and e.reminded_at is null
       and e.starts_at - make_interval(mins => e.remind_before_min) <= p_now
       -- после долгого простоя вчерашние встречи не спамят
       and e.starts_at > p_now - interval '1 hour'
     order by e.starts_at
     for update skip locked
  loop
    insert into notification_deliveries (company_id, user_id, event_kind, meta)
    select v_event.company_id, ep.user_id, 'event_reminder',
           jsonb_build_object(
             'title', 'Скоро',
             'body', left(v_event.title, 80) || ' · ' ||
                     to_char(v_event.starts_at at time zone 'Asia/Aqtobe', 'HH24:MI') ||
                     coalesce(' · ' || v_event.location, ''),
             'url', '/calendar?e=' || v_event.id)
      from event_participants ep
     where ep.event_id = v_event.id and ep.status <> 'declined'
       -- D-256 (R15): not to a seat that reads nothing
       and not event_seat_blind(v_event.private, ep.added_by, ep.user_id);

    -- стена узнаёт тем же каналом, что о задачах; гостю названия нет (D-33)
    -- D-256 (R7): a private meeting never reaches the wall, its title least of all
    if not v_event.private then
      perform tv_emit(v_event.company_id, 'event', null, null, v_event.title, null, null);
    end if;

    update events set reminded_at = p_now where id = v_event.id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 12. The wall (R7): tv_calendar — body of 20261124180000_tenant_guards_tail.sql:417; tv_summary —
--     body of 20261201110000_department_numbers.sql:892. A private meeting is in neither, for the
--     wall and for the director's remote alike: it is the wall's picture
-- ---------------------------------------------------------------------------
create or replace function tv_calendar(p_guest boolean default false, p_days int default 7, p_from date default null)
returns jsonb
language plpgsql stable security definer set search_path = public
as $fn$
declare
  v_company uuid;
  v_from    timestamptz;
  v_days    int := least(greatest(coalesce(p_days, 7), 1), 42);
begin
  if coalesce(auth_role(), '') not in ('tv', 'director') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  v_company := auth_company_id();
  -- сутки компании, а не UTC (CLAUDE.md §6)
  v_from := coalesce(p_from, (now() at time zone 'Asia/Aqtobe')::date)::timestamp at time zone 'Asia/Aqtobe';

  return jsonb_build_object(
    'from', v_from,
    'days', v_days,
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id,
               'title', case when p_guest then null else e.title end,
               'starts_at', e.starts_at,
               'ends_at', e.ends_at,
               'location', case when p_guest then null else e.location end,
               'everyone', e.everyone,
               'people', (select count(*) from event_participants ep
                           where ep.event_id = e.id and ep.status <> 'declined'),
               'going', (select count(*) from event_participants ep
                          where ep.event_id = e.id and ep.status = 'going')
             ) order by e.starts_at)
        from (
          select * from events e
           where e.company_id = v_company and e.cancelled_at is null
             -- D-256 (R7): «Личное» is not the wall's
             and not e.private
             and e.starts_at >= v_from
             and e.starts_at < v_from + make_interval(days => v_days)
           order by e.starts_at
           limit 200
        ) e
    ), '[]'::jsonb)
  );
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
             -- D-256 (R7): «Личное» is not the wall's
             and not e.private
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
-- 13. respond_event (R15): body of 20260924150000_push_foundation.sql:176; a blind seat answers
--     nothing — the meeting is as absent to it. Same arguments: create or replace keeps the grants
-- ---------------------------------------------------------------------------
create or replace function respond_event(
  p_event uuid,
  p_status text,
  p_reason text default null
) returns event_participants
language plpgsql security definer set search_path = public
as $fn$
declare
  v_event events%rowtype;
  v_row   event_participants%rowtype;
  v_user  uuid := auth.uid();
  v_name  text;
  v_prev  text;
  v_mark  uuid;
begin
  if p_status not in ('going', 'declined') then
    raise exception 'bad_status' using errcode = 'P0001';
  end if;

  select * into v_event from events
   where id = p_event and company_id = auth_company_id() and cancelled_at is null;
  if v_event.id is null then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  select status, added_by into v_prev, v_mark from event_participants where event_id = p_event and user_id = v_user;

  -- D-256 (R15): a seat that reads nothing of the meeting answers nothing to it
  if event_seat_blind(v_event.private, v_mark, v_user) then
    raise exception 'event_not_found' using errcode = 'P0001';
  end if;

  -- отвечает только тот, кого позвали: чужое мероприятие ответа не принимает
  update event_participants
     set status       = p_status,
         reason       = case when p_status = 'declined' then nullif(p_reason, '') else null end,
         responded_at = now()
   where event_id = p_event and user_id = v_user
  returning * into v_row;

  if v_row.event_id is null then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;

  -- автор узнаёт об отказе сразу: состав встречи меняется здесь и сейчас — один раз
  if p_status = 'declined' and v_prev is distinct from 'declined' and v_event.author_id <> v_user then
    select split_part(full_name, ' ', 1) into v_name from profiles where id = v_user;
    insert into notification_deliveries (company_id, user_id, event_kind, meta)
    values (v_event.company_id, v_event.author_id, 'event_declined',
            jsonb_build_object(
              'title', 'Не сможет',
              'body', coalesce(v_name, 'Сотрудник') || ' · ' || left(v_event.title, 80) ||
                      coalesce(': ' || v_row.reason, ''),
              'url', '/calendar?e=' || v_event.id));
  end if;

  return v_row;
end;
$fn$;
