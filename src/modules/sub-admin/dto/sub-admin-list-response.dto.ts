import { ApiProperty } from "@nestjs/swagger";
import { SubAdminResponseDto } from "./sub-admin-response.dto";

export class SubAdminListResponseDto {
  @ApiProperty({
    description: "List of sub admins",
    type: [SubAdminResponseDto],
  })
  sub_admins: SubAdminResponseDto[];

  @ApiProperty({
    description: "Total number of sub admins",
    example: 10,
  })
  total: number;

  @ApiProperty({
    description: "Current page number",
    example: 1,
  })
  page: number;

  @ApiProperty({
    description: "Number of items per page",
    example: 10,
  })
  limit: number;

  @ApiProperty({
    description: "Total number of pages",
    example: 5,
  })
  total_pages: number;
}
