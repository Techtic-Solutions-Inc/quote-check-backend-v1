import { ApiProperty } from "@nestjs/swagger";
import { IsString, IsNotEmpty, IsEmail, IsOptional } from "class-validator";

// Request DTOs
export class GeneratePdfReportDto {
  @ApiProperty({
    description: "ID of the processed quote to generate report for",
    example: "507f1f77bcf86cd799439011",
  })
  @IsString()
  @IsNotEmpty()
  processed_quote_id: string;

  @ApiProperty({
    description: "Email address to send the PDF report to. If not provided, no email will be sent and only the PDF download URL will be returned.",
    example: "recipient@example.com",
    required: false,
  })
  @IsEmail()
  @IsOptional()
  email?: string;
}

// Response DTOs
export class PdfReportResponseDto {
  @ApiProperty({
    description: "Unique ID of the generated PDF report",
    example: "507f1f77bcf86cd799439012",
  })
  report_id: string;

  @ApiProperty({
    description: "Full URL to access the PDF report",
    example: "https://s3.amazonaws.com/bucket/reports/quote-report-123456.pdf",
  })
  report_url: string;

  @ApiProperty({
    description: "Name of the PDF file",
    example: "quote-report-507f1f77bcf86cd799439011-1699999999.pdf",
  })
  file_name: string;

  @ApiProperty({
    description: "Size of the PDF file in bytes",
    example: 245760,
  })
  file_size: number;

  @ApiProperty({
    description: "Email address where the report was sent",
    example: "customer@example.com",
  })
  sent_to_email: string;

  @ApiProperty({
    description: "Whether the email was successfully sent",
    example: true,
  })
  email_sent: boolean;

  @ApiProperty({
    description: "Timestamp when the report was generated",
    example: "2025-01-15T10:30:00.000Z",
  })
  generated_at: Date;

  @ApiProperty({
    description: "Vendor name from the quote",
    example: "ABC Plumbing Services",
  })
  vendor_name: string;

  @ApiProperty({
    description: "Service category from the quote",
    example: "PLUMBING",
  })
  service_category: string;

  @ApiProperty({
    description: "Fairness score of the quote",
    example: 75,
  })
  fairness_score: number;

  @ApiProperty({
    description: "Total amount from the quote",
    example: 1500.00,
  })
  quote_total: number;
}

