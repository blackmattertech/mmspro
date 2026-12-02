# MMSPro Predefined Reports Catalog

**Audience:** Plant / maintenance / reliability leadership, CMMS admins, and operations planners  
**Scope:** Meaningful predefined reports grounded in the live MMSPro data model  
**Status legend:**

| Label | Meaning |
|-------|---------|
| **Available today** | Exists in the report catalog and can be run, exported (PDF/XLSX), scheduled, or saved as Ready |
| **Partial / hidden** | Server or data exists, but the Report Builder UI does not fully expose it, or the catalog key is easy to misread |
| **Recommended to add** | Data already exists in the product; a first-class predefined report would unlock clear organizational value |

---

## 1. Purpose and how to use this document

### What a predefined report is in MMSPro

A predefined report is a **catalog key** (for example `logs`, `plant-wise`, `overdue`) that:

1. Loads a fixed row grain and column set from operational tables  
2. Applies filters (date window, plant/location, asset, status, people, etc.)  
3. Returns rows + KPI tiles in the Report Builder  
4. Can be exported as **PDF** and **XLSX**, emailed (**Send**), stored under **Report Ready**, or emailed on a **schedule**

Custom reports are saved column/layout preferences on top of these keys. They do not invent new data models.

### How this differs from Dashboard and Reliability Analysis

| Capability | Role |
|------------|------|
| **Dashboard** | Live status counts and charts (WR / WO / PM / warranty / assets). Snapshot for the home screen—not a printable period report. |
| **Reliability Analysis** | Plant/asset MTBF, MTTR, reliability %, running hours (meter or manual). Analytical workbook, separate from Report Builder. |
| **Predefined reports** | Filterable, exportable, schedulable tabular evidence for reviews, audits, handovers, and leadership packs. |

Use this document to decide **which reports the organization should run regularly**, which ones already exist, and which high-value reports the data supports but are not yet first-class catalog types.

---

## 2. Data foundation — what the organization can measure

Production CMMS data lives in Supabase patches. Ignore the thin bootstrap tables `plants` and `work_orders`; operational work uses **`org_locations`** (plant) and **`manual_work_orders`**.

### Organizational hierarchy

```
Organization
  └─ Location (org_locations)     ← “Plant” in reports
       └─ Department
            └─ Area (optional placement)
                 └─ Equipment (asset register)
```

Cross-cutting masters: work centers, UOMs, vendors, employees, designations, access roles, checklists, org-configurable statuses.

### Core reporting graph

```mermaid
flowchart TD
  orgLoc[org_locations plant]
  dept[departments]
  area[areas]
  eq[equipment]
  wr[work_requests]
  wo[manual_work_orders]
  logs[work_order_daily_logs]
  pm[pm_plans]
  meter[equipment_meter_readings]
  hours[equipment_manual_running_hours]
  war[warranties]
  warItem[warranty_items]
  tasks[tasks]
  vendors[vendors]

  orgLoc --> dept
  orgLoc --> area
  orgLoc --> eq
  dept --> wr
  dept --> wo
  dept --> pm
  eq --> wr
  eq --> wo
  eq --> pm
  eq --> meter
  eq --> hours
  eq --> warItem
  wr -->|"1:1 optional"| wo
  pm -->|"generates SCWO"| wo
  wo --> logs
  vendors --> war
  vendors --> pm
  vendors --> wo
  war --> warItem
```

### Domains and the questions they answer

