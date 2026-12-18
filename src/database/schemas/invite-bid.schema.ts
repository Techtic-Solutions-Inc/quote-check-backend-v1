import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type InviteBidDocument = InviteBid &
  Document & {
    message?: string;
  };

export enum InviteBidStatus {
  PENDING = "pending",
  ACTIVE = "active",
  CLOSED = "closed",
  CANCELLED = "cancelled",
}

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  collection: "invite_bids",
})
export class InviteBid extends Document {
  // Customer who created the invite
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  customer_id: Types.ObjectId;

  // Service information
  @Prop({ type: String, required: true })
  service_category: string;

  /** Free-text description when service_category is OTHER */
  @Prop({ type: String, required: false })
  other_service_description?: string;

  // Location information
  @Prop({ type: String, required: true })
  zip_code: string;

  // Status
  @Prop({
    type: String,
    enum: Object.values(InviteBidStatus),
    default: InviteBidStatus.ACTIVE,
  })
  status: InviteBidStatus;

  // Total vendors invited
  @Prop({ type: Number, default: 0 })
  total_vendors_invited: number;

  // Total vendors who viewed
  @Prop({ type: Number, default: 0 })
  total_vendors_viewed: number;

  // Total vendors who responded
  @Prop({ type: Number, default: 0 })
  total_vendors_responded: number;

  // Required references to quote upload and processed quote
  @Prop({ type: Types.ObjectId, ref: "QuoteUpload", required: true })
  quote_upload_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "ProcessedQuote", required: true })
  processed_quote_id: Types.ObjectId;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const InviteBidSchema = SchemaFactory.createForClass(InviteBid);

// Indexes for efficient querying
InviteBidSchema.index({ customer_id: 1, created_at: -1 });
InviteBidSchema.index({ zip_code: 1 });
InviteBidSchema.index({ service_category: 1 });
InviteBidSchema.index({ status: 1 });
InviteBidSchema.index({ created_at: -1 });
InviteBidSchema.index({ processed_quote_id: 1 });
InviteBidSchema.index({ quote_upload_id: 1 });
