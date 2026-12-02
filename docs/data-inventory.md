# MMSPro Data Inventory

What data the system stores, organized by domain. Based on the production Supabase schema (`supabase.sql` + `supabase-patches/`).

**How to read this document**

- Each section is a business domain.
- **Key tables** list the important tables and the data they hold.
- Almost every operational table is scoped by **`org_id`** (multi-tenant).
- Production work orders live in **`manual_work_orders`**. Bootstrap tables `plants` and `work_orders` are demo leftovers—not the live CMMS model.
- “Plant” in the product = **`org_locations`**.

---

## 1. Organization and tenancy

| Table | What data we have |
|-------|-------------------|
| **`organizations`** | Company name, slug, plan, active flag, contact (email/phone/website), address, tax ID, currency (default INR), logo, resource limits (locations/departments/employees/logins), disabled modules, checklist-enabled forms, warranty expiry lead days, module approval settings |
| **`profiles`** | Logged-in users linked to auth: org, email, name, avatar, phone, account role (`super_admin` / `admin` / `user`) |
| **`org_invites`** | Pending invites: email, role, token, accepted time |
| **`fcm_tokens`** | Push notification device tokens per user |
| **`user_notifications`** | In-app inbox: title, body, URL, JSON payload, read time |
| **`org_data_reset_otps`** | One-time codes for destructive org data reset |
| **`import_jobs`** | Async import jobs: template, file, status, progress counts, errors, storage paths |
| **`record_templates`** | Saved “create from template” payloads per module |

---

## 2. Plant hierarchy (location → department → area)

| Table | What data we have |
|-------|-------------------|
| **`org_locations`** | Sites/plants: name, code, address, primary flag, active flag, location head (employee) |
| **`departments`** | Departments: name, code, description, optional location, “all locations” flag, parent department (hierarchy), active flag |
| **`areas`** | Areas under a plant/department: name, code, active (placement can be optional) |
| **`work_centers`** | Work center master per location: name, code, description, active |
| **`org_uoms`** | Units of measure: code, name, category, active |

---

## 3. People and access

| Table | What data we have |
|-------|-------------------|
| **`org_employees`** | Employee directory: emp ID, name, mobile, email, department, location, photo, active, whether login is required, linked profile, manager, access role |
| **`org_employee_emails`** | Additional emails per employee |
| **`org_access_roles`** | Named access roles (optionally location-scoped): name, description, active, creator |
| **`org_access_role_permissions`** | Per-role module permissions: create / read / update / delete by `module_key` |

---

## 4. Assets (equipment)

| Table | What data we have |
|-------|-------------------|
| **`equipment`** | Asset register: name, code, QR, image, location/department/area (placement optional), active flag; meter cache (reading required, last reading, last reading time, last logger identity, meter offset) |
| **`equipment_fields`** | Dynamic asset catalog definition: sections / parents / children, field types (text, number, date, dropdown, image, file, etc.), sort, required, dependencies, icons |
| **`equipment_values`** | Actual catalog values per asset (text or JSON) |
| **`equipment_label_sizes`** | QR/label print size presets (width/height mm) |
| **`asset_fields`** | Older shared dynamic form field definitions (still in schema; used with WO field settings) |
| **`work_order_field_settings`** | Which asset/WO form fields are visible per org |
| **`manual_work_order_values`** | Dynamic field values stored on a work order |

**What this means for the business:** every asset can carry both fixed CMMS fields (plant, active, meter) and a configurable “equipment identity” catalog (make, model, tag, capacity, etc. as defined by the org).

---

## 5. Meter readings and running hours

| Table | What data we have |
|-------|-------------------|
| **`equipment_meter_readings`** | Reading history: equipment, face reading, reading time, who logged (profile + name/dept/designation snapshot), reset flag, cycle offset (for cumulative), created time |
| **`equipment_manual_running_hours`** | Manual period hours when meters are not used: equipment, period start/end, hours, notes, who created |

