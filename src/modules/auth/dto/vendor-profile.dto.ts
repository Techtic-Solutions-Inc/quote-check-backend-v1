import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { VendorStatusEnum } from "../../../common/constants/vendor-status.constant";
import { VendorLeadSourceEnum } from "../../../common/constants/vendor-lead-source.constant";
import { DocumentTypeEnum } from "../../../common/constants/document-types.constant";

export class VendorProfileDto {
  @ApiProperty({
    description: "Vendor ID",
    example: "507f1f77bcf86cd799439011",
  })
  id: string;

  @ApiProperty({
    description: "Reference to user ID",
    example: "507f1f77bcf86cd799439011",
  })
  user_id: string;

  @ApiProperty({
    description: "Vendor business name",
    example: "ABC Company Ltd",
  })
  business_name: string;

  @ApiProperty({
    description: "Vendor business license number",
    example: "BL123456789",
  })
  business_license_number: string;

  @ApiProperty({
    description: "Vendor service categories (multi-select)",
    example: ["plumbing", "electrical"],
  })
  service_categories: string[];

  @ApiPropertyOptional({
    description:
      "Required when Other is selected. Describes the specific service the vendor offers.",
    example: "Custom pool tile repair",
  })
  other_service_description?: string;

  @ApiProperty({
    description: "Vendor service area zip codes",
    example: ["12345", "67890"],
  })
  service_zip_codes: string[];

  @ApiProperty({
    description:
      "Vendor base zip code used as the center point for service radius calculations",
    example: "12345",
    required: false,
  })
  base_zip_code?: string;

  @ApiProperty({
    description: "Vendor business address",
    example: "123 Main St, City, State 12345",
    required: false,
  })
  address?: string;

  @ApiProperty({
    description: "Vendor service area (legacy format)",
    example: [{ zip_code: "12345" }, { zip_code: "67890" }],
  })
  service_area: Array<{ zip_code: string }>;

  @ApiProperty({
    description: "Vendor business documents",
    type: "array",
    items: {
      type: "object",
      properties: {
        document_type: {
          type: "string",
          enum: Object.values(DocumentTypeEnum),
        },
        file_name: { type: "string" },
        file_url: { type: "string" },
        file_size: { type: "number" },
        mime_type: { type: "string" },
        uploaded_at: { type: "string", format: "date-time" },
        description: { type: "string" },
      },
    },
  })
  business_documents: Array<{
    document_type: DocumentTypeEnum;
    file_name: string;
    file_url: string;
    file_size: number;
    mime_type: string;
    uploaded_at: Date;
    description?: string;
  }>;

  @ApiProperty({
    description: "Vendor rating",
    example: 4.5,
  })
  rating: number;

  @ApiProperty({
    description: "Vendor business profile status",
    enum: VendorStatusEnum,
    example: VendorStatusEnum.PENDING,
  })
  status: VendorStatusEnum;

  @ApiProperty({
    description:
      "Rejection note from admin (only present when status is REJECTED)",
    example:
      "Business license document is not clear. Please upload a clearer copy.",
    required: false,
  })
  rejection_note?: string;

  @ApiProperty({
    description:
      "Lead source from vendor self-registration (Referred By); unset for admin-invited vendors",
    enum: VendorLeadSourceEnum,
    example: VendorLeadSourceEnum.GOOGLE,
    required: false,
  })
  referred_by?: VendorLeadSourceEnum;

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
