import { formatCalendarDate, formatDisplayDateTime } from './displayDate.js'
import { plainTextFromRich } from './richText.js'

export const UNIFIED_REPORT_KEY = 'logs'
export const WORK_REQUEST_REPORT_KEY = 'work-requests'
export const PM_PLAN_REPORT_KEY = 'pm-plans'
export const METER_READING_REPORT_KEY = 'meter-readings'
export const TASK_REPORT_KEY = 'tasks'
export const WARRANTY_REPORT_KEY = 'warranties'
export const EQUIPMENT_REPORT_KEY = 'equipment'

export const REPORT_TYPE_OPTIONS = [
  { value: UNIFIED_REPORT_KEY, label: 'Work Orders', kind: 'unified', icon: 'document' },
  { value: WORK_REQUEST_REPORT_KEY, label: 'Work Requests', kind: 'work_request', icon: 'clipboard' },
  { value: PM_PLAN_REPORT_KEY, label: 'Scheduled Work Order Reports', kind: 'scheduled', icon: 'alarmCheck' },
  { value: TASK_REPORT_KEY, label: 'Tasks & Follow-ups', kind: 'task', icon: 'alarmCheck' },
  { value: WARRANTY_REPORT_KEY, label: 'Warranties', kind: 'warranty', icon: 'shieldLock' },
  { value: EQUIPMENT_REPORT_KEY, label: 'Assets', kind: 'equipment', icon: 'washer' },
  { value: 'plant-wise', label: 'Plant Wise', kind: 'plant', icon: 'chart' },
  { value: 'overdue', label: 'Overdue Work Orders', kind: 'overdue', icon: 'chart' },
]

export const LEGACY_REPORT_KEYS = new Set([
  'daily-logs',
  'open-logs',
  'completed-logs',
])

export const REPORT_TITLES = {
  logs: 'Work Orders',
  'work-requests': 'Work Requests',
  'wr-summary': 'Work Request Summary',
  'wr-approval-conversion': 'Work Request Approval & Conversion Analysis',
  'wo-summary': 'Work Order Summary',
  'wo-backlog-aging': 'Work Order Backlog & Aging',
  'wo-completion': 'Work Order Completion Analysis',
  'wo-breakdown': 'Breakdown & Downtime Report',
  'pm-schedule-due': 'PM Schedule & Due Report',
  'pm-compliance': 'PM Compliance Report',
  'pm-vs-breakdown': 'PM vs Breakdown Analysis',
  'asset-register': 'Asset Register',
  'asset-maintenance-history': 'Asset Maintenance History',
  'asset-maintenance-cost': 'Asset Maintenance Cost',
  'technician-workload': 'Technician Workload & Assignment',
  'task-summary': 'Task Summary & Status',
  'warranty-expiry': 'Warranty Expiry & Coverage Report',
  'vendor-activity': 'Vendor Activity Report',
  'support-ticket-summary': 'Support Ticket Summary & SLA Report',
  'pm-plans': 'Scheduled Work Order Reports',
  'meter-readings': 'Meter Reading',
  tasks: 'Tasks & Follow-ups',
  warranties: 'Warranties',
  equipment: 'Assets',
  'daily-logs': 'Daily Logs',
  'open-logs': 'Open Logs',
  'completed-logs': 'Completed Logs',
  'plant-wise': 'Plant Wise Report',
  overdue: 'Overdue Workorders',
}

