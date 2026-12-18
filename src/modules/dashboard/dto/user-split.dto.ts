import { ApiProperty } from "@nestjs/swagger";

export class UserSplitResponseDto {
  @ApiProperty({
    description: "Total number of active free users",
    example: 120,
  })
  free_users: number;

  @ApiProperty({
    description: "Total number of active premium users",
    example: 45,
  })
  premium_users: number;

  @ApiProperty({
    description: "Total number of active users (free + premium)",
    example: 165,
  })
  total_active_users: number;

  @ApiProperty({
    description: "Success message",
    example: "Active users split fetched successfully",
  })
  message: string;
}

export class UserDetailsDto {
  @ApiProperty({
    description: "User ID",
    example: "6863cea411be9016b7ccb7fd",
  })
  user_id: string;

  @ApiProperty({
    description: "User role (USER, VENDOR, ADMIN, etc.)",
    example: "USER",
  })
  user_role: string;

  @ApiProperty({
    description: "Subscription type (Free or Premium)",
    example: "Free",
  })
  subscription_type: string;

  @ApiProperty({
    description: "User status (ACTIVE, INACTIVE, SUSPENDED, DELETED)",
    example: "ACTIVE",
  })
  status: string;
}