---

## 6. Work requests

| Table | What data we have |
|-------|-------------------|
| **`work_requests`** | Demand tickets: request number/date, type (inter/intra department, user self, manual), status, execution status, Order From / Order To departments, linked equipment + asset hierarchy JSON, short/problem description, job nature, breakdown flag, priority, remarks, attachments, dynamic form values, checklist template/snapshot/values, requester, approver, approval time/remarks, rejection reason, linked work order |
| **`work_request_timeline`** | Event history: event type, message, actor, metadata |
| **`work_request_daily_sequences`** | Daily numbering counters per org + department |

**Typical status journey (org-configurable):** draft → submitted → pending approval → approved / rejected / need info / cancelled → converted to WO.

---

## 7. Work orders (production)

| Table | What data we have |
|-------|-------------------|
| **`manual_work_orders`** | Full execution record — see detail below |
| **`manual_work_order_assignees`** | Multiple technician assignees (employee links) |
| **`work_order_daily_logs`** | Day-by-day journal: log date, start/end, day status (open/closed), work done, remarks, labour count, materials (JSON lines), field snapshot |
| **`work_order_timeline`** | Status/event stream for users |
| **`work_order_audit_log`** | Compliance audit: actor, department, action, status change, remarks, IP, device |
| **`work_order_daily_sequences`** | Daily WO / SCWO number counters |

### Data on each work order (`manual_work_orders`)

| Group | Data stored |
|-------|-------------|
| **Identity** | WO number, org, source type (`approved_work_request`, `preventive_maintenance`, `manual`, `breakdown`, `user_self_request`), links to WR and PM plan, requester |
| **Status** | Status (org-configurable lifecycle), priority, progress % |
| **Assignment** | Assigned location, assigned department, supervisor; people via assignees table |
| **Asset / job** | Equipment, asset hierarchy, short/problem description, breakdown flag, work center, special instructions, attachments, form values |
| **Planning** | Planned start/end, planned duration, scheduled at |
| **Permits** | Required flag, types, number, issue/expiry, attachments, details JSON |
| **Execution** | Work start/end, duration hours, labour count, breakdown start/end/hours |
| **Vendor** | Vendor link, expense amount, currency |
| **Closeout narrative** | Job description, root cause, action taken, material consumed, tools, safety, do’s/don’ts, lessons learned, execution remarks, verification remarks |
| **Verification** | Verified by/at, closed by/at |
| **Checklist** | Template, snapshot, filled values |
| **Audit** | Created by, created/updated timestamps |

**Typical status journey (org-configurable):** draft → assigned → accepted → started / in progress → waiting material / waiting shutdown / on hold / rework → completed → verified → closed.

---

## 8. Preventive maintenance (PM)

| Table | What data we have |
|-------|-------------------|
| **`pm_plans`** | Plan number/name; placement (department, location, area, equipment); activity type; work center; priority; status; calendar and/or meter schedule (every N, unit, weekdays, custom interval, start/end, grace, generate-before, next due, last generated); reading interval / last reading / whichever-comes-first; checklist; contractor vendor; estimated labour/duration; tools/skills; audit fields |
| **`pm_activity_types`** | Activity type master (inspection, calibration, etc.): name, description, system flag, sort |
| **`pm_plan_technicians`** | Employees assigned to a plan |
| **`pm_plan_audit`** | Plan change history (previous/new JSON, remarks) |
| **`pm_plan_daily_sequences`** | Daily plan-number counters |

**What this means:** PM plans generate scheduled work orders (`source_type = preventive_maintenance`, often numbered as SCWO). Plan data answers “what should recur”; WO data answers “what was executed.”

---

## 9. Warranties

