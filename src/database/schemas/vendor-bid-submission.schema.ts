import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type VendorBidSubmissionDocument = VendorBidSubmission & Document;

export enum VendorBidStatus {
  PENDING = "pending",
  APPROVED = "approved",
  REJECTED = "rejected",
  CLOSED = "closed",
  CANCELLED = "cancelled",
}

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  collection: "vendor_bid_submissions",
})
export class VendorBidSubmission extends Document {
  // Reference to the invite bid
  @Prop({ type: Types.ObjectId, ref: "InviteBid", required: true })
  invite_bid_id: Types.ObjectId;

  // Vendor information
  @Prop({ type: Types.ObjectId, ref: "Vendor", required: true })
  vendor_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  vendor_user_id: Types.ObjectId;

  // Reference to the customer who created the invite
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  customer_id: Types.ObjectId;

  // Quote file reference (required - same as old flow)
  @Prop({ type: Types.ObjectId, ref: "QuoteUpload", required: false })
  quote_upload_id: Types.ObjectId;

  // Processed quote reference (after processing)
  @Prop({ type: Types.ObjectId, ref: "ProcessedQuote" })
  processed_quote_id?: Types.ObjectId;

  // Message from vendor to customer
  @Prop({ type: String })
  message_to_customer?: string;

  // Status of the bid submission
  @Prop({
    type: String,
    enum: Object.values(VendorBidStatus),
    default: VendorBidStatus.PENDING,
  })
  status: VendorBidStatus;

  @Prop({
    type: String,
    enum: ["not_required", "authorized", "captured", "failed"],
    default: "not_required",
  })
  customer_payment_status?:
    | "not_required"
    | "authorized"
    | "captured"
    | "failed";

  @Prop({
    type: String,
    enum: ["not_required", "authorized", "captured", "failed"],
    default: "not_required",
  })
  vendor_payment_status?: "not_required" | "authorized" | "captured" | "failed";

  @Prop()
  customer_payment_intent_id?: string;

  @Prop()
  vendor_payment_intent_id?: string;

  @Prop()
  customer_payment_error_code?: string;

  @Prop()
  customer_payment_error_message?: string;

  @Prop()
  vendor_payment_error_code?: string;

  @Prop()
  vendor_payment_error_message?: string;

  @Prop({ type: Date })
  vendor_payment_issue_resolved_at?: Date;

  @Prop({ type: Object })
  payment_summary?: {
    currency?: string;
    original_total_cents?: number;
    vendor_total_cents?: number;
    savings_cents?: number;
    customer_fee_cents?: number;
    vendor_fee_cents?: number;
  };

  // Track if customer has viewed this bid
  @Prop({ type: Boolean, default: false })
  customer_viewed: boolean;

  @Prop({ type: Date })
  customer_viewed_at?: Date;

  // Service category from the invite bid (for quick reference)
  @Prop({ type: String, required: true })
  service_category: string;

  // Zip code from the invite bid (for quick reference)
  @Prop({ type: String, required: true })
  zip_code: string;

  // Item prices submitted by vendor (array of { item_index: number, unit_price: number })
  @Prop({ type: [Object], required: false })
  item_prices?: Array<{
    item_index: number;
    unit_price: number;
  }>;

  // Labor item prices submitted by vendor (array of { labor_item_index: number, unit_price: number })
  @Prop({ type: [Object], required: false })
  labor_item_prices?: Array<{
    labor_item_index: number;
    unit_price: number;
  }>;

  // Tax/permit/fee amounts submitted by vendor for existing fees_and_taxes_items
  @Prop({ type: [Object], required: false })
  fee_item_prices?: Array<{
    fee_item_index: number;
    amount: number;
  }>;

  // Additional tax/permit/fee rows the vendor adds that were not on the original quote
  @Prop({ type: [Object], required: false })
  additional_fees_and_taxes_items?: Array<{
    item_name?: string;
    description?: string;
    fee_type?: string;
    amount?: number;
  }>;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const VendorBidSubmissionSchema =
  SchemaFactory.createForClass(VendorBidSubmission);

// Indexes for efficient querying
VendorBidSubmissionSchema.index({ invite_bid_id: 1 });
VendorBidSubmissionSchema.index({ vendor_id: 1 });
VendorBidSubmissionSchema.index({ vendor_user_id: 1 });
VendorBidSubmissionSchema.index({ customer_id: 1 });
VendorBidSubmissionSchema.index({ quote_upload_id: 1 });
VendorBidSubmissionSchema.index({ processed_quote_id: 1 });
VendorBidSubmissionSchema.index({ status: 1 });
VendorBidSubmissionSchema.index({ created_at: -1 });
VendorBidSubmissionSchema.index(
  { invite_bid_id: 1, vendor_user_id: 1 },
  { unique: true }
);
