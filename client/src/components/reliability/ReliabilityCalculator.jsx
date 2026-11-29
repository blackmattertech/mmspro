import { useCallback, useEffect, useMemo, useState } from 'react'
import FilterableSelect from '../ui/FilterableSelect'
import DateField from '../ui/DateField'
import { useLocations } from '../../hooks/useLocations'
import { useDepartments } from '../../hooks/useDepartments'
import { useOrgEquipmentFields } from '../../hooks/useOrgEquipmentFields'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { downloadBlobFile } from '../../lib/api'
import { getEquipmentCatalog, getEquipmentList } from '../../lib/api-equipment'
import { exportReliabilityExcel, getReliabilityReport } from '../../lib/api-reliability'
import {
  applyHierarchyFieldChange,
  orderedHierarchyFields,
  pickerOptionsForLevel,
} from '../../lib/assetHierarchy'
import { defaultReliabilityDateRange } from './reliabilityFormat'
import PlantSummaryTable from './PlantSummaryTable'
import EquipmentDetailsTable from './EquipmentDetailsTable'
import CalculationsPanel from './CalculationsPanel'
import ManualHoursModal from './ManualHoursModal'
import PageBreadcrumbs from '../shared/PageBreadcrumbs'
import '../company/CompanyShared.css'
import '../workorders/WorkOrdersPage.css'
import './ReliabilityCalculator.css'

const SUB_TABS = [
  { id: 'plant', label: 'Plant Summary' },
  { id: 'equipment', label: 'Equipment Details' },
  { id: 'calculations', label: 'Calculations' },
]

function monthRange() {
  return defaultReliabilityDateRange()
}

