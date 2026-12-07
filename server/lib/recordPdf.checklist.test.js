import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { writeFileSync } from 'node:fs'
import {
  buildWorkOrderChecklistAnnexureDocument,
  checklistSections,
  checklistTemplateSections,
  sendRecordPdf,
  workOrderPdfSections,
} from './recordPdf.js'

const snapshot = {
  template_id: 't1',
  name: 'Monthly inspection',
  sections: [
    { id: 's2', name: 'Safety', sort_order: 2 },
    { id: 's1', name: 'Electrical', sort_order: 1 },
  ],
  fields: [
    { id: 'f3', section_id: 's2', name: 'PPE worn', field_type: 'checkbox', sort_order: 1 },
    { id: 'f2', section_id: 's1', name: 'Remarks', field_type: 'multiline', sort_order: 2 },
    { id: 'f1', section_id: 's1', name: 'Voltage OK', field_type: 'radio', options: ['Yes', 'No'], sort_order: 1 },
    { id: 'f4', section_id: null, name: 'Hidden legacy field', field_type: 'text', sort_order: 1 },
  ],
}

const EXTRA_EMPTY = {
  current_value: '—',
  after_repair: '—',
  findings: '—',
  corrective_action: '—',
}

test('checklist becomes its own tabular page with every item grouped by section', () => {
  const order = {
    checklist_snapshot: snapshot,
    checklist_values: { f1: 'Yes' },
    daily_logs: [
      { log_date: '2026-11-29', field_snapshot: { checklist_values: { f3: true, f2: '<p>All <b>good</b></p>' } } },
    ],
  }
  const [section] = checklistSections(null, order)
  assert.equal(section.pageBreakBefore, true)
  assert.match(section.heading, /Work order checklist — Monthly inspection/)
  assert.deepEqual(section.tables.map((table) => table.title), ['Electrical', 'Safety'])
  assert.deepEqual(
    section.tables[0].columns.map((col) => col.label),
    ['#', 'Checklist item', 'Action performance', 'Current Value', 'After Repair', 'Findings', 'Corrective action'],
  )
  const rows = section.tables.flatMap((table) => table.rows)
  assert.deepEqual(rows.map((row) => [row.no, row.item, row.action_performance, row.current_value, row.after_repair, row.findings, row.corrective_action]), [
    ['1', 'Voltage OK', 'Yes', '—', '—', '—', '—'],
    ['2', 'Remarks', 'All good', '—', '—', '—', '—'],
    ['3', 'PPE worn', 'Done', '—', '—', '—', '—'],
  ])
  assert.equal(section.stats, undefined)
})

test('checklist PDF rows include extra columns and merge them from daily logs', () => {
  const order = {
    checklist_snapshot: snapshot,
    checklist_values: {
      f1: 'No',
      'f1::current_value': '2.1',
      'f1::findings': 'Low pressure',
    },
    daily_logs: [
      {
        log_date: '2026-11-29',
        field_snapshot: {
          checklist_values: {
            f3: true,
            'f3::after_repair': true,
            'f3::corrective_action': 'Replaced gasket',
            f2: 'noted',
            'f2::findings': 'Minor wear',
          },
        },
      },
    ],
  }
  const [section] = checklistSections(null, order)
  const rows = section.tables.flatMap((table) => table.rows)
  assert.deepEqual(rows.map((row) => [row.no, row.item, row.action_performance, row.current_value, row.after_repair, row.findings, row.corrective_action]), [
    ['1', 'Voltage OK', 'No', '2.1', '—', 'Low pressure', '—'],
    ['2', 'Remarks', 'noted', '—', '—', 'Minor wear', '—'],
    ['3', 'PPE worn', 'Done', '—', 'Yes', '—', 'Replaced gasket'],
  ])
})

test('extras-only checklist still renders a PDF page', () => {
  const order = {
    checklist_snapshot: snapshot,
    checklist_values: {
      'f1::findings': 'Observed vibration',
      'f1::after_repair': false,
    },
    daily_logs: [],
  }
  const sections = checklistSections(null, order)
  assert.equal(sections.length, 1)
  const row = sections[0].tables[0].rows[0]
  assert.equal(row.item, 'Voltage OK')
  assert.equal(row.action_performance, '—')
  assert.equal(row.findings, 'Observed vibration')
  assert.equal(row.after_repair, 'No')
  assert.deepEqual(
    [row.current_value, row.corrective_action],
    [EXTRA_EMPTY.current_value, EXTRA_EMPTY.corrective_action],
  )
})

