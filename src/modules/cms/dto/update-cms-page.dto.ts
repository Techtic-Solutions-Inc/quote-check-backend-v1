import { IsString, IsOptional, IsBoolean, IsNotEmpty } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class UpdateCmsPageDto {
  @ApiProperty({
    description: "Title of the CMS page",
    example: "About Us",
  })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({
    description: "Content of the CMS page",
    example: "This is the about us page content...",
  })
  @IsString()
  @IsNotEmpty()
  content: string;

  @ApiProperty({
    description: "Meta title for SEO",
    example: "About Us - QuoteCheckIt",
    required: false,
  })
  @IsOptional()
  @IsString()
  meta_title?: string;

  @ApiProperty({
    description: "Meta description for SEO",
    example: "Learn more about QuoteCheckIt and our services",
    required: false,
  })
  @IsOptional()
  @IsString()
  meta_description?: string;

  @ApiProperty({
    description: "Meta keywords for SEO",
    example: "about, company, services",
    required: false,
  })
  @IsOptional()
  @IsString()
  meta_keywords?: string;

  @ApiProperty({
    description: "Whether the page is active",
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiProperty({
    description: "Type of the CMS page (customer or vendor)",
    example: "customer",
    enum: ["customer", "vendor"],
    required: false,
  })
  @IsOptional()
  @IsString()
  type?: string;
}
