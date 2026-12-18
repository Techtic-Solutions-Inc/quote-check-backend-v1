import { ApiProperty } from "@nestjs/swagger";
import { UserProfileDto } from "./user-profile.dto";
import { VendorProfileDto } from "./vendor-profile.dto";

export class CustomerRegistrationResponseDto {
  @ApiProperty({
    description: "Success message",
    example:
      "User registered successfully. Please check your email to verify your account before logging in.",
  })
  message: string;

  @ApiProperty({
    description: "User profile information (without sensitive data)",
    type: UserProfileDto,
  })
  user: {
    id: string;
    email: string;
    first_name: string;
    last_name: string;
    is_email_verified: boolean;
    role: string;
  };
}

export class VendorRegistrationResponseDto {
  @ApiProperty({
    description: "Success message",
    example:
      "Vendor registered successfully. Please check your email to verify your account before logging in.",
  })
  message: string;

  @ApiProperty({
    description: "User profile information (without sensitive data)",
    type: UserProfileDto,
  })
  user: {
    id: string;
    email: string;
    first_name: string;
    last_name: string;
    is_email_verified: boolean;
    role: string;
    phone?: string;
    address?: string;
  };

  @ApiProperty({
    description: "Vendor business profile information",
    type: "object",
    properties: {
      id: { type: "string" },
      business_name: { type: "string" },
      business_license_number: { type: "string" },
      service_categories: { type: "array", items: { type: "string" } },
      service_zip_codes: { type: "array", items: { type: "string" } },
      base_zip_code: { type: "string" },
      address: { type: "string" },
      status: { type: "string" },
      has_business_profile: { type: "boolean" },
      business_documents: { type: "array" },
    },
  })
  business_profile?: {
    id: string;
    business_name: string;
    business_license_number: string;
    service_categories: string[];
    service_zip_codes: string[];
    base_zip_code?: string;
    address?: string;
    status: string;
    has_business_profile: boolean;
    business_documents: any[];
  };
}