export const LOGS_COLUMNS = [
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

export const SCHEDULED_WO_COLUMNS = LOGS_COLUMNS.map((col) => (
  col.id === 'wo_number' ? { ...col, label: 'SCWO #' } : col
))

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
  { id: 'plant', label: 'Plant / Facility', defaultVisible: false },
  // Optional summary column — prefer dynamic Equipment Location / Equipment name catalog fields.
  { id: 'equipment', label: 'Asset', defaultVisible: false },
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

export function kindForReportKey(reportKey) {
  if (reportKey === 'wr-summary') return 'wr_summary'
  if (reportKey === 'wr-approval-conversion') return 'wr_approval'
  if (reportKey === 'wo-summary') return 'wo_summary'
  if (reportKey === 'wo-backlog-aging') return 'wo_backlog'
  if (reportKey === 'wo-completion') return 'wo_completion'
  if (reportKey === 'wo-breakdown') return 'wo_breakdown'
  if (reportKey === 'pm-schedule-due') return 'pm_schedule'
  if (reportKey === 'pm-compliance') return 'pm_compliance'
  if (reportKey === 'pm-vs-breakdown') return 'pm_vs_breakdown'
  if (reportKey === 'asset-register') return 'asset_register'
  if (reportKey === 'asset-maintenance-history') return 'asset_history'
  if (reportKey === 'asset-maintenance-cost') return 'asset_cost'
  if (reportKey === 'technician-workload') return 'technician_workload'
  if (reportKey === 'task-summary') return 'task_summary'
  if (reportKey === 'warranty-expiry') return 'warranty_expiry'
  if (reportKey === 'vendor-activity') return 'vendor_activity'
  if (reportKey === 'support-ticket-summary') return 'support_ticket_summary'
  return REPORT_TYPE_OPTIONS.find((opt) => opt.value === reportKey)?.kind
    || (reportKey === 'plant-wise' ? 'plant' : reportKey === 'overdue' ? 'overdue' : 'logs')
}

/** Report kinds that attach equipment and should merge Asset Master catalog parents. */
export function reportUsesCatalogFields(reportKey) {
  const kind = kindForReportKey(reportKey)
  return [
    'unified',
    'work_request',
    'scheduled',
    'equipment',
    'meter_reading',
    'overdue',
    'logs',
  ].includes(kind)
}

export function isKnownReportType(reportKey) {
  return REPORT_TYPE_OPTIONS.some((opt) => opt.value === reportKey)
}

export function columnsForReportKey(reportKey) {
  if (reportKey === UNIFIED_REPORT_KEY) return LOGS_COLUMNS
  if (reportKey === WORK_REQUEST_REPORT_KEY) return WORK_REQUEST_COLUMNS
  if (reportKey === 'wr-summary') return WR_SUMMARY_COLUMNS
  if (reportKey === 'wr-approval-conversion') return WR_APPROVAL_COLUMNS
  if (reportKey === 'wo-summary') return WO_SUMMARY_COLUMNS
  if (reportKey === 'wo-backlog-aging') return WO_BACKLOG_COLUMNS
  if (reportKey === 'wo-completion') return WO_COMPLETION_COLUMNS
  if (reportKey === 'wo-breakdown') return WO_BREAKDOWN_COLUMNS
  if (reportKey === 'pm-schedule-due') return PM_SCHEDULE_DUE_COLUMNS
  if (reportKey === 'pm-compliance') return PM_COMPLIANCE_COLUMNS
  if (reportKey === 'pm-vs-breakdown') return PM_VS_BREAKDOWN_COLUMNS
  if (reportKey === 'asset-register') return ASSET_REGISTER_COLUMNS
  if (reportKey === 'asset-maintenance-history') return ASSET_HISTORY_COLUMNS
  if (reportKey === 'asset-maintenance-cost') return ASSET_COST_COLUMNS
  if (reportKey === 'technician-workload') return TECHNICIAN_WORKLOAD_COLUMNS
  if (reportKey === 'task-summary') return TASK_SUMMARY_COLUMNS
  if (reportKey === 'warranty-expiry') return WARRANTY_EXPIRY_COLUMNS
  if (reportKey === 'vendor-activity') return VENDOR_ACTIVITY_COLUMNS
  if (reportKey === 'support-ticket-summary') return SUPPORT_TICKET_SUMMARY_COLUMNS
  if (reportKey === PM_PLAN_REPORT_KEY) return SCHEDULED_WO_COLUMNS
  if (reportKey === METER_READING_REPORT_KEY) return METER_READING_COLUMNS
  if (reportKey === TASK_REPORT_KEY) return TASK_COLUMNS
  if (reportKey === WARRANTY_REPORT_KEY) return WARRANTY_COLUMNS
  if (reportKey === EQUIPMENT_REPORT_KEY) return EQUIPMENT_COLUMNS
  if (reportKey === 'plant-wise') return PLANT_COLUMNS
  if (reportKey === 'overdue') return OVERDUE_COLUMNS
  return LOG_COLUMNS
}

export function defaultReportDateRange() {
  const to = new Date()
  const from = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate() - 6))
  const pad = (n) => String(n).padStart(2, '0')
  const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  return { from: iso(from), to: iso(new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()))) }
}

export const EMPTY_REPORT_FILTERS = {
  from_date: '',
  to_date: '',
  order_type: '',
  order_from: '',
  order_to: '',
  facility_id: '',
  equipment_id: '',
  catalog_filters: {},
  priority: '',
  status: '',
  job_nature: '',
  created_by: '',
  reported_by: '',
  assigned_to: '',
}

export function defaultReportFilters(dateRange = defaultReportDateRange()) {
  return {
    ...EMPTY_REPORT_FILTERS,
    from_date: dateRange.from,
    to_date: dateRange.to,
  }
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

export function formatReportCell(columnId, value) {
  if (value == null || value === '') return '—'
  if (columnId === 'progress_percent') {
    const n = Number(value)
    return Number.isFinite(n) ? `${n}%` : '—'
  }
  if (REPORT_DATE_COLUMNS.has(columnId)) {
    return formatCalendarDate(value) || String(value)
  }
  if (REPORT_DATETIME_COLUMNS.has(columnId)) {
    return formatDisplayDateTime(value) || String(value)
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
    return String(value)
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
  }
  if (columnId === 'permit_required' || columnId === 'is_breakdown') {
    if (value === true || value === 'yes' || value === 'true') return 'Yes'
    if (value === false || value === 'no' || value === 'false') return 'No'
    return plainTextFromRich(value) || '—'
  }
  return plainTextFromRich(value) || '—'
}

export function formatKpiDelta(kpi) {
  if (kpi?.delta == null || kpi?.previous == null) return ''
  if (Number(kpi.delta) === 0) return 'No change vs prior period'
  const sign = Number(kpi.delta) > 0 ? '+' : ''
  return `${sign}${kpi.delta} (${sign}${kpi.delta_pct}%) vs prior period`
}