| Domain | Primary tables | What you can understand |
|--------|----------------|-------------------------|
| **Work requests** | `work_requests`, timeline | Demand, inter/intra-dept flow (Order From / Order To), approval backlog, breakdown flags, conversion to WO |
| **Work orders** | `manual_work_orders`, assignees, timeline, audit | Execution status, priority, planning dates, permits, breakdown hours, vendor spend, progress, source (WR / PM / manual / breakdown) |
| **Daily logs** | `work_order_daily_logs` | Day-by-day labour, materials (JSON lines), hours, work done, RCA, lessons learned |
| **PM** | `pm_plans`, activity types, technicians | Calendar / meter / both schedules, next due, active vs overdue plans, generated scheduled WOs |
| **Meters** | `equipment_meter_readings`, equipment meter fields | Face vs cumulative reading, resets, who logged, reading compliance |
| **Reliability inputs** | meters + `equipment_manual_running_hours` + breakdown WOs | Running hours, MTBF/MTTR (via Reliability Analysis) |
| **Assets** | `equipment`, dynamic catalog fields/values | Register, placement, active flag, meter requirement, last reading |
| **Warranty** | `warranties`, `warranty_items`, documents, alerts | Coverage windows, serials, responsible person, linked assets, expiry risk |
| **Tasks** | `tasks`, assignees, recurrence | Follow-ups outside the WO pipeline |
| **People / access** | `org_employees`, roles, permissions | Workload, accountability, location-scoped access |
| **Support** | `support_tickets`, SLA tables | Product support tickets (org module)—not plant maintenance tickets |

### Important data gap

There is **no stockroom / BOM / spare-parts inventory ledger**. Material consumption appears only as **free-form JSON on daily logs**. You can report consumption *as recorded*, not stock balance, reorder point, or issued-vs-available.

Statuses for WR, WO, PM, tasks, and warranty phase maps are **org-configurable**. Counts and “open / done” buckets should be interpreted through the organization’s status and phase maps.

---

## 3. Reports available today

Source of truth: `server/lib/reportConstants.js` + builders in `server/lib/reportService.js`.

### 3.1 Interactive Report Builder (primary set)

#### Work Orders (`logs`)

| | |
|--|--|
| **Status** | Available today |
| **Row meaning** | One work order |
| **Primary tables** | `manual_work_orders`, linked WR, daily-log rollups |
| **Useful filters** | Date (`created_at`), plant, search, order type, Order From/To, equipment, catalog fields, priority, status, job nature, created/reported/assigned people |
| **Typical KPIs** | Totals and status tallies for the filtered WO set |
| **Importance** | **Critical.** Single source of truth for corrective and mixed maintenance execution in a period. |
| **Who uses it** | Maintenance managers, supervisors, planners, auditors |

Use for period reviews, permit/breakdown evidence, labour/vendor fields on the WO, and execution narrative (RCA, action taken, lessons).

---

#### Work Requests (`work-requests`)

| | |
|--|--|
| **Status** | Available today |
| **Row meaning** | One work request (drafts excluded) |
| **Primary tables** | `work_requests` (+ equipment/dept placement) |
| **Useful filters** | Request date, plant (via dept/equipment), Order From/To, equipment, priority, status, job nature, reported by |
| **Typical KPIs** | Total, open, approved, converted, rejected/cancelled |
| **Importance** | **High.** Shows demand, approval friction, and inter-department service load before execution. |
| **Who uses it** | Department heads, WR approvers, planners |

---

#### Scheduled Work Order Reports (`pm-plans`)

| | |
|--|--|
| **Status** | Available today — **name is easy to misread** |
| **Row meaning** | One **scheduled (PM) work order**, not a PM plan master row |
| **Primary tables** | `manual_work_orders` with scheduled / PM source (SCWO numbering) |
| **Useful filters** | Same family as Work Orders; order type forced to scheduled |
| **Importance** | **High for execution of PM jobs.** Answers “what preventive jobs ran / are open?” |
| **Who uses it** | PM planners, reliability engineers, supervisors |

**Caveat:** This is **not** a PM plan compliance report (active plans, next due, schedule adherence %). Plan-master columns exist in code (`PM_PLAN_COLUMNS` / `buildPmPlanReport`) but the catalog key `pm-plans` currently builds **scheduled WOs**. See Recommended: *PM Plan Compliance*.

---

#### Tasks & Follow-ups (`tasks`)

| | |
|--|--|
| **Status** | Available today |
| **Row meaning** | One task |
| **Primary tables** | `tasks`, assignees, status/priority masters |
| **Useful filters** | Created date, plant, search, priority, status, created by, assigned to |
| **Importance** | **Medium–High** where follow-ups are managed outside WOs (vendor chases, CAPA, admin actions). |
| **Who uses it** | Supervisors, department leads |

**Caveat:** Catalog text mentions “created or due”; the date filter uses **`created_at` only**.

---

#### Warranties (`warranties`)

