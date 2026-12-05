-- The 2026-12-04 review, the base's part. Thirteen rules, each in its own block:
--
--   1. recurrence_rules_select — a repeating order or meeting series is read by whoever reads what it
--      makes: the director, its author, its person, its participants (everyone, for a series of the
--      whole company), the head of the person's branch (`subordinates`, as tasks_select), and anybody
--      who sees a task or a meeting the rule made (the line on a task given to somebody else later).
--      The wall reads none, as before
--   2. task_messages — the cursor (`seq`) and the time (`created_at`) of a line are the base's: a
--      signed-in writer gets the next number and now(), whatever the row said. The service and the
--      ticks (no user) write as they say
--   3. push_subscriptions — the endpoint is https to a push service only, no port, no user part:
--      Google, Mozilla, Apple, Windows, exactly the list of lib/push/endpoint.ts. A stored row of
--      another address never receives a push (the sender skips it): it goes, and the rule holds for
--      every row. A browser only reads its own devices: the server registers,
--      switches and removes them (the service role), so the API roles write nothing here and the
--      two write policies go
--   4. Storage — `voice` takes audio only, up to 25 MB (the recognizer's own limit); the `voice` and
--      `photos` insert policies no longer let the wall's account in
--   5. Table privileges — TRUNCATE, TRIGGER and REFERENCES are taken from anon and authenticated on
--      every table of `public`, now and for tables made later (migrations run as postgres). Reads and
--      writes stay with RLS, as before
--   6. redeem_login_code — body of 20261014150000_login_codes.sql:152 with its limits as follows:
--      10 misses in 15 minutes from one address, or from one device, close them (unchanged). Misses
--      across the whole base no longer close the door for everybody: while the base has 200 misses
--      in 10 minutes, an address with a miss in the last day (the attempts are kept a day) is refused
--      (`too_many`); an address without one keeps its tries. Served by the partial indexes of login_attempts
--      (`login_attempts_ip` for the address, `login_attempts_at` for the base)
--   7. ops_delete_task — body of 20261104130000_ops_console.sql:1133, plus the chain of
--      delete_task (20261201100000_task_pairs.sql:754): the subtasks all the way down go with the task;
--      the journal row counts them (`deleted`)
--   8. update_company_settings — body of 20261130100000_head_rights.sql:1613, plus: what the company
--      pays for — which recognizer (`stt.provider`, `stt.fallback`), which parsing models and whether
--      a second one checks (`parser.model`, `.escalation_model`, `.escalate`) — and opening «Лаб» for the
--      whole team (`lab_for_all`) are chosen only where the developers' tools are on (`dev_tools`);
--      elsewhere a patch that moves one of them to a value other than its default is `forbidden`
--      (detail `dev_tools`), nothing written. Going back to the default is always the company's own
--      (closing «Лаб» too); a patch that carries them unchanged (a section arrives whole) passes. The
--      defaults are those of lib/settings.ts (tests/settings-sql-defaults.test.ts holds them equal).
--      The parser's kinds, the language and the company's parser rules (D-138) are not among them
--   9. ops_export_page(p_export, p_table, p_after jsonb, p_limit) — a page of the export goes on after
--      the last primary key it gave (`after`), so a row changed during the run is neither skipped nor
--      given twice. Answer: {rows, after} — `after` is the key of the last row, null on an empty page.
--      The offset form (uuid, text, int, int) stays for supabase/tests/052 until it moves to the key
--  10. departments_overview — body of 20261203100000_department_people_work.sql:47; the «stale»
--      threshold is worked out once per call (a materialized cte) from the two sections it reads, not
--      once per counted task from the whole settings row. Same answer
--  11. An index for the director's closed lane (`fetchSentTasks`: done, declined, revoked without a
--      department, newest closed first)
--  12. point_transactions — the company+person index carries `amount` and `source` too: the balances
--      view adds up from the index alone
--  13. tv_pairings and login_codes — the partial single-column twins of the plain foreign-key indexes
--      go (the plain ones stay: 052 and 074 want a plain index under every key to companies and
--      profiles). The (user_id, time) list indexes of notes and mind_boards are no twins: they hold
--      only the rows not in the bin, so the plain user_id indexes stay under their foreign keys
--
-- Signatures of 6, 7, 8 and 10 stay: create or replace keeps the grants. 9 is a new function:
-- service_role only, like the rest of the console's writers.

