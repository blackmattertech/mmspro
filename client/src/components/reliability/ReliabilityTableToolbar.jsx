import { ExportCsvButton } from '../shared/ListTableChrome'
import TableColumnPicker from '../shared/TableColumnPicker'
import TableFilterToolbar from '../shared/TableFilterToolbar'
import '../shared/TableColumnPicker.css'
import '../shared/TableFilterToolbar.css'

/**
 * Same toolbar chrome as Work Requests: optional search on the left,
 * Export / extra actions / column picker on the right.
 */
export default function ReliabilityTableToolbar({
  exportBusy = false,
  onExportExcel,
  canManage = false,
  onAddManualHours,
  columnPicker = null,
  search = null,
}) {
  return (
    <TableFilterToolbar
      className="reliability-calculator__table-toolbar"
      search={search}
      actions={(
        <>
          {onExportExcel ? (
            <ExportCsvButton
              busy={exportBusy}
              label="Export"
              onClick={onExportExcel}
            />
          ) : null}
          {canManage && onAddManualHours ? (
            <button
              type="button"
              className="company-btn company-btn--secondary"
              onClick={onAddManualHours}
            >
              Add manual hours
            </button>
          ) : null}
        </>
      )}
      columnPicker={columnPicker}
    />
  )
}

export function ReliabilityColumnPicker(props) {
  return <TableColumnPicker {...props} />
}
