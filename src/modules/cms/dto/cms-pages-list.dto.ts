import { ApiProperty } from "@nestjs/swagger";
import { CmsPageResponseDto } from "./cms-page-response.dto";

export class CmsPagesListDto {
  @ApiProperty({
    description: "List of CMS pages",
    type: [CmsPageResponseDto],
  })
  pages: CmsPageResponseDto[];

  @ApiProperty({
    description: "Total number of pages",
    example: 5,
  })
  total: number;
}
