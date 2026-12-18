import {
  IsOptional,
  IsString,
  IsNumber,
  Min,
  Max,
  IsEnum,
} from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { VendorBidStatus } from "../../../database/schemas/vendor-bid-submission.schema";

export class VendorSubmittedBidsListDto {
  @ApiPropertyOptional({
    description: "Page number for pagination",
    default: 1,
  })
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ description: "Number of items per page", default: 10 })
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  @IsNumber()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: "Filter by bid status",
    enum: VendorBidStatus,
  })
  @IsOptional()
  @IsEnum(VendorBidStatus)
  status?: VendorBidStatus;

  @ApiPropertyOptional({
    description: "Filter by service category",
    example: "PLUMBING",
  })
  @IsOptional()
  @IsString()
  service_category?: string;

  @ApiPropertyOptional({
    description: "Filter by zip code",
    example: "90001",
  })
  @IsOptional()
  @IsString()
  zip_code?: string;

  @ApiPropertyOptional({
    description: "Sort field",
    default: "created_at",
    example: "created_at",
  })
  @IsOptional()
  @IsString()
  sort_by?: string = "created_at";

  @ApiPropertyOptional({
    description: "Sort order",
    default: "desc",
    enum: ["asc", "desc"],
  })
  @IsOptional()
  @IsString()
  sort_order?: "asc" | "desc" = "desc";
}
