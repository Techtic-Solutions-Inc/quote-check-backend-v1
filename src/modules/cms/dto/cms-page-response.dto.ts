import { ApiProperty } from "@nestjs/swagger";

export class CmsPageResponseDto {
  @ApiProperty({
    description: "Unique identifier of the CMS page",
    example: "507f1f77bcf86cd799439011",
  })
  _id: string;

  @ApiProperty({
    description: "Unique key for the CMS page",
    example: "about-us",
  })
  page_key: string;

  @ApiProperty({
    description: "Title of the CMS page",
    example: "About Us",
  })
  title: string;

  @ApiProperty({
    description: "Content of the CMS page",
    example: "This is the about us page content...",
  })
  content: string;

  @ApiProperty({
    description: "Meta title for SEO",
    example: "About Us - QuoteCheckIt",
    required: false,
  })
  meta_title?: string;

  @ApiProperty({
    description: "Meta description for SEO",
    example: "Learn more about QuoteCheckIt and our services",
    required: false,
  })
  meta_description?: string;

  @ApiProperty({
    description: "Meta keywords for SEO",
    example: "about, company, services",
    required: false,
  })
  meta_keywords?: string;

  @ApiProperty({
    description: "Whether the page is active",
    example: true,
  })
  is_active: boolean;

  @ApiProperty({
    description: "Type of the CMS page (customer or vendor)",
    example: "customer",
    enum: ["customer", "vendor"],
    required: false,
  })
  type?: string;

  @ApiProperty({
    description: "User who last updated the page",
    example: "admin@example.com",
    required: false,
  })
  updated_by?: string;

  @ApiProperty({
    description: "Creation timestamp",
    example: "2024-01-01T00:00:00.000Z",
  })
  created_at: Date;

  @ApiProperty({
    description: "Last update timestamp",
    example: "2024-01-01T00:00:00.000Z",
  })
  updated_at: Date;
}
