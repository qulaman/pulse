# Указатель схемы

Этот файл собран скриптом из `supabase/migrations/` — руками не править. Пересобрать: `pnpm db:index`.

Зачем он нужен. Схема базы — результат всех миграций по порядку. Функция при каждой правке записывается целиком заново, поэтому одно имя встречается в нескольких файлах, а действует только последнее определение. Указатель говорит, где оно лежит. Перед правкой функции открой файл из столбца «Действует» и копируй тело оттуда, а не из первого найденного поиском.

Миграций — 120, строк — 51073. Функций — 278, их определений — 594; устаревших тел — 27740 строк (54 % текста миграций).

## Функции

| Функция | Действует | Определений |
|---|---|---|
| `announce_visit` | `20260924180000_visit_messages.sql:129` | 2 |
| `answer_deadline_request` | `20261207120000_task_points_races.sql:459` | 3 |
| `answer_visit` | `20260924180000_visit_messages.sql:177` | 2 |
| `auth_company_id` | `20261014180000_login_sessions.sql:36` | 2 |
| `auth_role` | `20261014180000_login_sessions.sql:40` | 2 |
| `auth_session_live` | `20261014180000_login_sessions.sql:29` | 1 |
| `award_points` | `20261103094500_rpc_guards.sql:354` | 3 |
| `branch_day_events` | `20261204100000_head_desk.sql:181` | 1 |
| `branch_push_reach` | `20261204100000_head_desk.sql:141` | 1 |
| `branch_rating` | `20261204100000_head_desk.sql:55` | 1 |
| `can_run_task` | `20261129110000_department_tasks.sql:104` | 1 |
| `can_see_event` | `20261207100000_secretary_calendar.sql:217` | 2 |
| `cancel_shop_order` | `20260917170000_shop_fixes.sql:132` | 2 |
| `check_daily_reports` | `20261125120000_daily_report_checks.sql:295` | 1 |
| `claim_deliveries` | `20260924150200_notify_prefs.sql:352` | 2 |
| `close_time_requests` | `20260926120000_task_lifecycle.sql:201` | 1 |
| `close_visit` | `20261124180000_tenant_guards_tail.sql:186` | 2 |
| `company_settings_problems` | `20261207110000_guards_in_sql.sql:503` | 3 |
| `company_settings_unsafe` | `20261130120000_closures.sql:231` | 1 |
| `confirm_voice_batch` | `20261207100000_secretary_calendar.sql:1065` | 11 |
| `create_shop_order` | `20260917170000_shop_fixes.sql:49` | 2 |
| `daily_report_branch` | `20261202120000_head_reports.sql:38` | 1 |
| `daily_report_checked_on` | `20261028120000_daily_reports.sql:55` | 1 |
| `daily_report_clock` | `20261028120000_daily_reports.sql:35` | 1 |
| `daily_report_holiday` | `20261124172000_daily_report_period_speed.sql:21` | 2 |
| `daily_report_in_work` | `20261210120000_report_data.sql:105` | 1 |
| `daily_report_json` | `20261210120000_report_data.sql:133` | 5 |
| `daily_report_on` | `20261028120000_daily_reports.sql:19` | 1 |
| `daily_report_refund_early_fines` | `20261118120000_daily_report_remind_excuse.sql:820` | 2 |
| `daily_report_reminders_due` | `20261210120000_report_data.sql:394` | 5 |
| `daily_report_review_json` | `20261125120000_daily_report_checks.sql:100` | 1 |
| `daily_report_since` | `20261209100000_first_day.sql:665` | 1 |
| `daily_report_started_on` | `20261028120000_daily_reports.sql:44` | 1 |
| `daily_report_state` | `20261028120000_daily_reports.sql:167` | 1 |
| `daily_report_tasks` | `20261201120000_department_reports.sql:224` | 2 |
| `daily_report_workday` | `20261124172000_daily_report_period_speed.sql:32` | 3 |
| `daily_reports_due_missed` | `20261209100000_first_day.sql:680` | 3 |
| `daily_reports_snapshot` | `20261210120000_report_data.sql:70` | 1 |
| `deadline_reminders_due` | `20261207130000_alerts_once.sql:102` | 2 |
| `delegate_task` | `20261203100000_department_people_work.sql:148` | 4 |
| `delete_department` | `20261204100000_head_desk.sql:221` | 4 |
| `delete_event` | `20261207100000_secretary_calendar.sql:719` | 2 |
| `delete_task` | `20261201100000_task_pairs.sql:754` | 2 |
| `delivery_category` | `20261014120000_points_game.sql:783` | 3 |
| `department_tree` | `20261129100000_departments.sql:88` | 1 |
| `departments_head_left` | `20261130100000_head_rights.sql:1160` | 1 |
| `departments_history_up` | `20261201100000_task_pairs.sql:727` | 1 |
| `departments_overdue_days` | `20261129120000_department_alerts.sql:533` | 1 |
| `departments_overview` | `20261204130000_audit_fixes.sql:405` | 4 |
| `departments_stale_before` | `20261129120000_department_alerts.sql:548` | 1 |
| `departments_stale_line` | `20261201110000_department_numbers.sql:57` | 2 |
| `director_busy` | `20261104121000_director_busy.sql:13` | 1 |
| `director_day_summaries_due` | `20261207130000_alerts_once.sql:357` | 4 |
| `director_digest_slot` | `20260924150200_notify_prefs.sql:206` | 1 |
| `director_digests_due` | `20261209100000_first_day.sql:547` | 5 |
| `director_meeting_until` | `20260924150200_notify_prefs.sql:193` | 1 |
| `director_quiet_until` | `20260924150200_notify_prefs.sql:143` | 1 |
| `dispute_points` | `20261207120000_task_points_races.sql:875` | 4 |
| `drop_announcement_pushes` | `20260924150000_push_foundation.sql:154` | 1 |
| `edit_event` | `20261207100000_secretary_calendar.sql:544` | 2 |
| `edit_task` | `20261207130000_alerts_once.sql:789` | 3 |
| `employee_morning_briefs_due` | `20261201120000_department_reports.sql:112` | 2 |
| `errand_answer` | `20260923235000_secretary_link.sql:172` | 1 |
| `errand_ask` | `20260923235000_secretary_link.sql:126` | 1 |
| `errand_eta` | `20260923235000_secretary_link.sql:95` | 1 |
| `errand_nudge` | `20260923235000_secretary_link.sql:262` | 1 |
| `errand_recipients` | `20260923235000_secretary_link.sql:40` | 1 |
| `errand_remember` | `20260923235000_secretary_link.sql:80` | 1 |
| `errand_replay` | `20260923235000_secretary_link.sql:58` | 1 |
| `errand_result` | `20260923235000_secretary_link.sql:219` | 1 |
| `errands_due_escalation` | `20260923235000_secretary_link.sql:388` | 2 |
| `errands_due_remind` | `20260924096000_errand_due.sql:112` | 1 |
| `errands_expire` | `20260923235000_secretary_link.sql:439` | 1 |
| `ether_events_merch` | `20261014120000_points_game.sql:546` | 1 |
| `ether_events_praise` | `20261014120000_points_game.sql:521` | 1 |
| `event_fields_check` | `20261207100000_secretary_calendar.sql:368` | 1 |
| `event_release` | `20261207100000_secretary_calendar.sql:881` | 2 |
| `event_seat_blind` | `20261207100000_secretary_calendar.sql:354` | 1 |
| `event_secretary_notice` | `20261207100000_secretary_calendar.sql:289` | 1 |
| `event_secretary_quota` | `20261207100000_secretary_calendar.sql:331` | 1 |
| `events_due_reminders` | `20261207100000_secretary_calendar.sql:1569` | 2 |
| `events_reset_reminder` | `20260918150000_calendar_events.sql:216` | 1 |
| `excuse_daily_report` | `20261118120000_daily_report_remind_excuse.sql:74` | 1 |
| `extend_task_deadline` | `20261207120000_task_points_races.sql:319` | 5 |
| `first_seen_due` | `20261209100000_first_day.sql:253` | 1 |
| `first_seen_trace` | `20261209100000_first_day.sql:236` | 1 |
| `fn_rating` | `20261201110000_department_numbers.sql:399` | 5 |
| `head_desk_branch_head` | `20261204100000_head_desk.sql:33` | 1 |
| `ingest_batches_owner` | `20261130120000_closures.sql:323` | 1 |
| `is_event_participant` | `20260918150000_calendar_events.sql:80` | 1 |
| `is_event_participant_by_director` | `20261207100000_secretary_calendar.sql:201` | 1 |
| `issue_login_code` | `20261209100000_first_day.sql:378` | 3 |
| `mark_daily_reports_seen` | `20261125120000_daily_report_checks.sql:260` | 1 |
| `mark_thread_read` | `20260917130000_message_deliveries.sql:136` | 2 |
| `mind_board_branch_cascade` | `20260925150000_mind_board_v2.sql:104` | 1 |
| `mind_board_branch_follow` | `20261020120000_mind_board_v3.sql:49` | 1 |
| `mind_board_branch_guard` | `20260925150000_mind_board_v2.sql:41` | 1 |
| `mind_board_copy` | `20261021100000_board_sketch.sql:213` | 2 |
| `mind_board_point_changed` | `20260924090000_mind_boards.sql:396` | 1 |
| `mind_board_touch_tv` | `20261021150000_board_live_week.sql:232` | 2 |
| `morning_brief_body` | `20261201120000_department_reports.sql:51` | 2 |
| `morning_brief_on` | `20261124110000_morning_brief.sql:34` | 1 |
| `my_daily_report` | `20261210120000_report_data.sql:329` | 4 |
| `my_daily_report_history` | `20261125120000_daily_report_checks.sql:536` | 2 |
| `my_departments` | `20261129110000_department_tasks.sql:82` | 1 |
| `next_delivery_slot` | `20261130100000_head_rights.sql:1673` | 2 |
| `notes_due_reminders` | `20260923205000_notes_reminders_trash.sql:52` | 1 |
| `notes_purge_trash` | `20260924090000_mind_boards.sql:442` | 2 |
| `notes_reset_reminder` | `20260923205000_notes_reminders_trash.sql:30` | 1 |
| `notification_deliveries_deliver_after` | `20261207100000_secretary_calendar.sql:930` | 10 |
| `notification_deliveries_purge` | `20260924160000_push_followups.sql:320` | 1 |
| `notify_hhmm` | `20260924150200_notify_prefs.sql:100` | 1 |
| `notify_outbox_announcement` | `20260924150000_push_foundation.sql:137` | 2 |
| `notify_outbox_errand` | `20260925200000_push_words.sql:122` | 4 |
| `notify_outbox_event` | `20261207100000_secretary_calendar.sql:807` | 4 |
| `notify_outbox_event_participant` | `20261207100000_secretary_calendar.sql:771` | 3 |
| `notify_outbox_message` | `20261207130000_alerts_once.sql:591` | 4 |
| `notify_outbox_task` | `20261201120000_department_reports.sql:640` | 7 |
| `notify_outbox_visit` | `20260925200000_push_words.sql:215` | 3 |
| `notify_prefs_defaults` | `20260924160000_push_followups.sql:21` | 2 |
| `notify_prefs_of` | `20260924150200_notify_prefs.sql:86` | 1 |
| `notify_prefs_problems` | `20261130100000_head_rights.sql:1574` | 1 |
| `nudge_task` | `20261207130000_alerts_once.sql:694` | 3 |
| `ops_add_person` | `20261201110000_department_numbers.sql:1629` | 2 |
| `ops_adjust_points` | `20261104130000_ops_console.sql:912` | 1 |
| `ops_audit_list` | `20261104130000_ops_console.sql:604` | 1 |
| `ops_change_director` | `20261104130000_ops_console.sql:941` | 1 |
| `ops_companies` | `20261104130000_ops_console.sql:446` | 1 |
| `ops_company_card` | `20261104130000_ops_console.sql:490` | 1 |
| `ops_company_footprint` | `20261104130000_ops_console.sql:567` | 1 |
| `ops_create_company` | `20261104130000_ops_console.sql:693` | 1 |
| `ops_delete_task` | `20261204130000_audit_fixes.sql:223` | 2 |
| `ops_export_begin` | `20261104130000_ops_console.sql:1288` | 1 |
| `ops_export_files` | `20261104130000_ops_console.sql:1341` | 1 |
| `ops_export_finish` | `20261104130000_ops_console.sql:1366` | 1 |
| `ops_export_page` | `20261204130000_audit_fixes.sql:322` | 2 |
| `ops_grant_operator` | `20261104130000_ops_console.sql:1409` | 1 |
| `ops_log_action` | `20261104130000_ops_console.sql:744` | 1 |
| `ops_login_state` | `20261104130000_ops_console.sql:361` | 1 |
| `ops_operators` | `20261104130000_ops_console.sql:633` | 1 |
| `ops_prepare_company` | `20261104130000_ops_console.sql:668` | 1 |
| `ops_purge_company` | `20261129100000_departments.sql:470` | 2 |
| `ops_revoke_operator` | `20261104130000_ops_console.sql:1433` | 1 |
| `ops_revoke_sessions` | `20261104130000_ops_console.sql:881` | 1 |
| `ops_slug_free` | `20261104130000_ops_console.sql:662` | 1 |
| `ops_storage_done` | `20261104130000_ops_console.sql:1393` | 1 |
| `ops_storage_left` | `20261104130000_ops_console.sql:1400` | 1 |
| `ops_storage_next` | `20261104130000_ops_console.sql:1382` | 1 |
| `ops_task_get` | `20261104130000_ops_console.sql:1082` | 1 |
| `ops_ticket` | `20261104130000_ops_console.sql:370` | 1 |
| `ops_update_company` | `20261104130000_ops_console.sql:786` | 1 |
| `ops_update_person` | `20261201110000_department_numbers.sql:1664` | 2 |
| `ops_update_task` | `20261104130000_ops_console.sql:1102` | 1 |
| `ops_wipe_activity` | `20261104130000_ops_console.sql:1165` | 1 |
| `ops.assert` | `20261104130000_ops_console.sql:120` | 1 |
| `ops.audit_frozen` | `20261104130000_ops_console.sql:103` | 1 |
| `ops.clear_rows` | `20261104130000_ops_console.sql:275` | 1 |
| `ops.export_company` | `20261104130000_ops_console.sql:340` | 1 |
| `ops.export_tables` | `20261210120000_report_data.sql:627` | 4 |
| `ops.log` | `20261104130000_ops_console.sql:185` | 1 |
| `ops.queue_files` | `20261104130000_ops_console.sql:290` | 1 |
| `ops.rows_taken` | `20261104130000_ops_console.sql:267` | 1 |
| `ops.signals` | `20261104130000_ops_console.sql:202` | 1 |
| `ops.table_counts` | `20261104130000_ops_console.sql:229` | 1 |
| `ops.take` | `20261104130000_ops_console.sql:159` | 1 |
| `ops.task_json` | `20261104130000_ops_console.sql:312` | 1 |
| `overdue_alerts_due` | `20261207130000_alerts_once.sql:51` | 4 |
| `pass_task` | `20261204100000_head_desk.sql:317` | 2 |
| `person_daily_reports` | `20261202120000_head_reports.sql:609` | 2 |
| `point_transactions_hold_guard` | `20260917160000_shop.sql:80` | 1 |
| `points_rule` | `20261014120000_points_game.sql:22` | 1 |
| `profiles_availability_log` | `20261210120000_report_data.sql:594` | 1 |
| `profiles_back_to_team` | `20261201110000_department_numbers.sql:1603` | 1 |
| `profiles_department_fit` | `20261129100000_departments.sql:238` | 1 |
| `profiles_guard` | `20261209100000_first_day.sql:60` | 11 |
| `profiles_head_off` | `20261129100000_departments.sql:216` | 1 |
| `profiles_left_held_tasks` | `20261201100000_task_pairs.sql:847` | 1 |
| `profiles_on_deactivate` | `20261014180000_login_sessions.sql:108` | 1 |
| `publish_due_scheduled` | `20260924150000_push_foundation.sql:23` | 1 |
| `purge_closed_tasks` | `20261207120000_task_points_races.sql:665` | 3 |
| `push_health` | `20260924150100_push_health.sql:22` | 1 |
| `push_when` | `20260925200000_push_words.sql:23` | 1 |
| `react_to_task` | `20261207120000_task_points_races.sql:704` | 3 |
| `reaction_glyph` | `20261014120000_points_game.sql:42` | 1 |
| `reaction_points` | `20261014120000_points_game.sql:33` | 1 |
| `reassign_task` | `20261207120000_task_points_races.sql:227` | 6 |
| `recurrence_falls_on` | `20261022120000_recurrence_live.sql:81` | 1 |
| `recurrence_in_phase` | `20261022120000_recurrence_live.sql:95` | 1 |
| `recurrence_next_on` | `20261022120000_recurrence_live.sql:112` | 1 |
| `recurrence_rules_schedule` | `20261022120000_recurrence_live.sql:155` | 1 |
| `recurrence_run_at` | `20261022120000_recurrence_live.sql:130` | 1 |
| `recurrence_spawn` | `20261207100000_secretary_calendar.sql:1456` | 2 |
| `redeem_login_code` | `20261209100000_first_day.sql:285` | 4 |
| `release_login_code` | `20261014150000_login_codes.sql:202` | 1 |
| `remind_daily_report` | `20261210120000_report_data.sql:439` | 5 |
| `request_deadline` | `20261207120000_task_points_races.sql:576` | 2 |
| `resolve_points_dispute` | `20261207120000_task_points_races.sql:958` | 2 |
| `respond_event` | `20261207100000_secretary_calendar.sql:2078` | 3 |
| `revoke_sessions` | `20261124180000_tenant_guards_tail.sql:63` | 2 |
| `revoke_task` | `20261207120000_task_points_races.sql:35` | 3 |
| `ru_plural` | `20260924150300_director_signals.sql:16` | 1 |
| `save_department` | `20261202100000_acting_head.sql:342` | 3 |
| `secretary_put_event` | `20261207100000_secretary_calendar.sql:416` | 1 |
| `send_announcements_now` | `20260926140000_send_now.sql:156` | 1 |
| `send_task_now` | `20261129110000_department_tasks.sql:1330` | 2 |
| `set_notify_prefs` | `20261130100000_head_rights.sql:1637` | 2 |
| `set_shop_order_status` | `20261124180000_tenant_guards_tail.sql:216` | 3 |
| `settings_clock_ok` | `20261130100000_head_rights.sql:1410` | 1 |
| `settings_day_ok` | `20261130120000_closures.sql:62` | 2 |
| `settings_int_ok` | `20261130100000_head_rights.sql:1391` | 1 |
| `settings_text_ok` | `20261207110000_guards_in_sql.sql:486` | 1 |
| `settings_trim` | `20261207110000_guards_in_sql.sql:478` | 1 |
| `submit_daily_report` | `20261210120000_report_data.sql:171` | 4 |
| `subordinates` | `20261129100000_departments.sql:109` | 3 |
| `task_above_lane` | `20261210100000_chain_above.sql:63` | 1 |
| `task_above_of` | `20261210100000_chain_above.sql:75` | 1 |
| `task_crossed` | `20261201110000_department_numbers.sql:333` | 1 |
| `task_echo` | `20261201110000_department_numbers.sql:352` | 3 |
| `task_follows_parent` | `20261129110000_department_tasks.sql:176` | 1 |
| `task_handover` | `20261207120000_task_points_races.sql:115` | 5 |
| `task_messages_stamp` | `20261204130000_audit_fixes.sql:82` | 1 |
| `task_of_my_company` | `20261124180000_tenant_guards_tail.sql:18` | 1 |
| `task_owner` | `20261202100000_acting_head.sql:35` | 2 |
| `task_question_answered` | `20261130100000_head_rights.sql:858` | 5 |
| `task_sent_at` | `20261014120000_points_game.sql:61` | 1 |
| `task_signal_prefs` | `20261129120000_department_alerts.sql:423` | 1 |
| `task_status_guard` | `20261202100000_acting_head.sql:254` | 10 |
| `task_status_message` | `20260907120100_tasks_and_messages.sql:125` | 1 |
| `task_streak_of` | `20261201110000_department_numbers.sql:372` | 3 |
| `task_upward_refresh` | `20261210100000_chain_above.sql:122` | 1 |
| `tasks_board_touch_tv` | `20261021150000_board_live_week.sql:253` | 1 |
| `tasks_department_stamp` | `20261203100000_department_people_work.sql:286` | 4 |
| `tasks_field_guard` | `20261207110000_guards_in_sql.sql:214` | 11 |
| `tasks_late_fine` | `20261202110000_doer_points.sql:241` | 1 |
| `tasks_points` | `20261202110000_doer_points.sql:273` | 5 |
| `tasks_subtasks_follow` | `20261207130000_alerts_once.sql:1037` | 3 |
| `tasks_upward` | `20261210100000_chain_above.sql:156` | 1 |
| `tasks_upward_follow` | `20261210100000_chain_above.sql:196` | 1 |
| `tasks_upward_settle` | `20261210100000_chain_above.sql:237` | 1 |
| `team_channel_alerts_due` | `20261209100000_first_day.sql:448` | 3 |
| `team_daily_report_day` | `20261209100000_first_day.sql:815` | 6 |
| `team_daily_report_period` | `20261209100000_first_day.sql:944` | 8 |
| `team_daily_reports_feed` | `20261209100000_first_day.sql:1179` | 3 |
| `team_role` | `20260922120100_errands.sql:36` | 1 |
| `thank_errand` | `20260923210000_errand_thanks.sql:12` | 1 |
| `transition_errand` | `20260922120100_errands.sql:409` | 1 |
| `transition_task` | `20261201100000_task_pairs.sql:510` | 6 |
| `tv_board` | `20261124180000_tenant_guards_tail.sql:295` | 5 |
| `tv_board_cap` | `20261020120000_mind_board_v3.sql:25` | 1 |
| `tv_board_control` | `20261021100000_board_sketch.sql:136` | 3 |
| `tv_calendar` | `20261207100000_secretary_calendar.sql:1618` | 4 |
| `tv_control` | `20261124140000_tv_wall_good_news_round.sql:345` | 9 |
| `tv_emit` | `20260917190000_tv_events.sql:57` | 1 |
| `tv_events_announcement` | `20260917190000_tv_events.sql:131` | 1 |
| `tv_events_order` | `20260917190000_tv_events.sql:144` | 1 |
| `tv_events_points` | `20261014120000_points_game.sql:578` | 2 |
| `tv_events_prune` | `20260917190000_tv_events.sql:168` | 1 |
| `tv_events_task` | `20261201120000_department_reports.sql:599` | 3 |
| `tv_focus` | `20261207150000_wall_team_role.sql:8` | 9 |
| `tv_guest_on` | `20260923230000_tv_wall_v2.sql:59` | 1 |
| `tv_heartbeat` | `20261118140000_tv_wall_v5.sql:271` | 3 |
| `tv_overlay` | `20261124180000_tenant_guards_tail.sql:700` | 4 |
| `tv_rating` | `20261207150000_wall_team_role.sql:291` | 9 |
| `tv_stage` | `20261021150000_board_live_week.sql:38` | 1 |
| `tv_state_board_point_reset` | `20260925150000_mind_board_v2.sql:137` | 1 |
| `tv_summary` | `20261207100000_secretary_calendar.sql:1665` | 12 |
| `tv_task_story` | `20260925120000_tv_focus_story.sql:30` | 1 |
| `tv_touch` | `20260923230100_visits.sql:87` | 1 |
| `tv_week_board` | `20261021150000_board_live_week.sql:60` | 1 |
| `tv_week_end` | `20261021150000_board_live_week.sql:27` | 1 |
| `unseen_task_alerts_due` | `20261207130000_alerts_once.sql:142` | 4 |
| `update_company_profile` | `20260924100000_secretary_admin.sql:29` | 2 |
| `update_company_settings` | `20261207110000_guards_in_sql.sql:805` | 6 |
| `visits_due_expiry` | `20260924180000_visit_messages.sql:220` | 2 |
| `voice_keep` | `20261103121000_voice_retention.sql:65` | 1 |
| `voice_mark_purged` | `20261103121000_voice_retention.sql:166` | 1 |
| `voice_purge_due` | `20261124180000_tenant_guards_tail.sql:112` | 2 |
| `voice_retention_days` | `20261103121000_voice_retention.sql:24` | 1 |

