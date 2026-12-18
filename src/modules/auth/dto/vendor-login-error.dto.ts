import { ApiProperty } from "@nestjs/swagger";
import { VendorStatusEnum } from "../../../common/constants/vendor-status.constant";

export class VendorLoginErrorDto {
  @ApiProperty({
    description: "Human-readable error message with full context",
    example:
      "Your business profile has been rejected. Reason: Business license document is not clear. Please upload a clearer copy. Please contact support at support@quotecheckit.com for assistance.",
  })
  message: string;

  @ApiProperty({
    description:
      "Specific rejection reason from admin (null for pending/suspended accounts)",
    example:
      "Business license document is not clear. Please upload a clearer copy.",
    nullable: true,
  })
  rejection_note: string | null;

  @ApiProperty({
    description: "Current vendor status",
    enum: VendorStatusEnum,
    example: VendorStatusEnum.REJECTED,
  })
  status: VendorStatusEnum;

  @ApiProperty({
    description: "Support contact email for assistance",
    example: "support@quotecheckit.com",
  })
  support_email: string;
}

export class VendorLoginErrorResponseDto {
  @ApiProperty({
    description: "HTTP status code",
    example: 403,
  })
  statusCode: number;

  @ApiProperty({
    description: "Structured error response with vendor status details",
    type: VendorLoginErrorDto,
  })
  message: VendorLoginErrorDto;

  @ApiProperty({
    description: "Error type",
    example: "Forbidden",
  })
  error: string;
}
