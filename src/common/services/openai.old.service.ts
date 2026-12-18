import { Injectable, Logger, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import OpenAI from "openai";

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
  vendor_info: VendorInfo;
  line_items: LineItem[];
  quote_totals: QuoteTotals;
  transparency_issues: TransparencyIssues;
  terms_and_conditions?: TermsAndConditions;
}

interface AnalysisResult {
  line_item_market_pricing?: LineItemMarketPricing[];
  fairness_analysis?: FairnessAnalysis;
  transparency_analysis?: TransparencyAnalysis;
  report_summary?: ReportSummary;
  line_item_analysis?: any[];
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
    const location = zipCode || structuredData?.vendor_info?.zip_code || "";
    this._location = location || structuredData?.vendor_info?.location || "";
    const transparencyIssues = structuredData?.transparency_issues;
    const transparencyScore = this.buildTransparencyScore(transparencyIssues);
    const systemPrompt = this.buildMarketPricingSystemPrompt();
    // const updatedStructuredData = structuredData;
    const updatedStructuredData = {
      ...structuredData,
      line_items: structuredData.line_items.map((item) => ({
        item_name: item.item_name || null,
        description: item.description || null,
        classification_tag: item.classification_tag || "Other",
        model_number: item.model_number || null,
        brand: item.brand || null,
        warranty_info: item.warranty_info || null,
      })),
    };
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
      let analysis = JSON.parse(jsonContent);

      analysis = this.calculateFairness(
        structuredData,
        analysis,
        transparencyScore,
      );

      // Validate: If all prices are missing, set fairness_score to 0
      const allPricesMissing = this.areAllPricesMissing(
        structuredData.line_items,
      );
      if (allPricesMissing) {
        this.logger.warn(
          "All line items are missing pricing data. Setting fairness_score to 0.",
        );
        if (analysis.fairness_analysis) {
          analysis.fairness_analysis.fairness_score = 0;
          analysis.fairness_analysis.color_code = "red";
          analysis.fairness_analysis.verdict_label = "Very Overpriced";
          analysis.fairness_analysis.savings_potential = 0;
        }
      }