Удалены и больше не существуют:

- `notify_outbox_question` — удалена в `20260917130000_message_deliveries.sql:20`
- `notify_outbox_reply` — удалена в `20260917130000_message_deliveries.sql:21`
- `set_event_participants` — удалена в `20261120120000_drop_set_event_participants.sql:6`
- `tv_pair_confirm` — удалена в `20261207110000_guards_in_sql.sql:392`
- `tv_pair_issue` — удалена в `20261207110000_guards_in_sql.sql:393`
- `tv_pair_poll` — удалена в `20261207110000_guards_in_sql.sql:394`
- `tv_pair_release` — удалена в `20261207110000_guards_in_sql.sql:395`

## Таблицы

| Таблица | Создана | Менялась в |
|---|---|---|
| `ai_logs` | `20260910100000_voice_pipeline.sql:23` | — |
| `announcement_acks` | `20260910100000_voice_pipeline.sql:86` | — |
| `announcements` | `20260910100000_voice_pipeline.sql:77` | — |
| `availability_log` | `20261210120000_report_data.sql:571` | — |
| `companies` | `20260907120000_foundation.sql:26` | `20261014150000`, `20261130120000` |
| `daily_reports` | `20261028120000_daily_reports.sql:65` | `20261103120000`, `20261118120000`, `20261125120000`, `20261210120000` |
| `departments` | `20261129100000_departments.sql:28` | — |
| `errands` | `20260922120100_errands.sql:258` | `20260923210000`, `20260923235000`, `20260924096000` |
| `ether_events` | `20261014120000_points_game.sql:489` | — |
| `event_participants` | `20260918150000_calendar_events.sql:54` | `20261207100000` |
| `events` | `20260918150000_calendar_events.sql:32` | `20261022120000`, `20261207100000` |
| `inbox_items` | `20260910100000_voice_pipeline.sql:55` | `20260930130000` |
| `ingest_batches` | `20260910100000_voice_pipeline.sql:8` | — |
| `login_attempts` | `20261014150000_login_codes.sql:58` | `20261209100000` |
| `login_codes` | `20261014150000_login_codes.sql:26` | `20261104130000` |
| `mind_boards` | `20260924090000_mind_boards.sql:29` | `20261020120000` |
| `notes` | `20260917200000_notes.sql:20` | `20260923205000`, `20260924090000`, `20260925150000`, `20261021100000` |
| `notification_deliveries` | `20260910180000_delivery_outbox.sql:35` | `20260911230000`, `20260924150000`, `20260924150200` |
| `notification_prefs` | `20260924150200_notify_prefs.sql:52` | `20261130120000` |
| `ops.audit` | `20261104130000_ops_console.sql:46` | — |
| `ops.company_requests` | `20261104130000_ops_console.sql:62` | — |
| `ops.exports` | `20261104130000_ops_console.sql:80` | — |
| `ops.operators` | `20261104130000_ops_console.sql:24` | — |
| `ops.storage_queue` | `20261104130000_ops_console.sql:70` | — |
| `ops.tickets` | `20261104130000_ops_console.sql:31` | — |
| `orders` | `20260917160000_shop.sql:48` | `20260917170000` |
| `point_disputes` | `20261014120000_points_game.sql:321` | — |
| `point_transactions` | `20260910140000_points_and_settings.sql:8` | `20261014120000`, `20261028120000`, `20261202110000` |
| `profile_phones` | `20261104120000_person_contact.sql:21` | — |
| `profiles` | `20260907120000_foundation.sql:38` | `20260923235000`, `20261104120000`, `20261129100000`, `20261209100000` |
| `push_subscriptions` | `20260910180000_delivery_outbox.sql:8` | `20260924150100`, `20261204130000` |
| `recurrence_rules` | `20260910100000_voice_pipeline.sql:96` | `20261022120000`, `20261207100000` |
| `reminders` | `20260910100000_voice_pipeline.sql:111` | — |
| `shop_items` | `20260917160000_shop.sql:9` | — |
| `task_messages` | `20260907120100_tasks_and_messages.sql:39` | — |
| `task_pass_marks` | `20261130100000_head_rights.sql:58` | `20261201100000`, `20261202100000` |
| `task_reactions` | `20261014120000_points_game.sql:182` | `20261202110000` |
| `task_reads` | `20260916140000_task_reads.sql:7` | `20260917120000` |
| `tasks` | `20260907120100_tasks_and_messages.sql:6` | `20260910100000`, `20260926120000`, `20261022120000`, `20261129110000`, `20261130100000`, `20261202110000`, `20261210100000` |
| `tv_events` | `20260917190000_tv_events.sql:16` | — |
| `tv_state` | `20260918100000_tv_state.sql:26` | `20260923230000`, `20260923233000`, `20260924090000`, `20260924095000`, `20260925150000`, `20260925180000`, `20261021150000`, `20261118140000`, `20261124140000` |
| `visits` | `20260923230100_visits.sql:34` | `20260924180000` |
| `voice_kept` | `20261103121000_voice_retention.sql:46` | — |