| | |
|--|--|
| **Status** | Available today |
| **Row meaning** | One warranty header-oriented row (commercial / coverage fields) |
| **Primary tables** | `warranties` |
| **Useful filters** | Created date, search, Active / Out of warranty |
| **Importance** | **High for commercial and claims risk.** Complements warranty dashboard buckets. |
| **Who uses it** | Warranty owners, procurement, plant managers |

For line-level serial + responsible person + linked asset detail, prefer enriching toward *Warranty Expiry & Coverage* (recommended) as warranty items grow.

---

#### Assets (`equipment`)

| | |
|--|--|
| **Status** | Available today |
| **Row meaning** | One asset |
| **Primary tables** | `equipment` (+ catalog field columns when configured) |
| **Useful filters** | Created date, plant, equipment, catalog, search |
| **Importance** | **High as a register extract** (active/inactive, meter flags, last reading). |
| **Who uses it** | Asset masters owners, planners, reliability |

**Caveat:** About text says “created or updated”; filter uses **`created_at` only**.

---

#### Plant Wise Report (`plant-wise`)

| | |
|--|--|
| **Status** | Available today |
| **Row meaning** | One plant (`org_locations`) with period totals |
| **Primary tables** | Locations + open/period WOs + daily logs + PM overdue signals |
| **Columns / KPIs** | Open WOs, in progress, completed, overdue WOs, breakdown hours, open/closed logs, labour, material lines, PM overdue; some KPIs show previous-period delta |
| **Importance** | **Critical for multi-plant leadership.** One page to compare sites. |
| **Who uses it** | Plant heads, COO / maintenance head, weekly ops review |

**Caveat:** Previous-period deltas for some open/overdue style KPIs are **approximate** (not a full historical reconstruction of open backlog).

---

#### Overdue Workorders (`overdue`)

| | |
|--|--|
| **Status** | Available today |
| **Row meaning** | One open work order past its due date |
| **Primary tables** | Open `manual_work_orders` |
| **Due date logic** | `planned_end_at` → else `scheduled_at` → else `planned_start_at` |
| **Typical KPIs** | Overdue count, average aging days, high/urgent count, oldest aging |
| **Importance** | **Critical for daily control.** Oldest-first aging drives escalation. |
| **Who uses it** | Shift supervisors, maintenance managers |

---

### 3.2 Implemented but not in the interactive type list

#### Meter Reading (`meter-readings`)

| | |
|--|--|
| **Status** | **Partial / hidden** — builder exists; not in interactive Report Builder type options |
| **Row meaning** | One meter reading |
| **Primary tables** | `equipment_meter_readings` + equipment / plant / logger |
| **Columns** | Reading time, face reading, cumulative, reset flag, asset, plant, logged by |
| **Importance** | **High** for meter-based PM and reliability honesty. |
| **Who uses it** | Logbook owners, reliability, PM planners |

**Action for the org:** Treat as available via API/schedules where wired; prioritize exposing it in the Builder and adding a *compliance* (missing readings) view—see Recommended.

---

### 3.3 Legacy daily-log catalog keys

| Key | Title | Status |
|-----|-------|--------|
| `daily-logs` | Daily Logs | Legacy — UI redirects to Report Builder; API / custom / schedules may still use the key |
| `open-logs` | Open Logs | Same |
| `completed-logs` | Completed Logs | Same |

| | |
|--|--|
| **Row meaning** | One daily log day on a work order |
| **Primary tables** | `work_order_daily_logs` + WO context |
| **Importance** | **High for labour, materials, and knowledge capture** (RCA, lessons). Value still lives in WO unified columns and recommended labour/RCA reports. |
| **Who uses it** | Supervisors, cost controllers, quality / learning reviews |

---

### 3.4 Catalog quirks (read before trusting numbers)

1. **`pm-plans` = scheduled WOs**, not PM plan masters.  
2. **Equipment / tasks date windows** filter on `created_at` only.  
3. **Plant-wise period comparisons** for some backlog KPIs are approximate.  
4. **WR plant** is derived from departments / equipment, not a first-class `location_id` on every request.  
5. **Materials** are narrative/JSON lines—not inventory stock.  
6. **Status labels** follow org configuration; compare plants only after aligning phase maps.