-- ---------------------------------------------------------------------------
-- 1. Repeating orders and series: read by whoever reads their work
-- ---------------------------------------------------------------------------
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
              or exists (select 1 from events e where e.recurrence_rule_id = recurrence_rules.id)));

-- ---------------------------------------------------------------------------
-- 2. A line's cursor and time are the base's
-- ---------------------------------------------------------------------------
-- Clients read a thread by `seq > last` and show `created_at`: both come from here for anybody
-- signed in — the browser through PostgREST and the functions a person calls. Without a user (the
-- service role, the ticks) the row is taken as written.
create or replace function task_messages_stamp() returns trigger
language plpgsql set search_path = public
as $fn$
begin
  if auth.uid() is not null then
    new.seq := nextval('public.task_messages_seq_seq'::regclass);
    new.created_at := now();
  end if;
  return new;
end
$fn$;

revoke execute on function task_messages_stamp() from public, anon, authenticated;

create trigger trg_task_messages_stamp
  before insert on task_messages
  for each row execute function task_messages_stamp();

-- ---------------------------------------------------------------------------
-- 3. A device: a push service's address, written by the server only
-- ---------------------------------------------------------------------------
-- the hosts of lib/push/endpoint.ts (`ENDPOINT_PATTERN`), no other; a row of another address is
-- never pushed to, so it goes before the rule is checked over the whole table
delete from push_subscriptions
 where endpoint !~* '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)(/|$)';
alter table push_subscriptions
  add constraint push_subscriptions_endpoint_service check (
    endpoint ~* '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)(/|$)'
  );

-- /api/push/subscribe, /api/push/devices and the sender write with the service role; a browser
-- reads its own row (the setup screen) under push_subscriptions_select and the column grant of
-- 20261124180000_tenant_guards_tail.sql
revoke insert, update, delete on public.push_subscriptions from anon, authenticated;
drop policy push_subscriptions_insert on public.push_subscriptions;
drop policy push_subscriptions_delete on public.push_subscriptions;

-- ---------------------------------------------------------------------------
-- 4. Storage: what `voice` takes, and who writes into `voice` and `photos`
-- ---------------------------------------------------------------------------
-- every recording the app makes is audio/mp4 or audio/webm (lib/voice/recorder.ts), with or without
-- its codecs; the wildcard takes them all
update storage.buckets
   set file_size_limit = 26214400,
       allowed_mime_types = array['audio/*']
 where id = 'voice';

-- the person's own folder of his own company, as before; the wall's account writes nothing
alter policy voice_insert_own on storage.objects
  with check (
    bucket_id = 'voice'
    and coalesce(public.auth_role(), '') <> 'tv'
    and (storage.foldername(name))[1] = public.auth_company_id()::text
    and (storage.foldername(name))[2] = auth.uid()::text
  );

