import { ApiProperty } from "@nestjs/swagger";
import { IsString, IsNotEmpty, IsIn, IsOptional } from "class-validator";

export class QuoteDocumentUploadUrlDto {
  @ApiProperty({
    description: "Name of the file to upload",
    example: "quote_document_2024.pdf",
  })
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @ApiProperty({
    description: "MIME type of the file",
    example: "application/pdf",
    enum: [
      "application/pdf",
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/gif",
    ],
  })
  @IsString()
  @IsNotEmpty()
  @IsIn([
    "application/pdf",
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/gif",
  ])
  mimeType: string;

  @ApiProperty({
    description: "Optional description of the document",
    example: "Quote document for project XYZ",
    required: false,
  })
  @IsString()
  @IsOptional()
  description?: string;
}

export class QuoteDocumentUploadResponseDto {
  @ApiProperty({
    description: "Upload URL for the document",
    example: "https://s3.amazonaws.com/bucket/quote-documents/...",
  })
  uploadUrl: string;

  @ApiProperty({
    description: "Final file URL after upload",
    example: "https://s3.amazonaws.com/bucket/quote-documents/...",
  })
  fileUrl: string;

  @ApiProperty({
    description: "URL expiry time in seconds",
    example: 300,
  })
  expiresIn: number;

  @ApiProperty({
    description: "Maximum file size in bytes",
    example: 10485760,
  })
  maxSize: number;

  @ApiProperty({
    description: "Generated file key for storage",
    example: "quote-documents/1234567890-uuid-quote_document.pdf",
  })
  fileKey: string;

  @ApiProperty({
    description: "Optional description of the document",
    example: "Quote document for project XYZ",
    required: false,
  })
  description?: string;
}
