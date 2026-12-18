import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import { User } from "./user.schema";

export type AdminNotificationPreferencesDocument =
  AdminNotificationPreferences & Document;

@Schema({
  collection: "admin_notification_preferences",
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class AdminNotificationPreferences extends Document {
  @Prop({ required: true, unique: true, ref: User.name })
  admin_id: Types.ObjectId;

  @Prop({
    type: {
      send_email_enabled: { type: Boolean, default: false },
      customer_registration: { type: Boolean, default: false },
      vendor_registration: { type: Boolean, default: false },
      successful_payment: { type: Boolean, default: false },
      payment_failure: { type: Boolean, default: false },
      high_volume_quote_upload: { type: Boolean, default: false },
      ai_analysis_failure: { type: Boolean, default: false },
    },
    default: {
      send_email_enabled: false,
      customer_registration: false,
      vendor_registration: false,
      successful_payment: false,
      payment_failure: false,
      high_volume_quote_upload: false,
      ai_analysis_failure: false,
    },
    _id: false, // Prevent nested _id field
  })
  notification_preferences: {
    send_email_enabled: boolean; // Master toggle for all email notifications
    customer_registration: boolean; // Only works when send_email_enabled is true
    vendor_registration: boolean; // Only works when send_email_enabled is true
    successful_payment: boolean; // Only works when send_email_enabled is true
    payment_failure: boolean; // Only works when send_email_enabled is true
    high_volume_quote_upload: boolean; // Only works when send_email_enabled is true
    ai_analysis_failure: boolean; // Only works when send_email_enabled is true
  };

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const AdminNotificationPreferencesSchema = SchemaFactory.createForClass(
  AdminNotificationPreferences
);

// Indexes
AdminNotificationPreferencesSchema.index({ admin_id: 1 }, { unique: true });
