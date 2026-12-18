# Quote Analysis — Technical Specification (Backend)

**Audience:** engineers and technical stakeholders  
**Scope:** NestJS backend — upload → AI pipeline → persistence → downstream use. Frontend is out of scope.

---

## 1. Purpose

Quote analysis turns an uploaded contractor quote (PDF or image) into a **structured quote record** plus **fairness**, **transparency**, and **market-oriented** insights stored on **`ProcessedQuote`** in MongoDB.

---

## 2. High-level architecture

```mermaid
flowchart LR
  subgraph ingest [Ingest]
    QU[QuoteUpload MongoDB]
    API[File Processing API]
  end
  subgraph async [Async job]
    FPS[FileProcessingService]
    GEM[GeminiService]
  end
  subgraph persist [Persistence]
    PQ[ProcessedQuote MongoDB]
  end
  QU --> API
  API --> FPS
  FPS --> GEM
  GEM --> PQ
  PQ --> PDF[PdfGenerationService]
  PQ --> DASH[Dashboard / Quotes / Vendor suggestion]
```

- **Input:** `QuoteUpload` — `file_url`, `mime_type`, optional `zip_code`, `service_type`, optional `ai_service` (`openai` \| `gemini`).
- **Active engine:** **`GeminiService`** is wired in `FileProcessingService`. `OpenaiService` exists in the codebase but is **not** injected for the main processing path (non-Gemini `ai_service` yields a null AI instance and would fail at runtime unless changed).
- **Output:** `ProcessedQuote` with structured fields, `fairness_analysis`, `transparency_analysis`, `report_summary`, optional `market_pricing_grounding`.

**Primary code references:** `src/common/services/file-processing.service.ts`, `src/common/services/gemini.service.ts`, `src/database/schemas/processed-quote.schema.ts`, `src/modules/file-processing/file-processing.controller.ts`.

---

## 3. HTTP entry points

| Concern | Module | Notes |
|--------|--------|--------|
| Start analysis | `POST /file-processing/process/:quoteUploadId` | Returns immediately with `processing`. |
| Status | File-processing status endpoints | Poll `processing` / `completed` / `failed` / `hold`. |
| Full payload | Processed-data endpoint | Returns normalized `line_items` / `labor_items` (e.g. default quantity 1). |
| Retry | Service: `retryProcessing` | Deletes failed `ProcessedQuote` and restarts. |
| Hold | `continueProcessingFromHold`, `cancelHoldProcessing` | Continuation path re-runs market analysis only. |

Swagger text on some routes still mentions “OCR + OpenAI”; the **implemented** path sends the **file URL directly to Gemini** (`raw_extracted_text` / `ocr_confidence_score` are set to `null` on the main path).

---

## 4. Processing flow (`FileProcessingService`)

1. **Validate** `quoteUploadId` (Mongo ObjectId).
2. **Load** `QuoteUpload`; find or create **`ProcessedQuote`**.
3. **Short-circuit:** if existing row is `completed` or `processing`, return without duplicating work (in-memory `processingCache` also guards concurrent runs).
4. **Persist** `processing`, enqueue **`processAsync`**.
5. **`processAsync`:** call `geminiService.structureAndAnalyzeQuote(file_url, mime_type, zip_code, service_type)`.
6. **Map** structured + analysis fields onto the document; honor `should_restore_quote_limit`, `market_value_warning`, `has_missing_unit_prices`.
7. **`ensureGrandTotalCalculated`** — safety net for totals (see Edge cases).
8. **Update** to `completed` + duration, or **`failed`** + `processing_error` and **restore upload quota** (see Payment & quotas).

---

## 5. AI pipeline (`GeminiService`)

### 5.1 Two-step design

| Step | Method | Role |
|------|--------|------|
| 1 | `zstructureQuoteData` | Extract structured JSON from the file (vendor/customer, line items, labor, fees/taxes, totals, transparency issues, terms, notes, etc.). |
| 2 | `analyzeQuote` → `analyzeQuoteWithRetry` | Market benchmarks, merge with structured data, **compute transparency/fairness in code**, build line-level verdicts and report fields. |