---

## 4. Recommended predefined reports

Reports below are prioritized for maintenance organizations. Each notes whether it is already covered, needs UI enablement only, or needs a new builder.

### Priority guide

| Priority | Intent |
|----------|--------|
| **P0** | Run weekly (or daily); directly affects safety, uptime, or backlog control |
| **P1** | Run monthly; drives reliability, cost, warranty, and planning quality |
| **P2** | Governance / secondary modules; enable when the process is mature |

---

### Operations and backlog

#### 1. Work Order Backlog & Aging — **P0**

| | |
|--|--|
| **Business question** | How large is the open backlog, and how old is it by plant, department, priority, and status—not only past-due jobs? |
| **Grain** | One open WO, with age band from created or planned start (e.g. 0–3 / 4–7 / 8–14 / 15–30 / 30+ days) |
| **Source** | `manual_work_orders`, assignees, locations, departments |
| **Key metrics** | Open count by age band, priority mix, waiting vs in-progress mix |
| **Coverage** | **Partial today** via Work Orders + Overdue. Needs **new builder** (or saved views) for age bands on all open work. |

#### 2. Breakdown / Corrective Work Summary — **P0**

| | |
|--|--|
| **Business question** | Where did assets fail, for how long, and what was the corrective load this period? |
| **Grain** | One breakdown WR and/or WO (`is_breakdown`, breakdown start/end/hours) |
| **Source** | `work_requests.is_breakdown`, `manual_work_orders` breakdown fields |
| **Key metrics** | Breakdown count, total downtime hours, top assets/plants, MTTR proxy |
| **Coverage** | **Partial** — filterable on WO/WR reports. Needs **new builder** for a dedicated downtime pack. |

#### 3. Waiting / Hold Analysis — **P0**

| | |
|--|--|
| **Business question** | What is stuck on material, shutdown, hold, or rework—and for how long? |
| **Grain** | One WO in `waiting_material` / `waiting_shutdown` / `on_hold` / `returned_rework` |
| **Source** | `manual_work_orders.status` (+ timeline for duration if needed) |
| **Key metrics** | Count by wait reason, average days waiting, plant/dept concentration |
| **Coverage** | **Recommended to add** (status filter on WO report is a weak substitute). |

#### 4. Department Performance (Order From / Order To) — **P0**

| | |
|--|--|
| **Business question** | Which departments generate demand vs which execute? Where is cycle time slow? |
| **Grain** | Aggregation by Order From department × Order To department (or one row per WR/WO with both) |
| **Source** | `work_requests`, `manual_work_orders` department fields |
| **Key metrics** | Volume, approval/conversion rate, time to approve, time to close |
| **Coverage** | **Partial** via WR/WO columns. Needs **new builder** for matrix / cycle-time KPIs. |

---

### Planning and PM

#### 5. PM Plan Compliance — **P0**

| | |
|--|--|
| **Business question** | Are PM plans active, overdue, and generating completed work on schedule? |
| **Grain** | One `pm_plans` row |
| **Source** | `pm_plans`, activity types, technicians; join to SCWOs via `pm_plan_id` |
| **Key metrics** | Active / inactive / overdue plans, next due, schedule type, % SCWO completed on time |
| **Coverage** | **Recommended to add** — plan-master builder exists in code but is not what `pm-plans` catalog key returns today. |

#### 6. PM Schedule Adherence — **P0 / P1**

| | |
|--|--|
| **Business question** | Of scheduled WOs due in the period, how many completed on time, late, or still open/missed? |
| **Grain** | One scheduled WO |
| **Source** | Scheduled `manual_work_orders`, due/planned dates, terminal statuses |
| **Key metrics** | On-time %, late %, open past due %, by plant/activity |
| **Coverage** | **Partial** via Scheduled WO report + Overdue. Needs **new builder** for adherence %. |

#### 7. Meter Reading Compliance — **P0 / P1**

| | |
|--|--|
| **Business question** | Which meter-required assets missed readings in the period? |
| **Grain** | One asset (gap list) and/or one reading (log extract) |
| **Source** | `equipment.reading_required`, `equipment_meter_readings`, last reading timestamps |
| **Key metrics** | % assets with ≥1 reading, stale meters, reset events |
| **Coverage** | Reading extract = **UI enablement** of `meter-readings`. Gap/compliance view = **new builder**. |

