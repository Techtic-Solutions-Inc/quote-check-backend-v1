import { ApiProperty } from "@nestjs/swagger";
import { FaqResponseDto } from "./faq-response.dto";

export class CategoryWiseFaqResponseDto {
  @ApiProperty({
    description: "Category name",
    example: "Getting Started",
  })
  category: string;

  @ApiProperty({
    description: "List of FAQs in this category",
    type: [FaqResponseDto],
  })
  faqs: FaqResponseDto[];

  @ApiProperty({
    description: "Total number of FAQs in this category",
    example: 5,
  })
  total: number;
}

export class CategoryWiseFaqListDto {
  @ApiProperty({
    description: "List of categories with their FAQs",
    type: [CategoryWiseFaqResponseDto],
  })
  categories: CategoryWiseFaqResponseDto[];

  @ApiProperty({
    description: "Total number of categories",
    example: 3,
  })
  total_categories: number;

  @ApiProperty({
    description: "Total number of FAQs across all categories",
    example: 15,
  })
  total_faqs: number;
}
