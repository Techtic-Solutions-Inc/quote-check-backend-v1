import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Schema as MongooseSchema } from "mongoose";

// Sub-document schema for scheduled downgrade
@Schema({ _id: false })
export class ScheduledDowngrade {
  @Prop({ type: String })
  price_id: string;

  @Prop({ type: String })
  type: string;

  @Prop({ type: String })
  name: string;

  @Prop({ type: Boolean })
  scheduled_at_period_end?: boolean;

  // If true, downgrade was enforced by admin (user cannot cancel)
  @Prop({ type: Boolean, default: false })
  enforced_by_admin?: boolean;
}

const ScheduledDowngradeSchema =
  SchemaFactory.createForClass(ScheduledDowngrade);

@Schema({
  collection: "subscriptions",
  timestamps: {
    createdAt: "created_at", // UTC timestamp
    updatedAt: "updated_at", // UTC timestamp
  },
})
export class Subscription {
  @Prop({ type: String })
  sub_id: string;

  @Prop({ type: String })
  collection_method: string;

  @Prop({ type: String })
  currency: string;

  @Prop({ type: String })
  current_period_end: string; // UTC timestamp

  @Prop({ type: String })
  current_period_start: string; // UTC timestamp

  @Prop({ type: String })
  customer_id: string;

  @Prop({ type: String })
  price_id: string;

  @Prop({ type: String })
  latest_invoice: string;

  @Prop({ type: String })
  status: string;

  @Prop({ type: String })
  start_date: string; // UTC timestamp

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "User" })
  user_id: MongooseSchema.Types.ObjectId;

  @Prop({ type: String })
  type: string;

  @Prop({ type: Number })
  price: number;

  @Prop({ type: Boolean })
  cancel_at_period_end: boolean;

  @Prop({ type: String })
  subscription_item_id: string;

  @Prop({ type: ScheduledDowngradeSchema, default: null })
  scheduled_downgrade?: ScheduledDowngrade;

  @Prop({ type: Boolean, default: false })
  subscription_expired_flag?: boolean;

  @Prop({ type: Date })
  subscription_expired_flag_set_at?: Date;
}

export const SubscriptionSchema = SchemaFactory.createForClass(Subscription);

// Add unique index on sub_id to prevent duplicate subscriptions
SubscriptionSchema.index({ sub_id: 1 }, { unique: true });

// Add compound index for efficient queries
SubscriptionSchema.index({ user_id: 1, status: 1 });
SubscriptionSchema.index({ user_id: 1, price_id: 1 });

export type SubscriptionDocument = Subscription &
  Document & {
    created_at: Date;
    updated_at: Date;
  };
export const SUBSCRIPTION_MODEL = Subscription.name;