alter policy photos_insert_own on storage.objects
  with check (
    bucket_id = 'photos'
    and coalesce(public.auth_role(), '') <> 'tv'
    and (storage.foldername(name))[1] = public.auth_company_id()::text
    and (storage.foldername(name))[2] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 5. Table privileges the API roles never use
-- ---------------------------------------------------------------------------
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke truncate, trigger, references on tables from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. redeem_login_code: the address's and the device's limits; a busy base slows each address
-- ---------------------------------------------------------------------------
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
begin
  if p_request_id is not null then
    select * into v_row from login_codes
     where redeem_request_id = p_request_id and code_hash = p_code_hash
       and used_at > now() - interval '10 minutes';
    if found then
      return json_build_object('ok', true, 'code_id', v_row.id, 'user_id', v_row.user_id, 'company_id', v_row.company_id);
    end if;
  end if;

  -- ten misses in fifteen minutes close the address, and the device
  select count(*) filter (where a.at > now() - interval '15 minutes'), count(*)
    into v_quarter, v_day
    from login_attempts a
   where a.ip_hash = p_ip_hash and not a.ok and a.at > now() - interval '1 day';
  v_shut := v_quarter >= 10
            or (p_device is not null
                and (select count(*) from login_attempts a
                      where a.device = p_device and not a.ok and a.at > now() - interval '15 minutes') >= 10);

  -- while the whole base has 200 misses in ten minutes, an address with a miss in the last day
  -- waits; an address without one keeps its tries, so nobody is shut out by the others' misses
  if not v_shut and v_day >= 1 then
    v_shut := (select count(*) from (select 1 from login_attempts a
                                      where not a.ok and a.at > now() - interval '10 minutes'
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

  insert into login_attempts (ip_hash, device, ok) values (p_ip_hash, left(p_device, 64), v_ok);

  if not v_ok then
    return json_build_object('ok', false, 'error', 'bad_code');
  end if;
  return json_build_object('ok', true, 'code_id', v_row.id, 'user_id', v_row.user_id, 'company_id', v_row.company_id);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 7. ops_delete_task: the task and its subtasks down the whole chain
-- ---------------------------------------------------------------------------
-- The body of delete_task without its role check: the ticket stands for it
create or replace function public.ops_delete_task(p_ticket uuid, p_company uuid, p_task uuid) returns void
language plpgsql security definer set search_path = public
as $fn$
declare
  v_ticket ops.tickets;
  v_status task_status;
  v_ids    uuid[];
  v_count  int;
begin
  v_ticket := ops.take(p_ticket, 'delete_task', p_company);

  select t.status into v_status
    from tasks t
   where t.id = p_task and t.company_id = p_company
     for update;

  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  -- a subtask is always younger than its order and never its own: the walk ends; the depth bounds it
  with recursive chain (id, depth) as (
    select p_task, 0
    union all
    select c.id, ch.depth + 1
      from tasks c
      join chain ch on c.delegated_from = ch.id
     where c.company_id = p_company and ch.depth < 64
  )
  select array_agg(distinct ch.id) into v_ids from chain ch;

  update point_transactions p set task_id = null where p.task_id = any(v_ids);
  update tasks t set parent_task_id = null where t.parent_task_id = any(v_ids);

  with gone as (
    delete from tasks t where t.id = any(v_ids) and t.company_id = p_company
    returning t.id
  )
  select count(*) into v_count from gone;

  perform ops.log(v_ticket, jsonb_build_object('task_id', p_task, 'status', v_status, 'deleted', v_count));
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 8. update_company_settings: what the company pays for, with the developers' tools only
-- ---------------------------------------------------------------------------
create or replace function update_company_settings(patch jsonb) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_company  uuid := auth_company_id();
  v_patch    jsonb := coalesce(patch, '{}'::jsonb) - 'dev_tools';
  v_current  jsonb;
  v_settings jsonb;
  v_bad      text[];
  v_paid     boolean;
begin
  if coalesce(auth_role(), '') not in ('director', 'secretary') then
    raise exception 'forbidden' using errcode = 'P0001';
  end if;
  v_bad := company_settings_problems(v_patch);
  if cardinality(v_bad) > 0 then
    raise exception 'invalid_settings' using errcode = 'P0001', detail = array_to_string(v_bad, ', ');
  end if;

  select c.settings into v_current from companies c where c.id = v_company for update;
  -- each value as the app reads it — absent is the default of lib/settings.ts — before and after the
  -- shallow merge the update below makes. A choice is a new value other than the default: going
  -- back to the default is never one
  if coalesce(v_current -> 'dev_tools', 'false'::jsonb) <> 'true'::jsonb then
    select coalesce(bool_or(n.val is distinct from k.dflt and n.val is distinct from o.val), false)
      into v_paid
      from (values ('{stt,provider}'::text[], '"openai"'::jsonb),
                   ('{stt,fallback}'::text[], 'null'::jsonb),
                   ('{parser,model}'::text[], '"claude-haiku-4-5"'::jsonb),
                   ('{parser,escalation_model}'::text[], '"claude-sonnet-5"'::jsonb),
                   ('{parser,escalate}'::text[], 'true'::jsonb)) k(path, dflt)
      cross join lateral (select coalesce(v_current #> k.path, k.dflt) as val) o
      cross join lateral (select coalesce((v_current || v_patch) #> k.path, k.dflt) as val) n;
    -- «Лаб» for the whole team only opens with the tools; closing it is always the company's own
    v_paid := v_paid
      or (coalesce((v_current || v_patch) -> 'lab_for_all', 'false'::jsonb) = 'true'::jsonb
          and coalesce(v_current -> 'lab_for_all', 'false'::jsonb) <> 'true'::jsonb);
    if v_paid then
      raise exception 'forbidden' using errcode = 'P0001', detail = 'dev_tools';
    end if;
  end if;

  update companies c set settings = c.settings || v_patch
   where c.id = v_company
  returning c.settings into v_settings;
  return coalesce(v_settings, '{}'::jsonb);
end;
$fn$;

-- ---------------------------------------------------------------------------
-- 9. The export pages by key
-- ---------------------------------------------------------------------------
create function public.ops_export_page(p_export uuid, p_table text, p_after jsonb, p_limit int) returns jsonb
language plpgsql security definer set search_path = public
as $fn$
declare
  v_company uuid := ops.export_company(p_export);
  v_keys    text[];
  v_mine    text;
  v_theirs  text;
  v_order   text;
  v_where   text;
  v_rows    jsonb;
  v_last    jsonb;
begin
  if p_table is null or not (p_table = any(ops.export_tables())) then
    raise exception 'bad_table' using errcode = 'P0001';
  end if;

  -- the table's primary key, column by column
  select array_agg(a.attname::text order by k.n)
    into v_keys
    from pg_index i
    cross join lateral unnest(i.indkey::int2[]) with ordinality k(attnum, n)
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
   where i.indrelid = format('public.%I', p_table)::regclass
     and i.indisprimary;
  if v_keys is null then
    raise exception 'bad_table' using errcode = 'P0001';
  end if;

  -- the key the last page ended on: every column of it, none empty
  if p_after is not null
     and (jsonb_typeof(p_after) <> 'object'
          or exists (select 1 from unnest(v_keys) k
                      where p_after -> k is null or jsonb_typeof(p_after -> k) = 'null')) then
    raise exception 'bad_after' using errcode = 'P0001';
  end if;

  select string_agg(format('x.%I', u.k), ', ' order by u.n),
         string_agg(format('r.%I', u.k), ', ' order by u.n),
         string_agg(format('t.%I', u.k), ', ' order by u.n)
    into v_mine, v_theirs, v_order
    from unnest(v_keys) with ordinality u(k, n);

  v_where := case p_table
    when 'companies'          then 'x.id = $1'
    when 'announcement_acks'  then 'x.announcement_id in (select a.id from public.announcements a where a.company_id = $1)'
    when 'event_participants' then 'x.event_id in (select e.id from public.events e where e.company_id = $1)'
    else 'x.company_id = $1'
  end;

  if p_after is null then
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t) order by %3$s), ''[]''::jsonb)
         from (select x.* from public.%1$I x where %2$s order by %4$s limit $3) t',
      p_table, v_where, v_order, v_mine)
      into v_rows
      using v_company, p_after, least(greatest(coalesce(p_limit, 500), 1), 1000);
  else
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t) order by %3$s), ''[]''::jsonb)
         from (select x.* from public.%1$I x
                cross join jsonb_populate_record(null::public.%1$I, $2) r
               where %2$s and (%4$s) > (%5$s)
               order by %4$s limit $3) t',
      p_table, v_where, v_order, v_mine, v_theirs)
      into v_rows
      using v_company, p_after, least(greatest(coalesce(p_limit, 500), 1), 1000);
  end if;

  v_last := v_rows -> -1;
  return jsonb_build_object(
    'rows', v_rows,
    'after', case when v_last is null then null
                  else (select jsonb_object_agg(k, v_last -> k) from unnest(v_keys) k) end);
