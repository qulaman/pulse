-- Rules that stood only in the app now stand in SQL too (principle 6), each tried as a direct
-- request of role authenticated:
-- 1. Cards (profiles_guard): nobody changes the role, the activity or the manager of his own card,
--    the director neither; the wall's login stays a kiosk and nobody becomes one, whoever edits the
--    card; the director and the secretary still change these on the others' cards, and the service
--    (no uid) changes anything.
-- 2. Tasks (tasks_field_guard): what a task is and where it came from — its author, its birth, its
--    stamps without a transition, its recording, its source link, its repeating rule — the director
--    does not rewrite either; his words, date and the person of a held task stay his; delete_task
--    still unlinks what came from the task it deletes, and a repeating rule deleted lets its tasks go.
-- 3. The wall's pairing by code is gone: its tables and functions.
-- 4. Sign-in by code (redeem_login_code): a try holds a lock on its address and on its device;
--    its answers are the same, word for word.
-- 5. Company settings (update_company_settings): a key the app does not read is refused; the
--    sections the app reads without a fallback of their own are refused in a shape the app would
--    refuse and pass in every shape it reads; the daily report's bookmark `checked_on` never moves
--    back nor goes away with a save; the helpers are closed to the API roles.
-- Every refusal and every «it would pass» is tried through pg_temp.attempt: the request runs and is
-- undone, so one check never leans on another. Own fixtures: company A — director DA, secretary SA,
-- employees EA and EB, the wall TA; tasks t1…t6; two repeating rules; a sign-in code for EB.
begin;
select plan(43);

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
-- Runs the statement as the current role and claims, then undoes it: answers the error it raised
-- (message, and « / detail» when there is one) or `lived N` with the rows it touched
create function pg_temp.attempt(p_sql text) returns text
language plpgsql as $$
declare
  v_n      bigint;
  v_msg    text;
  v_detail text;
begin
  begin
    execute p_sql;
    get diagnostics v_n = row_count;
    raise exception 'lived %', v_n using errcode = 'ZZ086';
  exception when others then
    get stacked diagnostics v_msg = message_text, v_detail = pg_exception_detail;
    return v_msg || case when coalesce(v_detail, '') <> '' then ' / ' || v_detail else '' end;
  end;
end $$;
grant execute on function pg_temp.attempt(text) to public;

create temp table d086 as
select (now() at time zone 'Asia/Aqtobe')::date as today;
grant select on d086 to public;

insert into companies (id, name, settings)
select '08600000-0000-0000-0000-00000000000a', 'pgtap-086 Компания A',
       jsonb_build_object('daily_report', jsonb_build_object(
         'enabled', true,
         'workdays', jsonb_build_array(1, 2, 3, 4, 5, 6, 7),
         'started_on', to_char(today - 10, 'YYYY-MM-DD'),
         'checked_on', to_char(today - 2, 'YYYY-MM-DD')))
  from d086;

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', 'pgtap-086-' || u.tag || '@demo.local', now(), now(),
       '', '', '', '', '', '', '', ''
  from (values ('08600000-0000-0000-0000-0000000000a1'::uuid, 'da'), ('08600000-0000-0000-0000-0000000000a2'::uuid, 'sa'),
               ('08600000-0000-0000-0000-0000000000a3'::uuid, 'ea'), ('08600000-0000-0000-0000-0000000000a4'::uuid, 'eb'),
               ('08600000-0000-0000-0000-0000000000a5'::uuid, 'ta')) u(id, tag);

insert into profiles (id, company_id, full_name, role, is_active, availability, created_at)
select x.id, '08600000-0000-0000-0000-00000000000a', x.name, x.role::user_role, true, 'active', now() - interval '30 days'
  from (values
    ('08600000-0000-0000-0000-0000000000a1'::uuid, 'pgtap-086 Директор A', 'director'),
    ('08600000-0000-0000-0000-0000000000a2'::uuid, 'pgtap-086 Секретарь A', 'secretary'),
    ('08600000-0000-0000-0000-0000000000a3'::uuid, 'pgtap-086 Сотрудник A', 'employee'),
    ('08600000-0000-0000-0000-0000000000a4'::uuid, 'pgtap-086 Сотрудник Б', 'employee'),
    ('08600000-0000-0000-0000-0000000000a5'::uuid, 'pgtap-086 Экран A', 'tv')
  ) as x(id, name, role);

