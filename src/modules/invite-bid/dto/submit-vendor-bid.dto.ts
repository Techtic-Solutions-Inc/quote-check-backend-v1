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

export class ItemPriceDto {
  @ApiProperty({
    description: "Index of the item in the line items array (0-based)",
    example: 0,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  item_index: number;

  @ApiProperty({
    description: "Unit price for this item",
    example: 150.5,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  unit_price: number;
}

export class LaborItemPriceDto {
  @ApiProperty({
    description: "Index of the labor item in the labor_items array (0-based)",
    example: 0,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  labor_item_index: number;

  @ApiProperty({
    description: "Unit price for this labor item",
    example: 75.0,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  unit_price: number;
}

export class FeeItemPriceDto {
  @ApiProperty({
    description:
      "Index of the fee/tax/permit item in the fees_and_taxes_items array (0-based)",
    example: 0,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  fee_item_index: number;

  @ApiProperty({
    description: "Amount for this tax, permit, or fee item",
    example: 100.0,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  amount: number;
}

export class AdditionalFeesAndTaxesItemDto {
  @ApiProperty({
    description: "Name of the tax, permit, or fee item the vendor is adding",
    example: "Building Permit",
  })
  @IsNotEmpty()
  @IsString()
  item_name: string;

  @ApiPropertyOptional({
    description: "Optional description of the tax, permit, or fee",
    example: "City building permit for HVAC replacement",
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    description: "Type of fee (e.g. tax, permit, trip_charge, other)",
    example: "permit",
  })
  @IsOptional()
  @IsString()
  fee_type?: string;

  @ApiProperty({
    description: "Amount for this tax, permit, or fee item",
    example: 150.0,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  amount: number;
}

export class SubmitVendorBidDto {
  @ApiProperty({
    description: "ID of the invite bid to submit quote for",
    example: "507f1f77bcf86cd799439015",
  })
  @IsNotEmpty()
  @IsString()
  invite_bid_id: string;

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
      { labor_item_index: 0, unit_price: 75.0 },
      { labor_item_index: 1, unit_price: 50.0 },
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
      { fee_item_index: 0, amount: 100.0 },
      { fee_item_index: 1, amount: 50.0 },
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
        amount: 150.0,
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
