import { IsString, IsOptional, IsBoolean, IsNotEmpty } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";

export class CreateFaqDto {
  @ApiProperty({
    description: "FAQ question",
    example: "How do I get started with QuoteCheckIt?",
  })
  @IsString()
  @IsNotEmpty()
  question: string;

  @ApiProperty({
    description: "FAQ answer",
    example:
      "Getting started is easy! Simply sign up for an account and follow our onboarding process.",
  })
  @IsString()
  @IsNotEmpty()
  answer: string;

  @ApiProperty({
    description: "FAQ category",
    example: "Getting Started",
    required: false,
  })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiProperty({
    description: "Whether the FAQ is active",
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}
