-- Заявки секретарю (наряд 015A, D-79): просьба директора уходит всем секретарям, забирает
-- первая нажавшая, остальные роли заявок не видят вовсе, а тик эскалации повторяет пуш
-- ровно один раз. Фикстуры — копия supabase/seed.sql ниже: директор …0001, Динара (менеджер) …0002,
-- киоск …0004, Ерлан Д. …0006, Марат …0007, Айгуль …0008.
begin;
select plan(37);

-- ---------------------------------------------------------------------------
-- Own company. The file counts what its people see, and the demo company on dev holds live rows
-- and people: supabase/seed.sql's company is rebuilt here under new ids — the same nine people,
-- departments, tasks, messages, announcement and parse — inside this transaction only.
-- ---------------------------------------------------------------------------
insert into companies (id, name, settings) values
  ('0210c000-0000-0000-0000-000000000000', 'pgtap-021 Demo Group', '{"delivery_window": {"from": "08:00", "to": "21:00"}}');

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at,
                        confirmation_token, recovery_token, email_change, email_change_token_new,
                        email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated',
       'pgtap-021-' || right(u.id::text, 1) || '@demo.local', now(), now(), '', '', '', '', '', '', '', ''
  from unnest(array['0210a000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000002', '0210a000-0000-0000-0000-000000000003',
                    '0210a000-0000-0000-0000-000000000004', '0210a000-0000-0000-0000-000000000005', '0210a000-0000-0000-0000-000000000006',
                    '0210a000-0000-0000-0000-000000000007', '0210a000-0000-0000-0000-000000000008', '0210a000-0000-0000-0000-000000000009']::uuid[]) u(id);

-- created in the seed's order: «the earliest active director» is the same one
insert into profiles (id, company_id, full_name, role, "position", aliases, availability, created_at) values
  ('0210a000-0000-0000-0000-000000000001', '0210c000-0000-0000-0000-000000000000', 'Директор Демо', 'director', 'Директор', '{"Директор"}', 'active', now() - interval '9 day'),
  ('0210a000-0000-0000-0000-000000000002', '0210c000-0000-0000-0000-000000000000', 'Динара Ахметова', 'manager', 'Руководитель отдела', '{"Динара"}', 'active', now() - interval '8 day'),
  ('0210a000-0000-0000-0000-000000000003', '0210c000-0000-0000-0000-000000000000', 'Тимур Салимов', 'shopkeeper', 'Кладовщик', '{"Тимур"}', 'active', now() - interval '7 day'),
  ('0210a000-0000-0000-0000-000000000004', '0210c000-0000-0000-0000-000000000000', 'TV Kiosk', 'tv', null, '{}', 'active', now() - interval '6 day'),
  ('0210a000-0000-0000-0000-000000000005', '0210c000-0000-0000-0000-000000000000', 'Ерлан Байжанов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Б."}', 'active', now() - interval '5 day'),
  ('0210a000-0000-0000-0000-000000000006', '0210c000-0000-0000-0000-000000000000', 'Ерлан Досов', 'employee', 'Менеджер', '{"Ерлан","Ерлан Д."}', 'active', now() - interval '4 day'),
  ('0210a000-0000-0000-0000-000000000007', '0210c000-0000-0000-0000-000000000000', 'Марат Оспанов', 'employee', 'Специалист', '{"Марат"}', 'active', now() - interval '3 day'),
  ('0210a000-0000-0000-0000-000000000008', '0210c000-0000-0000-0000-000000000000', 'Айгуль Сапарова', 'employee', 'Специалист', '{"Айгуль"}', 'vacation', now() - interval '2 day'),
  ('0210a000-0000-0000-0000-000000000009', '0210c000-0000-0000-0000-000000000000', 'ТЕСТ', 'director', 'Тестовый директор', '{"Тест"}', 'active', now() - interval '1 day');

insert into departments (id, company_id, name, head_id, parent_id) values
  ('0210d000-0000-0000-0000-000000000001', '0210c000-0000-0000-0000-000000000000', 'Продажи', '0210a000-0000-0000-0000-000000000002', null),
  ('0210d000-0000-0000-0000-000000000002', '0210c000-0000-0000-0000-000000000000', 'Склад', null, null);
update profiles p set department_id = x.dep
  from (values ('0210a000-0000-0000-0000-000000000002'::uuid, '0210d000-0000-0000-0000-000000000001'::uuid),
               ('0210a000-0000-0000-0000-000000000007'::uuid, '0210d000-0000-0000-0000-000000000001'::uuid),
               ('0210a000-0000-0000-0000-000000000003'::uuid, '0210d000-0000-0000-0000-000000000002'::uuid),
               ('0210a000-0000-0000-0000-000000000008'::uuid, '0210d000-0000-0000-0000-000000000002'::uuid)) x(id, dep)
 where p.id = x.id;

