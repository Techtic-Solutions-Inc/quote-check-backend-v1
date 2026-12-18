# Gemini Servers, Quote Report Generation & Fairness Score – Analysis

This document explains what the Gemini-based pipeline does, how quote reports are generated, how the fairness score is calculated, and summarizes the last ~2 months of issues and changes.

---

## 1. What the Gemini Servers Do

The app uses **Google Gemini** (via `GeminiService` in `src/common/services/gemini.service.ts`) as the default AI for quote processing. There is no separate “Gemini server” – your backend calls the **Gemini API** (`@google/genai`) with `GEMINI_API_KEY` and `GEMINI_MODEL` (default `gemini-2.5-pro`).

### 1.1 Two-Step Flow

Quote processing is a **two-call** flow:


| Step  | Method                                                                             | Purpose                                                                                                                                                                                                                 |
| ----- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** | `zstructureQuoteData(fileUrl, mimeType)`                                           | **Structure extraction**: Parse PDF/image from URL (or base64), extract vendor/customer info, line items, labor, fees/taxes, totals, transparency issues, terms. Returns structured JSON.                               |
| **2** | `analyzeQuote(structuredData, zipCode, serviceCategory)` → `analyzeQuoteWithRetry` | **Market pricing analysis**: Send structured data + location/category to Gemini with a system/user prompt; get back line-item and labor benchmark min/max/avg. Then **fairness is calculated in code** (not by Gemini). |


So: **Gemini** does extraction (step 1) and market pricing (step 2). **Your backend** computes transparency score, fairness score, verdict, savings potential, and report summary.

### 1.2 Entry Point and AI Choice

- **Entry**: `FileProcessingService.processQuoteFile(quoteUploadId)` → `processAsync()`.
- **AI selection**: `quoteUpload.ai_service` can be `"openai"` or `"gemini"`; default is `**"gemini"`**.
- **Call**:  
`aiServiceInstance.structureAndAnalyzeQuote(file_url, mime_type, zip_code, service_type)`  
which runs both steps above (structure then analyze).

### 1.3 Error Handling (Gemini)

- **User-facing messages** for: 503/overloaded, 429 rate limit, 401/403 auth, timeout/network.
- **Retries**: Only for JSON parsing failures (up to 2 retries); no retry for 503/429/auth/network – those throw immediately with a friendly message.

---

## 2. How Quote Reports Are Generated

“Quote report” here means the **PDF report** the user gets for a processed quote.

### 2.1 Data Source

- **Input**: A **ProcessedQuote** document (from DB) that was produced by the file-processing pipeline (Gemini + fairness calculation).
- **Key fields used**: `vendor_info`, `customer_info`, `line_items`, `labor_items`, `quote_totals`, `fairness_analysis`, `transparency_analysis`, `report_summary`, `report_location`, etc.

### 2.2 Generation Flow

1. **Report API** (e.g. report controller) receives a `processed_quote_id` and user context.
2. **PdfGenerationService** (`src/common/services/pdf-generation.service.ts`):
  - Loads the processed quote.
  - `**prepareTemplateData(processedQuote)`**: Maps DB fields into template data (vendor, line items, labor, totals, **fairness_score**, verdict, color, transparency, savings, etc.).
  - `**generateHtmlFromTemplate(data)`**: Renders `src/common/templates/pdf-quote-report.hbs` (Handlebars) to HTML.
  - `**generatePdfFromHtml(htmlContent)**`: Converts HTML to PDF (e.g. Puppeteer/Chrome).
  - `**storePdfFile(pdfBuffer, fileName)**`: Saves to S3 (production) or local (development).
  - Saves a report record (e.g. Report model) with `file_url`, `file_name`, etc.
3. **Email**: Optionally sends an email with a link to the PDF (e.g. “Your Quote Analysis Report is Ready”).

So: **Quote report = ProcessedQuote (from Gemini + your logic) → template data → Handlebars → HTML → PDF → store → (optional) email.**

---

## 3. How the Fairness Score Is Produced

The **fairness score** (0–100) is **not** returned by Gemini. It is computed in `**GeminiService.calculateFairness()`** (and similarly in OpenAI service) using:

- Structured quote data (line items, labor, totals).
- **Analysis** from Gemini (benchmark min/max/avg per line item and labor).
- **Transparency score** from `buildTransparencyScore(transparencyIssues, totalItems)`.

### 3.1 Transparency Score (0–100)

- **Input**: `transparency_issues` from the **first** Gemini call (e.g. `vague_descriptions`, `missing_breakdowns`, `unclear_pricing`, warranty/date issues).
- **Logic**: Weighted sum by issue type; each type contributes `weight × (1 - affectedItems/totalItems)`. Weights: e.g. vague_descriptions 25, missing_breakdowns 35, unclear_pricing 30; plus bonuses for no warranty/date issues. Result is clamped 0–100 and then **floored at 40** (minimum transparency score 40).

