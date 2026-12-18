import { ApiProperty } from "@nestjs/swagger";
import { DisclaimerResponseDto } from "./disclaimer-response.dto";

export class DisclaimersListDto {
  @ApiProperty({
    description: "List of disclaimers",
    type: [DisclaimerResponseDto],
  })
  disclaimers: DisclaimerResponseDto[];

  @ApiProperty({
    description: "Total number of disclaimers",
    example: 2,
  })
  total: number;
}