Удалены и больше не существуют:

- `tv_pair_attempts` — удалена в `20261207110000_guards_in_sql.sql:396`
- `tv_pairings` — удалена в `20261207110000_guards_in_sql.sql:397`

## Политики RLS

| Таблица и политика | Действует | Правок |
|---|---|---|
| `ai_logs.ai_logs_select` | `20260926210000_rls_initplan_fk_indexes.sql:15` | 2 |
| `announcement_acks.announcement_acks_insert` | `20260926210000_rls_initplan_fk_indexes.sql:18` | 2 |
| `announcement_acks.announcement_acks_select` | `20260926210000_rls_initplan_fk_indexes.sql:23` | 2 |
| `announcements.announcements_delete` | `20260926210000_rls_initplan_fk_indexes.sql:28` | 2 |
| `announcements.announcements_insert` | `20260926210000_rls_initplan_fk_indexes.sql:31` | 2 |
| `announcements.announcements_select` | `20260926210000_rls_initplan_fk_indexes.sql:34` | 2 |
| `companies.companies_select` | `20260926210000_rls_initplan_fk_indexes.sql:37` | 3 |
| `daily_reports.daily_reports_select` | `20261202120000_head_reports.sql:65` | 2 |
| `departments.departments_select` | `20261129100000_departments.sql:55` | 1 |
| `errands.errands_insert` | `20261124090000_tenant_guards.sql:115` | 2 |
| `errands.errands_select` | `20260922120100_errands.sql:301` | 1 |
| `ether_events.ether_events_delete` | `20261014120000_points_game.sql:517` | 1 |
| `ether_events.ether_events_select` | `20261014120000_points_game.sql:513` | 1 |
| `event_participants.event_participants_select` | `20260926210000_rls_initplan_fk_indexes.sql:40` | 2 |
| `events.events_select` | `20261207100000_secretary_calendar.sql:235` | 3 |
| `events.events_update` | `20261207100000_secretary_calendar.sql:276` | 4 |
| `inbox_items.inbox_items_insert` | `20260926210000_rls_initplan_fk_indexes.sql:50` | 2 |
| `inbox_items.inbox_items_select` | `20260926210000_rls_initplan_fk_indexes.sql:53` | 2 |
| `inbox_items.inbox_items_update` | `20260926210000_rls_initplan_fk_indexes.sql:56` | 2 |
| `ingest_batches.ingest_batches_select` | `20260926210000_rls_initplan_fk_indexes.sql:60` | 2 |
| `mind_boards.mind_boards_delete` | `20260924090000_mind_boards.sql:72` | 1 |
| `mind_boards.mind_boards_insert` | `20260924090000_mind_boards.sql:60` | 1 |
| `mind_boards.mind_boards_select` | `20260924090000_mind_boards.sql:56` | 1 |
| `mind_boards.mind_boards_update` | `20260924090000_mind_boards.sql:64` | 1 |
| `notes.notes_delete` | `20260917200000_notes.sql:69` | 1 |
| `notes.notes_insert` | `20260924090000_mind_boards.sql:104` | 2 |
| `notes.notes_select` | `20260917200000_notes.sql:53` | 1 |
| `notes.notes_update` | `20260924090000_mind_boards.sql:113` | 2 |
| `notification_deliveries.notification_deliveries_select` | `20261201110000_department_numbers.sql:1432` | 3 |
| `notification_prefs.notification_prefs_select` | `20260926210000_rls_initplan_fk_indexes.sql:66` | 2 |
| `orders.orders_select` | `20260926210000_rls_initplan_fk_indexes.sql:69` | 2 |
| `point_disputes.point_disputes_select` | `20261014120000_points_game.sql:344` | 1 |
| `point_transactions.point_transactions_select` | `20260926210000_rls_initplan_fk_indexes.sql:72` | 2 |
| `profile_phones.profile_phones_select` | `20261130100000_head_rights.sql:1331` | 2 |
| `profile_phones.profile_phones_write` | `20261130100000_head_rights.sql:1340` | 2 |
| `profiles.profiles_select` | `20261014180000_login_sessions.sql:47` | 4 |
| `profiles.profiles_update_director` | `20260926210000_rls_initplan_fk_indexes.sql:78` | 2 |
| `profiles.profiles_update_manager` | `20261130100000_head_rights.sql:1318` | 1 |
| `profiles.profiles_update_secretary` | `20260926210000_rls_initplan_fk_indexes.sql:82` | 2 |
| `profiles.profiles_update_self` | `20260926210000_rls_initplan_fk_indexes.sql:86` | 2 |
| `push_subscriptions.push_subscriptions_select` | `20260926210000_rls_initplan_fk_indexes.sql:96` | 2 |
| `recurrence_rules.recurrence_rules_delete` | `20260926210000_rls_initplan_fk_indexes.sql:99` | 2 |
| `recurrence_rules.recurrence_rules_insert` | `20260926210000_rls_initplan_fk_indexes.sql:102` | 2 |
| `recurrence_rules.recurrence_rules_select` | `20261207100000_secretary_calendar.sql:252` | 4 |
| `recurrence_rules.recurrence_rules_update` | `20260926210000_rls_initplan_fk_indexes.sql:108` | 2 |
| `reminders.reminders_select` | `20260926210000_rls_initplan_fk_indexes.sql:112` | 2 |
| `shop_items.shop_items_select` | `20260926210000_rls_initplan_fk_indexes.sql:115` | 2 |
| `shop_items.shop_items_write` | `20260926210000_rls_initplan_fk_indexes.sql:118` | 2 |
| `storage.objects.avatars_insert_roster` | `20261130100000_head_rights.sql:1365` | 2 |
| `storage.objects.photos_insert_own` | `20261204130000_audit_fixes.sql:138` | 2 |
| `storage.objects.photos_select_own` | `20260910170000_photos_bucket.sql:16` | 1 |
| `storage.objects.voice_insert_own` | `20261204130000_audit_fixes.sql:130` | 2 |
| `storage.objects.voice_select_own` | `20260910100000_voice_pipeline.sql:243` | 1 |
| `task_messages.task_messages_insert` | `20261130100000_head_rights.sql:833` | 4 |
| `task_messages.task_messages_select` | `20261129110000_department_tasks.sql:228` | 3 |
| `task_reactions.task_reactions_select` | `20261202110000_doer_points.sql:60` | 2 |
| `task_reads.task_reads_insert` | `20261124180000_tenant_guards_tail.sql:49` | 3 |
| `task_reads.task_reads_select` | `20260917120000_messages_fixes.sql:87` | 2 |
| `task_reads.task_reads_update` | `20261124180000_tenant_guards_tail.sql:54` | 3 |
| `tasks.tasks_delete` | `20260926210000_rls_initplan_fk_indexes.sql:122` | 2 |
| `tasks.tasks_insert` | `20261124180000_tenant_guards_tail.sql:27` | 4 |
| `tasks.tasks_select` | `20261129110000_department_tasks.sql:209` | 3 |
| `tasks.tasks_update` | `20261129110000_department_tasks.sql:219` | 5 |
| `tv_events.tv_events_select` | `20260926210000_rls_initplan_fk_indexes.sql:135` | 2 |
| `tv_state.tv_state_select` | `20260926210000_rls_initplan_fk_indexes.sql:138` | 2 |
| `visits.visits_select` | `20260923230100_visits.sql:67` | 1 |
| `voice_kept.voice_kept_select` | `20261103121000_voice_retention.sql:58` | 1 |

