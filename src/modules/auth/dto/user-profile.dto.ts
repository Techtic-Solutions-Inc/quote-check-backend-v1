import { ApiProperty } from "@nestjs/swagger";
import { RoleEnum } from "../../../common/constants/roles.constant";
import { UserStatusEnum } from "../../../common/constants/user-status.constant";

export class UserProfileDto {
  @ApiProperty({ description: "User ID" })
  id: string;

  @ApiProperty({ description: "User email address" })
  email: string;

  @ApiProperty({ description: "User first name" })
  first_name: string;

  @ApiProperty({ description: "User last name" })
  last_name: string;

  @ApiProperty({
    description: "User role",
    enum: RoleEnum,
    example: RoleEnum.USER,
  })
  role: RoleEnum;

  @ApiProperty({
    description: "User role ID",
    example: "6864c433bd9a07e78c77abff",
  })
  role_id: string;

  @ApiProperty({
    description: "User account status",
    enum: UserStatusEnum,
    example: UserStatusEnum.ACTIVE,
  })
  status: UserStatusEnum;

  @ApiProperty({
    description:
      "Reason for suspension (only present when status is SUSPENDED)",
    required: false,
    example: "Violation of terms of service",
  })
  suspension_reason?: string;

  @ApiProperty({ description: "Whether the user email is verified" })
  is_email_verified: boolean;

  @ApiProperty({
    description:
      "Whether the user signed up or logs in via social OAuth (Google, Facebook)",
    example: false,
    required: false,
  })
  is_social_login?: boolean;

  @ApiProperty({ description: "Last login timestamp", required: false })
  last_login_at?: Date;

  @ApiProperty({ description: "Account creation timestamp" })
  created_at: Date;

  @ApiProperty({ description: "Last update timestamp" })
  updated_at: Date;

  @ApiProperty({
    description:
      "Number of vendor quote submissions used in the current period",
    required: false,
    example: 3,
  })
  vendor_quote_submissions_used?: number;

  @ApiProperty({
    description: "Timestamp when vendor last submitted a quote to a lead",
    required: false,
    example: "2024-01-15T14:30:00.000Z",
  })
  last_vendor_quote_submission_at?: Date;

  @ApiProperty({ description: "User phone number", required: false })
  phone_number?: string;

  @ApiProperty({ description: "User country code", required: false })
  country_code?: string;

  @ApiProperty({ description: "User address", required: false })
  address?: string;

  @ApiProperty({ description: "User city", required: false })
  city?: string;

  @ApiProperty({ description: "User state", required: false })
  state?: string;

  @ApiProperty({ description: "User country", required: false })
  country?: string;

  @ApiProperty({ description: "User zip code", required: false })
  zip_code?: string;

  @ApiProperty({ description: "User profile picture URL", required: false })
  profile_pic?: string;

  @ApiProperty({
    description: "Total number of quote uploads",
    example: 5,
    required: false,
  })
  quote_uploads_count?: number;

  @ApiProperty({
    description: "Timestamp of last quote upload",
    example: "2024-01-01T00:00:00.000Z",
    required: false,
  })
  last_quote_upload_at?: Date;

  @ApiProperty({
    description: "Admin-set quote upload limit override (if set by admin)",
    example: 100,
    required: false,
  })
  admin_quote_upload_limit?: number | null;
}