insert into tasks (id, company_id, author_id, assignee_id, group_id, title, body, deadline, status,
                   scheduled_send_at, accepted_at, completed_at, closed_at, source) values
  ('0210b000-0000-0000-0000-000000000001', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000005', null, 'Подготовить отчёт по складу', null, null, 'scheduled',
   now() + interval '1 day', null, null, null, 'voice'),
  ('0210b000-0000-0000-0000-000000000002', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() - interval '1 day', 'sent', null, null, null, null, 'voice'),
  ('0210b000-0000-0000-0000-000000000010', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Собрать документы по Казхрому', 'До конца недели',
   now() + interval '2 day', 'sent', null, null, null, null, 'voice'),
  ('0210b000-0000-0000-0000-000000000003', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000006', null, 'Позвонить в КазАзот', null, now() + interval '3 day', 'accepted',
   null, now() - interval '2 hour', null, null, 'typed'),
  ('0210b000-0000-0000-0000-000000000004', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000007', null, 'Проверить остатки на Актобе-складе', null, null, 'in_progress',
   null, now() - interval '5 hour', null, null, 'voice'),
  ('0210b000-0000-0000-0000-000000000005', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000008', null, 'Сверить счета за август', null, null, 'pending_review',
   null, now() - interval '1 day', now() - interval '1 hour', null, 'typed'),
  ('0210b000-0000-0000-0000-000000000006', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000006', null, 'Отправить макет в Полиграф', null, null, 'done',
   null, now() - interval '3 day', now() - interval '2 day', now() - interval '2 day', 'voice'),
  ('0210b000-0000-0000-0000-000000000007', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000007', null, 'Переделать смету по ERG', 'Не те цены', now() + interval '1 day', 'rework',
   null, now() - interval '2 day', now() - interval '1 day', null, 'voice'),
  ('0210b000-0000-0000-0000-000000000008', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000008', null, 'Выехать на объект в субботу', null, null, 'declined',
   null, null, null, now() - interval '6 hour', 'voice'),
  ('0210b000-0000-0000-0000-000000000009', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000005', null, 'Забрать пропуска', null, null, 'revoked',
   null, null, null, now() - interval '4 hour', 'typed');

insert into task_messages (company_id, task_id, sender_id, type, content, meta) values
  ('0210c000-0000-0000-0000-000000000000', '0210b000-0000-0000-0000-000000000002', '0210a000-0000-0000-0000-000000000005', 'text', 'Какие именно документы нужны — оригиналы или копии?', '{"is_question": true}'),
  ('0210c000-0000-0000-0000-000000000000', '0210b000-0000-0000-0000-000000000008', '0210a000-0000-0000-0000-000000000008', 'text', 'Не могу: в отпуске', '{"reason": "vacation"}');

