import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsMongoId, IsOptional, IsArray } from "class-validator";

export class CustomerInviteVendorListDto {
  @ApiPropertyOptional({
    description: "Quote upload identifier tied to the invite bid",
    example: "507f1f77bcf86cd799439011",
  })
  @IsOptional()
  @IsMongoId({
    message: "quote_upload_id must be a valid 24-character Mongo ID",
  })
  quote_upload_id?: string;

  @ApiPropertyOptional({
    description: "Processed quote identifier tied to the invite bid",
    example: "507f1f77bcf86cd799439013",
  })
  @IsOptional()
  @IsMongoId({
    message: "processed_quote_id must be a valid 24-character Mongo ID",
  })
  processed_quote_id?: string;

  @ApiPropertyOptional({
    description:
      "Array of vendor IDs to filter vendor bids. When provided, only returns processed quotes shared by these vendors for the quote upload",
    type: [String],
    example: ["507f1f77bcf86cd799439016", "507f1f77bcf86cd799439017"],
  })
  @IsOptional()
  @IsArray({
    message: "vendor_id must be an array",
  })
  @IsMongoId({
    each: true,
    message: "Each vendor_id must be a valid 24-character Mongo ID",
  })
  vendor_id?: string[];
}
