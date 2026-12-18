import { ApiProperty } from "@nestjs/swagger";

export class SubscriptionProfileDto {
  @ApiProperty({ description: "Subscription ID" })
  id: string;

  @ApiProperty({ description: "Stripe subscription ID" })
  sub_id: string;

  @ApiProperty({ description: "Stripe customer ID" })
  customer_id: string;

  @ApiProperty({ description: "Stripe price ID" })
  price_id: string;

  @ApiProperty({ description: "Subscription status" })
  status: string;

  @ApiProperty({ description: "Subscription type (customer or vendor)" })
  type: string;

  @ApiProperty({ description: "Current period start date (UTC)" })
  current_period_start: string;

  @ApiProperty({ description: "Current period end date (UTC)" })
  current_period_end: string;

  @ApiProperty({ description: "Subscription start date (UTC)" })
  start_date: string;

  @ApiProperty({ description: "Subscription price" })
  price: number;

  @ApiProperty({ description: "Currency" })
  currency: string;

  @ApiProperty({
    description: "Whether subscription is set to cancel at period end",
  })
  cancel_at_period_end: boolean;

  @ApiProperty({
    description:
      "Flag indicating if subscription expired and user was moved to free plan",
    required: false,
  })
  subscription_expired_flag?: boolean;

  @ApiProperty({ description: "Collection method" })
  collection_method: string;

  @ApiProperty({ description: "Latest invoice ID", required: false })
  latest_invoice?: string;

  @ApiProperty({ description: "Subscription item ID", required: false })
  subscription_item_id?: string;

  @ApiProperty({
    description: "Scheduled downgrade information",
    required: false,
  })
  scheduled_downgrade?: {
    price_id: string;
    type: string;
    scheduled_at_period_end?: boolean;
  };
}

export class PlanProfileDto {
  @ApiProperty({ description: "Plan ID" })
  id: string;

  @ApiProperty({ description: "Plan name" })
  name: string;

  @ApiProperty({ description: "Plan description" })
  description: string;

  @ApiProperty({ description: "Stripe product ID" })
  product_id: string;

  @ApiProperty({ description: "Stripe price ID" })
  price_id: string;

  @ApiProperty({ description: "Recurring interval (month or year)" })
  recurring_interval: string;

  @ApiProperty({ description: "Unit amount in cents" })
  unit_amount: number;

  @ApiProperty({ description: "Currency" })
  currency: string;

  @ApiProperty({ description: "Billing scheme" })
  billing_scheme: string;

  @ApiProperty({
    description: "Number of quote uploads allowed (use -1 for unlimited)",
  })
  quote_uploads_count: number;

  @ApiProperty({
    description:
      "Number of vendor quote submissions allowed (use -1 for unlimited)",
  })
  vendor_quote_submissions_count: number;

  @ApiProperty({ description: "Plan status" })
  status: string;
}

export class UserSubscriptionProfileDto {
  @ApiProperty({
    description: "Subscription details",
    type: SubscriptionProfileDto,
    required: false,
  })
  subscription?: SubscriptionProfileDto;

  @ApiProperty({
    description: "Plan details",
    type: PlanProfileDto,
    required: false,
  })
  plan?: PlanProfileDto;
}
