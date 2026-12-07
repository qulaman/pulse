-- Two indexes the points ledger lacks. Nothing else changes: no function, no policy, no data.

-- point_transactions.task_id references tasks with no action on delete, so every `delete from tasks`
-- makes Postgres look the task up in the ledger. The only index on task_id was the partial one for
-- auto rules (point_transactions_auto_rule_key), which that look-up cannot use: it read the ledger of
-- every company from end to end, once per deleted task (revoke of a scheduled task, purge_closed_tasks).
create index point_transactions_task_id_idx
  on point_transactions (task_id)
  where task_id is not null;

-- The rating (fn_rating, tv_rating) sums a company's ledger over a span of days, twice per call: the
-- span and the one before it. point_transactions_company_user_created_idx leads with the person, so a
-- span had to walk the company's whole history; this one walks the span only and answers from the index.
create index point_transactions_company_created_idx
  on point_transactions (company_id, created_at)
  include (user_id, amount);