insert into recurrence_rules (id, company_id, author_id, assignee_id, target, title, every, participant_ids, everyone) values
  ('08600000-0000-0000-0000-0000000000e1', '08600000-0000-0000-0000-00000000000a', '08600000-0000-0000-0000-0000000000a1',
   '08600000-0000-0000-0000-0000000000a3', 'task', 'pgtap-086 R1', 'day', '{}', false),
  ('08600000-0000-0000-0000-0000000000e2', '08600000-0000-0000-0000-00000000000a', '08600000-0000-0000-0000-0000000000a1',
   '08600000-0000-0000-0000-0000000000a3', 'task', 'pgtap-086 R2', 'day', '{}', false);

-- t1 sent; t2 done; t3 sent, t4 came from it; t5 held (scheduled); t6 a day of R1
insert into tasks (id, company_id, author_id, assignee_id, title, status, completed_at, closed_at,
                   parent_task_id, scheduled_send_at, recurrence_rule_id, recurrence_on) values
  ('08600000-0000-0000-0000-000000000c01', '08600000-0000-0000-0000-00000000000a', '08600000-0000-0000-0000-0000000000a1',
   '08600000-0000-0000-0000-0000000000a3', 'pgtap-086 t1', 'sent', null, null, null, null, null, null),
  ('08600000-0000-0000-0000-000000000c02', '08600000-0000-0000-0000-00000000000a', '08600000-0000-0000-0000-0000000000a1',
   '08600000-0000-0000-0000-0000000000a3', 'pgtap-086 t2', 'done', now() - interval '1 hour', now() - interval '1 hour',
   null, null, null, null),
  ('08600000-0000-0000-0000-000000000c03', '08600000-0000-0000-0000-00000000000a', '08600000-0000-0000-0000-0000000000a1',
   '08600000-0000-0000-0000-0000000000a3', 'pgtap-086 t3', 'sent', null, null, null, null, null, null),
  ('08600000-0000-0000-0000-000000000c04', '08600000-0000-0000-0000-00000000000a', '08600000-0000-0000-0000-0000000000a1',
   '08600000-0000-0000-0000-0000000000a4', 'pgtap-086 t4', 'sent', null, null,
   '08600000-0000-0000-0000-000000000c03', null, null, null),
  ('08600000-0000-0000-0000-000000000c05', '08600000-0000-0000-0000-00000000000a', '08600000-0000-0000-0000-0000000000a1',
   '08600000-0000-0000-0000-0000000000a3', 'pgtap-086 t5', 'scheduled', null, null, null, now() + interval '1 day', null, null),
  ('08600000-0000-0000-0000-000000000c06', '08600000-0000-0000-0000-00000000000a', '08600000-0000-0000-0000-0000000000a1',
   '08600000-0000-0000-0000-0000000000a3', 'pgtap-086 t6', 'sent', null, null, null, null,
   '08600000-0000-0000-0000-0000000000e1', current_date);

insert into login_codes (company_id, user_id, issued_by, code_hash, expires_at) values
  ('08600000-0000-0000-0000-00000000000a', '08600000-0000-0000-0000-0000000000a4', '08600000-0000-0000-0000-0000000000a1',
   'pgtap-086-code', now() + interval '10 minutes');

-- ---------------------------------------------------------------------------
-- 1. Cards: one's own access is nobody's, the kiosk stays a kiosk
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"08600000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is(pg_temp.attempt($$ update profiles set role = 'employee' where id = '08600000-0000-0000-0000-0000000000a1' $$),
          'forbidden_field_update', 'the director does not change the role of his own card');
select is(pg_temp.attempt($$ update profiles set is_active = false where id = '08600000-0000-0000-0000-0000000000a1' $$),
          'forbidden_field_update', 'nor switches his own card off');
select is(pg_temp.attempt($$ update profiles set manager_id = '08600000-0000-0000-0000-0000000000a3' where id = '08600000-0000-0000-0000-0000000000a1' $$),
          'forbidden_field_update', 'nor gives his own card a manager');
select is(pg_temp.attempt($$ update profiles set full_name = 'pgtap-086 Директор A2', position = 'Глава' where id = '08600000-0000-0000-0000-0000000000a1' $$),
          'lived 1', 'the other fields of his own card stay his');
select is(pg_temp.attempt($$ update profiles set role = 'employee' where id = '08600000-0000-0000-0000-0000000000a5' $$),
          'forbidden_field_update', 'the director does not turn the wall''s login into a person');
