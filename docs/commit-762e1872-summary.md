# Executive Summary: Commit 762e1872 "feedback fixes"

**Date:** 29 Nov 2026, 22:52 IST
**Parent:** `3a2c165d` (reliability calculator, 26 Nov 2026)
**Size:** 302 files changed, about 13.9k lines added and 27.9k removed. About 24k of those files are `client/node_modules` (see [Housekeeping](#housekeeping)).

This commit gathers the round of user feedback across the app. The largest single item is the Excel export work, which has its own detailed write-up in [excel-export-summary.md](./excel-export-summary.md).

---

## Highlights

1. **Excel exports everywhere.** Every list export and report now produces a formatted `.xlsx` (replacing CSV). The browser export no longer ships ExcelJS, which removes about 939 KB from the client bundle.
2. **Warranty overhaul.** Each warranty line has a serial number and a required responsible person. Expiry alerts go to that person. "Expired" is merged into "Out of warranty".
3. **Reliability Calculator became Reliability Analysis**, with a new asset hierarchy picker.
4. **Navigation simplified.** Configuration Import and Export pages were removed, and import/export now live on each table.
5. **Work order visibility and counts** were corrected for Order To departments and org admins, and counts are now computed in SQL.
6. **Global error dialog** shows form and page errors in one consistent modal.
7. **Filters, forms and PDFs** were improved (column filters, layout-bound fields, checklist pages in PDFs).

---

## Database changes (apply in this order)

| Patch | Purpose |
|---|---|
| `140-equipment-manual-running-hours.sql` | Comment wording only (now refers to Reliability Analysis) |
| `141-warranty-rules.sql` | Adds `serial_number` and `responsible_employee_id` to `warranty_items`. Remaps `expired` status to `out_of_warranty` for warranty status maps. |
| `142-vendor-currency-inr.sql` | Work order vendor currency now defaults to `INR` (was `USD`) |
| `142-wo-tab-counts-and-order-to-flow.sql` | Work order visibility for Org Admins across Order To departments. Unassigned scope limited to active, non-terminal work orders. Draft excluded from status counts. New SQL count functions for Unassigned, Assigned to Me, and Manual work orders. |

`_patch-index.sql` was updated to list 141 and 142.

**Deploy note:** 141 and 142 must run before the new server code goes live. The warranty code reads the new columns, and the work order counts call the new functions.

---

## Area by area

### Excel and CSV exports
- All list exports return `.xlsx` through a shared layout (`shared/excelLayout.js`). Short columns auto-fit, long text wraps, headers are bold on grey and frozen, and rich-text tags are stripped.
- Reports produce a formatted `.xlsx` alongside the PDF. Download, email attachment and scheduled reports all support it.
- Browser-side exports use a small writer (`client/src/lib/miniXlsx.js`, built on `fflate`), lazy-loaded only when an admin export is used.
- Mixed-deploy safety: old `export=csv` parameters and the `/csv` report route still work (the route returns xlsx).
- Removed: `clientCsv.js`, `reportCsv.js`, `csvEscape` and `sendCsv`.

### Warranty
- **Serial number** and **responsible person** are required on every warranty line. Validation lives in `server/lib/warrantyRules.js`, with a 400 error naming the line when a rule fails.
- **Expiry alerts** go to the responsible person (`warrantyExpiryJob.js`). Older records without one fall back to the creator, the linked-asset department, or admins.
- **Status:** "Expired" is now folded into "Out of warranty", both in code (`warrantyService.js`) and in the status maps (patch 141). The old `/expired` URL redirects to `out-of-warranty`.
- Bulk import and the warranty form were updated for the new fields (`warrantyBulkService.js`, `WarrantyForm.jsx`).
- Warranty status and reminder schedule have new tests.

### Reliability
- The **Reliability Calculator** page is replaced by **Reliability Analysis** at `/reliability-analysis`, gated by the `reliability` module.
- Asset selection now uses the same location and department hierarchy picker as the rest of the app (`assetHierarchy`), and loads the equipment catalog for the chosen scope.
- The old "name field" mapping was removed.
- Server: `reliabilityService.js` was reworked, with a new Excel workbook builder.

### Work orders
- **Tabs and counts** use the rules in `workOrderTabVisibility.js` and patch 142. Order From alone no longer grants visibility.
- **Journey view:** a new section journey (`WorkOrderSectionJourney.jsx`, `workOrderJourney.js`) shows the steps of a work order based on its status.
- **Progress:** fallback progress by status is now shared between client and server (`shared/statusProgress.js`).
- **Assignment and progress controls** were reworked (`WorkOrderAssignmentActions.jsx`, `WorkOrderProgressControl.jsx`, `WorkOrderLifecyclePanel.jsx`).
- **Manual work order wizard:** values for layout-driven fields are read and seeded through a shared helper (`manualWorkOrderLayoutValues.js`).

### Work requests
- **Edit rules after submission** (`server/lib/workRequestEditRules.js`): a requester can change a request only while its status is in an editable list and no technician is assigned. Edits are recorded as timeline lines describing the changes.
- **Job nature** determines the breakdown flag (`breakdownFlagForJobNature`). Job nature options are shared between the request form and the assignment dropdown (`jobNatureOptions.js`).
- Form values are centralized in `workRequestFormValues.js`.
- Large service rewrite in `workRequestService.js`, with new tests.

### PM plans and checklists
- PM plan form values are centralized (`pmPlanFormValues.js`). The plan modal and detail modal were updated.
- **Checklist PDFs:** each completed checklist prints as its own page with an item/response table, grouped by section (`recordPdf.js`, with new tests).

### Forms and layouts
- **Layout-bound values:** custom layout inputs can be bound to native fields. The form reads and writes the bound value (`layoutBoundValues.js`).
- **Filled-by actors:** who may fill or approve a form section is resolved in one place (`formFillership.js` on server and client).
- Form builder canvas and panel were refreshed.

### Lists and tables
- **Column filters** support text and number operators (contains, equals, starts with, is empty, between, and so on) through `columnFilter.js` and `ListTableChrome`.
- Import/export buttons sit on each table. The standalone Configuration Import page and the import jobs banner were removed.
- Pagination component updated.

### Errors and feedback
- **Global error dialog** (`AppErrorDialog.jsx`, `appErrorDialog.js`) collects inline error messages from existing error elements and shows them in one modal, with duplicates suppressed.
- Route error boundaries are unchanged.

### Navigation and access
- Assets moved into the main navigation with a clearer path match.
- Old `configuration/import` and `configuration/export` routes redirect to the dashboard.
- Access module mappings were updated (`accessModules.js`, `orgModules.js`).

### Other modules
- **Equipment:** the QR label dialog was reworked (`EquipmentQrLabelsDialog.jsx`).
- **Vendors:** currency handling uses the shared list (`shared/currencies.js`, 57 currencies, default INR).
- **Tasks:** task form and meta settings updated.
- **Support tickets:** create-ticket modal updated. The ticket description is treated as long text in exports.
- **Rich text editor** and **date fields** were refined. Rich text is stripped to plain text in exports.
- **Dashboard and admin pages:** dashboard summary and charts updated, and admin Plans, Reports and Dashboard pages were adjusted.

---

## Tests and verification

| Check | Result (run after the Excel work, same tree) |
|---|---|
| Server `test:unit` | 266 pass |
| Server `npm test` | 252 pass |
| Client `test:unit` | 169 pass |
| Client build | Passes |
| Server build (shared copy and OpenAPI bundle) | Passes |
| Landing build | Passes |

New test files were added for warranty rules and status, work request edit rules and form values, work order tabs and journey, column filters, job nature options, PM plan values, layout-bound values, checklist PDFs, reliability paths and Excel output, and the shared progress and currency modules.

These results cover the whole tree at the time of the last run. I did not run a manual browser test of each feature, so a UI check of the changed screens is still advisable.

---

## Housekeeping

- **`node_modules` is tracked in git.** About 24,000 files under `client/node_modules` and `server/node_modules` were committed, even though `.gitignore` lists `/node_modules`. The tracking was already there before this commit, and this commit changed those files. Recommended fix (not applied): `git rm -r --cached client/node_modules server/node_modules`, then commit.
- **Dependency change:** `exceljs` moved to client dev dependencies and `fflate` was added to dependencies.

## Suggested next steps

1. Apply patches 141 and 142 in the database, then deploy the server.
2. Remove `node_modules` from git tracking.
3. Click through the changed screens: Warranty, Reliability Analysis, Work Orders tabs, Work Request edit, and an Excel export.
4. Consider removing the deprecated `/csv` report alias and the `export=csv` parameter once all clients have updated.
