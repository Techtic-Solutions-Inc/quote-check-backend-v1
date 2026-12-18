import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";
import {
  AdminEmailAudienceEnum,
  AdminEmailCampaignStatusEnum,
} from "../../common/constants/admin-email.constant";

export type AdminEmailCampaignDocument = AdminEmailCampaign & Document;

@Schema({ _id: true })
export class AdminEmailAttachment {
  _id: Types.ObjectId;

  @Prop({ required: true })
  file_name: string;

  @Prop({ required: true })
  mime_type: string;

  @Prop({ required: true })
  size: number;

  /** Private storage key (object storage in production, local disk in development). */
  @Prop({ required: true })
  storage_key: string;
}

export const AdminEmailAttachmentSchema = SchemaFactory.createForClass(
  AdminEmailAttachment,
);

@Schema({
  collection: "admin_email_campaigns",
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class AdminEmailCampaign extends Document {
  @Prop({ required: true, trim: true })
  subject: string;

  /** Sanitized HTML; this is what gets sent. */
  @Prop({ required: true })
  html_body: string;

  @Prop({ type: String, enum: AdminEmailAudienceEnum, required: true })
  audience: AdminEmailAudienceEnum;

  @Prop({ type: [AdminEmailAttachmentSchema], default: [] })
  attachments: AdminEmailAttachment[];

  @Prop({
    type: String,
    enum: AdminEmailCampaignStatusEnum,
    default: AdminEmailCampaignStatusEnum.QUEUED,
  })
  status: AdminEmailCampaignStatusEnum;

  @Prop({ required: true, default: 0 })
  total_recipients: number;

  @Prop({ type: Types.ObjectId, ref: "User", required: true })
  created_by: Types.ObjectId;

  @Prop()
  created_by_email?: string;

  @Prop()
  started_at?: Date;

  @Prop()
  completed_at?: Date;

  @Prop()
  error_message?: string;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const AdminEmailCampaignSchema =
  SchemaFactory.createForClass(AdminEmailCampaign);

AdminEmailCampaignSchema.index({ created_at: -1 });
AdminEmailCampaignSchema.index({ status: 1 });
