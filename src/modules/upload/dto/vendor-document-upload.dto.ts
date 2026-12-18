import { ApiProperty } from "@nestjs/swagger";
import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsOptional,
  IsIn,
} from "class-validator";
import { DocumentTypeEnum } from "../../../common/constants/document-types.constant";

export class VendorDocumentUploadUrlDto {
  @ApiProperty({
    description: "Name of the file to upload",
    example: "business_license_2024.pdf",
  })
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @ApiProperty({
    description: "MIME type of the file",
    example: "application/pdf",
    enum: [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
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
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "image/jpeg",
    "image/jpg",
    "image/png",
    "image/gif",
  ])
  mimeType: string;

  @ApiProperty({
    description: "Type of vendor document being uploaded",
    example: "business_license",
    enum: DocumentTypeEnum,
  })
  @IsEnum(DocumentTypeEnum, {
    message: `documentType must be one of the following values: ${Object.values(DocumentTypeEnum).join(", ")}`,
  })
  documentType: DocumentTypeEnum;

  @ApiProperty({
    description: "Optional description of the document",
    example: "Business license for 2024",
    required: false,
  })
  @IsString()
  @IsOptional()
  description?: string;
}

export class VendorDocumentUploadResponseDto {
  @ApiProperty({
    description: "Upload URL for the document",
    example: "https://s3.amazonaws.com/bucket/vendor-documents/...",
  })
  uploadUrl: string;

  @ApiProperty({
    description: "Final file URL after upload",
    example: "https://s3.amazonaws.com/bucket/vendor-documents/...",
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
    description: "Document type",
    example: "business_license",
    enum: DocumentTypeEnum,
  })
  documentType: DocumentTypeEnum;

  @ApiProperty({
    description: "Generated file key for storage",
    example: "vendor-documents/1234567890-uuid-business_license.pdf",
  })
  fileKey: string;
}