### 3.2 Market Price Penalty

- `**calculateMarketPricePenalty(items)`**: Looks at line items with valid `unit_price` and `benchmark_avg`. Counts items where vendor vs market (or vice versa) is in 2× or 3× ranges; applies a penalty table by percentage of such items; penalty is capped (e.g. 20 per category).
- **Adjusted transparency**:  
`adjustedTransparencyScore = allVerdictsEmpty ? 40 : max(40, transparencyScore - marketPricePenalty)`.

### 3.3 Raw Price (Quote-Level)

- **Vendor vs market totals**: Compare `vendorMarketTotalPrice` (sum of line + labor from vendor) to `marketTotal` (sum of benchmark-based totals). Compute **overprice %** or **savings %**.
- If any line item is missing `unit_price` or any labor item missing `hourly_rate` → **raw_price = 60** (fixed).
- Otherwise:  
  - If overprice % > 0: `raw_price = 100 / (1 + 0.025 * overpricePct)`, clamped 0–100.  
  - Else: `raw_price = 100`.

### 3.4 Composite Fairness and Display Score

- **Fairness_raw**:  
`Fairness_raw = 0.75 * raw_price + 0.25 * adjustedTransparencyScore`, clamped 0–100.
- **Display score (perceptual remap)**:  
`display_score = 16.28 + 0.837 * Fairness_raw`, clamped 0–100.
- **Fairness score**:  
`fairness_score = round(display_score * 10) / 10` (one decimal).

### 3.5 Verdict and Color

- **Verdict labels**: e.g. ≥90 “Excellent Deal”, ≥70 “Fair Price”, ≥50 “Slightly Overpriced”, ≥30 “Overpriced”, <30 “Very Overpriced”.
- **Color codes**: green / blue / yellow / orange / red by the same bands.

### 3.6 Special Cases in Code

- **All line items missing pricing** → `fairness_score = 0`, verdict “Very Overpriced”, `savings_potential = 0`.
- **All unit prices (or hourly rates) missing** → `savings_potential = 0` (and related report summary fields); market value can still be calculated.

The **Proprietary Fairness Scale** in the PDF is a separate, DB-driven scale (e.g. `FairnessScale` schema) used for display/legend in the report; the **numeric fairness score** is the one above.

---

## 4. Last ~2 Months: Issues and Changes

Below is a concise summary of **issues faced** and **changes made**, inferred from recent git history and `CHANGES_IMPACT_ANALYSIS.md`.

### 4.1 Transparency & Fairness


| Issue                                                       | Change                                                                                                                                                                                      |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transparency score was too simplistic (flat deductions).    | **Enhanced transparency**: New `buildTransparencyScore(transparencyIssues, totalItems)` with weighted, item-proportional scoring and +5 bonuses for no warranty/date issues; logging added. |
| Fairness needed to account for market vs vendor price gaps. | **Market price penalty**: `calculateMarketPricePenalty()` added; adjusted transparency = transparency − penalty (min 40); used in fairness formula.                                         |
| Verdict labels inconsistent.                                | **Verdict label**: Standardized verdict labels in fairness analysis (Gemini + OpenAI services).                                                                                             |
| Date issues not considered in transparency.                 | **Date issue**: Corrected date-issue detection logic in GeminiService; date issues included in transparency and bonus.                                                                      |
| Warranty handling inconsistent.                             | **Warranty**: Better warranty extraction and handling in transparency issues (Gemini + OpenAI + file-processing); schema/docs updated.                                                      |


### 4.2 Pricing & Totals


| Issue                                                  | Change                                                                                                                                                                                                    |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grand total from extraction was wrong or inconsistent. | **Grand total**: Now computed from `quantity × unit_price` (and labor equivalents) instead of trusting extracted totals; mismatches stored and flagged as transparency (e.g. `has_grand_total_mismatch`). |
| Subtotal/grand total bugs.                             | **Subtotal/grand total**: Multiple fixes in FileProcessingService and GeminiService for correct calculation and propagation.                                                                              |
| Discount sign/format confusing.                        | **Discount**: Normalized discount handling (financial calculations and PDF); discount display in PDF (e.g. positive value) clarified.                                                                     |
| Market range or benchmarks invalid (e.g. negative).    | **Market range**: Enforced positive market range and improved discount handling in Gemini and OpenAI services.                                                                                            |
| Raw vendor/market total wrong.                         | **Vendor market total**: Enhanced raw vendor market total calculation in GeminiService.                                                                                                                   |


### 4.3 Missing Data & Edge Cases


