import {
  ServiceCategoryEnum,
  expandServiceCategoryForFilter,
  expandServiceCategoriesForJobMatch,
  normalizeServiceCategories,
  normalizeServiceCategory,
} from "../constants/service-categories.constant";

const STOP_WORDS = new Set([
  "and",
  "or",
  "the",
  "for",
  "with",
  "services",
  "service",
  "contractor",
  "company",
  "other",
]);

export function normalizeOtherServiceDescription(description: string): string {
  return description
    .trim()
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractMatchKeywords(text: string): string[] {
  const normalized = normalizeOtherServiceDescription(text);
  if (!normalized) {
    return [];
  }

  return normalized
    .split(" ")
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

function isOtherCategoryToken(value?: string | null): boolean {
  if (!value?.trim()) {
    return false;
  }

  return normalizeServiceCategory(value) === ServiceCategoryEnum.OTHER;
}

export interface OtherJobQuoteContext {
  vendor_info?: {
    service_category?: string;
    name?: string;
    other_service_description?: string;
  };
  line_items?: Array<{ item_name?: string; description?: string }>;
  labor_items?: Array<{ item_name?: string; description?: string }>;
  terms_and_conditions?: { included_services?: string[] };
  report_summary?: { key_findings?: string[] };
  notes_and_conditions?: { notes?: string[] };
}

export interface OtherJobUploadContext {
  service_type?: string;
  contractor_name?: string;
}

/**
 * Build match keywords for an Other-category job from quote data.
 * The customer does not type a description at invite time — keywords come
 * from the uploaded quote (service type, line items, labor, notes, etc.).
 */
export function extractOtherJobKeywordsFromQuote(
  processedQuote?: OtherJobQuoteContext | null,
  quoteUpload?: OtherJobUploadContext | null,
): string[] {
  const textParts: string[] = [];

  const addText = (value?: string | null) => {
    if (value?.trim()) {
      textParts.push(value.trim());
    }
  };

  if (
    quoteUpload?.service_type &&
    !isOtherCategoryToken(quoteUpload.service_type)
  ) {
    addText(quoteUpload.service_type);
  }

  addText(quoteUpload?.contractor_name);

  const vendorInfo = processedQuote?.vendor_info;
  if (
    vendorInfo?.service_category &&
    !isOtherCategoryToken(vendorInfo.service_category)
  ) {
    addText(vendorInfo.service_category);
  }

  addText(vendorInfo?.other_service_description);
  addText(vendorInfo?.name);

  for (const item of processedQuote?.line_items || []) {
    addText(item.item_name);
    addText(item.description);
  }

  for (const item of processedQuote?.labor_items || []) {
    addText(item.item_name);
    addText(item.description);
  }

  for (const service of processedQuote?.terms_and_conditions
    ?.included_services || []) {
    addText(service);
  }

  for (const finding of processedQuote?.report_summary?.key_findings || []) {
    addText(finding);
  }

  for (const note of processedQuote?.notes_and_conditions?.notes || []) {
    addText(note);
  }

  const keywords = new Set<string>();
  for (const part of textParts) {
    for (const word of extractMatchKeywords(part)) {
      keywords.add(word);
    }
  }

  return Array.from(keywords);
}

export interface ResolvedJobCategory {
  /** Canonical category for Mongo filters and storage (OTHER for unrecognized free-text jobs). */
  category: string;
  /** Original free-text when the job was resolved to OTHER via unrecognized input. */
  freeTextDescription?: string;
}

/**
 * Resolve a job's service category for vendor matching.
 * Unrecognized free-text categories (e.g. "Mold Remediation") map to OTHER so vendors
 * who selected Other with a matching description can be invited.
 */
export function resolveJobCategoryForMatching(
  raw: string,
): ResolvedJobCategory | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }

  const expanded = expandServiceCategoriesForJobMatch(trimmed);

  if (expanded.length === 0) {
    return {
      category: ServiceCategoryEnum.OTHER,
      freeTextDescription: trimmed,
    };
  }

  if (
    expanded.length === 1 &&
    expanded[0] === ServiceCategoryEnum.OTHER
  ) {
    return { category: ServiceCategoryEnum.OTHER };
  }

  return { category: trimmed };
}

/** Keywords for Other-category jobs from quote content plus optional free-text category. */
export function buildOtherJobKeywords(
  processedQuote?: OtherJobQuoteContext | null,
  quoteUpload?: OtherJobUploadContext | null,
  freeTextDescription?: string | null,
): string[] {
  const keywords = new Set(
    extractOtherJobKeywordsFromQuote(processedQuote, quoteUpload),
  );

  for (const word of extractMatchKeywords(freeTextDescription || "")) {
    keywords.add(word);
  }

  return Array.from(keywords);
}

/** Human-readable summary stored on invite bids for admin/reference. */
export function buildOtherJobMatchSummary(keywords: string[]): string | undefined {
  if (!keywords.length) {
    return undefined;
  }

  return keywords.slice(0, 12).join(", ");
}