---

### Reliability and asset health

#### 8. Reliability Summary (MTBF / MTTR / Availability) — **P0 / P1**

| | |
|--|--|
| **Business question** | How reliable are plants and critical assets over the period? |
| **Grain** | One plant or one asset |
| **Source** | Reliability Analysis (`reliabilityService` / shared metrics): meters or manual running hours + failure/repair intervals |
| **Key metrics** | MTBF, MTTR, reliability %, running hours |
| **Coverage** | **Exists as module**, not as Report Builder predefined key. **Recommended to add** as exportable/schedulable predefined report wrapping the same metrics. |

#### 9. Bad Actor / Repeat Failure — **P1**

| | |
|--|--|
| **Business question** | Which assets drive the most breakdowns or downtime? |
| **Grain** | One asset ranked by failure count / downtime hours |
| **Source** | Breakdown WOs / WRs grouped by `equipment_id` |
| **Key metrics** | Failure count, total breakdown hours, open WO on asset |
| **Coverage** | **Recommended to add**. |

#### 10. Running Hours vs Maintenance Intensity — **P1**

| | |
|--|--|
| **Business question** | Is maintenance effort proportional to operating hours? |
| **Grain** | One asset |
| **Source** | Meter cumulative / `equipment_manual_running_hours` + WO counts in period |
| **Key metrics** | Hours run, WO count, hours per WO, PM vs corrective mix |
| **Coverage** | **Recommended to add**. |

---

### Warranty and commercial risk

#### 11. Warranty Expiry & Coverage — **P1**

| | |
|--|--|
| **Business question** | What is in warranty, expiring soon, or out of warranty—with owner and linked asset? |
| **Grain** | One `warranty_items` line (preferred) or warranty header |
| **Source** | `warranties`, `warranty_items` (serial, `responsible_employee_id`, `equipment_id`), alert rules |
| **Key metrics** | Bucket counts, days to expiry, responsible person coverage |
| **Coverage** | **Partial** via Warranties report + dashboard. Line-level expiry pack = **new / enriched builder**. |

#### 12. Vendor Performance — **P1**

| | |
|--|--|
| **Business question** | Which vendors carry WO/PM/warranty load, and how often are their jobs late? |
| **Grain** | One vendor with period aggregates |
| **Source** | `vendors` linked from WO `vendor_id`, PM contractor, warranties |
| **Key metrics** | Job volume, completed, overdue, expense where captured |
| **Coverage** | **Recommended to add**. |

---

### Labour, materials, execution quality

#### 13. Labour & Materials Consumption — **P1**

| | |
|--|--|
| **Business question** | Where did labour hours and material lines go by plant, asset, and WO? |
| **Grain** | One daily log or rolled-up WO/plant |
| **Source** | `work_order_daily_logs` (hours, labour, materials JSON) |
| **Key metrics** | Total hours, labour entries, material line counts (not stock value) |
| **Coverage** | **Partial** via legacy log keys and WO columns. Needs **first-class builder** again in the interactive catalog. |

#### 14. Root Cause / Lessons Learned Digest — **P1**

| | |
|--|--|
| **Business question** | Are closed jobs capturing RCA, action taken, and lessons—and what do they say? |
| **Grain** | One closed daily log or closed WO with narrative fields |
| **Source** | Log/WO fields: `root_cause`, `action_taken`, `lessons_learned`, etc. |
| **Key metrics** | % jobs with RCA filled, searchable digest for learning reviews |
| **Coverage** | Fields exist on WO/log reports. Dedicated quality digest = **recommended to add**. |

---

### People and governance

#### 15. Technician Workload — **P2**

| | |
|--|--|
| **Business question** | Who is overloaded or idle across open and completed work? |
| **Grain** | One employee / assignee |
| **Source** | `manual_work_order_assignees`, WO statuses |
| **Coverage** | **Recommended to add** (assignee filter on WO is a weak substitute). |

#### 16. Approval Cycle Time — **P2**

