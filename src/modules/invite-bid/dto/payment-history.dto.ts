import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsString, IsOptional, IsMongoId } from "class-validator";

// Query DTO for payment history
export class PaymentHistoryQueryDto {
  @ApiProperty({
    description: "Quote upload ID to get payment history for",
    example: "69577ad23352e6ce5935b8da",
  })
  @IsMongoId()
  quote_upload_id: string;
}

// Payment Intent Details from Stripe
export class PaymentIntentDetailsDto {
  @ApiProperty({
    description: "Payment Intent ID from Stripe",
    example: "pi_1234567890",
  })
  payment_intent_id: string;

  @ApiProperty({
    description: "Payment Intent status from Stripe",
    example: "succeeded",
    enum: [
      "requires_payment_method",
      "requires_confirmation",
      "requires_action",
      "processing",
      "requires_capture",
      "canceled",
      "succeeded",
    ],
  })
  status: string;

  @ApiProperty({
    description: "Amount in cents",
    example: 10000,
  })
  amount: number;

  @ApiProperty({
    description: "Currency",
    example: "usd",
  })
  currency: string;

  @ApiProperty({
    description: "Amount captured in cents",
    example: 10000,
    required: false,
  })
  amount_captured?: number;

  @ApiProperty({
    description: "Amount refunded in cents",
    example: 0,
    required: false,
  })
  amount_refunded?: number;

  @ApiProperty({
    description: "Payment method ID",
    example: "pm_1234567890",
    required: false,
  })
  payment_method?: string;

  @ApiProperty({
    description: "Customer ID from Stripe",
    example: "cus_1234567890",
    required: false,
  })
  customer?: string;

  @ApiProperty({
    description: "Description of the payment",
    example: "QuoteCheckIt customer transaction fee",
    required: false,
  })
  description?: string;

  @ApiProperty({
    description: "Metadata associated with the payment",
    type: Object,
    required: false,
  })
  metadata?: Record<string, string>;

  @ApiProperty({
    description: "Created timestamp",
    example: "2024-01-15T10:30:00.000Z",
  })
  created: Date;

  @ApiProperty({
    description: "Last payment error if any",
    type: Object,
    required: false,
  })
  last_payment_error?: {
    type?: string;
    code?: string;
    message?: string;
    param?: string;
    decline_code?: string;
  };

  @ApiProperty({
    description: "Charges associated with this payment intent",
    type: Array,
    required: false,
  })
  charges?: any[];

  @ApiProperty({
    description: "Invoice ID if payment intent is associated with an invoice",
    example: "in_1234567890",
    required: false,
  })
  invoice_id?: string;
}

// Invoice Details from Stripe
export class InvoiceDetailsDto {
  @ApiProperty({
    description: "Invoice ID from Stripe",
    example: "in_1234567890",
  })
  invoice_id: string;

  @ApiProperty({
    description: "Invoice number",
    example: "INV-2024-001",
    required: false,
  })
  invoice_number?: string;

  @ApiProperty({
    description: "Invoice status",
    example: "paid",
    enum: ["draft", "open", "paid", "uncollectible", "void"],
  })
  status: string;

  @ApiProperty({
    description: "Amount due in cents",
    example: 10000,
  })
  amount_due: number;

  @ApiProperty({
    description: "Amount paid in cents",
    example: 10000,
  })
  amount_paid: number;

  @ApiProperty({
    description: "Currency",
    example: "usd",
  })
  currency: string;

  @ApiProperty({
    description: "Hosted invoice URL",
    example: "https://invoice.stripe.com/i/...",
    required: false,
  })
  hosted_invoice_url?: string;

  @ApiProperty({
    description: "Invoice PDF URL - customers can click to view/download PDF",
    example: "https://pay.stripe.com/invoice/.../pdf",
    required: false,
  })
  invoice_pdf?: string;

  @ApiProperty({
    description:
      "Receipt PDF URL from charge - customers can click to view/download PDF",
    example: "https://pay.stripe.com/receipts/...",
    required: false,
  })
  receipt_pdf?: string;

  @ApiProperty({
    description: "Created timestamp",
    example: "2024-01-15T10:30:00.000Z",
  })
  created: Date;

  @ApiProperty({
    description: "Due date",
    example: "2024-01-15T10:30:00.000Z",
    required: false,
  })
  due_date?: Date;
}

// Customer Payment Details
export class CustomerPaymentDetailsDto {
  @ApiProperty({
    description: "Payment status",
    example: "authorized",
    enum: ["not_required", "authorized", "captured", "failed"],
  })
  status: string;

  @ApiProperty({
    description: "Payment Intent ID",
    example: "pi_1234567890",
    required: false,
  })
  payment_intent_id?: string;

