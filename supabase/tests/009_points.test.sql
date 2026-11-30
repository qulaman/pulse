-- Points behind the flag (D-48), award_points, fn_rating, update_company_settings.
begin;
select plan(9);

-- ---------------------------------------------------------------------------
-- Own fixtures: the demo company on dev holds live points, so the balance and the rating are
-- counted in a company of this file's own — director D, Ерлан E, Марат M — inside the rollback.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('00900000-0000-0000-0000-000000000a00', 'pgtap-009', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, now(), now(),
       '', '', '', '', '', '', '', ''
  from (values ('00900000-0000-0000-0000-0000000000a1'::uuid, 'pgtap-009-d@demo.local'),
               ('00900000-0000-0000-0000-0000000000a5'::uuid, 'pgtap-009-e@demo.local'),
               ('00900000-0000-0000-0000-0000000000a7'::uuid, 'pgtap-009-m@demo.local')) u(id, email);
insert into profiles (id, company_id, full_name, role, is_active, availability) values
  ('00900000-0000-0000-0000-0000000000a1', '00900000-0000-0000-0000-000000000a00', 'pgtap-009 Директор', 'director', true, 'active'),
  ('00900000-0000-0000-0000-0000000000a5', '00900000-0000-0000-0000-000000000a00', 'Ерлан Байжанов', 'employee', true, 'active'),
  ('00900000-0000-0000-0000-0000000000a7', '00900000-0000-0000-0000-000000000a00', 'Марат Оспанов', 'employee', true, 'active');

-- employee cannot flip settings
set local role authenticated;
set local request.jwt.claims = '{"sub":"00900000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select throws_ok(
  $$ select update_company_settings('{"points_enabled": true}'::jsonb) $$,
  'P0001', 'forbidden',
  'employee cannot edit company settings'
);

-- the flag is pinned per step: award_points honours it too (IDEAS И-89), and the seed leaves it off
set local role postgres;
update companies set settings = settings || '{"points_enabled": true}'::jsonb
 where id = (select company_id from profiles where id = '00900000-0000-0000-0000-0000000000a1');
set local role authenticated;

-- director awards +10 to Марат with a reason
set local request.jwt.claims = '{"sub":"00900000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(
  (select (award_points('00900000-0000-0000-0000-0000000000a7'::uuid, 10, 'за скорость'))->>'balance')::int,
  10,
  'director: +10 → balance 10'
);
select throws_ok(
  $$ select award_points('00900000-0000-0000-0000-0000000000a7'::uuid, -5, '  ') $$,
  'P0001', 'reason_required',
  'taking points away without a reason is refused'
);

-- the rating sees Марат on top, with the requester flagged
select is(
  (select r.display_name from fn_rating(now() - interval '7 days', now() + interval '1 minute') r
    where r.rank = 1 limit 1),
  'Марат Оспанов',
  'fn_rating: Марат ranks first'
);

-- employee sees the rating too (top5 + own row) but no one else's raw transactions
set local request.jwt.claims = '{"sub":"00900000-0000-0000-0000-0000000000a5","role":"authenticated"}';
select ok(
  (select count(*) from fn_rating(now() - interval '7 days', now() + interval '1 minute')) between 1 and 6,
  'employee: rating is top-5 plus own row at most'
);
-- their own rows are theirs to read (auto-rules give them some, D-133): only others' must be invisible
select is(
  (select count(*) from point_transactions where user_id <> '00900000-0000-0000-0000-0000000000a5'), 0::bigint,
  'employee reads no transactions of other people'
);

-- points stay skipped in confirm while the flag is off …
set local role postgres;
update companies set settings = settings || '{"points_enabled": false}'::jsonb
 where id = (select company_id from profiles where id = '00900000-0000-0000-0000-0000000000a1');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00900000-0000-0000-0000-0000000000a1","role":"authenticated"}';
select is(
  (select (confirm_voice_batch(
    '{"source":"typed","transcript":"очки","confirmed_entities":[
       {"kind":"points","assignee_id":"00900000-0000-0000-0000-0000000000a7","amount":5,"reason":"тест"}]}'::jsonb,
    '42000000-0000-0000-0000-000000000001'::uuid))->'skipped'->0->>'reason'),
  'points_disabled',
  'confirm: points skipped while points_enabled is off'
);

-- … and are persisted once the director switches them on
select is(
  (select (update_company_settings('{"points_enabled": true}'::jsonb))->>'points_enabled'),
  'true',
  'director: points_enabled switched on'
);
select is(
  jsonb_array_length((select confirm_voice_batch(
    '{"source":"typed","transcript":"очки","confirmed_entities":[
       {"kind":"points","assignee_id":"00900000-0000-0000-0000-0000000000a7","amount":5,"reason":"тест"}]}'::jsonb,
    '42000000-0000-0000-0000-000000000002'::uuid)->'point_ids')),
  1,
  'confirm: points persisted once enabled'
);

set local role postgres;
select * from finish();
rollback;
