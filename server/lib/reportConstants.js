import { formatCalendarDate, formatDisplayDateTime } from './displayDate.js'
import { plainTextFromRich } from './richText.js'

export const UNIFIED_REPORT_KEY = 'logs'
export const WORK_REQUEST_REPORT_KEY = 'work-requests'
export const WR_SUMMARY_REPORT_KEY = 'wr-summary'
export const WR_APPROVAL_CONVERSION_REPORT_KEY = 'wr-approval-conversion'
export const WO_SUMMARY_REPORT_KEY = 'wo-summary'
export const WO_BACKLOG_AGING_REPORT_KEY = 'wo-backlog-aging'
export const WO_COMPLETION_REPORT_KEY = 'wo-completion'
export const WO_BREAKDOWN_REPORT_KEY = 'wo-breakdown'
export const PM_SCHEDULE_DUE_REPORT_KEY = 'pm-schedule-due'
export const PM_COMPLIANCE_REPORT_KEY = 'pm-compliance'
export const PM_VS_BREAKDOWN_REPORT_KEY = 'pm-vs-breakdown'
export const ASSET_REGISTER_REPORT_KEY = 'asset-register'
export const ASSET_MAINTENANCE_HISTORY_REPORT_KEY = 'asset-maintenance-history'
export const ASSET_MAINTENANCE_COST_REPORT_KEY = 'asset-maintenance-cost'
export const TECHNICIAN_WORKLOAD_REPORT_KEY = 'technician-workload'
export const TASK_SUMMARY_REPORT_KEY = 'task-summary'
export const WARRANTY_EXPIRY_REPORT_KEY = 'warranty-expiry'
export const VENDOR_ACTIVITY_REPORT_KEY = 'vendor-activity'
export const SUPPORT_TICKET_SUMMARY_REPORT_KEY = 'support-ticket-summary'
export const PM_PLAN_REPORT_KEY = 'pm-plans'
export const METER_READING_REPORT_KEY = 'meter-readings'
export const TASK_REPORT_KEY = 'tasks'
export const WARRANTY_REPORT_KEY = 'warranties'
export const EQUIPMENT_REPORT_KEY = 'equipment'

export const PREBUILT_REPORT_KEYS = [
  WR_SUMMARY_REPORT_KEY,
  WR_APPROVAL_CONVERSION_REPORT_KEY,
  WO_SUMMARY_REPORT_KEY,
  WO_BACKLOG_AGING_REPORT_KEY,
  WO_COMPLETION_REPORT_KEY,
  WO_BREAKDOWN_REPORT_KEY,
  PM_SCHEDULE_DUE_REPORT_KEY,
  PM_COMPLIANCE_REPORT_KEY,
  PM_VS_BREAKDOWN_REPORT_KEY,
  ASSET_REGISTER_REPORT_KEY,
  ASSET_MAINTENANCE_HISTORY_REPORT_KEY,
  ASSET_MAINTENANCE_COST_REPORT_KEY,
  TECHNICIAN_WORKLOAD_REPORT_KEY,
  TASK_SUMMARY_REPORT_KEY,
  WARRANTY_EXPIRY_REPORT_KEY,
  VENDOR_ACTIVITY_REPORT_KEY,
  SUPPORT_TICKET_SUMMARY_REPORT_KEY,
]

export const INTERACTIVE_REPORT_KEYS = [
  UNIFIED_REPORT_KEY,
  WORK_REQUEST_REPORT_KEY,
  PM_PLAN_REPORT_KEY,
  TASK_REPORT_KEY,
  WARRANTY_REPORT_KEY,
  EQUIPMENT_REPORT_KEY,
  'plant-wise',
  'overdue',
]

export const ORDER_TYPE_OPTIONS = [
  { value: 'external', label: 'External' },
  { value: 'internal', label: 'Internal' },
  { value: 'scheduled', label: 'Scheduled' },
]

export const REPORT_PRIORITY_OPTIONS = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
]

