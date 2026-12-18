/**
 * Deterministic guardrails for the AI quote analysis.
 *
 * The LLM extracts and interprets the document; these pure functions (no AI,
 * no I/O) decide how each row may be compared to the market, so one
 * inconsistent model answer cannot change the report math.
 *
 * Every rule here is generic: it relies on prices, quantities and common
 * pricing vocabulary ("labor and materials", "allowance", "$0.00", ...), never
 * on a vendor, product, model number, trade or industry.
 */

/** How a line item's price must be compared against the market. */
export type LinePricingBasis =
  | "per_unit" // price for one unit of the item (default, unchanged behavior)
  | "installed_package" // one price covers goods AND their installation/labor
  | "included" // $0.00 / informational row whose cost sits in another row
  | "allowance"; // budget placeholder, not a firm price

/** How a labor item's price must be compared against the market. */
export type LaborPricingBasis =
  | "per_hour"
  | "job_total"
  | "included"; // printed $0.00 (or tagged included): cost carried by another row

/** Per-row analysis outcome (persisted on each line/labor item). */
export type ItemAnalysisStatus =
  | "benchmarked"
  | "included"
  | "unable_to_benchmark"
  | "missing_price";

/** Verdict for $0.00 rows whose cost sits in another row (informational only). */
export const VERDICT_INCLUDED = "Informational";
/** Earlier wording of the same verdict, still present on older saved reports. */
export const LEGACY_VERDICT_INCLUDED = "Included";
export const VERDICT_UNABLE_TO_BENCHMARK = "Unable to Benchmark";

export type DocumentType =
  | "quote"
  | "estimate"
  | "proposal"
  | "invoice"
  | "receipt"
  | "other"
  | "unknown";

export interface DocumentInfo {
  document_type?: DocumentType | string | null;
  document_number?: string | null;
  document_date?: string | null;
  completed_date?: string | null;
  due_date?: string | null;
  balance_due?: number | null;
  is_signed?: boolean | null;
}

const toNumberOrNull = (value: any): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

