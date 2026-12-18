import {
  IsString,
  IsOptional,
  IsBoolean,
  IsNotEmpty,
  IsEnum,
} from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class UpdateDisclaimerDto {
  @ApiProperty({
    description: "Title of the disclaimer",
    example: "Customer Disclaimer",
  })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiProperty({
    description: "Content of the disclaimer",
    example: "This is the disclaimer content...",
  })
  @IsString()
  @IsNotEmpty()
  content: string;

  @ApiProperty({
    description: "Meta title for SEO",
    example: "Customer Disclaimer - QuoteCheckIt",
    required: false,
  })
  @IsOptional()
  @IsString()
  meta_title?: string;

  @ApiProperty({
    description: "Meta description for SEO",
    example: "Read our customer disclaimer",
    required: false,
  })
  @IsOptional()
  @IsString()
  meta_description?: string;

  @ApiProperty({
    description: "Meta keywords for SEO",
    example: "disclaimer, customer, terms",
    required: false,
  })
  @IsOptional()
  @IsString()
  meta_keywords?: string;

  @ApiProperty({
    description: "Whether the disclaimer is active",
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
