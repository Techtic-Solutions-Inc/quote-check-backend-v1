import { IsString, IsNotEmpty } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class CreateInviteBidDto {
  @ApiProperty({
    description: "Service category (must match vendor service categories)",
    example: "PLUMBING",
  })
  @IsNotEmpty()
  @IsString()
  service_category: string;

  @ApiProperty({
    description:
      "Reference to processed quote ID. Detailed quote information and analysis will be automatically populated from the processed quote.",
    example: "507f1f77bcf86cd799439011",
  })
  @IsNotEmpty()
  @IsString()
  processed_quote_id: string;

  @ApiProperty({
    description:
      "Reference to quote upload ID. Basic quote information will be linked to the invite bid. The zip code from this quote upload will be used to find nearby vendors within the configured radius (default 10 miles).",
    example: "507f1f77bcf86cd799439009",
  })
  @IsNotEmpty()
  @IsString()
  quote_upload_id: string;
}
