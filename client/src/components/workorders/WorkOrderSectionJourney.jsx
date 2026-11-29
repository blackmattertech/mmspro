import { useEffect, useMemo, useRef, useState } from 'react'
import { useFormLayout } from '../../hooks/useFormLayout'
import { clubSectionPages } from '../../lib/manualWorkOrderWizard'
import { buildWorkOrderJourneySteps } from '../../lib/workOrderJourney'
import { workOrderFormIdForSource } from '../../lib/workOrderForms'

const HIDDEN_SECTION = ['__none__']

/**
 * Shows a work order in clubs of sections: 1–3, then 4–5, then 6–7.
 * Work request sections come first, then assignment, then work-order sections.
 */
export default function WorkOrderSectionJourney({
  includeRequest = false,
  sourceType,
  status,
  isBreakdown = false,
  showAssignment = false,
  extraSections = [],
  renderRequest,
  renderAssignment,
  renderProcess,
  renderExtra,
}) {
  const requestForm = useFormLayout(includeRequest ? 'work_request.create' : null, { fallbackToDefault: true })
  const processFormId = workOrderFormIdForSource(sourceType)
  const processForm = useFormLayout(processFormId, { fallbackToDefault: true })
  const loading = (includeRequest && requestForm.loading) || processForm.loading
  const steps = useMemo(() => {
    if (loading) return []
    return buildWorkOrderJourneySteps({
      requestLayout: includeRequest ? requestForm.layout : null,
      processLayout: processForm.layout,
      status,
      isBreakdown,
      showAssignment,
      extraSections,
    })
  }, [
    loading,
    includeRequest,
    requestForm.layout,
    processForm.layout,
    status,
    isBreakdown,
    showAssignment,
    extraSections,
  ])
  const pages = useMemo(() => clubSectionPages(steps), [steps])
  const [stepIndex, setStepIndex] = useState(0)
  const rootRef = useRef(null)
  const skipScrollRef = useRef(true)
  const stepped = pages.length > 1
  const activeIndex = pages.length ? Math.min(stepIndex, pages.length - 1) : 0
  const active = pages[activeIndex] || null

  useEffect(() => {
    if (stepIndex !== activeIndex) setStepIndex(activeIndex)
  }, [stepIndex, activeIndex])

  useEffect(() => {
    if (!stepped) return undefined
    if (skipScrollRef.current) {
      skipScrollRef.current = false
      return undefined
    }
    rootRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
    return undefined
  }, [activeIndex, stepped])

  if (loading) {
    return <p className="wo-permit__hint">Loading form…</p>
  }

  const pageItems = active?.items || []
  const requestIds = pageItems.filter((item) => item.kind === 'request').map((item) => item.sectionId)
  const processIds = pageItems.filter((item) => item.kind === 'process').map((item) => item.sectionId)
  const pageExtras = pageItems.filter((item) => item.kind === 'extra')
  const firstProcessSectionId = steps.find((step) => step.kind === 'process')?.sectionId || null
  const hideRepeatedProcessHeader = stepped
    && processIds.length > 0
    && !processIds.includes(firstProcessSectionId)
  const showRequest = includeRequest && (!stepped || requestIds.length > 0)
  const showAssign = showAssignment && (!stepped || pageItems.some((item) => item.kind === 'assignment'))
  const showProcess = !stepped || processIds.length > 0

  return (
    <div className="wo-section-journey" ref={rootRef}>
      {stepped ? (
        <nav className="wo-assignment__steps wo-section-journey__steps" aria-label="Work order steps">
          {pages.map((page, index) => (
            <button
              key={page.key}
              type="button"
              className={[
                'wo-assignment__step',
                'wo-section-journey__step',
                index === activeIndex ? 'wo-assignment__step--active' : '',
                index < activeIndex ? 'wo-assignment__step--complete' : '',
              ].filter(Boolean).join(' ')}
              aria-current={index === activeIndex ? 'step' : undefined}
              onClick={() => setStepIndex(index)}
            >
              <span className="wo-assignment__step-num">{index + 1}</span>
              <span className="wo-assignment__step-label">{page.label}</span>
            </button>
          ))}
        </nav>
      ) : null}

      {includeRequest ? (
        <div hidden={showRequest ? undefined : true}>
          {renderRequest?.({
            sectionIds: stepped ? (requestIds.length ? requestIds : HIDDEN_SECTION) : null,
          })}
        </div>
      ) : null}

      {showAssignment ? (
        <div hidden={showAssign ? undefined : true}>
          {renderAssignment?.()}
        </div>
      ) : null}

      <div hidden={showProcess ? undefined : true}>
        {renderProcess?.({
          onlySectionIds: stepped ? (processIds.length ? processIds : HIDDEN_SECTION) : null,
          hideRepeatedProcessHeader,
        })}
      </div>

      {stepped
        ? pageExtras.map((item) => {
          const section = extraSections.find((row) => String(row?.id) === item.sectionId)
          if (!section) return null
          return <div key={item.key}>{renderExtra?.(section)}</div>
        })
        : extraSections.map((section) => (
          <div key={section.id}>{renderExtra?.(section)}</div>
        ))}

      {stepped ? (
        <div className="wo-section-journey__actions">
          {activeIndex > 0 ? (
            <button
              type="button"
              className="company-btn company-btn--secondary"
              onClick={() => setStepIndex(activeIndex - 1)}
            >
              Back
            </button>
          ) : <span />}
          {activeIndex < pages.length - 1 ? (
            <button
              type="button"
              className="company-btn company-btn--primary"
              onClick={() => setStepIndex(activeIndex + 1)}
            >
              Next
            </button>
          ) : <span />}
        </div>
      ) : null}
    </div>
  )
}