export const REPORT_CATALOG = {
  logs: {
    key: UNIFIED_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Work Orders',
    kind: 'unified',
    dayStatus: null,
    about: 'Work orders in the selected period, filtered by order, asset, job, and user fields.',
    rowMeaning: 'Each row is one work order.',
  },
  'work-requests': {
    key: WORK_REQUEST_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Work Requests',
    kind: 'work_request',
    dayStatus: null,
    about: 'Work requests in the selected period, filtered by order, asset, job, and requester.',
    rowMeaning: 'Each row is one work request.',
  },
  'wr-summary': {
    key: WR_SUMMARY_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Work Request Summary',
    kind: 'wr_summary',
    dayStatus: null,
    about: 'Overview of work requests received in the selected period, with approval and conversion KPIs.',
    rowMeaning: 'Each row is one work request.',
  },
  'wr-approval-conversion': {
    key: WR_APPROVAL_CONVERSION_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Work Request Approval & Conversion Analysis',
    kind: 'wr_approval',
    dayStatus: null,
    about: 'Approval workflow and work-order conversion analysis for work requests in the selected period.',
    rowMeaning: 'Each row is one work request.',
  },
  'wo-summary': {
    key: WO_SUMMARY_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Work Order Summary',
    kind: 'wo_summary',
    dayStatus: null,
    about: 'Consolidated overview of work orders created in the selected period.',
    rowMeaning: 'Each row is one work order.',
  },
  'wo-backlog-aging': {
    key: WO_BACKLOG_AGING_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Work Order Backlog & Aging',
    kind: 'wo_backlog',
    dayStatus: null,
    about: 'Open and overdue work orders with aging buckets for backlog control.',
    rowMeaning: 'Each row is one open work order.',
  },
  'wo-completion': {
    key: WO_COMPLETION_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Work Order Completion Analysis',
    kind: 'wo_completion',
    dayStatus: null,
    about: 'On-time and late completion analysis for work orders in the selected period.',
    rowMeaning: 'Each row is one work order.',
  },
  'wo-breakdown': {
    key: WO_BREAKDOWN_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Breakdown & Downtime Report',
    kind: 'wo_breakdown',
    dayStatus: null,
    about: 'Operational breakdown incidents and recorded downtime hours (not Reliability MTBF/MTTR).',
    rowMeaning: 'Each row is one breakdown work order.',
  },
  'pm-schedule-due': {
    key: PM_SCHEDULE_DUE_REPORT_KEY,
    moduleKey: 'reports',
    title: 'PM Schedule & Due Report',
    kind: 'pm_schedule',
    dayStatus: null,
    about: 'Upcoming, due and overdue preventive maintenance plans for the selected period.',
    rowMeaning: 'Each row is one PM plan.',
  },
  'pm-compliance': {
    key: PM_COMPLIANCE_REPORT_KEY,
    moduleKey: 'reports',
    title: 'PM Compliance Report',
    kind: 'pm_compliance',
    dayStatus: null,
    about: 'On-time vs late completion of scheduled PM occurrences (verifiable generated SCWO data).',
    rowMeaning: 'Each row is one PM occurrence / scheduled work order.',
  },
  'pm-vs-breakdown': {
    key: PM_VS_BREAKDOWN_REPORT_KEY,
    moduleKey: 'reports',
    title: 'PM vs Breakdown Analysis',
    kind: 'pm_vs_breakdown',
    dayStatus: null,
    about: 'Comparison of preventive maintenance SCWO activity versus explicit breakdown work orders.',
    rowMeaning: 'Each row is one PM or breakdown work order.',
  },
  'asset-register': {
    key: ASSET_REGISTER_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Asset Register',
    kind: 'asset_register',
    dayStatus: null,
    about: 'Complete register of assets with hierarchy and organization-defined dynamic attributes.',
    rowMeaning: 'Each row is one asset.',
  },
  'asset-maintenance-history': {
    key: ASSET_MAINTENANCE_HISTORY_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Asset Maintenance History',
    kind: 'asset_history',
    dayStatus: null,
    about: 'Maintenance work order history for selected assets (not Reliability MTBF/MTTR).',
    rowMeaning: 'Each row is one work order linked to an asset.',
  },
  'asset-maintenance-cost': {
    key: ASSET_MAINTENANCE_COST_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Asset Maintenance Cost',
    kind: 'asset_cost',
    dayStatus: null,
    about: 'Recorded operational vendor expenses by asset (not full lifecycle or labor cost).',
    rowMeaning: 'Each row is one work order with a recorded expense.',
  },
  'technician-workload': {
    key: TECHNICIAN_WORKLOAD_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Technician Workload & Assignment',
    kind: 'technician_workload',
    dayStatus: null,
    about: 'Work order assignments and workload distribution by technician for the selected period.',
    rowMeaning: 'Each row is one technician with assignment counts for the period.',
  },
  'task-summary': {
    key: TASK_SUMMARY_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Task Summary & Status',
    kind: 'task_summary',
    dayStatus: null,
    about: 'Overview of tasks created in the selected period with status, priority, ownership and overdue position.',
    rowMeaning: 'Each row is one task (recurrence templates excluded).',
  },
  'warranty-expiry': {
    key: WARRANTY_EXPIRY_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Warranty Expiry & Coverage Report',
    kind: 'warranty_expiry',
    dayStatus: null,
    about: 'Warranty coverage and upcoming expirations based on coverage end dates.',
    rowMeaning: 'Each row is one warranty record (item details rolled up).',
  },
  'vendor-activity': {
    key: VENDOR_ACTIVITY_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Vendor Activity Report',
    kind: 'vendor_activity',
    dayStatus: null,
    about: 'Vendor involvement in maintenance work orders and recorded vendor expenses for the selected period.',
    rowMeaning: 'Each row is one vendor with rolled-up work order activity.',
  },
  'support-ticket-summary': {
    key: SUPPORT_TICKET_SUMMARY_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Support Ticket Summary & SLA Report',
    kind: 'support_ticket_summary',
    dayStatus: null,
    about: 'Support ticket overview with response and resolution SLA performance for the selected period.',
    rowMeaning: 'Each row is one support ticket.',
  },
  'pm-plans': {
    key: PM_PLAN_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Scheduled Work Order Reports',
    kind: 'scheduled',
    dayStatus: null,
    about: 'Scheduled (PM) work orders in the selected period, filtered by asset, priority, status, and assignee.',
    rowMeaning: 'Each row is one scheduled work order.',
  },
  'meter-readings': {
    key: METER_READING_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Meter Reading',
    kind: 'meter_reading',
    dayStatus: null,
    about: 'Meter readings logged against assets in the selected period.',
    rowMeaning: 'Each row is one meter reading.',
  },
  tasks: {
    key: TASK_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Tasks & Follow-ups',
    kind: 'task',
    dayStatus: null,
    about: 'Tasks and follow-ups created or due in the selected period.',
    rowMeaning: 'Each row is one task.',
  },
  warranties: {
    key: WARRANTY_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Warranties',
    kind: 'warranty',
    dayStatus: null,
    about: 'Warranty records with purchase and expiry dates in the selected period.',
    rowMeaning: 'Each row is one warranty.',
  },
  equipment: {
    key: EQUIPMENT_REPORT_KEY,
    moduleKey: 'reports',
    title: 'Assets',
    kind: 'equipment',
    dayStatus: null,
    about: 'Assets created or updated in the selected period.',
    rowMeaning: 'Each row is one asset.',
  },
  'daily-logs': {
    key: 'daily-logs',
    moduleKey: 'reports_daily_logs',
    title: 'Daily Logs',
    kind: 'logs',
    dayStatus: null,
    about: 'A day-by-day record of maintenance work in the selected period — what was done, where, by whom, and for how long.',
    rowMeaning: 'Each row is one daily log on a work order.',
  },
  'open-logs': {
    key: 'open-logs',
    moduleKey: 'reports_open_logs',
    title: 'Open Logs',
    kind: 'logs',
    dayStatus: 'open',
    about: 'Daily logs that are still open (the day is not closed). Use this to see work that is in progress or waiting to be closed.',
    rowMeaning: 'Each row is an open daily log on a work order.',
  },
  'completed-logs': {
    key: 'completed-logs',
    moduleKey: 'reports_completed_logs',
    title: 'Completed Logs',
    kind: 'logs',
    dayStatus: 'closed',
    about: 'Daily logs that have been closed in the selected period. Use this to review finished days of work, hours, labour, and materials.',
    rowMeaning: 'Each row is a closed daily log on a work order.',
  },
  'plant-wise': {
    key: 'plant-wise',
    moduleKey: 'reports_plant_wise',
    title: 'Plant Wise Report',
    kind: 'plant',
    dayStatus: null,
    about: 'A plant-level snapshot of open, in-progress, completed, and overdue work, plus logs, labour, materials, and overdue PM.',
    rowMeaning: 'Each row is one plant, with totals for the selected period.',
  },
  overdue: {
    key: 'overdue',
    moduleKey: 'reports_overdue',
    title: 'Overdue Workorders',
    kind: 'overdue',
    dayStatus: null,
    about: 'Work orders that are past their due date. Sorted by aging so the oldest overdue jobs are easiest to spot.',
    rowMeaning: 'Each row is one overdue work order.',
  },
}

