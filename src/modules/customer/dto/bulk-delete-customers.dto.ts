import {
  IsArray,
  IsString,
  ArrayMinSize,
  ArrayMaxSize,
  IsMongoId,
} from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class BulkDeleteCustomersDto {
  @ApiProperty({
    description: "Array of customer IDs to delete",
    type: [String],
    example: ["507f1f77bcf86cd799439011", "507f1f77bcf86cd799439012"],
    minItems: 1,
    maxItems: 100,
  })
  @IsArray()
  @ArrayMinSize(1, { message: "At least one customer ID is required" })
  @ArrayMaxSize(100, {
    message: "Cannot delete more than 100 customers at once",
  })
  @IsMongoId({
    each: true,
    message: "Each customer ID must be a valid MongoDB ObjectId",
  })
  customer_ids: string[];
}