export default function ReliabilityCalculator({
  canManage = false,
  scopedLocationId = '',
  scopedDepartmentId = '',
  canPickLocation = true,
}) {
  const dates = useMemo(() => monthRange(), [])
  const { locations } = useLocations()
  const { departments } = useDepartments()
  const fieldsState = useOrgEquipmentFields()
  const assetMasterFields = useMemo(
    () => orderedHierarchyFields(fieldsState.fields),
    [fieldsState.fields],
  )

  const [subTab, setSubTab] = useState('plant')
  const [locationId, setLocationId] = useState(scopedLocationId || '')
  const [departmentId, setDepartmentId] = useState(scopedDepartmentId || '')
  const [assetPath, setAssetPath] = useState({})
  const [catalogEquipment, setCatalogEquipment] = useState([])
  const [dateFrom, setDateFrom] = useState(dates.from)
  const [dateTo, setDateTo] = useState(dates.to)
  const [evaluationHours, setEvaluationHours] = useState('100')
  const [equipmentOptions, setEquipmentOptions] = useState([])
  const [report, setReport] = useState(null)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState(null)
  const [manualOpen, setManualOpen] = useState(false)

  const debouncedEvaluationHours = useDebouncedValue(evaluationHours, 400)
  const hierarchyScopeReady = Boolean(locationId || departmentId)

  useEffect(() => {
    if (scopedLocationId) setLocationId(scopedLocationId)
  }, [scopedLocationId])

  useEffect(() => {
    if (scopedDepartmentId) setDepartmentId(scopedDepartmentId)
  }, [scopedDepartmentId])

  const locationOptions = useMemo(() => {
    const rows = (locations || []).filter((row) => row.is_active !== false)
    return [
      ...(canPickLocation ? [{ value: '', label: 'All Plants' }] : []),
      ...rows.map((row) => ({ value: row.id, label: row.name })),
    ]
  }, [locations, canPickLocation])

  const departmentOptions = useMemo(() => {
    const rows = (departments || []).filter((row) => {
      if (row.is_active === false) return false
      if (locationId && row.location_id && row.location_id !== locationId) return false
      return true
    })
    return [
      { value: '', label: 'All Departments' },
      ...rows.map((row) => ({ value: row.id, label: row.name })),
    ]
  }, [departments, locationId])

  useEffect(() => {
    let cancelled = false
    getEquipmentList({
      locationId: locationId || scopedLocationId || undefined,
      departmentId: departmentId || scopedDepartmentId || undefined,
      limit: 500,
      offset: 0,
    })
      .then((page) => {
        if (cancelled) return
        const list = Array.isArray(page) ? page : (page?.items || [])
        setEquipmentOptions(list)
      })
      .catch(() => {
        if (!cancelled) setEquipmentOptions([])
      })
    return () => { cancelled = true }
  }, [locationId, departmentId, scopedLocationId, scopedDepartmentId])

  useEffect(() => {
    if (!hierarchyScopeReady) {
      setCatalogEquipment([])
      return undefined
    }
    let cancelled = false
    getEquipmentCatalog({
      locationId: locationId || scopedLocationId || undefined,
      departmentId: departmentId || scopedDepartmentId || undefined,
      limit: 2000,
    })
      .then((catalog) => {
        if (cancelled) return
        setCatalogEquipment(Array.isArray(catalog?.equipment) ? catalog.equipment : [])
      })
      .catch(() => {
        if (!cancelled) setCatalogEquipment([])
      })
    return () => { cancelled = true }
  }, [hierarchyScopeReady, locationId, departmentId, scopedLocationId, scopedDepartmentId])

  const hierarchyLevels = useMemo(() => (
    assetMasterFields.filter((field) => (
      field.field_type !== 'image'
      && field.field_type !== 'file'
      && !/image/i.test(field.name || '')
    ))
  ), [assetMasterFields])

  const hierarchyById = useMemo(
    () => new Map(assetMasterFields.map((field) => [field.id, field])),
    [assetMasterFields],
  )

  const selectedAssetPath = useMemo(() => {
    const path = {}
    for (const [fieldId, value] of Object.entries(assetPath || {})) {
      const text = String(value ?? '').trim()
      if (text) path[fieldId] = text
    }
    return path
  }, [assetPath])

  const nonMeteredOptions = useMemo(
    () => equipmentOptions.filter((row) => row.reading_required !== true),
    [equipmentOptions],
  )

  const loadReport = useCallback(async () => {
    setError(null)
    if (!dateFrom || !dateTo) {
      setError('From Date and To Date are required.')
      return
    }
    if (dateTo < dateFrom) {
      setError('To Date must be on or after From Date.')
      return
    }
    const evalHours = Number(debouncedEvaluationHours)
    if (!Number.isFinite(evalHours) || evalHours < 0) {
      setError('Evaluation Period must be a non-negative number of operating hours.')
      return
    }
    setLoading(true)
    try {
      const data = await getReliabilityReport({
        locationId: locationId || undefined,
        departmentId: departmentId || undefined,
        assetPath: Object.keys(selectedAssetPath).length ? selectedAssetPath : undefined,
        dateFrom,
        dateTo,
        evaluationHours: evalHours,
      })
      setReport(data)
    } catch (err) {
      setReport(null)
      setError(err.message || 'Failed to load reliability report.')
    } finally {
      setLoading(false)
    }
  }, [
    locationId,
    departmentId,
    selectedAssetPath,
    dateFrom,
    dateTo,
    debouncedEvaluationHours,
  ])

  useEffect(() => {
    loadReport()
  }, [loadReport])

  const handleExportExcel = useCallback(async () => {
    setError(null)
    if (!dateFrom || !dateTo) {
      setError('From Date and To Date are required.')
      return
    }
    setExporting(true)
    try {
      const file = await exportReliabilityExcel({
        locationId: locationId || undefined,
        departmentId: departmentId || undefined,
        assetPath: Object.keys(selectedAssetPath).length ? selectedAssetPath : undefined,
        dateFrom,
        dateTo,
        evaluationHours: Number(evaluationHours) || 100,
      })
      downloadBlobFile(file)
    } catch (err) {
      setError(err.message || 'Failed to export Excel.')
    } finally {
      setExporting(false)
    }
  }, [locationId, departmentId, selectedAssetPath, dateFrom, dateTo, evaluationHours])

  const tableActions = {
    exportBusy: exporting || loading,
    onExportExcel: handleExportExcel,
    canManage,
    onAddManualHours: () => setManualOpen(true),
  }

  const activeTabLabel = SUB_TABS.find((tab) => tab.id === subTab)?.label || ''
  const tabCounts = {
    equipment: Array.isArray(report?.equipmentRows) ? report.equipmentRows.length : null,
  }

  return (
    <>
      <header className="wo-page__top">
        <div className="wo-page__intro">
          <PageBreadcrumbs
            items={[
              { label: 'Reliability Analysis' },
              { label: activeTabLabel },
            ]}
          />
          <h1 className="wo-page__title">Reliability Analysis</h1>
          <p className="wo-page__subtitle">
            Track MTBF, MTTR, reliability and availability across plants and equipment
          </p>
        </div>
      </header>

      <div className="wo-page__toolbar">
        <div className="wo-page__toolbar-row wo-page__toolbar-row--tabs">
          <nav className="wo-page__tabs" aria-label="Reliability views">
            {SUB_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`wo-page__tab${subTab === tab.id ? ' wo-page__tab--active' : ''}`}
                aria-current={subTab === tab.id ? 'page' : undefined}
                onClick={() => setSubTab(tab.id)}
              >
                <span className="wo-page__tab-label">{tab.label}</span>
                {Number.isFinite(tabCounts[tab.id]) && (
                  <span className="wo-page__tab-count">{tabCounts[tab.id]}</span>
                )}
              </button>
            ))}
          </nav>
        </div>

        <div className="wo-page__toolbar-row wo-page__toolbar-row--filters">
      <div className="reliability-calculator__filters-row" aria-label="Common report filters">
        <div className="company-form__field">
          <label className="company-form__label" htmlFor="reliability-plant">Plant</label>
          <FilterableSelect
            id="reliability-plant"
            value={locationId}
            onChange={(value) => {
              setLocationId(value)
              setAssetPath({})
            }}
            options={locationOptions}
            getOptionValue={(opt) => opt.value}
            getOptionLabel={(opt) => opt.label}
            allowEmpty={false}
            disabled={!canPickLocation && Boolean(scopedLocationId)}
          />
        </div>

        <div className="company-form__field">
          <label className="company-form__label" htmlFor="reliability-department">Department</label>
          <FilterableSelect
            id="reliability-department"
            value={departmentId}
            onChange={(value) => {
              setDepartmentId(value)
              setAssetPath({})
            }}
            options={departmentOptions}
            getOptionValue={(opt) => opt.value}
            getOptionLabel={(opt) => opt.label}
            allowEmpty={false}
            disabled={Boolean(scopedDepartmentId)}
          />
        </div>

        {hierarchyLevels.map((field) => {
          const parent = field.depends_on_parent_id
            ? hierarchyById.get(field.depends_on_parent_id)
            : null
          const parentChosen = parent
            ? Boolean(String(assetPath[parent.id] ?? '').trim())
            : hierarchyScopeReady
          const options = parentChosen
            ? pickerOptionsForLevel(
              field,
              catalogEquipment,
              assetPath,
              assetMasterFields,
              { includeCurrent: false },
            )
            : []
          const placeholder = parentChosen
            ? `Select ${field.name}`
            : `Select ${parent?.name || 'Department'}`
          return (
            <div className="company-form__field" key={field.id}>
              <label className="company-form__label" htmlFor={`reliability-asset-${field.id}`}>
                {field.name}
              </label>
              <FilterableSelect
                id={`reliability-asset-${field.id}`}
                value={assetPath[field.id] || ''}
                onChange={(value) => {
                  setAssetPath((current) => applyHierarchyFieldChange(
                    field.id,
                    value,
                    current,
                    assetMasterFields,
                  ))
                }}
                options={options}
                placeholder={placeholder}
                emptyLabel={`All ${field.name}`}
                allowEmpty={parentChosen}
                disabled={!parentChosen}
              />
            </div>
          )
        })}

        <div className="company-form__field">
          <label className="company-form__label" htmlFor="reliability-from">From Date</label>
          <DateField id="reliability-from" value={dateFrom} onChange={setDateFrom} />
        </div>

        <div className="company-form__field">
          <label className="company-form__label" htmlFor="reliability-to">To Date</label>
          <DateField id="reliability-to" value={dateTo} onChange={setDateTo} />
        </div>

        <div className="company-form__field">
          <label className="company-form__label" htmlFor="reliability-eval">Evaluation Period (h)</label>
          <input
            id="reliability-eval"
            className="company-form__input"
            type="number"
            min="0"
            step="1"
            value={evaluationHours}
            onChange={(event) => setEvaluationHours(event.target.value)}
            placeholder="Operating hours"
          />
        </div>

      </div>
        </div>
      </div>

      <div className="wo-page__content">
      <div className="company-panel reliability-calculator">
      {error ? <div className="company-error">{error}</div> : null}
      {loading && !report ? <div className="company-loading">Loading reliability report…</div> : null}
      {loading && report ? (
        <div className="reliability-calculator__refreshing" aria-live="polite">Updating…</div>
      ) : null}

      {report && subTab === 'plant' && (
        <PlantSummaryTable
          plantSummary={report.plantSummary}
          evaluationHours={report.evaluationHours}
          terminology={report.terminology}
          {...tableActions}
        />
      )}
      {report && subTab === 'equipment' && (
        <EquipmentDetailsTable
          rows={report.equipmentRows}
          {...tableActions}
        />
      )}
      {report && subTab === 'calculations' && (
        <CalculationsPanel
          calculationExamples={report.calculationExamples}
          {...tableActions}
        />
      )}

      </div>
      </div>

      {manualOpen && (
        <ManualHoursModal
          equipmentOptions={nonMeteredOptions}
          defaultFrom={dateFrom}
          defaultTo={dateTo}
          onClose={() => setManualOpen(false)}
          onSaved={() => {
            loadReport()
          }}
        />
      )}
    </>
  )
}