test('legacy checklist values without extras still print Action performance', () => {
  const order = {
    checklist_snapshot: snapshot,
    checklist_values: { f1: 'Yes', f3: true },
    daily_logs: [],
  }
  const [section] = checklistSections(null, order)
  const rows = section.tables.flatMap((table) => table.rows)
  assert.deepEqual(rows.map((row) => [row.item, row.action_performance, row.findings]), [
    ['Voltage OK', 'Yes', '—'],
    ['Remarks', '—', '—'],
    ['PPE worn', 'Done', '—'],
  ])
})

test('request and work order checklists are separate pages; empty checklists are skipped', () => {
  const request = { checklist_snapshot: snapshot, checklist_values: { f1: 'No' } }
  const order = { checklist_snapshot: snapshot, checklist_values: { f1: 'Yes' }, daily_logs: [] }
  const sections = checklistSections(request, order)
  assert.deepEqual(sections.map((section) => section.heading.split(' — ')[0]), [
    'Request checklist',
    'Work order checklist',
  ])
  assert.equal(checklistSections({ checklist_snapshot: snapshot, checklist_values: {} }, null).length, 0)
})

test('PDF renders the checklist on a new page', async () => {
  const order = { checklist_snapshot: snapshot, checklist_values: { f1: 'Yes', f3: true, f2: 'ok' }, daily_logs: [] }
  const chunks = []
  const res = new PassThrough()
  res.setHeader = () => {}
  res.on('data', (chunk) => chunks.push(chunk))
  const finished = new Promise((resolve) => res.on('end', resolve))
  sendRecordPdf(res, {
    title: 'WO-1',
    filename: 'wo.pdf',
    letterhead: { name: 'Acme' },
    sections: [
      { heading: 'Work order', lines: [['WO number', 'WO-1']] },
      ...checklistSections(null, order),
    ],
  })
  await finished
  const pdf = Buffer.concat(chunks).toString('latin1')
  assert.ok(pdf.startsWith('%PDF'))
  assert.equal((pdf.match(/\/Type \/Page\b/g) || []).length, 2)
})

const template = {
  id: 't1',
  name: 'Control valve check list',
  description: '<p>Quarterly valve check</p>',
  module_key: 'work_request',
  form_ids: ['work_request.create', 'work_orders.manual'],
  is_active: true,
  created_at: '2026-11-01T10:00:00.000Z',
  updated_at: '2026-11-29T10:00:00.000Z',
  sections: [
    {
      id: 's2',
      name: 'Safety',
      sort_order: 2,
      fields: [{ id: 'f3', name: 'PPE worn', field_type: 'checkbox', is_required: true, sort_order: 1 }],
    },
    {
      id: 's1',
      name: 'Electrical',
      sort_order: 1,
      fields: [
        { id: 'f2', name: 'Remarks', field_type: 'multiline', options: [], is_required: false, sort_order: 2 },
        { id: 'f1', name: 'Voltage OK', field_type: 'radio', options: ['Yes', 'No', 'NA'], is_required: true, sort_order: 1 },
      ],
    },
    { id: 's3', name: 'Empty', sort_order: 3, fields: [] },
  ],
  unsectioned_fields: [],
}

test('checklist master export lists every section item in tables, without template details', () => {
  const [body] = checklistTemplateSections(template)
  assert.equal(body.lines, undefined)
  assert.equal(body.heading, 'Sections and items')

  assert.deepEqual(body.tables.map((table) => table.title), [
    'Section 1: Electrical (2 items)',
    'Section 2: Safety (1 item)',
    'Section 3: Empty (0 items)',
  ])
  assert.deepEqual(body.tables[0].rows.map((row) => [row.no, row.item, row.type, row.options, row.required]), [
    ['1', 'Voltage OK', 'Radio button', 'Yes, No, NA', 'Yes'],
    ['2', 'Remarks', 'Multi-line text', '—', 'No'],
  ])
  assert.equal(body.tables[2].rows[0].item, 'No items in this section yet')
})