export const REPORT_KEYS = Object.keys(REPORT_CATALOG)

export const WO_TERMINAL_STATUSES = ['completed', 'verified', 'closed']

export const WO_OPEN_STATUSES = [
  'assigned',
  'accepted',
  'started',
  'in_progress',
  'waiting_material',
  'waiting_shutdown',
  'on_hold',
  'returned_rework',
]

export const WO_IN_PROGRESS_STATUSES = [
  'started',
  'in_progress',
  'waiting_material',
  'waiting_shutdown',
  'on_hold',
]

export const LOG_COLUMNS = [
  { id: 'log_date', label: 'Date' },
  { id: 'day_status', label: 'Day status' },
  { id: 'wo_number', label: 'WO #' },
  { id: 'short_description', label: 'Short description' },
  { id: 'plant', label: 'Plant' },
  { id: 'equipment', label: 'Asset' },
  { id: 'assignees', label: 'Assignees' },
  { id: 'started_at', label: 'Started' },
  { id: 'updated_at', label: 'Updated' },
  { id: 'ended_at', label: 'Ended' },
  { id: 'hours', label: 'Hours' },
  { id: 'labour', label: 'Labour' },
  { id: 'materials', label: 'Materials' },
  { id: 'work_done', label: 'Work done' },
  { id: 'job_description', label: 'Detailed job description' },
  { id: 'root_cause', label: 'Root cause analysis' },
  { id: 'action_taken', label: 'Action taken' },
  { id: 'special_tools_used', label: 'Special tools used' },
  { id: 'safety_precautions', label: 'Safety precautions' },
  { id: 'dos_and_donts', label: "Do's and Don'ts" },
  { id: 'lessons_learned', label: 'Lessons learned' },
  { id: 'execution_remarks', label: 'Execution remarks' },
  { id: 'remarks', label: 'Remarks' },
  { id: 'wo_status', label: 'WO status' },
  { id: 'priority', label: 'Priority' },
]

export const PLANT_COLUMNS = [
  { id: 'plant', label: 'Plant' },
  { id: 'open_wos', label: 'Open WOs' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'completed', label: 'Completed' },
  { id: 'overdue_wos', label: 'Overdue WOs' },
  { id: 'breakdown_hours', label: 'Breakdown hours' },
  { id: 'open_logs', label: 'Open logs' },
  { id: 'closed_logs', label: 'Closed logs' },
  { id: 'labour', label: 'Labour' },
  { id: 'material_lines', label: 'Material lines' },
  { id: 'pm_overdue', label: 'PM overdue' },
]

export const UNIFIED_COLUMNS = [
  { id: 'wo_number', label: 'WO #' },
  { id: 'request_number', label: 'Request #' },
  { id: 'log_date', label: 'Date' },
  { id: 'source', label: 'Source' },
  { id: 'order_type', label: 'Order Type' },
  { id: 'order_from', label: 'Order From' },
  { id: 'order_to', label: 'Order To' },
  { id: 'plant', label: 'Plant / Facility' },
  { id: 'equipment', label: 'Asset' },
  { id: 'job_nature', label: 'Job Nature' },
  { id: 'priority', label: 'Job Priority' },
  { id: 'status', label: 'Job Status' },
  { id: 'progress_percent', label: 'Progress %' },
  { id: 'work_center', label: 'Work Center' },
  { id: 'department', label: 'Department' },
  { id: 'created_by', label: 'Created By' },
  { id: 'reported_by', label: 'Reported By' },
  { id: 'assignees', label: 'Assigned To' },
  { id: 'short_description', label: 'Short description' },
  { id: 'problem_description', label: 'Problem description' },
  { id: 'remarks', label: 'Remarks' },
  { id: 'planned_start_at', label: 'Planned start' },
  { id: 'planned_end_at', label: 'Planned end' },
  { id: 'due_at', label: 'Due date' },
  { id: 'work_start_at', label: 'Work start' },
  { id: 'work_end_at', label: 'Work end' },
  { id: 'labour_count', label: 'Labour count' },
  { id: 'vendor_expense', label: 'Vendor expense' },
  { id: 'breakdown_start_at', label: 'Breakdown start' },
  { id: 'breakdown_end_at', label: 'Breakdown end' },
  { id: 'breakdown_duration_hours', label: 'Breakdown hours' },
  { id: 'permit_required', label: 'Permit required' },
  { id: 'permit_type', label: 'Permit type' },
  { id: 'permit_number', label: 'Permit number' },
  { id: 'permit_issue_at', label: 'Permit date' },
  { id: 'permit_expiry_at', label: 'Permit expiry' },
  { id: 'work_done', label: 'Work done' },
  { id: 'job_description', label: 'Detailed job description' },
  { id: 'root_cause', label: 'Root cause analysis' },
  { id: 'action_taken', label: 'Action taken' },
  { id: 'material_consumed', label: 'Material consumed' },
  { id: 'special_tools_used', label: 'Special tools used' },
  { id: 'safety_precautions', label: 'Safety precautions' },
  { id: 'dos_and_donts', label: "Do's and don'ts" },
  { id: 'lessons_learned', label: 'Lessons learned' },
  { id: 'execution_remarks', label: 'Execution remarks' },
]

export const SCHEDULED_WO_COLUMNS = UNIFIED_COLUMNS.map((col) => (
  col.id === 'wo_number' ? { ...col, label: 'SCWO #' } : col
))

export const OVERDUE_COLUMNS = [
  { id: 'wo_number', label: 'WO #' },
  { id: 'short_description', label: 'Short description' },
  { id: 'plant', label: 'Plant' },
  { id: 'department', label: 'Department' },
  { id: 'priority', label: 'Priority' },
  { id: 'status', label: 'Status' },
  { id: 'progress_percent', label: 'Progress %' },
  { id: 'source', label: 'Source' },
  { id: 'due_at', label: 'Due date' },
  { id: 'aging_days', label: 'Aging days' },
  { id: 'assignees', label: 'Assignees' },
  { id: 'equipment', label: 'Asset' },
  { id: 'pm_plan_number', label: 'PM plan #' },
]

