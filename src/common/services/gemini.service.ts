import { Injectable, Logger, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectModel } from "@nestjs/mongoose";
import { GoogleGenAI } from "@google/genai";
import axios from "axios";
import { createHash } from "crypto";
import { Model } from "mongoose";

import {
  ServiceCategoryEnum,
  normalizeServiceCategory,
} from "../constants/service-categories.constant";
import {
  DocumentInfo,
  ItemAnalysisStatus,
  VERDICT_INCLUDED,
  VERDICT_UNABLE_TO_BENCHMARK,
  buildQualityFlags,
  detectCostAddingExclusions,
  detectScopeDuplicateCharges,
  mergeDuplicateChargeFindings,
  isBundledInstallLaborItem,
  isIncludedLaborItem,
  isZeroPricedLine,
  isPostWorkDocument,
  isUnbenchmarkableItem,
  mergeWarrantiesIntoNotes,
  moveDiscountRowsToQuoteDiscount,
  movePlaceholderRowsToExclusions,
  normalizeDocumentType,
  resolveLaborPricingBasis,
  resolveLinePricingBasis,
  withoutCatchAllExclusions,
} from "../utils/quote-analysis-guards.util";
import {
  canonicalPrintedUnit,
  detectUnitFromText,
  unitsConflict,
} from "../utils/line-item-unit.util";
import {
  LineItem,
  VendorInfo,
  QuoteTotals,
  TransparencyIssues,
  FairnessAnalysis,
  TransparencyAnalysis,
  ReportSummary,
  TermsAndConditions,
  QuoteNotesAndConditions,
} from "../../database/schemas/processed-quote.schema";
import {
  MarketPricingCache,
  MarketPricingCacheDocument,
} from "../../database/schemas/market-pricing-cache.schema";
import {
  normalizeLineItemPricing,
  normalizeLaborItemPricing,
} from "../utils/line-item-pricing.util";
import { UploadService } from "../../modules/upload/upload.service";

interface StructuredQuoteData {
  customer_info?: CustomerInfo;
  vendor_info?: VendorInfo;
  line_items?: LineItem[];
  labor_items?: LaborItem[];
  fees_and_taxes_items?: FeesAndTaxesItem[];
  quote_totals?: QuoteTotals;
  transparency_issues?: TransparencyIssues;
  terms_and_conditions?: TermsAndConditions;
  notes_and_conditions?: QuoteNotesAndConditions;
  /** Quote vs invoice detection and document metadata. */
  document_info?: DocumentInfo;
}

interface CustomerInfo {
  customer_name?: string;
  customer_location?: string;
  customer_zip_code?: string;
  customer_contact_info?: string;
}

interface LaborItem {
  item_name?: string;
  description?: string;
  labor_hours?: number;
  labor_hours_assumed_from_missing?: boolean;
  hourly_rate?: number;
  hourly_rate_assumed_from_total?: boolean;
  labor_total?: number;
  /** "per_hour" when hours/rate are known; "job_total" when only a lump sum was printed. */
  pricing_basis?: string;
}

interface FeesAndTaxesItem {
  item_name?: string;
  description?: string;
  fee_type?: string;
  amount?: number;
}

interface MarketPricingGrounding {
  sources?: { uri?: string; title?: string; domain?: string }[];
  web_search_queries?: string[];
}

interface AnalysisResult {
  report_location?: string;
  line_item_market_pricing?: LineItemMarketPricing[];
  labor_market_pricing?: LaborMarketPricing[];
  fairness_analysis?: FairnessAnalysis;
  transparency_analysis?: TransparencyAnalysis;
  report_summary?: ReportSummary;
  line_item_analysis?: any[];
  labor_item_analysis?: any[];
  should_restore_quote_limit?: boolean;
  market_value_warning?: boolean;
  has_missing_unit_prices?: boolean;
  /** Populated when Google Search grounding is used for benchmarks. */
  market_pricing_grounding?: MarketPricingGrounding;
  /** Which model / prompt versions / benchmarks produced this report (audit trail). */
  analysis_meta?: Record<string, any>;
}

interface LaborMarketPricing {
  item_name: string;
  benchmark_price_per_hour: {
    min: number;
    max: number;
    average: number;
  };
}

interface LineItemMarketPricing {
  item_name: string;
  /** Unit the benchmark range is priced in (should equal the item's unit). */
  benchmark_unit?: string | null;
  benchmark_price_range: {
    min: number;
    max: number;
    average: number;
  };
}
@Injectable()
export class GeminiService {
  private readonly logger = new Logger(GeminiService.name);
  private readonly genAI: GoogleGenAI;
  private readonly model: string;
  private readonly googleMapsApiKey?: string;
  // v4: pricing_basis (installed packages / included / allowance / lump-sum
  // labor), benchmarkability and item_index. Bumped so cached v3 benchmarks
  // (built under the old rules) are not reused.
  // v5: line-item unit taken from the printed unit + benchmark_unit returned
  // by the AI. Bumped so v4 benchmarks priced in a wrong unit are not reused.
  // v6: multi-package bundled rows are priced as the whole row
  // (package_quantity / benchmark_quantity). Bumped so v5 ranges are not reused.
  private readonly marketPromptVersion = "v6-package-whole-row";
  /** Version tag for the extraction prompt; stored on each report for audits. */
  private readonly extractionPromptVersion = "v2.3-not-included-rows";
  private readonly marketCacheTtlHours: number;
  private readonly requireWebSearchForPricing: boolean;

  constructor(
    private readonly configService: ConfigService,
    private readonly uploadService: UploadService,
    @InjectModel(MarketPricingCache.name)
    private readonly marketPricingCacheModel: Model<MarketPricingCacheDocument>,
  ) {
    const apiKey = this.configService.get<string>("GEMINI_API_KEY");
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is required but not provided");
    }

    // Get model from environment variable; 2.5-pro is blocked for new Gemini projects
    this.model =
      this.configService.get<string>("GEMINI_MODEL") ||
      "gemini-3.1-pro-preview";
    this.googleMapsApiKey = this.configService.get<string>(
      "GOOGLE_MAPS_API_KEY",
    );
    this.marketCacheTtlHours = Math.max(
      1,
      Number(
        this.configService.get<string>("MARKET_PRICING_CACHE_TTL_HOURS"),
      ) || 24 * 30,
    );
    this.requireWebSearchForPricing =
      this.configService.get<string>("MARKET_PRICING_REQUIRE_WEB_SEARCH") ===
      "true";
    this.logger.log(`Gemini Service initialized with model: ${this.model}`);
    this.logger.log(
      `Market pricing optional full web-search pass: ${this.requireWebSearchForPricing ? "enabled" : "disabled"} (set MARKET_PRICING_REQUIRE_WEB_SEARCH=true to enable)`,
    );