select is(pg_temp.attempt($$ update profiles set role = 'tv' where id = '08600000-0000-0000-0000-0000000000a3' $$),
          'forbidden_field_update', 'nor a person into the wall');
select is(pg_temp.attempt($$ update profiles set role = 'secretary', is_active = false where id = '08600000-0000-0000-0000-0000000000a3' $$),
          'lived 1', 'the role and the activity of another person''s card stay the director''s');

set local request.jwt.claims = '{"sub":"08600000-0000-0000-0000-0000000000a2","role":"authenticated"}';
select is(pg_temp.attempt($$ update profiles set role = 'employee' where id = '08600000-0000-0000-0000-0000000000a5' $$),
          'forbidden_field_update', 'the secretary does not turn the wall''s login into a person');
select is(pg_temp.attempt($$ update profiles set role = 'tv' where id = '08600000-0000-0000-0000-0000000000a3' $$),
          'forbidden_field_update', 'nor a person into the wall');
select is(pg_temp.attempt($$ update profiles set full_name = 'pgtap-086 Экран у входа' where id = '08600000-0000-0000-0000-0000000000a5' $$),
          'lived 1', 'the secretary still renames the wall''s login');
select is(pg_temp.attempt($$ update profiles set is_active = false where id = '08600000-0000-0000-0000-0000000000a2' $$),
          'forbidden_field_update', 'the secretary does not switch her own card off');

set local request.jwt.claims = '{"sub":"08600000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is(pg_temp.attempt($$ update profiles set role = 'manager' where id = '08600000-0000-0000-0000-0000000000a3' $$),
          'forbidden_field_update', 'an employee does not change his own role');

reset role;
set local request.jwt.claims = '{}';
select is(pg_temp.attempt($$ update profiles set role = 'employee' where id = '08600000-0000-0000-0000-0000000000a5' $$),
          'lived 1', 'the service (no uid) still changes any card, the wall''s login included');

-- ---------------------------------------------------------------------------
-- 2. Tasks: what a task is and where it came from, frozen for the director too
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"08600000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is(pg_temp.attempt($$ update tasks set author_id = '08600000-0000-0000-0000-0000000000a4' where id = '08600000-0000-0000-0000-000000000c01' $$),
          'forbidden_field_update', 'the director does not rewrite who gave a task');
select is(pg_temp.attempt($$ update tasks set id = '08600000-0000-0000-0000-000000000cff' where id = '08600000-0000-0000-0000-000000000c01' $$),
          'forbidden_field_update', 'nor its id');
select is(pg_temp.attempt($$ update tasks set created_at = now() - interval '3 days' where id = '08600000-0000-0000-0000-000000000c01' $$),
          'forbidden_field_update', 'nor when it was born');
select is(pg_temp.attempt($$ update tasks set completed_at = now() - interval '5 days' where id = '08600000-0000-0000-0000-000000000c02' $$),
          'forbidden_field_update', 'nor its stamps without a transition');
select is(pg_temp.attempt($$ update tasks set source_audio_path = 'pgtap-086/other.webm' where id = '08600000-0000-0000-0000-000000000c01' $$),
          'forbidden_field_update', 'nor its recording');
select is(pg_temp.attempt($$ update tasks set parent_task_id = '08600000-0000-0000-0000-000000000c01' where id = '08600000-0000-0000-0000-000000000c04' $$),
          'forbidden_field_update', 'nor points it at another task it came from');
select is(pg_temp.attempt($$ update tasks set recurrence_rule_id = '08600000-0000-0000-0000-0000000000e2' where id = '08600000-0000-0000-0000-000000000c01' $$),
          'forbidden_field_update', 'nor ties it to a repeating rule');
select is(pg_temp.attempt($$ update tasks set title = 'pgtap-086 t1 иначе', deadline = now() + interval '2 days' where id = '08600000-0000-0000-0000-000000000c01' $$),
          'lived 1', 'the words and the date stay the director''s');
select is(pg_temp.attempt($$ update tasks set assignee_id = '08600000-0000-0000-0000-0000000000a4' where id = '08600000-0000-0000-0000-000000000c05' $$),
          'lived 1', 'and the person of a held task');

select is(delete_task('08600000-0000-0000-0000-000000000c03') ->> 'deleted', '1', 'delete_task still deletes a task another came from');
select is((select parent_task_id from tasks where id = '08600000-0000-0000-0000-000000000c04'), null,
          'the task that came from it loses the link');
