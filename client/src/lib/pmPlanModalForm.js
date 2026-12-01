import { normalizeCalendarUnit, normalizeScheduleType } from '../config/pm.js'

const EMPTY = {
  name: '',
  department_id: '',
  location_id: '',
  area_id: '',
  equipment_id: '',
  activity_type_id: '',
  work_center: 'General',
  priority: 'medium',
  status: 'inactive',
  schedule_type: 'calendar',
  is_recurring: true,
  calendar_unit: 'month',
  every_n: 1,
  weekdays: [],
  custom_interval: 1,
  custom_unit: 'day',
  never_ends: false,
  start_date: '',
  end_date: '',
  grace_days: '',
  generate_before_days: 1,
  last_reading: '',
  last_service_date: '',
  reading_interval: '',
  whichever_comes_first: true,
  checklist_template_id: '',
  technician_ids: [],
}

/** Prefer template payload technician_ids; fall back to joined technician rows. */
export function technicianIdsFromPlan(plan = {}) {
  if (Array.isArray(plan.technician_ids) && plan.technician_ids.length) {
    return plan.technician_ids.map((id) => String(id || '')).filter(Boolean)
  }
  return (plan.technicians || []).map((row) => row?.id).filter(Boolean)
}

/** Map a PM plan / template / clone draft into the create/edit form state. */
export function formFromPlan(plan) {
  if (!plan) return { ...EMPTY }
  const scheduleType = normalizeScheduleType(plan.schedule_type)
  return {
    name: plan.name || '',
    department_id: plan.department_id || '',
    location_id: plan.location_id || '',
    area_id: plan.area_id || '',
    equipment_id: plan.equipment_id || '',
    activity_type_id: plan.activity_type_id || '',
    work_center: plan.work_center || 'General',
    priority: plan.priority || 'medium',
    status: plan.status === 'inactive' ? 'inactive' : 'active',
    schedule_type: scheduleType,
    is_recurring: plan.is_recurring !== false,
    calendar_unit: normalizeCalendarUnit(plan.calendar_unit, plan.schedule_type),
    every_n: plan.every_n || 1,
    weekdays: Array.isArray(plan.weekdays) ? plan.weekdays : [],
    custom_interval: plan.custom_interval || plan.every_n || 1,
    custom_unit: plan.custom_unit || 'day',
    never_ends: plan.never_ends === true,
    start_date: plan.start_date ? String(plan.start_date).slice(0, 10) : '',
    end_date: plan.end_date ? String(plan.end_date).slice(0, 10) : '',
    grace_days: plan.grace_days ?? '',
    generate_before_days: plan.generate_before_days ?? 1,
    last_reading: plan.last_reading ?? '',
    last_service_date: plan.last_service_date ? String(plan.last_service_date).slice(0, 10) : '',
    reading_interval: plan.reading_interval ?? '',
    whichever_comes_first: plan.whichever_comes_first !== false,
    checklist_template_id: plan.checklist_template_id || '',
    technician_ids: technicianIdsFromPlan(plan),
  }
}