| | |
|--|--|
| **Business question** | How long from WR submit → approve → WO generated? |
| **Grain** | One WR (with timestamps from timeline) |
| **Source** | `work_requests`, `work_request_timeline`, linked WO |
| **Coverage** | **Recommended to add**. |

#### 17. Checklist Completion — **P2**

| | |
|--|--|
| **Business question** | Are WR / WO / PM checklists actually completed? |
| **Grain** | One record with checklist snapshot completion % |
| **Source** | Checklist templates + denormalized checklist fields on WR/WO/PM |
| **Coverage** | **Recommended to add**. |

#### 18. Support Ticket SLA — **P2**

| | |
|--|--|
| **Business question** | Are product support tickets meeting SLA? |
| **Grain** | One support ticket |
| **Source** | `support_tickets`, SLA policies |
| **Coverage** | Only if Support module is enabled. **Recommended to add** for that audience—not a plant maintenance report. |

---

### Coverage summary

| # | Recommended report | Priority | Vs product today |
|---|--------------------|----------|------------------|
| 1 | WO Backlog & Aging | P0 | New builder (Overdue is subset) |
| 2 | Breakdown / Corrective Summary | P0 | New builder (filters partial) |
| 3 | Waiting / Hold Analysis | P0 | New builder |
| 4 | Department Performance | P0 | New builder (columns partial) |
| 5 | PM Plan Compliance | P0 | Wire plan-master builder to catalog |
| 6 | PM Schedule Adherence | P0/P1 | New builder on scheduled WOs |
| 7 | Meter Reading Compliance | P0/P1 | Enable UI + gap builder |
| 8 | Reliability Summary | P0/P1 | Wrap Reliability Analysis as report |
| 9 | Bad Actor / Repeat Failure | P1 | New builder |
| 10 | Running Hours vs Intensity | P1 | New builder |
| 11 | Warranty Expiry & Coverage | P1 | Enrich warranties to line level |
| 12 | Vendor Performance | P1 | New builder |
| 13 | Labour & Materials | P1 | Restore first-class log rollup |
| 14 | RCA / Lessons Digest | P1 | New builder on existing fields |
| 15 | Technician Workload | P2 | New builder |
| 16 | Approval Cycle Time | P2 | New builder |
| 17 | Checklist Completion | P2 | New builder |
| 18 | Support Ticket SLA | P2 | Optional module |

---

## 5. Suggested reporting pack for leadership

### Daily (shift / maintenance control room)

| Report | Why |
|--------|-----|
| Overdue Workorders | Escalate oldest and high-priority past-due jobs |
| Waiting / Hold (when available); until then WO filtered to waiting statuses | Unblock material / shutdown bottlenecks |
| Open backlog snapshot (Plant Wise open + Overdue) | Site control numbers for the day |

**Audience:** Supervisors, planners on duty.

### Weekly (plant / maintenance meeting)

| Report | Why |
|--------|-----|
| Plant Wise | Compare sites on open, completed, breakdown hours, PM overdue |
| Work Orders (period) | Execution volume and narrative |
| Scheduled WO / PM adherence | Preventive work discipline |
| Meter Reading (+ compliance when available) | Data quality for meter-based PM |
| Work Requests | Demand and approval backlog |
| Department From/To performance (when available) | Inter-dept service health |

**Audience:** Plant head, maintenance manager, department heads.

### Monthly (reliability / management review)

| Report | Why |
|--------|-----|
| Reliability Summary (MTBF/MTTR) | Asset health trend |
| Bad Actor / Repeat Failure | Focus capital and RCA effort |
| Breakdown / Corrective Summary | Downtime story of the month |
| Warranty Expiry & Coverage | Claims and commercial risk |
| Labour & Materials Consumption | Effort and consumables as recorded |
| PM Plan Compliance | Planning system health |
| Assets register extract (delta / inactive review) | Master data hygiene |
| Vendor Performance | Contractor accountability |

**Audience:** Reliability engineer, maintenance head, procurement/warranty owner, leadership.

### Cadence tips

- Prefer **Report Ready** for locked monthly packs (immutable PDF/XLSX snapshot).  
- Prefer **Schedules** for daily/weekly email to a fixed distribution list.  
- Align date windows (last 7 days vs month-to-date) across plants before comparing.  
- Keep one **plant filter** per review when discussing a single site; use Plant Wise for cross-site.