  @ApiProperty({
    description: "Payment Intent details from Stripe",
    type: PaymentIntentDetailsDto,
    required: false,
  })
  payment_intent_details?: PaymentIntentDetailsDto;

  @ApiProperty({
    description: "Invoice details from Stripe if available",
    type: InvoiceDetailsDto,
    required: false,
  })
  invoice_details?: InvoiceDetailsDto;

  @ApiProperty({
    description: "Payment error code if payment failed",
    example: "card_declined",
    required: false,
  })
  error_code?: string;

  @ApiProperty({
    description: "Payment error message if payment failed",
    example: "Your card was declined.",
    required: false,
  })
  error_message?: string;

  @ApiProperty({
    description: "Whether payment has issues",
    example: false,
  })
  has_issue: boolean;
}

// Vendor Payment Details
export class VendorPaymentDetailsDto {
  @ApiProperty({
    description: "Payment status",
    example: "authorized",
    enum: ["not_required", "authorized", "captured", "failed"],
  })
  status: string;

  @ApiProperty({
    description: "Payment Intent ID",
    example: "pi_1234567890",
    required: false,
  })
  payment_intent_id?: string;

  @ApiProperty({
    description: "Payment Intent details from Stripe",
    type: PaymentIntentDetailsDto,
    required: false,
  })
  payment_intent_details?: PaymentIntentDetailsDto;

  @ApiProperty({
    description: "Invoice details from Stripe if available",
    type: InvoiceDetailsDto,
    required: false,
  })
  invoice_details?: InvoiceDetailsDto;

  @ApiProperty({
    description: "Payment error code if payment failed",
    example: "card_declined",
    required: false,
  })
  error_code?: string;

  @ApiProperty({
    description: "Payment error message if payment failed",
    example: "Your card was declined.",
    required: false,
  })
  error_message?: string;

  @ApiProperty({
    description: "Whether payment has issues",
    example: false,
  })
  has_issue: boolean;

  @ApiProperty({
    description: "When payment issue was resolved",
    example: "2024-01-15T10:30:00.000Z",
    required: false,
  })
  issue_resolved_at?: Date;
}

// Vendor Bid Payment History Item
export class VendorBidPaymentHistoryDto {
  @ApiProperty({
    description: "Vendor bid submission ID",
    example: "507f1f77bcf86cd799439011",
  })
  vendor_bid_submission_id: string;

  @ApiProperty({
    description: "Vendor ID",
    example: "507f1f77bcf86cd799439012",
  })
  vendor_id: string;

  @ApiProperty({
    description: "Vendor information",
    type: Object,
  })
  vendor: any;

  @ApiProperty({
    description: "Customer ID",
    example: "507f1f77bcf86cd799439013",
  })
  customer_id: string;

  @ApiProperty({
    description: "Customer information",
    type: Object,
  })
  customer: any;

  @ApiProperty({
    description: "Bid status",
    example: "approved",
    enum: ["pending", "approved", "rejected", "closed", "cancelled"],
  })
  bid_status: string;

  @ApiProperty({
    description: "Customer payment details",
    type: CustomerPaymentDetailsDto,
  })
  customer_payment: CustomerPaymentDetailsDto;

  @ApiProperty({
    description: "Vendor payment details",
    type: VendorPaymentDetailsDto,
  })
  vendor_payment: VendorPaymentDetailsDto;

  @ApiProperty({
    description: "Payment summary",
    type: Object,
    required: false,
  })
  payment_summary?: {
    currency?: string;
    original_total_cents?: number;
    vendor_total_cents?: number;
    savings_cents?: number;
    customer_fee_cents?: number;
    vendor_fee_cents?: number;
  };

  @ApiProperty({
    description: "Created date",
    example: "2024-01-15T10:30:00.000Z",
  })
  created_at: Date;

  @ApiProperty({
    description: "Updated date",
    example: "2024-01-15T10:30:00.000Z",
  })
  updated_at: Date;
}

// Payment History Response DTO
export class PaymentHistoryResponseDto {
  @ApiProperty({
    description: "Quote upload ID",
    example: "69577ad23352e6ce5935b8da",
  })
  quote_upload_id: string;

  @ApiProperty({
    description: "Quote upload information",
    type: Object,
  })
  quote_upload: any;

  @ApiProperty({
    description: "Array of vendor bid payment history",
    type: [VendorBidPaymentHistoryDto],
  })
  payment_history: VendorBidPaymentHistoryDto[];

  @ApiProperty({
    description: "Total number of payment records",
    example: 3,
  })
  total: number;

  @ApiProperty({
    description: "Number of records with payment issues",
    example: 1,
  })
  total_with_issues: number;

  @ApiProperty({
    description: "Success message",
    example: "Payment history retrieved successfully",
  })
  message: string;
}
