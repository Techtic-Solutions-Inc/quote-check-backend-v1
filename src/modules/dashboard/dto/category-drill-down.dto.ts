import { ApiProperty } from "@nestjs/swagger";
import { IsOptional, IsDateString, IsEnum } from "class-validator";
import { ServiceCategoryEnum } from "@/common/constants/service-categories.constant";

export class CategoryDrillDownQueryDto {
  @ApiProperty({
    description: "The beginning of the date range filter (ISO 8601 format)",
    required: false,
    example: "2024-01-01T00:00:00.000Z",
  })
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiProperty({
    description: "The end of the date range filter (ISO 8601 format)",
    required: false,
    example: "2024-12-31T23:59:59.999Z",
  })
  @IsOptional()
  @IsDateString()
  end_date?: string;
}

export interface CategoryDrillDownParams {
  service_category_id: ServiceCategoryEnum;
  start_date?: string;
  end_date?: string;
}

export class QuoteDetailDto {
  @ApiProperty({
    description: "The unique identifier of the quote",
    example: "507f1f77bcf86cd799439011",
  })
  quote_id: string;

  @ApiProperty({
    description: "The date when the quote was uploaded",
    example: "2024-01-15T10:30:00.000Z",
  })
  date_uploaded: Date;

  @ApiProperty({
    description: "The fairness score of the quote (0-100)",
    example: 85.5,
    required: false,
  })
  fairness_score?: number;

  @ApiProperty({
    description: "The transparency score of the quote (0-100)",
    example: 92.0,
    required: false,
  })
  transparency_score?: number;
}

export class CategoryDrillDownResponseDto {
  @ApiProperty({
    description: "The service category that was queried",
    example: "electrical",
  })
  service_category: string;

  @ApiProperty({
    description:
      "The total number of quotes found for the specified category and date range",
    example: 150,
  })
  total_quote_count: number;

  @ApiProperty({
    description: "The mean fairness score of all quotes in the result set",
    example: 78.5,
    required: false,
  })
  average_fairness_score?: number;

  @ApiProperty({
    description: "The mean transparency score of all quotes in the result set",
    example: 82.3,
    required: false,
  })
  average_transparency_score?: number;

  @ApiProperty({
    description: "An array of quote details for the specified category",
    type: [QuoteDetailDto],
  })
  quote_list: QuoteDetailDto[];

  @ApiProperty({
    description: "Date range filter applied to the query",
    example: "2024-01-01 to 2024-12-31",
    required: false,
  })
  date_filter?: string;

  @ApiProperty({
    description: "Timestamp when the response was generated",
    example: "2024-01-15T12:30:00.000Z",
  })
  timestamp: string;

  @ApiProperty({
    description: "Success message",
    example: "Category drill-down data fetched successfully",
  })
  message: string;
}
