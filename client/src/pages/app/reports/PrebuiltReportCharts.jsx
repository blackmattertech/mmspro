import { DonutChart } from '../../../components/dashboard/DashboardWidgets'
import '../Dashboard.css'
import './PrebuiltReportPreview.css'

const CHART_COLORS = ['#C62828', '#2563EB', '#D97706', '#059669', '#7C3AED', '#64748B', '#DB2777']

function renderPrebuiltCharts(reportKey, charts) {
  if (reportKey === 'wr-summary') {
    return (
      <>
        <DonutChart
          title="Requests by Status"
          total={(charts.by_status || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.by_status)}
        />
        <SimpleBarChart title="Requests by Priority" points={charts.by_priority} />
        <SimpleBarChart title="Requests by Department" points={charts.by_department} />
      </>
    )
  }
  if (reportKey === 'wr-approval-conversion') {
    return (
      <>
        <DonutChart
          title="Requests by Approval Status"
          total={(charts.by_approval_status || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.by_approval_status)}
        />
        <SimpleBarChart title="Requests by Department" points={charts.by_department} />
        <SimpleBarChart title="Approval Trend Over Time" points={charts.approval_trend} />
      </>
    )
  }
  if (reportKey === 'wo-summary') {
    return (
      <>
        <DonutChart
          title="Work Orders by Status"
          total={(charts.by_status || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.by_status)}
        />
        <SimpleBarChart title="Work Orders by Priority" points={charts.by_priority} />
        <SimpleBarChart title="Work Orders by Department" points={charts.by_department} />
        <SimpleBarChart title="Work Orders Trend" points={charts.trend} />
      </>
    )
  }
  if (reportKey === 'wo-backlog-aging') {
    return (
      <>
        <SimpleBarChart title="Work Orders by Aging Bucket" points={charts.by_aging_bucket} />
        <SimpleBarChart title="Backlog by Department" points={charts.by_department} />
        <SimpleBarChart title="Backlog by Priority" points={charts.by_priority} />
      </>
    )
  }
  if (reportKey === 'wo-completion') {
    return (
      <>
        <SimpleBarChart title="Completion Trend" points={charts.completion_trend} />
        <DonutChart
          title="On-time vs Late Completion"
          total={(charts.on_time_vs_late || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.on_time_vs_late)}
        />
        <SimpleBarChart title="Completion by Department" points={charts.by_department} />
        <SimpleBarChart title="Completion by Priority" points={charts.by_priority} />
      </>
    )
  }
  if (reportKey === 'wo-breakdown') {
    return (
      <>
        <SimpleBarChart title="Breakdown Incidents by Month" points={charts.by_month} />
        <SimpleBarChart title="Downtime by Department" points={charts.downtime_by_department} />
        <SimpleBarChart title="Top 10 Assets by Downtime" points={charts.top_assets} />
        <SimpleBarChart title="Breakdown by Priority" points={charts.by_priority} />
      </>
    )
  }
  if (reportKey === 'pm-schedule-due') {
    return (
      <>
        <DonutChart
          title="PM Plans by Status"
          total={(charts.by_status || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.by_status)}
        />
        <SimpleBarChart title="Upcoming vs Due vs Overdue PM" points={charts.due_buckets} />
        <SimpleBarChart title="PM Distribution by Department" points={charts.by_department} />
      </>
    )
  }
  if (reportKey === 'pm-compliance') {
    return (
      <>
        <DonutChart
          title="PM Compliance Distribution"
          total={(charts.compliance_distribution || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.compliance_distribution)}
        />
        <SimpleBarChart title="Monthly PM Compliance Trend" points={charts.compliance_trend} />
        <SimpleBarChart title="Department-wise PM Compliance %" points={charts.by_department} />
      </>
    )
  }
  if (reportKey === 'pm-vs-breakdown') {
    return (
      <>
        <DonutChart
          title="PM vs Breakdown Distribution"
          total={(charts.distribution || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.distribution)}
        />
        <SimpleBarChart title="Monthly PM vs Breakdown Trend" points={charts.monthly_trend} />
        <SimpleBarChart title="Breakdown Count by Department" points={charts.breakdown_by_department} />
        <SimpleBarChart title="Breakdown Hours by Department" points={charts.downtime_by_department} />
      </>
    )
  }
  if (reportKey === 'asset-register') {
    return (
      <>
        <SimpleBarChart title="Assets by Department" points={charts.by_department} />
        <DonutChart
          title="Active vs Inactive Assets"
          total={(charts.active_vs_inactive || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.active_vs_inactive)}
        />
      </>
    )
  }
  if (reportKey === 'asset-maintenance-history') {
    return (
      <>
        <SimpleBarChart title="Maintenance Work Orders by Month" points={charts.by_month} />
        <DonutChart
          title="PM vs Breakdown Work Orders"
          total={(charts.pm_vs_breakdown || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.pm_vs_breakdown)}
        />
        <SimpleBarChart title="Work Orders by Priority" points={charts.by_priority} />
      </>
    )
  }
  if (reportKey === 'asset-maintenance-cost') {
    return (
      <>
        <SimpleBarChart title="Maintenance Expense by Asset" points={charts.by_asset} />
        <SimpleBarChart title="Maintenance Expense by Department" points={charts.by_department} />
        <SimpleBarChart title="Monthly Recorded Maintenance Expense" points={charts.by_month} />
      </>
    )
  }
  if (reportKey === 'technician-workload') {
    return (
      <>
        <SimpleBarChart title="Work Orders by Technician" points={charts.by_technician} />
        <SimpleBarChart title="Technician-wise Workload Distribution" points={charts.active_by_technician} />
        <DonutChart
          title="Assignment Status Distribution"
          total={(charts.by_status || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.by_status)}
        />
      </>
    )
  }
  if (reportKey === 'task-summary') {
    return (
      <>
        <DonutChart
          title="Tasks by Status"
          total={(charts.by_status || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.by_status)}
        />
        <SimpleBarChart title="Tasks by Priority" points={charts.by_priority} />
      </>
    )
  }
  if (reportKey === 'warranty-expiry') {
    return (
      <>
        <DonutChart
          title="Warranties by Status"
          total={(charts.by_status || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.by_status)}
        />
        <SimpleBarChart title="Upcoming Warranty Expirations" points={charts.by_expiry_month} />
      </>
    )
  }
  if (reportKey === 'vendor-activity') {
    return (
      <>
        <SimpleBarChart title="Work Orders by Vendor" points={charts.by_vendor} />
        <DonutChart
          title="Vendor Work Order Status"
          total={(charts.by_wo_status || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.by_wo_status)}
        />
        {Array.isArray(charts.by_expense) && charts.by_expense.length ? (
          <SimpleBarChart title="Recorded Vendor Expenses by Vendor" points={charts.by_expense} />
        ) : null}
      </>
    )
  }
  if (reportKey === 'support-ticket-summary') {
    return (
      <>
        <DonutChart
          title="Tickets by Status"
          total={(charts.by_status || []).reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
          segments={toDonutSegments(charts.by_status)}
        />
        <SimpleBarChart title="Tickets by Priority" points={charts.by_priority} />
        {Array.isArray(charts.by_sla) && charts.by_sla.length ? (
          <DonutChart
            title="SLA Performance"
            total={charts.by_sla.reduce((sum, row) => sum + (Number(row.count) || 0), 0)}
            segments={toDonutSegments(charts.by_sla)}
          />
        ) : null}
      </>
    )
  }
  return null
}

function SimpleBarChart({ title, points }) {
  const rows = Array.isArray(points) ? points : []
  const max = Math.max(...rows.map((row) => Number(row.count) || 0), 1)
  return (
    <div className="dash-card prebuilt-preview__chart-card">
      <div className="dash-card__header">
        <h3 className="dash-card__title">{title}</h3>
      </div>
      {!rows.length ? (
        <p className="sa-empty">No data</p>
      ) : (
        <div className="prebuilt-preview__bars">
          {rows.map((row, index) => (
            <div key={`${row.label}-${index}`} className="prebuilt-preview__bar-row">
              <span className="prebuilt-preview__bar-label" title={row.label}>{row.label}</span>
              <div className="prebuilt-preview__bar-track">
                <div
                  className="prebuilt-preview__bar-fill"
                  style={{
                    width: `${Math.max(4, (Number(row.count) / max) * 100)}%`,
                    background: CHART_COLORS[index % CHART_COLORS.length],
                  }}
                />
              </div>
              <span className="prebuilt-preview__bar-count">{row.count}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function toDonutSegments(points) {
  const rows = Array.isArray(points) ? points : []
  const total = rows.reduce((sum, row) => sum + (Number(row.count) || 0), 0) || 1
  return rows.map((row, index) => ({
    label: row.label,
    status: row.label,
    count: Number(row.count) || 0,
    percent: Math.round(((Number(row.count) || 0) / total) * 1000) / 10,
    color: CHART_COLORS[index % CHART_COLORS.length],
  }))
}


export { renderPrebuiltCharts, SimpleBarChart, toDonutSegments, CHART_COLORS }
