import { RoleEnum } from "@/common/constants/roles.constant";
import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type ProcessedQuoteDocument = ProcessedQuote & Document;

// Line item interface with enhanced fields
export interface LineItem {
  item_name: string;
  description?: string;
  /** Unit/basis from quote (e.g. ea, ft, sqft, set, lot) */
  unit?: string;
  quantity: number;
  /**
   * True when quantity was missing/empty in the original data
   * and the system assumed quantity = 1 for calculations.
   */
  quantity_assumed_from_missing?: boolean;
  /**
   * True when unit_price was not provided in the original quote but
   * total_price was, so the system calculated unit_price as
   * total_price / quantity (with quantity possibly assumed as 1).
   */
  unit_price_assumed_from_total?: boolean;
  unit_price: number;
  total_price: number;
  classification_tag: "Material" | "Labor" | "Equipment" | "Fee" | "Other";

  // Market price benchmarking (REQUIRED)
  verdict: string;
  benchmark_price_range: {
    min: number;
    max: number;
    average: number;
  };
  price_deviation_percentage?: number; // How much above/below market average

  // Additional analysis
  model_number?: string;
  brand?: string;
  warranty_info?: string;
  notes?: string;
  fairness_score?: number; // 0-100, this score should be calculated by the system based on the item's price and the market price

  /** "per_unit" | "installed_package" (goods + installation in one price) | "included" ($0 / cost in another row) | "allowance" */
  pricing_basis?: string;
  /** When pricing_basis = "included": the row whose price covers this one. */
  included_in?: string | null;
  /** "benchmarked" | "included" | "unable_to_benchmark" | "missing_price" */
  analysis_status?: string;
  /** Short customer-facing explanation for Included / Unable to Benchmark rows. */
  analysis_note?: string | null;
}

export interface LaborItem {
  item_name?: string;
  description?: string;
  labor_hours?: number;
  /**
   * True when labor_hours was missing/empty in the original data
   * and the system assumed labor_hours = 1 for calculations.
   */
  labor_hours_assumed_from_missing?: boolean;
  /**
   * True when hourly_rate was not provided in the original quote but
   * labor_total/total_price was, so the system calculated hourly_rate as
   * labor_total / labor_hours (with labor_hours possibly assumed as 1).
   */
  hourly_rate_assumed_from_total?: boolean;
  hourly_rate?: number;
  labor_total?: number;
  /** "per_hour" | "job_total" (no hours/rate printed — compared as a whole job, never as 1 hour) */
  pricing_basis?: string;
  analysis_status?: string;
  analysis_note?: string | null;
}

export interface FeesAndTaxesItem {
  item_name?: string;
  description?: string;
  fee_type?: string;
  amount?: number;
}

// Vendor info interface
export interface VendorInfo {
  name?: string;
  date?: string;
  location?: string;
  zip_code?: string;
  service_category?: string;
  /** Free-text description when service_category is OTHER */
  other_service_description?: string;
  contact_info?: string;
  license_number?: string;
}

// Quote totals interface
export interface QuoteTotals {
  subtotal: number;
  taxes_fees: number;
  grand_total: number;
  discount?: number;
  labor?: number;
  material?: number;
  // Additional transparency/diagnostic fields for grand total validation
  calculated_grand_total?: number; // System-calculated grand total from items
  vendor_grand_total?: number; // Grand total printed on the vendor's quote
  grand_total_mismatch_amount?: number; // Absolute difference between vendor and calculated totals
  has_grand_total_mismatch?: boolean; // Flag when there is a mismatch
  raw_vendor_market_total?: number; // Raw vendor market total using old logic (always unit_price * quantity, no fallback) for raw_price calculation
  /** Portion of `material` that is bundled goods + installation (cannot be split into material vs labor). */
  bundled_installed?: number;
  /** `material` minus `bundled_installed`. */
  material_excluding_bundled?: number;
  has_bundled_pricing?: boolean;
  /** Discount / credit rows moved out of the item lists into `discount` (traceability only). */
  discount_items?: { item_name: string; amount: number; source: string }[];
}

/** Quote vs invoice detection and document metadata (AI-extracted, backend-normalized). */
export interface DocumentInfo {
  document_type?: "quote" | "estimate" | "proposal" | "invoice" | "receipt" | "other" | "unknown" | string;
  document_number?: string | null;
  document_date?: string | null;
  completed_date?: string | null;
  due_date?: string | null;
  balance_due?: number | null;
  is_signed?: boolean | null;
}

// Transparency issues interface (ENHANCED)
export interface TransparencyIssues {
  missing_model_numbers?: string[];
  vague_descriptions: string[];
  missing_breakdowns?: string[];
  unclear_pricing?: string[];
  /** Tax % stated on quote does not match the printed tax dollar amount */
  tax_issue?: string[];
  missing_warranty_info?: string[];
  warranty_duration_insufficient?: string[]; // Warranty exists but less than 180 days
  date_issue?: string[];
  red_flags: string[];
}

// AI Analysis interfaces
export interface FairnessAnalysis {
  fairness_score: number; // 0-100
  verdict_label: string; // dynamic from fairness scale seeder
  color_code: string; // dynamic from fairness scale seeder
  price_comparison_summary?: string;
  savings_potential?: number; // Estimated savings if overpriced
}

export interface TransparencyAnalysis {
  transparency_score: number; // 0-100
  red_flags: string[] | any;
  missing_information: string[] | any;
  completeness_percentage: number; // How complete is the quote
  expected_variance_percentage?: number; // Expected variance percentage for hold state
}