select lives_ok($$ delete from recurrence_rules where id = '08600000-0000-0000-0000-0000000000e1' $$,
                'the director deletes a repeating rule');
select is((select recurrence_rule_id from tasks where id = '08600000-0000-0000-0000-000000000c06'), null,
          'its tasks let it go');

reset role;
set local request.jwt.claims = '{}';

-- ---------------------------------------------------------------------------
-- 3. The wall's pairing by code is gone
-- ---------------------------------------------------------------------------
select ok(to_regclass('public.tv_pairings') is null and to_regclass('public.tv_pair_attempts') is null,
          'the pairing tables are gone');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'tv\_pair\_%'), 0,
          'and so are its functions');

-- ---------------------------------------------------------------------------
-- 4. Sign-in by code: one try at a time per address and per device, the same answers
-- ---------------------------------------------------------------------------
select ok(pg_get_functiondef('public.redeem_login_code(text,text,text,uuid,text)'::regprocedure)
            like '%pg_advisory_xact_lock(hashtextextended(''login_ip:'' || p_ip_hash, 0))%'
          and pg_get_functiondef('public.redeem_login_code(text,text,text,uuid,text)'::regprocedure)
            like '%pg_advisory_xact_lock(hashtextextended(''login_device:'' || p_device, 0))%',
          'a try takes a transaction lock on its address and on its device');
select is(redeem_login_code('pgtap-086-nope', 'pgtap-086-ip', 'pgtap-086-dev')::text,
          '{"ok" : false, "error" : "bad_code"}', 'a wrong code answers as before, word for word');
select is((select count(*)::int from pg_locks l
            where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.objsubid = 1 and l.granted
              and (l.classid::text::bigint, l.objid::text::bigint) in (
                    select (x.k >> 32) & 4294967295, x.k & 4294967295
                      from (values (hashtextextended('login_ip:pgtap-086-ip', 0)),
                                   (hashtextextended('login_device:pgtap-086-dev', 0))) x(k))),
          2, 'the try held both locks till the end of its transaction');
create temp table r086 as
select redeem_login_code('pgtap-086-code', 'pgtap-086-ip-2', 'pgtap-086-dev-2',
                         '08600000-0000-0000-0000-0000000000f1', 'pgtap-086 iPhone') as r;
select is((select r::text from r086),
          (select format('{"ok" : true, "code_id" : "%s", "user_id" : "%s", "company_id" : "%s"}', c.id, c.user_id, c.company_id)
             from login_codes c where c.code_hash = 'pgtap-086-code'),
          'a good code answers as before, word for word');
select is(redeem_login_code('pgtap-086-code', 'pgtap-086-ip-3', null, '08600000-0000-0000-0000-0000000000f1')::text,
          (select r::text from r086), 'a replay of the same try answers the same');

