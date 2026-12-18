import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

class PlanDetailsDto {
  @ApiProperty({
    description: "Plan ID",
    example: "507f1f77bcf86cd799439011",
  })
  id: string;

  @ApiProperty({
    description: "Plan name",
    example: "Free Vendor Plan",
  })
  name: string;

  @ApiProperty({
    description: "Plan type",
    example: "vendor",
  })
  type: string;

  @ApiPropertyOptional({
    description: "Plan description",
    example: "Free plan for vendors with basic features",
  })
  description?: string;

  @ApiPropertyOptional({
    description: "Billing cycle",
    example: "month",
  })
  billing_cycle?: string;

  @ApiPropertyOptional({
    description: "Vendor quote submissions count limit",
    example: 10,
  })
  vendor_quote_submissions_count?: number;
}

class SubscriptionDetailsDto {
  @ApiProperty({
    description: "Subscription ID",
    example: "507f1f77bcf86cd799439011",
  })
  id: string;

  @ApiProperty({
    description: "Subscription ID from payment provider",
    example: "sub_1234567890",
  })
  sub_id: string;

  @ApiProperty({
    description: "Subscription status",
    example: "active",
  })
  status: string;

  @ApiProperty({
    description: "Subscription type",
    example: "vendor_trial",
  })
  type: string;

  @ApiProperty({
    description: "Subscription price",
    example: 0,
  })
  price: number;

  @ApiProperty({
    description: "Currency code",
    example: "usd",
  })
  currency: string;

  @ApiProperty({
    description: "Current period start date",
    example: "2024-01-01T00:00:00.000Z",
  })
  current_period_start: string;

  @ApiProperty({
    description: "Current period end date",
    example: "2024-02-01T00:00:00.000Z",
  })
  current_period_end: string;

  @ApiProperty({
    description: "Whether subscription will cancel at period end",
    example: false,
  })
  cancel_at_period_end: boolean;

  @ApiProperty({
    description: "Plan details",
    type: PlanDetailsDto,
  })
  plan: PlanDetailsDto;
}

export class VendorDashboardMetricsResponseDto {
  @ApiProperty({
    description: "The unique identifier for the vendor",
    example: "507f1f77bcf86cd799439011",
  })
  vendor_id: string;

  @ApiProperty({
    description: "The number of new, unread leads in the vendor's inbox",
    example: 5,
  })
  new_leads_count: number;

  @ApiProperty({
    description: "The total number of quotes the vendor has submitted",
    example: 42,
  })
  bids_submitted_count: number;

  @ApiProperty({
    description: "The number of bids that were accepted by customers",
    example: 12,
  })
  accepted_jobs_count: number;

  @ApiPropertyOptional({
    description:
      "The number of quotes the vendor can still submit within their current subscription limit. Only shown for Free or Basic plans.",
    example: 58,
  })
  remaining_quotes?: number;

  @ApiProperty({
    description:
      "The number of bids a vendor has left for the current month, based on their subscription plan. Returns -1 for unlimited plans.",
    example: 58,
  })
  remaining_bid_quota: number;

  @ApiPropertyOptional({
    description:
      "Message indicating that the account is awaiting admin approval. Only present when vendor status is PENDING.",
    example:
      "Your account is pending admin approval. Please wait for approval or contact support.",
  })
  pending_message?: string;

  @ApiPropertyOptional({
    description:
      "Rejection note provided by admin when vendor status is REJECTED. Only present when vendor status is REJECTED.",
    example: "Business license document is not clear or expired.",
  })
  rejection_note?: string;

  @ApiPropertyOptional({
    description: "Vendor's subscription information",
    type: SubscriptionDetailsDto,
  })
  subscription?: SubscriptionDetailsDto;
}
