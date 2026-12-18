import { ApiProperty } from "@nestjs/swagger";
import { IsOptional, IsDateString } from "class-validator";

export class DashboardKpisQueryDto {
  @ApiProperty({
    name: "start_date",
    required: false,
    description: "Start date for filtering KPIs (ISO 8601 format)",
    example: "2024-01-01T00:00:00.000Z",
  })
  @IsOptional()
  @IsDateString()
  start_date?: string;

  @ApiProperty({
    name: "end_date",
    required: false,
    description: "End date for filtering KPIs (ISO 8601 format)",
    example: "2024-12-31T23:59:59.999Z",
  })
  @IsOptional()
  @IsDateString()
  end_date?: string;
}