## Триггеры

| Триггер | На таблице | Действует |
|---|---|---|
| `audit_frozen` | `ops.audit` | `20261104130000_ops_console.sql:111` |
| `trg_close_time_requests` | `tasks` | `20260926120000_task_lifecycle.sql:218` |
| `trg_daily_reports_snapshot` | `daily_reports` | `20261210120000_report_data.sql:86` |
| `trg_daily_reports_updated_at` | `daily_reports` | `20261210120000_report_data.sql:93` |
| `trg_departments_head_left` | `departments` | `20261130100000_head_rights.sql:1176` |
| `trg_departments_history_up` | `departments` | `20261201100000_task_pairs.sql:742` |
| `trg_departments_updated_at` | `departments` | `20261129100000_departments.sql:48` |
| `trg_drop_announcement_pushes` | `announcements` | `20260924150000_push_foundation.sql:168` |
| `trg_errands_updated_at` | `errands` | `20260922120100_errands.sql:281` |
| `trg_ether_events_merch` | `orders` | `20261014120000_points_game.sql:570` |
| `trg_ether_events_praise` | `point_transactions` | `20261014120000_points_game.sql:542` |
| `trg_events_reset_reminder` | `events` | `20260918150000_calendar_events.sql:227` |
| `trg_events_updated_at` | `events` | `20260918150000_calendar_events.sql:66` |
| `trg_inbox_items_updated_at` | `inbox_items` | `20260910100000_voice_pipeline.sql:70` |
| `trg_ingest_batches_owner` | `ingest_batches` | `20261130120000_closures.sql:341` |
| `trg_mind_boards_touch_tv` | `mind_boards` | `20260924090000_mind_boards.sql:435` |
| `trg_mind_boards_updated_at` | `mind_boards` | `20260924090000_mind_boards.sql:42` |
| `trg_notes_branch_cascade` | `notes` | `20260925150000_mind_board_v2.sql:122` |
| `trg_notes_branch_follow` | `notes` | `20261020120000_mind_board_v3.sql:63` |
| `trg_notes_branch_guard` | `notes` | `20260925150000_mind_board_v2.sql:96` |
| `trg_notes_mind_board` | `notes` | `20260924090000_mind_boards.sql:417` |
| `trg_notes_reset_reminder` | `notes` | `20260923205000_notes_reminders_trash.sql:41` |
| `trg_notes_updated_at` | `notes` | `20260917200000_notes.sql:40` |
| `trg_notification_deliveries_deliver_after` | `notification_deliveries` | `20260911230000_deliver_after.sql:29` |
| `trg_notify_outbox_announcements` | `announcements` | `20260910180000_delivery_outbox.sql:141` |
| `trg_notify_outbox_errand` | `errands` | `20260922120100_errands.sql:401` |
| `trg_notify_outbox_event` | `events` | `20260918150000_calendar_events.sql:211` |
| `trg_notify_outbox_event_participant` | `event_participants` | `20260918150000_calendar_events.sql:176` |
| `trg_notify_outbox_messages` | `task_messages` | `20260917130000_message_deliveries.sql:110` |
| `trg_notify_outbox_tasks` | `tasks` | `20260910180000_delivery_outbox.sql:97` |
| `trg_notify_outbox_visit` | `visits` | `20260923230100_visits.sql:168` |
| `trg_orders_updated` | `orders` | `20260917160000_shop.sql:65` |
| `trg_point_transactions_hold_guard` | `point_transactions` | `20260917160000_shop.sql:100` |
| `trg_profiles_availability_log` | `profiles` | `20261210120000_report_data.sql:613` |
| `trg_profiles_deactivated` | `profiles` | `20261014180000_login_sessions.sql:122` |
| `trg_profiles_department_fit` | `profiles` | `20261202100000_acting_head.sql:79` |
| `trg_profiles_guard` | `profiles` | `20260907120000_foundation.sql:95` |
| `trg_profiles_head_off` | `profiles` | `20261129100000_departments.sql:227` |
| `trg_profiles_left_held_tasks` | `profiles` | `20261201100000_task_pairs.sql:870` |
| `trg_profiles_returned` | `profiles` | `20261201110000_department_numbers.sql:1616` |
| `trg_question_answered` | `task_messages` | `20260907120100_tasks_and_messages.sql:180` |
| `trg_recurrence_rules_schedule` | `recurrence_rules` | `20261022120000_recurrence_live.sql:244` |
| `trg_shop_items_updated` | `shop_items` | `20260917160000_shop.sql:31` |
| `trg_task_messages_stamp` | `task_messages` | `20261204130000_audit_fixes.sql:96` |
| `trg_task_status_guard` | `tasks` | `20260907120100_tasks_and_messages.sql:117` |
| `trg_task_status_message` | `tasks` | `20260907120100_tasks_and_messages.sql:146` |
| `trg_tasks_board_touch_tv` | `tasks` | `20261021150000_board_live_week.sql:272` |
| `trg_tasks_department_stamp` | `tasks` | `20261129110000_department_tasks.sql:327` |
| `trg_tasks_field_guard` | `tasks` | `20260907150000_guards_and_tv_isolation.sql:96` |
| `trg_tasks_late_fine` | `tasks` | `20261202110000_doer_points.sql:268` |
| `trg_tasks_points` | `tasks` | `20261014120000_points_game.sql:169` |
| `trg_tasks_subtasks_follow` | `tasks` | `20261129110000_department_tasks.sql:2116` |
| `trg_tasks_updated_at` | `tasks` | `20260907120100_tasks_and_messages.sql:32` |
| `trg_tasks_upward` | `tasks` | `20261210100000_chain_above.sql:189` |
| `trg_tasks_upward_born` | `tasks` | `20261210100000_chain_above.sql:222` |
| `trg_tasks_upward_follow` | `tasks` | `20261210100000_chain_above.sql:214` |
| `trg_tasks_upward_gone` | `tasks` | `20261210100000_chain_above.sql:228` |
| `trg_tasks_upward_settle` | `tasks` | `20261210100000_chain_above.sql:257` |
| `trg_tv_events_announcement` | `announcements` | `20260917190000_tv_events.sql:140` |
| `trg_tv_events_order` | `orders` | `20260917190000_tv_events.sql:160` |
| `trg_tv_events_points` | `point_transactions` | `20260917190000_tv_events.sql:127` |
| `trg_tv_events_task` | `tasks` | `20260917190000_tv_events.sql:109` |
| `trg_tv_state_board_point` | `tv_state` | `20260925150000_mind_board_v2.sql:149` |
| `trg_tv_state_updated_at` | `tv_state` | `20260918100000_tv_state.sql:48` |
| `trg_visits_updated_at` | `visits` | `20260923230100_visits.sql:54` |