/**
 * Match vendor Other description against job keywords extracted from the quote.
 */
export function vendorOtherDescriptionMatchesJobKeywords(
  vendorDescription?: string | null,
  jobKeywords: string[] = [],
): boolean {
  if (!vendorDescription?.trim() || jobKeywords.length === 0) {
    return false;
  }

  const vendorKeywords = new Set(extractMatchKeywords(vendorDescription));
  if (vendorKeywords.size === 0) {
    return false;
  }

  const overlap = jobKeywords.filter((keyword) => vendorKeywords.has(keyword));
  const requiredOverlap =
    jobKeywords.length === 1 ? 1 : Math.min(2, jobKeywords.length);

  return overlap.length >= requiredOverlap;
}

/**
 * Returns true when two free-text "Other" service descriptions are similar enough
 * to treat the vendor as relevant for the job.
 */
export function otherServiceDescriptionsMatch(
  vendorDescription?: string | null,
  jobDescription?: string | null,
): boolean {
  if (!vendorDescription?.trim() || !jobDescription?.trim()) {
    return false;
  }

  const vendor = normalizeOtherServiceDescription(vendorDescription);
  const job = normalizeOtherServiceDescription(jobDescription);

  if (!vendor || !job) {
    return false;
  }

  if (vendor === job) {
    return true;
  }

  if (vendor.includes(job) || job.includes(vendor)) {
    return true;
  }

  return vendorOtherDescriptionMatchesJobKeywords(
    vendorDescription,
    extractMatchKeywords(jobDescription),
  );
}

export function vendorHasStandardCategory(
  vendorCategories: string[],
  jobCategory: string,
): boolean {
  const jobCategories = expandServiceCategoriesForJobMatch(jobCategory);
  if (jobCategories.includes(ServiceCategoryEnum.OTHER)) {
    return false;
  }

  if (jobCategories.length === 0) {
    return false;
  }

  const jobVariants = new Set(
    jobCategories.flatMap((category) =>
      expandServiceCategoryForFilter(category),
    ),
  );

  const normalizedVendorCategories = normalizeServiceCategories(vendorCategories);

  return normalizedVendorCategories.some((vendorCategory) => {
    const vendorVariants = expandServiceCategoryForFilter(vendorCategory);
    return vendorVariants.some((variant) => jobVariants.has(variant));
  });
}

export function vendorHasOtherCategory(vendorCategories: string[]): boolean {
  return normalizeServiceCategories(vendorCategories).includes(
    ServiceCategoryEnum.OTHER,
  );
}

export interface VendorJobCategoryMatchInput {
  vendorCategories: string[];
  vendorOtherDescription?: string | null;
  jobCategory: string;
  /** Keywords extracted from the quote for Other jobs */
  jobKeywords?: string[];
  /** Optional admin/manual override text */
  jobOtherDescription?: string | null;
}

/**
 * Determines whether a vendor should receive a bid opportunity for a job category.
 * - Standard categories: exact canonical match (supports legacy aliases).
 * - Multi-select vendors: match if any selected category matches.
 * - OTHER jobs: vendors with OTHER whose description shares keywords with the quote.
 */
export function vendorMatchesJobCategory(
  input: VendorJobCategoryMatchInput,
): boolean {
  const jobCategory = normalizeServiceCategory(input.jobCategory);

  if (jobCategory === ServiceCategoryEnum.OTHER) {
    if (!vendorHasOtherCategory(input.vendorCategories)) {
      return false;
    }

    if (!input.vendorOtherDescription?.trim()) {
      return false;
    }

    if (input.jobKeywords?.length) {
      return vendorOtherDescriptionMatchesJobKeywords(
        input.vendorOtherDescription,
        input.jobKeywords,
      );
    }

    if (input.jobOtherDescription?.trim()) {
      return otherServiceDescriptionsMatch(
        input.vendorOtherDescription,
        input.jobOtherDescription,
      );
    }

    return false;
  }

  return vendorHasStandardCategory(input.vendorCategories, jobCategory);
}

export function buildServiceCategoryMongoFilter(
  jobCategory: string,
): Record<string, unknown> | null {
  const jobCategories = expandServiceCategoriesForJobMatch(jobCategory);

  if (jobCategories.includes(ServiceCategoryEnum.OTHER)) {
    return {
      service_categories: ServiceCategoryEnum.OTHER,
    };
  }

  if (jobCategories.length === 0) {
    return null;
  }

  const categoryVariants = [
    ...new Set(
      jobCategories.flatMap((category) =>
        expandServiceCategoryForFilter(category),
      ),
    ),
  ];

  return {
    $or: categoryVariants.map((category) => ({
      service_categories: new RegExp(`^${category}$`, "i"),
    })),
  };
}

export function requiresOtherServiceDescription(
  categories: string[] | undefined | null,
): boolean {
  if (!categories?.length) {
    return false;
  }

  return vendorHasOtherCategory(categories);
}
