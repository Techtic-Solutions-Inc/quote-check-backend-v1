import { IsArray, IsEnum, IsNotEmpty, ArrayMinSize } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import { DocumentTypeEnum } from "../../../common/constants/document-types.constant";

export class RemoveBusinessDocumentsDto {
  @ApiProperty({
    description: "Array of document types to remove",
    type: [String],
    enum: DocumentTypeEnum,
    example: [
      DocumentTypeEnum.BUSINESS_LICENSE,
      DocumentTypeEnum.INSURANCE_CERTIFICATE,
    ],
  })
  @IsArray({ message: "Document types must be an array" })
  @ArrayMinSize(1, { message: "At least one document type is required" })
  @IsEnum(DocumentTypeEnum, { each: true, message: "Invalid document type" })
  @IsNotEmpty({ each: true, message: "Document types cannot be empty" })
  document_types: DocumentTypeEnum[];
}
