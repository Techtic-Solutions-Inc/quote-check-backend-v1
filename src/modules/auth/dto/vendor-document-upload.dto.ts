import { ApiProperty } from "@nestjs/swagger";
import { DocumentTypeEnum } from "../../../common/constants/document-types.constant";

export class VendorDocumentUploadDto {
  @ApiProperty({
    description: "Type of document being uploaded",
    example: "business_license",
    enum: DocumentTypeEnum,
  })
  document_type: DocumentTypeEnum;

  @ApiProperty({
    description: "Optional description of the document",
    example: "Business license for 2024",
    required: false,
  })
  description?: string;
}

export class VendorDocumentResponseDto {
  @ApiProperty({
    description: "Document ID",
    example: "507f1f77bcf86cd799439011",
  })
  id: string;

  @ApiProperty({
    description: "Type of document",
    example: "business_license",
    enum: DocumentTypeEnum,
  })
  document_type: DocumentTypeEnum;

  @ApiProperty({
    description: "Original filename",
    example: "business_license_2024.pdf",
  })
  file_name: string;

  @ApiProperty({
    description: "URL to access the uploaded file",
    example:
      "https://your-cloud-storage.com/vendor-documents/business_license_2024.pdf",
  })
  file_url: string;

  @ApiProperty({
    description: "File size in bytes",
    example: 1024000,
  })
  file_size: number;

  @ApiProperty({
    description: "MIME type of the file",
    example: "application/pdf",
  })
  mime_type: string;

  @ApiProperty({
    description: "Upload timestamp",
    example: "2024-01-01T00:00:00.000Z",
  })
  uploaded_at: Date;

  @ApiProperty({
    description: "Optional description of the document",
    example: "Business license for 2024",
    required: false,
  })
  description?: string;
}
