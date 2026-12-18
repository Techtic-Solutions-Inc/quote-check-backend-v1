import { ApiProperty } from "@nestjs/swagger";
import { IsString, IsNotEmpty, IsEnum, IsOptional } from "class-validator";
import { DocumentTypeEnum } from "../../../common/constants/document-types.constant";

export class VendorDocumentUploadRegistrationDto {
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
    description: "File URL after successful upload",
    example:
      "https://s3.amazonaws.com/bucket/vendor-documents/business_license.pdf",
  })
  @IsString()
  @IsNotEmpty()
  fileUrl: string;

  @ApiProperty({
    description: "Original filename",
    example: "business_license_2024.pdf",
  })
  @IsString()
  @IsNotEmpty()
  fileName: string;

  @ApiProperty({
    description: "File size in bytes",
    example: 1024000,
  })
  @IsNotEmpty()
  fileSize: number;

  @ApiProperty({
    description: "MIME type of the file",
    example: "application/pdf",
  })
  @IsString()
  @IsNotEmpty()
  mimeType: string;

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
    description: "Success message",
    example: "Document uploaded successfully",
  })
  message: string;

  @ApiProperty({
    description: "Uploaded document information",
    type: "object",
    properties: {
      documentType: { type: "string", enum: Object.values(DocumentTypeEnum) },
      fileUrl: { type: "string" },
      fileName: { type: "string" },
      fileSize: { type: "number" },
      mimeType: { type: "string" },
      uploadedAt: { type: "string", format: "date-time" },
      description: { type: "string" },
    },
  })
  document: {
    documentType: DocumentTypeEnum;
    fileUrl: string;
    fileName: string;
    fileSize: number;
    mimeType: string;
    uploadedAt: Date;
    description?: string;
  };
}
