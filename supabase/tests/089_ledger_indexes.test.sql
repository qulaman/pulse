-- 20261207140000_ledger_indexes.sql: the ledger answers «is this task in the ledger» and «a company's
-- points over a span» from an index. Reads the catalogue only.
begin;
select plan(3);

select is(
  (select count(*)::int from pg_index i
    where i.indrelid = 'public.point_transactions'::regclass
      and i.indkey[0] = (select a.attnum from pg_attribute a
                          where a.attrelid = 'public.point_transactions'::regclass and a.attname = 'task_id')
      and pg_get_expr(i.indpred, i.indrelid) = '(task_id IS NOT NULL)'),
  1, 'one index leads with task_id for every ledger row that names a task');

select ok(
  (select pg_get_indexdef('public.point_transactions_task_id_idx'::regclass)) not like '%auto_rule%',
  'it is not bound to auto rules: a task delete can look itself up through it');

select is(
  pg_get_indexdef('public.point_transactions_company_created_idx'::regclass),
  'CREATE INDEX point_transactions_company_created_idx ON public.point_transactions USING btree (company_id, created_at) INCLUDE (user_id, amount)',
  'a company''s span of days is read from (company_id, created_at) with the person and the amount in the index');

select * from finish();
rollback;
