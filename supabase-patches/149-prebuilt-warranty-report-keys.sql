-- QUERY NAME: 149-prebuilt-warranty-report-keys — Prebuilt Warranty report keys
-- ══════════════════════════════════════════════════════════════
-- MMS PRO patch | Safe to re-run | Apply after 148-prebuilt-task-report-keys.sql
-- Adds warranty-expiry report key.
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
    'technician-workload',
    'task-summary',
    'warranty-expiry'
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
    'technician-workload',
    'task-summary',
    'warranty-expiry'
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
    'technician-workload',
    'task-summary',
    'warranty-expiry'
  ));