| Table | What data we have |
|-------|-------------------|
| **`warranties`** | Header: serial (WM/YYYY/#### style), purchase date, make, PO/invoice numbers and dates, warranty start/end, period months, expiry notification days, vendor (text + vendor master link), contact name/phone/email, creator |
| **`warranty_items`** | Lines: product, model/part, value, remarks, serial, linked equipment + hierarchy, per-line commercial/warranty dates, **responsible employee**, reminder mode/frequency/next/last sent |
| **`warranty_documents`** | File attachments (label, path, size, type, optional line number) |
| **`warranty_expiry_alerts`** | Dedup keys for expiry notifications already sent |

**Computed coverage buckets (not stored as a single status column):** in warranty / expiring soon / out of warranty.

---

## 10. Tasks and follow-ups

| Table | What data we have |
|-------|-------------------|
| **`tasks`** | Task number, title, short/detailed description, visibility (self/team/department/location), type (one-time/recurring), status/priority/category, vendor, schedule (start/due dates and times, completed at), department/location, recurrence links, follow-up / next action / completion remarks |
| **`task_statuses`** | Status master (name, color, terminal flag) |
| **`task_priorities`** | Priority master (name, icon, color) |
| **`task_categories`** | Category master |
| **`task_tags`** / **`task_tag_assignments`** | Tags and assignments |
| **`task_assignees`** | Assignees (employee) |
| **`task_recurrence`** | Recurrence rules on template tasks |
| **`task_reminders`** | Reminder schedule / sent time |
| **`task_attachments`** | Files |
| **`task_links`** | URL links |
| **`task_comments`** | Threaded comments / mentions |
| **`task_activities`** | Field-level activity log |
| **`task_references`** | Links to related records (work order, equipment, etc.) |
| **`task_sequences`** | Org-wide task number counter |

---

## 11. Vendors

| Table | What data we have |
|-------|-------------------|
| **`vendors`** | Vendor code, name, contact person, mobile, email, address, GSTIN, PAN, bank details (account, bank, IFSC, branch), active flag |

Used from warranties, PM contractors, work-order vendor fields, and tasks.

---

## 12. Checklists

| Table | What data we have |
|-------|-------------------|
| **`checklist_templates`** | Named checklist definitions: version, active, module key, linked form IDs |
| **`checklist_template_sections`** | Sections inside a template |
| **`checklist_template_fields`** | Fields: type, options, required, sort |

Filled checklist **snapshots and values** are stored on the related WR / WO / PM records (not only in the template tables).

---

## 13. Forms, statuses, and UI configuration

| Table | What data we have |
|-------|-------------------|
| **`org_form_layouts`** | Per-org form layout JSON by form ID |
| **`org_form_field_values`** | Dynamic field values on records |
| **`org_form_field_options`** | Overridden option lists for form fields |
| **`org_form_skips`** | Hidden/skipped sections or fields |
| **`org_statuses`** | Configurable statuses for work request / work order / PM plan (key, name, color, terminal, system, sort) |
| **`org_status_phase_maps`** | Maps status keys → UI phases (open / in progress / waiting / done / closed, plus task & warranty phases) |
| **`org_table_column_defaults`** | Saved list-column preferences per table UI |
| **`org_text_field_limits`** | Max length overrides for text fields |

---

## 14. Reports (artifacts and artifacts)

| Table | What data we have |
|-------|-------------------|
| **`report_custom_reports`** | Saved custom reports: name, report key, column set, optional location |
| **`report_schedules`** | Email schedules: report key, emails, frequency, send hours/weekdays/month day, date window, columns, email body, next/last run, errors |
| **`report_ready_reports`** | Generated artifacts: filters, columns, row count, truncated flag, PDF/XLSX storage paths, creator |

Report **content** itself is computed from operational tables (WO, WR, equipment, etc.); these tables store preferences and outputs.

---

## 15. Support tickets

| Table | What data we have |
|-------|-------------------|
| **`support_tickets`** | Ticket number, subject, description, category, priority, status, related module, asset ref, creator, assignee, SLA due / first-response clocks, resolved/closed times, rating |
| **`support_ticket_messages`** | Conversation thread (visibility, author, body, attachments) |
| **`support_ticket_events`** | Ticket event lines |
| **`support_ticket_counters`** | Global next ticket number |
| **`support_sla_policies`** | Per-priority SLA minutes / labels |
| **`support_sla_settings`** | Org/singleton SLA behaviour (pause, auto-close, business hours label) |

---

## 16. Platform (SaaS / super-admin)

| Table | What data we have |
|-------|-------------------|
| **`platform_plans`** | Billable plan definitions |
| **`platform_subscriptions`** | Subscription orders (status, signup JSON, welcome sent) |
| **`platform_integrations`** | Global integration toggles and config JSON |
| **`platform_form_defaults`** | Super-admin default form layouts/catalogs |
| **`platform_hierarchy_defaults`** | Default equipment hierarchy catalog JSON |

---

## 17. How the main data connects

```mermaid
flowchart TD
  org[organizations]
  loc[org_locations]
  dept[departments]
  area[areas]
  emp[org_employees]
  eq[equipment]
  wr[work_requests]
  wo[manual_work_orders]
  logs[work_order_daily_logs]
  pm[pm_plans]
  meter[equipment_meter_readings]
  war[warranties]
  warItem[warranty_items]
  vendors[vendors]
  tasks[tasks]

  org --> loc
  org --> dept
  org --> emp
  org --> eq
  loc --> area
  loc --> eq
  dept --> wr
  dept --> wo
  dept --> pm
  eq --> wr
  eq --> wo
  eq --> pm
  eq --> meter
  eq --> warItem
  wr -->|"optional 1:1"| wo
  pm -->|"generates scheduled WO"| wo
  wo --> logs
  vendors --> war
  vendors --> pm
  vendors --> wo
  war --> warItem
  emp --> wo
  emp --> tasks
```

---

## 18. What we do **not** store (important gaps)

| Missing domain | Implication |
|----------------|-------------|
| **Spare-parts / stockroom inventory** | No stock balance, bin location, or issue/return ledger. Materials appear only as free-form lines on daily logs / WO narrative. |
| **BOM / bill of materials** | No structured parts list per asset. |
| **Financial GL / accounting** | Vendor expense on WO is operational, not a full finance ledger. |
| **Live designations / department-head tables** | Earlier designation and department-head tables were dropped; head-of-location remains on `org_locations`. |

---

## 19. Quick “what data answers what”

| Business question | Primary data |
|-------------------|--------------|
| Where is the plant / org structure? | `organizations`, `org_locations`, `departments`, `areas` |
| Who works here and what can they do? | `org_employees`, `org_access_roles`, permissions |
| What assets exist? | `equipment` + `equipment_fields` / `equipment_values` |
| What work was requested? | `work_requests` |
| What work was executed? | `manual_work_orders` + assignees + daily logs |
| What preventive work is planned? | `pm_plans` (+ generated scheduled WOs) |
| What are the meter / running hours? | `equipment_meter_readings`, `equipment_manual_running_hours` |
| What is under warranty? | `warranties` + `warranty_items` |
| What follow-ups exist outside WOs? | `tasks` (+ children) |
| Who are contractors/suppliers? | `vendors` |
| How are forms/statuses customized? | `org_form_*`, `org_statuses`, phase maps |
| What reports were saved/scheduled/generated? | `report_*` tables |

---

## 20. Source of truth

| Source | Role |
|--------|------|
| [`supabase.sql`](../supabase.sql) | Thin bootstrap (orgs, profiles, invites, demo plants/WOs) |
| [`supabase-patches/`](../supabase-patches/) | Production CMMS schema (apply in order via `_patch-index.sql`) |

This inventory describes **schema capability** (what kinds of data the product can hold). Actual row counts and filled fields depend on each organization’s usage.