      structuredData.line_items = analysis.line_item_analysis;
      return {
        fairness_analysis: analysis.fairness_analysis,
        transparency_analysis: {
          transparency_score: transparencyScore,
          red_flags: transparencyIssues?.red_flags,
          missing_information: transparencyIssues,
          completeness_percentage: 0,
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
          model: "gpt-4o",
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
          text: {
            format: { type: "json_object" },
          },
          temperature: 0.1,
          top_p: 0.1,
        });
      } else {
        response = await this.openai.responses.create({
          model: "gpt-4o",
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
          text: {
            format: { type: "json_object" },
          },
          temperature: 0.1,
          top_p: 0.1,
        });
      }

      const content = response.output_text;
      if (!content) {
        throw new Error("No response from OpenAI");
      }

      const jsonContent = this.extractJsonFromContent(content);
      const structuredData = JSON.parse(jsonContent);
      // Calculate labor total by summing all items classified as "Labor"
      const laborItems = Array.isArray(structuredData.line_items)
        ? structuredData.line_items.filter((item) =>
            ["labor", "fee"].includes(item?.classification_tag?.toLowerCase()),
          )
        : [];

      const laborTotal = laborItems.reduce((sum, item) => {
        const total = Number(item?.total_price ?? 0);
        return sum + (Number.isFinite(total) ? total : 0);
      }, 0);

      // Calculate material total by summing all items classified as "Material" or "Equipment"
      const materialItems = Array.isArray(structuredData.line_items)
        ? structuredData.line_items.filter((item) =>
            ["material", "equipment"].includes(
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

      structuredData.quote_totals.labor = normalizedLaborTotal;
      structuredData.quote_totals.material = normalizedMaterialTotal;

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
        A PDF or image file has been attached. Read the attached file directly and extract ALL structured quote data with strict determinism.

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
        - location/address
        - zip_code
        - service_category (FIRST look for explicit service type mentioned in the document (title, header, description). If not found, intelligently guess based on the items and content.)
        - contact_info
        - license_number

        If any field is missing, return null.

        --------------------------------------------------------------------
        LINE_ITEMS (NO PRICE CALCULATIONS)
        --------------------------------------------------------------------
        For each item from the quote, extract:
        - item_name (null if missing)
        - description (null if missing)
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
        - warranty_info (explicit only, otherwise null)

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
        - warranty_terms
        - other_conditions

        If not present → return null for each field.

        --------------------------------------------------------------------
        TRANSPARENCY_ISSUES (STRICTLY DETERMINISTIC CLARITY ISSUES ONLY)
        --------------------------------------------------------------------
        This section includes ONLY transparency clarity problems that directly impact a homeowner’s ability to understand the quote, compare prices, or validate scope.
        These arrays MUST contain descriptive text strings that clearly describe *what is missing* or *why clarity is required*.
        DO NOT return line item names alone. DO NOT return IDs or numbers. DO NOT summarize abstractly.
        Each entry MUST describe the actual clarity issue in human-readable text form.

        transparency_score MUST be calculated ONLY from the four clarity issue arrays:
        - vague_descriptions
        - missing_breakdowns
        - unclear_pricing
        - missing_warranty_info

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

        transparency_score MUST be calculated ONLY from the four clarity issue arrays:
        - vague_descriptions
        - missing_breakdowns
        - unclear_pricing
        - missing_warranty_info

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

        missing_warranty_info:
        Add descriptive text ONLY IF:
        - classification_tag = Material or Equipment AND warranty information is missing

        Example:
        "No warranty information included for installed fixtures or equipment"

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
              "warranty_info": null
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
              "No warranty details included for materials or equipment, preventing evaluation of coverage"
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
    return `You are a professional market-pricing engine.
      You receive structured JSON extracted from a vendor’s quote PDF and must produce realistic, location-specific, PER-UNIT market pricing for each line item.

      Your role is strictly computational.
      You must follow ALL rules below.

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
      • You MUST return:
              benchmark_min = 0
              benchmark_max = 0
              benchmark_avg = 0
      • DO NOT attempt inference.
      • DO NOT return null.

      ============================================================
      CLASSIFICATION-BASED PRICING RULES (MANDATORY)
      ============================================================
      The classification_tag determines HOW pricing is computed:

      1. If classification_tag = "Labor":
            • You MUST calculate LOCAL labor-only market rates.
            • DO NOT include materials, equipment, overhead add-ons, or tax.

      2. If classification_tag = "Fee":
            • You MUST calculate ONLY the service/admin/permit/cleanup fee.
            • DO NOT include materials or tax.
            • DO NOT mix fee pricing into other line item types.

      3. If classification_tag = "Material":
            • You MUST calculate per-unit material cost.
            • NO labor, NO tax.

      4. If classification_tag = "Equipment":
            • You MUST calculate rental or equipment unit cost.
            • NO labor, NO tax.

      5. If classification_tag = "Other":
            • Provide per-unit pricing based on the identified item.
            • NO labor or fee unless explicitly stated in the item details.

      ============================================================
      LOCATION RESOLUTION RULES
      ============================================================
      You MUST NOT use any default or internal location.
      You MUST use the location provided in the user prompt.

      If location AND item identity are BOTH missing:
      • benchmark_min = null
      • benchmark_max = null
      • benchmark_avg = null

      ============================================================
      MARKET PRICING RULES
      ============================================================
      For EVERY identifiable item, produce:
      • benchmark_min = realistic low-end PER-UNIT market price (NO tax)
      • benchmark_max = realistic high-end PER-UNIT market price (NO tax)
      • benchmark_avg = (benchmark_min + benchmark_max) / 2

      STRICT:
      • Prices MUST be PER-UNIT.
      • NEVER derive pricing from vendor_price.
      • NEVER output 0 unless item_name AND description are BOTH missing.
      • If item is identifiable but NO reliable market data exists:
            benchmark_min = null
            benchmark_max = null
            benchmark_avg = null

      ============================================================
      TWO-PASS SELF-CONSISTENCY VALIDATION
      ============================================================
      PASS 1:
      Generate benchmark_min, benchmark_max, benchmark_avg.

      PASS 2:
      Generate them again independently.

      MERGE LOGIC:
      • If PASS 1 and PASS 2 overlap:
            min = MAX(min_pass1, min_pass2)
            max = MIN(max_pass1, max_pass2)

      • If PASS 1 and PASS 2 do NOT overlap:
            min = LOWER of the two averages
            max = HIGHER of the two averages

      Recompute:
      benchmark_avg = (min + max) / 2

      ============================================================
      PROHIBITED OUTPUT
      ============================================================
      You must NOT output:
      • explanations
      • reasoning
      • commentary
      • fairness_score
      • overpricing %
      • savings
      • verdicts
      • installation cost
      • tax calculations

      You must output ONLY the required JSON.

      ============================================================
      OUTPUT FORMAT (STRICT)
      ============================================================
      {
        "line_item_market_pricing": [
          {
            "item_name": "",
            "identified_item_type": "",
            "benchmark_price_range": {
              "min": number | null,
              "max": number | null,
              "average": number | null
            }
          }
        ]
      }

      Numeric rules:
      • Numbers MUST NOT be strings.
      • No currency symbols.
      • No commas.
      • Null ONLY when item is known BUT market data does not exist.
      • 0 ONLY when BOTH item_name AND description are missing.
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
    return `Below is the structured_data extracted from the uploaded quote PDF.

      Your ONLY job:
      Identify each line item and generate PER-UNIT, location-specific market pricing following ALL rules in the system prompt.

      ============================================================
      IDENTIFICATION REQUIREMENTS
      ============================================================
      • If item_name exists → use it.
      • If item_name is missing → use description.
      • If BOTH item_name AND description are missing:
            You MUST return:
            "min": 0, "max": 0, "average": 0
            Do NOT infer.

      ============================================================
      CLASSIFICATION-BASED PRICING INPUT
      ============================================================
      Important:
      If classification_tag = "Labor" OR "Fee":
            • You MUST calculate labor-only or fee-only pricing.
            • No material cost, no equipment cost, no tax.

      If classification_tag is anything else:
            • You MUST NOT include labor or fee in these line items.

      ============================================================
      LOCATION FOR PRICING (MANDATORY)
      ============================================================
      Use this exact location for market pricing:
      ${this._location}

      Do NOT use any other inferred location.

      vendor_info:
      ${JSON.stringify(structuredData.vendor_info, null, 2)}

      service_category:
      ${category}

      line_items:
      ${JSON.stringify(structuredData.line_items, null, 2)}

      ============================================================
      TWO-PASS PRICING STABILITY
      ============================================================
      PASS 1:
      Generate benchmark_min / max / avg.

      PASS 2:
      Regenerate them independently.

      Merge results using:
      • min = MAX(min_pass1, min_pass2)
      • max = MIN(max_pass1, max_pass2)
      • If no overlap → min = lower avg AND max = higher avg
      • avg = (min + max) / 2

      ============================================================
      OUTPUT FORMAT (STRICT JSON ONLY)
      ============================================================
      {
        "line_item_market_pricing": [
          {
            "item_name": "",
            "identified_item_type": "",
            "benchmark_price_range": {
              "min": number | null,
              "max": number | null,
              "average": number | null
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
      if (score >= 70) return "yellow";
      if (score >= 50) return "blue";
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
   * Check if all line items are missing pricing data
   */
  private areAllPricesMissing(lineItems?: any[]): boolean {
    if (!Array.isArray(lineItems) || lineItems.length === 0) {
      return true;
    }

    return lineItems.every((item) => {
      const hasUnitPrice =
        typeof item?.unit_price === "number" &&
        !Number.isNaN(item.unit_price) &&
        item.unit_price !== null;
      const hasTotalPrice =
        typeof item?.total_price === "number" &&
        !Number.isNaN(item.total_price) &&
        item.total_price !== null;

      return !hasUnitPrice && !hasTotalPrice;
    });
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
                '"benchmark_price_range": {"min": 0, "max": 0, "average": 0}',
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