// Report Summary for user-facing output
export interface ReportSummary {
  overall_verdict: string;
  key_findings: string[];
  recommendations: string[];
  total_items_analyzed: number;
  fair_items_count: number;
  overpriced_items_count: number;
  underpriced_items_count: number;
  excellent_items_count: number;
  estimated_market_value: number;
  potential_savings: number;
  trust_score: number; // 0-100 based on transparency and fairness
}

// Terms and Conditions extracted from quote
export interface TermsAndConditions {
  validity_period?: string; // e.g., "Valid for 15 days"
  payment_terms?: string; // e.g., "50% upfront, 50% on completion"
  included_services?: string[]; // What's included
  exclusions?: string[]; // What's not included
  warranty_terms?: string; // Warranty information
  other_conditions?: string[]; // Other T&Cs
}

// Notes and conditional conditions on the quote (excluded from main totals calculation)
export interface QuoteNotesAndConditions {
  /** General notes from the quote (e.g. "Notes:" section, bullet lists) */
  notes?: string[];
  /** Conditional pricing or requirements (e.g. "If X add $Y", surcharges, deposit, OT add-ons) */
  conditional_conditions?: string[];
}

export interface CustomerInfo {
  customer_name?: string;
  customer_location?: string;
  customer_zip_code?: string;
  customer_contact_info?: string;
}

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  collection: "processed_quotes",
})
export class ProcessedQuote extends Document {
  // Reference to original quote upload
  @Prop({ type: Types.ObjectId, ref: "QuoteUpload", required: true })
  quote_upload_id: Types.ObjectId;

  // User identification
  @Prop({ type: Types.ObjectId, required: false })
  uploader_id?: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(RoleEnum), required: true })
  uploader_role: RoleEnum;

  // Processing status
  @Prop({
    type: String,
    enum: ["processing", "completed", "failed", "hold"],
    default: "processing",
  })
  processing_status: "processing" | "completed" | "failed" | "hold";

  @Prop({ required: false })
  processing_error?: string;

  // Admin tracking for failed quotes
  @Prop({ type: Boolean, default: false })
  admin_read?: boolean;

  // Extracted and structured data
  @Prop({ type: Object, required: false })
  vendor_info?: VendorInfo;

  @Prop({ type: Object, required: false })
  customer_info?: CustomerInfo;

  @Prop({ type: [Object], required: false })
  line_items?: LineItem[];

  @Prop({ type: [Object], required: false })
  labor_items?: LaborItem[];

  @Prop({ type: [Object], required: false })
  fees_and_taxes_items?: FeesAndTaxesItem[];

  @Prop({ type: Object, required: false })
  quote_totals?: QuoteTotals;

  @Prop({ type: Object, required: false })
  transparency_issues?: TransparencyIssues;

  // Terms and Conditions
  @Prop({ type: Object, required: false })
  terms_and_conditions?: TermsAndConditions;

  // Notes and conditional conditions (separate section, not included in main calculation)
  @Prop({ type: Object, required: false })
  notes_and_conditions?: QuoteNotesAndConditions;

  // Quote vs invoice detection (additive; older documents do not have it)
  @Prop({ type: Object, required: false })
  document_info?: DocumentInfo;

  // Audit trail: model, prompt versions and the exact benchmarks used.
  @Prop({ type: Object, required: false })
  analysis_meta?: Record<string, any>;

  // Raw AI output for audits / regression replays. Excluded from queries by
  // default (select: false) so it is never sent to clients by accident.
  @Prop({ type: Object, required: false, select: false })
  ai_raw_responses?: Record<string, any>;

  // AI Analysis results
  @Prop({ type: Object, required: false })
  fairness_analysis?: FairnessAnalysis;

  @Prop({ type: Object, required: false })
  transparency_analysis?: TransparencyAnalysis;

  // Report Summary (for user-facing output)
  @Prop({ type: Object, required: false })
  report_summary?: ReportSummary;

  // Raw extracted text for reference
  @Prop({ required: false })
  raw_extracted_text?: string;

  // Processing metadata
  @Prop({ required: false })
  ocr_confidence_score?: number;

  @Prop({ required: false })
  processing_duration_ms?: number;

  @Prop({ required: false })
  openai_model_used?: string;

  @Prop({
    type: String,
    enum: ["openai", "gemini"],
    required: false,
  })
  ai_service_used?: "openai" | "gemini";

  @Prop({ required: false })
  report_location?: string;

  @Prop({ type: Boolean, required: false, default: false })
  market_value_warning?: boolean;

  @Prop({ type: Boolean, required: false, default: false })
  has_missing_unit_prices?: boolean;

  /** Web-search grounding references used for market benchmark pass (Gemini). */
  @Prop({ type: Object, required: false })
  market_pricing_grounding?: {
    sources?: { uri?: string; title?: string; domain?: string }[];
    web_search_queries?: string[];
  };

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const ProcessedQuoteSchema =
  SchemaFactory.createForClass(ProcessedQuote);

// Indexes for better query performance
ProcessedQuoteSchema.index({ quote_upload_id: 1 });
ProcessedQuoteSchema.index({ uploader_id: 1, created_at: -1 });
ProcessedQuoteSchema.index({ processing_status: 1 });
ProcessedQuoteSchema.index({ processing_status: 1, admin_read: 1 }); // For failed quotes tracking
ProcessedQuoteSchema.index({ created_at: -1 });
