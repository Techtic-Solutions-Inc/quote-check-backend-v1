import {
  IsArray,
  IsString,
  IsNumber,
  IsEnum,
  IsOptional,
  ValidateNested,
  IsNotEmpty,
} from "class-validator";
import { Type } from "class-transformer";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { DocumentTypeEnum } from "../../../common/constants/document-types.constant";

export class BusinessDocumentDto {
  @ApiProperty({
    description: "Type of document",
    enum: DocumentTypeEnum,
    example: DocumentTypeEnum.BUSINESS_LICENSE,
  })
  @IsEnum(DocumentTypeEnum, { message: "Invalid document type" })
  document_type: DocumentTypeEnum;

  @ApiProperty({
    description: "Name of the uploaded file",
    example: "business_license.pdf",
  })
  @IsString({ message: "File name must be a string" })
  @IsNotEmpty({ message: "File name is required" })
  file_name: string;

  @ApiProperty({
    description: "URL of the uploaded file",
    example: "https://example.com/uploads/business_license.pdf",
  })
  @IsString({ message: "File URL must be a string" })
  @IsNotEmpty({ message: "File URL is required" })
  file_url: string;

  @ApiProperty({
    description: "Size of the file in bytes",
    example: 1024000,
  })
  @IsNumber({}, { message: "File size must be a number" })
  file_size: number;

  @ApiProperty({
    description: "MIME type of the file",
    example: "application/pdf",
  })
  @IsString({ message: "MIME type must be a string" })
  @IsNotEmpty({ message: "MIME type is required" })
  mime_type: string;

  @ApiPropertyOptional({
    description: "Description of the document",
    example: "Business license for plumbing services",
  })
  @IsOptional()
  @IsString({ message: "Description must be a string" })
  description?: string;
}

export class UpdateBusinessDocumentsDto {
  @ApiProperty({
    description: "Array of business documents to update",
    type: [BusinessDocumentDto],
  })
  @IsArray({ message: "Business documents must be an array" })
  @ValidateNested({ each: true })
  @Type(() => BusinessDocumentDto)
  business_documents: BusinessDocumentDto[];
}
