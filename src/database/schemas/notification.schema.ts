import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type NotificationDocument = Notification & Document;

export enum NotificationType {
  NEW_VENDOR_REGISTRATION = "new_vendor_registration",
  NEW_CUSTOMER_REGISTRATION = "new_customer_registration",
  FAILED_PAYMENT = "failed_payment",
  SUBSCRIPTION_UPGRADE = "subscription_upgrade",
  SUBSCRIPTION_DOWNGRADE = "subscription_downgrade",
  SUBSCRIPTION_CANCELLED = "subscription_cancelled",
  HIGH_VOLUME_QUOTE_UPLOAD = "high_volume_quote_upload",
  AI_ANALYSIS_FAILURE = "ai_analysis_failure",
  VENDOR_APPROVED = "vendor_approved",
  VENDOR_REJECTED = "vendor_rejected",
  VENDOR_INFO_REQUESTED = "vendor_info_requested",
  NEW_LEAD = "new_lead",
  NEW_BID = "new_bid",
  BID_APPROVED = "bid_approved",
}

export enum NotificationPriority {
  LOW = "low",
  MEDIUM = "medium",
  HIGH = "high",
  CRITICAL = "critical",
}

@Schema({
  collection: "notifications",
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class Notification {
  @Prop({ type: String, enum: NotificationType, required: true })
  notification_type: NotificationType;

  @Prop({ type: Date, default: Date.now, required: true })
  event_timestamp: Date;

  @Prop({ type: Types.ObjectId, required: false })
  related_entity_id?: Types.ObjectId;

  @Prop({ type: String, required: false })
  related_entity_type?: string;

  @Prop({ type: String, required: true })
  message: string;

  @Prop({
    type: String,
    enum: NotificationPriority,
    default: NotificationPriority.MEDIUM,
  })
  priority_level: NotificationPriority;

  @Prop({ type: String, required: false })
  link_to_action?: string;

  @Prop({ type: Boolean, default: false })
  is_read: boolean;

  @Prop({ type: Date })
  read_at?: Date;

  @Prop({ type: Types.ObjectId, ref: "User" })
  read_by?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "User", required: false })
  recipient_id?: Types.ObjectId;

  @Prop({ type: Object })
  metadata?: {
    user_email?: string;
    user_name?: string;
    vendor_name?: string;
    quote_id?: string;
    subscription_id?: string;
    payment_intent_id?: string;
    amount?: number;
    currency?: string;
    plan_name?: string;
    error_message?: string;
    upload_count?: number;
    time_period?: string;
    [key: string]: any;
  };

  @Prop({ type: Boolean, default: false })
  is_deleted: boolean;

  @Prop({ type: Date })
  deleted_at?: Date;

  @Prop({ type: Date })
  created_at: Date;

  @Prop({ type: Date })
  updated_at: Date;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);

// Create indexes for better query performance
NotificationSchema.index({ notification_type: 1, created_at: -1 });
NotificationSchema.index({ priority_level: 1, created_at: -1 });
NotificationSchema.index({ is_read: 1, created_at: -1 });
NotificationSchema.index({ related_entity_id: 1 });
NotificationSchema.index({ event_timestamp: -1 });
NotificationSchema.index({ is_deleted: 1, created_at: -1 });
NotificationSchema.index({ is_read: 1, is_deleted: 1, created_at: -1 });
NotificationSchema.index({ recipient_id: 1, is_deleted: 1, created_at: -1 });
NotificationSchema.index({ recipient_id: 1, is_read: 1, is_deleted: 1 });