export const WORK_REQUEST_COLUMNS = [
  { id: 'request_number', label: 'Request #' },
  { id: 'request_date', label: 'Request date' },
  { id: 'request_type', label: 'Request type' },
  { id: 'status', label: 'Status' },
  { id: 'priority', label: 'Priority' },
  { id: 'job_nature', label: 'Job Nature' },
  { id: 'order_from', label: 'Order From' },
  { id: 'order_to', label: 'Order To' },
  { id: 'plant', label: 'Plant / Facility' },
  // Optional — dynamic Equipment Location / Equipment name come from catalog field:* columns.
  { id: 'equipment', label: 'Asset' },
  { id: 'reported_by', label: 'Reported By' },
  { id: 'short_description', label: 'Short description' },
  { id: 'problem_description', label: 'Problem description' },
  { id: 'remarks', label: 'Remarks' },
  { id: 'execution_status', label: 'Execution status' },
  { id: 'is_breakdown', label: 'Breakdown' },
]

export const WR_SUMMARY_COLUMNS = [
  { id: 'request_number', label: 'Request Number' },
  { id: 'request_date', label: 'Request Date' },
  { id: 'request_type', label: 'Request Type' },
  { id: 'requester', label: 'Requester' },
  { id: 'order_from', label: 'From Department' },
  { id: 'order_to', label: 'To Department' },
  { id: 'plant', label: 'Location' },
  { id: 'equipment', label: 'Equipment / Asset' },
  { id: 'priority', label: 'Priority' },
  { id: 'status', label: 'Request Status' },
  { id: 'execution_status', label: 'Execution Status' },
  { id: 'is_breakdown', label: 'Breakdown Indicator' },
  { id: 'linked_wo_number', label: 'Linked Work Order Number' },
  { id: 'approved_by', label: 'Approved By' },
  { id: 'approved_at', label: 'Approval Date' },
]

export const WR_APPROVAL_COLUMNS = [
  { id: 'request_number', label: 'Request Number' },
  { id: 'request_date', label: 'Request Date' },
  { id: 'requester', label: 'Requester' },
  { id: 'department', label: 'Department' },
  { id: 'plant', label: 'Location' },
  { id: 'priority', label: 'Priority' },
  { id: 'status', label: 'Current Status' },
  { id: 'submitted_at', label: 'Submitted Date' },
  { id: 'approved_at', label: 'Approval Date' },
  { id: 'decision_by', label: 'Approved / Rejected By' },
  { id: 'approval_remarks', label: 'Approval Remarks' },
  { id: 'rejection_reason', label: 'Rejection Reason' },
  { id: 'linked_wo_number', label: 'Linked Work Order Number' },
  { id: 'conversion_status', label: 'Conversion Status' },
]

export const WO_SUMMARY_COLUMNS = [
  { id: 'wo_number', label: 'Work Order Number' },
  { id: 'created_at', label: 'Work Order Date' },
  { id: 'source', label: 'Work Order Source' },
  { id: 'equipment', label: 'Asset / Equipment' },
  { id: 'short_description', label: 'Short Description' },
  { id: 'department', label: 'Department' },
  { id: 'plant', label: 'Location' },
  { id: 'assignees', label: 'Assigned Technician(s)' },
  { id: 'priority', label: 'Priority' },
  { id: 'status', label: 'Status' },
  { id: 'planned_start_at', label: 'Planned Start Date' },
  { id: 'planned_end_at', label: 'Planned End Date' },
  { id: 'work_start_at', label: 'Actual Start Date' },
  { id: 'work_end_at', label: 'Actual End Date' },
  { id: 'completion_date', label: 'Completion Date' },
  { id: 'is_breakdown', label: 'Breakdown Indicator' },
]

export const WO_BACKLOG_COLUMNS = [
  { id: 'wo_number', label: 'Work Order Number' },
  { id: 'created_at', label: 'Created Date' },
  { id: 'equipment', label: 'Asset' },
  { id: 'short_description', label: 'Short Description' },
  { id: 'department', label: 'Department' },
  { id: 'plant', label: 'Location' },
  { id: 'assignees', label: 'Assigned Technician(s)' },
  { id: 'priority', label: 'Priority' },
  { id: 'status', label: 'Current Status' },
  { id: 'due_at', label: 'Due Date' },
  { id: 'days_outstanding', label: 'Days Outstanding' },
  { id: 'aging_bucket', label: 'Aging Bucket' },
  { id: 'source', label: 'Work Order Source' },
]

export const WO_COMPLETION_COLUMNS = [
  { id: 'wo_number', label: 'Work Order Number' },
  { id: 'equipment', label: 'Asset' },
  { id: 'department', label: 'Department' },
  { id: 'plant', label: 'Location' },
  { id: 'priority', label: 'Priority' },
  { id: 'assignees', label: 'Assigned Technician(s)' },
  { id: 'created_at', label: 'Created Date' },
  { id: 'planned_start_at', label: 'Planned Start' },
  { id: 'planned_end_at', label: 'Planned End' },
  { id: 'work_start_at', label: 'Actual Start' },
  { id: 'work_end_at', label: 'Actual End' },
  { id: 'due_at', label: 'Due Date' },
  { id: 'completion_date', label: 'Completion Date' },
  { id: 'planned_duration_hours', label: 'Planned Duration' },
  { id: 'actual_duration', label: 'Recorded Actual Duration' },
  { id: 'completion_classification', label: 'Completion Classification' },
]

export const WO_BREAKDOWN_COLUMNS = [
  { id: 'wo_number', label: 'Work Order Number' },
  { id: 'breakdown_date', label: 'Breakdown Date' },
  { id: 'equipment', label: 'Equipment / Asset' },
  { id: 'asset_code', label: 'Asset Code' },
  { id: 'department', label: 'Department' },
  { id: 'plant', label: 'Location' },
  { id: 'short_description', label: 'Short Description' },
  { id: 'priority', label: 'Priority' },
  { id: 'breakdown_start_at', label: 'Breakdown Start' },
  { id: 'breakdown_end_at', label: 'Breakdown End' },
  { id: 'breakdown_hours', label: 'Breakdown Hours' },
  { id: 'root_cause', label: 'Root Cause' },
  { id: 'action_taken', label: 'Action Taken' },
  { id: 'status', label: 'Current Status' },
  { id: 'assignees', label: 'Assigned Technician(s)' },
]

