import { IsNotEmpty, IsOptional, IsString, MinLength } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";

export class AdminUpdateInviteBidCategoryDto {
  @ApiProperty({
    description: "Corrected service category for the invite bid / job",
    example: "PLUMBING",
  })
  @IsNotEmpty()
  @IsString()
  service_category: string;

  @ApiPropertyOptional({
    description:
      "Optional override for Other jobs. If omitted, keywords are derived from the linked quote.",
    example: "pool tile repair",
  })
  @IsOptional()
  @IsString()
  @MinLength(3, {
    message: "Other service description must be at least 3 characters",
  })
  other_service_description?: string;

  @ApiPropertyOptional({
    description:
      "When true, also updates the linked processed quote vendor_info.service_category",
    default: true,
  })
  @IsOptional()
  sync_processed_quote?: boolean;
}

export class AdminUpdateInviteBidCategoryResponseDto {
  @ApiProperty({ example: "Invite bid category updated successfully" })
  message: string;

  @ApiProperty()
  invite_bid: {
    id: string;
    service_category: string;
    other_service_description?: string;
    processed_quote_updated: boolean;
  };
}
