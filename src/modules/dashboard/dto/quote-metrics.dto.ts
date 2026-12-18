import { ApiProperty } from "@nestjs/swagger";

export class QuoteMetricsResponseDto {
  @ApiProperty({
    description: "Total quotes uploaded (lifetime)",
    example: 5420,
  })
  total: number;

  @ApiProperty({
    description: "Quotes uploaded today",
    example: 25,
  })
  today: number;

  @ApiProperty({
    description: "Quotes uploaded this week",
    example: 150,
  })
  weekly: number;

  @ApiProperty({
    description: "Quotes uploaded this month",
    example: 680,
  })
  monthly: number;

  @ApiProperty({
    description: "Lifetime quotes uploaded",
    example: 5420,
  })
  lifetime: number;

  @ApiProperty({
    description: "Quotes uploaded by free users",
    example: 3200,
  })
  free_users: number;

  @ApiProperty({
    description: "Quotes uploaded by premium users",
    example: 2220,
  })
  premium_users: number;

  @ApiProperty({
    description: "Success message",
    example: "Quote metrics fetched successfully",
  })
  message: string;
}
