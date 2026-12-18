import { ApiProperty } from "@nestjs/swagger";
import { PlanStatusEnum } from "../../../common/constants/plan-status.constant";

export class PlanResponseDto {
  @ApiProperty({ description: "Plan ID" })
  _id: string;

  @ApiProperty({ description: "Plan name", example: "Basic Plan" })
  name: string;

  @ApiProperty({
    description: "Plan description",
    example: "Basic plan for small businesses",
  })
  description?: string;

  @ApiProperty({ description: "Stripe product ID", example: "prod_basic_001" })
  product_id: string;

  @ApiProperty({ description: "Stripe price ID", example: "price_basic_001" })
  price_id: string;

  @ApiProperty({ description: "Recurring interval", example: "month" })
  recurring_interval: string;

  @ApiProperty({ description: "Unit amount in cents", example: 2999 })
  unit_amount: number;

  @ApiProperty({
    description: "Unit amount as decimal string",
    example: "29.99",
  })
  unit_amount_decimal?: string;

  @ApiProperty({ description: "Billing scheme", example: "per_unit" })
  billing_scheme?: string;

  @ApiProperty({ description: "Currency code", example: "usd" })
  currency: string;

  @ApiProperty({
    description:
      "For customer plans: Number of quote uploads they can process.",
    example: 5,
  })
  quote_uploads_count: number;

  @ApiProperty({
    description:
      "For vendor plans only: Number of quotes they can submit to leads per month. Use -1 for unlimited submissions.",
    example: 20,
    required: false,
  })
  vendor_quote_submissions_count?: number;

  @ApiProperty({
    description: "Bullet points describing plan features",
    type: [String],
    example: [
      "Unlimited support",
      "Access to all features",
      "Priority processing",
    ],
    required: false,
  })
  bullet_points?: string[];

  @ApiProperty({ description: "Plan type", example: "customer" })
  type: string;

  @ApiProperty({
    description: "Plan status",
    example: "ACTIVE",
    enum: PlanStatusEnum,
  })
  status: PlanStatusEnum;

  @ApiProperty({ description: "Creation timestamp" })
  created_at: Date;

  @ApiProperty({ description: "Last update timestamp" })
  updated_at: Date;
}

export class PlanListResponseDto {
  @ApiProperty({ description: "List of plans", type: [PlanResponseDto] })
  plans: PlanResponseDto[];

  @ApiProperty({ description: "Total count of plans" })
  total: number;

  @ApiProperty({ description: "Current page number" })
  page: number;

  @ApiProperty({ description: "Number of items per page" })
  limit: number;
}
