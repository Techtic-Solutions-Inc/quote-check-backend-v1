import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import {
  AdminEmailDeliveryStatusEnum,
  AdminEmailSendStatusEnum,
} from "../../common/constants/admin-email.constant";

export type AdminEmailRecipientDocument = AdminEmailRecipient & Document;

/** One row per recipient of an admin email campaign. */
@Schema({
  collection: "admin_email_recipients",
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class AdminEmailRecipient extends Document {
  @Prop({ type: Types.ObjectId, ref: "AdminEmailCampaign", required: true })
  campaign_id: Types.ObjectId;

  /** Not set for custom recipients (CUSTOM_EMAILS audience). */
  @Prop({ type: Types.ObjectId, ref: "User" })
  user_id?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "Vendor" })
  vendor_id?: Types.ObjectId;

  @Prop({ required: true, lowercase: true, trim: true })
  email: string;

  @Prop()
  name?: string;

  @Prop()
  business_name?: string;

  // --- Sending (our side) ---
  @Prop({
    type: String,
    enum: AdminEmailSendStatusEnum,
    default: AdminEmailSendStatusEnum.QUEUED,
  })
  send_status: AdminEmailSendStatusEnum;

  @Prop({ default: 0 })
  send_attempts: number;

  @Prop()
  send_error?: string;

  @Prop()
  sent_at?: Date;

  /** Message-ID of the SMTP message we handed to SendGrid. */
  @Prop()
  smtp_message_id?: string;

  // --- Delivery / engagement (SendGrid Event Webhook) ---
  @Prop()
  sg_message_id?: string;

  @Prop({
    type: String,
    enum: AdminEmailDeliveryStatusEnum,
    default: AdminEmailDeliveryStatusEnum.PENDING,
  })
  delivery_status: AdminEmailDeliveryStatusEnum;

  @Prop()
  delivery_reason?: string;

  @Prop()
  bounce_classification?: string;

  @Prop()
  delivered_at?: Date;

  @Prop()
  bounced_at?: Date;

  @Prop({ default: false })
  opened: boolean;

  @Prop({ default: 0 })
  open_count: number;

  /** Opens SendGrid flagged as automatic (e.g. Apple Mail Privacy Protection). */
  @Prop({ default: 0 })
  machine_open_count: number;

  @Prop()
  first_opened_at?: Date;

  @Prop()
  last_opened_at?: Date;

  @Prop({ default: 0 })
  click_count: number;

  @Prop()
  last_clicked_at?: Date;

  @Prop({ default: false })
  spam_reported: boolean;

  @Prop()
  last_event_at?: Date;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const AdminEmailRecipientSchema =
  SchemaFactory.createForClass(AdminEmailRecipient);

AdminEmailRecipientSchema.index({ campaign_id: 1, email: 1 }, { unique: true });
AdminEmailRecipientSchema.index({ campaign_id: 1, send_status: 1 });
AdminEmailRecipientSchema.index({ campaign_id: 1, delivery_status: 1 });
AdminEmailRecipientSchema.index({ user_id: 1 });