## Перечисления

| Тип | Создан | Значения добавлялись в |
|---|---|---|
| `absence_kind` | `20260907120000_foundation.sql:20` | — |
| `ai_log_kind` | `20260907120000_foundation.sql:18` | — |
| `ai_source` | `20260907120000_foundation.sql:19` | — |
| `availability_t` | `20260907120000_foundation.sql:10` | — |
| `delivery_channel` | `20260907120000_foundation.sql:16` | — |
| `delivery_status` | `20260907120000_foundation.sql:17` | — |
| `errand_status` | `20260922120100_errands.sql:256` | — |
| `inbox_status` | `20260907120000_foundation.sql:21` | — |
| `message_type` | `20260907120000_foundation.sql:13` | — |
| `order_status` | `20260907120000_foundation.sql:15` | — |
| `point_source` | `20260907120000_foundation.sql:14` | — |
| `task_priority` | `20260907120000_foundation.sql:12` | — |
| `task_status` | `20260907120000_foundation.sql:11` | — |
| `user_role` | `20260907120000_foundation.sql:9` | `20260922120000` |

## Миграции, которые пишут строки

Эти миграции не только меняют схему, но и пишут данные. На пустой базе правки существующих строк ничего не делают; вставки в `storage.buckets` создают бакеты и нужны всегда.

