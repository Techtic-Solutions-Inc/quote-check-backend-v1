import { ApiProperty } from "@nestjs/swagger";

export class DisclaimerResponseDto {
  @ApiProperty({
    description: "Unique identifier of the disclaimer",
    example: "507f1f77bcf86cd799439011",
  })
  _id: string;

  @ApiProperty({
    description: "Unique key for the disclaimer",
    example: "customer-disclaimer",
  })
  disclaimer_key: string;

  @ApiProperty({
    description: "Title of the disclaimer",
    example: "Customer Disclaimer",
  })
  title: string;

  @ApiProperty({
    description: "Content of the disclaimer",
    example: "This is the disclaimer content...",
  })
  content: string;

  @ApiProperty({
    description: "Meta title for SEO",
    example: "Customer Disclaimer - QuoteCheckIt",
    required: false,
  })
  meta_title?: string;

  @ApiProperty({
    description: "Meta description for SEO",
    example: "Read our customer disclaimer",
    required: false,
  })
  meta_description?: string;

  @ApiProperty({
    description: "Meta keywords for SEO",
    example: "disclaimer, customer, terms",
    required: false,
  })
  meta_keywords?: string;

  @ApiProperty({
    description: "Whether the disclaimer is active",
    example: true,
  })
  is_active: boolean;

  @ApiProperty({
    description: "Type of the disclaimer (customer or vendor)",
    example: "customer",
    enum: ["customer", "vendor"],
  })
  type: string;

  @ApiProperty({
    description: "User who last updated the disclaimer",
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
