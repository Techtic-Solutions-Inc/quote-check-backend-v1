import { ApiProperty } from "@nestjs/swagger";
import { RoleEnum } from "../../../common/constants/roles.constant";
import { UserStatusEnum } from "../../../common/constants/user-status.constant";

export class SubAdminResponseDto {
  @ApiProperty({
    description: "Sub admin unique identifier",
    example: "507f1f77bcf86cd799439011",
  })
  id: string;

  @ApiProperty({
    description: "Sub admin email address",
    example: "subadmin@example.com",
  })
  email: string;

  @ApiProperty({
    description: "Sub admin first name",
    example: "John",
  })
  first_name: string;

  @ApiProperty({
    description: "Sub admin last name",
    example: "Doe",
  })
  last_name: string;

  @ApiProperty({
    description: "Sub admin role",
    enum: RoleEnum,
    example: RoleEnum.SUB_ADMIN,
  })
  role: RoleEnum;

  @ApiProperty({
    description: "Sub admin role ID",
    example: "6863cea411be9016b7ccb800",
  })
  role_id: string;

  @ApiProperty({
    description: "Sub admin status",
    enum: UserStatusEnum,
    example: UserStatusEnum.ACTIVE,
  })
  status: UserStatusEnum;

  @ApiProperty({
    description: "Email verification status",
    example: true,
  })
  is_email_verified: boolean;

  @ApiProperty({
    description: "Phone number",
    example: "+1234567890",
    required: false,
  })
  phone_number?: string;

  @ApiProperty({
    description: "Country code",
    example: "+1",
    required: false,
  })
  country_code?: string;

  @ApiProperty({
    description: "Address",
    example: "123 Main St, City, State",
    required: false,
  })
  address?: string;

  @ApiProperty({
    description: "Last login timestamp",
    example: "2024-01-15T10:30:00.000Z",
    required: false,
  })
  last_login_at?: Date;

  @ApiProperty({
    description: "Account creation timestamp",
    example: "2024-01-01T00:00:00.000Z",
  })
  created_at: Date;

  @ApiProperty({
    description: "Last update timestamp",
    example: "2024-01-15T10:30:00.000Z",
  })
  updated_at: Date;
}
