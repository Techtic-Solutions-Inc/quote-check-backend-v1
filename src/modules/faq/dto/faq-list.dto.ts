import { ApiProperty } from "@nestjs/swagger";
import { FaqResponseDto } from "./faq-response.dto";

export class FaqListDto {
  @ApiProperty({
    description: "List of FAQs",
    type: [FaqResponseDto],
  })
  faqs: FaqResponseDto[];

  @ApiProperty({
    description: "Total number of FAQs",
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
    example: 3,
  })
  total_pages: number;

  @ApiProperty({
    description: "Whether there is a next page",
    example: true,
  })
  has_next: boolean;

  @ApiProperty({
    description: "Whether there is a previous page",
    example: false,
  })
  has_prev: boolean;
}
