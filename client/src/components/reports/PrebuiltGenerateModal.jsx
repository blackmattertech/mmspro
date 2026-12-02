import { useEffect, useState } from 'react'
import { useBackdropClose } from '../../hooks/useBackdropClose'
import { emptyPrebuiltFilters } from '../../lib/prebuiltReportCatalog'
import { validatePrebuiltFilters } from '../../lib/prebuiltReportWorkflow'
import PrebuiltReportFiltersForm from './PrebuiltReportFiltersForm'
import '../company/CompanyShared.css'
import './ReportsLayout.css'
import './PrebuiltGenerateModal.css'

/** Legacy modal wrapper — prefer the configure step in the generation window. */
export default function PrebuiltGenerateModal({
  report,
  filterOptions = {},
  initialFilters = null,
  onClose,
  onGenerate,
}) {
  const [filters, setFilters] = useState(() => initialFilters || emptyPrebuiltFilters(undefined, report))
  const [error, setError] = useState('')
  const closeOnBackdrop = useBackdropClose(onClose)

  useEffect(() => {
    setFilters(initialFilters || emptyPrebuiltFilters(undefined, report))
    setError('')
  }, [report?.key, initialFilters, report])

  const handleGenerate = () => {
    const validationError = validatePrebuiltFilters(report, filters)
    if (validationError) {
      setError(validationError)
      return
    }
    setError('')
    onGenerate?.({ ...filters })
  }

  if (!report) return null

  return (
    <div className="modal-backdrop" onMouseDown={closeOnBackdrop}>
      <div
        className="modal-card prebuilt-generate-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="prebuilt-generate-title"
      >
        <header className="prebuilt-generate-modal__header">
          <div>
            <h2 id="prebuilt-generate-title">Generate Report</h2>
            <p>{report.name}</p>
          </div>
          <button type="button" className="company-btn company-btn--secondary company-btn--compact" onClick={onClose}>
            Close
          </button>
        </header>

        <div className="prebuilt-generate-modal__banner" role="note">
          Select a date range and filters, then generate the report preview.
        </div>

        <div className="prebuilt-generate-modal__body">
          {error ? <div className="wo-alert wo-alert--error" role="alert">{error}</div> : null}
          <PrebuiltReportFiltersForm
            report={report}
            filters={filters}
            filterOptions={filterOptions}
            onChange={setFilters}
          />
        </div>

        <footer className="prebuilt-generate-modal__footer">
          <button type="button" className="company-btn company-btn--secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="company-btn company-btn--primary" onClick={handleGenerate}>
            Generate Report
          </button>
        </footer>
      </div>
    </div>
  )
}