export const PM_SCHEDULE_DUE_COLUMNS = [
  { id: 'plan_number', label: 'PM Plan Number' },
  { id: 'name', label: 'PM Plan Name' },
  { id: 'activity_type', label: 'Activity Type' },
  { id: 'equipment', label: 'Equipment / Asset' },
  { id: 'asset_code', label: 'Asset Code' },
  { id: 'department', label: 'Department' },
  { id: 'plant', label: 'Location' },
  { id: 'area', label: 'Area' },
  { id: 'work_center', label: 'Work Center' },
  { id: 'schedule_type', label: 'Schedule Type' },
  { id: 'frequency', label: 'Frequency / Interval' },
  { id: 'next_due_at', label: 'Next Due Date' },
  { id: 'next_due_meter', label: 'Next Due Meter Reading' },
  { id: 'last_reading', label: 'Last Reading' },
  { id: 'last_generated_wo', label: 'Last Generated Work Order' },
  { id: 'assignees', label: 'Assigned Technicians' },
  { id: 'priority', label: 'Priority' },
  { id: 'status', label: 'PM Plan Status' },
]

export const PM_COMPLIANCE_COLUMNS = [
  { id: 'plan_number', label: 'PM Plan Number' },
  { id: 'name', label: 'PM Plan Name' },
  { id: 'activity_type', label: 'Activity Type' },
  { id: 'equipment', label: 'Equipment' },
  { id: 'department', label: 'Department' },
  { id: 'plant', label: 'Location' },
  { id: 'scheduled_due', label: 'Scheduled Due Date' },
  { id: 'wo_number', label: 'Generated Work Order Number' },
  { id: 'wo_status', label: 'Work Order Status' },
  { id: 'completion_date', label: 'Work Order Completion Date' },
  { id: 'compliance_status', label: 'Compliance Status' },
  { id: 'assignees', label: 'Assigned Technician(s)' },
]

export const PM_VS_BREAKDOWN_COLUMNS = [
  { id: 'wo_number', label: 'Work Order Number' },
  { id: 'created_at', label: 'Work Order Date' },
  { id: 'source', label: 'Work Order Source' },
  { id: 'plan_number', label: 'PM Plan Number' },
  { id: 'activity_type', label: 'PM Activity Type' },
  { id: 'equipment', label: 'Equipment' },
  { id: 'department', label: 'Department' },
  { id: 'plant', label: 'Location' },
  { id: 'priority', label: 'Priority' },
  { id: 'status', label: 'Status' },
  { id: 'is_breakdown', label: 'Breakdown Indicator' },
  { id: 'breakdown_hours', label: 'Breakdown Hours' },
  { id: 'completion_date', label: 'Completion Date' },
]

export const ASSET_REGISTER_COLUMNS = [
  { id: 'name', label: 'Asset Name' },
  { id: 'code', label: 'Asset Code' },
  { id: 'qr_code', label: 'QR Code / Asset Identifier' },
  { id: 'plant', label: 'Location / Plant' },
  { id: 'department', label: 'Department' },
  { id: 'area', label: 'Area' },
  { id: 'is_active', label: 'Active Status' },
  { id: 'reading_required', label: 'Meter Reading Required' },
  { id: 'last_meter_reading', label: 'Last Meter Reading' },
  { id: 'last_meter_reading_at', label: 'Last Reading Date' },
  { id: 'created_at', label: 'Created Date' },
]

export const ASSET_HISTORY_COLUMNS = [
  { id: 'wo_number', label: 'Work Order Number' },
  { id: 'created_at', label: 'Work Order Date' },
  { id: 'asset_name', label: 'Asset Name' },
  { id: 'asset_code', label: 'Asset Code' },
  { id: 'source', label: 'Work Order Source' },
  { id: 'plan_number', label: 'PM Plan Number' },
  { id: 'short_description', label: 'Short Description' },
  { id: 'department', label: 'Department' },
  { id: 'priority', label: 'Priority' },
  { id: 'status', label: 'Status' },
  { id: 'assignees', label: 'Assigned Technician(s)' },
  { id: 'work_start_at', label: 'Work Start Date' },
  { id: 'work_end_at', label: 'Work End Date' },
  { id: 'completion_date', label: 'Completion Date' },
  { id: 'is_breakdown', label: 'Breakdown Indicator' },
  { id: 'breakdown_hours', label: 'Breakdown Hours' },
  { id: 'root_cause', label: 'Root Cause' },
  { id: 'action_taken', label: 'Action Taken' },
]

export const ASSET_COST_COLUMNS = [
  { id: 'asset_name', label: 'Asset Name' },
  { id: 'asset_code', label: 'Asset Code' },
  { id: 'department', label: 'Department' },
  { id: 'plant', label: 'Location' },
  { id: 'wo_number', label: 'Work Order Number' },
  { id: 'created_at', label: 'Work Order Date' },
  { id: 'source', label: 'Work Order Source' },
  { id: 'vendor_name', label: 'Vendor Name' },
  { id: 'recorded_expense', label: 'Recorded Expense' },
  { id: 'currency', label: 'Currency' },
  { id: 'status', label: 'Work Order Status' },
]

export const TECHNICIAN_WORKLOAD_COLUMNS = [
  { id: 'emp_id', label: 'Employee ID' },
  { id: 'technician_name', label: 'Technician Name' },
  { id: 'department', label: 'Department' },
  { id: 'location', label: 'Location' },
  { id: 'total_assigned', label: 'Total Assigned Work Orders' },
  { id: 'open_assignments', label: 'Open Assignments' },
  { id: 'in_progress_assignments', label: 'In Progress Assignments' },
  { id: 'completed_assignments', label: 'Completed Assignments' },
  { id: 'overdue_assignments', label: 'Overdue Assignments' },
  { id: 'latest_assignment_at', label: 'Most Recent Assignment Date' },
]

