import {
  DetailView,
  DetailSection,
  DetailGrid,
  DetailField,
} from '../shared/DetailView'
import {
  isWarrantyImageDocument,
  warrantyDocumentLabelText,
} from '../../config/warrantyDocuments'
import { formatCalendarDate } from '../../lib/displayDate'
import AttachmentsEvidence, { normalizeAttachmentItem } from '../shared/AttachmentsEvidence'
import RichTextDisplay from '../shared/RichTextDisplay'

function formatDate(value) {
  if (!value) return '—'
  return formatCalendarDate(value) || String(value)
}

function formatPeriodMonths(value) {
  if (value == null || value === '') return '—'
  return `${value} months`
}

function formatNotifyDays(value) {
  if (value == null || value === '') return '—'
  return `${value} days before`
}

function DocumentCards({ documents }) {
  if (!documents?.length) return null

  const items = documents.map((doc, index) => {
    const normalized = normalizeAttachmentItem({
      ...doc,
      name: doc.file_name,
      type: doc.content_type,
      size: doc.file_size,
      previewUrl: isWarrantyImageDocument(doc.content_type) ? doc.signed_url : null,
      signed_url: doc.signed_url,
      url: doc.signed_url,
    }, index)
    if (!normalized) return null
    return {
      ...normalized,
      raw: doc,
    }
  }).filter(Boolean)

  return (
    <AttachmentsEvidence
      showHeader={false}
      items={items}
      readOnly
      badge={null}
      renderDocumentExtra={(item) => (
        <span className="warranty-detail-documents__label">
          {warrantyDocumentLabelText(item.raw?.label)}
        </span>
      )}
    />
  )
}

function itemHasContent(item) {
  return Boolean(
    item.product_name
    || item.model_part_no
    || item.value
    || item.remarks
    || item.serial_number
    || item.make
    || item.po_number
    || item.invoice_number
    || item.warranty_start
    || item.warranty_end,
  )
}

export function WarrantyDetailContent({ record }) {
  if (!record) return null

  const documents = record.documents || []
  const items = (record.items || []).filter((item) => (
    itemHasContent(item)
    || documents.some((doc) => Number(doc.line_number) === Number(item.line_number))
  ))
  const usedDocumentIds = new Set()

  return (
    <DetailView>
      <DetailSection title="Vendor & contact">
        <DetailGrid>
          <DetailField label="S.No" value={record.serial_number} />
          <DetailField label="Vendor" value={record.vendor || record.vendor_record?.name} />
          <DetailField label="Vendor ID" value={record.vendor_record?.vendor_code} />
          <DetailField label="Contact name" value={record.contact_name} />
          <DetailField label="Contact phone" value={record.contact_phone} />
          <DetailField label="Contact email" value={record.contact_email} fullWidth />
        </DetailGrid>
      </DetailSection>

      <DetailSection title="Products / materials">
        {items.length === 0 ? (
          <p className="company-empty">No line items recorded.</p>
        ) : items.map((item, index) => {
          const line = Number(item.line_number)
          const itemDocuments = documents.filter((doc) => Number(doc.line_number) === line)
          itemDocuments.forEach((doc) => usedDocumentIds.add(doc.id))
          return (
          <div key={item.id || index} className="warranty-detail-item">
            <h4 className="warranty-detail-item__title">
              Item {item.line_number || index + 1}
              {item.product_name ? ` — ${item.product_name}` : ''}
            </h4>
            <DetailGrid>
              <DetailField label="Product / material" value={item.product_name} />
              <DetailField label="Model / part no." value={item.model_part_no} />
              <DetailField label="Serial number" value={item.serial_number} />
              <DetailField label="Value" value={item.value} />
              <DetailField label="Make" value={item.make} />
              <DetailField label="PO number" value={item.po_number} />
              <DetailField label="PO date" value={formatDate(item.po_date)} />
              <DetailField label="Invoice number" value={item.invoice_number} />
              <DetailField label="Invoice date" value={formatDate(item.invoice_date)} />
              <DetailField label="Warranty start" value={formatDate(item.warranty_start)} />
              <DetailField label="Warranty end" value={formatDate(item.warranty_end)} />
              <DetailField label="Warranty period" value={formatPeriodMonths(item.warranty_period_months)} />
              <DetailField label="Responsible person" value={item.responsible_employee?.name} />
              <DetailField label="Expiry notification" value={formatNotifyDays(item.expiry_notification_days)} />
              <DetailField label="Remarks" value={<RichTextDisplay value={item.remarks} />} fullWidth />
            </DetailGrid>
            {itemDocuments.length > 0 && (
              <div className="warranty-detail-item__documents">
                <h5 className="warranty-detail-item__documents-title">Attachments & Evidence</h5>
                <DocumentCards documents={itemDocuments} />
              </div>
            )}
          </div>
          )
        })}
      </DetailSection>

      {documents.some((doc) => !usedDocumentIds.has(doc.id)) && (
        <DetailSection title="Documents">
          <DocumentCards documents={documents.filter((doc) => !usedDocumentIds.has(doc.id))} />
        </DetailSection>
      )}
    </DetailView>
  )
}