test('checklist master export with no sections still renders a message', () => {
  const [body] = checklistTemplateSections({ name: 'Blank', sections: [], unsectioned_fields: [] })
  assert.equal(body.tables, undefined)
  assert.equal(body.lines.length, 1)
})

test('checklist master PDF renders', async () => {
  const chunks = []
  const res = new PassThrough()
  res.setHeader = () => {}
  res.on('data', (chunk) => chunks.push(chunk))
  const finished = new Promise((resolve) => res.on('end', resolve))
  sendRecordPdf(res, {
    title: template.name,
    filename: 'checklist.pdf',
    letterhead: { name: 'Acme' },
    sections: checklistTemplateSections(template),
  })
  await finished
  assert.ok(Buffer.concat(chunks).toString('latin1').startsWith('%PDF'))
  if (process.env.WRITE_SAMPLE_PDF) writeFileSync(process.env.WRITE_SAMPLE_PDF, Buffer.concat(chunks))
})

test('PM work order PDF sections omit embedded checklist pages', () => {
  const order = {
    source_type: 'preventive_maintenance',
    wo_number: 'PM-100',
    status: 'completed',
    checklist_snapshot: snapshot,
    checklist_values: { f1: 'Yes', f3: true },
    daily_logs: [],
  }
  const sections = workOrderPdfSections(null, order, { includeAsset: true, statuses: [], companyCurrency: '' })
  assert.equal(sections.some((section) => /checklist/i.test(section.heading || '')), false)
})

test('non-PM work order PDF sections still embed checklist pages', () => {
  const order = {
    source_type: 'manual',
    wo_number: 'WO-100',
    status: 'completed',
    checklist_snapshot: snapshot,
    checklist_values: { f1: 'Yes' },
    daily_logs: [],
  }
  const sections = workOrderPdfSections(null, order, { includeAsset: true, statuses: [], companyCurrency: '' })
  assert.ok(sections.some((section) => /Work order checklist/i.test(section.heading || '')))
})

test('PM checklist annexure document is checklist-only with annexure filename', () => {
  const order = {
    source_type: 'preventive_maintenance',
    wo_number: 'PM-100',
    status: 'completed',
    checklist_snapshot: snapshot,
    checklist_values: { f1: 'Yes', f3: true, f2: 'ok' },
    daily_logs: [],
    equipment: { name: 'Pump A', code: 'P-1' },
  }
  const document = buildWorkOrderChecklistAnnexureDocument(order)
  assert.equal(document.filename, 'PM-100-checklist-annexure.pdf')
  assert.match(document.title, /PM-100|Monthly inspection|Checklist/)
  assert.ok(document.sections.length >= 1)
  assert.ok(document.sections.some((section) => /Annexure — PM Checklist/i.test(section.heading || '')))
  const checklist = document.sections.find((section) => /Annexure — PM Checklist/i.test(section.heading || ''))
  assert.deepEqual(checklist.tables.map((table) => table.title), ['Electrical', 'Safety'])
})

test('PM checklist annexure throws when checklist has no filled answers', () => {
  const order = {
    source_type: 'preventive_maintenance',
    wo_number: 'PM-101',
    status: 'completed',
    checklist_snapshot: snapshot,
    checklist_values: {},
    daily_logs: [],
  }
  assert.throws(
    () => buildWorkOrderChecklistAnnexureDocument(order),
    (err) => err.status === 409,
  )
})

test('PM checklist annexure PDF renders', async () => {
  const order = {
    source_type: 'preventive_maintenance',
    wo_number: 'PM-100',
    status: 'completed',
    checklist_snapshot: snapshot,
    checklist_values: { f1: 'Yes', f3: true, f2: 'ok' },
    daily_logs: [],
  }
  const document = buildWorkOrderChecklistAnnexureDocument(order)
  const chunks = []
  const res = new PassThrough()
  res.setHeader = () => {}
  res.on('data', (chunk) => chunks.push(chunk))
  const finished = new Promise((resolve) => res.on('end', resolve))
  sendRecordPdf(res, { ...document, letterhead: { name: 'Acme' } })
  await finished
  assert.ok(Buffer.concat(chunks).toString('latin1').startsWith('%PDF'))
})
