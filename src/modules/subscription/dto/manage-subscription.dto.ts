import { ApiProperty } from "@nestjs/swagger";
import { IsString, IsBoolean, IsNotEmpty, IsNumber } from "class-validator";

export class UpgradeSubscriptionDto {
  @ApiProperty({
    description:
      "New Stripe Price ID to upgrade to. Must be a higher-priced plan than current subscription.",
    example: "price_1234567890",
    required: true,
  })
  @IsString()
  @IsNotEmpty()
  price_id: string;
}

export class DowngradeSubscriptionDto {
  @ApiProperty({
    description:
      "New Stripe Price ID to downgrade to. Must be a lower-priced plan than current subscription. Change will take effect at the end of the current billing period.",
    example: "price_0987654321",
    required: true,
  })
  @IsString()
  @IsNotEmpty()
  price_id: string;
}

export class CancelSubscriptionDto {
  // No fields needed - cancellation will always be at period end
}

export class SubscriptionResponseDto {
  @ApiProperty({
    description: "Database subscription ID",
    example: "507f1f77bcf86cd799439011",
  })
  _id: string;

  @ApiProperty({
    description: "Stripe subscription ID",
    example: "sub_1234567890",
  })
  sub_id: string;

  @ApiProperty({
    description:
      "Current subscription status (active, trialing, past_due, canceled, etc.)",
    example: "active",
  })
  status: string;

  @ApiProperty({
    description: "Current billing period start date (ISO 8601 format)",
    example: "2025-10-08T12:00:00.000Z",
  })
  current_period_start: string;

  @ApiProperty({
    description: "Current billing period end date (ISO 8601 format)",
    example: "2025-11-08T12:00:00.000Z",
  })
  current_period_end: string;

  @ApiProperty({
    description: "Subscription price in cents (e.g., 2999 = $29.99)",
    example: 2999,
  })
  @IsNumber()
  price: number;

  @ApiProperty({
    description: "Currency code (ISO 4217)",
    example: "usd",
  })
  currency: string;

  @ApiProperty({
    description:
      "Whether the subscription is set to cancel at the end of the current period",
    example: false,
  })
  @IsBoolean()
  cancel_at_period_end: boolean;

  @ApiProperty({
    description: "Subscription plan type (customer, vendor, etc.)",
    example: "premium",
  })
  type: string;

  @ApiProperty({
    description:
      "Details of the scheduled downgrade plan (populated when a downgrade is scheduled for period end)",
    required: false,
    example: {
      price_id: "price_0987654321",
      type: "basic",
      name: "Basic Plan",
    },
  })
  scheduled_downgrade?: {
    price_id: string;
    type: string;
    name: string;
  };
}
