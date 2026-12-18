import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type AdminEmailEventDocument = AdminEmailEvent & Document;

/**
 * One row per SendGrid webhook event for an admin email.
 * The unique sg_event_id makes a retried or replayed webhook a no-op.
 */
@Schema({
  collection: "admin_email_events",
  timestamps: { createdAt: "created_at", updatedAt: false },
})
export class AdminEmailEvent extends Document {
  @Prop({ required: true })
  sg_event_id: string;

  @Prop({ type: Types.ObjectId, ref: "AdminEmailCampaign", required: true })
  campaign_id: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: "AdminEmailRecipient", required: true })
  recipient_id: Types.ObjectId;

  @Prop({ required: true })
  event: string;

  @Prop({ required: true })
  email: string;

  @Prop({ required: true })
  occurred_at: Date;

  @Prop()
  sg_message_id?: string;

  /** bounce: "bounce" | "blocked" */
  @Prop()
  type?: string;

  @Prop()
  reason?: string;

  @Prop()
  bounce_classification?: string;

  @Prop()
  sg_machine_open?: boolean;

  @Prop()
  url?: string;

  /** False until the recipient row has been updated from this event. */
  @Prop({ default: false })
  applied: boolean;

  readonly created_at?: Date;
}

export const AdminEmailEventSchema =
  SchemaFactory.createForClass(AdminEmailEvent);

AdminEmailEventSchema.index({ sg_event_id: 1 }, { unique: true });
AdminEmailEventSchema.index({ recipient_id: 1, occurred_at: 1 });
AdminEmailEventSchema.index({ campaign_id: 1, event: 1 });