export const TASK_SUMMARY_COLUMNS = [
  { id: 'task_number', label: 'Task Number' },
  { id: 'title', label: 'Task Title' },
  { id: 'category', label: 'Category' },
  { id: 'priority', label: 'Priority' },
  { id: 'status', label: 'Status' },
  { id: 'assignees', label: 'Assigned To' },
  { id: 'department', label: 'Department' },
  { id: 'location', label: 'Location' },
  { id: 'task_type', label: 'Task Type' },
  { id: 'start_date', label: 'Start Date' },
  { id: 'due_date', label: 'Due Date' },
  { id: 'completed_at', label: 'Completed Date' },
  { id: 'vendor', label: 'Vendor' },
]

export const WARRANTY_EXPIRY_COLUMNS = [
  { id: 'serial_number', label: 'Warranty Reference' },
  { id: 'title', label: 'Warranty Name / Title' },
  { id: 'equipment', label: 'Equipment / Asset Name' },
  { id: 'asset_code', label: 'Asset Code' },
  { id: 'vendor', label: 'Warranty Provider / Vendor' },
  { id: 'warranty_start', label: 'Coverage Start Date' },
  { id: 'warranty_end', label: 'Coverage End Date' },
  { id: 'remaining_days', label: 'Remaining Days' },
  { id: 'status', label: 'Warranty Status' },
  { id: 'coverage_items', label: 'Warranty Item / Coverage Description' },
  { id: 'documents', label: 'Associated Documents' },
]

export const VENDOR_ACTIVITY_COLUMNS = [
  { id: 'vendor_name', label: 'Vendor Name' },
  { id: 'vendor_code', label: 'Vendor Code / Reference' },
  { id: 'contact_person', label: 'Contact Person' },
  { id: 'phone', label: 'Phone' },
  { id: 'email', label: 'Email' },
  { id: 'vendor_status', label: 'Vendor Status' },
  { id: 'total_work_orders', label: 'Total Work Orders' },
  { id: 'open_work_orders', label: 'Open Work Orders' },
  { id: 'completed_work_orders', label: 'Completed Work Orders' },
  { id: 'recorded_expenses', label: 'Recorded Expenses' },
  { id: 'currency', label: 'Currency' },
  { id: 'last_work_order_date', label: 'Last Work Order Date' },
]

export const SUPPORT_TICKET_SUMMARY_COLUMNS = [
  { id: 'ticket_number', label: 'Ticket Number' },
  { id: 'subject', label: 'Ticket Subject' },
  { id: 'category', label: 'Category' },
  { id: 'priority', label: 'Priority' },
  { id: 'status', label: 'Status' },
  { id: 'requester', label: 'Requester' },
  { id: 'assignee', label: 'Assigned Support Agent' },
  { id: 'created_at', label: 'Created Date' },
  { id: 'first_response_at', label: 'First Response Date' },
  { id: 'resolved_at', label: 'Resolution Date' },
  { id: 'closed_at', label: 'Closed Date' },
  { id: 'response_sla', label: 'Response SLA' },
  { id: 'resolution_sla', label: 'Resolution SLA' },
  { id: 'sla_status', label: 'SLA Status' },
  { id: 'resolution_time', label: 'Resolution Time' },
]

export const PM_PLAN_COLUMNS = [
  { id: 'plan_number', label: 'PM plan #' },
  { id: 'name', label: 'Plan name' },
  { id: 'status', label: 'Status' },
  { id: 'priority', label: 'Priority' },
  { id: 'schedule_type', label: 'Schedule type' },
  { id: 'activity_type', label: 'Activity type' },
  { id: 'plant', label: 'Plant / Facility' },
  { id: 'department', label: 'Department' },
  { id: 'equipment', label: 'Asset' },
  { id: 'work_center', label: 'Work Center' },
  { id: 'next_due_at', label: 'Next due' },
  { id: 'start_date', label: 'Start date' },
  { id: 'end_date', label: 'End date' },
  { id: 'assignees', label: 'Assigned To' },
  { id: 'created_by', label: 'Created By' },
  { id: 'estimated_labour_hours', label: 'Est. labour hours' },
  { id: 'contractor', label: 'Contractor' },
]

export const METER_READING_COLUMNS = [
  { id: 'reading_at', label: 'Reading time' },
  { id: 'reading', label: 'Reading' },
  { id: 'cumulative_reading', label: 'Cumm. Reading' },
  { id: 'is_reset', label: 'Reset' },
  { id: 'equipment', label: 'Asset' },
  { id: 'equipment_code', label: 'Asset code' },
  { id: 'plant', label: 'Plant / Facility' },
  { id: 'logged_by', label: 'Logged by' },
  { id: 'logged_by_department', label: 'Department' },
  { id: 'logged_by_designation', label: 'Designation' },
]

export const TASK_COLUMNS = [
  { id: 'task_number', label: 'Task #' },
  { id: 'title', label: 'Title' },
  { id: 'status', label: 'Status' },
  { id: 'priority', label: 'Priority' },
  { id: 'category', label: 'Category' },
  { id: 'task_type', label: 'Type' },
  { id: 'plant', label: 'Plant / Facility' },
  { id: 'department', label: 'Department' },
  { id: 'assignees', label: 'Assigned To' },
  { id: 'due_date', label: 'Due date' },
  { id: 'start_date', label: 'Start date' },
  { id: 'created_by', label: 'Created By' },
  { id: 'short_description', label: 'Short description' },
  { id: 'vendor', label: 'Vendor' },
]

export const WARRANTY_COLUMNS = [
  { id: 'serial_number', label: 'Serial #' },
  { id: 'make', label: 'Make' },
  { id: 'vendor', label: 'Vendor' },
  { id: 'warranty_start', label: 'Warranty start' },
  { id: 'warranty_end', label: 'Warranty end' },
  { id: 'warranty_period_months', label: 'Period (months)' },
  { id: 'po_number', label: 'PO #' },
  { id: 'invoice_number', label: 'Invoice #' },
  { id: 'contact_name', label: 'Contact' },
  { id: 'contact_phone', label: 'Phone' },
  { id: 'contact_email', label: 'Email' },
  { id: 'status', label: 'Status' },
]

export const EQUIPMENT_COLUMNS = [
  { id: 'code', label: 'Asset code' },
  { id: 'name', label: 'Asset name' },
  { id: 'plant', label: 'Plant / Facility' },
  { id: 'department', label: 'Department' },
  { id: 'reading_required', label: 'Meter required' },
  { id: 'last_meter_reading', label: 'Last reading' },
  { id: 'cumulative_reading', label: 'Cumm. Reading' },
  { id: 'last_meter_reading_at', label: 'Last reading at' },
  { id: 'is_active', label: 'Active' },
  { id: 'created_at', label: 'Created' },
]

