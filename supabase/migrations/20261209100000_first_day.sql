-- D-266: the first day of a pilot — people sign in in one room, most of them have no pushes yet, and
-- many have not opened the app at all. Four rules:
--
--   1. Sign-in by code (redeem_login_code, issue_login_code). A code the base never issued is a guess:
--      it counts against the address, 40 of them in 15 minutes close it (the device keeps 10). A code
--      the base knows but that no longer opens — expired, used, replaced by a newer one, its person
--      gone — is a person's own old code, not a guess: the try is kept with `stale`; twenty of them
--      an address sends free in 15 minutes, past twenty they count as its guesses. The busy base (200
--      misses in ten minutes across the base hold back an address with any miss in the day) does not
--      count them at all: one address with one old code does not hold every office back. The device's
--      ten counts every miss, as before. The answer is one for both, `bad_code` word for word, and the base looks the code up on every miss,
--      found or not (login_codes_hash), so neither the words nor the time tell a guesser more than
--      before. A code lives 60 minutes (lib/login-code/code.ts passes it; the default says the same);
--      a company holds at most 60 open codes. One try at a time per address and device, one use per
--      code, a new code cancelling the open one — as they were.
--      The first sign-in is stamped on the card, once: profiles.first_seen_at (null — never signed
--      in). A code taken stamps it (redeem_login_code); any other sign-in (a password) is stamped by
--      first_seen_due from the traces the base keeps — the account's last sign-in, a session, a code
--      taken, a report handed in — on the sweep's morning and evening ticks. This migration stamps
--      every card from those traces once. Nobody moves or clears a stamp, the service included; no
--      signed-in caller writes one, the director's own card included (profiles_guard).
--   2. «Уведомления не доходят» (team_channel_alerts_due): one push to a director per run, whoever
--      lost their channel — one person by name as before, several by number («Уведомления не
--      включены у 16 человек», the first names, a link to the team). Each person is told once a week
--      as before: the push names them in meta.person_ids (one person's id stays in meta.person_id
--      too) — twenty at most, the push goes to the phone whole; meta.person_count says how many, and
--      the ones counted but not named are told by it too. A digest that folds such a push counts its
--      people, not its rows (director_digests_due).
--   3. The daily report is not expected from a person who has never signed in, and from one who has —
--      from the working day after the first sign-in: no «не сдан», no fine, no «Сдайте отчёт».
--      daily_report_since(first seen, joined) says from when. The morning tick
--      (daily_reports_due_missed), the evening reminder (daily_report_reminders_due) and the screens'
--      worked-out days (team_daily_report_day, team_daily_report_period, team_daily_reports_feed) read
--      it where they read the day the person joined. A day with a row stays the row's: a report handed
--      in on the day of the first sign-in counts, and the rows written before stay as they are and
--      count as they did. «Напомнить» (remind_daily_report) skips by the same rule: whoever has never
--      signed in (`not_signed_in`) and whoever signed in for the first time today (`first_day`).
--   4. A company without its own fine for a missed report gets none: the default of
--      points_rules.daily_report_missed is 0, as lib/settings.ts says (daily_reports_due_missed,
--      my_daily_report). The stored settings of every company are not touched.
-- Each function is the body in force (supabase/SCHEMA.md) with the change named above it; the grants
-- are said again as they stand.

-- ---------------------------------------------------------------------------
-- 1. Sign-in: by code, and the first one stamped
-- ---------------------------------------------------------------------------
alter table login_attempts add column stale boolean not null default false;
comment on column login_attempts.stale is 'D-266: the code exists but no longer opens (expired, used, replaced) — not a guess: the address counts it only past twenty in 15 minutes, the busy base never; the device counts it';

comment on table login_codes is 'one-time sign-in codes (D-135, D-266): HMAC only, 60 minutes, once; service role only';

-- the look-up on every miss: one index probe whatever the code was
create index login_codes_hash on login_codes (code_hash);

alter table profiles add column first_seen_at timestamptz;
comment on column profiles.first_seen_at is 'D-266: the first sign-in — null until then; set once (a code taken: redeem_login_code; another sign-in: first_seen_due), never moved or cleared; the daily report is expected from the day after it';

-- profiles_guard — body of 20261207110000_guards_in_sql.sql:45, plus the stamp of the first sign-in:
-- set once and never moved or cleared, whoever writes; no signed-in caller writes it at all
create or replace function profiles_guard() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_role  text;
  v_probe profiles;