insert into announcements (id, company_id, author_id, audio_path, transcript) values
  ('0210e000-0000-0000-0000-000000000001', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', '0210c000-0000-0000-0000-000000000000/0210a000-0000-0000-0000-000000000001/ann-1.m4a', 'В пятницу собрание в 10:00 в большой переговорной.');
insert into announcement_acks (announcement_id, user_id) values ('0210e000-0000-0000-0000-000000000001', '0210a000-0000-0000-0000-000000000005');

insert into ai_logs (id, company_id, user_id, kind, source, provider, model, transcript, parsed_entities, status, client_request_id) values
  ('0210f000-0000-0000-0000-000000000001', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', 'parse', 'voice', 'anthropic', 'claude-haiku-4-5',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', 'ok', '40000000-0000-0000-0000-000000000001');
insert into inbox_items (id, company_id, user_id, status, audio_path, transcript, entities, client_request_id) values
  ('02109000-0000-0000-0000-000000000001', '0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001', 'parsed', '0210c000-0000-0000-0000-000000000000/0210a000-0000-0000-0000-000000000001/inbox-1.m4a',
   'Ерлану и Марату собрать документы по Казхрому до пятницы.', '[]', '40000000-0000-0000-0000-000000000001');

-- the seed's rows were written long before the test: the pushes and wall lines they queued now are not
delete from notification_deliveries where created_at = now();
delete from tv_events where created_at = now();
-- ---------------------------------------------------------------------------


-- двое секретарей: заявка уходит обоим, забирает одна. Роль меняет только директор
-- (trg_profiles_guard), поэтому сначала его claims, и только потом роль authenticated.
set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000001","role":"authenticated"}';
update profiles set role = 'secretary'
 where id in ('0210a000-0000-0000-0000-000000000008', '0210a000-0000-0000-0000-000000000006');

set local role authenticated;

-- ---------------------------------------------------------------------------
-- 1. Хелпер команды: секретарь в команде, киоск и директор — нет
-- ---------------------------------------------------------------------------
select ok(team_role('secretary'), 'the secretary counts as the team');
select ok(not team_role('tv'), 'the kiosk does not');
select ok(not team_role('director'), 'and neither does the director');

-- ---------------------------------------------------------------------------
-- 2. «Кофе, без сахара»: одна строка, два пуша, оба без ожидания окна доставки
-- ---------------------------------------------------------------------------
create temp table e1 as
with ins as (
  insert into errands (company_id, author_id, kind, label, note, client_request_id)
  values ('0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001',
          'coffee', 'Кофе', 'без сахара', '5e000000-0000-0000-0000-000000000001')
  returning id
)
select id from ins;

select is((select count(*) from errands), 1::bigint, 'the errand is in the table');
select is((select status::text from errands), 'sent', 'and it starts as sent');
select is(
  (select count(*) from notification_deliveries where event_kind = 'errand_sent'),
  2::bigint,
  'both secretaries were asked'
);
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'errand_sent' and meta->>'errand_id' = (select id::text from e1)),
  2::bigint,
  'and every row points at the errand'
);
select ok(
  (select bool_and(deliver_after <= now()) from notification_deliveries where event_kind = 'errand_sent'),
  'an errand never waits for the delivery window (D-38 does not apply)'
);

-- ---------------------------------------------------------------------------
-- 3. Тот же client_request_id второй заявки не создаёт
-- ---------------------------------------------------------------------------
select throws_ok(
  $q$ insert into errands (company_id, author_id, kind, label, client_request_id)
      values ('0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001',
              'coffee', 'Кофе', '5e000000-0000-0000-0000-000000000001') $q$,
  '23505', null, 'a replay of the same request is refused by the unique index'
);
select is((select count(*) from errands), 1::bigint, 'and the table still holds one errand');

-- ---------------------------------------------------------------------------
-- 4. Негатив: заявки не видит ни сотрудник, ни менеджер, ни киоск; вставляет только директор
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000007","role":"authenticated"}';
select is((select count(*) from errands), 0::bigint, 'Марат sees no errands at all');
select throws_ok(
  $q$ insert into errands (company_id, author_id, kind, label)
      values ('0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000007',
              'coffee', 'Кофе') $q$,
  '42501', null, 'and cannot ask for anything himself'
);

set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000002","role":"authenticated"}';
select is((select count(*) from errands), 0::bigint, 'the manager sees none either');

set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000004","role":"authenticated"}';
select is((select count(*) from errands), 0::bigint, 'and the kiosk never reads them (D-45)');

-- ---------------------------------------------------------------------------
-- 5. Айгуль забирает заявку; директор узнаёт об этом без рода
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000008","role":"authenticated"}';
select is(
  (select transition_errand((select id from e1), 'accepted', null,
                            '5e000000-0000-0000-0000-00000000000a')->>'status'),
  'accepted',
  'Айгуль takes the errand'
);
select is(
  (select claimed_by from errands where id = (select id from e1)),
  '0210a000-0000-0000-0000-000000000008'::uuid,
  'and the row remembers who took it'
);
select ok(
  (select accepted_at is not null from errands where id = (select id from e1)),
  'the moment is stored too'
);
-- the push is the director's row, out of the secretary's sight: read as the service
reset role;
-- D-99: the director sees «принято» on the secretary's desk; a push only for the alarm
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'errand_accepted' and user_id = '0210a000-0000-0000-0000-000000000001'),
  0::bigint,
  'an ordinary «принято» sends the director no push (D-99)'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 6. Второй секретарь опоздал
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000006","role":"authenticated"}';
select throws_ok(
  format($q$ select transition_errand(%L::uuid, 'accepted') $q$, (select id from e1)),
  'P0001', 'already_claimed', 'the second secretary is told somebody was faster'
);

-- ---------------------------------------------------------------------------
-- 7. Повтор того же client_request_id ничего не меняет
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000008","role":"authenticated"}';
create temp table accepted_before as
select accepted_at from errands where id = (select id from e1);

select is(
  (select transition_errand((select id from e1), 'accepted', null,
                            '5e000000-0000-0000-0000-00000000000a')->>'duplicate'),
  'true',
  'a replayed transition is flagged as a duplicate'
);
select is(
  (select accepted_at from errands where id = (select id from e1)),
  (select accepted_at from accepted_before),
  'and changes nothing in the row'
);