export const DATE_WINDOWS = ['previous_day', 'last_7_days', 'last_30_days', 'month_to_date']
export const SCHEDULE_FREQUENCIES = [
  'daily',
  'twice_daily',
  'every_2_days',
  'every_3_days',
  'weekly',
  'twice_weekly',
  'biweekly',
  'monthly',
  'quarterly',
  'half_yearly',
  'yearly',
]

export const WEEKDAY_FREQUENCIES = ['weekly', 'biweekly']
export const MONTH_DAY_FREQUENCIES = ['monthly', 'quarterly', 'half_yearly', 'yearly']
export const MONTH_STEPS = {
  monthly: 1,
  quarterly: 3,
  half_yearly: 6,
  yearly: 12,
}
export const DAY_INTERVALS = {
  daily: 1,
  every_2_days: 2,
  every_3_days: 3,
}

export function getReportCatalog(key) {
  return REPORT_CATALOG[key] || null
}

export function columnsForReport(kind) {
  if (kind === 'plant') return PLANT_COLUMNS
  if (kind === 'overdue') return OVERDUE_COLUMNS
  if (kind === 'unified') return UNIFIED_COLUMNS
  if (kind === 'scheduled') return SCHEDULED_WO_COLUMNS
  if (kind === 'work_request') return WORK_REQUEST_COLUMNS
  if (kind === 'wr_summary') return WR_SUMMARY_COLUMNS
  if (kind === 'wr_approval') return WR_APPROVAL_COLUMNS
  if (kind === 'wo_summary') return WO_SUMMARY_COLUMNS
  if (kind === 'wo_backlog') return WO_BACKLOG_COLUMNS
  if (kind === 'wo_completion') return WO_COMPLETION_COLUMNS
  if (kind === 'wo_breakdown') return WO_BREAKDOWN_COLUMNS
  if (kind === 'pm_schedule') return PM_SCHEDULE_DUE_COLUMNS
  if (kind === 'pm_compliance') return PM_COMPLIANCE_COLUMNS
  if (kind === 'pm_vs_breakdown') return PM_VS_BREAKDOWN_COLUMNS
  if (kind === 'asset_register') return ASSET_REGISTER_COLUMNS
  if (kind === 'asset_history') return ASSET_HISTORY_COLUMNS
  if (kind === 'asset_cost') return ASSET_COST_COLUMNS
  if (kind === 'technician_workload') return TECHNICIAN_WORKLOAD_COLUMNS
  if (kind === 'task_summary') return TASK_SUMMARY_COLUMNS
  if (kind === 'warranty_expiry') return WARRANTY_EXPIRY_COLUMNS
  if (kind === 'vendor_activity') return VENDOR_ACTIVITY_COLUMNS
  if (kind === 'support_ticket_summary') return SUPPORT_TICKET_SUMMARY_COLUMNS
  if (kind === 'pm_plan') return PM_PLAN_COLUMNS
  if (kind === 'meter_reading') return METER_READING_COLUMNS
  if (kind === 'task') return TASK_COLUMNS
  if (kind === 'warranty') return WARRANTY_COLUMNS
  if (kind === 'equipment') return EQUIPMENT_COLUMNS
  return LOG_COLUMNS
}

export function isPrebuiltReportKey(key) {
  return PREBUILT_REPORT_KEYS.includes(key)
}

export function isInteractiveReportKey(key) {
  return INTERACTIVE_REPORT_KEYS.includes(key)
}

export function isDynamicReportColumnId(id) {
  return /^field:[0-9a-f-]{36}$/i.test(String(id || '').trim())
}

export function filterReportColumns(kind, requested) {
  const allowed = new Set(columnsForReport(kind).map((col) => col.id))
  const seen = new Set()
  const list = []
  for (const raw of Array.isArray(requested) ? requested : []) {
    const id = String(raw || '').trim()
    if (!id || seen.has(id)) continue
    // Catalog / form parent fields (Equipment Location, Equipment name, …) travel as field:<uuid>.
    if (!allowed.has(id) && !isDynamicReportColumnId(id)) continue
    seen.add(id)
    list.push(id)
  }
  return list
}

export function isMissingReportTable(error) {
  const code = error?.code
  const message = error?.message || ''
  return (
    code === '42P01'
    || code === 'PGRST205'
    || /report_custom_reports|report_schedules|report_ready_reports/i.test(message)
  )
}

export function isoDate(value) {
  if (!value) return null
  const text = String(value).slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null
}

export function addUtcDays(iso, days) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d + days))
  return date.toISOString().slice(0, 10)
}

export function defaultDateRange(now = new Date()) {
  const to = now.toISOString().slice(0, 10)
  return { date_from: addUtcDays(to, -29), date_to: to }
}

export function previousEqualRange(dateFrom, dateTo) {
  const from = isoDate(dateFrom)
  const to = isoDate(dateTo)
  if (!from || !to) return null
  const start = new Date(`${from}T00:00:00.000Z`)
  const end = new Date(`${to}T00:00:00.000Z`)
  const days = Math.round((end - start) / 86400000) + 1
  if (days < 1) return null
  const prevTo = addUtcDays(from, -1)
  const prevFrom = addUtcDays(prevTo, -(days - 1))
  return { date_from: prevFrom, date_to: prevTo }
}

export function resolveDateWindow(windowKey, now = new Date()) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const to = today.toISOString().slice(0, 10)
  switch (windowKey) {
    case 'previous_day': {
      const from = addUtcDays(to, -1)
      return { date_from: from, date_to: from }
    }
    case 'last_7_days':
      return { date_from: addUtcDays(to, -6), date_to: to }
    case 'month_to_date': {
      const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10)
      return { date_from: from, date_to: to }
    }
    case 'last_30_days':
    default:
      return { date_from: addUtcDays(to, -29), date_to: to }
  }
}

export function hoursWorked(startedAt, endedAt, now = new Date()) {
  if (!startedAt) return 0
  const start = new Date(startedAt)
  const end = endedAt ? new Date(endedAt) : now
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0
  return Math.round(((end.getTime() - start.getTime()) / 3600000) * 10) / 10
}

