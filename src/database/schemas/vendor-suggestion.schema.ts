import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type VendorSuggestionDocument = VendorSuggestion & Document;

export enum VendorSourceEnum {
  DATABASE = "database",
  GOOGLE_MAPS = "google_maps",
}

// Vendor location information
@Schema({ _id: false })
export class VendorLocation {
  @Prop({ type: String })
  address: string;

  @Prop({ type: String })
  city?: string;

  @Prop({ type: String })
  state?: string;

  @Prop({ type: String, required: true })
  zip_code: string;

  @Prop({ type: Number })
  latitude?: number;

  @Prop({ type: Number })
  longitude?: number;

  @Prop({ type: Number }) // Distance in miles from customer
  distance?: number;
}

const VendorLocationSchema = SchemaFactory.createForClass(VendorLocation);

// Vendor contact information
@Schema({ _id: false })
export class VendorContactInfo {
  @Prop({ type: String })
  phone?: string;

  @Prop({ type: String })
  email?: string;

  @Prop({ type: String })
  website?: string;
}

const VendorContactInfoSchema = SchemaFactory.createForClass(VendorContactInfo);

// Suggested vendor details
@Schema({ _id: false })
export class SuggestedVendorDetails {
  @Prop({ type: String, required: true })
  business_name: string;

  @Prop({ type: VendorLocationSchema, required: true })
  location: VendorLocation;

  @Prop({ type: VendorContactInfoSchema })
  contact_info?: VendorContactInfo;

  @Prop({ type: [String] })
  service_categories: string[];

  @Prop({ type: Number, default: 0 })
  rating?: number;

  @Prop({ type: Number, default: 0 })
  total_reviews?: number;

  @Prop({ type: String })
  google_place_id?: string; // For Google Maps vendors

  @Prop({ type: String })
  business_license_number?: string; // For database vendors
}

const SuggestedVendorDetailsSchema = SchemaFactory.createForClass(
  SuggestedVendorDetails
);

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  collection: "vendor_suggestions",
})
export class VendorSuggestion extends Document {
  // Reference to the original quote upload
  @Prop({ type: Types.ObjectId, ref: "QuoteUpload", required: true })
  quote_id: Types.ObjectId;

  // Reference to the processed quote
  @Prop({ type: Types.ObjectId, ref: "ProcessedQuote", required: true })
  processed_quote_id: Types.ObjectId;

  // Reference to the customer who requested suggestions
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  customer_id: Types.ObjectId;

  // Reference to vendor in our database (if source is DATABASE)
  @Prop({ type: Types.ObjectId, ref: "Vendor" })
  vendor_id?: Types.ObjectId;

  // Source of the vendor suggestion
  @Prop({
    type: String,
    enum: Object.values(VendorSourceEnum),
    required: true,
  })
  source: VendorSourceEnum;

  // Service category for which suggestion was made
  @Prop({ type: String, required: true })
  service_category: string;

  // Customer's zip code used for search
  @Prop({ type: String, required: true })
  customer_zip_code: string;

  // Suggested vendor details
  @Prop({ type: SuggestedVendorDetailsSchema, required: true })
  vendor_details: SuggestedVendorDetails;

  // Whether this suggestion was selected/contacted by customer
  @Prop({ type: Boolean, default: false })
  is_contacted?: boolean;

  // Fairness score of the quote (for reference)
  @Prop({ type: Number })
  quote_fairness_score?: number;

  // Customer's subscription type at time of suggestion
  @Prop({ type: String })
  customer_subscription_type?: string;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const VendorSuggestionSchema =
  SchemaFactory.createForClass(VendorSuggestion);

// Indexes for efficient querying
VendorSuggestionSchema.index({ quote_id: 1 });
VendorSuggestionSchema.index({ processed_quote_id: 1 });
VendorSuggestionSchema.index({ customer_id: 1 });
VendorSuggestionSchema.index({ vendor_id: 1 });
VendorSuggestionSchema.index({ source: 1 });
VendorSuggestionSchema.index({ service_category: 1 });
VendorSuggestionSchema.index({ customer_zip_code: 1 });
VendorSuggestionSchema.index({ created_at: -1 });
