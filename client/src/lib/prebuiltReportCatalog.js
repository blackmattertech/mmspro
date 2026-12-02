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

export const PREBUILT_CATEGORIES = [
  {
    id: 'work-requests',
    title: 'Work Requests',
    description: 'Reports related to incoming requests, approvals and work order conversion.',
    icon: 'clipboard',
    reports: [
      {
        key: WR_SUMMARY_REPORT_KEY,
        name: 'Work Request Summary',
        description: 'Overview of all work requests received during a selected reporting period.',
        filters: [
          'date_range',
          'location',
          'department',
          'request_type',
          'status',
          'execution_status',
          'priority',
          'breakdown',
        ],
      },
      {
        key: WR_APPROVAL_CONVERSION_REPORT_KEY,
        name: 'Work Request Approval & Conversion Analysis',
        description: 'Approval workflow, bottlenecks, and work-order conversion performance.',
        filters: [
          'date_range',
          'location',
          'department',
          'request_type',
          'priority',
          'status',
          'requester',
          'approver',
          'conversion_status',
        ],
      },
    ],
  },
  {
    id: 'work-orders',
    title: 'Work Orders',
    description: 'Reports covering work order performance, pending jobs, completion and breakdown activities.',
    icon: 'document',
    reports: [
      {
        key: WO_SUMMARY_REPORT_KEY,
        name: 'Work Order Summary',
        description: 'Consolidated overview of work orders created during a selected reporting period.',
        defaultDateBasis: 'created',
        filters: [
          'date_range',
          'date_basis',
          'location',
          'department',
          'area',
          'equipment',
          'work_center',
          'status',
          'priority',
          'source_type',
          'assigned_to',
          'breakdown',
        ],
      },
      {
        key: WO_BACKLOG_AGING_REPORT_KEY,
        name: 'Work Order Backlog & Aging',
        description: 'Identify pending, overdue and long-outstanding work orders by aging bucket.',
        defaultDateBasis: 'created',
        filters: [
          'date_range',
          'location',
          'department',
          'equipment',
          'priority',
          'status',
          'assigned_to',
          'aging_bucket',
          'source_type',
        ],
      },
      {
        key: WO_COMPLETION_REPORT_KEY,
        name: 'Work Order Completion Analysis',
        description: 'On-time vs late completion performance for work orders.',
        defaultDateBasis: 'completion',
        filters: [
          'date_range',
          'date_basis',
          'location',
          'department',
          'equipment',
          'priority',
          'assigned_to',
          'source_type',
          'completion_classification',
        ],
      },
      {
        key: WO_BREAKDOWN_REPORT_KEY,
        name: 'Breakdown & Downtime Report',
        description: 'Operational breakdown incidents and recorded downtime (not Reliability MTBF/MTTR).',
        defaultDateBasis: 'breakdown',
        filters: [
          'date_range',
          'location',
          'department',
          'area',
          'equipment',
          'priority',
          'status',
          'assigned_to',
        ],
      },
    ],
  },
  {
    id: 'preventive-maintenance',
    title: 'Preventive Maintenance',
    description: 'Reports covering PM schedules, maintenance compliance and preventive vs breakdown activities.',
    icon: 'alarmCheck',
    reports: [
      {
        key: PM_SCHEDULE_DUE_REPORT_KEY,
        name: 'PM Schedule & Due Report',
        description: 'Upcoming, due and overdue preventive maintenance activities.',
        defaultDateBasis: 'due',
        filters: [
          'date_range',
          'location',
          'department',
          'area',
          'equipment',
          'activity_type',
          'schedule_type',
          'status',
          'priority',
          'assigned_to',
        ],
      },
      {
        key: PM_COMPLIANCE_REPORT_KEY,
        name: 'PM Compliance Report',
        description: 'On-time vs late execution of scheduled PM occurrences.',
        defaultDateBasis: 'due',
        filters: [
          'date_range',
          'location',
          'department',
          'equipment',
          'activity_type',
          'pm_plan',
          'assigned_to',
          'compliance_status',
          'schedule_type',
        ],
      },
      {
        key: PM_VS_BREAKDOWN_REPORT_KEY,
        name: 'PM vs Breakdown Analysis',
        description: 'Compare preventive SCWO activity with explicit breakdown work orders.',
        defaultDateBasis: 'created',
        filters: [
          'date_range',
          'location',
          'department',
          'equipment',
          'activity_type',
          'priority',
          'status',
          'source_type',
        ],
      },
    ],
  },
  {
    id: 'assets-equipment',
    title: 'Assets & Equipment',
    description: 'Reports covering asset registration, equipment maintenance history and recorded maintenance expenses.',
    icon: 'washer',
    reports: [
      {
        key: ASSET_REGISTER_REPORT_KEY,
        name: 'Asset Register',
        description: 'Complete exportable register of assets with hierarchy and dynamic attributes.',
        requireDateRange: false,
        filters: [
          'location',
          'department',
          'area',
          'equipment',
          'asset_status',
          'meter_required',
        ],
      },
      {
        key: ASSET_MAINTENANCE_HISTORY_REPORT_KEY,
        name: 'Asset Maintenance History',
        description: 'Maintenance work order history for selected assets over a reporting period.',
        defaultDateBasis: 'created',
        filters: [
          'date_range',
          'equipment',
          'location',
          'department',
          'source_type',
          'status',
          'priority',
          'breakdown',
          'assigned_to',
        ],
      },
      {
        key: ASSET_MAINTENANCE_COST_REPORT_KEY,
        name: 'Asset Maintenance Cost',
        description: 'Recorded vendor maintenance expenses by asset (not full lifecycle cost).',
        defaultDateBasis: 'created',
        filters: [
          'date_range',
          'equipment',
          'location',
          'department',
          'source_type',
          'vendor',
          'status',
        ],
      },
    ],
  },
  {
    id: 'workforce',
    title: 'Workforce',
    description: 'Reports covering technician assignments and workload distribution.',
    icon: 'users',
    reports: [
      {
        key: TECHNICIAN_WORKLOAD_REPORT_KEY,
        name: 'Technician Workload & Assignment',
        description: 'Work order assignment distribution across technicians for the selected period.',
        defaultDateBasis: 'assignment',
        filters: [
          'date_range',
          'location',
          'department',
          'assigned_to',
          'status',
          'priority',
          'source_type',
          'equipment',
        ],
      },
    ],
  },
  {
    id: 'tasks',
    title: 'Tasks',
    description: 'Reports covering task status, priority, ownership and completion progress.',
    icon: 'clipboard',
    reports: [
      {
        key: TASK_SUMMARY_REPORT_KEY,
        name: 'Task Summary & Status',
        description: 'Overview of tasks created in the selected period with status, priority and overdue position.',
        defaultDateBasis: 'created',
        filters: [
          'date_range',
          'location',
          'department',
          'status',
          'priority',
          'category',
          'assigned_to',
          'task_type',
          'overdue_status',
        ],
      },
    ],
  },
  {
    id: 'warranty',
    title: 'Warranty',
    description: 'Reports covering warranty coverage and upcoming expirations.',
    icon: 'shieldLock',
    reports: [
      {
        key: WARRANTY_EXPIRY_REPORT_KEY,
        name: 'Warranty Expiry & Coverage Report',
        description: 'Active, expiring and expired warranty coverage for the selected period.',
        defaultDateBasis: 'expiry',
        filters: [
          'date_range',
          'location',
          'department',
          'equipment',
          'vendor',
          'status',
          'expiry_period',
        ],
      },
    ],
  },
  {
    id: 'vendors',
    title: 'Vendors',
    description: 'Reports covering vendor maintenance activity and recorded expenses.',
    icon: 'users',
    reports: [
      {
        key: VENDOR_ACTIVITY_REPORT_KEY,
        name: 'Vendor Activity Report',
        description: 'Work order activity and recorded expenses by vendor for the selected period.',
        defaultDateBasis: 'created',
        filters: [
          'date_range',
          'vendor',
          'vendor_status',
          'status',
          'priority',
          'location',
          'department',
        ],
      },
    ],
  },
  {
    id: 'support-tickets',
    title: 'Support Tickets',
    description: 'Reports covering support ticket volume, status and SLA performance.',
    icon: 'headset',
    reports: [
      {
        key: SUPPORT_TICKET_SUMMARY_REPORT_KEY,
        name: 'Support Ticket Summary & SLA Report',
        description: 'Ticket overview with response and resolution SLA performance for the selected period.',
        defaultDateBasis: 'created',
        filters: [
          'date_range',
          'status',
          'priority',
          'category',
          'assigned_to',
          'requester',
          'sla_status',
          'resolution_status',
        ],
      },
    ],
  },
]

