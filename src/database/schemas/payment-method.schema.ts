import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { Document, Types } from "mongoose";

export type PaymentMethodDocument = PaymentMethod & Document;

@Schema({
  timestamps: {
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
})
export class PaymentMethod extends Document {
  @Prop({ required: true, index: true })
  stripe_payment_method_id: string;

  @Prop({ type: Types.ObjectId, ref: "User", required: true, index: true })
  user_id: Types.ObjectId;

  @Prop({ required: true, index: true })
  stripe_customer_id: string;

  @Prop({
    required: true,
    enum: ["card", "bank_account", "sepa_debit", "us_bank_account"],
  })
  type: string;

  @Prop({ default: false })
  is_default: boolean;

  // Card details
  @Prop({ type: Object })
  card?: {
    brand: string; // visa, mastercard, amex, etc.
    last4: string; // Last 4 digits
    exp_month: number; // 1-12
    exp_year: number; // 2025, 2026, etc.
    fingerprint: string; // Unique identifier for the card
    funding: string; // credit, debit, prepaid, unknown
    country: string; // Two-letter country code
  };

  // Bank account details (if applicable)
  @Prop({ type: Object })
  bank_account?: {
    bank_name: string;
    last4: string;
    account_holder_type: string; // individual, company
    account_type: string; // checking, savings
    routing_number: string;
    country: string;
  };

  // Billing details
  @Prop({ type: Object })
  billing_details?: {
    name?: string;
    email?: string;
    phone?: string;
    address?: {
      line1?: string;
      line2?: string;
      city?: string;
      state?: string;
      postal_code?: string;
      country?: string;
    };
  };

  @Prop()
  stripe_created_at?: Date; // When it was created in Stripe

  @Prop({ default: true })
  is_active: boolean; // Soft delete flag

  @Prop()
  deleted_at?: Date;

  readonly created_at?: Date;
  readonly updated_at?: Date;
}

export const PaymentMethodSchema = SchemaFactory.createForClass(PaymentMethod);

// Indexes for performance
PaymentMethodSchema.index({ user_id: 1, is_default: 1 });
PaymentMethodSchema.index({ user_id: 1, is_active: 1 });
PaymentMethodSchema.index({ stripe_payment_method_id: 1 }, { unique: true });
PaymentMethodSchema.index({ stripe_customer_id: 1 });
PaymentMethodSchema.index({ "card.exp_year": 1, "card.exp_month": 1 }); // For expiring card checks
