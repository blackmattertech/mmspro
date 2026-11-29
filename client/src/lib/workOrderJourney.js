/**
 * Step list for a work order: work-request sections, then assignment,
 * then the work-order process sections that apply to the current status.
 */
import { gateBreakdownLayout } from '../../../shared/workOrderReliabilityFields.js'
import { manualWorkOrderSteps } from './manualWorkOrderWizard.js'
import { layoutForStages, lifecycleStagesForStatus } from './workOrderForms.js'

export function visibleWorkOrderProcessLayout(layout, status, isBreakdown = false) {
  if (!layout) return layout
  const stages = lifecycleStagesForStatus(status)
  const includeUnstaged = stages.includes('execution')
  const staged = layoutForStages(layout, stages, { includeUnstaged })
  return gateBreakdownLayout(staged, Boolean(isBreakdown))
}

export function buildWorkOrderJourneySteps({
  requestLayout = null,
  processLayout = null,
  status,
  isBreakdown = false,
  showAssignment = false,
  extraSections = [],
} = {}) {
  const steps = []

  for (const step of manualWorkOrderSteps(requestLayout)) {
    steps.push({
      key: `request:${step.sectionId}`,
      kind: 'request',
      sectionId: step.sectionId,
      label: step.label,
    })
  }

  if (showAssignment) {
    steps.push({
      key: 'assignment',
      kind: 'assignment',
      sectionId: null,
      label: 'Assignment',
    })
  }

  const visibleProcess = visibleWorkOrderProcessLayout(processLayout, status, isBreakdown)
  for (const step of manualWorkOrderSteps(visibleProcess)) {
    steps.push({
      key: `process:${step.sectionId}`,
      kind: 'process',
      sectionId: step.sectionId,
      label: step.label,
    })
  }

  for (const section of extraSections || []) {
    if (section?.id == null || section.id === '') continue
    steps.push({
      key: `extra:${section.id}`,
      kind: 'extra',
      sectionId: String(section.id),
      label: section.name || 'Details',
    })
  }

  return steps
}