begin
  -- the first sign-in is stamped once and stays (D-266): nobody moves or clears it — the service, a
  -- tick, the console included
  if old.first_seen_at is not null and new.first_seen_at is distinct from old.first_seen_at then
    raise exception 'forbidden_field_update' using errcode = 'P0001';
  end if;

  if auth.uid() is null then
    return new;                                            -- service role / cron
  end if;

  -- written once, by the server, or read by nobody: no person changes them on any card, his own and
  -- the director's included (D-226); the first sign-in's stamp is the sign-in's own (D-266)
  if new.id                   is distinct from old.id
     or new.created_at        is distinct from old.created_at
     or new.first_seen_at     is distinct from old.first_seen_at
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

-- The earliest sign-in the base can see of a person: the account's last sign-in (set at the first
-- one, moved by each later one), the sessions alive, the codes taken (kept 30 days), the reports
-- handed in; null — none of them
create function first_seen_trace(p_user uuid) returns timestamptz
language sql stable security definer set search_path = public
as $fn$
  select least(
    (select u.last_sign_in_at from auth.users u where u.id = p_user),
    (select min(s.created_at) from auth.sessions s where s.user_id = p_user),
    (select min(c.used_at) from login_codes c where c.user_id = p_user),
    (select min(r.submitted_at) from daily_reports r where r.user_id = p_user and r.status = 'submitted'))
$fn$;

comment on function first_seen_trace(uuid) is
  'D-266: the earliest sign-in the base can see of a person (last sign-in, sessions, codes taken, reports handed in); null — none';