export function workOrderDueAt(row) {
  return row?.planned_end_at || row?.scheduled_at || row?.planned_start_at || null
}

export function isWorkOrderOverdue(row, now = new Date()) {
  if (!row) return false
  if (WO_TERMINAL_STATUSES.includes(String(row.status || ''))) return false
  const due = workOrderDueAt(row)
  if (!due) return false
  const dueDate = new Date(due)
  if (Number.isNaN(dueDate.getTime())) return false
  return dueDate < now
}

export function agingDays(dueAt, now = new Date()) {
  const due = dueAt ? new Date(dueAt) : null
  if (!due || Number.isNaN(due.getTime())) return 0
  return Math.max(0, Math.floor((now.getTime() - due.getTime()) / 86400000))
}

export function formatStatusLabel(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
}

const REPORT_DATE_COLUMNS = new Set([
  'log_date',
  'request_date',
  'start_date',
  'end_date',
  'due_date',
  'next_due_at',
  'warranty_start',
  'warranty_end',
])

const REPORT_DATETIME_COLUMNS = new Set([
  'started_at',
  'ended_at',
  'updated_at',
  'created_at',
  'due_at',
  'generated_at',
  'work_start_at',
  'work_end_at',
  'planned_start_at',
  'planned_end_at',
  'breakdown_start_at',
  'breakdown_end_at',
  'permit_issue_at',
  'permit_expiry_at',
  'reading_at',
  'last_meter_reading_at',
])

export function formatReportValue(columnId, value) {
  if (value == null || value === '') return ''
  if (columnId === 'progress_percent') {
    const n = Number(value)
    return Number.isFinite(n) ? `${n}%` : String(value)
  }
  if (columnId === 'hours' || columnId === 'breakdown_hours') {
    const n = Number(value)
    return Number.isFinite(n) ? String(n) : String(value)
  }
  if (REPORT_DATE_COLUMNS.has(columnId)) {
    return formatCalendarDate(value) || String(value)
  }
  if (REPORT_DATETIME_COLUMNS.has(columnId)) {
    return formatDisplayDateTime(value, { utc: true }) || String(value)
  }
  if ([
    'day_status',
    'wo_status',
    'status',
    'priority',
    'source',
    'order_type',
    'source_type',
    'request_type',
    'execution_status',
    'schedule_type',
  ].includes(columnId)) {
    return formatStatusLabel(value)
  }
  if (columnId === 'permit_required' || columnId === 'is_breakdown') {
    if (value === true || value === 'yes' || value === 'true') return 'Yes'
    if (value === false || value === 'no' || value === 'false') return 'No'
    return String(value)
  }
  if (columnId === 'breakdown_duration_hours' || columnId === 'vendor_expense' || columnId === 'labour_count') {
    const n = Number(value)
    return Number.isFinite(n) ? String(n) : plainTextFromRich(value)
  }
  return plainTextFromRich(value)
}

function clampHour(value) {
  const hour = Number(value)
  if (!Number.isInteger(hour)) return 0
  return Math.min(23, Math.max(0, hour))
}

function clampWeekday(value, fallback = 1) {
  const day = Number(value)
  if (!Number.isInteger(day)) return fallback
  return ((day % 7) + 7) % 7
}

function atUtc(year, monthIndex, day, hour) {
  return new Date(Date.UTC(year, monthIndex, day, hour, 0, 0, 0))
}

function nextWeekdayAt(now, weekday, hour) {
  const next = atUtc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour)
  const diff = (weekday - next.getUTCDay() + 7) % 7
  next.setUTCDate(next.getUTCDate() + diff)
  if (next <= now) next.setUTCDate(next.getUTCDate() + 7)
  return next
}

function nextMonthDayAt(now, monthDay, hour, step) {
  const wanted = Math.min(31, Math.max(1, Number(monthDay) || 1))
  const monthDate = (year, monthIndex) => {
    const last = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
    return atUtc(year, monthIndex, Math.min(wanted, last), hour)
  }
  let year = now.getUTCFullYear()
  let month = now.getUTCMonth()
  let next = monthDate(year, month)
  if (next <= now) {
    month += step
    while (month > 11) {
      month -= 12
      year += 1
    }
    next = monthDate(year, month)
  }
  return next
}

export function computeNextRunAt(schedule, from = new Date()) {
  const hour = clampHour(schedule.send_hour)
  const now = new Date(from)
  const frequency = String(schedule.frequency || 'daily')

  if (frequency === 'twice_daily') {
    const hour2 = clampHour(schedule.send_hour_2 == null ? (hour + 12) % 24 : schedule.send_hour_2)
    const first = Math.min(hour, hour2)
    const second = Math.max(hour, hour2)
    const todayFirst = atUtc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), first)
    const todaySecond = atUtc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), second)
    if (now < todayFirst) return todayFirst.toISOString()
    if (now < todaySecond) return todaySecond.toISOString()
    todayFirst.setUTCDate(todayFirst.getUTCDate() + 1)
    return todayFirst.toISOString()
  }

  if (frequency === 'weekly') {
    return nextWeekdayAt(now, clampWeekday(schedule.weekday), hour).toISOString()
  }

  if (frequency === 'biweekly') {
    let next = nextWeekdayAt(now, clampWeekday(schedule.weekday), hour)
    const last = schedule.last_sent_at ? new Date(schedule.last_sent_at) : null
    if (last && !Number.isNaN(last.getTime())) {
      const min = new Date(last)
      min.setUTCDate(min.getUTCDate() + 14)
      while (next < min) next.setUTCDate(next.getUTCDate() + 7)
    }
    return next.toISOString()
  }

  if (frequency === 'twice_weekly') {
    const dayA = clampWeekday(schedule.weekday)
    const dayB = clampWeekday(schedule.weekday_2, (dayA + 3) % 7)
    const first = nextWeekdayAt(now, dayA, hour)
    const second = nextWeekdayAt(now, dayB, hour)
    return (first <= second ? first : second).toISOString()
  }

  if (MONTH_DAY_FREQUENCIES.includes(frequency)) {
    const step = MONTH_STEPS[frequency] || 1
    return nextMonthDayAt(now, schedule.month_day, hour, step).toISOString()
  }

  const interval = DAY_INTERVALS[frequency] || 1
  const next = atUtc(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hour)
  if (next <= now) next.setUTCDate(next.getUTCDate() + interval)
  return next.toISOString()
}