-- ---------------------------------------------------------------------------
-- 5. Company settings: only the keys the app reads, each in a shape it reads
-- ---------------------------------------------------------------------------
create temp table bad086 (name text, patch jsonb);
insert into bad086 values
  ('unknown key',                     '{"pgtap_unknown": 1}'),
  ('brand a string',                  '{"brand": "x"}'),
  ('brand.logo_url not an address',   '{"brand": {"logo_url": "nope"}}'),
  ('brand.logo_url empty',            '{"brand": {"logo_url": ""}}'),
  ('brand.logo_url a number',         '{"brand": {"logo_url": 5}}'),
  ('brand.logo_url port too big',     '{"brand": {"logo_url": "https://a.b:65536/x.png"}}'),
  ('brand.logo_url broken IPv4 host', '{"brand": {"logo_url": "http://256.1.1.1/x.png"}}'),
  ('brand.accent short',              '{"brand": {"accent": "#fff"}}'),
  ('brand.accent no hash',            '{"brand": {"accent": "123456"}}'),
  ('brand.tagline 81',                jsonb_build_object('brand', jsonb_build_object('tagline', repeat('я', 81)))),
  ('stt.provider unknown',            '{"stt": {"provider": "google"}}'),
  ('stt.fallback unknown',            '{"stt": {"fallback": "x"}}'),
  ('stt.language unknown',            '{"stt": {"language": "en"}}'),
  ('parser.model empty',              '{"parser": {"model": ""}}'),
  ('parser.escalate a string',        '{"parser": {"escalate": "yes"}}'),
  ('vocabulary a number',             '{"vocabulary": [1]}'),
  ('vocabulary an empty word',        '{"vocabulary": [""]}'),
  ('vocabulary not a list',           '{"vocabulary": "слово"}'),
  ('matching over 1',                 '{"matching": {"minGap": 2}}'),
  ('matching a string',               '{"matching": {"autoThreshold": "0.5"}}'),
  ('rating_mode unknown',             '{"rating_mode": "all"}'),
  ('mascot_seasons a string',         '{"mascot_seasons": "true"}'),
  ('mascot_telegraph null',           '{"mascot_telegraph": null}'),
  ('lab_for_all a number',            '{"lab_for_all": 1}'),
  ('points_rules.late_on a string',   '{"points_rules": {"late_on": "yes"}}'),
  ('ether_events.merch null',         '{"ether_events": {"merch": null}}'),
  ('ether_events a list',             '{"ether_events": []}'),
  ('secretary.actions thirteen',      jsonb_build_object('secretary', jsonb_build_object('actions',
                                        (select jsonb_agg(jsonb_build_object('code', 'a' || i, 'label', 'Кнопка ' || i))
                                           from generate_series(1, 13) i)))),
  ('secretary.actions no label',      '{"secretary": {"actions": [{"code": "a"}]}}'),
  ('secretary.actions code twice',    '{"secretary": {"actions": [{"code": "a", "label": "А"}, {"code": " a ", "label": "Б"}]}}'),
  ('secretary.actions unknown scene', '{"secretary": {"actions": [{"code": "a", "label": "А", "scene": "pool"}]}}'),
  ('secretary.actions label 41',      jsonb_build_object('secretary', jsonb_build_object('actions',
                                        jsonb_build_array(jsonb_build_object('code', 'a', 'label', repeat('я', 41)))))),
  ('secretary.actions blank synonym', '{"secretary": {"actions": [{"code": "a", "label": "А", "synonyms": ["  "]}]}}'),
  ('secretary.security_phone words',  '{"secretary": {"security_phone": "позвонить"}}'),
  ('secretary.security_phone 25',     jsonb_build_object('secretary', jsonb_build_object('security_phone', repeat('7', 25)))),
  ('dictionary.dismissed a number',   '{"dictionary": {"dismissed": [1]}}'),
  ('dictionary a string',             '{"dictionary": "x"}');
grant select on bad086 to public;

create temp table good086 (name text, patch jsonb);
insert into good086 values
  ('brand as the logo upload writes', jsonb_build_object('brand', jsonb_build_object(
                                        'logo_url', 'https://example.supabase.co/storage/v1/object/public/brand/a/b.png?v=2',
                                        'accent', '#12abEF', 'tagline', '  ' || repeat('я', 80) || ' '))),
  ('brand emptied',                   '{"brand": {"logo_url": null, "accent": null, "tagline": null}}'),
  ('brand on the local stack',        '{"brand": {"logo_url": "http://127.0.0.1:54321/storage/v1/object/public/brand/a.png"}}'),
  ('stt',                             '{"stt": {"provider": "openai", "fallback": null, "language": "ru"}}'),
  ('parser',                          '{"parser": {"model": "claude-haiku-4-5", "escalation_model": "claude-sonnet-5", "escalate": true, "kinds": ["task", "note"]}}'),
  ('vocabulary',                      '{"vocabulary": ["Арлан", "KPI"]}'),
  ('matching',                        '{"matching": {"autoThreshold": 0.85, "minGap": 0, "ambiguousThreshold": 1, "modelConfidenceYellow": 0.5}}'),
  ('switches',                        '{"rating_mode": "full", "mascot_seasons": false, "mascot_telegraph": true, "lab_for_all": false}'),
  ('points_rules',                    '{"points_rules": {"late_on": true, "late": 5}}'),
  ('ether_events',                    '{"ether_events": {"merch": false, "praise": true}}'),
  ('secretary twelve buttons',        jsonb_build_object('secretary', jsonb_build_object(
                                        'escalate_after_min', 3,
                                        'security_phone', '+7 (701) 123-45-67',
                                        'actions', (select jsonb_agg(jsonb_build_object(
                                                      'code', 'a' || i, 'label', 'Кнопка ' || i, 'icon', '☕',
                                                      'synonyms', jsonb_build_array('кнопка ' || i), 'scene', 'coffee'))
                                                      from generate_series(1, 12) i)))),
  ('secretary no phone',              '{"secretary": {"security_phone": ""}}'),
  ('dictionary',                      '{"dictionary": {"dismissed": ["x"], "dismissed_words": []}}');
