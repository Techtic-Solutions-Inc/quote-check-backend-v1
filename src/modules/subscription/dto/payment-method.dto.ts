import { ApiProperty } from "@nestjs/swagger";
import { IsString, IsNotEmpty, IsOptional, IsBoolean } from "class-validator";

export class CardDetailsDto {
  @ApiProperty({
    description: "Card brand (visa, mastercard, amex, etc.)",
    example: "visa",
  })
  brand: string;

  @ApiProperty({
    description: "Last 4 digits of the card",
    example: "4242",
  })
  last4: string;

  @ApiProperty({
    description: "Card expiration month",
    example: 12,
  })
  exp_month: number;

  @ApiProperty({
    description: "Card expiration year",
    example: 2025,
  })
  exp_year: number;
}

export class PaymentMethodDto {
  @ApiProperty({
    description: "Stripe payment method ID",
    example: "pm_1234567890",
  })
  id: string;

  @ApiProperty({
    description: "Payment method type",
    example: "card",
  })
  type: string;

  @ApiProperty({
    description: "Card details",
    type: CardDetailsDto,
    required: false,
  })
  card?: CardDetailsDto;

  @ApiProperty({
    description: "Whether this is the default payment method",
    example: false,
  })
  is_default: boolean;

  @ApiProperty({
    description: "Whether this payment method is active",
    example: true,
  })
  is_active: boolean;
}

export class SetupIntentResponseDto {
  @ApiProperty({
    description: "Client secret for Stripe.js",
    example: "seti_1234567890_secret_abcdefg",
  })
  client_secret: string;
}

export class SetDefaultPaymentMethodDto {
  @ApiProperty({
    description: "Payment method ID to set as default",
    example: "pm_1234567890",
    required: true,
  })
  @IsString()
  @IsNotEmpty()
  payment_method_id: string;
}

export class AttachPaymentMethodDto {
  @ApiProperty({
    description:
      "Stripe Payment Method ID to attach to the customer. This payment method should be created using Stripe.js on the frontend.",
    example: "pm_1234567890",
    required: true,
  })
  @IsString()
  @IsNotEmpty()
  payment_method_id: string;

  @ApiProperty({
    description: "Set this payment method as default",
    example: false,
    required: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  set_as_default?: boolean;
}

export class PaymentMethodListResponseDto {
  @ApiProperty({
    description: "List of payment methods",
    type: [PaymentMethodDto],
  })
  payment_methods: PaymentMethodDto[];

  @ApiProperty({
    description: "Default payment method ID",
    example: "pm_1234567890",
    required: false,
  })
  default_payment_method_id?: string;
}
