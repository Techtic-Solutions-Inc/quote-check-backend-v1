import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type SubscriptionHistoryDocument = SubscriptionHistory & Document;

export enum SubscriptionEventType {
  CREATED = "created",
  UPDATED = "updated",
  CANCELLED = "cancelled",
  RENEWED = "renewed",
  UPGRADED = "upgraded",
  DOWNGRADED = "downgraded",
  PAUSED = "paused",
  RESUMED = "resumed",
  EXPIRED = "expired",
  FAILED = "failed",
  REFUNDED = "refunded",
  STATUS_CHANGED = "status_changed",
  PLAN_CHANGED = "plan_changed",
  PRICE_CHANGED = "price_changed",
  PERIOD_CHANGED = "period_changed",
}

@Schema({
  collection: "subscription_history",
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class SubscriptionHistory {
  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  user_id: Types.ObjectId;

  @Prop({ type: String, required: true })
  subscription_id: string;

  @Prop({ type: String, enum: SubscriptionEventType, required: true })
  event_type: SubscriptionEventType;

  @Prop({ type: String, required: true })
  description: string;

  @Prop({ type: Object })
  previous_data?: {
    status?: string;
    plan_type?: string;
    price?: number;
    currency?: string;
    current_period_start?: string;
    current_period_end?: string;
    cancel_at_period_end?: boolean;
    [key: string]: any;
  };

  @Prop({ type: Object })
  new_data?: {
    status?: string;
    plan_type?: string;
    price?: number;
    currency?: string;
    current_period_start?: string;
    current_period_end?: string;
    cancel_at_period_end?: boolean;
    [key: string]: any;
  };

  @Prop({ type: String })
  reason?: string;

  @Prop({ type: String })
  admin_notes?: string;

  @Prop({ type: Types.ObjectId, ref: "User" })
  performed_by?: Types.ObjectId; // Admin or system user who performed the action

  @Prop({ type: String })
  ip_address?: string;

  @Prop({ type: String })
  user_agent?: string;

  @Prop({ type: Object })
  metadata?: {
    payment_method?: string;
    invoice_id?: string;
    webhook_id?: string;
    external_reference?: string;
    [key: string]: any;
  };

  @Prop({ type: Date, default: Date.now })
  event_timestamp: Date;

  @Prop({ type: Date })
  created_at: Date;

  @Prop({ type: Date })
  updated_at: Date;
}

export const SubscriptionHistorySchema =
  SchemaFactory.createForClass(SubscriptionHistory);

// Create indexes for better query performance
SubscriptionHistorySchema.index({ user_id: 1, event_timestamp: -1 });
SubscriptionHistorySchema.index({ subscription_id: 1, event_timestamp: -1 });
SubscriptionHistorySchema.index({ event_type: 1, event_timestamp: -1 });
SubscriptionHistorySchema.index({ performed_by: 1, event_timestamp: -1 });
SubscriptionHistorySchema.index({ created_at: -1 });