Entry: **`structureAndAnalyzeQuote`**.

### 5.2 Configuration (environment)

| Variable | Role |
|----------|------|
| `GEMINI_API_KEY` | Gemini API authentication. |
| `GEMINI_MODEL` | Model id (see `.env.example`, e.g. `gemini-2.5-pro`). |
| `MARKET_PRICING_REQUIRE_WEB_SEARCH` | Set to `true` to run an extra **full** Google Search grounding pass on every **uncached** quote (slower, higher failure rate). Default **false** (unset or any value other than `true`). A separate **targeted** web-search pass may still run when vendor prices look wildly off benchmarks; that pass retries and **falls back** to the JSON-only benchmarks if it fails. |
| `MARKET_PRICING_CACHE_TTL_HOURS` | Cache TTL for identical quote fingerprints. |
| `GOOGLE_MAPS_API_KEY` | Optional validation of US ZIP for location resolution. |

---

## 6. Transparency score — formulas

Transparency has **two layers** in the product:

1. **Issue lists** (`transparency_issues`) — largely **AI-produced** from extraction prompts (vague descriptions, missing breakdowns, unclear pricing, warranty keys, `date_issue`, `red_flags`).
2. **Numeric `transparency_analysis.transparency_score`** — **computed in backend code** inside `GeminiService` for the completed path; `FileProcessingService` uses a **different** simplified formula only for certain **status / hold** scenarios.

### 6.1 Primary score — `GeminiService.buildTransparencyScore` (production path)

Let:

- \(N = \) `totalItems` = `line_items.length + labor_items.length` (after normalization in `analyzeQuoteWithRetry`).
- For each issue **category** among `vague_descriptions`, `missing_breakdowns`, `unclear_pricing`, let \(c_k\) = **count** of entries in that array.

**Core sum** (weights are fixed in code):

\[
S_{\text{core}} = \sum_{k} w_k \left(1 - \frac{c_k}{N}\right)
\]

where \(w_{\text{vague}} = 25\), \(w_{\text{missing\_breakdowns}} = 35\), \(w_{\text{unclear\_pricing}} = 30\).

**Warranty bonus:** if both `missing_warranty_info` and `warranty_duration_insufficient` are empty (total count 0), add **+5**.

**Date bonus:** if `date_issue` is empty, add **+5**.

**Final:**

\[
\text{score}_{\text{raw}} = S_{\text{core}} + \text{bonuses}
\]

Clamp to \([0, 100]\), then enforce a **floor of 40**:

\[
\text{transparency\_score} = \max\left(40,\ \text{round}\big(\min(100,\ \max(0,\ \text{score}_{\text{raw}}))\big)\right)
\]

**Early exit:** if `transparency_issues` is missing **or** \(N = 0\), the function returns **100**.

### 6.2 Adjusted transparency (fairness pipeline)

Before combining with price fairness, the service may reduce transparency using **`calculateMarketPricePenalty`** (see §7.3). Let \(P\) be that penalty.

Let `hasAnyItemWithVerdict` be true if at least one line or labor item has usable vendor price and benchmark min/max. Define:

\[
\text{adjustedTransparency} =
\begin{cases}
40 & \text{if no items OR no item has a usable verdict} \\
\max(40,\ \text{transparency\_score} - P) & \text{otherwise}
\end{cases}
\]

The value stored in **`transparency_analysis.transparency_score`** on the main completed path is this **adjusted** score (variable name in code: `adjustedTransparencyScore`).

### 6.3 Legacy / status-only formula — `FileProcessingService.calculateTransparencyScore`

Used when computing transparency from issues alone (e.g. **hold** status in `getProcessingStatus`). This is **not** the same as §6.1:

\[
\text{issuesScore} =
4 \cdot |{\text{vague}}|
+ 5 \cdot |{\text{missing\_breakdowns}}|
+ 4 \cdot |{\text{unclear\_pricing}}|
+ 3 \cdot |{\text{missing\_warranty\_info}}|
+ 3 \cdot |{\text{warranty\_duration\_insufficient}}|
\]

\[
\text{score} = \max(40,\ 100 - \text{issuesScore})
\]

If there are no issues, returns **100**.

### 6.4 Hold helper — `buildTransparencyScoreForHold` (Gemini)

Reuses **`buildTransparencyScore`** for the score, then computes **`expected_variance_percentage`** for hold UX:

\[
\text{base} =
4|{\text{vague}}|
+ 5|{\text{missing\_breakdowns}}|
+ 4|{\text{unclear\_pricing}}|
+ 3|{\text{missing\_warranty}}|
+ 3|{\text{warranty\_insufficient}}|
+ 1|{\text{date\_issue}}|
\]

\[
v = \lceil 0.3 \cdot \text{base} \rceil,\quad
\text{expected\_variance\_percentage} = \min(25,\ \max(5,\ v))
\]

### 6.5 Status endpoint — `calculateExpectedVariancePercentage` (FileProcessingService)

For hold polling, expected variance uses **20%** of the same weighted issue sum as §6.3 (without `date_issue` weight):

\[
\text{expected\_variance\_percentage} =
\min\left(100,\ \text{round}_{0.1}\big(0.2 \cdot \text{issuesScore}\big)\right)
\]

*(Note: hold flows in Gemini vs file-processing use slightly different variance rules; both exist in codebase.)*

---

## 7. Fairness score — formulas (`GeminiService.calculateFairness`)

### 7.1 Totals used

- **`vendorTotalPrice`:** `quote_totals.grand_total` (vendor printed total).
- **`vendorMarketTotalPrice`:** `quote_totals.raw_vendor_market_total` — strict **unit_price × quantity** and **hourly_rate × labor_hours** style total (see schema / pipeline comments; used specifically for quote-level delta).
- **`marketTotal`:** sum of `benchmark_avg × quantity` for line items (skip if no positive `benchmark_avg`), plus same for labor using `benchmark_avg × labor_hours` (hours default to 1 if missing/invalid).

### 7.2 Overprice percentage

If `vendorMarketTotalPrice > 0` and `marketTotal > 0`:

\[
\text{rawDeltaPct} =
\frac{\text{vendorMarketTotalPrice} - \text{marketTotal}}{\text{marketTotal}} \times 100
\]

\[
\text{overpricePct} =
\begin{cases}
\min(\text{rawDeltaPct},\, 200) & \text{if } \text{rawDeltaPct} \ge 0 \\
0 & \text{if } \text{rawDeltaPct} < 0
\end{cases}
\]

When under-priced vs market, `savingsPct` tracks \(-\text{rawDeltaPct}\) (positive) for messaging elsewhere.

### 7.3 Market price penalty (`calculateMarketPricePenalty`)

Considers **line items only** with valid `unit_price > 0` and `benchmark_avg > 0`. Counts how many valid items fall into:

- **2× bucket:** vendor vs market (either direction) in \([2\times,\ 3\times)\).
- **3× bucket:** either direction at **≥ 3×**.

Let \(p_2 = \frac{\text{count2x}}{\text{validCount}}\times 100\), \(p_3 = \frac{\text{count3x}}{\text{validCount}}\times 100\). A **lookup table** maps each percentage band to penalties `penalty2x` and `penalty3x` (each capped at 20). Total penalty:

\[
P = \min(20,\ \text{penalty2x}) + \min(20,\ \text{penalty3x})
\]

### 7.4 Raw price component `raw_price`

Let **`isMissingUnitPrices`** = true if any line item lacks a numeric `unit_price`, or any labor item lacks numeric `hourly_rate`, or both line and labor arrays are missing (see `hasAnyZeroOrMissingUnitPrice`).