| Миграция | Что пишет |
|---|---|
| `20260910100000_voice_pipeline.sql` | `insert into storage.buckets` |
| `20260910170000_photos_bucket.sql` | `insert into storage.buckets` |
| `20260911090000_company_brand.sql` | `insert into storage.buckets` |
| `20260917160000_shop.sql` | `insert into shop_items` |
| `20260917170000_shop_fixes.sql` | `update orders` |
| `20260923160000_secretary_dnd_guest.sql` | `update companies` |
| `20260923205000_notes_reminders_trash.sql` | `insert into notes` |
| `20260923235000_secretary_link.sql` | `update companies` |
| `20260926200000_point_balances_inbox_key.sql` | `update inbox_items` |
| `20261014120000_points_game.sql` | `update profiles` |
| `20261022120000_recurrence_live.sql` | `update recurrence_rules` |
| `20261104120000_person_contact.sql` | `insert into storage.buckets` |
| `20261104122000_dev_tools_flag.sql` | `update companies` |
| `20261129100000_departments.sql` | `update profiles` |
| `20261202100000_acting_head.sql` | `update departments`, `update profiles` |
| `20261204130000_audit_fixes.sql` | `delete from push_subscriptions`, `update storage.buckets` |
| `20261207100000_secretary_calendar.sql` | `update events`, `update recurrence_rules` |
| `20261209100000_first_day.sql` | `update profiles` |
| `20261210120000_report_data.sql` | `insert into availability_log` |