grant select on good086 to public;

set local role authenticated;
set local request.jwt.claims = '{"sub":"08600000-0000-0000-0000-0000000000a1","role":"authenticated"}';

select is(pg_temp.attempt($$ select update_company_settings('{"pgtap_unknown": 1}'::jsonb) $$),
          'invalid_settings / pgtap_unknown', 'a key the app does not read is refused, by its name');
select is((select string_agg(b.name, ', ' order by b.name) from bad086 b
            where split_part(pg_temp.attempt(format('select update_company_settings(%L::jsonb)', b.patch)), ' / ', 1)
                  is distinct from 'invalid_settings'),
          null, 'every shape the app would refuse is refused');
select is((select string_agg(g.name || ': ' || r.res, '; ' order by g.name) from good086 g
             cross join lateral (select pg_temp.attempt(format('select update_company_settings(%L::jsonb)', g.patch)) as res) r
            where r.res <> 'lived 1'),
          null, 'every shape the app reads is saved');

select is(update_company_settings(jsonb_build_object('daily_report', jsonb_build_object(
            'enabled', true, 'workdays', jsonb_build_array(1, 2, 3, 4, 5),
            'started_on', to_char((select today from d086) - 10, 'YYYY-MM-DD'),
            'checked_on', to_char((select today from d086) - 5, 'YYYY-MM-DD')))) -> 'daily_report',
          jsonb_build_object('enabled', true, 'workdays', jsonb_build_array(1, 2, 3, 4, 5),
            'started_on', to_char((select today from d086) - 10, 'YYYY-MM-DD'),
            'checked_on', to_char((select today from d086) - 2, 'YYYY-MM-DD')),
          'an older bookmark in a save stays where it was; the rest of the section is saved');
select is(update_company_settings(jsonb_build_object('daily_report', jsonb_build_object(
            'enabled', true, 'workdays', jsonb_build_array(1, 2, 3, 4, 5),
            'started_on', to_char((select today from d086) - 10, 'YYYY-MM-DD')))) #>> '{daily_report,checked_on}',
          to_char((select today from d086) - 2, 'YYYY-MM-DD'),
          'a save without the bookmark keeps it');
select is(update_company_settings(jsonb_build_object('daily_report', jsonb_build_object(
            'enabled', false, 'checked_on', null))) #>> '{daily_report,checked_on}',
          to_char((select today from d086) - 2, 'YYYY-MM-DD'),
          'a save with an empty bookmark keeps it');
select is(update_company_settings(jsonb_build_object('daily_report', jsonb_build_object(
            'enabled', true, 'checked_on', to_char((select today from d086) + 400, 'YYYY-MM-DD')))) #>> '{daily_report,checked_on}',
          to_char((select today from d086) - 2, 'YYYY-MM-DD'),
          'a bookmark ahead in a save is ignored too: the bookmark is the morning tick''s alone');

set local request.jwt.claims = '{"sub":"08600000-0000-0000-0000-0000000000a3","role":"authenticated"}';
select is(pg_temp.attempt($$ select update_company_settings('{"rating_mode": "full"}'::jsonb) $$),
          'forbidden', 'an employee still saves no settings');

reset role;
set local request.jwt.claims = '{}';
select ok(case when to_regprocedure('public.settings_trim(text)') is null
                 or to_regprocedure('public.settings_text_ok(jsonb,integer,integer,boolean)') is null then false
               else not has_function_privilege('authenticated', 'public.settings_trim(text)', 'execute')
                    and not has_function_privilege('anon', 'public.settings_trim(text)', 'execute')
                    and not has_function_privilege('authenticated', 'public.settings_text_ok(jsonb,integer,integer,boolean)', 'execute')
                    and not has_function_privilege('anon', 'public.settings_text_ok(jsonb,integer,integer,boolean)', 'execute') end,
          'the settings helpers are closed to the API roles');
select ok(has_function_privilege('authenticated', 'public.update_company_settings(jsonb)', 'execute')
          and not has_function_privilege('anon', 'public.update_company_settings(jsonb)', 'execute')
          and not has_function_privilege('authenticated', 'public.company_settings_problems(jsonb)', 'execute'),
          'update_company_settings keeps its grants, its check stays closed');

select * from finish();
rollback;
