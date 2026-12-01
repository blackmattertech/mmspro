# Executive Summary: Global Formatted Excel Export

**Commit:** `762e1872` ("feedback fixes", 29 Nov 2026), which follows `3a2c165d`.
**Scope of this document:** the Excel/CSV export work only. That commit also contains other feedback fixes (warranty rules, work request edit rules, currencies, PDF changes). They are not covered here.

## Goal

Every place that exported CSV or Excel now produces one consistent, professionally formatted `.xlsx` file:

- Short-text and dropdown columns auto-fit their width.
- Long-text columns have a fixed width, wrap text, and rows grow to fit the content.
- Column headers are bold on a grey background.
- Alignment, font size and cell formatting are the same across all modules.

## Outcome

| Area | Before | After |
|---|---|---|
| List exports (Work Orders, Requests, Equipment, Vendors, Warranties, UoMs, Tasks, PM, Logbook, Support Tickets, Company) | Unformatted CSV | Formatted `.xlsx` |
| Admin/client-side exports (Users, Organizations, Plans, Roles & Access, Checklists, Dashboard, Reports page) | Client-generated CSV | Formatted `.xlsx` |
| Reports | PDF plus CSV | PDF plus formatted `.xlsx` (download, email, scheduled, "ready" reports) |
| Import templates, import error files, reliability workbook | Separately styled | Same shared formatting |

The Export button tooltip now reads "Export to Excel".

## Formatting standard

All exports follow these rules, defined once in `shared/excelLayout.js`:

- **Header row:** bold Calibri 11, grey fill (`#D9D9D9`), thin borders, frozen, with a filter.
- **Short columns:** auto-fit between 10 and 40 characters wide.
- **Long columns:** fixed width of 50, wrapped, with row height computed from the text length (up to Excel's 409 pt limit). Long columns are detected from an explicit `kind: 'long'` tag, the header name, or text length.
- **Cells:** top-aligned, text left, numbers right.
- **Values:** numbers stay numeric, dates become `DD-MMM-YYYY`, and rich-text HTML is converted to plain text (an issue found in review and fixed).

## How it was built

1. **Shared layout engine** (`shared/excelLayout.js`). It is used by both the server (ExcelJS) and the browser, so the two cannot drift apart.
2. **Server writer** (`server/lib/excelExport.js`). `sendExcel()` replaced `sendCsv()` in all routes.
3. **Reports** (`server/lib/reportXlsx.js`). The report export gets a 3-row title block. Download, email attachment and the ready-reports storage all support xlsx.
4. **Lightweight browser writer** (`client/src/lib/miniXlsx.js`, `clientExcelBytes.js`, `clientExcel.js`). It is built on `fflate`, with no ExcelJS in the browser.
5. **Templates and imports** (`excelTemplate.js`, `importErrorWorkbook.js`, `reliabilityService.js`). They now use the shared formatter.

## Bundle impact

The ~939 KB ExcelJS chunk is gone from the client build. It is replaced by about 14 KB (6 KB gzipped), which loads only when an admin export is used. `exceljs` is now a client dev dependency only, used by tests.

## Compatibility and safety

- **Mixed deploys:** the old `exportCsv` / `export=csv` query parameters still work, and the `/csv` report route is kept as a deprecated alias that returns the xlsx. An older client or server deployed alongside the new one keeps working.
- **Storage:** the `report-ready-assets` bucket restricts MIME types, so xlsx files are uploaded as `application/octet-stream`. Downloads still work for legacy `csv` entries.
- **Errors:** a failed server export returns a JSON 500. A failed browser export logs the error and shows an alert, so nothing fails silently.
- **Timestamps:** server exports use UTC. Browser exports use the user's local time, as the old CSV exports did.

## Removed

`client/src/lib/clientCsv.js`, `server/lib/reportCsv.js`, and the `csvEscape` / `sendCsv` helpers in `listQuery.js`.

## Verification

| Check | Result |
|---|---|
| Server unit tests (`test:unit`) | 266 pass |
| Server tests (`npm test`) | 252 pass |
| Client unit tests | 169 pass |
| Client, server and landing builds | Pass |

New test coverage includes the shared layout, the server writer, report xlsx, the reliability workbook, import-error workbook, templates, and the browser writer. The browser writer test opens the generated file with ExcelJS to check header style, frozen pane, filter, widths, wrapping, row heights, numbers, dates, tag stripping and XML escaping.

## Follow-ups to consider

- Do a manual visual check in Excel or Numbers on a large export with long text (for example Work Orders with a long problem description).
- Remove the deprecated `/csv` report alias and the legacy `exportCsv` parameters once all clients have updated.
