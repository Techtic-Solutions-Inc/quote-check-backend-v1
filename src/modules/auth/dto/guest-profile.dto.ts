import { ApiProperty } from "@nestjs/swagger";
import { RoleEnum } from "../../../common/constants/roles.constant";
import { UserStatusEnum } from "../../../common/constants/user-status.constant";

export class GuestProfileDto {
  @ApiProperty({ description: "Guest ID" })
  id: string;

  @ApiProperty({ description: "Guest IP address" })
  guest_ip: string;

  @ApiProperty({ description: "User agent string" })
  user_agent: string;

  @ApiProperty({
    description: "User role",
    enum: RoleEnum,
    example: RoleEnum.GUEST,
  })
  role: RoleEnum;

  @ApiProperty({
    description: "Guest session status",
    enum: UserStatusEnum,
    example: UserStatusEnum.ACTIVE,
  })
  status: UserStatusEnum;

  @ApiProperty({ description: "Last activity timestamp", required: false })
  last_activity_at?: Date;

  @ApiProperty({ description: "First visit timestamp", required: false })
  first_visit_at?: Date;

  @ApiProperty({ description: "Total number of visits", required: false })
  total_visits?: number;

  @ApiProperty({
    description: "Total number of quote uploads",
    example: 3,
    required: false,
  })
  quote_uploads_count?: number;

  @ApiProperty({
    description: "Timestamp of last quote upload",
    example: "2024-01-01T00:00:00.000Z",
    required: false,
  })
  last_quote_upload_at?: Date;

  @ApiProperty({ description: "Session creation timestamp" })
  created_at: Date;

  @ApiProperty({ description: "Last update timestamp" })
  updated_at: Date;
}