const PREBUILT_REPORTS_FLAT = PREBUILT_CATEGORIES.flatMap((category) => (
  category.reports.map((report) => ({
    ...report,
    categoryId: category.id,
    categoryTitle: category.title,
  }))
))

export function listPrebuiltReports() {
  return PREBUILT_REPORTS_FLAT
}

export function getPrebuiltReport(key) {
  return PREBUILT_REPORTS_FLAT.find((report) => report.key === key) || null
}

export function isPrebuiltReportKey(key) {
  return PREBUILT_REPORT_KEYS.includes(key)
}

/** Default date range: current calendar month (local org-facing dates). */
export function defaultPrebuiltMonthRange(now = new Date()) {
  const year = now.getFullYear()
  const month = now.getMonth()
  const pad = (n) => String(n).padStart(2, '0')
  const from = `${year}-${pad(month + 1)}-01`
  const lastDay = new Date(year, month + 1, 0).getDate()
  const to = `${year}-${pad(month + 1)}-${pad(lastDay)}`
  return { from, to }
}

export function emptyPrebuiltFilters(dateRange = defaultPrebuiltMonthRange(), report = null) {
  const needsDates = !report || (report.filters || []).includes('date_range')
  return {
    from_date: needsDates ? dateRange.from : '',
    to_date: needsDates ? dateRange.to : '',
    date_basis: report?.defaultDateBasis || 'created',
    location_id: '',
    order_from: '',
    area_id: '',
    equipment_id: '',
    work_center: '',
    request_type: '',
    status: '',
    execution_status: '',
    priority: '',
    is_breakdown: '',
    reported_by: '',
    approved_by: '',
    conversion_status: '',
    assigned_to: '',
    source_type: '',
    aging_bucket: '',
    completion_classification: '',
    activity_type_id: '',
    schedule_type: '',
    pm_plan_id: '',
    compliance_status: '',
    asset_active: '',
    meter_required: '',
    vendor_id: '',
    category_id: '',
    task_type: '',
    overdue_status: '',
    expiry_period: '',
    vendor_active: '',
    sla_status: '',
    resolution_status: '',
    include_summary: true,
  }
}
