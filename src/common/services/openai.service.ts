import { Injectable, Logger, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import OpenAI from "openai";
import axios from "axios";

import { ServiceCategoryEnum } from "@/common/constants/service-categories.constant";
import {
  LineItem,
  VendorInfo,
  QuoteTotals,
  TransparencyIssues,
  FairnessAnalysis,
  TransparencyAnalysis,
  ReportSummary,
  TermsAndConditions,
} from "@/database/schemas/processed-quote.schema";

interface StructuredQuoteData {
  vendor_info?: VendorInfo;
  customer_info?: CustomerInfo;
  line_items?: LineItem[];
  labor_items?: LaborItem[];
  fees_and_taxes_items?: FeesAndTaxesItem[];
  quote_totals: QuoteTotals;
  transparency_issues: TransparencyIssues;
  terms_and_conditions?: TermsAndConditions;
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
  hourly_rate?: number;
  labor_total?: number;
}

interface FeesAndTaxesItem {
  item_name?: string;
  description?: string;
  fee_type?: string;
  amount?: number;
}

interface AnalysisResult {
  line_item_market_pricing?: LineItemMarketPricing[];
  fairness_analysis?: FairnessAnalysis;
  transparency_analysis?: TransparencyAnalysis;
  report_summary?: ReportSummary;
  line_item_analysis?: any[];
  labor_item_analysis?: any[];
  report_location?: string;
}

interface LineItemMarketPricing {
  item_name: string;
  benchmark_price_range: {
    min: number;
    max: number;
    average: number;
  };
}
@Injectable()
export class OpenaiService {
  private readonly logger = new Logger(OpenaiService.name);
  private readonly openai: OpenAI;
  private readonly model: string;
  private readonly googleMapsApiKey?: string;
  private _location: string;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>("OPENAI_API_KEY");
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is required but not provided");
    }

    const baseUrl = this.configService.get<string>("OPENAI_BASE_URL");
    const openAiConfig: ConstructorParameters<typeof OpenAI>[0] = { apiKey };
    if (baseUrl) {
      openAiConfig.baseURL = baseUrl;
    }

    // Get model from environment variable, default to gpt-4o for file URL processing
    this.model = this.configService.get<string>("OPENAI_MODEL") || "gpt-4o";
    this.googleMapsApiKey = this.configService.get<string>(
      "GOOGLE_MAPS_API_KEY",
    );
    this.logger.log(`OpenAI Service initialized with model: ${this.model}`);

    this.openai = new OpenAI(openAiConfig);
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
  ): Promise<{
    structured_data: StructuredQuoteData;
    analysis: AnalysisResult;
  }> {
    try {
      this.logger.log(
        "Starting comprehensive OpenAI quote analysis with direct file URL",
      );
      this.logger.log(`Processing file: ${fileUrl}`);

      // First, structure the data with detailed extraction from file URL
      const structuredData = await this.structureQuoteData(fileUrl, mimeType);

      // Then, perform comprehensive analysis with dynamic pricing
      const analysis = await this.analyzeQuote(
        structuredData,
        zipCode,
        serviceCategory,
      );

      this.logger.log("OpenAI processing completed successfully");

      return {
        structured_data: structuredData,
        analysis,
      };
    } catch (error) {
      this.logger.error(`Error in OpenAI processing: ${error.message}`);
      throw new BadRequestException(
        error?.message || "Failed to process quote with OpenAI",
      );
    }
  }

  private isLikelyInvalidLocation(value?: string): boolean {
    if (!value) return true;
    const normalized = value.trim();
    if (!normalized) return true;
    return /^(n\/a|na|null|undefined|unknown|not available|none|-+)$/i.test(
      normalized,
    );
  }

  private isValidUsZip(value?: string): boolean {
    if (!value) return false;
    const zip = value.trim();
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

  /**
   * Analyze quote with retry logic for malformed JSON.
   */
  private async analyzeQuoteWithRetry(
    structuredData: StructuredQuoteData,
    zipCode?: string,
    serviceCategory?: string,
    retryCount: number = 0,
  ): Promise<AnalysisResult> {
    const category =
      serviceCategory ||
      structuredData?.vendor_info?.service_category ||
      "General";
    const location = await this.resolveMarketPricingLocation(
      structuredData,
      zipCode,
    );
    this.logger.warn(
      `[LocationResolution] final_market_pricing_location="${location}" request_zip="${zipCode || ""}" customer_zip="${structuredData?.customer_info?.customer_zip_code || ""}" vendor_zip="${structuredData?.vendor_info?.zip_code || ""}"`,
    );
    console.log(
      `[LocationResolution] final_market_pricing_location="${location}" request_zip="${zipCode || ""}" customer_zip="${structuredData?.customer_info?.customer_zip_code || ""}" vendor_zip="${structuredData?.vendor_info?.zip_code || ""}"`,
    );
    this._location = location;
    const transparencyIssues = structuredData?.transparency_issues;
    const transparencyScore = this.buildTransparencyScore(transparencyIssues);
    const systemPrompt = this.buildMarketPricingSystemPrompt();
    // Pass 1: exclude vendor pricing details from benchmark generation context.
    const lineItemIndexesWithPricing = new Set<number>();
    const updatedStructuredData = this.buildMarketPricingContextPayload(
      structuredData,
      lineItemIndexesWithPricing,
    );
    const userPrompt = this.buildMarketPricingUserPrompt(
      updatedStructuredData,
      category,
      location,
    );

    try {
      const response = await this.openai.responses.create({
        model: "gpt-5",
        input: [
          {
            role: "system",
            content: systemPrompt,
          },
          {
            role: "user",
            content: userPrompt,
          },
        ],
        reasoning: { effort: "high" },
        text: {
          format: { type: "json_object" },
        },
        // temperature: 0.1,
        // top_p: 0.1,
      });

      const content = response.output_text;
      if (!content) {
        throw new Error("No response from OpenAI");
      }

      const jsonContent = this.extractJsonFromContent(content);
      console.log("final jsonContent", jsonContent);
      let analysis = JSON.parse(jsonContent);

      // Intentionally do NOT re-run with vendor prices. Market ranges must remain
      // independent from quote pricing, even for extreme deviations.

      analysis = this.calculateFairness(
        structuredData,
        analysis,
        transparencyScore,
      );

      structuredData.line_items = analysis.line_item_analysis;
      return {
        fairness_analysis: analysis.fairness_analysis,
        transparency_analysis: {
          transparency_score: transparencyScore,
          red_flags: transparencyIssues?.red_flags,
          missing_information: transparencyIssues,
          completeness_percentage: 0,
          expected_variance_percentage: 0, // Default value for completed status
        },
        report_summary: analysis.report_summary,
      };
    } catch (error) {
      this.logger.error(
        `Error analyzing quote (attempt ${retryCount + 1}): ${error.message}`,
      );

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
        );
      }

      this.logger.error(`Stack trace: ${error.stack}`);

      if (error.message.includes("JSON") || error.message.includes("parsing")) {
        throw new BadRequestException(
          error?.message || "Failed to analyze quote due to JSON parsing error",
        );
      }

      throw new BadRequestException(
        error?.message || "Failed to analyze quote due to unknown error",
      );
    }
  }

  private normalizePromptKey(itemName?: string, description?: string): string {
    const item = (itemName || "").trim().toLowerCase();
    if (item) return item;
    return (description || "").trim().toLowerCase();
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

    const compactParts = bulletParts.slice(0, 8).map((part) => {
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
      structuredData.line_items = structuredData.line_items.map(
        normalizeDescription,
      );
    }

    if (Array.isArray(structuredData?.labor_items)) {
      structuredData.labor_items = structuredData.labor_items.map(
        normalizeDescription,
      );
    }

    if (Array.isArray(structuredData?.fees_and_taxes_items)) {
      structuredData.fees_and_taxes_items = structuredData.fees_and_taxes_items.map(
        normalizeDescription,
      );
    }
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
  ): Set<number> {
    const extremeLineItemIndexes = new Set<number>();

    const lineBenchmarkMap = new Map<string, { min?: number; max?: number }>();
    for (const item of analysis?.line_item_market_pricing || []) {
      const key = this.normalizePromptKey(item?.item_name);
      if (!key) continue;
      lineBenchmarkMap.set(key, {
        min: Number(item?.benchmark_price_range?.min),
        max: Number(item?.benchmark_price_range?.max),
      });
    }

    const lineItems = Array.isArray(structuredData?.line_items)
      ? structuredData.line_items
      : [];
    lineItems.forEach((item: any, index: number) => {
      const key = this.normalizePromptKey(item?.item_name, item?.description);
      const benchmark = key ? lineBenchmarkMap.get(key) : undefined;
      if (!benchmark) return;

      const qty = Number(item?.quantity ?? 1);
      const unitPrice = Number(item?.unit_price ?? 0);
      const totalPrice = Number(item?.total_price ?? 0);
      const vendorPerUnit =
        unitPrice > 0
          ? unitPrice
          : qty > 0 && totalPrice > 0
            ? totalPrice / qty
            : 0;
      const deviationMultiple = this.getDeviationMultiple(
        vendorPerUnit,
        benchmark.min,
        benchmark.max,
      );
      if (deviationMultiple >= 2) {
        extremeLineItemIndexes.add(index);
      }
    });

    return extremeLineItemIndexes;
  }

  private buildMarketPricingContextPayload(
    structuredData: StructuredQuoteData,
    lineItemsWithPricing: Set<number>,
  ): any {
    const normalizedLineItems = Array.isArray(structuredData?.line_items)
      ? structuredData.line_items
      : [];

    return {
      ...structuredData,
      quote_totals: null,
      line_items: normalizedLineItems.map((item: any, index: number) => {
        const includePricing = lineItemsWithPricing.has(index);
        return {
          item_name: item.item_name || null,
          description: item.description || null,
          classification_tag: item.classification_tag || "Other",
          quantity: includePricing ? (item.quantity ?? null) : null,
          unit_price: includePricing ? (item.unit_price ?? null) : null,
          total_price: includePricing ? (item.total_price ?? null) : null,
          model_number: item.model_number || null,
          brand: item.brand || null,
          warranty_info: item.warranty_info || null,
        };
      }),
    };
  }

  private mergeExtremeMarketPricingResults(
    firstPassAnalysis: any,
    secondPassAnalysis: any,
    extremeLineItemIndexes: Set<number>,
  ): any {
    const merged = {
      ...firstPassAnalysis,
      line_item_market_pricing: Array.isArray(
        firstPassAnalysis?.line_item_market_pricing,
      )
        ? [...firstPassAnalysis.line_item_market_pricing]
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

    return merged;
  }

  /**
   * ENHANCED: Comprehensive analysis with DYNAMIC market pricing
   * Public wrapper that applies retry logic for malformed JSON.
   */
  private async analyzeQuote(
    structuredData: StructuredQuoteData,
    zipCode?: string,
    serviceCategory?: string,
  ): Promise<AnalysisResult> {
    return this.analyzeQuoteWithRetry(structuredData, zipCode, serviceCategory);
  }

  /**
   * ENHANCED: Structure quote data with maximum detail extraction
   * Now accepts file URL directly
   */
  private async structureQuoteData(
    fileUrl: string,
    mimeType?: string,
  ): Promise<StructuredQuoteData> {
    try {
      this.logger.log(`Sending file URL to OpenAI: ${fileUrl}`);
      let response;

      if (mimeType && mimeType.includes("pdf")) {
        response = await this.openai.responses.create({
          model: "gpt-5",
          input: [
            {
              role: "user",
              content: [
                {
                  type: "input_text",
                  text: this.buildStructurePrompt(),
                },
                {
                  type: "input_file",
                  file_url: fileUrl,
                },
              ],
            },
          ],
          reasoning: { effort: "medium" },
          text: {
            format: { type: "json_object" },
          },
          // temperature: 0.1,
          // top_p: 0.1,
        });
      } else {
        response = await this.openai.responses.create({
          model: "gpt-5",
          input: [
            {
              role: "user",
              content: [
                {
                  type: "input_text",
                  text: this.buildStructurePrompt(),
                },
                {
                  type: "input_image",
                  image_url: fileUrl,
                  detail: "high",
                },
              ],
            },
          ],
          reasoning: { effort: "medium" },
          text: {
            format: { type: "json_object" },
          },
          // temperature: 0.1,
          // top_p: 0.1,
        });
      }

      const content = response.output_text;
      if (!content) {
        throw new Error("No response from OpenAI");
      }

      const jsonContent = this.extractJsonFromContent(content);
      console.log("jsonContent", jsonContent);
      const structuredData = JSON.parse(jsonContent);
      // Calculate labor total by summing all items classified as "Labor"
      const laborItems = Array.isArray(structuredData.line_items)
        ? structuredData.line_items.filter((item) =>
            ["labor"].includes(item?.classification_tag?.toLowerCase()),
          )
        : [];

      const laborTotal = laborItems.reduce((sum, item) => {
        const total = Number(item?.total_price ?? 0);
        return sum + (Number.isFinite(total) ? total : 0);
      }, 0);

      // Calculate material total by summing all items classified as "Material" or "Equipment"
      const materialItems = Array.isArray(structuredData.line_items)
        ? structuredData.line_items.filter((item) =>
            ["material", "equipment", "other"].includes(
              item?.classification_tag?.toLowerCase(),
            ),
          )
        : [];

      const materialTotal = materialItems.reduce((sum, item) => {
        const total = Number(item?.total_price ?? 0);
        return sum + (Number.isFinite(total) ? total : 0);
      }, 0);

      if (!structuredData.quote_totals) {
        structuredData.quote_totals = {
          subtotal: 0,
          taxes_fees: 0,
          grand_total: 0,
          discount: 0,
        };
      }

      const normalizedLaborTotal = Number.isFinite(laborTotal)
        ? parseFloat(laborTotal.toFixed(2))
        : 0;

      const normalizedMaterialTotal = Number.isFinite(materialTotal)
        ? parseFloat(materialTotal.toFixed(2))
        : 0;

      const extractedDiscount =
        Number(structuredData?.quote_totals?.discount ?? 0) || 0;

      structuredData.quote_totals.labor = normalizedLaborTotal;
      structuredData.quote_totals.material = normalizedMaterialTotal;
      structuredData.quote_totals.discount = parseFloat(
        Math.abs(extractedDiscount).toFixed(2),
      );

      this.formatStructuredDescriptions(structuredData);

      return structuredData;
    } catch (error) {
      this.logger.error(`Error structuring quote data: ${error.message}`);
      this.logger.error(`Stack trace: ${error.stack}`);

      if (error.message.includes("JSON") || error.message.includes("parsing")) {
        throw new BadRequestException(
          error?.message ||
            `Failed to structure quote data due to JSON parsing error. ` +
              `This usually means OpenAI returned malformed JSON. ` +
              `Please try processing the file again. Error: ${error.message}`,
        );
      }

      throw new BadRequestException(
        error?.message ||
          `Failed to structure quote data due to unknown error ${error.message}`,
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

        ====================================================================
        EXTRACTION REQUIREMENTS
        ====================================================================

        1. READ THE ATTACHED FILE
        Use the attached PDF/image as the ONLY source of truth. Do not rely on prior knowledge or assumptions.

        2. STRUCTURED DATA EXTRACTION (NO MARKET CALCULATIONS)
        Extract exactly:

        --------------------------------------------------------------------
        VENDOR_INFO
        --------------------------------------------------------------------
        Extract literal text when available:

        - name

        - location/address:
              LOCATION EXTRACTION PRIORITY (IMPORTANT):

              1. BILL TO ADDRESS (HIGHEST PRIORITY):
                    If the document contains a “Bill To”, “Customer”, or similar section
                    with an address, extract THAT address as the service location.
                    Accept both full and partial address formats:
                      * street + city + state + ZIP
                      * city + state + ZIP
                      * city + state only
                      * state + ZIP
                      * ZIP-only
                    Combine multi-line addresses into a single string separated by spaces.
                    Do NOT guess or complete missing parts — return only what is printed.

              2. VENDOR/COMPANY ADDRESS (SECOND PRIORITY):
                    If no Bill To or Customer address exists, extract the vendor/company
                    address exactly as printed, using the same full/partial rules above.

              3. NO ADDRESS AVAILABLE:
                    If neither a Bill To address nor a vendor address appears in the
                    document, return null.

        - zip_code:
              Extract the ZIP code from the selected location/address following the same
              priority:
                * First use ZIP from Bill To address if present
                * Otherwise use ZIP from vendor address
              ZIP must match a valid format: 12345 or 12345-6789.
              If no ZIP code appears, return null.

        - service_category:
              FIRST look for explicit service type in the document header/title/labels.
              If none is explicitly printed, infer ONLY from line item content.

        - contact_info:
              Extract any printed phone number, email address, or website exactly as shown.

        - license_number:
              Extract only if explicitly printed.

        If any field is missing, return null.

        --------------------------------------------------------------------
        LINE_ITEMS (NO PRICE CALCULATIONS)
        --------------------------------------------------------------------
        For each item from the quote, extract:
        - item_name (null if missing)
        - description:
            * null if missing
            * Keep short descriptions as plain text
            * If description is long (more than ~40 words) or contains multiple scope steps, return it as concise bullet points in a single string using "\n- " formatting
        - quantity:
            * If numeric value is provided → return numeric value
            * If missing → return null (do NOT default to 1)
        - unit_price:
            * numeric if explicitly shown
            * null if not present
        - total_price:
            * numeric if explicitly shown
            * null if not present
        - classification_tag (STRICT deterministic rules):
              Labor = If the word "labor" appears anywhere in the item_name OR description (case-insensitive), classify the item as: "Labor". This rule overrides ALL others.
              Material = parts/products/physical items/components/consumables/supplies/fixtures/etc. (Note: "parts" should be classified as "Material")
              Equipment = rental/machinery/machines/tools/equipment/fixtures/appliances/furniture/etc.
              Fee = permits/admin fees/cleanup charges/service charges/etc.
              Other = If the item mixes labor + material OR classification is unclear.
            If classification cannot be determined → return "Other"
        - model_number (explicit only, otherwise null)
        - brand (explicit only, otherwise null)
        - warranty_info:
              Extract warranty information exactly as printed in the document.
              Include the full warranty text with duration if specified (e.g., "1 year warranty", "180 days", "2 years", "Tank 6 yrs, Labor 1 yr", "Tank – 6 years | Labor – 1 year", etc.).
              Accept all common formats: "X yrs"/"X yr" (same as years/year), "X years", "X year", "X months", "X days", and multi-part text separated by comma or | (e.g. "Tank 6 yrs, Labor 1 yr" or "Tank – 6 years | Labor – 1 year").
              If warranty information is present, extract it completely including any duration mentioned.
              Return null only if no warranty information is found in the document.

        DO NOT calculate missing totals.
        DO NOT compute unit_price from total or vice versa.

        --------------------------------------------------------------------
        QUOTE_TOTALS
        --------------------------------------------------------------------
        Extract exactly when present:
        - subtotal
        - taxes_fees
        - discount
        - grand_total
        - labor (labor total or labor cost if explicitly listed)
        - material (material total or material cost if explicitly listed - includes both Material and Equipment items)

        If a value is missing, handle as follows:

        A) If subtotal is missing:
          - If grand_total is present AND taxes_fees and discount are present:
              subtotal = grand_total - taxes_fees + discount
          - Otherwise return subtotal: null

        B) If taxes_fees is percentage:
              taxes_fees = (subtotal * percentage) / 100

        C) If discount is percentage:
              discount = (subtotal * percentage) / 100

        D) If grand_total is missing:
              If subtotal, taxes_fees, and discount are all present:
                  grand_total = subtotal + taxes_fees - discount
              Otherwise return null

        E) If labor is not stated → return null
        F) If material is not stated → return null

        --------------------------------------------------------------------
        TERMS_AND_CONDITIONS
        --------------------------------------------------------------------
        Extract literal text if present:
        - validity_period
        - payment_terms
        - included_services (array or null)
        - exclusions (array or null)
        - warranty_terms: Extract warranty text exactly as printed (e.g. "Tank 6 yrs, Labor 1 yr" or "Tank – 6 years | Labor – 1 year"). Pipe and em-dash are valid; do not normalize.
        - other_conditions

        If not present → return null for each field.

        --------------------------------------------------------------------
        TRANSPARENCY_ISSUES (STRICTLY DETERMINISTIC CLARITY ISSUES ONLY)
        --------------------------------------------------------------------
        This section includes ONLY transparency clarity problems that directly impact a homeowner’s ability to understand the quote, compare prices, or validate scope.
        These arrays MUST contain descriptive text strings that clearly describe *what is missing* or *why clarity is required*.
        DO NOT return line item names alone. DO NOT return IDs or numbers. DO NOT summarize abstractly.
        Each entry MUST describe the actual clarity issue in human-readable text form.

        transparency_score MUST be calculated ONLY from the five clarity issue arrays:
        - vague_descriptions
        - missing_breakdowns
        - unclear_pricing
        - missing_warranty_info
        - warranty_duration_insufficient

        ABSOLUTELY DO NOT include missing_* data completeness fields.
        ABSOLUTELY DO NOT infer intent or apply subjective opinion.
        ABSOLUTELY DO NOT repeat item names without explanation.

        --------------------------------------------------------------------
        TRANSPARENCY_ISSUES (STRICTLY DETERMINISTIC CLARITY ISSUES ONLY)
        --------------------------------------------------------------------
        This section includes ONLY transparency clarity problems that directly impact a homeowner’s ability to understand the quote, compare prices, or validate scope.

        All arrays MUST contain descriptive text strings that clearly explain WHAT is missing or WHY clarity is needed.
        DO NOT return item names alone.
        DO NOT return numbers.
        DO NOT summarize abstractly.
        Each entry MUST describe the ACTUAL clarity defect in a human-readable way.

        transparency_score MUST be calculated ONLY from the five clarity issue arrays:
        - vague_descriptions
        - missing_breakdowns
        - unclear_pricing
        - missing_warranty_info
        - warranty_duration_insufficient

        --------------------------------------------------------------------
        SELF-CONSISTENCY VALIDATION (REQUIRED)
        --------------------------------------------------------------------
        To ensure stable and repeatable transparency detection, you MUST perform a TWO-PASS evaluation:

        PASS 1: Detect all clarity issues using the strict rules below.
        PASS 2: Re-evaluate the SAME items using the SAME rules to ensure no issues were missed.

        FINAL RESULT:
        - Combine PASS 1 and PASS 2 results (union, not intersection).
        - Deduplicate identical issues.
        - NOTHING found in either pass may be omitted.
        This guarantees deterministic output when the same PDF is uploaded multiple times.

        --------------------------------------------------------------------
        A) TRANSPARENCY CLARITY ISSUES
        (ARRAYS OF DESCRIPTIVE TEXT & STRICT RULE-BASED DETECTION)
        --------------------------------------------------------------------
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

        --------------------------------------------------------------------
        B) RED FLAGS (HIGH-LEVEL SUMMARY WARNINGS)
        --------------------------------------------------------------------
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
          "vendor_info": {
            "name": null,
            "location": null,
            "zip_code": null,
            "service_category": null,
            "contact_info": null,
            "license_number": null
          },
          "line_items": [
            {
              "item_name": null,
              "description": null,
              "quantity": null,
              "unit_price": null,
              "total_price": null,
              "classification_tag": null,
              "model_number": null,
              "brand": null,
              "warranty_info": "Tank 6 yrs, Labor 1 yr" // Or "Tank – 6 years | Labor – 1 year", "1 year warranty", etc. Extract full warranty text; null if missing
            }
          ],
          "quote_totals": {
            "subtotal": null,
            "taxes_fees": null,
            "discount": null,
            "grand_total": null,
            "labor": null,
            "material": null
          },
          "terms_and_conditions": {
            "validity_period": null,
            "payment_terms": null,
            "included_services": null,
            "exclusions": null,
            "warranty_terms": null,
            "other_conditions": null
          },
          "transparency_issues": {
            "vague_descriptions": [
              "Description unclear — only a short generic phrase provided with no technical details"
            ],
            "missing_breakdowns": [
              "No separation of labor hours versus material costs — total price shown without breakdown"
            ],
            "unclear_pricing": [
              "Total price does not match quantity multiplied by unit price, making pricing unverifiable"
            ],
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

        Return ONLY the JSON object and nothing else.
      `;
  }

  /**
   * Build transparency score (0-100) from transparency issues.
   */
  private buildTransparencyScore(
    transparencyIssues?: TransparencyIssues,
  ): number {
    if (!transparencyIssues) return 100;

    const transparencyIssuesScore =
      4 * (transparencyIssues.vague_descriptions?.length || 0) +
      5 * (transparencyIssues.missing_breakdowns?.length || 0) +
      4 * (transparencyIssues.unclear_pricing?.length || 0) +
      3 * (transparencyIssues.missing_warranty_info?.length || 0);

    return Math.max(40, 100 - transparencyIssuesScore);
  }

  /**
   * Build the system prompt for market pricing.
   */
  private buildMarketPricingSystemPrompt(): string {
    return `You are a professional market-pricing engine. You receive structured JSON extracted from a vendor’s quote PDF.

      Your ONLY task:
      Generate realistic, region-specific PER-UNIT market pricing for each line item using your internal knowledge.

      ============================================================
      ITEM IDENTIFICATION RULES (MANDATORY)
      ============================================================
      You MUST identify what the item represents using:
      • item_name (if present)
      • description (MUST be used if item_name is missing)
      • classification_tag
      • model_number or brand
      • contextual clues from service_category

      If item_name AND description are BOTH missing:
      • Use classification_tag and service_category to infer a reasonable market range
      • ALWAYS return positive min and max—never 0-0

      ============================================================
      CRITICAL: ALWAYS RETURN POSITIVE MARKET RANGE (NEVER 0-0)
      ============================================================
      • NEVER return min=0 and max=0. A valid market range MUST have min > 0 and max > min.
      • ALWAYS return positive numbers for min, max, and average. Never use null.
      • When uncertain: use classification_tag, service_category, and regional labor/material rates to estimate a reasonable range.

      ============================================================
      LOCATION RESOLUTION RULES (MANDATORY)
      ============================================================
      Determine the pricing region using:
      1. vendor_info.zip_code
      2. If missing → vendor_info.location
      3. If missing → service_category defaults

      You MUST still produce market pricing unless BOTH location AND item identity are impossible.

      ============================================================
      MARKET PRICING RULES
      ============================================================
      For EVERY identifiable item, produce:
      • benchmark_min = realistic low-end per-unit price for that region
      • benchmark_max = realistic high-end per-unit price for that region
      • benchmark_avg = (benchmark_min + benchmark_max) / 2

      Unit normalization (MANDATORY):
      • If quote unit text contains "sq", "sq.", "sq ft", "sq. ft", "sqft", "square foot", "square feet", "ft2", or "ft^2", interpret it as SQUARE FEET.
      • For those items, output benchmark_min/max/avg as PER-SQUARE-FOOT market pricing (not per project, not lump sum).
      • Keep unit basis consistent between vendor and benchmark comparison.

      Vendor-supplied quote fields (including quantity, unit_price, and total_price) are provided for downstream evaluation only. Do NOT use these values to set, anchor, scale, or adjust benchmark_min/benchmark_max/benchmark_avg.

      Mandatory:
      • Prices MUST be PER-UNIT.
      • Determine benchmark_min/benchmark_max/benchmark_avg independently from vendor quote pricing.
      • NEVER derive pricing from vendor_price, unit_price, or total_price.
      • NEVER return min=0 and max=0—always provide min > 0 and max > min.
      • If no market data exists (but item is identified): estimate using service_category and regional norms.

      Order of operations (STRICT):
      1) Identify item and region, then determine independent market range (benchmark_min/benchmark_max/benchmark_avg).
      2) Only after the market range is finalized, compare vendor quote pricing against that fixed range to classify below/within/above market.
      3) Never re-fit or re-center the market range around vendor-provided prices.

      ============================================================
      SELF-CONSISTENCY VALIDATION (TWO PASSES)
      ============================================================
      PASS 1:
      Generate benchmark_min, benchmark_max, benchmark_avg.

      PASS 2:
      Generate them again independently.

      FINAL MERGE:
      • If PASS 1 and PASS 2 differ:
            benchmark_min = MAX(min_pass1, min_pass2)
            benchmark_max = MIN(max_pass1, max_pass2)
      • If no overlap:
            benchmark_min = LOWER of the two averages
            benchmark_max = HIGHER of the two averages

      Recompute benchmark_avg = (benchmark_min + benchmark_max) / 2.

      ============================================================
      PROHIBITED
      ============================================================
      Do NOT compute:
      • fairness_score
      • overpricing %
      • savings
      • verdict labels
      • transparency_score
      • explanations
      • commentary

      Return ONLY JSON.

      ============================================================
      OUTPUT FORMAT (STRICT)
      ============================================================
      ALWAYS use positive min and max (e.g. min: 10, max: 50). Never use 0 or null.
      {
        "line_item_market_pricing": [
          {
            "item_name": "",
            "identified_item_type": "",
            "benchmark_price_range": {
              "min": 10,
              "max": 50,
              "average": 30
            }
          }
        ]
      }

      Numeric rules:
      • Numbers MUST NOT be strings.
      • No currency symbols or commas.
      • ALWAYS return min > 0 and max > min—never 0-0 or null.
    `.trim();
  }

  /**
   * Build the user prompt for market pricing.
   */
  private buildMarketPricingUserPrompt(
    structuredData: StructuredQuoteData | any,
    category: string,
    location: string,
  ): string {
    const benchmarkInputLineItems = (structuredData.line_items || []).map(
      (item: any) => ({
        ...item,
        quantity: null,
        unit_price: null,
        total_price: null,
      }),
    );
    return `Below is the structured_data extracted from the uploaded quote PDF.

      Your ONLY job:
      Identify each line item and generate PER-UNIT, region-specific market pricing.

      ============================================================
      IDENTIFICATION REQUIREMENTS
      ============================================================
      • If item_name exists → use it.
      • If item_name is missing → use description.
      • If both item_name AND description are missing:
            You MUST return:
            "min": 0, "max": 0, "average": 0
            (because item identity cannot be determined)

      You must NOT attempt inference when both fields are missing.

      ============================================================
      LOCATION REQUIREMENTS
      ============================================================
      Use:
      1. vendor_info.zip_code
      2. or vendor_info.location
      3. or service_category fallback
      to determine the region.

      ============================================================
      TWO-PASS PRICING STABILITY
      ============================================================
      PASS 1:
      Generate benchmark_min / max / avg.

      PASS 2:
      Generate them again.

      Merge results using:
      • min = MAX(min_pass1, min_pass2)
      • max = MIN(max_pass1, max_pass2)
      • If no overlap → min = lower avg, max = higher avg
      • avg = (min + max) / 2

      Unit handling rule:
      • Normalize unit aliases: if any item unit wording includes "sq", "sq.", "sq ft", "sq. ft", "sqft", "square foot", "square feet", "ft2", or "ft^2", treat it as square feet and return per-square-foot benchmarks.

      ============================================================
      VENDOR PRICE FIELDS (STRICT REFERENCE-ONLY)
      ============================================================
      The structured JSON may include vendor quote numbers (quantity, unit_price, total_price).
      These are for comparison only after benchmarks are finalized.
      For benchmark generation, treat vendor numeric prices as non-authoritative reference.

      Hard constraints:
      • DO NOT use unit_price/total_price to set or shift benchmark min/max/avg.
      • If unit_price/total_price changes while item identity + location stay the same, benchmark min/max/avg should stay materially the same.
      • Build market range from item identity, scope, category, and region only.
      • Use ONLY benchmark_input_line_items for benchmark generation.

      ============================================================
      STRUCTURED DATA
      ============================================================
      vendor_info:
      ${JSON.stringify(structuredData.vendor_info, null, 2)}

      service_category:
      ${category}

      location:
      ${this._location}

      benchmark_input_line_items (use this for benchmark generation):
      ${JSON.stringify(benchmarkInputLineItems, null, 2)}

      ============================================================
      OUTPUT FORMAT (STRICT JSON ONLY)
      ============================================================
      {
        "line_item_market_pricing": [
          {
            "item_name": "",
            "identified_item_type": "",
            "benchmark_price_range": {
              "min": 0,
              "max": 0,
              "average": 0
            }
          }
        ]
      }
    `.trim();
  }

  /**
   * Core fairness calculation, aligned with v1.2 spec.
   */
  private calculateFairness(
    structuredData: StructuredQuoteData,
    analysis: AnalysisResult,
    transparencyScore: number,
  ) {
    const vendorTotalPrice = structuredData.quote_totals?.grand_total ?? 0;

    // 1) Merge AI benchmark data with extracted items (WITHOUT null→0 coercion)
    const items = (structuredData.line_items || []).map((item: LineItem) => {
      const aiMatch = analysis.line_item_market_pricing?.find(
        (ai) =>
          ai.item_name?.trim().toLowerCase() ===
          item.item_name?.trim().toLowerCase(),
      );

      const min =
        typeof aiMatch?.benchmark_price_range?.min === "number"
          ? aiMatch!.benchmark_price_range.min
          : null;
      const max =
        typeof aiMatch?.benchmark_price_range?.max === "number"
          ? aiMatch!.benchmark_price_range.max
          : null;
      const avg =
        typeof aiMatch?.benchmark_price_range?.average === "number"
          ? aiMatch!.benchmark_price_range.average
          : null;

      return {
        ...item,
        benchmark_min: min,
        benchmark_max: max,
        benchmark_avg: avg,
      } as any;
    });

    // 2) Quote‑level market total (only items with benchmark_avg)
    let marketTotal = 0;
    for (const item of items) {
      const avg =
        typeof (item as any).benchmark_avg === "number"
          ? (item as any).benchmark_avg
          : null;
      if (avg == null || avg <= 0) continue;

      const qty =
        typeof item.quantity === "number" && item.quantity > 0
          ? item.quantity
          : 1;

      marketTotal += avg * qty;
    }

    // 3) Quote‑level price deltas vs market (spec §3.2)
    let overpricePct = 0;
    let savingsPct = 0;

    if (marketTotal > 0 && vendorTotalPrice > 0) {
      const rawDeltaPct =
        ((vendorTotalPrice - marketTotal) / marketTotal) * 100;

      overpricePct = Math.max(0, rawDeltaPct);
      savingsPct = Math.max(0, -rawDeltaPct);

      // Simple stability clamp stand‑in for 5th/95th percentile guardrail
      const MAX_OVERPRICE_PCT = 200;
      if (overpricePct > MAX_OVERPRICE_PCT) {
        overpricePct = MAX_OVERPRICE_PCT;
      }
    }

    // 4) Raw price fairness at quote level (spec §3.3; a = 0.025)
    let raw_price: number;
    if (marketTotal <= 0 || vendorTotalPrice <= 0) {
      // If we cannot compute a meaningful delta, treat as neutral/max raw
      raw_price = 100;
    } else {
      raw_price = 100 / (1 + 0.025 * overpricePct);
    }
    raw_price = Math.max(0, Math.min(100, raw_price));

    // 5) Composite Fairness_raw (spec §3.4)
    const S_scope = 75;
    const S_vendor = 75;

    // let Fairness_raw = (0.60 * raw_price) + (0.15 * benchmark_avg) + (0.20 * transparency_score) + (0.05 * vendor_total_price);
    let Fairness_raw =
      0.6 * raw_price +
      0.15 * S_scope +
      0.2 * transparencyScore +
      0.05 * S_vendor;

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

    // 8) Line‑item analysis (still useful for UX, but not used to drive Fairness_raw)
    const itemAnalysis = items.map((item: any) => {
      const vendorUnitPrice =
        typeof item.unit_price === "number" ? item.unit_price : null;
      const benchmarkMin =
        typeof item.benchmark_min === "number" ? item.benchmark_min : null;
      const benchmarkMax =
        typeof item.benchmark_max === "number" ? item.benchmark_max : null;

      let verdict = "-";
      let color_code = "gray";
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

      return {
        ...item,
        verdict,
        color_code,
        benchmark_price_range: {
          min: item.benchmark_min ?? null,
          max: item.benchmark_max ?? null,
          average: item.benchmark_avg ?? null,
        },
        price_deviation_percentage: 0,
      };
    });

    // 9) Savings potential (quote level)
    let savings_potential = vendorTotalPrice - marketTotal;

    // 10) Trust score
    const trustScore = 0.7 * transparencyScore + 0.3 * Fairness_raw;

    // 11) Summary counts
    const counts = {
      total_items_analyzed: items.length,
      higher_price_items_count: itemAnalysis.filter(
        (i) => i.verdict === "Above Market",
      ).length,
      lower_price_items_count: itemAnalysis.filter(
        (i) => i.verdict === "Below Market",
      ).length,
      market_price_items_count: itemAnalysis.filter(
        (i) => i.verdict === "Market Price",
      ).length,
    };

    return {
      fairness_analysis: {
        fairness_score,
        verdict_label,
        color_code,
        price_comparison_summary:
          "Quote price compared against regional market benchmark for identical scope.",
        savings_potential: savings_potential,
      },
      line_item_analysis: itemAnalysis,
      report_summary: {
        overall_verdict: verdict_label,
        key_findings: [
          ...(counts.higher_price_items_count > 0 ||
          counts.lower_price_items_count > 0 ||
          counts.market_price_items_count > 0
            ? [
                `${counts.higher_price_items_count} items are higher priced than market benchmarks.`,
                `${counts.lower_price_items_count} items are lower priced than market benchmarks.`,
                `${counts.market_price_items_count} items are priced fairly compared to market benchmarks.`,
              ]
            : []),
        ],
        recommendations: [
          "Review items marked as Higher Price or Lower Price for negotiation opportunities.",
          "Use the estimated market value as a reference when discussing pricing with the vendor.",
        ],
        ...counts,
        estimated_market_value: marketTotal,
        savings_potential: savings_potential,
        trust_score: trustScore,
      },
    };
  }

  /**
   * Extract JSON content from OpenAI response (handles markdown and malformed JSON)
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
          `OpenAI returned malformed JSON that could not be parsed. ` +
            `This indicates an issue with the prompt or OpenAI response. ` +
            `Original error: ${error.message}`,
      );
    }
  }

  /**
   * Validate OpenAI API key
   */
  async validateApiKey(): Promise<boolean> {
    try {
      await this.openai.models.list();
      return true;
    } catch (error) {
      this.logger.error(`OpenAI API key validation failed: ${error.message}`);
      return false;
    }
  }
}