-- The safety net of the stamp: whoever has a trace of a sign-in and no stamp yet gets the trace's
-- time — a password sign-in passes no function of ours. A stamp once set is never touched. Called by
-- the morning tick and the evening reminder (daily_reports_due_missed, daily_report_reminders_due),
-- so each of them reads the stamps of the people who came since the last sweep
create function first_seen_due(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  v_count int;
begin
  update profiles p
     set first_seen_at = f.first_in
    from (select x.id, first_seen_trace(x.id) as first_in
            from profiles x
           where x.first_seen_at is null) f
   where p.id = f.id and p.first_seen_at is null
     and f.first_in is not null and f.first_in <= p_now;
  get diagnostics v_count = row_count;
  return v_count;
end
$fn$;

comment on function first_seen_due(timestamptz) is
  'D-266: stamps profiles.first_seen_at from the traces of a sign-in where it is still null; the sweep''s';

revoke execute on function first_seen_trace(uuid) from public, anon, authenticated;
revoke execute on function first_seen_due(timestamptz) from public, anon, authenticated;
grant execute on function first_seen_due(timestamptz) to service_role;

-- every card once, from what the base can see now
update profiles p set first_seen_at = first_seen_trace(p.id)
 where p.first_seen_at is null and first_seen_trace(p.id) is not null;

-- redeem_login_code — body of 20261207110000_guards_in_sql.sql:402; the address counts guesses, 40
-- of them, and old codes past twenty; a known code that no longer opens is written `stale` and the
-- busy base skips it; a code taken stamps the first sign-in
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
  v_old     int;      -- the address's old codes (stale) in the last 15 minutes
  v_stale   boolean := false;  -- the code exists but no longer opens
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

  -- forty guesses in fifteen minutes close the address: an office signs in from one address (D-266).
  -- A person's own old code (stale) is no guess — twenty of them an address sends free in fifteen
  -- minutes, past twenty they count as guesses, so one old code is no endless key. Ten misses of any
  -- kind close the device
  select count(*) filter (where a.at > now() - interval '15 minutes' and not a.stale),
         count(*) filter (where a.at > now() - interval '15 minutes' and a.stale),
         count(*)
    into v_quarter, v_old, v_day
    from login_attempts a
   where a.ip_hash = p_ip_hash and not a.ok and a.at > now() - interval '1 day';
  v_quarter := v_quarter + greatest(v_old - 20, 0);
  v_shut := v_quarter >= 40
            or (p_device is not null
                and (select count(*) from login_attempts a
                      where a.device = p_device and not a.ok and a.at > now() - interval '15 minutes') >= 10);

  -- while the whole base has 200 misses in ten minutes, an address with a miss in the last day
  -- waits; an address without one keeps its tries, so nobody is shut out by the others' misses. Old
  -- codes are no guessing at the base: one address sending one old code over and over does not put
  -- every office with a typo of the day out (D-266)
  if not v_shut and v_day >= 1 then
    v_shut := (select count(*) from (select 1 from login_attempts a
                                      where not a.ok and not a.stale and a.at > now() - interval '10 minutes'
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

  -- a code the base knows that no longer opens — expired, used, replaced, its person gone — is a
  -- person's old code (D-266). The look runs on every miss, found or not: the same answer and the
  -- same work either way
  if not v_ok then
    v_stale := exists (select 1 from login_codes c where c.code_hash = p_code_hash);
  end if;

  insert into login_attempts (ip_hash, device, ok, stale) values (p_ip_hash, left(p_device, 64), v_ok, v_stale);

  if not v_ok then
    return json_build_object('ok', false, 'error', 'bad_code');
  end if;

  -- the first sign-in, stamped once (D-266): the daily report is expected from the day after it; a
  -- later code moves nothing
  update profiles set first_seen_at = now() where id = v_row.user_id and first_seen_at is null;
  return json_build_object('ok', true, 'code_id', v_row.id, 'user_id', v_row.user_id, 'company_id', v_row.company_id);
end;
$fn$;

-- issue_login_code — body of 20261104130000_ops_console.sql:1510; 60 minutes by default, 60 open codes
create or replace function public.issue_login_code(p_user_id uuid, p_issued_by uuid, p_code_hash text, p_ttl_seconds integer default 3600, p_request_id uuid default null::uuid)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_company uuid;
  v_active  boolean;
  v_id      uuid;
  v_expires timestamptz;
begin
  if p_request_id is not null and exists (select 1 from login_codes where issue_request_id = p_request_id) then
    raise exception 'duplicate' using errcode = 'P0001';
  end if;

  select company_id, is_active into v_company, v_active from profiles where id = p_user_id;
  if v_company is null
     or (p_issued_by is not null
         and not exists (select 1 from profiles where id = p_issued_by and company_id = v_company and is_active)) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if not v_active then
    raise exception 'inactive' using errcode = 'P0001';
  end if;
  if p_ttl_seconds < 60 or p_ttl_seconds > 86400 then
    raise exception 'bad_ttl' using errcode = 'P0001';
  end if;

  -- issuing is rare and human: the place to forget old rows
  delete from login_attempts where at < now() - interval '1 day';
  delete from login_codes where issued_at < now() - interval '30 days';

  -- an expired open code still holds its hash in the unique index
  update login_codes set cancelled_at = now()
   where used_at is null and cancelled_at is null and expires_at <= now()
     and (code_hash = p_code_hash or user_id = p_user_id);

  -- a whole office gets its codes in one sitting (D-266)
  if (select count(*) from login_codes
       where company_id = v_company and used_at is null and cancelled_at is null
         and expires_at > now() and user_id <> p_user_id) >= 60 then
    raise exception 'too_many_codes' using errcode = 'P0001';
  end if;

  update login_codes set cancelled_at = now()
   where user_id = p_user_id and used_at is null and cancelled_at is null;

  begin
    insert into login_codes (company_id, user_id, issued_by, code_hash, expires_at, issue_request_id)
    values (v_company, p_user_id, p_issued_by, p_code_hash, now() + make_interval(secs => p_ttl_seconds), p_request_id)
    returning id, expires_at into v_id, v_expires;
  exception when unique_violation then
    raise exception 'collision' using errcode = 'P0001';
  end;

  return json_build_object('id', v_id, 'expires_at', v_expires);
end;
$function$;

revoke execute on function redeem_login_code(text, text, text, uuid, text) from public, anon, authenticated;
revoke execute on function issue_login_code(uuid, uuid, text, int, uuid) from public, anon, authenticated;
grant execute on function redeem_login_code(text, text, text, uuid, text) to service_role;
grant execute on function issue_login_code(uuid, uuid, text, int, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 2. «Уведомления не доходят»: one push a run
-- ---------------------------------------------------------------------------
-- team_channel_alerts_due — body of 20261207130000_alerts_once.sql:201; the people of a company go
-- into one push to each director, twenty by id, all by number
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
       -- once a week per person: a push names its people in person_ids, and a push of one person
       -- (any push before D-266 as well) in person_id. A push of more people than it names counted
       -- the rest: whoever of its company was without pushes in the day before it was in its number
       and not exists (
             select 1 from notification_deliveries a
              where a.event_kind = 'team_channel'
                and a.created_at > p_now - interval '7 days'
                and (a.meta ->> 'person_id' = d.user_id::text
                     or a.meta -> 'person_ids' ? d.user_id::text
                     or (a.company_id = d.company_id
                         and case when a.meta ->> 'person_count' ~ '^[0-9]+$' then (a.meta ->> 'person_count')::int end
                             > jsonb_array_length(a.meta -> 'person_ids')
                         and exists (
                               select 1 from notification_deliveries f
                                where f.user_id = d.user_id and f.status = 'failed'
                                  and (f.last_error = 'no_subscription' or f.last_error like 'push %')
                                  and f.created_at > a.created_at - interval '24 hours'
                                  and f.created_at <= a.created_at))))
     order by d.user_id, d.created_at desc
  ),
  -- the company's people of this run go into one push to each director (D-266): a first morning
  -- with sixteen people without pushes is one push, not sixteen
  team as (
    select dead.company_id,
           count(*)::int as n,
           (count(*) filter (where dead.last_error = 'no_subscription'))::int as off,
           -- the push goes to the phone whole: twenty people by id at most, the rest by number, so it
           -- stays small however many there are
           to_jsonb((array_agg(dead.user_id order by dead.who, dead.user_id))[1:20]) as ids,
           array_to_string((array_agg(dead.who order by dead.who, dead.user_id))[1:3], ', ') as names,
           -- the one person, when there is one
           (array_agg(dead.user_id))[1] as one_id,
           (array_agg(dead.who))[1] as one_who,
           (array_agg(dead.last_error))[1] as one_error,
           (array_agg(dead.failed_at))[1] as one_failed_at
      from dead
     group by dead.company_id
  )
  insert into notification_deliveries (company_id, user_id, event_kind, meta)
  select team.company_id, dir.id, 'team_channel',
         case when team.n = 1 then
           -- one person: by name, to their card
           jsonb_build_object(
             'title', 'Уведомления не доходят · ' || team.one_who,
             'body', case when team.one_error = 'no_subscription'
                          then 'Уведомления не включены — задачи увидит, только открыв Pulse. Карточка → «Прислать проверку»'
                          else 'Пуш в ' || to_char(team.one_failed_at at time zone 'Asia/Aqtobe', 'HH24:MI') ||
                               ' не прошёл — пусть откроет Pulse и включит уведомления заново' end,
             'url', '/people/' || team.one_id || '/edit',
             'tag', 'team:' || team.one_id,
             'person_id', team.one_id,
             'person_ids', team.ids)
         else
           -- several: how many and who first, to the team, where each one's state is shown
           jsonb_build_object(
             'title', case when team.off = team.n
                           then 'Уведомления не включены у ' || ru_plural(team.n, 'человека', 'человек', 'человек')
                           else 'Уведомления не доходят до ' || ru_plural(team.n, 'человека', 'человек', 'человек') end,
             'body', team.names || case when team.n > 3 then ' и ещё ' || (team.n - 3) else '' end ||
                     case when team.off = team.n then ' — задачи увидят, только открыв Pulse'
                          when team.off = 0 then ' — пуш не прошёл, пусть откроют Pulse и включат уведомления заново'
                          else ' — у ' || team.off || ' не включены, у ' || (team.n - team.off) || ' пуш не прошёл' end,
             'url', '/people',
             'tag', 'team:channel',
             'person_ids', team.ids,
             'person_count', team.n)
         end
    from team
    join profiles dir on dir.company_id = team.company_id and dir.role = 'director' and dir.is_active
   where coalesce(notify_prefs_of(dir.id) -> 'modes' ->> 'team', 'now') <> 'off';
  get diagnostics v_count = row_count;
  return v_count;
end
$fn$;

-- director_digests_due — body of 20261207130000_alerts_once.sql:253; `team` counts the people of a
-- push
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
           -- «Уведомления не доходят» names its people (D-266): the digest says how many people —
           -- person_count when the push says it, else the people it names, else one
           coalesce(sum(case when d.category = 'team'
                             then case when d.meta ->> 'person_count' ~ '^[0-9]+$'
                                       then greatest((d.meta ->> 'person_count')::int, 1)
                                       when jsonb_typeof(d.meta -> 'person_ids') = 'array'
                                       then greatest(jsonb_array_length(d.meta -> 'person_ids'), 1) else 1 end
                        end), 0)::int as team,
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

revoke execute on function team_channel_alerts_due(timestamptz) from public, anon, authenticated;
revoke execute on function director_digests_due(timestamptz) from public, anon, authenticated;
grant execute on function team_channel_alerts_due(timestamptz) to service_role;
grant execute on function director_digests_due(timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- 3. The daily report waits for the first sign-in
-- ---------------------------------------------------------------------------
-- From when a person's daily report is expected: the start of the local day after the first sign-in
-- (p_first_seen, profiles.first_seen_at), never before the person joined (p_joined); infinity while
-- they have never signed in
create function daily_report_since(p_first_seen timestamptz, p_joined timestamptz) returns timestamptz
language sql stable set search_path = public
as $fn$
  select case when p_first_seen is null then 'infinity'::timestamptz
              else greatest(p_joined, ((p_first_seen at time zone 'Asia/Aqtobe')::date + 1)::timestamp at time zone 'Asia/Aqtobe')
         end
$fn$;

comment on function daily_report_since(timestamptz, timestamptz) is
  'D-266: from when a person''s daily report is expected — the local day after the first sign-in (profiles.first_seen_at), not before joining; infinity until the first sign-in';

revoke execute on function daily_report_since(timestamptz, timestamptz) from public, anon, authenticated;

-- daily_reports_due_missed — body of 20261103120000_daily_report_soft_start.sql:458; the stamps first;
-- a person is due from daily_report_since; no fine of its own is no fine (point 4)
create or replace function daily_reports_due_missed(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = public
as $fn$
declare
  v_local   timestamp := p_now at time zone 'Asia/Aqtobe';
  v_today   date := v_local::date;
  c         record;
  v_start   date;
  v_first   date;
  v_last    date;
  v_penalty int;
  v_n       int;
  v_count   int := 0;
begin
  -- whoever signed in since the last sweep without a code gets the stamp first (D-266)
  perform first_seen_due(p_now);

  for c in
    select co.id, co.settings from companies co where daily_report_on(co.settings)
  loop
    v_start := daily_report_started_on(c.settings);
    if v_start is null then
      -- the module's first tick here: fines count from today, never backwards
      update companies co
         set settings = jsonb_set(co.settings, '{daily_report}',
               case when jsonb_typeof(co.settings -> 'daily_report') = 'object'
                    then co.settings -> 'daily_report' else '{}'::jsonb end
               || jsonb_build_object('started_on', to_char(v_today, 'YYYY-MM-DD')))
       where co.id = c.id;
      continue;
    end if;

    -- yesterday closes only once the company's morning has come (the delivery window opens,
    -- 08:00 by default): a minute tick would fine at 00:01 and leave no room for a report sent
    -- offline before midnight; the daily Hobby cron (08:xx Aqtobe) closes it on its run
    v_last := v_today - case when v_local::time >= (case when (c.settings -> 'delivery_window' ->> 'from') ~ '^[0-9]{2}:[0-9]{2}$'
                                                         then (c.settings -> 'delivery_window' ->> 'from')::time
                                                         else time '08:00' end)
                             then 1 else 2 end;

    -- the days not closed yet: from started_on, after the last closed one, at most a week back
    v_first := greatest(v_start, v_today - 7, daily_report_checked_on(c.settings) + 1);
    continue when v_first > v_last;

    v_penalty := case when coalesce(c.settings ->> 'points_enabled', 'false') = 'true'
                      then abs(points_rule(c.settings, 'daily_report_missed', 0)) else 0 end;

    -- not those away or inactive now, nor those who came after the day or had not signed in before
    -- it (D-266)
    with missed as (
      insert into daily_reports (company_id, user_id, report_date, status)
      select c.id, p.id, d.day, 'missed'
        from (select g::date as day
                from generate_series(v_first::timestamp, v_last::timestamp, interval '1 day') g) d
        join profiles p
          on p.company_id = c.id and p.is_active and team_role(p.role) and p.availability = 'active'
         and daily_report_since(p.first_seen_at, p.created_at) < ((d.day + 1)::timestamp at time zone 'Asia/Aqtobe')
       where daily_report_workday(c.settings, d.day)
      on conflict (user_id, report_date) do nothing
      returning id, user_id, report_date
    ),
    fined as (
      -- a minus is never public (D-45): tv_events_points and Эфир skip auto_rule and amounts ≤ 0
      insert into point_transactions (company_id, user_id, amount, reason, source, rule_code, daily_report_id)
      select c.id, m.user_id, -v_penalty, 'не сдан отчёт за ' || to_char(m.report_date, 'DD.MM'),
             'auto_rule'::point_source, 'daily_report_missed', m.id
        from missed m
       where v_penalty > 0
         -- D-155 §1: the row is written for everybody, the minus only for one who has handed in
         -- a report before that day
         and exists (select 1 from daily_reports r
                       where r.user_id = m.user_id and r.status = 'submitted' and r.report_date < m.report_date)
      on conflict (daily_report_id, rule_code) where daily_report_id is not null do nothing
      returning 1
    )
    select count(*)::int into v_n from missed;
    v_count := v_count + v_n;

    -- the days are closed: whoever was skipped (away, not there yet) stays free of them for good
    update companies co
       set settings = jsonb_set(co.settings, '{daily_report,checked_on}', to_jsonb(to_char(v_last, 'YYYY-MM-DD')))
     where co.id = c.id;
  end loop;
  return v_count;
end
$fn$;

-- daily_report_reminders_due — body of 20261207130000_alerts_once.sql:429; the stamps first; nobody
-- is reminded of a report that is not expected yet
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
           'body', 'Что сделали сегодня — одной строкой; задачи дня уже в отчёте',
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

-- team_daily_report_day — body of 20261202120000_head_reports.sql:76; the day's state counts from
-- daily_report_since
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
           -- the days before it are not due (D-266)
           daily_report_since(p.first_seen_at, p.created_at) as since,
           (p.is_active and team_role(p.role)) as active
      from profiles p
     where p.company_id = v_company
       and (v_branch is null or p.id = any(v_branch))
       and ((p.is_active and team_role(p.role))
         or exists (select 1 from daily_reports r where r.user_id = p.id and r.report_date = v_day))
  ),
  x as (
    select pe.id, pe.full_name, pe."position", pe.avatar_url, pe.availability, pe.active,
           daily_report_state(v_settings, v_day, v_today, r.status, pe.availability, pe.since, pe.active) as state,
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

-- team_daily_report_period — body of 20261202120000_head_reports.sql:204; the grid counts from
-- daily_report_since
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
           -- the days before it are not due (D-266)
           daily_report_since(p.first_seen_at, p.created_at) as since,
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
                  or pe.since >= dd.day_end then 'off'
                when pe.availability <> 'active' then 'away'
                when dd.day <= v_checked then 'away'
                when dd.day < v_today then 'missed'
                else 'pending'
           end as state,
           (dd.workday and dd.day >= v_begin and dd.day <= v_today
             -- a day with a row stays counted as it was written: the report handed in on the day of
             -- the first sign-in, a «не сдан» written before D-266
             and (pe.since < dd.day_end or r.id is not null)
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

-- team_daily_reports_feed — body of 20261202120000_head_reports.sql:436; the grid counts from
-- daily_report_since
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
    select p.id, p.full_name, p.avatar_url, p.availability, p.created_at,
           -- the days before it are not due (D-266)
           daily_report_since(p.first_seen_at, p.created_at) as since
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
                  or pe.since >= dd.day_end then 'off'
                when pe.availability <> 'active' then 'away'
                when dd.day <= v_checked then 'away'
                when dd.day < v_today then 'missed'
                else 'pending'
           end as state,
           (dd.workday and dd.day >= v_begin and dd.day <= v_today
             -- a day with a row stays counted as it was written (see team_daily_report_period)
             and (pe.since < dd.day_end or r.id is not null)) as due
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

-- remind_daily_report — body of 20261207130000_alerts_once.sql:471; whoever today's report is not
-- expected of is skipped: never signed in (`not_signed_in`), signed in for the first time today
-- (`first_day`)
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

revoke execute on function daily_reports_due_missed(timestamptz) from public, anon, authenticated;
revoke execute on function daily_report_reminders_due(timestamptz) from public, anon, authenticated;
grant execute on function daily_reports_due_missed(timestamptz) to service_role;
grant execute on function daily_report_reminders_due(timestamptz) to service_role;
revoke execute on function team_daily_report_day(date) from public, anon;
revoke execute on function team_daily_report_period(date, date) from public, anon;
revoke execute on function team_daily_reports_feed(date, int, uuid, text, boolean) from public, anon;
revoke execute on function remind_daily_report(uuid[], uuid) from public, anon;
grant execute on function team_daily_report_day(date) to authenticated, service_role;
grant execute on function team_daily_report_period(date, date) to authenticated, service_role;
grant execute on function team_daily_reports_feed(date, int, uuid, text, boolean) to authenticated, service_role;
grant execute on function remind_daily_report(uuid[], uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. No fine of its own — no fine
-- ---------------------------------------------------------------------------
-- my_daily_report — body of 20261103120000_daily_report_soft_start.sql:51; the fine said in advance
-- defaults to 0, as the tick's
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