end;
$fn$;

revoke execute on function public.ops_export_page(uuid, text, jsonb, int) from public, anon, authenticated;
grant execute on function public.ops_export_page(uuid, text, jsonb, int) to service_role;

-- ---------------------------------------------------------------------------
-- 10. departments_overview: the threshold once
-- ---------------------------------------------------------------------------
create or replace function departments_overview(p_now timestamptz default now())
returns table (department_id uuid, open int, in_work int, waiting int, overdue int, stale int,
               direct_open int, direct_in_work int, direct_waiting int)
language sql stable security definer set search_path = public
as $fn$
  with recursive me as (
    select auth_company_id() as company_id, coalesce(auth_role(), '') as role, auth.uid() as uid
  ),
  -- worked out once per call, from the two sections it reads (the report's calendar and the
  -- threshold), not from the whole settings row once per counted task
  cfg as materialized (
    select departments_stale_before(
             jsonb_build_object('daily_report', c.settings -> 'daily_report',
                                'departments', c.settings -> 'departments'),
             p_now) as before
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
  ),
  -- the director's own tasks (his lane, department_id null) to the people of each department — whoever
  -- is in it now, a group's people in the group (D-241). One line a piece of work: in the director's
  -- view an order a head passed down is counted here, its subtask is not counted above (lane); in a
  -- head's view he counts the subtask above, so an order passed down is not counted here again, nor
  -- his own task
  direct as (
    select p.department_id as id,
           count(*)::int as open,
           count(*) filter (where t.status in ('accepted', 'in_progress', 'rework'))::int as in_work,
           count(*) filter (where t.status in ('pending_review', 'declined'))::int as waiting
      from tasks t
      join profiles p on p.id = t.assignee_id and p.company_id = t.company_id
     where t.company_id = (select me.company_id from me)
       and t.department_id is null
       and t.status in ('sent', 'accepted', 'in_progress', 'rework', 'pending_review', 'declined')
       and p.department_id in (select s.id from scope s)
       and t.assignee_id is distinct from (select me.uid from me)
       and ((select me.role from me) in ('director', 'secretary')
            or not exists (select 1 from tasks e
                            where e.delegated_from = t.id
                              and e.status in ('scheduled', 'sent', 'accepted', 'in_progress', 'rework', 'pending_review')))
     group by p.department_id
  )
  select s.id,
         count(t.id)::int,
         count(t.id) filter (where t.status in ('accepted', 'in_progress', 'rework'))::int,
         count(t.id) filter (where t.status in ('pending_review', 'declined'))::int,
         count(t.id) filter (where t.status in ('sent', 'accepted', 'in_progress', 'rework')
                               and t.deadline is not null and t.deadline < p_now)::int,
         count(t.id) filter (where t.status in ('sent', 'accepted', 'in_progress', 'rework')
                               and t.deadline is not null and t.deadline < p_now
                               and (t.deadline at time zone 'Asia/Aqtobe')::date < cfg.before)::int,
         coalesce(dr.open, 0),
         coalesce(dr.in_work, 0),
         coalesce(dr.waiting, 0)
    from scope s
    cross join cfg
    left join direct dr on dr.id = s.id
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
   group by s.id, cfg.before, dr.open, dr.in_work, dr.waiting
   order by s.id;
$fn$;

-- ---------------------------------------------------------------------------
-- 11. The director's closed lane, newest closed first
-- ---------------------------------------------------------------------------
create index tasks_lane_closed_idx on tasks (company_id, closed_at desc nulls last, created_at desc)
  where department_id is null and status in ('done', 'declined', 'revoked');

-- ---------------------------------------------------------------------------
-- 12. Balances from the index alone
-- ---------------------------------------------------------------------------
drop index point_transactions_company_user_created_idx;
create index point_transactions_company_user_created_idx
  on point_transactions (company_id, user_id, created_at) include (amount, source);

-- ---------------------------------------------------------------------------
-- 13. tv_pairings and login_codes: one index a column
-- ---------------------------------------------------------------------------
drop index if exists tv_pairings_company;
drop index if exists tv_pairings_tv_user;
drop index if exists tv_pairings_confirmed_by;
-- the open codes of a company are counted over login_codes_company_id_idx
drop index if exists login_codes_company_open;