\[
\text{raw\_price} =
\begin{cases}
0 & \text{if } \text{vendorMarketTotalPrice} \le 0 \text{ or } \text{marketTotal} \le 0 \\
60 & \text{if } \text{isMissingUnitPrices} \\
100 / (1 + 0.025 \cdot \text{overpricePct}) & \text{if } \text{overpricePct} > 0 \\
100 & \text{otherwise (vendor at/below market)}
\end{cases}
\]

Then clamp: \(\text{raw\_price} \leftarrow \max(0,\ \min(100,\ \text{raw\_price}))\).

The coefficient **0.025** matches the documented “spec §3.3” style curve.

### 7.5 Composite and display fairness

Let \(T' =\) **adjustedTransparency** from §6.2.

\[
\text{Fairness\_raw} = 0.75 \cdot \text{raw\_price} + 0.25 \cdot T'
\]

Clamp to \([0, 100]\).

**Perceptual remap:**

\[
\text{display\_score} = 16.28 + 0.837 \cdot \text{Fairness\_raw}
\]

Clamp to \([0, 100]\), then:

\[
\text{fairness\_score} = \text{round}(\text{display\_score},\ 1\text{ decimal})
\]

### 7.6 Verdict label and color (hardcoded bands)

Applied to **`fairness_score`** (display):

| Score range | `verdict_label` | `color_code` |
|-------------|-----------------|--------------|
| ≥ 90 | Excellent Deal | green |
| ≥ 70 | Fair Price | blue |
| ≥ 50 | Slightly Overpriced | yellow |
| ≥ 30 | Overpriced | orange |
| < 30 | Very Overpriced | red |

*(Separate from `FairnessScale` Mongo seed used elsewhere in the app — Gemini path uses these fixed bands.)*

### 7.7 Line / labor item verdicts (relative to benchmark range)

For each item with vendor unit (or effective hourly) and `benchmark_min` / `benchmark_max`:

- Vendor **>** `benchmark_max` → **Above Market** (red).
- Vendor **<** `benchmark_min` → **Below Market** (green).
- Else → **Market Price** (blue).
- Missing data → **"-"** (gray).

---

## 8. Payment, subscriptions, and quotas

This section covers **platform billing and upload limits**, not vendor payment terms on the PDF.

### 8.1 Quote upload quota (users, guests, vendors)

- **`QuoteUploadService.incrementQuoteUploadCount`** — called after a successful **save quote upload** (`QuoteService.saveQuoteUpload`) and in some vendor flows (e.g. bid submission). It increments:
  - `user.quote_uploads_count` (customers / general users),
  - `user.vendor_quote_submissions_used` (vendors),
  - or `guest.quote_uploads_count` (guests).
- **`QuoteUploadService.decrementQuoteUploadCount`** — **`restoreQuoteUsageOnFailure`** in `FileProcessingService` calls this when processing **fails** or when cancelling hold / other failure paths, so a failed analysis does not permanently consume quota. Count is floored at 0.

### 8.2 Plan limits

- **`PlanLimitService.checkPlanLimit`** compares current usage to the subscription plan limit.
- **Admin override:** for customer **quote upload** actions, an **`admin_quote_upload_limit`** may replace the plan limit when set.
- **Unlimited plans** use limit **-1**.

### 8.3 Stripe / subscription renewal

- **`SubscriptionService.handleSubscriptionCycleRenewal`** — on renewal, for **paid** plans (`plan.unit_amount > 0`), **`resetQuoteUploadCount`** resets usage counters so the new billing period gets a fresh quota. Free plans skip quota reset in that handler.

### 8.4 Payment-related fields **on the quote document** (extraction)

`terms_and_conditions.payment_terms` is extracted from the PDF (e.g. deposit, milestones). It is **informational** for reports and UX; the backend does not execute vendor invoicing.

---

## 9. Edge cases and safeguards

| Area | Behavior |
|------|----------|
| **Market total ≫ vendor (3×)** | If `marketTotal ≥ 3 × vendorMarketTotalPrice` and retries not exhausted, **`analyzeQuoteWithRetry`** retries. If still true after retries, **`should_restore_quote_limit`** is set so **`FileProcessingService`** restores upload count; analysis may still complete with a warning path. |
| **JSON parse failures** | `extractJsonFromContent` strips markdown fences and retries parsing; `analyzeQuoteWithRetry` retries the market pass on malformed JSON. |
| **Gemini API errors** | `formatGeminiError` maps overload (503), rate limit (429), auth (401/403), timeouts/network to user-facing `BadRequestException` messages. |
| **All line items missing `unit_price`** | `savings_potential` / `potential_savings` forced to **0**; market value may still be computed for display. |
| **Missing unit prices for fairness** | Sets **`raw_price = 60`** via `isMissingUnitPrices` branch. |
| **No verdict-capable items** | Adjusted transparency forced to **40** before fairness blend. |
| **Grand total missing/invalid** | `ensureGrandTotalCalculated` recalculates from subtotal, taxes, discount; normalizes negative discount to positive magnitude. |
| **Duplicate process requests** | In-flight promise cached per upload id; existing `completed` / `processing` DB rows short-circuit. |
| **Extreme vendor vs benchmark** | Optional **targeted web-search** pass may merge stricter min/max when deviation thresholds fire; on failure after retries, the **base** market pass is kept. `MARKET_PRICING_REQUIRE_WEB_SEARCH=true` adds an additional **full** web-search pass (optional). |
| **Cached benchmarks** | Fingerprint cache can return prior market pricing to save cost/latency (TTL from env). |
| **Invalid AI service** | `ai_service` not `gemini` leaves `aiServiceInstance` null → processing error (OpenAI not wired in this service). |
| **`restoreQuoteUsageOnFailure` errors** | Logged; does not block status update. |

---

## 10. Data model summary (`ProcessedQuote`)

Key groups: `quote_upload_id`, `uploader_id`, `uploader_role`, `processing_status`, `processing_error`, structured extraction (`vendor_info`, `customer_info`, `line_items`, `labor_items`, `fees_and_taxes_items`, `quote_totals`, `transparency_issues`, `terms_and_conditions`, `notes_and_conditions`), analysis (`fairness_analysis`, `transparency_analysis`, `report_summary`), `market_pricing_grounding`, flags `market_value_warning`, `has_missing_unit_prices`, metadata (`processing_duration_ms`, `openai_model_used` naming legacy, `ai_service_used`).

Full interfaces: `src/database/schemas/processed-quote.schema.ts`.

---

## 11. Downstream consumers

| Consumer | Use |
|----------|-----|
| `PdfGenerationService` | PDF template data from `ProcessedQuote`. |
| `ReportController` / report flows | Fairness for report payloads. |
| `DashboardService` | Aggregates fairness/transparency. |
| `QuoteService` | Filters by fairness score. |
| `VendorSuggestionService` | Compares fairness to min/max thresholds (`MIN_FAIRNESS_SCORE` / max from config). |
| `NotificationService` | Alerts on AI failure. |

---

## 12. Related documents (repository)

- `GEMINI_AND_QUOTE_REPORT_ANALYSIS.md` — narrative on two-call flow and reports.
- `FILE_PROCESSING_API_README.md` — API-oriented notes (verify against current Gemini wiring).
- `PROJECT_DOCUMENTATION.md` — platform overview.

---

## 13. Revision notes

| Topic | Note |
|-------|------|
| Dual transparency formulas | §6.1 (Gemini) vs §6.3 (`FileProcessingService`) differ by design; know which code path serves which API. |
| OpenAI service | `OpenaiService` retains an alternate **fairness** formula (`0.6·raw_price + 0.15·75 + 0.2·transparency + 0.05·75`) in code; production file processing uses **Gemini** only unless wiring is changed. |

*Last updated from codebase review — April 2026.*
