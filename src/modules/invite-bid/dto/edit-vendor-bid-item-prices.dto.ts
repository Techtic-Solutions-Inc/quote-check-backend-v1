import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsArray,
  ValidateNested,
  IsNumber,
  Min,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ItemPriceDto,
  LaborItemPriceDto,
  FeeItemPriceDto,
  AdditionalFeesAndTaxesItemDto,
} from "./submit-vendor-bid.dto";

export class EditVendorBidItemPricesDto {
  @ApiProperty({
    description: "ID of the vendor bid submission to edit",
    example: "507f1f77bcf86cd799439020",
  })
  @IsNotEmpty()
  @IsString()
  vendor_bid_submission_id: string;

  @ApiProperty({
    description: "Array of unit prices for each item in the invite bid",
    type: [ItemPriceDto],
    example: [
      { item_index: 0, unit_price: 150.5 },
      { item_index: 1, unit_price: 75.0 },
    ],
  })
  @IsNotEmpty()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemPriceDto)
  item_prices: ItemPriceDto[];

  @ApiPropertyOptional({
    description: "Optional message from vendor to customer",
    example:
      "Thank you for the opportunity. I believe our quote offers excellent value and quality workmanship.",
  })
  @IsOptional()
  @IsString()
  message_to_customer?: string;

  @ApiPropertyOptional({
    description: "Array of unit prices for each labor item in the invite bid",
    type: [LaborItemPriceDto],
    example: [
      { labor_item_index: 0, unit_price: 70.0 },
      { labor_item_index: 1, unit_price: 45.0 },
    ],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LaborItemPriceDto)
  labor_item_prices?: LaborItemPriceDto[];

  @ApiPropertyOptional({
    description:
      "Amounts for each tax, permit, and fee item from the customer quote. Required when the invite has fees_and_taxes_items. Use fee_item_index from GET invite details.",
    type: [FeeItemPriceDto],
    example: [
      { fee_item_index: 0, amount: 90.0 },
      { fee_item_index: 1, amount: 45.0 },
    ],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FeeItemPriceDto)
  fee_item_prices?: FeeItemPriceDto[];

  @ApiPropertyOptional({
    description:
      "Additional tax, permit, or fee items the vendor wants to add that are not on the original quote",
    type: [AdditionalFeesAndTaxesItemDto],
    example: [
      {
        item_name: "Building Permit",
        fee_type: "permit",
        amount: 125.0,
        description: "City building permit",
      },
    ],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AdditionalFeesAndTaxesItemDto)
  additional_fees_and_taxes_items?: AdditionalFeesAndTaxesItemDto[];
}
