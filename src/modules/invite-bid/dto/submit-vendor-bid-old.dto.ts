import { IsString, IsNotEmpty, IsOptional } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

// OLD DTO - Commented out flow with quote upload
export class SubmitVendorBidOldDto {
  @ApiProperty({
    description: "ID of the invite bid to submit quote for",
    example: "507f1f77bcf86cd799439015",
  })
  @IsNotEmpty()
  @IsString()
  invite_bid_id: string;

  @ApiProperty({
    description: "ID of the quote upload (file) to submit as bid",
    example: "507f1f77bcf86cd799439011",
  })
  @IsNotEmpty()
  @IsString()
  quote_upload_id: string;

  @ApiPropertyOptional({
    description: "Optional message from vendor to customer",
    example:
      "Thank you for the opportunity. I believe our quote offers excellent value and quality workmanship.",
  })
  @IsOptional()
  @IsString()
  message_to_customer?: string;
}
