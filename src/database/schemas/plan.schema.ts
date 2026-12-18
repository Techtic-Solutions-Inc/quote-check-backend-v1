import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Schema as MongooseSchema, Document } from "mongoose";
import { PlanStatusEnum } from "../../common/constants/plan-status.constant";

@Schema({
  collection: "plans",
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class Plan {
  @Prop({ type: String, required: true })
  name: string;

  @Prop({ type: String })
  description: string;

  @Prop({ type: String })
  product_id: string;

  @Prop({ type: String })
  price_id: string;

  @Prop({ type: String })
  recurring_interval: string;

  @Prop({ type: Number })
  unit_amount: number;

  @Prop({ type: String })
  unit_amount_decimal: string;

  @Prop({ type: String })
  billing_scheme: string;

  @Prop({ type: String })
  currency: string;

  // For customer plans: Number of quote uploads they can process (use -1 for unlimited)
  @Prop({ type: Number, default: 0 })
  quote_uploads_count: number;

  // For vendor plans only: Number of quotes they can submit to leads per month (use -1 for unlimited)
  @Prop({ type: Number, default: 0 })
  vendor_quote_submissions_count: number;

  @Prop({ type: String })
  type: string;

  @Prop({ type: [String], default: [] })
  bullet_points: string[];

  @Prop({
    type: String,
    enum: PlanStatusEnum,
    default: PlanStatusEnum.ACTIVE,
  })
  status: PlanStatusEnum;

  // Array to store historical plan details for existing subscribers.
  // Not loaded by default (select: false): nothing reads it, and old data
  // made some plan documents several MB, which slowed every plan query.
  // Writes ($push) still work; read it with .select("+historical_details").
  @Prop({ type: [Object], default: [], select: false })
  historical_details: Array<{
    name: string;
    description: string;
    product_id: string;
    price_id: string;
    recurring_interval: string;
    unit_amount: number;
    unit_amount_decimal: string;
    billing_scheme: string;
    currency: string;
    quote_uploads_count: number;
    vendor_quote_submissions_count: number;
    type: string;
    bullet_points: string[];
    status: string;
    saved_at: Date;
    reason: string;
  }>;
}

export const PlanSchema = SchemaFactory.createForClass(Plan);

// Add compound unique index to prevent duplicate plans
// Same unit_amount + type combination should be unique among ACTIVE plans (e.g., only one $0 customer plan).
// Inactive plans are kept for existing subscribers after a price change and must not block reusing a price.
PlanSchema.index(
  { unit_amount: 1, type: 1 },
  { unique: true, partialFilterExpression: { status: PlanStatusEnum.ACTIVE } }
);

export type PlanDocument = Plan & Document;
export const PLAN_MODEL = Plan.name;