| Issue                                                            | Change                                                                                                                                                                                                     |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Missing unit prices / hourly rates caused bad savings or scores. | **Missing unit prices**: Streamlined checks; when all unit prices (or hourly rates) missing → `savings_potential = 0`, `has_missing_unit_prices` set; fairness still uses raw_price = 60 when any missing. |
| All prices missing.                                              | **All prices missing**: Explicit branch sets `fairness_score = 0`, verdict “Very Overpriced”, `savings_potential = 0`.                                                                                     |
| Market value 3× vendor total (likely bad data).                  | **Quote limit**: When market value > 3× vendor total, set `should_restore_quote_limit` and `market_value_warning`; FileProcessingService restores quote upload count and saves flags.                      |


### 4.4 Labor & Classification


| Issue                                 | Change                                                                                                                      |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Labor vs line item misclassification. | **Labor classification**: Multiple refinements to labor item classification rules and criteria in GeminiService (and docs). |
| Fees/taxes misclassified.             | **Fees/taxes**: Clarified classification rules for fees and taxes items in GeminiService.                                   |


### 4.5 PDF Report & UX


| Issue                                     | Change                                                                                                                                                     |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fairness score display (precision/color). | **PDF fairness**: Two-decimal formatting, score circle dimensions, color opacity; fairness score logic and display refined in PDF generation and template. |
| Price verdict and missing values in PDF.  | **PDF pricing**: Price verdict calculation updated; default values for labor hours/quantity; line/labor total calculation helpers.                         |
| Transparency section in PDF.              | **PDF transparency**: Transparency checklist helpers and transparency section styling in `pdf-quote-report.hbs`.                                           |
| Savings potential display.                | **PDF savings**: Savings potential styling and display improvements in template.                                                                           |
| Layout/readability.                       | **PDF layout**: Currency alignment, font size, padding/column widths, list formatting.                                                                     |


### 4.6 Reliability & Operations


| Issue                               | Change                                                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Malformed JSON from Gemini.         | **Retries**: `analyzeQuoteWithRetry` retries on JSON parse errors (up to 2 retries); user-friendly error on final failure.            |
| Gemini 503/429/auth/network errors. | **Error formatting**: `formatGeminiError()` maps to user-friendly messages; no retry on these.                                        |
| Hard to debug scoring.              | **Logging**: Extra logging for transparency score, adjusted transparency, and fairness steps; some debug logs in penalty calculation. |


### 4.7 Schema & API


| Issue                                                   | Change                                                                                                                                                                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Need to expose market value warning and missing prices. | **Schema**: `market_value_warning`, `has_missing_unit_prices` on processed quote; `QuoteTotals` extended with `calculated_grand_total`, `vendor_grand_total`, `grand_total_mismatch_amount`, `has_grand_total_mismatch`. |
| File processing response.                               | **API**: Response includes `market_value_warning` and `has_missing_unit_prices` where relevant.                                                                                                                          |


### 4.8 Other Areas (Invite Bid, Vendor, Auth, etc.)

- **Invite bid**: Bid notification messages and templates, payment summary for vendor bids, vendor filtering, customer/vendor detail retrieval, comma usage, frontend URL support.
- **Vendor**: Business documents optional at registration; document/service category management; vendor list filtering/formatting.
- **Auth/URLs**: Frontend URLs for email verification and reset password; vendor registration notification template.

---

## 5. Summary


| Topic                | Summary                                                                                                                                                                                                                                                                             |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Gemini “servers”** | Your backend uses the **Gemini API** (no separate server). Two calls: (1) structure extraction from file URL, (2) market pricing analysis. Default model: `gemini-2.5-pro`.                                                                                                         |
| **Quote report**     | **ProcessedQuote** (from Gemini + your logic) → **PdfGenerationService** → **prepareTemplateData** → **pdf-quote-report.hbs** → HTML → PDF → store (S3/local) → optional email.                                                                                                     |
| **Fairness score**   | Computed in **backend** from: transparency score (from issues), market price penalty, raw price (vendor vs market), then **Fairness_raw = 0.75×raw_price + 0.25×adjustedTransparency**, remapped to display score and rounded; verdict/color by bands.                              |
| **Last ~2 months**   | Focus on: transparency and fairness formula (including market penalty), grand total and totals from base values, missing unit prices and edge cases, labor/fees classification, PDF report and formatting, retries and error handling, and schema/API for warnings and diagnostics. |


For full implementation details, see:

- `src/common/services/gemini.service.ts` (structure, analyze, `buildTransparencyScore`, `calculateMarketPricePenalty`, `calculateFairness`)
- `src/common/services/file-processing.service.ts` (orchestration, AI choice, status updates)
- `src/common/services/pdf-generation.service.ts` (report generation and template data)
- `CHANGES_IMPACT_ANALYSIS.md` (impact of grand total, discount, and schema changes)

