import {
  IsArray,
  IsString,
  IsNotEmpty,
  ArrayMinSize,
  ValidateNested,
  IsNumber,
} from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import { Type } from "class-transformer";

export class FaqOrderItem {
  @ApiProperty({
    description: "FAQ ID",
    example: "507f1f77bcf86cd799439011",
  })
  @IsString()
  @IsNotEmpty()
  id: string;

  @ApiProperty({
    description: "Order number for this FAQ",
    example: 1,
  })
  @IsNumber()
  order: number;
}

export class ReorderFaqDto {
  @ApiProperty({
    description: "Array of FAQ items with their IDs and order numbers",
    example: [
      { id: "507f1f77bcf86cd799439011", order: 1 },
      { id: "507f1f77bcf86cd799439012", order: 2 },
    ],
    type: [FaqOrderItem],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => FaqOrderItem)
  faqs: FaqOrderItem[];
}