-- ---------------------------------------------------------------------------
-- 8. «Готово» закрывает только тот, кто взял
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000006","role":"authenticated"}';
select throws_ok(
  format($q$ select transition_errand(%L::uuid, 'done') $q$, (select id from e1)),
  'P0001', 'bad_transition', 'somebody else does not close an errand they never took'
);

set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000008","role":"authenticated"}';
select is(
  (select transition_errand((select id from e1), 'done')->>'status'), 'done',
  'Айгуль closes it'
);
select ok(
  (select done_at is not null from errands where id = (select id from e1)),
  'and the moment of it is stored'
);
-- the push is the director's row, out of the secretary's sight: read as the service
reset role;
-- D-99: a plain «Готово» stays on the desk; only one with a result (errand_result) or the alarm pushes
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'errand_done' and user_id = '0210a000-0000-0000-0000-000000000001'),
  0::bigint,
  'a plain «Готово» sends the director no push (D-99)'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 9. «Не могу» с причиной
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000001","role":"authenticated"}';
create temp table e2 as
with ins as (
  insert into errands (company_id, author_id, kind, label)
  values ('0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001',
          'coffee', 'Кофе')
  returning id
)
select id from ins;

set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000008","role":"authenticated"}';
select is(
  (select transition_errand((select id from e2), 'declined', 'нет молока')->>'status'),
  'declined',
  'the secretary cannot do it'
);
select is(
  (select decline_reason from errands where id = (select id from e2)), 'нет молока',
  'and says why'
);
-- the push is the director's row, out of the secretary's sight: read as the service
reset role;
select is(
  (select meta->>'body' from notification_deliveries
    where event_kind = 'errand_declined' and user_id = '0210a000-0000-0000-0000-000000000001'),
  'Кофе · нет молока',
  'the director gets the reason with the label'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- 10. Отмена: отзывает только автор, очередь пустеет без пуша
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000001","role":"authenticated"}';
create temp table e3 as
with ins as (
  insert into errands (company_id, author_id, kind, label)
  values ('0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001',
          'tea', 'Чай')
  returning id
)
select id from ins;

set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000008","role":"authenticated"}';
select throws_ok(
  format($q$ select transition_errand(%L::uuid, 'cancelled') $q$, (select id from e3)),
  'P0001', 'forbidden', 'the secretary does not cancel what the director asked'
);

set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select transition_errand((select id from e3), 'cancelled')->>'status'), 'cancelled',
  'the director takes his own request back'
);
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'errand_sent' and status = 'queued'
      and meta->>'errand_id' = (select id::text from e3)),
  0::bigint,
  'and what had not left the queue never leaves it'
);

-- ---------------------------------------------------------------------------
-- 11. Эскалация: один повтор через три минуты, второй тик молчит
-- ---------------------------------------------------------------------------
create temp table e4 as
with ins as (
  insert into errands (company_id, author_id, kind, label)
  values ('0210c000-0000-0000-0000-000000000000', '0210a000-0000-0000-0000-000000000001',
          'doctor', 'Врач')
  returning id
)
select id from ins;
-- the table belongs to the director's role; the tick below reads it as the service
grant select on e4 to public;

set local role service_role;
-- the tick runs over every company: an errand of another company nobody took counts too
select ok(errands_due_escalation(now() + interval '4 minutes') >= 1,
          'the tick picks up the one errand nobody took');
select ok(
  (select escalated_at is not null from errands where id = (select id from e4)),
  'and marks it escalated'
);
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'errand_sent' and meta->>'errand_id' = (select id::text from e4)),
  4::bigint,
  'both secretaries were asked twice'
);
select is(
  (select count(*) from notification_deliveries
    where event_kind = 'errand_sent' and meta->>'repeat' = 'true'
      and meta->>'errand_id' = (select id::text from e4)),
  2::bigint,
  'and the repeat is marked as one'
);
select is(errands_due_escalation(now() + interval '4 minutes'), 0,
          'the second tick of the same minute sends nothing');

-- ---------------------------------------------------------------------------
-- 12. Секретарь стоит в рейтинге рядом со всеми (team_role)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"0210a000-0000-0000-0000-000000000001","role":"authenticated"}';
select is(
  (select count(*) from fn_rating(now() - interval '7 days', now() + interval '1 minute') r
    where r.user_id = '0210a000-0000-0000-0000-000000000008'),
  1::bigint,
  'the secretary is in the rating'
);

set local role postgres;
select * from finish();
rollback;
