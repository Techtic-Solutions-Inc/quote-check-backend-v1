import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document } from "mongoose";

export type MarketPricingCacheDocument = MarketPricingCache & Document;

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  collection: "market_pricing_cache",
})
export class MarketPricingCache {
  @Prop({ type: String, required: true, unique: true, index: true })
  fingerprint: string;

  @Prop({ type: String, required: true })
  model: string;

  @Prop({ type: String, required: true })
  prompt_version: string;

  @Prop({ type: String, required: false })
  service_category?: string;

  @Prop({ type: String, required: false })
  report_location?: string;

  /** Original upload file name (or last path segment of file URL) for DB inspection. */
  @Prop({ type: String, required: false })
  file_name?: string;

  @Prop({ type: [Object], required: true, default: [] })
  line_item_market_pricing: any[];

  @Prop({ type: [Object], required: true, default: [] })
  labor_market_pricing: any[];

  @Prop({ type: String, required: false, default: "base+websearch" })
  pricing_source?: string;

  /** URLs + titles from Gemini Google Search grounding (when available). */
  @Prop({ type: Object, required: false })
  market_pricing_grounding?: {
    sources?: { uri?: string; title?: string; domain?: string }[];
    web_search_queries?: string[];
  };

  @Prop({ type: Date, required: true, index: true })
  expires_at: Date;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const MarketPricingCacheSchema =
  SchemaFactory.createForClass(MarketPricingCache);

MarketPricingCacheSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });
