-- QUERY NAME: 141-warranty-rules — Product serial, responsible person, merged Out of warranty
-- ══════════════════════════════════════════════════════════════
-- MMS PRO patch | Safe to re-run | Apply after 140-equipment-manual-running-hours.sql
-- Adds the per-line product serial number and responsible person, and folds the
-- Expired status into Out of warranty. purchase_date columns are kept for history.
-- ══════════════════════════════════════════════════════════════

alter table public.warranty_items
  add column if not exists serial_number text null,
  add column if not exists responsible_employee_id uuid null
    references public.org_employees(id) on delete set null;

create index if not exists idx_warranty_items_responsible
  on public.warranty_items(org_id, responsible_employee_id)
  where responsible_employee_id is not null;

-- Expired is now reported as Out of warranty.
delete from public.org_status_phase_maps
where entity_type = 'warranty'
  and status_key = 'expired';

update public.org_status_phase_maps
set phase_id = 'out_of_warranty'
where entity_type = 'warranty'
  and phase_id = 'expired';