export const normalizeText = (value?: string | null): string =>
  String(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const rowText = (item: any): string =>
  normalizeText(`${item?.item_name || ""} ${item?.description || ""}`);

// ---------------------------------------------------------------------------
// Vocabulary (generic pricing language only)
// ---------------------------------------------------------------------------

const LABOR_WORD = /\b(labor|labour)\b/;
const HOURLY_WORD = /\b(hours?|hrs?|hourly|per\s+hour|\/\s*hr)\b/;
/** Words that say goods (not just work) are part of a price. */
const GOODS_WORD = /\b(materials?|equipment|parts|units?|system|fixtures?|supplies)\b/;
/** Phrases that on their own mean "goods + installation in one price". */
const STRONG_BUNDLE_PHRASE =
  /\b(furnish(?:ed)?\s+(?:and|&)\s+install(?:ed)?|supply\s+(?:and|&)\s+install|provide\s+(?:and|&)\s+install|labou?r\s+(?:and|&)\s+(?:\w+\s+)?materials?|materials?\s+(?:and|&)\s+labou?r|parts\s+(?:and|&)\s+labou?r|equipment\s+(?:and|&)\s+install(?:ation)?|installed\s+price|complete\s+install(?:ation)?|scope\s+of\s+work|turn[\s-]?key)\b/;
/** Text that says the row is labor only (goods supplied by someone else). */
const LABOR_ONLY_PHRASE =
  /\b(labou?r\s+only|install(?:ation)?\s+only|customer[-\s]supplied|owner[-\s]supplied|homeowner[-\s]supplied|client[-\s]supplied|materials?\s+(?:not\s+included|by\s+others|excluded|supplied\s+by))\b/;
const ALLOWANCE_WORD = /\ballowances?\b/;

// ---------------------------------------------------------------------------
// Row classification
// ---------------------------------------------------------------------------

/**
 * A row whose printed price is exactly $0.00 (unit and total) only records or
 * describes something whose cost is carried elsewhere. Rows with a MISSING
 * price (null) are not included rows — they keep the "missing price" handling.
 */
export function isZeroPricedLine(item: any): boolean {
  if (!item) return false;
  const unit = toNumberOrNull(item.unit_price);
  const total = toNumberOrNull(item.total_price);
  if (unit === null && total === null) return false;
  return (unit === null || unit === 0) && (total === null || total === 0);
}

/** True when the row is included / informational (never priced). */
export function isIncludedLine(item: any): boolean {
  if (!item) return false;
  if (isZeroPricedLine(item)) return true;
  // Trust a model "included" tag only when the row has no positive price.
  if (String(item.pricing_basis || "").toLowerCase() === "included") {
    const unit = toNumberOrNull(item.unit_price) ?? 0;
    const total = toNumberOrNull(item.total_price) ?? 0;
    return unit <= 0 && total <= 0;
  }
  return false;
}

/** True when the row is a budget allowance rather than a firm price. */
export function isAllowanceLine(item: any): boolean {
  if (!item) return false;
  if (String(item.pricing_basis || "").toLowerCase() === "allowance") return true;
  return ALLOWANCE_WORD.test(rowText(item));
}

/**
 * A labor-classified row that is really goods + installation priced as one
 * lump sum. All conditions required:
 *  - the TITLE does not itself say labor/hours (title-labor rows stay labor);
 *  - no hours and no hourly rate were printed for the row;
 *  - the text does not say "labor only" / "customer-supplied";
 *  - the text shows goods are part of the price (strong bundle phrase, or the
 *    word labor together with goods vocabulary / a model number / a brand), or
 *    the extraction tagged it "installed_package".
 */
export function isBundledInstallLaborItem(item: any): boolean {
  if (!item) return false;
  // A $0.00 labor row is informational; it is never a priced package.
  if (isIncludedLaborItem(item)) return false;
  const title = normalizeText(item.item_name);
  if (LABOR_WORD.test(title) || HOURLY_WORD.test(title)) return false;

  const hours = toNumberOrNull(item.labor_hours);
  const rate = toNumberOrNull(item.hourly_rate);
  const hoursPrinted =
    hours !== null && hours > 0 && item.labor_hours_assumed_from_missing !== true;
  const ratePrinted =
    rate !== null && rate > 0 && item.hourly_rate_assumed_from_total !== true;
  if (hoursPrinted || ratePrinted) return false;

  const text = rowText(item);
  if (LABOR_ONLY_PHRASE.test(text)) return false;
  if (String(item.pricing_basis || "").toLowerCase() === "installed_package") {
    return true;
  }
  if (STRONG_BUNDLE_PHRASE.test(text)) return true;
  const mentionsGoods =
    GOODS_WORD.test(text) || Boolean(item.model_number) || Boolean(item.brand);
  return LABOR_WORD.test(text) && mentionsGoods;
}

/**
 * Decide a line item's comparison basis. Order:
 *  1. $0 / included rows → "included"
 *  2. allowance rows → "allowance"
 *  3. the extraction's explicit tag ("installed_package" / "per_unit")
 *  4. an unambiguous bundle description on a single-quantity row → "installed_package"
 *  5. otherwise "per_unit" (the pre-existing behavior)
 */
export function resolveLinePricingBasis(item: any): LinePricingBasis {
  if (isIncludedLine(item)) return "included";
  if (isAllowanceLine(item)) return "allowance";
  const tagged = String(item?.pricing_basis || "").toLowerCase();
  if (tagged === "installed_package") return "installed_package";
  if (tagged === "per_unit") return "per_unit";

  const qty = toNumberOrNull(item?.quantity);
  if (!(qty === null || qty === 1)) return "per_unit";

  const text = rowText(item);
  if (LABOR_ONLY_PHRASE.test(text)) return "per_unit";
  if (STRONG_BUNDLE_PHRASE.test(text)) return "installed_package";
  const hasGoods =
    GOODS_WORD.test(text) || Boolean(item?.model_number) || Boolean(item?.brand);
  if (LABOR_WORD.test(text) && hasGoods) return "installed_package";
  return "per_unit";
}

/**
 * Labor row printed at $0.00 (no positive hourly rate), or tagged "included"
 * with no positive price: its cost is carried by another row, so it is
 * informational and never compared with the market. A labor row with NO
 * printed total (null) is a missing price, not an included row.
 */
export function isIncludedLaborItem(item: any): boolean {
  if (!item) return false;
  const rate = toNumberOrNull(item.hourly_rate);
  if (rate !== null && rate > 0) return false;
  const total = toNumberOrNull(item.labor_total ?? item.total_price);
  if (total === 0) return true;
  if (String(item.pricing_basis || "").toLowerCase() === "included") {
    return total === null || total <= 0;
  }
  return false;
}

/**
 * Labor items: when NEITHER hours NOR an hourly rate was printed, only a
 * lump-sum total is known. It must be compared as a whole job, never by
 * pretending the total was one hour of work. A $0.00 labor row is "included".
 */
export function resolveLaborPricingBasis(item: any): LaborPricingBasis {
  if (!item) return "per_hour";
  if (isIncludedLaborItem(item)) return "included";
  if (String(item.pricing_basis || "").toLowerCase() === "job_total") {
    return "job_total";
  }
  const hoursMissing =
    item.labor_hours_assumed_from_missing === true ||
    toNumberOrNull(item.labor_hours) === null;
  const rateMissing =
    item.hourly_rate_assumed_from_total === true ||
    toNumberOrNull(item.hourly_rate) === null;
  return hoursMissing && rateMissing ? "job_total" : "per_hour";
}

// ---------------------------------------------------------------------------
// Benchmarkability
// ---------------------------------------------------------------------------

/**
 * Words that say nothing about WHAT a product or job is. A row made only of
 * these words (plus codes / numbers) cannot be benchmarked. Trade words,
 * "labor", "service", "permit", product names, etc. are intentionally absent.
 */
const GENERIC_WORDS = new Set([
  "misc", "miscellaneous", "miscellanous", "other", "others", "additional",
  "addl", "extra", "extras", "general", "sundry", "sundries", "various",
  "assorted", "item", "items", "charge", "charges", "cost", "costs", "amount",
  "fee", "fees", "adjustment", "adjustments", "level", "tier", "category",
  "line", "entry", "see", "note", "notes", "as", "discussed", "per", "tbd",
  "and", "or", "of", "the", "to", "for", "with", "work", "job", "materials",
  "material", "supplies", "supply", "parts", "part", "product", "products",
  "stuff", "allowance", "allowances",
]);

/** Words that explicitly mark a catch-all row. */
const EXPLICIT_CATCH_ALL =
  /\b(misc|miscellaneous|miscellanous|other|sundry|sundries|various|assorted|additional\s+charges?|extra\s+charges?)\b/;

/**
 * True when name + description contain nothing that identifies the product or
 * work (only generic words, codes and numbers).
 */
export function isUndefinedScopeItem(
  itemName?: string | null,
  description?: string | null,
): boolean {
  const text = normalizeText(`${itemName || ""} ${description || ""}`);
  if (!text) return true;
  const meaningful = text
    .split(/\s+/)
    // Drop whole codes first (e.g. "MSC-0004", "A1/B2"), before punctuation is
    // split, so a code's letter prefix is not mistaken for a real word.
    .filter((token) => !/\d/.test(token))
    .flatMap((token) => token.replace(/[^a-z\s]/g, " ").split(/\s+/))
    .filter((token) => token.length > 2 && !GENERIC_WORDS.has(token));
  return meaningful.length === 0;
}

/**
 * A row cannot be benchmarked when nothing identifies it.
 * - A printed brand always makes the row identifiable.
 * - A model number makes it identifiable unless the row is explicitly a
 *   catch-all ("Miscellaneous", "Other", ...), where the code is only a SKU.
 */
export function isUnbenchmarkableItem(item: any): boolean {
  if (!item) return true;
  if (!isUndefinedScopeItem(item.item_name, item.description)) return false;
  if (String(item.brand || "").trim()) return false;
  if (String(item.model_number || "").trim() && !EXPLICIT_CATCH_ALL.test(rowText(item))) {
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Document type
// ---------------------------------------------------------------------------

/** Normalize the extraction's document type to a known value. */
export function normalizeDocumentType(raw?: string | null): DocumentType {
  const value = normalizeText(raw);
  if (!value) return "unknown";
  if (value === "other" || value.includes("not a quote")) return "other";
  if (value.includes("receipt")) return "receipt";
  if (value.includes("invoice") || value.includes("bill") || value.includes("statement")) {
    return "invoice";
  }
  if (value.includes("estimate")) return "estimate";
  if (value.includes("proposal") || value.includes("bid")) return "proposal";
  if (value.includes("quot")) return "quote";
  return "unknown";
}

/** Invoices and receipts describe work that has already been billed. */
export function isPostWorkDocument(documentInfo?: DocumentInfo | null): boolean {
  const type = normalizeDocumentType(documentInfo?.document_type as string);
  return type === "invoice" || type === "receipt";
}

// ---------------------------------------------------------------------------
// Discounts
// ---------------------------------------------------------------------------

/** Words that name a price reduction (used only for fee/tax rows, by name). */
const DISCOUNT_WORD =
  /\b(discounts?|discounted|rebates?|coupons?|promo|promotion(al)?|markdown|price\s+reduction|instant\s+savings)\b/i;

export interface DiscountRow {
  item_name: string;
  amount: number;
  source: "line_items" | "labor_items" | "fees_and_taxes_items";
}

const round2 = (n: number): number => Number(n.toFixed(2));

/**
 * Discount / credit rows reduce the price; they are not products, labor or
 * fees and must never be benchmarked or added to material/labor/fee totals.
 * Moves them out of the item lists into quote_totals.discount:
 *  - any line item or labor row with a NEGATIVE price;
 *  - any fee/tax row with a negative amount, or whose name / fee type says
 *    discount, rebate, coupon or promotion.
 * quote_totals.discount keeps a printed (summary) discount when there is one;
 * otherwise it becomes the sum of the moved rows. The moved rows are kept in
 * quote_totals.discount_items (additive) for traceability.
 */
export function moveDiscountRowsToQuoteDiscount(structuredData: any): DiscountRow[] {
  if (!structuredData || typeof structuredData !== "object") return [];
  const moved: DiscountRow[] = [];
  const nameOf = (item: any): string =>
    String(item?.item_name || item?.description || "Discount")
      .replace(/\s+/g, " ")
      .trim();

  const take = (
    key: DiscountRow["source"],
    valueOf: (item: any) => number | null,
    isDiscount: (item: any, value: number | null) => boolean,
  ) => {
    const list = structuredData[key];
    if (!Array.isArray(list)) return;
    structuredData[key] = list.filter((item: any) => {
      const value = valueOf(item);
      if (!item || !isDiscount(item, value)) return true;
      if (value !== null && value !== 0) {
        moved.push({ item_name: nameOf(item), amount: round2(Math.abs(value)), source: key });
      }
      return false;
    });
  };

  const lineValue = (item: any): number | null => {
    const total = toNumberOrNull(item?.total_price);
    const unit = toNumberOrNull(item?.unit_price);
    if (total !== null && total !== 0) return total;
    if (unit === null) return total;
    const qty = toNumberOrNull(item?.quantity);
    return unit * (qty !== null && qty > 0 ? qty : 1);
  };
  const isNegative = (_item: any, value: number | null) => value !== null && value < 0;

  take("line_items", lineValue, isNegative);
  take(
    "labor_items",
    (item) => toNumberOrNull(item?.labor_total ?? item?.total_price),
    isNegative,
  );
  take(
    "fees_and_taxes_items",
    (item) => toNumberOrNull(item?.amount),
    (item, value) =>
      value !== null &&
      (value < 0 ||
        (value > 0 && DISCOUNT_WORD.test(`${item?.item_name || ""} ${item?.fee_type || ""}`))),
  );

  if (moved.length === 0) return moved;

  if (!structuredData.quote_totals || typeof structuredData.quote_totals !== "object") {
    structuredData.quote_totals = {};
  }
  const totals = structuredData.quote_totals;
  const printed = Math.abs(toNumberOrNull(totals.discount) ?? 0);
  const rowsTotal = round2(moved.reduce((sum, row) => sum + row.amount, 0));
  if (!(printed > 0)) totals.discount = rowsTotal;
  totals.discount_items = [
    ...(Array.isArray(totals.discount_items) ? totals.discount_items : []),
    ...moved,
  ];
  return moved;
}

// ---------------------------------------------------------------------------
// "Not included" placeholder rows
// ---------------------------------------------------------------------------

/** Text that says a row is NOT part of this price (a statement, not an item). */
const NOT_INCLUDED_PHRASE =
  /\b(not\s+included|not\s+part\s+of\s+(this|the)\s+(scope|contract|quote|price|estimate)|excluded|by\s+(others|owner|customer|homeowner|client)|(owner|customer|homeowner|client)[-\s](supplied|provided|furnished)|not\s+applicable|none)\b|\bn\/a\b/i;

const hasNoPrintedValue = (...values: any[]): boolean =>
  values.every((v) => toNumberOrNull(v) === null);

/**
 * Rows such as "Materials — Not included" or "Permits — By owner" carry no
 * price: they state what the quote does NOT cover. They are moved to
 * terms_and_conditions.exclusions (shown under Exclusions, Notes & Conditions)
 * instead of being analyzed as items with a "missing" price.
 * Only rows with NO printed price at all are moved; a printed $0.00 row stays
 * (Informational), and any row with a price is never touched.
 */
export function movePlaceholderRowsToExclusions(structuredData: any): string[] {
  if (!structuredData || typeof structuredData !== "object") return [];
  const moved: string[] = [];
  const statementOf = (item: any): string => {
    const name = String(item?.item_name || "").replace(/\s+/g, " ").trim();
    const desc = String(item?.description || "").replace(/\s+/g, " ").trim();
    if (name && desc && normalizeText(desc) !== normalizeText(name)) return `${name}: ${desc}`;
    return name || desc;
  };
  const isPlaceholder = (item: any, noPrice: boolean): boolean =>
    Boolean(item) &&
    noPrice &&
    NOT_INCLUDED_PHRASE.test(`${item.item_name || ""} ${item.description || ""}`);

  const take = (key: "line_items" | "labor_items", noPrice: (item: any) => boolean) => {
    const list = structuredData[key];
    if (!Array.isArray(list)) return;
    structuredData[key] = list.filter((item: any) => {
      if (!isPlaceholder(item, noPrice(item))) return true;
      const text = statementOf(item);
      if (text) moved.push(text);
      return false;
    });
  };
  take("line_items", (i) => hasNoPrintedValue(i?.unit_price, i?.total_price));
  take("labor_items", (i) =>
    hasNoPrintedValue(i?.labor_hours, i?.hourly_rate, i?.labor_total, i?.total_price),
  );

  if (moved.length === 0) return moved;
  if (!structuredData.terms_and_conditions || typeof structuredData.terms_and_conditions !== "object") {
    structuredData.terms_and_conditions = {};
  }
  const terms = structuredData.terms_and_conditions;
  const asList = (value: any): string[] =>
    Array.isArray(value)
      ? value
      : typeof value === "string" && value.trim()
        ? [value.trim()]
        : [];
  const appendUnique = (list: string[]): string[] => {
    const existing = list.map((e) => normalizeText(String(e)));
    for (const text of moved) {
      const key = normalizeText(text);
      if (existing.some((e) => e.includes(key))) continue;
      list.push(text);
      existing.push(key);
    }
    return list;
  };
  // Same convention as the extraction prompt: exclusions are stored in
  // terms_and_conditions.exclusions AND notes_and_conditions.notes (rendered).
  terms.exclusions = appendUnique(asList(terms.exclusions));
  if (!structuredData.notes_and_conditions || typeof structuredData.notes_and_conditions !== "object") {
    structuredData.notes_and_conditions = { notes: [], conditional_conditions: [] };
  }
  structuredData.notes_and_conditions.notes = appendUnique(
    asList(structuredData.notes_and_conditions.notes),
  );
  return moved;
}

// ---------------------------------------------------------------------------
// Exclusions and warranties
// ---------------------------------------------------------------------------

/**
 * Deterministic fallback for exclusions that usually mean the homeowner pays
 * someone extra. Generic, cross-industry vocabulary only; the extraction
 * model's own `cost_adding_exclusions` list is the primary source.
 */
const COST_ADDING_EXCLUSION_PATTERNS: RegExp[] = [
  /\bmaterials?\b[^.;]*\b(not\s+included|excluded)\b/i,
  /\bpermits?\b/i,
  /\binspections?\b/i,
  /\bengineering\b/i,
  /\btesting\b/i,
  /\bbonds?\b/i,
  /\butilit(y|ies)\b/i,
  /\bdisposal\b|\bhaul(ing)?\b|\bdumpster\b/i,
  /\bhazardous\b/i,
  /\badditional\s+(cost|charge|fee)s?\b|\bbilled\s+separately\b|\bextra\s+cost\b/i,
  /\btime\s+and\s+materials?\b|\bT\s*&\s*M\b/,
  /\bby\s+(the\s+)?(owner|others|customer|homeowner)\b|\bowner'?s\s+expense\b/i,
];

/** Catch-all exclusion lines that carry no specific cost information. */
const CATCH_ALL_EXCLUSION = /^\s*(any|all)\s+(other\s+)?(items?|work)\b.*\bnot\b/i;

export function detectCostAddingExclusions(exclusions?: any): string[] {
  if (!Array.isArray(exclusions)) return [];
  const out: string[] = [];
  for (const raw of exclusions) {
    const text = String(raw ?? "").trim();
    if (!text || CATCH_ALL_EXCLUSION.test(text)) continue;
    if (COST_ADDING_EXCLUSION_PATTERNS.some((re) => re.test(text))) out.push(text);
  }
  return Array.from(new Set(out));
}

/** Drop catch-all lines from a list (e.g. the model's cost-adding list). */
export function withoutCatchAllExclusions(list: any): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((x) => typeof x === "string" && x.trim())
    .filter((x) => !CATCH_ALL_EXCLUSION.test(x));
}

/**
 * Warranty / guarantee statements to surface in the report.
 * Document-level statements win; item-level warranties are used only when the
 * document has none, grouped so identical texts appear once with item names.
 */
export function collectWarrantyStatements(structuredData: any): string[] {
  const out: string[] = [];
  const push = (value: any) => {
    if (Array.isArray(value)) return value.forEach(push);
    const text = String(value ?? "").trim();
    if (text) out.push(text);
  };

  const terms = structuredData?.terms_and_conditions || {};
  push(terms.warranty_items);
  if (out.length === 0) push(terms.warranty_terms);

  if (out.length === 0) {
    const byText = new Map<string, { text: string; names: string[] }>();
    for (const item of structuredData?.line_items || []) {
      const text = String(item?.warranty_info ?? "").trim();
      if (!text) continue;
      const key = normalizeText(text);
      const entry = byText.get(key) || { text, names: [] };
      const name = String(item?.item_name || item?.description || "").trim();
      if (name) entry.names.push(name);
      byText.set(key, entry);
    }
    for (const { text, names } of byText.values()) {
      out.push(names.length > 0 ? `${text} (${names.join(", ")})` : text);
    }
  }

  const seen = new Set<string>();
  return out.filter((text) => {
    const key = normalizeText(text);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Append warranty statements to notes_and_conditions.notes (rendered by every
 * report UI and the PDF) without duplicating existing notes.
 */
export function mergeWarrantiesIntoNotes(structuredData: any): void {
  const warranties = collectWarrantyStatements(structuredData);
  if (warranties.length === 0) return;
  if (!structuredData.notes_and_conditions) {
    structuredData.notes_and_conditions = { notes: [], conditional_conditions: [] };
  }
  const notes: string[] = Array.isArray(structuredData.notes_and_conditions.notes)
    ? structuredData.notes_and_conditions.notes
    : [];
  const existing = notes.map((n) => normalizeText(n));
  for (const warranty of warranties) {
    const key = normalizeText(warranty);
    if (existing.some((n) => n.includes(key))) continue;
    const line = /^(warranty|guarantee)/i.test(warranty) ? warranty : `Warranty: ${warranty}`;
    notes.push(line);
    existing.push(normalizeText(line));
  }
  structuredData.notes_and_conditions.notes = notes;
}

// ---------------------------------------------------------------------------
// Pre-release sanity checks
// ---------------------------------------------------------------------------

export interface ZeroPricedItem {
  name: string;
  verdict?: string | null;
}

export interface QualityCheckInput {
  /** Every $0.00 row on the document (line or labor), with the verdict it received. */
  zeroPricedItems: ZeroPricedItem[];
}

const PRICED_VERDICTS = new Set(["Above Market", "Below Market", "Market Price"]);

/** True when a verdict is a market-price verdict (not "-", Informational, Unable to Benchmark). */
export function isPricedVerdict(verdict?: string | null): boolean {
  return PRICED_VERDICTS.has(String(verdict || "").trim());
}

/**
 * "Priced Verdict Check" (client requirement): any $0.00 item flags the report
 * for admin review so an admin confirms it carries no priced market verdict.
 * A $0.00 item that DID receive a priced verdict is called out explicitly.
 * Returns one human-readable reason per $0.00 item; empty = no review needed.
 */
export function buildQualityFlags(input: QualityCheckInput): string[] {
  return (input.zeroPricedItems || []).map((item) => {
    const verdict = String(item.verdict || "").trim() || "-";
    return isPricedVerdict(verdict)
      ? `$0.00 item "${item.name}" received a priced verdict (${verdict}) — must be reviewed.`
      : `$0.00 item "${item.name}" — verdict: ${verdict}.`;
  });
}

// ---------------------------------------------------------------------------
// Possible duplicate charges (scope of one row lists another billed row)
// ---------------------------------------------------------------------------

/** Labels that name a section of the document, not a billable item. */
const SECTION_LABEL_WORD =
  /\b(scope|overview|notes?|exclusions?|inclusions?|warrant(?:y|ies)|guarantees?|terms|conditions|payment|qty|quantity|description|summary|project|details?|equipment|price|pricing|total|options?)\b/;
/** Text that says the labeled scope item is NOT part of this row's price. */
const NOT_IN_PRICE_PHRASE =
  /\b(not\s+included|excluded|excluding|by\s+others|billed\s+separately|separate\s+(?:line|charge|invoice)|additional\s+(?:cost|charge|fee)|extra\s+(?:cost|charge)|at\s+(?:an\s+)?extra|optional|if\s+(?:needed|required|requested))\b/;
const LABEL_STOP_WORDS = new Set(["a", "an", "and", "of", "the", "for", "to", "with", "or"]);

const phraseText = (value: any): string =>
  ` ${normalizeText(String(value ?? "").replace(/&/g, " and "))
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()} `;

/**
 * Labeled scope items in a row's description, e.g. "Crane Service: iComfort
 * will subcontract a crane …" → { label: "crane service", text: "…" }.
 * Only labels of 2+ meaningful words that are not section titles.
 */
function scopeLabels(description: any): { label: string; text: string }[] {
  const raw = String(description ?? "");
  if (!raw.includes(":")) return [];
  const segments = raw.split(/\r?\n|\s[-•*–]\s|(?:^|\s)[•*]\s?|[.;]\s+(?=[A-Z])/);
  const out: { label: string; text: string }[] = [];
  for (const segment of segments) {
    const m = segment.trim().match(/^[-•*\s]*([A-Za-z][A-Za-z&/' ]{2,48}?)\s*:\s*(.*)$/s);
    if (!m) continue;
    const label = phraseText(m[1]).trim();
    if (!label || SECTION_LABEL_WORD.test(label)) continue;
    const words = label.split(" ").filter((w) => !LABEL_STOP_WORDS.has(w));
    if (words.length < 2) continue;
    out.push({ label, text: normalizeText(m[2]) });
  }
  return out;
}

const rowPrice = (row: any): number => {
  const value =
    toNumberOrNull(row?.total_price) ??
    toNumberOrNull(row?.labor_total) ??
    toNumberOrNull(row?.amount) ??
    toNumberOrNull(row?.unit_price);
  return value !== null && value > 0 ? value : 0;
};

const rowLabel = (row: any): string =>
  String(row?.item_name || row?.description || "item").trim();

/**
 * Deterministic check for the classic duplicate charge: a row billed on its
 * own ("Crane Service" $420) while another, larger priced row's scope lists
 * the same item as part of its work ("Crane Service: … set the new unit").
 *
 * Generic: the item is matched by the label the document itself uses in the
 * scope. Not flagged when that scope text says the item is excluded / billed
 * separately / optional, or when the separately billed row is itself a scoped
 * package listing the same item (e.g. two units, each with its own crane).
 * Informational only (the report never changes a price or score for it).
 */
export function detectScopeDuplicateCharges(data: any): string[] {
  const rows = (list: any): any[] => (Array.isArray(list) ? list.filter(Boolean) : []);
  const packages = [...rows(data?.line_items), ...rows(data?.labor_items)]
    .map((row) => ({ row, price: rowPrice(row), labels: scopeLabels(row?.description) }))
    .filter((p) => p.price > 0 && p.labels.length > 0);
  if (packages.length === 0) return [];

  const billed = [
    ...rows(data?.line_items),
    ...rows(data?.labor_items),
    ...rows(data?.fees_and_taxes_items),
  ].filter((row) => rowPrice(row) > 0);

  const findings: string[] = [];
  const flagged = new Set<any>();
  for (const pkg of packages) {
    for (const row of billed) {
      if (row === pkg.row || flagged.has(row)) continue;
      const price = rowPrice(row);
      if (price >= pkg.price) continue;
      const ownLabels = new Set(scopeLabels(row?.description).map((l) => l.label));
      const billedText = phraseText(`${row?.item_name || ""} ${row?.description || ""}`);
      const match = pkg.labels.find(
        (l) =>
          !ownLabels.has(l.label) &&
          !NOT_IN_PRICE_PHRASE.test(l.text) &&
          billedText.includes(` ${l.label} `),
      );
      if (!match) continue;
      flagged.add(row);
      const shownLabel = match.label.replace(/\b\w/g, (c) => c.toUpperCase());
      findings.push(
        `'${rowLabel(row)}' ($${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}) is billed separately, but the scope of '${rowLabel(pkg.row)}' also lists "${shownLabel}" as part of its work.`,
      );
    }
  }
  return findings;
}

/**
 * Add the deterministic findings to the AI's list, skipping a row the AI
 * already flagged (matched by the row's name appearing in the AI sentence).
 */
export function mergeDuplicateChargeFindings(
  aiFindings: string[],
  detected: string[],
): string[] {
  const merged = [...aiFindings];
  const aiText = aiFindings.map((s) => s.toLowerCase());
  for (const finding of detected) {
    const name = (finding.match(/^'([^']+)'/)?.[1] || "").toLowerCase();
    if (name && aiText.some((s) => s.includes(name))) continue;
    merged.push(finding);
  }
  return merged;
}
