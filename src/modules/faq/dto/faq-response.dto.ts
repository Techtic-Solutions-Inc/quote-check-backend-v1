import { ApiProperty } from "@nestjs/swagger";

export class FaqResponseDto {
  @ApiProperty({
    description: "Unique identifier of the FAQ",
    example: "507f1f77bcf86cd799439011",
  })
  _id: string;

  @ApiProperty({
    description: "FAQ question",
    example: "How do I get started with QuoteCheckIt?",
  })
  question: string;

  @ApiProperty({
    description: "FAQ answer",
    example:
      "Getting started is easy! Simply sign up for an account and follow our onboarding process.",
  })
  answer: string;

  @ApiProperty({
    description: "FAQ category",
    example: "Getting Started",
    required: false,
  })
  category?: string;

  @ApiProperty({
    description: "Sort order for display",
    example: 1,
  })
  sort_order: number;

  @ApiProperty({
    description: "Whether the FAQ is active",
    example: true,
  })
  is_active: boolean;

  @ApiProperty({
    description: "User who created the FAQ",
    example: "admin@example.com",
    required: false,
  })
  created_by?: string;

  @ApiProperty({
    description: "User who last updated the FAQ",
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
