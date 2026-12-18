import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { IsString, IsNumber, IsOptional, IsDateString } from "class-validator";

export class ServiceCategoryBreakdownItemDto {
  @ApiProperty({
    description: "The name of the service category",
    example: "Plumbing",
  })
  @IsString()
  service_type: string;

  @ApiProperty({
    description:
      "The total number of quotes uploaded within this service category",
    example: 150,
  })
  @IsNumber()
  quote_volume: number;

  @ApiProperty({
    description:
      "The calculated average fairness score for quotes in this category (0-100)",
    example: 75.5,
  })
  @IsNumber()
  average_fairness_score: number;
}

export class ServiceCategoryBreakdownQueryDto {
  @ApiPropertyOptional({
    description: "Start date for filtering quotes (ISO 8601 format)",
    example: "2024-01-01T00:00:00.000Z",
    required: false,
  })
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiPropertyOptional({
    description: "End date for filtering quotes (ISO 8601 format)",
    example: "2024-12-31T23:59:59.999Z",
    required: false,
  })
  @IsOptional()
  @IsDateString()
  end_date?: string;
}

export class ServiceCategoryBreakdownResponseDto {
  @ApiProperty({
    description: "Array of service category breakdown data",
    type: [ServiceCategoryBreakdownItemDto],
  })
  service_categories: ServiceCategoryBreakdownItemDto[];

  @ApiProperty({
    description: "Total number of service categories with data",
    example: 12,
  })
  @IsNumber()
  total_categories: number;

  @ApiProperty({
    description: "Total quote volume across all categories",
    example: 1250,
  })
  @IsNumber()
  total_quote_volume: number;

  @ApiProperty({
    description: "Overall average fairness score across all categories",
    example: 78.2,
  })
  @IsNumber()
  overall_average_fairness_score: number;

  @ApiProperty({
    description: "Applied date filter information",
    example: "2024-01-01 to 2024-12-31",
    required: false,
  })
  @IsOptional()
  @IsString()
  date_filter?: string;

  @ApiProperty({
    description: "Timestamp when the data was fetched",
    example: "2024-01-15T10:30:00.000Z",
  })
  @IsString()
  timestamp: string;

  @ApiProperty({
    description: "Success message",
    example: "Service category breakdown data fetched successfully",
  })
  @IsString()
  message: string;
}