    this.genAI = new GoogleGenAI({ apiKey });
  }

  /**
   * Extract web source URLs from Gemini response when googleSearch grounding is enabled.
   */
  private extractMarketPricingGrounding(
    response: any,
  ): MarketPricingGrounding | undefined {
    const meta = response?.candidates?.[0]?.groundingMetadata;
    if (!meta) return undefined;

    const chunks =
      meta.groundingChunks ?? meta.grounding_chunks ?? ([] as any[]);
    const queries =
      meta.webSearchQueries ?? meta.web_search_queries ?? undefined;

    const rawSources: { uri?: string; title?: string; domain?: string }[] = [];
    for (const chunk of chunks) {
      const web = chunk?.web;
      if (web?.uri) {
        rawSources.push({
          uri: web.uri,
          title: web.title,
          domain: web.domain,
        });
      }
    }

    const seen = new Set<string>();
    const sources = rawSources.filter((s) => {
      const key = s.uri || `${s.title || ""}:${s.domain || ""}`;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (sources.length === 0 && (!queries || queries.length === 0)) {
      return undefined;
    }

    return {
      sources,
      web_search_queries: queries,
    };
  }

  /**
   * Helper method to format Gemini API errors into user-friendly messages
   */
  private formatGeminiError(error: any): string {
    const errorMessage = error?.message || String(error);
    const errorString = String(error);

    // Check for Gemini API error format: {"error":{"code":503,"message":"...","status":"UNAVAILABLE"}}
    try {
      const errorObj = typeof error === "string" ? JSON.parse(error) : error;
      if (errorObj?.error) {
        const geminiError = errorObj.error;
        if (geminiError.code === 503 || geminiError.status === "UNAVAILABLE") {
          return "The Gemini AI service is currently overloaded. Please try again in a few moments.";
        }
        if (geminiError.message) {
          return geminiError.message;
        }
      }
    } catch (e) {
      // Not a JSON error, continue with string matching
    }

    // Check for overloaded/503 errors in message
    if (
      errorMessage.includes("503") ||
      errorMessage.includes("overloaded") ||
      errorMessage.includes("UNAVAILABLE") ||
      errorString.includes("503") ||
      errorString.includes("overloaded") ||
      errorString.includes("UNAVAILABLE")
    ) {
      return "The Gemini AI service is currently overloaded. Please try again in a few moments.";
    }

    // Check for rate limit errors
    if (
      errorMessage.includes("429") ||
      errorMessage.includes("rate limit") ||
      errorString.includes("429") ||
      errorString.includes("rate limit")
    ) {
      return "Too many requests to the Gemini AI service. Please wait a moment and try again.";
    }

    // Check for authentication errors
    if (
      errorMessage.includes("401") ||
      errorMessage.includes("403") ||
      errorMessage.includes("unauthorized") ||
      errorMessage.includes("forbidden") ||
      errorString.includes("401") ||
      errorString.includes("403")
    ) {
      return "Authentication error with Gemini AI service. Please contact support if this issue persists.";
    }

    // Check for network/timeout errors (undici often surfaces TLS/DNS as "fetch failed")
    if (
      errorMessage.includes("timeout") ||
      errorMessage.includes("ECONNREFUSED") ||
      errorMessage.includes("ECONNRESET") ||
      errorMessage.includes("ETIMEDOUT") ||
      errorMessage.includes("fetch failed") ||
      errorMessage.includes("network") ||
      errorString.includes("timeout") ||
      errorString.includes("ECONNREFUSED") ||
      errorString.includes("fetch failed")
    ) {
      return "Connection issue with Gemini AI service. Please check your internet connection and try again.";
    }

    // Default error message
    return (
      errorMessage ||
      "Failed to process quote with Gemini AI. Please try again."
    );
  }

  /**
   * Structure and analyze quote data using OpenAI with MAXIMUM accuracy
   * Now accepts file URL directly instead of extracted text
   */
  async structureAndAnalyzeQuote(
    fileUrl: string,
    mimeType?: string,
    zipCode?: string,
    serviceCategory?: string,
    /** When set (e.g. quote upload `file_name`), stored on market_pricing_cache for DB inspection. */
    cacheFileName?: string,
    filePath?: string,
  ): Promise<{
    structured_data: StructuredQuoteData;
    analysis: AnalysisResult;
    /** Raw model output for audits / regression replays (stored hidden). */
    ai_raw_responses?: { extraction_json?: string };
  }> {
    try {
      this.logger.log(
        "Starting comprehensive Gemini quote analysis with direct file URL",
      );
      this.logger.log(`Processing file: ${fileUrl}`);

      // First, structure the data with detailed extraction from file URL
      const structureResult = await this.zstructureQuoteData(
        fileUrl,
        mimeType,
        filePath,
      );

      // Proceed with analysis (hold flow removed - continue processing as normal)
      const structuredData = structureResult as StructuredQuoteData;

      this.normalizeVendorServiceCategory(structuredData, serviceCategory);

      const marketCacheFileLabel = this.deriveMarketCacheFileLabel(
        cacheFileName,
        fileUrl,
      );

      // Then, perform comprehensive analysis with dynamic pricing
      const analysis = await this.analyzeQuote(
        structuredData,
        zipCode,
        serviceCategory,
        marketCacheFileLabel,
      );

      this.logger.log("Gemini processing completed successfully");

      return {
        structured_data: structuredData,
        analysis,
        ai_raw_responses: {
          extraction_json: (structuredData as any).__rawExtractionJson,
        },
      };
    } catch (error) {
      // If it's already a BadRequestException with transparency_issues, re-throw as-is
      if (
        error instanceof BadRequestException &&
        typeof error.getResponse() === "object" &&
        error.getResponse() !== null
      ) {
        const errorResponse = error.getResponse() as any;
        if (errorResponse.transparency_issues) {
          // Preserve the original error with transparency_issues
          throw error;
        }
      }

      this.logger.error(`Error in Gemini processing: ${error.message}`);
      const userFriendlyMessage = this.formatGeminiError(error);
      throw new BadRequestException(userFriendlyMessage);
    }
  }

  /**
   * vendor_info.service_category is shown in the report header and used to
   * match vendors for bids. The model sometimes copies the company name or
   * tagline instead of the trade. Keep it only when it maps to a known
   * category; otherwise fall back to the category selected at upload.
   * Unknown values with no valid fallback are left unchanged.
   */
  private normalizeVendorServiceCategory(
    structuredData: StructuredQuoteData,
    uploadServiceCategory?: string,
  ): void {
    if (!structuredData) return;
    const valid = new Set<string>(Object.values(ServiceCategoryEnum));
    const toValid = (raw?: string): string | null => {
      if (!raw || !String(raw).trim()) return null;
      const candidates = [
        normalizeServiceCategory(String(raw)),
        normalizeServiceCategory(
          String(raw)
            .trim()
            .replace(/[^a-zA-Z0-9]+/g, "_")
            .replace(/^_+|_+$/g, ""),
        ),
      ];
      return candidates.find((c) => valid.has(c)) ?? null;
    };

    if (!structuredData.vendor_info) {
      structuredData.vendor_info = {} as VendorInfo;
    }
    const raw = structuredData.vendor_info.service_category;
    const fromAi = toValid(raw);
    const resolved = fromAi ?? toValid(uploadServiceCategory);
    if (resolved && resolved !== raw) {
      this.logger.log(
        `[ServiceCategory] vendor_info.service_category "${raw ?? ""}" -> "${resolved}" (source=${fromAi ? "ai" : "upload"})`,
      );
      structuredData.vendor_info.service_category = resolved;
    }
  }

  private isLikelyInvalidLocation(value?: string): boolean {
    if (value === null || value === undefined || value === "") return true;
    // AI output may return numbers here (e.g. after JSON repair).
    const normalized = String(value).trim();
    if (!normalized) return true;
    return /^(n\/a|na|null|undefined|unknown|not available|none|-+)$/i.test(
      normalized,
    );
  }

  private isValidUsZip(value?: string): boolean {
    if (value === null || value === undefined || value === "") return false;
    const zip = String(value).trim();
    return /^\d{5}(?:-\d{4})?$/.test(zip);
  }

  private async isValidZipWithGoogle(zipCode?: string): Promise<boolean> {
    if (!this.isValidUsZip(zipCode) || !this.googleMapsApiKey) {
      if (!this.googleMapsApiKey) {
        this.logger.warn(
          "GOOGLE_MAPS_API_KEY missing. Skipping Google zip validation.",
        );
      }
      return false;
    }

    try {
      const normalizedZip = zipCode!.trim();
      const response = await axios.get(
        "https://maps.googleapis.com/maps/api/geocode/json",
        {
          params: {
            address: normalizedZip,
            components: `postal_code:${normalizedZip}|country:US`,
            key: this.googleMapsApiKey,
          },
          timeout: 8000,
        },
      );

      if (
        response.data?.status !== "OK" ||
        !Array.isArray(response.data?.results) ||
        response.data.results.length === 0
      ) {
        this.logger.log(
          `Google zip validation: ${normalizedZip} -> invalid (${response.data?.status || "UNKNOWN_STATUS"})`,
        );
        return false;
      }

      const isValid = response.data.results.some((result: any) =>
        (result.address_components || []).some(
          (component: any) =>
            Array.isArray(component.types) &&
            component.types.includes("postal_code") &&
            typeof component.long_name === "string" &&
            component.long_name.startsWith(normalizedZip.slice(0, 5)),
        ),
      );
      this.logger.log(
        `Google zip validation: ${normalizedZip} -> ${isValid ? "valid" : "invalid"}`,
      );
      return isValid;
    } catch (error) {
      this.logger.warn(
        `Google zip validation failed for ${zipCode}: ${error.message}`,
      );
      return false;
    }
  }

  private async resolveMarketPricingLocation(
    structuredData: StructuredQuoteData,
    zipCode?: string,
  ): Promise<string> {
    const customerZip = structuredData?.customer_info?.customer_zip_code;
    const customerLocation = structuredData?.customer_info?.customer_location;
    const vendorZip = structuredData?.vendor_info?.zip_code;
    const vendorLocation = structuredData?.vendor_info?.location;

    if (await this.isValidZipWithGoogle(zipCode)) {
      const resolved = zipCode!.trim();
      this.logger.log(
        `Market pricing location resolved from request zipCode: ${resolved}`,
      );
      return resolved;
    }
    if (await this.isValidZipWithGoogle(customerZip)) {
      const resolved = customerZip!.trim();
      this.logger.log(
        `Market pricing location resolved from customer zip: ${resolved}`,
      );
      return resolved;
    }
    if (!this.isLikelyInvalidLocation(customerLocation)) {
      const resolved = customerLocation!.trim();
      this.logger.log(
        `Market pricing location resolved from customer location text: ${resolved}`,
      );
      return resolved;
    }
    if (await this.isValidZipWithGoogle(vendorZip)) {
      const resolved = vendorZip!.trim();
      this.logger.log(
        `Market pricing location resolved from vendor zip: ${resolved}`,
      );
      return resolved;
    }
    if (!this.isLikelyInvalidLocation(vendorLocation)) {
      const resolved = vendorLocation!.trim();
      this.logger.log(
        `Market pricing location resolved from vendor location text: ${resolved}`,
      );
      return resolved;
    }

    this.logger.warn(
      "No valid location/zip detected. Falling back to Los Angeles, CA for market pricing.",
    );
    return "Los Angeles, CA";
  }

  private normalizePricingText(value?: string): string {
    if (!value) return "";
    return value
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  /**
   * Canonical join key between vendor line/labor rows and market-pricing rows.
   * Matches the line identity used in {@link buildPricingFingerprint} (item_name || description).
   */
  private marketPricingRowKey(itemName?: string, description?: string): string {
    return this.normalizePricingText(itemName || description || "");
  }

  /** Resolve market benchmark row for a vendor line item (normalized key, legacy name, then index if aligned). */
  private findLineItemMarketPricingEntry(
    lineItem: any,
    marketList: any[] | undefined,
    options?: { vendorLineIndex?: number; vendorLineCount?: number },
  ): any | undefined {
    if (!lineItem || !Array.isArray(marketList) || marketList.length === 0) {
      return undefined;
    }
    const vendorKey = this.marketPricingRowKey(
      lineItem?.item_name,
      lineItem?.description,
    );
    const idx = options?.vendorLineIndex;
    const byItemIndex = (candidates: any[]) =>
      typeof idx === "number"
        ? candidates.find((ai) => Number(ai?.item_index) === idx)
        : undefined;

    if (vendorKey.length > 0) {
      const matches = marketList.filter(
        (ai) =>
          this.marketPricingRowKey(ai?.item_name, ai?.description) ===
          vendorKey,
      );
      if (matches.length === 1) return matches[0];
      if (matches.length > 1) {
        // Several rows share a name: the echoed item_index disambiguates.
        const indexed = byItemIndex(matches);
        if (indexed) return indexed;
        const want = String(lineItem?.item_name || "")
          .trim()
          .toLowerCase();
        if (want) {
          const exact = matches.find(
            (m) =>
              String(m?.item_name || "")
                .trim()
                .toLowerCase() === want,
          );
          if (exact) return exact;
        }
        return matches[0];
      }
    }
    const legacy = String(lineItem?.item_name || "")
      .trim()
      .toLowerCase();
    if (legacy) {
      const hit = marketList.find(
        (ai) =>
          String(ai?.item_name || "")
            .trim()
            .toLowerCase() === legacy,
      );
      if (hit) return hit;
    }

    // The model echoed our item_index (v4 prompt) but changed the name.
    const indexedOnly = byItemIndex(marketList);
    if (indexedOnly) return indexedOnly;

    const cnt = options?.vendorLineCount;
    if (
      typeof idx === "number" &&
      typeof cnt === "number" &&
      cnt > 0 &&
      marketList.length === cnt &&
      idx >= 0 &&
      idx < marketList.length
    ) {
      return marketList[idx];
    }

    return undefined;
  }

  /** Resolve market benchmark row for a vendor labor item (same rules as line items). */
  private findLaborMarketPricingEntry(
    laborItem: any,
    marketList: any[] | undefined,
    options?: { vendorLineIndex?: number; vendorLineCount?: number },
  ): any | undefined {
    return this.findLineItemMarketPricingEntry(laborItem, marketList, options);
  }

  private normalizePricingNumber(value: any): number | null {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return null;
    return Number(parsed.toFixed(2));
  }

  /**
   * Gemini sometimes returns 0 for missing fee/tax amounts. Coerce numeric 0 to null
   * on fees_and_taxes_items only so "no fee line" is not confused with a real $0 fee.
   * Line and labor vendor prices are left as returned (0 is allowed when no price is stated).
   */
  private coerceZeroVendorPricesToNull(structuredData: any): void {
    const isNumericZero = (v: any): boolean => {
      if (v == null || v === "") return false;
      const n = Number(v);
      return Number.isFinite(n) && n === 0;
    };

    let touched = 0;
    for (const item of structuredData?.fees_and_taxes_items || []) {
      if (item && isNumericZero(item.amount)) {
        item.amount = null;
        touched++;
      }
    }

    if (touched > 0) {
      this.logger.warn(
        `[VendorPricing] Coerced ${touched} numeric zero fee/tax amount(s) to null`,
      );
    }
  }

  private buildPricingFingerprint(
    structuredData: StructuredQuoteData,
    category: string,
    location: string,
  ): string {
    const normalizeLine = (item: any) => ({
      key: this.normalizePricingText(item?.item_name || item?.description),
      classification: this.normalizePricingText(
        item?.classification_tag || "other",
      ),
      unit: this.normalizePricingText(item?.unit || ""),
      model: this.normalizePricingText(item?.model_number || ""),
      brand: this.normalizePricingText(item?.brand || ""),
      basis: resolveLinePricingBasis(item),
      // Whole-row prices of multi-package bundled rows depend on the count.
      package_quantity: this.packageQuantityForLineItem(item),
    });

    const normalizeLabor = (item: any) => ({
      key: this.normalizePricingText(item?.item_name || item?.description),
      scope: this.normalizePricingText(item?.description || ""),
      basis: resolveLaborPricingBasis(item),
    });

    const canonicalPayload = {
      category: this.normalizePricingText(category),
      location: this.normalizePricingText(location),
      line_items: (structuredData?.line_items || [])
        .map(normalizeLine)
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      labor_items: (structuredData?.labor_items || [])
        .map(normalizeLabor)
        .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      prompt_version: this.marketPromptVersion,
      model: this.model,
    };

    return createHash("sha256")
      .update(JSON.stringify(canonicalPayload))
      .digest("hex");
  }

  /**
   * Every market benchmark band must be a positive min/max with max > min (never 0-0, never null).
   * When the model returns invalid or missing values, derive a minimal conservative band so UI and verdict logic never show empty ranges.
   */
  private ensurePositiveMarketBenchmarkBand(
    rawMin: any,
    rawMax: any,
  ): { min: number; max: number; average: number } {
    const minN = this.normalizePricingNumber(rawMin);
    const maxN = this.normalizePricingNumber(rawMax);

    if (minN != null && maxN != null && maxN > minN) {
      const min = Number(minN.toFixed(2));
      const max = Number(maxN.toFixed(2));
      return {
        min,
        max,
        average: Number(((min + max) / 2).toFixed(2)),
      };
    }

    if (minN != null) {
      const max = Number(Math.max(minN * 1.35, minN + 1).toFixed(2));
      return {
        min: Number(minN.toFixed(2)),
        max,
        average: Number(((minN + max) / 2).toFixed(2)),
      };
    }

    if (maxN != null) {
      const min = Number(Math.max(1, maxN / 1.35).toFixed(2));
      const max = Number(maxN.toFixed(2));
      if (max <= min) {
        const max2 = Number((min + 1).toFixed(2));
        return {
          min,
          max: max2,
          average: Number(((min + max2) / 2).toFixed(2)),
        };
      }
      return {
        min,
        max,
        average: Number(((min + max) / 2).toFixed(2)),
      };
    }

    return { min: 1, max: 2, average: 1.5 };
  }

  private sanitizeMarketPricingAnalysis(analysis: any): any {
    const normalized = {
      ...analysis,
      line_item_market_pricing: Array.isArray(
        analysis?.line_item_market_pricing,
      )
        ? analysis.line_item_market_pricing
        : [],
      labor_market_pricing: Array.isArray(analysis?.labor_market_pricing)
        ? analysis.labor_market_pricing
        : [],
    };

    normalized.line_item_market_pricing =
      normalized.line_item_market_pricing.map((item: any) => {
        const range = this.ensurePositiveMarketBenchmarkBand(
          item?.benchmark_price_range?.min,
          item?.benchmark_price_range?.max,
        );
        return {
          ...item,
          benchmark_price_range: {
            min: range.min,
            max: range.max,
            average: range.average,
          },
        };
      });

    normalized.labor_market_pricing = normalized.labor_market_pricing.map(
      (item: any) => {
        const range = this.ensurePositiveMarketBenchmarkBand(
          item?.benchmark_price_per_hour?.min,
          item?.benchmark_price_per_hour?.max,
        );
        return {
          ...item,
          benchmark_price_per_hour: {
            min: range.min,
            max: range.max,
            average: range.average,
          },
        };
      },
    );

    return normalized;
  }

  /**
   * Human-readable label for market cache rows: prefer explicit upload name, else URL path tail.
   */
  private deriveMarketCacheFileLabel(
    explicitFileName?: string,
    fileUrl?: string,
  ): string | undefined {
    const trimmed = explicitFileName?.trim();
    if (trimmed) return trimmed.slice(0, 512);
    const raw = fileUrl?.trim();
    if (!raw) return undefined;
    try {
      const u = new URL(raw);
      const segments = u.pathname.split("/").filter(Boolean);
      const base = segments.pop();
      if (!base) return undefined;
      return decodeURIComponent(base).slice(0, 512);
    } catch {
      const parts = raw.split(/[/\\]/).filter(Boolean);
      const last = parts.pop();
      if (!last) return undefined;
      try {
        return decodeURIComponent(last).slice(0, 512);
      } catch {
        return last.slice(0, 512);
      }
    }
  }

  private async getCachedMarketPricing(
    fingerprint: string,
  ): Promise<AnalysisResult | null> {
    const cached = await this.marketPricingCacheModel
      .findOne({ fingerprint, expires_at: { $gt: new Date() } })
      .lean();
    if (!cached) return null;

    this.logger.log(
      `[MarketCache] hit for fingerprint=${fingerprint.slice(0, 12)}`,
    );
    return {
      line_item_market_pricing: cached.line_item_market_pricing || [],
      labor_market_pricing: cached.labor_market_pricing || [],
      market_pricing_grounding: cached.market_pricing_grounding,
    };
  }

  private async setCachedMarketPricing(
    fingerprint: string,
    analysis: AnalysisResult,
    serviceCategory?: string,
    reportLocation?: string,
    pricingSource: string = "base+websearch",
    cacheFileName?: string,
  ): Promise<void> {
    const expiresAt = new Date(
      Date.now() + this.marketCacheTtlHours * 60 * 60 * 1000,
    );

    await this.marketPricingCacheModel.findOneAndUpdate(
      { fingerprint },
      {
        $set: {
          fingerprint,
          model: this.model,
          prompt_version: this.marketPromptVersion,
          service_category: serviceCategory || null,
          report_location: reportLocation || null,
          file_name: cacheFileName?.trim()
            ? cacheFileName.trim().slice(0, 512)
            : null,
          line_item_market_pricing: analysis.line_item_market_pricing || [],
          labor_market_pricing: analysis.labor_market_pricing || [],
          market_pricing_grounding: analysis.market_pricing_grounding,
          pricing_source: pricingSource,
          expires_at: expiresAt,
        },
      },
      { upsert: true },
    );
    this.logger.log(
      `[MarketCache] stored fingerprint=${fingerprint.slice(0, 12)} ttl_hours=${this.marketCacheTtlHours} file_name=${cacheFileName || "n/a"}`,
    );
  }

  private async runWebSearchPricingPass(
    structuredData: StructuredQuoteData,
    category: string,
    location: string,
  ): Promise<{ parsed: any; grounding?: MarketPricingGrounding }> {
    const webSearchSystemPrompt = this.buildMarketPricingSystemPrompt(true);
    const webSearchUserPrompt = this.buildMarketPricingUserPrompt(
      structuredData,
      category,
      location,
      { forWebSearch: true },
    );
    const webSearchResponse = await this.genAI.models.generateContent({
      model: this.model || "gemini-3.1-pro-preview",
      contents: `System: ${webSearchSystemPrompt}\n\nUser: ${webSearchUserPrompt}`,
      config: {
        temperature: 0,
        topP: 0.01,
        tools: [{ googleSearch: {} } as any],
      },
    });
    const webSearchContent = webSearchResponse.text;
    if (!webSearchContent) {
      throw new Error("No response from Gemini web-search market pass");
    }
    const webSearchJson = this.extractJsonFromContent(webSearchContent);
    const grounding = this.extractMarketPricingGrounding(webSearchResponse);
    if ((grounding?.sources?.length ?? 0) > 0) {
      this.logger.log(
        `[MarketPricing] grounding_sources=${grounding!.sources!.length} queries=${grounding?.web_search_queries?.length ?? 0}`,
      );
    }
    return {
      parsed: JSON.parse(webSearchJson),
      grounding,
    };
  }

  private isLikelyTransientGeminiNetworkError(error: any): boolean {
    const parts = [
      error?.message,
      error?.cause?.message,
      error?.cause?.code,
      String(error),
    ]
      .filter(Boolean)
      .map((s) => String(s).toLowerCase());
    const blob = parts.join(" ");
    return (
      blob.includes("fetch failed") ||
      blob.includes("econnreset") ||
      blob.includes("etimedout") ||
      blob.includes("socket hang up") ||
      blob.includes("econnrefused") ||
      blob.includes("enotfound") ||
      blob.includes("network") ||
      blob.includes("undici")
    );
  }

  /**
   * Google Search grounding calls are slower and can fail with transient undici
   * "fetch failed" errors; retry a few times before surfacing to callers.
   */
  private async runWebSearchPricingPassWithRetry(
    structuredData: StructuredQuoteData,
    category: string,
    location: string,
    attempts = 3,
  ): Promise<{ parsed: any; grounding?: MarketPricingGrounding }> {
    let lastError: any;
    for (let i = 0; i < attempts; i++) {
      try {
        return await this.runWebSearchPricingPass(
          structuredData,
          category,
          location,
        );
      } catch (e) {
        lastError = e;
        const transient = this.isLikelyTransientGeminiNetworkError(e);
        if (!transient || i === attempts - 1) {
          throw e;
        }
        const delayMs = 1000 * 2 ** i;
        this.logger.warn(
          `[MarketPricing] web-search generateContent attempt ${i + 1}/${attempts} failed (${(e as any)?.message || e}); retrying in ${delayMs}ms`,
        );
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
    throw lastError;
  }

  /**
   * Analyze quote with retry logic for malformed JSON.
   */
  private async analyzeQuoteWithRetry(
    structuredData: StructuredQuoteData,
    zipCode?: string,
    serviceCategory?: string,
    retryCount: number = 0,
    /** Completed pricing passes in this request chain (cache read does not increment). */
    analysisCount: number = 0,
    /** When true, skip Mongo market cache so fairness retries always re-price. */
    skipCache: boolean = false,
    /** Stored on market_pricing_cache.file_name when a new cache row is written. */
    cacheFileName?: string,
  ): Promise<AnalysisResult> {
    const normalizedLineItems = Array.isArray(structuredData?.line_items)
      ? structuredData.line_items
      : [];
    const normalizedLaborItems = Array.isArray(structuredData?.labor_items)
      ? structuredData.labor_items
      : [];

    const category =
      serviceCategory ||
      structuredData?.vendor_info?.service_category ||
      "General";
    const location = await this.resolveMarketPricingLocation(
      structuredData,
      zipCode,
    );
    const pricingFingerprint = this.buildPricingFingerprint(
      structuredData,
      category,
      location,
    );
    this.logger.warn(
      `[LocationResolution] final_market_pricing_location="${location}" request_zip="${zipCode || ""}" customer_zip="${structuredData?.customer_info?.customer_zip_code || ""}" vendor_zip="${structuredData?.vendor_info?.zip_code || ""}"`,
    );
    const transparencyIssues = structuredData?.transparency_issues;
    const totalItems = normalizedLineItems.length + normalizedLaborItems.length;
    const transparencyScore = this.buildTransparencyScore(
      transparencyIssues,
      totalItems,
    );
    const systemPrompt = this.buildMarketPricingSystemPrompt();
    // Pass 1: exclude vendor pricing details from benchmark generation context.
    const lineItemIndexesWithPricing = new Set<number>();
    const laborItemIndexesWithPricing = new Set<number>();
    const updatedStructuredData = this.buildMarketPricingContextPayload(
      structuredData,
      lineItemIndexesWithPricing,
      laborItemIndexesWithPricing,
      "pass1-reference-only-pricing",
    );
    const userPrompt = this.buildMarketPricingUserPrompt(
      updatedStructuredData,
      category,
      location,
    );

    if (analysisCount > 8) {
      this.logger.error(
        `[MarketPricing] max fairness retry depth exceeded (analysisCount=${analysisCount})`,
      );
      throw new BadRequestException(
        "Quote analysis could not complete market pricing within safe retry limits. Please try again.",
      );
    }

    const cachedMarketPricing = skipCache
      ? null
      : await this.getCachedMarketPricing(pricingFingerprint);
    const fromCache = !!cachedMarketPricing;

    let marketPricingGrounding: MarketPricingGrounding | undefined =
      cachedMarketPricing?.market_pricing_grounding;

    try {
      // Check if all line items have missing unit_price (for savings_potential calculation only)
      const allUnitPricesMissing = this.areAllUnitPricesMissing(
        structuredData.line_items,
      );

      let analysis: any;
      let pricingSource = "cache";
      if (cachedMarketPricing) {
        analysis = cachedMarketPricing;
      } else {
        // Always make the AI call regardless of missing unit prices
        this.logger.log(
          "AI CALL #2: Making Market Pricing Analysis call (analyzeQuoteWithRetry -> generateContent for market pricing)",
        );
        const fullPrompt = `System: ${systemPrompt}\n\nUser: ${userPrompt}`;
        const response = await this.genAI.models.generateContent({
          model: this.model || "gemini-3.1-pro-preview",
          contents: fullPrompt,
          config: {
            responseMimeType: "application/json",
            temperature: 0,
            topP: 0.01,
          },
        });
        const content = response.text;

        if (!content) {
          throw new Error("No response from Gemini");
        }

        const jsonContent = this.extractJsonFromContent(content);
        analysis = JSON.parse(jsonContent);
        pricingSource = "base";
      }

      const extremeDeviation = this.detectExtremeVendorDeviations(
        structuredData,
        analysis,
      );
      if (extremeDeviation.hasExtremeDeviation && !fromCache) {
        this.logger.warn(
          `[DeviationCheck] triggering web-search pass for line_items=${Array.from(extremeDeviation.lineItemIndexes).join(",") || "none"} labor_items=${Array.from(extremeDeviation.laborItemIndexes).join(",") || "none"}`,
        );

        const webSearchStructuredData = this.buildMarketPricingContextPayload(
          structuredData,
          extremeDeviation.lineItemIndexes,
          extremeDeviation.laborItemIndexes,
          "pass2-websearch-extreme-deviation",
        );
        try {
          const { parsed: webSearchParsed, grounding: deviationGrounding } =
            await this.runWebSearchPricingPassWithRetry(
              webSearchStructuredData,
              category,
              location,
            );
          analysis = this.mergeExtremeMarketPricingResults(
            analysis,
            webSearchParsed,
            extremeDeviation.lineItemIndexes,
            extremeDeviation.laborItemIndexes,
          );
          if (deviationGrounding) {
            marketPricingGrounding = deviationGrounding;
          }
          pricingSource = "extreme-deviation-websearch";
        } catch (wsError: any) {
          this.logger.warn(
            `[DeviationCheck] web-search pass failed after retries, keeping base benchmarks: ${wsError?.message || wsError}`,
          );
        }
      }

      if (this.requireWebSearchForPricing && !fromCache) {
        this.logger.log(
          "[MarketPricing] running full web-search verification pass",
        );
        try {
          const { parsed: fullWebParsed, grounding: fullWebGrounding } =
            await this.runWebSearchPricingPassWithRetry(
              updatedStructuredData,
              category,
              location,
            );
          analysis = fullWebParsed;
          if (fullWebGrounding) {
            marketPricingGrounding = fullWebGrounding;
          }
          pricingSource = "full-websearch";
        } catch (wsError: any) {
          this.logger.warn(
            `[MarketPricing] full web-search failed after retries, using previous market pass: ${wsError?.message || wsError}`,
          );
        }
      }

      analysis = this.sanitizeMarketPricingAnalysis(analysis);
      if (marketPricingGrounding) {
        analysis.market_pricing_grounding = marketPricingGrounding;
      }
      // Do not cache before fairness. Caching here caused retry passes to hit cache only,
      // skip incrementing pricing-pass counters, and recurse indefinitely (stuck processing).
      this.logger.log(
        `[MarketPricing] source=${pricingSource} fingerprint=${pricingFingerprint.slice(0, 12)} location="${location}" category="${category}" line_items=${analysis?.line_item_market_pricing?.length || 0} labor_items=${analysis?.labor_market_pricing?.length || 0}`,
      );

      const pricingPassesCompleted = fromCache
        ? analysisCount
        : analysisCount + 1;
      const fairnessResult = this.calculateFairness(
        structuredData,
        analysis,
        transparencyScore,
        pricingPassesCompleted,
      );

      if (fairnessResult.isRetry) {
        this.logger.warn(
          `[Fairness][Retry] re-pricing with skipCache=true (analysisCount ${analysisCount} → ${analysisCount + 1})`,
        );
        return this.analyzeQuoteWithRetry(
          structuredData,
          zipCode,
          serviceCategory,
          retryCount + 1,
          analysisCount + 1,
          true,
          cacheFileName,
        );
      }

      const adjustedAnalysis = fairnessResult.analysis;

      if (!fromCache) {
        await this.setCachedMarketPricing(
          pricingFingerprint,
          analysis,
          category,
          location,
          pricingSource,
          cacheFileName,
        );
        this.logger.log(
          `[MarketCache] stored fingerprint=${pricingFingerprint.slice(0, 12)} after successful fairness`,
        );
      }
      const adjustedTransparencyScore =
        fairnessResult.adjustedTransparencyScore;
      const shouldRestoreQuoteLimit =
        (fairnessResult as any).shouldRestoreQuoteLimit || false;

      // If all unit prices are missing, only set savings_potential to 0 (keep market value as calculated)
      if (allUnitPricesMissing) {
        this.logger.warn(
          "All line items are missing unit_price. Setting savings_potential to 0 (market value will be calculated).",
        );
        if (adjustedAnalysis.fairness_analysis) {
          adjustedAnalysis.fairness_analysis.savings_potential = 0;
        }
        if (adjustedAnalysis.report_summary) {
          adjustedAnalysis.report_summary.savings_potential = 0;
          adjustedAnalysis.report_summary.potential_savings = 0;
        }
      }

      structuredData.line_items = adjustedAnalysis.line_item_analysis;
      structuredData.labor_items = adjustedAnalysis.labor_item_analysis;
      return {
        fairness_analysis: adjustedAnalysis.fairness_analysis,
        transparency_analysis: {
          transparency_score: adjustedTransparencyScore,
          red_flags: transparencyIssues?.red_flags,
          missing_information: transparencyIssues,
          completeness_percentage: 0,
          expected_variance_percentage: 0, // Default value for completed status
        },
        report_location: location,
        report_summary: adjustedAnalysis.report_summary,
        should_restore_quote_limit: shouldRestoreQuoteLimit,
        market_value_warning: shouldRestoreQuoteLimit || false,
        has_missing_unit_prices:
          adjustedAnalysis.report_summary?.has_missing_unit_prices || false,
        market_pricing_grounding: marketPricingGrounding,
        analysis_meta: {
          model: this.model,
          extraction_prompt_version: this.extractionPromptVersion,
          market_prompt_version: this.marketPromptVersion,
          pricing_source: pricingSource,
          analyzed_at: new Date().toISOString(),
          // The exact benchmarks used (the cache entry expires; this does not).
          market_pricing: {
            line_item_market_pricing: analysis?.line_item_market_pricing || [],
            labor_market_pricing: analysis?.labor_market_pricing || [],
          },
        },
      };
    } catch (error) {
      this.logger.error(
        `Error analyzing quote (attempt ${retryCount + 1}): ${error.message}`,
      );

      // Check if it's a Gemini service error (overloaded, unavailable, etc.)
      const formattedError = this.formatGeminiError(error);

      // Don't retry on service errors (503, overloaded, etc.)
      const isServiceError =
        formattedError.includes("overloaded") ||
        formattedError.includes("rate limit") ||
        formattedError.includes("Authentication error") ||
        formattedError.includes("Connection issue");

      if (isServiceError) {
        this.logger.error(`Stack trace: ${error.stack}`);
        throw new BadRequestException(formattedError);
      }

      if (
        (error.message.includes("JSON") || error.message.includes("parsing")) &&
        retryCount < 2
      ) {
        this.logger.warn(
          `JSON parsing failed, retrying analysis (attempt ${retryCount + 2}/3)`,
        );
        await new Promise((resolve) => setTimeout(resolve, 1000));
        return this.analyzeQuoteWithRetry(
          structuredData,
          zipCode,
          serviceCategory,
          retryCount + 1,
          analysisCount,
          skipCache,
          cacheFileName,
        );
      }

      this.logger.error(`Stack trace: ${error.stack}`);

      if (error.message.includes("JSON") || error.message.includes("parsing")) {
        throw new BadRequestException(
          "Failed to analyze quote due to JSON parsing error. Please try processing the file again.",
        );
      }

      throw new BadRequestException(
        formattedError || "Failed to analyze quote. Please try again.",
      );
    }
  }

  private normalizePromptKey(itemName?: string, description?: string): string {
    const item = (itemName || "").trim().toLowerCase();
    if (item) return item;
    return (description || "").trim().toLowerCase();
  }

  private getDeviationMultiple(
    vendorValue: number,
    benchmarkMin?: number,
    benchmarkMax?: number,
  ): number {
    if (!(vendorValue > 0)) return 1;
    if (
      !(benchmarkMin && benchmarkMin > 0) ||
      !(benchmarkMax && benchmarkMax > 0)
    )
      return 1;

    if (vendorValue > benchmarkMax) return vendorValue / benchmarkMax;
    if (vendorValue < benchmarkMin) return benchmarkMin / vendorValue;
    return 1;
  }

  private detectExtremeVendorDeviations(
    structuredData: StructuredQuoteData,
    analysis: any,
  ): {
    hasExtremeDeviation: boolean;
    lineItemIndexes: Set<number>;
    laborItemIndexes: Set<number>;
  } {
    const lineItemIndexes = new Set<number>();
    const laborItemIndexes = new Set<number>();

    const lineBenchmarkMap = new Map<
      string,
      { min?: number; max?: number; entry?: any }
    >();
    for (const item of analysis?.line_item_market_pricing || []) {
      const key = this.marketPricingRowKey(item?.item_name, item?.description);
      if (!key) continue;
      lineBenchmarkMap.set(key, {
        min: Number(item?.benchmark_price_range?.min),
        max: Number(item?.benchmark_price_range?.max),
        entry: item,
      });
    }

    const laborBenchmarkMap = new Map<string, { min?: number; max?: number }>();
    for (const item of analysis?.labor_market_pricing || []) {
      const key = this.marketPricingRowKey(item?.item_name, item?.description);
      if (!key) continue;
      // Job-total labor is compared against a whole-job range.
      const jobTotalRange =
        String(item?.benchmark_basis || "").toLowerCase() === "job_total"
          ? item?.benchmark_price_range
          : null;
      laborBenchmarkMap.set(key, {
        min: Number((jobTotalRange || item?.benchmark_price_per_hour)?.min),
        max: Number((jobTotalRange || item?.benchmark_price_per_hour)?.max),
      });
    }

    const lineItems = Array.isArray(structuredData?.line_items)
      ? structuredData.line_items
      : [];
    lineItems.forEach((item: any, index: number) => {
      // Rows that are never priced must not trigger the web-search pass.
      const basis = resolveLinePricingBasis(item);
      if (
        basis === "included" ||
        basis === "allowance" ||
        isUnbenchmarkableItem(item)
      ) {
        return;
      }
      const key = this.marketPricingRowKey(item?.item_name, item?.description);
      const benchmark = key ? lineBenchmarkMap.get(key) : undefined;
      if (
        !benchmark ||
        !Number.isFinite(benchmark.min) ||
        !Number.isFinite(benchmark.max)
      ) {
        return;
      }

      const qty = Number(item?.quantity ?? 1);
      const unitPrice = Number(item?.unit_price ?? 0);
      const totalPrice = Number(item?.total_price ?? 0);
      const vendorPerUnit =
        unitPrice > 0
          ? unitPrice
          : qty > 0 && totalPrice > 0
            ? totalPrice / qty
            : 0;
      // Whole-row range of a multi-package bundled row → one package.
      const divisor = this.marketRangeQuantityDivisor(
        item,
        benchmark.entry,
        basis,
      );
      const deviationMultiple = this.getDeviationMultiple(
        vendorPerUnit,
        (benchmark.min as number) / divisor,
        (benchmark.max as number) / divisor,
      );
      const state = this.getDeviationState(deviationMultiple);
      this.logger.log(
        `[DeviationCheck][line_item][index=${index}] item="${item?.item_name || item?.description || "unknown"}" vendor_per_unit=${vendorPerUnit} benchmark_min=${benchmark.min ?? "n/a"} benchmark_max=${benchmark.max ?? "n/a"} multiple=${deviationMultiple.toFixed(2)} state=${state}`,
      );
      if (deviationMultiple >= 2) {
        lineItemIndexes.add(index);
      }
    });

    const laborItems = Array.isArray(structuredData?.labor_items)
      ? structuredData.labor_items
      : [];
    laborItems.forEach((item: any, index: number) => {
      if (isUnbenchmarkableItem(item) || isIncludedLaborItem(item)) {
        return;
      }
      const key = this.marketPricingRowKey(item?.item_name, item?.description);
      const benchmark = key ? laborBenchmarkMap.get(key) : undefined;
      if (
        !benchmark ||
        !Number.isFinite(benchmark.min) ||
        !Number.isFinite(benchmark.max)
      ) {
        return;
      }

      const hours = Number(item?.labor_hours ?? 1);
      const hourlyRate = Number(item?.hourly_rate ?? 0);
      const laborTotal = Number(item?.labor_total ?? item?.total_price ?? 0);
      const vendorPerHour =
        hourlyRate > 0
          ? hourlyRate
          : hours > 0 && laborTotal > 0
            ? laborTotal / hours
            : 0;
      const deviationMultiple = this.getDeviationMultiple(
        vendorPerHour,
        benchmark.min,
        benchmark.max,
      );
      const state = this.getDeviationState(deviationMultiple);
      this.logger.log(
        `[DeviationCheck][labor_item][index=${index}] item="${item?.item_name || item?.description || "unknown"}" vendor_per_hour=${vendorPerHour} benchmark_min=${benchmark.min ?? "n/a"} benchmark_max=${benchmark.max ?? "n/a"} multiple=${deviationMultiple.toFixed(2)} state=${state}`,
      );
      if (deviationMultiple >= 2) {
        laborItemIndexes.add(index);
      }
    });

    this.logger.log(
      `[DeviationCheck][summary] flagged_line_items=${Array.from(lineItemIndexes).join(",") || "none"} flagged_labor_items=${Array.from(laborItemIndexes).join(",") || "none"}`,
    );

    return {
      hasExtremeDeviation:
        lineItemIndexes.size > 0 || laborItemIndexes.size > 0,
      lineItemIndexes,
      laborItemIndexes,
    };
  }

  private getDeviationState(multiple: number): "normal" | "2x" | "3x+" {
    if (multiple >= 3) return "3x+";
    if (multiple >= 2) return "2x";
    return "normal";
  }

  private buildMarketPricingContextPayload(
    structuredData: StructuredQuoteData,
    lineItemsWithPricing: Set<number>,
    laborItemsWithPricing: Set<number>,
    payloadTag: string,
  ): any {
    const normalizedLineItems = Array.isArray(structuredData?.line_items)
      ? structuredData.line_items
      : [];
    const normalizedLaborItems = Array.isArray(structuredData?.labor_items)
      ? structuredData.labor_items
      : [];

    this.logger.log(
      `[MarketPayload][${payloadTag}] line_items_with_vendor_pricing=${Array.from(lineItemsWithPricing).join(",") || "none"} labor_items_with_vendor_pricing=${Array.from(laborItemsWithPricing).join(",") || "none"}`,
    );

    return {
      ...structuredData,
      quote_totals: null,
      line_items: normalizedLineItems.map((item: any, index: number) => {
        const includePricing = lineItemsWithPricing.has(index);
        if (includePricing) {
          this.logger.log(
            `[MarketPayload][${payloadTag}][line_item][index=${index}] item="${item?.item_name || item?.description || "unknown"}" include_vendor_pricing=true quantity=${item?.quantity ?? "null"} unit_price=${item?.unit_price ?? "null"} total_price=${item?.total_price ?? "null"}`,
          );
        }
        const assumptionParts: string[] = [];
        if (includePricing && item.quantity_assumed_from_missing) {
          assumptionParts.push(
            "Quantity was missing on the quote; we assumed quantity = 1 for internal calculations only (real qty unknown).",
          );
        }
        if (includePricing && item.unit_price_assumed_from_total) {
          assumptionParts.push(
            item.quantity_assumed_from_missing
              ? "Unit price was missing on the quote; with quantity assumed = 1, unit_price = total_price."
              : "Unit price was missing on the quote; we derived unit_price = total_price ÷ quantity.",
          );
        }
        const vendor_pricing_note =
          includePricing && assumptionParts.length > 0
            ? assumptionParts.join(" ")
            : null;

        const pricingBasis = resolveLinePricingBasis(item);
        return {
          item_index: index,
          item_name: item.item_name || null,
          description: item.description || null,
          unit: this.marketUnitForLineItem(item, pricingBasis),
          pricing_basis: pricingBasis,
          // Only set for bundled rows covering more than one package; the
          // model prices all of them together (the whole row).
          package_quantity: this.packageQuantityForLineItem(item, pricingBasis),
          classification_tag: item.classification_tag || "Other",
          quantity: includePricing ? (item.quantity ?? null) : null,
          quantity_assumed_from_missing: includePricing
            ? (item.quantity_assumed_from_missing ?? null)
            : null,
          unit_price: includePricing ? (item.unit_price ?? null) : null,
          unit_price_assumed_from_total: includePricing
            ? (item.unit_price_assumed_from_total ?? null)
            : null,
          total_price: includePricing ? (item.total_price ?? null) : null,
          vendor_pricing_note,
          model_number: item.model_number || null,
          brand: item.brand || null,
          warranty_info: item.warranty_info || null,
          notes: item.notes || null,
        };
      }),
      labor_items: normalizedLaborItems.map((item: any, index: number) => {
        const includePricing = laborItemsWithPricing.has(index);
        if (includePricing) {
          this.logger.log(
            `[MarketPayload][${payloadTag}][labor_item][index=${index}] item="${item?.item_name || item?.description || "unknown"}" include_vendor_pricing=true labor_hours=${item?.labor_hours ?? "null"} hourly_rate=${item?.hourly_rate ?? "null"} labor_total=${item?.labor_total ?? item?.total_price ?? "null"}`,
          );
        }
        const assumptionParts: string[] = [];
        if (includePricing && item.labor_hours_assumed_from_missing) {
          assumptionParts.push(
            "Labor hours were missing on the quote; we assumed labor_hours = 1 for internal calculations only (real hours unknown).",
          );
        }
        if (includePricing && item.hourly_rate_assumed_from_total) {
          assumptionParts.push(
            "Hourly rate was missing on the quote; we derived hourly_rate = labor_total ÷ labor_hours (hours may also be assumed).",
          );
        }
        const vendor_pricing_note =
          includePricing && assumptionParts.length > 0
            ? assumptionParts.join(" ")
            : null;
        return {
          item_index: index,
          item_name: item.item_name || null,
          description: item.description || null,
          pricing_basis: resolveLaborPricingBasis(item),
          labor_hours: includePricing ? (item.labor_hours ?? null) : null,
          labor_hours_assumed_from_missing: includePricing
            ? (item.labor_hours_assumed_from_missing ?? null)
            : null,
          hourly_rate: includePricing ? (item.hourly_rate ?? null) : null,
          hourly_rate_assumed_from_total: includePricing
            ? (item.hourly_rate_assumed_from_total ?? null)
            : null,
          labor_total: includePricing
            ? (item.labor_total ?? item.total_price ?? null)
            : null,
          vendor_pricing_note,
        };
      }),
    };
  }

  private mergeExtremeMarketPricingResults(
    firstPassAnalysis: any,
    secondPassAnalysis: any,
    extremeLineItemIndexes: Set<number>,
    extremeLaborItemIndexes: Set<number>,
  ): any {
    const merged = {
      ...firstPassAnalysis,
      line_item_market_pricing: Array.isArray(
        firstPassAnalysis?.line_item_market_pricing,
      )
        ? [...firstPassAnalysis.line_item_market_pricing]
        : [],
      labor_market_pricing: Array.isArray(
        firstPassAnalysis?.labor_market_pricing,
      )
        ? [...firstPassAnalysis.labor_market_pricing]
        : [],
    };

    if (Array.isArray(secondPassAnalysis?.line_item_market_pricing)) {
      for (const index of extremeLineItemIndexes) {
        if (index < 0) continue;
        if (index >= secondPassAnalysis.line_item_market_pricing.length)
          continue;
        merged.line_item_market_pricing[index] =
          secondPassAnalysis.line_item_market_pricing[index];
      }
    }

    if (Array.isArray(secondPassAnalysis?.labor_market_pricing)) {
      for (const index of extremeLaborItemIndexes) {
        if (index < 0) continue;
        if (index >= secondPassAnalysis.labor_market_pricing.length) continue;
        merged.labor_market_pricing[index] =
          secondPassAnalysis.labor_market_pricing[index];
      }
    }

    return merged;
  }

  /**
   * ENHANCED: Comprehensive analysis with DYNAMIC market pricing
   * Public wrapper that applies retry logic for malformed JSON.
   */
  async analyzeQuote(
    structuredData: StructuredQuoteData,
    zipCode?: string,
    serviceCategory?: string,
    cacheFileName?: string,
  ): Promise<AnalysisResult> {
    return this.analyzeQuoteWithRetry(
      structuredData,
      zipCode,
      serviceCategory,
      0,
      0,
      false,
      cacheFileName,
    );
  }

  /**
   * The unit a line item is sent to the market model with. Bundled installed
   * packages are always priced as one whole job ("lot"). The unit check in
   * calculateFairness must use this same value, not the stored item unit.
   */
  private marketUnitForLineItem(
    item: any,
    pricingBasis: string = resolveLinePricingBasis(item),
  ): string | null {
    if (pricingBasis === "installed_package") return "lot";
    return this.normalizeLineItemUnit(
      item?.unit,
      item?.item_name,
      item?.description,
    );
  }

  /**
   * Number of packages a bundled (installed_package) row covers, when it is
   * more than one — e.g. "Install (6) new breakers" extracted as qty 6. The
   * market model is asked to price the WHOLE row (all packages together), so
   * the backend divides that range by the packages it covers. Null for every
   * other row (no change).
   */
  private packageQuantityForLineItem(
    item: any,
    pricingBasis: string = resolveLinePricingBasis(item),
  ): number | null {
    if (pricingBasis !== "installed_package") return null;
    if (item?.quantity_assumed_from_missing === true) return null;
    const qty = Number(item?.quantity);
    return Number.isFinite(qty) && qty > 1 ? qty : null;
  }

  /**
   * How many packages a market range covers for a line item: the count the
   * model reports (benchmark_quantity), else the package_quantity it was given.
   * 1 for rows that are not multi-package installed packages.
   */
  private marketRangeQuantityDivisor(
    item: any,
    aiMatch: any,
    pricingBasis: string = resolveLinePricingBasis(item),
  ): number {
    const packageQty = this.packageQuantityForLineItem(item, pricingBasis);
    if (!packageQty) return 1;
    const reported = Number(aiMatch?.benchmark_quantity);
    if (Number.isFinite(reported) && reported >= 1 && reported <= packageQty) {
      return reported;
    }
    return packageQty;
  }

  /**
   * Unit used for market comparison. The unit PRINTED on the quote wins: the
   * item name / description never change it (they hold sizes like "~12 lf" and
   * words like "bathroom" or "setting" that used to be misread as hr / set).
   * Text is only used when no unit was printed, and then whole words only.
   */
  private normalizeLineItemUnit(
    rawUnit?: string,
    itemName?: string,
    description?: string,
  ): string | null {
    const printed = typeof rawUnit === "string" ? rawUnit.trim() : "";

    if (printed) {
      const canonical = canonicalPrintedUnit(printed);
      if (canonical) return canonical;
      if (this.isProjectScopeLineItem(itemName, description)) return "lot";
      return printed.toLowerCase();
    }

    const detected = detectUnitFromText(
      `${itemName || ""} ${description || ""}`,
    );
    if (detected) return detected;

    if (this.isProjectScopeLineItem(itemName, description)) {
      return "lot";
    }
    return null;
  }

  private isProjectScopeLineItem(
    itemName?: string,
    description?: string,
  ): boolean {
    const source = `${itemName || ""} ${description || ""}`
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
    if (!source) return false;

    const installSignals = [
      "scope of work",
      "provide labor and materials",
      "furnish and install",
      "installation",
      "install approximately",
      "dig and expose",
      "tie into",
      "concrete slab",
      "backflow cage",
      "water meter",
      "through stucco",
      "anchored into the slab",
      "adequate clearance",
    ];
    const matches = installSignals.filter((signal) => source.includes(signal));
    return matches.length >= 2;
  }

  private isProjectScopeLaborItem(
    itemName?: string,
    description?: string,
  ): boolean {
    const source = `${itemName || ""} ${description || ""}`
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
    if (!source) return false;

    if (/\boption\s*#\d+\b/.test(source)) {
      return true;
    }

    const signals = [
      "provide labor and materials",
      "furnish and install",
      "scope of work",
      "excavation",
      "water meter",
      "backflow",
      "concrete slab",
      "backflow cage",
      "tie into main",
      "type l copper",
      "approximately 60",
    ];
    const matches = signals.filter((signal) => source.includes(signal));
    return matches.length >= 2;
  }

  /** @see normalizeLineItemPricing */
  private calculateMissingLineItemValues(item: any): any {
    if (!item) return item;
    item.unit = this.normalizeLineItemUnit(
      item.unit,
      item.item_name,
      item.description,
    );
    return normalizeLineItemPricing(item);
  }

  /**
   * Calculate missing values for labor items
   * When labor_hours is missing from AI, assume 1 so we can derive hourly_rate from labor_total.
   * If 2 out of 3 values exist (labor_hours, hourly_rate, labor_total), calculate the missing one.
   */
  private calculateMissingLaborItemValues(item: any): any {
    if (!item) return item;
    // Bundled goods + installation rows must never become "1 hour of labor".
    const isProjectScope =
      this.isProjectScopeLaborItem(item.item_name, item.description) ||
      isBundledInstallLaborItem(item);

    // Do not coerce bundled project/lump-sum scopes into fake hourly labor.
    if (isProjectScope) {
      return {
        ...item,
        labor_hours: item.labor_hours ?? null,
        hourly_rate: item.hourly_rate ?? null,
        labor_total: item.labor_total ?? item.total_price ?? null,
        labor_hours_assumed_from_missing: false,
        hourly_rate_assumed_from_total: false,
      };
    }

    return normalizeLaborItemPricing(item);
  }

  private promoteProjectScopeLaborItems(structuredData: any): void {
    if (!Array.isArray(structuredData?.labor_items)) {
      structuredData.labor_items = [];
      return;
    }
    if (!Array.isArray(structuredData?.line_items)) {
      structuredData.line_items = [];
    }

    const remainingLaborItems: any[] = [];
    const promotedLineItems: any[] = [];

    for (const item of structuredData.labor_items) {
      // Legacy phrase list is kept for backward compatibility; the generic
      // bundled-package check covers every other trade and format.
      const isLegacyProjectScope = this.isProjectScopeLaborItem(
        item?.item_name,
        item?.description,
      );
      const isBundledPackage = isBundledInstallLaborItem(item);
      // A $0.00 labor row is informational (cost carried by another row).
      if (
        isIncludedLaborItem(item) ||
        (!isLegacyProjectScope && !isBundledPackage)
      ) {
        remainingLaborItems.push(item);
        continue;
      }

      const totalPrice = Number(item?.labor_total ?? item?.total_price ?? 0);
      const normalizedTotal =
        Number.isFinite(totalPrice) && totalPrice > 0
          ? Number(totalPrice.toFixed(2))
          : null;

      promotedLineItems.push({
        item_name: item?.item_name || "Project Scope",
        description: item?.description || null,
        quantity: 1,
        unit: "lot",
        unit_price: normalizedTotal,
        total_price: normalizedTotal,
        // One price for goods + installation → compare as an installed job.
        pricing_basis: "installed_package",
        classification_tag:
          isBundledPackage && (item?.model_number || item?.brand)
            ? "Equipment"
            : "Other",
        model_number: item?.model_number || null,
        brand: item?.brand || null,
        warranty_info: item?.warranty_info || null,
        notes: item?.notes || null,
      });
    }

    if (promotedLineItems.length > 0) {
      this.logger.warn(
        `[ProjectScope] promoted ${promotedLineItems.length} bundled labor scope item(s) into line_items for project pricing`,
      );
      structuredData.line_items = [
        ...structuredData.line_items,
        ...promotedLineItems,
      ];
      structuredData.labor_items = remainingLaborItems;
    }
  }

  private formatLongDescriptionAsBullets(value?: string): string | undefined {
    if (typeof value !== "string") return value;

    const normalized = value.replace(/\s+/g, " ").trim();
    if (!normalized) return value;

    const wordCount = normalized.split(/\s+/).length;
    const isAlreadyBulleted = /(^|\n)\s*[-*•]\s+\S/.test(value);
    if (isAlreadyBulleted || (wordCount <= 40 && normalized.length <= 260)) {
      return normalized;
    }

    const sectionParts = normalized
      .split(/\s+(?=\d+\.\s+)/)
      .map((part) => part.replace(/^\d+\.\s*/, "").trim())
      .filter(Boolean);

    let bulletParts = sectionParts;
    if (bulletParts.length < 2) {
      bulletParts = normalized
        .split(/\.\s+(?=[A-Z])/)
        .map((part) => part.replace(/[.;:,]+$/g, "").trim())
        .filter((part) => part.length >= 12);
    }

    if (bulletParts.length < 2) {
      return normalized;
    }

    // Keep every part: capping the list silently dropped scope details.
    const compactParts = bulletParts.map((part) => {
      const cleaned = part.replace(/\s*[•]\s*/g, "; ").trim();
      return cleaned.endsWith(".") ? cleaned : `${cleaned}.`;
    });

    return compactParts.map((part) => `- ${part}`).join("\n");
  }

  private formatStructuredDescriptions(structuredData: any): void {
    const normalizeDescription = (item: any) => {
      if (!item || typeof item !== "object") return item;
      item.description = this.formatLongDescriptionAsBullets(item.description);
      return item;
    };

    if (Array.isArray(structuredData?.line_items)) {
      structuredData.line_items =
        structuredData.line_items.map(normalizeDescription);
    }

    if (Array.isArray(structuredData?.labor_items)) {
      structuredData.labor_items =
        structuredData.labor_items.map(normalizeDescription);
    }

    if (Array.isArray(structuredData?.fees_and_taxes_items)) {
      structuredData.fees_and_taxes_items =
        structuredData.fees_and_taxes_items.map(normalizeDescription);
    }
  }

  /**
   * When the model copies the same global scope string onto many rows'
   * description fields, the UI repeats it under every line. Clear it when
   * it is clearly boilerplate (same long string on most rows), not row-specific.
   */
  private stripRepeatedItemDescriptions(items: any[] | undefined): void {
    if (!Array.isArray(items) || items.length < 2) {
      return;
    }
    const normalized = items.map((item: any) =>
      String(item?.description || "").trim(),
    );
    const nonEmpty = normalized.filter((d) => d.length > 0);
    if (nonEmpty.length < 2) {
      return;
    }
    const counts = new Map<string, number>();
    for (const d of nonEmpty) {
      counts.set(d, (counts.get(d) || 0) + 1);
    }
    let maxDesc = "";
    let maxCount = 0;
    for (const [d, c] of counts) {
      if (c > maxCount) {
        maxCount = c;
        maxDesc = d;
      }
    }
    const minLen = 15;
    const nonEmptyDistinctFraction = maxCount / nonEmpty.length;
    const rowsWithThatDesc = normalized.filter((d) => d === maxDesc).length;
    const fractionOfAllRows = rowsWithThatDesc / items.length;
    if (
      maxDesc.length >= minLen &&
      maxCount >= 2 &&
      nonEmptyDistinctFraction >= 0.75 &&
      fractionOfAllRows >= 0.5
    ) {
      for (const item of items) {
        if (String(item?.description || "").trim() === maxDesc) {
          item.description = null;
        }
      }
    }
  }

  private stripBoilerplateDuplicateStructuredDescriptions(
    structuredData: any,
  ): void {
    this.stripRepeatedItemDescriptions(structuredData?.line_items);
    this.stripRepeatedItemDescriptions(structuredData?.labor_items);
  }

  /**
   * ENHANCED: Structure quote data with maximum detail extraction
   * Now accepts file URL directly
   */
  private async zstructureQuoteData(
    fileUrl: string,
    mimeType?: string,
    filePath?: string,
  ): Promise<
    | StructuredQuoteData
    | {
        isHold: true;
        structured_data: StructuredQuoteData;
        transparency_issues: any;
        error_message: string;
        transparency_score: number;
        expected_variance_percentage: number;
      }
  > {
    try {
      this.logger.log(`Sending file URL to Gemini: ${fileUrl}`);

      const prompt = this.buildStructurePrompt();
      let response;

      if (mimeType && mimeType.includes("pdf")) {
        this.logger.log(
          "AI CALL #1: Making Structured Data Extraction call (zstructureQuoteData -> generateContent for PDF extraction)",
        );
        // Fetch PDF and convert to base64
        const fileResponse = await axios.get(fileUrl, {
          responseType: "arraybuffer",
        });
        const base64File = Buffer.from(fileResponse.data).toString("base64");
        response = await this.genAI.models.generateContent({
          model: this.model || "gemini-3.1-pro-preview",
          contents: [
            { text: prompt },
            {
              inlineData: {
                data: base64File,
                mimeType: mimeType,
              },
            },
          ],
          config: {
            responseMimeType: "application/json",
            temperature: 0,
            topP: 0.01,
          },
        });
      } else {
        this.logger.log(
          "AI CALL #1: Making Structured Data Extraction call (zstructureQuoteData -> generateContent for image extraction)",
        );
        const fileBuffer = await this.uploadService.readQuoteDocumentBuffer(
          fileUrl,
          filePath,
        );
        const base64File = fileBuffer.toString("base64");
        response = await this.genAI.models.generateContent({
          model: this.model || "gemini-3.1-pro-preview",
          contents: [
            { text: prompt },
            {
              inlineData: {
                data: base64File,
                mimeType: mimeType || "image/jpeg",
              },
            },
          ],
          config: {
            responseMimeType: "application/json",
            temperature: 0,
            topP: 0.01,
          },
        });
      }

      const content = response.text;

      if (!content) {
        throw new Error("No response from Gemini");
      }

      const jsonContent = this.extractJsonFromContent(content);
      this.logger.debug(
        `[Structure] extracted JSON chars=${jsonContent?.length ?? 0}`,
      );
      const parsedResponse = JSON.parse(jsonContent);
      const structuredData: any =
        this.normalizeStructuredQuoteResponse(parsedResponse);
      // Raw model output, kept for audits/replays; detached before analysis.
      const rawExtractionJson = jsonContent;

      // Normalize expected array fields from model output to prevent runtime crashes.
      if (!Array.isArray(structuredData.line_items)) {
        structuredData.line_items = [];
      }
      if (!Array.isArray(structuredData.labor_items)) {
        structuredData.labor_items = [];
      }
      if (!Array.isArray(structuredData.fees_and_taxes_items)) {
        structuredData.fees_and_taxes_items = [];
      }

      this.coerceZeroVendorPricesToNull(structuredData);

      this.formatStructuredDescriptions(structuredData);

      // "Materials — Not included"-style rows (no price) are exclusions, not items.
      const movedPlaceholders = movePlaceholderRowsToExclusions(structuredData);
      if (movedPlaceholders.length > 0) {
        this.logger.log(
          `[Placeholders] moved ${movedPlaceholders.length} not-included row(s) to exclusions`,
        );
      }

      // Discount / credit rows (negative amounts) belong in quote_totals.discount,
      // never in line/labor/fee lists. Runs before fee reclassification.
      const movedDiscounts = moveDiscountRowsToQuoteDiscount(structuredData);
      if (movedDiscounts.length > 0) {
        this.logger.log(
          `[Discounts] moved ${movedDiscounts.length} discount row(s) to quote_totals.discount=${structuredData.quote_totals?.discount}`,
        );
      }

      // Enforce deterministic classification for fee-like line items.
      this.reclassifyFeeLikeLineItems(structuredData);

      // Ensure notes_and_conditions exists (separate section, never used in totals)
      if (!structuredData.notes_and_conditions) {
        structuredData.notes_and_conditions = {
          notes: [],
          conditional_conditions: [],
        };
      }
      if (!Array.isArray(structuredData.notes_and_conditions.notes)) {
        structuredData.notes_and_conditions.notes = [];
      }
      if (
        !Array.isArray(
          structuredData.notes_and_conditions.conditional_conditions,
        )
      ) {
        structuredData.notes_and_conditions.conditional_conditions = [];
      }

      // Calculate missing values for line items (quantity, unit_price, total_price)
      if (
        structuredData?.line_items &&
        Array.isArray(structuredData.line_items)
      ) {
        structuredData.line_items = structuredData.line_items.map((item: any) =>
          this.calculateMissingLineItemValues(item),
        );
      }

      // Calculate missing values for labor items (labor_hours, hourly_rate, labor_total)
      if (
        structuredData?.labor_items &&
        Array.isArray(structuredData.labor_items)
      ) {
        structuredData.labor_items = structuredData.labor_items.map(
          (item: any) => this.calculateMissingLaborItemValues(item),
        );
      }

      this.promoteProjectScopeLaborItems(structuredData);

      this.stripBoilerplateDuplicateStructuredDescriptions(structuredData);

      // Deterministic guardrails (pricing basis, document type, warranties,
      // cost-adding exclusions) so the report does not depend on one AI pass.
      this.applyStructuredDataGuardrails(structuredData);

      const laborItems = structuredData?.labor_items || [];
      let laborTotal = 0;
      for (const item of laborItems) {
        const hourly_rate = Number(item?.hourly_rate ?? 0);
        const labor_hours = Number(item?.labor_hours ?? 1);

        // If hourly_rate exists and is valid, calculate hours * hourly_rate
        // Otherwise, use labor_total or total_price
        if (!isNaN(hourly_rate) && hourly_rate > 0) {
          laborTotal += hourly_rate * labor_hours;
        } else {
          // Use labor_total or total_price as fallback
          const laborTotalValue = Number(
            item?.labor_total ?? item?.total_price ?? 0,
          );
          if (Number.isFinite(laborTotalValue) && laborTotalValue > 0) {
            laborTotal += laborTotalValue;
          }
        }
      }
      const normalizedLaborTotal = Number.isFinite(laborTotal)
        ? parseFloat(laborTotal.toFixed(2))
        : 0;

      const materialItems = structuredData?.line_items || [];
      let materialTotal = 0;
      for (const item of materialItems) {
        const unit_price = Number(item?.unit_price ?? 0);
        const quantity = Number(item?.quantity ?? 1);

        // If unit_price exists and is valid, calculate quantity * unit_price
        // Otherwise, use total_price
        if (!isNaN(unit_price) && unit_price > 0) {
          materialTotal += unit_price * quantity;
        } else {
          // Use total_price as fallback
          const totalPrice = Number(item?.total_price ?? 0);
          if (Number.isFinite(totalPrice) && totalPrice > 0) {
            materialTotal += totalPrice;
          }
        }
      }
      const normalizedMaterialTotal = Number.isFinite(materialTotal)
        ? parseFloat(materialTotal.toFixed(2))
        : 0;

      // Ensure quote_totals object exists
      if (!structuredData.quote_totals) {
        structuredData.quote_totals = {
          subtotal: 0,
          taxes_fees: 0,
          grand_total: 0,
          discount: 0,
        };
      }

      const extractedGrandTotalRaw =
        Number(structuredData?.quote_totals?.grand_total ?? 0) || 0;
      const extractedSubtotalRaw =
        Number(structuredData?.quote_totals?.subtotal ?? 0) || 0;
      const extractedDiscount =
        Number(structuredData?.quote_totals?.discount ?? 0) || 0;
      const discountAmount = parseFloat(Math.abs(extractedDiscount).toFixed(2));

      // Always calculate subtotal from items - DO NOT use extracted subtotal
      // Recalculate from base values (unit_price * quantity and hourly_rate * labor_hours) to ensure accuracy
      // Use the already calculated normalizedLaborTotal + normalizedMaterialTotal
      let calculatedSubtotal = parseFloat(
        (normalizedLaborTotal + normalizedMaterialTotal).toFixed(2),
      );

      // If calculated subtotal is 0, use extracted subtotal if available
      if (calculatedSubtotal === 0 && extractedSubtotalRaw > 0) {
        calculatedSubtotal = parseFloat(extractedSubtotalRaw.toFixed(2));
      }

      structuredData.quote_totals.subtotal = calculatedSubtotal;

      // If a tax/fee line mentions a %, fill missing amounts from that %, and flag
      // transparency when the printed $ does not match % × taxable base.
      this.reconcileTaxPercentAmounts(
        structuredData,
        normalizedMaterialTotal,
        normalizedLaborTotal,
      );

      // If vendor printed grand already equals line/labor net, clear narrative fees
      // that would double-count (e.g. permit $ buried in notes already in a lump sum).
      this.reconcileNarrativeFeesAgainstVendorTotal(
        structuredData,
        calculatedSubtotal,
        discountAmount,
        extractedGrandTotalRaw,
      );
      const reconciledFeeItems = structuredData?.fees_and_taxes_items || [];
      const reconciledFeeTotal = reconciledFeeItems.reduce((sum, item) => {
        const total = Number(item?.amount ?? 0);
        return sum + (Number.isFinite(total) ? total : 0);
      }, 0);
      const finalFeeAndTaxTotal = Number.isFinite(reconciledFeeTotal)
        ? parseFloat(reconciledFeeTotal.toFixed(2))
        : 0;

      // Always calculate grand total from items - DO NOT rely on extracted total_price values
      // Recalculate from quantity * unit_price to ensure accuracy
      let grandTotalFromCalculation = 0;

      // Recalculate and sum all line_items
      // If unit_price exists → calculate quantity * unit_price
      // Otherwise → use total_price
      for (const item of materialItems) {
        const unitPrice = Number(item?.unit_price ?? 0);
        const quantity = Number(item?.quantity ?? 1);

        let calculatedTotalPrice = 0;
        if (!isNaN(unitPrice) && unitPrice > 0) {
          // Calculate from quantity * unit_price
          calculatedTotalPrice = unitPrice * quantity;
        } else {
          // Use total_price as fallback
          calculatedTotalPrice = Number(item?.total_price ?? 0);
        }

        if (Number.isFinite(calculatedTotalPrice) && calculatedTotalPrice > 0) {
          grandTotalFromCalculation += calculatedTotalPrice;
          // Update the item's total_price with the calculated value
          item.total_price = parseFloat(calculatedTotalPrice.toFixed(2));
        }
      }

      // Recalculate and sum all labor_items
      // If hourly_rate exists → calculate hours * hourly_rate
      // Otherwise → use labor_total or total_price
      for (const item of laborItems) {
        const hourlyRate = Number(item?.hourly_rate ?? 0);
        const laborHours = Number(item?.labor_hours ?? 1);

        let calculatedLaborTotal = 0;
        if (!isNaN(hourlyRate) && hourlyRate > 0) {
          // Calculate from hours * hourly_rate
          calculatedLaborTotal = hourlyRate * laborHours;
        } else {
          // Use labor_total or total_price as fallback
          calculatedLaborTotal = Number(
            item?.labor_total ?? item?.total_price ?? 0,
          );
        }

        if (Number.isFinite(calculatedLaborTotal) && calculatedLaborTotal > 0) {
          grandTotalFromCalculation += calculatedLaborTotal;
          // Update the item's labor_total with the calculated value
          item.labor_total = parseFloat(calculatedLaborTotal.toFixed(2));
        }
      }

      // Sum all amount from fees_and_taxes_items
      for (const item of reconciledFeeItems) {
        const amount = Number(item?.amount ?? 0);
        if (Number.isFinite(amount) && amount > 0) {
          grandTotalFromCalculation += amount;
        }
      }

      // Subtract discount if present (always use positive amount)
      if (discountAmount > 0) {
        grandTotalFromCalculation -= discountAmount;
      }

      // Old total: strict only unit_price×quantity and hourly_rate×labor_hours. No fallback to total_price/labor_total.
      // If unit_price or hourly_rate is missing, that item contributes 0. Used only for fairness score (raw_price).
      let rawVendorMarketTotalPrice = 0;
      for (const item of materialItems) {
        const unitPrice = Number(item?.unit_price ?? 0);
        const quantity = Number(item?.quantity ?? 1);
        if (!isNaN(unitPrice) && unitPrice > 0) {
          const calculatedTotalPrice = unitPrice * quantity;
          if (
            Number.isFinite(calculatedTotalPrice) &&
            calculatedTotalPrice > 0
          ) {
            rawVendorMarketTotalPrice += calculatedTotalPrice;
          }
        }
      }
      for (const item of laborItems) {
        const hourlyRate = Number(item?.hourly_rate ?? 0);
        const laborHours = Number(item?.labor_hours ?? 1);
        if (!isNaN(hourlyRate) && hourlyRate > 0) {
          const calculatedLaborTotal = hourlyRate * laborHours;
          if (
            Number.isFinite(calculatedLaborTotal) &&
            calculatedLaborTotal > 0
          ) {
            rawVendorMarketTotalPrice += calculatedLaborTotal;
          }
        }
      }
      structuredData.quote_totals.raw_vendor_market_total = parseFloat(
        rawVendorMarketTotalPrice.toFixed(2),
      );
      this.logger.log(
        `[Totals] raw_vendor_market_total (old total, strict unit×qty only, no fallback, for fairness): ${structuredData.quote_totals.raw_vendor_market_total}`,
      );

      // Calculate grand total using the formula: grand_total = subtotal + taxes_fees - discount
      // This is more reliable than recalculating from items, as it uses the already-calculated subtotal
      // which is guaranteed to be correct (labor + material)
      let calculatedGrandTotal = parseFloat(
        (calculatedSubtotal + finalFeeAndTaxTotal - discountAmount).toFixed(2),
      );

      // Validate: If the item-by-item calculation matches the formula, use it for verification
      // Otherwise, trust the formula-based calculation (subtotal + taxes - discount)
      const grandTotalFromItems =
        grandTotalFromCalculation > 0
          ? parseFloat(grandTotalFromCalculation.toFixed(2))
          : 0;

      // If item-by-item calculation exists and differs significantly, log a warning
      // but still use the formula-based calculation as it's more reliable
      if (grandTotalFromItems > 0) {
        const difference = Math.abs(calculatedGrandTotal - grandTotalFromItems);
        if (difference > 0.01) {
          this.logger.warn(
            `Grand total mismatch: formula-based=${calculatedGrandTotal}, item-based=${grandTotalFromItems}, difference=${difference}`,
          );
        }
      }

      // If calculated grand total is 0, use extracted grand total if available
      if (calculatedGrandTotal === 0 && extractedGrandTotalRaw > 0) {
        calculatedGrandTotal = parseFloat(extractedGrandTotalRaw.toFixed(2));
      }

      // Always trust the formula-based grand total: subtotal + taxes_fees - discount
      structuredData.quote_totals.grand_total = calculatedGrandTotal;

      // If the quote has a printed grand total, treat it as a vendor value only and
      // compare it against our calculation for transparency (do not use it as truth)
      if (extractedGrandTotalRaw && extractedGrandTotalRaw > 0) {
        // Preserve the vendor's printed grand total separately and record our calculation
        const extractedGrandTotal = parseFloat(
          extractedGrandTotalRaw.toFixed(2),
        );

        structuredData.quote_totals.calculated_grand_total =
          calculatedGrandTotal;
        structuredData.quote_totals.vendor_grand_total = extractedGrandTotal;

        const diff = Math.abs(extractedGrandTotal - calculatedGrandTotal);

        // If there is a meaningful mismatch, flag it as a transparency issue
        if (diff >= 0.01) {
          if (!structuredData.transparency_issues) {
            structuredData.transparency_issues = {
              vague_descriptions: [],
              missing_breakdowns: [],
              unclear_pricing: [],
              tax_issue: [],
              missing_warranty_info: [],
              warranty_duration_insufficient: [],
              missing_model_numbers: [],
              red_flags: [],
              date_issue: [],
            };
          }

          const ti = structuredData.transparency_issues as any;

          ti.unclear_pricing = Array.isArray(ti.unclear_pricing)
            ? ti.unclear_pricing
            : [];
          ti.red_flags = Array.isArray(ti.red_flags) ? ti.red_flags : [];

          const mismatchMessage =
            "The grand total printed on the quote does not match the sum of the line items, labor, fees/taxes, and discount. This indicates a calculation error in the vendor's quote.";

          ti.unclear_pricing.push(mismatchMessage);
          ti.red_flags.push(mismatchMessage);

          structuredData.transparency_issues = ti;

          structuredData.quote_totals.grand_total_mismatch_amount = parseFloat(
            diff.toFixed(2),
          );
          structuredData.quote_totals.has_grand_total_mismatch = true;
        }
      }

      structuredData.quote_totals.taxes_fees = finalFeeAndTaxTotal || 0;
      structuredData.quote_totals.labor = normalizedLaborTotal || 0;
      structuredData.quote_totals.material = normalizedMaterialTotal || 0;
      structuredData.quote_totals.discount = discountAmount;

      // Bundled goods + installation cannot be split into material vs labor.
      // `material` keeps its historical meaning (all line items) because the
      // PDF/UI depend on it; these additive fields let the UI show the bundled
      // portion separately instead of calling it material.
      const bundledInstalledTotal = (structuredData.line_items || [])
        .filter((item: any) => item?.pricing_basis === "installed_package")
        .reduce((sum: number, item: any) => {
          const total = Number(item?.total_price ?? 0);
          return sum + (Number.isFinite(total) && total > 0 ? total : 0);
        }, 0);
      structuredData.quote_totals.bundled_installed = parseFloat(
        bundledInstalledTotal.toFixed(2),
      );
      structuredData.quote_totals.material_excluding_bundled = parseFloat(
        Math.max(0, normalizedMaterialTotal - bundledInstalledTotal).toFixed(2),
      );
      structuredData.quote_totals.has_bundled_pricing = bundledInstalledTotal > 0;

      // Validate for missing critical fields (Warranty, Brand, Date, unit_price)
      // Only throw hold response if ALL four conditions are met:
      // 1. Missing Warranty
      // 2. Missing Brand
      // 3. Missing Date OR Date is 365+ days old
      // 4. Missing unit_price
      const lineItems = structuredData?.line_items || [];
      const vendorInfo = structuredData?.vendor_info || {};
      const termsAndConditions = structuredData?.terms_and_conditions || {};
      const transparencyIssues = structuredData?.transparency_issues || {};

      // Check for Missing Warranty
      const hasWarrantyInLineItems =
        lineItems.length > 0 &&
        lineItems.some(
          (item: any) =>
            item?.warranty_info && item.warranty_info.trim() !== "",
        );
      const hasWarrantyInTerms =
        termsAndConditions?.warranty_terms &&
        termsAndConditions.warranty_terms.trim() !== "";
      const isMissingWarranty = !hasWarrantyInLineItems && !hasWarrantyInTerms;

      // Check for Missing Brand (only if there are line items)
      let isMissingBrand = false;
      if (lineItems.length > 0) {
        const hasBrand = lineItems.some(
          (item: any) => item?.brand && item.brand.trim() !== "",
        );
        isMissingBrand = !hasBrand;
      }

      // Check for Missing unit_price (only if there are line items)
      let isMissingUnitPrice = false;
      if (lineItems.length > 0) {
        const hasUnitPrice = lineItems.some(
          (item: any) =>
            item?.unit_price !== null &&
            item?.unit_price !== undefined &&
            !isNaN(Number(item.unit_price)) &&
            Number(item.unit_price) > 0,
        );
        isMissingUnitPrice = !hasUnitPrice;
      }

      // Check for Missing Date OR Date is 365+ days old
      // Date format: YYYY-MM-DD from vendor_info.date
      // If date exists and is less than 365 days old, it's valid (not an issue)
      let isDateIssue = false;
      let isDateOld = false;
      const dateValue = vendorInfo?.date;

      if (!dateValue || dateValue.trim() === "") {
        // Date is missing/null - this is an issue
        isDateIssue = true;
      } else {
        // Date exists - check if it's 365+ days old
        // Date is in YYYY-MM-DD format (e.g., '2025-08-25')
        try {
          // Parse YYYY-MM-DD format date
          const quoteDate = new Date(dateValue.trim());

          // Validate the date is valid
          if (isNaN(quoteDate.getTime())) {
            // Invalid date format, consider it as missing
            isDateIssue = true;
          } else {
            const today = new Date();
            today.setHours(0, 0, 0, 0); // Set to start of day for accurate comparison
            quoteDate.setHours(0, 0, 0, 0);

            // Calculate difference in days
            const daysDiff = Math.floor(
              (today.getTime() - quoteDate.getTime()) / (1000 * 60 * 60 * 24),
            );

            // Only mark as issue if date is 365+ days old
            // If date is less than 365 days old, it's valid (isDateIssue = false)
            if (daysDiff >= 365) {
              isDateIssue = true; // Date is 365+ days old - this is an issue
              isDateOld = true;
            }
            // If daysDiff < 365, isDateIssue remains false (date is valid)
          }
        } catch (error) {
          // If date parsing fails, consider it as missing
          isDateIssue = true;
        }
      }

      // Log warning if critical fields are missing, but continue processing
      if (
        isMissingWarranty ||
        isMissingBrand ||
        isDateIssue ||
        isMissingUnitPrice
      ) {
        const missingFields: string[] = [];
        if (isMissingWarranty) missingFields.push("Warranty");
        if (isMissingBrand) missingFields.push("Brand");
        if (isDateIssue) missingFields.push("Date");
        if (isMissingUnitPrice) missingFields.push("Unit price");
        this.logger.warn(
          `Missing critical fields detected: ${missingFields.join(", ")}. Continuing processing anyway.`,
        );

        // Store isDateOld flag for use in transparency issues message
        const dateIsOld = isDateOld;

        // Prepare transparency issues with missing fields
        const existingVagueDescriptions = Array.isArray(
          (transparencyIssues as any)?.vague_descriptions,
        )
          ? (transparencyIssues as any).vague_descriptions
          : [];
        const existingMissingBreakdowns = Array.isArray(
          (transparencyIssues as any)?.missing_breakdowns,
        )
          ? (transparencyIssues as any).missing_breakdowns
          : [];
        const existingUnclearPricing = Array.isArray(
          (transparencyIssues as any)?.unclear_pricing,
        )
          ? (transparencyIssues as any).unclear_pricing
          : [];
        const existingMissingWarrantyInfo = Array.isArray(
          (transparencyIssues as any)?.missing_warranty_info,
        )
          ? (transparencyIssues as any).missing_warranty_info
          : [];
        const existingWarrantyDurationInsufficient = Array.isArray(
          (transparencyIssues as any)?.warranty_duration_insufficient,
        )
          ? (transparencyIssues as any).warranty_duration_insufficient
          : [];
        const existingMissingModelNumbers = Array.isArray(
          (transparencyIssues as any)?.missing_model_numbers,
        )
          ? (transparencyIssues as any).missing_model_numbers
          : [];
        const existingRedFlags = Array.isArray(
          (transparencyIssues as any)?.red_flags,
        )
          ? (transparencyIssues as any).red_flags
          : [];
        const existingDateIssue = Array.isArray(
          (transparencyIssues as any)?.date_issue,
        )
          ? (transparencyIssues as any).date_issue
          : [];

        const updatedTransparencyIssues = {
          // Keep every other key the extraction returned (e.g.
          // possible_duplicate_charges); the keys below override.
          ...(transparencyIssues as any),
          vague_descriptions: [
            ...existingVagueDescriptions,
            ...(missingFields.includes("Brand")
              ? [
                  "Brand information is missing from line items, limiting product identification and price comparison",
                ]
              : []),
          ],
          missing_breakdowns: existingMissingBreakdowns,
          unclear_pricing: [
            ...existingUnclearPricing,
            ...(missingFields.includes("Unit price")
              ? [
                  "Unit price is missing from line items, preventing verification of pricing calculations",
                ]
              : []),
          ],
          tax_issue: Array.isArray((transparencyIssues as any)?.tax_issue)
            ? (transparencyIssues as any).tax_issue
            : [],
          missing_warranty_info: [
            ...existingMissingWarrantyInfo,
            // Only add warranty message if no warranty issues already exist
            ...(missingFields.includes("Warranty") &&
            existingMissingWarrantyInfo.length === 0
              ? [
                  "Warranty information is missing from the quote - no warranty details found in line items or terms and conditions",
                ]
              : []),
          ],
          warranty_duration_insufficient: existingWarrantyDurationInsufficient,
          missing_model_numbers: existingMissingModelNumbers,
          red_flags: [
            ...existingRedFlags,
            `Quote lacks critical transparency information: ${missingFields.join(", ")}`,
          ],
          date_issue: [
            ...existingDateIssue,
            ...(missingFields.includes("Date")
              ? [
                  dateIsOld
                    ? "This quote is over a year old. Prices may have changed due to inflation and market conditions, so the fairness score may not be fully accurate."
                    : "The quote is missing a date, so the fairness score has been estimated using the current date. As a result, the pricing and overall outcome may not be fully accurate.",
                ]
              : []),
          ],
        };

        // Ensure only ONE warranty key is used at a time (mutually exclusive)
        const hasMissingWarranty =
          updatedTransparencyIssues.missing_warranty_info &&
          updatedTransparencyIssues.missing_warranty_info.length > 0;
        const hasInsufficientDuration =
          updatedTransparencyIssues.warranty_duration_insufficient &&
          updatedTransparencyIssues.warranty_duration_insufficient.length > 0;

        if (hasMissingWarranty && hasInsufficientDuration) {
          // If both exist, prioritize missing_warranty_info and remove warranty_duration_insufficient
          updatedTransparencyIssues.warranty_duration_insufficient = [];
        }

        // Deduplicate missing_warranty_info to ensure only one entry
        if (updatedTransparencyIssues.missing_warranty_info.length > 1) {
          // Keep only the first warranty message to avoid duplicates
          updatedTransparencyIssues.missing_warranty_info = [
            updatedTransparencyIssues.missing_warranty_info[0],
          ];
        }
        // Deduplicate warranty_duration_insufficient to ensure only one entry
        if (
          updatedTransparencyIssues.warranty_duration_insufficient &&
          updatedTransparencyIssues.warranty_duration_insufficient.length > 1
        ) {
          // Keep only the first warranty duration message to avoid duplicates
          updatedTransparencyIssues.warranty_duration_insufficient = [
            updatedTransparencyIssues.warranty_duration_insufficient[0],
          ];
        }

        // Update structuredData with updated transparency issues and continue processing
        structuredData.transparency_issues = updatedTransparencyIssues;
      }

      this.logger.debug(
        `[Structure] line_items=${structuredData?.line_items?.length ?? 0} labor_items=${structuredData?.labor_items?.length ?? 0} fees=${structuredData?.fees_and_taxes_items?.length ?? 0}`,
      );
      // Non-enumerable: never spread into prompts, payloads or saved data.
      Object.defineProperty(structuredData, "__rawExtractionJson", {
        value: rawExtractionJson,
        enumerable: false,
      });
      return structuredData;
    } catch (error) {
      // If it's already a BadRequestException with transparency_issues, re-throw as-is
      if (
        error instanceof BadRequestException &&
        typeof error.getResponse() === "object" &&
        error.getResponse() !== null
      ) {
        const errorResponse = error.getResponse() as any;
        if (errorResponse.transparency_issues) {
          // Preserve the original error with transparency_issues
          throw error;
        }
      }

      this.logger.error(`Error structuring quote data: ${error.message}`);
      this.logger.error(`Stack trace: ${error.stack}`);

      // Check if it's a Gemini service error (overloaded, unavailable, etc.)
      const formattedError = this.formatGeminiError(error);
      if (formattedError !== (error?.message || String(error))) {
        throw new BadRequestException(formattedError);
      }

      if (error.message.includes("JSON") || error.message.includes("parsing")) {
        throw new BadRequestException(
          `Failed to structure quote data due to JSON parsing error. ` +
            `This usually means Gemini returned malformed JSON. ` +
            `Please try processing the file again.`,
        );
      }

      throw new BadRequestException(
        formattedError || "Failed to structure quote data. Please try again.",
      );
    }
  }

  /**
   * Gemini occasionally returns an array of quote options instead of a single object.
   * Normalize that shape to one best candidate so downstream totals/fairness logic
   * always operates on a proper quote object.
   */
  private normalizeStructuredQuoteResponse(parsedResponse: any): any {
    if (parsedResponse && !Array.isArray(parsedResponse)) {
      return parsedResponse as StructuredQuoteData;
    }

    if (!Array.isArray(parsedResponse) || parsedResponse.length === 0) {
      return {};
    }

    const candidates = parsedResponse.filter(
      (item) => item && typeof item === "object" && !Array.isArray(item),
    );

    if (candidates.length === 0) {
      this.logger.warn(
        "Gemini structured response array had no valid object candidates; using empty object.",
      );
      return {};
    }

    const scoreCandidate = (candidate: any): number => {
      const lineItemsCount = Array.isArray(candidate?.line_items)
        ? candidate.line_items.length
        : 0;
      const laborItemsCount = Array.isArray(candidate?.labor_items)
        ? candidate.labor_items.length
        : 0;
      const feeItemsCount = Array.isArray(candidate?.fees_and_taxes_items)
        ? candidate.fees_and_taxes_items.length
        : 0;
      const totalItemsCount = lineItemsCount + laborItemsCount + feeItemsCount;
      const grandTotal = Number(candidate?.quote_totals?.grand_total ?? 0);
      const subtotal = Number(candidate?.quote_totals?.subtotal ?? 0);
      const confidenceTotal =
        Number.isFinite(grandTotal) && grandTotal > 0
          ? grandTotal
          : Number.isFinite(subtotal) && subtotal > 0
            ? subtotal
            : 0;

      // Prefer richer structures first, then higher meaningful total.
      return totalItemsCount * 1_000_000 + confidenceTotal;
    };

    const bestCandidate = candidates.reduce((best, current) =>
      scoreCandidate(current) > scoreCandidate(best) ? current : best,
    );

    this.logger.warn(
      `Gemini structured response returned array (${candidates.length} candidates). Selected best candidate only to avoid combining alternative quote options.`,
    );

    return bestCandidate as StructuredQuoteData;
  }

  /**
   * When a fee/tax line mentions a percentage (e.g. "Sales Tax 9%"):
   * - If no printed dollar amount, fill amount from % × taxable base.
   * - If a printed dollar amount exists, KEEP it (never overwrite with recalculated $).
   * - If printed $ and %×base disagree, flag transparency_issues.tax_issue.
   */
  private reconcileTaxPercentAmounts(
    structuredData: any,
    materialTotal: number,
    laborTotal: number,
  ): void {
    const fees = structuredData?.fees_and_taxes_items;
    if (!Array.isArray(fees) || fees.length === 0) {
      return;
    }

    const subtotal = parseFloat((materialTotal + laborTotal).toFixed(2));

    for (const item of fees) {
      if (!item || typeof item !== "object") {
        continue;
      }

      const percent = this.parseFeePercent(item);
      if (percent === null) {
        continue;
      }

      const printedRaw = Number(item?.amount);
      const hasPrinted =
        item?.amount !== undefined &&
        item?.amount !== null &&
        Number.isFinite(printedRaw) &&
        printedRaw > 0;

      const base = this.getFeePercentBase(
        item,
        materialTotal,
        laborTotal,
        subtotal,
      );
      const calculated = parseFloat(((base * percent) / 100).toFixed(2));

      if (!hasPrinted) {
        if (calculated > 0) {
          item.amount = calculated;
          this.logger.log(
            `[TaxPercent] Filled missing amount for "${item?.item_name || item?.fee_type || "fee"}" from ${percent}% of base ${base} = ${calculated}`,
          );
        }
        continue;
      }

      // Always keep the printed dollar amount from the quote.
      item.amount = parseFloat(printedRaw.toFixed(2));

      const tol = Math.max(0.05, Math.abs(printedRaw) * 0.02);
      if (Math.abs(printedRaw - calculated) <= tol) {
        continue;
      }

      const text = [item?.item_name, item?.description, item?.fee_type]
        .join(" ")
        .toLowerCase();
      const hasExplicitBase =
        text.includes("on materials") ||
        text.includes("on material") ||
        text.includes("on labor") ||
        text.includes("subtotal") ||
        /\bon\s+total\b/.test(text);

      // If the quote already names the base (e.g. "on materials"), do not accept
      // other bases as a match — that was producing wrong calculated amounts.
      if (!hasExplicitBase) {
        const alternateBases = [
          materialTotal,
          laborTotal,
          subtotal,
          materialTotal + laborTotal,
        ].filter((b) => Number.isFinite(b) && b > 0);

        const matchesAlternate = alternateBases.some((b) => {
          const alt = parseFloat(((b * percent) / 100).toFixed(2));
          return (
            Math.abs(printedRaw - alt) <= Math.max(0.05, printedRaw * 0.02)
          );
        });

        if (matchesAlternate) {
          continue;
        }
      }

      // Tax on only PART of the quote ("10.25% on materials"): our material
      // (or labor) total also holds bundled install/service rows, so the real
      // taxable amount is unknown and is usually smaller. A printed tax BELOW
      // % × our total is then plausible — only a printed tax ABOVE it is
      // impossible and worth flagging.
      if (this.isPartialFeeBase(text) && printedRaw < calculated) {
        this.logger.log(
          `[TaxPercent] "${item?.item_name || item?.fee_type || "fee"}" taxes part of the quote; printed ${printedRaw} is below ${percent}% of base ${base} (${calculated}) — not flagged`,
        );
        continue;
      }

      const label =
        item?.item_name || item?.fee_type || item?.description || "Tax/fee";
      const mismatchMessage = `The quote lists a ${percent}% tax, but the tax amount shown is $${printedRaw.toFixed(2)}. The calculated amount is $${calculated.toFixed(2)}, so we use the amount shown in the original quote.`;
      this.ensureTransparencyIssueArrays(structuredData);
      const ti = structuredData.transparency_issues;
      ti.tax_issue = Array.isArray(ti.tax_issue) ? ti.tax_issue : [];
      if (!ti.tax_issue.includes(mismatchMessage)) {
        ti.tax_issue.push(mismatchMessage);
      }

      this.logger.warn(
        `[TaxPercent] Mismatch for "${label}": printed=${printedRaw}, ${percent}% of base ${base}=${calculated}`,
      );
    }
  }

  private parseFeePercent(feeItem: any): number | null {
    const text = [feeItem?.item_name, feeItem?.description, feeItem?.fee_type]
      .filter(Boolean)
      .join(" ");
    const match = String(text).match(/(\d+(?:\.\d+)?)\s*%/);
    if (!match) {
      return null;
    }
    const percent = Number(match[1]);
    return Number.isFinite(percent) ? percent : null;
  }

  /**
   * True when a tax/fee line applies to only materials or only labor (the same
   * wording getFeePercentBase uses to pick the material / labor base).
   */
  private isPartialFeeBase(text: string): boolean {
    const t = String(text || "").toLowerCase();
    const materialsOnly =
      t.includes("on materials") ||
      t.includes("on material") ||
      (t.includes("material") && !t.includes("labor"));
    const laborOnly =
      t.includes("on labor") || (t.includes("labor") && !t.includes("material"));
    return materialsOnly || laborOnly;
  }

  private getFeePercentBase(
    feeItem: any,
    materialTotal: number,
    laborTotal: number,
    subtotal: number,
  ): number {
    const text = [feeItem?.item_name, feeItem?.description, feeItem?.fee_type]
      .join(" ")
      .toLowerCase();

    // Explicit base wins over generic "tax" wording (e.g. "Tax (10.25% on materials)").
    if (
      text.includes("on materials") ||
      text.includes("on material") ||
      (text.includes("material") && !text.includes("labor"))
    ) {
      return materialTotal;
    }
    if (
      text.includes("on labor") ||
      (text.includes("labor") && !text.includes("material"))
    ) {
      return laborTotal;
    }
    if (text.includes("subtotal") || /\bon\s+total\b/.test(text)) {
      return subtotal > 0 ? subtotal : materialTotal + laborTotal;
    }
    // Generic sales tax with no explicit base → materials only (common for contractor quotes).
    if (text.includes("sales tax") || /\btax\b/.test(text)) {
      return materialTotal > 0 ? materialTotal : subtotal;
    }
    return materialTotal > 0 ? materialTotal : subtotal;
  }

  private ensureTransparencyIssueArrays(structuredData: any): void {
    if (!structuredData.transparency_issues) {
      structuredData.transparency_issues = {
        vague_descriptions: [],
        missing_breakdowns: [],
        unclear_pricing: [],
        tax_issue: [],
        missing_warranty_info: [],
        warranty_duration_insufficient: [],
        missing_model_numbers: [],
        red_flags: [],
        date_issue: [],
      };
    }
    const ti = structuredData.transparency_issues;
    ti.tax_issue = Array.isArray(ti.tax_issue) ? ti.tax_issue : [];
    ti.unclear_pricing = Array.isArray(ti.unclear_pricing)
      ? ti.unclear_pricing
      : [];
    ti.red_flags = Array.isArray(ti.red_flags) ? ti.red_flags : [];
  }

  /**
   * If the vendor's printed grand total already equals labor+line subtotal (after discount),
   * any extracted fees would inflate grand_total above what the document shows as the final
   * amount — typical when "Permit processing fee: $750" appears inside scope/notes text that
   * is already included in a lump-sum line. Removes those fee rows only when math proves
   * double-counting.
   */
  private reconcileNarrativeFeesAgainstVendorTotal(
    structuredData: any,
    calculatedSubtotal: number,
    discountAmount: number,
    vendorGrandExtracted: number,
  ): void {
    const fees = structuredData?.fees_and_taxes_items;
    if (!Array.isArray(fees) || fees.length === 0) return;
    if (!(vendorGrandExtracted > 0) || !(calculatedSubtotal > 0)) return;

    let feeSum = 0;
    for (const item of fees) {
      const total = Number(item?.amount ?? 0);
      if (Number.isFinite(total) && total > 0) feeSum += total;
    }
    feeSum = parseFloat(feeSum.toFixed(2));
    if (!(feeSum > 0)) return;

    const netItemTotal = parseFloat(
      (calculatedSubtotal - discountAmount).toFixed(2),
    );
    const vendor = parseFloat(vendorGrandExtracted.toFixed(2));
    const tol = Math.max(0.02, Math.min(1, vendor * 0.0001));

    const vendorMatchesItemOnly = Math.abs(vendor - netItemTotal) <= tol;
    const stackedExceedsVendor =
      parseFloat((netItemTotal + feeSum - vendor).toFixed(2)) > tol;

    if (vendorMatchesItemOnly && stackedExceedsVendor) {
      this.logger.warn(
        `[FeeReconcile] Cleared ${fees.length} fee/tax row(s) totaling ${feeSum} — vendor grand (${vendor}) already matches line/labor net (${netItemTotal}); fees would double-count`,
      );
      structuredData.fees_and_taxes_items = [];
    }
  }

  /**
   * Deterministic post-extraction guardrails (generic, not tied to any quote):
   * - pricing_basis on every line item ("per_unit" | "installed_package" |
   *   "included" | "allowance") and labor item ("per_hour" | "job_total");
   * - document_info.document_type normalized (quote / invoice / other ...);
   * - warranty_items folded into warranty_terms and surfaced in notes;
   * - cost-adding exclusions: model list (minus catch-alls) ∪ generic fallback;
   * - transparency_issues.possible_duplicate_charges always a string array.
   */
  /**
   * vendor_info.date empty + valid document_info.document_date (YYYY-MM-DD)
   * → copy the document date. Anything else is left unchanged.
   */
  private fillVendorDateFromDocumentDate(structuredData: any): void {
    const docDate = structuredData?.document_info?.document_date;
    if (typeof docDate !== "string") return;
    const text = docDate.trim();
    const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return;
    const [year, month, day] = [
      Number(match[1]),
      Number(match[2]),
      Number(match[3]),
    ];
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return;
    }

    const current = structuredData.vendor_info?.date;
    if (typeof current === "string" && current.trim() !== "") return;

    if (
      !structuredData.vendor_info ||
      typeof structuredData.vendor_info !== "object" ||
      Array.isArray(structuredData.vendor_info)
    ) {
      structuredData.vendor_info = {};
    }
    structuredData.vendor_info.date = text;
    this.logger.log(
      `[Guardrails] vendor_info.date was empty; using document_info.document_date=${text}`,
    );
  }

  private applyStructuredDataGuardrails(structuredData: any): void {
    if (!structuredData) return;

    // Text fields must stay text: models (or JSON repair) sometimes return
    // ZIP codes, license or document numbers as numbers.
    const textFields: Record<string, string[]> = {
      customer_info: [
        "customer_name",
        "customer_location",
        "customer_zip_code",
        "customer_contact_info",
      ],
      vendor_info: [
        "name",
        "location",
        "zip_code",
        "service_category",
        "contact_info",
        "license_number",
        "date",
      ],
      document_info: ["document_type", "document_number"],
    };
    for (const [section, keys] of Object.entries(textFields)) {
      const obj = structuredData[section];
      if (!obj || typeof obj !== "object") continue;
      for (const key of keys) {
        if (typeof obj[key] === "number" && Number.isFinite(obj[key])) {
          obj[key] = String(obj[key]);
        }
      }
    }

    // The printed date is sometimes extracted only as document_info.document_date
    // (e.g. "Estimate Date: …") while vendor_info.date is left empty. The date
    // check and the report use vendor_info.date, so fill it from the document
    // date instead of reporting the date as missing. Never overwrites a date.
    this.fillVendorDateFromDocumentDate(structuredData);

    for (const item of structuredData.line_items || []) {
      if (!item) continue;
      item.pricing_basis = resolveLinePricingBasis(item);
      if (item.pricing_basis === "installed_package" && !item.unit) {
        item.unit = "lot";
      }
    }
    for (const item of structuredData.labor_items || []) {
      if (!item) continue;
      item.pricing_basis = resolveLaborPricingBasis(item);
    }

    const docInfo =
      structuredData.document_info &&
      typeof structuredData.document_info === "object" &&
      !Array.isArray(structuredData.document_info)
        ? structuredData.document_info
        : {};
    docInfo.document_type = normalizeDocumentType(docInfo.document_type);
    structuredData.document_info = docInfo;

    if (!structuredData.terms_and_conditions) {
      structuredData.terms_and_conditions = {};
    }
    const terms = structuredData.terms_and_conditions;
    const warrantyItems = Array.isArray(terms.warranty_items)
      ? terms.warranty_items.filter((x: any) => typeof x === "string" && x.trim())
      : [];
    terms.warranty_items = warrantyItems;
    // The missing-warranty check reads warranty_terms; warranties found
    // anywhere in the document must count.
    if (
      warrantyItems.length > 0 &&
      !(typeof terms.warranty_terms === "string" && terms.warranty_terms.trim())
    ) {
      terms.warranty_terms = warrantyItems.join("; ");
    }

    terms.cost_adding_exclusions = Array.from(
      new Set([
        ...withoutCatchAllExclusions(terms.cost_adding_exclusions),
        ...detectCostAddingExclusions(terms.exclusions),
      ]),
    );

    mergeWarrantiesIntoNotes(structuredData);

    if (structuredData.transparency_issues) {
      const ti = structuredData.transparency_issues;
      ti.possible_duplicate_charges = Array.isArray(ti.possible_duplicate_charges)
        ? ti.possible_duplicate_charges.filter(
            (x: any) => typeof x === "string" && x.trim(),
          )
        : [];
    }

    // Deterministic duplicate-charge check (a row billed on its own while
    // another row's scope lists it), so the warning does not depend on the AI.
    const detectedDuplicates = detectScopeDuplicateCharges(structuredData);
    if (detectedDuplicates.length > 0) {
      if (!structuredData.transparency_issues) {
        structuredData.transparency_issues = {};
      }
      const ti = structuredData.transparency_issues;
      ti.possible_duplicate_charges = mergeDuplicateChargeFindings(
        Array.isArray(ti.possible_duplicate_charges)
          ? ti.possible_duplicate_charges
          : [],
        detectedDuplicates,
      );
      this.logger.log(
        `[Guardrails] possible duplicate charges (deterministic): ${JSON.stringify(detectedDuplicates)}`,
      );
    }

    this.logger.log(
      `[Guardrails] document_type=${docInfo.document_type} line_basis=${JSON.stringify((structuredData.line_items || []).map((i: any) => i?.pricing_basis))} labor_basis=${JSON.stringify((structuredData.labor_items || []).map((i: any) => i?.pricing_basis))} warranty_items=${warrantyItems.length} cost_adding_exclusions=${terms.cost_adding_exclusions.length}`,
    );
  }

  /**
   * Move known fee-like entries from line_items to fees_and_taxes_items.
   * This keeps totals correct and prevents fee rows (e.g. "Trip Charge")
   * from being treated as market-priced material/equipment.
   */
  private reclassifyFeeLikeLineItems(structuredData: any): void {
    if (!Array.isArray(structuredData?.line_items)) {
      structuredData.line_items = [];
      return;
    }
    if (!Array.isArray(structuredData?.fees_and_taxes_items)) {
      structuredData.fees_and_taxes_items = [];
    }

    const remainingLineItems: any[] = [];
    const movedFeeItems: any[] = [];

    for (const item of structuredData.line_items) {
      const itemName = String(item?.item_name || "").toLowerCase();
      const description = String(item?.description || "").toLowerCase();
      const combined = `${itemName} ${description}`.trim();

      const isTripCharge =
        combined.includes("trip charge") || combined.includes("tip charge");
      const isOtherFeeLabel =
        itemName === "other fee" || itemName === "other fees";
      // Match standalone permit rows like "Permit (City of LA — mechanical/plumbing)".
      // Use item_name only so a material row whose description mentions a permit is not moved.
      const isPermitAndFeesLabel =
        /\bpermits?\b/.test(itemName) || combined.includes("inspection fee");

      if (isTripCharge || isOtherFeeLabel || isPermitAndFeesLabel) {
        const qty = Number(item?.quantity ?? 1);
        const unitPrice = Number(item?.unit_price ?? 0);
        const totalPrice = Number(item?.total_price ?? 0);
        const derivedAmount =
          Number.isFinite(totalPrice) && totalPrice > 0
            ? totalPrice
            : Number.isFinite(unitPrice) && unitPrice > 0
              ? unitPrice * (Number.isFinite(qty) && qty > 0 ? qty : 1)
              : 0;

        movedFeeItems.push({
          item_name: item?.item_name || item?.description || "Fee",
          description: item?.description || null,
          fee_type: isPermitAndFeesLabel ? "Permit" : "Fee",
          amount: parseFloat(derivedAmount.toFixed(2)),
        });
      } else {
        remainingLineItems.push(item);
      }
    }

    if (movedFeeItems.length > 0) {
      structuredData.line_items = remainingLineItems;
      structuredData.fees_and_taxes_items = [
        ...structuredData.fees_and_taxes_items,
        ...movedFeeItems,
      ];
      this.logger.log(
        `Reclassified ${movedFeeItems.length} fee-like line item(s) to fees_and_taxes_items`,
      );
    }
  }

  /**
   * Build the extraction/structuring prompt for quote data.
   * Kept as a dedicated helper so the method body stays readable.
   */
  private buildStructurePrompt(): string {
    return `You are an expert home-service quote extraction system.
        A PDF or image file has been attached. Read the attached file or image as the ONLY source of truth and extract ALL structured quote data with strict determinism.

        IMPORTANT RULES:
        - DO NOT invent, infer, estimate, or hallucinate prices, quantities, or details not explicitly shown in the document.
        - DO NOT calculate market prices, benchmark ranges, fairness scores, or deviations.
        - This function performs EXTRACTION ONLY.
        - If a value does not appear in the document, return null (NOT 0) unless explicitly stated otherwise below.
        - When the document does NOT show a price for a row, use null for that money field (preferred) or numeric 0 if your JSON schema requires a number—do NOT invent a positive dollar amount. If the document explicitly prints "$0.00" / "0.00" as the real price for that row, extract 0 as printed. Applies to: line_items quantity/unit_price/total_price; labor_items labor_hours/hourly_rate/labor_total/total_price; fees_and_taxes_items amount.

        ====================================================================
        MULTIPLE QUOTE OPTIONS — EXTRACT EXACTLY ONE (NO MERGING)
        ====================================================================
        When the document shows MORE THAN ONE distinct quote, package, tier, or column of pricing (e.g. Option 3/4/5, Plan A vs B, Good/Better/Best, multiple complete price tables or separate subtotals per option):
        - Output structured data for EXACTLY ONE chosen option only. Downstream analysis compares that single option to market pricing — it must not receive a mix of all options.
        - Do NOT merge line_items, labor_items, fees, or quote_totals from different options into one quote.
        - Do NOT list rows that belong only to non-chosen options (exclude their prices and quantities from line_items / labor_items / fees_and_taxes_items).
        - quote_totals (subtotal, grand_total, etc.) MUST reflect ONLY the chosen option’s printed totals if they exist for that option; otherwise null for missing fields.

        CHOOSE ONE OPTION using this STRICT priority (use the first rule that applies):
        (1) The option clearly marked selected: checkboxes ticked, circled, initialed, signed, highlighted, "X" in a column, or explicit text such as "Customer selects", "Approved", "Selected option" pointing to one package.
        (2) The option the document explicitly labels "Recommended", "Preferred", "Default", or "Standard proposal" (use those labels only when printed verbatim for one package).
        (3) The lowest-numbered or first-listed option in reading order that has a complete itemized breakdown and its own identifiable total (e.g. "Option 1" before "Option 2" when both are full separate quotes).
        (4) If only one option has a full line-item table and others are partial or summary-only, extract the complete option.

        After choosing: add ONE short entry to notes_and_conditions.notes stating which option was extracted and by which rule (e.g. "Extracted Option 2 only — checkbox selected for Option 2."). Do not paste full pricing from excluded options.

        Return a single JSON object at the root (never an array of separate full quotes at the top level).

        ====================================================================
        EXTRACTION REQUIREMENTS
        ====================================================================

        1. READ THE ATTACHED FILE
        Use the attached PDF/image as the ONLY source of truth. Do not rely on prior knowledge or assumptions.

        2. STRUCTURED DATA EXTRACTION (NO MARKET CALCULATIONS)
        Extract exactly:

        ====================================================================
        STRICT MUTUAL EXCLUSION RULES (NO DUPLICATE ITEMS ACROSS LISTS)
        ====================================================================

        Each extracted item MUST belong to exactly ONE of the following lists:
        - line_items (Material / Equipment / Other ONLY)
        - labor_items (Labor ONLY)
        - fees_and_taxes_items (Fees & Taxes ONLY)

        No item may appear in more than one category.

        ====================================================================
        🔒 HARD LOGIC LABOR CLASSIFICATION (NON-NEGOTIABLE)
        ====================================================================
        LABOR CLASSIFICATION — STRICT STRING MATCH ONLY

        This is a RULE-BASED classification. NO interpretation is allowed.

        PRIMARY RULE - TITLE CHECK (HIGHEST PRIORITY):
        - If item_name (title) contains the literal substring "labor" → ALWAYS classify as labor_items
        - This check takes precedence over all other conditions
        - Matching is case-insensitive

        Allowed condition for labor_items:
        - The literal substring "labor" appears in item_name (title) OR description, OR
        - The literal substring "hourly rate" appears in item_name OR description, OR
        - The literal substring "hours" appears in item_name OR description, OR
        - The unit_price field contains "/hour" or "per hour" (case-insensitive), indicating hourly pricing
        - Matching is case-insensitive
        - No other words qualify

        Disallowed conditions (NEVER labor):
        - installation / install
        - service / servicing
        - setup
        - technician / tech
        - repair
        - fitting / mounting
        - manpower
        - work charges

        BUNDLED PACKAGE EXCEPTION (CHECK BEFORE STEP 2 — applies ONLY when the TITLE does NOT contain "labor"):
        A row is a BUNDLED PACKAGE when ONE printed price covers BOTH:
          (a) goods — equipment, a unit/system, materials, parts, or a model-numbered product, AND
          (b) the labor/installation to supply and install them (e.g. "furnish and install", "labor and materials",
              "parts and labor", or a product followed by a scope of work describing removal/installation).
        - A BUNDLED PACKAGE goes to line_items (NEVER labor_items), even if its description mentions "labor" or "hours".
        - Set pricing_basis = "installed_package", unit = "lot", classification_tag = "Equipment" (or "Other" if no equipment).
        - Keep quantity exactly as printed. Quantity is the number of packages/units — NEVER hours.
        - Do NOT apply this exception to rows that say "labor only", "installation only", or customer-supplied materials.

        CLASSIFICATION LOGIC (MANDATORY):

        STEP 1 - CHECK TITLE FIRST (ABSOLUTE RULE):
        IF ("labor" EXISTS in item_name (title))
        → IMMEDIATELY classify as labor_items (STOP - DO NOT CHECK ANYTHING ELSE)

        STEP 1.5 - BUNDLED PACKAGE:
        IF the row is a BUNDLED PACKAGE (see exception above)
        → classify as line_items with pricing_basis = "installed_package" (STOP)

        STEP 2 - IF TITLE DOES NOT CONTAIN "labor" AND THE ROW IS NOT A BUNDLED PACKAGE:
        IF ("labor" EXISTS in description OR
            "hourly rate" EXISTS in item_name OR description OR
            "hours" EXISTS in item_name OR description OR
            unit_price contains "/hour" OR "per hour" (case-insensitive))
        → classify as labor_items

        ELSE
        → classify as line_items

        CRITICAL: If item_name contains "labor", it MUST be in labor_items. There are NO exceptions.

        EXCLUSION RULE:
        - WARRANTY should not be counted as line item or labor item.

        ====================================================================
        🧠 FORCE THE MODEL TO THINK LIKE CODE (THIS IS KEY)
        ====================================================================
        PROCESS EACH ITEM AS FOLLOWS:

        1. FIRST: Check item_name (title) - Convert to lowercase and search for "labor"
           - If "labor" found in item_name → IMMEDIATELY classify as labor_items (STOP HERE)
        1b. If the row is a BUNDLED PACKAGE (goods + installation in one price) → line_items, pricing_basis = "installed_package" (STOP HERE)
        2. If not found in item_name, check description - Convert to lowercase and search for "labor"
        3. Perform a literal string search for "hourly rate" in item_name OR description
        4. Perform a literal string search for "hours" in item_name OR description
        5. Check unit_price field - Convert to lowercase string and search for "/hour" OR "per hour"
        6. Store result as has_labor = true if ANY of the above found, else false

        IF has_labor == true
        → labor_items
        ELSE
        → line_items

        This removes all reasoning.

        ====================================================================
        CLASSIFICATION PRIORITY ORDER (highest → lowest)
        ====================================================================

        1. LABOR ITEMS (labor_items ONLY)

        Labor items MUST NOT appear in line_items or fees_and_taxes_items.

        2. FEES / TAXES ITEMS (fees_and_taxes_items ONLY):
          CRITICAL: fees_and_taxes_items is primarily for STANDALONE tax/fee lines in a Summary/Totals section.
          - Main service-table rows (QTY / Unit Price / Total Amount) normally belong to line_items or labor_items.
          - MANDATORY EXCEPTION: if item_name or description contains "Trip Charge", "Tip Charge", "Other Fee", "Other Fees", "Permit", "Permits", "Permits and Fees", "Permit Fee", "Building Permit", or "Inspection Fee", classify it as fees_and_taxes_items even when it appears in the main service table. A row whose item_name is "Permit (...)" MUST go to fees_and_taxes_items, not line_items.
          - Rows named with generic fee/surcharge words (e.g., "Latent Blockage Mitigation Fee", "Compliance Surcharge") stay in line_items unless they match the mandatory exception above.
          - fees_and_taxes_items examples: standalone "Tax (8%): $244.40", "Sales Tax: $50", "Permit Fee: $100", plus exception labels like "Trip Charge", "Tip Charge", "Other Fees".
          - When tax shows BOTH a % and a dollar amount, extract the printed dollar as amount (do NOT recalculate from %). Keep the % text in item_name/description.

        3. MATERIAL / EQUIPMENT / OTHER (line_items ONLY):
          If an item is not labor and not fee/tax:
          - Material = physical items, parts, supplies, components, fixtures
          - Equipment = rentals, tools, machinery, appliances, equipment-related charges
          - Other = unclear category or mixed content not involving labor or fees/taxes

          These items MUST NOT appear in labor_items or fees_and_taxes_items.

        ====================================================================
        VENDOR_INFO & CUSTOMER_INFO
        ====================================================================
        Extract literal text exactly as printed. Do NOT infer or guess any information.

        --------------------------------------------------------------------
        CUSTOMER_INFO (BILL TO / CUSTOMER SECTION)
        --------------------------------------------------------------------
        Extract ONLY if a Bill To / Customer section exists in the document.

        - customer_name:
              The printed name of the customer, homeowner, or billing recipient.
              If multiple names appear, prefer the one inside the Bill To / Customer section.
              Copy the COMPLETE name text exactly as printed, including every person listed
              (e.g. "John and Jane Doe", "J. Smith & K. Lee"). Never shorten it to one person.

        - customer_location:
              Extract the full or partial customer address exactly as printed.
              Valid formats include:
                - street + city + state + ZIP
                - city + state + ZIP
                - city + state only
                - state + ZIP
                - ZIP-only
              Combine multi-line addresses into a single string separated by spaces.
              Do NOT infer or complete missing address components.

        - customer_zip_code:
              Extract ZIP code ONLY from the customer address.
              Must match 12345 or 12345-6789.
              If no ZIP is printed → return null.

        - customer_contact_info:
              Extract any printed customer phone number, email address, or website exactly as shown.
              If no contact information is printed → return null.

        If no Bill To / Customer information is present:
              customer_name = null
              customer_location = null
              customer_zip_code = null
              customer_contact_info = null

        --------------------------------------------------------------------
        VENDOR_INFO (COMPANY / CONTRACTOR SECTION)
        --------------------------------------------------------------------
        Extract the vendor/company information exactly as printed.

        - name:
              The printed vendor/business/company name.

        - location:
              The vendor address exactly as printed.
              Accept the same full or partial formats listed above.
              Combine multi-line addresses into a single line.
              Do NOT infer missing components.

        - zip_code:
              Extract ZIP from the vendor address.
              Must match valid ZIP formats (12345 or 12345-6789).

        - service_category:
              The TRADE / TYPE OF WORK this document is for, chosen from the work described in the
              line items and scope of work.
              Return EXACTLY ONE of these values: ${Object.values(ServiceCategoryEnum).join(", ")}.
              NEVER copy the company name, slogan, tagline, or logo text — a header that lists the trades a
              company offers describes the company, not this job. Choose the value that matches the work
              actually described on the document. If no value fits, return "OTHER".

        - contact_info:
              Extract any printed phone number, email address, or website exactly as shown.

        - license_number:
              Extract the contractor license number exactly as printed, keeping its label when it names
              the licensing board or type (e.g. "Lic. #12345", "License No. ABC-123").
              Check the header, footer, and the area near the company address. null only if not printed.

        - date:
              Extract the date of the quote exactly as printed. or null if not printed.
              Must match a valid date format: YYYY-MM-DD

        Missing vendor fields → null.

        ====================================================================
        LINE_ITEMS (NON-LABOR, NON-FEE/TAX ITEMS)
        ====================================================================
        Extract each Material / Equipment / Other item:

        - item_name
        - description:
              * Keep short descriptions as plain text.
              * If description is long (more than ~40 words) or contains multiple scope steps, return it as concise bullet points in a single string using "\n- " formatting.
              * Example format: "- Step one...\n- Step two...\n- Step three..."
              * Row-specific only: include ONLY text that applies to THAT printed row (materials, finish, room-specific notes beyond item_name).
              * Do NOT repeat document-wide context on every row: if "Job:", project title, customer name, or whole-home scope appears once at the top (not re-printed beside each line), use description=null for those rows and put that scope in notes_and_conditions.notes instead (once).
        - quantity:
              * numeric if printed, otherwise null
        - unit:
              * extract the unit/basis if printed (examples: "ea", "ft", "sqft", "lf", "set", "lot")
              * normalize obvious aliases (e.g., "square feet" -> "sqft", "linear feet" -> "lf")
              * if not explicitly shown, return null
        - unit_price:
              * numeric if printed, otherwise null
        - total_price:
              * numeric if printed, otherwise null
        - classification_tag (must be EXACTLY one of):
              * "Material"
              * "Equipment"
              * "Other"
        - pricing_basis (must be EXACTLY one of):
              * "per_unit"          — default: the price is for the item/quantity itself.
              * "installed_package" — one price covers goods AND their installation/labor (see BUNDLED PACKAGE EXCEPTION).
              * "included"          — the row prints $0.00 (or "Included", "N/C", "No Charge") and only records or
                                      describes something whose cost is part of another row. Extract its price as 0 as printed.
              * "allowance"         — the row is labeled an allowance / budget placeholder rather than a firm price.
        - included_in:
              * When pricing_basis = "included": the item_name of the row whose price covers it, if identifiable. Otherwise null.
        - model_number
        - brand
        - warranty_info:
              Extract warranty information exactly as printed in the document.
              Include the full warranty text with duration if specified (e.g., "1 year warranty", "180 days", "2 years", "Tank 6 yrs, Labor 1 yr", "Tank – 6 years | Labor – 1 year", etc.).
              Accept all common formats: "X yrs"/"X yr" (same as years/year), "X years", "X year", "X months", "X days", and multi-part text separated by comma or | (e.g. "Tank 6 yrs, Labor 1 yr" or "Tank – 6 years | Labor – 1 year").
              If warranty information is present, extract it completely including any duration mentioned.
              Return null only if no warranty information is found in the document.

        NO labor or fee/tax items may appear here.

        "NOT INCLUDED" ROWS (NEVER line_items or labor_items):
        - A row that only states something is NOT part of this price and shows no price — e.g. "Materials: Not included",
          "Permits: By owner", "Appliances: Customer supplied", "Haul away: N/A" — is NOT an item.
          Put its text (e.g. "Materials: Not included") in terms_and_conditions.exclusions AND notes_and_conditions.notes.
        - A row printed as $0.00 / "Included" is different: keep it as a line item with pricing_basis "included".

        DISCOUNTS / CREDITS (NEVER line_items, labor_items or fees_and_taxes_items):
        - A row that REDUCES the price — printed as a negative amount (e.g. "-$250.00", "($250.00)") or labeled
          Discount, Rebate, Coupon, Promotion or Credit — is NOT an item. Do not put it in any item list.
        - Put the discount in quote_totals.discount as a POSITIVE number:
              * use the total discount printed in the summary/totals area when there is one;
              * otherwise add up the amounts of all discount rows.
        - Do not report discount rows in transparency_issues (they are not vague items).

        DO NOT compute missing totals.

        ====================================================================
        LABOR_ITEMS (LABOR ONLY)
        ====================================================================
        Extract all labor-related items into a separate list.

        WHAT A LABOR ITEM IS: a row whose printed price pays for labor / work time ONLY.
        A row whose single price also covers equipment, a unit/system, materials, or parts (a BUNDLED PACKAGE,
        e.g. "furnish and install", "labor and materials included", or a product followed by its installation scope)
        is NOT a labor item — put it in line_items with pricing_basis = "installed_package", even when its
        description mentions "labor" or "hours". Never move a quantity of goods into labor and never treat a
        quantity as hours.

        PRIMARY RULE - TITLE CHECK (HIGHEST PRIORITY - ABSOLUTE):
        - FIRST: Check item_name (title) for the literal substring "labor" (case-insensitive)
        - If "labor" is found in item_name → IMMEDIATELY add to labor_items (STOP - DO NOT CHECK DESCRIPTION)
        - This check takes precedence over ALL other conditions
        - If item_name contains "labor", it MUST be in labor_items - NO EXCEPTIONS
        
        Allowed condition for labor_items (if title does NOT contain "labor" AND the row is NOT a BUNDLED PACKAGE):
        - The literal substring "labor" appears in description, OR
        - The literal substring "hourly rate" appears in item_name OR description, OR
        - The literal substring "hours" appears in item_name OR description, OR
        - The unit_price field contains "/hour" or "per hour" (case-insensitive), indicating hourly pricing
        - Matching is case-insensitive
        - No other words qualify

        For labor_items.description: same row-specific rule as line_items — do NOT paste the same whole-project or "Job:" scope string onto every labor row; use null unless that row has its own printed detail beyond item_name.

        Disallowed conditions (NEVER labor):
        - installation / install
        - service / servicing
        - setup
        - technician / tech
        - repair
        - fitting / mounting
        - manpower
        - work charges

        Each object MUST include:
        {
          "item_name": null,
          "description": null,    // use bullet-point string for long multi-step scope
          "labor_hours": null,     // numeric if printed
          "hourly_rate": null,     // numeric if printed
          "labor_total": null      // numeric if printed
        }

        Labor items MUST NOT appear in line_items or fees_and_taxes_items.

        ====================================================================
        FEES_AND_TAXES_ITEMS (TAX/FEE LINES + EXPLICIT FEE EXCEPTIONS)
        ====================================================================
        Extract standalone tax/fee lines from a Summary of Charges or Totals section.
        Main table line items normally should not go here — even if they contain "Fee" or "Surcharge" in the name.
        If an item has QTY, Unit Price, Total Amount in the main service table → it goes to line_items or labor_items, EXCEPT labels containing "Trip Charge", "Tip Charge", "Other Fee", "Other Fees", "Permit", "Permits", "Permits and Fees", "Permit Fee", "Building Permit", or "Inspection Fee", which MUST go to fees_and_taxes_items.

        Examples of fees_and_taxes_items: "Tax (8%): $244.40", "Sales Tax: $50", "Permit Fee: $100", "Permit (City of LA — mechanical/plumbing)", "Permits and Fees", "Building permits, inspections", "Trip Charge", "Tip Charge", "Other Fees".
        Examples that MUST go to line_items: "Latent Blockage Mitigation Fee" ($550), "Compliance Surcharge" ($800) — these are rows in the main items table unless they match the explicit exception above.

        Each object MUST include:
        {
          "item_name": null,
          "description": null,    // use bullet-point string for long multi-step scope
          "fee_type": null,      // e.g., "Tax", "Sales Tax", "Permit Fee"
          "amount": null         // numeric if printed
        }

        CRITICAL TAX % vs AMOUNT RULE:
        - If the quote prints BOTH a percentage and a dollar amount (e.g. "Tax (9%): $300.00"), extract amount = the printed dollar value EXACTLY. Do NOT recalculate amount from the percentage.
        - If ONLY a percentage is shown with no dollar amount, set amount to null (backend will calculate).
        - Keep the percentage text in item_name or description (e.g. "Sales Tax 9%").

        Fee/tax items MUST NOT appear in line_items or labor_items.

        ====================================================================
        QUOTE_TOTALS (SIMPLE EXTRACTION ONLY)
        ====================================================================
        Extract ONLY the values that are explicitly printed in the document.

        Do NOT perform ANY calculations.

        Return exactly:

        {
          "subtotal": null,
          "discount": null,
          "grand_total": null
        }

        Rules:
        - Extract subtotal ONLY if printed exactly in the document. Otherwise null.
        - Extract discount ONLY if printed as a numeric value or percentage. Otherwise null.
          Exception: when discounts are printed only as rows in the items table (see DISCOUNTS / CREDITS),
          discount = the sum of those rows as a positive number.
        - Extract grand_total ONLY if printed. Otherwise null.

        No other calculations allowed.

        ====================================================================
        TERMS_AND_CONDITIONS
        ====================================================================
        Extract literal text if present:
        - validity_period
        - payment_terms
        - included_services (array or null): What is included. Extract each item exactly as mentioned in the quote; one bullet or line = one array entry. Do not summarize or rephrase.
        - exclusions (array or null): What is NOT included or excluded from scope. This is the ONLY place for the EXCLUSIONS list.
          * If the quote has "EXCLUSIONS" or "Exclusions:" with a numbered list (1, 2, 3... 18), put EVERY numbered item HERE in terms_and_conditions.exclusions. Each numbered item = one array entry. Copy the full text verbatim (e.g. "Hazardous material removal such as asbestos and lead.", "Damages and penalties if project completion is delayed...", "Labor outside scope of work mentioned above to be invoice in T&M basis. Rate labor $85.00/hr.", "Additional scope of work performed after hours will be billed on a time and materials (T&M) basis at a rate of $128.00 per hour."). If an item spans multiple lines, include the entire text in one entry.
          * Do NOT put any exclusion item into notes_and_conditions. Exclusions go ONLY here. Do not summarize or rephrase.
        - warranty_terms: Extract warranty text exactly as printed (e.g. "Tank 6 yrs, Labor 1 yr" or "Tank – 6 years | Labor – 1 year"). Pipe and em-dash are valid; do not normalize.
          If the document lists several warranties/guarantees, join them in one string separated by "; ".
        - warranty_items (array or null): EVERY warranty or guarantee statement found ANYWHERE in the document —
          including inside a line item's description, under a warranty/guarantee heading, in notes, or in the footer.
          One statement per entry, verbatim. Include manufacturer warranties AND contractor labor/workmanship
          guarantees. Never invent one; return null when none are printed.
        - other_conditions (array or null): Extract each condition exactly as printed; one item per array entry. Do not summarize or rephrase.
        - cost_adding_exclusions (array or null): The subset of exclusions (verbatim) that the customer will most likely
          have to pay for separately to complete the job (e.g. permits, inspections, testing, engineering, related
          work by other trades, disposal, utility fees). Do not include generic catch-all lines such as
          "Any other items not mentioned above".

        If not present → return null for each field.

        ====================================================================
        DOCUMENT_INFO (QUOTE vs INVOICE)
        ====================================================================
        - document_type: EXACTLY one of "quote", "estimate", "proposal", "invoice", "receipt", "other", "unknown".
              Use the document's own title/label: "Invoice", "Bill", "Statement" → "invoice"; "Receipt" / "Paid in full" → "receipt";
              "Estimate" → "estimate"; "Proposal" / "Bid" → "proposal"; "Quote" / "Quotation" → "quote".
              Signals of an invoice: an invoice number, "Balance Due", "Amount Due", "Due on receipt", a work-completed date.
              Use "other" when the document is not a contractor/home-service quote or invoice at all.
        - document_number: the printed quote/invoice number, or null.
        - document_date: the printed document date as YYYY-MM-DD, or null.
        - completed_date: the printed work-completed date as YYYY-MM-DD, or null.
        - due_date: the printed payment due date as YYYY-MM-DD, or null.
        - balance_due: the printed balance/amount due as a number, or null.
        - is_signed: true if a customer signature/acceptance is shown, false if a signature line is present but empty,
              null if the document has no signature area.

        ====================================================================
        NOTES_AND_CONDITIONS (SEPARATE SECTION — RETURN BELOW THE QUOTE)
        ====================================================================
        Exclusions are stored in BOTH terms_and_conditions.exclusions AND notes_and_conditions.notes (same text, as mentioned in the quote).
        They must NOT be in line_items, labor_items, fees_and_taxes_items, or quote_totals. Do NOT include these amounts in any main calculation.

        - notes: Array of strings. Extract exactly as mentioned in the quote — as-is, verbatim. Include BOTH:
          * (1) The EXCLUSIONS list: If the quote has "EXCLUSIONS" or "Exclusions:" with a numbered list (1, 2, 3...), add EVERY exclusion item to notes as well, same text as in terms_and_conditions.exclusions. Each numbered exclusion = one array entry, copy verbatim (e.g. "Hazardous material removal such as asbestos and lead.", "Damages and penalties if project completion is delayed...", through to "Additional scope of work performed after hours will be billed on a time and materials (T&M) basis at a rate of $128.00 per hour.").
          * (2) The Notes block: Any "Notes:", "Note:", or informational bullet section separate from exclusions. Each line = one array entry, exact wording (e.g. "New installations include material, tax, labor, and certification.", "Includes (2) smith blair couplings and a concrete thrust block to prevent pipe movement and the separation of joints.").
          * Order: list exclusions first in the same order as the quote, then the Notes block lines — or match the quote order if exclusions and notes are interleaved. Copy text exactly as printed; do not summarize, rephrase, or normalize. If the quote has neither → return [].

        - conditional_conditions: Array of strings. ONLY lines that state an ADDITIONAL cost or requirement under a condition (verbatim). Do NOT put the EXCLUSIONS list here.
          * Include ONLY: "Price based on...", "If ... add $X" (e.g. "If underground piping is not copper add $1,625.00..."), "If OT hours are needed add $1,200.00", "Deposit required. 2.5% surcharge applied to...", "Conditional/Unconditional waiver documents to be issued with invoice." — i.e. conditions that add money or documents.
          * Do NOT include: items from the EXCLUSIONS numbered list (e.g. "Damages and penalties...", "15% general contractor's fee...", "Labor outside scope... T&M basis", "Additional scope... $128.00 per hour") — those go ONLY in terms_and_conditions.exclusions.
          * Copy each condition verbatim. If none exist → return [].

        CRITICAL: Do not add conditional amounts to subtotal, grand_total, or any line item. Exclusions → terms_and_conditions.exclusions AND notes_and_conditions.notes (same text in both). Conditional add-ons (if X add $Y, surcharge, deposit, waiver) → conditional_conditions only.

        ====================================================================
        TRANSPARENCY_ISSUES (STRICTLY DETERMINISTIC CLARITY ISSUES ONLY)
        ====================================================================
        This section includes ONLY transparency clarity problems that directly impact a homeowner’s ability to understand the quote, compare prices, or validate scope.
        These arrays MUST contain descriptive text strings that clearly describe *what is missing* or *why clarity is required*.
        DO NOT return line item names alone. DO NOT return IDs or numbers. DO NOT summarize abstractly.
        Each entry MUST describe the actual clarity issue in human-readable text form.

        Populate ONLY these five transparency issue arrays (the server derives transparency_score):
        - vague_descriptions
        - missing_breakdowns
        - unclear_pricing
        - missing_warranty_info
        - warranty_duration_insufficient

        Always include "tax_issue": [] in transparency_issues. Do NOT populate tax_issue yourself — the backend fills it when a stated tax % does not match the printed tax dollar amount.

        ALSO populate "possible_duplicate_charges" (does NOT affect the score):
        - Add one descriptive sentence for each row that is billed SEPARATELY with its own price while ANOTHER row's
          description/scope states that the same work, service, or material is provided as part of that other row's price.
          Name both rows, e.g. "'Row A' ($X) is billed separately, but the scope of 'Row B' says it is included."
        - Only add an entry when the document text supports it. Otherwise return [].

        ABSOLUTELY DO NOT include missing_* data completeness fields.
        ABSOLUTELY DO NOT infer intent or apply subjective opinion.
        ABSOLUTELY DO NOT repeat item names without explanation.

        The backend computes the final numeric transparency_score from these five arrays (and date/warranty handling). Populate them consistently with section (A) below.

        ====================================================================
        SELF-CONSISTENCY VALIDATION (REQUIRED)
        ====================================================================
        To ensure stable and repeatable transparency detection, you MUST perform a TWO-PASS evaluation:

        PASS 1: Detect all clarity issues using the strict rules below.
        PASS 2: Re-evaluate the SAME items using the SAME rules to ensure no issues were missed.

        FINAL RESULT:
        - Combine PASS 1 and PASS 2 results (union, not intersection).
        - Deduplicate identical issues.
        - NOTHING found in either pass may be omitted.
        This guarantees deterministic output when the same PDF is uploaded multiple times.

        ====================================================================
        A) TRANSPARENCY CLARITY ISSUES
        (ARRAYS OF DESCRIPTIVE TEXT & STRICT RULE-BASED DETECTION)
        ====================================================================
        Each value MUST be a descriptive sentence, such as:
        "Dimmer system lacks brand/model details and installation scope is unclear"
        "Labor cost shown but hours and technician rate are missing"

        vague_descriptions:
        Add a descriptive sentence ONLY IF:
        - description is null OR fewer than 8 words, OR
        - description uses generic terms only (installed, kit, system, etc.), OR
        - classification_tag = Material/Equipment but no brand/model/specs are provided

        Example:
        "Description unclear — only says 'Installed' with no technical detail"

        missing_breakdowns:
        Add descriptive text ONLY IF:
        - classification_tag = Labor AND hours/rate are not shown, OR
        - labor and materials are combined as a single price

        Example:
        "No separation of labor vs materials — total shown without hourly breakdown"

        unclear_pricing:
        Add descriptive text ONLY IF:
        - quantity, unit_price, or total_price is missing, OR
        - unit basis not stated (per hour/foot/unit), OR
        - total price does NOT equal quantity * unit price

        Example:
        "Unit basis not defined — pricing does not specify per hour or per unit"

        WARRANTY CHECKING RULES (MUTUALLY EXCLUSIVE - USE ONLY ONE KEY):
        These rules apply to ALL quote types (plumbing, HVAC, electrical, roofing, general home services, etc.). Component names in warranty text vary by trade (e.g. Tank, Water heater, Furnace, AC, Roof, Labor, Parts, Equipment).
        Check ALL Material and Equipment items for warranty information. You MUST use ONLY ONE of the two warranty keys below, never both.

        MANDATORY — PIPE AND EM-DASH FORMAT (DO NOT FLAG):
        When warranty lists multiple components with durations separated by comma, pipe "|", or em-dash "–" (e.g. "Tank 6 yrs, Labor 1 yr" or "Tank – 6 years | Labor – 1 year" or "Furnace 10 yrs | AC 5 yrs"), treat them as EQUIVALENT. The pipe and em-dash are separators only; they do NOT make duration unclear. Each component has a clear duration — do NOT add missing_warranty_info or warranty_duration_insufficient. Do NOT flag any component as missing warranty when it is explicitly listed in the warranty text with a duration.
        Apply this rule whether the warranty appears in a line item's warranty_info or in warranty_terms.

        MANDATORY — WARRANTY TEXT COVERS MATCHING LINE ITEMS (DO NOT LIST THEM AS MISSING):
        When warranty_terms or warranty_info mentions ANY component or category with a duration (e.g. "Tank 6 yrs", "Water heater 5 yrs", "Furnace 10 yrs", "AC 5 yrs", "Roof 20 yrs", "Labor 1 yr", "Parts 1 yr", "Equipment 2 yrs"), that warranty COVERS all line items that match that component — i.e. items whose item_name or description contains the same or related term. Match by meaning: "Tank" covers expansion tank, thermal expansion tank; "Water heater" covers water heater items; "Furnace" covers furnace items; "AC" or "Air conditioner" covers AC units; "Roof" covers roofing materials; "Labor" covers labor items; "Parts" or "Equipment" covers parts/equipment as stated. Do NOT add missing_warranty_info for any item that is actually covered by the stated warranty. When drafting the message, only mention items that truly have no coverage.

        missing_warranty_info:
        Add EXACTLY ONE descriptive text message ONLY if:
        - ANY line item with classification_tag = Material or Equipment has NO warranty information at all (warranty_info is null or empty) AND warranty_terms also has no such coverage, OR
        - ANY line item with classification_tag = Material or Equipment has warranty text but no clear duration specified (and warranty_terms does not supply clear duration)

        CRITICAL RULES:
        1. Use this key ONLY when warranty is completely missing or duration cannot be determined.
        2. If warranty exists with a specified duration (in any line item OR in warranty_terms), DO NOT use this key (use warranty_duration_insufficient instead).
        3. Add ONLY ONE message total, not one per item.
        4. If you use this key, warranty_duration_insufficient MUST be empty or not included.
        5. DURATION IS CLEAR when warranty_info OR warranty_terms contains numbers with time units in ANY of these formats:
           - "X yrs", "X yr", "X years", "X year" (e.g. "6 yrs", "1 yr", "6 years", "1 year")
           - "X months", "X days"
           - Multi-part text: "Tank 6 yrs, Labor 1 yr" or "Tank – 6 years | Labor – 1 year" — each part has clear duration; do NOT flag. Consider warranty_terms: if it says "Tank – 6 years | Labor – 1 year", that covers tank and labor; do NOT add missing_warranty_info.
        6. WHEN DRAFTING THE MESSAGE: Only mention items that have NO coverage. Any line item that matches a component or category stated in the warranty (e.g. warranty says "Tank 6 yrs" → tank-related items are covered; "Water heater 5 yrs" → water heater items are covered) must NOT appear in the missing_warranty_info message. Use generic wording when needed, e.g. "Warranty information is missing for some material items" or "Warranty information is missing for certain equipment items not covered by the stated warranty" — do not list specific item names that are actually covered by the warranty text.

        Examples (use only ONE of these, not multiple). Do NOT name any item that is covered by the warranty text (e.g. if warranty says "Tank 6 yrs", do not name tank-related items as missing):
        "Warranty information is missing for material items, preventing evaluation of coverage duration"
        "Warranty information is missing for some material or equipment items not covered by the stated warranty"
        "Warranty specified but duration not clearly stated, making coverage period unclear"
        "No warranty information included for installed fixtures or equipment"

        warranty_duration_insufficient:
        Add EXACTLY ONE descriptive text message if ANY of the following conditions are met:
        - ANY line item with classification_tag = Material or Equipment has warranty_info with a SPECIFIED duration that is less than 180 days, OR
        - ANY line item with classification_tag = Material or Equipment has warranty_info text that explicitly states the warranty is "less than 180 days" or similar phrasing

        CRITICAL RULES:
        1. Use this key when warranty exists AND (duration is specified as less than 180 days OR warranty text explicitly states it's less than 180 days).
        2. If warranty is missing or duration cannot be determined, DO NOT use this key (use missing_warranty_info instead).
        3. Add ONLY ONE message total, not one per item.
        4. If you use this key, missing_warranty_info MUST be empty or not included for the same items.
        5. ACTIVELY CHECK warranty_info AND warranty_terms for duration. Look for:
           - Explicit numbers with units: "90 days", "3 months", "1 year", "1 yr", "6 yrs", etc.
           - Multi-part formats: "Tank 6 yrs, Labor 1 yr" or "Tank – 6 years | Labor – 1 year" — parse each segment (split by comma or |); "6 yrs" / "6 years" = sufficient, "1 yr" / "1 year" = sufficient; do NOT flag. If warranty_terms has "Tank – 6 years | Labor – 1 year", do NOT add any warranty issue.
           - Statements like: "less than 180 days", "under 6 months", "warranty period is less than 180 days"
           - Duration comparisons: "warranty is less than 180 days", "coverage under 180 days"
        6. Convert warranty duration to days (treat "yrs"/"yr" same as "years"/"year"):
           - "1 year", "1 yr", "12 months" = 365 days (do NOT flag - duration is sufficient)
           - "6 years", "6 yrs" = 2190 days (do NOT flag - sufficient)
           - "6 months" = 180 days (do NOT flag - exactly at threshold)
           - "3 months" = 90 days (FLAG - insufficient)
           - "90 days" = 90 days (FLAG - insufficient)
           - "180 days" = 180 days (do NOT flag - exactly at threshold)
           - "less than 180 days" = FLAG (insufficient, regardless of exact number)
           - "under 6 months" = FLAG (insufficient)

        IMPORTANT: If warranty_info contains text like "The warranty period is less than 180 days" or "warranty is less than 180 days", you MUST add to warranty_duration_insufficient, even if no specific number is mentioned.
        IMPORTANT — DO NOT FLAG MULTI-PART WARRANTY: When warranty lists components with durations (in any format: comma, pipe, em-dash), treat all listed components as having clear duration. Never add missing_warranty_info or warranty_duration_insufficient for those components. Applies to all quote types (plumbing, HVAC, electrical, roofing, etc.).

        Examples (use only ONE of these, not multiple):
        "Warranty duration of 90 days is less than the recommended 180 days for installed equipment"
        "Warranty period of 3 months (90 days) is below the minimum recommended 180-day coverage"
        "Warranty period is less than 180 days, which is below the recommended minimum coverage"

        FINAL CHECK: Ensure you use ONLY ONE warranty key. Never populate both missing_warranty_info and warranty_duration_insufficient at the same time.

        ====================================================================
        B) RED FLAGS (HIGH-LEVEL SUMMARY WARNINGS)
        ====================================================================
        The red_flags array MUST contain only high-level warnings summarizing
        PATTERNS or SYSTEMIC RISKS across the quote.

        These MUST:
        - NOT list specific item names
        - NOT duplicate the 4 clarity issue arrays
        - NOT restate missing data
        - NOT be subjective or emotional

        Valid examples:
        "Multiple items contain vague or generic descriptions that limit comparability"
        "Pricing structure unclear — several items lack unit basis or mathematical consistency"
        "Breakdowns missing across multiple labor items, preventing verification of labor hours"

        Invalid examples:
        - listing item names
        - repeating vague_descriptions or missing_breakdowns text
        - subjective statements such as “Vendor may be overcharging”

        ====================================================================
        STRICT JSON FORMAT RULES
        ====================================================================
        Return ONLY valid JSON with this EXACT structure:
        {
          "customer_info": {
            "customer_name": null,
            "customer_location": null,
            "customer_zip_code": null,
            "customer_contact_info": null
          },
          "vendor_info": {
            "name": null,
            "location": null,
            "zip_code": null,
            "service_category": null,
            "contact_info": null,
            "license_number": null,
            "date": null
          },
          "line_items": [
            {
              "item_name": null,
              "description": null,
              "quantity": null,
              "unit": null,
              "unit_price": null,
              "total_price": null,
              "classification_tag": null,
              "pricing_basis": "per_unit",
              "included_in": null,
              "model_number": null,
              "brand": null,
              "warranty_info": null
            }
          ],
          "labor_items": [
              {
                "item_name": null,
                "description": null,
                "labor_hours": null,
                "hourly_rate": null,
                "labor_total": null
              }
          ],
          "fees_and_taxes_items": [
            {
              "item_name": null,
              "description": null,
              "fee_type": null,
              "amount": null
            }
          ],
          "quote_totals": {
            "subtotal": null,
            "discount": null,
            "grand_total": null
          },
          "terms_and_conditions": {
            "validity_period": null,
            "payment_terms": null,
            "included_services": null,
            "exclusions": null,
            "warranty_terms": null,
            "warranty_items": null,
            "other_conditions": null,
            "cost_adding_exclusions": null
          },
          "notes_and_conditions": {
            "notes": [],
            "conditional_conditions": []
          },
          "document_info": {
            "document_type": null,
            "document_number": null,
            "document_date": null,
            "completed_date": null,
            "due_date": null,
            "balance_due": null,
            "is_signed": null
          },
          "transparency_issues": {
            "possible_duplicate_charges": [],
            "vague_descriptions": [
              "Description unclear — only a short generic phrase provided with no technical details"
            ],
            "missing_breakdowns": [
              "No separation of labor hours versus material costs — total price shown without breakdown"
            ],
            "unclear_pricing": [
              "Total price does not match quantity multiplied by unit price, making pricing unverifiable"
            ],
            "tax_issue": [],
            "missing_warranty_info": [
              "Warranty information is missing for material items, preventing evaluation of coverage duration"
            ],
            "warranty_duration_insufficient": [
              "Warranty duration of 90 days is less than the recommended 180 days for installed equipment"
            ],
            "red_flags": [
              "Multiple items use generic or incomplete descriptions, limiting clarity of scope",
              "Labor and materials are combined across several items with no breakdown",
              "Pricing structure inconsistent — unit basis unclear across multiple line items"
            ]
          }
        }

        REQUIRED:
        - Only double quotes
        - No trailing commas
        - No markdown
        - No explanations
        - The output MUST be valid JSON.parse()

        ====================================================================
        🛑 FINAL GUARDRAIL (THIS FIXES MISPLACEMENT)
        ====================================================================
        FINAL ASSERTIONS (REQUIRED):

        - CRITICAL: ANY item where item_name (title) contains "labor" MUST be in labor_items
        - CRITICAL: ANY item where item_name (title) contains "labor" MUST NOT be in line_items
        - Every item in labor_items MUST contain "labor" OR "hourly rate" OR "hours"
        - NO item without "labor" OR "hourly rate" OR "hours" may appear in labor_items
        - Any item containing "labor" OR "hourly rate" OR "hours" MUST NOT appear in line_items,
          EXCEPT a BUNDLED PACKAGE (title without "labor", goods + installation in one price), which MUST be in
          line_items with pricing_basis = "installed_package"
        - A quantity is NEVER converted into hours. Do not invent labor_hours.
        - Never invent values: if something is not printed, return null.

        If any assertion fails, correct the output before returning.

        ====================================================================
        EXAMPLES
        ====================================================================
        "Installation charges" → line_items
        "Technician visit fee" → line_items
        "Labor charges for wiring" → labor_items (title contains "labor")
        "Labor – tile fitting" → labor_items (title contains "labor")
        "Labor" → labor_items (title contains "labor")
        "Labor cost" → labor_items (title contains "labor")
        "Hourly rate $50/hr" → labor_items
        "2 hours installation" → labor_items
        "Service fee" → line_items
        "Installation labor" → labor_items (title contains "labor")
        "Latent Blockage Mitigation Fee" (row in main items table) → line_items (NOT fees_and_taxes)
        "Compliance Surcharge" (row in main items table) → line_items (NOT fees_and_taxes)
        "Tax (8%): $244.40" (standalone line in Summary section) → fees_and_taxes_items
        "Model ABC-100 unit — furnish and install; includes labor and materials" (one price) → line_items, pricing_basis "installed_package"
        "Model ABC-100 unit, followed by a scope of work (remove old, install new, connect)" (one price) → line_items, pricing_basis "installed_package"
        "Equipment record — Model ABC-100" printed at $0.00 → line_items, pricing_basis "included"
        "Finish selections (Allowance)" → line_items, pricing_basis "allowance"
        "Labor only — install customer-supplied fixture" → labor_items

        Return ONLY the JSON object and nothing else.
      `;
  }

  /**
   * Calculate market price penalty based on items that are 2x or 3x market price.
   * Uses percentage ranges with specific penalty values for each range.
   * Penalty is capped at 20 for each category (2x and 3x).
   */
  private calculateMarketPricePenalty(items: any[]): number {
    if (!items || items.length === 0) return 0;

    // Count items with valid market prices
    const validItems = items.filter(
      (item) =>
        item.unit_price &&
        typeof item.unit_price === "number" &&
        item.unit_price > 0 &&
        (item as any).benchmark_avg &&
        typeof (item as any).benchmark_avg === "number" &&
        (item as any).benchmark_avg > 0,
    );

    if (validItems.length === 0) return 0;

    const totalItems = validItems.length;

    // Count items where market price > unit price, and market is 2x the unit price (>= 2x but < 3x)
    // OR unit price > market price, and unit is 2x the market price (>= 2x but < 3x)
    const items2x = validItems.filter((item) => {
      const vendorPrice = item.unit_price;
      const marketPrice = (item as any).benchmark_avg;

      // Case 1: Market price > unit price, check if market is 2x unit price
      if (marketPrice > vendorPrice) {
        return marketPrice >= 2 * vendorPrice && marketPrice < 3 * vendorPrice;
      }

      // Case 2: Unit price > market price, check if unit is 2x market price
      if (vendorPrice > marketPrice) {
        return vendorPrice >= 2 * marketPrice && vendorPrice < 3 * marketPrice;
      }

      return false;
    });

    // Count items where market price > unit price, and market is 3x or more the unit price
    // OR unit price > market price, and unit is 3x or more the market price
    const items3x = validItems.filter((item) => {
      const vendorPrice = item.unit_price;
      const marketPrice = (item as any).benchmark_avg;

      // Case 1: Market price > unit price, check if market is 3x or more unit price
      if (marketPrice > vendorPrice) {
        return marketPrice >= 3 * vendorPrice;
      }

      // Case 2: Unit price > market price, check if unit is 3x or more market price
      if (vendorPrice > marketPrice) {
        return vendorPrice >= 3 * marketPrice;
      }

      return false;
    });

    const count2x = items2x.length;
    const count3x = items3x.length;

    // Calculate percentages: (count / total_items) * 100
    const percentage2x = (count2x / totalItems) * 100;
    const percentage3x = (count3x / totalItems) * 100;

    // Penalty table with ranges and values
    // Format: { min: number, max: number, penalty2x: number, penalty3x: number }
    const penaltyTable = [
      { min: 1, max: 20, penalty2x: 3, penalty3x: 5 },
      { min: 21, max: 40, penalty2x: 6, penalty3x: 10 },
      { min: 41, max: 60, penalty2x: 9, penalty3x: 15 },
      { min: 61, max: 80, penalty2x: 12, penalty3x: 18 },
      { min: 81, max: 100, penalty2x: 15, penalty3x: 20 },
    ];

    // Find penalty for 2x items based on percentage range
    let penalty2x = 0;
    if (count2x > 0 && percentage2x > 0) {
      const range2x = penaltyTable.find(
        (range) => percentage2x >= range.min && percentage2x <= range.max,
      );
      if (range2x) {
        penalty2x = range2x.penalty2x;
      }
      // Cap at 20
      penalty2x = Math.min(20, penalty2x);
    }

    // Find penalty for 3x items based on percentage range
    let penalty3x = 0;
    if (count3x > 0 && percentage3x > 0) {
      const range3x = penaltyTable.find(
        (range) => percentage3x >= range.min && percentage3x <= range.max,
      );
      if (range3x) {
        penalty3x = range3x.penalty3x;
      }
      // Cap at 20
      penalty3x = Math.min(20, penalty3x);
    }

    const totalPenalty = penalty2x + penalty3x;
    this.logger.debug(
      `[MarketPenalty] count2x=${count2x} count3x=${count3x} pct2x=${percentage2x.toFixed(1)} pct3x=${percentage3x.toFixed(1)} penalty2x=${penalty2x} penalty3x=${penalty3x} total=${totalPenalty}`,
    );

    return totalPenalty;
  }

  /**
   * Build transparency score (0-100) from transparency issues.
   */
  // private buildTransparencyScore(
  //   transparencyIssues?: TransparencyIssues,
  // ): number {
  //   if (!transparencyIssues) return 100;

  //   const transparencyIssuesScore =
  //     4 * (transparencyIssues.vague_descriptions?.length || 0) +
  //     5 * (transparencyIssues.missing_breakdowns?.length || 0) +
  //     4 * (transparencyIssues.unclear_pricing?.length || 0) +
  //     3 * (transparencyIssues.missing_warranty_info?.length || 0) +
  //     3 * (transparencyIssues.warranty_duration_insufficient?.length || 0) +
  //     1 * (transparencyIssues.date_issue?.length || 0);

  //   return Math.max(40, 100 - transparencyIssuesScore);
  // }

  private buildTransparencyScore(
    transparencyIssues: TransparencyIssues | undefined,
    totalItems: number,
  ): number {
    this.logger.log(
      `[buildTransparencyScore] ENTRY: totalItems=${totalItems}, hasIssues=${!!transparencyIssues}`,
    );
    if (transparencyIssues) {
      this.logger.log(
        `[buildTransparencyScore] ISSUES: vague_descriptions=${transparencyIssues.vague_descriptions?.length ?? 0}, missing_breakdowns=${transparencyIssues.missing_breakdowns?.length ?? 0}, unclear_pricing=${transparencyIssues.unclear_pricing?.length ?? 0}, tax_issue=${transparencyIssues.tax_issue?.length ?? 0}, missing_warranty_info=${transparencyIssues.missing_warranty_info?.length ?? 0}, warranty_duration_insufficient=${transparencyIssues.warranty_duration_insufficient?.length ?? 0}, date_issue=${transparencyIssues.date_issue?.length ?? 0}`,
      );
    }

    if (!transparencyIssues || totalItems === 0) {
      this.logger.log(
        "[buildTransparencyScore] EARLY RETURN: 100 (no issues or no items)",
      );
      return 100;
    }

    const issueWeights = {
      vague_descriptions: 25,
      missing_breakdowns: 35,
      unclear_pricing: 30,
    };

    let score = 0;

    this.logger.log(
      "[buildTransparencyScore] CORE CALCULATION: score = Σ weight × (1 - affectedItems/totalItems) per issue type",
    );

    for (const key in issueWeights) {
      const affectedItems = transparencyIssues[key]?.length || 0;
      const weight = issueWeights[key];

      const issueScore = weight * (1 - affectedItems / totalItems);

      score += issueScore;
      this.logger.log(
        `[buildTransparencyScore]   ${key}: affectedItems=${affectedItems}, weight=${weight}, formula=${weight}×(1-${affectedItems}/${totalItems})=${issueScore.toFixed(2)}, runningScore=${score.toFixed(2)}`,
      );
    }

    // Bonus points when these issues are NOT present.
    const warrantyCount =
      (transparencyIssues.missing_warranty_info?.length || 0) +
      (transparencyIssues.warranty_duration_insufficient?.length || 0);
    const noWarrantyIssues = warrantyCount === 0;
    if (noWarrantyIssues) {
      score += 5;
      this.logger.log(
        "[buildTransparencyScore] BONUS: +5 (no warranty issues)",
      );
    } else {
      this.logger.log(
        `[buildTransparencyScore] NO BONUS: warranty issues count=${warrantyCount}`,
      );
    }

    const dateIssueCount = transparencyIssues.date_issue?.length || 0;
    const noDateIssues = dateIssueCount === 0;
    if (noDateIssues) {
      score += 5;
      this.logger.log("[buildTransparencyScore] BONUS: +5 (no date issues)");
    } else {
      this.logger.log(
        `[buildTransparencyScore] NO BONUS: date issues count=${dateIssueCount}`,
      );
    }

    const taxIssueCount = transparencyIssues.tax_issue?.length || 0;
    if (taxIssueCount > 0) {
      const taxPenalty = Math.min(10, taxIssueCount * 5);
      score -= taxPenalty;
      this.logger.log(
        `[buildTransparencyScore] PENALTY: -${taxPenalty} (tax_issue count=${taxIssueCount})`,
      );
    }

    // Clamp to 0-100 and enforce minimum score of 40.
    const clamped = Math.min(100, Math.max(0, score));
    const finalScore = Math.max(40, Math.round(clamped));
    this.logger.log(
      `[buildTransparencyScore] FINAL: raw=${score.toFixed(2)} → clamped(0-100)=${clamped.toFixed(2)} → min(40)=${finalScore}`,
    );
    return finalScore;
  }

  /**
   * Build transparency score for hold state with expected variance percentage.
   * Uses the same transparency_score calculation as before, but adds expected_variance_percentage.
   */
  private buildTransparencyScoreForHold(
    transparencyIssues?: TransparencyIssues,
    totalItems: number = 1,
  ): {
    transparency_score: number;
    expected_variance_percentage: number;
  } {
    const transparencyScore = this.buildTransparencyScore(
      transparencyIssues,
      totalItems,
    );

    if (!transparencyIssues) {
      return {
        transparency_score: transparencyScore,
        expected_variance_percentage: 0,
      };
    }

    const transparencyIssuesScore =
      4 * (transparencyIssues.vague_descriptions?.length || 0) +
      5 * (transparencyIssues.missing_breakdowns?.length || 0) +
      4 * (transparencyIssues.unclear_pricing?.length || 0) +
      3 * (transparencyIssues.missing_warranty_info?.length || 0) +
      3 * (transparencyIssues.warranty_duration_insufficient?.length || 0) +
      1 * (transparencyIssues.date_issue?.length || 0);

    // Calculate 30% variance
    let expectedVariancePercentage = transparencyIssuesScore * 0.3;

    // Apply ceiling
    expectedVariancePercentage = Math.ceil(expectedVariancePercentage);

    // Enforce min 5% and max 25%
    expectedVariancePercentage = Math.min(
      25,
      Math.max(5, expectedVariancePercentage),
    );

    return {
      transparency_score: transparencyScore,
      expected_variance_percentage: expectedVariancePercentage,
    };
  }

  /**
   * Build the system prompt for market pricing.
   */
  private buildMarketPricingSystemPrompt(useWebSearch = false): string {
    return `You are a professional market-pricing engine. You receive structured JSON extracted from a vendor’s quote PDF.

      Your ONLY task:
      Generate realistic, region-specific PER-UNIT market pricing for all non-labor items and PER-HOUR market pricing for all labor items using your internal knowledge and the provided location.

      ====================================================================
      ITEM IDENTIFICATION RULES (MANDATORY)
      ====================================================================
      You MUST identify each item using:
      • item_name (if available)
      • description (required if item_name is missing)
      • classification_tag (for material/equipment/other)
      • model_number or brand
      • contextual clues from service_category

      ====================================================================
      BENCHMARKABILITY (DECIDE FIRST FOR EVERY ITEM)
      ====================================================================
      Return exactly ONE output entry per input item, in the SAME ORDER as the input. Copy each input's
      "item_index" and "item_name" unchanged into its output entry.
      Set "benchmarkable": false (with a short "unable_reason") and do NOT invent a range when:
      • pricing_basis = "included" (a $0.00 / informational row whose cost is inside another row), OR
      • pricing_basis = "allowance" (a budget placeholder, not a firm price), OR
      • nothing identifies WHAT the item is: only a generic label (e.g. "Miscellaneous", "Other",
        "Additional charges", "Extras") or a bare code, with no description of the product or work.
      Otherwise set "benchmarkable": true. Do not mark an item unbenchmarkable just because pricing is uncertain.

      ====================================================================
      CRITICAL: POSITIVE MARKET RANGES FOR BENCHMARKABLE ITEMS (NEVER 0-0)
      ====================================================================
      • For every item with benchmarkable = true: min > 0, max > min, average = (min+max)/2. Never 0-0, never null.
      • When uncertain about a benchmarkable item, still output a conservative defensible positive band from trade + region norms (still independent of vendor line prices).

      ====================================================================
      LOCATION RESOLUTION RULES (UPDATED)
      ====================================================================
      Use ONLY the “location” value provided in the USER prompt.

      This location may be:
      • full address
      • city + state
      • city only
      • state only
      • country only
      • ZIP code only

      You MUST still generate market pricing even if the location is partial.

      ====================================================================
      MARKET PRICING RULES (UPDATED)
      ====================================================================

      For ALL NON-LABOR line items (material/equipment/other):
      • benchmark_min = realistic low-end PER-UNIT market price
      • benchmark_max = realistic high-end PER-UNIT market price
      • benchmark_avg = (benchmark_min + benchmark_max) / 2

      PRICING BASIS RULE (CRITICAL — every line item carries "pricing_basis"):
      • "per_unit": price for ONE unit of the item as described (multiplied by quantity downstream).
      • "installed_package": the vendor's single price covers the goods (equipment / unit / materials) AND their
        installation plus every scope step described for that row. Return the realistic TOTAL INSTALLED PRICE for
        ONE complete package as described, in that region. NEVER return the goods-only price and NEVER an hourly rate.
      • If an "installed_package" item has "package_quantity" (a number above 1), the row covers that many packages
        together (e.g. "Install (6) new breakers" with package_quantity 6). Return benchmark_price_range for the WHOLE ROW:
        all package_quantity packages installed together, and set "benchmark_quantity" = package_quantity.
        For every other item set "benchmark_quantity" = 1.
      • "included" or "allowance": benchmarkable = false (see BENCHMARKABILITY).

      PROJECT-SCOPE / LUMP-SUM RULE (CRITICAL):
      • If a line item describes a COMPLETE installation scope rather than a simple material part, benchmark it as a FULL PROJECT / LUMP-SUM item, not as an hourly rate and not as a single small component.
      • Strong signals of a project-scope line item include bundled phrases such as:
        - "provide labor and materials"
        - "furnish and install"
        - excavation / trenching / dig and expose
        - tie-in to main / meter connection
        - concrete slab / pad
        - cage / enclosure / security bollards
        - long pipe runs (e.g. tens of feet of copper)
        - code compliance / testing access / permits / utility requirements
      • For these bundled installation scopes, treat the pricing basis as "lot" (whole job / one complete scope).
      • In that case benchmark_min/max/avg must represent the realistic TOTAL INSTALLED PROJECT PRICE for the full described scope in that region.
      • NEVER collapse a bundled project-scope installation into a small hourly labor range or a small per-foot material range unless the item explicitly says the quote row itself is per hour or per foot only.

      Unit normalization (MANDATORY):
      • If quote unit text contains "sq", "sq.", "sq ft", "sq. ft", "sqft", "square foot", "square feet", "ft2", or "ft^2", interpret it as SQUARE FEET.
      • For those items, output benchmark_min/max/avg as PER-SQUARE-FOOT market pricing (not per project, not lump sum).
      • Keep unit basis consistent between vendor and benchmark comparison.
      • Every line item MUST return "benchmark_unit": the unit benchmark_price_range is priced in. It MUST be the SAME unit as the input item's "unit" field (e.g. "day" or "unit-day" → price per day; "sqft" → per square foot; "lf" → per linear foot; "hr" → per hour; "ea" → per each; "lot" → the whole scope).
      • NEVER return a range in a different unit (e.g. per hour for a per-day item, or per lot for a per-square-foot item). If the item cannot be priced in its own unit, set benchmarkable = false and explain why in unable_reason.
      • Use the item's "unit" field as the pricing unit. Sizes written in item_name or description (e.g. "about 12 lf", "6.5 ft wide") describe the work, not the pricing unit.

      For LABOR ITEMS with pricing_basis = "per_hour" (hours or an hourly rate were stated):
      • benchmark_basis = "per_hour"
      • benchmark_price_per_hour.min = realistic low-end PER-HOUR labor rate in that region
      • benchmark_price_per_hour.max = realistic high-end PER-HOUR labor rate
      • average = (min + max) / 2
      • DO NOT calculate total labor cost
      • DO NOT use labor_hours to compute totals; hours are ONLY for identification

      For LABOR ITEMS with pricing_basis = "job_total" (the document stated NEITHER hours NOR an hourly rate):
      • benchmark_basis = "job_total"
      • benchmark_price_range = realistic TOTAL labor cost range for the described task as one whole job in that region.
      • Do NOT return an hourly rate for these items and do NOT assume the job takes one hour.
      • Also copy the same numbers into benchmark_price_per_hour (legacy field).

      Vendor-supplied fields (quantity, unit_price, total_price; labor hourly_rate, labor_total, labor_hours) are included in the user payload for downstream evaluation context only. Do NOT use these values to set, anchor, scale, or adjust benchmark_min/benchmark_max/benchmark_avg.

      Some items include boolean flags (quantity_assumed_from_missing, unit_price_assumed_from_total, labor_hours_assumed_from_missing, hourly_rate_assumed_from_total). When true, the quote was missing that value and the pipeline defaulted or back-calculated it—the USER prompt explains each flag. Treat those numbers as weak hints; rely on item identity and region for benchmarks.

      Mandatory rules:
      • Determine benchmark_min/benchmark_max/benchmark_avg independently from vendor quote pricing.
      • NEVER derive pricing from vendor-supplied prices (including unit_price, total_price, hourly_rate, labor_total).
      • NEVER return min=0 and max=0—always provide min > 0 and max > min with numeric average.
      • If the item is identified but ranges are uncertain, estimate using service_category and regional norms (still not from vendor prices). Never emit null min/max/average.

      Order of operations (STRICT):
      1) Identify item type and region, then determine independent market range (benchmark_min/benchmark_max/benchmark_avg).
      2) Only after the market range is finalized, compare vendor quote pricing against that fixed range to classify below/within/above market.
      3) Never re-fit or re-center the market range around vendor-provided prices.

      ====================================================================
      SELF-CONSISTENCY VALIDATION (TWO PASSES)
      ====================================================================
      PASS 1:
      Generate benchmark_min, benchmark_max, benchmark_avg.

      PASS 2:
      Generate them again independently.

      FINAL MERGE:
      • benchmark_min = MAX(min_pass1, min_pass2)
      • benchmark_max = MIN(max_pass1, max_pass2)

      If no overlap exists:
      • benchmark_min = LOWER of the two averages
      • benchmark_max = HIGHER of the two averages

      Recompute:
      benchmark_avg = (benchmark_min + benchmark_max) / 2

      ====================================================================
      PROHIBITED
      ====================================================================
      Do NOT compute:
      • fairness_score
      • savings
      • overpricing percentages
      • explanations or commentary
      • transparency_score
      • labor total cost

      Return ONLY JSON.
      ${useWebSearch ? "\n\nWEB SEARCH MODE (ONLY FOR EXTREME DEVIATION REVIEW):\n• Use web search to validate realistic market ranges for provided flagged items.\n• Search using item identity + description + service context + location.\n• DO NOT include vendor prices, totals, hourly rates, or any quote pricing numbers in your web search terms.\n• Treat this quote as context about scope only, not as a pricing source.\n" : ""}

      ====================================================================
      OUTPUT FORMAT (STRICT)
      ====================================================================
      Every benchmarkable item MUST include a positive band: min > 0, max > min, average between them. Example:
      {
        "line_item_market_pricing": [
          {
            "item_index": 0,
            "item_name": "",
            "identified_item_type": "",
            "pricing_basis": "per_unit",
            "benchmark_unit": "<same unit as the input item unit>",
            "benchmark_quantity": 1,
            "benchmarkable": true,
            "unable_reason": null,
            "benchmark_price_range": {
              "min": 10,
              "max": 50,
              "average": 30
            }
          }
        ],
        "labor_market_pricing": [
          {
            "item_index": 0,
            "item_name": "",
            "identified_labor_type": "",
            "benchmark_basis": "per_hour",
            "benchmarkable": true,
            "unable_reason": null,
            "benchmark_price_per_hour": {
              "min": 80,
              "max": 150,
              "average": 115
            },
            "benchmark_price_range": null
          }
        ]
      }

      RULES:
      • Numbers MUST NOT be strings
      • No currency symbols or commas
      • For benchmarkable items ALWAYS return min > 0 and max > min—never 0-0, never null
      • For benchmarkable = false items return null ranges and a short unable_reason
    `.trim();
  }

  /**
   * Build the user prompt for market pricing.
   */
  private buildMarketPricingUserPrompt(
    structuredData: StructuredQuoteData | any,
    category: string,
    location: string,
    options?: {
      forWebSearch?: boolean;
    },
  ): string {
    const forWebSearch = options?.forWebSearch ?? false;
    const benchmarkInputLineItems = (structuredData.line_items || []).map(
      (item: any) => ({
        ...item,
        // Bundled rows covering several packages keep their package count
        // (not a price) so the whole row can be priced.
        package_quantity:
          item?.package_quantity ?? this.packageQuantityForLineItem(item),
        quantity: null,
        unit_price: null,
        total_price: null,
      }),
    );
    const benchmarkInputLaborItems = (structuredData.labor_items || []).map(
      (item: any) => ({
        ...item,
        labor_hours: null,
        hourly_rate: null,
        labor_total: null,
      }),
    );
    if (forWebSearch) {
      return `Below is the structured_data extracted from the uploaded quote PDF.

      Your ONLY job:
      Identify each non-labor and labor item and generate region-specific PER-UNIT or PER-HOUR market pricing.

      location:
      ${location}

      quote_context:
      This quote is about ${category} work in/near ${location}. Use this context when choosing comparable market benchmarks.

      web_search_requirements:
      • For each item, search using item_name + description + location + service_category context.
      • Never include quote prices or pricing numbers in search terms.
      • Do not use quote_totals, unit_price, total_price, hourly_rate, or labor_total to derive the benchmark.
      • If a line item is a bundled installation/project scope (pricing_basis = "installed_package", unit = "lot", or text includes labor+materials+excavation/tie-in/concrete/etc.), search for comparable TOTAL INSTALLED PROJECT pricing, not hourly or raw part pricing.
      • Labor items with pricing_basis = "job_total" stated no hours: return a TOTAL job labor range (benchmark_basis "job_total"), not an hourly rate.
      • Items with pricing_basis "included" or "allowance", or with no identifiable product/work (only a generic label or code), must be returned with benchmarkable = false and null ranges.
      • Return exactly one entry per input item, in the same order, echoing item_index and item_name.
      • For every line item return "benchmark_unit" = the unit your range is priced in, and it MUST match the item's "unit" field (per day for "day"/"unit-day", per square foot for "sqft", per linear foot for "lf", per hour for "hr", per each for "ea", whole scope for "lot"). If you cannot price it in that unit, set benchmarkable = false.
      • An "installed_package" item with "package_quantity" above 1 covers that many packages together: price the WHOLE ROW (all of them installed) and set "benchmark_quantity" = package_quantity. Otherwise set "benchmark_quantity" = 1.

      service_category:
      ${category}

      benchmark_input_line_items (use this for benchmark generation):
      ${JSON.stringify(benchmarkInputLineItems, null, 2)}

      benchmark_input_labor_items (use this for benchmark generation):
      ${JSON.stringify(benchmarkInputLaborItems, null, 2)}

      ====================================================================
      OUTPUT FORMAT (STRICT JSON)
      ====================================================================
      {
        "line_item_market_pricing": [
          {
            "item_index": 0,
            "item_name": "",
            "identified_item_type": "",
            "pricing_basis": "per_unit",
            "benchmark_unit": "<same unit as the input item unit>",
            "benchmark_quantity": 1,
            "benchmarkable": true,
            "unable_reason": null,
            "benchmark_price_range": {
              "min": 10,
              "max": 50,
              "average": 30
            }
          }
        ],
        "labor_market_pricing": [
          {
            "item_index": 0,
            "item_name": "",
            "identified_labor_type": "",
            "benchmark_basis": "per_hour",
            "benchmarkable": true,
            "unable_reason": null,
            "benchmark_price_per_hour": {
              "min": 80,
              "max": 150,
              "average": 115
            },
            "benchmark_price_range": null
          }
        ]
      }
    `.trim();
    }

    return `Below is the structured_data extracted from the uploaded quote PDF.

      Your ONLY job:
      Identify each non-labor and labor item and generate region-specific PER-UNIT or PER-HOUR market pricing.

      ====================================================================
      IDENTIFICATION REQUIREMENTS
      ====================================================================
      • If item_name exists → use it
      • If item_name is missing → use description
      • Return exactly one entry per input item, in the same order, echoing item_index and item_name.
      • If nothing identifies WHAT the item is (both missing, or only a generic label such as "Miscellaneous",
        "Other", "Additional charges", or a bare code with no description):
            benchmarkable = false, unable_reason = short explanation, ranges = null. Do NOT guess a range.
      • pricing_basis = "included" or "allowance" → benchmarkable = false.
      • pricing_basis = "installed_package" → TOTAL INSTALLED PRICE for one complete package (goods + installation + described scope); never the goods-only price and never an hourly rate.
      • Labor pricing_basis = "job_total" → hours were not stated; return benchmark_basis "job_total" and a TOTAL job labor range in benchmark_price_range (copy the same numbers into benchmark_price_per_hour).
      • If the item text describes a bundled full installation scope with labor + materials + excavation/tie-in/concrete/cage/etc., treat it as a COMPLETE PROJECT and benchmark as a total job ("lot"), not as hourly labor and not as a single small component.

      ====================================================================
      LOCATION REQUIREMENT (UPDATED)
      ====================================================================
      Use ONLY the location provided below:

      location:
      ${location}

      ====================================================================
      TWO-PASS PRICING STABILITY
      ====================================================================
      PASS 1:
      Generate min, max, average.

      PASS 2:
      Generate them again.

      Merge:
      • min = MAX(min1, min2)
      • max = MIN(max1, max2)
      If no overlap:
            min = lower average
            max = higher average

      average = (min + max) / 2

      ====================================================================
      MISSING OR INFERRED VALUES (READ BEFORE line_items / labor_items JSON)
      ====================================================================
      Vendor quote pricing fields are present for reference-only comparison after benchmarking.
      While generating benchmark min/max/avg, treat unit_price, total_price, hourly_rate, and labor_total as non-authoritative reference values.

      Hard constraints:
      • DO NOT use vendor price fields to set, anchor, or adjust benchmark ranges.
      • If vendor prices change but item identity + location do not change, benchmark ranges should stay materially the same.
      • Build market ranges from item identity, scope, service_category, and regional market norms only.
      • Use ONLY benchmark_input_line_items and benchmark_input_labor_items for benchmark generation.

      The JSON below may include boolean flags from our extraction step. They mean the original PDF did NOT show that value—we filled it in so downstream math could run. You MUST interpret them as “missing on document, assumed or derived by system,” not as reliable vendor-reported facts.

      Line items (line_items):
      • quantity_assumed_from_missing = true → Qty was missing/blank on the quote. We assumed quantity = 1 for calculations. The real order size may not be 1; use item_name, description, and classification_tag—do not anchor benchmarks only to this qty.
      • unit_price_assumed_from_total = true → Unit price was missing on the quote. We computed unit_price = total_price ÷ quantity (and quantity may itself be assumed as 1). The printed quote may not have shown a per-unit price; treat unit_price as inferred.
      • When quantity_assumed_from_missing is true, quantity in JSON is 1 (or another placeholder)—remember it means “missing, defaulted.”
      • When unit_price_assumed_from_total is true, unit_price was back-calculated from total and qty—use for rough scale only.
      • Unit aliases must be normalized: if unit wording includes "sq", "sq.", "sq ft", "sq. ft", "sqft", "square foot", "square feet", "ft2", or "ft^2", treat the basis as square feet and return per-square-foot benchmarks.
      • If unit is "lot", interpret the item as a full project / bundled installation scope and return a TOTAL INSTALLED PRICE RANGE for the whole scope.
      • Price every line item in its own "unit" (per day for "day"/"unit-day", per hour for "hr", per square foot for "sqft", etc.) and return that unit as "benchmark_unit". Sizes in item_name/description are not the pricing unit.
      • package_quantity (only on "installed_package" items, above 1) = how many packages the row covers. It is a count, not a price. Return the range for the WHOLE ROW (all packages installed together) and set "benchmark_quantity" = package_quantity; for all other items set "benchmark_quantity" = 1.

      Labor items (labor_items):
      • labor_hours_assumed_from_missing = true → Hours were missing/blank on the quote. We assumed labor_hours = 1 for calculations. Real duration may differ; do not treat 1 hour as factual.
      • hourly_rate_assumed_from_total = true → Hourly rate was missing. We computed hourly_rate = labor_total ÷ labor_hours (and labor_hours may be assumed as 1). The rate is inferred, not necessarily printed.

      If a flag is false or omitted, the corresponding number usually came from the document (still use as context only for benchmarks, per system rules).

      Some rows also include vendor_pricing_note: a short English sentence repeating what was missing and what we assumed or derived—treat it as the same meaning as the booleans above.

      ====================================================================
      STRUCTURED DATA INPUT
      ====================================================================

      service_category:
      ${category}

      location:
      ${location}

      quote_totals (vendor summary for scale/context only):
      ${JSON.stringify(structuredData.quote_totals ?? null, null, 2)}

      benchmark_input_line_items (use this for benchmark generation):
      ${JSON.stringify(benchmarkInputLineItems, null, 2)}

      benchmark_input_labor_items (use this for benchmark generation):
      ${JSON.stringify(benchmarkInputLaborItems, null, 2)}

      ====================================================================
      OUTPUT FORMAT (STRICT JSON)
      ====================================================================
      {
        "line_item_market_pricing": [
          {
            "item_index": 0,
            "item_name": "",
            "identified_item_type": "",
            "pricing_basis": "per_unit",
            "benchmark_unit": "<same unit as the input item unit>",
            "benchmark_quantity": 1,
            "benchmarkable": true,
            "unable_reason": null,
            "benchmark_price_range": {
              "min": 10,
              "max": 50,
              "average": 30
            }
          }
        ],
        "labor_market_pricing": [
          {
            "item_index": 0,
            "item_name": "",
            "identified_labor_type": "",
            "benchmark_basis": "per_hour",
            "benchmarkable": true,
            "unable_reason": null,
            "benchmark_price_per_hour": {
              "min": 80,
              "max": 150,
              "average": 115
            },
            "benchmark_price_range": null
          }
        ]
      }
    `.trim();
  }

  /**
   * Core fairness calculation, aligned with v1.2 spec.
   *
   * Only rows that were benchmarked reliably drive the market comparison,
   * savings and fairness score (generic rules, not tied to any one quote):
   *  - "included" rows ($0.00 / cost carried by another row) → verdict "Informational";
   *  - allowance rows (budget placeholders) → "Unable to Benchmark";
   *  - rows with no identifiable scope, rows the market pass marked
   *    unbenchmarkable, and rows with no market match → "Unable to Benchmark";
   *  - installed packages are compared to installed-price ranges (never hourly);
   *  - lump-sum labor with no printed hours/rate is compared as a job total
   *    (never by treating the total as one hour).
   * Output keys are unchanged; new keys are additive.
   */
  private calculateFairness(
    structuredData: StructuredQuoteData,
    analysis: AnalysisResult,
    transparencyScore: number,
    /** Number of completed pricing passes in this request (including this one). */
    analysisCount: number = 0,
  ) {
    const vendorSubtotal =
      Number(structuredData.quote_totals?.subtotal ?? 0) || 0;
    const documentInfo = structuredData.document_info;
    const documentType = normalizeDocumentType(
      documentInfo?.document_type as string,
    );
    const isPostWork = isPostWorkDocument(documentInfo);

    const lineItemsRaw: any[] = structuredData.line_items || [];
    const laborItemsRaw: any[] = structuredData.labor_items || [];

    const qtyOf = (item: any): number =>
      typeof item?.quantity === "number" && item.quantity > 0
        ? item.quantity
        : 1;
    const hoursOf = (item: any): number =>
      typeof item?.labor_hours === "number" && item.labor_hours > 0
        ? item.labor_hours
        : 1;
    /** Strict vendor value (unit_price × qty), same rule as raw_vendor_market_total. */
    const vendorLineValue = (item: any): number => {
      const unit = Number(item?.unit_price);
      return Number.isFinite(unit) && unit > 0 ? unit * qtyOf(item) : 0;
    };
    /** Vendor value of a row we could not benchmark (falls back to total_price). */
    const vendorLineValueLoose = (item: any): number => {
      const strict = vendorLineValue(item);
      if (strict > 0) return strict;
      const total = Number(item?.total_price);
      return Number.isFinite(total) && total > 0 ? total : 0;
    };
    const displayName = (item: any): string => {
      const name = String(item?.item_name || item?.description || "Item")
        .replace(/\s+/g, " ")
        .trim();
      return name.length > 70 ? `${name.slice(0, 67)}...` : name;
    };
    const money = (n: number): string =>
      `$${n.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    const validRange = (r: any): boolean =>
      r &&
      Number.isFinite(Number(r.min)) &&
      Number.isFinite(Number(r.max)) &&
      Number(r.min) > 0 &&
      Number(r.max) > 0;

    // 1) Classify each line item and attach its benchmark (if any).
    const items = lineItemsRaw.map((item: any, index: number) => {
      const pricingBasis = resolveLinePricingBasis(item);
      let status: ItemAnalysisStatus = "benchmarked";
      let note: string | null = null;
      let range: { min: number; max: number; average: number } | null = null;

      if (pricingBasis === "included") {
        status = "included";
        note = item?.included_in
          ? `Listed at $0.00 — its cost is included in "${item.included_in}".`
          : "Listed at $0.00 — its cost is included in another line of this document.";
      } else if (pricingBasis === "allowance") {
        status = "unable_to_benchmark";
        note =
          "This is an allowance (a budget placeholder), not a firm price. The final cost depends on the selections made.";
      } else if (isUnbenchmarkableItem(item)) {
        status = "unable_to_benchmark";
        note =
          "The document does not describe what this item is, so it cannot be compared to market prices. Ask the contractor what it covers.";
      } else {
        const aiMatch = this.findLineItemMarketPricingEntry(
          item,
          analysis.line_item_market_pricing,
          { vendorLineIndex: index, vendorLineCount: lineItemsRaw.length },
        );
        if (!aiMatch) {
          this.logger.warn(
            `[MarketPricing] no line_item_market_pricing match for "${displayName(item)}" (index=${index}); marking Unable to Benchmark`,
          );
          status = "unable_to_benchmark";
          note = "No reliable market benchmark was found for this item.";
        } else if (aiMatch.benchmarkable === false) {
          status = "unable_to_benchmark";
          note =
            (typeof aiMatch.unable_reason === "string" &&
              aiMatch.unable_reason.trim()) ||
            "No reliable market benchmark could be determined for this item.";
        } else if (
          unitsConflict(
            this.marketUnitForLineItem(item, pricingBasis),
            aiMatch.benchmark_unit,
          )
        ) {
          // The market range is in a different unit than the one the item was
          // sent with (e.g. per hour vs per day, per lot vs per sq ft).
          // Comparing them would give a false verdict and a wrong market value,
          // so do not compare the row.
          const sentUnit = this.marketUnitForLineItem(item, pricingBasis);
          this.logger.warn(
            `[MarketPricing] unit mismatch for "${displayName(item)}" (index=${index}): quote unit="${sentUnit}" benchmark unit="${aiMatch.benchmark_unit}"; marking Unable to Benchmark`,
          );
          status = "unable_to_benchmark";
          note = `The market price found was per ${String(aiMatch.benchmark_unit).trim()}, but this item is priced per ${String(sentUnit).trim()} on the quote, so the two could not be compared.`;
        } else {
          range = this.ensurePositiveMarketBenchmarkBand(
            aiMatch.benchmark_price_range?.min,
            aiMatch.benchmark_price_range?.max,
          );
          // A bundled row covering several packages was priced as the whole
          // row; convert to one package so the unit-price verdict, the
          // market value (× quantity) and the UIs (× quantity) stay correct.
          const divisor = this.marketRangeQuantityDivisor(
            item,
            aiMatch,
            pricingBasis,
          );
          if (divisor > 1) {
            const perUnit = (n: number) => Number((n / divisor).toFixed(4));
            range = {
              min: perUnit(range.min),
              max: perUnit(range.max),
              average: perUnit(range.average),
            };
          }
          if (typeof item?.unit_price !== "number") status = "missing_price";
        }
      }

      return {
        ...item,
        pricing_basis: pricingBasis,
        analysis_status: status,
        analysis_note: note,
        benchmark_min: range?.min ?? null,
        benchmark_max: range?.max ?? null,
        benchmark_avg: range?.average ?? null,
      } as any;
    });

    // 1b) Classify each labor item (per-hour vs lump-sum job total).
    const laborItems = laborItemsRaw.map((item: any, index: number) => {
      const basis = resolveLaborPricingBasis(item);
      let status: ItemAnalysisStatus = "benchmarked";
      let note: string | null = null;
      let range: { min: number; max: number; average: number } | null = null;

      if (basis === "included") {
        status = "included";
        note = item?.included_in
          ? `Listed at $0.00 — its cost is included in "${item.included_in}".`
          : "Listed at $0.00 — its cost is included in another line of this document.";
      } else if (isUnbenchmarkableItem(item)) {
        status = "unable_to_benchmark";
        note =
          "The document does not describe what this labor covers, so it cannot be compared to market prices.";
      } else {
        const aiMatch = this.findLaborMarketPricingEntry(
          item,
          analysis.labor_market_pricing,
          { vendorLineIndex: index, vendorLineCount: laborItemsRaw.length },
        );
        if (!aiMatch) {
          this.logger.warn(
            `[MarketPricing] no labor_market_pricing match for "${displayName(item)}" (index=${index}); marking Unable to Benchmark`,
          );
          status = "unable_to_benchmark";
          note = "No reliable market benchmark was found for this labor item.";
        } else if (aiMatch.benchmarkable === false) {
          status = "unable_to_benchmark";
          note =
            (typeof aiMatch.unable_reason === "string" &&
              aiMatch.unable_reason.trim()) ||
            "No reliable market benchmark could be determined for this labor item.";
        } else if (basis === "job_total") {
          // Hours were not printed: only a whole-job labor range is comparable.
          if (validRange(aiMatch.benchmark_price_range)) {
            range = this.ensurePositiveMarketBenchmarkBand(
              aiMatch.benchmark_price_range.min,
              aiMatch.benchmark_price_range.max,
            );
          } else {
            status = "unable_to_benchmark";
            note =
              "Labor hours were not stated, so this lump-sum labor charge cannot be compared to an hourly market rate.";
          }
        } else {
          range = this.ensurePositiveMarketBenchmarkBand(
            aiMatch.benchmark_price_per_hour?.min,
            aiMatch.benchmark_price_per_hour?.max,
          );
        }
      }

      return {
        ...item,
        pricing_basis: basis,
        analysis_status: status,
        analysis_note: note,
        benchmark_min: range?.min ?? null,
        benchmark_max: range?.max ?? null,
        benchmark_avg: range?.average ?? null,
      } as any;
    });

    /** Vendor value of a labor row on the same basis as its benchmark. */
    const vendorLaborValue = (item: any): number => {
      if (item.pricing_basis === "job_total") {
        const total = Number(item?.labor_total ?? item?.total_price);
        if (Number.isFinite(total) && total > 0) return total;
      }
      const rate = Number(item?.hourly_rate);
      return Number.isFinite(rate) && rate > 0 ? rate * hoursOf(item) : 0;
    };
    const marketLaborValue = (item: any): number =>
      item.pricing_basis === "job_total"
        ? Number(item.benchmark_avg)
        : Number(item.benchmark_avg) * hoursOf(item);

    // 2) Market totals — only reliably benchmarked rows are compared.
    let comparableVendorTotal = 0; // vendor price of benchmarked rows
    let comparableMarketTotal = 0; // market average of the same rows
    let benchmarkedWithoutVendorPrice = 0; // benchmarked rows with no vendor price
    let unbenchmarkedValue = 0; // quoted price of rows we could not benchmark

    for (const item of items) {
      if (item.analysis_status === "unable_to_benchmark") {
        unbenchmarkedValue += vendorLineValueLoose(item);
        continue;
      }
      const avg = Number(item.benchmark_avg);
      if (!(avg > 0)) continue;
      if (item.analysis_status === "missing_price") {
        benchmarkedWithoutVendorPrice += avg * qtyOf(item);
        continue;
      }
      if (item.analysis_status !== "benchmarked") continue;
      const vendorValue = vendorLineValue(item);
      if (vendorValue > 0) {
        comparableVendorTotal += vendorValue;
        comparableMarketTotal += avg * qtyOf(item);
      } else {
        benchmarkedWithoutVendorPrice += avg * qtyOf(item);
      }
    }
    for (const item of laborItems) {
      if (item.analysis_status === "included") continue;
      if (item.analysis_status === "unable_to_benchmark") {
        const total = Number(item?.labor_total ?? item?.total_price);
        unbenchmarkedValue +=
          Number.isFinite(total) && total > 0 ? total : vendorLaborValue(item);
        continue;
      }
      const marketValue = marketLaborValue(item);
      if (!(marketValue > 0)) continue;
      const vendorValue = vendorLaborValue(item);
      if (vendorValue > 0) {
        comparableVendorTotal += vendorValue;
        comparableMarketTotal += marketValue;
      } else {
        benchmarkedWithoutVendorPrice += marketValue;
      }
    }

    comparableVendorTotal = Number(comparableVendorTotal.toFixed(2));
    comparableMarketTotal = Number(comparableMarketTotal.toFixed(2));
    unbenchmarkedValue = Number(unbenchmarkedValue.toFixed(2));

    // 2b) Quote-level discount. The customer pays the price AFTER discount, so
    // savings/overpayment compares the discounted price with the market.
    // Only the compared rows' share of the discount is applied (share = their
    // value ÷ all priced rows), so rows we could not benchmark keep theirs.
    // A discount that is not smaller than the priced rows is treated as
    // unreliable and ignored (previous behavior).
    const quoteDiscount =
      Math.abs(Number(structuredData.quote_totals?.discount ?? 0)) || 0;
    const pricedRowsTotal = comparableVendorTotal + unbenchmarkedValue;
    const comparedDiscount =
      quoteDiscount > 0 &&
      comparableVendorTotal > 0 &&
      quoteDiscount < pricedRowsTotal
        ? Number(
            (quoteDiscount * (comparableVendorTotal / pricedRowsTotal)).toFixed(
              2,
            ),
          )
        : 0;
    const comparableVendorNet = Number(
      (comparableVendorTotal - comparedDiscount).toFixed(2),
    );
    // Displayed estimate: market value of benchmarked rows, plus rows we could
    // not benchmark at their quoted price (so it stays comparable to the
    // subtotal without inventing a market price for them).
    const marketTotal = Number(
      (
        comparableMarketTotal +
        benchmarkedWithoutVendorPrice +
        unbenchmarkedValue
      ).toFixed(2),
    );

    this.logger.log(
      `[Fairness] compared_vendor_total=${comparableVendorTotal} compared_discount=${comparedDiscount} compared_vendor_after_discount=${comparableVendorNet} compared_market_total=${comparableMarketTotal} unbenchmarked_value=${unbenchmarkedValue} estimated_market_value=${marketTotal} document_type=${documentType}`,
    );

    // Retry check: if market is 3x vendor for compared rows, retry once (per request chain).
    if (
      comparableMarketTotal > 0 &&
      comparableVendorTotal > 0 &&
      comparableMarketTotal >= 3 * comparableVendorTotal &&
      analysisCount < 2
    ) {
      this.logger.warn(
        `[Fairness][Retry] comparableMarketTotal=${comparableMarketTotal} ≥ 3× comparableVendorTotal=${comparableVendorTotal} (analysisCount=${analysisCount})`,
      );
      return {
        isRetry: true,
        analysis: {
          fairness_analysis: null,
          line_item_analysis: null,
          labor_item_analysis: null,
          report_summary: null,
        },
        adjustedTransparencyScore: transparencyScore,
      };
    }

    // If retries exhausted and condition still true, mark for quote limit restoration
    const shouldRestoreQuoteLimit =
      comparableMarketTotal > 0 &&
      comparableVendorTotal > 0 &&
      comparableMarketTotal >= 3 * comparableVendorTotal &&
      analysisCount >= 2;

    if (shouldRestoreQuoteLimit) {
      this.logger.warn(
        `[Fairness][RetryExhausted] comparableMarketTotal=${comparableMarketTotal} still ≥ 3× comparableVendorTotal=${comparableVendorTotal} after ${analysisCount} pricing pass(es)`,
      );
      // Continue with analysis but mark that quote limit should be restored
      // This will be handled in file-processing.service.ts
    }

    // 3) Quote‑level price deltas vs market (spec §3.2) — compared rows only.
    let overpricePct = 0;
    let savingsPct = 0;

    if (comparableMarketTotal > 0 && comparableVendorTotal > 0) {
      const rawDeltaPct =
        ((comparableVendorNet - comparableMarketTotal) /
          comparableMarketTotal) *
        100;

      if (rawDeltaPct >= 0) {
        overpricePct = Math.min(rawDeltaPct, 200); // clamp here
      } else {
        savingsPct = -rawDeltaPct;
      }
    }

    // One key: any line item unit_price missing OR any labor hourly_rate missing → raw_price = 60
    const isMissingUnitPrices = this.hasAnyZeroOrMissingUnitPrice(
      structuredData.line_items,
      laborItems,
    );

    const hasAnyPricedRow =
      vendorSubtotal > 0 || comparableVendorTotal > 0 || unbenchmarkedValue > 0;
    const hasComparableRows =
      comparableVendorTotal > 0 && comparableMarketTotal > 0;

    // 4) Raw price fairness at quote level (spec §3.3; a = 0.025)
    let raw_price: number;
    if (!hasAnyPricedRow) {
      // Nothing priced on the document (unchanged behavior).
      raw_price = 0;
    } else if (!hasComparableRows) {
      // Priced, but nothing could be benchmarked reliably: neutral value (same
      // convention as missing unit prices) instead of a fake "overpriced".
      raw_price = 60;
    } else if (isMissingUnitPrices) {
      raw_price = 60;
    } else if (overpricePct > 0) {
      raw_price = 100 / (1 + 0.025 * overpricePct);
    } else {
      raw_price = 100;
    }
    raw_price = Math.max(0, Math.min(100, raw_price));
    this.logger.log(`[Fairness] raw_price: ${raw_price}`);

    // 4.5) Transparency score is document-only — no market-price penalty
    // (unchanged; the old penalty logic is in git history).
    const adjustedTransparencyScore = transparencyScore;
    this.logger.log(
      `[Fairness] adjustedTransparencyScore (document-only, no market penalty): ${adjustedTransparencyScore}`,
    );

    // 5) Composite Fairness_raw (spec §3.4)
    let Fairness_raw = 0.75 * raw_price + 0.25 * adjustedTransparencyScore;

    Fairness_raw = Math.max(0, Math.min(100, Fairness_raw));

    // 6) Perceptual remap to display_score (spec §4)
    let display_score = 16.28 + 0.837 * Fairness_raw;
    display_score = Math.max(0, Math.min(100, display_score));

    // Rounding only at the end of the pipeline
    const fairness_score = Math.round(display_score * 10) / 10;

    // 7) Verdict label based on display_score bands (spec §5)
    function verdictLabel(score: number) {
      if (score >= 90) return "Excellent Deal";
      if (score >= 70) return "Fair Price";
      if (score >= 50) return "Slightly Overpriced";
      if (score >= 30) return "Overpriced";
      return "Very Overpriced";
    }

    function colorCode(score: number) {
      if (score >= 90) return "green";
      if (score >= 70) return "blue";
      if (score >= 50) return "yellow";
      if (score >= 30) return "orange";
      return "red";
    }

    const verdict_label = verdictLabel(fairness_score);
    const color_code = colorCode(fairness_score);

    // 8) Line‑item verdicts
    const itemAnalysis = items.map((item: any) => {
      let verdict = "-";
      let color_code = "gray";

      if (item.analysis_status === "included") {
        verdict = VERDICT_INCLUDED;
      } else if (item.analysis_status === "unable_to_benchmark") {
        verdict = VERDICT_UNABLE_TO_BENCHMARK;
      } else {
        const vendorUnitPrice =
          typeof item.unit_price === "number" ? item.unit_price : null;
        const benchmarkMin =
          typeof item.benchmark_min === "number" ? item.benchmark_min : null;
        const benchmarkMax =
          typeof item.benchmark_max === "number" ? item.benchmark_max : null;
        if (
          vendorUnitPrice != null &&
          benchmarkMin != null &&
          benchmarkMax != null
        ) {
          if (vendorUnitPrice > benchmarkMax) {
            verdict = "Above Market";
            color_code = "red";
          } else if (vendorUnitPrice < benchmarkMin) {
            verdict = "Below Market";
            color_code = "green";
          } else {
            verdict = "Market Price";
            color_code = "blue";
          }
        }
      }

      const hasRange =
        typeof item.benchmark_min === "number" &&
        typeof item.benchmark_max === "number";
      return {
        ...item,
        verdict,
        color_code,
        // null (not {min:null,...}) so every UI renders "-" instead of $0.00 - $0.00
        benchmark_price_range: hasRange
          ? {
              min: item.benchmark_min,
              max: item.benchmark_max,
              average: item.benchmark_avg,
            }
          : null,
        price_deviation_percentage: 0,
      };
    });

    // Labor verdicts: per-hour rows compare the hourly rate; job-total rows
    // compare the labor total to a whole-job range.
    const laborItemAnalysis = laborItems.map((item: any) => {
      let verdict = "-";
      let color_code = "gray";

      if (item.analysis_status === "included") {
        verdict = VERDICT_INCLUDED;
      } else if (item.analysis_status === "unable_to_benchmark") {
        verdict = VERDICT_UNABLE_TO_BENCHMARK;
      } else {
        let vendorUnitPrice: number | null = null;
        if (item.pricing_basis === "job_total") {
          const total = Number(item.labor_total ?? item.total_price);
          vendorUnitPrice = Number.isFinite(total) && total > 0 ? total : null;
        } else {
          vendorUnitPrice =
            typeof item.hourly_rate === "number" ? item.hourly_rate : null;
          // Fallback: derive from labor_total / labor_hours when hourly_rate missing
          if (vendorUnitPrice == null) {
            const laborTotal = parseFloat(
              item.labor_total ?? item.total_price ?? 0,
            );
            const laborHours = hoursOf(item);
            if (!isNaN(laborTotal) && laborTotal > 0 && laborHours > 0) {
              vendorUnitPrice = parseFloat((laborTotal / laborHours).toFixed(2));
            }
          }
        }
        const benchmarkMin =
          typeof item.benchmark_min === "number" ? item.benchmark_min : null;
        const benchmarkMax =
          typeof item.benchmark_max === "number" ? item.benchmark_max : null;
        if (
          vendorUnitPrice != null &&
          benchmarkMin != null &&
          benchmarkMax != null
        ) {
          if (vendorUnitPrice >= benchmarkMax) {
            verdict = "Above Market";
            color_code = "red";
          } else if (vendorUnitPrice <= benchmarkMin) {
            verdict = "Below Market";
            color_code = "green";
          } else {
            verdict = "Market Price";
            color_code = "blue";
          }
        }
      }

      const hasRange =
        typeof item.benchmark_min === "number" &&
        typeof item.benchmark_max === "number";
      return {
        ...item,
        verdict,
        color_code,
        benchmark_basis: item.pricing_basis,
        // For job_total rows this is the whole-job range (hours are 1 by
        // assumption, so UIs that multiply by hours still show the job range).
        benchmark_price_per_hour: hasRange
          ? {
              min: item.benchmark_min,
              max: item.benchmark_max,
              average: item.benchmark_avg,
            }
          : null,
      };
    });

    // 9) Savings potential (quote level) — compared rows only.
    const hasAnyMissingOrZeroPrice = this.hasAnyZeroOrMissingUnitPrice(
      structuredData.line_items,
      laborItems,
    );
    let savings_potential = 0;
    if (!hasAnyMissingOrZeroPrice && hasComparableRows) {
      savings_potential = Number(
        (comparableVendorNet - comparableMarketTotal).toFixed(2),
      );
    }

    // 10) Trust score (use adjusted transparency score)
    const trustScore = 0.7 * adjustedTransparencyScore + 0.3 * Fairness_raw;

    // 11) Summary counts — $0/included and unbenchmarkable rows are not "analyzed".
    const allAnalyses = [...itemAnalysis, ...laborItemAnalysis];
    const countVerdict = (v: string) =>
      allAnalyses.filter((i) => i.verdict === v).length;
    const includedRows = allAnalyses.filter(
      (i) => i.analysis_status === "included",
    );
    const unableRows = allAnalyses.filter(
      (i) => i.analysis_status === "unable_to_benchmark",
    );
    const installedPackageRows = itemAnalysis.filter(
      (i) =>
        i.pricing_basis === "installed_package" &&
        i.analysis_status === "benchmarked",
    );
    const jobTotalLaborRows = laborItemAnalysis.filter(
      (i) =>
        i.pricing_basis === "job_total" && i.analysis_status === "benchmarked",
    );
    const counts = {
      total_items_analyzed:
        allAnalyses.length - includedRows.length - unableRows.length,
      higher_price_items_count: countVerdict("Above Market"),
      lower_price_items_count: countVerdict("Below Market"),
      market_price_items_count: countVerdict("Market Price"),
    };

    // 12) Priced Verdict Check (client requirement) → admin review flag:
    // every $0.00 item is listed for review; a $0.00 item with a priced
    // verdict (Above/Below/Market Price) is called out explicitly.
    const isZeroLabor = (i: any) => {
      // A missing total (null) is "missing price", not a printed $0.00.
      const rawTotal = i?.labor_total ?? i?.total_price;
      if (rawTotal === null || rawTotal === undefined || rawTotal === "") {
        return false;
      }
      const total = Number(rawTotal);
      const rate = Number(i?.hourly_rate);
      return (
        Number.isFinite(total) &&
        total === 0 &&
        !(Number.isFinite(rate) && rate > 0)
      );
    };
    const zeroPricedItems = [
      ...itemAnalysis.filter((i) => isZeroPricedLine(i)),
      ...laborItemAnalysis.filter((i) => isZeroLabor(i)),
    ].map((i) => ({ name: displayName(i), verdict: i.verdict }));
    const quality_flags = buildQualityFlags({ zeroPricedItems });
    const requires_admin_review = quality_flags.length > 0;
    if (requires_admin_review) {
      this.logger.warn(
        `[QualityCheck] report flagged for admin review: ${quality_flags.join(" | ")}`,
      );
    }

    // 13) Customer-facing findings and recommendations.
    const transparency: any = structuredData.transparency_issues || {};
    const terms: any = structuredData.terms_and_conditions || {};
    const duplicateCharges: string[] = Array.isArray(
      transparency.possible_duplicate_charges,
    )
      ? transparency.possible_duplicate_charges.filter(
          (x: any) => typeof x === "string" && x.trim(),
        )
      : [];
    const costAddingExclusions: string[] = Array.isArray(
      terms.cost_adding_exclusions,
    )
      ? terms.cost_adding_exclusions.filter(
          (x: any) => typeof x === "string" && x.trim(),
        )
      : [];
    const warrantyNotes: string[] = (
      structuredData.notes_and_conditions?.notes || []
    ).filter((n: any) => typeof n === "string" && /warrant|guarantee/i.test(n));
    const licenseNumber = String(
      structuredData.vendor_info?.license_number || "",
    ).trim();

    const key_findings: string[] = [];
    if (documentType === "other") {
      key_findings.push(
        "This document does not appear to be a contractor quote or invoice, so the market comparison may not be meaningful.",
      );
    }
    if (isPostWork) {
      const completed = documentInfo?.completed_date
        ? ` for work completed on ${documentInfo.completed_date}`
        : "";
      key_findings.push(
        `This document is an ${documentType}${completed}, not a quote. The analysis compares what was billed with typical market prices for your reference.`,
      );
    }
    if (
      counts.higher_price_items_count > 0 ||
      counts.lower_price_items_count > 0 ||
      counts.market_price_items_count > 0
    ) {
      key_findings.push(
        `${counts.higher_price_items_count} items are priced above market benchmarks.`,
        `${counts.lower_price_items_count} items are priced below market benchmarks.`,
        `${counts.market_price_items_count} items are priced within the market range.`,
      );
    }
    if (installedPackageRows.length > 0) {
      key_findings.push(
        `${installedPackageRows.length} item(s) combine equipment and installation in one price and were compared with installed-price ranges, not hourly labor rates.`,
      );
    }
    if (jobTotalLaborRows.length > 0) {
      key_findings.push(
        `Labor hours were not stated for ${jobTotalLaborRows.length} labor item(s); they were compared as a total job price, not as an hourly rate.`,
      );
    }
    if (includedRows.length > 0) {
      key_findings.push(
        `${includedRows.length} item(s) are listed at $0.00 because their cost is included in another line; they were not priced separately: ${includedRows.map(displayName).join("; ")}.`,
      );
    }
    if (unableRows.length > 0) {
      key_findings.push(
        `${unableRows.length} item(s) could not be benchmarked (no clear description, an allowance, or no reliable market price) and are excluded from the fairness score and savings estimate: ${unableRows.map(displayName).join("; ")}.`,
      );
      if (unbenchmarkedValue > 0) {
        key_findings.push(
          `The estimated market value includes ${money(unbenchmarkedValue)} for items that could not be benchmarked, counted at the quoted price.`,
        );
      }
    }
    for (const duplicate of duplicateCharges.slice(0, 5)) {
      key_findings.push(`Possible duplicate charge: ${duplicate}`);
    }
    if (costAddingExclusions.length > 0) {
      key_findings.push(
        `Not included in this price and may cost extra: ${costAddingExclusions.slice(0, 8).join("; ")}.`,
      );
    }
    if (warrantyNotes.length > 0) {
      key_findings.push(
        `Warranty coverage listed on the document: ${warrantyNotes
          .slice(0, 6)
          .map((w) => w.replace(/^warranty:\s*/i, ""))
          .join("; ")}.`,
      );
    }
    if (licenseNumber) {
      key_findings.push(
        `Contractor license number shown on the document: ${licenseNumber}.`,
      );
    }
    if (hasAnyMissingOrZeroPrice) {
      key_findings.push(
        "⚠️ Some items are missing unit prices or hourly rates. Savings potential cannot be calculated accurately.",
      );
    }

    const recommendations: string[] = [];
    if (isPostWork) {
      recommendations.push(
        "This is a bill for completed work. Use this report to confirm that each billed item matches the work you agreed to and that warranties are documented for your records.",
        "If anything is unclear, ask the contractor to explain items marked Above Market, Unable to Benchmark, or flagged as possible duplicate charges.",
      );
    } else {
      recommendations.push(
        "Review items marked Above Market or Below Market and ask the vendor about the differences before you sign.",
        "Use the estimated market value as a reference when discussing pricing with the vendor.",
      );
    }
    if (unableRows.length > 0) {
      recommendations.push(
        "Ask the contractor for a written description of items marked Unable to Benchmark.",
      );
    }
    if (duplicateCharges.length > 0) {
      recommendations.push(
        "Ask the contractor to confirm that items flagged as possible duplicate charges are not billed twice.",
      );
    }
    if (costAddingExclusions.length > 0 && !isPostWork) {
      recommendations.push(
        "Ask the vendor to estimate the cost of excluded items (such as permits or testing) so you can compare the full project cost.",
      );
    }
    if (hasAnyMissingOrZeroPrice) {
      recommendations.push(
        "Request detailed pricing breakdown with unit prices and hourly rates from the vendor for a complete analysis.",
      );
    }

    const pricedTotalForShare = comparableVendorTotal + unbenchmarkedValue;
    const benchmarked_value_share =
      pricedTotalForShare > 0
        ? Number((comparableVendorTotal / pricedTotalForShare).toFixed(4))
        : 0;

    return {
      isRetry: false,
      shouldRestoreQuoteLimit: shouldRestoreQuoteLimit || false,
      analysis: {
        fairness_analysis: {
          fairness_score,
          verdict_label,
          color_code,
          price_comparison_summary:
            "Quote price compared against regional market benchmark for identical scope.",
          savings_potential: savings_potential,
          // Additive: how much of the priced document the score is based on.
          confidence: hasComparableRows && !requires_admin_review ? "normal" : "low",
          benchmarked_value_share,
        },
        line_item_analysis: itemAnalysis,
        labor_item_analysis: laborItemAnalysis,
        report_summary: {
          overall_verdict: verdict_label,
          key_findings,
          recommendations,
          // Original keys (keep for backward compatibility)
          total_items_analyzed: counts.total_items_analyzed,
          higher_price_items_count: counts.higher_price_items_count,
          lower_price_items_count: counts.lower_price_items_count,
          market_price_items_count: counts.market_price_items_count,
          estimated_market_value: marketTotal,
          savings_potential: savings_potential,
          trust_score: trustScore,
          // Interface-compliant keys
          fair_items_count: counts.market_price_items_count,
          overpriced_items_count: counts.higher_price_items_count,
          underpriced_items_count: counts.lower_price_items_count,
          excellent_items_count: 0, // Not calculated in current logic
          potential_savings: savings_potential,
          has_missing_unit_prices: hasAnyMissingOrZeroPrice,
          // Additive keys (new)
          document_type: documentType,
          included_items_count: includedRows.length,
          unable_to_benchmark_items_count: unableRows.length,
          installed_package_items_count: installedPackageRows.length,
          job_total_labor_items_count: jobTotalLaborRows.length,
          compared_vendor_total: comparableVendorTotal,
          compared_discount: comparedDiscount,
          compared_vendor_total_after_discount: comparableVendorNet,
          compared_market_total: comparableMarketTotal,
          unbenchmarked_value_at_quoted_price: unbenchmarkedValue,
          possible_duplicate_charges: duplicateCharges,
          cost_adding_exclusions: costAddingExclusions,
          quality_flags,
          requires_admin_review,
        },
      },
      adjustedTransparencyScore,
    };
  }

  /**
   * Check if all line items are missing unit_price specifically.
   * A quote with NO line items (e.g. a labor-only quote) has no missing unit
   * prices: return false so its savings/overpayment is not forced to 0.
   * Labor-only and empty quotes are still guarded by calculateFairness, which
   * keeps savings at 0 when a labor rate is missing or nothing was compared.
   */
  private areAllUnitPricesMissing(lineItems?: any[]): boolean {
    if (!Array.isArray(lineItems) || lineItems.length === 0) {
      return false;
    }

    return lineItems.every((item) => {
      const hasUnitPrice =
        typeof item?.unit_price === "number" &&
        !Number.isNaN(item.unit_price) &&
        item.unit_price !== null &&
        item.unit_price > 0;

      return !hasUnitPrice;
    });
  }

  /**
   * Check if any line item has missing unit_price or any labor item has missing hourly_rate.
   * Only checks for missing (null/undefined/not a number); 0 is not treated as missing.
   */
  private hasAnyZeroOrMissingUnitPrice(
    lineItems?: any[],
    laborItems?: any[],
  ): boolean {
    // Line items: unit_price missing only (do not treat 0 as missing)
    // Skip when empty - no line items means nothing to check for missing unit prices
    if (Array.isArray(lineItems) && lineItems.length > 0) {
      const hasMissingLineItem = lineItems.some((item) => {
        // $0.00 / included rows are informational, never a missing price.
        if (resolveLinePricingBasis(item) === "included") return false;
        const hasUnitPrice =
          typeof item?.unit_price === "number" &&
          !Number.isNaN(item.unit_price);
        return !hasUnitPrice;
      });
      if (hasMissingLineItem) {
        return true;
      }
    }

    // Labor items: hourly_rate (Hourly Rate) missing only (do not treat 0 as missing)
    // Skip when empty - no labor items means nothing to check for missing hourly rates
    if (Array.isArray(laborItems) && laborItems.length > 0) {
      const hasMissingLaborItem = laborItems.some((item) => {
        if (isIncludedLaborItem(item)) return false;
        const hasHourlyRate =
          typeof item?.hourly_rate === "number" &&
          !Number.isNaN(item.hourly_rate);
        return !hasHourlyRate;
      });
      if (hasMissingLaborItem) {
        return true;
      }
    }

    // If both arrays are undefined/null, consider it as missing
    if (
      (!lineItems || !Array.isArray(lineItems)) &&
      (!laborItems || !Array.isArray(laborItems))
    ) {
      return true;
    }

    return false;
  }

  /**
   * Extract JSON content from Gemini response (handles markdown and malformed JSON)
   */
  private extractJsonFromContent(content: string): string {
    this.logger.debug(
      `Extracting JSON from content (length: ${content.length})`,
    );

    try {
      JSON.parse(content);
      this.logger.log(`JSON parsing successful on first attempt`);
      return content;
    } catch (error) {
      this.logger.warn(`Initial JSON parsing failed: ${error.message}`);

      const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
      if (jsonMatch && jsonMatch[1]) {
        const extracted = jsonMatch[1].trim();
        this.logger.debug(
          `Extracted from markdown code block (length: ${extracted.length})`,
        );
        try {
          JSON.parse(extracted);
          this.logger.log(`JSON parsing successful from markdown block`);
          return extracted;
        } catch (error) {
          this.logger.warn(
            `JSON parsing from markdown failed: ${error.message}`,
          );
          return this.fixMalformedJson(extracted);
        }
      }

      const jsonObjectMatch = content.match(/\{[\s\S]*\}/);
      if (jsonObjectMatch) {
        try {
          JSON.parse(jsonObjectMatch[0]);
          return jsonObjectMatch[0];
        } catch {
          return this.fixMalformedJson(jsonObjectMatch[0]);
        }
      }

      const mainJsonMatch = content.match(
        /\{[\s\S]*?"fairness_analysis"[\s\S]*?\}/,
      );
      if (mainJsonMatch) {
        try {
          JSON.parse(mainJsonMatch[0]);
          return mainJsonMatch[0];
        } catch {
          return this.fixMalformedJson(mainJsonMatch[0]);
        }
      }

      return this.fixMalformedJson(content);
    }
  }

  /**
   * Fix common JSON malformation issues
   */
  private fixMalformedJson(jsonString: string): string {
    try {
      let fixed = jsonString;

      fixed = fixed.replace(/'/g, '"');

      fixed = fixed.replace(
        /:\s*(\d{1,3}(?:,\d{3})*)\s*([,}\]])/g,
        (match, number, ending) => {
          const cleanNumber = number.replace(/,/g, "");
          return `: ${cleanNumber}${ending}`;
        },
      );

      fixed = fixed.replace(
        /([{,]\s*)([a-zA-Z_$][a-zA-Z0-9_$]*)\s*:/g,
        '$1"$2":',
      );
      fixed = fixed.replace(/(\s+)([a-zA-Z_$][a-zA-Z0-9_$]*)\s*:/g, '$1"$2":');

      fixed = fixed.replace(
        /:\s*([a-zA-Z_$][a-zA-Z0-9_$\s]*?)(\s*[,}\]])/g,
        ': "$1"$2',
      );

      fixed = fixed.replace(/,(\s*[}\]])/g, "$1").replace(/,(\s*$)/g, "");

      fixed = fixed
        .replace(/\[CALCULATE[^\]]*\]/g, "0")
        .replace(/\[MATCH[^\]]*\]/g, '"Fair Price"')
        .replace(/\[CONVERT[^\]]*\]/g, "[]")
        .replace(/\[LIST[^\]]*\]/g, "[]")
        .replace(/\[COUNT[^\]]*\]/g, "0")
        .replace(/\[ITEM NAME\]/g, '"Unknown Item"')
        .replace(/\[MARKET_MIN\]/g, "0")
        .replace(/\[MARKET_MAX\]/g, "0")
        .replace(/\[MARKET_AVG\]/g, "0")
        .replace(/\[CALCULATED_DEVIATION\]/g, "0")
        .replace(/\[EXPLAIN[^\]]*\]/g, '"Analysis completed"')
        .replace(/\[SPECIFIC[^\]]*\]/g, '"Detailed analysis"')
        .replace(/\[ACTIONABLE[^\]]*\]/g, '"Review pricing"')
        .replace(/\[2-3 sentences[^\]]*\]/g, '"Quote analysis completed"');

      fixed = fixed.replace(/(\w+):/g, '"$1":');

      fixed = fixed.replace(/:\s*(true|false|null)\s*([,}\]])/g, ": $1$2");

      fixed = fixed.replace(/:\s*"(\d+\.?\d*)"\s*([,}\]])/g, ": $1$2");

      const lastChar = fixed.trim().slice(-1);
      if (lastChar !== "}" && lastChar !== "]" && lastChar !== '"') {
        this.logger.warn(
          `JSON appears to be truncated, attempting to complete it`,
        );

        if (lastChar !== '"') {
          const lastQuoteIndex = fixed.lastIndexOf('"');
          if (lastQuoteIndex > 0) {
            const afterLastQuote = fixed.substring(lastQuoteIndex + 1);
            if (
              !afterLastQuote.includes('"') &&
              !afterLastQuote.includes(",") &&
              !afterLastQuote.includes("}")
            ) {
              fixed += '"';
            }
          }
        }

        if (fixed.trim().endsWith(",")) {
          fixed = fixed.trim().slice(0, -1);
        }

        const incompletePropertyMatch = fixed.match(/:\s*"([^"]*?)$/);
        if (incompletePropertyMatch) {
          const incompleteValue = incompletePropertyMatch[1];
          if (incompleteValue.length > 0 && !incompleteValue.includes('"')) {
            fixed = fixed.replace(/:\s*"[^"]*?$/, ": 0");
          }
        }

        const incompletePropMatch = fixed.match(/"([^"]*?)$/);
        if (incompletePropMatch && !fixed.includes(":")) {
          const incompleteProp = incompletePropMatch[1];
          if (incompleteProp.length > 0) {
            if (incompleteProp.startsWith("price_dev")) {
              fixed = fixed.replace(
                /"([^"]*?)$/,
                '"price_deviation_percentage": 0',
              );
            } else if (incompleteProp.startsWith("benchmark")) {
              fixed = fixed.replace(
                /"([^"]*?)$/,
                '"benchmark_price_range": {"min": 1, "max": 100, "average": 50}',
              );
            } else {
              fixed = fixed.replace(/"([^"]*?)$/, '"incomplete_property": 0');
            }
          }
        }

        if (
          fixed.includes('"price_dev') &&
          !fixed.includes('"price_deviation_percentage"')
        ) {
          fixed = fixed.replace(
            /"price_dev[^"]*"/g,
            '"price_deviation_percentage": 0',
          );
        }

        if (
          fixed.includes('"line_item_analysis"') &&
          fixed.includes('"item_name"') &&
          !fixed.includes('"price_deviation_percentage"')
        ) {
          const lastItemMatch = fixed.match(/(\s*{\s*"item_name"[^}]*?)(\s*$)/);
          if (lastItemMatch) {
            const incompleteItem = lastItemMatch[1];
            if (!incompleteItem.includes('"price_deviation_percentage"')) {
              fixed = fixed.replace(
                lastItemMatch[0],
                incompleteItem +
                  ',\n      "price_deviation_percentage": 0\n    }',
              );
            }
          }
        }
      }

      const openBraces = (fixed.match(/\{/g) || []).length;
      const closeBraces = (fixed.match(/\}/g) || []).length;
      const openBrackets = (fixed.match(/\[/g) || []).length;
      const closeBrackets = (fixed.match(/\]/g) || []).length;

      for (let i = 0; i < openBraces - closeBraces; i++) {
        fixed += "}";
      }
      for (let i = 0; i < openBrackets - closeBrackets; i++) {
        fixed += "]";
      }

      const parsed = JSON.parse(fixed);
      this.logger.log(`Successfully fixed malformed JSON`);
      return fixed;
    } catch (error) {
      this.logger.error(`Failed to fix malformed JSON: ${error.message}`);
      this.logger.error(
        `Original JSON string (first 1000 chars): ${jsonString.substring(0, 1000)}`,
      );
      this.logger.error(
        `JSON parsing failed completely - this should not happen with proper prompts`,
      );

      throw new BadRequestException(
        error?.message ||
          `Gemini returned malformed JSON that could not be parsed. ` +
            `This indicates an issue with the prompt or Gemini response. ` +
            `Original error: ${error.message}`,
      );
    }
  }

  /**
   * Validate Gemini API key
   */
  async validateApiKey(): Promise<boolean> {
    try {
      await this.genAI.models.generateContent({
        model: this.model || "gemini-3.1-pro-preview",
        contents: "test",
      });
      return true;
    } catch (error) {
      this.logger.error(`Gemini API key validation failed: ${error.message}`);
      return false;
    }
  }
}
