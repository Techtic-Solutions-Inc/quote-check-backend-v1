import { IsNotEmpty, IsOptional, IsString } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class ReuploadVendorBidDto {
  @ApiProperty({
    description: "ID of the vendor bid submission that needs a new quote file",
    example: "507f1f77bcf86cd799439020",
  })
  @IsNotEmpty()
  @IsString()
  vendor_bid_submission_id: string;

  @ApiProperty({
    description:
      "ID of the new quote upload that should replace the failed one",
    example: "507f1f77bcf86cd799439099",
  })
  @IsNotEmpty()
  @IsString()
  quote_upload_id: string;

  @ApiPropertyOptional({
    description:
      "Optional message from vendor to customer overriding the previous one",
    example:
      "Re-uploaded quote with updated pricing details. Please review the new file.",
  })
  @IsOptional()
  @IsString()
  message_to_customer?: string;
}