---

## 6. Appendix

### A. Entity → primary tables (quick reference)

| Reporting entity | Tables |
|------------------|--------|
| Plant | `org_locations` |
| Department | `departments`, `department_location_heads` |
| Area | `areas` |
| Asset | `equipment`, `equipment_fields` / `equipment_values`, `asset_fields` |
| Work request | `work_requests`, `work_request_timeline` |
| Work order | `manual_work_orders`, `manual_work_order_assignees`, `work_order_timeline`, `work_order_audit_log` |
| Daily log | `work_order_daily_logs` |
| PM plan | `pm_plans`, `pm_activity_types`, `pm_plan_technicians` |
| Meter reading | `equipment_meter_readings` |
| Manual running hours | `equipment_manual_running_hours` |
| Warranty | `warranties`, `warranty_items`, `warranty_documents`, `warranty_expiry_alerts` |
| Task | `tasks`, `task_assignees`, related task_* tables |
| Vendor | `vendors` |
| Employee | `org_employees`, `profiles` |
| Checklist | `checklist_templates` (+ sections/fields); snapshots on WR/WO/PM |
| Support | `support_tickets` (+ messages/SLA) |
| Report artifacts | `report_custom_reports`, `report_schedules`, `report_ready_reports` |

### B. Delivery capabilities (already in product)

| Capability | Behavior |
|------------|----------|
| **Report Builder** | Interactive filters, KPIs, column selection |
| **PDF / XLSX export** | On-demand download |
| **Send now** | Email current report |
| **Schedules** | Frequencies from daily through yearly (including twice-daily, biweekly, quarterly, half-yearly); optional email body |
| **Custom reports** | Named saved report key + columns (+ optional location) |
| **Report Ready** | Explicit Generate stores PDF/XLSX artifact (filters/columns/row count); download later |

UI row caps (approx.): **500** in interactive view; exports up to **10,000** rows (truncated flagged when the UI hits the cap).

### C. Existing catalog keys (complete list)

```
logs, work-requests, pm-plans, meter-readings, tasks, warranties, equipment,
daily-logs, open-logs, completed-logs, plant-wise, overdue
```

### D. Interpretation limitations

1. **No spares inventory** — cannot report stockouts or store valuation from CMMS tables alone.  
2. **WR location is derived** — plant filters on requests follow department/equipment placement.  
3. **Org-configurable statuses** — “open/completed” meaning can differ by tenant; use phase maps consistently.  
4. **PM catalog naming** — `pm-plans` today means scheduled WOs.  
5. **Materials quality** depends on how thoroughly technicians fill daily logs.  
6. **Reliability metrics** belong with consistent meter or manual hours practice; mixed methods per asset should be understood before comparing sites.

### E. Related product surfaces (not predefined reports)

| Surface | Path / module |
|---------|----------------|
| Home Dashboard | Dashboard module — live counts/charts |
| Reliability Analysis | `/reliability-analysis` — MTBF/MTTR workbook |
| Logbook | Meter reading entry UI |
| Warranty Manager | In warranty / expiring / out of warranty tabs |
| List Excel exports | Per-list `.xlsx` exports (not the report catalog) |

---

## 7. Bottom line for the organization

**Run every week without waiting for new development:**

1. Plant Wise  
2. Overdue Workorders  
3. Work Orders (period)  
4. Work Requests (period)  
5. Scheduled Work Orders (`pm-plans` key — treat as SCWO execution, not plan compliance)  
6. Warranties (plus Warranty Manager tabs for expiry buckets)  
7. Assets (register hygiene)

**Enable or build next (highest ROI on data you already store):**

1. Meter readings in the Builder + reading compliance  
2. True PM plan compliance + schedule adherence  
3. Backlog aging and waiting/hold analysis  
4. Reliability summary as a schedulable report  
5. Breakdown / bad-actor pack  
6. Labour & materials rollup and RCA digest  

That set turns MMSPro from an operational system of record into a **decision system**—site health, preventive discipline, downtime, commercial warranty risk, and workforce bottlenecks—without inventing data the product does not already capture.
