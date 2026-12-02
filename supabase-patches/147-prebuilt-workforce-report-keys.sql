-- QUERY NAME: 147-prebuilt-workforce-report-keys — Prebuilt Workforce report keys
-- ══════════════════════════════════════════════════════════════
-- MMS PRO patch | Safe to re-run | Apply after 146-prebuilt-asset-report-keys.sql
-- Adds technician-workload report key.
-- ══════════════════════════════════════════════════════════════

alter table public.report_custom_reports
  drop constraint if exists report_custom_reports_report_key_check;

alter table public.report_custom_reports
  add constraint report_custom_reports_report_key_check
  check (report_key in (
    'daily-logs',
    'open-logs',
    'completed-logs',
    'plant-wise',
    'overdue',
    'logs',
    'work-requests',
    'pm-plans',
    'meter-readings',
    'tasks',
    'warranties',
    'equipment',
    'wr-summary',
    'wr-approval-conversion',
    'wo-summary',
    'wo-backlog-aging',
    'wo-completion',
    'wo-breakdown',
    'pm-schedule-due',
    'pm-compliance',
    'pm-vs-breakdown',
    'asset-register',
    'asset-maintenance-history',
    'asset-maintenance-cost',
    'technician-workload'
  ));

alter table public.report_schedules
  drop constraint if exists report_schedules_report_key_check;

alter table public.report_schedules
  add constraint report_schedules_report_key_check
  check (report_key in (
    'daily-logs',
    'open-logs',
    'completed-logs',
    'plant-wise',
    'overdue',
    'logs',
    'work-requests',
    'pm-plans',
    'meter-readings',
    'tasks',
    'warranties',
    'equipment',
    'wr-summary',
    'wr-approval-conversion',
    'wo-summary',
    'wo-backlog-aging',
    'wo-completion',
    'wo-breakdown',
    'pm-schedule-due',
    'pm-compliance',
    'pm-vs-breakdown',
    'asset-register',
    'asset-maintenance-history',
    'asset-maintenance-cost',
    'technician-workload'
  ));

alter table public.report_ready_reports
  drop constraint if exists report_ready_reports_report_key_check;

alter table public.report_ready_reports
  add constraint report_ready_reports_report_key_check
  check (report_key in (
    'daily-logs',
    'open-logs',
    'completed-logs',
    'plant-wise',
    'overdue',
    'logs',
    'work-requests',
    'pm-plans',
    'meter-readings',
    'tasks',
    'warranties',
    'equipment',
    'wr-summary',
    'wr-approval-conversion',
    'wo-summary',
    'wo-backlog-aging',
    'wo-completion',
    'wo-breakdown',
    'pm-schedule-due',
    'pm-compliance',
    'pm-vs-breakdown',
    'asset-register',
    'asset-maintenance-history',
    'asset-maintenance-cost',
    'technician-workload'
  ));
